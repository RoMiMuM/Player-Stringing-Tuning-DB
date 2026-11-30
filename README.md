# Racket-Verwaltung

Webanwendung zur Verwaltung von Spielern, deren Rackets, Besaitungen und
Tuning-Messungen. Reine Python-Standardbibliothek (HTTP-Server + SQLite) —
keine externen Pakete nötig.

## Starten

```bash
python3 app.py
```

Dann im Browser öffnen: http://127.0.0.1:8000

Umgebungsvariablen: `PORT` (Standard 8000), `RACKET_DB` (Pfad zur SQLite-Datei,
Standard `rackets.db` neben `app.py`).

## Datenmodell

- **Spieler**: Name, Vorname, Adresse, Telefon, E-Mail, Social Media
  (WhatsApp, Instagram, … als Mehrfachauswahl + Freitext), Bemerkungen.
- **Racket** (1..n pro Spieler): Bezeichnung, Hersteller, Modell, Seriennummer
  und Hersteller-Spezifikationen als Ausgangsbasis für Tuning:
  statisches Gewicht (g), Balance Point (mm), Länge (mm), Kopfgröße (mm²),
  Griffstärke, Schwinggewicht, Rahmen-Steifigkeit, weitere Spezifikationen.
- **Besaitung** (1..n pro Racket): Datum, Saitenhersteller und Saitenstärke in mm
  (getrennt für Längs-/Quersaite bei Hybriden), Farbe, Material,
  Bespannungshärte, Bemerkung.
- **Messung** (1..n pro Racket): Datum/Uhrzeit, Phase
  (`basis` / `vor_tuning` / `nach_tuning`), gemessene Parameter
  (Gewicht, Balance, Schwinggewicht, DT Saitenbett, Rahmenfrequenz) plus
  beliebige weitere Parameter als Schlüssel-Wert-Paare. Dazu ein Textfeld
  **Tuning-Beschreibung** mit eigenem **Eintragsdatum** (was und wie wurde
  getunt). Das Frontend zeigt automatisch einen Vorher/Nachher-Vergleich
  (Δ der Parameter) zwischen der letzten Messung „Vor Tuning“ und „Nach Tuning“.

Löschen erfolgt kaskadierend (Spieler → Rackets → Besaitungen/Messungen).

## Dateien

- `app.py` — HTTP-Server, JSON-API (`/api/...`), Auslieferung des Frontends
- `db.py` — SQLite-Schema und Verbindung
- `static/index.html`, `static/app.js`, `static/style.css` — Frontend (Deutsch)
- `test_api.py` — End-to-End-Test der API

## API (Auszug)

| Methode | Pfad | Beschreibung |
|---|---|---|
| GET/POST | `/api/spieler` | Liste / anlegen (optional `?q=` Suche) |
| GET/PUT/DELETE | `/api/spieler/{id}` | Detail inkl. Rackets / bearbeiten / löschen |
| GET/POST | `/api/spieler/{id}/rackets` | Rackets des Spielers |
| GET/PUT/DELETE | `/api/rackets/{id}` | Racket-Detail inkl. Besaitungen + Messungen |
| GET/POST | `/api/rackets/{id}/besaitungen` | Besaitungen |
| PUT/DELETE | `/api/besaitungen/{id}` | Besaitung bearbeiten / löschen |
| GET/POST | `/api/rackets/{id}/messungen` | Messungen |
| PUT/DELETE | `/api/messungen/{id}` | Messung bearbeiten / löschen |
| GET | `/api/stats` | Zählerübersicht |

## Test

```bash
python3 test_api.py
```

Startet den Server auf Port 8123 mit temporärer Datenbank und prüft den
kompletten Workflow (Anlegen, Bearbeiten, Tuning-Messungen, Kaskadenlöschung).
