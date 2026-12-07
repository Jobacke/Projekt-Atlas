/* ==========================================================================
   Projekt-Atlas · Executive AI Keynote Deck Controller (v1.0.0)
   Live-powered by ../js/data.js (ATLAS_DEFAULT_DATA)
   ========================================================================== */

(function () {
  'use strict';

  const DECK_VERSION = '1.1.4';

  async function applyDeckUpdate() {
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

  async function checkDeckUpdate() {
    const pill = document.getElementById('deckVersion');
    const origText = pill ? pill.textContent : '';
    try {
      const res = await fetch(`../version.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const info = await res.json();
      const localAtlas = window.ATLAS_VERSION ? String(window.ATLAS_VERSION) : '';
      const remoteVer = info && typeof info.version === 'string' ? info.version.trim() : '';
      if (remoteVer && localAtlas && remoteVer !== localAtlas) {
        if (pill) pill.textContent = `Lade v${remoteVer}…`;
        setTimeout(applyDeckUpdate, 400);
      } else if (pill) {
        pill.textContent = '✓ Aktuell';
        setTimeout(() => { pill.textContent = origText; }, 1600);
      }
    } catch {
      applyDeckUpdate();
    }
  }

  document.getElementById('deckVersion')?.addEventListener('click', checkDeckUpdate);
  const deckPill = document.getElementById('deckVersion');
  if (deckPill) {
    deckPill.style.cursor = 'pointer';
    deckPill.title = 'Klicken zum Prüfen & Laden neuer Versionen';
  }
  const TARGET_SECONDS = 11 * 60; // 11:00 Min sweet spot (10–12 min window)
  const SYNC_KEY = 'atlas_keynote_sync_v1';
  const isPresenter = new URLSearchParams(window.location.search).get('presenter') === '1';
  const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('atlas_keynote_sync') : null;

  const slides = Array.from(document.querySelectorAll('.slide'));
  const total = slides.length;
  let current = 0;

  const progressFill = document.getElementById('progressFill');
  const slideCounter = document.getElementById('slideCounter');
  const footerTiming = document.getElementById('footerTiming');
  const slideDots = document.getElementById('slideDots');
  const prevBtn = document.getElementById('prevBtn');
  const nextBtn = document.getElementById('nextBtn');

  const notesDrawer = document.getElementById('notesDrawer');
  const notesMeta = document.getElementById('notesMeta');
  const notesBody = document.getElementById('notesBody');
  const notesToggleBtn = document.getElementById('notesToggleBtn');
  const notesCloseBtn = document.getElementById('notesCloseBtn');

  const overviewModal = document.getElementById('overviewModal');
  const overviewGrid = document.getElementById('overviewGrid');
  const overviewToggleBtn = document.getElementById('overviewToggleBtn');
  const overviewCloseBtn = document.getElementById('overviewCloseBtn');
  const fullscreenBtn = document.getElementById('fullscreenBtn');
  const presenterBtn = document.getElementById('presenterBtn');
  const hideHudBtn = document.getElementById('hideHudBtn');

  const timerBtn = document.getElementById('timerBtn');
  const timerDisplay = document.getElementById('timerDisplay');

  function broadcastState(payload) {
    const msg = Object.assign({ ts: Date.now() }, payload);
    try { channel?.postMessage(msg); } catch {}
    try { localStorage.setItem(SYNC_KEY, JSON.stringify(msg)); } catch {}
  }

  /* ------------------------------------------------------------------------
     0. Dedicated 2-Window Presenter Console (?presenter=1) for Teams Calls
     ------------------------------------------------------------------------ */
  if (isPresenter) {
    const slideMeta = slides.map((s, i) => ({
      idx: i,
      title: s.dataset.title || `Folie ${i + 1}`,
      time: s.dataset.time || '',
      notes: s.dataset.notes || ''
    }));
    document.body.classList.add('is-presenter-window');
    document.title = 'Referenten-Ansicht · Projekt-Atlas Keynote';
    document.querySelector('.deck-shell').style.display = 'none';
    document.querySelector('.progress-track').style.display = 'none';

    const root = document.createElement('div');
    root.className = 'presenter-console';
    root.innerHTML = `
      <div class="pc-header">
        <div>
          <div style="font-family:var(--font-display);font-weight:800;font-size:1.05rem">🎙️ Referenten-Ansicht</div>
          <div style="font-size:0.75rem;color:var(--text-3)">Nur für dich · in Teams nur das Hauptfenster teilen</div>
        </div>
        <span class="pc-badge">LIVE-SYNC AKTIV</span>
      </div>
      <div class="pc-timer-row">
        <div>
          <div style="font-size:0.72rem;color:var(--text-3);font-family:var(--font-mono)">VORTRAGSZEIT (ZIEL 10–12 MIN)</div>
          <div class="pc-timer-clock" id="pcTimer">00:00 / 11:00</div>
        </div>
        <div style="display:flex;gap:8px">
          <button type="button" class="hud-btn" id="pcTimerToggle">▶ Start</button>
          <button type="button" class="hud-btn" id="pcTimerReset">↺ Reset</button>
          <button type="button" class="hud-btn" id="pcToggleHud" title="Obere Menüleiste im geteilten Fenster ein-/ausblenden">👁️ Leiste</button>
        </div>
      </div>
      <div class="pc-slide-card">
        <div class="pc-slide-meta">
          <span id="pcCounter">FOLIE 1 / ${total}</span>
          <span id="pcTime"></span>
        </div>
        <div class="pc-slide-title" id="pcTitle"></div>
        <div class="pc-notes-text" id="pcNotes"></div>
      </div>
      <div class="pc-next-box" id="pcNext"></div>
      <div class="pc-controls">
        <button type="button" class="pc-nav-btn" id="pcPrev">← Zurück</button>
        <button type="button" class="pc-nav-btn" id="pcNextBtn">Weiter →</button>
      </div>
    `;
    document.body.appendChild(root);

    let pcIdx = 0;
    let pcRunning = false;
    let pcSec = 0;
    let pcHandle = null;

    const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    const renderPcTimer = () => {
      const el = document.getElementById('pcTimer');
      el.textContent = `${fmt(pcSec)} / ${fmt(TARGET_SECONDS)}`;
      el.style.color = pcSec > 720 ? '#fda4af' : (pcSec >= 600 ? '#fde68a' : (pcRunning ? '#6ee7b7' : '#f4f7fb'));
      document.getElementById('pcTimerToggle').textContent = pcRunning ? '⏸ Pause' : '▶ Start';
    };
    const renderPc = (emit = false) => {
      const cur = slideMeta[pcIdx];
      const nxt = slideMeta[pcIdx + 1];
      document.getElementById('pcCounter').textContent = `FOLIE ${pcIdx + 1} / ${total}`;
      document.getElementById('pcTime').textContent = `⏱ ${cur.time}`;
      document.getElementById('pcTitle').textContent = cur.title;
      document.getElementById('pcNotes').textContent = cur.notes;
      document.getElementById('pcNext').innerHTML = nxt
        ? `<strong>Nächste Folie (${pcIdx + 2}):</strong> ${nxt.title} <span style="color:var(--text-3)">(${nxt.time})</span>`
        : '<strong>Letzte Folie erreicht</strong> · Überleitung in Live-Demo & Q&amp;A';
      document.getElementById('pcPrev').disabled = pcIdx === 0;
      document.getElementById('pcNextBtn').disabled = pcIdx === total - 1;
      if (emit) broadcastState({ type: 'slide', index: pcIdx });
    };

    const setPcIdx = (idx, emit) => {
      pcIdx = Math.max(0, Math.min(total - 1, idx));
      renderPc(emit);
    };

    document.getElementById('pcPrev').onclick = () => setPcIdx(pcIdx - 1, true);
    document.getElementById('pcNextBtn').onclick = () => setPcIdx(pcIdx + 1, true);
    document.getElementById('pcTimerToggle').onclick = () => {
      pcRunning = !pcRunning;
      if (pcRunning) {
        pcHandle = setInterval(() => { pcSec += 1; renderPcTimer(); }, 1000);
      } else if (pcHandle) {
        clearInterval(pcHandle);
        pcHandle = null;
      }
      renderPcTimer();
    };
    document.getElementById('pcTimerReset').onclick = () => {
      if (pcHandle) clearInterval(pcHandle);
      pcHandle = null;
      pcRunning = false;
      pcSec = 0;
      renderPcTimer();
    };
    document.getElementById('pcToggleHud').onclick = () => {
      broadcastState({ type: 'toggleHud' });
    };

    document.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault();
        setPcIdx(pcIdx + 1, true);
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        setPcIdx(pcIdx - 1, true);
      } else if (e.key.toLowerCase() === 't') {
        document.getElementById('pcTimerToggle').click();
      }
    });

    const handleSyncMsg = (msg) => {
      if (msg && msg.type === 'slide' && typeof msg.index === 'number' && msg.index !== pcIdx) {
        setPcIdx(msg.index, false);
      }
    };
    if (channel) channel.onmessage = (e) => handleSyncMsg(e.data);
    window.addEventListener('storage', (e) => {
      if (e.key === SYNC_KEY && e.newValue) {
        try { handleSyncMsg(JSON.parse(e.newValue)); } catch {}
      }
    });

    const hashMatch = window.location.hash.match(/^#slide-(\d+)$/);
    pcIdx = hashMatch ? Math.max(0, Math.min(total - 1, parseInt(hashMatch[1], 10) - 1)) : 0;
    renderPc(false);
    renderPcTimer();
    return;
  }

  /* ------------------------------------------------------------------------
     1. Hydrate Live Stats, Interactive Atlas Graph, Shortcuts & Ideas from data.js
     ------------------------------------------------------------------------ */
  const data = window.ATLAS_DEFAULT_DATA || { islands: [], nodes: [], edges: [] };

  function hydrateLiveKpis() {
    const webDomains = data.nodes.filter((n) => n.url && n.url.startsWith('https://')).length;
    const daemons = data.nodes.filter((n) => n.type === 'daemon').length;
    const shortcuts = data.nodes.reduce((acc, n) => acc + ((n.shortcuts || []).length), 0);
    const flows = data.edges.length;

    const set = (id, val) => {
      const el = document.getElementById(id);
      if (el && val > 0) el.textContent = String(val);
    };
    set('kpiDomains', webDomains);
    set('kpiMac', daemons);
    set('kpiShortcuts', shortcuts);
    set('kpiFlows', flows);
  }

  /* ------------------------------------------------------------------------
     2. Interactive Live SVG Graph (Slide 2)
     ------------------------------------------------------------------------ */
  let activeIslandFilter = 'all';
  let selectedNodeId = 'app-dashboard';

  function renderAtlasFilterBar() {
    const bar = document.getElementById('atlasFilterBar');
    if (!bar) return;
    bar.innerHTML = '';

    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = 'filter-chip' + (activeIslandFilter === 'all' ? ' is-active' : '');
    allBtn.textContent = `Alle (${data.nodes.length})`;
    allBtn.onclick = () => {
      activeIslandFilter = 'all';
      renderAtlasFilterBar();
      renderAtlasSvg();
    };
    bar.appendChild(allBtn);

    data.islands.forEach((isl) => {
      const count = data.nodes.filter((n) => n.island === isl.id).length;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'filter-chip' + (activeIslandFilter === isl.id ? ' is-active' : '');
      btn.textContent = `${isl.icon} ${isl.shortTitle} (${count})`;
      btn.onclick = () => {
        activeIslandFilter = isl.id;
        const first = data.nodes.find((n) => n.island === isl.id);
        if (first) selectedNodeId = first.id;
        renderAtlasFilterBar();
        renderAtlasSvg();
        renderAtlasInspector();
      };
      bar.appendChild(btn);
    });
  }

  function renderAtlasSvg() {
    const svg = document.getElementById('atlasMiniSvg');
    if (!svg) return;
    const ns = 'http://www.w3.org/2000/svg';
    svg.innerHTML = '';

    const islandMap = new Map(data.islands.map((i) => [i.id, i]));
    const nodeMap = new Map(data.nodes.map((n) => [n.id, n]));

    // Adjust viewBox smoothly when filtering to a single island
    if (activeIslandFilter !== 'all' && islandMap.has(activeIslandFilter)) {
      const isl = islandMap.get(activeIslandFilter);
      svg.setAttribute('viewBox', `${isl.x - 40} ${isl.y - 40} ${isl.w + 80} ${isl.h + 80}`);
    } else {
      svg.setAttribute('viewBox', '35 35 2870 1650');
    }

    // 1. Islands background plates
    data.islands.forEach((isl) => {
      const dimmed = activeIslandFilter !== 'all' && activeIslandFilter !== isl.id;
      const g = document.createElementNS(ns, 'g');
      g.setAttribute('opacity', dimmed ? '0.14' : '1');

      const rect = document.createElementNS(ns, 'rect');
      rect.setAttribute('x', isl.x);
      rect.setAttribute('y', isl.y);
      rect.setAttribute('width', isl.w);
      rect.setAttribute('height', isl.h);
      rect.setAttribute('rx', '28');
      rect.setAttribute('fill', isl.color);
      rect.setAttribute('fill-opacity', '0.065');
      rect.setAttribute('stroke', isl.color);
      rect.setAttribute('stroke-opacity', '0.42');
      rect.setAttribute('stroke-width', '3');
      g.appendChild(rect);

      const label = document.createElementNS(ns, 'text');
      label.setAttribute('x', isl.x + 26);
      label.setAttribute('y', isl.y + 42);
      label.setAttribute('fill', isl.color);
      label.setAttribute('font-size', '26');
      label.setAttribute('font-weight', '800');
      label.setAttribute('font-family', 'Outfit, sans-serif');
      label.textContent = `${isl.icon} ${isl.shortTitle}`;
      g.appendChild(label);

      svg.appendChild(g);
    });

    // 2. Edges
    const NODE_W = 256;
    const NODE_H = 112;
    data.edges.forEach((edge) => {
      const a = nodeMap.get(edge.from);
      const b = nodeMap.get(edge.to);
      if (!a || !b) return;
      const visible =
        activeIslandFilter === 'all' ||
        a.island === activeIslandFilter ||
        b.island === activeIslandFilter;

      const x1 = a.x + NODE_W / 2;
      const y1 = a.y + NODE_H / 2;
      const x2 = b.x + NODE_W / 2;
      const y2 = b.y + NODE_H / 2;
      const cx = (x1 + x2) / 2;
      const cy = (y1 + y2) / 2 - 42;

      const path = document.createElementNS(ns, 'path');
      path.setAttribute('d', `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`);
      path.setAttribute('fill', 'none');
      const color = edge.kind === 'auto' ? '#38bdf8' : (edge.kind === 'planned' ? '#f472b6' : '#94a3b8');
      path.setAttribute('stroke', color);
      path.setAttribute('stroke-width', edge.kind === 'auto' ? '4.2' : '2.8');
      path.setAttribute('opacity', visible ? (edge.kind === 'auto' ? '0.8' : '0.45') : '0.07');
      if (edge.kind === 'auto') path.setAttribute('class', 'atlas-edge-auto');
      if (edge.kind === 'planned') path.setAttribute('stroke-dasharray', '10 8');
      svg.appendChild(path);
    });

    // 3. Nodes
    data.nodes.forEach((node) => {
      const isl = islandMap.get(node.island);
      const accent = isl ? isl.color : '#38bdf8';
      const dimmed = activeIslandFilter !== 'all' && activeIslandFilter !== node.island;
      const isSelected = node.id === selectedNodeId;

      const g = document.createElementNS(ns, 'g');
      g.setAttribute('class', 'atlas-node-g');
      g.setAttribute('opacity', dimmed ? '0.16' : '1');
      g.onclick = () => {
        selectedNodeId = node.id;
        renderAtlasSvg();
        renderAtlasInspector();
      };

      const rect = document.createElementNS(ns, 'rect');
      rect.setAttribute('x', node.x);
      rect.setAttribute('y', node.y);
      rect.setAttribute('width', NODE_W);
      rect.setAttribute('height', NODE_H);
      rect.setAttribute('rx', '20');
      rect.setAttribute('fill', isSelected ? '#16243d' : '#0f1626');
      rect.setAttribute('stroke', isSelected ? '#ffffff' : accent);
      rect.setAttribute('stroke-width', isSelected ? '5.5' : '2.8');
      g.appendChild(rect);

      const titleText = document.createElementNS(ns, 'text');
      titleText.setAttribute('x', node.x + 18);
      titleText.setAttribute('y', node.y + 44);
      titleText.setAttribute('fill', '#f8fafc');
      titleText.setAttribute('font-size', '21');
      titleText.setAttribute('font-weight', '700');
      titleText.setAttribute('font-family', 'Outfit, sans-serif');
      const shortName = node.title.length > 20 ? node.title.slice(0, 19) + '…' : node.title;
      titleText.textContent = `${node.icon} ${shortName}`;
      g.appendChild(titleText);

      const subText = document.createElementNS(ns, 'text');
      subText.setAttribute('x', node.x + 18);
      subText.setAttribute('y', node.y + 78);
      subText.setAttribute('fill', '#94a3b8');
      subText.setAttribute('font-size', '16');
      subText.setAttribute('font-family', 'JetBrains Mono, monospace');
      const tech = (node.techId || node.type || '').slice(0, 26);
      subText.textContent = tech;
      g.appendChild(subText);

      svg.appendChild(g);
    });
  }

  function renderAtlasInspector() {
    const node = data.nodes.find((n) => n.id === selectedNodeId) || data.nodes[0];
    if (!node) return;
    document.getElementById('aiIcon').textContent = node.icon || '🧭';
    document.getElementById('aiTitle').textContent = node.title;
    document.getElementById('aiTech').textContent = node.techId || node.repo || '';
    const statusMap = { active: 'Aktiv', auto: 'Vollautomatisch', idea: 'Idee / Roadmap' };
    const statusEl = document.getElementById('aiStatus');
    statusEl.textContent = statusMap[node.status] || node.status;
    statusEl.className = 'card-tag ' + (node.status === 'auto' ? 'tag-emerald' : node.status === 'idea' ? 'tag-violet' : 'tag-cyan');
    document.getElementById('aiSummary').textContent = node.summary || '';
    document.getElementById('aiTrigger').textContent = node.trigger ? `⚡ Trigger: ${node.trigger}` : (node.repo ? `📦 Repo: ${node.repo}` : '');
    document.getElementById('aiNotes').textContent = node.notes || '';

    const linkBtn = document.getElementById('aiLinkBtn');
    if (node.url && node.url.startsWith('https://')) {
      linkBtn.href = node.url;
      linkBtn.textContent = `🚀 ${node.title.split(' ')[0]} live öffnen ↗`;
    } else {
      linkBtn.href = 'https://atlas.vjbackhaus.de/';
      linkBtn.textContent = '🗺️ Live im Projekt-Atlas öffnen ↗';
    }
  }

  /* ------------------------------------------------------------------------
     3. Interactive Apple Shortcuts Explorer (Slide 7)
     ------------------------------------------------------------------------ */
  const shortcutNodes = data.nodes.filter((n) => n.type === 'shortcut');
  let activeShortcutIdx = 0;

  function renderShortcutExplorer() {
    const tabsEl = document.getElementById('shortcutTabs');
    const gridEl = document.getElementById('scGrid');
    if (!tabsEl || !gridEl || !shortcutNodes.length) return;

    tabsEl.innerHTML = '';
    shortcutNodes.forEach((node, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'shortcut-tab' + (idx === activeShortcutIdx ? ' is-active' : '');
      const cleanLabel = node.title.replace(/^Kurzbefehle:\s*/i, '');
      btn.textContent = `${node.icon} ${cleanLabel} (${(node.shortcuts || []).length})`;
      btn.onclick = () => {
        activeShortcutIdx = idx;
        renderShortcutExplorer();
      };
      tabsEl.appendChild(btn);
    });

    const cur = shortcutNodes[activeShortcutIdx];
    document.getElementById('scIcon').textContent = cur.icon;
    document.getElementById('scTitle').textContent = cur.title;
    document.getElementById('scTrigger').textContent = `Trigger: ${cur.trigger || 'Manuell / Siri'}`;
    document.getElementById('scCount').textContent = `${(cur.shortcuts || []).length} Kurzbefehle`;
    document.getElementById('scSummary').textContent = cur.summary;

    gridEl.innerHTML = '';
    (cur.shortcuts || []).forEach((sc) => {
      const item = document.createElement('div');
      item.className = 'shortcut-item';
      item.innerHTML = `<span style="color:var(--emerald)">⚡</span><span></span>`;
      item.querySelector('span:last-child').textContent = sc;
      gridEl.appendChild(item);
    });
  }

  /* ------------------------------------------------------------------------
     4. Roadmap Ideas Grid (Slide 10)
     ------------------------------------------------------------------------ */
  function renderIdeasGrid() {
    const grid = document.getElementById('ideasGrid');
    if (!grid) return;
    const ideas = data.nodes.filter((n) => n.type === 'idea');
    grid.innerHTML = '';
    ideas.forEach((idea) => {
      const card = document.createElement('div');
      card.className = 'card card-violet';
      const shortTag = (idea.techId || 'Geplant').replace(/^Idee\s*·\s*/i, '');
      card.innerHTML = `
        <div class="card-head" style="margin-bottom:8px">
          <div class="card-icon">${idea.icon}</div>
          <span class="card-tag tag-violet">${shortTag}</span>
        </div>
        <div class="card-title" style="font-size:0.95rem;margin-bottom:6px"></div>
        <p style="font-size:0.8rem;color:var(--text-2);line-height:1.45"></p>
      `;
      card.querySelector('.card-title').textContent = idea.title;
      card.querySelector('p').textContent = idea.summary;
      grid.appendChild(card);
    });
  }

  /* ------------------------------------------------------------------------
     5. Navigation, Dots, Notes & Overview
     ------------------------------------------------------------------------ */
  function buildDotsAndOverview() {
    slideDots.innerHTML = '';
    overviewGrid.innerHTML = '';

    slides.forEach((slide, idx) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'slide-dot';
      dot.title = `Folie ${idx + 1}: ${slide.dataset.title || ''}`;
      dot.onclick = () => goTo(idx);
      slideDots.appendChild(dot);

      const ov = document.createElement('button');
      ov.type = 'button';
      ov.className = 'overview-item';
      ov.innerHTML = `
        <span class="overview-num">FOLIE ${String(idx + 1).padStart(2, '0')}</span>
        <span class="overview-title"></span>
        <span class="overview-time"></span>
      `;
      ov.querySelector('.overview-title').textContent = slide.dataset.title || `Folie ${idx + 1}`;
      ov.querySelector('.overview-time').textContent = `⏱ ${slide.dataset.time || ''}`;
      ov.onclick = () => {
        goTo(idx);
        toggleOverview(false);
      };
      overviewGrid.appendChild(ov);
    });
  }

  function goTo(index, emitSync = true) {
    current = Math.max(0, Math.min(total - 1, index));
    slides.forEach((s, i) => s.classList.toggle('is-active', i === current));
    Array.from(slideDots.children).forEach((d, i) => d.classList.toggle('is-active', i === current));
    Array.from(overviewGrid.children).forEach((o, i) => o.classList.toggle('is-current', i === current));

    const pct = ((current + 1) / total) * 100;
    progressFill.style.width = `${pct}%`;
    slideCounter.textContent = `${current + 1} / ${total}`;
    prevBtn.disabled = current === 0;
    nextBtn.disabled = current === total - 1;

    const activeSlide = slides[current];
    footerTiming.textContent = `⏱ ${activeSlide.dataset.time || ''}`;
    notesMeta.textContent = `📝 Sprechernotizen · Folie ${current + 1}/${total} · ${activeSlide.dataset.time || ''}`;
    notesBody.textContent = activeSlide.dataset.notes || '';

    try {
      history.replaceState(null, '', `#slide-${current + 1}`);
    } catch {}
    if (emitSync) broadcastState({ type: 'slide', index: current });
  }

  function toggleNotes(force) {
    const show = typeof force === 'boolean' ? force : notesDrawer.hidden;
    notesDrawer.hidden = !show;
    notesToggleBtn.classList.toggle('is-active', show);
  }

  function toggleOverview(force) {
    const show = typeof force === 'boolean' ? force : overviewModal.hidden;
    overviewModal.hidden = !show;
    overviewToggleBtn.classList.toggle('is-active', show);
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  /* ------------------------------------------------------------------------
     6. Presenter Timer (10–12 Min Pacing)
     ------------------------------------------------------------------------ */
  let timerRunning = false;
  let elapsedSec = 0;
  let timerHandle = null;

  function formatMMSS(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function updateTimerUI() {
    timerDisplay.textContent = `${formatMMSS(elapsedSec)} / ${formatMMSS(TARGET_SECONDS)}`;
    timerBtn.classList.toggle('is-running', timerRunning && elapsedSec < 600);
    timerBtn.classList.toggle('is-warning', timerRunning && elapsedSec >= 600 && elapsedSec <= 720);
    timerBtn.classList.toggle('is-over', elapsedSec > 720);
  }

  function toggleTimer() {
    timerRunning = !timerRunning;
    if (timerRunning) {
      timerHandle = setInterval(() => {
        elapsedSec += 1;
        updateTimerUI();
      }, 1000);
    } else if (timerHandle) {
      clearInterval(timerHandle);
      timerHandle = null;
    }
    updateTimerUI();
  }

  function resetTimer() {
    if (timerHandle) clearInterval(timerHandle);
    timerHandle = null;
    timerRunning = false;
    elapsedSec = 0;
    updateTimerUI();
  }

  /* ------------------------------------------------------------------------
     7. Events (Keyboard, Touch Swipe, Buttons)
     ------------------------------------------------------------------------ */
  prevBtn.onclick = () => goTo(current - 1);
  nextBtn.onclick = () => goTo(current + 1);
  notesToggleBtn.onclick = () => toggleNotes();
  notesCloseBtn.onclick = () => toggleNotes(false);
  overviewToggleBtn.onclick = () => toggleOverview();
  overviewCloseBtn.onclick = () => toggleOverview(false);
  fullscreenBtn.onclick = () => toggleFullscreen();
  function toggleCleanStage(force) {
    const next = typeof force === 'boolean' ? force : !document.body.classList.contains('is-clean-stage');
    document.body.classList.toggle('is-clean-stage', next);
  }

  if (hideHudBtn) hideHudBtn.onclick = () => toggleCleanStage(true);
  if (presenterBtn) {
    presenterBtn.onclick = () => {
      toggleNotes(false); // keep shared main window clean
      toggleCleanStage(true); // auto-hide top menu bar in shared Teams window!
      window.open(
        `./index.html?presenter=1#slide-${current + 1}`,
        'atlas_keynote_presenter',
        'width=580,height=740,menubar=no,toolbar=no,location=no,status=no'
      );
    };
  }
  const handleExternalSync = (msg) => {
    if (!msg) return;
    if (msg.type === 'slide' && typeof msg.index === 'number' && msg.index !== current) {
      goTo(msg.index, false);
    } else if (msg.type === 'toggleHud') {
      toggleCleanStage();
    }
  };
  if (channel) channel.onmessage = (e) => handleExternalSync(e.data);
  window.addEventListener('storage', (e) => {
    if (e.key === SYNC_KEY && e.newValue) {
      try { handleExternalSync(JSON.parse(e.newValue)); } catch {}
    }
  });
  timerBtn.onclick = () => toggleTimer();
  timerBtn.ondblclick = (e) => {
    e.preventDefault();
    resetTimer();
  };

  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && overviewModal.hidden)) {
      e.preventDefault();
      goTo(current + 1);
    } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
      e.preventDefault();
      goTo(current - 1);
    } else if (e.key.toLowerCase() === 'n') {
      toggleNotes();
    } else if (e.key.toLowerCase() === 'g') {
      toggleOverview();
    } else if (e.key.toLowerCase() === 't') {
      toggleTimer();
    } else if (e.key.toLowerCase() === 'h') {
      toggleCleanStage();
    } else if (e.key.toLowerCase() === 'f') {
      toggleFullscreen();
    } else if (e.key === 'Escape') {
      toggleOverview(false);
      toggleNotes(false);
    } else if (e.key === 'Home') {
      goTo(0);
    } else if (e.key === 'End') {
      goTo(total - 1);
    }
  });

  // Touch Swipe Support (iPad / iPhone)
  let touchX = 0;
  let touchY = 0;
  document.addEventListener('touchstart', (e) => {
    touchX = e.changedTouches[0].clientX;
    touchY = e.changedTouches[0].clientY;
  }, { passive: true });
  document.addEventListener('touchend', (e) => {
    const dx = e.changedTouches[0].clientX - touchX;
    const dy = e.changedTouches[0].clientY - touchY;
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx < 0) goTo(current + 1);
      else goTo(current - 1);
    }
  }, { passive: true });

  /* ------------------------------------------------------------------------
     Boot
     ------------------------------------------------------------------------ */
  document.getElementById('deckVersion').textContent = `v${DECK_VERSION}`;
  hydrateLiveKpis();
  renderAtlasFilterBar();
  renderAtlasSvg();
  renderAtlasInspector();
  renderShortcutExplorer();
  renderIdeasGrid();
  buildDotsAndOverview();
  updateTimerUI();

  const hashMatch = window.location.hash.match(/^#slide-(\d+)$/);
  const initialSlide = hashMatch ? Math.max(0, Math.min(total - 1, parseInt(hashMatch[1], 10) - 1)) : 0;
  goTo(initialSlide);
})();
