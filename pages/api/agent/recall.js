// pages/api/agent/recall.js
// Server-side API endpoint for the AniRecall tool-using agent.
// Validates inputs, limits request size, enforces timeouts, and executes the grounded agent loop.

import { runRecallAgent } from '../../../lib/agent-core.js';

export const config = {
  maxDuration: 25,
  api: {
    bodyParser: {
      sizeLimit: '1mb'
    }
  }
};

// Sliding-window rate limiter: 12 requests/minute/IP
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 12;
const ipRequestLog = new Map();

function checkRateLimit(req) {
  const fwd = req.headers?.['x-forwarded-for'];
  const rawIp = Array.isArray(fwd) ? fwd[0] : (typeof fwd === 'string' ? fwd.split(',')[0] : req.socket?.remoteAddress);
  const ip = (rawIp || 'local').trim();
  const now = Date.now();

  if (ipRequestLog.size > 500) {
    const oldest = ipRequestLog.keys().next().value;
    ipRequestLog.delete(oldest);
  }

  const timestamps = (ipRequestLog.get(ip) || []).filter(ts => now - ts < RATE_LIMIT_WINDOW_MS);
  if (timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    ipRequestLog.set(ip, timestamps);
    return { allowed: false, remaining: 0 };
  }
  timestamps.push(now);
  ipRequestLog.set(ip, timestamps);
  return { allowed: true, remaining: RATE_LIMIT_MAX_REQUESTS - timestamps.length };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST']);
    return res.status(405).json({ ok: false, success: false, error: 'Method not allowed. Use POST.', trace: [] });
  }

  const rate = checkRateLimit(req);
  if (!rate.allowed) {
    return res.status(200).json({
      ok: false,
      success: false,
      error: 'Too many requests (limit: 12 per minute). Please wait a moment before searching again.',
      trace: []
    });
  }

  try {
    const {
      query = '',
      existingClues = [],
      excludedIds = [],
      followUpAnswer = null,
      feedback = null,
      mode = 'story',
      answeredCategories = [],
      previousQuestions = [],
      isRefinement = false
    } = req.body || {};

    // Validate input types and limits before calling any tool
    if (typeof query !== 'string') {
      return res.status(200).json({ ok: false, success: false, error: 'Invalid query format. Please provide a text description.', trace: [] });
    }

    if (query.length > 2000) {
      return res.status(200).json({ ok: false, success: false, error: 'Description is too long (maximum 2,000 characters).', trace: [] });
    }

    if (!Array.isArray(existingClues)) {
      return res.status(200).json({ ok: false, success: false, error: 'existingClues must be an array.', trace: [] });
    }

    if (!Array.isArray(excludedIds)) {
      return res.status(200).json({ ok: false, success: false, error: 'excludedIds must be an array.', trace: [] });
    }

    const trimmedQuery = query.trim();
    if (!trimmedQuery && existingClues.length === 0 && !followUpAnswer) {
      return res.status(200).json({
        ok: false,
        success: false,
        error: 'Please enter a scene, character, or title memory before searching.',
        trace: []
      });
    }

    const controller = new AbortController();
    const onClose = () => controller.abort();
    req.on?.('close', onClose);

    // Execute the agent pipeline (20s overall deadline)
    const agentResult = await runRecallAgent({
      query: trimmedQuery,
      existingClues,
      excludedIds,
      followUpAnswer,
      feedback,
      mode,
      answeredCategories: Array.isArray(answeredCategories) ? answeredCategories : [],
      previousQuestions: Array.isArray(previousQuestions) ? previousQuestions : [],
      isRefinement: Boolean(isRefinement),
      deadlineMs: 20000,
      signal: controller.signal
    });
    req.off?.('close', onClose);

    const isOk = agentResult.ok !== false;
    return res.status(200).json({
      ok: isOk,
      success: isOk,
      error: agentResult.error || null,
      trace: agentResult.trace || [],
      data: agentResult
    });
  } catch (err) {
    console.error('Agent execution error:', err?.message || 'Unknown error');
    return res.status(200).json({
      ok: false,
      success: false,
      error: 'Unable to complete the investigation right now. Please try again.',
      trace: []
    });
  }
}
