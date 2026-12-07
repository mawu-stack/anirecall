// components/AgentActivity.jsx
// Accessible, collapsible panel displaying the post-completion multi-agent collaborationTrace.
// Uses readable labels, honest execution-mode badges, and mobile-friendly responsive layout.

import React, { useState } from 'react';
import { Activity, ChevronDown, ChevronRight, RefreshCw, ShieldCheck, Clock } from 'lucide-react';

const EXECUTION_MODE_LABELS = {
  multi_agent_ai: {
    label: 'Multi-Agent AI Collaboration',
    bg: 'rgba(6, 182, 212, 0.14)',
    border: 'rgba(6, 182, 212, 0.45)',
    color: 'var(--accent-cyan-light)'
  },
  direct_catalog_lookup: {
    label: 'Direct Catalog Lookup',
    bg: 'rgba(139, 92, 246, 0.14)',
    border: 'rgba(139, 92, 246, 0.45)',
    color: 'var(--accent-violet-light)'
  },
  curated_refinement: {
    label: 'Curated Clue Refinement',
    bg: 'rgba(139, 92, 246, 0.14)',
    border: 'rgba(139, 92, 246, 0.45)',
    color: 'var(--accent-violet-light)'
  },
  fallback: {
    label: 'Deterministic Fallback',
    bg: 'var(--warning-bg)',
    border: 'var(--warning-border)',
    color: 'var(--warning-text)'
  }
};

const STOP_REASON_LABELS = {
  accepted: 'Accepted by Reviewer',
  ask_user: 'Clarification Needed',
  insufficient_evidence: 'Insufficient Evidence',
  round_limit_reached: 'Max Revision Round Reached',
  tool_budget_exhausted: 'Search Budget Reached',
  deadline_exceeded: 'Time Budget Exceeded',
  rate_limited: 'Provider Rate Limited',
  missing_credentials: 'Offline Fallback (No API Key)',
  exact_title_lookup: 'Direct Title Match',
  refinement_curated: 'Curated Clue Update',
  completed: 'Completed'
};

const ROLE_LABELS = {
  interpreter: { label: 'Interpreter', color: '#38BDF8', bg: 'rgba(56, 189, 248, 0.12)' },
  researcher: { label: 'Researcher', color: '#A78BFA', bg: 'rgba(167, 139, 250, 0.14)' },
  catalog_tool: { label: 'Catalog Tool', color: '#34D399', bg: 'rgba(52, 211, 153, 0.12)' },
  reviewer: { label: 'Reviewer', color: '#FBBF24', bg: 'rgba(251, 191, 36, 0.14)' },
  orchestrator: { label: 'Orchestrator', color: '#94A3B8', bg: 'rgba(148, 163, 184, 0.12)' }
};

const ACTION_LABELS = {
  extract_clues: 'Extracted Memory Clues',
  propose_searches: 'Proposed Initial Searches',
  revise_search_strategy: 'Revised Search Strategy',
  catalog_search: 'Searched Anime Catalog',
  blocked_duplicate_search: 'Blocked Duplicate Search',
  catalog_search_error: 'Catalog Search Error',
  fetch_details: 'Fetched Record Details',
  score_candidates: 'Scored Grounded Evidence',
  review_evidence: 'Reviewed Initial Evidence',
  review_revision: 'Reviewed Revised Evidence',
  stop: 'Completed Execution'
};

const TOOL_LABELS = {
  extractCluesTool: 'Clue Extractor',
  generateCandidateTitles: 'Title Proposer',
  generateRevisedSearchQueries: 'Revision Query Planner',
  searchAnime: 'Catalog Search',
  getAnimeDetails: 'Record Details',
  evaluateCandidateAgainstClues: 'Evidence Scorer',
  callGemini: 'Gemini Reviewer',
  deterministicReviewSafeguard: 'Deterministic Safeguard'
};

function formatDuration(ms) {
  if (typeof ms !== 'number' || Number.isNaN(ms)) return '0 ms';
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)} s`;
  return `${Math.round(ms)} ms`;
}

export default function AgentActivity({ trace, hasActiveSearch, isLoading }) {
  const [isExpanded, setIsExpanded] = useState(false);

  if (isLoading || !hasActiveSearch) {
    return null;
  }

  // Honest empty-trace handling without fabricating events
  if (!trace || !Array.isArray(trace.events)) {
    return (
      <section
        aria-label="Agent Activity"
        data-testid="agent-activity-absent"
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-md)',
          padding: '0.75rem 1rem',
          marginBottom: '1.25rem',
          fontSize: '0.82rem',
          color: 'var(--text-muted)'
        }}
      >
        Agent activity trace is unavailable for this response.
      </section>
    );
  }

  const modeMeta = EXECUTION_MODE_LABELS[trace.executionMode] || EXECUTION_MODE_LABELS.fallback;
  const stopLabel = STOP_REASON_LABELS[trace.stopReason] || 'Completed';
  const rounds = trace.roundsCompleted ?? 0;
  const hasInitialReview = trace.events.some(e => e.action === 'review_evidence');
  const hasRevision = trace.events.some(e => e.action === 'revise_search_strategy');
  const hasSecondReview = trace.events.some(e => e.action === 'review_revision');
  const hasRevisionSequence = hasInitialReview && hasRevision && hasSecondReview;

  return (
    <section
      aria-label="Agent Activity"
      data-testid="agent-activity-panel"
      style={{
        background: 'var(--bg-card)',
        border: '1px solid var(--border-subtle)',
        borderRadius: 'var(--radius-lg)',
        marginBottom: '1.25rem',
        overflow: 'hidden'
      }}
    >
      <button
        type="button"
        aria-expanded={isExpanded}
        aria-controls="agent-activity-details"
        data-testid="agent-activity-toggle"
        onClick={() => setIsExpanded(prev => !prev)}
        style={{
          width: '100%',
          background: 'transparent',
          border: 'none',
          color: 'var(--text-primary)',
          padding: '0.9rem 1.1rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          flexWrap: 'wrap',
          cursor: 'pointer',
          textAlign: 'left'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', minWidth: 0 }}>
          {isExpanded ? <ChevronDown size={18} color="var(--accent-cyan)" /> : <ChevronRight size={18} color="var(--accent-cyan)" />}
          <Activity size={17} color="var(--accent-violet-light)" />
          <span style={{ fontWeight: 700, fontSize: '0.94rem' }}>Agent Activity</span>

          <span
            data-testid="agent-activity-mode"
            style={{
              fontSize: '0.74rem',
              fontWeight: 600,
              padding: '0.18rem 0.55rem',
              borderRadius: 'var(--radius-full)',
              background: modeMeta.bg,
              border: `1px solid ${modeMeta.border}`,
              color: modeMeta.color
            }}
          >
            {modeMeta.label}
          </span>

          {hasRevisionSequence && (
            <span
              data-testid="agent-activity-revision-badge"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
                fontSize: '0.73rem',
                fontWeight: 600,
                padding: '0.18rem 0.55rem',
                borderRadius: 'var(--radius-full)',
                background: 'rgba(139, 92, 246, 0.16)',
                border: '1px solid rgba(139, 92, 246, 0.4)',
                color: 'var(--accent-violet-light)'
              }}
            >
              <RefreshCw size={12} />
              Reviewed → Revised → Re-reviewed
            </span>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            flexWrap: 'wrap',
            fontSize: '0.78rem',
            color: 'var(--text-secondary)'
          }}
        >
          <span>{rounds} {rounds === 1 ? 'round' : 'rounds'}</span>
          <span>•</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
            <Clock size={13} />
            {formatDuration(trace.totalDurationMs)}
          </span>
          <span>•</span>
          <span data-testid="agent-activity-stop-reason" style={{ color: 'var(--text-primary)', fontWeight: 500 }}>
            {stopLabel}
          </span>
        </div>
      </button>

      {isExpanded && (
        <div
          id="agent-activity-details"
          data-testid="agent-activity-events"
          style={{
            borderTop: '1px solid var(--border-subtle)',
            padding: '0.9rem 1.1rem 1.1rem',
            background: 'rgba(11, 15, 25, 0.45)'
          }}
        >
          <p
            style={{
              margin: '0 0 0.85rem',
              fontSize: '0.76rem',
              color: 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem'
            }}
          >
            <ShieldCheck size={14} color="var(--accent-cyan)" />
            Activity trace recorded after request completion (not live-streamed).
          </p>

          {trace.events.length === 0 ? (
            <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              No collaboration events were recorded for this search.
            </p>
          ) : (
            <ol
              style={{
                listStyle: 'none',
                margin: 0,
                padding: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: '0.6rem'
              }}
            >
              {trace.events.map((evt, idx) => {
                const roleMeta = ROLE_LABELS[evt.role] || ROLE_LABELS.orchestrator;
                const actionLabel = ACTION_LABELS[evt.action] || 'Agent Step';
                const toolLabel = evt.toolName ? (TOOL_LABELS[evt.toolName] || 'Catalog Tool') : null;
                const roundLabel = evt.round === 0 ? 'Setup' : (evt.round === 2 ? 'Round 2 (Revision)' : `Round ${evt.round}`);
                const isRevisionStep = evt.action === 'revise_search_strategy' || evt.action === 'review_revision' || (evt.action === 'review_evidence' && evt.outputSummary?.includes('decision=revise'));

                return (
                  <li
                    key={evt.eventId || `trace-evt-${idx}`}
                    style={{
                      background: 'var(--bg-card)',
                      border: isRevisionStep ? '1px solid rgba(139, 92, 246, 0.5)' : '1px solid var(--border-subtle)',
                      borderLeft: isRevisionStep ? '3px solid var(--accent-violet)' : '3px solid var(--border-subtle)',
                      borderRadius: 'var(--radius-md)',
                      padding: '0.7rem 0.85rem',
                      fontSize: '0.81rem'
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '0.45rem',
                        marginBottom: '0.35rem'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                        <span
                          style={{
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            padding: '0.12rem 0.5rem',
                            borderRadius: 'var(--radius-full)',
                            background: roleMeta.bg,
                            color: roleMeta.color
                          }}
                        >
                          {roleMeta.label}
                        </span>
                        <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                          {actionLabel}
                        </span>
                        {toolLabel && (
                          <span
                            style={{
                              fontSize: '0.72rem',
                              color: 'var(--text-secondary)',
                              background: 'var(--bg-elevated)',
                              padding: '0.1rem 0.45rem',
                              borderRadius: 'var(--radius-sm)'
                            }}
                          >
                            {toolLabel}
                          </span>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                        <span>{roundLabel}</span>
                        <span>•</span>
                        <span>{formatDuration(evt.durationMs)}</span>
                      </div>
                    </div>

                    {evt.inputSummary && (
                      <p style={{ margin: '0.15rem 0', color: 'var(--text-secondary)', wordBreak: 'break-word' }}>
                        <strong style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Input:</strong> {evt.inputSummary}
                      </p>
                    )}

                    {evt.outputSummary && (
                      <p style={{ margin: '0.15rem 0', color: 'var(--text-primary)', wordBreak: 'break-word' }}>
                        <strong style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Outcome:</strong> {evt.outputSummary}
                      </p>
                    )}

                    {Array.isArray(evt.evidenceRefs) && evt.evidenceRefs.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.4rem' }}>
                        {evt.evidenceRefs.map((ref, refIdx) => (
                          <span
                            key={`${evt.eventId}-ref-${refIdx}`}
                            style={{
                              fontSize: '0.71rem',
                              padding: '0.1rem 0.45rem',
                              borderRadius: 'var(--radius-sm)',
                              background: 'rgba(15, 23, 42, 0.85)',
                              border: '1px solid var(--border-subtle)',
                              color: 'var(--accent-cyan-light)'
                            }}
                          >
                            {ref}
                          </span>
                        ))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}
