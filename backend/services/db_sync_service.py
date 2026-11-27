"""
InfoShield - Automatic Database Update, Import, Deduplication & Knowledge Search Service
Manages:
1. Data import & upsert across all 5 knowledge tables
2. Duplicate detection & validation (preventing sensitive data storage)
3. Outdated record detection & verification status management (verified, pending_verification, outdated)
4. Paginated multi-criteria search & filtering
"""
import re
import json
from difflib import SequenceMatcher
from datetime import datetime, timedelta
from database import query_db, execute_db
from services.seed_data import (
    VERIFIED_SCHEMES_SEED,
    VERIFIED_SCHOLARSHIPS_SEED,
    VERIFIED_SCAMS_SEED,
    VERIFIED_FRAUD_MESSAGES_SEED,
    VERIFIED_WEBSITES_SEED,
    SCAM_AWARENESS_CENTRE_SEED,
)

VALID_STATUSES = ("verified", "pending_verification", "outdated")
SENSITIVE_PATTERN = re.compile(
    r"\b(upi\s*pin\s*[:=]\s*\d{4,6}|otp\s*[:=]\s*\d{4,6}|password\s*[:=]\s*\S+|aadhaar\s*[:=]?\s*\d{4}\s*\d{4}\s*\d{4})\b",
    re.IGNORECASE,
)


class DatabaseSyncService:
    """Service for database expansion, synchronization, validation, and search."""

    @staticmethod
    def contains_sensitive_user_data(payload_text: str) -> bool:
        """Ensure we never store users' passwords, OTPs, UPI PINs, or raw Aadhaar numbers."""
        return bool(SENSITIVE_PATTERN.search(payload_text or ""))

    @classmethod
    def get_database_overview(cls) -> dict:
        """Return comprehensive health and record counts across all 5 expanded database tables."""
        tables = [
            ("schemes", "official_schemes", "last_verified_date"),
            ("scholarships", "scholarships", "last_verified_date"),
            ("scams", "pib_fact_checks", "last_verified_date"),
            ("fraudMessages", "fraud_messages", "last_verified_date"),
            ("verifiedWebsites", "verified_websites", "verification_date"),
            ("awarenessCentre", "scam_awareness_items", "published_date"),
        ]
        summary = {}
        total_records = 0
        status_totals = {"verified": 0, "pending_verification": 0, "outdated": 0}

        for key, table, date_col in tables:
            count_row = query_db(f"SELECT COUNT(*) as count FROM {table}", one=True)
            cnt = count_row["count"] if count_row else 0
            total_records += cnt

            v_row = query_db(f"SELECT COUNT(*) as count FROM {table} WHERE verification_status = 'verified'", one=True)
            p_row = query_db(f"SELECT COUNT(*) as count FROM {table} WHERE verification_status = 'pending_verification'", one=True)
            o_row = query_db(f"SELECT COUNT(*) as count FROM {table} WHERE verification_status = 'outdated'", one=True)

            v_cnt = v_row["count"] if v_row else 0
            p_cnt = p_row["count"] if p_row else 0
            o_cnt = o_row["count"] if o_row else 0

            status_totals["verified"] += v_cnt
            status_totals["pending_verification"] += p_cnt
            status_totals["outdated"] += o_cnt

            summary[key] = {
                "table": table,
                "total": cnt,
                "verified": v_cnt,
                "pendingVerification": p_cnt,
                "outdated": o_cnt,
            }

        recent_syncs = query_db("SELECT * FROM db_sync_logs ORDER BY id DESC LIMIT 5")

        return {
            "totalKnowledgeRecords": total_records,
            "statusBreakdown": status_totals,
            "tables": summary,
            "officialSourcesConnected": [
                "myScheme.gov.in",
                "scholarships.gov.in (National Scholarship Portal)",
                "factcheck.pib.gov.in (PIB Fact Check)",
                "cybercrime.gov.in (National Cyber Crime Portal - 1930)",
                "india.gov.in & State Government Portals",
            ],
            "recentSyncLogs": recent_syncs,
        }

    @classmethod
    def detect_outdated_records(cls, threshold_days: int = 180, auto_mark: bool = True) -> dict:
        """Scan all knowledge tables for records whose last_verified_date is older than threshold_days."""
        cutoff = (datetime.now() - timedelta(days=threshold_days)).strftime("%Y-%m-%d")
        tables = [
            ("official_schemes", "last_verified_date"),
            ("scholarships", "last_verified_date"),
            ("pib_fact_checks", "last_verified_date"),
            ("fraud_messages", "last_verified_date"),
            ("verified_websites", "verification_date"),
        ]
        outdated_found = []

        for table, date_col in tables:
            rows = query_db(f"SELECT id, {date_col} as vdate, verification_status FROM {table}")
            for r in rows:
                vdate = (r.get("vdate") or "").strip()
                if vdate and vdate < cutoff:
                    outdated_found.append({"table": table, "id": r["id"], "lastVerifiedDate": vdate})
                    if auto_mark and r.get("verification_status") != "outdated":
                        execute_db(
                            f"UPDATE {table} SET verification_status = 'outdated' WHERE id = %s",
                            (r["id"],),
                        )

        return {
            "cutoffDate": cutoff,
            "thresholdDays": threshold_days,
            "outdatedCount": len(outdated_found),
            "outdatedRecords": outdated_found,
        }

    @classmethod
    def update_record_status(cls, dataset: str, record_id: str, new_status: str) -> dict:
        """Mark a record as verified, pending_verification, or outdated."""
        if new_status not in VALID_STATUSES:
            raise ValueError(f"Invalid status '{new_status}'. Must be one of {VALID_STATUSES}.")

        table_map = {
            "schemes": ("official_schemes", "last_verified_date"),
            "official_schemes": ("official_schemes", "last_verified_date"),
            "scholarships": ("scholarships", "last_verified_date"),
            "scams": ("pib_fact_checks", "last_verified_date"),
            "pib_fact_checks": ("pib_fact_checks", "last_verified_date"),
            "fraud_messages": ("fraud_messages", "last_verified_date"),
            "verified_websites": ("verified_websites", "verification_date"),
            "awareness_centre": ("scam_awareness_items", "published_date"),
            "scam_awareness_items": ("scam_awareness_items", "published_date"),
        }
        if dataset not in table_map:
            raise ValueError(f"Unknown dataset '{dataset}'.")

        table, date_col = table_map[dataset]
        existing = query_db(f"SELECT id FROM {table} WHERE id = %s", (record_id,), one=True)
        if not existing:
            raise LookupError(f"Record '{record_id}' not found in '{table}'.")

        today_str = datetime.now().strftime("%Y-%m-%d")
        if new_status == "verified":
            execute_db(
                f"UPDATE {table} SET verification_status = %s, {date_col} = %s WHERE id = %s",
                (new_status, today_str, record_id),
            )
        else:
            execute_db(
                f"UPDATE {table} SET verification_status = %s WHERE id = %s",
                (new_status, record_id),
            )

        return {
            "table": table,
            "id": record_id,
            "verificationStatus": new_status,
            "lastVerifiedDate": today_str if new_status == "verified" else None,
        }

    @classmethod
    def import_records(cls, dataset: str, records: list, update_existing: bool = True) -> dict:
        """
        Validate, deduplicate, and import/update records into a target knowledge table.
        """
        if not isinstance(records, list) or not records:
            raise ValueError("A non-empty list of records is required.")

        raw_dump = json.dumps(records)
        if cls.contains_sensitive_user_data(raw_dump):
            raise ValueError("Security Policy Violation: Never store passwords, OTPs, UPI PINs, or Aadhaar numbers.")

        added = 0
        updated = 0
        duplicates_skipped = 0
        today_str = datetime.now().strftime("%Y-%m-%d")

        for item in records:
            if not isinstance(item, dict):
                continue

            rec_id = (item.get("id") or "").strip()
            status = item.get("verification_status", "verified")
            if status not in VALID_STATUSES:
                status = "pending_verification"

            if dataset in ("schemes", "official_schemes"):
                name = (item.get("name") or "").strip()
                official_url = (item.get("official_url") or "").strip()
                if not rec_id or not name or not official_url:
                    raise ValueError("Scheme records require 'id', 'name', and 'official_url'.")

                existing = query_db(
                    "SELECT id FROM official_schemes WHERE id = %s OR LOWER(name) = %s",
                    (rec_id, name.lower()),
                    one=True,
                )
                if existing and not update_existing:
                    duplicates_skipped += 1
                    continue

                keywords_val = item.get("keywords", [])
                keywords_json = json.dumps(keywords_val, ensure_ascii=False) if isinstance(keywords_val, list) else (item.get("keywords_json") or "[]")
                synonyms_val = item.get("synonyms", [])
                synonyms_json = json.dumps(synonyms_val, ensure_ascii=False) if isinstance(synonyms_val, list) else (item.get("synonyms_json") or "[]")

                if existing:
                    execute_db("""
                        UPDATE official_schemes SET
                            name = %s, short_name = %s, category = %s, subcategory = %s, scheme_level = %s,
                            state_name = %s, ministry = %s, description = %s,
                            official_domain = %s, official_url = %s, application_link = %s, source_url = %s,
                            official_fee = %s, max_benefit_numeric = %s, benefit_summary = %s,
                            target_audience = %s, application_process = %s, keywords_json = %s, synonyms_json = %s,
                            verified_notice = %s, verification_status = %s, last_verified_date = %s
                        WHERE id = %s
                    """, (
                        name,
                        item.get("short_name", name[:60]),
                        item.get("category", "General Welfare"),
                        item.get("subcategory", "Public Welfare"),
                        item.get("scheme_level", "Central"),
                        item.get("state_name", "All India"),
                        item.get("ministry", "Government of India"),
                        item.get("description", item.get("benefit_summary", "")),
                        item.get("official_domain", "myscheme.gov.in"),
                        official_url,
                        item.get("application_link", official_url),
                        item.get("source_url", official_url),
                        item.get("official_fee", "₹0 (Completely Free)"),
                        float(item.get("max_benefit_numeric", 0)),
                        item.get("benefit_summary", ""),
                        item.get("target_audience", "Eligible Indian citizens"),
                        item.get("application_process", "Apply via official portal."),
                        keywords_json,
                        synonyms_json,
                        item.get("verified_notice", "Verify on official .gov.in portal."),
                        status,
                        item.get("last_verified_date", today_str),
                        existing["id"],
                    ))
                    updated += 1
                else:
                    execute_db("""
                        INSERT INTO official_schemes (
                            id, name, short_name, category, subcategory, scheme_level, state_name, ministry,
                            description, official_domain, official_url, application_link, source_url, fee_required,
                            official_fee, max_benefit_numeric, benefit_summary, target_audience,
                            application_process, keywords_json, synonyms_json, verified_notice,
                            verification_status, last_verified_date
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, 0, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    """, (
                        rec_id,
                        name,
                        item.get("short_name", name[:60]),
                        item.get("category", "General Welfare"),
                        item.get("subcategory", "Public Welfare"),
                        item.get("scheme_level", "Central"),
                        item.get("state_name", "All India"),
                        item.get("ministry", "Government of India"),
                        item.get("description", item.get("benefit_summary", "")),
                        item.get("official_domain", "myscheme.gov.in"),
                        official_url,
                        item.get("application_link", official_url),
                        item.get("source_url", official_url),
                        item.get("official_fee", "₹0 (Completely Free)"),
                        float(item.get("max_benefit_numeric", 0)),
                        item.get("benefit_summary", ""),
                        item.get("target_audience", "Eligible Indian citizens"),
                        item.get("application_process", "Apply via official portal."),
                        keywords_json,
                        synonyms_json,
                        item.get("verified_notice", "Verify on official .gov.in portal."),
                        status,
                        item.get("last_verified_date", today_str),
                    ))
                    added += 1

            elif dataset == "scholarships":
                name = (item.get("name") or "").strip()
                official_url = (item.get("official_url") or "").strip()
                if not rec_id or not name or not official_url:
                    raise ValueError("Scholarship records require 'id', 'name', and 'official_url'.")

                existing = query_db(
                    "SELECT id FROM scholarships WHERE id = %s OR LOWER(name) = %s",
                    (rec_id, name.lower()),
                    one=True,
                )
                if existing and not update_existing:
                    duplicates_skipped += 1
                    continue

                keywords_val = item.get("keywords", [])
                keywords_json = json.dumps(keywords_val) if isinstance(keywords_val, list) else (item.get("keywords_json") or "[]")

                if existing:
                    execute_db("""
                        UPDATE scholarships SET
                            name = %s, short_name = %s, category = %s, scholarship_level = %s,
                            department = %s, eligibility = %s, documents_required = %s,
                            application_deadline = %s, benefits = %s, max_amount_numeric = %s,
                            official_domain = %s, official_url = %s, source_url = %s,
                            verification_status = %s, last_verified_date = %s, keywords_json = %s
                        WHERE id = %s
                    """, (
                        name,
                        item.get("short_name", name[:60]),
                        item.get("category", "Central Scholarships"),
                        item.get("scholarship_level", "Central"),
                        item.get("department", "Ministry of Education"),
                        item.get("eligibility", ""),
                        item.get("documents_required", "Aadhaar, Marksheet, Income Certificate"),
                        item.get("application_deadline", "Check NSP Portal"),
                        item.get("benefits", ""),
                        float(item.get("max_amount_numeric", 0)),
                        item.get("official_domain", "scholarships.gov.in"),
                        official_url,
                        item.get("source_url", official_url),
                        status,
                        item.get("last_verified_date", today_str),
                        keywords_json,
                        existing["id"],
                    ))
                    updated += 1
                else:
                    execute_db("""
                        INSERT INTO scholarships (
                            id, name, short_name, category, scholarship_level, department,
                            eligibility, documents_required, application_deadline, benefits,
                            max_amount_numeric, official_domain, official_url, source_url,
                            verification_status, last_verified_date, keywords_json
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    """, (
                        rec_id,
                        name,
                        item.get("short_name", name[:60]),
                        item.get("category", "Central Scholarships"),
                        item.get("scholarship_level", "Central"),
                        item.get("department", "Ministry of Education"),
                        item.get("eligibility", ""),
                        item.get("documents_required", "Aadhaar, Marksheet, Income Certificate"),
                        item.get("application_deadline", "Check NSP Portal"),
                        item.get("benefits", ""),
                        float(item.get("max_amount_numeric", 0)),
                        item.get("official_domain", "scholarships.gov.in"),
                        official_url,
                        item.get("source_url", official_url),
                        status,
                        item.get("last_verified_date", today_str),
                        keywords_json,
                    ))
                    added += 1

            elif dataset in ("scams", "pib_fact_checks"):
                title = (item.get("title") or "").strip()
                ref_url = (item.get("ref_url") or item.get("source_url") or "https://factcheck.pib.gov.in").strip()
                if not rec_id or not title:
                    raise ValueError("Scam records require 'id' and 'title'.")

                existing = query_db(
                    "SELECT id FROM pib_fact_checks WHERE id = %s OR LOWER(title) = %s",
                    (rec_id, title.lower()),
                    one=True,
                )
                if existing and not update_existing:
                    duplicates_skipped += 1
                    continue

                keywords_val = item.get("keywords", [])
                keywords_json = json.dumps(keywords_val) if isinstance(keywords_val, list) else (item.get("keywords_json") or "[]")

                if existing:
                    execute_db("""
                        UPDATE pib_fact_checks SET
                            title = %s, scam_type = %s, pib_verdict = %s, pib_summary = %s,
                            ref_url = %s, debunk_proof = %s, warning_signs = %s,
                            verification_status = %s, last_verified_date = %s, keywords_json = %s
                        WHERE id = %s
                    """, (
                        title,
                        item.get("scam_type", "Cyber Fraud"),
                        item.get("pib_verdict", "FAKE / FRAUD"),
                        item.get("pib_summary", ""),
                        ref_url,
                        item.get("debunk_proof", ""),
                        item.get("warning_signs", ""),
                        status,
                        item.get("last_verified_date", today_str),
                        keywords_json,
                        existing["id"],
                    ))
                    updated += 1
                else:
                    execute_db("""
                        INSERT INTO pib_fact_checks (
                            id, title, scam_type, pib_verdict, pib_summary, ref_url,
                            debunk_proof, warning_signs, verification_status, last_verified_date, keywords_json
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    """, (
                        rec_id,
                        title,
                        item.get("scam_type", "Cyber Fraud"),
                        item.get("pib_verdict", "FAKE / FRAUD"),
                        item.get("pib_summary", ""),
                        ref_url,
                        item.get("debunk_proof", ""),
                        item.get("warning_signs", ""),
                        status,
                        item.get("last_verified_date", today_str),
                        keywords_json,
                    ))
                    added += 1

            elif dataset == "fraud_messages":
                content = (item.get("message_content") or "").strip()
                if not rec_id or not content:
                    raise ValueError("Fraud message records require 'id' and 'message_content'.")

                existing = query_db(
                    "SELECT id FROM fraud_messages WHERE id = %s",
                    (rec_id,),
                    one=True,
                )
                if existing and not update_existing:
                    duplicates_skipped += 1
                    continue

                ws_json = json.dumps(item.get("warning_signs", [])) if isinstance(item.get("warning_signs"), list) else (item.get("warning_signs_json") or "[]")
                ri_json = json.dumps(item.get("risk_indicators", [])) if isinstance(item.get("risk_indicators"), list) else (item.get("risk_indicators_json") or "[]")

                if existing:
                    execute_db("""
                        UPDATE fraud_messages SET
                            message_content = %s, scam_category = %s, warning_signs_json = %s,
                            risk_indicators_json = %s, risk_score = %s, explanation = %s,
                            recommended_action = %s, source_url = %s, verification_status = %s,
                            last_verified_date = %s
                        WHERE id = %s
                    """, (
                        content,
                        item.get("scam_category", "Phishing"),
                        ws_json,
                        ri_json,
                        int(item.get("risk_score", 90)),
                        item.get("explanation", ""),
                        item.get("recommended_action", ""),
                        item.get("source_url", "https://cybercrime.gov.in"),
                        status,
                        item.get("last_verified_date", today_str),
                        existing["id"],
                    ))
                    updated += 1
                else:
                    execute_db("""
                        INSERT INTO fraud_messages (
                            id, message_content, scam_category, warning_signs_json,
                            risk_indicators_json, risk_score, explanation, recommended_action,
                            source_url, verification_status, last_verified_date
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    """, (
                        rec_id,
                        content,
                        item.get("scam_category", "Phishing"),
                        ws_json,
                        ri_json,
                        int(item.get("risk_score", 90)),
                        item.get("explanation", ""),
                        item.get("recommended_action", ""),
                        item.get("source_url", "https://cybercrime.gov.in"),
                        status,
                        item.get("last_verified_date", today_str),
                    ))
                    added += 1

            elif dataset == "verified_websites":
                domain = (item.get("domain") or "").strip().lower()
                website_url = (item.get("website_url") or "").strip()
                if not rec_id or not domain or not website_url:
                    raise ValueError("Verified website records require 'id', 'domain', and 'website_url'.")

                existing = query_db(
                    "SELECT id FROM verified_websites WHERE id = %s OR LOWER(domain) = %s",
                    (rec_id, domain),
                    one=True,
                )
                if existing and not update_existing:
                    duplicates_skipped += 1
                    continue

                if existing:
                    execute_db("""
                        UPDATE verified_websites SET
                            domain = %s, website_url = %s, portal_name = %s, category = %s,
                            department = %s, purpose = %s, verification_status = %s,
                            verification_date = %s, source_url = %s
                        WHERE id = %s
                    """, (
                        domain,
                        website_url,
                        item.get("portal_name", domain),
                        item.get("category", "Official Government Websites"),
                        item.get("department", "Government of India"),
                        item.get("purpose", ""),
                        status,
                        item.get("verification_date", today_str),
                        item.get("source_url", website_url),
                        existing["id"],
                    ))
                    updated += 1
                else:
                    execute_db("""
                        INSERT INTO verified_websites (
                            id, domain, website_url, portal_name, category, department,
                            purpose, verification_status, verification_date, source_url
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    """, (
                        rec_id,
                        domain,
                        website_url,
                        item.get("portal_name", domain),
                        item.get("category", "Official Government Websites"),
                        item.get("department", "Government of India"),
                        item.get("purpose", ""),
                        status,
                        item.get("verification_date", today_str),
                        item.get("source_url", website_url),
                    ))
                    added += 1

            elif dataset in ("awareness_centre", "scam_awareness_items"):
                title = (item.get("title") or "").strip()
                item_type = (item.get("item_type") or "alert").strip().lower()
                if not rec_id or not title:
                    raise ValueError("Awareness Centre records require 'id' and 'title'.")

                existing = query_db(
                    "SELECT id FROM scam_awareness_items WHERE id = %s",
                    (rec_id,),
                    one=True,
                )
                if existing and not update_existing:
                    duplicates_skipped += 1
                    continue

                detail_val = item.get("detail_json") or item.get("details") or {}
                detail_str = json.dumps(detail_val, ensure_ascii=False) if isinstance(detail_val, dict) else str(detail_val)

                if existing:
                    execute_db("""
                        UPDATE scam_awareness_items SET
                            item_type = %s, title = %s, icon = %s, short_description = %s,
                            detail_json = %s, source_name = %s, source_url = %s,
                            published_date = %s, verification_status = %s
                        WHERE id = %s
                    """, (
                        item_type, title, item.get("icon", ""),
                        item.get("short_description", ""), detail_str,
                        item.get("source_name", "Official Source"),
                        item.get("source_url", "https://cybercrime.gov.in"),
                        item.get("published_date", today_str), status, existing["id"]
                    ))
                    updated += 1
                else:
                    execute_db("""
                        INSERT INTO scam_awareness_items (
                            id, item_type, title, icon, short_description, detail_json,
                            source_name, source_url, published_date, verification_status
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    """, (
                        rec_id, item_type, title, item.get("icon", ""),
                        item.get("short_description", ""), detail_str,
                        item.get("source_name", "Official Source"),
                        item.get("source_url", "https://cybercrime.gov.in"),
                        item.get("published_date", today_str), status
                    ))
                    added += 1
            else:
                raise ValueError(f"Unsupported dataset '{dataset}'.")

        execute_db("""
            INSERT INTO db_sync_logs (sync_type, records_added, records_updated, duplicates_skipped, outdated_flagged, source_summary)
            VALUES (%s, %s, %s, %s, 0, %s)
        """, (f"import:{dataset}", added, updated, duplicates_skipped, f"Imported into {dataset}"))

        return {
            "dataset": dataset,
            "recordsAdded": added,
            "recordsUpdated": updated,
            "duplicatesSkipped": duplicates_skipped,
        }

    @classmethod
    def run_auto_sync(cls, update_existing: bool = True) -> dict:
        """
        Run automatic synchronization across all 5 datasets from verified ground-truth sources,
        deduplicate records, and scan for outdated information.
        """
        r1 = cls.import_records("schemes", VERIFIED_SCHEMES_SEED, update_existing=update_existing)
        r2 = cls.import_records("scholarships", VERIFIED_SCHOLARSHIPS_SEED, update_existing=update_existing)
        r3 = cls.import_records("scams", VERIFIED_SCAMS_SEED, update_existing=update_existing)
        r4 = cls.import_records("fraud_messages", VERIFIED_FRAUD_MESSAGES_SEED, update_existing=update_existing)
        r5 = cls.import_records("verified_websites", VERIFIED_WEBSITES_SEED, update_existing=update_existing)
        r6 = cls.import_records("awareness_centre", SCAM_AWARENESS_CENTRE_SEED, update_existing=update_existing)

        outdated_report = cls.detect_outdated_records(threshold_days=180, auto_mark=True)

        total_added = sum(x["recordsAdded"] for x in (r1, r2, r3, r4, r5, r6))
        total_updated = sum(x["recordsUpdated"] for x in (r1, r2, r3, r4, r5, r6))
        total_dups = sum(x["duplicatesSkipped"] for x in (r1, r2, r3, r4, r5, r6))

        execute_db("""
            INSERT INTO db_sync_logs (sync_type, records_added, records_updated, duplicates_skipped, outdated_flagged, source_summary)
            VALUES ('auto_full_sync', %s, %s, %s, %s, 'myScheme.gov.in, scholarships.gov.in, PIB Fact Check, cybercrime.gov.in')
        """, (total_added, total_updated, total_dups, outdated_report["outdatedCount"]))

        return {
            "recordsAdded": total_added,
            "recordsUpdated": total_updated,
            "duplicatesSkipped": total_dups,
            "outdatedFlagged": outdated_report["outdatedCount"],
            "timestamp": datetime.now().isoformat(),
        }

    @classmethod
    def search_knowledge_base(
        cls,
        dataset: str = "all",
        search: str = "",
        category: str = "",
        department: str = "",
        domain: str = "",
        status: str = "all",
        page: int = 1,
        per_page: int = 12,
    ) -> dict:
        """
        Unified search and filtering across schemes, scholarships, scams, fraud messages, and verified websites.
        Supports pagination for large datasets.
        """
        q = (search or "").strip().lower()
        cat = (category or "").strip().lower()
        dept = (department or "").strip().lower()
        dom = (domain or "").strip().lower()
        st = (status or "all").strip().lower()
        ds = (dataset or "all").strip().lower()

        results = []

        # A. Government Schemes
        if ds in ("all", "schemes", "official_schemes"):
            rows = query_db("SELECT * FROM official_schemes ORDER BY name ASC")
            for r in rows:
                if st != "all" and (r.get("verification_status") or "verified").lower() != st:
                    continue
                if cat and cat != "all" and cat not in (r.get("category") or "").lower() and cat not in (r.get("scheme_level") or "").lower():
                    continue
                if dept and dept not in (r.get("ministry") or "").lower():
                    continue
                if dom and dom not in (r.get("official_domain") or "").lower():
                    continue
                haystack = f"{r.get('name','')} {r.get('short_name','')} {r.get('category','')} {r.get('ministry','')} {r.get('benefit_summary','')} {r.get('target_audience','')} {r.get('official_domain','')} {r.get('keywords_json','')} {r.get('state_name','')}".lower()
                if q and q not in haystack:
                    continue
                r["recordType"] = "scheme"
                results.append(r)

        # B. Scholarships
        if ds in ("all", "scholarships"):
            rows = query_db("SELECT * FROM scholarships ORDER BY name ASC")
            for r in rows:
                if st != "all" and (r.get("verification_status") or "verified").lower() != st:
                    continue
                if cat and cat != "all" and cat not in (r.get("category") or "").lower() and cat not in (r.get("scholarship_level") or "").lower():
                    continue
                if dept and dept not in (r.get("department") or "").lower():
                    continue
                if dom and dom not in (r.get("official_domain") or "").lower():
                    continue
                haystack = f"{r.get('name','')} {r.get('short_name','')} {r.get('category','')} {r.get('department','')} {r.get('eligibility','')} {r.get('benefits','')} {r.get('documents_required','')} {r.get('official_domain','')} {r.get('keywords_json','')}".lower()
                if q and q not in haystack:
                    continue
                r["recordType"] = "scholarship"
                results.append(r)

        # C. Scams (PIB Fact Checks)
        if ds in ("all", "scams", "pib_fact_checks"):
            rows = query_db("SELECT * FROM pib_fact_checks ORDER BY id ASC")
            for r in rows:
                if st != "all" and (r.get("verification_status") or "verified").lower() != st:
                    continue
                if cat and cat != "all" and cat not in (r.get("scam_type") or "").lower():
                    continue
                haystack = f"{r.get('title','')} {r.get('scam_type','')} {r.get('pib_summary','')} {r.get('debunk_proof','')} {r.get('warning_signs','')} {r.get('keywords_json','')}".lower()
                if q and q not in haystack:
                    continue
                r["recordType"] = "scam"
                results.append(r)

        # D. Fraud Messages
        if ds in ("all", "fraud_messages"):
            rows = query_db("SELECT * FROM fraud_messages ORDER BY risk_score DESC")
            for r in rows:
                if st != "all" and (r.get("verification_status") or "verified").lower() != st:
                    continue
                if cat and cat != "all" and cat not in (r.get("scam_category") or "").lower():
                    continue
                try:
                    r["warningSigns"] = json.loads(r.get("warning_signs_json") or "[]")
                except Exception:
                    r["warningSigns"] = []
                try:
                    r["riskIndicators"] = json.loads(r.get("risk_indicators_json") or "[]")
                except Exception:
                    r["riskIndicators"] = []
                haystack = f"{r.get('message_content','')} {r.get('scam_category','')} {r.get('explanation','')} {r.get('warning_signs_json','')}".lower()
                if q and q not in haystack:
                    continue
                r["recordType"] = "fraud_message"
                results.append(r)

        # E. Verified Websites
        if ds in ("all", "verified_websites"):
            rows = query_db("SELECT * FROM verified_websites ORDER BY domain ASC")
            for r in rows:
                if st != "all" and (r.get("verification_status") or "verified").lower() != st:
                    continue
                if cat and cat != "all" and cat not in (r.get("category") or "").lower():
                    continue
                if dept and dept not in (r.get("department") or "").lower():
                    continue
                if dom and dom not in (r.get("domain") or "").lower():
                    continue
                haystack = f"{r.get('domain','')} {r.get('portal_name','')} {r.get('category','')} {r.get('department','')} {r.get('purpose','')}".lower()
                if q and q not in haystack:
                    continue
                r["recordType"] = "verified_website"
                results.append(r)

        total = len(results)
        page = max(1, int(page))
        per_page = max(1, min(100, int(per_page)))
        total_pages = max(1, (total + per_page - 1) // per_page)
        start = (page - 1) * per_page
        end = start + per_page

        return {
            "total": total,
            "page": page,
            "perPage": per_page,
            "totalPages": total_pages,
            "data": results[start:end],
        }

    # Bilingual (English + Hindi + Hinglish) Synonym Clusters for Smart Search
    SYNONYM_CLUSTERS = {
        "education": ["education", "student", "students", "scholarship", "scholarships", "school", "college", "university", "study", "nsp", "vidyalaxmi", "shiksha", "chatravriti", "chhatravritti", "vidyarthi", "padhai", "शिक्षा", "छात्र", "छात्रवृत्ति", "विद्यार्थी", "स्कूल", "कॉलेज", "पढ़ाई"],
        "farmers": ["farmer", "farmers", "kisan", "kisaan", "agriculture", "farming", "crop", "fasal", "krishi", "kheti", "rythu", "annadata", "किसान", "कृषि", "खेती", "फसल", "अन्नदाता"],
        "women": ["women", "woman", "girl", "girls", "female", "mother", "maternity", "mahila", "nari", "beti", "ladli", "ladki", "kanyashree", "sukanya", "ujjwala", "matru", "lakhpati", "didi", "aurat", "महिला", "नारी", "बेटी", "कन्या", "लाडली", "मातृत्व"],
        "healthcare": ["healthcare", "health", "medical", "hospital", "treatment", "doctor", "medicine", "ayushman", "pmjay", "pm-jay", "abha", "swasthya", "ilaj", "aspatal", "dawai", "bima", "स्वास्थ्य", "इलाज", "अस्पताल", "दवा", "आयुष्मान", "मेडिकल"],
        "housing": ["housing", "house", "home", "shelter", "flat", "awas", "aawas", "pmay", "makan", "ghar", "pucca", "आवास", "घर", "मकान"],
        "employment": ["employment", "job", "jobs", "work", "career", "skill", "training", "artisan", "labour", "worker", "rojgar", "rozgar", "naukri", "kaushal", "kamgar", "mgnrega", "nrega", "pmkvy", "vishwakarma", "रोजगार", "नौकरी", "कौशल", "काम", "मजदूरी", "कारीगर"],
        "business": ["business", "loan", "loans", "msme", "entrepreneur", "entrepreneurship", "startup", "enterprise", "shop", "vendor", "mudra", "svanidhi", "standup", "stand-up", "vyapar", "karobar", "udyam", "dukan", "व्यापार", "बिजनेस", "लोन", "ऋण", "मुद्रा", "कारोबार", "उद्यम"]
    }

    @classmethod
    def _expand_query_with_synonyms_and_typos(cls, raw_query: str) -> tuple:
        """
        Expand user search query into primary tokens, synonym tokens, and typo-corrected tokens.
        Supports English, Hindi (Devanagari), and Hinglish.
        """
        clean_q = (raw_query or "").strip().lower()
        if not clean_q:
            return [], set(), None

        # Extract word tokens (supports English & Devanagari characters)
        raw_tokens = [t for t in re.findall(r"[a-zA-Z0-9\-\u0900-\u097F]+", clean_q) if len(t) >= 2]
        if not raw_tokens:
            raw_tokens = [clean_q]

        expanded_synonyms = set()
        matched_cluster_name = None

        # 1. Direct & prefix match against synonym clusters
        for cluster_key, words in cls.SYNONYM_CLUSTERS.items():
            for token in raw_tokens:
                if token in words or any(w.startswith(token) and len(token) >= 4 for w in words):
                    matched_cluster_name = cluster_key
                    expanded_synonyms.update(words)
                    break

        # 2. Typo tolerance via fuzzy matching (SequenceMatcher >= 0.76) if no direct cluster match
        if not expanded_synonyms:
            best_ratio = 0.0
            best_cluster = None
            best_word = None
            for cluster_key, words in cls.SYNONYM_CLUSTERS.items():
                for w in words:
                    if len(w) < 4 or re.search(r"[\u0900-\u097F]", w):
                        continue
                    for token in raw_tokens:
                        if len(token) < 4:
                            continue
                        ratio = SequenceMatcher(None, token, w).ratio()
                        if ratio >= 0.76 and ratio > best_ratio:
                            best_ratio = ratio
                            best_cluster = cluster_key
                            best_word = w
            if best_cluster:
                matched_cluster_name = best_cluster
                expanded_synonyms.update(cls.SYNONYM_CLUSTERS[best_cluster])
                if best_word and best_word not in raw_tokens:
                    raw_tokens.append(best_word)

        return raw_tokens, expanded_synonyms, matched_cluster_name

    @classmethod
    def smart_keyword_search_schemes(cls, query_text: str = "", category: str = "") -> dict:
        """
        Smart keyword-based scheme & scholarship search engine.
        Supports exact matching, partial matching, synonym matching, category matching,
        Hindi/English/Hinglish keywords, and typo tolerance.
        Sorts results by relevance score descending and avoids duplicates.
        """
        clean_q = (query_text or "").strip().lower()
        clean_cat = (category or "").strip().lower()

        tokens, synonym_set, matched_cluster = cls._expand_query_with_synonyms_and_typos(clean_q)

        # Combine official_schemes and scholarships from the database into unified scheme records
        scheme_rows = query_db("SELECT * FROM official_schemes WHERE verification_status != 'outdated'")
        scholarship_rows = query_db("SELECT * FROM scholarships WHERE verification_status != 'outdated'")

        unified_records = []
        seen_ids = set()

        for s in scheme_rows:
            rec_id = s["id"]
            if rec_id in seen_ids:
                continue
            seen_ids.add(rec_id)
            try:
                kws = json.loads(s.get("keywords_json") or "[]")
            except Exception:
                kws = []
            try:
                syns = json.loads(s.get("synonyms_json") or "[]")
            except Exception:
                syns = []

            unified_records.append({
                "id": rec_id,
                "name": s["name"],
                "short_name": s.get("short_name") or s["name"],
                "category": s["category"],
                "subcategory": s.get("subcategory") or "Public Welfare Scheme",
                "scheme_level": s.get("scheme_level") or "Central",
                "state_name": s.get("state_name") or "All India",
                "ministry": s.get("ministry") or "Government of India",
                "description": s.get("description") or s.get("benefit_summary") or "",
                "keywords": kws,
                "synonyms": syns,
                "eligibility": s.get("target_audience") or "",
                "benefits": s.get("benefit_summary") or "",
                "application_process": s.get("application_process") or "Apply via official .gov.in portal.",
                "official_domain": s.get("official_domain") or "myscheme.gov.in",
                "official_url": s.get("official_url") or "https://www.myscheme.gov.in",
                "application_link": s.get("application_link") or s.get("official_url") or "https://www.myscheme.gov.in",
                "source_url": s.get("source_url") or s.get("official_url") or "https://www.myscheme.gov.in",
                "official_fee": s.get("official_fee") or "₹0 (Completely Free)",
                "verified_notice": s.get("verified_notice") or "",
                "last_verified_date": s.get("last_verified_date") or "2026-11-15",
                "recordType": "scheme"
            })

        for sch in scholarship_rows:
            rec_id = sch["id"]
            if rec_id in seen_ids:
                continue
            seen_ids.add(rec_id)
            try:
                kws = json.loads(sch.get("keywords_json") or "[]")
            except Exception:
                kws = []
            extra_edu_kws = ["education", "student", "students", "scholarship", "scholarships", "school", "college", "शिक्षा", "छात्र", "छात्रवृत्ति", "विद्यार्थी", "पढ़ाई", "shiksha", "chatravriti", "vidyarthi"]
            for ek in extra_edu_kws:
                if ek not in kws:
                    kws.append(ek)

            unified_records.append({
                "id": rec_id,
                "name": sch["name"],
                "short_name": sch.get("short_name") or sch["name"],
                "category": f"Education & Scholarships ({sch['category']})",
                "subcategory": sch.get("category") or "Student Scholarship",
                "scheme_level": sch.get("scholarship_level") or "Central",
                "state_name": "All India",
                "ministry": sch.get("department") or "Ministry of Education",
                "description": f"{sch.get('benefits', '')} (Deadline: {sch.get('application_deadline', 'Check Portal')})",
                "keywords": kws,
                "synonyms": ["student scholarship", "education grant", "financial aid", "छात्रवृत्ति योजना"],
                "eligibility": sch.get("eligibility") or "",
                "benefits": sch.get("benefits") or "",
                "application_process": f"Documents Required: {sch.get('documents_required', 'Aadhaar, Marksheet, Income Certificate')}. Apply online at {sch.get('official_url')}.",
                "official_domain": sch.get("official_domain") or "scholarships.gov.in",
                "official_url": sch.get("official_url") or "https://scholarships.gov.in",
                "application_link": sch.get("official_url") or "https://scholarships.gov.in",
                "source_url": sch.get("source_url") or sch.get("official_url") or "https://scholarships.gov.in",
                "official_fee": "₹0 (Completely Free)",
                "verified_notice": f"Official Deadline: {sch.get('application_deadline', 'Check Portal')}. Never pay fees on private links.",
                "last_verified_date": sch.get("last_verified_date") or "2026-11-15",
                "recordType": "scholarship"
            })

        scored_results = []

        for rec in unified_records:
            if clean_cat and clean_cat != "all":
                cat_hay = f"{rec['category']} {rec['subcategory']} {' '.join(rec['keywords'])}".lower()
                if clean_cat not in cat_hay:
                    continue

            # If no query text provided, return all matching category records
            if not clean_q:
                rec["relevanceScore"] = 50
                scored_results.append(rec)
                continue

            score = 0
            name_lower = rec["name"].lower()
            short_lower = rec["short_name"].lower()
            cat_lower = rec["category"].lower()
            subcat_lower = rec["subcategory"].lower()
            desc_lower = rec["description"].lower()
            elig_lower = rec["eligibility"].lower()
            ben_lower = rec["benefits"].lower()
            kws_lower = [str(k).lower() for k in rec["keywords"]]
            syns_lower = [str(sy).lower() for sy in rec["synonyms"]]

            # 1. Exact full query match in keywords, synonyms, short_name, or name
            if clean_q == short_lower or clean_q == name_lower or clean_q in kws_lower:
                score += 150
            elif clean_q in syns_lower:
                score += 130
            elif clean_q in name_lower or clean_q in cat_lower or clean_q in subcat_lower:
                score += 110

            # 2. Token-by-token exact and partial matching
            for tok in tokens:
                if tok in kws_lower or tok == short_lower:
                    score += 90
                elif tok in syns_lower:
                    score += 80
                elif tok in name_lower or tok in short_lower:
                    score += 75
                elif tok in cat_lower or tok in subcat_lower:
                    score += 70
                elif any(tok in kw for kw in kws_lower) or any(tok in sy for sy in syns_lower):
                    score += 45
                elif tok in desc_lower or tok in elig_lower or tok in ben_lower:
                    score += 30
                else:
                    # Typo tolerance directly against record keywords & name words
                    if len(tok) >= 4 and not re.search(r"[\u0900-\u097F]", tok):
                        candidate_words = kws_lower + name_lower.split() + cat_lower.split()
                        for cw in candidate_words:
                            if len(cw) >= 4 and SequenceMatcher(None, tok, cw).ratio() >= 0.78:
                                score += 55
                                break

            # 3. Synonym cluster expansion matching
            if synonym_set:
                syn_hits = sum(1 for sw in synonym_set if sw in kws_lower or sw in syns_lower or sw in cat_lower)
                if syn_hits > 0:
                    score += min(85, syn_hits * 18)

            if score > 0:
                rec["relevanceScore"] = score
                scored_results.append(rec)

        # Sort most relevant results first
        scored_results.sort(key=lambda x: (-x["relevanceScore"], x["name"]))

        return {
            "query": query_text,
            "matchedCluster": matched_cluster,
            "count": len(scored_results),
            "data": scored_results
        }

