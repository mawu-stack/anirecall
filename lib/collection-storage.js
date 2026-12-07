// lib/collection-storage.js
// Safe, validated browser-local collection store with legacy migration from `anirecall_history`.
// Data is stored locally in this browser only and does not sync across devices.

export const COLLECTION_STORAGE_KEY = 'anirecall_collection_v2';
export const LEGACY_HISTORY_KEY = 'anirecall_history';

export const EMPTY_COLLECTION = {
  version: 2,
  foundAnime: [],
  animeIKnow: [],
  savedForLater: [],
  missedQuestions: [],
  recentlyPlayedKeys: []
};

export function getCanonicalAnimeUid(anime) {
  if (!anime) return '';
  if (anime.uid) return String(anime.uid);
  const src = anime.source || 'anilist';
  return anime.id ? `${src}:${anime.id}` : '';
}

function isValidAnimeEntry(item) {
  return Boolean(item && typeof item === 'object' && item.anime && typeof item.anime === 'object' && item.anime.title);
}

function isValidMissedEntry(item) {
  return Boolean(item && typeof item === 'object' && item.answer && item.mode);
}

export function migrateLegacyHistory(rawLegacy, existingCollection = null) {
  const base = existingCollection
    ? {
        ...EMPTY_COLLECTION,
        ...existingCollection,
        foundAnime: Array.isArray(existingCollection.foundAnime) ? existingCollection.foundAnime.filter(isValidAnimeEntry) : [],
        animeIKnow: Array.isArray(existingCollection.animeIKnow) ? existingCollection.animeIKnow.filter(isValidAnimeEntry) : [],
        savedForLater: Array.isArray(existingCollection.savedForLater) ? existingCollection.savedForLater.filter(isValidAnimeEntry) : [],
        missedQuestions: Array.isArray(existingCollection.missedQuestions) ? existingCollection.missedQuestions.filter(isValidMissedEntry) : [],
        recentlyPlayedKeys: Array.isArray(existingCollection.recentlyPlayedKeys) ? existingCollection.recentlyPlayedKeys.slice(0, 60) : []
      }
    : { ...EMPTY_COLLECTION, foundAnime: [], animeIKnow: [], savedForLater: [], missedQuestions: [], recentlyPlayedKeys: [] };

  if (!Array.isArray(rawLegacy) || rawLegacy.length === 0) return base;

  const seenUids = new Set(base.foundAnime.map(item => getCanonicalAnimeUid(item.anime)));
  for (const legacyItem of rawLegacy) {
    if (!isValidAnimeEntry(legacyItem)) continue;
    const uid = getCanonicalAnimeUid(legacyItem.anime);
    if (uid && seenUids.has(uid)) continue;
    if (uid) seenUids.add(uid);
    base.foundAnime.push({
      id: legacyItem.id || `migrated-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      anime: legacyItem.anime,
      originalQuery: legacyItem.originalQuery || '',
      cluesSnapshot: Array.isArray(legacyItem.cluesSnapshot) ? legacyItem.cluesSnapshot : [],
      timestamp: Number(legacyItem.timestamp) || Date.now()
    });
  }
  return base;
}

export function loadCollectionFromStorage(storage = typeof window !== 'undefined' ? window.localStorage : null) {
  if (!storage) return { collection: { ...EMPTY_COLLECTION }, storageAvailable: false, migrated: false };
  try {
    const rawV2 = storage.getItem(COLLECTION_STORAGE_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2);
      if (parsed && typeof parsed === 'object') {
        const validated = migrateLegacyHistory(null, parsed);
        return { collection: validated, storageAvailable: true, migrated: false };
      }
    }
    const rawLegacy = storage.getItem(LEGACY_HISTORY_KEY);
    if (rawLegacy) {
      const parsedLegacy = JSON.parse(rawLegacy);
      const migrated = migrateLegacyHistory(parsedLegacy);
      storage.setItem(COLLECTION_STORAGE_KEY, JSON.stringify(migrated));
      return { collection: migrated, storageAvailable: true, migrated: true };
    }
    return { collection: { ...EMPTY_COLLECTION }, storageAvailable: true, migrated: false };
  } catch (e) {
    return { collection: { ...EMPTY_COLLECTION }, storageAvailable: false, migrated: false, error: e.message };
  }
}

export function saveCollectionToStorage(collection, storage = typeof window !== 'undefined' ? window.localStorage : null) {
  if (!storage) return false;
  try {
    const safe = migrateLegacyHistory(null, collection);
    storage.setItem(COLLECTION_STORAGE_KEY, JSON.stringify(safe));
    return true;
  } catch {
    return false;
  }
}

export function addAnimeToBucket(collection, bucketName, anime, extra = {}) {
  const validBuckets = new Set(['foundAnime', 'animeIKnow', 'savedForLater']);
  if (!validBuckets.has(bucketName) || !anime?.title) return collection;
  const uid = getCanonicalAnimeUid(anime);
  const existing = Array.isArray(collection[bucketName]) ? collection[bucketName] : [];
  const filtered = existing.filter(item => getCanonicalAnimeUid(item.anime) !== uid);
  const entry = {
    id: `${bucketName}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    anime,
    originalQuery: extra.originalQuery || '',
    cluesSnapshot: Array.isArray(extra.cluesSnapshot) ? extra.cluesSnapshot : [],
    timestamp: Date.now()
  };
  return {
    ...collection,
    [bucketName]: [entry, ...filtered]
  };
}

export function removeCollectionEntry(collection, bucketName, entryId) {
  if (!Array.isArray(collection[bucketName])) return collection;
  return {
    ...collection,
    [bucketName]: collection[bucketName].filter(item => item.id !== entryId)
  };
}

export function recordMissedQuestion(collection, missed) {
  if (!missed?.answer) return collection;
  const existing = Array.isArray(collection.missedQuestions) ? collection.missedQuestions : [];
  const key = `${missed.mode || 'guess_anime'}:${String(missed.answer).toLowerCase()}`;
  const filtered = existing.filter(m => `${m.mode || 'guess_anime'}:${String(m.answer).toLowerCase()}` !== key);
  const entry = {
    id: `missed-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    mode: missed.mode || 'guess_anime',
    questionType: missed.questionType || 'anime',
    answer: missed.answer,
    animeTitle: missed.animeTitle || missed.answer,
    questionKey: missed.questionKey || null,
    hints: Array.isArray(missed.hints) ? missed.hints : [],
    explanation: missed.explanation || '',
    posterUrl: missed.posterUrl || null,
    timestamp: Date.now()
  };
  return {
    ...collection,
    missedQuestions: [entry, ...filtered].slice(0, 50)
  };
}

export function recordPlayedQuestionKey(collection, questionKey) {
  if (!questionKey) return collection;
  const prev = Array.isArray(collection.recentlyPlayedKeys) ? collection.recentlyPlayedKeys : [];
  const next = [questionKey, ...prev.filter(k => k !== questionKey)].slice(0, 40);
  return {
    ...collection,
    recentlyPlayedKeys: next
  };
}
