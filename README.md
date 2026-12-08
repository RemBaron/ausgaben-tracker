# Ausgaben – lokaler Ausgaben-Tracker (PWA)

Mobile-first Progressive Web App zum Erfassen und Auswerten von Ausgaben und Einnahmen.
**Alle Daten bleiben auf dem Smartphone** (IndexedDB im Browser). Es gibt kein Backend, keine Cloud und kein Konto.
Die App funktioniert vollständig offline.

## Funktionen

| Bereich | Was die App kann |
|---|---|
| **Erfassen** | Großes Betragsfeld, Ausgabe/Einnahme, Währung per Chip (EUR, USD, CAD, GBP, CHF) oder beliebiger ISO-Code, Kategorie-Kacheln, Zahlungsart, Datum, Händler mit Autovervollständigung, Notizen, Tags |
| **Wechselkurse** | EZB-Referenzkurs des Buchungstags (Frankfurter-API), **Kurs + Kursdatum + Quelle werden mit der Buchung gespeichert**, manuell überschreibbar, offline mit hinterlegtem Fallback-Kurs |
| **Import** | CSV (jede Bank, automatische Spaltenerkennung DE/EN/ES, Kopfzeilen-Erkennung, Soll/Haben), **CAMT.053** (XML). Vorschau mit Bearbeitung, gespeicherte Bankprofile, Import rückgängig machen |
| **Duplikate** | Hash aus Konto + Datum + Richtung + Betrag + Währung + Text (bei CAMT die Bankreferenz). Gleiche Buchungen am selben Tag werden durchnummeriert. Wird ein manueller Eintrag erkannt, erscheint der Hinweis „ähnlich“ |
| **Kategorien** | Anpassbare Standardliste, Regeln (Suchbegriffe → Kategorie oder „ignorieren“). Die App merkt sich, welche Kategorie du einem Händler zugeordnet hast. Kategorien „nicht in Summen“ (Umbuchung, Sparen & Investieren, Bargeldabhebung) |
| **Übersicht** | Dashboard im Banking-Stil: Monatsausgaben, Vergleich mit dem Vormonat, Einnahmen/Saldo, Ringdiagramm nach Kategorie, Verlauf über 6 Monate, letzte Umsätze |
| **Budgets** | Monatsbudget pro Ausgaben-Kategorie (*Mehr → Budgets*). Die Übersicht zeigt Fortschrittsbalken, Restbetrag pro Tag und warnt ab 80 % (gelb) bzw. über 100 % (rot) |
| **Wiederkehrende Buchungen** | Im Editor „Wiederholen“ wählen (wöchentlich, monatlich, vierteljährlich, jährlich). Fällige Termine werden beim Öffnen der App automatisch gebucht, verpasste nachgetragen. Verwaltung mit Pause, Enddatum und Fixkosten-Summe unter *Mehr → Wiederkehrende Buchungen* |
| **Berichte** | Monatsbericht (Vergleich mit Vormonat und Vorjahr, Tagesverlauf, Budgets, Kategorien, Top-Händler, größte Ausgaben) und Jahresbericht (Monatstabelle, Kategorien, Top-10-Händler, Vergleich mit dem Vorjahreszeitraum) |
| **Favoriten** | Beim Erfassen „Als Favorit merken“ einschalten. Auf der Übersicht bucht ein Tipp den Favoriten sofort mit heutigem Datum (mit „Rückgängig“). Ohne festen Betrag fragt die App nach dem Betrag. Verwaltung unter *Mehr → Favoriten* |
| **Händler zusammenfassen** | Schreibweisen wie „AMZN Mktp ES*2K3“ und „Amazon EU“ erscheinen als „Amazon“: bekannte Marken automatisch, sonst nach den ersten Wörtern ohne Nummern und Rechtsformen. Unter *Mehr → Händler* umbenennen, zusammenführen, Schreibweisen lösen und Vorschläge bestätigen. Die Buchungen selbst bleiben unverändert |
| **Backup-Erinnerung** | Hinweis auf der Übersicht, wenn das letzte Backup älter als 30 Tage ist (oder es noch keins gibt). „Jetzt sichern“ öffnet das Teilen-Menü, z. B. für Google Drive. „Später“ pausiert den Hinweis für 7 Tage |
| **App-Sperre** | 4- oder 6-stellige PIN, optional Fingerabdruck (WebAuthn/Displaysperre des Handys). Sperre sofort oder nach 1/5/15 Minuten im Hintergrund. Nach 5 Fehlversuchen wachsende Wartezeit. „PIN vergessen?“ löscht alle Daten (vorher Backup!) |
| **Umsätze** | Suche, Filter (Zeitraum, Art, Kategorie, Währung, Quelle, Konto), Gruppierung (Tag, Monat, Kategorie, Währung, Quelle, Konto), **Tabellenansicht** mit Sortierung, Originalbetrag als Zusatzinfo |
| **Export** | CSV mit UTF-8-BOM (Variante *Standard* oder *Excel-DE*) und JSON, über das Android-Teilen-Menü oder als Download. Vollständiges JSON-Backup samt Wiederherstellung |
| **Auswertung am PC** | `tools/analyse/analyse.py`: Monats-, Kategorie-, Händler- und Währungsberichte, Excel-Bericht, SQLite-Datenbank, Diagramme |

Einnahmen werden getrennt erfasst und ausgewiesen. Alle Summen rechnen in EUR.

## Schnellstart (Entwicklung am PC)

Voraussetzung: **Node.js 20 oder neuer** (LTS). Installation unter Windows:

```powershell
winget install OpenJS.NodeJS.LTS
```

Danach ein neues Terminal öffnen. Meldet PowerShell *„npm.ps1 cannot be loaded because running scripts is disabled“*,
verwende einfach `npm.cmd` statt `npm` (z. B. `npm.cmd install`, `npm.cmd run dev`). Die Sicherheitseinstellung kann so bleiben.

```powershell
cd "ausgaben-tracker"
npm install
npm run dev
```

- Am PC: http://localhost:5173
- Auf dem Handy im selben WLAN: die angezeigte `Network`-Adresse (z. B. `http://192.168.1.20:5173`). Über `http` im LAN laufen
  Service Worker und Installation nicht, alles andere schon.

Weitere Befehle:

| Befehl | Zweck |
|---|---|
| `npm test` | Unit-Tests (Parser, Duplikate, Regeln, Export, Serien, Budgets, Händler, Backup-Erinnerung) |
| `npm run typecheck` | TypeScript-Prüfung |
| `npm run build` | Produktions-Build nach `dist/` |
| `npm run preview` | Build lokal testen |
| `npm run icons` | PWA-Icons neu erzeugen (Python, ohne Abhängigkeiten) |

## Auf dem Smartphone installieren (Android)

Eine PWA lässt sich nur über **HTTPS** installieren. Empfohlen ist GitHub Pages: Dort liegt nur der App-Code,
deine Daten bleiben auf dem Handy.

1. Repository auf GitHub anlegen und pushen (Branch `main`).
2. Im Repo unter **Settings → Pages → Source** „GitHub Actions“ wählen.
3. Der Workflow `.github/workflows/deploy.yml` testet, baut und veröffentlicht die App bei jedem Push, zum Beispiel unter
   `https://<benutzer>.github.io/ausgaben-tracker/`.
4. Die Adresse in Chrome auf dem Handy öffnen, dann **⋮ → App installieren** bzw. „Zum Startbildschirm hinzufügen“.
5. Unter *Mehr → Datenschutz & Speicher* prüfen, ob „Dauerhafter Speicher“ aktiv ist.

Updates kommen automatisch: Nach einem Push lädt die App beim nächsten Start die neue Version.
Die Daten bleiben dabei erhalten.

> **Wichtig:** Deinstallierst du die App oder löschst du die Browserdaten, sind die Daten weg.
> Erstelle deshalb regelmäßig unter *Mehr → Backup* ein Backup (zum Beispiel in Google Drive).

## Kontoauszüge importieren

| Bank | Vorgehen |
|---|---|
| **BBVA** | In der App oder im Web unter „Movimientos“ exportieren. Kommt eine **.xlsx**-Datei, diese in Google Sheets oder Excel öffnen und als CSV speichern. Die Spalten `Fecha`, `Concepto`, `Importe`, `Divisa` werden erkannt |
| **Trade Republic** | Umsätze bzw. Transaktionen als CSV exportieren. Sparpläne und Wertpapierkäufe landen per Regel in „Sparen & Investieren“ und zählen nicht als Ausgabe |
| **Deutsche Banken** (Sparkasse, DKB, ING, comdirect …) | CSV-Umsatzexport, alternativ **CAMT.053 (XML)**: das stabilste Format |

Beim ersten Import eines Formats prüfst du die Spaltenzuordnung. Die App speichert sie als Profil und erkennt
dieselbe Bank beim nächsten Mal automatisch. Steht bei einem Export eine Ausgabe als positiver Betrag in der Datei
(manche Kreditkarten), hilft „Vorzeichen umkehren“.

**Bargeld:** Geldautomaten-Abhebungen landen automatisch in „Bargeldabhebung“ (zählt nicht in Summen). Die tatsächlichen
Barausgaben erfasst du einzeln von Hand, auch in Fremdwährung. So wird nichts doppelt gezählt.

## Export-Format (CSV)

Datei: `ausgaben_JJJJ-MM-TT.csv`, UTF-8 mit BOM, eine Zeile pro Buchung, älteste zuerst.

| Spalte | Inhalt |
|---|---|
| `id` | eindeutige ID (UUID) |
| `date` | Buchungsdatum `JJJJ-MM-TT` |
| `type` | `expense` oder `income` |
| `merchant` | Händler, Empfänger oder Auftraggeber |
| `description` | Verwendungszweck |
| `category` | Kategoriename |
| `original_amount` | Betrag in Originalwährung (immer positiv) |
| `original_currency` | ISO-Code, z. B. `USD` |
| `fx_rate_to_eur` | 1 Einheit Originalwährung = x EUR |
| `fx_date` | Datum des Kurses |
| `fx_source` | `identity` (EUR), `ecb`, `manual`, `fallback` |
| `eur_amount` | Betrag in EUR (immer positiv, Richtung siehe `type`) |
| `payment_method` | Karte, Bar, Überweisung … |
| `source` | `manual`, `csv`, `camt` |
| `account` | Konto bzw. Bank (bei Importen) |
| `tags` | durch Leerzeichen getrennt |
| `notes` | Notizen |
| `merchant_group` | zusammengefasster Händlername (siehe *Mehr → Händler*) |

Die Variante *Standard* nutzt `,` als Trennzeichen und `.` als Dezimalzeichen, die Variante *Excel-DE* `;` und `,`.

## Auswertung am PC (Python)

```powershell
pip install -r tools/analyse/requirements.txt
python tools/analyse/analyse.py ausgaben_2026-12-07.csv
python tools/analyse/analyse.py ausgaben.csv --jahr 2026 --excel bericht.xlsx --sqlite ausgaben.db --plots
```

Das Skript liefert Gesamtsummen, eine Monatstabelle mit Sparquote, Kategorien mit Anteilen, Kategorie × Monat,
Top-Händler (nach `merchant_group`), Einnahmen, Fremdwährungen mit Kursspanne, Konten und Quellen sowie Zahlungsarten.
`--ohne` legt fest, welche Kategorien nicht zählen. `--konto BBVA` filtert nach Konto.
`tools/analyse/beispiel.csv` enthält Testdaten.

Mit `--sqlite` entsteht eine Datenbank für eigene Abfragen:

```sql
SELECT strftime('%Y-%m', date) AS monat, category, ROUND(SUM(eur_amount), 2)
FROM transactions WHERE type = 'expense' GROUP BY 1, 2 ORDER BY 1, 3 DESC;
```

## Projektstruktur

```
ausgaben-tracker/
├─ index.html, vite.config.ts (PWA-Manifest + Service Worker), tsconfig.json
├─ public/                 Icons (erzeugt von tools/make_icons.py)
├─ src/
│  ├─ main.tsx, app.tsx    Einstieg, Tab-Navigation, globaler Zustand
│  ├─ styles.css           Design-Tokens (hell/dunkel), Komponenten-Styles
│  ├─ domain/              Typen, Geldlogik (Cent), Standardkategorien/-regeln, Regeln, Statistik & Filter
│  ├─ db/                  Dexie-Schema (IndexedDB), Schreibzugriffe, Import-Commit/-Undo
│  ├─ fx/                  Wechselkurse: Cache → EZB → Fallback
│  ├─ import/              CSV (PapaParse), CAMT.053, Zahlen/Datum-Parser, Entwürfe + Duplikat-Hashes
│  ├─ export/              CSV/JSON, Teilen/Download, Backup/Restore
│  ├─ lock/                App-Sperre: PIN-Hash (PBKDF2), Fingerabdruck (WebAuthn), Sperrbildschirm
│  └─ ui/                  Komponenten, Diagramme (SVG), Hooks, Screens, Budgets, Serien, Berichte, Favoriten, Händler
├─ tests/                  Vitest
└─ tools/
   ├─ analyse/             Python-Auswertung + Beispieldaten
   └─ make_icons.py
```

**Tech-Stack:** Vite · TypeScript · Preact · Dexie (IndexedDB) · PapaParse · vite-plugin-pwa (Workbox) · Vitest.

## Datenschutz

- Speicherung ausschließlich lokal (IndexedDB). Die App fordert `navigator.storage.persist()` an.
- Einzige Netzwerkanfrage: öffentliche EZB-Kurse von `api.frankfurter.dev` bzw. `api.frankfurter.app`.
  Übertragen werden nur Währungscode und Datum.
- Die App-Sperre speichert nur einen gesalzenen PIN-Hash (PBKDF2-SHA256). Sie schützt vor fremden Blicken auf dem
  entsperrten Handy, verschlüsselt die Daten aber nicht. Die Sperr-Einstellungen sind nicht Teil des Backups.
- Echte Kontoauszüge und Exporte gehören nicht ins Git-Repo (`.gitignore` schließt `daten/` und `*.export.csv` aus).
