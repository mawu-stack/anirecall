// lib/external-resources.js
// Source-specific external resource adapters with clear provenance.
// Only includes verified destinations; never invents per-anime URLs or universal streaming badges.

import { normalizeAnswerText } from './game-security.js';

// Verified AnimeFillerList slugs for long-running series where filler tracking is relevant
const VERIFIED_FILLER_GUIDES = {
  'naruto': { url: 'https://www.animefillerlist.com/shows/naruto', label: 'Naruto Filler List' },
  'naruto shippuden': { url: 'https://www.animefillerlist.com/shows/naruto-shippuden', label: 'Naruto Shippuden Filler List' },
  'bleach': { url: 'https://www.animefillerlist.com/shows/bleach', label: 'Bleach Filler List' },
  'one piece': { url: 'https://www.animefillerlist.com/shows/one-piece', label: 'One Piece Filler List' },
  'dragon ball z': { url: 'https://www.animefillerlist.com/shows/dragon-ball-z', label: 'Dragon Ball Z Filler List' },
  'detective conan': { url: 'https://www.animefillerlist.com/shows/detective-conan', label: 'Detective Conan Filler List' },
  'fairy tail': { url: 'https://www.animefillerlist.com/shows/fairy-tail', label: 'Fairy Tail Filler List' },
  'gintama': { url: 'https://www.animefillerlist.com/shows/gintama', label: 'Gintama Filler List' },
  'black clover': { url: 'https://www.animefillerlist.com/shows/black-clover', label: 'Black Clover Filler List' },
  'boruto naruto next generations': { url: 'https://www.animefillerlist.com/shows/boruto-naruto-next-generations', label: 'Boruto Filler List' }
};

/**
 * Fetches verified OP/ED theme song metadata from Jikan v4 when a MAL ID is available.
 */
export async function fetchVerifiedThemesFromJikan(malId, options = {}) {
  if (!malId) return { openings: [], endings: [], source: null };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs || 2500);
  try {
    const res = await fetch(`https://api.jikan.moe/v4/anime/${malId}/themes`, {
      signal: controller.signal
    });
    clearTimeout(timer);
    if (!res.ok) return { openings: [], endings: [], source: null };
    const json = await res.json();
    const openings = Array.isArray(json?.data?.openings) ? json.data.openings.slice(0, 6) : [];
    const endings = Array.isArray(json?.data?.endings) ? json.data.endings.slice(0, 6) : [];
    return {
      openings,
      endings,
      source: (openings.length || endings.length) ? 'MyAnimeList / Jikan v4' : null
    };
  } catch {
    clearTimeout(timer);
    return { openings: [], endings: [], source: null };
  }
}

/**
 * Builds verified external resources for an anime record, keeping catalog records,
 * community discussion links, streaming availability, and soundtrack info distinct.
 */
export function buildVerifiedExternalResources(anime, themesData = null) {
  if (!anime) return null;

  const titles = [anime.title, anime.englishTitle, anime.romajiTitle]
    .filter(Boolean)
    .map(t => normalizeAnswerText(t));

  // 1. Official Streaming / Viewing Destinations (ONLY from verified AniList externalLinks)
  const streamingLinks = Array.isArray(anime.streamingLinks)
    ? anime.streamingLinks.filter(l => l && l.url && l.site)
    : [];

  // 2. Episode / Filler Guide (ONLY for verified series)
  let fillerGuide = null;
  for (const t of titles) {
    if (VERIFIED_FILLER_GUIDES[t]) {
      fillerGuide = {
        ...VERIFIED_FILLER_GUIDES[t],
        provenance: 'AnimeFillerList (Verified Series Guide)'
      };
      break;
    }
  }

  // 3. Community Discussion Destinations (verified catalog entry discussion pages)
  const communityLinks = [];
  if (anime.sourceUrl && anime.sourceUrl.includes('anilist.co')) {
    communityLinks.push({
      label: 'AniList Reviews & Activity',
      url: anime.sourceUrl,
      provenance: 'AniList'
    });
  }
  if (anime.malId) {
    communityLinks.push({
      label: 'MyAnimeList Forum & Discussions',
      url: `https://myanimelist.net/anime/${anime.malId}/_/forum`,
      provenance: 'MyAnimeList'
    });
  } else if (anime.sourceUrl && anime.sourceUrl.includes('myanimelist.net')) {
    communityLinks.push({
      label: 'MyAnimeList Entry & Discussions',
      url: anime.sourceUrl,
      provenance: 'MyAnimeList'
    });
  }

  // 4. Soundtrack / Theme Info (no audio redistribution; metadata + verified external reference only)
  const openings = themesData?.openings || anime.openings || [];
  const endings = themesData?.endings || anime.endings || [];
  const musicInfo = {
    openings,
    endings,
    provenance: themesData?.source || (openings.length || endings.length ? 'Catalog Theme Metadata' : null),
    externalDestinations: anime.malId
      ? [{ label: 'View Soundtrack / Theme Credits on MyAnimeList', url: `https://myanimelist.net/anime/${anime.malId}`, provenance: 'MyAnimeList' }]
      : []
  };

  return {
    streamingLinks,
    fillerGuide,
    communityLinks,
    musicInfo,
    unavailableNotes: {
      streaming: streamingLinks.length === 0 ? 'No verified official streaming links returned by catalog API for this entry.' : null,
      music: (openings.length === 0 && endings.length === 0) ? 'Opening/ending theme metadata unavailable for this entry.' : null
    }
  };
}
