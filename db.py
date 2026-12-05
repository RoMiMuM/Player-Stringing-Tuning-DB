import os
import sqlite3
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = os.environ.get("RACKET_DB", str(BASE_DIR / "rackets.db"))

SCHEMA = """
CREATE TABLE IF NOT EXISTS spieler (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    vorname TEXT NOT NULL DEFAULT '',
    adresse TEXT NOT NULL DEFAULT '',
    telefon TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    social_media TEXT NOT NULL DEFAULT '[]',
    bemerkungen TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS adresskategorie (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS telefonkategorie (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS adresse (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    spieler_id INTEGER NOT NULL REFERENCES spieler(id) ON DELETE CASCADE,
    kategorie_id INTEGER REFERENCES adresskategorie(id) ON DELETE SET NULL,
    strasse TEXT NOT NULL DEFAULT '',
    plz TEXT NOT NULL DEFAULT '',
    ort TEXT NOT NULL DEFAULT '',
    notiz TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS telefon (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    spieler_id INTEGER NOT NULL REFERENCES spieler(id) ON DELETE CASCADE,
    kategorie_id INTEGER REFERENCES telefonkategorie(id) ON DELETE SET NULL,
    nummer TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS racket (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    spieler_id INTEGER NOT NULL REFERENCES spieler(id) ON DELETE CASCADE,
    bezeichnung TEXT NOT NULL DEFAULT '',
    hersteller TEXT NOT NULL DEFAULT '',
    modell TEXT NOT NULL DEFAULT '',
    seriennummer TEXT NOT NULL DEFAULT '',
    kennzeichen TEXT NOT NULL DEFAULT '',
    statisches_gewicht_g REAL,
    balance_point_mm REAL,
    laenge_mm REAL,
    kopfgroesse_mm2 REAL,
    griffstaerke TEXT NOT NULL DEFAULT '',
    schwinggewicht REAL,
    rahmen_steifigkeit TEXT NOT NULL DEFAULT '',
    weitere_spezifikationen TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS besaitung (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    racket_id INTEGER NOT NULL REFERENCES racket(id) ON DELETE CASCADE,
    datum TEXT NOT NULL DEFAULT (date('now')),
    besaitungsmuster TEXT NOT NULL DEFAULT '',
    hersteller_laengs TEXT NOT NULL DEFAULT '',
    typ_laengs TEXT NOT NULL DEFAULT '',
    staerke_laengs_mm REAL,
    farbe_laengs TEXT NOT NULL DEFAULT '',
    hersteller_quer TEXT NOT NULL DEFAULT '',
    typ_quer TEXT NOT NULL DEFAULT '',
    staerke_quer_mm REAL,
    farbe_quer TEXT NOT NULL DEFAULT '',
    farbe TEXT NOT NULL DEFAULT '',
    material TEXT NOT NULL DEFAULT '',
    bespannunghaerte TEXT NOT NULL DEFAULT '',
    dt REAL,
    rolle_set TEXT NOT NULL DEFAULT '',
    maschine TEXT NOT NULL DEFAULT '',
    method TEXT NOT NULL DEFAULT '',
    ref_tension TEXT NOT NULL DEFAULT '',
    tension_sheet_date TEXT NOT NULL DEFAULT '',
    tension_sheet_no TEXT NOT NULL DEFAULT '',
    additional_services TEXT NOT NULL DEFAULT '',
    bemerkung TEXT NOT NULL DEFAULT '',
    earnings REAL,
    earnings_comment TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS messung (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    racket_id INTEGER NOT NULL REFERENCES racket(id) ON DELETE CASCADE,
    datum TEXT NOT NULL,
    phase TEXT NOT NULL DEFAULT 'basis'
        CHECK (phase IN ('basis', 'vor_tuning', 'nach_tuning')),
    gewicht_g REAL,
    balance_mm REAL,
    schwinggewicht REAL,
    dt_saitenbett REAL,
    rahmenfrequenz_hz REAL,
    parameter TEXT NOT NULL DEFAULT '{}',
    tuning_beschreibung TEXT NOT NULL DEFAULT '',
    tuning_datum TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_racket_spieler ON racket(spieler_id);
CREATE INDEX IF NOT EXISTS idx_besaitung_racket ON besaitung(racket_id);
CREATE INDEX IF NOT EXISTS idx_messung_racket ON messung(racket_id);
CREATE INDEX IF NOT EXISTS idx_adresse_spieler ON adresse(spieler_id);
CREATE INDEX IF NOT EXISTS idx_telefon_spieler ON telefon(spieler_id);
"""

# Spalten, die per ALTER TABLE nachgezogen werden, falls die DB schon existiert
EXTRA_COLUMNS = {
    "racket": {"kennzeichen": "TEXT NOT NULL DEFAULT ''"},
    "besaitung": {
        "besaitungsmuster": "TEXT NOT NULL DEFAULT ''",
        "typ_laengs": "TEXT NOT NULL DEFAULT ''",
        "farbe_laengs": "TEXT NOT NULL DEFAULT ''",
        "typ_quer": "TEXT NOT NULL DEFAULT ''",
        "farbe_quer": "TEXT NOT NULL DEFAULT ''",
        "dt": "REAL",
        "rolle_set": "TEXT NOT NULL DEFAULT ''",
        "maschine": "TEXT NOT NULL DEFAULT ''",
        "method": "TEXT NOT NULL DEFAULT ''",
        "ref_tension": "TEXT NOT NULL DEFAULT ''",
        "tension_sheet_date": "TEXT NOT NULL DEFAULT ''",
        "tension_sheet_no": "TEXT NOT NULL DEFAULT ''",
        "additional_services": "TEXT NOT NULL DEFAULT ''",
        "earnings": "REAL",
        "earnings_comment": "TEXT NOT NULL DEFAULT ''",
    },
}


def connect():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def _ensure_columns(conn, table, columns):
    existing = {r["name"] for r in conn.execute(f"PRAGMA table_info({table})").fetchall()}
    for col, decl in columns.items():
        if col not in existing:
            conn.execute(f"ALTER TABLE {table} ADD COLUMN {col} {decl}")


def init():
    with connect() as conn:
        conn.executescript(SCHEMA)
        for table, columns in EXTRA_COLUMNS.items():
            _ensure_columns(conn, table, columns)
        conn.execute("INSERT OR IGNORE INTO adresskategorie (name) VALUES ('Privat'), ('Arbeit')")
        conn.execute("INSERT OR IGNORE INTO telefonkategorie (name) VALUES ('Privat'), ('Arbeit'), ('Mobil')")
        for row in conn.execute("SELECT id, adresse, telefon FROM spieler").fetchall():
            sid = row["id"]
            if row["adresse"].strip() and not conn.execute(
                "SELECT 1 FROM adresse WHERE spieler_id = ?", (sid,)
            ).fetchone():
                kid = conn.execute(
                    "SELECT id FROM adresskategorie WHERE lower(name) = 'privat'"
                ).fetchone()
                conn.execute(
                    "INSERT INTO adresse (spieler_id, kategorie_id, strasse) VALUES (?, ?, ?)",
                    (sid, kid["id"] if kid else None, row["adresse"].strip()),
                )
            if row["telefon"].strip() and not conn.execute(
                "SELECT 1 FROM telefon WHERE spieler_id = ?", (sid,)
            ).fetchone():
                kid = conn.execute(
                    "SELECT id FROM telefonkategorie WHERE lower(name) = 'privat'"
                ).fetchone()
                conn.execute(
                    "INSERT INTO telefon (spieler_id, kategorie_id, nummer) VALUES (?, ?, ?)",
                    (sid, kid["id"] if kid else None, row["telefon"].strip()),
                )
        conn.commit()
