/**
 * InfoShield - Groq LPU Cloud AI Inference Service
 * Connects to ultra-low latency Groq API (Qwen 3.8 / Llama on Groq LPU)
 */

class GroqService {
  constructor(apiKey) {
    this.storageKey = "infoshield_groq_api_key";
    // API key is kept secure on the backend via environment variables (.env)
    this.defaultKey = "";
    this.apiKey = apiKey || localStorage.getItem(this.storageKey) || this.defaultKey;
    this.model = "llama-3.3-70b-versatile";
    this.endpoint = "https://api.groq.com/openai/v1/chat/completions";
    this.isEnabled = true;
  }

  setApiKey(key) {
    if (key && key.trim()) {
      this.apiKey = key.trim();
      localStorage.setItem(this.storageKey, this.apiKey);
    }
  }

  getApiKey() {
    return this.apiKey;
  }

  getMaskedKey() {
    if (!this.apiKey || this.apiKey.length < 10) return "Not Configured";
    return this.apiKey.substring(0, 7) + "..." + this.apiKey.substring(this.apiKey.length - 4);
  }

  /**
   * Run cloud inference using Groq's high-speed LPU
   * @param {string} text - Message or extracted OCR text
   * @param {string} optionalUrl - Domain or link
   * @param {InfoShieldAnalyzer} localAnalyzer - Local analyzer for official ground truth cross-reference
   */
  async analyze(text, optionalUrl = "", localAnalyzer = null) {
    const rawContent = (text || "").trim();
    const content = rawContent.toLowerCase();

    // 1. Run local entity extraction and ground truth cross-referencing
    let entities = { schemes: [], amounts: [], phones: [], domains: [], urgencyKeywords: [], feeTerms: [] };
    let verificationMatch = { matchedScheme: null, matchedPibScam: null };
    
    if (localAnalyzer) {
      entities = localAnalyzer.extractEntities(rawContent, optionalUrl);
      verificationMatch = localAnalyzer.crossReferenceOfficialData(content, entities);
    }

    // 2. Build Groq AI Prompt
    const systemPrompt = `You are InfoShield AI, a premier Indian civic-tech cyber intelligence system. 
Your mission is to protect Indian citizens from fake government schemes, fraudulent WhatsApp forwards, phishing traps, and monetary scams.
Analyze the provided claim thoroughly.

Respond ONLY with a valid, clean JSON object matching this exact schema:
{
  "verdict": "POTENTIALLY_FAKE" | "LIKELY_GENUINE" | "NEEDS_VERIFICATION",
  "riskScore": <integer between 0 and 100>,
  "verdictTitle": "<Concise punchy verdict title, e.g., 'High Scam Risk: Advance Fee Phishing Trap'>",
  "categoryDetected": "<e.g., 'Healthcare', 'MSME Loans', 'Student Tech', 'Agriculture & Welfare', 'Utilities', 'Jobs'>",
  "primaryTrigger": "<A crystal-clear 1-2 sentence explanation of why this verdict was issued>",
  "redFlags": [
    {
      "severity": "CRITICAL" | "HIGH" | "MEDIUM",
      "label": "<Short red flag title>",
      "description": "<Why this is dangerous or deceptive>"
    }
  ],
  "greenFlags": [
    {
      "label": "<Trust signal title>",
      "description": "<Why this aspect indicates legitimacy>"
    }
  ],
  "immediateAction": "<Direct actionable guidance for the citizen>"
}

Rules:
1. Central Government welfare schemes (PM-KISAN, Ayushman Bharat, PMAY, Mudra) NEVER demand upfront registration/stamp fees via WhatsApp or UPI. Demanding payment is an immediate 90%+ risk.
2. Official portals end with '.gov.in' or '.nic.in'. Unofficial domains (.online, .xyz, .top, .site) are severe red flags.
3. Be objective, realistic, and prioritize citizen safety.`;

    const userPrompt = `Analyze this message/claim received by an Indian citizen:
"""
${rawContent}
"""
${optionalUrl ? `Associated URL: ${optionalUrl}` : ""}`;

    // 3. Call Groq API
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 12000); // 12-second safety timeout

    try {
      const response = await fetch(this.endpoint, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${this.apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: this.model,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt }
          ],
          response_format: { type: "json_object" },
          temperature: 0.2
        }),
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Groq API responded with status ${response.status}: ${errorText}`);
      }

      const data = await response.json();
      const rawAiText = data.choices[0].message.content;
      const aiResult = JSON.parse(rawAiText);

      // Map to UI-ready format
      const verdict = aiResult.verdict || (aiResult.riskScore > 60 ? "POTENTIALLY_FAKE" : aiResult.riskScore < 25 ? "LIKELY_GENUINE" : "NEEDS_VERIFICATION");
      const verdictClass = verdict === "LIKELY_GENUINE" ? "status-green" : verdict === "POTENTIALLY_FAKE" ? "status-red" : "status-amber";

      // Build explainability reasons
      const explainabilityReasons = [];
      if (aiResult.redFlags && Array.isArray(aiResult.redFlags)) {
        aiResult.redFlags.forEach(f => explainabilityReasons.push(`${f.label}: ${f.description}`));
      }
      if (aiResult.greenFlags && Array.isArray(aiResult.greenFlags)) {
        aiResult.greenFlags.forEach(f => explainabilityReasons.push(`${f.label}: ${f.description}`));
      }

      // Generate local safety advisory fallback/enhancement
      let advisory = null;
      if (localAnalyzer) {
        advisory = localAnalyzer.generateSafetyAdvisory({ verdict }, verificationMatch);
      }

      return {
        timestamp: new Date().toISOString(),
        rawInput: rawContent,
        entities,
        redFlags: aiResult.redFlags || [],
        greenFlags: aiResult.greenFlags || [],
        matchedScheme: verificationMatch.matchedScheme,
        matchedPibScam: verificationMatch.matchedPibScam,
        riskScore: Math.min(100, Math.max(0, parseInt(aiResult.riskScore, 10) || 50)),
        verdict,
        verdictTitle: aiResult.verdictTitle || (verdict === "POTENTIALLY_FAKE" ? "High Scam Risk Detected" : "Verified Authentic Claim"),
        verdictClass,
        categoryDetected: aiResult.categoryDetected || "Public Welfare",
        primaryTrigger: aiResult.primaryTrigger || "Analysis completed via Groq Cloud AI Inference.",
        officialStatusText: verificationMatch.matchedPibScam ? "PIB Fact Check Debunk Record Found" : verificationMatch.matchedScheme ? "Official Government Scheme Matched" : "No Direct Ground-Truth DB Match",
        immediateAction: aiResult.immediateAction || "Verify through official .gov.in portals.",
        advisory,
        explainabilityReasons,
        isGroqPowered: true,
        modelName: "Llama 3.3 (70B) on Groq LPU"
      };

    } catch (err) {
      console.warn("Groq inference error, falling back to local engine:", err);
      // Fallback gracefully to local engine
      if (localAnalyzer) {
        const fallback = localAnalyzer.analyze(text, optionalUrl);
        fallback.fallbackReason = `Groq Cloud AI unreachable (${err.message}). Evaluated via Local Deterministic Engine.`;
        return fallback;
      }
      throw err;
    }
  }

  /**
   * InfoShield Assistant - Your Digital Safety Guide
   * Calls the secure backend `/api/bot/assistant` route (where GROQ_API_KEY is stored in environment variables)
   * and falls back gracefully to deterministic local safety analysis if offline.
   */
  async chatAgent(userMessage, history = [], contextInfo = {}, localAnalyzer = null) {
    const cleanMsg = (userMessage || "").trim();
    if (!cleanMsg) return null;

    // 1. Prefer secure backend AI route (/api/bot/assistant) so API keys are never exposed in frontend JS
    const prefLang = contextInfo.chatLang || "";
    if (typeof window !== "undefined" && window.apiClient && typeof window.apiClient.assistantChat === "function") {
      try {
        const res = await window.apiClient.assistantChat(cleanMsg, history, prefLang);
        if (res && res.success && res.data) {
          const d = res.data;
          const links = (d.officialSources || []).map(s => ({
            title: s.title || "Official Source",
            url: s.url,
            domain: (s.url || "").replace(/^https?:\/\/(www\.)?/, "").split("/")[0] || "gov.in"
          }));
          return {
            reply: d.reply,
            whySuspicious: [],
            officialLinks: links,
            quickFollowUps: d.suggestions || [],
            languageDetected: d.languageDetected || prefLang || "English",
            isGroq: true
          };
        }
      } catch (backendErr) {
        console.warn("Backend /api/bot/assistant unreachable, using local safety engine:", backendErr.message);
      }
    }

    // 2. Local offline fallback (English, Hindi, Hinglish auto-detection)
    const hasDevanagari = /[\u0900-\u097F]/.test(cleanMsg);
    const lowerMsg = cleanMsg.toLowerCase();
    const isHinglishQuery = /\b(kya|kaise|yojana|paisa|paise|sarkari|chahiye|batao|asli|nakli|farzi|milega|hai|hain|mein|karu|kare|karein)\b/i.test(cleanMsg);
    const preferredLang = hasDevanagari ? "hi" : (isHinglishQuery ? "hinglish" : "en");

    let localScan = null;
    let matchedSchemesList = [];
    let matchedPibList = [];

    if (localAnalyzer) {
      localScan = localAnalyzer.analyze(cleanMsg);
    }

    if (typeof OFFICIAL_SCHEMES_DB !== "undefined" && Array.isArray(OFFICIAL_SCHEMES_DB)) {
      matchedSchemesList = OFFICIAL_SCHEMES_DB.filter(s => {
        if (lowerMsg.includes((s.shortName || "").toLowerCase()) || lowerMsg.includes((s.id || "").toLowerCase())) return true;
        return Array.isArray(s.keywords) && s.keywords.some(k => lowerMsg.includes(k.toLowerCase()));
      }).slice(0, 3);
    }

    if (typeof PIB_FACT_CHECKS !== "undefined" && Array.isArray(PIB_FACT_CHECKS)) {
      matchedPibList = PIB_FACT_CHECKS.filter(p => {
        return Array.isArray(p.keywords) && p.keywords.some(k => lowerMsg.includes(k.toLowerCase()));
      }).slice(0, 2);
    }

    const generalQStarters = ["how do i", "how can i", "how to", "what is", "what are", "tell me about", "explain", "kya hota hai", "kaise pehchane"];
    const hasRedFlags = localScan && localScan.redFlags && localScan.redFlags.length > 0;
    const hasDomains = localScan && localScan.entities && localScan.entities.domains && localScan.entities.domains.length > 0;
    const isClaimLike = hasRedFlags || hasDomains || (!generalQStarters.some(q => lowerMsg.startsWith(q)) && cleanMsg.length > 65);

    return this.localAgentFallback(cleanMsg, contextInfo, localAnalyzer, preferredLang, matchedSchemesList, matchedPibList, localScan, isClaimLike);
  }

  /**
   * Local Digital Safety Assistant fallback (English, Hindi & Hinglish)
   * Follows the strict 5-part structure for suspicious messages.
   */
  localAgentFallback(userMessage, contextInfo = {}, localAnalyzer = null, preferredLang = "en", matchedSchemes = [], matchedPibs = [], localScan = null, isClaimLike = false) {
    const lower = userMessage.toLowerCase();
    const isHi = preferredLang === "hi";
    const isHinglish = preferredLang === "hinglish";

    // 1. Emergency / Lost money / Online financial fraud -> 1930 & cybercrime.gov.in
    if (lower.includes("lost money") || lower.includes("paid") || lower.includes("scammed") || lower.includes("1930") || lower.includes("fraud") || lower.includes("धोखाधड़ी") || lower.includes("पैसे") || lower.includes("paise kat")) {
      const reply = isHi
        ? `**वित्तीय साइबर धोखाधड़ी सहायता:**\n• तुरंत राष्ट्रीय साइबर हेल्पलाइन **1930** पर कॉल करें।\n• अपने बैंक से UPI ID या डेबिट/क्रेडिट कार्ड तुरंत ब्लॉक करवाएं।\n• ट्रांजैक्शन ID (UTR), स्क्रीनशॉट और मैसेज सुरक्षित रखें।\n• आधिकारिक पोर्टल **https://cybercrime.gov.in** पर शिकायत दर्ज करें।`
        : isHinglish
          ? `**Financial Cyber Fraud Help:**\n• Turant National Cyber Crime Helpline **1930** par call karein.\n• Apne bank se UPI ID ya card block karwayein.\n• Screenshot aur UPI UTR number संभाल kar rakhein.\n• Official portal **https://cybercrime.gov.in** par complaint file karein.`
          : `**Immediate Steps if You Lost Money to Online Fraud:**\n• Call the National Cyber Crime Helpline **1930** immediately to freeze the fraudulent transfer.\n• Block your UPI ID, bank account, or card via your official bank app.\n• Save all screenshots, sender numbers, and your 12-digit UPI UTR transaction ID.\n• Report the incident at the official portal: **https://cybercrime.gov.in**.`;
      return {
        reply,
        whySuspicious: [],
        officialLinks: [
          { title: "National Cyber Crime Reporting Portal", url: "https://cybercrime.gov.in", domain: "cybercrime.gov.in" }
        ],
        quickFollowUps: [
          "How do I identify a fake scholarship?",
          "How do I identify fake government websites?"
        ],
        isGroq: false
      };
    }

    // 2. Suspicious Message Analysis -> Mandatory 5-Part Format
    if (isClaimLike) {
      const scan = localScan || (localAnalyzer ? localAnalyzer.analyze(userMessage) : null);
      const vCode = scan ? scan.verdict : "NEEDS_VERIFICATION";
      const verdictText = vCode === "POTENTIALLY_FAKE" ? "Potentially Fake" : (vCode === "LIKELY_GENUINE" ? "Likely Genuine" : "Needs Verification");

      const whyList = (scan && scan.redFlags && scan.redFlags.length > 0)
        ? scan.redFlags.slice(0, 3).map(rf => `• ${rf.label}: ${rf.description}`).join("\n")
        : (matchedSchemes.length > 0
            ? `• References official scheme (${matchedSchemes[0].shortName}), though forwarded messages should always be verified on the official portal.`
            : `• I could not verify this information against official government releases.`);

      const riskText = vCode === "POTENTIALLY_FAKE"
        ? "• Scammers may steal your money through fake registration/courier fees or harvest your Aadhaar, bank details, and OTPs."
        : "• Trusting unverified forwards without checking official .gov.in portals can expose you to misinformation or phishing links.";

      const todoText = vCode === "POTENTIALLY_FAKE"
        ? "• Do NOT click any link or pay any fee.\n• Never share your OTP, UPI PIN, password, or Aadhaar number.\n• Report the scam at https://cybercrime.gov.in or call Helpline 1930."
        : "• Verify the announcement directly on the official .gov.in portal.\n• Never pay money or share OTPs through WhatsApp links.";

      const sources = [
        { title: "myScheme Official Portal", url: "https://www.myscheme.gov.in", domain: "myscheme.gov.in" },
        { title: "PIB Fact Check", url: "https://factcheck.pib.gov.in", domain: "factcheck.pib.gov.in" }
      ];
      if (matchedSchemes.length > 0 && matchedSchemes[0].officialUrl) {
        sources.unshift({
          title: `${matchedSchemes[0].shortName} Official Portal`,
          url: matchedSchemes[0].officialUrl,
          domain: matchedSchemes[0].officialDomain || "gov.in"
        });
      }

      const srcLines = sources.slice(0, 2).map(s => `• ${s.title}: ${s.url}`).join("\n");

      const reply =
        `1. **Verdict:** ${verdictText} *(AI Assessment)*\n\n` +
        `2. **Why:**\n${whyList}\n\n` +
        `3. **Risk:**\n${riskText}\n\n` +
        `4. **What to do:**\n${todoText}\n\n` +
        `5. **Official Sources:**\n${srcLines}`;

      return {
        reply,
        whySuspicious: [],
        officialLinks: sources.slice(0, 2),
        quickFollowUps: [
          "How do I identify fake government websites?",
          "How can I verify a government scheme?"
        ],
        isGroq: false
      };
    }

    // 3. General Question: Fake Scholarships
    if (lower.includes("scholarship") || lower.includes("छात्रवृत्ति")) {
      const reply = isHi
        ? `**नकली छात्रवृत्ति (Fake Scholarship) की पहचान कैसे करें:**\n• **कोई शुल्क नहीं:** असली सरकारी छात्रवृत्ति के लिए कभी भी रजिस्ट्रेशन या प्रोसेसिंग शुल्क नहीं लगता।\n• **आधिकारिक वेबसाइट:** केवल **https://scholarships.gov.in** (NSP) या \`.gov.in\` वेबसाइट पर ही आवेदन करें।\n• **चेतावनी संकेत:** UPI से पैसे मांगने वाले या 5 WhatsApp ग्रुप में शेयर करने वाले मैसेज फर्जी होते हैं।`
        : isHinglish
          ? `**Fake Scholarship Kaise Pehchane:**\n• **Zero Fee:** Asli government scholarships kabhi bhi registration ya courier fee nahi maangti.\n• **Official Portal:** Sirf **https://scholarships.gov.in** (NSP) par hi bharosa karein.\n• **Warning Signs:** \`.online\` / \`.xyz\` links aur instant cash ka vaada karne wale messages scam hote hain.`
          : `**How to Identify a Fake Scholarship:**\n• **No Registration Fees:** Authentic government scholarships are 100% free to apply. Never pay processing or verification fees.\n• **Check the Official Domain:** Genuine central scholarships are listed on **https://scholarships.gov.in** (National Scholarship Portal).\n• **Watch for Warning Signs:** Avoid `.online` or `.xyz` links, urgent "expires tonight" threats, or requests to share in WhatsApp groups.`;
      return {
        reply,
        whySuspicious: [],
        officialLinks: [
          { title: "National Scholarship Portal (NSP)", url: "https://scholarships.gov.in", domain: "scholarships.gov.in" }
        ],
        quickFollowUps: [
          "How can I verify a government scheme?",
          "How do I identify fake government websites?"
        ],
        isGroq: false
      };
    }

    // 4. General Question: Fake Government Websites
    if (lower.includes("website") || lower.includes("domain") || lower.includes("phishing") || lower.includes("वेबसाइट")) {
      return {
        reply: `**How to Identify Fake Government Websites:**\n• **Look for .gov.in or .nic.in:** Official Indian government websites end strictly with \`.gov.in\` or \`.nic.in\`.\n• **Beware of Fake Endings:** Websites ending in \`.online\`, \`.xyz\`, \`.top\`, \`.site\`, or \`.org\` pretending to offer PM schemes are fraudulent.\n• **Never Share Sensitive Data:** Never enter your OTP, UPI PIN, Aadhaar number, or bank password on unverified links.`,
        whySuspicious: [],
        officialLinks: [
          { title: "myScheme Official Portal", url: "https://www.myscheme.gov.in", domain: "myscheme.gov.in" },
          { title: "National Portal of India", url: "https://www.india.gov.in", domain: "india.gov.in" }
        ],
        quickFollowUps: [
          "How do online scams work?",
          "How do I identify a fake scholarship?"
        ],
        isGroq: false
      };
    }

    // 5. General Question: Matched Government Scheme
    if (matchedSchemes.length > 0) {
      const s = matchedSchemes[0];
      return {
        reply: `**${s.name} (${s.shortName}): Verified Scheme Info**\n• **Benefit:** ${s.benefitSummary}\n• **Eligibility:** ${s.targetAudience}\n• **Application Fee:** ${s.officialFee}\n• **Safety Note:** ${s.verifiedNotice}`,
        whySuspicious: [],
        officialLinks: [
          { title: `${s.shortName} Official Portal`, url: s.officialUrl, domain: s.officialDomain }
        ],
        quickFollowUps: [
          "How can I verify a government scheme?",
          "How do I identify fake government websites?"
        ],
        isGroq: false
      };
    }

    // 6. Default General Digital Safety Guidance
    const defaultReply = isHi
      ? `**सरकारी योजना की जांच और ऑनलाइन सुरक्षा कैसे करें:**\n• किसी भी सरकारी योजना की जांच हमेशा **https://www.myscheme.gov.in** या **https://factcheck.pib.gov.in** पर करें।\n• कभी भी किसी अनजान व्यक्ति के साथ अपना **OTP, UPI PIN, पासवर्ड या आधार नंबर** साझा न करें।\n• यदि आपको कोई संदिग्ध मैसेज मिला है, तो उसे यहाँ पेस्ट करें, मैं उसकी जांच करके बताऊंगा।`
      : isHinglish
        ? `**Government Scheme Verify Aur Online Safe Kaise Rahein:**\n• Har government scheme ko **https://www.myscheme.gov.in** ya **https://factcheck.pib.gov.in** par check karein.\n• Kisi ke saath bhi **OTP, UPI PIN, password ya bank details** share na karein.\n• Koi suspicious message mila hai toh yahan paste karein, main uska full analysis dunga.`
        : `**How to Verify a Government Scheme & Stay Safe Online:**\n• **Check Official Portals:** Always verify schemes on **https://www.myscheme.gov.in** and fact-check viral forwards on **https://factcheck.pib.gov.in**.\n• **Protect Your Credentials:** Never share OTPs, UPI PINs, Aadhaar numbers, or bank passwords, and remember government schemes never demand fees via WhatsApp.\n• **Paste Any Suspicious Message:** Paste a message or link here and I will explain the Verdict, Why, Risk, What to do, and Official Sources.`;

    return {
      reply: defaultReply,
      whySuspicious: [],
      officialLinks: [
        { title: "myScheme Official Portal", url: "https://www.myscheme.gov.in", domain: "myscheme.gov.in" },
        { title: "PIB Fact Check", url: "https://factcheck.pib.gov.in", domain: "factcheck.pib.gov.in" }
      ],
      quickFollowUps: [
        "How do I identify a fake scholarship?",
        "How do I identify fake government websites?",
        "How do online scams work?"
      ],
      isGroq: false
    };
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { GroqService };
}
