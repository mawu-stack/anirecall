/**
 * Formats challenge preparation summary metadata into honest, user-friendly labels
 * based on the actual events that executed.
 */

const OUTCOME_LABELS = {
  approved: 'Approved by AI Evidence Verifier',
  revised_and_ai_verified: 'Revised and approved by AI Evidence Verifier',
  revised_and_det_checked: 'Revised and passed deterministic checks',
  discarded_fallback: 'Revision discarded; served verified static question',
  verifier_unavailable_fallback: 'AI verification unavailable; served verified static question',
  static_verified: 'Verified static catalog question',
  cached_verified: 'Loaded pre-verified question from cache',
  pool_exhausted: 'Pool completed (all distinct questions played)',
  insufficient_pool: 'Insufficient questions in selected pool',
  missing_game_token_secret: 'Challenge security secret not configured',
  unavailable: 'Challenge preparation unavailable'
};

export function formatChallengePreparationSummary(prepSummary = {}) {
  const events = Array.isArray(prepSummary.events) ? prepSummary.events : [];
  const aiVerifierApproved = events.some(
    ev => ev.role === 'ai_verifier' && typeof ev.outcome === 'string' && ev.outcome.toLowerCase().includes('approved')
  );
  const aiVerifierCompleted = aiVerifierApproved || Boolean(prepSummary.aiVerified);

  const rawOutcome = prepSummary.verificationOutcome || '';

  let modeLabel = 'Verified Static Pool';
  if (rawOutcome === 'pool_exhausted') {
    modeLabel = 'Pool Completed';
  } else if (prepSummary.executionMode === 'unavailable') {
    modeLabel = 'Unavailable';
  } else if (prepSummary.executionMode === 'ai_curated') {
    modeLabel = aiVerifierCompleted
      ? 'AI-curated • AI Evidence Verifier approved'
      : 'AI-curated • Deterministic checks passed';
  }

  const outcomeLabel = OUTCOME_LABELS[rawOutcome]
    || (rawOutcome ? rawOutcome.replace(/_/g, ' ') : 'Verified static catalog question');

  return {
    modeLabel,
    outcomeLabel,
    aiVerifierCompleted
  };
}
