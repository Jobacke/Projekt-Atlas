/* ==========================================================================
   Projekt-Atlas · Interaktive Dark-Cockpit Whiteboard-Engine (v1.0.0)
   ========================================================================== */

(() => {
  'use strict';

  const STORAGE_KEY = 'projekt_atlas_state_v1';
  const WORLD_W = 3200;
  const WORLD_H = 2200;
  const CARD_W = 274;
  const MIN_ZOOM = 0.28;
  const MAX_ZOOM = 1.85;
  const GRID_SNAP = 12;

  const TYPE_META = {
    webapp: { label: 'Web-App', icon: '🌐' },
    shortcut: { label: 'Kurzbefehl', icon: '📱' },
    daemon: { label: 'Mac-Dienst', icon: '🖥️' },
    hardware: { label: 'Hardware/NFC', icon: '📡' },
    idea: { label: 'Idee', icon: '✨' }
  };

  const STATUS_META = {
    auto: { label: '⚡ Läuft auto', full: 'Läuft automatisch im Hintergrund', cls: 'badge-status-auto' },
    active: { label: '● Aktiv', full: 'Aktiv im Einsatz', cls: 'badge-status-active' },
    wip: { label: '◐ In Arbeit', full: 'Aktuell in Arbeit', cls: 'badge-status-wip' },
    idea: { label: '✦ Geplant', full: 'Geplante Projekt-Idee', cls: 'badge-status-idea' },
    archive: { label: '○ Archiv', full: 'Archiviert', cls: 'badge-status-archive' }
  };

  /* ---- Application State ---- */
  let data = loadState();
  let viewMode = 'board'; // 'board' | 'list'
  let activeFilter = 'all';
  let searchQuery = '';
  let selectedNodeId = null;
  let hoveredNodeId = null;
  let dragUnlocked = true;

  // Connect mode state
  let connectMode = false;
  let connectSourceId = null;
  let pendingConnectTargetId = null;

  // Camera transform
  let cam = { x: 0, y: 0, scale: 0.65 };

  // Pointer / pan / drag tracking
  let isPanning = false;
  let panStart = { x: 0, y: 0, camX: 0, camY: 0 };
  let draggingNode = null; // { id, startClientX, startClientY, origX, origY, moved }
  let activeTouches = new Map();
  let pinchStart = null;

  /* ---- DOM Refs ---- */
  const el = {
    headerVersion: document.getElementById('headerVersion'),
    footerVersion: document.getElementById('footerVersion'),
    statsSummary: document.getElementById('statsSummary'),
    saveIndicator: document.getElementById('saveIndicator'),
    searchInput: document.getElementById('searchInput'),
    searchClear: document.getElementById('searchClear'),
    filterPills: document.getElementById('filterPills'),
    islandJumps: document.getElementById('islandJumps'),
    viewBtns: document.querySelectorAll('.view-btn'),
    btnNewCard: document.getElementById('btnNewCard'),
    btnConnectMode: document.getElementById('btnConnectMode'),
    btnEditLock: document.getElementById('btnEditLock'),
    lockIcon: document.getElementById('lockIcon'),
    lockLabel: document.getElementById('lockLabel'),
    btnBackup: document.getElementById('btnBackup'),
    connectBanner: document.getElementById('connectBanner'),
    connectBannerText: document.getElementById('connectBannerText'),
    btnCancelConnect: document.getElementById('btnCancelConnect'),

    boardViewport: document.getElementById('boardViewport'),
    boardGrid: document.getElementById('boardGrid'),
    boardWorld: document.getElementById('boardWorld'),
    islandsLayer: document.getElementById('islandsLayer'),
    edgesGroup: document.getElementById('edgesGroup'),
    edgeLabelsGroup: document.getElementById('edgeLabelsGroup'),
    nodesLayer: document.getElementById('nodesLayer'),
    listView: document.getElementById('listView'),
    listContainer: document.getElementById('listContainer'),

    btnZoomOut: document.getElementById('btnZoomOut'),
    btnZoomIn: document.getElementById('btnZoomIn'),
    btnFitAll: document.getElementById('btnFitAll'),
    zoomReadout: document.getElementById('zoomReadout'),
    minimapCanvas: document.getElementById('minimapCanvas'),

    inspector: document.getElementById('inspector'),
    inspIcon: document.getElementById('inspIcon'),
    inspTitle: document.getElementById('inspTitle'),
    inspBadges: document.getElementById('inspBadges'),
    btnCloseInspector: document.getElementById('btnCloseInspector'),
    inspViewBody: document.getElementById('inspViewBody'),
    inspSummary: document.getElementById('inspSummary'),
    inspQuickActions: document.getElementById('inspQuickActions'),
    inspTriggerSection: document.getElementById('inspTriggerSection'),
    inspTrigger: document.getElementById('inspTrigger'),
    inspShortcutsSection: document.getElementById('inspShortcutsSection'),
    inspShortcutCount: document.getElementById('inspShortcutCount'),
    inspShortcuts: document.getElementById('inspShortcuts'),
    inspMeta: document.getElementById('inspMeta'),
    inspConnections: document.getElementById('inspConnections'),
    btnAddConnFromInsp: document.getElementById('btnAddConnFromInsp'),
    inspNotesSection: document.getElementById('inspNotesSection'),
    inspNotes: document.getElementById('inspNotes'),
    btnEditCard: document.getElementById('btnEditCard'),
    btnCenterCard: document.getElementById('btnCenterCard'),
    btnDeleteCard: document.getElementById('btnDeleteCard'),

    inspEditForm: document.getElementById('inspEditForm'),
    editId: document.getElementById('editId'),
    editIcon: document.getElementById('editIcon'),
    editIsland: document.getElementById('editIsland'),
    editTitle: document.getElementById('editTitle'),
    editType: document.getElementById('editType'),
    editStatus: document.getElementById('editStatus'),
    editSummary: document.getElementById('editSummary'),
    editTrigger: document.getElementById('editTrigger'),
    editUrl: document.getElementById('editUrl'),
    editRepo: document.getElementById('editRepo'),
    editTechId: document.getElementById('editTechId'),
    editShortcuts: document.getElementById('editShortcuts'),
    editNotes: document.getElementById('editNotes'),
    btnCancelEdit: document.getElementById('btnCancelEdit'),

    backupModal: document.getElementById('backupModal'),
    btnCloseBackup: document.getElementById('btnCloseBackup'),
    btnExportJson: document.getElementById('btnExportJson'),
    inputImportJson: document.getElementById('inputImportJson'),
    btnResetLayout: document.getElementById('btnResetLayout'),

    connectModal: document.getElementById('connectModal'),
    btnCloseConnectModal: document.getElementById('btnCloseConnectModal'),
    connectPairPreview: document.getElementById('connectPairPreview'),
    connectForm: document.getElementById('connectForm'),
    connLabelInput: document.getElementById('connLabelInput'),
    connKindSelect: document.getElementById('connKindSelect'),
    btnCancelConnModal: document.getElementById('btnCancelConnModal'),

    toast: document.getElementById('toast')
  };

  /* ---- Persistence ---- */
  function cloneDefault() {
    return JSON.parse(JSON.stringify(window.ATLAS_DEFAULT_DATA));
  }

  function migrateStateIfNeeded(parsed) {
    const curSchema = Number(parsed.schema || 1);
    if (curSchema >= window.ATLAS_SCHEMA) return parsed;

    const defaults = cloneDefault();
    if (curSchema < 2) {
      // 1. Expand & rename Mopped/Sport island to Freizeit, Mopped & Sport
      const ms = parsed.islands.find((i) => i.id === 'mopped-sport');
      if (ms) {
        ms.title = 'Freizeit, Mopped & Sport';
        ms.shortTitle = 'Freizeit & Sport';
        ms.icon = '🧭';
        ms.w = Math.max(ms.w || 660, 980);
      }
      const iw = parsed.islands.find((i) => i.id === 'ideen-werkstatt');
      if (iw && iw.title && iw.title.includes('5 nächsten')) {
        iw.title = 'Ideen-Werkstatt · Die 4 nächsten Projekte';
      }

      // 2. Graduate old idea #1 ("idee-ausflug") and add new live web apps
      parsed.nodes = parsed.nodes.filter((n) => n.id !== 'idee-ausflug');
      ['freizeit-dashboard', 'entdeckungen'].forEach((id) => {
        if (!parsed.nodes.some((n) => n.id === id)) {
          const defNode = defaults.nodes.find((n) => n.id === id);
          if (defNode) parsed.nodes.push(defNode);
        }
      });

      // Keep version badges on Board & Atlas fresh
      const boardNode = parsed.nodes.find((n) => n.id === 'app-dashboard');
      if (boardNode) boardNode.techId = 'v3.1.5 · board.vjbackhaus.de';
      const atlasNode = parsed.nodes.find((n) => n.id === 'projekt-atlas');
      if (atlasNode) atlasNode.techId = 'v1.0.5 · Whiteboard PWA';

      // 3. Replace planned ausflug edge with live connections
      parsed.edges = (parsed.edges || []).filter((e) => e.id !== 'e-ausflug-mopped');
      [
        'e-board-freizeit',
        'e-freizeit-entdeckungen',
        'e-freizeit-mopped',
        'e-freizeit-strava',
        'e-entdeckungen-mopped'
      ].forEach((edgeId) => {
        if (!parsed.edges.some((e) => e.id === edgeId)) {
          const defEdge = defaults.edges.find((e) => e.id === edgeId);
          if (defEdge) parsed.edges.push(defEdge);
        }
      });
    }

    if (curSchema < 3) {
      const defBoard = defaults.nodes.find((n) => n.id === 'app-dashboard');
      const boardNode = parsed.nodes.find((n) => n.id === 'app-dashboard');
      if (boardNode && defBoard) {
        boardNode.summary = defBoard.summary;
        boardNode.techId = defBoard.techId;
        boardNode.notes = defBoard.notes;
      }
      const atlasNode = parsed.nodes.find((n) => n.id === 'projekt-atlas');
      if (atlasNode) atlasNode.techId = 'v1.0.6 · Whiteboard PWA';
    }

    if (curSchema < 4) {
      const mb = parsed.islands.find((i) => i.id === 'mac-bruecken');
      if (mb) mb.h = Math.max(mb.h || 610, 796);

      if (!parsed.nodes.some((n) => n.id === 'stadionuhr-mac')) {
        const defStadion = defaults.nodes.find((n) => n.id === 'stadionuhr-mac');
        if (defStadion) parsed.nodes.push(defStadion);
      }

      const defBoard = defaults.nodes.find((n) => n.id === 'app-dashboard');
      const boardNode = parsed.nodes.find((n) => n.id === 'app-dashboard');
      if (boardNode && defBoard) {
        boardNode.summary = defBoard.summary;
        boardNode.techId = defBoard.techId;
        boardNode.notes = defBoard.notes;
      }

      const atlasNode = parsed.nodes.find((n) => n.id === 'projekt-atlas');
      if (atlasNode) atlasNode.techId = 'v1.0.7 · Whiteboard PWA';

      if (!parsed.edges.some((e) => e.id === 'e-board-stadionuhr')) {
        const defEdge = defaults.edges.find((e) => e.id === 'e-board-stadionuhr');
        if (defEdge) parsed.edges.push(defEdge);
      }
    }

    if (curSchema < 6) {
      ['app-dashboard', 'stadionuhr-mac', 'projekt-atlas'].forEach((id) => {
        const defNode = defaults.nodes.find((n) => n.id === id);
        const curNode = parsed.nodes.find((n) => n.id === id);
        if (curNode && defNode) {
          curNode.techId = defNode.techId;
          curNode.notes = defNode.notes;
        }
      });
      const edge = (parsed.edges || []).find((e) => e.id === 'e-board-stadionuhr');
      if (edge) {
        edge.label = '2-Wege-Sync :47821';
        edge.kind = 'auto';
      }
    }

    if (curSchema < 7) {
      ['freizeit-dashboard', 'entdeckungen', 'projekt-atlas'].forEach((id) => {
        const defNode = defaults.nodes.find((n) => n.id === id);
        const curNode = parsed.nodes.find((n) => n.id === id);
        if (curNode && defNode) {
          curNode.techId = defNode.techId;
          curNode.summary = defNode.summary;
          curNode.notes = defNode.notes;
        }
      });
    }

    if (curSchema < 8) {
      ['app-dashboard', 'freizeit-dashboard', 'board-dock-bar', 'projekt-atlas'].forEach((id) => {
        const defNode = defaults.nodes.find((n) => n.id === id);
        const curNode = parsed.nodes.find((n) => n.id === id);
        if (curNode && defNode) {
          curNode.techId = defNode.techId;
          curNode.summary = defNode.summary;
          curNode.notes = defNode.notes;
        }
      });
      ['e-dock-freizeit', 'e-freizeit-stadionuhr'].forEach((edgeId) => {
        if (!parsed.edges.some((e) => e.id === edgeId)) {
          const defEdge = defaults.edges.find((e) => e.id === edgeId);
          if (defEdge) parsed.edges.push(defEdge);
        }
      });
    }

    if (curSchema < 9) {
      ['app-dashboard', 'freizeit-dashboard', 'projekt-atlas'].forEach((id) => {
        const defNode = defaults.nodes.find((n) => n.id === id);
        const curNode = parsed.nodes.find((n) => n.id === id);
        if (curNode && defNode) {
          curNode.techId = defNode.techId;
          curNode.summary = defNode.summary;
          curNode.notes = defNode.notes;
        }
      });
    }

    if (curSchema < 10) {
      ['app-dashboard', 'freizeit-dashboard', 'projekt-atlas'].forEach((id) => {
        const defNode = defaults.nodes.find((n) => n.id === id);
        const curNode = parsed.nodes.find((n) => n.id === id);
        if (curNode && defNode) {
          curNode.techId = defNode.techId;
          curNode.summary = defNode.summary;
          curNode.notes = defNode.notes;
        }
      });
    }

    if (curSchema < 11) {
      ['app-dashboard', 'projekt-atlas'].forEach((id) => {
        const defNode = defaults.nodes.find((n) => n.id === id);
        const curNode = parsed.nodes.find((n) => n.id === id);
        if (curNode && defNode) {
          curNode.title = defNode.title;
          curNode.techId = defNode.techId;
          curNode.notes = defNode.notes;
        }
      });
    }

    if (curSchema < 12) {
      ['app-dashboard', 'freizeit-dashboard', 'board-dock-bar', 'projekt-atlas'].forEach((id) => {
        const defNode = defaults.nodes.find((n) => n.id === id);
        const curNode = parsed.nodes.find((n) => n.id === id);
        if (curNode && defNode) {
          curNode.title = defNode.title;
          curNode.url = defNode.url;
          curNode.repo = defNode.repo;
          curNode.techId = defNode.techId;
          curNode.summary = defNode.summary;
          curNode.notes = defNode.notes;
        }
      });
    }

    if (curSchema < 13) {
      if (!parsed.nodes.some((n) => n.id === 'kurvenchronik')) {
        const defKurven = defaults.nodes.find((n) => n.id === 'kurvenchronik');
        if (defKurven) parsed.nodes.push(defKurven);
      }

      // Shift Strava & Zwift down in column 2 if still at legacy defaults so Kurvenchronik fits cleanly above
      const stravaNode = parsed.nodes.find((n) => n.id === 'strava-analytics');
      if (stravaNode && stravaNode.x === 2230 && stravaNode.y === 198) stravaNode.y = 330;
      const zwiftNode = parsed.nodes.find((n) => n.id === 'kb-zwift');
      if (zwiftNode && zwiftNode.x === 2230 && zwiftNode.y === 422) zwiftNode.y = 528;

      [
        'app-dashboard',
        'freizeit-dashboard',
        'entdeckungen',
        'moppedtagebuch',
        'schichttagebuch',
        'projekt-atlas'
      ].forEach((id) => {
        const defNode = defaults.nodes.find((n) => n.id === id);
        const curNode = parsed.nodes.find((n) => n.id === id);
        if (curNode && defNode) {
          curNode.title = defNode.title;
          curNode.url = defNode.url;
          curNode.repo = defNode.repo;
          curNode.techId = defNode.techId;
          curNode.summary = defNode.summary;
          curNode.notes = defNode.notes;
        }
      });

      ['e-freizeit-kurvenchronik', 'e-mopped-kurvenchronik', 'e-kbmopped-kurvenchronik'].forEach((edgeId) => {
        if (!parsed.edges.some((e) => e.id === edgeId)) {
          const defEdge = defaults.edges.find((e) => e.id === edgeId);
          if (defEdge) parsed.edges.push(defEdge);
        }
      });

      const entEdge = (parsed.edges || []).find((e) => e.id === 'e-freizeit-entdeckungen');
      if (entEdge) entEdge.label = 'Same-Origin & Cockpit';
    }

    if (curSchema < 16) {
      [
        'gesundheitscockpit',
        'app-dashboard',
        'projekt-atlas',
        'remembers',
        'nfc-sticker',
        'moppedtagebuch',
        'kurvenchronik',
        'strava-analytics',
        'freizeit-dashboard',
        'schichttagebuch',
        'wissen-rd',
        'fallsimulator',
        'zna-navi'
      ].forEach((id) => {
        const defNode = defaults.nodes.find((n) => n.id === id);
        const curNode = parsed.nodes.find((n) => n.id === id);
        if (curNode && defNode) {
          curNode.techId = defNode.techId;
          if (id === 'kurvenchronik') curNode.notes = defNode.notes;
        }
      });
    }

    if (curSchema < 17) {
      [
        'gesundheitscockpit',
        'app-dashboard',
        'projekt-atlas',
        'remembers',
        'nfc-sticker',
        'moppedtagebuch',
        'kurvenchronik',
        'strava-analytics',
        'freizeit-dashboard',
        'entdeckungen',
        'schichttagebuch',
        'wissen-rd',
        'fallsimulator',
        'zna-navi'
      ].forEach((id) => {
        const defNode = defaults.nodes.find((n) => n.id === id);
        const curNode = parsed.nodes.find((n) => n.id === id);
        if (curNode && defNode) {
          curNode.techId = defNode.techId;
          if (['kurvenchronik', 'freizeit-dashboard', 'entdeckungen', 'moppedtagebuch'].includes(id)) {
            curNode.notes = defNode.notes;
          }
        }
      });
    }

    if (curSchema < 22) {
      const mb = parsed.islands.find((i) => i.id === 'mac-bruecken');
      if (mb) mb.h = Math.max(mb.h || 796, 982);

      // Falls älterer lokaler Stand: fehlende Karten & Verbindungen sauber ergänzen
      ['smarthome-dashboard', 'sonntags-kiosk', 'mopped-video-autopilot'].forEach((id) => {
        if (!parsed.nodes.some((n) => n.id === id)) {
          const defNode = defaults.nodes.find((n) => n.id === id);
          if (defNode) parsed.nodes.push(defNode);
        }
      });
      parsed.nodes = parsed.nodes.filter((n) => n.id !== 'idee-kiosk');

      [
        'projekt-atlas',
        'moppedtagebuch',
        'kurvenchronik',
        'freizeit-dashboard',
        'sonntags-kiosk',
        'smarthome-dashboard',
        'mopped-video-autopilot'
      ].forEach((id) => {
        const defNode = defaults.nodes.find((n) => n.id === id);
        const curNode = parsed.nodes.find((n) => n.id === id);
        if (curNode && defNode) {
          curNode.title = defNode.title;
          curNode.url = defNode.url;
          curNode.repo = defNode.repo;
          curNode.techId = defNode.techId;
          curNode.summary = defNode.summary;
          curNode.trigger = defNode.trigger;
          curNode.notes = defNode.notes;
        }
      });

      ['e-board-smarthome', 'e-freizeit-kiosk', 'e-video-autopilot-mopped'].forEach((edgeId) => {
        if (!parsed.edges.some((e) => e.id === edgeId)) {
          const defEdge = defaults.edges.find((e) => e.id === edgeId);
          if (defEdge) parsed.edges.push(defEdge);
        }
      });
    }

    if (curSchema < 25) {
      // Neue 7. Insel: Welt, Himmel & Staunen + aktualisierte Ideen-Werkstatt
      if (!parsed.islands.some((i) => i.id === 'welt-kosmos')) {
        const defIsl = defaults.islands.find((i) => i.id === 'welt-kosmos');
        if (defIsl) parsed.islands.push(defIsl);
      }
      const iw25 = parsed.islands.find((i) => i.id === 'ideen-werkstatt');
      if (iw25) {
        iw25.title = 'Ideen-Werkstatt · Nächste Projekte';
        iw25.w = Math.max(iw25.w || 960, 1296);
      }

      [
        'welt-board',
        'himmel-radar',
        'live-3d-globus',
        'idee-zeitreise-lupe',
        'idee-klang-cockpit',
        'idee-werkbank-3d'
      ].forEach((id) => {
        if (!parsed.nodes.some((n) => n.id === id)) {
          const defNode = defaults.nodes.find((n) => n.id === id);
          if (defNode) parsed.nodes.push(defNode);
        }
      });

      [
        'app-dashboard',
        'freizeit-dashboard',
        'board-dock-bar',
        'projekt-atlas',
        'idee-werkstatt',
        'idee-genuss',
        'idee-jukebox'
      ].forEach((id) => {
        const defNode = defaults.nodes.find((n) => n.id === id);
        const curNode = parsed.nodes.find((n) => n.id === id);
        if (curNode && defNode) {
          curNode.title = defNode.title;
          curNode.techId = defNode.techId;
          curNode.summary = defNode.summary;
          curNode.notes = defNode.notes;
          curNode.repo = defNode.repo;
        }
      });

      [
        'e-board-welt',
        'e-freizeit-welt',
        'e-dock-welt',
        'e-welt-radar',
        'e-welt-globus',
        'e-mopped-globus'
      ].forEach((edgeId) => {
        if (!parsed.edges.some((e) => e.id === edgeId)) {
          const defEdge = defaults.edges.find((e) => e.id === edgeId);
          if (defEdge) parsed.edges.push(defEdge);
        }
      });
    }

    if (curSchema < 26) {
      // Zeitreise-Jukebox live auf Insel welt-kosmos; Zeitreise-Lupe & Klang-Cockpit entfernt
      const wk26 = parsed.islands.find((i) => i.id === 'welt-kosmos');
      if (wk26) wk26.h = Math.max(wk26.h || 420, 610);
      const iw26 = parsed.islands.find((i) => i.id === 'ideen-werkstatt');
      if (iw26) {
        iw26.title = 'Ideen-Werkstatt · Die 3 nächsten Projekte';
        iw26.w = 960;
      }

      parsed.nodes = parsed.nodes.filter((n) => !['idee-zeitreise-lupe', 'idee-klang-cockpit', 'idee-jukebox'].includes(n.id));
      parsed.edges = parsed.edges.filter((e) => !['idee-zeitreise-lupe', 'idee-klang-cockpit', 'idee-jukebox'].includes(e.from) && !['idee-zeitreise-lupe', 'idee-klang-cockpit', 'idee-jukebox'].includes(e.to));

      if (!parsed.nodes.some((n) => n.id === 'zeitreise-jukebox')) {
        const defJuke = defaults.nodes.find((n) => n.id === 'zeitreise-jukebox');
        if (defJuke) parsed.nodes.push(defJuke);
      }

      ['welt-board', 'projekt-atlas', 'idee-werkbank-3d'].forEach((id) => {
        const defNode = defaults.nodes.find((n) => n.id === id);
        const curNode = parsed.nodes.find((n) => n.id === id);
        if (curNode && defNode) {
          curNode.techId = defNode.techId;
          curNode.notes = defNode.notes;
          if (id === 'idee-werkbank-3d') {
            curNode.x = defNode.x;
            curNode.y = defNode.y;
          }
        }
      });

      if (!parsed.edges.some((e) => e.id === 'e-welt-jukebox')) {
        const defEdge = defaults.edges.find((e) => e.id === 'e-welt-jukebox');
        if (defEdge) parsed.edges.push(defEdge);
      }
    }

    parsed.schema = window.ATLAS_SCHEMA;
    parsed.version = window.ATLAS_VERSION;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
    } catch {
      // ignore storage quota
    }
    return parsed;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return cloneDefault();
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.nodes) || !Array.isArray(parsed.islands)) {
        return cloneDefault();
      }
      return migrateStateIfNeeded(parsed);
    } catch {
      return cloneDefault();
    }
  }

  function saveState(msg) {
    try {
      const payload = {
        schema: window.ATLAS_SCHEMA,
        version: window.ATLAS_VERSION,
        savedAt: new Date().toISOString(),
        islands: data.islands,
        nodes: data.nodes,
        edges: data.edges
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      const t = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
      el.saveIndicator.textContent = `Gespeichert · ${t}`;
      if (msg) showToast(msg);
    } catch {
      showToast('Speichern im Browser nicht möglich');
    }
  }

  let toastTimer = null;
  function showToast(text) {
    el.toast.textContent = text;
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.hidden = true;
    }, 2600);
  }

  /* ---- Helpers ---- */
  function getIsland(id) {
    return data.islands.find((i) => i.id === id) || data.islands[0];
  }

  function getNode(id) {
    return data.nodes.find((n) => n.id === id);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function nodeMatchesFilter(node) {
    if (activeFilter === 'auto') {
      if (node.status !== 'auto') return false;
    } else if (activeFilter !== 'all') {
      if (node.type !== activeFilter) return false;
    }

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const hay = [
        node.title,
        node.summary,
        node.trigger,
        node.url,
        node.repo,
        node.techId,
        node.notes,
        getIsland(node.island)?.title,
        ...(node.shortcuts || [])
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }

  function getConnectedSet(nodeId) {
    const set = new Set([nodeId]);
    data.edges.forEach((e) => {
      if (e.from === nodeId) set.add(e.to);
      if (e.to === nodeId) set.add(e.from);
    });
    return set;
  }

  function updateStats() {
    const totalNodes = data.nodes.length;
    const autoCount = data.nodes.filter((n) => n.status === 'auto').length;
    const shortcutTotal = data.nodes.reduce((sum, n) => sum + (n.shortcuts ? n.shortcuts.length : 0), 0);
    el.statsSummary.textContent = `${totalNodes} Bausteine · ${autoCount} laufen automatisch · ${shortcutTotal} Apple-Kurzbefehle`;

    const ideaPill = el.filterPills.querySelector('[data-filter="idea"]');
    if (ideaPill) {
      const ideaCount = data.nodes.filter((n) => n.type === 'idea').length;
      ideaPill.textContent = `✨ Ideen (${ideaCount})`;
    }
  }

  /* ---- Rendering: Island Quick Jumps & Select ---- */
  function renderIslandControls() {
    el.islandJumps.innerHTML = data.islands
      .map(
        (isl) => `
      <button type="button" class="island-chip" data-jump-island="${isl.id}" style="--chip-color:${isl.color}" title="Zu „${escapeHtml(isl.title)}“ springen">
        <span>${escapeHtml(isl.icon)} ${escapeHtml(isl.shortTitle || isl.title.split('·')[0].trim())}</span>
      </button>`
      )
      .join('');

    el.editIsland.innerHTML = data.islands
      .map((isl) => `<option value="${isl.id}">${escapeHtml(isl.icon)} ${escapeHtml(isl.title)}</option>`)
      .join('');
  }

  /* ---- Rendering: Islands Layer ---- */
  function renderIslands() {
    const hasFilter = activeFilter !== 'all' || searchQuery.trim().length > 0;
    el.islandsLayer.innerHTML = '';

    data.islands.forEach((isl) => {
      const islandNodes = data.nodes.filter((n) => n.island === isl.id);
      const matchingCount = islandNodes.filter(nodeMatchesFilter).length;

      // Auto-expand bounds if user dragged cards beyond initial island box
      let minX = isl.x;
      let minY = isl.y;
      let maxX = isl.x + isl.w;
      let maxY = isl.y + isl.h;
      islandNodes.forEach((n) => {
        minX = Math.min(minX, n.x - 28);
        minY = Math.min(minY, n.y - 44);
        maxX = Math.max(maxX, n.x + CARD_W + 28);
        maxY = Math.max(maxY, n.y + 172);
      });

      const zone = document.createElement('div');
      zone.className = 'island-zone' + (hasFilter && matchingCount === 0 ? ' dimmed' : '');
      zone.dataset.islandId = isl.id;
      zone.style.setProperty('--island-color', isl.color);
      zone.style.left = `${minX}px`;
      zone.style.top = `${minY}px`;
      zone.style.width = `${maxX - minX}px`;
      zone.style.height = `${maxY - minY}px`;

      const header = document.createElement('div');
      header.className = 'island-header';
      header.innerHTML = `
        <span class="island-header-icon">${escapeHtml(isl.icon)}</span>
        <span class="island-header-title">${escapeHtml(isl.title)}</span>
        <span class="island-header-count">${islandNodes.length}</span>
      `;
      header.addEventListener('click', (ev) => {
        ev.stopPropagation();
        focusIsland(isl.id);
      });

      zone.appendChild(header);
      el.islandsLayer.appendChild(zone);
    });
  }

  /* ---- Rendering: Nodes Layer ---- */
  function renderNodes() {
    el.nodesLayer.innerHTML = '';
    const focusId = hoveredNodeId || selectedNodeId;
    const connectedSet = focusId ? getConnectedSet(focusId) : null;
    const hasFilter = activeFilter !== 'all' || searchQuery.trim().length > 0;

    data.nodes.forEach((node) => {
      const isl = getIsland(node.island);
      const typeInfo = TYPE_META[node.type] || TYPE_META.webapp;
      const statusInfo = STATUS_META[node.status] || STATUS_META.active;
      const matches = nodeMatchesFilter(node);

      const card = document.createElement('article');
      card.className = 'node-card';
      card.dataset.nodeId = node.id;
      card.style.left = `${node.x}px`;
      card.style.top = `${node.y}px`;
      card.style.setProperty('--node-color', isl.color);

      if (selectedNodeId === node.id) card.classList.add('selected');
      if (connectSourceId === node.id) card.classList.add('connect-source');
      if (searchQuery.trim() && matches) card.classList.add('search-match');

      if (hasFilter && !matches) {
        card.classList.add('dimmed');
      } else if (connectedSet && !connectedSet.has(node.id)) {
        card.classList.add('dimmed');
      } else if (connectedSet && connectedSet.has(node.id) && node.id !== focusId) {
        card.classList.add('connected-highlight');
      }

      const shortcutCount = node.shortcuts ? node.shortcuts.length : 0;
      const openLinkHtml = node.url
        ? `<a class="node-open-btn" href="${escapeHtml(node.url)}" target="_blank" rel="noopener" title="Öffnen: ${escapeHtml(node.url)}">↗</a>`
        : '';

      const triggerHtml = node.trigger
        ? `<div class="node-trigger-line" title="${escapeHtml(node.trigger)}">⚡ ${escapeHtml(node.trigger)}</div>`
        : '';

      card.innerHTML = `
        <div class="node-top">
          <div class="node-head">
            <span class="node-icon">${escapeHtml(node.icon || '✨')}</span>
            <h3 class="node-title">${escapeHtml(node.title)}</h3>
          </div>
          ${openLinkHtml}
        </div>
        <p class="node-desc">${escapeHtml(node.summary)}</p>
        ${triggerHtml}
        <div class="node-footer">
          <div class="node-badges">
            <span class="badge ${statusInfo.cls}">${statusInfo.label}</span>
            <span class="badge badge-type">${typeInfo.icon} ${typeInfo.label}</span>
          </div>
          ${shortcutCount > 0 ? `<span class="node-count-chip">${shortcutCount} KB</span>` : ''}
        </div>
      `;

      // Prevent card click when tapping external link
      const openBtn = card.querySelector('.node-open-btn');
      if (openBtn) {
        openBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
        openBtn.addEventListener('click', (e) => e.stopPropagation());
      }

      // Hover highlights connected chain on desktop
      card.addEventListener('mouseenter', () => {
        if (draggingNode || isPanning) return;
        hoveredNodeId = node.id;
        updateHighlightClasses();
      });
      card.addEventListener('mouseleave', () => {
        if (hoveredNodeId === node.id) {
          hoveredNodeId = null;
          updateHighlightClasses();
        }
      });

      // Pointer drag & click
      card.addEventListener('pointerdown', (ev) => onNodePointerDown(ev, node, card));

      el.nodesLayer.appendChild(card);
    });
  }

  /* ---- Rendering: Glowing Bezier Connection Lines ---- */
  function getNodeRect(nodeId) {
    const node = getNode(nodeId);
    if (!node) return null;
    const dom = el.nodesLayer.querySelector(`[data-node-id="${nodeId}"]`);
    const h = dom ? dom.offsetHeight : 142;
    return { x: node.x, y: node.y, w: CARD_W, h, cx: node.x + CARD_W / 2, cy: node.y + h / 2 };
  }

  function computeAnchorPoints(a, b) {
    const dx = b.cx - a.cx;
    const dy = b.cy - a.cy;

    let x1, y1, x2, y2, c1x, c1y, c2x, c2y;
    if (Math.abs(dx) >= Math.abs(dy)) {
      // Horizontal exit/entry
      const dir = dx >= 0 ? 1 : -1;
      x1 = dir > 0 ? a.x + a.w : a.x;
      y1 = a.cy;
      x2 = dir > 0 ? b.x : b.x + b.w;
      y2 = b.cy;
      const bend = Math.min(Math.max(Math.abs(x2 - x1) * 0.45, 55), 220);
      c1x = x1 + dir * bend;
      c1y = y1;
      c2x = x2 - dir * bend;
      c2y = y2;
    } else {
      // Vertical exit/entry
      const dir = dy >= 0 ? 1 : -1;
      x1 = a.cx;
      y1 = dir > 0 ? a.y + a.h : a.y;
      x2 = b.cx;
      y2 = dir > 0 ? b.y : b.y + b.h;
      const bend = Math.min(Math.max(Math.abs(y2 - y1) * 0.45, 50), 190);
      c1x = x1;
      c1y = y1 + dir * bend;
      c2x = x2;
      c2y = y2 - dir * bend;
    }

    // Midpoint on cubic bezier at t=0.5
    const mx = 0.125 * x1 + 0.375 * c1x + 0.375 * c2x + 0.125 * x2;
    const my = 0.125 * y1 + 0.375 * c1y + 0.375 * c2y + 0.125 * y2;

    return {
      d: `M ${x1} ${y1} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${x2} ${y2}`,
      mx,
      my
    };
  }

  function renderEdges() {
    const svgNS = 'http://www.w3.org/2000/svg';
    el.edgesGroup.innerHTML = '';
    el.edgeLabelsGroup.innerHTML = '';

    const focusId = hoveredNodeId || selectedNodeId;
    const hasFilter = activeFilter !== 'all' || searchQuery.trim().length > 0;

    data.edges.forEach((edge) => {
      const a = getNodeRect(edge.from);
      const b = getNodeRect(edge.to);
      if (!a || !b) return;

      const fromNode = getNode(edge.from);
      const toNode = getNode(edge.to);
      const isl = getIsland(fromNode.island);
      const color = edge.kind === 'planned' ? '#f472b6' : isl.color;
      const marker = edge.kind === 'planned' ? 'arrowPink' : isl.marker || 'arrowCyan';

      const { d, mx, my } = computeAnchorPoints(a, b);

      const isHighlighted = focusId && (edge.from === focusId || edge.to === focusId);
      const filterDim = hasFilter && !(nodeMatchesFilter(fromNode) && nodeMatchesFilter(toNode));
      const focusDim = focusId && !isHighlighted;
      const isDimmed = filterDim || focusDim;

      const g = document.createElementNS(svgNS, 'g');
      g.setAttribute('class', `edge-group${isHighlighted ? ' highlighted' : ''}${isDimmed ? ' dimmed' : ''}`);
      g.dataset.edgeId = edge.id;

      const glowPath = document.createElementNS(svgNS, 'path');
      glowPath.setAttribute('d', d);
      glowPath.setAttribute('class', 'edge-path-glow');
      glowPath.setAttribute('stroke', color);

      const mainPath = document.createElementNS(svgNS, 'path');
      mainPath.setAttribute('d', d);
      mainPath.setAttribute('class', `edge-path kind-${edge.kind || 'active'}`);
      mainPath.setAttribute('stroke', color);
      mainPath.setAttribute('marker-end', `url(#${marker})`);

      g.appendChild(glowPath);
      g.appendChild(mainPath);
      el.edgesGroup.appendChild(g);

      if (edge.label) {
        const lg = document.createElementNS(svgNS, 'g');
        lg.setAttribute('class', `edge-label-pill${isDimmed ? ' dimmed' : ''}`);
        const textLen = Math.max(edge.label.length * 6.3 + 16, 54);
        const rect = document.createElementNS(svgNS, 'rect');
        rect.setAttribute('x', mx - textLen / 2);
        rect.setAttribute('y', my - 10);
        rect.setAttribute('width', textLen);
        rect.setAttribute('height', 20);
        rect.setAttribute('class', 'edge-label-bg');
        rect.setAttribute('stroke', color);
        rect.setAttribute('stroke-opacity', isHighlighted ? '0.9' : '0.42');

        const txt = document.createElementNS(svgNS, 'text');
        txt.setAttribute('x', mx);
        txt.setAttribute('y', my);
        txt.setAttribute('class', 'edge-label-text');
        txt.textContent = edge.label;

        lg.appendChild(rect);
        lg.appendChild(txt);
        el.edgeLabelsGroup.appendChild(lg);
      }
    });
  }

  function updateHighlightClasses() {
    const focusId = hoveredNodeId || selectedNodeId;
    const connectedSet = focusId ? getConnectedSet(focusId) : null;
    const hasFilter = activeFilter !== 'all' || searchQuery.trim().length > 0;

    el.nodesLayer.querySelectorAll('.node-card').forEach((card) => {
      const id = card.dataset.nodeId;
      const node = getNode(id);
      if (!node) return;
      const matches = nodeMatchesFilter(node);

      card.classList.toggle('selected', selectedNodeId === id);
      card.classList.toggle('connect-source', connectSourceId === id);
      card.classList.toggle('search-match', Boolean(searchQuery.trim() && matches));

      const shouldDim = (hasFilter && !matches) || (connectedSet && !connectedSet.has(id));
      card.classList.toggle('dimmed', Boolean(shouldDim));
      card.classList.toggle('connected-highlight', Boolean(!shouldDim && connectedSet && connectedSet.has(id) && id !== focusId));
    });

    renderEdges();
  }

  /* ---- Rendering: Compact List View ---- */
  function renderListView() {
    el.listContainer.innerHTML = '';
    let totalShown = 0;

    data.islands.forEach((isl) => {
      const nodes = data.nodes.filter((n) => n.island === isl.id && nodeMatchesFilter(n));
      if (nodes.length === 0) return;
      totalShown += nodes.length;

      const block = document.createElement('section');
      block.className = 'list-island-block';
      block.innerHTML = `
        <h2 class="list-island-title" style="--island-color:${isl.color}">
          <span>${escapeHtml(isl.icon)}</span>
          <span>${escapeHtml(isl.title)}</span>
          <span class="island-header-count" style="--island-color:${isl.color}">${nodes.length}</span>
        </h2>
        <div class="list-cards-grid"></div>
      `;

      const grid = block.querySelector('.list-cards-grid');
      nodes.forEach((node) => {
        const typeInfo = TYPE_META[node.type] || TYPE_META.webapp;
        const statusInfo = STATUS_META[node.status] || STATUS_META.active;
        const card = document.createElement('article');
        card.className = 'list-card';
        card.style.setProperty('--node-color', isl.color);

        const kbPreview =
          node.shortcuts && node.shortcuts.length
            ? `<div class="shortcut-tags">${node.shortcuts
                .map((s) => `<span class="shortcut-tag">${escapeHtml(s)}</span>`)
                .join('')}</div>`
            : '';

        card.innerHTML = `
          <div class="node-top">
            <div class="node-head">
              <span class="node-icon">${escapeHtml(node.icon || '✨')}</span>
              <h3 class="node-title">${escapeHtml(node.title)}</h3>
            </div>
            ${
              node.url
                ? `<a class="node-open-btn" href="${escapeHtml(node.url)}" target="_blank" rel="noopener" title="Öffnen">↗</a>`
                : ''
            }
          </div>
          <p class="node-desc">${escapeHtml(node.summary)}</p>
          ${node.trigger ? `<div class="node-trigger-line">⚡ ${escapeHtml(node.trigger)}</div>` : ''}
          ${kbPreview}
          <div class="node-footer">
            <div class="node-badges">
              <span class="badge ${statusInfo.cls}">${statusInfo.label}</span>
              <span class="badge badge-type">${typeInfo.icon} ${typeInfo.label}</span>
            </div>
            <span class="node-count-chip">${escapeHtml(node.techId || '')}</span>
          </div>
        `;

        const openBtn = card.querySelector('.node-open-btn');
        if (openBtn) openBtn.addEventListener('click', (e) => e.stopPropagation());

        card.addEventListener('click', () => {
          openInspector(node.id);
        });

        grid.appendChild(card);
      });

      el.listContainer.appendChild(block);
    });

    if (totalShown === 0) {
      el.listContainer.innerHTML = `
        <div style="text-align:center; padding:60px 20px; color:var(--text-secondary);">
          <p style="font-size:1.1rem; margin-bottom:8px;">Keine passenden Einträge gefunden.</p>
          <p style="font-size:0.84rem; color:var(--text-muted);">Filter oder Suchbegriff oben zurücksetzen.</p>
        </div>
      `;
    }
  }

  /* ---- Full Render Cycle ---- */
  function renderAll() {
    updateStats();
    renderIslandControls();
    renderIslands();
    renderNodes();
    renderEdges();
    if (viewMode === 'list') renderListView();
    drawMinimap();
  }

  /* ---- Camera Transform & Smooth Pan/Zoom ---- */
  function applyCamera() {
    el.boardWorld.style.transform = `translate3d(${cam.x}px, ${cam.y}px, 0) scale(${cam.scale})`;
    const gridStep = Math.max(12, 28 * cam.scale);
    el.boardGrid.style.backgroundSize = `${gridStep}px ${gridStep}px`;
    el.boardGrid.style.backgroundPosition = `${cam.x % gridStep}px ${cam.y % gridStep}px`;
    el.zoomReadout.textContent = `${Math.round(cam.scale * 100)}%`;
    drawMinimap();
  }

  let animFrame = null;
  function animateCameraTo(targetX, targetY, targetScale, duration = 340) {
    if (animFrame) cancelAnimationFrame(animFrame);
    const start = { ...cam };
    const t0 = performance.now();

    function step(now) {
      const p = Math.min(1, (now - t0) / duration);
      const ease = 1 - Math.pow(1 - p, 3);
      cam.x = start.x + (targetX - start.x) * ease;
      cam.y = start.y + (targetY - start.y) * ease;
      cam.scale = start.scale + (targetScale - start.scale) * ease;
      applyCamera();
      if (p < 1) animFrame = requestAnimationFrame(step);
    }
    animFrame = requestAnimationFrame(step);
  }

  function getContentBounds() {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    data.islands.forEach((isl) => {
      minX = Math.min(minX, isl.x);
      minY = Math.min(minY, isl.y - 24);
      maxX = Math.max(maxX, isl.x + isl.w);
      maxY = Math.max(maxY, isl.y + isl.h);
    });
    data.nodes.forEach((n) => {
      minX = Math.min(minX, n.x - 20);
      minY = Math.min(minY, n.y - 20);
      maxX = Math.max(maxX, n.x + CARD_W + 20);
      maxY = Math.max(maxY, n.y + 170);
    });
    if (!isFinite(minX)) return { minX: 0, minY: 0, maxX: 1600, maxY: 1000 };
    return { minX, minY, maxX, maxY };
  }

  function fitToScreen(animate = true) {
    const rect = el.boardViewport.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const b = getContentBounds();
    const padX = rect.width < 720 ? 22 : 44;
    const padTop = rect.width < 720 ? 24 : 36;
    const padBottom = rect.width > 1020 ? 105 : 64;
    const bw = b.maxX - b.minX;
    const bh = b.maxY - b.minY;
    const availW = Math.max(200, rect.width - padX * 2);
    const availH = Math.max(200, rect.height - padTop - padBottom);
    const scale = Math.min(Math.max(Math.min(availW / bw, availH / bh), MIN_ZOOM), 1.05);
    const tx = padX + (availW - bw * scale) / 2 - b.minX * scale;
    const ty = padTop + (availH - bh * scale) / 2 - b.minY * scale;

    if (animate) {
      animateCameraTo(tx, ty, scale);
    } else {
      cam = { x: tx, y: ty, scale };
      applyCamera();
    }
  }

  function fitToNodes(nodesList, animate = true) {
    const rect = el.boardViewport.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    if (!nodesList || nodesList.length === 0) return;

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    nodesList.forEach((n) => {
      const dom = el.nodesLayer.querySelector(`[data-node-id="${n.id}"]`);
      const h = dom ? dom.offsetHeight : 148;
      minX = Math.min(minX, n.x - 28);
      minY = Math.min(minY, n.y - 42);
      maxX = Math.max(maxX, n.x + CARD_W + 28);
      maxY = Math.max(maxY, n.y + h + 28);
    });

    const padX = rect.width < 720 ? 22 : 52;
    const padTop = rect.width < 720 ? 26 : 44;
    const padBottom = rect.width > 1020 ? 105 : 68;
    const bw = Math.max(CARD_W + 60, maxX - minX);
    const bh = Math.max(180, maxY - minY);
    const availW = Math.max(200, rect.width - padX * 2);
    const availH = Math.max(200, rect.height - padTop - padBottom);
    const scale = Math.min(Math.max(Math.min(availW / bw, availH / bh), MIN_ZOOM), 1.08);
    const tx = padX + (availW - bw * scale) / 2 - minX * scale;
    const ty = padTop + (availH - bh * scale) / 2 - minY * scale;

    if (animate) {
      animateCameraTo(tx, ty, scale);
    } else {
      cam = { x: tx, y: ty, scale };
      applyCamera();
    }
  }

  function focusMatchingNodes(animate = true) {
    if (viewMode !== 'board') return;
    const hasFilter = activeFilter !== 'all' || searchQuery.trim().length > 0;
    if (!hasFilter) {
      fitToScreen(animate);
      return;
    }
    const matching = data.nodes.filter(nodeMatchesFilter);
    if (matching.length === 1) {
      centerOnNode(matching[0].id);
    } else if (matching.length > 1) {
      fitToNodes(matching, animate);
    }
  }

  function focusIsland(islandId) {
    if (viewMode !== 'board') setViewMode('board');
    // If an active filter would completely dim this island, reset filter to 'all' so the island is clearly visible
    if (activeFilter !== 'all') {
      const hasVisibleInIsland = data.nodes.some((n) => n.island === islandId && nodeMatchesFilter(n));
      if (!hasVisibleInIsland) {
        activeFilter = 'all';
        el.filterPills.querySelectorAll('.pill').forEach((p) => p.classList.toggle('active', p.dataset.filter === 'all'));
        renderAll();
      }
    }
    const isl = getIsland(islandId);
    if (!isl) return;
    const rect = el.boardViewport.getBoundingClientRect();
    const pad = rect.width < 720 ? 26 : 64;
    const scale = Math.min(
      Math.max(Math.min((rect.width - pad * 2) / isl.w, (rect.height - pad * 2) / isl.h), MIN_ZOOM),
      1.15
    );
    const tx = (rect.width - isl.w * scale) / 2 - isl.x * scale;
    const ty = (rect.height - isl.h * scale) / 2 - isl.y * scale;
    animateCameraTo(tx, ty, scale);
  }

  function centerOnNode(nodeId) {
    if (viewMode !== 'board') setViewMode('board');
    const node = getNode(nodeId);
    if (!node) return;
    const rect = el.boardViewport.getBoundingClientRect();
    const targetScale = Math.max(cam.scale, 0.92);
    const drawerOffset = !el.inspector.hidden && rect.width > 720 ? 195 : 0;
    const tx = (rect.width - drawerOffset) / 2 - (node.x + CARD_W / 2) * targetScale;
    const ty = rect.height / 2 - (node.y + 72) * targetScale;
    animateCameraTo(tx, ty, targetScale);
  }

  function zoomAt(clientX, clientY, factor) {
    const rect = el.boardViewport.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const newScale = Math.min(Math.max(cam.scale * factor, MIN_ZOOM), MAX_ZOOM);
    const ratio = newScale / cam.scale;
    cam.x = px - (px - cam.x) * ratio;
    cam.y = py - (py - cam.y) * ratio;
    cam.scale = newScale;
    applyCamera();
  }

  /* ---- Minimap ---- */
  function drawMinimap() {
    const canvas = el.minimapCanvas;
    if (!canvas || canvas.offsetParent === null) return;
    const ctx = canvas.getContext('2d');
    const cw = canvas.width;
    const ch = canvas.height;
    ctx.clearRect(0, 0, cw, ch);

    const b = getContentBounds();
    const pad = 60;
    const minX = b.minX - pad;
    const minY = b.minY - pad;
    const worldW = b.maxX - b.minX + pad * 2;
    const worldH = b.maxY - b.minY + pad * 2;
    const s = Math.min(cw / worldW, ch / worldH);
    const ox = (cw - worldW * s) / 2 - minX * s;
    const oy = (ch - worldH * s) / 2 - minY * s;

    // Store transform for click-to-jump
    canvas._mapTransform = { s, ox, oy };

    // Islands
    data.islands.forEach((isl) => {
      ctx.fillStyle = `${isl.color}22`;
      ctx.strokeStyle = `${isl.color}88`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(isl.x * s + ox, isl.y * s + oy, isl.w * s, isl.h * s, 4);
      ctx.fill();
      ctx.stroke();
    });

    // Nodes
    data.nodes.forEach((n) => {
      const isl = getIsland(n.island);
      ctx.fillStyle = n.id === selectedNodeId ? '#ffffff' : isl.color;
      ctx.fillRect(n.x * s + ox, n.y * s + oy, Math.max(4, CARD_W * s), Math.max(3, 130 * s));
    });

    // Current Viewport box
    const rect = el.boardViewport.getBoundingClientRect();
    const vx = (-cam.x / cam.scale) * s + ox;
    const vy = (-cam.y / cam.scale) * s + oy;
    const vw = (rect.width / cam.scale) * s;
    const vh = (rect.height / cam.scale) * s;

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
    ctx.fillRect(vx, vy, vw, vh);
    ctx.strokeRect(vx, vy, vw, vh);
  }

  function jumpFromMinimap(ev) {
    const canvas = el.minimapCanvas;
    if (!canvas._mapTransform) return;
    const { s, ox, oy } = canvas._mapTransform;
    const cRect = canvas.getBoundingClientRect();
    const wx = (ev.clientX - cRect.left - ox) / s;
    const wy = (ev.clientY - cRect.top - oy) / s;
    const vRect = el.boardViewport.getBoundingClientRect();
    cam.x = vRect.width / 2 - wx * cam.scale;
    cam.y = vRect.height / 2 - wy * cam.scale;
    applyCamera();
  }

  /* ---- Pointer Interactions: Pan, Pinch-Zoom, Card Drag ---- */
  function onNodePointerDown(ev, node, cardEl) {
    if (ev.button !== 0 && ev.pointerType === 'mouse') return;
    ev.stopPropagation();

    if (connectMode) {
      handleConnectNodeClick(node.id);
      return;
    }

    cardEl.setPointerCapture(ev.pointerId);
    draggingNode = {
      id: node.id,
      cardEl,
      pointerId: ev.pointerId,
      startClientX: ev.clientX,
      startClientY: ev.clientY,
      origX: node.x,
      origY: node.y,
      moved: false
    };
  }

  el.boardViewport.addEventListener('pointerdown', (ev) => {
    if (ev.target.closest('.hud-controls, .hud-legend, .minimap-wrap, .island-header')) return;
    activeTouches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });

    if (activeTouches.size === 2) {
      isPanning = false;
      draggingNode = null;
      const pts = [...activeTouches.values()];
      pinchStart = {
        dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y),
        midX: (pts[0].x + pts[1].x) / 2,
        midY: (pts[0].y + pts[1].y) / 2,
        cam: { ...cam }
      };
      return;
    }

    if (ev.button !== 0 && ev.pointerType === 'mouse') return;
    isPanning = true;
    panStart = { x: ev.clientX, y: ev.clientY, camX: cam.x, camY: cam.y, moved: false };
    el.boardViewport.classList.add('panning');
    el.boardViewport.setPointerCapture(ev.pointerId);
  });

  window.addEventListener('pointermove', (ev) => {
    if (activeTouches.has(ev.pointerId)) {
      activeTouches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    }

    // Two-finger pinch zoom
    if (activeTouches.size === 2 && pinchStart) {
      const pts = [...activeTouches.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const rect = el.boardViewport.getBoundingClientRect();
      const newScale = Math.min(Math.max(pinchStart.cam.scale * (dist / pinchStart.dist), MIN_ZOOM), MAX_ZOOM);
      const ratio = newScale / pinchStart.cam.scale;
      const px = pinchStart.midX - rect.left;
      const py = pinchStart.midY - rect.top;
      cam.scale = newScale;
      cam.x = px - (px - pinchStart.cam.x) * ratio + (midX - pinchStart.midX);
      cam.y = py - (py - pinchStart.cam.y) * ratio + (midY - pinchStart.midY);
      applyCamera();
      return;
    }

    // Card Dragging
    if (draggingNode && draggingNode.pointerId === ev.pointerId) {
      const dx = ev.clientX - draggingNode.startClientX;
      const dy = ev.clientY - draggingNode.startClientY;
      if (!draggingNode.moved && Math.hypot(dx, dy) > 6) {
        if (!dragUnlocked) return;
        draggingNode.moved = true;
        draggingNode.cardEl.classList.add('dragging');
      }
      if (draggingNode.moved && dragUnlocked) {
        const node = getNode(draggingNode.id);
        if (!node) return;
        const nx = Math.round((draggingNode.origX + dx / cam.scale) / GRID_SNAP) * GRID_SNAP;
        const ny = Math.round((draggingNode.origY + dy / cam.scale) / GRID_SNAP) * GRID_SNAP;
        node.x = Math.max(20, Math.min(WORLD_W - CARD_W - 20, nx));
        node.y = Math.max(20, Math.min(WORLD_H - 180, ny));
        draggingNode.cardEl.style.left = `${node.x}px`;
        draggingNode.cardEl.style.top = `${node.y}px`;
        renderEdges();
        drawMinimap();
      }
      return;
    }

    // Canvas Panning
    if (isPanning) {
      const dx = ev.clientX - panStart.x;
      const dy = ev.clientY - panStart.y;
      if (Math.hypot(dx, dy) > 4) panStart.moved = true;
      cam.x = panStart.camX + dx;
      cam.y = panStart.camY + dy;
      applyCamera();
    }
  });

  window.addEventListener('pointerup', (ev) => {
    activeTouches.delete(ev.pointerId);
    if (activeTouches.size < 2) pinchStart = null;

    if (draggingNode && draggingNode.pointerId === ev.pointerId) {
      const d = draggingNode;
      draggingNode = null;
      d.cardEl.classList.remove('dragging');
      if (d.moved) {
        renderIslands();
        renderEdges();
        saveState();
      } else {
        openInspector(d.id);
      }
      return;
    }

    if (isPanning) {
      isPanning = false;
      el.boardViewport.classList.remove('panning');
      if (!panStart.moved && !connectMode && ev.target === el.boardViewport) {
        closeInspector();
      }
    }
  });

  // Wheel / Trackpad Zoom
  el.boardViewport.addEventListener(
    'wheel',
    (ev) => {
      ev.preventDefault();
      if (ev.ctrlKey || Math.abs(ev.deltaY) >= Math.abs(ev.deltaX)) {
        const factor = ev.deltaY < 0 ? 1.09 : 0.915;
        zoomAt(ev.clientX, ev.clientY, factor);
      } else {
        cam.x -= ev.deltaX;
        cam.y -= ev.deltaY;
        applyCamera();
      }
    },
    { passive: false }
  );

  // Minimap Click & Drag
  let minimapDragging = false;
  el.minimapCanvas.addEventListener('pointerdown', (ev) => {
    ev.stopPropagation();
    minimapDragging = true;
    el.minimapCanvas.setPointerCapture(ev.pointerId);
    jumpFromMinimap(ev);
  });
  el.minimapCanvas.addEventListener('pointermove', (ev) => {
    if (minimapDragging) jumpFromMinimap(ev);
  });
  el.minimapCanvas.addEventListener('pointerup', () => {
    minimapDragging = false;
  });

  /* ---- Inspector & Inline Editor ---- */
  function openInspector(nodeId) {
    const node = getNode(nodeId);
    if (!node) return;
    selectedNodeId = nodeId;
    el.inspEditForm.hidden = true;
    el.inspViewBody.hidden = false;
    el.inspector.hidden = false;

    const isl = getIsland(node.island);
    const typeInfo = TYPE_META[node.type] || TYPE_META.webapp;
    const statusInfo = STATUS_META[node.status] || STATUS_META.active;

    el.inspIcon.textContent = node.icon || '✨';
    el.inspIcon.style.borderColor = `${isl.color}66`;
    el.inspTitle.textContent = node.title;
    el.inspBadges.innerHTML = `
      <span class="badge ${statusInfo.cls}">${statusInfo.full}</span>
      <span class="badge badge-type">${typeInfo.icon} ${typeInfo.label}</span>
      <span class="badge badge-type" style="border-color:${isl.color}66; color:${isl.color}">${escapeHtml(isl.icon)} ${escapeHtml(isl.title.split('·')[0].trim())}</span>
    `;

    el.inspSummary.textContent = node.summary || 'Keine Beschreibung hinterlegt.';

    // Quick Actions (Live URL)
    el.inspQuickActions.innerHTML = '';
    if (node.url) {
      el.inspQuickActions.innerHTML = `
        <a class="action-btn primary full-width" href="${escapeHtml(node.url)}" target="_blank" rel="noopener">
          ↗ Live öffnen (${escapeHtml(node.url.replace(/^https?:\/\//, '').replace(/\/$/, ''))})
        </a>
      `;
    }

    // Trigger
    if (node.trigger) {
      el.inspTriggerSection.hidden = false;
      el.inspTrigger.textContent = node.trigger;
    } else {
      el.inspTriggerSection.hidden = true;
    }

    // Shortcuts
    if (node.shortcuts && node.shortcuts.length > 0) {
      el.inspShortcutsSection.hidden = false;
      el.inspShortcutCount.textContent = String(node.shortcuts.length);
      el.inspShortcuts.innerHTML = node.shortcuts
        .map((s) => `<span class="shortcut-tag">📱 ${escapeHtml(s)}</span>`)
        .join('');
    } else {
      el.inspShortcutsSection.hidden = true;
    }

    // Meta
    const metaRows = [];
    if (node.techId) metaRows.push(['Kennung', node.techId]);
    if (node.repo) metaRows.push(['Quelle / Repo', node.repo]);
    if (node.url) metaRows.push(['Adresse', node.url]);
    metaRows.push(['Position', `X ${Math.round(node.x)} · Y ${Math.round(node.y)}`]);
    el.inspMeta.innerHTML = metaRows
      .map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd>`)
      .join('');

    // Connections
    const conns = data.edges.filter((e) => e.from === node.id || e.to === node.id);
    if (conns.length === 0) {
      el.inspConnections.innerHTML = `<p style="font-size:0.78rem; color:var(--text-muted);">Noch keine Verbindungen gezogen.</p>`;
    } else {
      el.inspConnections.innerHTML = conns
        .map((e) => {
          const isOut = e.from === node.id;
          const other = getNode(isOut ? e.to : e.from);
          if (!other) return '';
          const dirLabel = isOut ? '→ sendet / startet' : '← kommt von';
          return `
            <div class="conn-item">
              <button type="button" class="conn-jump" data-jump-node="${other.id}">
                <strong>${escapeHtml(other.icon)} ${escapeHtml(other.title)}</strong>
                <span class="conn-label-sub">${dirLabel} · ${escapeHtml(e.label || 'Verknüpft')}</span>
              </button>
              <button type="button" class="conn-remove" data-del-edge="${e.id}" title="Verbindung entfernen">×</button>
            </div>
          `;
        })
        .join('');
    }

    // Notes
    el.inspNotes.textContent = node.notes || 'Noch keine persönlichen Notizen – klicke unten auf „Bearbeiten“, um welche hinzuzufügen.';

    updateHighlightClasses();
  }

  function closeInspector() {
    selectedNodeId = null;
    el.inspector.hidden = true;
    updateHighlightClasses();
  }

  function openEditForm(node) {
    const isNew = !node;
    el.inspector.hidden = false;
    el.inspViewBody.hidden = true;
    el.inspEditForm.hidden = false;

    el.inspIcon.textContent = isNew ? '➕' : node.icon || '✨';
    el.inspTitle.textContent = isNew ? 'Neue Karte anlegen' : `Bearbeiten: ${node.title}`;
    el.inspBadges.innerHTML = `<span class="badge badge-type">${isNew ? 'Neu auf dem Whiteboard' : 'Änderungen werden lokal gespeichert'}</span>`;

    el.editId.value = isNew ? '' : node.id;
    el.editIcon.value = isNew ? '✨' : node.icon || '✨';
    el.editIsland.value = isNew ? data.islands[0].id : node.island;
    el.editTitle.value = isNew ? '' : node.title;
    el.editType.value = isNew ? 'webapp' : node.type;
    el.editStatus.value = isNew ? 'active' : node.status;
    el.editSummary.value = isNew ? '' : node.summary || '';
    el.editTrigger.value = isNew ? '' : node.trigger || '';
    el.editUrl.value = isNew ? '' : node.url || '';
    el.editRepo.value = isNew ? '' : node.repo || '';
    el.editTechId.value = isNew ? '' : node.techId || '';
    el.editShortcuts.value = isNew ? '' : (node.shortcuts || []).join(', ');
    el.editNotes.value = isNew ? '' : node.notes || '';

    el.editTitle.focus();
  }

  el.inspEditForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const id = el.editId.value;
    const shortcuts = el.editShortcuts.value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (id) {
      const node = getNode(id);
      if (node) {
        node.icon = el.editIcon.value.trim() || '✨';
        node.island = el.editIsland.value;
        node.title = el.editTitle.value.trim();
        node.type = el.editType.value;
        node.status = el.editStatus.value;
        node.summary = el.editSummary.value.trim();
        node.trigger = el.editTrigger.value.trim();
        node.url = el.editUrl.value.trim();
        node.repo = el.editRepo.value.trim();
        node.techId = el.editTechId.value.trim();
        node.shortcuts = shortcuts;
        node.notes = el.editNotes.value.trim();
      }
      renderAll();
      openInspector(id);
      saveState('Änderungen gespeichert ✓');
    } else {
      const isl = getIsland(el.editIsland.value);
      const existingInIsl = data.nodes.filter((n) => n.island === isl.id);
      const offset = (existingInIsl.length % 4) * 32;
      const newNode = {
        id: 'card-' + Date.now().toString(36),
        island: isl.id,
        icon: el.editIcon.value.trim() || '✨',
        title: el.editTitle.value.trim(),
        type: el.editType.value,
        status: el.editStatus.value,
        x: Math.round((isl.x + 48 + offset) / GRID_SNAP) * GRID_SNAP,
        y: Math.round((isl.y + 80 + offset) / GRID_SNAP) * GRID_SNAP,
        summary: el.editSummary.value.trim(),
        trigger: el.editTrigger.value.trim(),
        url: el.editUrl.value.trim(),
        repo: el.editRepo.value.trim(),
        techId: el.editTechId.value.trim(),
        shortcuts,
        notes: el.editNotes.value.trim()
      };
      data.nodes.push(newNode);
      renderAll();
      openInspector(newNode.id);
      centerOnNode(newNode.id);
      saveState(`„${newNode.title}“ angelegt ✓`);
    }
  });

  /* ---- Connect Mode (Draw New Edges) ---- */
  function startConnectMode(preselectedSourceId = null) {
    if (viewMode !== 'board') setViewMode('board');
    connectMode = true;
    connectSourceId = preselectedSourceId;
    el.btnConnectMode.classList.add('active-mode');
    el.boardViewport.classList.add('connect-cursor');
    el.connectBanner.hidden = false;

    if (connectSourceId) {
      const src = getNode(connectSourceId);
      el.connectBannerText.innerHTML = `Verbinde von <strong>${escapeHtml(src?.title || '')}</strong> → klicke jetzt die <strong>Ziel-Karte</strong> an.`;
      el.inspector.hidden = true;
    } else {
      el.connectBannerText.innerHTML = 'Verbindungs-Modus aktiv: Klicke zuerst die <strong>Quell-Karte</strong> an.';
    }
    updateHighlightClasses();
  }

  function stopConnectMode() {
    connectMode = false;
    connectSourceId = null;
    pendingConnectTargetId = null;
    el.btnConnectMode.classList.remove('active-mode');
    el.boardViewport.classList.remove('connect-cursor');
    el.connectBanner.hidden = true;
    el.connectModal.hidden = true;
    updateHighlightClasses();
  }

  function handleConnectNodeClick(nodeId) {
    if (!connectSourceId) {
      connectSourceId = nodeId;
      const src = getNode(nodeId);
      el.connectBannerText.innerHTML = `Verbinde von <strong>${escapeHtml(src.title)}</strong> → klicke jetzt die <strong>Ziel-Karte</strong> an.`;
      updateHighlightClasses();
      return;
    }
    if (connectSourceId === nodeId) {
      showToast('Bitte eine andere Ziel-Karte auswählen');
      return;
    }
    pendingConnectTargetId = nodeId;
    const src = getNode(connectSourceId);
    const dst = getNode(nodeId);
    el.connectPairPreview.innerHTML = `<strong>${escapeHtml(src.icon)} ${escapeHtml(src.title)}</strong> → <strong>${escapeHtml(dst.icon)} ${escapeHtml(dst.title)}</strong>`;
    el.connLabelInput.value = '';
    el.connKindSelect.value = src.status === 'auto' ? 'auto' : dst.type === 'idea' || src.type === 'idea' ? 'planned' : 'active';
    el.connectModal.hidden = false;
    el.connLabelInput.focus();
  }

  el.connectForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (!connectSourceId || !pendingConnectTargetId) return;
    const newEdge = {
      id: 'edge-' + Date.now().toString(36),
      from: connectSourceId,
      to: pendingConnectTargetId,
      label: el.connLabelInput.value.trim(),
      kind: el.connKindSelect.value
    };
    data.edges.push(newEdge);
    const openBackId = connectSourceId;
    stopConnectMode();
    renderAll();
    openInspector(openBackId);
    saveState('Verbindung erstellt ✓');
  });

  /* ---- View Switch, Filter & Search Events ---- */
  function setViewMode(mode) {
    viewMode = mode;
    el.viewBtns.forEach((b) => {
      const active = b.dataset.view === mode;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', String(active));
    });
    el.boardViewport.hidden = mode !== 'board';
    el.listView.hidden = mode !== 'list';
    if (mode === 'list') {
      renderListView();
    } else {
      requestAnimationFrame(() => {
        renderEdges();
        drawMinimap();
      });
    }
  }

  el.viewBtns.forEach((btn) => {
    btn.addEventListener('click', () => setViewMode(btn.dataset.view));
  });

  el.filterPills.addEventListener('click', (ev) => {
    const pill = ev.target.closest('.pill');
    if (!pill) return;
    activeFilter = pill.dataset.filter;
    el.filterPills.querySelectorAll('.pill').forEach((p) => p.classList.toggle('active', p === pill));
    renderAll();
    if (viewMode === 'board') {
      requestAnimationFrame(() => focusMatchingNodes(true));
    }
  });

  el.islandJumps.addEventListener('click', (ev) => {
    const chip = ev.target.closest('[data-jump-island]');
    if (!chip) return;
    focusIsland(chip.dataset.jumpIsland);
  });

  let searchFocusTimer = null;
  el.searchInput.addEventListener('input', () => {
    searchQuery = el.searchInput.value;
    el.searchClear.hidden = searchQuery.length === 0;
    renderAll();
    clearTimeout(searchFocusTimer);
    if (viewMode === 'board') {
      searchFocusTimer = setTimeout(() => focusMatchingNodes(true), 240);
    }
  });

  el.searchClear.addEventListener('click', () => {
    el.searchInput.value = '';
    searchQuery = '';
    el.searchClear.hidden = true;
    renderAll();
    if (viewMode === 'board') focusMatchingNodes(true);
    el.searchInput.focus();
  });

  /* ---- Toolbar & Inspector Button Bindings ---- */
  el.btnNewCard.addEventListener('click', () => openEditForm(null));
  el.btnConnectMode.addEventListener('click', () => (connectMode ? stopConnectMode() : startConnectMode()));
  el.btnCancelConnect.addEventListener('click', stopConnectMode);
  el.btnCloseConnectModal.addEventListener('click', stopConnectMode);
  el.btnCancelConnModal.addEventListener('click', stopConnectMode);

  el.btnEditLock.addEventListener('click', () => {
    dragUnlocked = !dragUnlocked;
    el.lockIcon.textContent = dragUnlocked ? '🔓' : '🔒';
    el.lockLabel.textContent = dragUnlocked ? 'Verschieben' : 'Gesperrt';
    el.btnEditLock.classList.toggle('active-mode', !dragUnlocked);
    showToast(dragUnlocked ? 'Karten können frei verschoben werden' : 'Karten-Positionen gesperrt (nur Schwenken)');
  });

  el.btnCloseInspector.addEventListener('click', closeInspector);
  el.btnEditCard.addEventListener('click', () => {
    if (selectedNodeId) openEditForm(getNode(selectedNodeId));
  });
  el.btnCancelEdit.addEventListener('click', () => {
    if (selectedNodeId) {
      openInspector(selectedNodeId);
    } else {
      closeInspector();
    }
  });
  el.btnCenterCard.addEventListener('click', () => {
    if (selectedNodeId) centerOnNode(selectedNodeId);
  });
  el.btnAddConnFromInsp.addEventListener('click', () => {
    if (selectedNodeId) startConnectMode(selectedNodeId);
  });

  el.btnDeleteCard.addEventListener('click', () => {
    if (!selectedNodeId) return;
    const node = getNode(selectedNodeId);
    if (!node) return;
    if (!confirm(`Karte „${node.title}“ wirklich von der Landkarte entfernen?`)) return;
    data.nodes = data.nodes.filter((n) => n.id !== selectedNodeId);
    data.edges = data.edges.filter((e) => e.from !== selectedNodeId && e.to !== selectedNodeId);
    closeInspector();
    renderAll();
    saveState(`„${node.title}“ entfernt`);
  });

  el.inspConnections.addEventListener('click', (ev) => {
    const jump = ev.target.closest('[data-jump-node]');
    if (jump) {
      const targetId = jump.dataset.jumpNode;
      openInspector(targetId);
      centerOnNode(targetId);
      return;
    }
    const del = ev.target.closest('[data-del-edge]');
    if (del) {
      const edgeId = del.dataset.delEdge;
      data.edges = data.edges.filter((e) => e.id !== edgeId);
      renderAll();
      if (selectedNodeId) openInspector(selectedNodeId);
      saveState('Verbindung entfernt');
    }
  });

  // Zoom Buttons
  el.btnZoomIn.addEventListener('click', () => {
    const r = el.boardViewport.getBoundingClientRect();
    zoomAt(r.left + r.width / 2, r.top + r.height / 2, 1.2);
  });
  el.btnZoomOut.addEventListener('click', () => {
    const r = el.boardViewport.getBoundingClientRect();
    zoomAt(r.left + r.width / 2, r.top + r.height / 2, 0.82);
  });
  el.btnFitAll.addEventListener('click', () => fitToScreen(true));

  /* ---- Backup Modal (Export / Import / Reset) ---- */
  el.btnBackup.addEventListener('click', () => (el.backupModal.hidden = false));
  el.btnCloseBackup.addEventListener('click', () => (el.backupModal.hidden = true));
  el.backupModal.addEventListener('click', (ev) => {
    if (ev.target === el.backupModal) el.backupModal.hidden = true;
  });

  el.btnExportJson.addEventListener('click', () => {
    const payload = {
      schema: window.ATLAS_SCHEMA,
      version: window.ATLAS_VERSION,
      exportedAt: new Date().toISOString(),
      islands: data.islands,
      nodes: data.nodes,
      edges: data.edges
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `projekt-atlas-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('JSON-Sicherung heruntergeladen ✓');
  });

  el.inputImportJson.addEventListener('change', (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!Array.isArray(parsed.nodes) || !Array.isArray(parsed.islands)) {
          throw new Error('Ungültiges Format');
        }
        data = {
          islands: parsed.islands,
          nodes: parsed.nodes,
          edges: Array.isArray(parsed.edges) ? parsed.edges : []
        };
        el.backupModal.hidden = true;
        closeInspector();
        renderAll();
        fitToScreen(true);
        saveState('Sicherung erfolgreich geladen ✓');
      } catch {
        showToast('Datei konnte nicht gelesen werden');
      }
    };
    reader.readAsText(file);
    ev.target.value = '';
  });

  el.btnResetLayout.addEventListener('click', () => {
    if (!confirm(`Alle eigenen Änderungen verwerfen und die Standard-Landkarte (v${window.ATLAS_VERSION}) wiederherstellen?`)) return;
    localStorage.removeItem(STORAGE_KEY);
    data = cloneDefault();
    el.backupModal.hidden = true;
    closeInspector();
    renderAll();
    fitToScreen(true);
    showToast('Standard-Landkarte wiederhergestellt ✓');
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      if (connectMode) stopConnectMode();
      else if (!el.backupModal.hidden) el.backupModal.hidden = true;
      else if (!el.inspector.hidden) closeInspector();
    }
    if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'k') {
      ev.preventDefault();
      el.searchInput.focus();
    }
  });

  window.addEventListener('resize', () => {
    drawMinimap();
  });

  /* ---- Version Update Check ---- */
  async function applyUpdateAndReload() {
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.update().catch(() => {})));
      }
    } catch {}
    const u = new URL(window.location.href);
    u.searchParams.set('_r', String(Date.now()));
    window.location.replace(u.toString());
  }

  async function checkForUpdate(manual = false) {
    try {
      const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const info = await res.json();
      const remoteVer = info && typeof info.version === 'string' ? info.version.trim() : '';
      if (remoteVer && remoteVer !== String(window.ATLAS_VERSION)) {
        showToast(`Neue Version v${remoteVer} gefunden – wird geladen…`);
        setTimeout(applyUpdateAndReload, 500);
      } else if (manual) {
        showToast(`✓ Projekt-Atlas v${window.ATLAS_VERSION} ist aktuell!`);
      }
    } catch {
      if (manual) showToast(`Installiert: v${window.ATLAS_VERSION} (Update-Check offline nicht möglich)`);
    }
  }

  /* ---- Bootstrap ---- */
  function init() {
    el.headerVersion.textContent = `v${window.ATLAS_VERSION}`;
    el.footerVersion.textContent = `v${window.ATLAS_VERSION}`;
    [el.headerVersion, el.footerVersion].forEach((node) => {
      if (!node) return;
      node.style.cursor = 'pointer';
      node.setAttribute('role', 'button');
      node.setAttribute('tabindex', '0');
      node.title = 'Klicken zum Prüfen & Laden neuer Versionen';
      node.addEventListener('click', () => checkForUpdate(true));
      node.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          checkForUpdate(true);
        }
      });
    });

    // Lock card dragging by default on narrow touch screens to prevent accidental moves while panning
    if (window.innerWidth <= 720) {
      dragUnlocked = false;
      el.lockIcon.textContent = '🔒';
      el.lockLabel.textContent = 'Gesperrt';
      el.btnEditLock.classList.add('active-mode');
    }

    renderAll();
    // Wait one frame for card heights to settle before calculating edges & fitting viewport
    requestAnimationFrame(() => {
      renderEdges();
      fitToScreen(false);
    });

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  init();
})();
