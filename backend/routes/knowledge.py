"""
InfoShield Expanded Knowledge Base & Admin Database Management Routes
Provides search, filtering, pagination, automatic sync, and admin management
for Schemes, Scholarships, Scams, Fraud Messages, and Verified Websites.
"""
from flask import Blueprint, request, jsonify
import json
from database import query_db
from services.db_sync_service import DatabaseSyncService
from services.auth_service import token_required

knowledge_bp = Blueprint("knowledge", __name__, url_prefix="/api")


@knowledge_bp.route("/awareness-centre", methods=["GET"])
def get_scam_awareness_centre():
    """
    Retrieve ONLY verified records for the Scam Awareness Centre dashboard section:
    - categories: max 6 Common Scam Categories
    - alerts: latest 3 Verified Scam Alerts
    - tips: max 4 Stay Safe Online tips
    - advisories: max 3 Official Government Advisories
    """
    rows = query_db("SELECT * FROM scam_awareness_items WHERE verification_status = 'verified' ORDER BY id ASC")
    categories = []
    alerts = []
    tips = []
    advisories = []

    for r in rows:
        item = dict(r)
        try:
            item["details"] = json.loads(item.get("detail_json") or "{}")
        except Exception:
            item["details"] = {}

        itype = (item.get("item_type") or "").lower()
        if itype == "category" and len(categories) < 6:
            categories.append(item)
        elif itype == "alert" and len(alerts) < 3:
            alerts.append(item)
        elif itype == "tip" and len(tips) < 4:
            tips.append(item)
        elif itype == "advisory" and len(advisories) < 3:
            advisories.append(item)

    return jsonify({
        "success": True,
        "data": {
            "categories": categories,
            "alerts": alerts,
            "tips": tips,
            "advisories": advisories
        }
    }), 200


@knowledge_bp.route("/knowledge/search", methods=["GET"])
def search_knowledge():
    """
    Unified search and filtering across all 5 expanded database categories with pagination.
    Query params:
      - dataset: all | schemes | scholarships | scams | fraud_messages | verified_websites
      - search: keyword, scheme name, scholarship name, scam category, department, or domain
      - category: category filter
      - department: ministry/department filter
      - domain: website domain filter
      - status: all | verified | pending_verification | outdated
      - page: page number (default 1)
      - per_page: items per page (default 12)
    """
    dataset = request.args.get("dataset", "all")
    search = request.args.get("search", "")
    category = request.args.get("category", "")
    department = request.args.get("department", "")
    domain = request.args.get("domain", "")
    status = request.args.get("status", "all")
    try:
        page = int(request.args.get("page", 1))
        per_page = int(request.args.get("per_page", 12))
    except ValueError:
        page, per_page = 1, 12

    result = DatabaseSyncService.search_knowledge_base(
        dataset=dataset,
        search=search,
        category=category,
        department=department,
        domain=domain,
        status=status,
        page=page,
        per_page=per_page,
    )
    return jsonify({
        "success": True,
        **result
    }), 200


@knowledge_bp.route("/scholarships", methods=["GET"])
def get_scholarships():
    """Retrieve and filter verified scholarships with pagination."""
    search = request.args.get("search", "")
    category = request.args.get("category", "")
    department = request.args.get("department", "")
    page = int(request.args.get("page", 1))
    per_page = int(request.args.get("per_page", 20))

    result = DatabaseSyncService.search_knowledge_base(
        dataset="scholarships",
        search=search,
        category=category,
        department=department,
        page=page,
        per_page=per_page,
    )
    return jsonify({"success": True, "count": len(result["data"]), **result}), 200


@knowledge_bp.route("/fraud-messages", methods=["GET"])
def get_fraud_messages():
    """Retrieve and filter suspicious fraud message examples with pagination."""
    search = request.args.get("search", "")
    category = request.args.get("category", "")
    page = int(request.args.get("page", 1))
    per_page = int(request.args.get("per_page", 20))

    result = DatabaseSyncService.search_knowledge_base(
        dataset="fraud_messages",
        search=search,
        category=category,
        page=page,
        per_page=per_page,
    )
    return jsonify({"success": True, "count": len(result["data"]), **result}), 200


@knowledge_bp.route("/verified-websites", methods=["GET"])
def get_verified_websites():
    """Retrieve and filter verified official websites and portals with pagination."""
    search = request.args.get("search", "")
    category = request.args.get("category", "")
    domain = request.args.get("domain", "")
    department = request.args.get("department", "")
    page = int(request.args.get("page", 1))
    per_page = int(request.args.get("per_page", 25))

    result = DatabaseSyncService.search_knowledge_base(
        dataset="verified_websites",
        search=search,
        category=category,
        domain=domain,
        department=department,
        page=page,
        per_page=per_page,
    )
    return jsonify({"success": True, "count": len(result["data"]), **result}), 200


# ==============================================================================
# ADMIN DATABASE MANAGEMENT ROUTES (Protected)
# ==============================================================================

@knowledge_bp.route("/admin/db/overview", methods=["GET"])
def admin_db_overview():
    """Get comprehensive database health, verification status counts, and sync history."""
    overview = DatabaseSyncService.get_database_overview()
    return jsonify({
        "success": True,
        "data": overview
    }), 200


@knowledge_bp.route("/admin/db/sync", methods=["POST"])
@token_required
def admin_db_auto_sync():
    """
    Trigger automatic database update, duplicate detection, and outdated record check.
    Protected by authentication token.
    """
    data = request.get_json(silent=True) or {}
    update_existing = bool(data.get("update_existing", True))
    report = DatabaseSyncService.run_auto_sync(update_existing=update_existing)
    return jsonify({
        "success": True,
        "message": "Automatic database synchronization and outdated scan completed.",
        "data": report
    }), 200


@knowledge_bp.route("/admin/db/import", methods=["POST"])
@token_required
def admin_db_import():
    """
    Import or update verified records in the database with duplicate detection & validation.
    Payload: { "dataset": "schemes"|"scholarships"|"scams"|"fraud_messages"|"verified_websites", "records": [...], "update_existing": true }
    """
    data = request.get_json(silent=True) or {}
    dataset = (data.get("dataset") or "").strip().lower()
    records = data.get("records")
    update_existing = bool(data.get("update_existing", True))

    try:
        result = DatabaseSyncService.import_records(dataset, records, update_existing=update_existing)
        return jsonify({
            "success": True,
            "message": f"Successfully processed records for '{dataset}'.",
            "data": result
        }), 200
    except ValueError as ve:
        return jsonify({"success": False, "error": str(ve)}), 400


@knowledge_bp.route("/admin/db/status", methods=["PATCH"])
@token_required
def admin_db_update_status():
    """
    Mark a database record as 'verified', 'pending_verification', or 'outdated'.
    Payload: { "dataset": "schemes", "id": "pm-kisan", "status": "verified" }
    """
    data = request.get_json(silent=True) or {}
    dataset = (data.get("dataset") or "").strip().lower()
    rec_id = (data.get("id") or "").strip()
    new_status = (data.get("status") or "").strip().lower()

    if not dataset or not rec_id or not new_status:
        return jsonify({"success": False, "error": "Fields 'dataset', 'id', and 'status' are required."}), 400

    try:
        result = DatabaseSyncService.update_record_status(dataset, rec_id, new_status)
        return jsonify({
            "success": True,
            "message": f"Record '{rec_id}' marked as '{new_status}'.",
            "data": result
        }), 200
    except ValueError as ve:
        return jsonify({"success": False, "error": str(ve)}), 400
    except LookupError as le:
        return jsonify({"success": False, "error": str(le)}), 404
