/**
 * NetAcad AI Quiz Assistant - Options Controller
 */

(function () {
  'use strict';

  const DEFAULT_BACKEND_URL = 'http://127.0.0.1:8787';

  const backendUrlInput = document.getElementById('backendUrlInput');
  const btnTestConnection = document.getElementById('btnTestConnection');
  const btnSave = document.getElementById('btnSave');
  const btnReset = document.getElementById('btnReset');
  const connectionStatusBox = document.getElementById('connectionStatusBox');
  const connectionStatusText = document.getElementById('connectionStatusText');

  /**
   * Validates backend URL. Strict security check: must be localhost or 127.0.0.1 loopback.
   */
  function validateUrl(urlStr) {
    if (!urlStr) return { valid: false, error: 'Backend URL cannot be empty.' };

    try {
      const url = new URL(urlStr);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        return { valid: false, error: 'Protocol must be http: or https:' };
      }

      const host = url.hostname.toLowerCase();
      const isLoopback = host === 'localhost' || host === '127.0.0.1' || host === '::1';

      if (!isLoopback) {
        return {
          valid: false,
          error: 'Security restriction: Backend URL must point to localhost or 127.0.0.1 loopback address.'
        };
      }

      return { valid: true, cleanUrl: url.origin };
    } catch {
      return { valid: false, error: 'Invalid URL format. Example: http://127.0.0.1:8787' };
    }
  }

  /**
   * Loads saved settings on page load.
   */
  function loadSettings() {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) {
      chrome.storage.sync.get(['backendUrl'], (result) => {
        if (result && result.backendUrl) {
          backendUrlInput.value = result.backendUrl;
        } else {
          backendUrlInput.value = DEFAULT_BACKEND_URL;
        }
      });
    } else {
      const saved = localStorage.getItem('netacad_backend_url');
      backendUrlInput.value = saved || DEFAULT_BACKEND_URL;
    }
  }

  /**
   * Saves settings to Chrome storage.
   */
  function saveSettings() {
    const rawVal = backendUrlInput.value.trim();
    const validation = validateUrl(rawVal);

    if (!validation.valid) {
      showStatus(validation.error, 'error');
      return;
    }

    const cleanUrl = validation.cleanUrl;
    backendUrlInput.value = cleanUrl;

    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) {
      chrome.storage.sync.set({ backendUrl: cleanUrl }, () => {
        showStatus('Settings saved successfully!', 'success');
      });
    } else {
      localStorage.setItem('netacad_backend_url', cleanUrl);
      showStatus('Settings saved to local storage.', 'success');
    }
  }

  /**
   * Tests connection to local backend health endpoint.
   */
  async function testConnection() {
    const rawVal = backendUrlInput.value.trim();
    const validation = validateUrl(rawVal);

    if (!validation.valid) {
      showStatus(validation.error, 'error');
      return;
    }

    showStatus('Testing connection to ' + validation.cleanUrl + '...', 'warning');

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);

      const res = await fetch(`${validation.cleanUrl}/health`, {
        method: 'GET',
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        if (data.configured) {
          showStatus(
            `Connection successful! Backend is online and AI provider is configured (Model: ${data.model || 'OpenAI-compatible'}).`,
            'success'
          );
        } else {
          showStatus(
            'Backend is reachable, but AI_API_KEY is missing in backend/.env file. Please add your key to enable AI answers.',
            'warning'
          );
        }
      } else {
        showStatus(`Backend returned HTTP status ${res.status}. Check backend terminal logs.`, 'error');
      }
    } catch (err) {
      showStatus(
        `Connection failed (${err.message}). Make sure the backend server is running via "node server.js" in the backend directory.`,
        'error'
      );
    }
  }

  function resetToDefault() {
    backendUrlInput.value = DEFAULT_BACKEND_URL;
    saveSettings();
  }

  function showStatus(text, type) {
    connectionStatusBox.className = `status-box ${type}`;
    connectionStatusText.textContent = text;
    connectionStatusBox.classList.remove('hidden');
  }

  document.addEventListener('DOMContentLoaded', () => {
    loadSettings();
    btnTestConnection.addEventListener('click', testConnection);
    btnSave.addEventListener('click', saveSettings);
    btnReset.addEventListener('click', resetToDefault);
  });
})();
