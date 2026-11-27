"""
InfoShield Expanded Database, Search, Sync & Admin Management Test Suite
Tests all 5 expanded database tables, unified search/pagination, automatic sync,
duplicate detection, sensitive data blocking, and database-grounded chatbot answers.
"""


def get_auth_headers(client):
    """Helper to register/login a test admin/citizen user and return JWT Authorization header."""
    res = client.post("/api/auth/register", json={
        "name": "DB Admin Tester",
        "email": "dbadmin@infoshield.gov.in",
        "password": "securepassword123"
    })
    data = res.get_json()
    token = data.get("token")
    if not token:
        login_res = client.post("/api/auth/login", json={
            "email": "dbadmin@infoshield.gov.in",
            "password": "securepassword123"
        })
        token = login_res.get_json().get("token")
    return {"Authorization": f"Bearer {token}"}


def test_expanded_database_overview(client):
    """Verify all 5 expanded database categories are populated with verified records."""
    res = client.get("/api/admin/db/overview")
    assert res.status_code == 200
    data = res.get_json()["data"]
    assert data["totalKnowledgeRecords"] >= 70
    assert data["tables"]["schemes"]["total"] >= 20
    assert data["tables"]["scholarships"]["total"] >= 12
    assert data["tables"]["scams"]["total"] >= 11
    assert data["tables"]["fraudMessages"]["total"] >= 10
    assert data["tables"]["verifiedWebsites"]["total"] >= 20


def test_scholarships_database_and_filtering(client):
    """Test Scholarship Database endpoint returns eligibility, documents, deadlines, and official links."""
    res = client.get("/api/scholarships?search=Pragati")
    assert res.status_code == 200
    body = res.get_json()
    assert body["success"] is True
    assert body["total"] >= 1
    first = body["data"][0]
    assert "AICTE Pragati" in first["name"]
    assert "documents_required" in first
    assert "application_deadline" in first
    assert first["official_domain"] == "scholarships.gov.in"


def test_fraud_messages_database(client):
    """Test Fraud Message Database returns warning signs, risk indicators, explanation, and safety action."""
    res = client.get("/api/fraud-messages?category=UPI")
    assert res.status_code == 200
    body = res.get_json()
    assert body["success"] is True
    assert body["total"] >= 1
    item = body["data"][0]
    assert item["scam_category"] == "UPI Fraud"
    assert len(item["warningSigns"]) >= 1
    assert len(item["riskIndicators"]) >= 1
    assert "UPI PIN" in item["explanation"]


def test_verified_websites_database_and_url_audit(client):
    """Test Verified Website Database and URL Auditor integration."""
    res = client.get("/api/verified-websites?domain=sancharsaathi.gov.in")
    assert res.status_code == 200
    body = res.get_json()
    assert body["total"] == 1
    assert body["data"][0]["department"] == "Department of Telecommunications (DoT)"

    # Verify AnalyzerService.audit_url uses verified_websites table
    audit_res = client.post("/api/verify/url", json={"url": "https://www.jansamarth.in/apply"})
    assert audit_res.status_code == 200
    audit_data = audit_res.get_json()["data"]
    assert audit_data["isGov"] is True
    assert audit_data["riskLevel"] == "LOW"
    assert audit_data["verifiedWebsiteRecord"] is not None


def test_unified_search_filtering_and_pagination(client):
    """Test multi-criteria search and pagination across the knowledge base."""
    res = client.get("/api/knowledge/search?dataset=all&page=1&per_page=5")
    assert res.status_code == 200
    body = res.get_json()
    assert body["success"] is True
    assert len(body["data"]) == 5
    assert body["total"] >= 70
    assert body["totalPages"] >= 14

    # Search by department
    dept_res = client.get("/api/knowledge/search?dataset=schemes&department=Agriculture")
    assert dept_res.status_code == 200
    assert dept_res.get_json()["total"] >= 2


def test_admin_import_deduplication_and_security_validation(client):
    """Test importing new records, detecting duplicates, and rejecting sensitive user data."""
    headers = get_auth_headers(client)

    new_scheme = [{
        "id": "state-odisha-subhadra",
        "name": "Subhadra Yojana (Odisha Women Empowerment)",
        "short_name": "Subhadra Yojana",
        "category": "State Government & Women Empowerment",
        "scheme_level": "State",
        "state_name": "Odisha",
        "ministry": "Department of Women and Child Development, Govt of Odisha",
        "official_domain": "subhadra.odisha.gov.in",
        "official_url": "https://subhadra.odisha.gov.in",
        "benefit_summary": "₹10,000 per year in two installments of ₹5,000 via DBT for eligible women aged 21-60.",
        "target_audience": "Eligible women residents of Odisha aged 21 to 60 years.",
        "verified_notice": "Application forms at Anganwadi and Mo Seba Kendras are 100% free."
    }]

    # 1. Insert new verified record
    res1 = client.post("/api/admin/db/import", headers=headers, json={
        "dataset": "schemes",
        "records": new_scheme,
        "update_existing": False
    })
    assert res1.status_code == 200
    assert res1.get_json()["data"]["recordsAdded"] == 1

    # 2. Re-import with update_existing=False to test duplicate detection
    res2 = client.post("/api/admin/db/import", headers=headers, json={
        "dataset": "schemes",
        "records": new_scheme,
        "update_existing": False
    })
    assert res2.status_code == 200
    assert res2.get_json()["data"]["duplicatesSkipped"] == 1

    # 3. Security check: reject payload containing sensitive OTP / UPI PIN
    bad_payload = [{
        "id": "bad-rec",
        "name": "Test Record with UPI PIN: 4829",
        "official_url": "https://myscheme.gov.in"
    }]
    res_bad = client.post("/api/admin/db/import", headers=headers, json={
        "dataset": "schemes",
        "records": bad_payload
    })
    assert res_bad.status_code == 400
    assert "Security Policy Violation" in res_bad.get_json()["error"]


def test_admin_status_update_and_auto_sync(client):
    """Test marking a record status (verified/pending_verification/outdated) and running auto sync."""
    headers = get_auth_headers(client)

    # Mark record as pending_verification
    patch_res = client.patch("/api/admin/db/status", headers=headers, json={
        "dataset": "schemes",
        "id": "pm-kisan",
        "status": "pending_verification"
    })
    assert patch_res.status_code == 200
    assert patch_res.get_json()["data"]["verificationStatus"] == "pending_verification"

    # Run auto sync to restore and verify all records
    sync_res = client.post("/api/admin/db/sync", headers=headers, json={"update_existing": True})
    assert sync_res.status_code == 200
    assert sync_res.get_json()["data"]["recordsUpdated"] >= 20


def test_chatbot_database_grounding(client):
    """Test InfoShield Assistant grounds answers in the expanded scholarship & scheme database."""
    res = client.post("/api/bot/assistant", json={
        "message": "Tell me about AICTE Pragati scholarship"
    })
    assert res.status_code == 200
    reply = res.get_json()["data"]["reply"]
    assert "Pragati" in reply or "50,000" in reply or "scholarships.gov.in" in reply


def test_smart_keyword_search_all_required_keywords(client):
    """
    Test smart keyword search for:
    education, student, scholarship, farmer, kisan, women, healthcare, housing, employment, business.
    Verify each returns relevant schemes with all 12 required schema fields and no duplicates.
    """
    required_keywords = [
        "education", "student", "scholarship", "farmer", "kisan",
        "women", "healthcare", "housing", "employment", "business"
    ]
    required_fields = [
        "name", "category", "subcategory", "description", "keywords",
        "synonyms", "eligibility", "benefits", "official_url",
        "application_link", "source_url", "last_verified_date"
    ]

    for kw in required_keywords:
        res = client.get(f"/api/schemes/smart-search?q={kw}")
        assert res.status_code == 200
        body = res.get_json()
        assert body["success"] is True
        assert body["count"] >= 2, f"Expected at least 2 schemes for keyword '{kw}', got {body['count']}"
        data = body["data"]

        # Verify no duplicate IDs
        ids = [item["id"] for item in data]
        assert len(ids) == len(set(ids)), f"Duplicate records found for keyword '{kw}'"

        # Verify sorted by relevanceScore descending
        scores = [item["relevanceScore"] for item in data]
        assert scores == sorted(scores, reverse=True), f"Results not sorted by relevance for '{kw}'"

        # Verify all 12 required fields exist on the top result
        top = data[0]
        for field in required_fields:
            assert field in top and top[field] is not None, f"Missing field '{field}' on scheme for '{kw}'"


def test_smart_keyword_search_hindi_hinglish_and_typos(client):
    """Test Hindi (Devanagari), Hinglish, and typo-tolerant keyword queries."""
    # Hindi Devanagari queries
    for hi_kw in ["किसान", "शिक्षा", "छात्रवृत्ति", "महिला", "स्वास्थ्य", "आवास", "रोजगार", "व्यापार"]:
        res = client.get(f"/api/schemes/smart-search?q={hi_kw}")
        assert res.status_code == 200
        assert res.get_json()["count"] >= 1, f"Hindi keyword '{hi_kw}' returned 0 results"

    # Hinglish queries
    for hing_kw in ["kheti", "chatravriti", "mahila yojana", "ilaj", "makan", "rojgar", "vyapar"]:
        res = client.get(f"/api/schemes/smart-search?q={hing_kw}")
        assert res.status_code == 200
        assert res.get_json()["count"] >= 1, f"Hinglish keyword '{hing_kw}' returned 0 results"

    # Typo tolerance queries
    for typo_kw in ["scholrship", "famer", "educaton", "helthcare", "employmnt"]:
        res = client.get(f"/api/schemes/smart-search?q={typo_kw}")
        assert res.status_code == 200
        assert res.get_json()["count"] >= 1, f"Typo keyword '{typo_kw}' returned 0 results"


def test_smart_keyword_search_no_results_message(client):
    """Test that an unmatchable gibberish query returns 0 fake results and the exact message."""
    res = client.get("/api/schemes/smart-search?q=zzzzxxxxqqqq9999nonexistent")
    assert res.status_code == 200
    body = res.get_json()
    assert body["count"] == 0
    assert body["data"] == []
    assert body["message"] == "We couldn't find a matching scheme. Try another keyword or browse categories."


def test_multilingual_assistant_and_simple_explanation_mode(client):
    """
    Test English, Hindi, and Hinglish auto-detection, manual language persistence,
    and Simple Explanation Mode for schemes, scholarships, and terminology.
    """
    # 1. English Example: "How can I apply for a scholarship?"
    r_en = client.post("/api/bot/assistant", json={"message": "How can I apply for a scholarship?"})
    assert r_en.status_code == 200
    d_en = r_en.get_json()["data"]
    assert d_en["languageDetected"] == "English"
    assert "scholarships.gov.in" in d_en["reply"]
    assert "DBT" in d_en["reply"]

    # 2. Hinglish Example: "Scholarship ke liye apply kaise karu?"
    r_hing = client.post("/api/bot/assistant", json={"message": "Scholarship ke liye apply kaise karu?"})
    assert r_hing.status_code == 200
    d_hing = r_hing.get_json()["data"]
    assert d_hing["languageDetected"] == "Hinglish"
    assert "scholarships.gov.in" in d_hing["reply"]

    # 3. Hindi Example: "सरकारी योजना के लिए आवेदन कैसे करें?"
    r_hi = client.post("/api/bot/assistant", json={"message": "सरकारी योजना के लिए आवेदन कैसे करें?"})
    assert r_hi.status_code == 200
    d_hi = r_hi.get_json()["data"]
    assert d_hi["languageDetected"] == "Hindi"
    assert "शर्तें" in d_hi["reply"] or "आवेदन" in d_hi["reply"]

    # 4. Manual Language Persistence ("Hindi" selected even if user types "PM-KISAN")
    r_pref = client.post("/api/bot/assistant", json={
        "message": "PM-KISAN",
        "preferred_language": "Hindi"
    })
    assert r_pref.status_code == 200
    assert r_pref.get_json()["data"]["languageDetected"] == "Hindi"


def test_scam_awareness_centre_endpoint_and_verification_filter(client):
    """
    Test Scam Awareness Centre endpoint returns exactly:
    - 6 Common Scam Categories with detail_json (what_is_it, example, warning_signs, safety_tip)
    - 3 Latest Verified Scam Alerts
    - 4 Stay Safe Online Tips
    - 3 Official Government Advisories (PIB Fact Check, CERT-In, National Cyber Crime Portal)
    And filters out non-verified alerts.
    """
    res = client.get("/api/awareness-centre")
    assert res.status_code == 200
    body = res.get_json()
    assert body["success"] is True
    data = body["data"]

    assert len(data["categories"]) == 6
    assert len(data["alerts"]) == 3
    assert len(data["tips"]) == 4
    assert len(data["advisories"]) == 3

    # Verify category details contain required Learn More fields
    first_cat = data["categories"][0]
    assert "what_is_it" in first_cat["details"]
    assert "example" in first_cat["details"]
    assert "warning_signs" in first_cat["details"]
    assert "safety_tip" in first_cat["details"]

    # Verify only verified alerts are returned when an alert is marked pending_verification
    headers = get_auth_headers(client)
    client.patch("/api/admin/db/status", headers=headers, json={
        "dataset": "awareness_centre",
        "id": "alert-india-post-2026",
        "status": "pending_verification"
    })
    res_filtered = client.get("/api/awareness-centre")
    assert len(res_filtered.get_json()["data"]["alerts"]) == 2

    # Restore verified status
    client.patch("/api/admin/db/status", headers=headers, json={
        "dataset": "awareness_centre",
        "id": "alert-india-post-2026",
        "status": "verified"
    })


def test_all_10_indian_languages_detection_and_responses(client):
    """
    Test automatic detection and response generation for all 10 supported Indian languages:
    1. English
    2. Hindi
    3. Hinglish
    4. Bengali
    5. Tamil
    6. Telugu
    7. Marathi
    8. Gujarati
    9. Kannada
    10. Punjabi
    Plus mid-conversation language switching under Auto Detect and manual language override.
    """
    language_samples = [
        ("English", "How can I apply for a scholarship?"),
        ("Hindi", "मुझे सरकारी योजना की जानकारी चाहिए।"),
        ("Hinglish", "Scholarship ke liye apply kaise karu?"),
        ("Bengali", "আমি কিভাবে সরকারি বৃত্তির জন্য আবেদন করব?"),
        ("Tamil", "அரசு உதவித்தொகைக்கு நான் எப்படி விண்ணப்பிப்பது?"),
        ("Telugu", "ప్రభుత్వ స్కాలర్‌షిప్ కోసం నేను ఎలా దరఖాస్తు చేయాలి?"),
        ("Marathi", "मला शासकीय योजना आणि शिष्यवृत्ती कशी मिळेल?"),
        ("Gujarati", "સરકારી યોજના અને શિષ્યવૃત્તિ માટે કેવી રીતે અરજી કરવી?"),
        ("Kannada", "ಸರ್ಕಾರಿ ಯೋಜನೆ ಮತ್ತು ವಿದ್ಯಾರ್ಥಿವೇತನಕ್ಕೆ ಹೇಗೆ ಅರ್ಜಿ ಸಲ್ಲಿಸಬೇಕು?"),
        ("Punjabi", "ਸਰਕਾਰੀ ਯੋਜਨਾ ਅਤੇ ਵਜ਼ੀਫ਼ੇ ਲਈ ਅਰਜ਼ੀ ਕਿਵੇਂ ਦੇਣੀ ਹੈ?"),
    ]

    for expected_lang, sample_query in language_samples:
        res = client.post("/api/bot/assistant", json={
            "message": sample_query,
            "preferred_language": "Auto"
        })
        assert res.status_code == 200
        data = res.get_json()["data"]
        assert data["languageDetected"] == expected_lang, f"Expected {expected_lang} for '{sample_query}', got {data['languageDetected']}"
        assert len(data["reply"]) > 20
        assert len(data["officialSources"]) >= 1

    # Test manual language override (e.g., user selects Tamil or Bengali in dropdown and types "PM-KISAN")
    for manual_lang in ["Tamil", "Bengali", "Telugu", "Marathi", "Gujarati", "Kannada", "Punjabi"]:
        res_manual = client.post("/api/bot/assistant", json={
            "message": "PM-KISAN",
            "preferred_language": manual_lang
        })
        assert res_manual.status_code == 200
        d_man = res_manual.get_json()["data"]
        assert d_man["languageDetected"] == manual_lang
        assert "pmkisan.gov.in" in d_man["reply"] or "PM-KISAN" in d_man["reply"]




