// pages/api/discover.js
import { fetchDiscoverCollection, DISCOVER_GENRES } from '../../lib/discover-catalog.js';

export const config = {
  maxDuration: 15
};

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET']);
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const {
    collection = 'popular',
    genre = '',
    format = '',
    yearMin = '',
    yearMax = '',
    search = '',
    animeUid = '',
    animeTitle = '',
    page = '1',
    perPage = '12'
  } = req.query || {};

  try {
    const data = await fetchDiscoverCollection({
      collection: String(collection),
      genre: String(genre),
      format: String(format),
      yearMin: String(yearMin),
      yearMax: String(yearMax),
      search: String(search),
      animeUid: String(animeUid),
      animeTitle: String(animeTitle),
      page: Number(page) || 1,
      perPage: Number(perPage) || 12
    });

    return res.status(200).json({
      success: true,
      genres: DISCOVER_GENRES,
      data
    });
  } catch (err) {
    console.error('Discover API error:', err);
    return res.status(500).json({ success: false, error: 'Failed to load discovery catalog.' });
  }
}
