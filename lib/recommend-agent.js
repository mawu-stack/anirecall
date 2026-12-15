// lib/recommend-agent.js
// Bounded Multi-Agent Recommendation Workflow:
// Preference Planner -> Recommendation Researcher -> Recommendation Reviewer (+ at most 1 revision).
// Grounds every explanation strictly in retrieved catalog metadata; never invents availability or percentages.

import { searchAnime as defaultSearchAnime } from './anime-catalog.js';
import {
  callGemini as defaultCallGemini,
  hasGeminiKey as defaultHasGeminiKey,
  getGeminiModel as defaultGetGeminiModel
} from './gemini-client.js';
import { VERIFIED_ANIME_FIXTURES } from './fixture-catalog.js';
import { normalizeAnswerText } from './game-security.js';

const MAX_TOOL_CALLS = 6;
const DEFAULT_DEADLINE_MS = 14000;

function sanitizeText(text, maxLen = 180) {
  if (!text) return '';
  return String(text)
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function parseJsonSafely(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

export async function runRecommendationAgent({
  likedTitles = [],
  dislikedTitles = [],
  preferredGenres = [],
  format = '',
  era = '',
  excludeUids = [],
  maxResults = 5,
  deadlineMs = DEFAULT_DEADLINE_MS,
  signal = null,
  deps = {}
} = {}) {
  const startedAt = Date.now();
  const hasGeminiKey = deps.hasGeminiKey || defaultHasGeminiKey;
  const callGemini = deps.callGemini || defaultCallGemini;
  const getGeminiModel = deps.getGeminiModel || defaultGetGeminiModel;
  const searchAnime = deps.searchAnime || defaultSearchAnime;

  const useAI = Boolean(hasGeminiKey());
  const events = [];
  let evtCounter = 1;
  let toolCalls = 0;
  const seenQueries = new Set();

  const likedList = (Array.isArray(likedTitles) ? likedTitles : []).map(t => String(t).trim()).filter(Boolean).slice(0, 8);
  const dislikedNorm = new Set((Array.isArray(dislikedTitles) ? dislikedTitles : []).map(normalizeAnswerText).filter(Boolean));
  const likedNorm = new Set(likedList.map(normalizeAnswerText).filter(Boolean));
  const excludedUidSet = new Set((Array.isArray(excludeUids) ? excludeUids : []).map(String));
  const genreList = (Array.isArray(preferredGenres) ? preferredGenres : []).map(g => String(g).trim()).filter(Boolean).slice(0, 5);
  const targetFormat = String(format || '').trim().toUpperCase();
  const targetMax = Math.max(1, Math.min(8, Number(maxResults) || 5));

  const addEvent = (role, round, action, toolName, inputSummary, outputSummary, evidenceRefs = [], durationMs = 0) => {
    events.push({
      eventId: `r-evt-${evtCounter++}`,
      role,
      round,
      action,
      toolName,
      inputSummary: sanitizeText(inputSummary),
      outputSummary: sanitizeText(outputSummary),
      evidenceRefs: (evidenceRefs || []).map(r => sanitizeText(r, 60)),
      durationMs
    });
  };

  const isAborted = () => Boolean(signal?.aborted) || (Date.now() - startedAt > deadlineMs);

  const buildResult = ({ recommendations = [], criteria = {}, stopReason, roundsCompleted = 1, providerStatus = useAI ? 'ok' : 'missing_credentials' }) => ({
    criteria,
    recommendations,
    isDemoMode: !useAI || providerStatus !== 'ok',
    providerStatus,
    collaborationTrace: {
      executionMode: useAI && providerStatus === 'ok' ? 'multi_agent_ai' : 'fallback',
      model: useAI ? getGeminiModel() : null,
      roundsCompleted,
      totalToolCalls: toolCalls,
      durationMs: Date.now() - startedAt,
      stopReason,
      events
    }
  });

  if (isAborted()) {
    addEvent('orchestrator', 0, 'stop', null, 'Aborted before start', 'Cancelled or deadline exceeded');
    return buildResult({ recommendations: [], stopReason: signal?.aborted ? 'cancelled' : 'deadline_exceeded', roundsCompleted: 0 });
  }

  // 1. Preference Planner
  let criteria = {
    likedTitles: likedList,
    dislikedTitles: Array.from(dislikedNorm),
    genres: genreList,
    format: targetFormat,
    era: String(era || '').trim(),
    searchQueries: genreList.length > 0 ? genreList.slice(0, 2) : (likedList.length > 0 ? likedList.slice(0, 2) : ['Steins;Gate', 'Cowboy Bebop'])
  };

  if (useAI) {
    const pStart = Date.now();
    try {
      const prompt = `Plan catalog search queries for anime recommendations. Liked=${JSON.stringify(likedList)}, Disliked=${JSON.stringify(dislikedTitles)}, Genres=${JSON.stringify(genreList)}, Format=${targetFormat || 'any'}, Era=${criteria.era || 'any'}. Return JSON {"genres":["..."],"searchQueries":["query1","query2"]}.`;
      const raw = await callGemini(prompt, { stage: 'preferencePlanner', signal });
      const parsed = parseJsonSafely(raw);
      if (parsed) {
        if (Array.isArray(parsed.genres) && parsed.genres.length > 0 && genreList.length === 0) {
          criteria.genres = parsed.genres.map(String).slice(0, 4);
        }
        if (Array.isArray(parsed.searchQueries) && parsed.searchQueries.length > 0) {
          criteria.searchQueries = parsed.searchQueries.map(String).slice(0, 3);
        }
      }
      addEvent('planner', 1, 'plan_preferences', 'callGemini', `liked=${likedList.length}, genres=${genreList.join(',') || 'auto'}`, `Planned queries: ${criteria.searchQueries.join(', ')}`, [], Date.now() - pStart);
    } catch (err) {
      if (signal?.aborted || err?.name === 'AbortError') {
        addEvent('orchestrator', 1, 'stop', null, 'Planner cancelled', 'Cancelled by user');
        return buildResult({ recommendations: [], criteria, stopReason: 'cancelled', roundsCompleted: 0, providerStatus: 'cancelled' });
      }
      addEvent('planner', 1, 'plan_preferences_fallback', 'deterministicPlanner', `liked=${likedList.length}`, 'Used deterministic preference criteria', [], Date.now() - pStart);
    }
  } else {
    addEvent('planner', 1, 'plan_preferences', 'deterministicPlanner', `liked=${likedList.length}, genres=${genreList.join(',') || 'any'}`, `Offline criteria: ${criteria.searchQueries.join(', ')}`, []);
  }

  // Helper: execute bounded, deduplicated catalog search
  const candidateMap = new Map();
  const runSearchQueries = async (queries, roundNum) => {
    for (const q of queries) {
      if (isAborted() || toolCalls >= MAX_TOOL_CALLS) break;
      const key = String(q || '').trim().toLowerCase();
      if (!key || seenQueries.has(key)) {
        if (key) addEvent('catalog_tool', roundNum, 'blocked_duplicate_search', 'searchAnime', `query="${q}"`, 'Skipped duplicate query');
        continue;
      }
      seenQueries.add(key);
      toolCalls += 1;
      const tStart = Date.now();
      try {
        const res = await searchAnime(q);
        const list = Array.isArray(res) ? res : [];
        let added = 0;
        for (const item of list) {
          const uid = item.uid || `mal:${item.id}`;
          const normT = normalizeAnswerText(item.title);
          if (excludedUidSet.has(uid) || dislikedNorm.has(normT) || likedNorm.has(normT)) continue;
          if (targetFormat && String(item.format || '').toUpperCase() !== targetFormat) continue;
          if (!candidateMap.has(uid) || !candidateMap.get(uid)._retrievedByAgent) {
            candidateMap.set(uid, { ...item, _retrievedByAgent: true });
            added += 1;
          }
        }
        addEvent('catalog_tool', roundNum, 'catalog_search', 'searchAnime', `query="${q}"`, `Retrieved ${list.length} record(s), kept ${added} eligible`, list.slice(0, 3).map(x => x.uid || x.title), Date.now() - tStart);
      } catch (err) {
        addEvent('catalog_tool', roundNum, 'catalog_search_error', 'searchAnime', `query="${q}"`, err.message || 'Search failed', [], Date.now() - tStart);
      }
    }
  };

  // Helper: score and ground candidates
  const scorePool = () => {
    const desiredGenres = new Set(criteria.genres.map(g => g.toLowerCase()));
    const ranked = Array.from(candidateMap.values()).map(item => {
      const itemGenres = (item.genres || []).filter(Boolean);
      const matchedGenres = itemGenres.filter(g => desiredGenres.has(g.toLowerCase()));
      const score = matchedGenres.length * 10 + (item._retrievedByAgent ? 4 : 0) + (item.year ? 2 : 0) + (item.synopsis ? 2 : 0);
      const reasons = [];
      if (matchedGenres.length > 0) reasons.push(`Matches ${matchedGenres.join(', ')}`);
      if (item.studio) reasons.push(`Studio: ${item.studio}`);
      if (item.year) reasons.push(`Released ${item.year}`);
      return {
        ...item,
        uid: item.uid || `mal:${item.id}`,
        _score: score,
        reason: reasons.join(' • ') || 'Verified catalog match'
      };
    });
    ranked.sort((a, b) => b._score - a._score);
    return ranked.slice(0, targetMax);
  };

  // Round 1 Research
  await runSearchQueries(criteria.searchQueries, 1);
  if (candidateMap.size < targetMax && !isAborted()) {
    // Supplement with verified fixture catalog entries matching constraints
    for (const f of VERIFIED_ANIME_FIXTURES) {
      const uid = f.uid || `mal:${f.id}`;
      const normT = normalizeAnswerText(f.title);
      if (excludedUidSet.has(uid) || dislikedNorm.has(normT) || likedNorm.has(normT)) continue;
      if (targetFormat && String(f.format || '').toUpperCase() !== targetFormat) continue;
      if (!candidateMap.has(uid)) candidateMap.set(uid, f);
    }
  }

  let topPicks = scorePool();
  addEvent('researcher', 1, 'score_recommendations', 'groundingScorer', `Evaluated ${candidateMap.size} candidate(s)`, `Selected ${topPicks.length} grounded pick(s)`, topPicks.map(p => p.uid));

  let providerStatus = useAI ? 'ok' : 'missing_credentials';
  let roundsCompleted = 1;
  let stopReason = topPicks.length > 0 ? 'accepted' : 'insufficient_evidence';

  // 2. Recommendation Reviewer (+ at most 1 revision)
  if (useAI && topPicks.length > 0 && !isAborted()) {
    const rStart = Date.now();
    try {
      const summaryForReview = topPicks.map(p => ({ uid: p.uid, title: p.title, genres: p.genres || [], format: p.format, year: p.year }));
      const reviewPrompt = `Review anime recommendations against criteria=${JSON.stringify({ genres: criteria.genres, format: targetFormat, disliked: criteria.dislikedTitles })}. Candidates=${JSON.stringify(summaryForReview)}. Return JSON {"decision":"accept"|"revise","rejectedUids":["..."],"revisedQueries":["..."],"feedback":"short grounded note"}.`;
      const rawRev = await callGemini(reviewPrompt, { stage: 'recommendationReviewer', signal });
      const parsedRev = parseJsonSafely(rawRev);

      const decision = parsedRev?.decision === 'revise' ? 'revise' : 'accept';
      addEvent('reviewer', 1, 'review_recommendations', 'callGemini', `Reviewed ${topPicks.length} pick(s)`, `decision=${decision}; ${parsedRev?.feedback || 'Checked fit and diversity'}`, topPicks.map(p => p.uid), Date.now() - rStart);

      if (decision === 'revise' && !isAborted()) {
        roundsCompleted = 2;
        const rejSet = new Set((parsedRev?.rejectedUids || []).map(String));
        for (const rUid of rejSet) {
          candidateMap.delete(rUid);
          excludedUidSet.add(rUid);
        }
        const revQueries = Array.isArray(parsedRev?.revisedQueries) && parsedRev.revisedQueries.length > 0
          ? parsedRev.revisedQueries.slice(0, 2)
          : ['Mob Psycho 100', 'Vinland Saga'];
        addEvent('researcher', 2, 'revise_recommendations', 'revisionPlanner', `Rejected ${rejSet.size} pick(s)`, `Running revision queries: ${revQueries.join(', ')}`, []);
        await runSearchQueries(revQueries, 2);
        topPicks = scorePool();
        addEvent('reviewer', 2, 'review_revision', 'deterministicVerifier', `Re-evaluated ${topPicks.length} pick(s)`, `Finalized ${topPicks.length} verified recommendation(s)`, topPicks.map(p => p.uid));
        stopReason = topPicks.length > 0 ? 'accepted' : 'round_limit_reached';
      } else {
        stopReason = 'accepted';
      }
    } catch (err) {
      if (signal?.aborted || err?.name === 'AbortError') {
        addEvent('orchestrator', 1, 'stop', null, 'Reviewer cancelled', 'Cancelled by user');
        return buildResult({ recommendations: topPicks, criteria, stopReason: 'cancelled', roundsCompleted, providerStatus: 'cancelled' });
      }
      if (String(err?.message || '').includes('429')) providerStatus = 'rate_limited';
      addEvent('reviewer', 1, 'review_fallback', 'deterministicVerifier', 'Provider error during review', 'Verified picks deterministically without invented claims', topPicks.map(p => p.uid), Date.now() - rStart);
      stopReason = topPicks.length > 0 ? 'accepted' : 'insufficient_evidence';
    }
  } else {
    addEvent('reviewer', 1, 'review_recommendations', 'deterministicVerifier', `Checked ${topPicks.length} pick(s)`, `Verified ${topPicks.length} catalog-grounded match(es)`, topPicks.map(p => p.uid));
  }

  addEvent('orchestrator', roundsCompleted, 'stop', null, `Completed ${roundsCompleted} round(s), ${toolCalls} search(es)`, `Stopped (${stopReason}) with ${topPicks.length} recommendation(s)`, topPicks.map(p => p.uid));

  return buildResult({
    recommendations: topPicks,
    criteria,
    stopReason,
    roundsCompleted,
    providerStatus
  });
}
