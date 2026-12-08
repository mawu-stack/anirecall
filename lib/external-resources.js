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

const THEME_FRESH_TTL_MS = 15 * 60 * 1000;
const THEME_STALE_TTL_MS = 24 * 60 * 60 * 1000;
const DEFAULT_RATE_LIMIT_COOLDOWN_MS = 15 * 1000;

const themeCache = new Map();
const inFlightThemeRequests = new Map();
let rateLimitedUntil = 0;

/**
 * Parses a Jikan/MAL theme string (e.g. `1: "Tank!" by The Seatbelts (eps 1-26)`)
 * into structured fields without dropping or inventing information.
 * Preserves `raw` verbatim as a fallback when parsing is uncertain.
 */
export function parseThemeEntry(rawEntry) {
  const raw = String(rawEntry ?? '').trim();
  if (!raw) {
    return { raw: '', sequence: null, title: null, artist: null, episodes: null, parsed: false };
  }

  let working = raw;
  let sequence = null;
  let episodes = null;

  const seqMatch = working.match(/^#?(\d+)\s*:\s*(.+)$/);
  if (seqMatch) {
    sequence = Number(seqMatch[1]);
    working = seqMatch[2].trim();
  }

  // Extract trailing episode range like `(eps 1-26)` or `(ep 14)` without stripping title parentheticals
  const epMatch = working.match(/\((eps?\.?\s*[^)]+)\)\s*$/i);
  if (epMatch) {
    episodes = epMatch[1].trim();
    working = working.slice(0, epMatch.index).trim();
  }

  // Quoted title + `by` artist: `"Song Title" by Artist`
  const quotedMatch = working.match(/^["“](.+?)["”]\s+by\s+(.+)$/i);
  if (quotedMatch) {
    const title = quotedMatch[1].trim();
    const artist = quotedMatch[2].trim();
    if (title && artist) {
      return { raw, sequence, title, artist, episodes, parsed: true };
    }
  }

  // Unquoted `Title by Artist` fallback when unambiguous (single ` by ` split)
  const unquotedParts = working.split(/\s+by\s+/i);
  if (unquotedParts.length === 2) {
    const title = unquotedParts[0].replace(/^["“]|["”]$/g, '').trim();
    const artist = unquotedParts[1].trim();
    if (title && artist) {
      return { raw, sequence, title, artist, episodes, parsed: true };
    }
  }

  // Quoted title without artist: `"Song Title"`
  const titleOnlyMatch = working.match(/^["“](.+?)["”]$/);
  if (titleOnlyMatch && titleOnlyMatch[1].trim()) {
    return {
      raw,
      sequence,
      title: titleOnlyMatch[1].trim(),
      artist: null,
      episodes,
      parsed: true
    };
  }

  return { raw, sequence, title: null, artist: null, episodes, parsed: false };
}

export function buildThemeSearchQuery(animeTitle, themeEntry) {
  const parsed = typeof themeEntry === 'string' ? parseThemeEntry(themeEntry) : (themeEntry || {});
  const parts = [];
  if (parsed.title) parts.push(parsed.title);
  if (parsed.artist) parts.push(parsed.artist);
  if (!parsed.title && parsed.raw) {
    const cleaned = parsed.raw
      .replace(/^#?\d+\s*:\s*/, '')
      .replace(/\(eps?\.?\s*[^)]*\)/gi, '')
      .replace(/["“”]/g, '')
      .replace(/\s+by\s+/i, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleaned) parts.push(cleaned);
  }
  if (animeTitle) parts.push(animeTitle);
  const query = parts.join(' ').replace(/\s+/g, ' ').trim();
  return query || `${animeTitle || ''} anime theme`.trim();
}

export function resetThemeCacheForTests() {
  themeCache.clear();
  inFlightThemeRequests.clear();
  rateLimitedUntil = 0;
}

export function getCachedThemesSnapshot(malId) {
  if (!malId) return null;
  const entry = themeCache.get(String(malId));
  if (!entry) return null;
  const age = Date.now() - entry.fetchedAt;
  if (age > THEME_STALE_TTL_MS) return null;
  return {
    ...entry.data,
    cached: true,
    stale: age > THEME_FRESH_TTL_MS
  };
}

/**
 * Fetches verified OP/ED theme song metadata from Jikan v4 when a MAL ID is available.
 * - Never caches transient failures (timeout, 429, 5xx, network errors).
 * - Deduplicates concurrent in-flight requests per MAL ID.
 * - Respects provider rate-limit cooldowns and serves stale cached data with explicit `stale: true` if refresh fails.
 */
export async function fetchVerifiedThemesFromJikan(malId, options = {}) {
  const numericId = Number(malId);
  if (!malId || !Number.isFinite(numericId) || numericId <= 0) {
    return {
      status: 'missing_id',
      malId: null,
      openings: [],
      endings: [],
      parsedOpenings: [],
      parsedEndings: [],
      source: null,
      cached: false,
      stale: false,
      fetchedAt: null,
      retryAfterMs: 0,
      error: 'No verified MyAnimeList ID is mapped for this entry.'
    };
  }

  const cacheKey = String(numericId);
  const now = Date.now();
  const forceRefresh = Boolean(options.forceRefresh);
  const cachedEntry = themeCache.get(cacheKey);
  const cachedAge = cachedEntry ? now - cachedEntry.fetchedAt : Infinity;

  if (!forceRefresh && cachedEntry && cachedAge <= THEME_FRESH_TTL_MS) {
    return {
      ...cachedEntry.data,
      cached: true,
      stale: false
    };
  }

  const buildStaleOrFailure = (failurePayload) => {
    if (cachedEntry && cachedAge <= THEME_STALE_TTL_MS) {
      return {
        ...cachedEntry.data,
        cached: true,
        stale: true,
        refreshError: failurePayload.error,
        refreshStatus: failurePayload.status,
        retryAfterMs: failurePayload.retryAfterMs || 0
      };
    }
    return failurePayload;
  };

  if (now < rateLimitedUntil) {
    const retryAfterMs = rateLimitedUntil - now;
    return buildStaleOrFailure({
      status: 'rate_limited',
      malId: numericId,
      openings: [],
      endings: [],
      parsedOpenings: [],
      parsedEndings: [],
      source: 'MyAnimeList / Jikan v4',
      cached: false,
      stale: false,
      fetchedAt: null,
      retryAfterMs,
      error: 'Theme provider rate limit active; please wait before retrying.'
    });
  }

  const awaitWithCallerSignal = (promise) => {
    const sig = options.signal;
    if (!sig) return promise;
    if (sig.aborted) {
      const err = new Error('Aborted');
      err.name = 'AbortError';
      return Promise.reject(err);
    }
    return new Promise((resolve, reject) => {
      const onAbort = () => {
        const err = new Error('Aborted');
        err.name = 'AbortError';
        reject(err);
      };
      sig.addEventListener('abort', onAbort, { once: true });
      promise.then(
        (val) => { sig.removeEventListener('abort', onAbort); resolve(val); },
        (err) => { sig.removeEventListener('abort', onAbort); reject(err); }
      );
    });
  };

  if (!forceRefresh && inFlightThemeRequests.has(cacheKey)) {
    return awaitWithCallerSignal(inFlightThemeRequests.get(cacheKey));
  }

  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const timeoutMs = Math.min(8000, Math.max(30, Number(options.timeoutMs) || 5000));

  const task = (async () => {
    const startedAt = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(`https://api.jikan.moe/v4/anime/${numericId}/themes`, {
        signal: controller.signal
      });
      clearTimeout(timer);
      const durationMs = Date.now() - startedAt;

      if (res.status === 429) {
        const retryHeader = Number(res.headers?.get?.('retry-after'));
        const retryAfterMs = Number.isFinite(retryHeader) && retryHeader > 0
          ? retryHeader * 1000
          : DEFAULT_RATE_LIMIT_COOLDOWN_MS;
        rateLimitedUntil = Date.now() + retryAfterMs;
        return buildStaleOrFailure({
          status: 'rate_limited',
          errorClass: 'rate_limited',
          durationMs,
          malId: numericId,
          openings: [],
          endings: [],
          parsedOpenings: [],
          parsedEndings: [],
          source: 'MyAnimeList / Jikan v4',
          cached: false,
          stale: false,
          fetchedAt: null,
          retryAfterMs,
          error: 'Theme provider rate limit (HTTP 429) reached.'
        });
      }

      if (!res.ok) {
        return buildStaleOrFailure({
          status: 'provider_error',
          errorClass: `http_${res.status}`,
          durationMs,
          malId: numericId,
          openings: [],
          endings: [],
          parsedOpenings: [],
          parsedEndings: [],
          source: 'MyAnimeList / Jikan v4',
          cached: false,
          stale: false,
          fetchedAt: null,
          retryAfterMs: 0,
          error: `Theme provider returned HTTP ${res.status}.`
        });
      }

      const json = await res.json();
      const openings = Array.isArray(json?.data?.openings)
        ? json.data.openings.slice(0, 8).map(s => String(s ?? '').slice(0, 240))
        : [];
      const endings = Array.isArray(json?.data?.endings)
        ? json.data.endings.slice(0, 8).map(s => String(s ?? '').slice(0, 240))
        : [];
      const parsedOpenings = openings.map(parseThemeEntry);
      const parsedEndings = endings.map(parseThemeEntry);
      const hasThemes = openings.length > 0 || endings.length > 0;
      const fetchedAt = Date.now();

      const successPayload = {
        status: hasThemes ? 'ok' : 'empty',
        errorClass: null,
        durationMs,
        malId: numericId,
        openings,
        endings,
        parsedOpenings,
        parsedEndings,
        source: 'MyAnimeList / Jikan v4',
        cached: false,
        stale: false,
        fetchedAt,
        retryAfterMs: 0,
        error: null
      };

      themeCache.set(cacheKey, { fetchedAt, data: successPayload });
      return successPayload;
    } catch (err) {
      clearTimeout(timer);
      const durationMs = Date.now() - startedAt;
      const causeCode = String(err?.cause?.code || err?.code || '');
      const isConnectTimeout = causeCode.includes('CONNECT_TIMEOUT');
      const isTimeout = err?.name === 'AbortError' || causeCode.includes('TIMEOUT');
      return buildStaleOrFailure({
        status: isTimeout ? 'timeout' : 'provider_error',
        errorClass: isConnectTimeout ? 'connect_timeout' : (isTimeout ? 'request_timeout' : (causeCode || 'network_error')),
        durationMs,
        malId: numericId,
        openings: [],
        endings: [],
        parsedOpenings: [],
        parsedEndings: [],
        source: 'MyAnimeList / Jikan v4',
        cached: false,
        stale: false,
        fetchedAt: null,
        retryAfterMs: 0,
        error: isTimeout
          ? 'Theme metadata request timed out.'
          : 'Failed to reach theme metadata provider.'
      });
    } finally {
      inFlightThemeRequests.delete(cacheKey);
    }
  })();

  inFlightThemeRequests.set(cacheKey, task);
  return awaitWithCallerSignal(task);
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
  const parsedOpenings = themesData?.parsedOpenings || openings.map(parseThemeEntry);
  const parsedEndings = themesData?.parsedEndings || endings.map(parseThemeEntry);
  const musicInfo = {
    status: themesData?.status || ((openings.length || endings.length) ? 'ok' : 'unfetched'),
    malId: anime.malId || themesData?.malId || null,
    openings,
    endings,
    parsedOpenings,
    parsedEndings,
    cached: Boolean(themesData?.cached),
    stale: Boolean(themesData?.stale),
    fetchedAt: themesData?.fetchedAt || null,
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
