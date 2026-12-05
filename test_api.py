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
        check("Stats initial leer", st == 200 and all(stats.get(k) == 0 for k in ("spieler", "rackets", "besaitungen", "messungen", "adressen", "telefonnummern")))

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

        st, alle = req("GET", "/api/besaitungen")
        check("Alle Besaitungen mit Spieler/Racket-Kontext", st == 200 and len(alle) == 1
              and alle[0]["spieler_name"] == "Mustermann" and alle[0]["racket_modell"] == "Astrox 99"
              and "besaitungsmuster" in alle[0] and "racket_kennzeichen" in alle[0])

        st, b3 = req("POST", f"/api/rackets/{rid}/besaitungen", {
            "besaitungsmuster": "Hybrid", "hersteller_laengs": "Yonex", "typ_laengs": "BG80",
            "staerke_laengs_mm": 0.70, "farbe_laengs": "gelb",
            "hersteller_quer": "Victor", "typ_quer": "VBS-63", "staerke_quer_mm": 0.68, "farbe_quer": "weiß",
            "bespannunghaerte": "11 kg", "dt": 36.5, "rolle_set": "Set 2", "maschine": "elektronisch",
            "method": "2-Punkt", "ref_tension": "25 lbs", "tension_sheet_date": "2025-02-01",
            "tension_sheet_no": "TS-100", "additional_services": "Logo aufziehen",
            "bemerkung": "c", "earnings": 25.5, "earnings_comment": "bar"})
        check("Stringjob-Felder anlegen", st == 201 and b3["besaitungsmuster"] == "Hybrid" and b3["dt"] == 36.5
              and b3["earnings"] == 25.5 and b3["farbe_laengs"] == "gelb" and b3["tension_sheet_no"] == "TS-100")
        st, alle = req("GET", "/api/besaitungen")
        check("Alle Besaitungen: 2 Einträge", len(alle) == 2)

        st, r = req("PUT", f"/api/rackets/{rid}", {
            "bezeichnung": "Turnier-Racket", "hersteller": "Yonex", "modell": "Astrox 99", "seriennummer": "SN-12345",
            "kennzeichen": "A", "statisches_gewicht_g": 88.0, "balance_point_mm": 310.0, "laenge_mm": 675.0,
            "kopfgroesse_mm2": 630.0, "griffstaerke": "L3", "schwinggewicht": 95.0,
            "rahmen_steifigkeit": "stiff", "weitere_spezifikationen": "Flex 3"})
        check("Racket-Kennzeichen speichern", st == 200 and r["kennzeichen"] == "A")
        st, alle = req("GET", "/api/besaitungen")
        check("Liste: Racket-Kennzeichen im Kontext", alle[0]["racket_kennzeichen"] == "A")

        st, s = req("PUT", f"/api/spieler/{sid}", {
            "name": "Mustermann", "vorname": "Max", "telefon": "+49 30 9876543",
            "email": "max@example.org", "social_media": ["WhatsApp", "Signal", "Discord"]
        })
        check("Spieler aktualisieren", st == 200 and s["telefon"] == "+49 30 9876543" and "Discord" in s["social_media"])

        # ---------- Kategorien, Adressen, Telefonnummern ----------
        st, k = req("POST", "/api/kategorien/adressen", {"name": "Freundin"})
        check("Adresskategorie anlegen", st == 201 and k["name"] == "Freundin")
        st, _ = req("POST", "/api/kategorien/adressen", {"name": "Freundin"})
        check("Doppelte Kategorie abgelehnt (400)", st == 400)
        st, ks = req("GET", "/api/kategorien/adressen")
        check("Adresskategorien inkl. Defaults", st == 200 and {x["name"] for x in ks} >= {"Privat", "Arbeit", "Freundin"})
        kat = {x["name"]: x["id"] for x in ks}
        st, kt = req("POST", "/api/kategorien/telefon", {"name": "Zentrale"})
        check("Telefonkategorie anlegen", st == 201 and kt["name"] == "Zentrale")
        st, kts = req("GET", "/api/kategorien/telefon")
        kat_t = {x["name"]: x["id"] for x in kts}
        check("Telefonkategorien inkl. Defaults", {x["name"] for x in kts} >= {"Privat", "Arbeit", "Mobil", "Zentrale"})

        st, a1 = req("POST", f"/api/spieler/{sid}/adressen", {
            "kategorie_id": kat["Privat"], "strasse": "Sebringstr. 1", "plz": "12345",
            "ort": "Frankhausen", "notiz": "Haustür links"})
        check("Adresse anlegen (Kategorie Privat)", st == 201 and a1["kategorie"] == "Privat")
        aid1 = a1["id"]
        req("POST", f"/api/spieler/{sid}/adressen", {"kategorie_id": kat["Arbeit"], "strasse": "Zehntstr. 43", "plz": "66667", "ort": "Feldbach"})
        req("POST", f"/api/spieler/{sid}/adressen", {"kategorie_id": kat["Freundin"], "strasse": "Gelbweg 3B", "plz": "66667", "ort": "Feldbach"})
        st, bad = req("POST", f"/api/spieler/{sid}/adressen", {"strasse": "", "plz": "", "ort": ""})
        check("Leere Adresse abgelehnt (400)", st == 400)
        st, bad = req("POST", f"/api/spieler/{sid}/adressen", {"strasse": "X-Weg 1", "kategorie_id": 9999})
        check("Unbekannte Kategorie abgelehnt (400)", st == 400)

        st, t1 = req("POST", f"/api/spieler/{sid}/telefon", {"kategorie_id": kat_t["Privat"], "nummer": "0170 111"})
        req("POST", f"/api/spieler/{sid}/telefon", {"kategorie_id": kat_t["Arbeit"], "nummer": "030 222"})
        st, t3 = req("POST", f"/api/spieler/{sid}/telefon", {"kategorie_id": kat_t["Zentrale"], "nummer": "030 333"})
        check("Telefonnummern anlegen", st == 201 and t1["kategorie"] == "Privat")
        tid3 = t3["id"]
        st, bad = req("POST", f"/api/spieler/{sid}/telefon", {"nummer": ""})
        check("Telefon ohne Nummer abgelehnt (400)", st == 400)

        st, liste = req("GET", "/api/spieler")
        s0 = next(x for x in liste if x["id"] == sid)
        check("Liste: erste Tel = Privat", s0["telefonnummern"][0]["kategorie"] == "Privat" and s0["telefonnummern"][0]["nummer"] == "0170 111")
        check("Liste: 3 Adressen", len(s0["adressen"]) == 3)
        st, s = req("GET", f"/api/spieler/{sid}")
        check("Detail: Adressen + Telefon mit Kategorie", len(s["adressen"]) == 3 and len(s["telefonnummern"]) == 3 and s["telefonnummern"][0]["kategorie"] == "Privat")

        st, a1u = req("PUT", f"/api/adressen/{aid1}", {"kategorie_id": kat["Arbeit"], "strasse": "Sebringstr. 1a", "plz": "12345", "ort": "Frankhausen", "notiz": "neu"})
        check("Adresse aktualisieren", st == 200 and a1u["strasse"] == "Sebringstr. 1a" and a1u["kategorie"] == "Arbeit")
        st, _ = req("DELETE", f"/api/telefon/{tid3}")
        check("Telefonnummer löschen", st == 200)
        st, s = req("GET", f"/api/spieler/{sid}")
        check("Nach Löschen 2 Telefonnummern", len(s["telefonnummern"]) == 2)

        st, _ = req("DELETE", f"/api/kategorien/adressen/{kat['Freundin']}")
        check("Kategorie löschen (SET NULL)", st == 200)
        st, s = req("GET", f"/api/spieler/{sid}")
        check("Adresse ohne Kategorie nach Löschen", any(a["kategorie"] is None and a["strasse"] == "Gelbweg 3B" for a in s["adressen"]))
        st, ku = req("PUT", f"/api/kategorien/adressen/{kat['Arbeit']}", {"name": "Büro"})
        check("Kategorie umbenennen", st == 200 and ku["name"] == "Büro")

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
        check("Stats nach Kaskade leer", all(stats.get(k) == 0 for k in ("spieler", "rackets", "besaitungen", "messungen", "adressen", "telefonnummern")))

        with urllib.request.urlopen(BASE + "/") as resp:
            html = resp.read().decode()
        check("Frontend wird ausgeliefert", resp.status == 200 and "Racket-Verwaltung" in html)
        check("Startmaske: 6 Buttons, Stringjobs/Player/Tuning", html.count('class="home-btn') == 6 and "Stringjobs" in html and ">Player<" in html and "Tuning" in html)
        check("List-Maske + Stringjobs/Besaitungen verdrahtet", "listmask" in html and "showStringjobs()" in html and "showBesaitungen()" in html)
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
