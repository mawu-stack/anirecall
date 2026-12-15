// lib/challenge-agent.js
// Bounded Multi-Agent Challenge Session Preparation:
// Session Planner -> Quiz Curator -> Evidence Verifier (+ at most 1 Curator revision per rejected slot).
// Never exposes upcoming answers, aliases, character identities, or unrevealed hints in traces.

import { prepareChallengeRound, runDeterministicQuestionChecks } from './challenge-engine.js';
import {
  callGemini as defaultCallGemini,
  hasGeminiKey as defaultHasGeminiKey,
  getGeminiModel as defaultGetGeminiModel
} from './gemini-client.js';

const MAX_SESSION_PREP_ROUNDS = 5;
const DEFAULT_DEADLINE_MS = 14000;

function sanitizePrepText(text, maxLen = 180) {
  if (!text) return '';
  return String(text)
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED]')
    .replace(/https?:\/\/\S+/g, '[URL]')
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

export async function runChallengePreparationAgent({
  mode = 'guess_anime',
  difficulty = 'casual',
  roundType = 'text',
  spoilerOptIn = false,
  selectedAnime = [],
  includeRelated = false,
  excludeQuestionKeys = [],
  requestedRounds = 3,
  deadlineMs = DEFAULT_DEADLINE_MS,
  signal = null,
  deps = {}
} = {}) {
  const startedAt = Date.now();
  const hasGeminiKey = deps.hasGeminiKey || defaultHasGeminiKey;
  const callGemini = deps.callGemini || defaultCallGemini;
  const getGeminiModel = deps.getGeminiModel || defaultGetGeminiModel;
  const prepareRound = deps.prepareRound || prepareChallengeRound;
  const validateRound = deps.validateRound || runDeterministicQuestionChecks;

  const targetCount = Math.max(1, Math.min(MAX_SESSION_PREP_ROUNDS, Number(requestedRounds) || 1));
  const useAI = Boolean(hasGeminiKey());
  const events = [];
  let evtCounter = 1;
  let toolCalls = 0;

  const addEvent = (role, round, action, toolName, inputSummary, outputSummary, evidenceRefs = [], durationMs = 0) => {
    events.push({
      eventId: `c-evt-${evtCounter++}`,
      role,
      round,
      action,
      toolName,
      inputSummary: sanitizePrepText(inputSummary),
      outputSummary: sanitizePrepText(outputSummary),
      evidenceRefs: (evidenceRefs || []).map(r => sanitizePrepText(r, 60)),
      durationMs
    });
  };

  const isAborted = () => Boolean(signal?.aborted) || (Date.now() - startedAt > deadlineMs);

  const buildResult = ({ rounds = [], stopReason, sessionPlan, providerStatus = useAI ? 'ok' : 'missing_credentials' }) => ({
    sessionPlan,
    rounds,
    preparedCount: rounds.length,
    requestedCount: targetCount,
    isDemoMode: !useAI || providerStatus !== 'ok',
    providerStatus,
    collaborationTrace: {
      executionMode: useAI && providerStatus === 'ok' ? 'multi_agent_ai' : 'fallback',
      model: useAI ? getGeminiModel() : null,
      roundsCompleted: rounds.length,
      totalToolCalls: toolCalls,
      durationMs: Date.now() - startedAt,
      stopReason,
      events
    }
  });

  if (isAborted()) {
    addEvent('orchestrator', 0, 'stop', null, 'Aborted before start', 'Cancelled or deadline exceeded');
    return buildResult({
      rounds: [],
      stopReason: signal?.aborted ? 'cancelled' : 'deadline_exceeded',
      sessionPlan: { targetCount, mode, difficulty, roundType, spoilerOptIn }
    });
  }

  // 1. Session Planner
  let sessionPlan = {
    targetCount,
    mode,
    difficulty,
    roundType,
    spoilerOptIn: Boolean(spoilerOptIn),
    poolScope: Array.isArray(selectedAnime) && selectedAnime.length > 0 ? `selected (${selectedAnime.length})` : 'catalog'
  };

  if (useAI) {
    const pStart = Date.now();
    try {
      const rawPlan = await callGemini(
        `Plan a bounded anime quiz session. Mode=${mode}, difficulty=${difficulty}, roundType=${roundType}, requestedRounds=${targetCount}, poolSize=${selectedAnime.length || 'catalog'}. Return JSON {"modeOrder":["guess_anime"|"guess_character"],"note":"short safe note"}.`,
        { stage: 'sessionPlanner', signal }
      );
      const parsed = parseJsonSafely(rawPlan);
      if (parsed && Array.isArray(parsed.modeOrder) && parsed.modeOrder.length > 0) {
        sessionPlan.modeOrder = parsed.modeOrder.filter(m => m === 'guess_anime' || m === 'guess_character').slice(0, targetCount);
      }
      addEvent('planner', 0, 'plan_session', 'callGemini', `mode=${mode}, rounds=${targetCount}, pool=${sessionPlan.poolScope}`, `Planned ${targetCount} slot(s) (${difficulty})`, [], Date.now() - pStart);
    } catch (err) {
      if (signal?.aborted || err?.name === 'AbortError') {
        addEvent('orchestrator', 0, 'stop', null, 'Planner aborted', 'Cancelled by user');
        return buildResult({ rounds: [], stopReason: 'cancelled', sessionPlan, providerStatus: 'cancelled' });
      }
      addEvent('planner', 0, 'plan_session_fallback', 'deterministicPlanner', `mode=${mode}, rounds=${targetCount}`, 'Used deterministic session plan after provider fallback', [], Date.now() - pStart);
    }
  } else {
    addEvent('planner', 0, 'plan_session', 'deterministicPlanner', `mode=${mode}, rounds=${targetCount}, pool=${sessionPlan.poolScope}`, `Offline deterministic plan for ${targetCount} round(s)`, []);
  }

  // 2. Quiz Curator -> Evidence Verifier -> at most 1 Curator revision per slot
  const preparedRounds = [];
  const usedKeys = new Set((excludeQuestionKeys || []).map(String));
  let providerStatus = useAI ? 'ok' : 'missing_credentials';

  for (let slot = 1; slot <= targetCount; slot++) {
    if (isAborted()) {
      addEvent('orchestrator', slot, 'stop', null, `Prepared ${preparedRounds.length}/${targetCount}`, signal?.aborted ? 'Cancelled by user' : 'Deadline reached');
      return buildResult({
        rounds: preparedRounds,
        stopReason: signal?.aborted ? 'cancelled' : 'deadline_exceeded',
        sessionPlan,
        providerStatus
      });
    }

    const slotMode = sessionPlan.modeOrder?.[slot - 1] || mode;
    let slotAccepted = false;

    for (let attempt = 1; attempt <= 2; attempt++) {
      if (isAborted()) break;
      const cStart = Date.now();
      toolCalls += 1;
      const candidate = await prepareRound({
        mode: slotMode,
        difficulty,
        roundType,
        spoilerOptIn,
        selectedAnime,
        includeRelated,
        excludeQuestionKeys: Array.from(usedKeys),
        requestedRounds: 1
      });

      if (!candidate || candidate.unavailable || !candidate.challengePublic) {
        addEvent(
          'curator',
          slot,
          attempt === 1 ? 'curate_round' : 'revise_question',
          'prepareChallengeRound',
          `slot=${slot}, mode=${slotMode}, attempt=${attempt}`,
          `Unavailable: ${candidate?.limitationNote || 'pool exhausted'}`,
          [],
          Date.now() - cStart
        );
        break;
      }

      if (candidate.challengePublic.questionKey) {
        usedKeys.add(candidate.challengePublic.questionKey);
      }

      addEvent(
        'curator',
        slot,
        attempt === 1 ? 'curate_round' : 'revise_question',
        'prepareChallengeRound',
        `slot=${slot}, mode=${candidate.challengePublic.questionType || slotMode}, attempt=${attempt}`,
        `Curated candidate (${candidate.challengePublic.totalHints || 0} hints prepared)`,
        [`slot-${slot}`],
        Date.now() - cStart
      );

      // Evidence Verifier (deterministic anti-leakage + optional AI verifier without leaking answers)
      const vStart = Date.now();
      const detCheck = candidate.internalQuestionForTest
        ? validateRound(candidate.internalQuestionForTest, { spoilerOptIn })
        : { valid: true, issues: [] };

      let verifierDecision = detCheck.valid ? 'accept' : 'revise';
      let verifierReason = detCheck.valid
        ? 'Deterministic anti-leakage & spoiler checks passed.'
        : `Leakage/format issue: ${(detCheck.issues || []).join('; ')}`;

      if (verifierDecision === 'accept' && useAI && !isAborted()) {
        try {
          const hintCount = candidate.challengePublic.revealedHints?.length || 1;
          const safePrompt = `Verify quiz slot ${slot} quality (no answer needed): mode=${candidate.challengePublic.questionType}, totalHints=${candidate.challengePublic.totalHints}, initialHints=${hintCount}, spoilerOptIn=${Boolean(spoilerOptIn)}. Reply JSON {"decision":"accept"|"revise","reason":"concise safe summary"}.`;
          const rawVerify = await callGemini(safePrompt, { stage: 'evidenceVerifier', signal });
          const parsedV = parseJsonSafely(rawVerify);
          if (parsedV && (parsedV.decision === 'accept' || parsedV.decision === 'revise')) {
            verifierDecision = parsedV.decision;
            verifierReason = sanitizePrepText(parsedV.reason || verifierReason);
          }
        } catch (err) {
          if (signal?.aborted || err?.name === 'AbortError') {
            addEvent('orchestrator', slot, 'stop', null, 'Verifier cancelled', 'Cancelled by user');
            return buildResult({ rounds: preparedRounds, stopReason: 'cancelled', sessionPlan, providerStatus: 'cancelled' });
          }
          if (String(err?.message || '').includes('429')) providerStatus = 'rate_limited';
        }
      }

      addEvent(
        'verifier',
        slot,
        attempt === 1 ? 'verify_round' : 'verify_revision',
        useAI ? 'callGemini' : 'deterministicVerifier',
        `slot=${slot}, attempt=${attempt}`,
        `decision=${verifierDecision}; ${verifierReason}`,
        [`slot-${slot}`],
        Date.now() - vStart
      );

      if (verifierDecision === 'accept') {
        preparedRounds.push({
          challengePublic: candidate.challengePublic,
          roundToken: candidate.roundToken,
          limitationNote: candidate.limitationNote || null
        });
        slotAccepted = true;
        break;
      }
      // If attempt === 2 and still rejected, discard this slot honestly
    }

    if (!slotAccepted) {
      addEvent('orchestrator', slot, 'discard_unverified_slot', null, `slot=${slot}`, 'Discarded slot after failed verification/exhaustion');
    }
  }

  const finalStopReason = preparedRounds.length > 0 ? 'accepted' : 'insufficient_evidence';
  addEvent(
    'orchestrator',
    preparedRounds.length,
    'stop',
    null,
    `Requested ${targetCount} round(s)`,
    `Prepared ${preparedRounds.length}/${targetCount} verified round(s)`,
    []
  );

  return buildResult({
    rounds: preparedRounds,
    stopReason: finalStopReason,
    sessionPlan,
    providerStatus
  });
}
