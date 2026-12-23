/**
 * NetAcad AI Quiz Assistant - Content Script
 * 
 * Safely scans visible Cisco NetAcad / Skills For All quiz questions and answer options.
 * Does NOT interact with, click, or submit any quiz inputs.
 * Follows strict ethical constraints: read-only visible DOM extraction.
 */

(function () {
  'use strict';

  // Prevent multiple injections
  if (window.__NETACAD_QUIZ_ASSISTANT_INJECTED__) {
    return;
  }
  window.__NETACAD_QUIZ_ASSISTANT_INJECTED__ = true;

  /**
   * Sanitizes and cleans text extracted from DOM nodes.
   * Removes excess whitespace and control characters.
   */
  function cleanText(raw) {
    if (!raw) return '';
    return raw
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n\s*\n/g, '\n')
      .trim();
  }

  /**
   * Strips redundant leading markers like "A.", "B)", "[A]", "1." from option labels.
   */
  function stripLeadingMarker(text) {
    if (!text) return '';
    return text.replace(/^(\[[A-Za-z0-9]\]|[A-Za-z0-9][\.\)\:\-]\s*)/, '').trim();
  }

  /**
   * Checks whether an element is visible to the learner.
   */
  function isVisible(el) {
    if (!el) return false;
    // Check if element or parent has display: none or visibility: hidden
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    // Check bounding box dimensions
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  /**
   * Checks if an element contains topology diagrams, network schematics, or images.
   */
  function detectVisualContext(container) {
    if (!container) return false;
    const images = container.querySelectorAll('img, svg, canvas');
    for (const img of images) {
      if (isVisible(img)) {
        // Exclude tiny icons or status indicators (< 32px)
        const rect = img.getBoundingClientRect();
        if (rect.width >= 32 && rect.height >= 32) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Extracts label text associated with an input element (radio or checkbox).
   */
  function getLabelForInput(input) {
    // 1. Direct label element via "for" attribute
    if (input.id) {
      const label = document.querySelector(`label[for="${CSS.escape(input.id)}"]`);
      if (label && isVisible(label)) {
        const text = cleanText(label.textContent);
        if (text) return text;
      }
    }

    // 2. Parent or ancestor label
    const parentLabel = input.closest('label');
    if (parentLabel && isVisible(parentLabel)) {
      // Clone label to remove input's own text if any
      const clone = parentLabel.cloneNode(true);
      const clonedInputs = clone.querySelectorAll('input, .sr-only, [aria-hidden="true"]');
      clonedInputs.forEach((el) => el.remove());
      const text = cleanText(clone.textContent);
      if (text) return text;
    }

    // 3. aria-labelledby
    const labelledBy = input.getAttribute('aria-labelledby');
    if (labelledBy) {
      const parts = labelledBy.split(/\s+/);
      const textParts = parts
        .map((id) => {
          const el = document.getElementById(id);
          return el && isVisible(el) ? cleanText(el.textContent) : '';
        })
        .filter(Boolean);
      if (textParts.length > 0) return textParts.join(' ');
    }

    // 4. aria-label attribute
    const ariaLabel = input.getAttribute('aria-label');
    if (ariaLabel && cleanText(ariaLabel)) {
      return cleanText(ariaLabel);
    }

    // 5. Next sibling text or adjacent span/div
    let sibling = input.nextElementSibling;
    while (sibling) {
      if (isVisible(sibling)) {
        const text = cleanText(sibling.textContent);
        if (text) return text;
      }
      sibling = sibling.nextElementSibling;
    }

    // 6. Parent container text excluding the input
    const parent = input.parentElement;
    if (parent && isVisible(parent)) {
      const clone = parent.cloneNode(true);
      const clonedInputs = clone.querySelectorAll('input, button');
      clonedInputs.forEach((el) => el.remove());
      const text = cleanText(clone.textContent);
      if (text) return text;
    }

    return '';
  }

  /**
   * Core scanning algorithm.
   * Can be invoked on the active DOM or a target sub-root.
   */
  function scanQuizQuestion(root = document) {
    const pageTitle = cleanText(document.title) || 'Cisco NetAcad Assessment';
    const pageUrl = window.location.origin + window.location.pathname;

    // Selector strategies ordered by semantic fidelity
    const candidateContainers = [
      // Cisco NetAcad / Canvas question containers
      '.quiz_question',
      '.question_holder',
      '.display_question',
      '.question',
      // Skills for All / Modern NetAcad assessment containers
      '[data-test*="question"]',
      '.cisco-quiz-question',
      '.assessment-question',
      'fieldset[role="radiogroup"]',
      'fieldset',
      '.quiz-content',
      'main'
    ];

    let targetContainer = null;
    let detectedInputs = [];
    let questionPrompt = '';
    let questionType = 'single';
    let options = [];
    let hasVisualContext = false;

    // Strategy A: Find question container with inputs
    for (const selector of candidateContainers) {
      const containers = root.querySelectorAll(selector);
      for (const container of containers) {
        if (!isVisible(container)) continue;

        const inputs = Array.from(
          container.querySelectorAll('input[type="radio"], input[type="checkbox"], [role="radio"], [role="checkbox"]')
        ).filter(isVisible);

        if (inputs.length >= 2) {
          targetContainer = container;
          detectedInputs = inputs;
          break;
        }
      }
      if (targetContainer) break;
    }

    // Strategy B: If no specific container found, look for all visible radios or checkboxes on page
    if (!targetContainer || detectedInputs.length < 2) {
      const allRadios = Array.from(root.querySelectorAll('input[type="radio"], [role="radio"]')).filter(isVisible);
      const allCheckboxes = Array.from(root.querySelectorAll('input[type="checkbox"], [role="checkbox"]')).filter(isVisible);

      if (allRadios.length >= 2) {
        detectedInputs = allRadios;
        targetContainer = allRadios[0].closest('fieldset, form, div.question, div') || document.body;
      } else if (allCheckboxes.length >= 2) {
        detectedInputs = allCheckboxes;
        targetContainer = allCheckboxes[0].closest('fieldset, form, div.question, div') || document.body;
      }
    }

    // If still no valid options
    if (detectedInputs.length < 2) {
      return {
        success: false,
        error: 'NO_QUESTION_DETECTED',
        message: 'Could not detect any visible quiz question with at least 2 options on this page.',
        pageTitle,
        pageUrl
      };
    }

    // Determine question type from inputs
    const isCheckbox = detectedInputs.some(
      (inp) => inp.type === 'checkbox' || inp.getAttribute('role') === 'checkbox'
    );
    questionType = isCheckbox ? 'multiple' : 'single';

    // Extract Question Prompt
    const promptSelectors = [
      '.question_text',
      '.questiontext',
      '.prompt',
      '.question-prompt',
      '.header .text',
      'legend',
      '[data-test="question-text"]',
      '.assessment-prompt',
      'h2',
      'h3',
      'h4',
      'p'
    ];

    if (targetContainer) {
      hasVisualContext = detectVisualContext(targetContainer);

      for (const pSel of promptSelectors) {
        const pEl = targetContainer.querySelector(pSel);
        if (pEl && isVisible(pEl)) {
          const text = cleanText(pEl.textContent);
          // Ensure prompt is substantial (> 10 characters) and not an answer label
          if (text.length >= 10 && !detectedInputs.some((inp) => pEl.contains(inp))) {
            questionPrompt = text;
            break;
          }
        }
      }

      // Fallback: If no prompt found via selector, look at preceding siblings or legend
      if (!questionPrompt) {
        const legend = targetContainer.querySelector('legend');
        if (legend && isVisible(legend)) {
          questionPrompt = cleanText(legend.textContent);
        }
      }
    }

    // Global prompt fallback if question text is outside container
    if (!questionPrompt && detectedInputs.length > 0) {
      const firstInput = detectedInputs[0];
      let prev = firstInput.parentElement;
      while (prev && prev !== document.body && !questionPrompt) {
        const headings = prev.querySelectorAll('h1, h2, h3, h4, .question_text, p');
        for (const h of headings) {
          if (isVisible(h) && cleanText(h.textContent).length > 10 && !h.contains(firstInput)) {
            questionPrompt = cleanText(h.textContent);
            break;
          }
        }
        prev = prev.parentElement;
      }
    }

    // Default prompt if still missing
    if (!questionPrompt) {
      questionPrompt = 'Cisco NetAcad Assessment Question (prompt selector not found)';
    }

    // Extract options and deduplicate
    const seenOptions = new Set();
    for (const input of detectedInputs) {
      let labelText = getLabelForInput(input);
      if (labelText) {
        labelText = stripLeadingMarker(labelText);
        if (labelText && !seenOptions.has(labelText.toLowerCase())) {
          seenOptions.add(labelText.toLowerCase());
          options.push(labelText);
        }
      }
    }

    // Fallback if inputs had no direct labels: check sibling text containers
    if (options.length < 2 && targetContainer) {
      const textContainers = targetContainer.querySelectorAll(
        '.answer_label, .option, .radio-label, .mat-radio-label-content, li'
      );
      for (const tc of textContainers) {
        if (isVisible(tc)) {
          let text = cleanText(tc.textContent);
          if (text) {
            text = stripLeadingMarker(text);
            if (text && text.length > 1 && !seenOptions.has(text.toLowerCase())) {
              seenOptions.add(text.toLowerCase());
              options.push(text);
            }
          }
        }
      }
    }

    if (options.length < 2) {
      return {
        success: false,
        error: 'INSUFFICIENT_OPTIONS',
        message: 'Detected question inputs, but could not read at least 2 distinct option labels.',
        pageTitle,
        pageUrl,
        partialPrompt: questionPrompt
      };
    }

    // Check if prompt text explicitly indicates multiple selection
    // e.g. "Choose two", "Select all that apply", "(Choose 3)"
    const multipleKeywords = /(choose|select)\s+(two|three|four|2|3|4|all)|check all that apply/i;
    if (multipleKeywords.test(questionPrompt)) {
      questionType = 'multiple';
    }

    return {
      success: true,
      question: questionPrompt,
      options,
      questionType,
      pageTitle,
      pageUrl,
      hasVisualContext,
      optionsCount: options.length,
      extractedAt: new Date().toISOString()
    };
  }

  // Listen for messages from popup or background script
  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      if (request.action === 'SCAN_QUIZ') {
        try {
          const result = scanQuizQuestion(document);
          sendResponse(result);
        } catch (err) {
          sendResponse({
            success: false,
            error: 'SCANNER_EXCEPTION',
            message: err && err.message ? err.message : 'Unknown scanning error occurred.'
          });
        }
      } else if (request.action === 'PING') {
        sendResponse({ success: true, message: 'PONG', version: '1.0.0' });
      }
      return true; // Keep message channel open for async response
    });
  }

  // Expose on window for testing or simulator environment
  window.__NetAcadQuizScanner = {
    scanQuizQuestion,
    cleanText,
    isVisible,
    detectVisualContext
  };
})();
