// lib/discover-catalog.js
// Artwork-first Discover & Rich Anime Details catalog integration via AniList GraphQL + Jikan v4,
// with 15-minute TTL caching, honest metric labeling, and verified fixture fallback.

import { VERIFIED_ANIME_FIXTURES } from './fixture-catalog.js';
import { normalizeAnswerText } from './game-security.js';
import { buildVerifiedExternalResources, fetchVerifiedThemesFromJikan } from './external-resources.js';

const discoverCache = new Map();
const richDetailsCache = new Map();
const CACHE_TTL_MS = 1000 * 60 * 15;

function getCached(cache, key) {
  const item = cache.get(key);
  if (!item) return null;
  if (Date.now() - item.ts > CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return item.data;
}

function setCached(cache, key, data) {
  if (cache.size > 150) {
    const oldest = cache.keys().next().value;
    cache.delete(oldest);
  }
  cache.set(key, { data, ts: Date.now() });
}

export const DISCOVER_GENRES = [
  'Action', 'Adventure', 'Comedy', 'Drama', 'Fantasy',
  'Mystery', 'Psychological', 'Romance', 'Sci-Fi', 'Slice of Life', 'Thriller'
];

function cleanDescription(text) {
  return String(text || '')
    .replace(/~!([\s\S]*?)!~/g, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function computeMetadataSimilarityReason(sourceAnime, candidate) {
  if (!sourceAnime || !candidate) return null;
  const srcGenres = new Set((sourceAnime.genres || []).map(g => g.toLowerCase()));
  const sharedGenres = (candidate.genres || []).filter(g => srcGenres.has(g.toLowerCase()));
  const parts = [];
  if (sharedGenres.length > 0) {
    parts.push(`Shares ${sharedGenres.slice(0, 3).join(', ')} genre${sharedGenres.length > 1 ? 's' : ''}`);
  }
  if (sourceAnime.studio && candidate.studio && sourceAnime.studio.toLowerCase() === candidate.studio.toLowerCase()) {
    parts.push(`same studio (${candidate.studio})`);
  }
  if (sourceAnime.format && candidate.format && sourceAnime.format === candidate.format) {
    parts.push(`${candidate.format} format`);
  }
  if (sourceAnime.year && candidate.year && Math.abs(sourceAnime.year - candidate.year) <= 5) {
    parts.push(`similar era (${candidate.year})`);
  }
  return parts.length > 0 ? parts.join(' • ') : 'Catalog metadata overlap';
}

function normalizeAniListMediaCard(m) {
  return {
    uid: `anilist:${m.id}`,
    id: m.id,
    malId: m.idMal || null,
    source: 'AniList',
    title: m.title?.english || m.title?.romaji || 'Unknown Title',
    englishTitle: m.title?.english || m.title?.romaji || null,
    romajiTitle: m.title?.romaji || null,
    nativeTitle: m.title?.native || null,
    aliases: [...(m.synonyms || []), m.title?.romaji, m.title?.english].filter(Boolean),
    year: m.startDate?.year || null,
    format: m.format || 'TV',
    episodes: m.episodes || null,
    genres: m.genres || [],
    studio: m.studios?.nodes?.[0]?.name || null,
    averageScore: typeof m.averageScore === 'number' ? m.averageScore : null,
    popularity: typeof m.popularity === 'number' ? m.popularity : null,
    trending: typeof m.trending === 'number' ? m.trending : null,
    synopsis: cleanDescription(m.description),
    posterUrl: m.coverImage?.extraLarge || m.coverImage?.large || m.coverImage?.medium || null,
    bannerUrl: m.bannerImage || null,
    sourceUrl: m.siteUrl || null
  };
}

function normalizeFixtureCard(f) {
  return {
    uid: `mal:${f.id}`,
    id: f.id,
    malId: f.malId || f.id,
    source: 'Curated Catalog',
    title: f.title,
    englishTitle: f.englishTitle || f.title,
    romajiTitle: f.romajiTitle || f.title,
    nativeTitle: f.nativeTitle || null,
    aliases: [f.englishTitle, f.romajiTitle].filter(Boolean),
    year: f.year || null,
    format: f.format || 'TV',
    episodes: f.episodes || null,
    genres: f.genres || [],
    tags: f.tags || [],
    studio: f.studio || null,
    averageScore: null,
    popularity: null,
    trending: null,
    synopsis: f.synopsis || '',
    posterUrl: f.posterUrl || null,
    bannerUrl: f.bannerUrl || null,
    sourceUrl: f.sourceUrl || null,
    characters: f.characters || [],
    scenes: f.scenes || []
  };
}

export async function fetchDiscoverCollection({
  collection = 'popular',
  genre = '',
  format = '',
  yearMin = '',
  yearMax = '',
  search = '',
  animeUid = '',
  animeTitle = '',
  page = 1,
  perPage = 12
} = {}) {
  const safePage = Math.max(1, Number(page) || 1);
  const safePerPage = Math.min(20, Math.max(4, Number(perPage) || 12));
  const cacheKey = JSON.stringify({ collection, genre, format, yearMin, yearMax, search, animeUid, animeTitle, safePage, safePerPage });
  const cached = getCached(discoverCache, cacheKey);
  if (cached) return cached;

  // Recommendations from a selected anime
  if (collection === 'recommendations' && (animeUid || animeTitle)) {
    const details = await fetchRichAnimeDetails(animeUid || animeTitle);
    if (details) {
      const result = {
        collection: 'recommendations',
        label: `Recommendations for ${details.title}`,
        metricLabel: 'Metadata similarity & AniList community recommendations',
        sourceMode: details.isOfflineFallback ? 'offline_fixture' : 'live_anilist',
        sourceAnime: { uid: details.uid, title: details.title, genres: details.genres, posterUrl: details.posterUrl },
        items: details.recommendations || [],
        hasNextPage: false,
        page: 1
      };
      setCached(discoverCache, cacheKey, result);
      return result;
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);

  try {
    let sort = ['POPULARITY_DESC'];
    let label = 'Popular Anime';
    let metricLabel = 'Ordered by AniList Popularity';
    let extraVars = {};
    let extraVarDefs = '';
    let extraArgs = '';

    if (collection === 'top_rated') {
      sort = ['SCORE_DESC'];
      label = 'Highly Rated Anime';
      metricLabel = 'Ordered by AniList Average Score';
    } else if (collection === 'trending') {
      sort = ['TRENDING_DESC'];
      label = 'Trending Now';
      metricLabel = 'Ordered by AniList Current Trending Metric';
    } else if (collection === 'older_favorites') {
      sort = ['SCORE_DESC'];
      label = 'Older Favorites (Pre-2010)';
      metricLabel = 'Pre-2010 releases ordered by AniList Score';
      extraVarDefs += ', $endDateLesser: FuzzyDateInt';
      extraArgs += ', endDate_lesser: $endDateLesser';
      extraVars.endDateLesser = 20100101;
    } else if (collection === 'by_genre') {
      label = genre ? `${genre} Anime` : 'Browse by Genre';
      metricLabel = 'Filtered by genre, ordered by AniList Popularity';
    }

    if (genre) {
      extraVarDefs += ', $genreIn: [String]';
      extraArgs += ', genre_in: $genreIn';
      extraVars.genreIn = [genre];
    }
    if (format) {
      extraVarDefs += ', $format: MediaFormat';
      extraArgs += ', format: $format';
      extraVars.format = format;
    }
    if (yearMin) {
      extraVarDefs += ', $startGreater: FuzzyDateInt';
      extraArgs += ', startDate_greater: $startGreater';
      extraVars.startGreater = Number(yearMin) * 10000;
    }
    if (yearMax) {
      extraVarDefs += ', $startLesser: FuzzyDateInt';
      extraArgs += ', startDate_lesser: $startLesser';
      extraVars.startLesser = Number(yearMax) * 10000 + 1231;
    }
    if (search && search.trim()) {
      extraVarDefs += ', $search: String';
      extraArgs += ', search: $search';
      extraVars.search = search.trim().slice(0, 80);
      sort = ['SEARCH_MATCH'];
    }

    const gql = `
      query ($page: Int, $perPage: Int, $sort: [MediaSort]${extraVarDefs}) {
        Page(page: $page, perPage: $perPage) {
          pageInfo { hasNextPage currentPage }
          media(type: ANIME, isAdult: false, sort: $sort${extraArgs}) {
            id
            idMal
            title { romaji english native }
            synonyms
            startDate { year }
            format
            episodes
            genres
            averageScore
            popularity
            trending
            studios(isMain: true) { nodes { name } }
            description(asHtml: false)
            coverImage { extraLarge large medium }
            bannerImage
            siteUrl
          }
        }
      }
    `;

    const res = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({
        query: gql,
        variables: { page: safePage, perPage: safePerPage, sort, ...extraVars }
      }),
      signal: controller.signal
    });
    clearTimeout(timer);

    if (res.ok) {
      const json = await res.json();
      const pageData = json?.data?.Page;
      const items = (pageData?.media || []).map(normalizeAniListMediaCard);
      const result = {
        collection,
        label,
        metricLabel,
        sourceMode: 'live_anilist',
        items,
        hasNextPage: Boolean(pageData?.pageInfo?.hasNextPage),
        page: safePage
      };
      setCached(discoverCache, cacheKey, result);
      return result;
    }
  } catch {
    clearTimeout(timer);
  }

  // Offline / Rate-limited Fallback to Verified Fixture Catalog
  let pool = VERIFIED_ANIME_FIXTURES.map(normalizeFixtureCard);
  if (collection === 'older_favorites') {
    pool = pool.filter(a => a.year && a.year < 2010);
  }
  if (genre) {
    pool = pool.filter(a => (a.genres || []).some(g => g.toLowerCase() === genre.toLowerCase()));
  }
  if (format) {
    pool = pool.filter(a => (a.format || '').toUpperCase() === format.toUpperCase());
  }
  if (yearMin) pool = pool.filter(a => a.year && a.year >= Number(yearMin));
  if (yearMax) pool = pool.filter(a => a.year && a.year <= Number(yearMax));
  if (search && search.trim()) {
    const q = normalizeAnswerText(search);
    pool = pool.filter(a =>
      normalizeAnswerText(a.title).includes(q)
      || normalizeAnswerText(a.englishTitle).includes(q)
      || (a.genres || []).some(g => g.toLowerCase().includes(q))
    );
  }

  const startIdx = (safePage - 1) * safePerPage;
  const pageItems = pool.slice(startIdx, startIdx + safePerPage);
  const isTrendingFallback = collection === 'trending';

  return {
    collection,
    label: isTrendingFallback ? 'Featured Curated Catalog (Trending unavailable offline)' : 'Curated Catalog Fallback',
    metricLabel: isTrendingFallback
      ? 'Live trending metric unavailable offline; showing curated catalog'
      : 'Curated local fixture catalog (live AniList unreachable)',
    sourceMode: 'offline_fixture',
    trendingUnavailable: isTrendingFallback,
    items: pageItems,
    hasNextPage: startIdx + safePerPage < pool.length,
    page: safePage
  };
}

export async function fetchRichAnimeDetails(uidOrTitle) {
  const key = String(uidOrTitle || '').trim();
  if (!key) return null;
  const cached = getCached(richDetailsCache, key.toLowerCase());
  if (cached) return cached;

  const isAniListId = key.startsWith('anilist:');
  const anilistNumeric = isAniListId ? Number(key.split(':')[1]) : null;
  const isMalId = key.startsWith('mal:');
  const malNumeric = isMalId ? Number(key.split(':')[1]) : null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);

  try {
    const varDecl = anilistNumeric ? '$id: Int' : (malNumeric ? '$idMal: Int' : '$search: String');
    const mediaArgs = anilistNumeric
      ? 'id: $id, type: ANIME'
      : (malNumeric ? 'idMal: $idMal, type: ANIME' : 'search: $search, type: ANIME, sort: SEARCH_MATCH');
    const variables = anilistNumeric
      ? { id: anilistNumeric }
      : (malNumeric ? { idMal: malNumeric } : { search: key });

    const gql = `
      query (${varDecl}) {
        Media(${mediaArgs}) {
          id
          idMal
          title { romaji english native }
          synonyms
          startDate { year }
          format
          episodes
          status
          genres
          tags { name rank isMediaSpoiler }
          averageScore
          popularity
          studios(isMain: true) { nodes { name } }
          description(asHtml: false)
          coverImage { extraLarge large medium }
          bannerImage
          siteUrl
          externalLinks { site url type }
          characters(sort: ROLE, perPage: 12) {
            edges {
              role
              node {
                id
                name { full alternative }
                image { large medium }
                siteUrl
              }
            }
          }
          relations {
            edges {
              relationType
              node {
                id
                idMal
                type
                title { romaji english }
                format
                startDate { year }
                coverImage { large medium }
                siteUrl
              }
            }
          }
          recommendations(sort: RATING_DESC, perPage: 8) {
            nodes {
              rating
              mediaRecommendation {
                id
                idMal
                title { romaji english }
                format
                startDate { year }
                genres
                studios(isMain: true) { nodes { name } }
                coverImage { large medium }
                siteUrl
              }
            }
          }
        }
      }
    `;

    const res = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ query: gql, variables }),
      signal: controller.signal
    });
    clearTimeout(timer);

    if (res.ok) {
      const json = await res.json();
      const m = json?.data?.Media;
      if (m) {
        const base = normalizeAniListMediaCard(m);
        base.tags = (m.tags || []).filter(t => !t.isMediaSpoiler).slice(0, 8).map(t => t.name);
        base.streamingLinks = (m.externalLinks || [])
          .filter(l => l.type === 'STREAMING' && l.url && l.site)
          .map(l => ({ site: l.site, url: l.url, provenance: 'AniList External Links' }));
        base.characters = (m.characters?.edges || [])
          .filter(e => e?.node?.name?.full)
          .map(e => ({
            id: `anilist-char:${e.node.id}`,
            name: e.node.name.full,
            role: e.role || 'SUPPORTING',
            imageUrl: e.node.image?.large || e.node.image?.medium || null,
            sourceUrl: e.node.siteUrl || null
          }));
        base.relations = (m.relations?.edges || [])
          .filter(e => e?.node?.type === 'ANIME')
          .map(e => ({
            uid: `anilist:${e.node.id}`,
            relationType: e.relationType,
            title: e.node.title?.english || e.node.title?.romaji,
            format: e.node.format,
            year: e.node.startDate?.year || null,
            posterUrl: e.node.coverImage?.large || e.node.coverImage?.medium || null,
            sourceUrl: e.node.siteUrl || null
          }));
        base.relationsIncompleteNote = 'Catalog relationships come directly from AniList and may be incomplete; AniRecall does not infer chronological watch order from release dates.';

        base.recommendations = (m.recommendations?.nodes || [])
          .filter(n => n?.mediaRecommendation)
          .map(n => {
            const rec = normalizeAniListMediaCard(n.mediaRecommendation);
            const metaReason = computeMetadataSimilarityReason(base, rec);
            return {
              ...rec,
              communityRating: typeof n.rating === 'number' ? n.rating : null,
              recommendationSource: n.rating > 0 ? 'community_anilist' : 'metadata_similarity',
              reason: n.rating > 0
                ? `AniList community recommendation (+${n.rating}) • ${metaReason}`
                : `Metadata similarity: ${metaReason}`
            };
          });

        const themesData = await fetchVerifiedThemesFromJikan(base.malId, { timeoutMs: 2000 });
        base.externalResources = buildVerifiedExternalResources(base, themesData);
        base.isOfflineFallback = false;

        setCached(richDetailsCache, key.toLowerCase(), base);
        return base;
      }
    }
  } catch {
    clearTimeout(timer);
  }

  // Fallback to Verified Fixture Catalog
  const norm = normalizeAnswerText(key.replace(/^(mal|anilist):/, ''));
  const fixture = VERIFIED_ANIME_FIXTURES.find(
    f => String(f.id) === key.replace(/^mal:/, '') || normalizeAnswerText(f.title) === norm || normalizeAnswerText(f.englishTitle) === norm
  );
  if (!fixture) return null;

  const base = normalizeFixtureCard(fixture);
  base.relations = [];
  base.relationsIncompleteNote = 'Offline curated record: franchise relations are incomplete without live catalog access.';
  base.recommendations = VERIFIED_ANIME_FIXTURES
    .filter(f => f.id !== fixture.id)
    .map(f => {
      const card = normalizeFixtureCard(f);
      const shared = (f.genres || []).filter(g => (fixture.genres || []).includes(g));
      return {
        ...card,
        sharedCount: shared.length,
        recommendationSource: 'metadata_similarity',
        reason: `Metadata similarity: ${computeMetadataSimilarityReason(base, card)}`
      };
    })
    .filter(r => r.sharedCount > 0)
    .sort((a, b) => b.sharedCount - a.sharedCount)
    .slice(0, 6);
  base.externalResources = buildVerifiedExternalResources(base, null);
  base.isOfflineFallback = true;

  return base;
}
