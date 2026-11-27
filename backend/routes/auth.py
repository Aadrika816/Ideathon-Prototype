"""
Authentication Routes
Endpoints for user registration, authentication, and session identity.
"""
from flask import Blueprint, request, jsonify, g
from models.user import User
from services.auth_service import (
    verify_password, generate_token, token_required
)
from services.validator import validate_registration, validate_login

auth_bp = Blueprint("auth", __name__, url_prefix="/api/auth")


@auth_bp.route("/register", methods=["POST"])
def register():
    """
    Register a new citizen account.
    Expects: { "name": "...", "email": "..." (or "identifier"), "password": "..." }
    """
    data = request.get_json(silent=True) or {}
    is_valid, errors = validate_registration(data)
    if not is_valid:
        return jsonify({
            "success": False,
            "error": "Validation failed",
            "messages": errors
        }), 400

    name = data["name"].strip()
    raw_ident = (data.get("email") or data.get("identifier") or data.get("username") or "").strip().lower()
    email = raw_ident if "@" in raw_ident else f"{raw_ident}@citizen.infoshield.gov.in"

    existing_user = User.find_by_identifier(raw_ident) or User.find_by_email(email)
    if existing_user:
        return jsonify({
            "success": False,
            "error": "An account with this ID or email already exists. Please sign in."
        }), 409

    role = data.get("role", "citizen")
    if role not in ("citizen", "analyst"):
        role = "citizen"

    user_id = User.create(
        name=name,
        email=email,
        password=data["password"],
        role=role
    )

    token = generate_token(user_id, email, role)
    return jsonify({
        "success": True,
        "message": f"Account created successfully for {name}!",
        "token": token,
        "user": {
            "id": user_id,
            "name": name,
            "email": email,
            "role": role
        }
    }), 201


@auth_bp.route("/login", methods=["POST"])
def login():
    """
    Authenticate user with ID, username, or email and password.
    Expects: { "identifier": "...", "password": "..." } or { "email": "...", "password": "..." }
    """
    data = request.get_json(silent=True) or {}
    is_valid, errors = validate_login(data)
    if not is_valid:
        return jsonify({
            "success": False,
            "error": "Validation failed",
            "messages": errors
        }), 400

    ident = (data.get("identifier") or data.get("email") or data.get("username") or data.get("id") or "").strip()
    user = User.find_by_identifier(ident)

    if not user or not verify_password(data["password"], user["password_hash"]):
        return jsonify({
            "success": False,
            "error": "Invalid ID, username, or password. Please verify and try again."
        }), 401

    User.update_last_login(user["id"])
    token = generate_token(user["id"], user["email"], user.get("role", "citizen"))

    return jsonify({
        "success": True,
        "message": f"Welcome back, {user['name']}!",
        "token": token,
        "user": {
            "id": user["id"],
            "name": user["name"],
            "email": user["email"],
            "role": user.get("role", "citizen")
        }
    }), 200


@auth_bp.route("/me", methods=["GET"])
@token_required
def get_current_user():
    """
    Retrieve current authenticated user's profile details.
    """
    return jsonify({
        "success": True,
        "user": {
            "id": g.current_user["id"],
            "name": g.current_user["name"],
            "email": g.current_user["email"],
            "role": g.current_user["role"],
            "created_at": str(g.current_user.get("created_at", ""))
        }
    }), 200
