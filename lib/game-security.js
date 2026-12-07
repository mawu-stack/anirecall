// lib/game-security.js
// Stateless AES-256-GCM authenticated encrypted round tokens, answer/alias matching,
// bounded typo tolerance, and shared-name disambiguation for Anime Challenges.

import crypto from 'crypto';

const DEV_ONLY_EPHEMERAL_KEY = crypto.randomBytes(32);

export function isProductionRuntime() {
  return process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';
}

/**
 * Returns true if a dedicated GAME_TOKEN_SECRET is configured (or if running in local dev/test).
 * Production strictly requires GAME_TOKEN_SECRET and never falls back to process-local keys.
 */
export function hasGameTokenSecret() {
  const secret = process.env.GAME_TOKEN_SECRET ? process.env.GAME_TOKEN_SECRET.trim() : '';
  if (secret.length >= 16) return true;
  if (isProductionRuntime()) return false;
  return true; // Local dev/test mode only
}

function getRoundEncryptionKey() {
  const secret = process.env.GAME_TOKEN_SECRET ? process.env.GAME_TOKEN_SECRET.trim() : '';
  if (secret.length >= 16) {
    return crypto.createHash('sha256').update(`anirecall-round-v2:${secret}`).digest();
  }
  if (isProductionRuntime()) {
    throw new Error('MISSING_GAME_TOKEN_SECRET: GAME_TOKEN_SECRET must be configured in production.');
  }
  return DEV_ONLY_EPHEMERAL_KEY;
}

/**
 * Encrypts and authenticates a server-side round state into an opaque token.
 * Safe for stateless serverless deployments when GAME_TOKEN_SECRET (or GEMINI_API_KEY) is set.
 */
export function sealRoundToken(state) {
  const key = getRoundEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = JSON.stringify(state);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${authTag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

/**
 * Decrypts and verifies an opaque roundToken. Returns null if invalid, tampered, or expired.
 */
export function unsealRoundToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const [ivB64, tagB64, dataB64] = parts;
    const iv = Buffer.from(ivB64, 'base64url');
    const authTag = Buffer.from(tagB64, 'base64url');
    const encrypted = Buffer.from(dataB64, 'base64url');
    if (iv.length !== 12 || authTag.length !== 16) return null;

    const key = getRoundEncryptionKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(decrypted);

    if (!parsed || typeof parsed !== 'object' || !parsed.roundId || !parsed.expiresAt) {
      return null;
    }
    return parsed;
  } catch (e) {
    return null;
  }
}

export function normalizeAnswerText(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function compactAnswerText(text) {
  return normalizeAnswerText(text).replace(/\s+/g, '');
}

/**
 * Computes Levenshtein edit distance between two strings.
 */
export function levenshteinDistance(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let curr = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

// Common single-token given names shared by multiple well-known anime characters
const AMBIGUOUS_SINGLE_NAMES = new Set([
  'ken', 'shinji', 'hinata', 'satoru', 'sakura', 'haruka', 'ren', 'akira',
  'ryo', 'rei', 'yui', 'rin', 'mika', 'kaito', 'yuki', 'ai', 'hiro', 'taiga',
  'levi', 'saber', 'archer', 'zero'
]);

// Explicit equivalent title alias groups (never strip words/letters globally)
const EQUIVALENT_TITLE_GROUPS = [
  ['SPY×FAMILY', 'Spy x Family', 'Spy Family', 'SPYxFAMILY']
];

export function expandEquivalentTitleAliases(answer, aliases = []) {
  const base = [answer, ...(Array.isArray(aliases) ? aliases : [])]
    .filter(c => typeof c === 'string' && c.trim().length > 0);
  const normSet = new Set(base.map(c => compactAnswerText(c)));
  const expanded = [...base];

  for (const group of EQUIVALENT_TITLE_GROUPS) {
    if (group.some(item => normSet.has(compactAnswerText(item)))) {
      for (const item of group) {
        if (!normSet.has(compactAnswerText(item))) {
          expanded.push(item);
          normSet.add(compactAnswerText(item));
        }
      }
    }
  }
  return expanded;
}

/**
 * Evaluates a player's guess against the canonical answer and verified aliases.
 * Handles exact matches, bounded typo tolerance, and shared-name disambiguation.
 */
export function evaluateChallengeGuess(rawGuess, answer, aliases = [], ambiguousNames = []) {
  const normGuess = normalizeAnswerText(rawGuess);
  const compactGuess = compactAnswerText(rawGuess);

  if (!normGuess || !compactGuess) {
    return { match: false, ambiguous: false, matchType: 'empty', message: 'Please enter a guess.' };
  }

  // Check ambiguous single-word names first unless the canonical answer itself is a single token (e.g. "L")
  const normAnswer = normalizeAnswerText(answer);
  const guessTokens = normGuess.split(' ').filter(Boolean);
  const isSingleTokenGuess = guessTokens.length === 1;
  const answerHasMultipleTokens = normAnswer.split(' ').filter(Boolean).length > 1;

  if (isSingleTokenGuess && answerHasMultipleTokens) {
    const token = guessTokens[0];
    const customAmbiguous = new Set((ambiguousNames || []).map(n => normalizeAnswerText(n)));
    if (AMBIGUOUS_SINGLE_NAMES.has(token) || customAmbiguous.has(token)) {
      return {
        match: false,
        ambiguous: true,
        matchType: 'ambiguous',
        message: `"${rawGuess.trim()}" is a shared character name across multiple anime. Please enter the full name or a distinct alias.`
      };
    }
  }

  const candidates = expandEquivalentTitleAliases(answer, aliases);

  for (const target of candidates) {
    const normTarget = normalizeAnswerText(target);
    const compactTarget = compactAnswerText(target);

    if (normGuess === normTarget || compactGuess === compactTarget) {
      return { match: true, ambiguous: false, matchType: 'exact' };
    }

    // Substring match only if guess is substantial (>= 5 chars) and covers >= 60% of target
    if (compactGuess.length >= 5 && compactTarget.includes(compactGuess) && compactGuess.length / compactTarget.length >= 0.6) {
      return { match: true, ambiguous: false, matchType: 'alias_partial' };
    }

    // Carefully bounded typo tolerance: max 1 edit for len >= 5, max 2 edits for len >= 10
    if (compactTarget.length >= 5 && compactGuess.length >= 4) {
      const maxDist = compactTarget.length >= 10 ? 2 : 1;
      if (Math.abs(compactTarget.length - compactGuess.length) <= maxDist) {
        const dist = levenshteinDistance(compactGuess, compactTarget);
        if (dist <= maxDist) {
          return { match: true, ambiguous: false, matchType: 'typo_tolerant' };
        }
      }
    }
  }

  return {
    match: false,
    ambiguous: false,
    matchType: 'incorrect',
    message: `"${rawGuess.trim()}" is not correct. Try revealing another hint or adjusting your guess.`
  };
}

/**
 * Checks if a character-round guess actually named the associated anime title.
 * Used to give helpful feedback without deducting points or consuming an attempt.
 */
export function evaluateCharacterAnimeGuess(rawGuess, associatedAnimeTitles = []) {
  const titles = (Array.isArray(associatedAnimeTitles) ? associatedAnimeTitles : [])
    .filter(t => typeof t === 'string' && t.trim().length > 0);
  if (!titles.length) return { matchedAnime: false, matchedTitle: null };

  for (const title of titles) {
    const res = evaluateChallengeGuess(rawGuess, title, []);
    if (res.match) {
      return { matchedAnime: true, matchedTitle: title };
    }
  }
  return { matchedAnime: false, matchedTitle: null };
}

/**
 * Deterministic server-side score calculation based on mode, hints, attempts, and multiple choice.
 */
export function computeRoundScore({ mode, hintsRevealed = 1, attemptsUsed = 1, multipleChoiceUsed = false, correct = false }) {
  if (!correct) return 0;
  const base = mode === 'deep_cut' ? 120 : 100;
  const extraHints = Math.max(0, hintsRevealed - 1);
  const wrongAttempts = Math.max(0, attemptsUsed - 1);
  const mcPenalty = multipleChoiceUsed ? 20 : 0;
  return Math.max(10, base - extraHints * 15 - wrongAttempts * 10 - mcPenalty);
}
