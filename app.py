#!/usr/bin/env python3
"""Racket-Verwaltung: Server mit JSON-API und statischem Frontend.

Start:  python3 app.py   ->   http://127.0.0.1:8000
Umgebung: PORT (Standard 8000), RACKET_DB (Pfad zur SQLite-Datei)
"""
import json
import re
import sqlite3
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs

import db

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"

CONTENT_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon",
}


class ApiError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status
        self.message = message


def opt_str(body, key, default=""):
    value = body.get(key)
    if value is None:
        return default
    return str(value).strip()


def opt_num(body, key):
    value = body.get(key)
    if value is None or value == "":
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        raise ApiError(400, f"Feld '{key}' muss eine Zahl sein")


def opt_int(body, key):
    value = body.get(key)
    if value is None or value == "":
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        raise ApiError(400, f"Feld '{key}' muss eine Zahl sein")


def opt_json(body, key, default):
    value = body.get(key)
    if value is None or value == "":
        return default
    if isinstance(value, (dict, list)):
        return value
    try:
        return json.loads(value)
    except (TypeError, ValueError):
        raise ApiError(400, f"Feld '{key}' muss gültiges JSON sein")


def parse_social_media(body):
    value = opt_json(body, "social_media", [])
    if not isinstance(value, list):
        raise ApiError(400, "Feld 'social_media' muss eine Liste sein")
    return [str(v).strip() for v in value if str(v).strip()]


def row_to_dict(row):
    return dict(row) if row is not None else None


def decode_social_media(row):
    if row is None:
        return None
    row = dict(row)
    try:
        row["social_media"] = json.loads(row.get("social_media") or "[]")
    except (TypeError, ValueError):
        row["social_media"] = []
    return row


def decode_messung(row):
    if row is None:
        return None
    row = dict(row)
    try:
        row["parameter"] = json.loads(row.get("parameter") or "{}")
    except (TypeError, ValueError):
        row["parameter"] = {}
    return row


def attach_kontakte(conn, spieler):
    sid = spieler["id"]
    spieler["adressen"] = [
        dict(r)
        for r in conn.execute(
            "SELECT a.*, k.name AS kategorie FROM adresse a "
            "LEFT JOIN adresskategorie k ON k.id = a.kategorie_id "
            "WHERE a.spieler_id = ? ORDER BY a.id",
            (sid,),
        ).fetchall()
    ]
    spieler["telefonnummern"] = [
        dict(r)
        for r in conn.execute(
            "SELECT t.*, k.name AS kategorie FROM telefon t "
            "LEFT JOIN telefonkategorie k ON k.id = t.kategorie_id "
            "WHERE t.spieler_id = ? ORDER BY (lower(k.name) = 'privat') DESC, t.id",
            (sid,),
        ).fetchall()
    ]


# ---------- Spieler ----------

def list_spieler(conn, match, query, body):
    q = (query.get("q") or [""])[0].strip().lower()
    sql = """
        SELECT s.*,
               (SELECT COUNT(*) FROM racket r WHERE r.spieler_id = s.id) AS racket_anzahl
        FROM spieler s
    """
    params = []
    if q:
        sql += " WHERE lower(s.name) LIKE ? OR lower(s.vorname) LIKE ? OR lower(s.email) LIKE ?"
        like = f"%{q}%"
        params = [like, like, like]
    sql += " ORDER BY s.name COLLATE NOCASE, s.vorname COLLATE NOCASE"
    rows = conn.execute(sql, params).fetchall()
    result = [decode_social_media(r) for r in rows]
    for s in result:
        attach_kontakte(conn, s)
    return 200, result


def create_spieler(conn, match, query, body):
    name = opt_str(body, "name")
    if not name:
        raise ApiError(400, "Name ist erforderlich")
    social = json.dumps(parse_social_media(body), ensure_ascii=False)
    cur = conn.execute(
        """INSERT INTO spieler (name, vorname, adresse, telefon, email, social_media, bemerkungen)
           VALUES (?, ?, ?, ?, ?, ?, ?)""",
        (
            name,
            opt_str(body, "vorname"),
            opt_str(body, "adresse"),
            opt_str(body, "telefon"),
            opt_str(body, "email"),
            social,
            opt_str(body, "bemerkungen"),
        ),
    )
    conn.commit()
    return 201, get_spieler_by_id(conn, cur.lastrowid)


def get_spieler_by_id(conn, spieler_id):
    row = conn.execute("SELECT * FROM spieler WHERE id = ?", (spieler_id,)).fetchone()
    if row is None:
        raise ApiError(404, "Spieler nicht gefunden")
    spieler = decode_social_media(row)
    spieler["rackets"] = [
        dict(r)
        for r in conn.execute(
            "SELECT * FROM racket WHERE spieler_id = ? ORDER BY id", (spieler_id,)
        ).fetchall()
    ]
    attach_kontakte(conn, spieler)
    return spieler


def get_spieler(conn, match, query, body):
    return 200, get_spieler_by_id(conn, int(match.group(1)))


def update_spieler(conn, match, query, body):
    spieler_id = int(match.group(1))
    current = get_spieler_by_id(conn, spieler_id)
    social = json.dumps(parse_social_media(body), ensure_ascii=False)
    conn.execute(
        """UPDATE spieler SET name = ?, vorname = ?, adresse = ?, telefon = ?,
               email = ?, social_media = ?, bemerkungen = ? WHERE id = ?""",
        (
            opt_str(body, "name") or "Unbenannt",
            opt_str(body, "vorname"),
            opt_str(body, "adresse") if "adresse" in body else current["adresse"],
            opt_str(body, "telefon") if "telefon" in body else current["telefon"],
            opt_str(body, "email"),
            social,
            opt_str(body, "bemerkungen"),
            spieler_id,
        ),
    )
    conn.commit()
    return 200, get_spieler_by_id(conn, spieler_id)


def delete_spieler(conn, match, query, body):
    spieler_id = int(match.group(1))
    get_spieler_by_id(conn, spieler_id)
    conn.execute("DELETE FROM spieler WHERE id = ?", (spieler_id,))
    conn.commit()
    return 200, {"ok": True, "id": spieler_id}


# ---------- Rackets ----------

RACKET_FIELDS = (
    "bezeichnung, hersteller, modell, seriennummer, kennzeichen, statisches_gewicht_g, "
    "balance_point_mm, laenge_mm, kopfgroesse_mm2, griffstaerke, schwinggewicht, "
    "rahmen_steifigkeit, weitere_spezifikationen"
)


def racket_values(body):
    return (
        opt_str(body, "bezeichnung"),
        opt_str(body, "hersteller"),
        opt_str(body, "modell"),
        opt_str(body, "seriennummer"),
        opt_str(body, "kennzeichen"),
        opt_num(body, "statisches_gewicht_g"),
        opt_num(body, "balance_point_mm"),
        opt_num(body, "laenge_mm"),
        opt_num(body, "kopfgroesse_mm2"),
        opt_str(body, "griffstaerke"),
        opt_num(body, "schwinggewicht"),
        opt_str(body, "rahmen_steifigkeit"),
        opt_str(body, "weitere_spezifikationen"),
    )


def get_racket_by_id(conn, racket_id):
    row = conn.execute("SELECT * FROM racket WHERE id = ?", (racket_id,)).fetchone()
    if row is None:
        raise ApiError(404, "Racket nicht gefunden")
    racket = dict(row)
    racket["besaitungen"] = [
        dict(r)
        for r in conn.execute(
            "SELECT * FROM besaitung WHERE racket_id = ? ORDER BY datum DESC, id DESC",
            (racket_id,),
        ).fetchall()
    ]
    racket["messungen"] = [
        decode_messung(r)
        for r in conn.execute(
            "SELECT * FROM messung WHERE racket_id = ? ORDER BY datum DESC, id DESC",
            (racket_id,),
        ).fetchall()
    ]
    return racket


def list_rackets(conn, match, query, body):
    spieler_id = int(match.group(1))
    rows = conn.execute(
        "SELECT * FROM racket WHERE spieler_id = ? ORDER BY id", (spieler_id,)
    ).fetchall()
    return 200, [dict(r) for r in rows]


def create_racket(conn, match, query, body):
    spieler_id = int(match.group(1))
    get_spieler_by_id(conn, spieler_id)
    fields = RACKET_FIELDS.split(", ")
    cur = conn.execute(
        f"INSERT INTO racket (spieler_id, {RACKET_FIELDS}) VALUES (?, {', '.join(['?'] * len(fields))})",
        (spieler_id, *racket_values(body)),
    )
    conn.commit()
    return 201, get_racket_by_id(conn, cur.lastrowid)


def update_racket(conn, match, query, body):
    racket_id = int(match.group(1))
    get_racket_by_id(conn, racket_id)
    conn.execute(
        f"UPDATE racket SET {', '.join(f'{f} = ?' for f in RACKET_FIELDS.split(', '))} WHERE id = ?",
        (*racket_values(body), racket_id),
    )
    conn.commit()
    return 200, get_racket_by_id(conn, racket_id)


def delete_racket(conn, match, query, body):
    racket_id = int(match.group(1))
    get_racket_by_id(conn, racket_id)
    conn.execute("DELETE FROM racket WHERE id = ?", (racket_id,))
    conn.commit()
    return 200, {"ok": True, "id": racket_id}


def get_racket(conn, match, query, body):
    return 200, get_racket_by_id(conn, int(match.group(1)))


# ---------- Besaitungen ----------

BESAITUNG_FIELDS = (
    "datum, besaitungsmuster, hersteller_laengs, typ_laengs, staerke_laengs_mm, farbe_laengs, "
    "hersteller_quer, typ_quer, staerke_quer_mm, farbe_quer, farbe, material, bespannunghaerte, dt, "
    "rolle_set, maschine, method, ref_tension, tension_sheet_date, tension_sheet_no, "
    "additional_services, bemerkung, earnings, earnings_comment"
)


def besaitung_values(body):
    datum = opt_str(body, "datum")
    if not datum:
        datum = None
    return (
        datum,
        opt_str(body, "besaitungsmuster"),
        opt_str(body, "hersteller_laengs"),
        opt_str(body, "typ_laengs"),
        opt_num(body, "staerke_laengs_mm"),
        opt_str(body, "farbe_laengs"),
        opt_str(body, "hersteller_quer"),
        opt_str(body, "typ_quer"),
        opt_num(body, "staerke_quer_mm"),
        opt_str(body, "farbe_quer"),
        opt_str(body, "farbe"),
        opt_str(body, "material"),
        opt_str(body, "bespannunghaerte"),
        opt_num(body, "dt"),
        opt_str(body, "rolle_set"),
        opt_str(body, "maschine"),
        opt_str(body, "method"),
        opt_str(body, "ref_tension"),
        opt_str(body, "tension_sheet_date"),
        opt_str(body, "tension_sheet_no"),
        opt_str(body, "additional_services"),
        opt_str(body, "bemerkung"),
        opt_num(body, "earnings"),
        opt_str(body, "earnings_comment"),
    )


def list_besaitungen(conn, match, query, body):
    racket_id = int(match.group(1))
    rows = conn.execute(
        "SELECT * FROM besaitung WHERE racket_id = ? ORDER BY datum DESC, id DESC", (racket_id,)
    ).fetchall()
    return 200, [dict(r) for r in rows]


def create_besaitung(conn, match, query, body):
    racket_id = int(match.group(1))
    get_racket_by_id(conn, racket_id)
    fields = BESAITUNG_FIELDS.split(", ")
    placeholders = ["COALESCE(?, date('now'))"] + ["?"] * (len(fields) - 1)
    cur = conn.execute(
        f"INSERT INTO besaitung (racket_id, {BESAITUNG_FIELDS}) VALUES (?, {', '.join(placeholders)})",
        (racket_id, *besaitung_values(body)),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM besaitung WHERE id = ?", (cur.lastrowid,)).fetchone()
    return 201, dict(row)


def get_besaitung(conn, besaitung_id):
    row = conn.execute("SELECT * FROM besaitung WHERE id = ?", (besaitung_id,)).fetchone()
    if row is None:
        raise ApiError(404, "Besaitung nicht gefunden")
    return dict(row)


def update_besaitung(conn, match, query, body):
    besaitung_id = int(match.group(1))
    get_besaitung(conn, besaitung_id)
    conn.execute(
        f"UPDATE besaitung SET {', '.join(f'{f} = ?' for f in BESAITUNG_FIELDS.split(', '))} WHERE id = ?",
        (*besaitung_values(body), besaitung_id),
    )
    conn.commit()
    return 200, get_besaitung(conn, besaitung_id)


def delete_besaitung(conn, match, query, body):
    besaitung_id = int(match.group(1))
    get_besaitung(conn, besaitung_id)
    conn.execute("DELETE FROM besaitung WHERE id = ?", (besaitung_id,))
    conn.commit()
    return 200, {"ok": True, "id": besaitung_id}


def list_all_besaitungen(conn, match, query, body):
    rows = conn.execute(
        """SELECT b.*, r.id AS racket_id_ref, r.bezeichnung AS racket_bezeichnung,
                  r.hersteller AS racket_hersteller, r.modell AS racket_modell,
                  r.kennzeichen AS racket_kennzeichen,
                  s.name AS spieler_name, s.vorname AS spieler_vorname
           FROM besaitung b
           JOIN racket r ON r.id = b.racket_id
           JOIN spieler s ON s.id = r.spieler_id
           ORDER BY b.datum DESC, b.id DESC"""
    ).fetchall()
    return 200, [dict(r) for r in rows]


# ---------- Messungen ----------

MESSUNG_FIELDS = (
    "datum, phase, gewicht_g, balance_mm, schwinggewicht, dt_saitenbett, "
    "rahmenfrequenz_hz, parameter, tuning_beschreibung, tuning_datum"
)

PHASES = ("basis", "vor_tuning", "nach_tuning")


def messung_values(body):
    datum = opt_str(body, "datum")
    if not datum:
        raise ApiError(400, "Datum der Messung ist erforderlich")
    phase = opt_str(body, "phase", "basis")
    if phase not in PHASES:
        raise ApiError(400, f"Phase muss einer von {PHASES} sein")
    parameter = opt_json(body, "parameter", {})
    if not isinstance(parameter, dict):
        raise ApiError(400, "Feld 'parameter' muss ein Objekt sein")
    return (
        datum,
        phase,
        opt_num(body, "gewicht_g"),
        opt_num(body, "balance_mm"),
        opt_num(body, "schwinggewicht"),
        opt_num(body, "dt_saitenbett"),
        opt_num(body, "rahmenfrequenz_hz"),
        json.dumps(parameter, ensure_ascii=False),
        opt_str(body, "tuning_beschreibung"),
        opt_str(body, "tuning_datum"),
    )


def list_messungen(conn, match, query, body):
    racket_id = int(match.group(1))
    rows = conn.execute(
        "SELECT * FROM messung WHERE racket_id = ? ORDER BY datum DESC, id DESC", (racket_id,)
    ).fetchall()
    return 200, [decode_messung(r) for r in rows]


def create_messung(conn, match, query, body):
    racket_id = int(match.group(1))
    get_racket_by_id(conn, racket_id)
    cur = conn.execute(
        f"INSERT INTO messung (racket_id, {MESSUNG_FIELDS}) VALUES (?, {', '.join(['?'] * 10)})",
        (racket_id, *messung_values(body)),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM messung WHERE id = ?", (cur.lastrowid,)).fetchone()
    return 201, decode_messung(row)


def get_messung(conn, messung_id):
    row = conn.execute("SELECT * FROM messung WHERE id = ?", (messung_id,)).fetchone()
    if row is None:
        raise ApiError(404, "Messung nicht gefunden")
    return decode_messung(row)


def update_messung(conn, match, query, body):
    messung_id = int(match.group(1))
    get_messung(conn, messung_id)
    conn.execute(
        f"UPDATE messung SET {', '.join(f'{f} = ?' for f in MESSUNG_FIELDS.split(', '))} WHERE id = ?",
        (*messung_values(body), messung_id),
    )
    conn.commit()
    return 200, get_messung(conn, messung_id)


def delete_messung(conn, match, query, body):
    messung_id = int(match.group(1))
    get_messung(conn, messung_id)
    conn.execute("DELETE FROM messung WHERE id = ?", (messung_id,))
    conn.commit()
    return 200, {"ok": True, "id": messung_id}


# ---------- Kategorien (Adressen / Telefon) ----------

def _kategorie_table(match):
    return "adresskategorie" if match.group(1) == "adressen" else "telefonkategorie"


def list_kategorien(conn, match, query, body):
    table = _kategorie_table(match)
    rows = conn.execute(f"SELECT * FROM {table} ORDER BY name COLLATE NOCASE").fetchall()
    return 200, [dict(r) for r in rows]


def get_kategorie(conn, table, kategorie_id):
    row = conn.execute(f"SELECT * FROM {table} WHERE id = ?", (kategorie_id,)).fetchone()
    if row is None:
        raise ApiError(404, "Kategorie nicht gefunden")
    return dict(row)


def create_kategorie(conn, match, query, body):
    table = _kategorie_table(match)
    name = opt_str(body, "name")
    if not name:
        raise ApiError(400, "Name der Kategorie ist erforderlich")
    try:
        cur = conn.execute(f"INSERT INTO {table} (name) VALUES (?)", (name,))
    except sqlite3.IntegrityError:
        raise ApiError(400, f"Kategorie '{name}' existiert bereits")
    conn.commit()
    return 201, get_kategorie(conn, table, cur.lastrowid)


def update_kategorie(conn, match, query, body):
    table = _kategorie_table(match)
    kid = int(match.group(2))
    get_kategorie(conn, table, kid)
    name = opt_str(body, "name")
    if not name:
        raise ApiError(400, "Name der Kategorie ist erforderlich")
    try:
        conn.execute(f"UPDATE {table} SET name = ? WHERE id = ?", (name, kid))
    except sqlite3.IntegrityError:
        raise ApiError(400, f"Kategorie '{name}' existiert bereits")
    conn.commit()
    return 200, get_kategorie(conn, table, kid)


def delete_kategorie(conn, match, query, body):
    table = _kategorie_table(match)
    kid = int(match.group(2))
    get_kategorie(conn, table, kid)
    conn.execute(f"DELETE FROM {table} WHERE id = ?", (kid,))
    conn.commit()
    return 200, {"ok": True, "id": kid}


# ---------- Adressen (1..n pro Spieler) ----------

def adresse_row(conn, adresse_id):
    row = conn.execute(
        "SELECT a.*, k.name AS kategorie FROM adresse a "
        "LEFT JOIN adresskategorie k ON k.id = a.kategorie_id WHERE a.id = ?",
        (adresse_id,),
    ).fetchone()
    if row is None:
        raise ApiError(404, "Adresse nicht gefunden")
    return dict(row)


def _check_kategorie(conn, table, kategorie_id):
    if kategorie_id is None:
        return
    if not conn.execute(f"SELECT 1 FROM {table} WHERE id = ?", (kategorie_id,)).fetchone():
        raise ApiError(400, "Unbekannte Kategorie")


def adresse_values(body):
    kategorie_id = opt_int(body, "kategorie_id")
    strasse = opt_str(body, "strasse")
    plz = opt_str(body, "plz")
    ort = opt_str(body, "ort")
    notiz = opt_str(body, "notiz")
    if not (strasse or plz or ort):
        raise ApiError(400, "Adresse darf nicht leer sein (Straße, PLZ oder Ort angeben)")
    return kategorie_id, strasse, plz, ort, notiz


def list_adressen(conn, match, query, body):
    sid = int(match.group(1))
    get_spieler_by_id(conn, sid)
    rows = conn.execute(
        "SELECT a.*, k.name AS kategorie FROM adresse a "
        "LEFT JOIN adresskategorie k ON k.id = a.kategorie_id WHERE a.spieler_id = ? ORDER BY a.id",
        (sid,),
    ).fetchall()
    return 200, [dict(r) for r in rows]


def create_adresse(conn, match, query, body):
    sid = int(match.group(1))
    get_spieler_by_id(conn, sid)
    kategorie_id, strasse, plz, ort, notiz = adresse_values(body)
    _check_kategorie(conn, "adresskategorie", kategorie_id)
    cur = conn.execute(
        "INSERT INTO adresse (spieler_id, kategorie_id, strasse, plz, ort, notiz) VALUES (?, ?, ?, ?, ?, ?)",
        (sid, kategorie_id, strasse, plz, ort, notiz),
    )
    conn.commit()
    return 201, adresse_row(conn, cur.lastrowid)


def update_adresse(conn, match, query, body):
    aid = int(match.group(1))
    adresse_row(conn, aid)
    kategorie_id, strasse, plz, ort, notiz = adresse_values(body)
    _check_kategorie(conn, "adresskategorie", kategorie_id)
    conn.execute(
        "UPDATE adresse SET kategorie_id = ?, strasse = ?, plz = ?, ort = ?, notiz = ? WHERE id = ?",
        (kategorie_id, strasse, plz, ort, notiz, aid),
    )
    conn.commit()
    return 200, adresse_row(conn, aid)


def delete_adresse(conn, match, query, body):
    aid = int(match.group(1))
    adresse_row(conn, aid)
    conn.execute("DELETE FROM adresse WHERE id = ?", (aid,))
    conn.commit()
    return 200, {"ok": True, "id": aid}


# ---------- Telefonnummern (1..n pro Spieler) ----------

def telefon_row(conn, telefon_id):
    row = conn.execute(
        "SELECT t.*, k.name AS kategorie FROM telefon t "
        "LEFT JOIN telefonkategorie k ON k.id = t.kategorie_id WHERE t.id = ?",
        (telefon_id,),
    ).fetchone()
    if row is None:
        raise ApiError(404, "Telefonnummer nicht gefunden")
    return dict(row)


def telefon_values(body):
    kategorie_id = opt_int(body, "kategorie_id")
    nummer = opt_str(body, "nummer")
    if not nummer:
        raise ApiError(400, "Telefonnummer ist erforderlich")
    return kategorie_id, nummer


def list_telefon(conn, match, query, body):
    sid = int(match.group(1))
    get_spieler_by_id(conn, sid)
    rows = conn.execute(
        "SELECT t.*, k.name AS kategorie FROM telefon t "
        "LEFT JOIN telefonkategorie k ON k.id = t.kategorie_id WHERE t.spieler_id = ? "
        "ORDER BY (lower(k.name) = 'privat') DESC, t.id",
        (sid,),
    ).fetchall()
    return 200, [dict(r) for r in rows]


def create_telefon(conn, match, query, body):
    sid = int(match.group(1))
    get_spieler_by_id(conn, sid)
    kategorie_id, nummer = telefon_values(body)
    _check_kategorie(conn, "telefonkategorie", kategorie_id)
    cur = conn.execute(
        "INSERT INTO telefon (spieler_id, kategorie_id, nummer) VALUES (?, ?, ?)",
        (sid, kategorie_id, nummer),
    )
    conn.commit()
    return 201, telefon_row(conn, cur.lastrowid)


def update_telefon(conn, match, query, body):
    tid = int(match.group(1))
    telefon_row(conn, tid)
    kategorie_id, nummer = telefon_values(body)
    _check_kategorie(conn, "telefonkategorie", kategorie_id)
    conn.execute(
        "UPDATE telefon SET kategorie_id = ?, nummer = ? WHERE id = ?",
        (kategorie_id, nummer, tid),
    )
    conn.commit()
    return 200, telefon_row(conn, tid)


def delete_telefon(conn, match, query, body):
    tid = int(match.group(1))
    telefon_row(conn, tid)
    conn.execute("DELETE FROM telefon WHERE id = ?", (tid,))
    conn.commit()
    return 200, {"ok": True, "id": tid}


# ---------- Statistik ----------

def stats(conn, match, query, body):
    def count(table):
        return conn.execute(f"SELECT COUNT(*) AS c FROM {table}").fetchone()["c"]

    return 200, {
        "spieler": count("spieler"),
        "rackets": count("racket"),
        "besaitungen": count("besaitung"),
        "messungen": count("messung"),
        "adressen": count("adresse"),
        "telefonnummern": count("telefon"),
    }


ROUTES = [
    ("GET", r"^/api/spieler$", list_spieler),
    ("POST", r"^/api/spieler$", create_spieler),
    ("GET", r"^/api/spieler/(\d+)$", get_spieler),
    ("PUT", r"^/api/spieler/(\d+)$", update_spieler),
    ("DELETE", r"^/api/spieler/(\d+)$", delete_spieler),
    ("GET", r"^/api/spieler/(\d+)/rackets$", list_rackets),
    ("POST", r"^/api/spieler/(\d+)/rackets$", create_racket),
    ("GET", r"^/api/rackets/(\d+)$", get_racket),
    ("PUT", r"^/api/rackets/(\d+)$", update_racket),
    ("DELETE", r"^/api/rackets/(\d+)$", delete_racket),
    ("GET", r"^/api/rackets/(\d+)/besaitungen$", list_besaitungen),
    ("POST", r"^/api/rackets/(\d+)/besaitungen$", create_besaitung),
    ("GET", r"^/api/besaitungen$", list_all_besaitungen),
    ("PUT", r"^/api/besaitungen/(\d+)$", update_besaitung),
    ("DELETE", r"^/api/besaitungen/(\d+)$", delete_besaitung),
    ("GET", r"^/api/rackets/(\d+)/messungen$", list_messungen),
    ("POST", r"^/api/rackets/(\d+)/messungen$", create_messung),
    ("PUT", r"^/api/messungen/(\d+)$", update_messung),
    ("DELETE", r"^/api/messungen/(\d+)$", delete_messung),
    ("GET", r"^/api/kategorien/(adressen|telefon)$", list_kategorien),
    ("POST", r"^/api/kategorien/(adressen|telefon)$", create_kategorie),
    ("PUT", r"^/api/kategorien/(adressen|telefon)/(\d+)$", update_kategorie),
    ("DELETE", r"^/api/kategorien/(adressen|telefon)/(\d+)$", delete_kategorie),
    ("GET", r"^/api/spieler/(\d+)/adressen$", list_adressen),
    ("POST", r"^/api/spieler/(\d+)/adressen$", create_adresse),
    ("PUT", r"^/api/adressen/(\d+)$", update_adresse),
    ("DELETE", r"^/api/adressen/(\d+)$", delete_adresse),
    ("GET", r"^/api/spieler/(\d+)/telefon$", list_telefon),
    ("POST", r"^/api/spieler/(\d+)/telefon$", create_telefon),
    ("PUT", r"^/api/telefon/(\d+)$", update_telefon),
    ("DELETE", r"^/api/telefon/(\d+)$", delete_telefon),
    ("GET", r"^/api/stats$", stats),
]


class Handler(BaseHTTPRequestHandler):
    server_version = "RacketVerwaltung/1.0"

    def log_message(self, fmt, *args):
        pass

    def _send_json(self, status, payload):
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _send_static(self, path):
        if path in ("/", ""):
            path = "/index.html"
        safe = Path(path.lstrip("/"))
        if safe.is_absolute() or ".." in safe.parts:
            self._send_json(400, {"error": "Ungültiger Pfad"})
            return
        file_path = STATIC_DIR / safe
        if not file_path.is_file():
            self._send_json(404, {"error": "Nicht gefunden"})
            return
        content = file_path.read_bytes()
        ctype = CONTENT_TYPES.get(file_path.suffix.lower(), "application/octet-stream")
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def _read_body(self):
        length = int(self.headers.get("Content-Length") or 0)
        if length == 0:
            return {}
        raw = self.rfile.read(length)
        try:
            return json.loads(raw.decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            raise ApiError(400, "Ungültiger JSON-Body")

    def _handle(self, method):
        parsed = urlparse(self.path)
        path = parsed.path
        query = parse_qs(parsed.query)
        if path.startswith("/api/"):
            try:
                body = self._read_body() if method in ("POST", "PUT") else {}
                for route_method, pattern, func in ROUTES:
                    if route_method != method:
                        continue
                    match = re.match(pattern, path)
                    if match:
                        conn = db.connect()
                        try:
                            status, payload = func(conn, match, query, body)
                        finally:
                            conn.close()
                        self._send_json(status, payload)
                        return
                self._send_json(404, {"error": "Endpunkt nicht gefunden"})
            except ApiError as exc:
                self._send_json(exc.status, {"error": exc.message})
            except ValueError:
                self._send_json(400, {"error": "Ungültige ID"})
        else:
            if method != "GET":
                self._send_json(405, {"error": "Nur GET erlaubt"})
                return
            self._send_static(path)

    def do_GET(self):
        self._handle("GET")

    def do_POST(self):
        self._handle("POST")

    def do_PUT(self):
        self._handle("PUT")

    def do_DELETE(self):
        self._handle("DELETE")


def main():
    import os

    db.init()
    port = int(os.environ.get("PORT", "8000"))
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    print(f"Racket-Verwaltung läuft auf http://127.0.0.1:{port}  (DB: {db.DB_PATH})")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
