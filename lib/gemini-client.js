// lib/gemini-client.js
// Client for Google Gemini API with dynamic model discovery, multi-model fallback,
// structured extraction, sanitized diagnostics, and bounded timeout controls.
// Keeps credentials strictly server-side.

export const GEMINI_CONFIG = {
  defaultModel: 'gemini-flash-lite-latest',
  fallbackCandidates: [
    'gemini-flash-lite-latest',
    'gemini-flash-latest',
    'gemini-pro-latest',
    'gemini-2.5-flash-lite'
  ],
  baseUrl: 'https://generativelanguage.googleapis.com/v1beta/models'
};

const INCOMPATIBLE_MODEL_KEYWORDS = [
  'tts',
  'audio',
  'speech',
  'voice',
  'image',
  'imagen',
  'video',
  'veo',
  'embed',
  'embedding',
  'realtime',
  'live',
  'transcribe'
];

/**
 * Returns true only if the model is compatible with text input and structured JSON text output.
 * Excludes TTS, audio, image-generation, video, embedding, realtime models, non-Gemini architectures,
 * and models that return 404 "no longer available to new users" (gemini-2.5-flash / gemini-2.5-pro).
 */
export function isTextJsonCompatibleModel(modelName) {
  if (!modelName || typeof modelName !== 'string') return false;
  const name = modelName.toLowerCase();
  for (const kw of INCOMPATIBLE_MODEL_KEYWORDS) {
    if (name.includes(kw)) return false;
  }
  // Exclude legacy checkpoints that are unavailable to new API keys
  if (name === 'gemini-2.5-flash' || name === 'gemini-2.5-pro') return false;
  // Must be a Gemini model (strictly exclude Gemma, Imagen, etc.)
  return name.startsWith('gemini');
}

let cachedActiveModel = null;
let lastDiagnostic = {
  hasKey: false,
  model: null,
  status: 'uninitialized',
  errorCode: 'NONE',
  details: ''
};

/**
 * Returns the currently active or configured Gemini model.
 * If GEMINI_MODEL specifies an incompatible model (e.g. TTS), falls back to a verified text model.
 */
export function getGeminiModel() {
  const envModel = process.env.GEMINI_MODEL ? process.env.GEMINI_MODEL.trim() : null;
  if (envModel && isTextJsonCompatibleModel(envModel)) {
    return envModel;
  }
  return cachedActiveModel || GEMINI_CONFIG.defaultModel;
}

/**
 * Returns the configured LLM provider: 'mock' (default, deterministic) or 'gemini'.
 */
export function getLlmProvider() {
  const raw = (process.env.LLM_PROVIDER || 'mock').trim().toLowerCase();
  return raw === 'gemini' ? 'gemini' : 'mock';
}

/**
 * Returns the configured maximum LLM call cap (default 10).
 */
export function getMaxLlmCalls() {
  const parsed = Number.parseInt(process.env.MAX_LLM_CALLS || '10', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 10;
}

let totalGeminiCallsCount = 0;

export function getTotalLlmCallsCount() {
  return totalGeminiCallsCount;
}

export function resetLlmCallsCount() {
  totalGeminiCallsCount = 0;
}

export function createLlmBudget(maxCalls = getMaxLlmCalls()) {
  let used = 0;
  return {
    maxCalls,
    get used() { return used; },
    tryConsume() {
      if (used >= maxCalls) return false;
      used += 1;
      return true;
    }
  };
}

/**
 * Checks if live Gemini calls are enabled (LLM_PROVIDER=gemini and GEMINI_API_KEY present).
 */
export function hasGeminiKey() {
  return getLlmProvider() === 'gemini' && Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 10);
}

/**
 * Returns sanitized server-side diagnostics without leaking credentials.
 */
export function getGeminiDiagnostics() {
  return {
    hasKey: hasGeminiKey(),
    configuredModel: process.env.GEMINI_MODEL || null,
    activeModel: getGeminiModel(),
    lastStatus: lastDiagnostic.status,
    errorCode: lastDiagnostic.errorCode,
    details: lastDiagnostic.details
  };
}

/**
 * Classifies an error into a standardized, sanitized diagnostic code.
 */
export function classifyGeminiError(err) {
  if (!err) return { code: 'NONE', message: '' };
  const msg = err.message || String(err);

  if (msg.includes('LLM_CALL_CAP_EXCEEDED') || msg.includes('MAX_LLM_CALLS')) {
    return { code: 'CALL_CAP_EXCEEDED', message: 'MAX_LLM_CALLS cap reached for this session/request.' };
  }
  if (msg.includes('MISSING_CREDENTIALS')) {
    return { code: 'MISSING_KEY', message: 'GEMINI_API_KEY is not configured in server environment.' };
  }
  if (msg.includes('INCOMPATIBLE_MODEL') || msg.includes('output modality') || msg.includes('audio') || msg.includes('tts') || msg.includes('MODALITY_NOT_SUPPORTED')) {
    return { code: 'INCOMPATIBLE_MODEL_MODALITY', message: 'Configured or requested Gemini model does not support structured text/JSON output.' };
  }
  if (msg.includes('401') || msg.includes('403') || msg.includes('API_KEY_INVALID')) {
    return { code: 'AUTH_ERROR', message: 'Authentication failed. Please verify GEMINI_API_KEY permissions.' };
  }
  if (msg.includes('404') || msg.includes('not found') || msg.includes('UNAVAILABLE_MODEL')) {
    return { code: 'UNAVAILABLE_MODEL', message: 'Requested Gemini model is not supported or unavailable for this key.' };
  }
  if (msg.includes('429') || msg.includes('RATE_LIMITED') || msg.includes('quota')) {
    return { code: 'RATE_LIMITED', message: 'Gemini API rate limit or project quota reached (HTTP 429).' };
  }
  if (msg.includes('503') || msg.includes('high demand') || msg.includes('HIGH_DEMAND')) {
    return { code: 'HIGH_DEMAND', message: 'Gemini model is currently experiencing temporary high demand (HTTP 503).' };
  }
  if (msg.includes('TIMEOUT') || msg.includes('AbortError')) {
    return { code: 'TIMEOUT', message: 'Gemini API request timed out after 8 seconds.' };
  }
  if (msg.includes('INVALID_STRUCTURED_OUTPUT') || msg.includes('JSON')) {
    return { code: 'INVALID_STRUCTURED_OUTPUT', message: 'Gemini response could not be parsed into expected JSON schema.' };
  }

  return { code: 'API_ERROR', message: 'External Gemini API request failed.' };
}

let discoveredContentModels = null;

/**
 * Dynamically queries Google AI Studio to discover valid models supporting generateContent for this key.
 * Strictly excludes TTS, audio, image, and other non-text generation models.
 */
async function discoverContentModels(apiKey, externalSignal = null) {
  if (discoveredContentModels && discoveredContentModels.length > 0) {
    return discoveredContentModels;
  }
  if (externalSignal?.aborted) {
    return GEMINI_CONFIG.fallbackCandidates.filter(isTextJsonCompatibleModel);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`, {
      headers: { 'Accept': 'application/json' },
      signal: controller.signal
    });
    clearTimeout(timer);

    if (res.ok) {
      const json = await res.json();
      const models = json.models || [];
      const contentModels = models
        .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
        .map(m => m.name.replace(/^models\//, ''))
        .filter(isTextJsonCompatibleModel);

      if (contentModels.length > 0) {
        discoveredContentModels = contentModels;
        return discoveredContentModels;
      }
    }
  } catch (err) {
    // Graceful fallback to default candidates
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }

  return GEMINI_CONFIG.fallbackCandidates.filter(isTextJsonCompatibleModel);
}

/**
 * Executes a structured Gemini prompt with timeout, model fallback, and request-scoped diagnostics.
 * @param {string} prompt
 * @param {object} options
 */
export async function callGemini(prompt, options = {}) {
  const reqDiag = options.requestDiagnostics || null;
  const stage = options.stage || 'inference';

  const updateDiag = (status, code, details, model = null) => {
    lastDiagnostic = {
      hasKey: Boolean(process.env.GEMINI_API_KEY),
      model: model || getGeminiModel(),
      status,
      errorCode: code,
      details
    };
    if (reqDiag) {
      reqDiag.hasKey = Boolean(process.env.GEMINI_API_KEY);
      if (model) reqDiag.activeModel = model;
      reqDiag.status = status;
      reqDiag.errorCode = code;
      reqDiag.details = details;
      if (!reqDiag.stages) reqDiag.stages = {};
      reqDiag.stages[stage] = { status, model: model || reqDiag.activeModel, code };
    }
  };

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    updateDiag('missing_credentials', 'MISSING_KEY', 'GEMINI_API_KEY environment variable is not set.');
    throw new Error('MISSING_CREDENTIALS: GEMINI_API_KEY environment variable is not set.');
  }

  const maxCalls = Number(options.maxLlmCalls) || getMaxLlmCalls();
  if (options.llmBudget) {
    if (!options.llmBudget.tryConsume()) {
      updateDiag('call_cap_exceeded', 'CALL_CAP_EXCEEDED', `Reached MAX_LLM_CALLS (${options.llmBudget.maxCalls}) cap.`);
      throw new Error(`LLM_CALL_CAP_EXCEEDED: Reached MAX_LLM_CALLS (${options.llmBudget.maxCalls}) cap.`);
    }
  } else if (totalGeminiCallsCount >= maxCalls) {
    updateDiag('call_cap_exceeded', 'CALL_CAP_EXCEEDED', `Reached MAX_LLM_CALLS (${maxCalls}) cap.`);
    throw new Error(`LLM_CALL_CAP_EXCEEDED: Reached MAX_LLM_CALLS (${maxCalls}) cap.`);
  }
  totalGeminiCallsCount += 1;

  // Confirmed models through Google's current model-list endpoint (strictly text/JSON compatible)
  const rawConfirmedModels = await discoverContentModels(apiKey, options.signal);
  const confirmedModels = rawConfirmedModels.filter(isTextJsonCompatibleModel);
  if (reqDiag) {
    reqDiag.confirmedModels = confirmedModels.slice(0, 6);
  }

  // Check requested / configured model
  const requestedModel = options.model || (process.env.GEMINI_MODEL ? process.env.GEMINI_MODEL.trim() : null);
  let targetModel = null;

  if (requestedModel) {
    if (!isTextJsonCompatibleModel(requestedModel)) {
      const classified = classifyGeminiError(new Error(`INCOMPATIBLE_MODEL: Model "${requestedModel}" does not support structured JSON text generation.`));
      updateDiag('incompatible_model', classified.code, classified.message, requestedModel);
    } else {
      targetModel = requestedModel;
    }
  }

  if (!targetModel) {
    // Select verified active general-purpose text model:
    // Prioritize active aliases confirmed for this key: gemini-flash-lite-latest -> gemini-flash-latest -> gemini-pro-latest
    const flashLiteLatest = confirmedModels.find(m => m === 'gemini-flash-lite-latest');
    const flashLatest = confirmedModels.find(m => m === 'gemini-flash-latest');
    const proLatest = confirmedModels.find(m => m === 'gemini-pro-latest');
    const anyFlash = confirmedModels.find(m => m.includes('flash'));
    const anyModel = confirmedModels[0];
    targetModel = flashLiteLatest || flashLatest || proLatest || anyFlash || anyModel || GEMINI_CONFIG.defaultModel;
  }

  // Bounded attempts: try at most 3 compatible models
  const candidatePool = [
    targetModel,
    ...confirmedModels.filter(m => m !== targetModel),
    ...GEMINI_CONFIG.fallbackCandidates.filter(m => m !== targetModel)
  ];
  const modelsToTry = Array.from(new Set(candidatePool.filter(isTextJsonCompatibleModel))).slice(0, 3);

  let lastError = null;

  for (const currentModel of modelsToTry) {
    if (options.signal?.aborted) {
      const classified = classifyGeminiError(new Error('TIMEOUT'));
      updateDiag('timeout', classified.code, 'Gemini API request cancelled by overall deadline.', currentModel);
      throw new Error('GEMINI_TIMEOUT: Request cancelled by overall deadline.');
    }

    const endpoint = `${GEMINI_CONFIG.baseUrl}/${currentModel}:generateContent?key=${apiKey}`;
    const controller = new AbortController();
    const timeoutMs = options.timeoutMs || 8000;
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const onExternalAbort = () => controller.abort();
    if (options.signal) {
      options.signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    try {
      const generationConfig = {
        temperature: options.temperature ?? 0.2,
        topP: 0.8,
        maxOutputTokens: Math.max(512, options.maxTokens || 1024),
        responseMimeType: options.responseMimeType || 'application/json'
      };

      // Disable extended thinking for low-latency JSON extraction if model supports thinkingConfig
      if (currentModel.includes('2.5')) {
        generationConfig.thinkingConfig = {
          thinkingBudget: 0
        };
      }

      const payload = {
        contents: [
          {
            role: 'user',
            parts: [{ text: prompt }]
          }
        ],
        generationConfig
      };

      if (options.systemInstruction) {
        payload.systemInstruction = {
          parts: [{ text: options.systemInstruction }]
        };
      }

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      });

      clearTimeout(timer);
      if (options.signal) {
        options.signal.removeEventListener('abort', onExternalAbort);
      }

      if (!response.ok) {
        const errText = await response.text();
        if (reqDiag) {
          if (!reqDiag.modelAttempts) reqDiag.modelAttempts = [];
          reqDiag.modelAttempts.push({
            stage,
            model: currentModel,
            status: response.status,
            error: errText.slice(0, 160)
          });
        }
        if (response.status === 404) {
          // Model unavailable on this tier/key, try next fallback candidate
          lastError = new Error(`GEMINI_API_ERROR (404): ${errText.slice(0, 160)}`);
          continue;
        }
        if (response.status === 400) {
          // Bad request (e.g. model or parameter incompatibility), try next candidate
          lastError = new Error(`GEMINI_API_ERROR (400): ${errText.slice(0, 160)}`);
          continue;
        }
        if (response.status === 429) {
          const classified = classifyGeminiError(new Error('RATE_LIMITED'));
          updateDiag('rate_limited', classified.code, classified.message, currentModel);
          throw new Error(`GEMINI_RATE_LIMITED: Gemini API rate limit reached (HTTP 429).`);
        }
        if (response.status === 401 || response.status === 403) {
          const classified = classifyGeminiError(new Error('AUTH_ERROR'));
          updateDiag('auth_error', classified.code, classified.message, currentModel);
          throw new Error(`GEMINI_AUTH_ERROR (${response.status}): Authentication failed.`);
        }
        if (response.status === 503 || response.status === 502 || response.status === 504) {
          lastError = new Error(`GEMINI_HIGH_DEMAND (503): ${errText.slice(0, 160)}`);
          continue;
        }
        lastError = new Error(`GEMINI_API_ERROR (${response.status}): ${errText.slice(0, 200)}`);
        continue;
      }

      const json = await response.json();
      const candidate = json.candidates?.[0];
      const parts = candidate?.content?.parts || [];

      // Extract text: filter out thinking parts (where part.thought === true)
      const nonThoughtParts = parts.filter(p => !p.thought && typeof p.text === 'string');
      let textPart = nonThoughtParts.map(p => p.text).join('').trim();
      if (!textPart) {
        textPart = parts.map(p => p.text).filter(Boolean).join('').trim();
      }

      if (!textPart) {
        throw new Error('GEMINI_EMPTY_RESPONSE: No text returned by Gemini.');
      }

      // Success! Update active model cache and diagnostics
      cachedActiveModel = currentModel;
      updateDiag(
        'ai_success',
        'NONE',
        `Successfully completed ${stage} using ${currentModel}.`,
        currentModel
      );

      return textPart;
    } catch (err) {
      clearTimeout(timer);
      if (options.signal) {
        options.signal.removeEventListener('abort', onExternalAbort);
      }
      if (err.name === 'AbortError') {
        const classified = classifyGeminiError(new Error('TIMEOUT'));
        lastError = new Error(`GEMINI_TIMEOUT: Model ${currentModel} timed out.`);
        if (reqDiag) {
          if (!reqDiag.modelAttempts) reqDiag.modelAttempts = [];
          reqDiag.modelAttempts.push({ stage, model: currentModel, error: 'TIMEOUT' });
        }
        if (options.signal?.aborted) {
          updateDiag('timeout', classified.code, 'Gemini API request cancelled by overall deadline.', currentModel);
          throw lastError;
        }
        continue;
      }
      if (err.message && (err.message.includes('404') || err.message.includes('400') || err.message.includes('INCOMPATIBLE_MODEL_MODALITY'))) {
        // Continue to next candidate
        lastError = err;
        continue;
      }
      const classified = classifyGeminiError(err);
      updateDiag('failed', classified.code, classified.message, currentModel);
      throw err;
    }
  }

  // If all candidate models failed
  const finalClassified = classifyGeminiError(lastError);
  updateDiag('failed', finalClassified.code, finalClassified.message, targetModel);
  throw lastError || new Error('GEMINI_ALL_MODELS_UNAVAILABLE: All attempted compatible Gemini models failed.');
}

/**
 * Deterministic mock LLM adapter implementing the same (prompt, options) => Promise<string> contract as callGemini.
 */
export async function callMockLlm(prompt = '', options = {}) {
  if (options.signal?.aborted) {
    throw new Error('GEMINI_TIMEOUT: Mock LLM request aborted.');
  }
  const stage = options.stage || 'inference';
  const reqDiag = options.requestDiagnostics || null;
  if (reqDiag) {
    reqDiag.status = 'mock_deterministic';
    reqDiag.activeModel = 'mock-deterministic-v1';
    if (!reqDiag.stages) reqDiag.stages = {};
    reqDiag.stages[stage] = { status: 'mock_deterministic', model: 'mock-deterministic-v1', code: 'NONE' };
  }

  if (stage === 'clueExtraction') {
    const queryMatch = String(prompt).match(/User Query:\s*"([^"]*)"/i) || String(prompt).match(/Query:\s*"([^"]*)"/i);
    const rawQ = queryMatch ? queryMatch[1] : '';
    const words = rawQ.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/).filter(w => w.length > 2);
    const genres = [];
    if (/sci-?fi|time|microwave|space|future|cyber/i.test(rawQ)) genres.push('Sci-Fi');
    if (/thriller|detective|notebook|killer|mystery|crime/i.test(rawQ)) genres.push('Thriller');
    if (/action|battle|sword|demon|titan|pirate|ninja/i.test(rawQ)) genres.push('Action');
    if (/romance|love|high school|bunny|comet/i.test(rawQ)) genres.push('Romance');
    const clues = [];
    genres.forEach(g => clues.push({ category: 'genre', text: g, confidence: 'sure' }));
    if (words.length > 0) {
      clues.push({ category: 'scene', text: rawQ.slice(0, 80) || words.slice(0, 5).join(' '), confidence: 'sure' });
    }
    return JSON.stringify({
      clues,
      structured: {
        genres,
        themes: genres.slice(0, 2),
        characters: [],
        era: '',
        keywords: words.slice(0, 8),
        confidence: 'medium'
      }
    });
  }

  if (stage === 'candidateGeneration' || stage === 'revision') {
    return JSON.stringify({
      titles: [],
      searchQueries: []
    });
  }

  if (stage === 'candidateReview') {
    return JSON.stringify({
      decision: 'accept',
      candidateUids: [],
      evidenceReferences: ['Mock reviewer deferred to deterministic catalog checks'],
      unsupportedOrConflictingClues: [],
      feedback: 'Deterministic review check required.'
    });
  }

  return JSON.stringify({ ok: true, provider: 'mock' });
}

/**
 * Unified LLM entrypoint honoring LLM_PROVIDER ('mock' default | 'gemini') and MAX_LLM_CALLS.
 */
export async function callLlm(prompt, options = {}) {
  const provider = options.provider || getLlmProvider();
  if (provider !== 'gemini') {
    return callMockLlm(prompt, options);
  }
  return callGemini(prompt, options);
}
