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

- **Spieler**: Nachname, Vorname, E-Mail, Social Media
  (WhatsApp, Instagram, … als Mehrfachauswahl + Freitext), Bemerkungen.
- **Adressen** (1..n pro Spieler): Straße/Hausnr., PLZ, Ort, Notiz und eine
  **Kategorie** (z. B. Privat, Arbeit). **Telefonnummern** (1..n pro Spieler):
  Nummer + **Kategorie** (z. B. Privat, Arbeit, Mobil). Beide Kategorielisten
  sind frei erweiterbar und werden auf eigener Maske gepflegt (Button
  „Kategorien“). In der Spielerliste wird immer die erste Telefonnummer mit
  Kategorie **Privat** sowie die erste Adresse angezeigt; Klick auf Name bzw.
  Telefonnummer klappt die weiteren Adressen/Telefonnummern auf; Klick auf das
  Notiz-Symbol (📝, nur in der ersten Adresszeile) öffnet den gesamten Notiztext
  in einem Overlay-Fenster. Beim ersten Start werden vorhandene einzeilige
  Adresse/Telefon-Felder automatisch als Adresse/Telefon mit Kategorie „Privat“
  migriert.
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

Löschen erfolgt kaskadierend (Spieler → Adressen/Telefonnummern/Rackets →
Besaitungen/Messungen). Kategorien löschen setzt die Kategorie der
zugeordneten Einträge auf „keine“ (ON DELETE SET NULL).

## Startmaske & Listen (Stringjobs / Besaitungen)

- Die App startet auf einer Startmaske mit 6 großen Buttons: **Stringjobs**, **Player** (bisherige Maske), **Tuning** (Platzhalter), **Besaitungen** + 2 freie Felder.
- **Stringjobs** und **Besaitungen** öffnen dieselbe Listen-Maske mit allen Besaitungen (inkl. Spieler „Nachname, Vorname" und Racket-Kontext): 27 Spalten (Racket Hersteller/Typ/Kennzeichen/Racket-ID, Besaitungsmuster, Mains/Crosses jeweils Saitenhersteller/Typ/mm/Farbe, Härte, DT, Datum, Rolle/Set, Maschine, Player, Method, Ref. Tension, Tension Sheet Date/No., Additional Services, Comment, Earnings, Earnings Comment).
- Spaltenköpfe sind **2-zeilig und festgefroren** (sticky, wie Excel „1. Zeile fest“); die Tabelle scrollt **horizontal und vertikal**.
- Neue Besaitungsfelder werden per `ALTER TABLE` automatisch in bestehende Datenbanken migriert.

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
| GET/POST | `/api/rackets/{id}/besaitungen` | Besaitungen des Rackets |
| GET | `/api/besaitungen` | Alle Besaitungen mit Spieler-/Racket-Kontext (für Listenmaske) |
| PUT/DELETE | `/api/besaitungen/{id}` | Besaitung bearbeiten / löschen |
| GET/POST | `/api/rackets/{id}/messungen` | Messungen |
| PUT/DELETE | `/api/messungen/{id}` | Messung bearbeiten / löschen |
| GET/POST | `/api/kategorien/adressen` · `/api/kategorien/telefon` | Kategorien pflegen |
| PUT/DELETE | `/api/kategorien/{adressen|telefon}/{id}` | Kategorie bearbeiten / löschen |
| GET/POST | `/api/spieler/{id}/adressen` · `/api/spieler/{id}/telefon` | Adressen / Telefonnummern |
| PUT/DELETE | `/api/adressen/{id}` · `/api/telefon/{id}` | Adresse / Telefon bearbeiten / löschen |
| GET | `/api/stats` | Zählerübersicht |

## Test

```bash
python3 test_api.py
```

Startet den Server auf Port 8123 mit temporärer Datenbank und prüft den
kompletten Workflow (Anlegen, Bearbeiten, Tuning-Messungen, Kaskadenlöschung).
