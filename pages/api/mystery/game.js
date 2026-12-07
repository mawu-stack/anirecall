// pages/api/mystery/game.js
// Secure, stateless Anime Challenges API supporting Guess the Anime, Guess the Character,
// and Deep Cut Challenge using AES-256-GCM encrypted round tokens and Curator/Verifier collaboration.

import { prepareChallengeRound, processChallengeAction } from '../../../lib/challenge-engine.js';

export const config = {
  maxDuration: 15,
  api: {
    bodyParser: {
      sizeLimit: '128kb'
    }
  }
};

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const {
      mode = 'guess_anime',
      difficulty = 'casual',
      roundType = 'text',
      spoilers = 'false'
    } = req.query || {};

    try {
      const prepared = await prepareChallengeRound({
        mode: String(mode),
        difficulty: String(difficulty),
        roundType: String(roundType),
        spoilerOptIn: String(spoilers) === 'true'
      });

      if (prepared.unavailable) {
        return res.status(200).json({
          success: true,
          unavailable: true,
          limitationNote: prepared.limitationNote,
          preparationSummary: prepared.preparationSummary
        });
      }

      return res.status(200).json({
        success: true,
        unavailable: false,
        limitationNote: prepared.limitationNote || null,
        data: {
          ...prepared.challengePublic,
          roundToken: prepared.roundToken,
          preparationSummary: prepared.preparationSummary
        }
      });
    } catch (err) {
      console.error('Challenge start error:', err);
      return res.status(500).json({
        success: false,
        error: 'Failed to prepare challenge round.'
      });
    }
  }

  if (req.method === 'POST') {
    const { roundToken, action = 'guess', guess = '' } = req.body || {};

    if (!roundToken || typeof roundToken !== 'string') {
      return res.status(400).json({ success: false, error: 'roundToken is required.' });
    }

    const result = processChallengeAction({
      roundToken,
      action: String(action),
      guess
    });

    if (result.error) {
      return res.status(result.status || 400).json({
        success: false,
        expired: Boolean(result.expired),
        error: result.error
      });
    }

    return res.status(200).json({
      success: true,
      data: result.data
    });
  }

  res.setHeader('Allow', ['GET', 'POST']);
  return res.status(405).json({ error: 'Method not allowed. Use GET or POST.' });
}
