// lib/challenge-engine.js
// Anime Challenges Engine: Guess the Anime, Guess the Character, and Deep Cut Challenge.
// Implements Quiz Curator -> Evidence Verifier -> Curator Revision (max 1) with deterministic
// security/leakage/spoiler checks, validated pool caching, and AniList/fixture grounding.

import crypto from 'crypto';
import { VERIFIED_ANIME_FIXTURES } from './fixture-catalog.js';
import {
  callGemini as defaultCallGemini,
  hasGeminiKey as defaultHasGeminiKey
} from './gemini-client.js';
import {
  sealRoundToken,
  unsealRoundToken,
  hasGameTokenSecret,
  evaluateChallengeGuess,
  computeRoundScore,
  normalizeAnswerText
} from './game-security.js';

const CHALLENGE_CACHE_VERSION = 'v2';

const SPOILER_KEYWORDS = [
  'dies', 'death', 'killed', 'betrays', 'betrayal', 'true identity',
  'secretly', 'final episode', 'ending', 'plot twist', 'turns out to be',
  'sacrifices', 'murdered'
];

const validatedQuestionCache = new Map();
const anilistCharPoolCache = new Map();
// Best-effort in-process round progression store (prevents replay within a single server instance;
// cross-instance serverless replay requires a durable store such as Redis/KV).
const roundProgressStore = new Map();
const CACHE_TTL_MS = 1000 * 60 * 15;

/**
 * Fetches verified characters with portraits & popularity signals from AniList GraphQL.
 */
async function fetchAniListCharacterPool(difficulty = 'casual') {
  const cacheKey = `anilist_chars_${difficulty}`;
  const cached = anilistCharPoolCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.data;
  }

  const page = difficulty === 'core_fan' ? 4 : (difficulty === 'fan' ? 2 : 1);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);

  try {
    const gql = `
      query ($page: Int) {
        Page(page: $page, perPage: 10) {
          media(type: ANIME, sort: POPULARITY_DESC) {
            id
            title { romaji english }
            format
            startDate { year }
            siteUrl
            characters(sort: ROLE, perPage: 12) {
              edges {
                role
                node {
                  id
                  name { full alternative }
                  image { large medium }
                  description(asHtml: false)
                  favourites
                  siteUrl
                }
              }
            }
          }
        }
      }
    `;

    const res = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ query: gql, variables: { page } }),
      signal: controller.signal
    });
    clearTimeout(timer);

    if (!res.ok) return [];
    const json = await res.json();
    const mediaList = json?.data?.Page?.media || [];
    const pool = [];

    for (const m of mediaList) {
      const animeTitle = m.title?.english || m.title?.romaji || 'Unknown Anime';
      for (const edge of m.characters?.edges || []) {
        const node = edge.node;
        if (!node?.name?.full) continue;
        const favs = Number(node.favourites || 0);
        const cleanDesc = (node.description || '')
          .replace(/~!([\s\S]*?)!~/g, '') // Strip AniList spoiler tags!
          .replace(/<[^>]*>/g, '')
          .replace(/\s+/g, ' ')
          .trim();

        // Filter by difficulty using real AniList role & favourites signals.
        // Note: AniList's SUPPORTING role covers all non-protagonist cast (both major supporting and minor).
        if (difficulty === 'core_fan') {
          if (edge.role === 'MAIN' || favs >= 250 || cleanDesc.length < 60) continue;
        } else if (difficulty === 'fan') {
          if (edge.role === 'MAIN' && favs > 5000) continue;
          if (cleanDesc.length < 30) continue;
        } else {
          if (edge.role !== 'MAIN' && favs < 200) continue;
        }

        pool.push({
          id: `anilist-char:${node.id}`,
          name: node.name.full,
          aliases: (node.name.alternative || []).filter(a => typeof a === 'string' && a.trim().length > 1),
          role: edge.role || 'SUPPORTING',
          favourites: favs,
          imageUrl: node.image?.large || node.image?.medium || null,
          description: cleanDesc,
          animeTitle,
          animeId: `anilist:${m.id}`,
          animeYear: m.startDate?.year || null,
          animeFormat: m.format || 'TV',
          sourceUrl: node.siteUrl || m.siteUrl,
          sourceProvider: 'AniList'
        });
      }
    }

    anilistCharPoolCache.set(cacheKey, { data: pool, ts: Date.now() });
    return pool;
  } catch (e) {
    clearTimeout(timer);
    return [];
  }
}

/**
 * Builds deterministic static questions from verified fixtures.
 */
function buildStaticAnimeQuestion(anime, { roundType = 'text', spoilerOptIn = false, allFixtures = VERIFIED_ANIME_FIXTURES }) {
  const hints = [
    {
      stage: 1,
      label: roundType === 'poster_crop' ? 'Zoomed Poster Artwork & Format' : 'Era & Format',
      text: `Released as a ${anime.format} around ${anime.year} by studio ${anime.studio}.`,
      isSpoiler: false
    },
    {
      stage: 2,
      label: 'Genres & Themes',
      text: `Classified under: ${(anime.genres || []).join(', ')}. Key themes: ${(anime.tags || []).slice(0, 3).join(', ')}.`,
      isSpoiler: false
    },
    {
      stage: 3,
      label: 'Character Silhouette',
      text: `Features a ${anime.characters?.[0]?.role || 'protagonist'} known for: ${(anime.characters?.[0]?.traits || ['distinctive role']).slice(0, 2).join(', ')}.`,
      isSpoiler: false
    },
    {
      stage: 4,
      label: 'Key Premise Clue',
      text: `A memorable sequence involves: "${anime.scenes?.[0] || 'a pivotal confrontation'}".`,
      isSpoiler: false
    }
  ];

  if (spoilerOptIn && anime.spoilerExplanation) {
    hints.push({
      stage: 5,
      label: 'Major Spoiler Clue (Opted In)',
      text: anime.spoilerExplanation,
      isSpoiler: true
    });
  }

  const forbiddenSet = new Set(
    [anime.title, anime.englishTitle, anime.romajiTitle]
      .filter(Boolean)
      .map(t => normalizeAnswerText(t))
  );
  const distractors = allFixtures
    .filter(f => f.id !== anime.id && !forbiddenSet.has(normalizeAnswerText(f.title)))
    .sort((a, b) => {
      const aSameFmt = a.format === anime.format ? 0 : 1;
      const bSameFmt = b.format === anime.format ? 0 : 1;
      return aSameFmt - bSameFmt || 0.5 - Math.random();
    })
    .slice(0, 3)
    .map(f => f.title);

  return {
    answer: anime.title,
    aliases: [anime.englishTitle, anime.romajiTitle].filter(Boolean),
    hints,
    distractors,
    imageUrl: roundType === 'poster_crop' ? (anime.posterUrl || null) : null,
    imageKind: roundType === 'poster_crop' ? 'poster_crop' : 'none',
    imageAttribution: roundType === 'poster_crop' && anime.posterUrl ? 'Poster artwork via MyAnimeList / AniList catalog' : null,
    answerSummary: {
      title: anime.title,
      englishTitle: anime.englishTitle,
      year: anime.year,
      format: anime.format,
      studio: anime.studio,
      posterUrl: anime.posterUrl,
      sourceUrl: anime.sourceUrl,
      explanation: anime.synopsis,
      exploreTitle: anime.title
    }
  };
}

function buildStaticCharacterQuestion(charRecord, allCharPool, { mode = 'guess_character', difficulty = 'casual' }) {
  const hints = [
    {
      stage: 1,
      label: 'Role & Series Era',
      text: `Appears as a ${charRecord.role || 'featured character'} in a ${charRecord.animeFormat || 'TV'} series${charRecord.animeYear ? ` (${charRecord.animeYear})` : ''}.`,
      isSpoiler: false
    },
    {
      stage: 2,
      label: 'Visual & Character Traits',
      text: charRecord.traits?.length
        ? `Notable traits: ${charRecord.traits.slice(0, 3).join(', ')}.${charRecord.hair ? ` Hair: ${charRecord.hair}.` : ''}`
        : `Catalog bio excerpt: "${(charRecord.description || 'Verified catalog character').slice(0, 140)}..."`,
      isSpoiler: false
    },
    {
      stage: 3,
      label: 'Series Connection',
      text: `From the anime "${charRecord.animeTitle}".`,
      isSpoiler: false
    }
  ];

  const normAns = normalizeAnswerText(charRecord.name);
  const distractors = [];
  for (const cand of allCharPool) {
    if (distractors.length >= 3) break;
    if (normalizeAnswerText(cand.name) !== normAns && !distractors.includes(cand.name)) {
      distractors.push(cand.name);
    }
  }

  return {
    answer: charRecord.name,
    aliases: [...(charRecord.aliases || []), ...(charRecord.alias ? [charRecord.alias] : [])].filter(Boolean),
    hints,
    distractors,
    imageUrl: charRecord.imageUrl || null,
    imageKind: charRecord.imageUrl ? 'character_portrait' : 'none',
    imageAttribution: charRecord.imageUrl ? `Character portrait via ${charRecord.sourceProvider || 'AniList'}` : null,
    answerSummary: {
      title: charRecord.name,
      englishTitle: `From: ${charRecord.animeTitle}`,
      year: charRecord.animeYear || null,
      format: charRecord.role || (mode === 'deep_cut' ? `Deep Cut (${difficulty})` : 'Character'),
      posterUrl: charRecord.imageUrl || charRecord.posterUrl || null,
      sourceUrl: charRecord.sourceUrl,
      explanation: charRecord.description || `${charRecord.name} is a ${charRecord.role || 'character'} in ${charRecord.animeTitle}.`,
      exploreTitle: charRecord.animeTitle
    }
  };
}

/**
 * Deterministic Security & Schema Verifier (NOT an AI agent).
 * Checks answer leakage, spoiler compliance, and distractor validity.
 */
export function runDeterministicQuestionChecks(question, { spoilerOptIn = false } = {}) {
  const issues = [];
  if (!question || !question.answer || !Array.isArray(question.hints) || question.hints.length < 2) {
    issues.push('Invalid question schema or insufficient hints.');
    return { valid: false, issues };
  }

  const forbiddenTerms = [question.answer, ...(question.aliases || [])]
    .map(t => normalizeAnswerText(t))
    .filter(t => t.length >= 4);

  for (const hint of question.hints) {
    const normHint = normalizeAnswerText(hint.text);
    for (const term of forbiddenTerms) {
      if (normHint.includes(term)) {
        issues.push(`Answer leakage detected in hint stage ${hint.stage}.`);
      }
    }
    if (!spoilerOptIn && !hint.isSpoiler) {
      const lower = (hint.text || '').toLowerCase();
      for (const kw of SPOILER_KEYWORDS) {
        if (lower.includes(kw)) {
          issues.push(`Potential spoiler keyword "${kw}" found in spoiler-light hint stage ${hint.stage}.`);
        }
      }
    }
  }

  const normAnswer = normalizeAnswerText(question.answer);
  const distinctDistractors = new Set(
    (question.distractors || [])
      .map(d => normalizeAnswerText(d))
      .filter(d => d && d !== normAnswer)
  );
  if (distinctDistractors.size < 3) {
    issues.push('Multiple-choice distractors must contain 3 distinct options different from the answer.');
  }

  return { valid: issues.length === 0, issues };
}

/**
 * Runs the AI Evidence Verifier against supplied source evidence within the caller's AbortSignal and timeout.
 */
async function runAiEvidenceVerifier({ callGeminiFn, question, spoilerOptIn, signal, timeoutMs }) {
  const verifierPrompt = `
You are the Evidence Verifier for AniRecall. Verify these quiz clues strictly against the supplied source evidence.
Check: (1) no answer leakage, (2) every claim is supported by the source evidence below, (3) ${spoilerOptIn ? 'spoilers allowed' : 'no major spoilers'}.
Subject: "${question.answer}"
Source Evidence: "${(question.answerSummary?.explanation || '').slice(0, 320)}"
Clues: ${JSON.stringify(question.hints)}
Respond ONLY with JSON: {"approved": true|false, "feedback": "..."}
`;
  const verifierResp = await callGeminiFn(verifierPrompt, {
    temperature: 0.1,
    maxTokens: 250,
    stage: 'gameVerifier',
    signal,
    timeoutMs
  });
  const parsedVer = JSON.parse(verifierResp.trim().replace(/^```(?:json)?|```$/g, '').trim());
  return {
    approved: Boolean(parsedVer?.approved),
    feedback: String(parsedVer?.feedback || '')
  };
}

/**
 * Prepares a secure challenge round using Quiz Curator -> Evidence Verifier -> Curator Revision (max 1).
 * Keeps answers, aliases, and unrevealed hints out of public response payloads.
 */
export async function prepareChallengeRound({
  mode = 'guess_anime',
  difficulty = 'casual',
  roundType = 'text',
  spoilerOptIn = false,
  deps = {},
  deadlineMs = 8000
} = {}) {
  const callGeminiFn = deps.callGemini || defaultCallGemini;
  const hasKeyFn = deps.hasGeminiKey || defaultHasGeminiKey;
  const fetchAniListFn = deps.fetchAniListCharacterPool || fetchAniListCharacterPool;

  const validModes = new Set(['guess_anime', 'guess_character', 'deep_cut']);
  const safeMode = validModes.has(mode) ? mode : 'guess_anime';
  const validDiffs = new Set(['casual', 'fan', 'core_fan']);
  const safeDiff = validDiffs.has(difficulty) ? difficulty : 'casual';

  if (!hasGameTokenSecret()) {
    return {
      unavailable: true,
      limitationNote: 'Anime Challenges is unavailable because GAME_TOKEN_SECRET is not configured in this production environment.',
      preparationSummary: {
        executionMode: 'unavailable',
        verificationOutcome: 'missing_game_token_secret',
        revisionCount: 0,
        events: [{ role: 'verifier', action: 'check_security_config', outcome: 'Missing required GAME_TOKEN_SECRET in production.' }]
      }
    };
  }

  const prepEvents = [];
  let executionMode = 'static_verified';
  let verificationOutcome = 'static_verified';
  let revisionCount = 0;

  // 1. Select verified candidate record from catalog/fixtures
  let staticQuestion = null;
  let limitationNote = null;

  if (safeMode === 'guess_anime') {
    const pool = VERIFIED_ANIME_FIXTURES;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    staticQuestion = buildStaticAnimeQuestion(picked, { roundType, spoilerOptIn, allFixtures: pool });
  } else {
    // Character or Deep Cut Challenge
    const liveChars = await fetchAniListFn(safeDiff);
    if (liveChars.length >= 4) {
      const picked = liveChars[Math.floor(Math.random() * liveChars.length)];
      staticQuestion = buildStaticCharacterQuestion(picked, liveChars, { mode: safeMode, difficulty: safeDiff });
    } else if (safeMode === 'deep_cut' && safeDiff === 'core_fan') {
      return {
        unavailable: true,
        limitationNote: 'Core Fan Deep Cut difficulty requires live AniList supporting-cast & popularity metadata, which is currently unreachable. Please try Casual/Fan difficulty or check network connectivity.',
        preparationSummary: {
          executionMode: 'unavailable',
          verificationOutcome: 'unavailable',
          revisionCount: 0,
          events: [{ role: 'curator', action: 'check_catalog_pool', outcome: 'Insufficient verified core_fan supporting characters offline.' }]
        }
      };
    } else {
      // Offline fixture character fallback (Casual / Fan)
      const fixtureChars = VERIFIED_ANIME_FIXTURES.flatMap(a =>
        (a.characters || []).map((c, idx) => ({
          id: `mal:${a.id}:${idx}`,
          name: c.name,
          alias: c.alias,
          role: c.role,
          traits: c.traits,
          hair: c.hair,
          imageUrl: null,
          posterUrl: a.posterUrl,
          animeTitle: a.title,
          animeYear: a.year,
          animeFormat: a.format,
          sourceUrl: a.sourceUrl,
          sourceProvider: 'MyAnimeList (Curated Fixture)'
        }))
      );
      const filtered = safeMode === 'deep_cut' && safeDiff === 'fan'
        ? fixtureChars.filter((_, i) => i % 3 !== 0)
        : fixtureChars;
      const picked = filtered[Math.floor(Math.random() * filtered.length)];
      staticQuestion = buildStaticCharacterQuestion(picked, fixtureChars, { mode: safeMode, difficulty: safeDiff });
      limitationNote = 'Using curated local metadata (live AniList character portraits unavailable in this environment).';
    }
  }

  let activeQuestion = staticQuestion;
  const sourceTag = staticQuestion.answerSummary?.sourceUrl || staticQuestion.imageAttribution || 'fixture';
  const cacheKey = `${CHALLENGE_CACHE_VERSION}:${safeMode}:${safeDiff}:${roundType}:${spoilerOptIn}:${sourceTag}:${normalizeAnswerText(staticQuestion.answer)}`;
  const cachedEntry = validatedQuestionCache.get(cacheKey);

  if (cachedEntry && Date.now() - cachedEntry.ts < CACHE_TTL_MS) {
    activeQuestion = cachedEntry.question;
    executionMode = cachedEntry.executionMode;
    verificationOutcome = 'cached_verified';
    prepEvents.push({ role: 'curator', action: 'load_validated_pool', outcome: 'Loaded pre-verified question from cache.' });
  } else if (hasKeyFn()) {
    // Run Quiz Curator -> Evidence Verifier -> Curator Revision (max 1)
    const controller = new AbortController();
    const deadlineAt = Date.now() + deadlineMs;
    const timer = setTimeout(() => controller.abort(), deadlineMs);

    try {
      // Curator proposes grounded hints
      const curatorPrompt = `
You are the Quiz Curator for AniRecall (${safeMode}, difficulty=${safeDiff}, spoilers=${spoilerOptIn ? 'allowed' : 'strictly_excluded'}).
Create 3 progressive, non-leaking hints for this verified subject:
Subject: "${activeQuestion.answer}"
Context: "${activeQuestion.answerSummary.explanation.slice(0, 240)}"
Rules:
1. NEVER mention "${activeQuestion.answer}" or its aliases in any hint.
2. ${spoilerOptIn ? 'Major plot twists may appear only in stage 3.' : 'Strictly avoid deaths, betrayals, secret identities, or ending spoilers.'}
Respond ONLY with JSON: {"hints": [{"stage": 1, "label": "Clue 1", "text": "..."}, {"stage": 2, "label": "Clue 2", "text": "..."}, {"stage": 3, "label": "Clue 3", "text": "..."}]}
`;
      const curatorResp = await callGeminiFn(curatorPrompt, {
        temperature: 0.2,
        maxTokens: 500,
        stage: 'gameCurator',
        signal: controller.signal,
        timeoutMs: 3500
      });

      const parsedCurator = JSON.parse(curatorResp.trim().replace(/^```(?:json)?|```$/g, '').trim());
      if (Array.isArray(parsedCurator?.hints) && parsedCurator.hints.length >= 2) {
        activeQuestion = {
          ...staticQuestion,
          hints: parsedCurator.hints.map((h, i) => ({
            stage: h.stage || i + 1,
            label: h.label || `Clue ${i + 1}`,
            text: String(h.text || '').slice(0, 220),
            isSpoiler: false
          }))
        };
        prepEvents.push({ role: 'curator', action: 'propose_question', outcome: `Proposed ${activeQuestion.hints.length} progressive clues.` });

        // Deterministic security & leakage check (NOT an AI agent)
        let detCheck = runDeterministicQuestionChecks(activeQuestion, { spoilerOptIn });
        let verifierApproved = detCheck.valid;
        let verifierFeedback = detCheck.issues.join(' ');

        prepEvents.push({
          role: 'deterministic_guard',
          action: 'deterministic_check',
          outcome: detCheck.valid
            ? 'Deterministic check passed (no answer leakage or spoiler keywords).'
            : `Deterministic check rejected: ${verifierFeedback}`
        });

        // AI Evidence Verifier check ONLY runs if deterministic checks passed
        if (detCheck.valid) {
          const remainingMs = Math.max(0, deadlineAt - Date.now());
          const verResult = await runAiEvidenceVerifier({
            callGeminiFn,
            question: activeQuestion,
            spoilerOptIn,
            signal: controller.signal,
            timeoutMs: Math.min(3000, remainingMs)
          });
          verifierApproved = verResult.approved;
          verifierFeedback = verResult.feedback;

          prepEvents.push({
            role: 'ai_verifier',
            action: 'ai_verify_clues',
            outcome: verifierApproved
              ? 'AI Evidence Verifier approved clues against source evidence.'
              : `AI Evidence Verifier rejected: ${verifierFeedback}`
          });
        }

        // At most 1 Curator Revision
        if (!verifierApproved && !controller.signal.aborted) {
          revisionCount = 1;
          const remainingForRev = Math.max(0, deadlineAt - Date.now());
          const revPrompt = `
Revise the quiz clues to fix this verifier feedback: "${verifierFeedback}".
Subject (DO NOT mention): "${activeQuestion.answer}"
Respond ONLY with JSON: {"hints": [{"stage": 1, "label": "Clue 1", "text": "..."}, {"stage": 2, "label": "Clue 2", "text": "..."}, {"stage": 3, "label": "Clue 3", "text": "..."}]}
`;
          const revResp = await callGeminiFn(revPrompt, {
            temperature: 0.2,
            maxTokens: 500,
            stage: 'gameCuratorRevision',
            signal: controller.signal,
            timeoutMs: Math.min(3000, remainingForRev)
          });
          const parsedRev = JSON.parse(revResp.trim().replace(/^```(?:json)?|```$/g, '').trim());
          if (Array.isArray(parsedRev?.hints) && parsedRev.hints.length >= 2) {
            const revisedCandidate = {
              ...staticQuestion,
              hints: parsedRev.hints.map((h, i) => ({
                stage: h.stage || i + 1,
                label: h.label || `Clue ${i + 1}`,
                text: String(h.text || '').slice(0, 220),
                isSpoiler: false
              }))
            };
            const revDetCheck = runDeterministicQuestionChecks(revisedCandidate, { spoilerOptIn });
            if (revDetCheck.valid) {
              prepEvents.push({ role: 'curator', action: 'revise_question', outcome: 'Revised clues passed deterministic security/spoiler checks.' });

              const remainingForRevVer = deadlineAt - Date.now();
              if (controller.signal.aborted || remainingForRevVer < 150) {
                activeQuestion = staticQuestion;
                executionMode = 'static_verified';
                verificationOutcome = 'verifier_unavailable_fallback';
                prepEvents.push({ role: 'deterministic_guard', action: 'fallback_static', outcome: 'AI Evidence Verifier unavailable within deadline for revised clues; served verified static question.' });
              } else {
                try {
                  const revVer = await runAiEvidenceVerifier({
                    callGeminiFn,
                    question: revisedCandidate,
                    spoilerOptIn,
                    signal: controller.signal,
                    timeoutMs: Math.min(3000, remainingForRevVer)
                  });
                  if (revVer.approved) {
                    activeQuestion = revisedCandidate;
                    executionMode = 'ai_curated';
                    verificationOutcome = 'revised_and_ai_verified';
                    prepEvents.push({ role: 'ai_verifier', action: 'ai_verify_revision', outcome: 'AI Evidence Verifier approved revised clues against source evidence.' });
                  } else {
                    activeQuestion = staticQuestion;
                    executionMode = 'static_verified';
                    verificationOutcome = 'discarded_fallback';
                    prepEvents.push({ role: 'ai_verifier', action: 'ai_verify_revision', outcome: `AI Evidence Verifier rejected revised clues: ${revVer.feedback}` });
                    prepEvents.push({ role: 'deterministic_guard', action: 'discard_revision', outcome: 'Revised clues rejected by AI Evidence Verifier; discarded and served verified static question.' });
                  }
                } catch (verErr) {
                  activeQuestion = staticQuestion;
                  executionMode = 'static_verified';
                  verificationOutcome = 'verifier_unavailable_fallback';
                  prepEvents.push({ role: 'deterministic_guard', action: 'fallback_static', outcome: 'AI Evidence Verifier unavailable for revised clues; served verified static question.' });
                }
              }
            } else {
              // Discard failed revision and fall back to verified static question
              activeQuestion = staticQuestion;
              executionMode = 'static_verified';
              verificationOutcome = 'discarded_fallback';
              prepEvents.push({ role: 'deterministic_guard', action: 'discard_revision', outcome: 'Revised clues still failed deterministic validation; discarded and served verified static question.' });
            }
          } else {
            activeQuestion = staticQuestion;
            executionMode = 'static_verified';
            verificationOutcome = 'discarded_fallback';
          }
        } else if (verifierApproved) {
          executionMode = 'ai_curated';
          verificationOutcome = 'approved';
        }
      }
    } catch (e) {
      // Honest fallback to verified static question
      activeQuestion = staticQuestion;
      executionMode = 'static_verified';
      verificationOutcome = 'static_verified';
      prepEvents.push({ role: 'verifier', action: 'fallback_static', outcome: 'AI curator unavailable; served verified static question.' });
    } finally {
      clearTimeout(timer);
    }
  } else {
    prepEvents.push({ role: 'verifier', action: 'static_check', outcome: 'Verified static catalog question (no live AI key).' });
  }

  // Final deterministic safety check on whichever question is served
  const finalCheck = runDeterministicQuestionChecks(activeQuestion, { spoilerOptIn });
  if (!finalCheck.valid) {
    activeQuestion = staticQuestion;
    executionMode = 'static_verified';
    verificationOutcome = 'discarded_fallback';
  }

  const aiVerified = executionMode === 'ai_curated' && (
    prepEvents.some(ev => ev.role === 'ai_verifier' && ev.outcome?.toLowerCase().includes('approved'))
    || Boolean(cachedEntry?.aiVerified)
  );
  validatedQuestionCache.set(cacheKey, { question: activeQuestion, executionMode, aiVerified, ts: Date.now() });

  const roundId = `rnd-${crypto.randomBytes(6).toString('hex')}`;
  const now = Date.now();
  const expiresAt = now + 1000 * 60 * 20; // 20 minutes
  const sealedState = {
    roundId,
    version: 1,
    completed: false,
    mode: safeMode,
    difficulty: safeDiff,
    roundType,
    spoilerOptIn: Boolean(spoilerOptIn),
    answer: activeQuestion.answer,
    aliases: activeQuestion.aliases,
    hints: activeQuestion.hints,
    distractors: activeQuestion.distractors,
    answerSummary: activeQuestion.answerSummary,
    hintsRevealed: 1,
    attemptsUsed: 0,
    maxAttempts: 5,
    multipleChoiceUsed: false,
    issuedAt: now,
    expiresAt
  };

  if (roundProgressStore.size > 500) {
    const oldest = roundProgressStore.keys().next().value;
    roundProgressStore.delete(oldest);
  }
  roundProgressStore.set(roundId, { version: 1, completed: false, expiresAt });

  const roundToken = sealRoundToken(sealedState);

  return {
    unavailable: false,
    limitationNote,
    roundId,
    roundToken,
    challengePublic: {
      roundId,
      mode: safeMode,
      difficulty: safeDiff,
      roundType,
      spoilerOptIn: Boolean(spoilerOptIn),
      scoringIntegrity: 'casual_stateless_replayable',
      imageUrl: activeQuestion.imageUrl,
      imageKind: activeQuestion.imageKind,
      imageAttribution: activeQuestion.imageAttribution,
      revealedHints: [activeQuestion.hints[0]],
      totalHints: activeQuestion.hints.length,
      maxAttempts: 5,
      attemptsUsed: 0
    },
    preparationSummary: {
      executionMode,
      verificationOutcome,
      revisionCount,
      aiVerified,
      events: prepEvents
    }
  };
}

/**
 * Processes a stateful game action (hint, enable_choices, guess, reveal) using the sealed roundToken.
 */
export function processChallengeAction({ roundToken, action, guess = '' }) {
  if (!hasGameTokenSecret()) {
    return { status: 503, error: 'Anime Challenges is unavailable because GAME_TOKEN_SECRET is not configured.' };
  }

  const state = unsealRoundToken(roundToken);
  if (!state) {
    return { status: 400, error: 'Invalid or tampered round token. Please start a new round.' };
  }
  if (Date.now() > state.expiresAt) {
    return { status: 410, expired: true, error: 'This challenge round has expired. Please start a new round.' };
  }
  if (state.completed) {
    return { status: 409, completed: true, error: 'This round has already been completed. Start a new round.' };
  }

  // Enforce monotonic version progression within this server instance to reject replayed older tokens
  const currentVersion = Number(state.version || 1);
  const tracked = roundProgressStore.get(state.roundId);
  if (tracked) {
    if (tracked.completed) {
      return { status: 409, completed: true, error: 'This round has already been completed. Start a new round.' };
    }
    if (currentVersion < tracked.version) {
      return { status: 409, staleToken: true, error: 'Stale or replayed round token rejected. Please use the latest round state.' };
    }
  }

  const commitState = (completed = false) => {
    state.version = currentVersion + 1;
    state.completed = Boolean(completed);
    roundProgressStore.set(state.roundId, {
      version: state.version,
      completed: state.completed,
      expiresAt: state.expiresAt
    });
    return sealRoundToken(state);
  };

  if (action === 'hint') {
    if (state.hintsRevealed < state.hints.length) {
      state.hintsRevealed += 1;
    }
    const nextToken = commitState(false);
    return {
      status: 200,
      data: {
        roundId: state.roundId,
        roundToken: nextToken,
        revealedHints: state.hints.slice(0, state.hintsRevealed),
        hintsRevealed: state.hintsRevealed,
        totalHints: state.hints.length
      }
    };
  }

  if (action === 'enable_choices') {
    state.multipleChoiceUsed = true;
    const allOpts = [state.answer, ...(state.distractors || []).slice(0, 3)];
    // Deterministic Fisher-Yates shuffle seeded by roundId
    for (let i = allOpts.length - 1; i > 0; i--) {
      const j = (state.roundId.charCodeAt(i % state.roundId.length) + i) % (i + 1);
      [allOpts[i], allOpts[j]] = [allOpts[j], allOpts[i]];
    }
    const nextToken = commitState(false);
    return {
      status: 200,
      data: {
        roundId: state.roundId,
        roundToken: nextToken,
        options: allOpts,
        multipleChoiceUsed: true
      }
    };
  }

  if (action === 'reveal') {
    const nextToken = commitState(true);
    return {
      status: 200,
      data: {
        roundId: state.roundId,
        roundToken: nextToken,
        correct: false,
        revealed: true,
        scoreAwarded: 0,
        scoringIntegrity: 'casual_stateless_replayable',
        answerSummary: state.answerSummary
      }
    };
  }

  if (action === 'guess') {
    if (typeof guess !== 'string' || !guess.trim()) {
      return { status: 400, error: 'Please enter a guess.' };
    }
    if (guess.length > 120) {
      return { status: 400, error: 'Guess is too long (maximum 120 characters).' };
    }
    if (state.attemptsUsed >= state.maxAttempts) {
      const nextToken = commitState(true);
      return {
        status: 200,
        data: {
          roundId: state.roundId,
          roundToken: nextToken,
          correct: false,
          outOfAttempts: true,
          scoreAwarded: 0,
          message: 'Maximum attempts reached for this round.',
          answerSummary: state.answerSummary
        }
      };
    }

    state.attemptsUsed += 1;
    const evalRes = evaluateChallengeGuess(guess, state.answer, state.aliases);

    if (evalRes.match) {
      const scoreAwarded = computeRoundScore({
        mode: state.mode,
        hintsRevealed: state.hintsRevealed,
        attemptsUsed: state.attemptsUsed,
        multipleChoiceUsed: state.multipleChoiceUsed,
        correct: true
      });
      const nextToken = commitState(true);
      return {
        status: 200,
        data: {
          roundId: state.roundId,
          roundToken: nextToken,
          correct: true,
          matchType: evalRes.matchType,
          attemptsUsed: state.attemptsUsed,
          scoreAwarded,
          scoringIntegrity: 'casual_stateless_replayable',
          answerSummary: state.answerSummary
        }
      };
    }

    const outOfAttempts = state.attemptsUsed >= state.maxAttempts;
    const nextToken = commitState(outOfAttempts);
    return {
      status: 200,
      data: {
        roundId: state.roundId,
        roundToken: nextToken,
        correct: false,
        ambiguous: evalRes.ambiguous,
        attemptsUsed: state.attemptsUsed,
        outOfAttempts,
        scoreAwarded: 0,
        message: evalRes.message,
        answerSummary: outOfAttempts ? state.answerSummary : undefined
      }
    };
  }

  return { status: 400, error: 'Unsupported game action.' };
}
