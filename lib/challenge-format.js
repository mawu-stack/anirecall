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
  unavailable: 'Challenge preparation unavailable'
};

export function formatChallengePreparationSummary(prepSummary = {}) {
  const events = Array.isArray(prepSummary.events) ? prepSummary.events : [];
  const aiVerifierApproved = events.some(
    ev => ev.role === 'ai_verifier' && typeof ev.outcome === 'string' && ev.outcome.toLowerCase().includes('approved')
  );
  const aiVerifierCompleted = aiVerifierApproved || Boolean(prepSummary.aiVerified);

  let modeLabel = 'Verified Static Pool';
  if (prepSummary.executionMode === 'unavailable') {
    modeLabel = 'Unavailable';
  } else if (prepSummary.executionMode === 'ai_curated') {
    modeLabel = aiVerifierCompleted
      ? 'AI-curated • AI Evidence Verifier approved'
      : 'AI-curated • Deterministic checks passed';
  }

  const rawOutcome = prepSummary.verificationOutcome || '';
  const outcomeLabel = OUTCOME_LABELS[rawOutcome]
    || (rawOutcome ? rawOutcome.replace(/_/g, ' ') : 'Verified static catalog question');

  return {
    modeLabel,
    outcomeLabel,
    aiVerifierCompleted
  };
}
