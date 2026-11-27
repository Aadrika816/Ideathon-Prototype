"""
WhatsApp Bot Simulator & InfoShield Assistant AI Chatbot Routes
Backend endpoints for automated civic chat verification and digital safety guidance.
"""
import re
import json
import logging
import urllib.request
import urllib.error
from flask import Blueprint, request, jsonify, current_app
from services.analyzer_service import AnalyzerService
from database import query_db
from models.scan import Scan

logger = logging.getLogger("infoshield.bot")

bot_bp = Blueprint("bot", __name__, url_prefix="/api/bot")


SUPPORTED_LANGUAGES = (
    "English", "Hindi", "Hinglish", "Bengali", "Tamil",
    "Telugu", "Marathi", "Gujarati", "Kannada", "Punjabi"
)

LANG_CODE_MAP = {
    "en": "English",
    "hi": "Hindi",
    "hi-latn": "Hinglish",
    "hinglish": "Hinglish",
    "bn": "Bengali",
    "ta": "Tamil",
    "te": "Telugu",
    "mr": "Marathi",
    "gu": "Gujarati",
    "kn": "Kannada",
    "pa": "Punjabi",
}


def detect_user_language(text: str, preferred_lang: str = None) -> str:
    """
    Automatically detect which of the 10 supported Indian languages the user is writing in:
    English, Hindi, Hinglish, Bengali, Tamil, Telugu, Marathi, Gujarati, Kannada, Punjabi.
    If preferred_lang is manually set (and not 'Auto' / 'Auto Detect'), honor it unless
    Auto Detect is active or the user types in a distinct regional Unicode script.
    """
    clean = (text or "").strip()
    pref_norm = LANG_CODE_MAP.get((preferred_lang or "").strip().lower(), (preferred_lang or "").strip())
    is_manual_lock = pref_norm in SUPPORTED_LANGUAGES

    # 1. Check distinct Indic Unicode blocks first
    if re.search(r"[\u0980-\u09FF]", clean):
        return "Bengali"
    if re.search(r"[\u0B80-\u0BFF]", clean):
        return "Tamil"
    if re.search(r"[\u0C00-\u0C7F]", clean):
        return "Telugu"
    if re.search(r"[\u0A80-\u0AFF]", clean):
        return "Gujarati"
    if re.search(r"[\u0C80-\u0CFF]", clean):
        return "Kannada"
    if re.search(r"[\u0A00-\u0A7F]", clean):
        return "Punjabi"

    # 2. Devanagari block: distinguish Marathi vs Hindi
    if re.search(r"[\u0900-\u097F]", clean):
        marathi_markers = (
            r"(आहे|नाही|कसे|माहिती|अर्ज|साठी|मला|तुम्ही|पाहिजे|मिळेल|शेतकरी|"
            r"शिष्यवृत्ती|महाराष्ट्र|करावा|फसवणूक|काय\s+आहे|कसा\s+करावा|योजनेची)"
        )
        if re.search(marathi_markers, clean) or pref_norm == "Marathi":
            return "Marathi"
        return "Hindi"

    # 3. If user manually selected a non-English language in dropdown, respect it for Roman queries too
    if is_manual_lock and pref_norm != "English":
        # Check if they typed Hinglish while English was selected, otherwise return manual lock
        return pref_norm

    # 4. Roman script: check Hinglish markers
    hinglish_pattern = (
        r"\b(kya|kaise|karu|karun|kare|karein|yojana|paisa|paise|sarkari|chahiye|"
        r"batao|bataiye|asli|nakli|farzi|milega|milta|hai|hain|mein|ke\s+liye|"
        r"kab|kahan|kaun|kyu|kyun|mujhe|mera|meri|apna|bharna|lagta|zaroori|"
        r"shartein|fayda|laabh|aavedan|scam\s+hai|fake\s+hai|real\s+hai|kat\s+gaye|loot|dhokha)\b"
    )
    if re.search(hinglish_pattern, clean, re.IGNORECASE):
        return "Hinglish"

    if is_manual_lock:
        return pref_norm

    return "English"


# Natural Native-Speaker Templates for Regional Indian Languages (Offline & Fallback Support)
REGIONAL_LANGUAGE_TEMPLATES = {
    "Bengali": {
        "apply": (
            "**সরকারি প্রকল্প বা স্কলারশিপের জন্য কীভাবে আবেদন করবেন (সহজ নিয়ম):**\n"
            "• **ধাপ ১ (সঠিক ওয়েবসাইট):** ছাত্রছাত্রীদের স্কলারশিপের জন্য **https://scholarships.gov.in** এবং অন্যান্য সরকারি প্রকল্পের জন্য **https://www.myscheme.gov.in** দেখুন।\n"
            "• **ধাপ ২ (প্রয়োজনীয় কাগজপত্র):** আধার কার্ড, ব্যাংকের পাসবই, আয়ের শংসাপত্র (Income Certificate) এবং মার্কশিট সাথে रखুন।\n"
            "• **ধাপ ৩ (বিনামূল্যে আবেদন):** সরকারি প্রকল্পে আবেদনের জন্য কোনো টাকা লাগে না (₹0)। নিকটবর্তী **CSC (তথ্য মিত্র केंद्र)** থেকেও আবেদন করতে পারেন।\n"
            "**সহজ অর্থ (DBT):** সরকারের টাকা কোনো দালাল ছাড়াই সরাসরি আপনার ব্যাংক অ্যাকাউন্টে জমা হয়।"
        ),
        "fraud_1930": (
            "**অনলাইন আর্থিক প্রতারণার জরুরি সাহায্য:**\n"
            "• **1930 নম্বরে কল করুন:** টাকা কেটে গেলে সাথে সাথে জাতীয় সাইবার হেল্পলাইন **1930** ডায়াল করুন।\n"
            "• **ব্যাংক অ্যাকাউন্ট ব্লক করুন:** আপনার ব্যাংক অ্যাপ থেকে UPI বা কার্ড ব্লক করুন।\n"
            "• **অভিযোগ জানান:** সরকারি পোর্টাল **https://cybercrime.gov.in**-এ রিপোর্ট করুন।"
        ),
        "unverified": "**আমি এই তথ্যটি যাচাই করতে পারিনি (I could not verify this information).** অনুগ্রহ করে **https://www.myscheme.gov.in** বা **https://factcheck.pib.gov.in** দেখুন।",
        "default": (
            "**InfoShield Assistant: আপনার ডিজিটাল সুরক্ষা গাইড**\n"
            "• যেকোনো সরকারি প্রকল্প যাচাই করতে **https://www.myscheme.gov.in** ব্যবহার করুন।\n"
            "• কাউকে কখনো আপনার **OTP, UPI PIN বা পাসওয়ার্ড** দেবেন না।\n"
            "• কোনো সন্দেহজনক মেসেজ বা লিঙ্ক থাকলে এখানে পেস্ট করুন, আমি সেটি আসল না নকল তা সহজ ভাষায় বলে দেব।"
        ),
        "suggestions": ["কীভাবে স্কলারশিপের জন্য আবেদন করব?", "নকল সরকারি ওয়েবসাইট কীভাবে চিনব?"]
    },
    "Tamil": {
        "apply": (
            "**அரசுத் திட்டம் அல்லது கல்வி உதவித்தொகைக்கு (Scholarship) விண்ணப்பிப்பது எப்படி:**\n"
            "• **படி 1 (அதிகாரப்பூர்வ இணையதளம்):** கல்வி உதவித்தொகைக்கு **https://scholarships.gov.in** மற்றும் அரசுத் திட்டங்களுக்கு **https://www.myscheme.gov.in** இணையதளத்திற்குச் செல்லவும்.\n"
            "• **படி 2 (தேவையான ஆவணங்கள்):** ஆதார் அட்டை, வங்கி கணக்கு புத்தகம், வருமானச் சான்றிதழ் மற்றும் மதிப்பெண் சான்றிதழ்.\n"
            "• **படி 3 (இலவச விண்ணப்பம்):** அரசுத் திட்டங்களுக்கு விண்ணப்பிக்க கட்டணம் எதுவும் இல்லை (₹0). அருகிலுள்ள **இ-சேவை (CSC)** மையத்திலும் விண்ணப்பிக்கலாம்.\n"
            "**எளிய விளக்கம் (DBT):** இடைத்தரகர் இன்றி அரசுப் பணம் நேரடியாக உங்கள் வங்கிக் கணக்கில் செலுத்தப்படும்."
        ),
        "fraud_1930": (
            "**ஆன்லைன் பண மோசடி அவசர உதவி:**\n"
            "• **உடனே 1930-ஐ அழைக்கவும்:** பணம் இழந்தால் உடனடியாக தேசிய சைபர் கிரைம் உதவி எண் **1930**-க்கு அழைக்கவும்.\n"
            "• **UPI / கார்டை முடக்கவும்:** உங்கள் வங்கி மூலம் UPI அல்லது வங்கி அட்டையை உடனே முடக்கவும்.\n"
            "• **புகார் அளிக்கவும்:** **https://cybercrime.gov.in** இணையதளத்தில் புகார் பதிவு செய்யவும்."
        ),
        "unverified": "**இந்தத் தகவலை என்னால் உறுதிப்படுத்த முடியவில்லை (I could not verify this information).** தயவுசெய்து **https://www.myscheme.gov.in** தளத்தில் சரிபார்க்கவும்.",
        "default": (
            "**InfoShield Assistant: உங்கள் டிஜிட்டல் பாதுகாப்பு வழிகாட்டி**\n"
            "• உண்மையான அரசுத் திட்டங்களை **https://www.myscheme.gov.in** தளத்தில் சரிபார்க்கவும்.\n"
            "• உங்கள் **OTP, UPI PIN அல்லது வங்கி கடவுச்சொல்லை** யாரிடமும் பகிர வேண்டாம்.\n"
            "• சந்தேகத்திற்கிடமான குறுஞ்செய்தி அல்லது இணைப்பை இங்கே பதிவிடவும், அது பாதுகாப்பானதா என்பதை எளிய தமிழில் விளக்குகிறேன்."
        ),
        "suggestions": ["கல்வி உதவித்தொகைக்கு விண்ணப்பிப்பது எப்படி?", "போலி அரசு இணையதளங்களை கண்டறிவது எப்படி?"]
    },
    "Telugu": {
        "apply": (
            "**ప్రభుత్వ పథకం లేదా స్కాలర్‌షిప్ కోసం దరఖాస్తు చేయడం ఎలా (సులభమైన పద్ధతి):**\n"
            "• **దశ 1 (అధికారిక వెబ్‌సైట్):** విద్యార్థుల స్కాలర్‌షిప్‌ల కోసం **https://scholarships.gov.in** మరియు ప్రభుత్వ పథకాల కోసం **https://www.myscheme.gov.in** తెరవండి.\n"
            "• **దశ 2 (అవసరమైన పత్రాలు):** ఆధార్ కార్డు, బ్యాంక్ పాస్‌బుక్, ఆదాయ ధృవీకరణ పత్రం (Income Certificate) మరియు మార్కుల జాబితా.\n"
            "• **దశ 3 (ఉచిత దరఖాస్తు):** ప్రభుత్వ పథకాలకు దరఖాస్తు చేయడం 100% ఉచితం (₹0). మీ సమీప **CSC / మీసేవా** కేంద్రం ద్వారా కూడా దరఖాస్తు చేసుకోవచ్చు.\n"
            "**సులభమైన అర్థం (DBT):** ఎటువంటి మధ్యవర్తులు లేకుండా ప్రభుత్వ డబ్బు నేరుగా మీ బ్యాంక్ ఖాతాలో జమ అవుతుంది."
        ),
        "fraud_1930": (
            "**ఆన్‌లైన్ ఆర్థిక మోసం అత్యవసర సహాయం:**\n"
            "• **వెంటనే 1930 కు కాల్ చేయండి:** ఆన్‌లైన్ మోసంలో డబ్బు కోల్పోతే వెంటనే **1930** హెల్ప్‌లైన్‌కు కాల్ చేయండి.\n"
            "• **UPI / కార్డును బ్లాక్ చేయండి:** మీ బ్యాంక్ యాప్ ద్వారా UPI లేదా డెబిట్ కార్డును బ్లాక్ చేయండి.\n"
            "• **ఫిర్యాదు చేయండి:** **https://cybercrime.gov.in** పోర్టల్‌లో ఫిర్యాదు నమోదు చేయండి."
        ),
        "unverified": "**ఈ సమాచారాన్ని నేను ధృవీకరించలేకపోయాను (I could not verify this information).** దయచేసి **https://www.myscheme.gov.in** లో తనిఖీ చేయండి.",
        "default": (
            "**InfoShield Assistant: మీ డిజిటల్ భద్రతా మార్గదర్శి**\n"
            "• ప్రభుత్వ పథకాలను ఎల్లప్పుడూ **https://www.myscheme.gov.in** లో తనిఖీ చేయండి.\n"
            "• మీ **OTP, UPI PIN లేదా బ్యాంక్ వివరాలను** ఎవరితోనూ పంచుకోవద్దు.\n"
            "• ఏదైనా అనుమానాస్పద మెసేజ్ లేదా లింక్ ఉంటే ఇక్కడ పేస్ట్ చేయండి, అది నిజమైనదో కాదో సులభమైన తెలుగులో చెప్తాను."
        ),
        "suggestions": ["స్కాలర్‌షిప్ కోసం ఎలా దరఖాస్తు చేయాలి?", "నకిలీ ప్రభుత్వ వెబ్‌సైట్‌లను ఎలా గుర్తించాలి?"]
    },
    "Marathi": {
        "apply": (
            "**सरकारी योजना किंवा शिष्यवृत्तीसाठी (Scholarship) अर्ज कसा करावा (सोपी पद्धत):**\n"
            "• **पायरी १ (अधिकृत वेबसाइट):** शिष्यवृत्तीसाठी **https://scholarships.gov.in** किंवा **https://mahadbt.maharashtra.gov.in** आणि सर्व सरकारी योजनांसाठी **https://www.myscheme.gov.in** पहा.\n"
            "• **पायरी २ (आवश्यक कागदपत्रे):** आधार कार्ड, बँक पासबुक, उत्पन्नाचा दाखला (Income Certificate), रहिवासी दाखला (Domicile) आणि गुणपत्रिका.\n"
            "• **पायरी ३ (मोफत अर्ज):** सरकारी योजनांचे अर्ज १००% मोफत (₹0) असतात. तुम्ही जवळच्या **CSC / महा-ई-सेवा केंद्रातून** अर्ज करू शकता.\n"
            "**सोपा अर्थ (DBT):** कोणत्याही मध्यस्थाशिवाय योजनेचे पैसे थेट तुमच्या बँक खात्यात जमा होतात."
        ),
        "fraud_1930": (
            "**ऑनलाइन आर्थिक फसवणूक तात्काळ मदत:**\n"
            "• **त्वरित 1930 वर कॉल करा:** फसवणुकीमुळे पैसे गेल्यास लगेच राष्ट्रीय सायबर हेल्पलाइन **1930** वर संपर्क साधा.\n"
            "• **UPI / कार्ड ब्लॉक करा:** तुमच्या बँक ॲपवरून UPI आणि बँक कार्ड बंद करा.\n"
            "• **तक्रार नोंदवा:** अधिकृत पोर्टल **https://cybercrime.gov.in** वर तक्रार दाखल करा."
        ),
        "unverified": "**मी या माहितीची पुष्टी करू शकलो नाही (I could not verify this information).** कृपया **https://www.myscheme.gov.in** वर तपासा.",
        "default": (
            "**InfoShield Assistant: तुमचा डिजिटल सुरक्षा मार्गदर्शक**\n"
            "• कोणत्याही सरकारी योजनेची खरी माहिती **https://www.myscheme.gov.in** वर तपासा.\n"
            "• तुमचा **OTP, UPI PIN किंवा बँक पासवर्ड** कधीही कोणालाही सांगू नका.\n"
            "• कोणताही संशयास्पद मेसेज किंवा लिंक येथे पेस्ट करा, ती खरी आहे की फसवी ते मी सोप्या मराठीत सांगेन."
        ),
        "suggestions": ["शिष्यवृत्तीसाठी अर्ज कसा करावा?", "बनावट सरकारी वेबसाइट कशी ओळखावी?"]
    },
    "Gujarati": {
        "apply": (
            "**સરકારી યોજના અથવા શિષ્યવૃત્તિ (Scholarship) માટે અરજી કેવી રીતે કરવી (સરળ રીત):**\n"
            "• **પગલું 1 (સત્તાવાર વેબસાઇટ):** શિષ્યવૃત્તિ માટે **https://scholarships.gov.in** અને તમામ સરકારી યોજનાઓ માટે **https://www.myscheme.gov.in** ખોલો.\n"
            "• **પગલું 2 (જરૂરી દસ્તાવેજો):** આધાર કાર્ડ, બેંક પાસબુક, આવકનો દાખલો (Income Certificate) અને માર્કશીટ.\n"
            "• **પગલું 3 (મફત અરજી):** સરકારી યોજનામાં અરજી કરવાની ફી ₹0 (સંપૂર્ણ મફત) છે. નજીકના **CSC (જન સેવા કેન્દ્ર)** પરથી પણ ફોર્મ ભરી શકાય છે.\n"
            "**સરળ સમજૂતી (DBT):** કોઈ વચેટિયા વગર સરકારી સહાયના પૈસા સીધા તમારા બેંક ખાતામાં જમા થાય છે."
        ),
        "fraud_1930": (
            "**ઓનલાઇન નાણાકીય છેતરપિંડી તાત્કાલિક મદદ:**\n"
            "• **તરત જ 1930 પર કૉલ કરો:** જો પૈસા કપાઈ ગયા હોય, તો તરત જ સાયબર હેલ્પલાઇન **1930** ડાયલ કરો.\n"
            "• **UPI / કાર્ડ બ્લોક કરો:** તમારી બેંકમાં જાણ કરીને UPI અને કાર્ડ બંધ કરાવો.\n"
            "• **ફરિયાદ નોંધાવો:** **https://cybercrime.gov.in** પર ઓનલાઇન ફરિયાદ કરો."
        ),
        "unverified": "**હું આ માહિતીની ચકાસણી કરી શક્યો નથી (I could not verify this information).** કૃપા કરીને **https://www.myscheme.gov.in** પર તપાસ કરો.",
        "default": (
            "**InfoShield Assistant: તમારો ડિજિટલ સુરક્ષા માર્ગદર્શક**\n"
            "• સરકારી યોજનાઓની સાચી માહિતી **https://www.myscheme.gov.in** પર તપાસો.\n"
            "• તમારો **OTP, UPI PIN કે બેંક પાસવર્ડ** ક્યારેય કોઈને આપશો નહીં.\n"
            "• કોઈ શંકાસ્પદ મેસેજ કે લિંક હોય તો અહીં પેસ્ટ કરો, હું સરળ ગુજરાતીમાં જણાવીશ કે તે સાચું છે કે ખોટું."
        ),
        "suggestions": ["શિષ્યવૃત્તિ માટે કેવી રીતે અરજી કરવી?", "નકલી સરકારી વેબસાઇટ કેવી રીતે ઓળખવી?"]
    },
    "Kannada": {
        "apply": (
            "**ಸರ್ಕಾರಿ ಯೋಜನೆ ಅಥವಾ ವಿದ್ಯಾರ್ಥಿವೇತನಕ್ಕೆ (Scholarship) ಅರ್ಜಿ ಸಲ್ಲಿಸುವುದು ಹೇಗೆ (ಸರಳ ವಿಧಾನ):**\n"
            "• **ಹಂತ 1 (ಅಧಿಕೃತ ವೆಬ್‌ಸೈಟ್):** ವಿದ್ಯಾರ್ಥಿವೇತನಕ್ಕಾಗಿ **https://scholarships.gov.in** ಮತ್ತು ಸರ್ಕಾರಿ ಯೋಜನೆಗಳಿಗಾಗಿ **https://www.myscheme.gov.in** ಗೆ ಭೇಟಿ ನೀಡಿ.\n"
            "• **ಹಂತ 2 (ಬೇಕಾಗುವ ದಾಖಲೆಗಳು):** ಆಧಾರ್ ಕಾರ್ಡ್, ಬ್ಯಾಂಕ್ ಪಾಸ್‌ಬುಕ್, ಆದಾಯ ಪ್ರಮಾಣಪತ್ರ (Income Certificate) ಮತ್ತು ಅಂಕಪಟ್ಟಿ.\n"
            "• **ಹಂತ 3 (ಉಚಿತ ಅರ್ಜಿ):** ಸರ್ಕಾರಿ ಯೋಜನೆಗಳಿಗೆ ಅರ್ಜಿ ಸಲ್ಲಿಸುವುದು 100% ಉಚಿತ (₹0). ಹತ್ತಿರದ **CSC / ಗ್ರಾಮ ಒನ್** ಕೇಂದ್ರದಲ್ಲೂ ಅರ್ಜಿ ಸಲ್ಲಿಸಬಹುದು.\n"
            "**ಸರಳ ಅರ್ಥ (DBT):** ಯಾವುದೇ ಮಧ್ಯವರ್ತಿಗಳಿಲ್ಲದೆ ಸರ್ಕಾರದ ಹಣ ನೇರವಾಗಿ ನಿಮ್ಮ ಬ್ಯಾಂಕ್ ಖಾತೆಗೆ ಜమೆಯಾಗುತ್ತದೆ."
        ),
        "fraud_1930": (
            "**ಆನ್‌ಲೈನ್ ಹಣಕಾಸು ವಂಚನೆ ತುರ್ತು సహాయ:**\n"
            "• **ತಕ್ಷಣ 1930 ಕ್ಕೆ ಕರೆ ಮಾಡಿ:** ಆನ್‌ಲೈನ್ ವಂಚನೆಯಿಂದ ಹಣ ಕಳೆದುಕೊಂಡರೆ ತಕ್ಷಣ **1930** ಸಹಾಯವಾಣಿಗೆ ಕರೆ ಮಾಡಿ.\n"
            "• **UPI / ಕಾರ್ಡ್ ಬ್ಲಾಕ್ ಮಾಡಿ:** ನಿಮ್ಮ ಬ್ಯಾಂಕ್ ಆಪ್ ಮೂಲಕ UPI ಅಥವಾ ಕಾರ್ಡ್ ಬ್ಲಾಕ್ ಮಾಡಿ.\n"
            "• **ದೂರು ದಾಖಲಿಸಿ:** **https://cybercrime.gov.in** ನಲ್ಲಿ ಅಧಿಕೃತ ದೂರು ಸಲ್ಲಿಸಿ."
        ),
        "unverified": "**ಈ ಮಾಹಿತಿಯನ್ನು ಪರಿಶೀಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ (I could not verify this information).** ದಯವಿಟ್ಟು **https://www.myscheme.gov.in** ಪರಿಶೀಲಿಸಿ.",
        "default": (
            "**InfoShield Assistant: ನಿಮ್ಮ ಡಿಜಿಟಲ್ ಸುರಕ್ಷತಾ ಮಾರ್ಗದರ್ಶಿ**\n"
            "• ಸರ್ಕಾರಿ ಯೋಜನೆಗಳನ್ನು ಯಾವಾಗಲೂ **https://www.myscheme.gov.in** ನಲ್ಲಿ ಪರಿಶೀಲಿಸಿ.\n"
            "• ನಿಮ್ಮ **OTP, UPI PIN ಅಥವಾ ಬ್ಯಾಂಕ್ ಪಾಸ್‌ವರ್ಡ್** ಅನ್ನು ಯಾರಿಗೂ ನೀಡಬೇಡಿ.\n"
            "• ಯಾವುದೇ ಅನುಮಾನಾಸ್ಪದ ಸಂದೇಶ ಅಥವಾ ಲಿಂಕ್ ಅನ್ನು ಇಲ್ಲಿ ಪೇಸ್ಟ್ ಮಾಡಿ, ಅದು ನಿಜವೇ ಅಥವಾ ನಕಲಿಯೇ ಎಂದು ಸರಳ ಕನ್ನಡದಲ್ಲಿ ತಿಳಿಸುತ್ತೇನೆ."
        ),
        "suggestions": ["ವಿದ್ಯಾರ್ಥಿವೇತನಕ್ಕೆ ಅರ್ಜಿ ಸಲ್ಲಿಸುವುದು ಹೇಗೆ?", "ನಕಲಿ ಸರ್ಕಾರಿ ವೆಬ್‌ಸೈಟ್ ಗುರುತಿಸುವುದು ಹೇಗೆ?"]
    },
    "Punjabi": {
        "apply": (
            "**ਸਰਕਾਰੀ ਯੋਜਨਾ ਜਾਂ ਵਜ਼ੀਫ਼ੇ (Scholarship) ਲਈ ਅਰਜ਼ੀ ਕਿਵੇਂ ਦੇਣੀ ਹੈ (ਸੌਖਾ ਤਰੀਕਾ):**\n"
            "• **ਕਦਮ 1 (ਅਧਿਕਾਰਤ ਵੈੱਬਸਾਈਟ):** ਵਿਦਿਆਰਥੀ ਵਜ਼ੀਫ਼ਿਆਂ ਲਈ **https://scholarships.gov.in** ਅਤੇ ਹੋਰ ਸਰਕਾਰੀ ਸਕੀਮਾਂ ਲਈ **https://www.myscheme.gov.in** ਖੋਲ੍ਹੋ।\n"
            "• **ਕਦਮ 2 (ਜ਼ਰੂਰੀ ਦਸਤਾਵੇਜ਼):** ਆਧਾਰ ਕਾਰਡ, ਬੈਂਕ ਪਾਸਬੁੱਕ, ਆਮਦਨ ਸਰਟੀਫਿਕੇਟ (Income Certificate) ਅਤੇ ਮਾਰਕਸ਼ੀਟ।\n"
            "• **ਕਦਮ 3 (ਮੁਫ਼ਤ ਅਰਜ਼ੀ):** ਸਰਕਾਰੀ ਸਕੀਮਾਂ ਦੇ ਫਾਰਮ ਭਰਨ ਦੀ ਫੀਸ ₹0 (ਬਿਲਕੁਲ ਮੁਫ਼ਤ) ਹੈ। ਤੁਸੀਂ ਨੇੜਲੇ **CSC / ਸੇਵਾ ਕੇਂਦਰ** ਰਾਹੀਂ ਵੀ ਅਪਲਾਈ ਕਰ ਸਕਦੇ ਹੋ।\n"
            "**ਸੌਖੇ ਸ਼ਬਦਾਂ ਵਿੱਚ (DBT):** ਸਰਕਾਰ ਵੱਲੋਂ ਬਿਨਾਂ ਕਿਸੇ ਵਿਚੋਲੇ ਦੇ ਪੈਸਾ ਸਿੱਧਾ ਤੁਹਾਡੇ ਬੈਂਕ ਖਾਤੇ ਵਿੱਚ ਭੇਜਿਆ ਜਾਂਦਾ ਹੈ।"
        ),
        "fraud_1930": (
            "**ਆਨਲਾਈਨ ਧੋਖਾਧੜੀ ਤੁਰੰਤ ਮਦਦ:**\n"
            "• **ਤੁਰੰਤ 1930 'ਤੇ ਕਾਲ ਕਰੋ:** ਜੇਕਰ ਧੋਖਾਧੜੀ ਨਾਲ ਪੈਸੇ ਕੱਟੇ ਗਏ ਹਨ, ਤਾਂ ਤੁਰੰਤ ਰਾਸ਼ਟਰੀ ਸਾਈਬਰ ਹੈਲਪਲਾਈਨ **1930** 'ਤੇ ਕਾਲ ਕਰੋ।\n"
            "• **UPI / ਕਾਰਡ ਬਲੌਕ ਕਰੋ:** ਆਪਣੇ ਬੈਂਕ ਰਾਹੀਂ UPI ID ਅਤੇ ਕਾਰਡ ਤੁਰੰਤ ਬੰਦ ਕਰਵਾਓ।\n"
            "• **ਸ਼ਿਕਾਇਤ ਦਰਜ ਕਰੋ:** **https://cybercrime.gov.in** 'ਤੇ ਆਪਣੀ ਸ਼ਿਕਾਇਤ ਦਰਜ ਕਰੋ।"
        ),
        "unverified": "**ਮੈਂ ਇਸ ਜਾਣਕਾਰੀ ਦੀ ਪੁਸ਼ਟੀ ਨਹੀਂ ਕਰ ਸਕਿਆ (I could not verify this information).** ਕਿਰਪਾ ਕਰਕੇ **https://www.myscheme.gov.in** 'ਤੇ ਜਾਂਚ ਕਰੋ।",
        "default": (
            "**InfoShield Assistant: ਤੁਹਾਡਾ ਡਿਜੀਟਲ ਸੁਰੱਖਿਆ ਗਾਈਡ**\n"
            "• ਕਿਸੇ ਵੀ ਸਰਕਾਰੀ ਸਕੀਮ ਦੀ ਸੱਚਾਈ ਹਮੇਸ਼ਾ **https://www.myscheme.gov.in** 'ਤੇ ਚੈੱਕ ਕਰੋ।\n"
            "• ਆਪਣਾ **OTP, UPI PIN ਜਾਂ ਬੈਂਕ ਪਾਸਵਰਡ** ਕਦੇ ਵੀ ਕਿਸੇ ਨਾਲ ਸਾਂਝਾ ਨਾ ਕਰੋ।\n"
            "• ਕੋਈ ਵੀ ਸ਼ੱਕੀ ਮੈਸੇਜ ਜਾਂ ਲਿੰਕ ਇੱਥੇ ਪੇਸਟ ਕਰੋ, ਮੈਂ ਸੌਖੀ ਪੰਜਾਬੀ ਵਿੱਚ ਦੱਸਾਂਗਾ ਕਿ ਉਹ ਅਸਲੀ ਹੈ ਜਾਂ ਨਕਲੀ।"
        ),
        "suggestions": ["ਵਜ਼ੀਫ਼ੇ ਲਈ ਅਪਲਾਈ ਕਿਵੇਂ ਕਰੀਏ?", "ਨਕਲੀ ਸਰਕਾਰੀ ਵੈੱਬਸਾਈਟ ਦੀ ਪਛਾਣ ਕਿਵੇਂ ਕਰੀਏ?"]
    }
}


# Plain-Language Government & Cyber Term Glossary (Simple Explanation Mode)
SIMPLE_TERM_GLOSSARY = {
    "dbt": {
        "English": "**DBT (Direct Benefit Transfer):** Money is sent directly from the government into your bank account without any middleman.",
        "Hindi": "**DBT (डायरेक्ट बेनिफिट ट्रांसफर):** सरकार द्वारा बिना किसी बिचौलिए के पैसा सीधे आपके बैंक खाते में भेजना।",
        "Hinglish": "**DBT (Direct Benefit Transfer):** Sarkar bina kisi agent ya middleman ke paisa seedhe aapke bank account mein bhejti hai."
    },
    "kyc": {
        "English": "**e-KYC:** Verifying your identity using your Aadhaar number and mobile OTP.",
        "Hindi": "**e-KYC (ई-केवाईसी):** आधार कार्ड और मोबाइल OTP के जरिए आपकी पहचान की पुष्टि करना।",
        "Hinglish": "**e-KYC:** Aadhaar card aur mobile OTP se aapki pehchan verify karna."
    },
    "csc": {
        "English": "**CSC (Common Service Centre):** Your local government-authorized digital service center (Jan Seva Kendra) where you can apply for schemes.",
        "Hindi": "**CSC (जन सेवा केंद्र):** आपके पास का सरकारी मान्यता प्राप्त डिजिटल केंद्र जहाँ से आप योजनाओं के फॉर्म भर सकते हैं।",
        "Hinglish": "**CSC (Jan Seva Kendra):** Aapke aas-paas ka government authorized center jahan se aap scheme ka form bhar sakte hain."
    },
    "collateral": {
        "English": "**Collateral-Free Loan:** A bank loan where you do NOT have to pledge or mortgage any gold, land, or property as security.",
        "Hindi": "**बिना गारंटी लोन (Collateral-Free):** ऐसा बैंक लोन जिसके लिए आपको जमीन, गहने या प्रॉपर्टी गिरवी रखने की जरूरत नहीं होती।",
        "Hinglish": "**Collateral-Free Loan:** Aisa loan jiske liye aapko bank mein zameen, sona ya property girvi rakhne ki zaroorat nahi hoti."
    },
    "domicile": {
        "English": "**Domicile Certificate:** An official document proving which state you permanently live in.",
        "Hindi": "**निवास प्रमाण पत्र (Domicile Certificate):** यह साबित करने वाला सरकारी कागज कि आप किस राज्य के स्थायी निवासी हैं।",
        "Hinglish": "**Domicile Certificate (Niwas Praman Patra):** Yeh prove karne wala document ki aap kis state ke permanent resident hain."
    },
    "phishing": {
        "English": "**Phishing Link:** A fake website link created by scammers that looks like a real bank or government page to steal your password or money.",
        "Hindi": "**फिशिंग लिंक (Phishing):** ठगों द्वारा बनाई गई नकली वेबसाइट जो असली सरकारी या बैंक पेज जैसी दिखती है ताकि आपका पासवर्ड या पैसा चुराया जा सके।",
        "Hinglish": "**Phishing Link:** Scammers ki banayi hui nakli website jo asli government ya bank page jaisi dikhti hai taaki aapka OTP ya paisa chura sakein."
    }
}


def get_simple_term_explanations(text: str, lang: str) -> list:
    """Return simple everyday explanations for any government/technical terms present in the text."""
    lower = (text or "").lower()
    explained = []
    if "dbt" in lower or "direct benefit" in lower:
        explained.append(SIMPLE_TERM_GLOSSARY["dbt"].get(lang, SIMPLE_TERM_GLOSSARY["dbt"]["English"]))
    if "kyc" in lower:
        explained.append(SIMPLE_TERM_GLOSSARY["kyc"].get(lang, SIMPLE_TERM_GLOSSARY["kyc"]["English"]))
    if "csc" in lower:
        explained.append(SIMPLE_TERM_GLOSSARY["csc"].get(lang, SIMPLE_TERM_GLOSSARY["csc"]["English"]))
    if "collateral" in lower or "mudra" in lower:
        explained.append(SIMPLE_TERM_GLOSSARY["collateral"].get(lang, SIMPLE_TERM_GLOSSARY["collateral"]["English"]))
    if "domicile" in lower:
        explained.append(SIMPLE_TERM_GLOSSARY["domicile"].get(lang, SIMPLE_TERM_GLOSSARY["domicile"]["English"]))
    if "phishing" in lower or ".online" in lower or ".xyz" in lower:
        explained.append(SIMPLE_TERM_GLOSSARY["phishing"].get(lang, SIMPLE_TERM_GLOSSARY["phishing"]["English"]))
    return explained[:2]


def is_suspicious_message_check(text: str, analysis: dict) -> bool:
    """Determine if the user pasted a suspicious message/claim/link for analysis vs a general question."""
    lower = text.lower().strip()
    general_q_starters = (
        "how do i", "how can i", "how to", "what is", "what are", "tell me about",
        "explain", "kya hota hai", "kaise pehchane", "kaise pata kare", "how do online scams"
    )
    has_red_flags = len(analysis.get("redFlags", [])) > 0
    has_urls = len(analysis.get("entities", {}).get("urls", [])) > 0
    has_phones = len(analysis.get("entities", {}).get("phones", [])) > 0
    has_amounts = len(analysis.get("entities", {}).get("amounts", [])) > 0

    if has_red_flags or has_urls or has_phones or (has_amounts and len(text) > 45):
        return True
    if any(lower.startswith(q) for q in general_q_starters) and len(text) < 110:
        return False
    return len(text) > 75


def search_all_databases_for_chat(message: str) -> dict:
    """
    Search all 5 expanded database tables (official_schemes, scholarships, pib_fact_checks,
    fraud_messages, verified_websites) to ground chatbot responses in verified records.
    """
    lower = message.lower()
    tokens = [w for w in re.findall(r"[a-zA-Z0-9\u0900-\u097F]+", lower) if len(w) > 3]

    matched_schemes = []
    for s in query_db("SELECT * FROM official_schemes WHERE verification_status != 'outdated'"):
        kw_str = (s.get("keywords_json") or "").lower()
        if s["short_name"].lower() in lower or s["id"].lower() in lower or any(t in kw_str or t in s["name"].lower() for t in tokens):
            matched_schemes.append(s)

    matched_scholarships = []
    for sch in query_db("SELECT * FROM scholarships WHERE verification_status != 'outdated'"):
        kw_str = (sch.get("keywords_json") or "").lower()
        if sch["short_name"].lower() in lower or sch["id"].lower() in lower or any(t in kw_str or t in sch["name"].lower() for t in tokens):
            matched_scholarships.append(sch)

    matched_scams = []
    for sc in query_db("SELECT * FROM pib_fact_checks"):
        kw_str = (sc.get("keywords_json") or "").lower()
        if any(t in kw_str or t in sc["title"].lower() or t in sc["scam_type"].lower() for t in tokens):
            matched_scams.append(sc)

    matched_fraud_msgs = []
    for fm in query_db("SELECT * FROM fraud_messages"):
        if any(t in fm["scam_category"].lower() or t in fm["message_content"].lower() for t in tokens):
            matched_fraud_msgs.append(fm)

    matched_websites = []
    for vw in query_db("SELECT * FROM verified_websites WHERE verification_status != 'outdated'"):
        if vw["domain"].lower() in lower or any(t in vw["portal_name"].lower() or t in vw["domain"].lower() for t in tokens):
            matched_websites.append(vw)

    return {
        "schemes": matched_schemes[:3],
        "scholarships": matched_scholarships[:3],
        "scams": matched_scams[:3],
        "fraudMessages": matched_fraud_msgs[:2],
        "websites": matched_websites[:3],
    }


def build_local_assistant_response(message: str, lang: str, analysis: dict, is_claim: bool, db_hits: dict = None) -> dict:
    """Deterministic, database-grounded response generator when offline or as fallback."""
    lower = message.lower()
    db_hits = db_hits or search_all_databases_for_chat(message)
    matched_scheme = (db_hits["schemes"][0] if db_hits.get("schemes") else None) or analysis.get("matchedScheme")
    matched_scholarship = db_hits["scholarships"][0] if db_hits.get("scholarships") else None
    matched_pib = (db_hits["scams"][0] if db_hits.get("scams") else None) or analysis.get("matchedPibScam")
    red_flags = analysis.get("redFlags", [])

    # 0. Handle Regional Indian Languages (Bengali, Tamil, Telugu, Marathi, Gujarati, Kannada, Punjabi) when not a suspicious claim
    if lang in REGIONAL_LANGUAGE_TEMPLATES and not is_claim:
        reg_tpl = REGIONAL_LANGUAGE_TEMPLATES[lang]
        lost_money_regional = (
            "1930", "fraud", "lost money", "scam",
            "টাকা", "প্রতারণা", "மோசடி", "पैसे गेले", "फसवणूक", "మోసం", "છેતરપિંડી", "ವಂಚನೆ", "ਧੋਖਾਧੜੀ"
        )
        if any(t in lower for t in lost_money_regional):
            return {
                "reply": reg_tpl["fraud_1930"],
                "isStructuredClaim": False,
                "officialSources": [{"title": "National Cyber Crime Portal (1930)", "url": "https://cybercrime.gov.in"}],
                "suggestions": reg_tpl["suggestions"]
            }

        if matched_scholarship:
            sch = matched_scholarship
            return {
                "reply": (
                    f"**{sch['name']} ({sch['short_name']}):**\n"
                    f"• **Benefits:** {sch['benefits']}\n"
                    f"• **Eligibility:** {sch['eligibility']}\n"
                    f"• **Documents:** {sch['documents_required']}\n"
                    f"• **Official Website:** {sch['official_url']}\n\n"
                    f"{reg_tpl['apply']}"
                ),
                "isStructuredClaim": False,
                "officialSources": [
                    {"title": f"{sch['short_name']} Official Portal", "url": sch["official_url"]},
                    {"title": "National Scholarship Portal (NSP)", "url": "https://scholarships.gov.in"}
                ],
                "suggestions": reg_tpl["suggestions"]
            }

        if matched_scheme:
            s = matched_scheme
            return {
                "reply": (
                    f"**{s['name']} ({s['short_name']}):**\n"
                    f"• **Benefits:** {s['benefit_summary']}\n"
                    f"• **Eligibility:** {s['target_audience']}\n"
                    f"• **Official Fee:** {s.get('official_fee', '₹0 (Free)')}\n"
                    f"• **Official Website:** {s['official_url']}\n\n"
                    f"{reg_tpl['default']}"
                ),
                "isStructuredClaim": False,
                "officialSources": [
                    {"title": f"{s['short_name']} Official Website", "url": s["official_url"]},
                    {"title": "myScheme Official Portal", "url": "https://www.myscheme.gov.in"}
                ],
                "suggestions": reg_tpl["suggestions"]
            }

        apply_markers = ("apply", "scholarship", "আবেদন", "স্কলারশিপ", "விண்ணப்ப", "உதவித்தொகை", "దరఖాస్తు", "స్కాలర్‌షిప్", "अर्ज", "शिष्यवृत्ती", "અરજી", "શિષ્યવૃત્તિ", "ಅರ್ಜಿ", "ವಿದ್ಯಾರ್ಥಿವೇತನ", "ਅਰਜ਼ੀ", "ਵਜ਼ੀਫ਼ੇ")
        if any(m in lower for m in apply_markers):
            return {
                "reply": reg_tpl["apply"],
                "isStructuredClaim": False,
                "officialSources": [
                    {"title": "National Scholarship Portal (NSP)", "url": "https://scholarships.gov.in"},
                    {"title": "myScheme Official Portal", "url": "https://www.myscheme.gov.in"}
                ],
                "suggestions": reg_tpl["suggestions"]
            }

        if "unverified" in lower or "nonexistent" in lower or "fake_unknown" in lower:
            return {
                "reply": reg_tpl["unverified"],
                "isStructuredClaim": False,
                "officialSources": [{"title": "myScheme Official Portal", "url": "https://www.myscheme.gov.in"}],
                "suggestions": reg_tpl["suggestions"]
            }

        return {
            "reply": reg_tpl["default"],
            "isStructuredClaim": False,
            "officialSources": [
                {"title": "myScheme Official Portal", "url": "https://www.myscheme.gov.in"},
                {"title": "PIB Fact Check", "url": "https://factcheck.pib.gov.in"}
            ],
            "suggestions": reg_tpl["suggestions"]
        }

    # 1. Financial loss / Money lost emergency
    lost_money_terms = ("lost money", "money deducted", "scammed me", "paid fee", "paise kat", "paisa kat", "dhokha", "fraud happened", "पैसे कट", "धोखाधड़ी हो गई", "ठगी")
    if any(t in lower for t in lost_money_terms):
        if lang == "Hindi":
            reply = (
                "**तुरंत साइबर सुरक्षा सहायता (Golden Hour):**\n"
                "• **1930 पर कॉल करें:** वित्तीय साइबर धोखाधड़ी की रिपोर्ट करने के लिए तुरंत राष्ट्रीय हेल्पलाइन **1930** डायल करें।\n"
                "• **बैंक को सूचित करें:** अपने बैंक ऐप से तुरंत अपना UPI, डेबिट/क्रेडिट कार्ड या नेट बैंकिंग ब्लॉक करें।\n"
                "• **सबूत सुरक्षित रखें:** ट्रांजैक्शन ID (UTR नंबर), स्क्रीनशॉट और मैसेज डिलीट न करें।\n"
                "• **ऑनलाइन शिकायत करें:** आधिकारिक पोर्टल https://cybercrime.gov.in पर अपनी शिकायत दर्ज करें।"
            )
        elif lang == "Hinglish":
            reply = (
                "**Immediate Cyber Safety Steps (Golden Hour):**\n"
                "• **Dial 1930 Immediately:** Financial cyber fraud report karne ke liye turant **1930** helpline par call karein.\n"
                "• **Block UPI / Bank Card:** Apne bank app ya customer care se UPI ID aur card freeze karwayein.\n"
                "• **Save Proof:** Screenshot, scammer ka number, aur 12-digit UPI UTR number delete na karein.\n"
                "• **Official Complaint:** National Cyber Crime Reporting Portal https://cybercrime.gov.in par report file karein."
            )
        else:
            reply = (
                "**Immediate Action for Financial Cyber Fraud:**\n"
                "• **Call 1930 Right Away:** Dial the official National Cyber Crime Helpline **1930** immediately so banks can freeze the fraudulent transfer.\n"
                "• **Block Your Payment Methods:** Freeze your UPI ID, debit/credit card, or net banking through your official bank app.\n"
                "• **Preserve Evidence:** Keep all screenshots, transaction/UTR numbers, and sender phone numbers.\n"
                "• **File an Official Report:** Submit a complaint on the National Cyber Crime Reporting Portal at https://cybercrime.gov.in."
            )
        return {
            "reply": reply,
            "isStructuredClaim": False,
            "officialSources": [
                {"title": "National Cyber Crime Reporting Portal", "url": "https://cybercrime.gov.in"}
            ],
            "suggestions": [
                "How do UPI scams work?",
                "How do I identify fake government websites?"
            ]
        }

    # 2. Suspicious-Message Analysis (Strict 5-Part Format)
    if is_claim:
        verdict_code = analysis.get("verdict", "NEEDS_VERIFICATION")
        verdict_label = (
            "Potentially Fake" if verdict_code == "POTENTIALLY_FAKE"
            else ("Likely Genuine" if verdict_code == "LIKELY_GENUINE" else "Needs Verification")
        )

        why_points = [rf["label"] + ": " + rf["description"] for rf in red_flags[:3]]
        if not why_points:
            if matched_scheme and verdict_code == "LIKELY_GENUINE":
                why_points = [f"References verified official scheme ({matched_scheme['short_name']}) and official portal ({matched_scheme['official_domain']})."]
            else:
                why_points = ["I could not verify this information against official government releases. Always verify before trusting forwarded claims."]

        if verdict_code == "POTENTIALLY_FAKE":
            risk_text = "If you trust this message, scammers may steal your money via non-refundable UPI registration fees or harvest your Aadhaar, bank details, and OTPs for identity theft."
            todo_points = [
                "Do NOT click any link or pay any registration, courier, or processing fee.",
                "Never share your OTP, UPI PIN, Aadhaar number, or bank account password.",
                "Report this suspicious message on https://cybercrime.gov.in or call Helpline 1930."
            ]
        elif verdict_code == "LIKELY_GENUINE":
            risk_text = "Low risk detected based on available indicators, but never claim a forwarded message is 100% genuine without checking the official .gov.in portal directly."
            todo_points = [
                f"Visit the official portal ({analysis['advisory']['officialPortalUrl']}) directly in your browser.",
                "Remember that Government schemes never ask for fees via WhatsApp or personal UPI links."
            ]
        else:
            risk_text = "Unverified messages may lead to phishing websites or spread misinformation if shared without checking official sources."
            todo_points = [
                "Do not forward this message or enter personal details on unknown links.",
                "Cross-check the announcement on https://www.myscheme.gov.in or https://factcheck.pib.gov.in."
            ]

        sources = [
            {"title": "myScheme Official Portal", "url": "https://www.myscheme.gov.in"},
            {"title": "PIB Fact Check", "url": "https://factcheck.pib.gov.in"},
            {"title": "National Cyber Crime Portal (1930)", "url": "https://cybercrime.gov.in"}
        ]
        if matched_scheme and matched_scheme.get("official_url"):
            sources.insert(0, {
                "title": f"{matched_scheme.get('short_name') or matched_scheme.get('name')} Official Portal",
                "url": matched_scheme["official_url"]
            })

        why_formatted = "\n".join(f"• {w}" for w in why_points)
        todo_formatted = "\n".join(f"• {t}" for t in todo_points)
        src_formatted = "\n".join(f"• [{s['title']}]({s['url']})" for s in sources[:3])

        reply = (
            f"1. **Verdict:** {verdict_label} *(AI assessment, risk score: {analysis.get('riskScore', 50)}%)*\n\n"
            f"2. **Why:**\n{why_formatted}\n\n"
            f"3. **Risk:**\n• {risk_text}\n\n"
            f"4. **What to do:**\n{todo_formatted}\n\n"
            f"5. **Official Sources:**\n{src_formatted}"
        )

        return {
            "reply": reply,
            "isStructuredClaim": True,
            "officialSources": sources[:3],
            "suggestions": [
                "How do I identify fake government websites?",
                "How can I report a scam on 1930?"
            ]
        }

    # 3. General Question: How to apply for a government scheme or scholarship
    if any(k in lower for k in ("आवेदन कैसे", "apply kaise", "how can i apply", "how to apply", "form kaise")):
        if lang == "Hindi":
            reply = (
                "**सरकारी योजना या छात्रवृत्ति के लिए आवेदन कैसे करें (आसान तरीका):**\n"
                "• **कदम 1 (सही वेबसाइट चुनें):** सरकारी योजनाओं के लिए **https://www.myscheme.gov.in** और छात्रवृत्ति (Scholarship) के लिए **https://scholarships.gov.in** खोलें।\n"
                "• **कदम 2 (जरूरी शर्तें जांचें):** इस योजना का लाभ लेने के लिए आपको कुछ जरूरी शर्तें पूरी करनी होंगी (जैसे आयु, आय और राज्य की जानकारी)।\n"
                "• **कदम 3 (जरूरी कागजात तैयार रखें):** आधार कार्ड, बैंक पासबुक, आय प्रमाण पत्र (Income Certificate) और मार्कशीट।\n"
                "• **कदम 4 (मुफ्त फॉर्म भरें):** खुद ऑनलाइन फॉर्म भरें या नजदीकी **CSC (जन सेवा केंद्र)** पर जाएं। याद रखें: सरकारी फॉर्म के लिए WhatsApp लिंक पर कभी पैसा न दें।\n\n"
                "**आसान शब्दों में:** **DBT** का मतलब है कि योजना का पैसा बिना किसी बिचौलिए के सीधे आपके बैंक खाते में आता है।"
            )
            suggestions = ["नकली छात्रवृत्ति की पहचान कैसे करें?", "PM-KISAN योजना क्या है?"]
        elif lang == "Hinglish":
            reply = (
                "**Sarkari Yojana Ya Scholarship Ke Liye Apply Kaise Karein (Simple Steps):**\n"
                "• **Step 1 (Official Portal Kholein):** Scholarships ke liye **https://scholarships.gov.in** (NSP) aur baaki sarkari yojanaon ke liye **https://www.myscheme.gov.in** par jaayein.\n"
                "• **Step 2 (Zaroori Shartein Check Karein):** Is yojana ka fayda lene ke liye aapko kuch simple conditions poori karni hongi (jaise age, family income, ya class marks).\n"
                "• **Step 3 (Documents Ready Rakhein):** Aadhaar card, bank passbook, income certificate, aur school/college marksheet.\n"
                "• **Step 4 (100% Free Apply Karein):** Portal par free registration karein ya paas ke **CSC (Jan Seva Kendra)** ki madad lein. WhatsApp par aaye kisi bhi paid link par paisa mat bhejein.\n\n"
                "**Simple Meaning:** **DBT (Direct Benefit Transfer)** ka matlab hai sarkar paisa seedhe aapke bank account mein bhejti hai."
            )
            suggestions = ["Fake scholarship kaise pehchane?", "PM-KISAN yojana ke baare mein batao"]
        else:
            reply = (
                "**How to Apply for a Government Scheme or Scholarship (In Simple Steps):**\n"
                "• **Step 1 (Visit the Official Website):** Go to **https://scholarships.gov.in** for student scholarships or **https://www.myscheme.gov.in** for all government schemes.\n"
                "• **Step 2 (Check Simple Conditions):** Instead of worrying about complex rules, simply enter your age, state, and family income on the portal to see which schemes you qualify for.\n"
                "• **Step 3 (Keep Basic Documents Ready):** Aadhaar card, bank passbook linked with Aadhaar, family income certificate, and school/college marksheet (for students).\n"
                "• **Step 4 (Apply for Free):** Submit your form online for **₹0 (Free)** or visit your nearest **CSC (Common Service Centre / Jan Seva Kendra)**.\n\n"
                "**Simple Term Explained:** **DBT (Direct Benefit Transfer)** means the government sends the scheme money straight into your bank account without any middleman."
            )
            suggestions = ["How do I identify a fake scholarship?", "How do I identify fake government websites?"]

        return {
            "reply": reply,
            "isStructuredClaim": False,
            "officialSources": [
                {"title": "National Scholarship Portal (NSP)", "url": "https://scholarships.gov.in"},
                {"title": "myScheme Official Portal", "url": "https://www.myscheme.gov.in"}
            ],
            "suggestions": suggestions
        }

    # 4. General Cyber Safety & Scheme Questions
    if "scholarship" in lower or "छात्रवृत्ति" in lower:
        if lang == "Hindi":
            reply = (
                "**नकली छात्रवृत्ति (Fake Scholarship) की पहचान कैसे करें:**\n"
                "• **कोई शुल्क नहीं:** असली सरकारी छात्रवृत्ति के लिए कभी भी रजिस्ट्रेशन या प्रोसेसिंग फीस नहीं मांगी जाती।\n"
                "• **आधिकारिक वेबसाइट:** केवल **https://scholarships.gov.in** (National Scholarship Portal) जैसी `.gov.in` वेबसाइट पर ही भरोसा करें।\n"
                "• **चेतावनी के संकेत:** `.online` या `.xyz` वाले लिंक और 'आज रात अंतिम मौका' जैसे दबाव वाले मैसेज फर्जी होते हैं।"
            )
        elif lang == "Hinglish":
            reply = (
                "**Fake Scholarship Kaise Pehchane:**\n"
                "• **Zero Fee:** Asli government scholarships kabhi bhi registration ya processing fee nahi maangti.\n"
                "• **Official Website:** Sirf **https://scholarships.gov.in** (NSP) ya `.gov.in` domain par hi apply karein.\n"
                "• **Warning Signs:** Agar koi message UPI par ₹199–₹500 maange ya 5 WhatsApp groups mein share karne ko kahe, toh woh scam hai."
            )
        else:
            reply = (
                "**How to Identify a Fake Scholarship:**\n"
                "• **No Application Fees:** Genuine government scholarships never demand registration, processing, or courier fees via UPI.\n"
                "• **Check the Domain:** Official scholarships are hosted on `.gov.in` portals such as **https://scholarships.gov.in** (National Scholarship Portal).\n"
                "• **Watch for Red Flags:** Fake offers often use `.online` or `.xyz` links, promise instant cash without eligibility checks, or ask you to forward the message to WhatsApp groups."
            )
        return {
            "reply": reply,
            "isStructuredClaim": False,
            "officialSources": [
                {"title": "National Scholarship Portal (NSP)", "url": "https://scholarships.gov.in"},
                {"title": "myScheme Government Portal", "url": "https://www.myscheme.gov.in"}
            ],
            "suggestions": [
                "How can I verify a government scheme?",
                "How do I identify fake government websites?"
            ]
        }

    if "website" in lower or "domain" in lower or "link" in lower or "phishing" in lower or "वेबसाइट" in lower:
        reply = (
            "**How to Identify Fake Government Websites:**\n"
            "• **Check the Ending (.gov.in / .nic.in):** Authentic Indian government websites always end with `.gov.in` or `.nic.in` (for example, `pmkisan.gov.in`).\n"
            "• **Spot Subdomain Tricks:** A link like `pmkisan.gov.in.free-apply.online` is **FAKE** because the real domain is `free-apply.online`.\n"
            "• **Avoid Suspicious Extensions:** Scammers frequently use `.online`, `.xyz`, `.top`, `.site`, or `.apk` download links.\n"
            "• **Never Enter OTPs or PINs:** Do not enter your Aadhaar OTP, bank password, or UPI PIN on links received via SMS or WhatsApp."
        )
        return {
            "reply": reply,
            "isStructuredClaim": False,
            "officialSources": [
                {"title": "National Portal of India", "url": "https://www.india.gov.in"},
                {"title": "PIB Fact Check", "url": "https://factcheck.pib.gov.in"}
            ],
            "suggestions": [
                "How can I verify a government scheme?",
                "How do OTP and UPI scams work?"
            ]
        }

    if any(k in lower for k in ("otp", "upi", "job", "loan", "social media", "scam", "नौकरी", "लोन")):
        reply = (
            "**Cyber Safety Guide Against Common Online Scams:**\n"
            "• **OTP & UPI Scams:** Never share an OTP or enter your UPI PIN to *receive* money. Entering a UPI PIN only *sends* money from your account.\n"
            "• **Fake Job Offers:** Indian Railways, SSC, and government ministries never send WhatsApp appointment letters or ask for security deposits/training fees.\n"
            "• **Fake Loan Offers:** Genuine schemes like **PM Mudra Yojana** are processed through banks and never ask for upfront stamp duty or insurance fees on WhatsApp.\n"
            "• **Report Fraud:** If you suspect a scam or lose money, call **1930** or report at **https://cybercrime.gov.in**."
        )
        return {
            "reply": reply,
            "isStructuredClaim": False,
            "officialSources": [
                {"title": "National Cyber Crime Reporting Portal", "url": "https://cybercrime.gov.in"},
                {"title": "Staff Selection Commission (Jobs)", "url": "https://ssc.gov.in"},
                {"title": "PM Mudra Official Portal", "url": "https://www.mudra.org.in"}
            ],
            "suggestions": [
                "How do I identify a fake scholarship?",
                "How can I verify a government scheme?"
            ]
        }

    if matched_scholarship:
        sch = matched_scholarship
        terms = get_simple_term_explanations(f"{sch['benefits']} {sch['eligibility']} {sch['documents_required']} dbt", lang)
        terms_block = ("\n\n**आसान शब्दों में (Simple Meaning):**\n• " + "\n• ".join(terms)) if terms else ""

        if lang == "Hindi":
            reply = (
                f"**{sch['name']} ({sch['short_name']}): आसान शब्दों में जानकारी**\n"
                f"• **क्या लाभ मिलेगा:** {sch['benefits']}\n"
                f"• **इस योजना का लाभ लेने के लिए जरूरी शर्तें (पात्रता):** {sch['eligibility']}\n"
                f"• **जरूरी कागजात (Documents):** {sch['documents_required']}\n"
                f"• **आवेदन की अंतिम तिथि:** {sch['application_deadline']}\n"
                f"• **आवेदन कैसे करें:** आधिकारिक वेबसाइट **{sch['official_url']}** पर जाकर बिल्कुल मुफ्त (₹0) फॉर्म भरें।"
                f"{terms_block}"
            )
            suggestions = ["नकली छात्रवृत्ति की पहचान कैसे करें?", "सरकारी योजना के लिए आवेदन कैसे करें?"]
        elif lang == "Hinglish":
            reply = (
                f"**{sch['name']} ({sch['short_name']}): Simple Explanation**\n"
                f"• **Kya Fayda Milega (Benefits):** {sch['benefits']}\n"
                f"• **Is Yojana Ka Laabh Lene Ke Liye Zaroori Shartein (Eligibility):** {sch['eligibility']}\n"
                f"• **Zaroori Documents:** {sch['documents_required']}\n"
                f"• **Last Date:** {sch['application_deadline']}\n"
                f"• **Apply Kaise Karein:** Official website **{sch['official_url']}** par jaakar 100% FREE (₹0) apply karein."
                f"{terms_block}"
            )
            suggestions = ["Fake scholarship kaise pehchane?", "Sarkari yojana verify kaise karein?"]
        else:
            reply = (
                f"**{sch['name']} ({sch['short_name']}): Simple Guide**\n"
                f"• **What You Get (Benefits):** {sch['benefits']}\n"
                f"• **Who Can Apply (Simple Conditions):** To get this scholarship, you need to meet these simple conditions: {sch['eligibility']}\n"
                f"• **Documents Needed:** {sch['documents_required']}\n"
                f"• **Last Date to Apply:** {sch['application_deadline']}\n"
                f"• **How to Apply:** Apply online for **100% Free (₹0)** at **{sch['official_url']}**."
                f"{terms_block}"
            )
            suggestions = ["How do I identify a fake scholarship?", "How do I identify fake government websites?"]

        return {
            "reply": reply,
            "isStructuredClaim": False,
            "officialSources": [
                {"title": f"{sch['short_name']} Official Portal", "url": sch["official_url"]},
                {"title": "National Scholarship Portal (NSP)", "url": "https://scholarships.gov.in"}
            ],
            "suggestions": suggestions
        }

    if matched_scheme:
        s = matched_scheme
        terms = get_simple_term_explanations(f"{s['benefit_summary']} {s['target_audience']} {s.get('application_process','')} dbt csc", lang)
        terms_block = ("\n\n**आसान शब्दों में (Simple Meaning):**\n• " + "\n• ".join(terms)) if terms else ""

        if lang == "Hindi":
            reply = (
                f"**{s['name']} ({s['short_name']}): आसान शब्दों में जानकारी**\n"
                f"• **क्या लाभ मिलेगा:** {s['benefit_summary']}\n"
                f"• **इस योजना का लाभ लेने के लिए जरूरी शर्तें:** {s['target_audience']}\n"
                f"• **आवेदन कैसे करें:** {s.get('application_process', 'आधिकारिक सरकारी पोर्टल के माध्यम से ऑनलाइन आवेदन करें।')}\n"
                f"• **आवेदन फीस:** {s.get('official_fee', '₹0 (बिल्कुल मुफ्त)')}\n"
                f"• **सुरक्षा सलाह:** {s['verified_notice']}\n"
                f"• **आधिकारिक वेबसाइट:** {s['official_url']}"
                f"{terms_block}"
            )
            suggestions = ["फर्जी सरकारी वेबसाइट कैसे पहचानें?", "ऑनलाइन ठगी से कैसे बचें?"]
        elif lang == "Hinglish":
            reply = (
                f"**{s['name']} ({s['short_name']}): Simple Explanation**\n"
                f"• **Kya Fayda Milega:** {s['benefit_summary']}\n"
                f"• **Is Yojana Ka Laabh Lene Ke Liye Zaroori Shartein:** {s['target_audience']}\n"
                f"• **Apply Kaise Karein:** {s.get('application_process', 'Official portal par online apply karein.')}\n"
                f"• **Application Fee:** {s.get('official_fee', '₹0 (100% Free)')}\n"
                f"• **Safety Tip:** {s['verified_notice']}\n"
                f"• **Official Website:** {s['official_url']}"
                f"{terms_block}"
            )
            suggestions = ["Fake government website kaise pehchane?", "Scholarship ke liye apply kaise karu?"]
        else:
            reply = (
                f"**{s['name']} ({s['short_name']}): Simple Guide**\n"
                f"• **What You Get (Benefits):** {s['benefit_summary']}\n"
                f"• **Who Can Apply (Simple Conditions):** To get the benefits of this scheme, you need to meet these simple conditions: {s['target_audience']}\n"
                f"• **How to Apply:** {s.get('application_process', 'Apply online via the official portal.')}\n"
                f"• **Official Fee:** {s.get('official_fee', '₹0 (Completely Free)')}\n"
                f"• **Safety Notice:** {s['verified_notice']}\n"
                f"• **Official Website:** {s['official_url']}"
                f"{terms_block}"
            )
            suggestions = ["How do I identify fake government websites?", "How do online scams work?"]

        return {
            "reply": reply,
            "isStructuredClaim": False,
            "officialSources": [
                {"title": f"{s['short_name']} Official Website", "url": s["official_url"]},
                {"title": "myScheme Government Portal", "url": "https://www.myscheme.gov.in"}
            ],
            "suggestions": suggestions
        }

    # General question about how to apply for a government scheme or scholarship
    if any(k in lower for k in ("आवेदन कैसे", "apply kaise", "how can i apply", "how to apply", "form kaise")):
        if lang == "Hindi":
            reply = (
                "**सरकारी योजना या छात्रवृत्ति के लिए आवेदन कैसे करें (आसान तरीका):**\n"
                "• **कदम 1 (सही वेबसाइट चुनें):** सरकारी योजनाओं के लिए **https://www.myscheme.gov.in** और छात्रवृत्ति (Scholarship) के लिए **https://scholarships.gov.in** खोलें।\n"
                "• **कदम 2 (जरूरी शर्तें जांचें):** इस योजना का लाभ लेने के लिए आपको कुछ जरूरी शर्तें पूरी करनी होंगी (जैसे आयु, आय और राज्य की जानकारी)।\n"
                "• **कदम 3 (जरूरी कागजात तैयार रखें):** आधार कार्ड, बैंक पासबुक, आय प्रमाण पत्र (Income Certificate) और मार्कशीट।\n"
                "• **कदम 4 (मुफ्त फॉर्म भरें):** खुद ऑनलाइन फॉर्म भरें या नजदीकी **CSC (जन सेवा केंद्र)** पर जाएं। याद रखें: सरकारी फॉर्म के लिए WhatsApp लिंक पर कभी पैसा न दें।\n\n"
                "**आसान शब्दों में:** **DBT** का मतलब है कि योजना का पैसा बिना किसी बिचौलिए के सीधे आपके बैंक खाते में आता है।"
            )
            suggestions = ["नकली छात्रवृत्ति की पहचान कैसे करें?", "PM-KISAN योजना क्या है?"]
        elif lang == "Hinglish":
            reply = (
                "**Sarkari Yojana Ya Scholarship Ke Liye Apply Kaise Karein (Simple Steps):**\n"
                "• **Step 1 (Official Portal Kholein):** Scholarships ke liye **https://scholarships.gov.in** (NSP) aur baaki sarkari yojanaon ke liye **https://www.myscheme.gov.in** par jaayein.\n"
                "• **Step 2 (Zaroori Shartein Check Karein):** Is yojana ka fayda lene ke liye aapko kuch simple conditions poori karni hongi (jaise age, family income, ya class marks).\n"
                "• **Step 3 (Documents Ready Rakhein):** Aadhaar card, bank passbook, income certificate, aur school/college marksheet.\n"
                "• **Step 4 (100% Free Apply Karein):** Portal par free registration karein ya paas ke **CSC (Jan Seva Kendra)** ki madad lein. WhatsApp par aaye kisi bhi paid link par paisa mat bhejein.\n\n"
                "**Simple Meaning:** **DBT (Direct Benefit Transfer)** ka matlab hai sarkar paisa seedhe aapke bank account mein bhejti hai."
            )
            suggestions = ["Fake scholarship kaise pehchane?", "PM-KISAN yojana ke baare mein batao"]
        else:
            reply = (
                "**How to Apply for a Government Scheme or Scholarship (In Simple Steps):**\n"
                "• **Step 1 (Visit the Official Website):** Go to **https://scholarships.gov.in** for student scholarships or **https://www.myscheme.gov.in** for all government schemes.\n"
                "• **Step 2 (Check Simple Conditions):** Instead of worrying about complex rules, simply enter your age, state, and family income on the portal to see which schemes you qualify for.\n"
                "• **Step 3 (Keep Basic Documents Ready):** Aadhaar card, bank passbook linked with Aadhaar, family income certificate, and school/college marksheet (for students).\n"
                "• **Step 4 (Apply for Free):** Submit your form online for **₹0 (Free)** or visit your nearest **CSC (Common Service Centre / Jan Seva Kendra)**.\n\n"
                "**Simple Term Explained:** **DBT (Direct Benefit Transfer)** means the government sends the scheme money straight into your bank account without any middleman."
            )
            suggestions = ["How do I identify a fake scholarship?", "How do I identify fake government websites?"]

        return {
            "reply": reply,
            "isStructuredClaim": False,
            "officialSources": [
                {"title": "National Scholarship Portal (NSP)", "url": "https://scholarships.gov.in"},
                {"title": "myScheme Official Portal", "url": "https://www.myscheme.gov.in"}
            ],
            "suggestions": suggestions
        }

    # If the user asks about a specific unknown yojana/scheme not in the database, clearly state verification is unavailable
    if ("yojana" in lower or "scheme" in lower) and not any(k in lower for k in ("verify", "identify", "how", "list", "all", "what are")):
        return {
            "reply": (
                "**I could not verify this information.**\n"
                "• No verified record matching that specific scheme name was found in the InfoShield Government Database.\n"
                "• Please search directly on **https://www.myscheme.gov.in** or check **https://factcheck.pib.gov.in** before trusting or applying."
            ),
            "isStructuredClaim": False,
            "officialSources": [
                {"title": "myScheme Official Portal", "url": "https://www.myscheme.gov.in"},
                {"title": "PIB Fact Check", "url": "https://factcheck.pib.gov.in"}
            ],
            "suggestions": [
                "How can I verify a government scheme?",
                "How do I identify fake government websites?"
            ]
        }

    # Default helpful guide
    if lang == "Hindi":
        reply = (
            "**InfoShield Assistant: डिजिटल सुरक्षा मार्गदर्शिका**\n"
            "• **सरकारी योजना की जांच:** किसी भी योजना की सत्यता हमेशा **https://www.myscheme.gov.in** या **https://factcheck.pib.gov.in** पर जांचें।\n"
            "• **संदिग्ध मैसेज जांचें:** यदि आपको कोई संदिग्ध WhatsApp मैसेज या लिंक मिला है, तो उसे यहाँ पेस्ट करें, मैं उसकी जांच करके बताऊंगा कि वह सुरक्षित है या नहीं।\n"
            "• **साइबर हेल्पलाइन:** वित्तीय धोखाधड़ी होने पर तुरंत **1930** पर कॉल करें या **https://cybercrime.gov.in** पर रिपोर्ट करें।"
        )
    elif lang == "Hinglish":
        reply = (
            "**InfoShield Assistant: Digital Safety Guide**\n"
            "• **Verify Schemes:** Kisi bhi government scheme ko verify karne ke liye **https://www.myscheme.gov.in** ya **https://factcheck.pib.gov.in** check karein.\n"
            "• **Paste Suspicious Messages:** Koi bhi suspicious WhatsApp message, scholarship offer, ya link yahan paste karein, main bataunga ki woh safe hai ya scam.\n"
            "• **Cyber Helpline:** Online fraud hone par turant **1930** dial karein ya **https://cybercrime.gov.in** par report karein."
        )
    else:
        reply = (
            "**How to Verify a Government Scheme & Stay Safe Online:**\n"
            "• **Check Official Portals:** Always verify schemes on **https://www.myscheme.gov.in** and check viral claims on **https://factcheck.pib.gov.in**.\n"
            "• **Zero Upfront Fees:** Authentic government welfare schemes and scholarships never ask for registration or delivery fees via WhatsApp or UPI.\n"
            "• **Paste Any Suspicious Message Here:** Paste a suspicious forward, job offer, or link in this chat and I will break down the verdict, warning signs, risks, and next steps."
        )

    return {
        "reply": reply,
        "isStructuredClaim": False,
        "officialSources": [
            {"title": "myScheme Official Portal", "url": "https://www.myscheme.gov.in"},
            {"title": "PIB Fact Check", "url": "https://factcheck.pib.gov.in"},
            {"title": "National Cyber Crime Portal (1930)", "url": "https://cybercrime.gov.in"}
        ],
        "suggestions": [
            "How do I identify a fake scholarship?",
            "How do I identify fake government websites?",
            "How do online scams work?"
        ]
    }


@bot_bp.route("/assistant", methods=["POST"])
def infoshield_assistant():
    """
    InfoShield Assistant - Backend AI Digital Safety Guide endpoint.
    Keeps GROQ_API_KEY secure on the backend using environment variables.
    Payload: { "message": "...", "history": [{"role": "user"|"assistant", "content": "..."}] }
    """
    data = request.get_json(silent=True) or {}
    message = (data.get("message") or "").strip()
    history = data.get("history") or []
    preferred_lang = (data.get("preferred_language") or data.get("language") or "").strip()

    if not message:
        return jsonify({"success": False, "error": "Please enter a message."}), 400

    # 1. Search all 5 expanded database tables FIRST
    db_hits = search_all_databases_for_chat(message)
    analysis = AnalyzerService.analyze(message)
    user_lang = detect_user_language(message, preferred_lang)
    is_claim = is_suspicious_message_check(message, analysis)

    # 2. Gather verified ground-truth context from all 5 database tables
    ground_truth_lines = [
        "Verified Official Portals: myScheme (https://www.myscheme.gov.in), National Scholarship Portal (https://scholarships.gov.in), PM-KISAN (https://pmkisan.gov.in), Ayushman Bharat (https://beneficiary.nha.gov.in), PM Mudra (https://www.mudra.org.in), PM Surya Ghar (https://pmsuryaghar.gov.in), PIB Fact Check (https://factcheck.pib.gov.in), National Cyber Crime Reporting Portal (https://cybercrime.gov.in, Helpline 1930)."
    ]
    for s in db_hits["schemes"]:
        ground_truth_lines.append(
            f"[DB SCHEME] {s.get('name')} ({s.get('short_name')}) | Level: {s.get('scheme_level')} | Ministry: {s.get('ministry')} | Eligibility: {s.get('target_audience')} | Benefits: {s.get('benefit_summary')} | Process: {s.get('application_process')} | Official URL: {s.get('official_url')} | Last Verified: {s.get('last_verified_date')} | Notice: {s.get('verified_notice')}"
        )
    for sch in db_hits["scholarships"]:
        ground_truth_lines.append(
            f"[DB SCHOLARSHIP] {sch.get('name')} ({sch.get('short_name')}) | Dept: {sch.get('department')} | Eligibility: {sch.get('eligibility')} | Docs Required: {sch.get('documents_required')} | Deadline: {sch.get('application_deadline')} | Benefits: {sch.get('benefits')} | Official URL: {sch.get('official_url')}"
        )
    for sc in db_hits["scams"]:
        ground_truth_lines.append(
            f"[DB SCAM ALERT] {sc.get('title')} | Category: {sc.get('scam_type')} | Verdict: {sc.get('pib_verdict')} | Summary: {sc.get('pib_summary')} | Proof: {sc.get('debunk_proof')} | Source: {sc.get('ref_url')}"
        )
    for fm in db_hits["fraudMessages"]:
        ground_truth_lines.append(
            f"[DB FRAUD MESSAGE PATTERN] Category: {fm.get('scam_category')} | Warning Signs: {fm.get('warning_signs_json')} | Explanation: {fm.get('explanation')} | Action: {fm.get('recommended_action')}"
        )
    for vw in db_hits["websites"]:
        ground_truth_lines.append(
            f"[DB VERIFIED WEBSITE] {vw.get('portal_name')} ({vw.get('domain')}) | URL: {vw.get('website_url')} | Dept: {vw.get('department')} | Purpose: {vw.get('purpose')} | Verified Date: {vw.get('verification_date')}"
        )
    if analysis.get("redFlags"):
        flags_str = "; ".join(f"{rf['label']}: {rf['description']}" for rf in analysis["redFlags"])
        ground_truth_lines.append(
            f"Heuristic Scanner Findings: Verdict={analysis['verdict']}, RiskScore={analysis['riskScore']}%, RedFlags=[{flags_str}]"
        )

    # 3. Call Groq AI securely from Backend if GROQ_API_KEY is configured
    groq_api_key = current_app.config.get("GROQ_API_KEY", "").strip()
    groq_endpoint = current_app.config.get("GROQ_ENDPOINT", "https://api.groq.com/openai/v1/chat/completions")
    groq_model = current_app.config.get("GROQ_MODEL", "llama-3.3-70b-versatile")

    if groq_api_key:
        system_prompt = f"""You are "InfoShield Assistant" (Tagline: "Your Digital Safety Guide"), a friendly multilingual digital safety assistant on the InfoShield website.
Your purpose is to help ordinary Indian citizens understand government schemes, scholarships, suspicious messages, online scams, and digital safety.

MULTILINGUAL COMMUNICATION RULE (10 INDIAN LANGUAGES):
- You support 10 languages: English, Hindi (हिन्दी), Hinglish (Hindi in English letters), Bengali (বাংলা), Tamil (தமிழ்), Telugu (తెలుగు), Marathi (मराठी), Gujarati (ગુજરાતી), Kannada (ಕನ್ನಡ), and Punjabi (ਪੰਜਾਬੀ).
- Respond naturally in the user's selected or detected language for this turn: {user_lang}.
- Do NOT give awkward word-for-word translations; write natural, warm, everyday sentences that a native speaker of {user_lang} easily understands.
- Understand common regional expressions and mixed-language messages.

SIMPLE EXPLANATION MODE (CRITICAL):
- Explain complicated government-related information (schemes, scholarship eligibility, application procedures, required documents, government terminology, cyber fraud, suspicious messages) in VERY EASY, EVERYDAY LANGUAGE.
- Avoid complicated bureaucratic or technical words.
- For example, instead of saying "Beneficiaries must satisfy the prescribed eligibility criteria", say:
  • In Hindi: "इस योजना का लाभ लेने के लिए आपको कुछ जरूरी शर्तें पूरी करनी होंगी।"
  • In Hinglish: "Is yojana ka laabh lene ke liye aapko kuch zaroori shartein poori karni hongi."
  • In English: "To get the benefits of this scheme, you need to meet a few simple conditions."
- If a technical or government term (such as DBT, e-KYC, CSC, Domicile, Collateral-free, Phishing, OTP, UTR) is necessary, explain its meaning immediately in simple words.
- Do not give lengthy or complicated answers. Use bullet points wherever possible.

RESPONSE FORMAT RULE FOR SUSPICIOUS MESSAGES:
If the user pastes a suspicious message, claim, offer, or link to verify (is_suspicious_claim={is_claim}), your `reply` MUST follow this exact 5-part structure:
1. **Verdict:** Likely Genuine / Potentially Fake / Needs Verification.
2. **Why:** Explain the warning signs in simple language (bullet points).
3. **Risk:** Explain what could happen if the user trusts the message.
4. **What to do:** Give safe and practical next steps (bullet points).
5. **Official Sources:** Provide relevant verified links.

For general questions (e.g., how to identify a fake scholarship, verify a scheme, OTP/UPI scams, fake job/loan offers, phishing links), give a concise, friendly bulleted answer with official source links.

SAFETY & ACCURACY RULES (CRITICAL):
- Never invent government schemes, official websites, or verification results.
- Never claim that a message is 100% genuine without sufficient evidence.
- If information about a specific unknown scheme is unavailable in the verified context below, clearly say "I could not verify this information."
- Never ask users to share OTPs, passwords, UPI PINs, Aadhaar numbers, or bank details.
- Do not ask users to click suspicious links.
- Do not pretend to be a government official.
- Clearly distinguish between verified facts and AI-generated assessments.
- If someone reports losing money through online fraud, guide them immediately to the official National Cyber Crime Reporting Portal: https://cybercrime.gov.in or the 1930 helpline for financial cyber fraud reporting.

VERIFIED GROUND-TRUTH CONTEXT:
{chr(10).join(ground_truth_lines)}

Respond ONLY with a valid JSON object matching this exact schema:
{{
  "reply": "<Your formatted markdown response following the rules above>",
  "officialSources": [
    {{"title": "<Official Portal Name>", "url": "<https://...gov.in or .nic.in>"}}
  ],
  "suggestions": [
    "<Short follow-up question 1 in {user_lang}>",
    "<Short follow-up question 2 in {user_lang}>"
  ]
}}"""

        api_messages = [{"role": "system", "content": system_prompt}]
        for h in history[-8:]:
            if isinstance(h, dict) and h.get("role") in ("user", "assistant") and h.get("content"):
                api_messages.append({"role": h["role"], "content": str(h["content"])[:1500]})
        api_messages.append({"role": "user", "content": message})

        payload = json.dumps({
            "model": groq_model,
            "messages": api_messages,
            "response_format": {"type": "json_object"},
            "temperature": 0.2
        }).encode("utf-8")

        req = urllib.request.Request(
            groq_endpoint,
            data=payload,
            headers={
                "Authorization": f"Bearer {groq_api_key}",
                "Content-Type": "application/json",
                "User-Agent": "InfoShield-Civic-Platform/1.0"
            },
            method="POST"
        )

        try:
            with urllib.request.urlopen(req, timeout=12) as resp:
                resp_body = resp.read().decode("utf-8")
                resp_data = json.loads(resp_body)
                ai_content = resp_data["choices"][0]["message"]["content"]
                parsed = json.loads(ai_content)

                return jsonify({
                    "success": True,
                    "data": {
                        "reply": parsed.get("reply") or "I could not verify this information.",
                        "isStructuredClaim": is_claim,
                        "officialSources": parsed.get("officialSources") or [
                            {"title": "myScheme Official Portal", "url": "https://www.myscheme.gov.in"}
                        ],
                        "suggestions": (parsed.get("suggestions") or [])[:3],
                        "languageDetected": user_lang
                    }
                }), 200
        except Exception as e:
            logger.warning(f"Groq backend assistant fallback triggered: {e}")

    # 4. Safe deterministic fallback if Groq API is offline/unreachable
    fallback_data = build_local_assistant_response(message, user_lang, analysis, is_claim, db_hits)
    fallback_data["languageDetected"] = user_lang
    return jsonify({
        "success": True,
        "data": fallback_data
    }), 200


@bot_bp.route("/chat", methods=["POST"])
def bot_chat():
    """
    Simulate automated WhatsApp verification response.
    Payload: { "message": "PM Kisan bonus claim..." }
    """
    data = request.get_json(silent=True) or {}
    message = (data.get("message") or "").strip()

    if not message:
        return jsonify({
            "success": False,
            "error": "Message is required."
        }), 400

    # Run verification analysis
    analysis = AnalyzerService.analyze(message)

    # Log to scans table
    Scan.log(
        raw_input=message,
        verdict=analysis["verdict"],
        verdict_title=analysis["verdictTitle"],
        risk_score=analysis["riskScore"],
        category_detected=analysis["categoryDetected"],
        primary_trigger=analysis["primaryTrigger"],
        red_flags=analysis["redFlags"],
        matched_scheme_id=analysis["matchedScheme"]["id"] if analysis["matchedScheme"] else None,
        input_type="whatsapp_bot",
        ip_address=request.remote_addr
    )

    is_fake = analysis["verdict"] == "POTENTIALLY_FAKE"
    is_genuine = analysis["verdict"] == "LIKELY_GENUINE"
    
    status_icon = "" if is_fake else ("" if is_genuine else "")
    status_label = "FAKE SCHEME / SCAM ALERT" if is_fake else ("VERIFIED OFFICIAL SCHEME" if is_genuine else "UNVERIFIED NOTICE")

    # Formatted WhatsApp reply message
    bot_reply = f"""{status_icon} *{status_label}*
━━━━━━━━━━━━━━━━━━━━
*Verdict:* {analysis['verdictTitle']}
*Calculated Fraud Risk:* {analysis['riskScore']}%

*Key Finding:*
{analysis['primaryTrigger']}

*Official Portal:*
{analysis['advisory']['officialPortalUrl']}

Cyber Crime Helpline: 1930 | cybercrime.gov.in
━━━━━━━━━━━━━━━━━━━━
Verified by InfoShield AI Citizen Defense"""

    return jsonify({
        "success": True,
        "reply": bot_reply,
        "analysis": analysis
    }), 200
