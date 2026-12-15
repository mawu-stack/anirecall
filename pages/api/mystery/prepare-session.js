// pages/api/mystery/prepare-session.js
// Bounded multi-agent challenge session preparation endpoint:
// Session Planner -> Quiz Curator -> Evidence Verifier (+ at most 1 revision per slot).
// Never exposes upcoming answers or unrevealed hints in preparation traces.

import { runChallengePreparationAgent } from '../../../lib/challenge-agent.js';

export const config = {
  maxDuration: 20,
  api: {
    bodyParser: {
      sizeLimit: '128kb'
    }
  }
};

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST']);
    return res.status(405).json({ success: false, error: 'Method not allowed. Use POST.' });
  }

  const body = req.body || {};
  const requestedRounds = Math.max(1, Math.min(5, Number(body.requestedRounds) || 3));
  const selectedAnime = Array.isArray(body.selectedAnime) ? body.selectedAnime.slice(0, 30) : [];
  const excludeQuestionKeys = Array.isArray(body.excludeQuestionKeys) ? body.excludeQuestionKeys.slice(0, 100) : [];

  const controller = new AbortController();
  const onClose = () => controller.abort();
  req.on?.('close', onClose);

  try {
    const result = await runChallengePreparationAgent({
      mode: String(body.mode || 'guess_anime'),
      difficulty: String(body.difficulty || 'casual'),
      roundType: String(body.roundType || 'text'),
      spoilerOptIn: Boolean(body.spoilerOptIn),
      selectedAnime,
      includeRelated: Boolean(body.includeRelated),
      excludeQuestionKeys,
      requestedRounds,
      signal: controller.signal
    });
    req.off?.('close', onClose);

    return res.status(200).json({
      success: true,
      data: result
    });
  } catch (err) {
    req.off?.('close', onClose);
    return res.status(500).json({
      success: false,
      error: err.message || 'Failed to prepare challenge session.'
    });
  }
}
