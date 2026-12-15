// pages/api/agent/recommend.js
// Bounded multi-agent "Find my next anime" endpoint:
// Preference Planner -> Recommendation Researcher -> Recommendation Reviewer (+ at most 1 revision).

import { runRecommendationAgent } from '../../../lib/recommend-agent.js';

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
  const controller = new AbortController();
  const onClose = () => controller.abort();
  req.on?.('close', onClose);

  try {
    const result = await runRecommendationAgent({
      likedTitles: Array.isArray(body.likedTitles) ? body.likedTitles.slice(0, 8) : [],
      dislikedTitles: Array.isArray(body.dislikedTitles) ? body.dislikedTitles.slice(0, 8) : [],
      preferredGenres: Array.isArray(body.preferredGenres) ? body.preferredGenres.slice(0, 5) : [],
      format: String(body.format || '').slice(0, 20),
      era: String(body.era || '').slice(0, 30),
      excludeUids: Array.isArray(body.excludeUids) ? body.excludeUids.slice(0, 30) : [],
      maxResults: Math.max(1, Math.min(8, Number(body.maxResults) || 5)),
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
      error: err.message || 'Failed to generate recommendations.'
    });
  }
}
