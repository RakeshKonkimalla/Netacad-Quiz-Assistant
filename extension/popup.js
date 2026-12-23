/**
 * NetAcad AI Quiz Assistant - Popup Controller
 * 
 * Manages communication between active Cisco NetAcad tab, content script,
 * and the local AI Express backend.
 */

(function () {
  'use strict';

  const DEFAULT_BACKEND_URL = 'http://127.0.0.1:8787';
  const SUPPORTED_DOMAINS = [
    'netacad.com',
    'cisco.com',
    'skillsforall.com',
    'localhost',
    '127.0.0.1'
  ];

  // DOM Elements
  const backendStatusBadge = document.getElementById('backendStatusBadge');
  const backendUrlText = document.getElementById('backendUrlText');
  const btnScan = document.getElementById('btnScan');
  const btnAnalyze = document.getElementById('btnAnalyze');
  const btnRescan = document.getElementById('btnRescan');
  const btnClear = document.getElementById('btnClear');
  const btnOpenOptions = document.getElementById('btnOpenOptions');
  const btnCloseBanner = document.getElementById('btnCloseBanner');
  const noticeBanner = document.getElementById('noticeBanner');
  const noticeMessage = document.getElementById('noticeMessage');

  const loadingState = document.getElementById('loadingState');
  const loadingText = document.getElementById('loadingText');
  const emptyState = document.getElementById('emptyState');
  const questionCard = document.getElementById('questionCard');
  const detectedPrompt = document.getElementById('detectedPrompt');
  const questionTypeBadge = document.getElementById('questionTypeBadge');
  const visualWarningBanner = document.getElementById('visualWarningBanner');
  const optionsCount = document.getElementById('optionsCount');
  const optionsList = document.getElementById('optionsList');

  const aiCard = document.getElementById('aiCard');
  const aiConfidenceBadge = document.getElementById('aiConfidenceBadge');
  const aiUncertaintyAlert = document.getElementById('aiUncertaintyAlert');
  const aiUncertaintyMsg = document.getElementById('aiUncertaintyMsg');
  const aiSuggestedAnswersList = document.getElementById('aiSuggestedAnswersList');
  const aiExplanation = document.getElementById('aiExplanation');

  // Application State
  let currentBackendUrl = DEFAULT_BACKEND_URL;
  let currentQuizData = null;
  let isAnalyzing = false;
  let isScanning = false;

  /**
   * Initializes popup, loads stored settings and tests backend connection.
   */
  async function init() {
    loadSettings();
    attachEventListeners();
    await checkBackendHealth();
    // Attempt auto-scan if active tab is on supported domain
    attemptInitialScan();
  }

  /**
   * Retrieves backend URL from Chrome sync storage.
   */
  function loadSettings() {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) {
      chrome.storage.sync.get(['backendUrl'], (result) => {
        if (result && result.backendUrl) {
          currentBackendUrl = result.backendUrl;
        }
        if (backendUrlText) {
          backendUrlText.textContent = currentBackendUrl;
        }
        checkBackendHealth();
      });
    } else {
      if (backendUrlText) {
        backendUrlText.textContent = currentBackendUrl;
      }
    }
  }

  /**
   * Checks health and connectivity of local backend.
   */
  async function checkBackendHealth() {
    updateBackendStatus('checking', 'Checking...');
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2500);

      const res = await fetch(`${currentBackendUrl}/health`, {
        method: 'GET',
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        if (data.configured) {
          updateBackendStatus('connected', 'API Connected');
        } else {
          updateBackendStatus('checking', 'API Key Missing');
          showBanner('Local backend is running, but AI_API_KEY is not configured in backend/.env', 'warning');
        }
      } else {
        updateBackendStatus('disconnected', 'Backend Error');
      }
    } catch {
      updateBackendStatus('disconnected', 'Offline (Start backend)');
    }
  }

  function updateBackendStatus(state, label) {
    if (!backendStatusBadge) return;
    backendStatusBadge.className = `status-badge ${state}`;
    const labelEl = backendStatusBadge.querySelector('.status-label');
    if (labelEl) {
      labelEl.textContent = label;
    }
  }

  /**
   * Checks if a URL hostname belongs to supported Cisco NetAcad domains.
   */
  function isSupportedUrl(urlStr) {
    if (!urlStr) return false;
    try {
      const parsed = new URL(urlStr);
      const host = parsed.hostname.toLowerCase();
      return SUPPORTED_DOMAINS.some(
        (domain) => host === domain || host.endsWith('.' + domain)
      );
    } catch {
      return false;
    }
  }

  /**
   * Queries the active browser tab.
   */
  async function getActiveTab() {
    if (typeof chrome === 'undefined' || !chrome.tabs) {
      return null;
    }
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab || null;
  }

  /**
   * Scans active tab for visible quiz question.
   */
  async function scanActiveTab() {
    if (isScanning) return;
    isScanning = true;
    showLoading('Scanning NetAcad question and options...');
    hideBanner();

    try {
      const tab = await getActiveTab();
      if (!tab) {
        throw new Error('No active browser tab found.');
      }

      if (!isSupportedUrl(tab.url)) {
        showBanner(
          'Active tab is not a supported Cisco NetAcad or course page. Please navigate to *.netacad.com, *.cisco.com, or *.skillsforall.com.',
          'error'
        );
        hideLoading();
        isScanning = false;
        return;
      }

      // Try sending message to content script
      let response;
      try {
        response = await chrome.tabs.sendMessage(tab.id, { action: 'SCAN_QUIZ' });
      } catch {
        // If content script was not yet loaded on page, dynamically inject it and retry
        if (chrome.scripting) {
          try {
            await chrome.scripting.executeScript({
              target: { tabId: tab.id },
              files: ['content.js']
            });
            // Small pause for content script initialization
            await new Promise((r) => setTimeout(r, 150));
            response = await chrome.tabs.sendMessage(tab.id, { action: 'SCAN_QUIZ' });
          } catch (scriptErr) {
            throw new Error('Unable to communicate with page. Please refresh the NetAcad tab and try again.');
          }
        } else {
          throw new Error('Content script is not loaded. Please refresh the NetAcad tab.');
        }
      }

      hideLoading();

      if (!response || !response.success) {
        const errorMsg = (response && response.message) || 'No question could be extracted from this page.';
        showBanner(errorMsg, 'warning');
        if (!currentQuizData) {
          showEmptyState();
        }
        isScanning = false;
        return;
      }

      // Successfully scanned question
      currentQuizData = response;
      renderDetectedQuestion(response);
      showBanner('Quiz question scanned successfully. Click "Analyze with AI" for suggestions.', 'success');
      btnAnalyze.disabled = false;
    } catch (err) {
      hideLoading();
      showBanner(err.message || 'Failed to scan page.', 'error');
    } finally {
      isScanning = false;
    }
  }

  /**
   * Automatically attempts initial scan if user opened popup while on NetAcad.
   */
  async function attemptInitialScan() {
    try {
      const tab = await getActiveTab();
      if (tab && isSupportedUrl(tab.url)) {
        scanActiveTab();
      }
    } catch {
      // Ignore background auto-scan failure; user can click button manually
    }
  }

  /**
   * Renders scanned question and options into popup DOM using safe APIs.
   */
  function renderDetectedQuestion(data) {
    emptyState.classList.add('hidden');
    questionCard.classList.remove('hidden');

    // Prompt
    detectedPrompt.textContent = data.question;

    // Type badge
    if (data.questionType === 'multiple') {
      questionTypeBadge.textContent = 'Multiple Choice';
      questionTypeBadge.className = 'type-badge multiple';
    } else {
      questionTypeBadge.textContent = 'Single Choice';
      questionTypeBadge.className = 'type-badge single';
    }

    // Visual warning banner
    if (data.hasVisualContext) {
      visualWarningBanner.classList.remove('hidden');
    } else {
      visualWarningBanner.classList.add('hidden');
    }

    // Options List
    optionsCount.textContent = data.options.length.toString();
    optionsList.textContent = ''; // clear

    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    data.options.forEach((optText, index) => {
      const li = document.createElement('li');
      li.className = 'option-item';
      li.dataset.index = (index + 1).toString();

      const marker = document.createElement('span');
      marker.className = 'option-marker';
      marker.textContent = alphabet[index] || (index + 1).toString();

      const textSpan = document.createElement('span');
      textSpan.className = 'option-text';
      textSpan.textContent = optText;

      li.appendChild(marker);
      li.appendChild(textSpan);
      optionsList.appendChild(li);
    });

    // Reset AI suggestions card if previously visible
    aiCard.classList.add('hidden');
  }

  /**
   * Submits detected question to backend for AI analysis.
   */
  async function analyzeWithAI() {
    if (!currentQuizData || isAnalyzing) return;

    isAnalyzing = true;
    btnAnalyze.disabled = true;
    showLoading('Analyzing question with AI networking tutor...');
    hideBanner();

    try {
      const payload = {
        question: currentQuizData.question,
        options: currentQuizData.options,
        questionType: currentQuizData.questionType,
        pageTitle: currentQuizData.pageTitle || 'NetAcad Assessment'
      };

      const res = await fetch(`${currentBackendUrl}/analyze`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      hideLoading();

      if (!res.ok) {
        let errData;
        try {
          errData = await res.json();
        } catch {
          errData = { message: `Backend responded with HTTP ${res.status}` };
        }
        throw new Error(errData.message || 'AI analysis request failed.');
      }

      const result = await res.json();
      renderAiResponse(result);
      showBanner('Analysis completed. Review suggested answers and explanation below.', 'info');
    } catch (err) {
      hideLoading();
      showBanner(`AI Analysis Error: ${err.message}`, 'error');
    } finally {
      isAnalyzing = false;
      btnAnalyze.disabled = false;
    }
  }

  /**
   * Renders AI suggestion output into popup DOM safely.
   */
  function renderAiResponse(result) {
    aiCard.classList.remove('hidden');

    // Confidence badge
    const confidence = (result.confidence || 'medium').toLowerCase();
    aiConfidenceBadge.className = `confidence-badge ${confidence}`;
    aiConfidenceBadge.textContent = `${confidence.toUpperCase()} CONFIDENCE`;

    // Uncertainty / Needs More Context
    if (result.needsMoreContext || !result.answerIndexes || result.answerIndexes.length === 0) {
      aiUncertaintyAlert.classList.remove('hidden');
      aiUncertaintyMsg.textContent =
        result.explanation || 'Question requires additional network topology or visual context.';
    } else {
      aiUncertaintyAlert.classList.add('hidden');
    }

    // Reset option highlight classes
    const optionItems = optionsList.querySelectorAll('.option-item');
    optionItems.forEach((item) => item.classList.remove('highlighted-answer'));

    // Suggested Options List
    aiSuggestedAnswersList.textContent = '';
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const answerIndexes = Array.isArray(result.answerIndexes) ? result.answerIndexes : [];

    if (answerIndexes.length > 0) {
      answerIndexes.forEach((idx) => {
        const optionZeroIndex = idx - 1;
        const optText = currentQuizData.options[optionZeroIndex];

        // Highlight in question card options
        const matchItem = optionsList.querySelector(`.option-item[data-index="${idx}"]`);
        if (matchItem) {
          matchItem.classList.add('highlighted-answer');
        }

        // Add pill in AI card
        if (optText) {
          const pill = document.createElement('div');
          pill.className = 'suggested-pill';

          const marker = document.createElement('strong');
          marker.textContent = `[${alphabet[optionZeroIndex] || idx}]`;

          const textSpan = document.createElement('span');
          textSpan.textContent = optText;

          pill.appendChild(marker);
          pill.appendChild(textSpan);
          aiSuggestedAnswersList.appendChild(pill);
        }
      });
    } else {
      const nonePill = document.createElement('div');
      nonePill.className = 'suggested-pill';
      nonePill.textContent = 'No confident answer determined from text alone.';
      aiSuggestedAnswersList.appendChild(nonePill);
    }

    // Explanation
    aiExplanation.textContent = result.explanation || 'No detailed explanation provided.';

    // Smooth scroll down to AI suggestion
    aiCard.scrollIntoView({ behavior: 'smooth' });
  }

  /**
   * Clears currently detected quiz question and resets UI.
   */
  function clearQuestion() {
    currentQuizData = null;
    btnAnalyze.disabled = true;
    showEmptyState();
    hideBanner();
  }

  function showEmptyState() {
    emptyState.classList.remove('hidden');
    questionCard.classList.add('hidden');
    aiCard.classList.add('hidden');
  }

  function showLoading(msg) {
    loadingState.classList.remove('hidden');
    loadingText.textContent = msg;
  }

  function hideLoading() {
    loadingState.classList.add('hidden');
  }

  function showBanner(message, type = 'info') {
    noticeBanner.className = `banner ${type}`;
    noticeMessage.textContent = message;
    noticeBanner.classList.remove('hidden');
  }

  function hideBanner() {
    noticeBanner.classList.add('hidden');
  }

  function attachEventListeners() {
    btnScan.addEventListener('click', scanActiveTab);
    btnRescan.addEventListener('click', scanActiveTab);
    btnAnalyze.addEventListener('click', analyzeWithAI);
    btnClear.addEventListener('click', clearQuestion);

    btnCloseBanner.addEventListener('click', hideBanner);

    btnOpenOptions.addEventListener('click', (e) => {
      e.preventDefault();
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.openOptionsPage) {
        chrome.runtime.openOptionsPage();
      } else {
        window.open('options.html', '_blank');
      }
    });
  }

  // Run on DOM load
  document.addEventListener('DOMContentLoaded', init);
})();
