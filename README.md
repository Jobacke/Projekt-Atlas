# Projekt-Atlas (`v1.0.15`)

Interaktive **Dark-Cockpit Informations-Landkarte** im Whiteboard-Stil für alle eigenen Web-Apps (`*.vjbackhaus.de`), Mac-Hintergrunddienste, Apple-Kurzbefehle, Hardware/NFC-Projekte und geplante Ideen.

## Funktionen
- **Interaktives Whiteboard:** Stufenloses Schwenken & Zoomen (Mausrad, Trackpad & iPhone Pinch-to-Zoom), Minimap & Themen-Inseln.
- **Leuchtende Datenfluss-Linien:** Animierte Verbindungen zeigen, welche Hintergrunddienste und Kurzbefehle automatisch zusammenspielen.
- **Vollständig editierbar:** Karten frei verschieben (mit Raster-Einrasten), neue Karten & Verbindungen anlegen, Notizen pflegen, lokal speichern sowie als JSON exportieren/importieren.
- **Suche & Filter:** Findet sofort jede App, jeden Mac-Dienst und jeden der 44 Apple-Kurzbefehle.
- **Kompakte Listen-Ansicht:** Ideal zum schnellen Nachschlagen am iPhone.
- **PWA-fähig:** Offline-Cache über Service Worker & sichtbare Versionsnummer in Kopf- und Fußzeile.

## Veröffentlichen auf GitHub Pages
1. Auf GitHub ein neues Repository `Jobacke/Projekt-Atlas` anlegen.
2. Remote hinzufügen und pushen:
   ```bash
   git remote add origin https://github.com/Jobacke/Projekt-Atlas.git
   git push -u origin main
   ```
3. In den Repository-Einstellungen unter **Pages** den Branch `main` (`/ (root)`) aktivieren (optional Custom Domain `atlas.vjbackhaus.de`).
