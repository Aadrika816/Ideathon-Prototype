"""
InfoShield Database Management Module
Supports MySQL 8.0+ via PyMySQL with connection pooling and an automatic 
SQLite fallback for local offline testing and instant demonstration.
"""
import json
import logging
import sqlite3
from pathlib import Path
from flask import g, current_app
import pymysql
from pymysql.cursors import DictCursor

logger = logging.getLogger("infoshield.db")


def get_db():
    """
    Get or create a database connection for the current Flask request context.
    """
    if "db" not in g:
        config = current_app.config
        engine = config.get("DB_ENGINE", "mysql").lower()

        if engine == "mysql":
            try:
                g.db = pymysql.connect(
                    host=config.get("MYSQL_HOST", "localhost"),
                    port=config.get("MYSQL_PORT", 3306),
                    user=config.get("MYSQL_USER", "root"),
                    password=config.get("MYSQL_PASSWORD", ""),
                    database=config.get("MYSQL_DB", "infoshield_db"),
                    charset="utf8mb4",
                    cursorclass=DictCursor,
                    autocommit=False,
                    connect_timeout=3
                )
                g.db_type = "mysql"
            except Exception as e:
                logger.warning(
                    f"MySQL connection to {config.get('MYSQL_HOST')}:{config.get('MYSQL_PORT')} "
                    f"failed ({e}). Activating automatic SQLite fallback for local development."
                )
                g.db = _get_sqlite_connection(config)
                g.db_type = "sqlite"
        else:
            g.db = _get_sqlite_connection(config)
            g.db_type = "sqlite"

    return g.db


def _get_sqlite_connection(config):
    """Internal helper to initialize an SQLite connection."""
    sqlite_path = config.get("SQLITE_PATH", "infoshield_dev.db")
    conn = sqlite3.connect(sqlite_path)
    conn.row_factory = sqlite3.Row
    return conn


def close_db(e=None):
    """Close the database connection at the end of the request."""
    db = g.pop("db", None)
    if db is not None:
        try:
            db.close()
        except Exception:
            pass


def query_db(query, args=(), one=False):
    """
    Execute a SELECT query and return results as Python dicts.
    """
    db = get_db()
    db_type = getattr(g, "db_type", "mysql")

    if db_type == "mysql":
        with db.cursor() as cursor:
            # MySQL uses %s formatting
            mysql_query = query.replace("?", "%s")
            cursor.execute(mysql_query, args)
            rows = cursor.fetchall()
            return (rows[0] if rows else None) if one else rows
    else:
        # SQLite uses ? formatting
        sqlite_query = query.replace("%s", "?")
        cur = db.cursor()
        cur.execute(sqlite_query, args)
        rows = [dict(row) for row in cur.fetchall()]
        cur.close()
        return (rows[0] if rows else None) if one else rows


def execute_db(query, args=(), commit=True):
    """
    Execute an INSERT, UPDATE, or DELETE query and return the last inserted ID.
    """
    db = get_db()
    db_type = getattr(g, "db_type", "mysql")

    if db_type == "mysql":
        with db.cursor() as cursor:
            mysql_query = query.replace("?", "%s")
            cursor.execute(mysql_query, args)
            last_id = cursor.lastrowid
        if commit:
            db.commit()
        return last_id
    else:
        sqlite_query = query.replace("%s", "?")
        cur = db.cursor()
        cur.execute(sqlite_query, args)
        last_id = cur.lastrowid
        cur.close()
        if commit:
            db.commit()
        return last_id


def init_db(app):
    """
    Initialize database tables and seed data if not present.
    """
    with app.app_context():
        config = app.config
        engine = config.get("DB_ENGINE", "mysql").lower()

        if engine == "mysql":
            try:
                # Attempt to create database if not existing
                root_conn = pymysql.connect(
                    host=config.get("MYSQL_HOST", "localhost"),
                    port=config.get("MYSQL_PORT", 3306),
                    user=config.get("MYSQL_USER", "root"),
                    password=config.get("MYSQL_PASSWORD", ""),
                    charset="utf8mb4",
                    connect_timeout=3
                )
                with root_conn.cursor() as cur:
                    cur.execute(f"CREATE DATABASE IF NOT EXISTS `{config.get('MYSQL_DB', 'infoshield_db')}` CHARACTER SET utf8mb4;")
                root_conn.commit()
                root_conn.close()

                # Execute schema.sql on target database
                schema_path = Path(__file__).parent / "schema.sql"
                if schema_path.exists():
                    with open(schema_path, "r", encoding="utf-8") as f:
                        sql_commands = f.read()

                    db = get_db()
                    with db.cursor() as cur:
                        for stmt in sql_commands.split(";"):
                            clean_stmt = stmt.strip()
                            if clean_stmt and not clean_stmt.startswith("--") and not clean_stmt.lower().startswith("use "):
                                try:
                                    cur.execute(clean_stmt)
                                except Exception as err:
                                    logger.debug(f"Statement execution notice: {err}")
                    db.commit()
                    logger.info("MySQL database initialized successfully from schema.sql.")
                    return
            except Exception as e:
                logger.warning(f"MySQL initialization failed ({e}). Initializing SQLite fallback...")

        # Initialize SQLite fallback schema
        _init_sqlite_schema(app)


def _init_sqlite_schema(app):
    """Initialize and upgrade tables in SQLite fallback database with expanded seed data."""
    from services.seed_data import (
        VERIFIED_SCHEMES_SEED,
        VERIFIED_SCHOLARSHIPS_SEED,
        VERIFIED_SCAMS_SEED,
        VERIFIED_FRAUD_MESSAGES_SEED,
        VERIFIED_WEBSITES_SEED,
        SCAM_AWARENESS_CENTRE_SEED,
    )

    sqlite_path = app.config.get("SQLITE_PATH", "infoshield_dev.db")
    conn = sqlite3.connect(sqlite_path)
    cur = conn.cursor()

    cur.executescript("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            role TEXT DEFAULT 'citizen',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            last_login TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS scans (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            input_type TEXT NOT NULL DEFAULT 'message',
            raw_input TEXT NOT NULL,
            verdict TEXT NOT NULL,
            verdict_title TEXT NOT NULL,
            risk_score INTEGER NOT NULL,
            category_detected TEXT,
            primary_trigger TEXT,
            red_flags_json TEXT,
            matched_scheme_id TEXT,
            ip_address TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
        );

        CREATE TABLE IF NOT EXISTS scam_reports (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            reporter_name TEXT NOT NULL,
            reporter_contact TEXT NOT NULL,
            category TEXT NOT NULL,
            scam_title TEXT NOT NULL,
            claimed_amount TEXT,
            demanded_fee TEXT,
            suspicious_url TEXT,
            suspicious_phone TEXT,
            evidence_text TEXT NOT NULL,
            status TEXT DEFAULT 'PENDING',
            cyber_ack_number TEXT UNIQUE,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
        );

        CREATE TABLE IF NOT EXISTS official_schemes (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            short_name TEXT NOT NULL,
            category TEXT NOT NULL,
            subcategory TEXT DEFAULT 'Public Welfare',
            scheme_level TEXT DEFAULT 'Central',
            state_name TEXT DEFAULT 'All India',
            ministry TEXT NOT NULL,
            description TEXT DEFAULT '',
            official_domain TEXT NOT NULL,
            official_url TEXT NOT NULL,
            application_link TEXT DEFAULT '',
            source_url TEXT DEFAULT 'https://www.myscheme.gov.in',
            fee_required INTEGER DEFAULT 0,
            official_fee TEXT DEFAULT '₹0 (Completely Free)',
            max_benefit_numeric REAL DEFAULT 0,
            benefit_summary TEXT NOT NULL,
            target_audience TEXT NOT NULL,
            application_process TEXT DEFAULT 'Apply online via official .gov.in portal or nearest CSC.',
            keywords_json TEXT NOT NULL,
            synonyms_json TEXT DEFAULT '[]',
            verified_notice TEXT NOT NULL,
            verification_status TEXT DEFAULT 'verified',
            last_verified_date TEXT DEFAULT '2026-11-15',
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS scholarships (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            short_name TEXT NOT NULL,
            category TEXT NOT NULL,
            scholarship_level TEXT DEFAULT 'Central',
            department TEXT NOT NULL,
            eligibility TEXT NOT NULL,
            documents_required TEXT NOT NULL,
            application_deadline TEXT NOT NULL,
            benefits TEXT NOT NULL,
            max_amount_numeric REAL DEFAULT 0,
            official_domain TEXT NOT NULL,
            official_url TEXT NOT NULL,
            source_url TEXT DEFAULT 'https://scholarships.gov.in',
            verification_status TEXT DEFAULT 'verified',
            last_verified_date TEXT DEFAULT '2026-11-15',
            keywords_json TEXT NOT NULL,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS pib_fact_checks (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            scam_type TEXT NOT NULL,
            pib_verdict TEXT NOT NULL,
            pib_summary TEXT NOT NULL,
            ref_url TEXT NOT NULL,
            debunk_proof TEXT NOT NULL,
            warning_signs TEXT DEFAULT '',
            verification_status TEXT DEFAULT 'verified',
            last_verified_date TEXT DEFAULT '2026-11-15',
            keywords_json TEXT NOT NULL,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS fraud_messages (
            id TEXT PRIMARY KEY,
            message_content TEXT NOT NULL,
            scam_category TEXT NOT NULL,
            warning_signs_json TEXT NOT NULL,
            risk_indicators_json TEXT NOT NULL,
            risk_score INTEGER DEFAULT 90,
            explanation TEXT NOT NULL,
            recommended_action TEXT NOT NULL,
            source_url TEXT DEFAULT 'https://cybercrime.gov.in',
            verification_status TEXT DEFAULT 'verified',
            last_verified_date TEXT DEFAULT '2026-11-15',
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS verified_websites (
            id TEXT PRIMARY KEY,
            domain TEXT NOT NULL UNIQUE,
            website_url TEXT NOT NULL,
            portal_name TEXT NOT NULL,
            category TEXT NOT NULL,
            department TEXT NOT NULL,
            purpose TEXT NOT NULL,
            verification_status TEXT DEFAULT 'verified',
            verification_date TEXT DEFAULT '2026-11-15',
            source_url TEXT DEFAULT 'https://www.india.gov.in',
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS db_sync_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            sync_type TEXT NOT NULL,
            records_added INTEGER DEFAULT 0,
            records_updated INTEGER DEFAULT 0,
            duplicates_skipped INTEGER DEFAULT 0,
            outdated_flagged INTEGER DEFAULT 0,
            source_summary TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS scam_awareness_items (
            id TEXT PRIMARY KEY,
            item_type TEXT NOT NULL,
            title TEXT NOT NULL,
            icon TEXT DEFAULT '',
            short_description TEXT NOT NULL,
            detail_json TEXT DEFAULT '{}',
            source_name TEXT DEFAULT 'InfoShield Verified',
            source_url TEXT DEFAULT 'https://cybercrime.gov.in',
            published_date TEXT DEFAULT '2026-11-16',
            verification_status TEXT DEFAULT 'verified',
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS feedback (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT NOT NULL,
            message TEXT NOT NULL,
            rating INTEGER DEFAULT 5,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        );
    """)

    # Safe schema migrations for existing SQLite databases
    scheme_migrations = [
        ("subcategory", "TEXT DEFAULT 'Public Welfare'"),
        ("scheme_level", "TEXT DEFAULT 'Central'"),
        ("state_name", "TEXT DEFAULT 'All India'"),
        ("description", "TEXT DEFAULT ''"),
        ("application_link", "TEXT DEFAULT ''"),
        ("source_url", "TEXT DEFAULT 'https://www.myscheme.gov.in'"),
        ("application_process", "TEXT DEFAULT 'Apply online via official .gov.in portal or nearest CSC.'"),
        ("synonyms_json", "TEXT DEFAULT '[]'"),
        ("verification_status", "TEXT DEFAULT 'verified'"),
        ("last_verified_date", "TEXT DEFAULT '2026-11-15'"),
        ("updated_at", "TIMESTAMP DEFAULT CURRENT_TIMESTAMP")
    ]
    for col, col_def in scheme_migrations:
        try:
            cur.execute(f"ALTER TABLE official_schemes ADD COLUMN {col} {col_def}")
        except Exception:
            pass

    # Create database indexes for fast keyword and category searching
    cur.executescript("""
        CREATE INDEX IF NOT EXISTS idx_schemes_category ON official_schemes(category);
        CREATE INDEX IF NOT EXISTS idx_schemes_subcat ON official_schemes(subcategory);
        CREATE INDEX IF NOT EXISTS idx_schemes_keywords ON official_schemes(keywords_json);
        CREATE INDEX IF NOT EXISTS idx_scholarships_cat ON scholarships(category);
        CREATE INDEX IF NOT EXISTS idx_scholarships_keywords ON scholarships(keywords_json);
    """)

    pib_migrations = [
        ("warning_signs", "TEXT DEFAULT ''"),
        ("verification_status", "TEXT DEFAULT 'verified'"),
        ("last_verified_date", "TEXT DEFAULT '2026-11-15'"),
        ("updated_at", "TIMESTAMP DEFAULT CURRENT_TIMESTAMP")
    ]
    for col, col_def in pib_migrations:
        try:
            cur.execute(f"ALTER TABLE pib_fact_checks ADD COLUMN {col} {col_def}")
        except Exception:
            pass

    # Upsert A. Government Schemes
    for s in VERIFIED_SCHEMES_SEED:
        cur.execute("""
            INSERT OR REPLACE INTO official_schemes (
                id, name, short_name, category, subcategory, scheme_level, state_name, ministry,
                description, official_domain, official_url, application_link, source_url,
                fee_required, official_fee, max_benefit_numeric, benefit_summary,
                target_audience, application_process, keywords_json, synonyms_json, verified_notice,
                verification_status, last_verified_date
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            s["id"], s["name"], s["short_name"], s["category"],
            s.get("subcategory", "Public Welfare"),
            s.get("scheme_level", "Central"), s.get("state_name", "All India"),
            s["ministry"], s.get("description", s["benefit_summary"]),
            s["official_domain"], s["official_url"],
            s.get("application_link", s["official_url"]),
            s.get("source_url", s["official_url"]),
            s.get("fee_required", 0), s.get("official_fee", "₹0 (Completely Free)"),
            s.get("max_benefit_numeric", 0.0), s["benefit_summary"],
            s["target_audience"], s.get("application_process", "Apply online via official .gov.in portal."),
            json.dumps(s.get("keywords", []), ensure_ascii=False),
            json.dumps(s.get("synonyms", []), ensure_ascii=False),
            s["verified_notice"],
            s.get("verification_status", "verified"), s.get("last_verified_date", "2026-11-15")
        ))

    # Upsert B. Scholarships
    for sch in VERIFIED_SCHOLARSHIPS_SEED:
        cur.execute("""
            INSERT OR REPLACE INTO scholarships (
                id, name, short_name, category, scholarship_level, department,
                eligibility, documents_required, application_deadline, benefits,
                max_amount_numeric, official_domain, official_url, source_url,
                verification_status, last_verified_date, keywords_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            sch["id"], sch["name"], sch["short_name"], sch["category"],
            sch.get("scholarship_level", "Central"), sch["department"],
            sch["eligibility"], sch["documents_required"], sch["application_deadline"],
            sch["benefits"], sch.get("max_amount_numeric", 0.0),
            sch["official_domain"], sch["official_url"], sch.get("source_url", sch["official_url"]),
            sch.get("verification_status", "verified"), sch.get("last_verified_date", "2026-11-15"),
            json.dumps(sch.get("keywords", []))
        ))

    # Upsert C. Scams / PIB Fact Checks
    for sc in VERIFIED_SCAMS_SEED:
        cur.execute("""
            INSERT OR REPLACE INTO pib_fact_checks (
                id, title, scam_type, pib_verdict, pib_summary, ref_url,
                debunk_proof, warning_signs, verification_status, last_verified_date, keywords_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            sc["id"], sc["title"], sc["scam_type"], sc["pib_verdict"],
            sc["pib_summary"], sc["ref_url"], sc["debunk_proof"],
            sc.get("warning_signs", ""), sc.get("verification_status", "verified"),
            sc.get("last_verified_date", "2026-11-15"), json.dumps(sc.get("keywords", []))
        ))

    # Upsert D. Fraud Messages
    for fm in VERIFIED_FRAUD_MESSAGES_SEED:
        cur.execute("""
            INSERT OR REPLACE INTO fraud_messages (
                id, message_content, scam_category, warning_signs_json,
                risk_indicators_json, risk_score, explanation, recommended_action,
                source_url, verification_status, last_verified_date
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            fm["id"], fm["message_content"], fm["scam_category"],
            json.dumps(fm.get("warning_signs", [])),
            json.dumps(fm.get("risk_indicators", [])),
            fm.get("risk_score", 92), fm["explanation"], fm["recommended_action"],
            fm.get("source_url", "https://cybercrime.gov.in"),
            fm.get("verification_status", "verified"), fm.get("last_verified_date", "2026-11-15")
        ))

    # Upsert E. Verified Websites
    for vw in VERIFIED_WEBSITES_SEED:
        cur.execute("""
            INSERT OR REPLACE INTO verified_websites (
                id, domain, website_url, portal_name, category, department,
                purpose, verification_status, verification_date, source_url
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            vw["id"], vw["domain"].lower(), vw["website_url"], vw["portal_name"],
            vw["category"], vw["department"], vw["purpose"],
            vw.get("verification_status", "verified"), vw.get("verification_date", "2026-11-15"),
            vw.get("source_url", vw["website_url"])
        ))

    # Upsert F. Scam Awareness Centre Items
    for sa in SCAM_AWARENESS_CENTRE_SEED:
        cur.execute("""
            INSERT OR REPLACE INTO scam_awareness_items (
                id, item_type, title, icon, short_description, detail_json,
                source_name, source_url, published_date, verification_status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            sa["id"], sa["item_type"], sa["title"], sa.get("icon", ""),
            sa["short_description"], json.dumps(sa.get("detail_json", {}), ensure_ascii=False),
            sa.get("source_name", "Official Source"), sa.get("source_url", "https://cybercrime.gov.in"),
            sa.get("published_date", "2026-11-16"), sa.get("verification_status", "verified")
        ))

    conn.commit()
    conn.close()
    logger.info("SQLite database initialized and expanded with verified ground-truth datasets.")
