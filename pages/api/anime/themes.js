// pages/api/anime/themes.js
// Independent, deterministic OP/ED theme metadata lookup endpoint.
// Decouples Jikan v4 theme retrieval from recommendations/cast so a slow music provider never blocks details.

import { fetchRichAnimeDetails } from '../../../lib/discover-catalog.js';
import { fetchVerifiedThemesFromJikan } from '../../../lib/external-resources.js';
import { VERIFIED_ANIME_FIXTURES } from '../../../lib/fixture-catalog.js';
import { normalizeAnswerText } from '../../../lib/game-security.js';

export const config = {
  maxDuration: 15
};

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET']);
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const { malId = '', uid = '', title = '', refresh = '' } = req.query || {};
  const rawMalId = String(malId).trim();
  const rawUid = String(uid).trim().slice(0, 80);
  const rawTitle = String(title).trim().slice(0, 160);

  if (!rawMalId && !rawUid && !rawTitle) {
    return res.status(400).json({ success: false, error: 'malId, uid, or title query parameter is required.' });
  }

  if (rawMalId && !/^[1-9]\d{0,7}$/.test(rawMalId)) {
    return res.status(400).json({ success: false, error: 'malId must be a positive integer.' });
  }

  let resolvedMalId = rawMalId ? Number(rawMalId) : null;
  let resolvedTitle = rawTitle;

  if (!resolvedMalId && rawUid.startsWith('mal:')) {
    const uidId = rawUid.slice(4);
    if (/^[1-9]\d{0,7}$/.test(uidId)) {
      resolvedMalId = Number(uidId);
    }
  }

  if (!resolvedMalId && (rawUid || rawTitle)) {
    const normTitle = normalizeAnswerText(rawTitle);
    const fixtureMatch = VERIFIED_ANIME_FIXTURES.find((f) =>
      (rawUid && (String(f.uid) === rawUid || `mal:${f.id}` === rawUid || `anilist:${f.anilistId}` === rawUid)) ||
      (normTitle && (normalizeAnswerText(f.title) === normTitle || normalizeAnswerText(f.englishTitle) === normTitle))
    );
    if (fixtureMatch) {
      resolvedMalId = fixtureMatch.id;
      resolvedTitle = resolvedTitle || fixtureMatch.title;
    }
  }

  if (!resolvedMalId && (rawUid || rawTitle)) {
    try {
      const details = await Promise.race([
        fetchRichAnimeDetails(rawUid || rawTitle),
        new Promise((resolve) => setTimeout(() => resolve(null), 4000))
      ]);
      if (details?.malId && Number.isInteger(Number(details.malId)) && Number(details.malId) > 0) {
        resolvedMalId = Number(details.malId);
      }
      if (details?.title && !resolvedTitle) {
        resolvedTitle = String(details.title).slice(0, 160);
      }
    } catch {
      // Keep resolvedMalId null; fetchVerifiedThemesFromJikan will return explicit missing_id state.
    }
  }

  const forceRefresh = refresh === '1' || refresh === 'true';
  const result = await fetchVerifiedThemesFromJikan(resolvedMalId, {
    timeoutMs: 5000,
    forceRefresh
  });

  return res.status(200).json({
    success: true,
    data: {
      ...result,
      title: resolvedTitle
    }
  });
}
