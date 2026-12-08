# Ausgaben-Tracker (PWA) – Notizen für Claude

Lokale Ausgaben-PWA. Alle Daten liegen in IndexedDB auf dem Handy, es gibt kein Backend. Siehe README.md.

## Mit dem Nutzer abgestimmte Entscheidungen (07.12.2026)
- Hosting: statisch auf GitHub Pages (Workflow `.github/workflows/deploy.yml`), Daten bleiben lokal.
- Zielgerät: **Android** (Chrome). Export über die Web Share API mit Datei.
- Banken: **BBVA** (oft .xlsx, wird als CSV gespeichert) und **Trade Republic**. Import erkennt Spalten generisch per Schlüsselwörter DE/EN/ES.
- Einnahmen werden mit erfasst, aber getrennt ausgewiesen (`kind: 'income'`).
- Kategorien: anpassbare Standardliste (`src/domain/defaults.ts`). Kategorien mit `excluded` (Umbuchung, Sparen, Bargeldabhebung) zählen nicht in Summen.
- Fremdwährung im Kontoauszug: EUR-Betrag reicht. Fremdwährung ist vor allem für manuelle Barausgaben gedacht.
- Währungen ohne EZB-Kurs: Kurs wird manuell eingetragen (Fallback-Kurse unter Mehr → Wechselkurse).
- Design: moderner Banking-App-Stil (blauer Verlauf im Header, Karten, Tab-Leiste mit FAB). Bewusst **ohne** fremde Marken, Logos oder Namen.

## Technik / Stolperfallen
- Beträge immer als Ganzzahl in Minor Units (`amountMinor`, `eurMinor`); `fxRate`, `fxDate`, `fxSource` werden pro Buchung fixiert.
- Duplikat-Hash: `assignHashes()` in `src/import/draft.ts`. **Formel nicht ändern**, sonst werden alte Importe nicht mehr als Duplikat erkannt.
- Dexie-Schemaänderungen nur über eine neue `this.version(n)` in `src/db/db.ts`.
- `base: './'` in vite.config.ts, damit die App unter jedem Unterpfad läuft.
- Python-Auswertung: `tools/analyse/analyse.py`. Lokales venv unter `.venv/` (pandas, in .gitignore).
