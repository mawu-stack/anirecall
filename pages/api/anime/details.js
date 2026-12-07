// pages/api/anime/details.js
import { fetchRichAnimeDetails } from '../../../lib/discover-catalog.js';

export const config = {
  maxDuration: 15
};

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET']);
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { uid = '', title = '' } = req.query || {};
  const target = String(uid || title).trim();
  if (!target) {
    return res.status(400).json({ success: false, error: 'uid or title query parameter is required.' });
  }

  try {
    const details = await fetchRichAnimeDetails(target);
    if (!details) {
      return res.status(404).json({ success: false, error: 'Anime record not found.' });
    }
    return res.status(200).json({ success: true, data: details });
  } catch (err) {
    console.error('Anime details API error:', err);
    return res.status(500).json({ success: false, error: 'Failed to load anime details.' });
  }
}
