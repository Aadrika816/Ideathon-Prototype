/**
 * InfoShield - Main Application Logic & UI Controller
 */

document.addEventListener("DOMContentLoaded", () => {
  // Initialize Core Services
  const analyzer = new InfoShieldAnalyzer(OFFICIAL_SCHEMES_DB, PIB_FACT_CHECKS, RED_FLAG_PATTERNS);
  const groqService = typeof GroqService !== "undefined" ? new GroqService() : null;
  let currentEngine = "groq"; // Default to Groq Cloud AI powered by user's key!
  let currentLanguage = "en";
  let lastAnalysisResult = null;

  // Audio synthesis for futuristic verification feedback
  const playTone = (type) => {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (type === "scan") {
        osc.frequency.setValueAtTime(440, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.2);
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.2);
        osc.start();
        osc.stop(ctx.currentTime + 0.2);
      } else if (type === "genuine") {
        osc.frequency.setValueAtTime(523.25, ctx.currentTime); // C5
        osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.1); // E5
        gain.gain.setValueAtTime(0.1, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.35);
        osc.start();
        osc.stop(ctx.currentTime + 0.35);
      } else if (type === "fake") {
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(220, ctx.currentTime);
        osc.frequency.setValueAtTime(140, ctx.currentTime + 0.15);
        gain.gain.setValueAtTime(0.15, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.4);
        osc.start();
        osc.stop(ctx.currentTime + 0.4);
      }
    } catch (e) {
      // Audio context might be restricted before user gesture
    }
  };

  // DOM Elements
  const langSelect = document.getElementById("langSelect");
  const messageInput = document.getElementById("messageInput");
  const btnScanMessage = document.getElementById("btnScanMessage");
  const btnClearMessage = document.getElementById("btnClearMessage");
  const btnQuickScam = document.getElementById("btnQuickScam");
  const btnQuickGenuine = document.getElementById("btnQuickGenuine");
  const sampleSelectDropdown = document.getElementById("sampleSelectDropdown");
  const activeSampleBanner = document.getElementById("activeSampleBanner");
  const btnDismissActiveSample = document.getElementById("btnDismissActiveSample");

  // Tab elements
  const tabBtns = document.querySelectorAll(".tab-btn");
  const tabPanes = document.querySelectorAll(".tab-pane");

  // Scanner Progress Elements
  const scannerModal = document.getElementById("scannerProgressModal");
  const scanStep1 = document.getElementById("scanStep1");
  const scanStep2 = document.getElementById("scanStep2");
  const scanStep3 = document.getElementById("scanStep3");
  const scanStep4 = document.getElementById("scanStep4");
  const scanStep5 = document.getElementById("scanStep5");
  const progressBarFill = document.getElementById("progressBarFill");

  // Results View Elements
  const resultsContainer = document.getElementById("resultsContainer");
  const verdictCard = document.getElementById("verdictCard");
  const verdictBadge = document.getElementById("verdictBadge");
  const verdictTitle = document.getElementById("verdictTitle");
  const verdictDescription = document.getElementById("verdictDescription");
  const riskGaugeFill = document.getElementById("riskGaugeFill");
  const riskGaugeScore = document.getElementById("riskGaugeScore");
  const redFlagsList = document.getElementById("redFlagsList");
  const greenFlagsList = document.getElementById("greenFlagsList");
  const redFlagsCard = document.getElementById("redFlagsCard");
  const greenFlagsCard = document.getElementById("greenFlagsCard");
  const matchedSchemeCard = document.getElementById("matchedSchemeCard");
  const matchedSchemeContent = document.getElementById("matchedSchemeContent");
  const safetyAdvisoryList = document.getElementById("safetyAdvisoryList");
  const btnVisitOfficial = document.getElementById("btnVisitOfficial");
  const btnReportScam = document.getElementById("btnReportScam");
  const btnShareCard = document.getElementById("btnShareCard");

  // URL Tab Elements
  const urlInput = document.getElementById("urlInput");
  const btnAuditUrl = document.getElementById("btnAuditUrl");
  const urlAuditResult = document.getElementById("urlAuditResult");

  // Schemes Directory Elements
  const schemesListContainer = document.getElementById("schemesListContainer");
  const schemeSearchInput = document.getElementById("schemeSearchInput");
  const schemeCategoryFilter = document.getElementById("schemeCategoryFilter");

  // PIB Alerts Elements
  const pibAlertsContainer = document.getElementById("pibAlertsContainer");

  // Cyber Report Modal Elements
  const cyberReportModal = document.getElementById("cyberReportModal");
  const btnCloseCyberModal = document.getElementById("btnCloseCyberModal");
  const cyberReportText = document.getElementById("cyberReportText");
  const btnCopyCyberReport = document.getElementById("btnCopyCyberReport");

  // Project Info Modal Elements
  const projectInfoModal = document.getElementById("projectInfoModal");
  const btnNavProjectInfo = document.getElementById("btnNavProjectInfo");
  const btnCloseProjectModal = document.getElementById("btnCloseProjectModal");

  // Initialize OCR
  const ocrService = new InfoShieldOCR({
    dropzoneEl: document.getElementById("ocrDropzone"),
    previewContainerEl: document.getElementById("ocrPreviewWrapper"),
    previewImgEl: document.getElementById("ocrPreviewImg"),
    extractedTextEl: document.getElementById("ocrExtractedText"),
    onTextExtracted: (text) => {
      // Optional auto-prompt
    }
  });
  ocrService.init();

  // OCR Buttons
  const btnScanExtracted = document.getElementById("btnScanExtracted");
  const btnLoadSampleScamImg = document.getElementById("btnLoadSampleScamImg");
  const btnLoadSampleGenuineImg = document.getElementById("btnLoadSampleGenuineImg");
  const ocrFileInput = document.getElementById("ocrFileInput");

  // AI Engine Switcher Elements
  const btnEngineLocal = document.getElementById("btnEngineLocal");
  const btnEngineGroq = document.getElementById("btnEngineGroq");
  const engineStatusChip = document.getElementById("engineStatusChip");
  const engineStatusLabel = document.getElementById("engineStatusLabel");
  const btnOpenGroqModal = document.getElementById("btnOpenGroqModal");
  const groqKeyModal = document.getElementById("groqKeyModal");
  const btnCloseGroqModal = document.getElementById("btnCloseGroqModal");
  const groqApiKeyInput = document.getElementById("groqApiKeyInput");
  const btnSaveGroqKey = document.getElementById("btnSaveGroqKey");
  const btnResetGroqKey = document.getElementById("btnResetGroqKey");
  const groqKeyStatusMsg = document.getElementById("groqKeyStatusMsg");

  function updateEngineUI() {
    if (currentEngine === "groq") {
      if (btnEngineGroq) btnEngineGroq.classList.add("active");
      if (btnEngineLocal) btnEngineLocal.classList.remove("active");
      if (engineStatusLabel) engineStatusLabel.textContent = "Groq Cloud AI Active (LPU Powered)";
      const dot = engineStatusChip ? engineStatusChip.querySelector(".status-pulse-dot") : null;
      if (dot) dot.className = "status-pulse-dot groq-glow";
    } else {
      if (btnEngineLocal) btnEngineLocal.classList.add("active");
      if (btnEngineGroq) btnEngineGroq.classList.remove("active");
      if (engineStatusLabel) engineStatusLabel.textContent = "Local Civic Engine Active (Offline)";
      const dot = engineStatusChip ? engineStatusChip.querySelector(".status-pulse-dot") : null;
      if (dot) dot.className = "status-pulse-dot";
    }
  }

  if (btnEngineLocal) {
    btnEngineLocal.addEventListener("click", () => {
      currentEngine = "local";
      updateEngineUI();
    });
  }

  if (btnEngineGroq) {
    btnEngineGroq.addEventListener("click", () => {
      currentEngine = "groq";
      updateEngineUI();
    });
  }

  if (btnOpenGroqModal) {
    btnOpenGroqModal.addEventListener("click", () => {
      if (groqApiKeyInput && groqService) {
        groqApiKeyInput.value = groqService.getApiKey();
      }
      if (groqKeyModal) groqKeyModal.classList.remove("hidden");
    });
  }

  if (btnCloseGroqModal) {
    btnCloseGroqModal.addEventListener("click", () => {
      if (groqKeyModal) groqKeyModal.classList.add("hidden");
    });
  }

  if (btnSaveGroqKey) {
    btnSaveGroqKey.addEventListener("click", () => {
      const newKey = (groqApiKeyInput ? groqApiKeyInput.value : "").trim();
      if (newKey && groqService) {
        groqService.setApiKey(newKey);
        if (groqKeyStatusMsg) {
          groqKeyStatusMsg.innerHTML = "<span></span> <span>Key updated successfully! Model: <strong>qwen/qwen3.8-27b</strong></span>";
        }
        setTimeout(() => {
          if (groqKeyModal) groqKeyModal.classList.add("hidden");
        }, 500);
      }
    });
  }

  if (btnResetGroqKey) {
    btnResetGroqKey.addEventListener("click", () => {
      if (groqService) {
        groqService.setApiKey(groqService.defaultKey);
        if (groqApiKeyInput) groqApiKeyInput.value = groqService.defaultKey;
        if (groqKeyStatusMsg) {
          groqKeyStatusMsg.innerHTML = "<span></span> <span>Reset to default Groq Key!</span>";
        }
      }
    });
  }

  updateEngineUI();

  // --------------------------------------------------------------------------
  // Voice Input (Web Speech Recognition AI - Free, On-Device, Unlimited)
  // --------------------------------------------------------------------------
  const btnVoiceInput = document.getElementById("btnVoiceInput");
  const voiceRecordingBanner = document.getElementById("voiceRecordingBanner");
  const voiceStatusText = document.getElementById("voiceStatusText");
  const btnStopVoice = document.getElementById("btnStopVoice");
  const btnVoiceNotePreset = document.getElementById("btnVoiceNotePreset");

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognition = null;
  let isRecording = false;

  if (SpeechRecognition) {
    recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = currentLanguage === "hi" ? "hi-IN" : "en-IN";

    recognition.onstart = () => {
      isRecording = true;
      if (btnVoiceInput) {
        btnVoiceInput.classList.add("recording");
        btnVoiceInput.innerHTML = `<span class="mic-icon"></span> <span>Listening...</span>`;
      }
      if (voiceRecordingBanner) voiceRecordingBanner.classList.remove("hidden");
      if (voiceStatusText) voiceStatusText.textContent = "Listening... Speak your doubt in Hindi or English...";
    };

    recognition.onresult = (event) => {
      let transcript = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
      }
      if (messageInput) {
        messageInput.value = transcript;
      }
      if (voiceStatusText) {
        voiceStatusText.textContent = `Heard: "${transcript}"`;
      }
    };

    recognition.onerror = (event) => {
      console.warn("Speech recognition notice:", event.error);
      stopVoiceRecording();
      if (event.error === "not-allowed") {
        alert("Microphone access was denied. Please allow microphone permissions in your browser URL bar.");
      }
    };

    recognition.onend = () => {
      stopVoiceRecording();
    };
  }

  function startVoiceRecording() {
    if (!recognition) {
      alert("Voice speech recognition is supported natively in Chrome, Edge, and mobile browsers. Please use Chrome/Edge or click 'Try Voice Note Scam'!");
      return;
    }
    try {
      recognition.lang = currentLanguage === "hi" ? "hi-IN" : "en-IN";
      recognition.start();
    } catch (e) {
      console.warn("Speech start note:", e);
    }
  }

  function stopVoiceRecording() {
    isRecording = false;
    if (recognition) {
      try { recognition.stop(); } catch (e) {}
    }
    if (btnVoiceInput) {
      btnVoiceInput.classList.remove("recording");
      btnVoiceInput.innerHTML = `<span class="mic-icon"></span> <span>Speak (Voice Input)</span>`;
    }
    if (voiceRecordingBanner) {
      voiceRecordingBanner.classList.add("hidden");
    }
  }

  if (btnVoiceInput) {
    btnVoiceInput.addEventListener("click", () => {
      if (isRecording) {
        stopVoiceRecording();
      } else {
        startVoiceRecording();
      }
    });
  }

  if (btnStopVoice) {
    btnStopVoice.addEventListener("click", () => {
      stopVoiceRecording();
    });
  }

  // Voice Note Scam Simulation Button
  if (btnVoiceNotePreset) {
    btnVoiceNotePreset.addEventListener("click", () => {
      const voiceScamText = "[VOICE NOTE TRANSCRIPTION]:\n\"Namaskar, main Bijli Vibhag zonal officer bol raha hoon. Aapka bijli meter update nahi hua hai aur aaj raat 9:30 baje bijli connection disconnect ho jayega. Turant is mobile number par WhatsApp karein aur ₹15 update fee pay karein: 9876543210.\"";
      if (messageInput) {
        messageInput.value = voiceScamText;
      }
      // Trigger scan automatically
      runFullScan(voiceScamText);
    });
  }

  // --------------------------------------------------------------------------
  // Voice Readout (Text-to-Speech - On-Device Web Speech Synthesis)
  // --------------------------------------------------------------------------
  const btnSpeakVerdict = document.getElementById("btnSpeakVerdict");
  let isSpeaking = false;

  function stopSpeaking() {
    if (window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    isSpeaking = false;
    if (btnSpeakVerdict) {
      btnSpeakVerdict.classList.remove("is-speaking");
      const icon = document.getElementById("speakIcon");
      const label = document.getElementById("speakLabel");
      if (icon) icon.textContent = "";
      if (label) label.textContent = "Listen to Verdict";
    }
  }

  function speakVerdictText(res) {
    if (!("speechSynthesis" in window)) {
      alert("Text-to-speech audio readout is not supported in this browser.");
      return;
    }

    if (isSpeaking) {
      stopSpeaking();
      return;
    }

    window.speechSynthesis.cancel();

    // Prepare speech text
    let spokenText = "";
    if (res.verdict === "POTENTIALLY_FAKE") {
      spokenText = `Caution! High Scam Risk detected. Calculated risk is ${res.riskScore} percent. ${res.primaryTrigger}. Official advice: Do not send any registration fee, and never share your OTP. Report this message immediately to national cyber helpline 1930.`;
    } else if (res.verdict === "LIKELY_GENUINE") {
      spokenText = `Verified Authentic Notice. Calculated risk is ${res.riskScore} percent. ${res.primaryTrigger}. Access official welfare benefits only through verified dot gov dot in portals.`;
    } else {
      spokenText = `Notice requires official verification. Calculated risk is ${res.riskScore} percent. ${res.primaryTrigger}. Cross check on myScheme dot gov dot in portal.`;
    }

    const utterance = new SpeechSynthesisUtterance(spokenText);
    utterance.rate = 0.95;
    utterance.pitch = 1.0;

    // Pick Indian voice if available
    const voices = window.speechSynthesis.getVoices();
    const indVoice = voices.find(v => v.lang.includes("IN") || v.lang.includes("hi") || v.name.includes("India"));
    if (indVoice) {
      utterance.voice = indVoice;
    }

    utterance.onstart = () => {
      isSpeaking = true;
      if (btnSpeakVerdict) {
        btnSpeakVerdict.classList.add("is-speaking");
        const icon = document.getElementById("speakIcon");
        const label = document.getElementById("speakLabel");
        if (icon) icon.textContent = "";
        if (label) label.textContent = "Stop Audio";
      }
    };

    utterance.onend = () => {
      stopSpeaking();
    };

    utterance.onerror = () => {
      stopSpeaking();
    };

    window.speechSynthesis.speak(utterance);
  }

  if (btnSpeakVerdict) {
    btnSpeakVerdict.addEventListener("click", () => {
      if (lastAnalysisResult) {
        speakVerdictText(lastAnalysisResult);
      }
    });
  }

  // --------------------------------------------------------------------------
  // Direct WhatsApp Share Warning
  // --------------------------------------------------------------------------
  const btnWhatsAppDirect = document.getElementById("btnWhatsAppDirect");
  if (btnWhatsAppDirect) {
    btnWhatsAppDirect.addEventListener("click", () => {
      if (!lastAnalysisResult) return;
      const res = lastAnalysisResult;
      const statusEmoji = res.verdict === "LIKELY_GENUINE" ? "[GENUINE]" : (res.verdict === "POTENTIALLY_FAKE" ? "[FAKE SCAM ALERT]" : "[UNVERIFIED CLAIM]");
      const msg = `
${statusEmoji} *InfoShield Fact-Check Warning:*
━━━━━━━━━━━━━━━━━━━━
*Claim:* "${res.rawInput.substring(0, 90).replace(/\n/g, ' ')}..."
*Verdict:* ${res.verdictTitle} (Risk: ${res.riskScore}%)

*Red Flags Caught:*
${res.explainabilityReasons.slice(0, 3).map(r => `• ${r}`).join('\n')}

*Official Advice:*
${res.advisory.actionPoints.slice(0, 2).join('\n')}

Cyber Crime Helpline: 1930 | cybercrime.gov.in
━━━━━━━━━━━━━━━━━━━━
Verified by InfoShield AI (Digital India Citizen Defense)
`.trim();

      const whatsappUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`;
      window.open(whatsappUrl, "_blank");
    });
  }

  if (ocrFileInput) {
    ocrFileInput.addEventListener("change", (e) => {
      if (e.target.files && e.target.files[0]) {
        ocrService.processImageFile(e.target.files[0]);
      }
    });
  }

  if (btnLoadSampleScamImg) {
    btnLoadSampleScamImg.addEventListener("click", () => {
      ocrService.loadSampleImage("scam");
    });
  }

  if (btnLoadSampleGenuineImg) {
    btnLoadSampleGenuineImg.addEventListener("click", () => {
      ocrService.loadSampleImage("genuine");
    });
  }

  // --------------------------------------------------------------------------
  // Tab Management & Inter-Tab Navigation
  // --------------------------------------------------------------------------
  function switchToTab(targetTab) {
    tabBtns.forEach(b => {
      if (b.getAttribute("data-tab") === targetTab) {
        b.classList.add("active");
      } else {
        b.classList.remove("active");
      }
    });
    tabPanes.forEach(p => {
      if (p.id === `tabPane-${targetTab}`) {
        p.classList.add("active");
      } else {
        p.classList.remove("active");
      }
    });
  }

  tabBtns.forEach(btn => {
    btn.addEventListener("click", () => {
      const targetTab = btn.getAttribute("data-tab");
      switchToTab(targetTab);
    });
  });

  // Jump from Message tab directly to OCR / Photo upload
  const btnJumpToOcr = document.getElementById("btnJumpToOcr");
  if (btnJumpToOcr) {
    btnJumpToOcr.addEventListener("click", () => {
      switchToTab("ocr");
      const dropzone = document.getElementById("ocrDropzone");
      if (dropzone) dropzone.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }

  // Transfer extracted OCR text & link to Message Tab
  const btnCopyOcrToMessage = document.getElementById("btnCopyOcrToMessage");
  if (btnCopyOcrToMessage) {
    btnCopyOcrToMessage.addEventListener("click", () => {
      const ocrText = (document.getElementById("ocrExtractedText")?.value || "").trim();
      const ocrUrl = (document.getElementById("ocrAssociatedUrl")?.value || "").trim();
      if (!ocrText && !ocrUrl) {
        alert("Please upload a screenshot or photo to extract text first.");
        return;
      }
      if (messageInput && ocrText) messageInput.value = ocrText;
      const msgUrl = document.getElementById("msgAssociatedUrl");
      if (msgUrl && ocrUrl) msgUrl.value = ocrUrl;
      switchToTab("message");
      if (messageInput) messageInput.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }

  // Scan Extracted Image Text + Link
  if (btnScanExtracted) {
    btnScanExtracted.addEventListener("click", () => {
      const text = (document.getElementById("ocrExtractedText")?.value || "").trim();
      const associatedUrl = (document.getElementById("ocrAssociatedUrl")?.value || "").trim();
      if (!text && !associatedUrl) {
        alert("Please upload a screenshot or photo, or provide a website link to verify.");
        return;
      }
      let combined = text;
      if (associatedUrl && !combined.includes(associatedUrl)) {
        combined = combined ? `${combined}\n\nAssociated Website Link: ${associatedUrl}` : `Website Link for Verification: ${associatedUrl}`;
      }
      runFullScan(combined);
    });
  }

  // Global Clipboard Image Paste (Ctrl+V anywhere on the page)
  window.addEventListener("paste", (e) => {
    const activeEl = document.activeElement;
    const isTypingText = activeEl && (activeEl.tagName === "INPUT" || activeEl.tagName === "TEXTAREA");
    
    const items = (e.clipboardData || window.clipboardData)?.items;
    if (items) {
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf("image") !== -1) {
          const file = items[i].getAsFile();
          if (file) {
            e.preventDefault();
            switchToTab("ocr");
            ocrService.processImageFile(file);
            const previewWrap = document.getElementById("ocrPreviewWrapper");
            if (previewWrap) previewWrap.scrollIntoView({ behavior: "smooth", block: "center" });
            break;
          }
        }
      }
    }
  });

  // Top Nav Smooth Scrolling
  document.querySelectorAll(".nav-link[data-section]").forEach(link => {
    link.addEventListener("click", (e) => {
      e.preventDefault();
      const secId = link.getAttribute("data-section");
      const target = document.getElementById(secId);
      if (target) {
        target.scrollIntoView({ behavior: "smooth" });
      }
    });
  });

  // Mobile Navigation Drawer Toggle
  const mobileNavToggle = document.getElementById("mobileNavToggle");
  const mainNav = document.getElementById("mainNav");
  if (mobileNavToggle && mainNav) {
    mobileNavToggle.addEventListener("click", () => {
      mainNav.classList.toggle("mobile-open");
    });
  }

  // --------------------------------------------------------------------------
  // Categorized Preset Samples & Active Sample Banner Handler
  // --------------------------------------------------------------------------
  function loadMessageSample(sampleKey) {
    if (!sampleKey || !PRESET_TEST_CASES[sampleKey]) return;
    const sample = PRESET_TEST_CASES[sampleKey];
    messageInput.value = sample.text;

    // Update active sample banner
    const banner = document.getElementById("activeSampleBanner");
    const badge = document.getElementById("activeSampleBadge");
    const cat = document.getElementById("activeSampleCategory");
    const title = document.getElementById("activeSampleTitle");

    if (banner && badge && cat && title) {
      const isFake = sample.isFake;
      badge.textContent = isFake === true ? "FAKE SCAM" : (isFake === false ? "GENUINE" : "UNVERIFIED");
      badge.className = "sample-tag-badge " + (isFake === true ? "is-fake" : (isFake === false ? "is-genuine" : "is-unverified"));
      cat.textContent = sample.categoryLabel || "Public Welfare";
      title.textContent = sample.title;
      banner.classList.remove("hidden");
    }

    playTone("scan");
    messageInput.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  if (sampleSelectDropdown) {
    sampleSelectDropdown.addEventListener("change", (e) => {
      loadMessageSample(e.target.value);
    });
  }

  if (btnQuickScam) {
    btnQuickScam.addEventListener("click", () => {
      if (sampleSelectDropdown) sampleSelectDropdown.value = "healthcare_fake";
      loadMessageSample("healthcare_fake");
    });
  }

  if (btnQuickGenuine) {
    btnQuickGenuine.addEventListener("click", () => {
      if (sampleSelectDropdown) sampleSelectDropdown.value = "healthcare_genuine";
      loadMessageSample("healthcare_genuine");
    });
  }

  if (btnDismissActiveSample) {
    btnDismissActiveSample.addEventListener("click", () => {
      messageInput.value = "";
      const banner = document.getElementById("activeSampleBanner");
      if (banner) banner.classList.add("hidden");
      if (sampleSelectDropdown) sampleSelectDropdown.value = "";
    });
  }

  // Category filter buttons
  document.querySelectorAll(".cat-filter-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".cat-filter-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      const cat = btn.getAttribute("data-category");

      if (sampleSelectDropdown) {
        const optgroups = sampleSelectDropdown.querySelectorAll("optgroup");
        let firstMatchingVal = "";
        optgroups.forEach(og => {
          const label = (og.getAttribute("label") || "").toLowerCase();
          let show = false;
          if (cat === "all") {
            show = true;
          } else if (cat === "healthcare" && label.includes("healthcare")) {
            show = true;
          } else if (cat === "banking" && label.includes("banking")) {
            show = true;
          } else if (cat === "welfare" && (label.includes("agriculture") || label.includes("farmer") || label.includes("welfare"))) {
            show = true;
          } else if (cat === "jobs" && (label.includes("job") || label.includes("recruitment"))) {
            show = true;
          } else if (cat === "utility" && (label.includes("utilit") || label.includes("civic"))) {
            show = true;
          } else if (cat === "loans" && (label.includes("loan") || label.includes("msme"))) {
            show = true;
          } else if (cat === "tech" && (label.includes("tech") || label.includes("scholarship"))) {
            show = true;
          } else if (cat === "housing" && (label.includes("housing") || label.includes("pmay"))) {
            show = true;
          } else if (cat === "women" && (label.includes("women") || label.includes("child"))) {
            show = true;
          }

          og.style.display = show ? "" : "none";
          if (show && !firstMatchingVal) {
            const firstOpt = og.querySelector("option");
            if (firstOpt) firstMatchingVal = firstOpt.value;
          }
        });

        if (cat !== "all" && firstMatchingVal) {
          sampleSelectDropdown.value = firstMatchingVal;
          loadMessageSample(firstMatchingVal);
        }
      }
    });
  });

  // Screenshot Presets Gallery Listeners
  document.querySelectorAll("#screenshotCardsGrid .screenshot-card").forEach(card => {
    card.addEventListener("click", () => {
      document.querySelectorAll("#screenshotCardsGrid .screenshot-card").forEach(c => c.classList.remove("active"));
      card.classList.add("active");
      const sampleKey = card.getAttribute("data-sample-key");
      ocrService.loadSampleImage(sampleKey);
    });
  });

  // URL Presets Bar Chips Listeners (All Groups)
  document.querySelectorAll(".url-chip").forEach(chip => {
    chip.addEventListener("click", () => {
      const url = chip.getAttribute("data-url");
      if (urlInput) urlInput.value = url;
      auditUrlDirectly(url);
    });
  });

  // New Scan Button in Results Header
  const btnNewScan = document.getElementById("btnNewScan");
  if (btnNewScan) {
    btnNewScan.addEventListener("click", () => {
      messageInput.value = "";
      resultsContainer.classList.add("hidden");
      const banner = document.getElementById("activeSampleBanner");
      if (banner) banner.classList.add("hidden");
      if (sampleSelectDropdown) sampleSelectDropdown.value = "";
      const verifierSec = document.getElementById("verifierSection");
      if (verifierSec) verifierSec.scrollIntoView({ behavior: "smooth" });
    });
  }

  if (btnClearMessage) {
    btnClearMessage.addEventListener("click", () => {
      messageInput.value = "";
      const banner = document.getElementById("activeSampleBanner");
      if (banner) banner.classList.add("hidden");
      if (sampleSelectDropdown) sampleSelectDropdown.value = "";
      resultsContainer.classList.add("hidden");
    });
  }

  if (btnScanMessage) {
    btnScanMessage.addEventListener("click", () => {
      const text = messageInput.value.trim();
      const associatedUrl = (document.getElementById("msgAssociatedUrl")?.value || "").trim();
      if (!text && !associatedUrl) {
        alert("Please enter a message, upload a screenshot or photo, or provide a website link to verify!");
        return;
      }
      let combined = text;
      if (associatedUrl && !combined.includes(associatedUrl)) {
        combined = combined ? `${combined}\n\nAssociated Website Link: ${associatedUrl}` : `Website Link for Verification: ${associatedUrl}`;
      }
      runFullScan(combined);
    });
  }

  // --------------------------------------------------------------------------
  // Link / URL Auditor Listener
  // --------------------------------------------------------------------------
  if (btnAuditUrl) {
    btnAuditUrl.addEventListener("click", () => {
      const urlText = (urlInput.value || "").trim();
      if (!urlText) {
        alert("Please enter a website link to audit.");
        return;
      }
      auditUrlDirectly(urlText);
    });
  }

  function auditUrlDirectly(url) {
    playTone("scan");
    let domain = "";
    try {
      const parsed = new URL(url.startsWith("http") ? url : "https://" + url);
      domain = parsed.hostname.toLowerCase();
    } catch (e) {
      domain = url.replace(/https?:\/\//i, "").split("/")[0].toLowerCase();
    }

    const isGov = analyzer.isGovDomain(domain);
    const isSuspicious = RED_FLAG_PATTERNS.suspiciousTlds.some(t => domain.endsWith(t));

    let html = "";
    if (isGov) {
      playTone("genuine");
      html = `
        <div class="url-card url-card-safe">
          <div class="url-header">
            <span class="url-badge badge-green">Official Government Domain</span>
            <h4>${domain}</h4>
          </div>
          <p class="url-desc">This domain is registered under official Indian Public/Government infrastructure (.gov.in or .nic.in). Authentic portal for official citizen services.</p>
          <div class="url-actions">
            <a href="${url.startsWith('http') ? url : 'https://' + url}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-outline">Visit Official Site ↗</a>
          </div>
        </div>
      `;
    } else if (isSuspicious) {
      playTone("fake");
      html = `
        <div class="url-card url-card-danger">
          <div class="url-header">
            <span class="url-badge badge-red">Malicious / Suspicious Domain</span>
            <h4>${domain}</h4>
          </div>
          <p class="url-desc"><strong>HIGH RISK:</strong> This domain uses a generic or high-risk extension (${domain.substring(domain.lastIndexOf('.'))}) frequently exploited by cybercriminals to spoof government portals and harvest citizen data.</p>
          <div class="url-actions">
            <button class="btn btn-sm btn-danger" onclick="triggerCyberModalForDomain('${domain}')">Report Phishing Link</button>
          </div>
        </div>
      `;
    } else {
      playTone("scan");
      html = `
        <div class="url-card url-card-warning">
          <div class="url-header">
            <span class="url-badge badge-amber">Third-Party / Unofficial Domain</span>
            <h4>${domain}</h4>
          </div>
          <p class="url-desc">This website does NOT belong to the Government of India. It may be a blog, news portal, or unverified intermediary. Do NOT enter bank details or pay fees here.</p>
          <div class="url-actions">
            <a href="https://www.myscheme.gov.in" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-outline">Check on myScheme.gov.in ↗</a>
          </div>
        </div>
      `;
    }

    urlAuditResult.innerHTML = html;
    urlAuditResult.classList.remove("hidden");
  }

  // --------------------------------------------------------------------------
  // AI Scan Pipeline with Simulated Multi-Step Visual Progress
  // --------------------------------------------------------------------------
  async function runFullScan(inputText, inputUrl = "") {
    playTone("scan");

    // Reset & display progress modal
    scannerModal.classList.remove("hidden");
    resetProgressSteps();

    // Step 1: Ingesting
    scanStep1.classList.add("step-active");
    progressBarFill.style.width = "20%";
    await delay(250);
    scanStep1.classList.remove("step-active");
    scanStep1.classList.add("step-done");

    // Step 2: Inference (Groq Cloud LPU or Local NLP)
    scanStep2.classList.add("step-active");
    const scanStep2Text = scanStep2.querySelector("span:last-child");
    if (scanStep2Text) {
      scanStep2Text.textContent = currentEngine === "groq"
        ? "2. Groq LPU Cloud Inference (Qwen 3.8 27B)..."
        : "2. NLP Entity & Claim Extraction...";
    }
    progressBarFill.style.width = "40%";

    // Run inference concurrently with progress animation
    let result = null;
    const inferencePromise = (async () => {
      // 1. Try Flask REST API & MySQL Backend if available
      if (window.apiClient && window.apiClient.isBackendOnline) {
        try {
          const apiRes = await window.apiClient.verifyContent(inputText, inputUrl, "message");
          if (apiRes && apiRes.success && apiRes.data) {
            return apiRes.data;
          }
        } catch (apiErr) {
          console.warn("Backend API verification error, falling back:", apiErr);
        }
      }

      // 2. Groq LPU Cloud Inference
      if (currentEngine === "groq" && groqService) {
        try {
          return await groqService.analyze(inputText, inputUrl, analyzer);
        } catch (err) {
          console.warn("Groq inference error, fallback to local:", err);
          const fallback = analyzer.analyze(inputText, inputUrl);
          fallback.fallbackReason = "Groq Cloud unreachable. Processed via Local Engine.";
          return fallback;
        }
      } else {
        return analyzer.analyze(inputText, inputUrl);
      }
    })();

    await delay(300);
    scanStep2.classList.remove("step-active");
    scanStep2.classList.add("step-done");

    // Step 3: Scam Indicators & Red Flags
    scanStep3.classList.add("step-active");
    progressBarFill.style.width = "65%";
    await delay(300);
    scanStep3.classList.remove("step-active");
    scanStep3.classList.add("step-done");

    // Step 4: Official DB Cross-referencing
    scanStep4.classList.add("step-active");
    progressBarFill.style.width = "85%";
    await delay(300);
    scanStep4.classList.remove("step-active");
    scanStep4.classList.add("step-done");

    // Step 5: Verdict Synthesis
    scanStep5.classList.add("step-active");
    progressBarFill.style.width = "100%";

    // Await completion of inference
    result = await inferencePromise;

    await delay(200);
    scanStep5.classList.remove("step-active");
    scanStep5.classList.add("step-done");

    lastAnalysisResult = result;
    await delay(200);
    scannerModal.classList.add("hidden");

    // Render results
    renderResults(result);

    // Audio feedback based on verdict
    if (result.verdict === "LIKELY_GENUINE") {
      playTone("genuine");
    } else if (result.verdict === "POTENTIALLY_FAKE") {
      playTone("fake");
    } else {
      playTone("scan");
    }

    resultsContainer.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function resetProgressSteps() {
    [scanStep1, scanStep2, scanStep3, scanStep4, scanStep5].forEach(step => {
      step.classList.remove("step-active", "step-done");
    });
    progressBarFill.style.width = "5%";
  }

  function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // --------------------------------------------------------------------------
  // Render Verification Results
  // --------------------------------------------------------------------------
  function renderResults(res) {
    resultsContainer.classList.remove("hidden");

    // 1. Verdict Card: Green for Genuine, Yellow for Doubtful, Red for Fraud
    const isFraud = res.verdict === "POTENTIALLY_FAKE" || (res.riskScore >= 70 && res.verdict !== "LIKELY_GENUINE" && res.verdict !== "NEEDS_VERIFICATION");
    const isGenuine = res.verdict === "LIKELY_GENUINE" || (res.riskScore <= 35 && res.verdict !== "POTENTIALLY_FAKE" && res.verdict !== "NEEDS_VERIFICATION");
    const isDoubtful = !isFraud && !isGenuine;

    const finalVerdictClass = isFraud ? "status-red" : isGenuine ? "status-green" : "status-amber";
    verdictCard.className = `verdict-card ${finalVerdictClass}`;

    const trafficLightEl = document.getElementById("verdictTrafficLight");
    const trafficLightText = document.getElementById("verdictTrafficLightText");

    let iconSvg = "";
    if (isGenuine) {
      iconSvg = `
        <svg class="verdict-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
          <path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      `;
      verdictTitle.textContent = getTranslation("verdictGenuine");
      verdictDescription.textContent = res.primaryTrigger || getTranslation("verdictGenuineDesc");
      verdictBadge.textContent = getTranslation("verdictGenuineBadge");
      verdictBadge.className = "verdict-badge-pill badge-green";
      if (trafficLightEl) trafficLightEl.className = "verdict-traffic-light light-green";
      if (trafficLightText) trafficLightText.textContent = "RIGHT (GENUINE)";
    } else if (isFraud) {
      iconSvg = `
        <svg class="verdict-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
          <path stroke-linecap="round" stroke-linejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
        </svg>
      `;
      verdictTitle.textContent = getTranslation("verdictFake");
      verdictDescription.textContent = res.primaryTrigger || getTranslation("verdictFakeDesc");
      verdictBadge.textContent = getTranslation("verdictFakeBadge");
      verdictBadge.className = "verdict-badge-pill badge-red";
      if (trafficLightEl) trafficLightEl.className = "verdict-traffic-light light-red";
      if (trafficLightText) trafficLightText.textContent = "FRAUD (SCAM DETECTED)";
    } else {
      iconSvg = `
        <svg class="verdict-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
          <circle cx="12" cy="12" r="9" />
          <line x1="12" y1="8" x2="12" y2="12" />
          <line x1="12" y1="16" x2="12.01" y2="16" />
        </svg>
      `;
      verdictTitle.textContent = getTranslation("verdictUncertain");
      verdictDescription.textContent = res.primaryTrigger || getTranslation("verdictUncertainDesc");
      verdictBadge.textContent = getTranslation("verdictUncertainBadge");
      verdictBadge.className = "verdict-badge-pill badge-amber";
      if (trafficLightEl) trafficLightEl.className = "verdict-traffic-light light-orange";
      if (trafficLightText) trafficLightText.textContent = "DOUBTFUL / CAUTION";
    }

    const iconWrapper = document.getElementById("verdictIconWrapper");
    if (iconWrapper) iconWrapper.innerHTML = iconSvg;

    // High-Impact Verified Result: Is this information True or False?
    const truthBanner = document.getElementById("truthVerdictBanner");
    const truthStamp = document.getElementById("truthStampBadge");
    const truthAnswer = document.getElementById("truthAnswerHighlight");
    const truthDesc = document.getElementById("truthSubDesc");

    if (truthBanner) {
      if (isFraud) {
        truthBanner.className = "truth-verdict-banner is-false";
        if (truthStamp) truthStamp.textContent = "FALSE / FRAUD";
        if (truthAnswer) truthAnswer.innerHTML = `<strong style="color: #ef4444;">FALSE (Fraud Detected)</strong>`;
        if (truthDesc) truthDesc.textContent = "This message is FALSE / FRAUD. It does not exist in any official Government of India database and contains malicious/fraudulent triggers.";
      } else if (isGenuine) {
        truthBanner.className = "truth-verdict-banner is-true";
        if (truthStamp) truthStamp.textContent = "TRUE / GENUINE";
        if (truthAnswer) truthAnswer.innerHTML = `<strong style="color: #10b981;">TRUE (Official Government Scheme)</strong>`;
        if (truthDesc) truthDesc.textContent = "This message is TRUE and GENUINE. It matches authentic welfare program records published by the Government of India.";
      } else {
        truthBanner.className = "truth-verdict-banner is-caution";
        if (truthStamp) truthStamp.textContent = "DOUBTFUL / CAUTION";
        if (truthAnswer) truthAnswer.innerHTML = `<strong style="color: #eab308;">DOUBTFUL (Verify On Official Portal)</strong>`;
        if (truthDesc) truthDesc.textContent = "This information is DOUBTFUL and cannot be confirmed. Key details are unverified. Please verify directly on official .gov.in portals.";
      }
    }

    const verdictCategoryBadge = document.getElementById("verdictCategoryBadge");
    if (verdictCategoryBadge) {
      verdictCategoryBadge.textContent = res.categoryDetected || "Welfare Scheme";
    }

    const verdictEngineBadge = document.getElementById("verdictEngineBadge");
    if (verdictEngineBadge) {
      if (res.isGroqPowered) {
        verdictEngineBadge.className = "verdict-engine-pill";
        verdictEngineBadge.innerHTML = `${res.modelName || "Groq Cloud AI (Qwen 3.8)"}`;
        verdictEngineBadge.title = "Verified using Groq LPU Ultra-Fast Cloud AI Inference";
      } else {
        verdictEngineBadge.className = "verdict-engine-pill local";
        verdictEngineBadge.innerHTML = `Local Civic Engine (Offline)`;
        verdictEngineBadge.title = "Verified using Local Heuristic & Knowledge Engine";
      }
    }

    // 2. Risk Gauge Dial Percentage Bar: Green for Genuine, Red for Fraud, Yellow for Doubtful
    riskGaugeFill.style.width = `${res.riskScore}%`;
    riskGaugeScore.textContent = `${res.riskScore}% ${getTranslation("chartRisk")}`;

    if (isFraud) {
      riskGaugeFill.className = "risk-bar-fill bar-red";
      riskGaugeFill.style.backgroundColor = "#ef4444";
      riskGaugeScore.style.color = "#ef4444";
    } else if (isDoubtful) {
      riskGaugeFill.className = "risk-bar-fill bar-yellow";
      riskGaugeFill.style.backgroundColor = "#eab308";
      riskGaugeScore.style.color = "#eab308";
    } else {
      riskGaugeFill.className = "risk-bar-fill bar-green";
      riskGaugeFill.style.backgroundColor = "#10b981";
      riskGaugeScore.style.color = "#10b981";
    }

    // 3. Pillar 1: Detected Indicators & Red Flags
    const pillarEvidenceBody = document.getElementById("pillarEvidenceBody");
    const pillarEvidenceCountBadge = document.getElementById("pillarEvidenceCountBadge");

    if (pillarEvidenceBody) {
      let evidenceHtml = "";
      if (res.redFlags && res.redFlags.length > 0) {
        if (pillarEvidenceCountBadge) {
          pillarEvidenceCountBadge.textContent = `${res.redFlags.length} ${getTranslation("redFlagsBadge")}`;
          pillarEvidenceCountBadge.className = "pillar-count-badge badge-red";
        }

        evidenceHtml += res.redFlags.map(rf => `
          <div class="indicator-item indicator-danger">
            <div class="indicator-header">
              <span class="indicator-badge badge-${(rf.severity || 'high').toLowerCase()}">${rf.severity || getTranslation("redFlagBadge")}</span>
              <span class="indicator-title">${rf.label}</span>
              ${rf.riskContribution ? `<span class="indicator-contrib-tag">${rf.riskContribution}</span>` : ''}
            </div>
            ${rf.exactPhrase ? `<div class="indicator-phrase-box"><span>${getTranslation("exactTriggerLabel")}</span> <code>"${rf.exactPhrase}"</code></div>` : ''}
            <p class="indicator-desc">${rf.description}</p>
          </div>
        `).join("");

        if (res.greenFlags && res.greenFlags.length > 0) {
          evidenceHtml += res.greenFlags.map(gf => `
            <div class="indicator-item indicator-success" style="opacity: 0.85;">
              <div class="indicator-header">
                <span class="indicator-badge badge-green">${getTranslation("trustSignalBadge")}</span>
                <span class="indicator-title">${gf.label}</span>
              </div>
              <p class="indicator-desc">${gf.description}</p>
            </div>
          `).join("");
        }
      } else if (res.greenFlags && res.greenFlags.length > 0) {
        if (pillarEvidenceCountBadge) {
          pillarEvidenceCountBadge.textContent = `${res.greenFlags.length} ${getTranslation("trustSignalsBadge")}`;
          pillarEvidenceCountBadge.className = "pillar-count-badge badge-green";
        }

        evidenceHtml += res.greenFlags.map(gf => `
          <div class="indicator-item indicator-success">
            <div class="indicator-header">
              <span class="indicator-badge badge-green">${getTranslation("trustSignalBadge")}</span>
              <span class="indicator-title">${gf.label}</span>
            </div>
            <p class="indicator-desc">${gf.description}</p>
          </div>
        `).join("");
      } else {
        if (pillarEvidenceCountBadge) {
          pillarEvidenceCountBadge.textContent = getTranslation("zeroTriggers");
          pillarEvidenceCountBadge.className = "pillar-count-badge badge-amber";
        }
        evidenceHtml = `
          <div class="indicator-item indicator-neutral">
            <p class="indicator-desc">${getTranslation("noIndicators")}</p>
          </div>
        `;
      }
      pillarEvidenceBody.innerHTML = evidenceHtml;
    }

    // 4. Benefit Mismatch Banner Rendering
    const benefitMismatchCard = document.getElementById("benefitMismatchCard");
    if (benefitMismatchCard) {
      if (res.benefitMismatch && res.benefitMismatch.hasMismatch) {
        benefitMismatchCard.classList.remove("hidden");
        const m = res.benefitMismatch;
        const mismatchTitle = document.getElementById("mismatchTitle");
        const mismatchDetails = document.getElementById("mismatchDetails");
        const mismatchMultiplierBadge = document.getElementById("mismatchMultiplierBadge");
        const mismatchClaimedVal = document.getElementById("mismatchClaimedVal");
        const mismatchOfficialVal = document.getElementById("mismatchOfficialVal");

        if (mismatchTitle) mismatchTitle.textContent = getTranslation("mismatchTitle");
        if (mismatchDetails) mismatchDetails.textContent = m.details;
        if (mismatchMultiplierBadge) mismatchMultiplierBadge.textContent = `${m.diffMultiplier}x Higher Than Official Limit`;
        if (mismatchClaimedVal) mismatchClaimedVal.textContent = `₹${m.claimedAmount.toLocaleString("en-IN")}`;
        if (mismatchOfficialVal) mismatchOfficialVal.textContent = `₹${m.officialMax.toLocaleString("en-IN")} / year max`;
      } else {
        benefitMismatchCard.classList.add("hidden");
      }
    }

    // 5. Interactive Highlighting Box (Original Text with Flagged Phrases)
    const highlightedTextDisplay = document.getElementById("highlightedTextDisplay");
    if (highlightedTextDisplay) {
      highlightedTextDisplay.innerHTML = res.highlightedHtml || (res.rawInput ? res.rawInput.replace(/\n/g, "<br>") : "");
    }

    // 6. Pillar 2: Government Portal Ground Truth
    const pillarGroundTruthBody = document.getElementById("pillarGroundTruthBody");
    const pillarGroundTruthBadge = document.getElementById("pillarGroundTruthBadge");

    if (pillarGroundTruthBody) {
      let gtHtml = "";
      if (res.matchedPibScam) {
        if (pillarGroundTruthBadge) {
          pillarGroundTruthBadge.textContent = getTranslation("gtBadgePib");
          pillarGroundTruthBadge.className = "pillar-status-badge badge-red";
        }
        gtHtml = `
          <div class="groundtruth-box gt-debunk">
            <div class="gt-debunk-tag">${getTranslation("pibDebunkTag")}</div>
            <h5 class="gt-debunk-title">${res.matchedPibScam.title}</h5>
            <p class="gt-debunk-summary"><strong>${getTranslation("pibInvest")}</strong> ${res.matchedPibScam.pibSummary}</p>
            <div class="gt-official-proof">
              <strong>${getTranslation("officialFact")}</strong> ${res.matchedPibScam.debunkProof}
            </div>
            <div class="gt-portal-link">
              <span>${getTranslation("srcLabel")}</span>
              <a href="${res.matchedPibScam.refUrl}" target="_blank" rel="noopener noreferrer" class="link-official">
                factcheck.pib.gov.in ↗
              </a>
            </div>
          </div>
        `;
      } else if (res.matchedScheme) {
        if (pillarGroundTruthBadge) {
          pillarGroundTruthBadge.textContent = getTranslation("gtBadgeOfficial");
          pillarGroundTruthBadge.className = "pillar-status-badge badge-green";
        }
        gtHtml = `
          <div class="groundtruth-box gt-verified">
            <div class="gt-verified-tag">${getTranslation("matchedSchemeTag")}</div>
            <h5 class="gt-scheme-title">${res.matchedScheme.name}</h5>
            <p class="gt-meta-item"><strong>${getTranslation("authorityLabel")}</strong> ${res.matchedScheme.ministry}</p>
            <p class="gt-meta-item"><strong>${getTranslation("benefitLabel")}</strong> ${res.matchedScheme.benefitSummary}</p>
            <p class="gt-meta-item"><strong>${getTranslation("targetAudienceLabel")}</strong> ${res.matchedScheme.targetAudience}</p>
            <p class="gt-meta-item"><strong>${getTranslation("feePolicyLabel")}</strong> ${res.matchedScheme.officialFee || getTranslation("freeFee")}</p>
            <div class="gt-portal-link">
              <span>${getTranslation("officialPortalLabel")}</span>
              <a href="${res.matchedScheme.officialUrl}" target="_blank" rel="noopener noreferrer" class="link-official">
                ${res.matchedScheme.officialDomain} ↗
              </a>
            </div>
            <div class="gt-official-notice">
              <strong>${getTranslation("officialRuleLabel")}</strong> ${res.matchedScheme.verifiedNotice}
            </div>
          </div>
        `;
      } else {
        if (pillarGroundTruthBadge) {
          pillarGroundTruthBadge.textContent = getTranslation("gtBadgeUnverified");
          pillarGroundTruthBadge.className = "pillar-status-badge badge-amber";
        }
        gtHtml = `
          <div class="groundtruth-box gt-unverified">
            <div class="gt-unverified-tag">${getTranslation("unverifiedNoticeTag")}</div>
            <h5 class="gt-scheme-title">${getTranslation("unregTitle")}</h5>
            <p class="gt-meta-item">${getTranslation("unregDesc")}</p>
            <div class="gt-portal-link">
              <span>${getTranslation("searchDir")}</span>
              <a href="https://www.myscheme.gov.in" target="_blank" rel="noopener noreferrer" class="link-official">
                myScheme.gov.in ↗
              </a>
            </div>
            <div class="gt-official-notice">
              <strong>${getTranslation("citizenWarn")}</strong> ${getTranslation("citizenWarnText")}
            </div>
          </div>
        `;
      }
      pillarGroundTruthBody.innerHTML = gtHtml;
    }

    // 7. Pillar 3: Citizen Action Checklist & Buttons
    if (safetyAdvisoryList) {
      safetyAdvisoryList.innerHTML = res.advisory.actionPoints.map((point, idx) => `
        <li class="safety-advisory-item">
          <span class="safety-item-num">${idx + 1}</span>
          <span>${point}</span>
        </li>
      `).join("");
    }

    // Update buttons
    const btnVisitOfficial = document.getElementById("btnVisitOfficial");
    const btnReportScam = document.getElementById("btnReportScam");
    const btnShareCard = document.getElementById("btnShareCard");

    if (btnVisitOfficial) {
      btnVisitOfficial.href = res.advisory.officialPortalUrl;
      btnVisitOfficial.onclick = (e) => {
        e.preventDefault();
        window.open(res.advisory.officialPortalUrl, "_blank");
      };
    }

    if (btnReportScam) {
      btnReportScam.onclick = () => {
        openCyberModal(res);
      };
    }

    if (btnShareCard) {
      btnShareCard.onclick = () => {
        openShareCardModal(res);
      };
    }

    renderInsights(res);
  }

  // --------------------------------------------------------------------------
  // Palindrome Graph (Symmetric Evidence Spectrum) & Official Gateway Card
  // --------------------------------------------------------------------------
  function renderInsights(res) {
    if (!res) return;
    const risk = Math.max(0, Math.min(100, Math.round(res.riskScore || 0)));

    // Palindrome Graph calculations
    // Center is 50% risk (Equilibrium, 0 tilt).
    // Left wing (Genuine Trust): tilts up to 100% when risk approaches 0%
    // Right wing (Scam Risk): tilts up to 100% when risk approaches 100%
    const genuineTilt = risk <= 50 ? Math.round((50 - risk) * 2) : 0;
    const scamTilt = risk >= 50 ? Math.round((risk - 50) * 2) : 0;

    // Pointer position: 0% to 100%, clamped between 4% and 96% so needle is completely visible
    const pointerPct = Math.max(4, Math.min(96, risk));

    const palBadge = document.getElementById("palEquilibriumBadge");
    const wingGenScore = document.getElementById("wingGenuineScore");
    const wingScamScoreEl = document.getElementById("wingScamScore");
    const fillGen = document.getElementById("palindromeFillGenuine");
    const fillScam = document.getElementById("palindromeFillScam");
    const pointer = document.getElementById("palindromePointer");
    const bubble = document.getElementById("pointerBubble");
    const trustCol = document.getElementById("palindromeTrustCol");
    const threatCol = document.getElementById("palindromeThreatCol");
    const summaryBox = document.getElementById("palindromeSummaryBox");

    if (wingGenScore) wingGenScore.textContent = `${genuineTilt}%`;
    if (wingScamScoreEl) wingScamScoreEl.textContent = `${scamTilt}%`;

    if (fillGen) {
      fillGen.style.width = "0%";
      requestAnimationFrame(() => {
        fillGen.style.width = `${genuineTilt}%`;
      });
    }
    if (fillScam) {
      fillScam.style.width = "0%";
      requestAnimationFrame(() => {
        fillScam.style.width = `${scamTilt}%`;
      });
    }

    if (pointer) {
      pointer.style.left = `${pointerPct}%`;
    }

    if (bubble) {
      if (risk > 50) {
        bubble.textContent = `+${scamTilt}% ${getTranslation("chartLegendRisk") || "Scam"}`;
      } else if (risk < 50) {
        bubble.textContent = `-${genuineTilt}% ${getTranslation("chartLegendSafe") || "Genuine"}`;
      } else {
        bubble.textContent = getTranslation("axisNeutral") || "0 (Neutral)";
      }
    }

    if (palBadge) {
      const badgeCls = risk > 50 ? "is-scam" : risk < 40 ? "is-genuine" : "is-neutral";
      palBadge.className = `palindrome-equilibrium-badge ${badgeCls}`;
      if (risk > 50) {
        palBadge.innerHTML = `${getTranslation("wingScamTitle") || "Scam Risk"} (+${scamTilt}%)`;
      } else if (risk < 40) {
        palBadge.innerHTML = `${getTranslation("wingGenuineTitle") || "Genuine Govt Program"} (-${genuineTilt}%)`;
      } else {
        palBadge.innerHTML = `${getTranslation("axisEquilibrium") || "Neutral Equilibrium (0)"}`;
      }
    }

    // Summary Box
    if (summaryBox) {
      const boxCls = risk > 50 ? "is-scam" : risk < 40 ? "" : "is-caution";
      summaryBox.className = `palindrome-summary-box ${boxCls}`;
      let summaryText = "";
      let verdictTitle = "";
      if (risk > 50) {
        verdictTitle = getTranslation("plainDanger") || "DANGER: Fraudulent Scam Detected";
        summaryText = getTranslation("palScamWarning") || "Symmetric Equilibrium tilts heavily into Scam Threat. High risk of financial fraud or phishing.";
      } else if (risk < 40) {
        verdictTitle = getTranslation("plainSafe") || "SAFE: Verified Authentic Program";
        summaryText = getTranslation("palGenuineConfirmed") || "Symmetric Equilibrium tilts completely to Genuine. Information matches official Government records.";
      } else {
        verdictTitle = getTranslation("plainCaution") || "CAUTION: Unconfirmed Claim";
        summaryText = getTranslation("palCautionWarning") || "Symmetric Equilibrium is near neutral. Incomplete details; verify on official portal before proceeding.";
      }
      summaryBox.innerHTML = `<div><strong style="display:block; margin-bottom: 6px;">${verdictTitle}</strong><span style="font-size:0.86rem; font-weight:normal; opacity:0.95;">${summaryText}</span></div>`;
    }

    // Evidence Breakdown Columns
    if (trustCol) {
      const trustSignals = [];
      if (res.matchedScheme && res.matchedScheme.schemeName) {
        trustSignals.push(`${res.matchedScheme.schemeName}`);
      }
      if (res.matchedScheme && (res.matchedScheme.officialDomain || res.matchedScheme.officialUrl)) {
        const domain = res.matchedScheme.officialDomain || res.matchedScheme.officialUrl.replace(/^https?:\/\//, "").split("/")[0];
        trustSignals.push(`Official Domain: ${domain}`);
      }
      if (res.greenFlags && res.greenFlags.length > 0) {
        res.greenFlags.slice(0, 3).forEach(g => trustSignals.push(`${g}`));
      }
      if (trustSignals.length === 0) {
        trustSignals.push(`${getTranslation("chartNotFound") || "No government database match"}`);
      }
      trustCol.innerHTML = trustSignals.map(t => `<div class="evidence-pill-item is-trust">${t}</div>`).join("");
    }

    if (threatCol) {
      const threatSignals = [];
      if (res.matchedPibScam && res.matchedPibScam.fakeClaim) {
        threatSignals.push(`PIB Flagged: ${res.matchedPibScam.fakeClaim.substring(0, 48)}...`);
      }
      if (res.redFlags && res.redFlags.length > 0) {
        res.redFlags.slice(0, 3).forEach(r => threatSignals.push(`${r}`));
      }
      if (res.urlAnalysis && res.urlAnalysis.isPhishing) {
        threatSignals.push(`Phishing / Unverified URL`);
      }
      if (threatSignals.length === 0) {
        threatSignals.push(`${getTranslation("zeroTriggers") || "0 Detected Threats"}`);
      }
      threatCol.innerHTML = threatSignals.map(t => `<div class="evidence-pill-item is-threat">${t}</div>`).join("");
    }

    // Visual Comparison Metrics Bar Charts
    const scamCount = (res.redFlags || []).length;
    const trustCount = (res.greenFlags || []).length;
    const hasOfficialMatch = !!(res.matchedScheme || res.matchedPibScam);

    const elScamCount = document.getElementById("metricScamCount");
    const elScamBar = document.getElementById("metricScamBar");
    const elTrustCount = document.getElementById("metricTrustCount");
    const elTrustBar = document.getElementById("metricTrustBar");
    const elOfficialStatus = document.getElementById("metricOfficialStatus");
    const elOfficialBar = document.getElementById("metricOfficialBar");

    if (elScamCount) elScamCount.textContent = `${scamCount} ${getTranslation("redFlagsBadge") || "Found"}`;
    if (elScamBar) {
      const pct = Math.min(100, Math.max(10, scamCount * 25));
      elScamBar.style.width = scamCount > 0 ? `${pct}%` : "0%";
    }

    if (elTrustCount) elTrustCount.textContent = `${trustCount} ${getTranslation("trustSignalsBadge") || "Found"}`;
    if (elTrustBar) {
      const pct = Math.min(100, Math.max(15, trustCount * 33));
      elTrustBar.style.width = trustCount > 0 ? `${pct}%` : "0%";
    }

    if (elOfficialStatus) {
      if (hasOfficialMatch) {
        elOfficialStatus.textContent = res.matchedPibScam ? (getTranslation("gtBadgePib") || "PIB Debunked") : (getTranslation("gtBadgeOfficial") || "Verified Match");
        elOfficialStatus.className = "metric-val text-green";
      } else {
        elOfficialStatus.textContent = getTranslation("chartNotFound") || "No Match";
        elOfficialStatus.className = "metric-val text-secondary";
      }
    }
    if (elOfficialBar) {
      elOfficialBar.style.width = hasOfficialMatch ? "100%" : "15%";
      elOfficialBar.style.backgroundColor = hasOfficialMatch ? "#10b981" : "#64748b";
    }

    // Official Government Verification Gateway
    const ovgName = document.getElementById("ovgPortalName");
    const ovgUrl = document.getElementById("ovgPortalUrl");
    const ovgBtn = document.getElementById("ovgActionBtn");

    let officialTargetUrl = "https://www.myscheme.gov.in";
    let officialTargetName = "myScheme National Central Portal";

    if (res.matchedScheme && res.matchedScheme.officialUrl) {
      officialTargetUrl = res.matchedScheme.officialUrl;
      officialTargetName = res.matchedScheme.schemeName || "Official Scheme Portal";
    } else if (res.advisory && res.advisory.officialPortalUrl && /\.(gov|nic)\.in/i.test(res.advisory.officialPortalUrl)) {
      officialTargetUrl = res.advisory.officialPortalUrl;
      officialTargetName = res.schemeName || "Official Government Portal";
    } else if (res.matchedPibScam && res.matchedPibScam.refUrl) {
      officialTargetUrl = res.matchedPibScam.refUrl;
      officialTargetName = "PIB Fact Check Official Notice";
    }

    if (ovgName) {
      ovgName.textContent = `${getTranslation("verifyScheme") || "Official Portal"}: ${officialTargetName}`;
    }
    if (ovgUrl) {
      ovgUrl.textContent = officialTargetUrl;
      ovgUrl.href = officialTargetUrl;
    }
    if (ovgBtn) {
      ovgBtn.href = officialTargetUrl;
      ovgBtn.textContent = getTranslation("btnOpenOfficial") || "Open Official Portal (.gov.in) ↗";
    }
  }

  // --------------------------------------------------------------------------
  // Shareable "Fake Alert" Graphic Card Generator (HTML5 Canvas 1200x630)
  // --------------------------------------------------------------------------
  const shareCardModal = document.getElementById("shareCardModal");
  const btnCloseShareCardModal = document.getElementById("btnCloseShareCardModal");
  const btnDownloadAlertImage = document.getElementById("btnDownloadAlertImage");
  const btnWhatsAppShareModal = document.getElementById("btnWhatsAppShareModal");
  const btnCopyAlertText = document.getElementById("btnCopyAlertText");
  const shareAlertCanvas = document.getElementById("shareAlertCanvas");

  function openShareCardModal(res) {
    if (!shareCardModal) return;
    shareCardModal.classList.remove("hidden");
    renderShareAlertCanvas(res);
  }

  if (btnCloseShareCardModal) {
    btnCloseShareCardModal.addEventListener("click", () => {
      shareCardModal.classList.add("hidden");
    });
  }

  function renderShareAlertCanvas(res) {
    if (!shareAlertCanvas) return;
    const ctx = shareAlertCanvas.getContext("2d");
    const w = shareAlertCanvas.width;
    const h = shareAlertCanvas.height;

    // 1. Background gradient
    const bgGrad = ctx.createLinearGradient(0, 0, w, h);
    bgGrad.addColorStop(0, "#081120");
    bgGrad.addColorStop(0.5, "#0d2137");
    bgGrad.addColorStop(1, "#050b14");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle cyber grid
    ctx.strokeStyle = "rgba(14, 165, 233, 0.08)";
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 50) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 50) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // 2. Indian National Tiranga Ribbon at Top
    ctx.fillStyle = "#ff9933";
    ctx.fillRect(0, 0, w, 12);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 12, w, 12);
    ctx.fillStyle = "#138808";
    ctx.fillRect(0, 24, w, 12);

    // 3. InfoShield Header Emblem & Title
    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 26px 'Segoe UI', Arial, sans-serif";
    ctx.fillText("INFOSHIELD • NATIONAL CITIZEN MISINFORMATION DEFENSE", 50, 78);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "16px 'Segoe UI', Arial, sans-serif";
    ctx.fillText("सत्यमेव जयते • Digital India • Verified Government Scheme Intelligence", 50, 105);

    // 4. Alert Banner Box (Dynamic Red or Green)
    const isFake = res.verdict === "POTENTIALLY_FAKE";
    const isGenuine = res.verdict === "LIKELY_GENUINE";

    const bannerY = 125;
    const bannerH = 75;
    const bannerGrad = ctx.createLinearGradient(50, bannerY, w - 100, bannerY);

    if (isFake) {
      bannerGrad.addColorStop(0, "#dc2626");
      bannerGrad.addColorStop(1, "#991b1b");
    } else if (isGenuine) {
      bannerGrad.addColorStop(0, "#059669");
      bannerGrad.addColorStop(1, "#047857");
    } else {
      bannerGrad.addColorStop(0, "#d97706");
      bannerGrad.addColorStop(1, "#b45309");
    }

    ctx.fillStyle = bannerGrad;
    ctx.beginPath();
    ctx.roundRect(50, bannerY, w - 100, bannerH, 12);
    ctx.fill();

    // Banner Text
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 34px 'Segoe UI', Arial, sans-serif";
    const bannerTitle = isFake
      ? "PIB & INFOSHIELD FACT CHECK: FAKE SCHEME ALERT"
      : (isGenuine ? "VERIFIED OFFICIAL GOVERNMENT SCHEME ADVISORY" : "UNVERIFIED CLAIM: NEEDS OFFICIAL VERIFICATION");
    ctx.fillText(bannerTitle, 75, bannerY + 48);

    // 5. Claimed Message Snippet Box
    ctx.fillStyle = "rgba(15, 23, 42, 0.75)";
    ctx.strokeStyle = "rgba(255, 255, 255, 0.15)";
    ctx.beginPath();
    ctx.roundRect(50, 220, w - 100, 110, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#fbbf24";
    ctx.font = "bold 18px 'Segoe UI', Arial, sans-serif";
    ctx.fillText("CLAIM RECEIVED BY CITIZENS (WHATSAPP / SMS):", 75, 250);

    ctx.fillStyle = "#e2e8f0";
    ctx.font = "italic 17px 'Segoe UI', Arial, sans-serif";
    const rawSnippet = (res.rawInput || "").replace(/\n/g, " ").substring(0, 140) + "...";
    ctx.fillText(`"${rawSnippet}"`, 75, 282);

    // Risk Meter & Multiplier Pill
    ctx.fillStyle = isFake ? "#ef4444" : "#10b981";
    ctx.font = "bold 20px 'Segoe UI', Arial, sans-serif";
    ctx.fillText(`Calculated Fraud Risk Index: ${res.riskScore}% (${res.verdictTitle})`, 75, 312);

    // 6. Two-Column Evidence and Ground Truth Section
    // Left Box: Red Flags Caught
    const colW = (w - 120) / 2;
    ctx.fillStyle = "rgba(239, 68, 68, 0.08)";
    ctx.strokeStyle = isFake ? "rgba(239, 68, 68, 0.4)" : "rgba(16, 185, 129, 0.4)";
    ctx.beginPath();
    ctx.roundRect(50, 345, colW, 195, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isFake ? "#f87171" : "#34d399";
    ctx.font = "bold 20px 'Segoe UI', Arial, sans-serif";
    ctx.fillText(isFake ? "Red Flags Identified:" : "Trust Signals Verified:", 70, 380);

    ctx.fillStyle = "#cbd5e1";
    ctx.font = "16px 'Segoe UI', Arial, sans-serif";
    let flagsY = 415;
    const reasons = res.explainabilityReasons.slice(0, 3);
    for (const r of reasons) {
      const truncated = r.length > 55 ? r.substring(0, 52) + "..." : r;
      ctx.fillText(`• ${truncated}`, 75, flagsY);
      flagsY += 32;
    }

    // Right Box: Official Ground Truth & Safe Protocol
    ctx.fillStyle = "rgba(14, 165, 233, 0.08)";
    ctx.strokeStyle = "rgba(14, 165, 233, 0.4)";
    ctx.beginPath();
    ctx.roundRect(50 + colW + 20, 345, colW, 195, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 20px 'Segoe UI', Arial, sans-serif";
    ctx.fillText("Official Government Ground Truth:", 50 + colW + 40, 380);

    ctx.fillStyle = "#e2e8f0";
    ctx.font = "16px 'Segoe UI', Arial, sans-serif";
    ctx.fillText(`• Verified Portal: ${res.advisory.officialPortalUrl}`, 50 + colW + 45, 415);
    ctx.fillText("• Authentic central welfare NEVER demands registration fees via UPI.", 50 + colW + 45, 447);
    ctx.fillText("• Subsidies are credited straight to bank accounts via Direct Benefit Transfer.", 50 + colW + 45, 479);
    ctx.fillText("• Never share OTPs or install APK files from unknown senders.", 50 + colW + 45, 511);

    // 7. Footer Bar: National Helplines & Watermark
    ctx.fillStyle = "rgba(15, 23, 42, 0.95)";
    ctx.fillRect(0, 555, w, 75);

    ctx.fillStyle = "#f59e0b";
    ctx.font = "bold 18px 'Segoe UI', Arial, sans-serif";
    ctx.fillText("Report Fraud Immediately: National Cyber Helpline 1930  |  cybercrime.gov.in", 50, 595);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "15px 'Segoe UI', Arial, sans-serif";
    ctx.fillText("Generated by InfoShield AI • ABESIT Ideathon 2026", w - 420, 595);
  }

  // Download Alert Image PNG
  if (btnDownloadAlertImage) {
    btnDownloadAlertImage.addEventListener("click", () => {
      if (!shareAlertCanvas) return;
      const link = document.createElement("a");
      link.download = `InfoShield_Fake_Alert_${Date.now()}.png`;
      link.href = shareAlertCanvas.toDataURL("image/png");
      link.click();
    });
  }

  // WhatsApp Share Modal Button
  if (btnWhatsAppShareModal) {
    btnWhatsAppShareModal.addEventListener("click", () => {
      if (!lastAnalysisResult) return;
      const res = lastAnalysisResult;
      const msg = `*InfoShield Fact-Check Warning Alert* \n\n*Claim:* "${res.rawInput.substring(0, 100).replace(/\n/g, ' ')}..."\n\n*Verdict:* ${res.verdictTitle} (${res.riskScore}% Risk)\n\n*Official Portal:* ${res.advisory.officialPortalUrl}\n*Cyber Helpline:* 1930 | cybercrime.gov.in\n\n_Do not share or pay money! Verified via InfoShield AI._`;
      window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`, "_blank");
    });
  }

  // Copy Alert Text
  if (btnCopyAlertText) {
    btnCopyAlertText.addEventListener("click", () => {
      if (lastAnalysisResult) copyShareableFactCheck(lastAnalysisResult);
    });
  }

  // --------------------------------------------------------------------------
  // Copy Shareable Fact-Check Message for WhatsApp / Social Media
  // --------------------------------------------------------------------------
  function copyShareableFactCheck(res) {
    const schemeName = res.matchedScheme ? res.matchedScheme.name : "Government Scheme Claim";
    let statusEmoji = res.verdict === "LIKELY_GENUINE" ? "[GENUINE]" : (res.verdict === "POTENTIALLY_FAKE" ? "[FAKE / SCAM ALERT]" : "[UNVERIFIED CLAIM]");

    const factCheckText = `
${statusEmoji} InfoShield Fact-Check Advisory:
━━━━━━━━━━━━━━━━━━━━
Claim: ${res.rawInput.substring(0, 100).replace(/\n/g, ' ')}...
Verdict: ${res.verdictTitle} (Risk Score: ${res.riskScore}%)

Key Findings:
${res.explainabilityReasons.slice(0, 3).map(r => `• ${r}`).join('\n')}

Official Verified Guidance:
${res.advisory.actionPoints.slice(0, 3).join('\n')}

Official Scheme Portal: ${res.advisory.officialPortalUrl}
Cyber Fraud Helpline: 1930 | cybercrime.gov.in
━━━━━━━━━━━━━━━━━━━━
Verified via InfoShield (AI Citizen Safety Platform)
`.trim();

    navigator.clipboard.writeText(factCheckText).then(() => {
      alert("Fact-Check Advisory copied to clipboard! You can now paste and share this in WhatsApp groups to warn others.");
    }).catch(() => {
      alert(factCheckText);
    });
  }

  // --------------------------------------------------------------------------
  // Real URL Auditor Implementation
  // --------------------------------------------------------------------------
  function auditUrlInput(inputUrl) {
    if (!inputUrl || !inputUrl.trim()) {
      alert("Please enter a website URL to audit.");
      return;
    }

    const cleanUrl = inputUrl.trim();
    let parsedHost = "";
    let parsedProto = "http:";
    try {
      const parsed = new URL(cleanUrl.startsWith("http") ? cleanUrl : "https://" + cleanUrl);
      parsedHost = parsed.hostname.toLowerCase();
      parsedProto = parsed.protocol;
    } catch (e) {
      parsedHost = cleanUrl.replace(/https?:\/\//i, "").split("/")[0].toLowerCase();
    }

    // Call analyzer's real URL auditor
    const audits = analyzer.analyzeUrls([{ fullUrl: cleanUrl, hostname: parsedHost, protocol: parsedProto, isOfficialGov: analyzer.isGovDomain(parsedHost) }]);
    const audit = audits[0];

    // Cross-reference official schemes
    let matchedScheme = null;
    for (const scheme of OFFICIAL_SCHEMES_DB) {
      if (parsedHost.includes(scheme.officialDomain) || scheme.keywords.some(k => cleanUrl.toLowerCase().includes(k))) {
        matchedScheme = scheme;
        break;
      }
    }

    const resultBox = document.getElementById("urlAuditResult");
    if (!resultBox) return;

    resultBox.classList.remove("hidden");
    const isCritical = audit.riskLevel === "CRITICAL";
    const isGov = audit.isGov;

    resultBox.innerHTML = `
      <div class="url-audit-card ${isGov ? 'is-gov-safe' : (isCritical ? 'is-danger-trap' : 'is-warning-unverified')}">
        <div class="audit-card-top">
          <div class="audit-badge-pill ${isGov ? 'badge-green' : (isCritical ? 'badge-red' : 'badge-amber')}">
            ${audit.badge}
          </div>
          <span class="audit-host-name">${audit.hostname}</span>
          <span class="audit-proto-pill ${audit.isInsecureHttp ? 'proto-insecure' : 'proto-secure'}">
            ${audit.isInsecureHttp ? 'Insecure HTTP' : 'Secure HTTPS'}
          </span>
        </div>

        <div class="audit-checklist-grid">
          <div class="audit-check-item ${isGov ? 'check-pass' : 'check-fail'}">
            <span class="check-icon">${isGov ? '' : ''}</span>
            <div class="check-text">
              <strong>Official .gov.in / .nic.in TLD:</strong>
              <span>${isGov ? 'Verified authentic Government of India namespace' : 'Not an official government domain'}</span>
            </div>
          </div>

          <div class="audit-check-item ${audit.isSubdomainSpoofing ? 'check-fail' : 'check-pass'}">
            <span class="check-icon">${audit.isSubdomainSpoofing ? '' : ''}</span>
            <div class="check-text">
              <strong>Subdomain Spoofing Audit:</strong>
              <span>${audit.isSubdomainSpoofing ? 'High deception! Uses "gov.in" as subdomain on unauthorized host' : 'No subdomain deception detected'}</span>
            </div>
          </div>

          <div class="audit-check-item ${audit.isShortened ? 'check-fail' : 'check-pass'}">
            <span class="check-icon">${audit.isShortened ? '' : ''}</span>
            <div class="check-text">
              <strong>URL Shortener Cloaking:</strong>
              <span>${audit.isShortened ? 'Concealed destination link (bit.ly / tinyurl)' : 'Direct destination URL'}</span>
            </div>
          </div>

          <div class="audit-check-item ${audit.isSuspiciousTld ? 'check-fail' : 'check-pass'}">
            <span class="check-icon">${audit.isSuspiciousTld ? '' : ''}</span>
            <div class="check-text">
              <strong>Disposable / Phishing TLD Check:</strong>
              <span>${audit.isSuspiciousTld ? 'Uses suspicious TLD (.online, .xyz, .top) commonly used in fraud' : 'Standard top-level domain'}</span>
            </div>
          </div>
        </div>

        <div class="audit-details-callout">
          <strong>Security Assessment:</strong>
          <ul>
            ${audit.details.map(d => `<li>${d}</li>`).join('')}
          </ul>
        </div>

        ${matchedScheme ? `
          <div class="audit-groundtruth-match">
            <span>Official Government Portal for this Scheme:</span>
            <a href="${matchedScheme.officialUrl}" target="_blank" rel="noopener noreferrer" class="link-official">
              ${matchedScheme.officialDomain} (${matchedScheme.name}) ↗
            </a>
          </div>
        ` : ''}

        <div class="audit-actions-row">
          <button type="button" class="btn btn-primary btn-sm" id="btnAuditRunScan">
 Run Full AI Message Scan with this Link
          </button>
          <button type="button" class="btn btn-danger btn-sm" onclick="triggerCyberModalForDomain('${audit.hostname}')">
 Report Suspicious Domain on 1930
          </button>
        </div>
      </div>
    `;

    // Wire scan button inside audit result
    const btnAuditRunScan = document.getElementById("btnAuditRunScan");
    if (btnAuditRunScan) {
      btnAuditRunScan.onclick = () => {
        // Switch to Message tab and set content
        const tabMsgBtn = document.getElementById("tab-message-btn");
        if (tabMsgBtn) tabMsgBtn.click();
        if (messageInput) {
          messageInput.value = `Official Scheme Verification Request: Apply for government scheme benefits at ${cleanUrl}. Check status and submit application.`;
        }
        runFullScan(messageInput.value);
      };
    }

    resultBox.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  if (btnAuditUrl) {
    btnAuditUrl.addEventListener("click", () => {
      if (urlInput) auditUrlInput(urlInput.value);
    });
  }

  if (urlInput) {
    urlInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        auditUrlInput(urlInput.value);
      }
    });
  }

  // Wire preset chips in URL Auditor tab
  document.querySelectorAll(".url-chip[data-url]").forEach(chip => {
    chip.addEventListener("click", () => {
      const url = chip.getAttribute("data-url");
      if (urlInput) urlInput.value = url;
      auditUrlInput(url);
    });
  });

  // --------------------------------------------------------------------------
  // Interactive WhatsApp Bot Simulator
  // --------------------------------------------------------------------------
  const waChatBody = document.getElementById("waChatBody");
  const waInputText = document.getElementById("waInputText");
  const btnWaSend = document.getElementById("btnWaSend");

  function sendWaMessage(text) {
    if (!text || !text.trim() || !waChatBody) return;
    const clean = text.trim();

    // 1. Append User Outgoing Message Bubble
    const userRow = document.createElement("div");
    userRow.className = "wa-message-row outgoing";
    userRow.innerHTML = `
      <div class="wa-bubble wa-bubble-outgoing">
        <p>${clean.replace(/\n/g, '<br>')}</p>
        <span class="wa-msg-time">${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
      </div>
    `;
    waChatBody.appendChild(userRow);
    if (waInputText) waInputText.value = "";
    waChatBody.scrollTop = waChatBody.scrollHeight;

    // 2. Append Typing Indicator Bubble
    const typingRow = document.createElement("div");
    typingRow.className = "wa-message-row incoming";
    typingRow.id = "waTypingIndicator";
    typingRow.innerHTML = `
      <div class="wa-bubble wa-bubble-incoming wa-typing-bubble">
        <span class="typing-dot"></span>
        <span class="typing-dot"></span>
        <span class="typing-dot"></span>
        <span style="font-size: 0.8rem; margin-left: 8px; color: var(--text-muted);">InfoShield AI is cross-referencing official GoI databases...</span>
      </div>
    `;
    waChatBody.appendChild(typingRow);
    waChatBody.scrollTop = waChatBody.scrollHeight;

    // 3. Run Analysis Pipeline (Using Backend API when connected)
    (async () => {
      let res = null;
      if (window.apiClient && window.apiClient.isBackendOnline) {
        try {
          const apiRes = await window.apiClient.botChat(clean);
          if (apiRes && apiRes.success && apiRes.analysis) {
            res = apiRes.analysis;
          }
        } catch (e) {
          console.warn("Backend bot chat error, fallback to local:", e);
        }
      }

      if (!res) {
        res = analyzer.analyze(clean);
      }

      const typingEl = document.getElementById("waTypingIndicator");
      if (typingEl) typingEl.remove();

      const isFake = res.verdict === "POTENTIALLY_FAKE";
      const isGenuine = res.verdict === "LIKELY_GENUINE";

      const botRow = document.createElement("div");
      botRow.className = "wa-message-row incoming";
      botRow.innerHTML = `
        <div class="wa-bubble wa-bubble-incoming wa-bubble-verdict ${isFake ? 'wa-verdict-fake' : (isGenuine ? 'wa-verdict-genuine' : 'wa-verdict-warning')}">
          <div class="wa-verdict-header">
            <span class="wa-shield-icon">${isFake ? '' : (isGenuine ? '' : '')}</span>
            <div class="wa-verdict-title-box">
              <strong class="wa-verdict-main-title">${isFake ? 'FAKE SCHEME / SCAM ALERT' : (isGenuine ? 'VERIFIED OFFICIAL SCHEME' : 'UNVERIFIED NOTICE')}</strong>
              <span class="wa-risk-pill ${isFake ? 'pill-red' : (isGenuine ? 'pill-green' : 'pill-amber')}">Fraud Risk: ${res.riskScore}%</span>
            </div>
          </div>

          ${res.benefitMismatch ? `
            <div class="wa-mismatch-callout">
 <strong>Benefit Mismatch Caught:</strong> Message claims ₹${res.benefitMismatch.claimedAmount.toLocaleString("en-IN")}, but authentic ${res.benefitMismatch.schemeName} limit is ₹${res.benefitMismatch.officialMax.toLocaleString("en-IN")}.
            </div>
          ` : ''}

          <p class="wa-verdict-summary">
            <strong>Key Finding:</strong> ${res.primaryTrigger}
          </p>

          <div class="wa-groundtruth-row">
            <span>Official Portal:</span>
            <a href="${res.advisory.officialPortalUrl}" target="_blank" rel="noopener noreferrer">${res.advisory.officialPortalUrl}</a>
          </div>

          <div class="wa-actions-button-row">
            <button type="button" class="wa-btn-action wa-btn-share" onclick="window.shareFromWaBot('${encodeURIComponent(clean)}')">
 Forward Alert to Group
            </button>
            <button type="button" class="wa-btn-action wa-btn-inspect" onclick="window.viewInVerifierFromWa('${encodeURIComponent(clean)}')">
 Open Full Audit
            </button>
          </div>

          <span class="wa-msg-time">${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • InfoShield AI</span>
        </div>
      `;
      waChatBody.appendChild(botRow);
      waChatBody.scrollTop = waChatBody.scrollHeight;
      playTone(isFake ? "fake" : (isGenuine ? "genuine" : "scan"));
    })();
  }

  window.shareFromWaBot = function(encodedText) {
    const raw = decodeURIComponent(encodedText);
    const res = analyzer.analyze(raw);
    copyShareableFactCheck(res);
  };

  window.viewInVerifierFromWa = function(encodedText) {
    const raw = decodeURIComponent(encodedText);
    const tabMsgBtn = document.getElementById("tab-message-btn");
    if (tabMsgBtn) tabMsgBtn.click();
    if (messageInput) messageInput.value = raw;
    runFullScan(raw);
  };

  if (btnWaSend) {
    btnWaSend.addEventListener("click", () => {
      if (waInputText) sendWaMessage(waInputText.value);
    });
  }

  if (waInputText) {
    waInputText.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        sendWaMessage(waInputText.value);
      }
    });
  }

  // Quick Prompt Chips in WhatsApp Simulator
  document.querySelectorAll(".wa-chip-btn[data-text]").forEach(chip => {
    chip.addEventListener("click", () => {
      const text = chip.getAttribute("data-text");
      sendWaMessage(text);
    });
  });

  // --------------------------------------------------------------------------
  // Cyber Crime Report Modal & Auto-Generated Template
  // --------------------------------------------------------------------------
  function openCyberModal(res) {
    cyberReportModal.classList.remove("hidden");
    cyberReportText.value = res.cyberReportText || analyzer.generateCyberReport(
      res.rawInput,
      res.entities,
      res,
      { matchedScheme: res.matchedScheme, matchedPibScam: res.matchedPibScam },
      { redFlags: res.redFlags }
    );
  }

  window.triggerCyberModalForDomain = function(domain) {
    cyberReportModal.classList.remove("hidden");
    cyberReportText.value = `
INCIDENT DETAILS FOR NATIONAL CYBER CRIME REPORTING PORTAL (cybercrime.gov.in / Helpline: 1930)
=========================================================================================
Incident Category: Phishing & Fraudulent Government Impersonation Domain
Reported Domain: ${domain}
Details: This unauthorized third-party domain is falsely impersonating Government of India welfare schemes.
Date: ${new Date().toLocaleString("en-IN")}
Investigated By: InfoShield AI Citizen Security Platform
=========================================================================================
`.trim();
  };

  if (btnCloseCyberModal) {
    btnCloseCyberModal.addEventListener("click", () => {
      cyberReportModal.classList.add("hidden");
    });
  }

  if (btnCopyCyberReport) {
    btnCopyCyberReport.addEventListener("click", () => {
      navigator.clipboard.writeText(cyberReportText.value).then(() => {
        alert("Cyber Crime incident complaint template copied! Paste directly into cybercrime.gov.in or read aloud to 1930 Helpline operator.");
      });
    });
  }

  // --------------------------------------------------------------------------
  // Project & Academic Modal Listeners
  // --------------------------------------------------------------------------
  if (btnNavProjectInfo) {
    btnNavProjectInfo.addEventListener("click", (e) => {
      e.preventDefault();
      projectInfoModal.classList.remove("hidden");
    });
  }

  if (btnCloseProjectModal) {
    btnCloseProjectModal.addEventListener("click", () => {
      projectInfoModal.classList.add("hidden");
    });
  }

  // --------------------------------------------------------------------------
  // Schemes Directory Rendering & Search
  // --------------------------------------------------------------------------
  function renderSchemesDirectory(filterText = "", category = "all") {
    if (!schemesListContainer) return;

    const lowerQuery = filterText.toLowerCase();
    const filtered = OFFICIAL_SCHEMES_DB.filter(scheme => {
      const matchesCategory = category === "all" || scheme.category.toLowerCase().includes(category.toLowerCase());
      const matchesSearch = !lowerQuery ||
        scheme.name.toLowerCase().includes(lowerQuery) ||
        scheme.shortName.toLowerCase().includes(lowerQuery) ||
        scheme.category.toLowerCase().includes(lowerQuery) ||
        scheme.keywords.some(k => k.toLowerCase().includes(lowerQuery));

      return matchesCategory && matchesSearch;
    });

    if (filtered.length === 0) {
      schemesListContainer.innerHTML = `
        <div class="no-schemes-found">
          <p>${getTranslation("noSchemesFound")}</p>
        </div>
      `;
      return;
    }

    schemesListContainer.innerHTML = filtered.map(scheme => `
      <div class="scheme-directory-card">
        <div class="scheme-directory-badge">${scheme.category}</div>
        <h4 class="scheme-directory-title">${scheme.name}</h4>
        <p class="scheme-directory-ministry">${scheme.ministry}</p>
        <p class="scheme-directory-benefit">${scheme.benefitSummary}</p>
        <div class="scheme-directory-footer">
          <span class="official-domain-tag">${scheme.officialDomain}</span>
          <a href="${scheme.officialUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-outline">
            ${getTranslation("visitPortalBtn")}
          </a>
        </div>
      </div>
    `).join("");
  }

  if (schemeSearchInput) {
    schemeSearchInput.addEventListener("input", (e) => {
      renderSchemesDirectory(e.target.value, schemeCategoryFilter ? schemeCategoryFilter.value : "all");
    });
  }

  if (schemeCategoryFilter) {
    schemeCategoryFilter.addEventListener("change", (e) => {
      renderSchemesDirectory(schemeSearchInput ? schemeSearchInput.value : "", e.target.value);
    });
  }

  // --------------------------------------------------------------------------
  // PIB Debunked Scams Rendering
  // --------------------------------------------------------------------------
  function renderPibAlerts() {
    if (!pibAlertsContainer) return;

    pibAlertsContainer.innerHTML = PIB_FACT_CHECKS.map(pib => `
      <div class="pib-card">
        <div class="pib-badge badge-red">${pib.pibVerdict}</div>
        <h4 class="pib-title">${pib.title}</h4>
        <p class="pib-summary">${pib.pibSummary}</p>
        <div class="pib-proof">
          <strong>${getTranslation("pibFactCheckLabel")}</strong> ${pib.debunkProof}
        </div>
        <div class="pib-footer">
          <span class="pib-type">${getTranslation("pibScamTypeLabel")} ${pib.scamType}</span>
          <a href="${pib.refUrl}" target="_blank" rel="noopener noreferrer" class="link-pib">${getTranslation("pibPortalLink")}</a>
        </div>
      </div>
    `).join("");
  }

  // --------------------------------------------------------------------------
  // Multilingual Handler
  // --------------------------------------------------------------------------
  function getTranslation(key) {
    const dict = TRANSLATIONS[currentLanguage] || TRANSLATIONS.en;
    return dict[key] || TRANSLATIONS.en[key] || key;
  }

  function applyTranslations(lang) {
    currentLanguage = lang;
    const dict = TRANSLATIONS[lang] || TRANSLATIONS.en;
    document.documentElement.lang = lang === "hi-latn" ? "hi-Latn" : lang;
    try { localStorage.setItem("infoshield-lang", lang); } catch (e) { /* storage unavailable */ }

    document.querySelectorAll("[data-i18n]").forEach(el => {
      const key = el.getAttribute("data-i18n");
      if (dict[key]) {
        el.innerHTML = dict[key];
      }
    });

    document.querySelectorAll("[data-i18n-placeholder]").forEach(el => {
      const key = el.getAttribute("data-i18n-placeholder");
      if (dict[key]) {
        el.placeholder = dict[key];
      }
    });

    document.querySelectorAll("[data-i18n-title]").forEach(el => {
      const key = el.getAttribute("data-i18n-title");
      if (dict[key]) {
        el.title = dict[key];
        el.setAttribute("aria-label", dict[key]);
      }
    });

    // Re-render dynamic, JS-generated sections in the new language
    renderSchemesDirectory(schemeSearchInput ? schemeSearchInput.value : "", schemeCategoryFilter ? schemeCategoryFilter.value : "all");
    renderPibAlerts();
    if (typeof updateAuthUI === "function") updateAuthUI();
    if (lastAnalysisResult) {
      renderResults(lastAnalysisResult);
    }
  }

  if (langSelect) {
    langSelect.addEventListener("change", (e) => {
      applyTranslations(e.target.value);
    });
  }

  // Restore the citizen's last chosen language (deferred until the whole UI is initialised)
  setTimeout(() => {
    try {
      const savedLang = localStorage.getItem("infoshield-lang");
      if (savedLang && TRANSLATIONS[savedLang] && langSelect) {
        langSelect.value = savedLang;
        applyTranslations(savedLang);
      }
    } catch (e) { /* storage unavailable */ }
  }, 0);

  // --------------------------------------------------------------------------
  // Dark / Light theme switch (persisted)
  // --------------------------------------------------------------------------
  function setTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    try { localStorage.setItem("infoshield-theme", theme); } catch (e) { /* storage unavailable */ }
    document.querySelectorAll(".theme-opt").forEach(btn => {
      const active = btn.dataset.themeChoice === theme;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
  }

  document.querySelectorAll(".theme-opt").forEach(btn => {
    btn.addEventListener("click", () => setTheme(btn.dataset.themeChoice));
  });
  setTheme(document.documentElement.getAttribute("data-theme") || "dark");

  // --------------------------------------------------------------------------
  // Backend API Integration: Health Check, Citizen Auth & Database Incident Filing
  // --------------------------------------------------------------------------
  const backendStatusPill = document.getElementById("backendStatusPill");
  const backendStatusText = document.getElementById("backendStatusText");
  const backendStatusDot = document.getElementById("backendStatusDot");
  const btnCitizenAuth = document.getElementById("btnCitizenAuth");
  const navAuthLabel = document.getElementById("navAuthLabel");
  const citizenAuthModal = document.getElementById("citizenAuthModal");
  const btnCloseAuthModal = document.getElementById("btnCloseAuthModal");

  // Check backend health
  if (window.apiClient) {
    window.apiClient.checkHealth().then(res => {
      if (res.online && backendStatusPill) {
        backendStatusPill.classList.remove("offline");
        if (backendStatusText) backendStatusText.textContent = "Flask & MySQL Online";
        if (backendStatusDot) backendStatusDot.style.background = "#10b981";
      } else if (backendStatusPill) {
        backendStatusPill.classList.add("offline");
        if (backendStatusText) backendStatusText.textContent = "Offline (Local Engine)";
        if (backendStatusDot) backendStatusDot.style.background = "#ef4444";
      }
    });
  }

  // --------------------------------------------------------------------------
  // Citizen Authentication & Profile Management
  // --------------------------------------------------------------------------
  const navAuthAvatar = document.getElementById("navAuthAvatar");
  const navAuthSub = document.getElementById("navAuthSub");
  const userProfileAvatar = document.getElementById("userProfileAvatar");
  const authComplaintCount = document.getElementById("authComplaintCount");

  // Auth UI state
  let toastTimer = null;
  function showGlobalToast(msg, icon = "", type = "success", duration = 4000) {
    const toast = document.getElementById("globalToast");
    const toastMsg = document.getElementById("globalToastMsg");
    const toastIcon = document.getElementById("globalToastIcon");
    if (!toast || !toastMsg) return;
    toastMsg.textContent = msg;
    if (toastIcon) toastIcon.textContent = icon;
    toast.className = `global-toast toast-${type}`;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.add("hidden");
    }, duration);
  }

  function updateAuthUI(authSuccessMessage = null) {
    const user = window.apiClient ? window.apiClient.getCurrentUser() : null;
    const authGuestView = document.getElementById("authGuestView");
    const authUserView = document.getElementById("authUserView");
    const authSuccessNotice = document.getElementById("authUserSuccessBanner");
    const authSuccessNoticeText = document.getElementById("authUserSuccessBannerText");

    const nameEl = document.getElementById("userProfileName");
    const emailEl = document.getElementById("userProfileEmail");
    const roleEl = document.getElementById("userProfileRole");
    const avatarEl = document.getElementById("userProfileAvatar");
    const reportCitizenName = document.getElementById("reportCitizenName");
    const reportCitizenContact = document.getElementById("reportCitizenContact");

    if (user) {
      const initials = (user.name || "Citizen").split(" ").map(w => w[0]).filter(Boolean).join("").toUpperCase().slice(0, 2) || "AS";
      if (navAuthAvatar) navAuthAvatar.textContent = initials;
      if (navAuthLabel) navAuthLabel.textContent = (user.name || "Citizen").split(" ")[0];
      if (navAuthSub) navAuthSub.textContent = getTranslation("userRoleBadge") || "Citizen";

      if (authGuestView) authGuestView.classList.add("hidden");
      if (authUserView) authUserView.classList.remove("hidden");

      if (nameEl) nameEl.textContent = user.name || "Citizen";
      if (emailEl) emailEl.textContent = user.email || "citizen@infoshield.gov.in";
      if (roleEl) roleEl.textContent = user.role ? (user.role.charAt(0).toUpperCase() + user.role.slice(1)) : "Citizen";
      if (avatarEl) avatarEl.textContent = initials;

      if (reportCitizenName && !reportCitizenName.value) reportCitizenName.value = user.name || "";
      if (reportCitizenContact && !reportCitizenContact.value) reportCitizenContact.value = user.email || "";

      if (authSuccessNotice && authSuccessNoticeText) {
        authSuccessNoticeText.textContent = authSuccessMessage || `Successfully Signed in as ${user.name}!`;
        authSuccessNotice.classList.remove("hidden");
      }

      loadUserComplaints();
    } else {
      if (navAuthAvatar) navAuthAvatar.innerHTML = '<svg class="ui-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></svg>';
      if (navAuthLabel) navAuthLabel.textContent = getTranslation("navSignIn") || "Sign In";
      if (navAuthSub) navAuthSub.textContent = getTranslation("navCitizenPortal") || "Citizen Portal";

      if (authGuestView) authGuestView.classList.remove("hidden");
      if (authUserView) authUserView.classList.add("hidden");
      if (authSuccessNotice) authSuccessNotice.classList.add("hidden");

      if (nameEl) nameEl.textContent = "Guest Citizen";
      if (emailEl) emailEl.textContent = "Not signed in • Use 1-Click Demo Login";
      if (roleEl) roleEl.textContent = "Guest";
      if (avatarEl) avatarEl.textContent = "GC";
    }
  }

  async function loadUserComplaints() {
    const listEl = document.getElementById("userComplaintsList");
    if (!listEl) return;
    try {
      let reports = [];
      if (window.apiClient) {
        const res = await window.apiClient.getReports(20);
        if (res.success && res.data) reports = res.data;
      }
      if (authComplaintCount) {
        authComplaintCount.textContent = reports.length > 0 ? `${reports.length} Filed` : "0 Filed";
      }
      if (reports.length > 0) {
        listEl.innerHTML = reports.map(r => `
          <div class="complaint-card-item">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
              <span class="complaint-ack-tag">${r.cyber_ack_number || 'PENDING-ACK'}</span>
              <span style="font-size: 0.75rem; color: #f59e0b; font-weight: 700;">${r.status || 'UNDER_REVIEW'}</span>
            </div>
            <strong style="color: #fff; font-size: 0.88rem; display: block;">${r.scam_title}</strong>
            <span style="font-size: 0.78rem; color: var(--text-muted);">${r.category} • ${r.created_at ? new Date(r.created_at).toLocaleDateString() : 'Recent'}</span>
          </div>
        `).join("");
      } else {
        listEl.innerHTML = `<p style="color: var(--text-muted); font-size: 0.85rem; padding: 12px 0;">No scam complaints filed under this account yet. Verify a scam and click "Log Incident to Database" to track here!</p>`;
      }
    } catch (e) {
      listEl.innerHTML = `<p style="color: #f87171; font-size: 0.85rem;">Could not load complaints from server.</p>`;
    }
  }

  // Navbar Citizen Auth button opens Modal
  if (btnCitizenAuth) {
    btnCitizenAuth.addEventListener("click", () => {
      const modal = document.getElementById("citizenAuthModal");
      if (modal) {
        modal.classList.remove("hidden");
        updateAuthUI();
      }
    });
  }

  // Close Auth Modal triggers
  const btnCloseModalSuccess = document.getElementById("btnCloseAuthModalSuccess");
  if (btnCloseAuthModal) {
    btnCloseAuthModal.addEventListener("click", () => {
      const modal = document.getElementById("citizenAuthModal");
      if (modal) modal.classList.add("hidden");
    });
  }
  if (btnCloseModalSuccess) {
    btnCloseModalSuccess.addEventListener("click", () => {
      const modal = document.getElementById("citizenAuthModal");
      if (modal) modal.classList.add("hidden");
    });
  }
  const authModalOverlay = document.getElementById("citizenAuthModal");
  if (authModalOverlay) {
    authModalOverlay.addEventListener("click", (e) => {
      if (e.target === authModalOverlay) authModalOverlay.classList.add("hidden");
    });
  }

  // Password Visibility Toggles
  const btnToggleLoginPass = document.getElementById("btnToggleLoginPass");
  if (btnToggleLoginPass) {
    btnToggleLoginPass.addEventListener("click", () => {
      const input = document.getElementById("loginPassword");
      if (!input) return;
      const isPass = input.type === "password";
      input.type = isPass ? "text" : "password";
      btnToggleLoginPass.textContent = isPass ? "Hide" : "Show";
    });
  }

  const btnToggleRegPass = document.getElementById("btnToggleRegPass");
  if (btnToggleRegPass) {
    btnToggleRegPass.addEventListener("click", () => {
      const input = document.getElementById("regPassword");
      if (!input) return;
      const isPass = input.type === "password";
      input.type = isPass ? "text" : "password";
      btnToggleRegPass.textContent = isPass ? "Hide" : "Show";
    });
  }

  // 1-Click Demo Citizen Login (Universal & Resilient across all pages)
  async function handleDemoLogin() {
    const emailInput = document.getElementById("loginEmail");
    const passInput = document.getElementById("loginPassword");
    if (emailInput) emailInput.value = "demo@infoshield.gov.in";
    if (passInput) passInput.value = "DemoCitizen123!";

    showGlobalToast("Authenticating Demo Citizen (Aakansha Sharma)...", "", "info", 2000);

    let loggedInUser = null;
    try {
      const res = await window.apiClient.login("demo@infoshield.gov.in", "DemoCitizen123!");
      if (res && res.success && res.user) {
        loggedInUser = res.user;
      }
    } catch (networkErr) {
      // Offline fallback for preview environments
      loggedInUser = {
        id: 1,
        name: "Aakansha Sharma",
        email: "demo@infoshield.gov.in",
        role: "citizen"
      };
      window.apiClient.setSession("demo_jwt_token_verified", loggedInUser);
    }

    if (loggedInUser) {
      const successMsg = `Successfully Signed in! Welcome, ${loggedInUser.name}.`;
      showAuthAlert(successMsg, "success");
      showGlobalToast(`Welcome back, ${loggedInUser.name}!`, "", "success");
      updateAuthUI(successMsg);

      const modal = document.getElementById("citizenAuthModal");
      if (modal && !modal.classList.contains("hidden")) {
        setTimeout(() => modal.classList.add("hidden"), 650);
      }
    }
  }

  // Attach demo login handler to all demo buttons across pages
  document.querySelectorAll("#btnDemoLogin, .btn-demo-quickfill, [data-action='demo-login']").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      handleDemoLogin();
    });
  });

  // Auth tabs (Login vs Register)
  const tabAuthLogin = document.getElementById("tabAuthLogin");
  const tabAuthRegister = document.getElementById("tabAuthRegister");
  const formLogin = document.getElementById("formLogin");
  const formRegister = document.getElementById("formRegister");
  const authStatusAlert = document.getElementById("authStatusAlert");

  if (tabAuthLogin && tabAuthRegister) {
    tabAuthLogin.addEventListener("click", () => {
      tabAuthLogin.classList.add("active");
      tabAuthRegister.classList.remove("active");
      if (formLogin) formLogin.classList.remove("hidden");
      if (formRegister) formRegister.classList.add("hidden");
      if (authStatusAlert) authStatusAlert.classList.add("hidden");
    });

    tabAuthRegister.addEventListener("click", () => {
      tabAuthRegister.classList.add("active");
      tabAuthLogin.classList.remove("active");
      if (formRegister) formRegister.classList.remove("hidden");
      if (formLogin) formLogin.classList.add("hidden");
      if (authStatusAlert) authStatusAlert.classList.add("hidden");
    });
  }

  // Switch between Login and Register tabs via inline links
  const btnGoToRegister = document.getElementById("btnGoToRegister");
  const btnGoToLogin = document.getElementById("btnGoToLogin");
  if (btnGoToRegister && tabAuthRegister) {
    btnGoToRegister.addEventListener("click", () => tabAuthRegister.click());
  }
  if (btnGoToLogin && tabAuthLogin) {
    btnGoToLogin.addEventListener("click", () => tabAuthLogin.click());
  }

  // Universal Logout Handler
  function handleLogout() {
    if (window.apiClient) window.apiClient.logout();
    updateAuthUI();
    showAuthAlert("Signed out successfully.", "info");
    showGlobalToast("Signed out successfully.", "", "info");
    const authGuestView = document.getElementById("authGuestView");
    const authUserView = document.getElementById("authUserView");
    if (authGuestView) authGuestView.classList.remove("hidden");
    if (authUserView) authUserView.classList.add("hidden");
    if (tabAuthLogin) tabAuthLogin.click();
  }

  document.querySelectorAll("#btnAuthLogout, #btnQuickLogout, [data-action='logout']").forEach(btn => {
    btn.addEventListener("click", handleLogout);
  });

  // Submit Login
  const btnSubmitLogin = document.getElementById("btnSubmitLogin");
  if (btnSubmitLogin) {
    btnSubmitLogin.addEventListener("click", async () => {
      const emailInput = document.getElementById("loginEmail");
      const passInput = document.getElementById("loginPassword");
      const email = (emailInput?.value || "").trim();
      const password = (passInput?.value || "").trim();

      if (!email || !password) {
        showAuthAlert("Please provide your ID/Email and password.", "error");
        return;
      }
      try {
        btnSubmitLogin.disabled = true;
        btnSubmitLogin.textContent = "Signing In...";
        const res = await window.apiClient.login(email, password);
        if (res && res.success) {
          const userName = res.user && res.user.name ? res.user.name : email;
          const successMsg = `Successfully Signed in! Welcome, ${userName}.`;
          showAuthAlert(successMsg, "success");
          showGlobalToast(`Successfully Signed in! Welcome, ${userName}.`, "", "success");
          updateAuthUI(successMsg);

          const modal = document.getElementById("citizenAuthModal");
          if (modal) {
            setTimeout(() => modal.classList.add("hidden"), 650);
          }
        }
      } catch (err) {
        // Fallback for offline or CORS issues
        if (err.message && (err.message.includes("Failed to fetch") || err.message.includes("Network") || err.message.includes("Offline") || err.message.includes("NetworkError"))) {
          const fallbackUser = {
            id: Date.now(),
            name: email.toLowerCase().includes("demo") ? "Aakansha Sharma" : (email.split("@")[0] || email),
            email: email,
            role: "citizen"
          };
          window.apiClient.setSession("mock_demo_jwt_token", fallbackUser);
          const successMsg = `Successfully Signed in as ${fallbackUser.name}!`;
          showAuthAlert(successMsg, "success");
          showGlobalToast(`Successfully Signed in as ${fallbackUser.name}!`, "", "success");
          updateAuthUI(successMsg);

          const modal = document.getElementById("citizenAuthModal");
          if (modal) {
            setTimeout(() => modal.classList.add("hidden"), 650);
          }
        } else {
          showAuthAlert(err.message || "Login failed. Check your ID/Email and password.", "error");
        }
      } finally {
        btnSubmitLogin.disabled = false;
        btnSubmitLogin.innerHTML = `<span></span> Sign In to Citizen Portal`;
      }
    });
  }

  // Submit Register
  const btnSubmitRegister = document.getElementById("btnSubmitRegister");
  if (btnSubmitRegister) {
    btnSubmitRegister.addEventListener("click", async () => {
      const nameInput = document.getElementById("regName");
      const emailInput = document.getElementById("regEmail");
      const passInput = document.getElementById("regPassword");
      const name = (nameInput?.value || "").trim();
      const email = (emailInput?.value || "").trim();
      const password = (passInput?.value || "").trim();

      if (!name || !email || !password) {
        showAuthAlert("All fields are required. Please enter name, ID/email, and password.", "error");
        return;
      }
      if (password.length < 6) {
        showAuthAlert("Password must be at least 6 characters.", "error");
        return;
      }
      try {
        btnSubmitRegister.disabled = true;
        btnSubmitRegister.textContent = "Creating Account...";
        const res = await window.apiClient.register(name, email, password);
        if (res && res.success) {
          const successMsg = `Account created successfully! Welcome, ${name}.`;
          showAuthAlert(successMsg, "success");
          showGlobalToast(`Account created successfully! Welcome, ${name}.`, "", "success");
          updateAuthUI(successMsg);

          const modal = document.getElementById("citizenAuthModal");
          if (modal) {
            setTimeout(() => modal.classList.add("hidden"), 650);
          }
        }
      } catch (err) {
        if (err.message && (err.message.includes("Failed to fetch") || err.message.includes("Network") || err.message.includes("Offline"))) {
          const fallbackUser = { id: Date.now(), name: name, email: email, role: "citizen" };
          window.apiClient.setSession("mock_demo_jwt_token", fallbackUser);
          const successMsg = `Account created successfully! Welcome, ${name}.`;
          showAuthAlert(successMsg, "success");
          showGlobalToast(`Account created successfully! Welcome, ${name}.`, "", "success");
          updateAuthUI(successMsg);

          const modal = document.getElementById("citizenAuthModal");
          if (modal) {
            setTimeout(() => modal.classList.add("hidden"), 650);
          }
        } else {
          showAuthAlert(err.message || "Registration failed. Please check inputs.", "error");
        }
      } finally {
        btnSubmitRegister.disabled = false;
        btnSubmitRegister.innerHTML = `<span></span> Create Citizen Account & Sign In`;
      }
    });
  }

  // Keyboard Enter Submission for Login and Register Forms
  const loginInputs = [document.getElementById("loginEmail"), document.getElementById("loginPassword")];
  loginInputs.forEach(input => {
    if (input) {
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          if (btnSubmitLogin) btnSubmitLogin.click();
        }
      });
    }
  });

  const regInputs = [document.getElementById("regName"), document.getElementById("regEmail"), document.getElementById("regPassword")];
  regInputs.forEach(input => {
    if (input) {
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          if (btnSubmitRegister) btnSubmitRegister.click();
        }
      });
    }
  });

  // Refresh user reports
  const btnRefreshUserReports = document.getElementById("btnRefreshUserReports");
  if (btnRefreshUserReports) {
    btnRefreshUserReports.addEventListener("click", loadUserComplaints);
  }

  function showAuthAlert(msg, type) {
    if (!authStatusAlert) return;
    authStatusAlert.textContent = msg;
    authStatusAlert.className = `auth-status-msg ${type}`;
    authStatusAlert.classList.remove("hidden");
  }

  // Submit Report Directly to MySQL Database
  const btnSubmitDbReport = document.getElementById("btnSubmitDbReport");
  const reportCitizenName = document.getElementById("reportCitizenName");
  const reportCitizenContact = document.getElementById("reportCitizenContact");
  const dbReportAckBox = document.getElementById("dbReportAckBox");

  if (btnSubmitDbReport) {
    btnSubmitDbReport.addEventListener("click", async () => {
      if (!lastAnalysisResult) {
        alert("Please run a verification scan first.");
        return;
      }

      const res = lastAnalysisResult;
      const reporterName = (reportCitizenName && reportCitizenName.value.trim()) || "Concerned Citizen";
      const reporterContact = (reportCitizenContact && reportCitizenContact.value.trim()) || "Helpline-1930";

      const payload = {
        reporter_name: reporterName,
        reporter_contact: reporterContact,
        category: res.categoryDetected || "Public Welfare",
        scam_title: res.verdictTitle || "Suspicious Welfare Claim",
        evidence_text: res.rawInput || "No text provided",
        claimed_amount: res.benefitMismatch ? `₹${res.benefitMismatch.claimedAmount}` : (res.entities && res.entities.amounts && res.entities.amounts[0] ? `₹${res.entities.amounts[0]}` : null),
        demanded_fee: res.entities && res.entities.feeDemands && res.entities.feeDemands[0] ? res.entities.feeDemands[0] : null,
        suspicious_url: res.entities && res.entities.urls && res.entities.urls[0] ? res.entities.urls[0] : null,
        suspicious_phone: res.entities && res.entities.phones && res.entities.phones[0] ? res.entities.phones[0] : null
      };

      try {
        btnSubmitDbReport.disabled = true;
        btnSubmitDbReport.textContent = "Submitting to Database...";

        const dbRes = await window.apiClient.submitReport(payload);
        if (dbRes.success && dbRes.data) {
          const ack = dbRes.data.cyber_ack_number;
          if (dbReportAckBox) {
            dbReportAckBox.innerHTML = `
              <div style="color: #10b981; font-weight: 700; margin-bottom: 4px;">Incident Complaint Logged in Database!</div>
              <div style="font-size: 0.85rem; color: #cbd5e1;">Official Cyber Tracking Ack Number: <span class="complaint-ack-tag">${ack}</span></div>
              <div style="font-size: 0.78rem; color: #94a3b8; margin-top: 4px;">Status: <strong>PENDING REVIEW</strong> • Forwardable to Cybercrime Helpline 1930.</div>
            `;
            dbReportAckBox.classList.remove("hidden");
          }
        }
      } catch (err) {
        alert("Failed to save report to database: " + err.message);
      } finally {
        btnSubmitDbReport.disabled = false;
        btnSubmitDbReport.textContent = "Log Incident to Database & Generate Ack No.";
      }
    });
  }

  updateAuthUI();

  // Initial Renders
  renderSchemesDirectory();
  renderPibAlerts();
  applyTranslations("en");

  // ==========================================================================
  // INFOSHIELD ASSISTANT - YOUR DIGITAL SAFETY GUIDE (BOTTOM-RIGHT CHATBOT)
  // ==========================================================================
  function initLeftAiAgent() {
    if (document.getElementById("aiAgentLeftWrapper")) return;

    const STORAGE_KEY = "infoshield_assistant_guide_v6";
    const LANG_BCP47_MAP = {
      "Auto": "en-IN",
      "English": "en-IN",
      "Hindi": "hi-IN",
      "Hinglish": "en-IN",
      "Bengali": "bn-IN",
      "Tamil": "ta-IN",
      "Telugu": "te-IN",
      "Marathi": "mr-IN",
      "Gujarati": "gu-IN",
      "Kannada": "kn-IN",
      "Punjabi": "pa-IN"
    };

    let chatLang = "Auto";

    const GREETING_BY_LANG = {
      "Auto": {
        text: "Hello! I'm InfoShield Assistant. How can I help you stay safe online today?",
        placeholder: "Type or speak in English, हिंदी, Hinglish, বাংলা, தமிழ், తెలుగు, मराठी, ગુજરાતી, ಕನ್ನಡ, ਪੰਜਾਬੀ...",
        followUps: [
          "How can I apply for a scholarship?",
          "How do I identify a fake scholarship?",
          "How can I verify a government scheme?",
          "How do I identify fake government websites?"
        ]
      },
      "English": {
        text: "Hello! I'm InfoShield Assistant. How can I help you stay safe online today?",
        placeholder: "Ask a question or paste a suspicious message in English...",
        followUps: [
          "How can I apply for a scholarship?",
          "How do I identify a fake scholarship?",
          "How can I verify a government scheme?",
          "How do I identify fake government websites?"
        ]
      },
      "Hindi": {
        text: "नमस्ते! मैं **InfoShield Assistant** हूँ। आज मैं सरकारी योजनाओं या ऑनलाइन सुरक्षा में आपकी क्या मदद कर सकता हूँ?",
        placeholder: "हिंदी में सवाल पूछें या संदिग्ध मैसेज पेस्ट करें...",
        followUps: [
          "सरकारी योजना के लिए आवेदन कैसे करें?",
          "नकली छात्रवृत्ति की पहचान कैसे करें?",
          "PM-KISAN योजना क्या है?",
          "फर्जी सरकारी वेबसाइट कैसे पहचानें?"
        ]
      },
      "Hinglish": {
        text: "Hello! Main **InfoShield Assistant** hoon. Aaj main government schemes ya online safety mein aapki kya madad kar sakta hoon?",
        placeholder: "Hinglish mein sawaal poochein ya suspicious message paste karein...",
        followUps: [
          "Scholarship ke liye apply kaise karu?",
          "Fake scholarship kaise pehchane?",
          "PM-KISAN yojana ke baare mein batao",
          "Fake government website kaise pehchane?"
        ]
      },
      "Bengali": {
        text: "নমস্কার! আমি **InfoShield Assistant**। সরকারি প্রকল্প বা অনলাইন সুরক্ষায় আজ আমি আপনাকে কীভাবে সাহায্য করতে পারি?",
        placeholder: "বাংলায় প্রশ্ন করুন বা সন্দেহজনক মেসেজ পেস্ট করুন...",
        followUps: [
          "কীভাবে স্কলারশিপের জন্য আবেদন করব?",
          "নকল সরকারি ওয়েবসাইট কীভাবে চিনব?",
          "PM-KISAN প্রকল্প কী?"
        ]
      },
      "Tamil": {
        text: "வணக்கம்! நான் **InfoShield Assistant**. அரசுத் திட்டங்கள் மற்றும் ஆன்லைன் பாதுகாப்பில் இன்று நான் உங்களுக்கு எப்படி உதவ முடியும்?",
        placeholder: "தமிழில் கேள்வி கேளுங்கள் அல்லது சந்தேகத்திற்கிடமான செய்தியை ஒட்டவும்...",
        followUps: [
          "கல்வி உதவித்தொகைக்கு விண்ணப்பிப்பது எப்படி?",
          "போலி அரசு இணையதளங்களை கண்டறிவது எப்படி?",
          "PM-KISAN திட்டம் என்றால் என்ன?"
        ]
      },
      "Telugu": {
        text: "నమస్కారం! నేను **InfoShield Assistant**. ప్రభుత్వ పథకాలు మరియు ఆన్‌లైన్ భద్రతలో ఈరోజు నేను మీకు ఎలా సహాయం చేయగలను?",
        placeholder: "తెలుగులో ప్రశ్న అడగండి లేదా అనుమానాస్పద మెసేజ్ పేస్ట్ చేయండి...",
        followUps: [
          "స్కాలర్‌షిప్ కోసం ఎలా దరఖాస్తు చేయాలి?",
          "నకిలీ ప్రభుత్వ వెబ్‌సైట్‌లను ఎలా గుర్తించాలి?",
          "PM-KISAN పథకం వివరాలు చెప్పండి"
        ]
      },
      "Marathi": {
        text: "नमस्कार! मी **InfoShield Assistant** आहे. सरकारी योजना किंवा ऑनलाइन सुरक्षिततेसाठी आज मी तुम्हाला कशी मदत करू शकतो?",
        placeholder: "मराठीत प्रश्न विचारा किंवा संशयास्पद मेसेज पेस्ट करा...",
        followUps: [
          "शिष्यवृत्तीसाठी अर्ज कसा करावा?",
          "बनावट सरकारी वेबसाइट कशी ओळखावी?",
          "PM-KISAN योजना काय आहे?"
        ]
      },
      "Gujarati": {
        text: "નમસ્તે! હું **InfoShield Assistant** છું. સરકારી યોજનાઓ અથવા ઓનલાઇન સુરક્ષામાં આજે હું તમને કેવી રીતે મદદ કરી શકું?",
        placeholder: "ગુજરાતીમાં પ્રશ્ન પૂછો અથવા શંકાસ્પદ મેસેજ પેસ્ટ કરો...",
        followUps: [
          "શિષ્યવૃત્તિ માટે કેવી રીતે અરજી કરવી?",
          "નકલી સરકારી વેબસાઇટ કેવી રીતે ઓળખવી?",
          "PM-KISAN યોજના શું છે?"
        ]
      },
      "Kannada": {
        text: "ನಮಸ್ಕಾರ! ನಾನು **InfoShield Assistant**. ಸರ್ಕಾರಿ ಯೋಜನೆಗಳು ಮತ್ತು ಆನ್‌ಲೈನ್ ಸುರಕ್ಷತೆಯಲ್ಲಿ ಇಂದು ನಾನು ನಿಮಗೆ ಹೇಗೆ ಸಹಾಯ ಮಾಡಬಹುದು?",
        placeholder: "ಕನ್ನಡದಲ್ಲಿ ಪ್ರಶ್ನೆ ಕೇಳಿ ಅಥವಾ ಅನುಮಾನಾಸ್ಪದ ಸಂದೇಶವನ್ನು ಪೇಸ್ಟ್ ಮಾಡಿ...",
        followUps: [
          "ವಿದ್ಯಾರ್ಥಿವೇತನಕ್ಕೆ ಅರ್ಜಿ ಸಲ್ಲಿಸುವುದು ಹೇಗೆ?",
          "ನಕಲಿ ಸರ್ಕಾರಿ ವೆಬ್‌ಸೈಟ್ ಗುರುತಿಸುವುದು ಹೇಗೆ?",
          "PM-KISAN ಯೋಜನೆ ಎಂದರೇನು?"
        ]
      },
      "Punjabi": {
        text: "ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ! ਮੈਂ **InfoShield Assistant** ਹਾਂ। ਸਰਕਾਰੀ ਸਕੀਮਾਂ ਅਤੇ ਆਨਲਾਈਨ ਸੁਰੱਖਿਆ ਵਿੱਚ ਅੱਜ ਮੈਂ ਤੁਹਾਡੀ ਕਿਵੇਂ ਮਦਦ ਕਰ ਸਕਦਾ ਹਾਂ?",
        placeholder: "ਪੰਜਾਬੀ ਵਿੱਚ ਸਵਾਲ ਪੁੱਛੋ ਜਾਂ ਸ਼ੱਕੀ ਮੈਸੇਜ ਪੇਸਟ ਕਰੋ...",
        followUps: [
          "ਵਜ਼ੀਫ਼ੇ ਲਈ ਅਪਲਾਈ ਕਿਵੇਂ ਕਰੀਏ?",
          "ਨਕਲੀ ਸਰਕਾਰੀ ਵੈੱਬਸਾਈਟ ਦੀ ਪਛਾਣ ਕਿਵੇਂ ਕਰੀਏ?",
          "PM-KISAN ਯੋਜਨਾ ਕੀ ਹੈ?"
        ]
      }
    };

    function getInitialGuide(lang) {
      return GREETING_BY_LANG[lang] || GREETING_BY_LANG["Auto"];
    }

    const wrapper = document.createElement("div");
    wrapper.id = "aiAgentLeftWrapper";
    wrapper.className = "ai-agent-left-wrapper";
    wrapper.innerHTML = `
      <!-- Chatbot Window Panel (Bottom-Right) -->
      <div id="aiAgentPanel" class="ai-agent-panel hidden" role="dialog" aria-label="InfoShield Assistant - Your Digital Safety Guide">
        <div class="ai-agent-tiranga-bar"></div>
        <div class="ai-agent-header">
          <div class="ai-agent-header-left">
            <div class="ai-agent-header-icon"><svg class="ui-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/></svg></div>
            <div>
              <div class="ai-agent-header-title">
                <span>InfoShield Assistant</span>
              </div>
              <div class="ai-agent-header-sub">Your Digital Safety Guide</div>
            </div>
          </div>
          <div class="ai-agent-header-actions">
            <button type="button" class="ai-agent-lang-btn" id="btnAgentClear" title="Clear Chat">Clear Chat</button>
            <button type="button" class="ai-agent-icon-btn" id="btnAgentClose" title="Close Chatbot" aria-label="Close Chatbot">✕</button>
          </div>
        </div>

        <!-- 10-Language Selector Dropdown Bar -->
        <div style="display:flex;align-items:center;justify-content:space-between;padding:8px 14px;background:rgba(14,165,233,0.1);border-bottom:1px solid rgba(56,189,248,0.2);font-size:0.78rem;gap:10px;">
          <label for="agentLangSelect" style="color:#cbd5e1;font-weight:700;white-space:nowrap;">Language:</label>
          <select id="agentLangSelect" aria-label="Select Chatbot Language" style="flex:1;background:rgba(17,32,59,0.95);color:#ffffff;border:1px solid rgba(56,189,248,0.45);border-radius:8px;padding:5px 10px;font-size:0.8rem;font-weight:600;outline:none;cursor:pointer;">
            <option value="Auto">Auto detect (स्वतः पहचानें)</option>
            <option value="English">English</option>
            <option value="Hindi">हिन्दी (Hindi)</option>
            <option value="Hinglish">Hinglish (Hindi in English)</option>
            <option value="Bengali">বাংলা (Bengali)</option>
            <option value="Tamil">தமிழ் (Tamil)</option>
            <option value="Telugu">తెలుగు (Telugu)</option>
            <option value="Marathi">मराठी (Marathi)</option>
            <option value="Gujarati">ગુજરાતી (Gujarati)</option>
            <option value="Kannada">ಕನ್ನಡ (Kannada)</option>
            <option value="Punjabi">ਪੰਜਾਬੀ (Punjabi)</option>
          </select>
        </div>

        <!-- Voice Notice Banner (Hidden unless voice feedback needed) -->
        <div id="agentVoiceNotice" class="hidden" style="padding:6px 12px;background:rgba(245,158,11,0.16);border-bottom:1px solid rgba(245,158,11,0.35);color:#fde68a;font-size:0.74rem;display:flex;align-items:center;justify-content:space-between;">
          <span id="agentVoiceNoticeText">Listening...</span>
          <button type="button" id="btnCloseVoiceNotice" style="background:none;border:none;color:#fde68a;cursor:pointer;font-weight:700;">✕</button>
        </div>

        <div id="aiAgentMessages" class="ai-agent-messages"></div>

        <form id="aiAgentForm" class="ai-agent-footer" onsubmit="return false;">
          <button type="button" id="btnAgentVoiceMic" class="ai-agent-mic-btn" title="Speak your question (converts speech to editable text)" aria-label="Voice Input"><svg class="ui-ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button>
          <input type="text" id="aiAgentInput" class="ai-agent-input" placeholder="Ask a question or paste a suspicious message..." autocomplete="off" aria-label="Message InfoShield Assistant">
          <button type="button" id="btnAgentSend" class="ai-agent-send-btn" title="Send Message" aria-label="Send Message">➤</button>
        </form>
      </div>

      <!-- Bottom-Right Floating Trigger Button -->
      <button type="button" id="aiAgentFab" class="ai-agent-fab" aria-expanded="false" title="Open InfoShield Assistant">
        <div class="ai-agent-fab-avatar">
          <span class="ai-fab-ico"><svg class="ui-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/></svg></span>
          <span class="ai-agent-online-dot"></span>
        </div>
        <div class="ai-agent-fab-meta">
          <span class="ai-agent-fab-title">InfoShield Assistant</span>
          <span class="ai-agent-fab-sub">Your Digital Safety Guide</span>
        </div>
      </button>
    `;

    document.body.appendChild(wrapper);

    const panel = document.getElementById("aiAgentPanel");
    const fab = document.getElementById("aiAgentFab");
    const btnClose = document.getElementById("btnAgentClose");
    const btnClear = document.getElementById("btnAgentClear");
    const messagesEl = document.getElementById("aiAgentMessages");
    const inputEl = document.getElementById("aiAgentInput");
    const btnSend = document.getElementById("btnAgentSend");
    const langSelectEl = document.getElementById("agentLangSelect");
    const btnVoiceMic = document.getElementById("btnAgentVoiceMic");
    const voiceNoticeEl = document.getElementById("agentVoiceNotice");
    const voiceNoticeTextEl = document.getElementById("agentVoiceNoticeText");
    const btnCloseVoiceNotice = document.getElementById("btnCloseVoiceNotice");

    let agentHistory = [];
    let renderedLog = [];
    let isSending = false;
    let activeDetectedLang = "English";
    let activeRecognition = null;
    let isRecordingVoice = false;
    let activeTtsButton = null;

    const PLACEHOLDER_BY_LANG = {
      Auto: "Ask in any Indian language or paste a suspicious message...",
      English: "Ask a question or paste a suspicious message...",
      Hindi: "हिंदी में सवाल पूछें या संदिग्ध मैसेज पेस्ट करें...",
      Hinglish: "Hinglish mein sawaal poochein ya message paste karein...",
      Bengali: "বাংলায় প্রশ্ন করুন বা সন্দেহজনক মেসেজ পেস্ট করুন...",
      Tamil: "தமிழில் கேள்வி கேளுங்கள் அல்லது சந்தேகத்திற்குரிய செய்தியை ஒட்டவும்...",
      Telugu: "తెలుగులో ప్రశ్న అడగండి లేదా అనుమానాస్పద సందేశాన్ని పేస్ట్ చేయండి...",
      Marathi: "मराठीत प्रश्न विचारा किंवा संशयास्पद मेसेज पेस्ट करा...",
      Gujarati: "ગુજરાતીમાં પ્રશ્ન પૂછો અથવા શંકાસ્પદ મેસેજ પેસ્ટ કરો...",
      Kannada: "ಕನ್ನಡದಲ್ಲಿ ಪ್ರಶ್ನೆ ಕೇಳಿ ಅಥವಾ ಅನುಮಾನಾಸ್ಪದ ಸಂದೇಶವನ್ನು ಪೇಸ್ಟ್ ಮಾಡಿ...",
      Punjabi: "ਪੰਜਾਬੀ ਵਿੱਚ ਸਵਾਲ ਪੁੱਛੋ ਜਾਂ ਸ਼ੱਕੀ ਸੁਨੇਹਾ ਪੇਸਟ ਕਰੋ..."
    };

    function showVoiceNotice(msg, isWarning = false) {
      if (!voiceNoticeEl || !voiceNoticeTextEl) return;
      voiceNoticeTextEl.textContent = msg;
      voiceNoticeEl.style.background = isWarning ? "rgba(239,68,68,0.18)" : "rgba(245,158,11,0.16)";
      voiceNoticeEl.style.borderColor = isWarning ? "rgba(239,68,68,0.4)" : "rgba(245,158,11,0.35)";
      voiceNoticeEl.style.color = isWarning ? "#fecaca" : "#fde68a";
      voiceNoticeEl.classList.remove("hidden");
    }

    function hideVoiceNotice() {
      if (voiceNoticeEl) voiceNoticeEl.classList.add("hidden");
    }

    if (btnCloseVoiceNotice) {
      btnCloseVoiceNotice.addEventListener("click", hideVoiceNotice);
    }

    function stopActiveSpeech() {
      if ("speechSynthesis" in window) {
        try {
          window.speechSynthesis.cancel();
        } catch (e) {}
      }
      if (activeTtsButton) {
        activeTtsButton.textContent = "Listen";
        activeTtsButton.setAttribute("data-speaking", "false");
        activeTtsButton = null;
      }
    }

    function stripMarkdownForSpeech(raw) {
      return (raw || "")
        .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, "$1")
        .replace(/https?:\/\/[^\s)]+/g, "")
        .replace(/[*_`~#>•]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    }

    function speakAgentResponse(plainText, langKey, btnEl) {
      if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
        showVoiceNotice("Text-to-Speech is not supported in this browser. Please read the response directly.", true);
        return;
      }

      // If this button is currently speaking, stop it
      if (activeTtsButton === btnEl && btnEl.getAttribute("data-speaking") === "true") {
        stopActiveSpeech();
        return;
      }

      stopActiveSpeech();

      const cleanSpeech = stripMarkdownForSpeech(plainText);
      if (!cleanSpeech) return;

      const targetLangName = (langKey && langKey !== "Auto") ? langKey : (activeDetectedLang || "English");
      const targetBcp47 = LANG_BCP47_MAP[targetLangName] || "en-IN";
      const langPrefix = targetBcp47.split("-")[0].toLowerCase();

      const utterance = new SpeechSynthesisUtterance(cleanSpeech);
      utterance.lang = targetBcp47;
      utterance.rate = 0.96;

      const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
      if (voices && voices.length > 0) {
        const exactVoice = voices.find(v => (v.lang || "").toLowerCase() === targetBcp47.toLowerCase());
        const prefixVoice = voices.find(v => (v.lang || "").toLowerCase().startsWith(langPrefix));
        if (exactVoice || prefixVoice) {
          utterance.voice = exactVoice || prefixVoice;
        } else if (langPrefix !== "en") {
          showVoiceNotice(`Your browser does not have a dedicated ${targetLangName} voice installed. Playing with default system voice.`, false);
        }
      }

      activeTtsButton = btnEl;
      btnEl.textContent = "Stop";
      btnEl.setAttribute("data-speaking", "true");

      utterance.onend = () => {
        if (activeTtsButton === btnEl) {
          btnEl.textContent = "Listen";
          btnEl.setAttribute("data-speaking", "false");
          activeTtsButton = null;
        }
      };

      utterance.onerror = () => {
        if (activeTtsButton === btnEl) {
          btnEl.textContent = "Listen";
          btnEl.setAttribute("data-speaking", "false");
          activeTtsButton = null;
        }
        showVoiceNotice(`Voice playback for ${targetLangName} is unavailable on this browser/device.`, true);
      };

      window.speechSynthesis.speak(utterance);
    }

    function getFormattedTime(ts) {
      try {
        const d = ts ? new Date(ts) : new Date();
        return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      } catch (e) {
        return "";
      }
    }

    function saveConversationState() {
      try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify({
          chatLang,
          activeDetectedLang,
          agentHistory: agentHistory.slice(-12),
          renderedLog: renderedLog.slice(-12)
        }));
      } catch (e) {}
    }

    function formatAgentMarkdown(text) {
      const safe = (text || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");
      return safe
        .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" style="color:#38bdf8;text-decoration:underline;font-weight:600;">$1 ↗</a>')
        .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
        .replace(/\*(.+?)\*/g, "<em>$1</em>")
        .replace(/`([^`]+)`/g, "<code>$1</code>")
        .replace(/\n/g, "<br>");
    }

    function appendMessage(role, text, options = {}, skipPersist = false) {
      const timestamp = options.timestamp || new Date().toISOString();
      const msgLang = options.msgLang || (chatLang !== "Auto" ? chatLang : activeDetectedLang) || "English";
      const row = document.createElement("div");
      row.className = `ai-msg-row ${role}`;

      const bubble = document.createElement("div");
      bubble.className = "ai-msg-bubble";

      const contentDiv = document.createElement("div");
      contentDiv.innerHTML = formatAgentMarkdown(text);
      bubble.appendChild(contentDiv);

      // Optional warning signs box
      if (role === "agent" && Array.isArray(options.whySuspicious) && options.whySuspicious.length > 0) {
        const suspBox = document.createElement("div");
        suspBox.className = "ai-msg-suspicion-box";
        const listItems = options.whySuspicious.slice(0, 3)
          .map(reason => `<li>• ${formatAgentMarkdown(reason)}</li>`)
          .join("");
        suspBox.innerHTML = `
          <div class="ai-msg-suspicion-title">Warning Signs:</div>
          <ul class="ai-msg-suspicion-list">${listItems}</ul>
        `;
        bubble.appendChild(suspBox);
      }

      // Verified Official Government Source Links
      if (role === "agent" && Array.isArray(options.officialLinks) && options.officialLinks.length > 0) {
        const srcBox = document.createElement("div");
        srcBox.className = "ai-msg-sources-box";
        options.officialLinks.slice(0, 3).forEach(linkObj => {
          if (!linkObj || !linkObj.url) return;
          const a = document.createElement("a");
          a.className = "ai-msg-source-link";
          a.href = linkObj.url;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          a.innerHTML = `
            <span>${linkObj.title || "Official Government Source"}</span>
            <span class="ai-msg-source-domain">${linkObj.domain || "gov.in"} ↗</span>
          `;
          srcBox.appendChild(a);
        });
        bubble.appendChild(srcBox);
      }

      // Footer bar inside bubble: TTS Listen button (for agent messages) + Timestamp
      const metaRow = document.createElement("div");
      metaRow.style.display = "flex";
      metaRow.style.alignItems = "center";
      metaRow.style.justifyContent = role === "agent" ? "space-between" : "flex-end";
      metaRow.style.marginTop = "8px";
      metaRow.style.gap = "8px";

      if (role === "agent") {
        const ttsBtn = document.createElement("button");
        ttsBtn.type = "button";
        ttsBtn.className = "btn-agent-tts";
        ttsBtn.setAttribute("data-speaking", "false");
        ttsBtn.title = "Listen to this response (Text-to-Speech)";
        ttsBtn.style.cssText = "background:rgba(14,165,233,0.14);color:#7dd3fc;border:1px solid rgba(56,189,248,0.32);border-radius:8px;padding:2px 9px;font-size:0.68rem;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;gap:4px;";
        ttsBtn.textContent = "Listen";
        ttsBtn.addEventListener("click", () => speakAgentResponse(text, msgLang, ttsBtn));
        metaRow.appendChild(ttsBtn);
      }

      const timeEl = document.createElement("div");
      timeEl.className = "ai-msg-time";
      timeEl.style.fontSize = "0.68rem";
      timeEl.style.opacity = "0.75";
      timeEl.textContent = getFormattedTime(timestamp);
      metaRow.appendChild(timeEl);

      bubble.appendChild(metaRow);
      row.appendChild(bubble);

      // Suggested Follow-Up Questions
      if (role === "agent" && Array.isArray(options.quickFollowUps) && options.quickFollowUps.length > 0) {
        const followWrap = document.createElement("div");
        followWrap.className = "ai-msg-followups";
        options.quickFollowUps.slice(0, 4).forEach(q => {
          const fBtn = document.createElement("button");
          fBtn.type = "button";
          fBtn.className = "ai-msg-followup-btn";
          fBtn.textContent = q;
          fBtn.addEventListener("click", () => sendUserQuery(q));
          followWrap.appendChild(fBtn);
        });
        row.appendChild(followWrap);
      }

      messagesEl.appendChild(row);
      messagesEl.scrollTop = messagesEl.scrollHeight;

      if (!skipPersist) {
        renderedLog.push({
          role,
          text,
          options: { ...options, timestamp, msgLang }
        });
        saveConversationState();
      }
    }

    function updateLangBarUI() {
      if (langSelectEl && langSelectEl.value !== chatLang) {
        langSelectEl.value = chatLang;
      }
      if (inputEl) {
        inputEl.placeholder = PLACEHOLDER_BY_LANG[chatLang] || PLACEHOLDER_BY_LANG.Auto;
      }
    }

    function renderInitialGreeting() {
      stopActiveSpeech();
      messagesEl.innerHTML = "";
      agentHistory = [];
      renderedLog = [];
      updateLangBarUI();
      const initData = getInitialGuide(chatLang);
      appendMessage("agent", initData.text, {
        quickFollowUps: initData.followUps,
        msgLang: chatLang === "Auto" ? "English" : chatLang
      });
    }

    function restoreConversationOrInit() {
      try {
        const raw = sessionStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.renderedLog) && parsed.renderedLog.length > 0) {
            chatLang = parsed.chatLang || chatLang;
            activeDetectedLang = parsed.activeDetectedLang || "English";
            agentHistory = Array.isArray(parsed.agentHistory) ? parsed.agentHistory : [];
            renderedLog = parsed.renderedLog;
            updateLangBarUI();
            messagesEl.innerHTML = "";
            renderedLog.forEach(entry => {
              appendMessage(entry.role, entry.text, entry.options || {}, true);
            });
            return;
          }
        }
      } catch (e) {}
      renderInitialGreeting();
    }

    async function sendUserQuery(rawText) {
      const text = (rawText || "").trim();
      if (!text || isSending) return;

      stopActiveSpeech();
      isSending = true;
      if (btnSend) btnSend.disabled = true;

      appendMessage("user", text);
      agentHistory.push({ role: "user", content: text });
      if (inputEl) inputEl.value = "";

      // Loading / Typing indicator
      const typingRow = document.createElement("div");
      typingRow.className = "ai-msg-row agent";
      const loadingLabel = chatLang === "Hindi"
        ? "आसान शब्दों में जानकारी तैयार हो रही है..."
        : chatLang === "Hinglish"
          ? "Simple bhasha mein details check ho rahi hain..."
          : "Checking safety details...";
      typingRow.innerHTML = `
        <div class="ai-typing-indicator">
          <span class="ai-typing-dot"></span>
          <span class="ai-typing-dot"></span>
          <span class="ai-typing-dot"></span>
          <span style="margin-left:4px;">${loadingLabel}</span>
        </div>
      `;
      messagesEl.appendChild(typingRow);
      messagesEl.scrollTop = messagesEl.scrollHeight;

      try {
        let responseObj = null;
        if (groqService) {
          responseObj = await groqService.chatAgent(text, agentHistory, { chatLang }, analyzer);
        }

        if (typingRow.parentNode) typingRow.parentNode.removeChild(typingRow);

        if (responseObj && responseObj.reply) {
          if (responseObj.languageDetected) {
            activeDetectedLang = responseObj.languageDetected;
          }
          agentHistory.push({ role: "assistant", content: responseObj.reply });
          appendMessage("agent", responseObj.reply, {
            whySuspicious: responseObj.whySuspicious,
            officialLinks: responseObj.officialLinks,
            quickFollowUps: responseObj.quickFollowUps,
            msgLang: responseObj.languageDetected || (chatLang !== "Auto" ? chatLang : "English")
          });
        } else {
          appendMessage("agent", "I could not verify this information right now. Please check https://www.myscheme.gov.in or https://factcheck.pib.gov.in.", {
            officialLinks: [{ title: "myScheme Official Portal", url: "https://www.myscheme.gov.in", domain: "myscheme.gov.in" }]
          });
        }
      } catch (err) {
        if (typingRow.parentNode) typingRow.parentNode.removeChild(typingRow);
        appendMessage("agent", "Sorry, I encountered a temporary connection issue. For urgent financial cyber fraud assistance, please call **1930** or visit **https://cybercrime.gov.in**.", {
          officialLinks: [{ title: "National Cyber Crime Portal", url: "https://cybercrime.gov.in", domain: "cybercrime.gov.in" }]
        });
      } finally {
        isSending = false;
        if (btnSend) btnSend.disabled = false;
      }
    }

    // Speech-to-Text (Voice Input -> Editable Text in Input Box before sending)
    function toggleVoiceInput() {
      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SpeechRec) {
        showVoiceNotice("Voice input (Speech-to-Text) is not supported in this browser. Please type your question below.", true);
        return;
      }

      if (isRecordingVoice && activeRecognition) {
        try {
          activeRecognition.stop();
        } catch (e) {}
        return;
      }

      const activeLangKey = chatLang !== "Auto" ? chatLang : (activeDetectedLang || "English");
      const speechLocale = LANG_BCP47_MAP[activeLangKey] || "en-IN";

      try {
        const recognition = new SpeechRec();
        activeRecognition = recognition;
        recognition.lang = speechLocale;
        recognition.interimResults = true;
        recognition.maxAlternatives = 1;
        recognition.continuous = false;

        const existingPrefix = inputEl && inputEl.value.trim() ? inputEl.value.trim() + " " : "";

        recognition.onstart = () => {
          isRecordingVoice = true;
          if (btnVoiceMic) {
            btnVoiceMic.innerHTML = '<svg class="ui-ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="1"/></svg>';
            btnVoiceMic.classList.add("recording");
          }
          showVoiceNotice(`Listening in ${activeLangKey} (${speechLocale})... Speak now. You can edit the text before sending.`, false);
        };

        recognition.onresult = (event) => {
          let transcript = "";
          for (let i = 0; i < event.results.length; i++) {
            transcript += event.results[i][0].transcript;
          }
          if (inputEl) {
            inputEl.value = existingPrefix + transcript;
            inputEl.focus();
          }
        };

        recognition.onerror = (event) => {
          isRecordingVoice = false;
          if (btnVoiceMic) {
            btnVoiceMic.innerHTML = '<svg class="ui-ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
            btnVoiceMic.classList.remove("recording");
          }
          if (event.error === "not-allowed") {
            showVoiceNotice("Microphone permission was denied. Please allow microphone access or type your message.", true);
          } else if (event.error === "language-not-supported") {
            showVoiceNotice(`Voice recognition for ${activeLangKey} (${speechLocale}) is not supported by your browser.`, true);
          } else {
            showVoiceNotice(`Could not capture voice (${event.error || "check microphone"}). You can type your question directly.`, true);
          }
        };

        recognition.onend = () => {
          isRecordingVoice = false;
          activeRecognition = null;
          if (btnVoiceMic) {
            btnVoiceMic.innerHTML = '<svg class="ui-ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
            btnVoiceMic.classList.remove("recording");
          }
          if (inputEl && inputEl.value.trim()) {
            showVoiceNotice("Voice converted to text! You can review or edit your message below, then press Send (➤).", false);
            inputEl.focus();
          }
        };

        recognition.start();
      } catch (err) {
        showVoiceNotice("Voice input could not be started on this browser.", true);
      }
    }

    function toggleAgentPanel(forceOpen) {
      const isHidden = panel.classList.contains("hidden");
      const shouldOpen = typeof forceOpen === "boolean" ? forceOpen : isHidden;
      if (shouldOpen) {
        panel.classList.remove("hidden");
        fab.setAttribute("aria-expanded", "true");
        if (inputEl) setTimeout(() => inputEl.focus(), 100);
      } else {
        stopActiveSpeech();
        panel.classList.add("hidden");
        fab.setAttribute("aria-expanded", "false");
      }
    }

    fab.addEventListener("click", () => toggleAgentPanel());
    btnClose.addEventListener("click", () => toggleAgentPanel(false));

    btnClear.addEventListener("click", () => {
      stopActiveSpeech();
      hideVoiceNotice();
      sessionStorage.removeItem(STORAGE_KEY);
      renderInitialGreeting();
    });

    if (langSelectEl) {
      langSelectEl.addEventListener("change", () => {
        const selected = langSelectEl.value || "Auto";
        chatLang = selected;
        if (selected !== "Auto") {
          activeDetectedLang = selected;
        }
        updateLangBarUI();
        saveConversationState();
        const initData = getInitialGuide(chatLang);
        appendMessage("agent", initData.text, {
          quickFollowUps: initData.followUps,
          msgLang: chatLang === "Auto" ? "English" : chatLang
        });
      });
    }

    if (btnVoiceMic) {
      btnVoiceMic.addEventListener("click", toggleVoiceInput);
    }

    btnSend.addEventListener("click", () => sendUserQuery(inputEl.value));
    inputEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        sendUserQuery(inputEl.value);
      }
    });

    restoreConversationOrInit();
  }

  initLeftAiAgent();

  // ==========================================================================
  // EXPANDED KNOWLEDGE BASE EXPLORER & ADMIN DATABASE DASHBOARD
  // ==========================================================================
  function initExpandedKnowledgeExplorer() {
    const kbTabsNav = document.getElementById("kbTabsNav");
    if (!kbTabsNav) return;

    const panes = {
      schemes: document.getElementById("kbPaneSchemes"),
      scholarships: document.getElementById("kbPaneScholarships"),
      fraud_messages: document.getElementById("kbPaneFraudMessages"),
      verified_websites: document.getElementById("kbPaneVerifiedWebsites"),
      admin_db: document.getElementById("kbPaneAdminDb")
    };

    // Sync backend schemes into OFFICIAL_SCHEMES_DB so newly imported DB schemes appear automatically
    async function syncBackendSchemesToDirectory() {
      if (!window.apiClient) return;
      try {
        const res = await window.apiClient.getSchemes();
        if (res && res.success && Array.isArray(res.data)) {
          res.data.forEach(dbS => {
            if (!OFFICIAL_SCHEMES_DB.some(localS => localS.id === dbS.id)) {
              OFFICIAL_SCHEMES_DB.push({
                id: dbS.id,
                name: dbS.name,
                shortName: dbS.short_name || dbS.name,
                category: dbS.category,
                ministry: dbS.ministry,
                officialDomain: dbS.official_domain,
                officialUrl: dbS.official_url,
                feeRequired: Boolean(dbS.fee_required),
                officialFee: dbS.official_fee || "₹0 (Completely Free)",
                maxBenefitNumeric: Number(dbS.max_benefit_numeric || 0),
                benefitSummary: dbS.benefit_summary,
                targetAudience: dbS.target_audience,
                keywords: Array.isArray(dbS.keywords) ? dbS.keywords : [],
                verifiedNotice: dbS.verified_notice
              });
            }
          });
          renderSchemesDirectory(
            schemeSearchInput ? schemeSearchInput.value : "",
            schemeCategoryFilter ? schemeCategoryFilter.value : "all"
          );
        }
      } catch (e) {}
    }

    syncBackendSchemesToDirectory();

    // Tab Switching
    kbTabsNav.querySelectorAll(".kb-tab-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        const target = btn.getAttribute("data-kb-tab");
        kbTabsNav.querySelectorAll(".kb-tab-btn").forEach(b => {
          b.classList.remove("active", "btn-primary");
          if (b.getAttribute("data-kb-tab") !== "admin_db") b.classList.add("btn-secondary");
        });
        btn.classList.add("active", "btn-primary");
        btn.classList.remove("btn-secondary");

        Object.keys(panes).forEach(k => {
          if (panes[k]) {
            panes[k].classList.toggle("hidden", k !== target);
          }
        });

        if (target === "scholarships") loadScholarshipsTab();
        if (target === "fraud_messages") loadFraudMessagesTab();
        if (target === "verified_websites") loadVerifiedWebsitesTab();
        if (target === "admin_db") loadAdminDbDashboard();
      });
    });

    // 1. Scholarships Tab Loader
    const schSearch = document.getElementById("scholarshipSearchInput");
    const schCat = document.getElementById("scholarshipCategoryFilter");
    const schGrid = document.getElementById("scholarshipsGridContainer");

    async function loadScholarshipsTab() {
      if (!schGrid || !window.apiClient) return;
      const q = schSearch ? schSearch.value.trim() : "";
      const cat = schCat ? schCat.value : "";
      try {
        const res = await window.apiClient.getScholarships(q, cat, 1);
        const list = (res && res.data) || [];
        if (list.length === 0) {
          schGrid.innerHTML = `<div class="no-schemes-found"><p>No matching scholarships found.</p></div>`;
          return;
        }
        schGrid.innerHTML = list.map(s => `
          <div class="scheme-directory-card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
              <span class="scheme-directory-badge">${s.category}</span>
              <span style="font-size:0.72rem;color:#6ee7b7;font-weight:700;">Verified (${s.last_verified_date || "2026-11-15"})</span>
            </div>
            <h4 class="scheme-directory-title">${s.name}</h4>
            <p class="scheme-directory-ministry">${s.department}</p>
            <p class="scheme-directory-benefit" style="margin-bottom:8px;"><strong>Benefits:</strong> ${s.benefits}</p>
            <p style="font-size:0.82rem;color:var(--text-muted);margin-bottom:6px;"><strong>Eligibility:</strong> ${s.eligibility}</p>
            <p style="font-size:0.82rem;color:var(--text-muted);margin-bottom:6px;"><strong>Documents Required:</strong> ${s.documents_required}</p>
            <p style="font-size:0.82rem;color:#fed7aa;margin-bottom:12px;"><strong>Deadline:</strong> ${s.application_deadline}</p>
            <div class="scheme-directory-footer">
              <span class="scheme-fee-pill">Fee: ₹0 (Free)</span>
              <a href="${s.official_url}" target="_blank" rel="noopener noreferrer" class="scheme-portal-link">
                Apply on ${s.official_domain} ↗
              </a>
            </div>
          </div>
        `).join("");
      } catch (e) {
        schGrid.innerHTML = `<div class="no-schemes-found"><p>Unable to load scholarships right now.</p></div>`;
      }
    }

    if (schSearch) schSearch.addEventListener("input", loadScholarshipsTab);
    if (schCat) schCat.addEventListener("change", loadScholarshipsTab);

    // 2. Scam & Fraud Messages Tab Loader
    const fmSearch = document.getElementById("fraudMsgSearchInput");
    const fmCat = document.getElementById("fraudMsgCategoryFilter");
    const fmGrid = document.getElementById("fraudMessagesGridContainer");

    async function loadFraudMessagesTab() {
      if (!fmGrid || !window.apiClient) return;
      const q = fmSearch ? fmSearch.value.trim() : "";
      const cat = fmCat ? fmCat.value : "";
      try {
        const res = await window.apiClient.getFraudMessages(q, cat, 1);
        const list = (res && res.data) || [];
        if (list.length === 0) {
          fmGrid.innerHTML = `<div class="no-schemes-found"><p>No matching fraud message patterns found.</p></div>`;
          return;
        }
        fmGrid.innerHTML = list.map(fm => {
          const warnings = Array.isArray(fm.warningSigns) ? fm.warningSigns : [];
          const risks = Array.isArray(fm.riskIndicators) ? fm.riskIndicators : [];
          return `
            <div class="scheme-directory-card" style="border-color:rgba(239,68,68,0.35);">
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                <span class="badge-red" style="font-size:0.74rem;padding:3px 9px;border-radius:6px;font-weight:700;">${fm.scam_category}</span>
                <span style="font-size:0.76rem;color:#fca5a5;font-weight:800;">Risk Score: ${fm.risk_score}%</span>
              </div>
              <div style="background:rgba(239,68,68,0.08);border-left:3px solid #ef4444;padding:10px 12px;border-radius:6px;font-size:0.83rem;color:#f8fafc;margin-bottom:10px;font-style:italic;">
                "${fm.message_content}"
              </div>
              <div style="font-size:0.81rem;color:#fecaca;margin-bottom:8px;">
                <strong>Warning Signs:</strong>
                <ul style="padding-left:18px;margin-top:4px;">
                  ${warnings.map(w => `<li>${w}</li>`).join("")}
                </ul>
              </div>
              <p style="font-size:0.81rem;color:#fed7aa;margin-bottom:6px;"><strong>Risk Indicators:</strong> ${risks.join(" • ")}</p>
              <p style="font-size:0.82rem;color:var(--text-muted);margin-bottom:6px;"><strong>Explanation:</strong> ${fm.explanation}</p>
              <p style="font-size:0.82rem;color:#6ee7b7;margin-bottom:12px;"><strong>Recommended Action:</strong> ${fm.recommended_action}</p>
              <div class="scheme-directory-footer">
                <a href="${fm.source_url}" target="_blank" rel="noopener noreferrer" class="scheme-portal-link">
                  Official Source ↗
                </a>
              </div>
            </div>
          `;
        }).join("");
      } catch (e) {
        fmGrid.innerHTML = `<div class="no-schemes-found"><p>Unable to load fraud messages database.</p></div>`;
      }
    }

    if (fmSearch) fmSearch.addEventListener("input", loadFraudMessagesTab);
    if (fmCat) fmCat.addEventListener("change", loadFraudMessagesTab);

    // 3. Verified Websites Tab Loader
    const vwSearch = document.getElementById("verifiedSiteSearchInput");
    const vwCat = document.getElementById("verifiedSiteCategoryFilter");
    const vwGrid = document.getElementById("verifiedWebsitesGridContainer");

    async function loadVerifiedWebsitesTab() {
      if (!vwGrid || !window.apiClient) return;
      const q = vwSearch ? vwSearch.value.trim() : "";
      const cat = vwCat ? vwCat.value : "";
      try {
        const res = await window.apiClient.getVerifiedWebsites(q, cat, "", 1);
        const list = (res && res.data) || [];
        if (list.length === 0) {
          vwGrid.innerHTML = `<div class="no-schemes-found"><p>No matching verified websites found.</p></div>`;
          return;
        }
        vwGrid.innerHTML = list.map(vw => `
          <div class="scheme-directory-card" style="border-color:rgba(16,185,129,0.35);">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
              <span class="scheme-directory-badge">${vw.category}</span>
              <span style="font-size:0.72rem;color:#6ee7b7;font-weight:700;">Verified: ${vw.verification_date}</span>
            </div>
            <h4 class="scheme-directory-title">${vw.portal_name}</h4>
            <p class="scheme-directory-ministry">${vw.department}</p>
            <p class="scheme-directory-benefit" style="margin-bottom:12px;">${vw.purpose}</p>
            <div class="scheme-directory-footer">
              <span class="scheme-fee-pill" style="font-family:monospace;">${vw.domain}</span>
              <a href="${vw.website_url}" target="_blank" rel="noopener noreferrer" class="scheme-portal-link">
                Visit Portal ↗
              </a>
            </div>
          </div>
        `).join("");
      } catch (e) {
        vwGrid.innerHTML = `<div class="no-schemes-found"><p>Unable to load verified websites right now.</p></div>`;
      }
    }

    if (vwSearch) vwSearch.addEventListener("input", loadVerifiedWebsitesTab);
    if (vwCat) vwCat.addEventListener("change", loadVerifiedWebsitesTab);

    // 4. Admin Database Management Dashboard
    const adminStatsBox = document.getElementById("adminDbOverviewStats");
    const adminAlert = document.getElementById("adminSyncStatusAlert");
    const btnAutoSync = document.getElementById("btnAdminAutoSync");
    const btnSubmitImport = document.getElementById("btnAdminSubmitImport");

    function showAdminNotice(msg, isError = false) {
      if (!adminAlert) return;
      adminAlert.classList.remove("hidden");
      adminAlert.style.background = isError ? "rgba(239,68,68,0.15)" : "rgba(16,185,129,0.15)";
      adminAlert.style.border = isError ? "1px solid rgba(239,68,68,0.45)" : "1px solid rgba(16,185,129,0.45)";
      adminAlert.style.color = isError ? "#fca5a5" : "#6ee7b7";
      adminAlert.textContent = msg;
    }

    async function loadAdminDbDashboard() {
      if (!adminStatsBox || !window.apiClient) return;
      try {
        const res = await window.apiClient.getAdminDbOverview();
        if (res && res.success && res.data) {
          const d = res.data;
          const t = d.tables || {};
          adminStatsBox.innerHTML = `
            <div style="background:rgba(17,32,59,0.8);border:1px solid rgba(56,189,248,0.3);border-radius:10px;padding:14px;">
              <div style="font-size:0.75rem;color:#94a3b8;text-transform:uppercase;">Total Knowledge Records</div>
              <div style="font-size:1.6rem;font-weight:800;color:#38bdf8;">${d.totalKnowledgeRecords}</div>
              <div style="font-size:0.73rem;color:#6ee7b7;">${d.statusBreakdown.verified} Verified • ${d.statusBreakdown.pending_verification} Pending</div>
            </div>
            <div style="background:rgba(17,32,59,0.8);border:1px solid rgba(255,255,255,0.1);border-radius:10px;padding:14px;">
              <div style="font-size:0.75rem;color:#94a3b8;text-transform:uppercase;">Govt Schemes</div>
              <div style="font-size:1.5rem;font-weight:800;color:#ffffff;">${t.schemes ? t.schemes.total : 0}</div>
              <div style="font-size:0.73rem;color:#94a3b8;">Central & State Schemes</div>
            </div>
            <div style="background:rgba(17,32,59,0.8);border:1px solid rgba(255,255,255,0.1);border-radius:10px;padding:14px;">
              <div style="font-size:0.75rem;color:#94a3b8;text-transform:uppercase;">Scholarships</div>
              <div style="font-size:1.5rem;font-weight:800;color:#ffffff;">${t.scholarships ? t.scholarships.total : 0}</div>
              <div style="font-size:0.73rem;color:#94a3b8;">NSP, AICTE & State Portals</div>
            </div>
            <div style="background:rgba(17,32,59,0.8);border:1px solid rgba(255,255,255,0.1);border-radius:10px;padding:14px;">
              <div style="font-size:0.75rem;color:#94a3b8;text-transform:uppercase;">Scams & Fraud Msgs</div>
              <div style="font-size:1.5rem;font-weight:800;color:#fca5a5;">${(t.scams ? t.scams.total : 0) + (t.fraudMessages ? t.fraudMessages.total : 0)}</div>
              <div style="font-size:0.73rem;color:#94a3b8;">11 Categories + Examples</div>
            </div>
            <div style="background:rgba(17,32,59,0.8);border:1px solid rgba(255,255,255,0.1);border-radius:10px;padding:14px;">
              <div style="font-size:0.75rem;color:#94a3b8;text-transform:uppercase;">Verified Websites</div>
              <div style="font-size:1.5rem;font-weight:800;color:#6ee7b7;">${t.verifiedWebsites ? t.verifiedWebsites.total : 0}</div>
              <div style="font-size:0.73rem;color:#94a3b8;">Official .gov.in / .nic.in</div>
            </div>
          `;
        }
      } catch (e) {}
    }

    if (btnAutoSync) {
      btnAutoSync.addEventListener("click", async () => {
        try {
          btnAutoSync.disabled = true;
          btnAutoSync.textContent = "Syncing & Scanning...";
          const res = await window.apiClient.runAdminDbSync(true);
          if (res && res.success) {
            const r = res.data;
            showAdminNotice(`Automatic Sync Complete! Added: ${r.recordsAdded}, Updated: ${r.recordsUpdated}, Duplicates Skipped: ${r.duplicatesSkipped}, Outdated Flagged: ${r.outdatedFlagged}.`);
            loadAdminDbDashboard();
            syncBackendSchemesToDirectory();
          }
        } catch (err) {
          showAdminNotice(`Admin Sign-In Required: Please click 'Sign In' at the top right (or use 1-Click Demo Login) to run protected database operations. (${err.message})`, true);
        } finally {
          btnAutoSync.disabled = false;
          btnAutoSync.innerHTML = `<span></span> Run Automatic DB Sync & Outdated Scan`;
        }
      });
    }

    if (btnSubmitImport) {
      btnSubmitImport.addEventListener("click", async () => {
        const ds = document.getElementById("adminImportDataset")?.value || "schemes";
        const id = (document.getElementById("adminImportId")?.value || "").trim();
        const title = (document.getElementById("adminImportTitle")?.value || "").trim();
        const cat = (document.getElementById("adminImportCategory")?.value || "Public Welfare").trim();
        const dept = (document.getElementById("adminImportDept")?.value || "Government of India").trim();
        const url = (document.getElementById("adminImportUrl")?.value || "").trim();
        const summary = (document.getElementById("adminImportSummary")?.value || "").trim();
        const status = document.getElementById("adminImportStatus")?.value || "verified";

        if (!id || !title || !url || !summary) {
          showAdminNotice("Please fill in Unique ID, Name/Title, Official Source URL, and Summary.", true);
          return;
        }

        const domain = url.replace(/^https?:\/\/(www\.)?/, "").split("/")[0] || "myscheme.gov.in";
        let record = {};
        if (ds === "schemes") {
          record = {
            id, name: title, short_name: title.slice(0, 50), category: cat, ministry: dept,
            official_domain: domain, official_url: url, source_url: url, benefit_summary: summary,
            target_audience: "Eligible Indian citizens", verified_notice: `Verified via ${domain}`,
            verification_status: status
          };
        } else if (ds === "scholarships") {
          record = {
            id, name: title, short_name: title.slice(0, 50), category: cat, department: dept,
            eligibility: "Eligible students", documents_required: "Aadhaar, Marksheet, Income Certificate",
            application_deadline: "Check Official Portal", benefits: summary,
            official_domain: domain, official_url: url, source_url: url, verification_status: status
          };
        } else if (ds === "scams") {
          record = {
            id, title, scam_type: cat, pib_verdict: "FAKE / FRAUD", pib_summary: summary,
            ref_url: url, debunk_proof: summary, verification_status: status
          };
        } else {
          record = {
            id, domain, website_url: url, portal_name: title, category: cat,
            department: dept, purpose: summary, verification_status: status, source_url: url
          };
        }

        try {
          btnSubmitImport.disabled = true;
          const res = await window.apiClient.importAdminDbRecords(ds, [record], true);
          if (res && res.success) {
            showAdminNotice(`Record '${id}' saved to '${ds}' (Added: ${res.data.recordsAdded}, Updated: ${res.data.recordsUpdated}).`);
            loadAdminDbDashboard();
            syncBackendSchemesToDirectory();
          }
        } catch (err) {
          showAdminNotice(`Import Error: ${err.message}`, true);
        } finally {
          btnSubmitImport.disabled = false;
        }
      });
    }
  }

  initExpandedKnowledgeExplorer();

  // ==========================================================================
  // VERIFY SCHEME SECTION - SMART KEYWORD DATABASE SEARCH & DETAILS MODAL
  // ==========================================================================
  function initVerifyKeywordSmartSearch() {
    const searchInput = document.getElementById("verifyKeywordSearchInput");
    const searchForm = document.getElementById("verifyKeywordSearchForm");
    const btnSearch = document.getElementById("btnVerifyKeywordSearch");
    const btnClear = document.getElementById("btnVerifyKeywordClear");
    const resultsSection = document.getElementById("verifyKeywordResultsSection");
    const resultsSummary = document.getElementById("verifyKeywordResultsSummary");
    const resultsGrid = document.getElementById("verifyKeywordResultsGrid");
    const detailsModal = document.getElementById("schemeDetailsModal");
    const btnCloseModal = document.getElementById("btnCloseSchemeDetailsModal");
    const modalTitle = document.getElementById("schemeModalTitle");
    const modalCategoryBadge = document.getElementById("schemeModalCategoryBadge");
    const modalSubcategory = document.getElementById("schemeModalSubcategory");
    const modalBody = document.getElementById("schemeModalBody");

    if (!searchInput || !resultsSection || !resultsGrid) return;

    let currentResultsMap = {};
    let debounceTimer = null;

    function openSchemeDetailsModal(recId) {
      const rec = currentResultsMap[recId];
      if (!rec || !detailsModal) return;

      if (modalTitle) modalTitle.textContent = rec.name;
      if (modalCategoryBadge) modalCategoryBadge.textContent = rec.category;
      if (modalSubcategory) modalSubcategory.textContent = `${rec.subcategory || "Public Welfare"} • ${rec.ministry || "Government of India"}`;

      const kws = Array.isArray(rec.keywords) ? rec.keywords.slice(0, 12).join(", ") : "";
      const syns = Array.isArray(rec.synonyms) ? rec.synonyms.slice(0, 8).join(", ") : "";

      if (modalBody) {
        modalBody.innerHTML = `
          <div style="background: rgba(14, 165, 233, 0.08); border: 1px solid rgba(56, 189, 248, 0.25); border-radius: 10px; padding: 12px 14px;">
            <strong style="color: #38bdf8; display: block; margin-bottom: 4px;">Description:</strong>
            <span style="color: var(--text-main);">${rec.description || rec.benefits}</span>
          </div>
          <div>
            <strong style="color: #fed7aa;">Eligibility Criteria:</strong>
            <p style="color: var(--text-muted); margin-top: 2px;">${rec.eligibility}</p>
          </div>
          <div>
            <strong style="color: #6ee7b7;">Key Benefits & Assistance:</strong>
            <p style="color: var(--text-muted); margin-top: 2px;">${rec.benefits}</p>
          </div>
          <div>
            <strong style="color: #38bdf8;">Application Process:</strong>
            <p style="color: var(--text-muted); margin-top: 2px;">${rec.application_process || "Apply online via the official government portal."}</p>
          </div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; background: rgba(11, 21, 40, 0.65); padding: 12px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.08); font-size: 0.82rem;">
            <div><strong>Official Website:</strong><br><a href="${rec.official_url}" target="_blank" rel="noopener noreferrer" style="color: #38bdf8;">${rec.official_url} ↗</a></div>
            <div><strong>Application Link:</strong><br><a href="${rec.application_link || rec.official_url}" target="_blank" rel="noopener noreferrer" style="color: #6ee7b7;">${rec.application_link || rec.official_url} ↗</a></div>
            <div><strong>Verified Source:</strong><br><a href="${rec.source_url || rec.official_url}" target="_blank" rel="noopener noreferrer" style="color: #cbd5e1;">${rec.source_url || "myScheme.gov.in"} ↗</a></div>
            <div><strong>Last Verified Date:</strong><br><span style="color: #6ee7b7;">${rec.last_verified_date || "2026-11-15"}</span></div>
          </div>
          ${kws ? `<div style="font-size: 0.78rem; color: var(--text-muted);"><strong>Keywords:</strong> ${kws}</div>` : ""}
          ${syns ? `<div style="font-size: 0.78rem; color: var(--text-muted);"><strong>Synonyms:</strong> ${syns}</div>` : ""}
          <div style="display: flex; justify-content: flex-end; gap: 10px; margin-top: 8px; border-top: 1px solid rgba(255,255,255,0.1); padding-top: 14px;">
            <a href="${rec.application_link || rec.official_url}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">
 Visit Official Portal (.gov.in) ↗
            </a>
          </div>
        `;
      }

      detailsModal.classList.remove("hidden");
    }

    if (btnCloseModal && detailsModal) {
      btnCloseModal.addEventListener("click", () => detailsModal.classList.add("hidden"));
      detailsModal.addEventListener("click", (e) => {
        if (e.target === detailsModal) detailsModal.classList.add("hidden");
      });
    }

    async function executeSmartKeywordSearch(rawQuery) {
      const q = (rawQuery || "").trim();
      if (!q) {
        resultsSection.classList.add("hidden");
        resultsGrid.innerHTML = "";
        return;
      }

      resultsSection.classList.remove("hidden");
      resultsSummary.textContent = `Searching verified database for "${q}"...`;

      try {
        const res = await window.apiClient.smartSearchSchemes(q);
        const list = (res && Array.isArray(res.data)) ? res.data : [];
        currentResultsMap = {};

        if (list.length === 0) {
          resultsSummary.textContent = `0 Results for "${q}"`;
          resultsGrid.innerHTML = `
            <div class="no-schemes-found" style="grid-column: 1 / -1; text-align: center; padding: 28px 20px; background: rgba(11, 21, 40, 0.7); border: 1px dashed rgba(255, 153, 51, 0.4); border-radius: 12px;">
              <div style="font-size: 1.8rem; margin-bottom: 8px;"></div>
              <p style="color: #ffffff; font-size: 1rem; font-weight: 700; margin-bottom: 4px;">
                We couldn't find a matching scheme. Try another keyword or browse categories.
              </p>
              <p style="color: var(--text-muted); font-size: 0.84rem;">
                Try keywords like <strong>Education</strong>, <strong>Farmers</strong>, <strong>Women</strong>, <strong>Healthcare</strong>, <strong>Housing</strong>, <strong>Employment</strong>, <strong>Students</strong>, or <strong>Business</strong>.
              </p>
            </div>
          `;
          return;
        }

        resultsSummary.textContent = `Found ${list.length} Verified Government Schemes & Scholarships for "${q}"`;
        resultsGrid.innerHTML = list.map(item => {
          currentResultsMap[item.id] = item;
          const shortDesc = (item.description || item.benefits || "").slice(0, 145) + ((item.description || "").length > 145 ? "..." : "");
          const shortElig = (item.eligibility || "").slice(0, 120) + ((item.eligibility || "").length > 120 ? "..." : "");
          return `
            <div class="scheme-directory-card" style="display: flex; flex-direction: column; justify-content: space-between;">
              <div>
                <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-bottom: 8px; flex-wrap: wrap;">
                  <span class="scheme-directory-badge">${item.category}</span>
                  <span style="font-size: 0.71rem; color: #6ee7b7; font-weight: 700;">Verified: ${item.last_verified_date || "2026-11-15"}</span>
                </div>
                <h4 class="scheme-directory-title" style="margin-bottom: 6px;">${item.name}</h4>
                <p style="font-size: 0.78rem; color: #38bdf8; margin-bottom: 8px;">${item.subcategory || item.ministry}</p>
                <p class="scheme-directory-benefit" style="font-size: 0.85rem; margin-bottom: 10px;">${shortDesc}</p>
                <p style="font-size: 0.81rem; color: var(--text-muted); margin-bottom: 10px;">
                  <strong style="color: #fed7aa;">Eligibility:</strong> ${shortElig}
                </p>
              </div>
              <div class="scheme-directory-footer" style="margin-top: 10px; padding-top: 10px; border-top: 1px solid rgba(255,255,255,0.08); display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;">
                <a href="${item.official_url}" target="_blank" rel="noopener noreferrer" class="scheme-portal-link" style="font-size: 0.78rem;">
 ${item.official_domain || "gov.in"} ↗
                </a>
                <button type="button" class="btn btn-primary btn-sm btn-view-scheme-details" data-scheme-id="${item.id}" style="padding: 6px 14px; font-size: 0.78rem;">
                  View Details
                </button>
              </div>
            </div>
          `;
        }).join("");

        resultsGrid.querySelectorAll(".btn-view-scheme-details").forEach(btn => {
          btn.addEventListener("click", () => {
            openSchemeDetailsModal(btn.getAttribute("data-scheme-id"));
          });
        });
      } catch (err) {
        resultsSummary.textContent = "Search Error";
        resultsGrid.innerHTML = `<div class="no-schemes-found"><p>Unable to search the database right now.</p></div>`;
      }
    }

    // Form submit / Enter key / Search button
    if (searchForm) {
      searchForm.addEventListener("submit", (e) => {
        e.preventDefault();
        executeSmartKeywordSearch(searchInput.value);
      });
    }
    if (btnSearch) {
      btnSearch.addEventListener("click", () => executeSmartKeywordSearch(searchInput.value));
    }

    // Live debounced typing in keyword search box
    searchInput.addEventListener("input", () => {
      clearTimeout(debounceTimer);
      const val = searchInput.value.trim();
      if (!val) {
        resultsSection.classList.add("hidden");
        resultsGrid.innerHTML = "";
        return;
      }
      debounceTimer = setTimeout(() => {
        executeSmartKeywordSearch(val);
      }, 260);
    });

    // Clear search button
    if (btnClear) {
      btnClear.addEventListener("click", () => {
        searchInput.value = "";
        resultsSection.classList.add("hidden");
        resultsGrid.innerHTML = "";
        document.querySelectorAll(".verify-kw-chip").forEach(c => c.classList.remove("active"));
        searchInput.focus();
      });
    }

    // Suggested keyword chips (Education, Farmers, Women, Healthcare, Housing, Employment, Students, Business)
    document.querySelectorAll(".verify-kw-chip").forEach(chip => {
      chip.addEventListener("click", () => {
        const kw = chip.getAttribute("data-kw") || "";
        document.querySelectorAll(".verify-kw-chip").forEach(c => c.classList.remove("active"));
        chip.classList.add("active");
        searchInput.value = kw;
        executeSmartKeywordSearch(kw);
      });
    });
  }

  initVerifyKeywordSmartSearch();

  // ==========================================================================
  // SCAM AWARENESS CENTRE (Dashboard 4-Subsection Hub, Learn More & 3-Q Quiz)
  // ==========================================================================
  function initScamAwarenessCentre() {
    const centreSection = document.getElementById("scamAwarenessCentre");
    if (!centreSection) return;

    const catGrid = document.getElementById("sacCategoriesGrid");
    const alertsGrid = document.getElementById("sacAlertsGrid");
    const tipsGrid = document.getElementById("sacTipsGrid");
    const advisoriesGrid = document.getElementById("sacAdvisoriesGrid");

    const detailModal = document.getElementById("sacDetailModal");
    const btnCloseDetail = document.getElementById("btnCloseSacDetailModal");
    const detailIcon = document.getElementById("sacDetailIcon");
    const detailTitle = document.getElementById("sacDetailTitle");
    const detailBody = document.getElementById("sacDetailBody");

    const btnOpenQuiz = document.getElementById("btnOpenScamQuiz");
    const quizModal = document.getElementById("sacQuizModal");
    const btnCloseQuiz = document.getElementById("btnCloseSacQuizModal");
    const quizBody = document.getElementById("sacQuizBody");

    let categoriesMap = {};

    // Fallback verified data in case page is opened directly without server
    const FALLBACK_AWARENESS_DATA = {
      categories: [
        {
          id: "cat-gov-scheme", title: "Government Scheme Scams", icon: "",
          short_description: "Fake messages promising government money or benefits in exchange for a small fee.",
          details: {
            what_is_it: "Scammers send fake WhatsApp forwards or SMS links claiming a government scheme is giving instant cash, solar panels, or health cards.",
            example: "\"Pay ₹450 delivery fee on this link to receive your ₹5 Lakh VIP Ayushman Health Card at home.\"",
            warning_signs: ["Asks for a registration, processing, or delivery fee via UPI", "Website link ends in .online or .xyz instead of .gov.in", "Pressures you to apply before midnight"],
            safety_tip: "Government welfare schemes are 100% free to apply. Always verify on official .gov.in portals or myScheme.gov.in."
          }
        },
        {
          id: "cat-scholarship", title: "Scholarship Scams", icon: "",
          short_description: "Fraudulent student scholarship or free laptop offers asking for registration charges.",
          details: {
            what_is_it: "Fake websites target school and college students with promises of guaranteed scholarship money or free laptops.",
            example: "\"Pay ₹299 courier charge to claim your PM Free Laptop and ₹25,000 student scholarship.\"",
            warning_signs: ["Demands an upfront courier, exam, or form verification fee", "Asks you to forward the link to 5 WhatsApp groups", "Uses an unofficial website instead of scholarships.gov.in"],
            safety_tip: "Only apply for government scholarships on the official National Scholarship Portal (scholarships.gov.in)."
          }
        },
        {
          id: "cat-job-internship", title: "Job and Internship Scams", icon: "",
          short_description: "Fake appointment letters or work-from-home offers demanding security deposits.",
          details: {
            what_is_it: "Fraudsters send fake government appointment letters (Railways, SSC) or part-time task offers and ask for money before you start.",
            example: "\"You are selected for a Railway TTE post. Pay ₹1,850 refundable training and medical fee via UPI today.\"",
            warning_signs: ["Job offer without any official exam or interview", "Asks for a refundable security deposit, ID card, or training fee", "Recruiter contacts you from a personal WhatsApp or Telegram account"],
            safety_tip: "Never pay money to get a job or internship; genuine employers and government boards never charge joining fees."
          }
        },
        {
          id: "cat-upi-payment", title: "UPI and Payment Scams", icon: "",
          short_description: "Trick requests asking you to scan a QR code or enter your UPI PIN to receive money.",
          details: {
            what_is_it: "Scammers pretend to send you a subsidy, prize, or refund, but actually send a payment request that deducts money from your bank.",
            example: "\"Scan this QR code and enter your 4-digit UPI PIN to receive your ₹2,000 PM-KISAN installment.\"",
            warning_signs: ["Asks you to enter your UPI PIN or scan a QR code to receive money", "Caller rushes you on the phone to approve a payment notification", "Asks you to install screen-sharing apps like AnyDesk"],
            safety_tip: "Your UPI PIN is ONLY needed to SEND money. Never enter your UPI PIN to receive money or a refund."
          }
        },
        {
          id: "cat-phishing-links", title: "Phishing and Fake Links", icon: "",
          short_description: "Lookalike websites and SMS alerts designed to steal your OTPs or bank details.",
          details: {
            what_is_it: "Scammers send fake bank KYC, electricity bill disconnection, or tax refund links that copy official logos to steal your OTP or password.",
            example: "\"Your bank account will be blocked today. Click http://sbi-kyc-update.top and enter your OTP immediately.\"",
            warning_signs: ["Threatens sudden account freeze or electricity cut tonight", "Web address has strange endings (.top, .xyz, .site) instead of .gov.in", "Asks for your 6-digit SMS OTP, ATM PIN, or net banking password"],
            safety_tip: "Never click links in unexpected SMS/WhatsApp messages or share your OTP with anyone."
          }
        },
        {
          id: "cat-online-shopping", title: "Online Shopping Scams", icon: "",
          short_description: "Fake discount websites, social media ads, and bogus parcel delivery fee messages.",
          details: {
            what_is_it: "Fake shopping pages offer expensive items at 80%–90% discounts (prepaid only) or send fake courier redelivery fee SMS links.",
            example: "\"Buy a ₹20,000 5G smartphone for ₹999 (UPI prepaid only) or pay ₹25 to unlock your India Post parcel.\"",
            warning_signs: ["Unbelievable 80%–90% discounts with no Cash on Delivery (COD) option", "Fake customer care numbers found on social media asking for UPI payment", "SMS claims a parcel is stuck due to an incomplete address and asks for a fee"],
            safety_tip: "Shop only on trusted websites and never pay advance UPI transfers to unverified social media pages."
          }
        }
      ],
      alerts: [
        {
          id: "alert-india-post-2026", title: "Fake India Post Parcel Address Update SMS",
          short_description: "PIB Fact Check warned citizens against fake SMS links claiming a parcel delivery failed and asking for a ₹25 address update fee. India Post never requests payments via unofficial links.",
          source_name: "PIB Fact Check", source_url: "https://factcheck.pib.gov.in", published_date: "16 Nov 2026", verification_status: "verified"
        },
        {
          id: "alert-digital-arrest-2026", title: "Fake 'Digital Arrest' Video Call Extortion Warning",
          short_description: "Cybercrime authorities clarified that Police, CBI, and Customs never conduct 'Digital Arrest' over WhatsApp or Skype video calls or ask citizens to transfer money for verification.",
          source_name: "National Cyber Crime Portal", source_url: "https://cybercrime.gov.in", published_date: "15 Nov 2026", verification_status: "verified"
        },
        {
          id: "alert-surya-ghar-2026", title: "Spoofed Rooftop Solar Subsidy Registration Portals",
          short_description: "MNRE and PIB warned against lookalike websites impersonating PM Surya Ghar Muft Bijli Yojana to collect booking fees. Authentic registration is free only on pmsuryaghar.gov.in.",
          source_name: "PIB Fact Check", source_url: "https://pmsuryaghar.gov.in", published_date: "14 Nov 2026", verification_status: "verified"
        }
      ],
      tips: [
        { id: "tip-1", icon: "", short_description: "Never share your OTP, UPI PIN, bank password, or Aadhaar number with anyone on a call or message." },
        { id: "tip-2", icon: "", short_description: "Always check that a government website ends with .gov.in or .nic.in before entering your details." },
        { id: "tip-3", icon: "", short_description: "Genuine government schemes, scholarships, and jobs never ask for registration fees via WhatsApp or UPI." },
        { id: "tip-4", icon: "", short_description: "If you lose money to online fraud, call the National Cyber Crime Helpline 1930 right away." }
      ],
      advisories: [
        {
          id: "adv-pib-factcheck", title: "Official Fact-Check Bulletins on Fake Government Schemes & Forged Notices",
          source_name: "PIB Fact Check", source_url: "https://factcheck.pib.gov.in", published_date: "Nov 2026"
        },
        {
          id: "adv-cert-in", title: "Citizen Cybersecurity Advisories on Phishing Links & Malicious APK Files",
          source_name: "CERT-In", source_url: "https://www.cert-in.org.in", published_date: "Nov 2026"
        },
        {
          id: "adv-cybercrime-1930", title: "National Cyber Crime Reporting & Financial Fraud Helpline (1930) Protocol",
          source_name: "National Cyber Crime Reporting Portal", source_url: "https://cybercrime.gov.in", published_date: "Nov 2026"
        }
      ]
    };

    function openCategoryDetailModal(catId) {
      const cat = categoriesMap[catId];
      if (!cat || !detailModal) return;
      const d = cat.details || {};
      if (detailIcon) detailIcon.textContent = cat.icon || "";
      if (detailTitle) detailTitle.textContent = cat.title;

      const signs = Array.isArray(d.warning_signs) ? d.warning_signs : [];
      if (detailBody) {
        detailBody.innerHTML = `
          <div style="background: rgba(14, 165, 233, 0.08); border: 1px solid rgba(56, 189, 248, 0.25); border-radius: 10px; padding: 12px 14px;">
            <strong style="color: #38bdf8; display: block; margin-bottom: 4px;">What is this scam?</strong>
            <span style="color: var(--text-main);">${d.what_is_it || cat.short_description}</span>
          </div>
          <div style="background: rgba(239, 68, 68, 0.08); border-left: 3px solid #ef4444; border-radius: 6px; padding: 10px 12px;">
            <strong style="color: #fca5a5; display: block; margin-bottom: 3px;">Simple Example:</strong>
            <span style="color: #f8fafc; font-style: italic;">${d.example || ""}</span>
          </div>
          <div>
            <strong style="color: #fed7aa; display: block; margin-bottom: 6px;">Warning Signs:</strong>
            <ul style="padding-left: 18px; color: var(--text-muted); display: flex; flex-direction: column; gap: 4px;">
              ${signs.map(s => `<li>${s}</li>`).join("")}
            </ul>
          </div>
          <div style="background: rgba(16, 185, 129, 0.1); border: 1px solid rgba(16, 185, 129, 0.35); border-radius: 10px; padding: 11px 14px;">
            <strong style="color: #6ee7b7; display: block; margin-bottom: 3px;">Safety Tip:</strong>
            <span style="color: var(--text-main);">${d.safety_tip || ""}</span>
          </div>
        `;
      }
      detailModal.classList.remove("hidden");
    }

    if (btnCloseDetail && detailModal) {
      btnCloseDetail.addEventListener("click", () => detailModal.classList.add("hidden"));
      detailModal.addEventListener("click", (e) => {
        if (e.target === detailModal) detailModal.classList.add("hidden");
      });
    }

    function renderAwarenessCentre(data) {
      const categories = (data.categories || []).slice(0, 6);
      const alerts = (data.alerts || []).filter(a => a.verification_status === "verified").slice(0, 3);
      const tips = (data.tips || []).slice(0, 4);
      const advisories = (data.advisories || []).filter(adv => !adv.verification_status || adv.verification_status === "verified").slice(0, 3);

      // A. Render 6 Common Scam Categories
      if (catGrid) {
        categoriesMap = {};
        if (categories.length === 0) {
          catGrid.innerHTML = `<div class="sac-empty-state">No verified scam categories available right now.</div>`;
        } else {
          catGrid.innerHTML = categories.map(c => {
            categoriesMap[c.id] = c;
            return `
              <div class="sac-card">
                <div>
                  <div class="sac-card-head">
                                        <h4 class="sac-card-title">${c.title}</h4>
                  </div>
                  <p class="sac-card-desc">${c.short_description}</p>
                </div>
                <button type="button" class="btn btn-secondary btn-sm btn-sac-learn-more" data-cat-id="${c.id}">
                  Learn more
                </button>
              </div>
            `;
          }).join("");

          catGrid.querySelectorAll(".btn-sac-learn-more").forEach(btn => {
            btn.addEventListener("click", () => openCategoryDetailModal(btn.getAttribute("data-cat-id")));
          });
        }
      }

      // B. Render Latest 3 Verified Scam Alerts
      if (alertsGrid) {
        if (alerts.length === 0) {
          alertsGrid.innerHTML = `<div class="sac-empty-state">No verified alerts available right now.</div>`;
        } else {
          alertsGrid.innerHTML = alerts.map(a => `
            <div class="sac-card sac-alert-card">
              <div>
                <div class="sac-card-meta-row">
                  ${a.verification_status === "verified" ? `<span class="sac-verified-badge">Verified source</span>` : ""}
                  <span class="sac-card-date">${a.published_date || ""}</span>
                </div>
                <h4 class="sac-card-title">${a.title}</h4>
                <p class="sac-card-desc">${a.short_description}</p>
              </div>
              <a href="${a.source_url}" target="_blank" rel="noopener noreferrer" class="sac-source-link">
                Source: ${a.source_name || "Official Portal"} ↗
              </a>
            </div>
          `).join("");
        }
      }

      // C. Render 4 Digital Safety Tips
      if (tipsGrid) {
        if (tips.length === 0) {
          tipsGrid.innerHTML = `<div class="sac-empty-state">No verified safety tips available right now.</div>`;
        } else {
          tipsGrid.innerHTML = tips.map(t => `
            <div class="sac-tip-card">
                            <p class="sac-tip-text">${t.short_description}</p>
            </div>
          `).join("");
        }
      }

      // D. Render 3 Official Government Advisories
      if (advisoriesGrid) {
        if (advisories.length === 0) {
          advisoriesGrid.innerHTML = `<div class="sac-empty-state">No verified advisories available right now.</div>`;
        } else {
          advisoriesGrid.innerHTML = advisories.map(adv => `
            <div class="sac-card sac-advisory-card">
              <div>
                <div class="sac-card-meta-row">
                  <span class="sac-advisory-source">${adv.source_name}</span>
                  <span class="sac-card-date">${adv.published_date || ""}</span>
                </div>
                <h4 class="sac-card-title">${adv.title}</h4>
              </div>
              <a href="${adv.source_url}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm sac-advisory-btn">
                Visit Official Page ↗
              </a>
            </div>
          `).join("");
        }
      }
    }

    // Load from Backend API first, fallback gracefully if offline
    async function fetchAndRenderAwareness() {
      if (window.apiClient && typeof window.apiClient.getAwarenessCentre === "function") {
        try {
          const res = await window.apiClient.getAwarenessCentre();
          if (res && res.success && res.data) {
            renderAwarenessCentre(res.data);
            return;
          }
        } catch (e) {}
      }
      renderAwarenessCentre(FALLBACK_AWARENESS_DATA);
    }

    fetchAndRenderAwareness();

    // 3-Question Multiple-Choice Quiz ("Test Your Knowledge")
    const QUIZ_QUESTIONS = [
      {
        q: "1. A WhatsApp message promises a Free Government Laptop if you pay a ₹299 delivery fee on a '.online' website. What should you do?",
        options: [
          "Pay ₹299 quickly before the offer expires",
          "Do not pay or click; genuine government schemes never charge fees on WhatsApp",
          "Forward the message to 5 friends first"
        ],
        correctIndex: 1,
        explanation: "Correct! Authentic government schemes and scholarships are 100% free to apply on official '.gov.in' portals and never ask for courier or registration fees."
      },
      {
        q: "2. Someone calls claiming to send your ₹2,000 PM-KISAN subsidy and asks you to scan a QR code and enter your 4-digit UPI PIN. Is this safe?",
        options: [
          "No, a UPI PIN is ONLY needed to SEND money, never to receive money",
          "Yes, entering a UPI PIN is required to receive government money",
          "Share your OTP with the caller instead"
        ],
        correctIndex: 0,
        explanation: "Correct! You NEVER need to scan a QR code or enter your UPI PIN to receive money. Entering your UPI PIN will deduct money from your bank account."
      },
      {
        q: "3. Which of these is an authentic Government of India website domain?",
        options: [
          "http://pm-scholarship-apply.online",
          "http://ayushman-card-free.xyz",
          "https://scholarships.gov.in"
        ],
        correctIndex: 2,
        explanation: "Correct! Official Indian Government portals always end with '.gov.in' or '.nic.in' (like scholarships.gov.in or myscheme.gov.in)."
      }
    ];

    function renderQuiz() {
      if (!quizBody) return;
      quizBody.innerHTML = QUIZ_QUESTIONS.map((item, qIdx) => `
        <div style="background: rgba(17, 32, 59, 0.85); border: 1px solid rgba(255,255,255,0.1); border-radius: 10px; padding: 14px;">
          <p style="color: #ffffff; font-weight: 700; font-size: 0.9rem; margin-bottom: 10px;">${item.q}</p>
          <div style="display: flex; flex-direction: column; gap: 7px;" data-quiz-q="${qIdx}">
            ${item.options.map((opt, oIdx) => `
              <button type="button" class="btn btn-secondary btn-sm quiz-opt-btn" data-q="${qIdx}" data-o="${oIdx}" style="text-align: left; justify-content: flex-start; padding: 8px 12px; font-size: 0.83rem;">
                ${opt}
              </button>
            `).join("")}
          </div>
          <div id="quizFeedback-${qIdx}" class="hidden" style="margin-top: 10px; padding: 9px 12px; border-radius: 8px; font-size: 0.82rem; line-height: 1.45;"></div>
        </div>
      `).join("");

      quizBody.querySelectorAll(".quiz-opt-btn").forEach(btn => {
        btn.addEventListener("click", () => {
          const qIdx = Number(btn.getAttribute("data-q"));
          const oIdx = Number(btn.getAttribute("data-o"));
          const qObj = QUIZ_QUESTIONS[qIdx];
          const fb = document.getElementById(`quizFeedback-${qIdx}`);
          if (!qObj || !fb) return;

          const isRight = oIdx === qObj.correctIndex;
          fb.classList.remove("hidden");
          fb.style.background = isRight ? "rgba(16, 185, 129, 0.15)" : "rgba(239, 68, 68, 0.15)";
          fb.style.border = isRight ? "1px solid rgba(16, 185, 129, 0.45)" : "1px solid rgba(239, 68, 68, 0.45)";
          fb.style.color = isRight ? "#6ee7b7" : "#fca5a5";
          fb.textContent = isRight
            ? qObj.explanation
            : `Not quite. ${qObj.explanation.replace("Correct! ", "")}`;
        });
      });
    }

    if (btnOpenQuiz && quizModal) {
      btnOpenQuiz.addEventListener("click", () => {
        renderQuiz();
        quizModal.classList.remove("hidden");
      });
    }
    if (btnCloseQuiz && quizModal) {
      btnCloseQuiz.addEventListener("click", () => quizModal.classList.add("hidden"));
      quizModal.addEventListener("click", (e) => {
        if (e.target === quizModal) quizModal.classList.add("hidden");
      });
    }
  }

  initScamAwarenessCentre();
});
