// lib/anime-catalog.js
// Safe, rate-limited, and cached catalog fetcher integrating AniList GraphQL and Jikan (MAL) v4.
// Includes in-memory TTL caching, bounded timeouts, namespaced IDs, and verified fixture fallback.

import { VERIFIED_ANIME_FIXTURES } from './fixture-catalog.js';

// In-memory cache to prevent duplicate queries and respect external rate limits
const searchCache = new Map();
const detailsCache = new Map();
const characterCache = new Map();
const CACHE_TTL_MS = 1000 * 60 * 15; // 15 minutes

function getCached(cache, key) {
  const item = cache.get(key);
  if (!item) return null;
  if (Date.now() - item.timestamp > CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return item.data;
}

function setCached(cache, key, data) {
  if (cache.size > 200) {
    const oldestKey = cache.keys().next().value;
    cache.delete(oldestKey);
  }
  cache.set(key, { data, timestamp: Date.now() });
}

async function fetchWithTimeoutAndRetry(url, init = {}, { timeoutMs = 8000, retries = 1, signal = null, fetchImpl = null } = {}) {
  const fetchFn = fetchImpl || globalThis.fetch;
  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (signal?.aborted) {
      throw new Error('ABORTED');
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const onExternalAbort = () => controller.abort();
    if (signal) {
      signal.addEventListener('abort', onExternalAbort, { once: true });
    }
    try {
      const response = await fetchFn(url, { ...init, signal: controller.signal });
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onExternalAbort);
      if (response && response.ok) {
        return response;
      }
      lastErr = new Error(`HTTP_${response ? response.status : 'ERROR'}`);
      // Do not retry 4xx client errors except 429
      if (response && response.status >= 400 && response.status < 500 && response.status !== 429) {
        break;
      }
    } catch (err) {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onExternalAbort);
      lastErr = err;
    }
  }
  throw lastErr || new Error('FETCH_FAILED');
}

function normalizeJikanAnime(item) {
  if (!item || !item.mal_id) return null;
  const genres = Array.isArray(item.genres) ? item.genres.map(g => g.name).filter(Boolean) : [];
  const studios = Array.isArray(item.studios) ? item.studios.map(s => s.name).filter(Boolean) : [];
  return {
    uid: `mal:${item.mal_id}`,
    id: item.mal_id,
    malId: item.mal_id,
    source: 'mal',
    title: item.title_english || item.title || 'Unknown Title',
    romajiTitle: item.title || '',
    nativeTitle: item.title_japanese || '',
    year: item.year || item.aired?.prop?.from?.year || null,
    format: item.type || 'TV',
    episodes: item.episodes || null,
    status: item.status || '',
    genres,
    studios,
    synopsis: item.synopsis || '',
    posterUrl: item.images?.jpg?.large_image_url || item.images?.jpg?.image_url || '',
    siteUrl: item.url || `https://myanimelist.net/anime/${item.mal_id}`,
    characters: []
  };
}

/**
 * Searches anime using AniList GraphQL API, falling back to Jikan v4 and verified fixtures.
 * Each live tool call uses an 8s timeout and 1 retry.
 * @param {string} query
 * @param {object} filters
 * @param {object} options
 */
export async function searchAnime(query, filters = {}, options = {}) {
  const cleanQuery = (query || '').trim();
  const cacheKey = `search:${cleanQuery.toLowerCase()}:${JSON.stringify(filters)}`;
  const metaOut = options.metaOut && typeof options.metaOut === 'object' ? options.metaOut : null;

  if (!options.bypassCache) {
    const cached = getCached(searchCache, cacheKey);
    if (cached) {
      if (metaOut) metaOut.usedSource = 'cache';
      return cached;
    }
  }

  // Check local fixtures first for exact/strong keyword matches
  const fixtureMatches = options.disableFixtureFallback ? [] : searchFixtures(cleanQuery, filters);
  if (options.signal?.aborted) {
    return fixtureMatches;
  }

  const toolTimeoutMs = options.timeoutMs || 8000;
  let anilistFailed = false;
  let jikanFailed = false;

  const gqlQuery = `
    query ($search: String, $perPage: Int) {
      Page(page: 1, perPage: $perPage) {
        media(search: $search, type: ANIME, sort: SEARCH_MATCH) {
          id
          idMal
          title {
            romaji
            english
            native
          }
          startDate {
            year
          }
          format
          episodes
          status
          genres
          studios(isMain: true) {
            nodes {
              name
            }
          }
          description(asHtml: false)
          coverImage {
            large
            medium
          }
          siteUrl
          characters(role: MAIN, perPage: 4) {
            nodes {
              name {
                full
              }
              image {
                medium
              }
            }
          }
        }
      }
    }
  `;

  try {
    const response = await fetchWithTimeoutAndRetry('https://graphql.anilist.co', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({
        query: gqlQuery,
        variables: {
          search: cleanQuery.slice(0, 80),
          perPage: 6
        }
      })
    }, { timeoutMs: toolTimeoutMs, retries: 1, signal: options.signal, fetchImpl: options.fetchImpl });

    const json = await response.json();
    const mediaList = json?.data?.Page?.media || [];
    const normalized = mediaList.map(m => normalizeAniListMedia(m));
    const combined = mergeMatches(fixtureMatches, normalized);
    if (metaOut) {
      metaOut.usedSource = 'anilist';
      metaOut.anilistFailed = false;
    }
    if (!options.bypassCache) setCached(searchCache, cacheKey, combined);
    return combined;
  } catch (err) {
    anilistFailed = true;
    if (metaOut) {
      metaOut.anilistFailed = true;
      metaOut.anilistError = err?.message || 'AniList request failed';
    }
  }

  // Fallback 1: Jikan v4 API (8s timeout, 1 retry)
  if (!options.signal?.aborted) {
    try {
      const jikanUrl = `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(cleanQuery.slice(0, 80))}&limit=6`;
      const jikanRes = await fetchWithTimeoutAndRetry(jikanUrl, {
        method: 'GET',
        headers: { 'Accept': 'application/json' }
      }, { timeoutMs: toolTimeoutMs, retries: 1, signal: options.signal, fetchImpl: options.fetchImpl });

      const jikanJson = await jikanRes.json();
      const jikanList = Array.isArray(jikanJson?.data) ? jikanJson.data.map(normalizeJikanAnime).filter(Boolean) : [];
      const combined = mergeMatches(fixtureMatches, jikanList);
      if (metaOut) {
        metaOut.usedSource = 'jikan';
        metaOut.jikanFailed = false;
      }
      if (!options.bypassCache) setCached(searchCache, cacheKey, combined);
      return combined;
    } catch (err) {
      jikanFailed = true;
      if (metaOut) {
        metaOut.jikanFailed = true;
        metaOut.jikanError = err?.message || 'Jikan request failed';
      }
    }
  }

  // Fallback 2: Local verified fixtures
  if (metaOut) {
    metaOut.allLiveFailed = anilistFailed && jikanFailed;
    metaOut.usedSource = fixtureMatches.length > 0 ? 'fixture' : 'none';
  }
  if (!options.bypassCache && !metaOut?.allLiveFailed) {
    setCached(searchCache, cacheKey, fixtureMatches);
  }
  return fixtureMatches;
}

/**
 * Retrieves details for a specific anime by namespaced UID, ID, or title.
 * @param {string|number} idOrTitle
 */
export async function getAnimeDetails(idOrTitle, options = {}) {
  const key = String(idOrTitle).toLowerCase();
  const cached = getCached(detailsCache, key);
  if (cached) return cached;

  // Parse namespace if present, e.g. "anilist:9253" or "mal:9253"
  let targetNumericId = null;
  let targetSource = null;
  if (typeof idOrTitle === 'string' && idOrTitle.includes(':')) {
    const [src, num] = idOrTitle.split(':');
    targetSource = src.toLowerCase();
    targetNumericId = Number(num);
  } else if (!isNaN(Number(idOrTitle))) {
    targetNumericId = Number(idOrTitle);
  }

  // Check fixtures first (fixtures are MAL-sourced unless explicitly marked anilist)
  const fixture = VERIFIED_ANIME_FIXTURES.find(f => {
    if (targetNumericId) {
      if (targetSource === 'anilist') {
        return f.source === 'anilist' && f.id === targetNumericId;
      }
      if (targetSource === 'mal') {
        return (f.malId && f.malId === targetNumericId) || (f.id === targetNumericId && f.source !== 'anilist');
      }
      return (f.malId && f.malId === targetNumericId) || f.id === targetNumericId;
    }
    return (
      f.title.toLowerCase() === key ||
      (f.englishTitle && f.englishTitle.toLowerCase() === key) ||
      (f.romajiTitle && f.romajiTitle.toLowerCase() === key)
    );
  });

  if (fixture) {
    const normalizedFixture = {
      ...fixture,
      uid: fixture.uid || `mal:${fixture.malId || fixture.id}`,
      source: fixture.source || 'mal'
    };
    setCached(detailsCache, key, normalizedFixture);
    return normalizedFixture;
  }

  if (options.signal?.aborted) {
    return null;
  }

  // Otherwise query AniList GraphQL
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs || 3500);
  const onExternalAbort = () => controller.abort();
  if (options.signal) {
    options.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {

    const gqlQuery = `
      query ($id: Int, $idMal: Int, $search: String) {
        Media(id: $id, idMal: $idMal, search: $search, type: ANIME) {
          id
          idMal
          title {
            romaji
            english
            native
          }
          startDate {
            year
          }
          format
          episodes
          status
          genres
          studios(isMain: true) {
            nodes {
              name
            }
          }
          description(asHtml: false)
          coverImage {
            large
            medium
          }
          siteUrl
          characters(role: MAIN, perPage: 8) {
            nodes {
              name {
                full
              }
              image {
                medium
              }
            }
          }
        }
      }
    `;

    let variables = {};
    if (targetSource === 'anilist' && targetNumericId) {
      variables = { id: targetNumericId };
    } else if (targetSource === 'mal' && targetNumericId) {
      variables = { idMal: targetNumericId };
    } else if (targetNumericId) {
      variables = { id: targetNumericId };
    } else {
      variables = { search: String(idOrTitle) };
    }

    const response = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({ query: gqlQuery, variables }),
      signal: controller.signal
    });

    clearTimeout(timeout);

    if (response.ok) {
      const json = await response.json();
      const media = json?.data?.Media;
      if (media) {
        const normalized = normalizeAniListMedia(media);
        setCached(detailsCache, key, normalized);
        return normalized;
      }
    }
  } catch (err) {
    // Fail gracefully
  } finally {
    clearTimeout(timeout);
    if (options.signal) {
      options.signal.removeEventListener('abort', onExternalAbort);
    }
  }

  return null;
}

/**
 * Searches characters across AniList and local fixtures.
 */
// Whole-word match helper for character search (allows a simple plural).
function hasWholeWord(text, token) {
  if (!text || !token) return false;
  const safe = String(token).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${safe}(?:s|es)?\\b`, 'i').test(String(text));
}

export async function searchCharacters(query) {
  const cleanQuery = (query || '').trim().toLowerCase();
  const cacheKey = `char:${cleanQuery}`;
  const cached = getCached(characterCache, cacheKey);
  if (cached) return cached;

  const STOP_WORDS = new Set(['the', 'and', 'with', 'from', 'character', 'anime', 'looking', 'for', 'about', 'who']);
  const tokens = cleanQuery.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(t => t.length > 2 && !STOP_WORDS.has(t));

  // Search in local fixtures
  const scoredLocalChars = [];
  for (const anime of VERIFIED_ANIME_FIXTURES) {
    for (const char of anime.characters || []) {
      let score = 0;
      const charCorpus = [
        char.name || '',
        char.alias || '',
        char.role || '',
        char.hair || '',
        ...(char.traits || []),
        anime.title || '',
        ...(anime.scenes || []),
        ...(anime.tags || [])
      ].join(' ').toLowerCase();

      // Whole-word matching only: "rat" must not match "strategist".
      const matched = new Set();
      let strongHits = 0;
      for (const token of tokens) {
        if (hasWholeWord(char.name, token) || hasWholeWord(char.alias, token)) {
          score += 8; strongHits++; matched.add(token);
        } else if (hasWholeWord(char.hair, token)) {
          score += 5; strongHits++; matched.add(token);
        } else if ((char.traits || []).some(t => hasWholeWord(t, token))) {
          score += 6; strongHits++; matched.add(token);
        } else if (hasWholeWord(charCorpus, token)) {
          score += 2; matched.add(token);
        }
      }

      // Minimum evidence: at least half of the meaningful words must match,
      // and at least one of them must hit the character itself (name, alias,
      // hair or a trait), not just the series text.
      const needed = Math.max(1, Math.ceil(tokens.length * 0.5));
      if (matched.size < needed || strongHits === 0) {
        score = 0;
      }

      if (score > 0) {
        scoredLocalChars.push({
          score,
          data: {
            name: char.name,
            alias: char.alias,
            role: char.role,
            traits: char.traits || [],
            hair: char.hair || '',
            image: char.image || null,
            animeTitle: anime.title,
            animeId: anime.id,
            animeUid: `mal:${anime.malId || anime.id}`,
            posterUrl: anime.posterUrl,
            sourceUrl: anime.sourceUrl
          }
        });
      }
    }
  }

  const localCharResults = scoredLocalChars
    .sort((a, b) => b.score - a.score)
    .map(item => item.data);

  // Attempt live query to AniList character search if online
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);

    const gqlQuery = `
      query ($search: String) {
        Page(page: 1, perPage: 8) {
          characters(search: $search) {
            id
            name {
              full
              native
            }
            image {
              large
              medium
            }
            description
            media(type: ANIME, sort: POPULARITY_DESC, perPage: 1) {
              nodes {
                id
                idMal
                title {
                  romaji
                  english
                }
                coverImage {
                  medium
                }
                siteUrl
              }
            }
          }
        }
      }
    `;

    const response = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({
        query: gqlQuery,
        variables: { search: cleanQuery.slice(0, 60) }
      }),
      signal: controller.signal
    });

    clearTimeout(timeout);

    if (response.ok) {
      const json = await response.json();
      const liveChars = json?.data?.Page?.characters || [];
      const liveFormatted = liveChars.map(c => {
        const mainMedia = c.media?.nodes?.[0];
        return {
          id: c.id,
          name: c.name?.full,
          image: c.image?.large || c.image?.medium || null, // Actual character portrait
          description: c.description ? c.description.slice(0, 180).replace(/<[^>]*>/g, '') + '...' : '',
          animeTitle: mainMedia?.title?.english || mainMedia?.title?.romaji || 'Unknown Anime',
          animeId: mainMedia?.id,
          animeUid: mainMedia ? `anilist:${mainMedia.id}` : null,
          posterUrl: mainMedia?.coverImage?.medium || null,
          sourceUrl: mainMedia?.siteUrl || `https://anilist.co/character/${c.id}`
        };
      });

      // Merge local with live. Live results must also contain at least one
      // query word as a whole word in the name or description.
      const merged = [...localCharResults];
      for (const lc of liveFormatted) {
        const relevant = tokens.some(t => hasWholeWord(lc.name, t) || hasWholeWord(lc.description, t));
        if (!relevant) continue;
        if (!merged.some(m => m.name.toLowerCase() === lc.name.toLowerCase())) {
          merged.push(lc);
        }
      }
      setCached(characterCache, cacheKey, merged.slice(0, 10));
      return merged.slice(0, 10);
    }
  } catch (err) {
    // Fall back to local
  }

  setCached(characterCache, cacheKey, localCharResults);
  return localCharResults;
}

// Helper: Normalize AniList GraphQL media object
export function normalizeAniListMedia(m) {
  const cleanSynopsis = (m.description || '')
    .replace(/<br\s*[\/]?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');

  return {
    id: m.id,
    malId: m.idMal || null,
    uid: `anilist:${m.id}`,
    source: 'anilist',
    title: m.title.english || m.title.romaji,
    romajiTitle: m.title.romaji,
    englishTitle: m.title.english,
    year: m.startDate?.year || null,
    format: m.format || 'TV',
    episodes: m.episodes || null,
    status: m.status || 'Finished',
    genres: m.genres || [],
    studio: m.studios?.nodes?.[0]?.name || 'Unknown Studio',
    synopsis: cleanSynopsis.slice(0, 320) + (cleanSynopsis.length > 320 ? '...' : ''),
    posterUrl: m.coverImage?.large || m.coverImage?.medium || 'https://via.placeholder.com/225x320?text=No+Poster',
    sourceUrl: m.siteUrl || `https://anilist.co/anime/${m.id}`,
    characters: (m.characters?.nodes || []).map(c => ({
      name: c.name?.full,
      role: 'Main',
      image: c.image?.medium || null,
      traits: []
    })),
    scenes: [],
    tags: m.genres || [],
    platforms: [] // Do NOT fabricate platform availability. Left empty unless verified.
  };
}

// Helper: Search local fixtures
function searchFixtures(query, filters = {}) {
  if (!query && !filters) return VERIFIED_ANIME_FIXTURES.slice(0, 5);

  const STOP_WORDS = new Set(['anime', 'show', 'series', 'character', 'characters', 'watched', 'watch', 'remember', 'looking', 'there', 'about', 'where', 'with', 'from', 'into', 'that', 'this', 'have', 'been']);
  const tokens = query.toLowerCase().split(/\s+/).filter(t => t.length > 2 && !STOP_WORDS.has(t));

  const scored = VERIFIED_ANIME_FIXTURES.map(anime => {
    let score = 0;
    const titleLower = anime.title.toLowerCase();
    const englishLower = (anime.englishTitle || '').toLowerCase();
    const romajiLower = (anime.romajiTitle || '').toLowerCase();
    const queryLower = query.toLowerCase();

    // Exact title match gets massive boost
    if (titleLower === queryLower || englishLower === queryLower || romajiLower === queryLower) {
      score += 50;
    } else if (titleLower.includes(queryLower) || englishLower.includes(queryLower)) {
      score += 25;
    }

    const corpus = [
      anime.title,
      anime.englishTitle || '',
      anime.romajiTitle || '',
      anime.synopsis || '',
      anime.studio || '',
      ...(anime.genres || []),
      ...(anime.tags || []),
      ...(anime.scenes || []),
      ...(anime.characters || []).map(c => `${c.name} ${c.alias || ''} ${(c.traits || []).join(' ')}`)
    ].join(' ').toLowerCase();

    for (const token of tokens) {
      if (corpus.includes(token)) score += 2;
    }

    if (filters.year && anime.year === Number(filters.year)) {
      score += 10;
    }
    if (filters.format && anime.format.toLowerCase() === filters.format.toLowerCase()) {
      score += 5;
    }

    return { anime: { ...anime, uid: `mal:${anime.malId || anime.id}`, source: 'mal' }, score };
  });

  return scored
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .map(item => item.anime)
    .slice(0, 8);
}

// Helper: Merge and deduplicate matches
function mergeMatches(fixtureMatches, liveMatches) {
  const seenUids = new Set();
  const seenTitles = new Set();
  const merged = [];

  for (const m of [...fixtureMatches, ...liveMatches]) {
    const normTitle = (m.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const uid = m.uid || `${m.source || 'anilist'}:${m.id}`;
    if (!seenUids.has(uid) && !seenTitles.has(normTitle)) {
      seenUids.add(uid);
      seenTitles.add(normTitle);
      merged.push({ ...m, uid });
    }
  }

  return merged;
}
