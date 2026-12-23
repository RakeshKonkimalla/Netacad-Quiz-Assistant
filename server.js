/**
 * NetAcad AI Quiz Assistant - Local Express Backend
 * 
 * Provides local API endpoints for the NetAcad Chrome Extension.
 * Communicates with OpenAI-compatible AI providers to analyze quiz questions.
 * 
 * Security:
 * - Binds strictly to 127.0.0.1 (loopback only)
 * - Validates all inputs and enforces payload limits
 * - Keeps API credentials securely in environment variables
 */

require('dotenv').config();
const express = require('express');
const cors = require('cors');

const app = express();

const PORT = parseInt(process.env.PORT, 10) || 8787;
const HOST = '127.0.0.1'; // Strictly loopback address
const AI_API_KEY = process.env.AI_API_KEY || '';
const AI_BASE_URL = (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
const AI_MODEL = process.env.AI_MODEL || 'gpt-4o-mini';

// CORS configuration: Allow Chrome Extension origins and local testing
app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (e.g. curl or internal tests)
    if (!origin) return callback(null, true);
    if (
      origin.startsWith('chrome-extension://') ||
      origin.startsWith('http://localhost') ||
      origin.startsWith('http://127.0.0.1')
    ) {
      return callback(null, true);
    }
    return callback(new Error('CORS policy: Access denied from this origin.'));
  },
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type']
}));

// Request body size limit
app.use(express.json({ limit: '100kb' }));

/**
 * Validates input payload for /analyze
 */
function validateAnalyzePayload(body) {
  if (!body || typeof body !== 'object') {
    return { valid: false, error: 'Request body must be a JSON object.' };
  }

  const { question, options, questionType, pageTitle } = body;

  // Question validation
  if (typeof question !== 'string' || question.trim().length < 3) {
    return { valid: false, error: 'Field "question" must be a non-empty string of at least 3 characters.' };
  }
  if (question.length > 4000) {
    return { valid: false, error: 'Field "question" exceeds maximum allowed length of 4000 characters.' };
  }

  // Options validation
  if (!Array.isArray(options) || options.length < 2) {
    return { valid: false, error: 'Field "options" must be an array with at least 2 answer options.' };
  }
  if (options.length > 10) {
    return { valid: false, error: 'Field "options" exceeds maximum allowed count of 10 options.' };
  }

  for (let i = 0; i < options.length; i++) {
    const opt = options[i];
    if (typeof opt !== 'string' || opt.trim().length === 0) {
      return { valid: false, error: `Option at index ${i + 1} must be a non-empty string.` };
    }
    if (opt.length > 1000) {
      return { valid: false, error: `Option at index ${i + 1} exceeds maximum allowed length of 1000 characters.` };
    }
  }

  // QuestionType validation
  const validTypes = ['single', 'multiple'];
  if (questionType && !validTypes.includes(questionType)) {
    return { valid: false, error: 'Field "questionType" must be either "single" or "multiple".' };
  }

  // PageTitle validation
  if (pageTitle !== undefined && typeof pageTitle !== 'string') {
    return { valid: false, error: 'Field "pageTitle" must be a string.' };
  }

  return { valid: true };
}

/**
 * Robustly parses AI JSON output, extracting from markdown code fences if present.
 */
function parseAiJson(rawText, optionsCount) {
  if (!rawText || typeof rawText !== 'string') {
    throw new Error('AI returned an empty response.');
  }

  let text = rawText.trim();

  // Strip markdown code block fences if present: ```json ... ```
  const codeBlockMatch = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (codeBlockMatch && codeBlockMatch[1]) {
    text = codeBlockMatch[1].trim();
  }

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (jsonErr) {
    // Attempt relaxed parsing or fallback regex extraction
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        parsed = JSON.parse(jsonMatch[0]);
      } catch (innerErr) {
        throw new Error('Could not parse valid JSON from AI response: ' + jsonErr.message);
      }
    } else {
      throw new Error('AI response did not contain a valid JSON object.');
    }
  }

  // Validate answerIndexes
  let rawIndexes = parsed.answerIndexes;
  if (!Array.isArray(rawIndexes)) {
    if (typeof rawIndexes === 'number') {
      rawIndexes = [rawIndexes];
    } else {
      rawIndexes = [];
    }
  }

  // Filter indexes: must be integer within [1, optionsCount]
  const validIndexes = rawIndexes
    .map((val) => parseInt(val, 10))
    .filter((num) => !isNaN(num) && num >= 1 && num <= optionsCount);

  // Deduplicate
  const uniqueIndexes = [...new Set(validIndexes)];

  // Validate confidence level
  const validConfidenceLevels = ['high', 'medium', 'low'];
  let confidence = (parsed.confidence || 'medium').toLowerCase();
  if (!validConfidenceLevels.includes(confidence)) {
    confidence = 'medium';
  }

  return {
    answerIndexes: uniqueIndexes,
    explanation: typeof parsed.explanation === 'string' ? parsed.explanation.trim() : 'No explanation provided.',
    confidence: confidence,
    needsMoreContext: Boolean(parsed.needsMoreContext) || uniqueIndexes.length === 0
  };
}

/**
 * Formats prompt for OpenAI-compatible chat completion.
 */
function buildAiPrompt(question, options, questionType, pageTitle) {
  const formattedOptions = options
    .map((opt, idx) => `[Option ${idx + 1}]: ${opt}`)
    .join('\n');

  const systemMessage = [
    'You are a rigorous, highly knowledgeable Cisco Networking Academy (NetAcad) and CCNA/CCNP tutor.',
    'Your goal is to help learners understand networking concepts by evaluating quiz questions.',
    'Instructions:',
    '1. Analyze the question and every provided option based on authoritative networking principles (OSI model, TCP/IP, Ethernet, IPv4/IPv6, subnetting, switching, routing protocols, VLANs, ACLs, NAT, DHCP, DNS, security).',
    '2. Evaluate each option independently and identify which option(s) are defensibly correct.',
    questionType === 'multiple'
      ? '3. This is a MULTIPLE-CHOICE question. Identify ALL correct options. If the question prompt asks for a specific number (e.g. "Choose two"), select exactly that count.'
      : '3. This is a SINGLE-CHOICE question. Identify the ONE best and most accurate option.',
    '4. Do not assume the longest option is correct. Never fabricate missing topology or visual diagrams.',
    '5. If the question depends on an unseen diagram, topology, or exhibits missing context that makes answering definitively impossible, set "needsMoreContext" to true and leave "answerIndexes" empty [].',
    '6. Provide a concise, educational explanation explaining WHY the correct option(s) are correct and why other options are incorrect.',
    '7. Output MUST BE strictly valid JSON in the exact schema specified below, without any surrounding conversational text.',
    '',
    'Required JSON Schema:',
    '{',
    '  "answerIndexes": [1],',
    '  "explanation": "Concise technical explanation.",',
    '  "confidence": "high" | "medium" | "low",',
    '  "needsMoreContext": false',
    '}'
  ].join('\n');

  const userContent = [
    pageTitle ? `Context/Topic: ${pageTitle}` : '',
    `Question Type: ${questionType === 'multiple' ? 'Multiple-choice (may have multiple correct answers)' : 'Single-choice (one correct answer)'}`,
    '',
    `Question Prompt:`,
    question,
    '',
    `Options:`,
    formattedOptions,
    '',
    `Evaluate the options and output the JSON response only.`
  ].filter(Boolean).join('\n');

  return { systemMessage, userContent };
}

// -------------------------------------------------------------
// Routes
// -------------------------------------------------------------

/**
 * GET /health
 * Status check and AI provider configuration report
 */
app.get('/health', (req, res) => {
  const hasKey = Boolean(AI_API_KEY && AI_API_KEY.trim().length > 0);
  res.json({
    status: 'ok',
    configured: hasKey,
    model: AI_MODEL,
    providerBaseUrl: AI_BASE_URL,
    timestamp: new Date().toISOString()
  });
});

/**
 * POST /analyze
 * Analyzes question and options using AI model
 */
app.post('/analyze', async (req, res) => {
  const validation = validateAnalyzePayload(req.body);
  if (!validation.valid) {
    return res.status(400).json({
      error: 'VALIDATION_ERROR',
      message: validation.error
    });
  }

  const { question, options, questionType = 'single', pageTitle = '' } = req.body;

  if (!AI_API_KEY || AI_API_KEY.trim().length === 0) {
    return res.status(503).json({
      error: 'MISSING_API_KEY',
      message: 'AI_API_KEY is not configured in backend/.env. Please configure your API key.'
    });
  }

  const { systemMessage, userContent } = buildAiPrompt(question, options, questionType, pageTitle);

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 35000); // 35s timeout

    const requestPayload = {
      model: AI_MODEL,
      messages: [
        { role: 'system', content: systemMessage },
        { role: 'user', content: userContent }
      ],
      temperature: 0.1,
      // Some providers support response_format: { type: "json_object" }
      response_format: { type: 'json_object' }
    };

    const response = await fetch(`${AI_BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${AI_API_KEY}`
      },
      body: JSON.stringify(requestPayload),
      signal: controller.signal
    });

    clearTimeout(timeout);

    if (!response.ok) {
      let errorBody = '';
      try {
        const errorJson = await response.json();
        errorBody = (errorJson && errorJson.error && errorJson.error.message) || JSON.stringify(errorJson);
      } catch {
        errorBody = await response.text();
      }

      if (response.status === 401) {
        return res.status(401).json({
          error: 'INVALID_API_KEY',
          message: 'The AI provider rejected the API key (401 Unauthorized). Please check your key in backend/.env.'
        });
      }
      if (response.status === 429) {
        return res.status(429).json({
          error: 'RATE_LIMIT_EXCEEDED',
          message: 'AI Provider rate limit or quota exceeded. Please check your provider account credits/limits.'
        });
      }
      if (response.status === 404) {
        return res.status(404).json({
          error: 'MODEL_NOT_FOUND',
          message: `Model "${AI_MODEL}" was not found or is unsupported by provider at ${AI_BASE_URL}.`
        });
      }

      return res.status(502).json({
        error: 'AI_PROVIDER_ERROR',
        message: `AI provider error (HTTP ${response.status}): ${errorBody.slice(0, 300)}`
      });
    }

    const data = await response.json();
    const rawAiReply = data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;

    if (!rawAiReply) {
      return res.status(502).json({
        error: 'EMPTY_AI_RESPONSE',
        message: 'AI provider returned an empty completion message.'
      });
    }

    const parsedResult = parseAiJson(rawAiReply, options.length);
    return res.json(parsedResult);

  } catch (err) {
    if (err.name === 'AbortError') {
      return res.status(504).json({
        error: 'REQUEST_TIMEOUT',
        message: 'AI provider request timed out after 35 seconds. Please try again.'
      });
    }

    return res.status(500).json({
      error: 'SERVER_EXCEPTION',
      message: 'Internal server error while processing AI analysis: ' + (err.message || 'Unknown')
    });
  }
});

// Central 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'NOT_FOUND', message: `Route ${req.method} ${req.path} not found.` });
});

// Central error handler
app.use((err, req, res, next) => {
  res.status(500).json({
    error: 'INTERNAL_ERROR',
    message: err.message || 'An unexpected error occurred.'
  });
});

// Start server
if (require.main === module) {
  app.listen(PORT, HOST, () => {
    console.log(`=======================================================`);
    console.log(` NetAcad AI Quiz Assistant - Local Backend Running     `);
    console.log(` Binding:   http://${HOST}:${PORT}                     `);
    console.log(` Model:     ${AI_MODEL}                                `);
    console.log(` Provider:  ${AI_BASE_URL}                            `);
    console.log(` Configured: ${AI_API_KEY ? 'Yes (Key loaded)' : 'No (API Key missing in .env)'}`);
    console.log(`=======================================================`);
  });
}

// Export for unit tests
module.exports = {
  app,
  validateAnalyzePayload,
  parseAiJson,
  buildAiPrompt
};
