#!/usr/bin/env python3
"""End-to-End-Test der JSON-API: startet den Server auf einem Test-Port
mit eigener Datenbank und prüft den kompletten Workflow."""
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

PORT = 8123
BASE = f"http://127.0.0.1:{PORT}"
ROOT = os.path.dirname(os.path.abspath(__file__))

failures = []


def check(label, cond, extra=""):
    status = "PASS" if cond else "FAIL"
    print(f"[{status}] {label}" + (f"  ({extra})" if extra and not cond else ""))
    if not cond:
        failures.append(label)


def req(method, path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    r = urllib.request.Request(BASE + path, data=data, method=method,
                               headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(r) as resp:
            raw = resp.read().decode()
            return resp.status, json.loads(raw) if raw else None
    except urllib.error.HTTPError as e:
        raw = e.read().decode()
        return e.code, json.loads(raw) if raw else None


def main():
    tmp = tempfile.mkdtemp()
    env = dict(os.environ, PORT=str(PORT), RACKET_DB=os.path.join(tmp, "test.db"))
    proc = subprocess.Popen([sys.executable, os.path.join(ROOT, "app.py")], env=env,
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    try:
        for _ in range(50):
            try:
                req("GET", "/api/stats")
                break
            except Exception:
                time.sleep(0.2)
        else:
            print("Server startet nicht")
            print(proc.stdout.read())
            sys.exit(1)

        st, stats = req("GET", "/api/stats")
        check("Stats initial leer", st == 200 and stats == {"spieler": 0, "rackets": 0, "besaitungen": 0, "messungen": 0})

        st, s = req("POST", "/api/spieler", {
            "name": "Mustermann", "vorname": "Max",
            "adresse": "Musterstraße 1, 12345 Berlin",
            "telefon": "+49 170 1234567", "email": "max@example.org",
            "social_media": ["WhatsApp", "Instagram"],
            "bemerkungen": "Rechtshänder"
        })
        check("Spieler anlegen (201)", st == 201 and s["id"] > 0)
        sid = s["id"]
        check("Social Media gespeichert", s["social_media"] == ["WhatsApp", "Instagram"])

        st, s2 = req("POST", "/api/spieler", {"name": ""})
        check("Spieler ohne Name abgelehnt (400)", st == 400)

        st, liste = req("GET", "/api/spieler")
        check("Spielerliste enthält Eintrag", st == 200 and len(liste) == 1 and liste[0]["racket_anzahl"] == 0)

        st, liste = req("GET", "/api/spieler?q=mustermann")
        check("Suche nach Name", len(liste) == 1)
        st, liste = req("GET", "/api/spieler?q=xyz")
        check("Suche ohne Treffer", len(liste) == 0)

        st, r = req("POST", f"/api/spieler/{sid}/rackets", {
            "bezeichnung": "Turnier-Racket", "hersteller": "Yonex", "modell": "Astrox 99",
            "seriennummer": "SN-12345", "statisches_gewicht_g": 88.0, "balance_point_mm": 310.0,
            "laenge_mm": 675.0, "kopfgroesse_mm2": 630.0, "griffstaerke": "L3",
            "schwinggewicht": 95.0, "rahmen_steifigkeit": "stiff",
            "weitere_spezifikationen": "Flex 3"
        })
        check("Racket anlegen (201)", st == 201 and r["id"] > 0)
        rid = r["id"]
        check("Hersteller-Specs gespeichert", r["statisches_gewicht_g"] == 88.0 and r["balance_point_mm"] == 310.0)

        st, r = req("GET", f"/api/rackets/{rid}")
        check("Racket-Detail inkl. Listen", st == 200 and r["besaitungen"] == [] and r["messungen"] == [])

        st, b = req("POST", f"/api/rackets/{rid}/besaitungen", {
            "hersteller_laengs": "Yonex BG80", "staerke_laengs_mm": 0.70,
            "hersteller_quer": "", "staerke_quer_mm": 0.70,
            "farbe": "gelb", "material": "Nylon", "bespannunghaerte": "11 kg",
            "bemerkung": "Hybrid-Test"
        })
        check("Besaitung anlegen (201)", st == 201 and b["id"] > 0 and b["datum"])
        bid = b["id"]
        check("Saitenstärke in mm gespeichert", b["staerke_laengs_mm"] == 0.70)

        st, b2 = req("PUT", f"/api/besaitungen/{bid}", {
            "datum": "2025-01-10", "hersteller_laengs": "Victor VBS-63", "staerke_laengs_mm": 0.68,
            "farbe": "weiß", "material": "Multifilament", "bespannunghaerte": "10.5 kg", "bemerkung": ""
        })
        check("Besaitung aktualisieren", st == 200 and b2["hersteller_laengs"] == "Victor VBS-63" and b2["staerke_laengs_mm"] == 0.68)

        st, m1 = req("POST", f"/api/rackets/{rid}/messungen", {
            "datum": "2025-02-01T10:00", "phase": "basis",
            "gewicht_g": 88.0, "balance_mm": 310.0, "schwinggewicht": 95.0,
            "dt_saitenbett": 36.0, "rahmenfrequenz_hz": 350.0
        })
        check("Basis-Messung anlegen", st == 201 and m1["phase"] == "basis")

        st, m2 = req("POST", f"/api/rackets/{rid}/messungen", {
            "datum": "2025-02-05T09:30", "phase": "vor_tuning",
            "gewicht_g": 88.0, "balance_mm": 310.0, "schwinggewicht": 95.0, "dt_saitenbett": 36.0,
            "parameter": {"Bleigewicht": "noch keins"},
            "tuning_beschreibung": "2 g Blei am 12-Uhr montiert, Overgrip erneuert.",
            "tuning_datum": "2025-02-06"
        })
        check("Messung vor Tuning mit Tuning-Textfeld + Datum", st == 201 and m2["tuning_datum"] == "2025-02-06")
        mid_vor = m2["id"]

        st, m3 = req("POST", f"/api/rackets/{rid}/messungen", {
            "datum": "2025-02-07T11:00", "phase": "nach_tuning",
            "gewicht_g": 90.2, "balance_mm": 318.0, "schwinggewicht": 99.5, "dt_saitenbett": 36.5,
            "parameter": {"Bleigewicht": "2 g am 12-Uhr"}
        })
        check("Messung nach Tuning anlegen", st == 201 and m3["phase"] == "nach_tuning")

        st, bad = req("POST", f"/api/rackets/{rid}/messungen", {"datum": "2025-02-08T10:00", "phase": "irgendwas"})
        check("Ungültige Phase abgelehnt (400)", st == 400)
        st, bad = req("POST", f"/api/rackets/{rid}/messungen", {"phase": "basis"})
        check("Messung ohne Datum abgelehnt (400)", st == 400)

        st, r = req("GET", f"/api/rackets/{rid}")
        check("Racket-Detail: 1 Besaitung, 3 Messungen", len(r["besaitungen"]) == 1 and len(r["messungen"]) == 3)
        vor = next(m for m in r["messungen"] if m["phase"] == "vor_tuning")
        check("Parameter als JSON dekodiert", vor["parameter"] == {"Bleigewicht": "noch keins"})

        st, s = req("PUT", f"/api/spieler/{sid}", {
            "name": "Mustermann", "vorname": "Max", "telefon": "+49 30 9876543",
            "email": "max@example.org", "social_media": ["WhatsApp", "Signal", "Discord"]
        })
        check("Spieler aktualisieren", st == 200 and s["telefon"] == "+49 30 9876543" and "Discord" in s["social_media"])

        st, _ = req("DELETE", f"/api/messungen/{mid_vor}")
        check("Messung löschen", st == 200)
        st, r = req("GET", f"/api/rackets/{rid}")
        check("Nach Löschen nur 2 Messungen", len(r["messungen"]) == 2)

        st, _ = req("GET", "/api/spieler/9999")
        check("Unbekannter Spieler -> 404", st == 404)

        st, _ = req("DELETE", f"/api/spieler/{sid}")
        check("Spieler löschen (Kaskade)", st == 200)
        st, r = req("GET", f"/api/rackets/{rid}")
        check("Racket nach Kaskade weg (404)", st == 404)
        st, stats = req("GET", "/api/stats")
        check("Stats nach Kaskade leer", stats == {"spieler": 0, "rackets": 0, "besaitungen": 0, "messungen": 0})

        with urllib.request.urlopen(BASE + "/") as resp:
            html = resp.read().decode()
        check("Frontend wird ausgeliefert", resp.status == 200 and "Racket-Verwaltung" in html)
        with urllib.request.urlopen(BASE + "/app.js") as resp:
            js = resp.read().decode()
        check("Frontend-JS wird ausgeliefert", resp.status == 200 and "openRacket" in js)
        with urllib.request.urlopen(BASE + "/style.css") as resp:
            css = resp.read().decode()
        check("Frontend-CSS wird ausgeliefert", resp.status == 200 and ".topbar" in css)
    finally:
        proc.terminate()
        proc.wait(timeout=5)

    print()
    if failures:
        print(f"{len(failures)} Test(s) FEHLGESCHLAGEN: {failures}")
        sys.exit(1)
    print("Alle Tests bestanden.")


if __name__ == "__main__":
    main()
