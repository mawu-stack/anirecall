// components/AgentWorkspace.jsx
// Unified, accessible Agent Workspace showing real multi-agent execution, tool calls,
// reviewer decisions, revisions, stopping reasons, and human controls (Start, Cancel, Refine, Accept, Retry).
// Never fabricates live progress or exposes challenge answers before reveal.

import React, { useState } from 'react';
import {
  Activity,
  Play,
  Square,
  SlidersHorizontal,
  Check,
  RotateCcw,
  ChevronDown,
  ChevronRight,
  ShieldCheck,
  Clock,
  RefreshCw
} from 'lucide-react';

const EXECUTION_MODE_META = {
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
  cancelled: 'Cancelled by User',
  error: 'Execution Failed',
  completed: 'Completed'
};

const ROLE_STYLES = {
  interpreter: { label: 'Interpreter', color: '#38BDF8', bg: 'rgba(56, 189, 248, 0.12)' },
  planner: { label: 'Planner', color: '#38BDF8', bg: 'rgba(56, 189, 248, 0.12)' },
  researcher: { label: 'Researcher', color: '#A78BFA', bg: 'rgba(167, 139, 250, 0.14)' },
  curator: { label: 'Quiz Curator', color: '#A78BFA', bg: 'rgba(167, 139, 250, 0.14)' },
  catalog_tool: { label: 'Catalog Tool', color: '#34D399', bg: 'rgba(52, 211, 153, 0.12)' },
  reviewer: { label: 'Reviewer', color: '#FBBF24', bg: 'rgba(251, 191, 36, 0.14)' },
  verifier: { label: 'Evidence Verifier', color: '#FBBF24', bg: 'rgba(251, 191, 36, 0.14)' },
  orchestrator: { label: 'Orchestrator', color: '#94A3B8', bg: 'rgba(148, 163, 184, 0.12)' }
};

function formatDuration(ms) {
  if (typeof ms !== 'number' || Number.isNaN(ms)) return '0 ms';
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)} s`;
  return `${Math.round(ms)} ms`;
}

export default function AgentWorkspace({
  taskTitle = 'Agent Workspace',
  taskDescription = '',
  constraintsSummary = '',
  status = 'idle', // 'idle' | 'running' | 'completed' | 'unresolved' | 'cancelled' | 'failed'
  activeStageLabel = '',
  trace = null,
  accepted = false,
  onStart,
  onCancel,
  onEditConstraints,
  onAccept,
  onRetry,
  startLabel = 'Start Task',
  acceptLabel = 'Accept Results',
  defaultExpanded = false,
  testId = 'agent-workspace'
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  const modeMeta = EXECUTION_MODE_META[trace?.executionMode] || EXECUTION_MODE_META.fallback;
  const stopLabel = STOP_REASON_LABELS[trace?.stopReason] || (status === 'cancelled' ? 'Cancelled by User' : 'Completed');
  const events = Array.isArray(trace?.events) ? trace.events : [];
  const hasRevision = events.some(e => /revise/i.test(e.action || ''));
  const rounds = trace?.roundsCompleted ?? 0;
  const totalTools = trace?.totalToolCalls ?? 0;

  return (
    <section
      data-testid={testId}
      aria-label={taskTitle}
      style={{
        background: 'rgba(15, 20, 32, 0.86)',
        border: '1px solid var(--border-subtle)',
        borderRadius: '14px',
        padding: '0.95rem 1.15rem',
        marginBottom: '1.15rem'
      }}
    >
      {/* Header Row */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem', flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0, flex: '1 1 260px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <Activity size={15} color="var(--accent-cyan-light)" />
            <strong style={{ fontSize: '0.88rem', color: 'var(--text-primary)' }}>{taskTitle}</strong>
            {trace && (
              <span
                data-testid={`${testId}-mode-badge`}
                style={{
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  padding: '0.12rem 0.5rem',
                  borderRadius: '999px',
                  background: modeMeta.bg,
                  border: `1px solid ${modeMeta.border}`,
                  color: modeMeta.color
                }}
              >
                {modeMeta.label}
              </span>
            )}
            <span
              data-testid={`${testId}-status`}
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '0.68rem',
                textTransform: 'uppercase',
                color: status === 'running'
                  ? 'var(--accent-signal-light)'
                  : status === 'failed' || status === 'cancelled'
                  ? 'var(--warning-text)'
                  : accepted
                  ? 'var(--success-text)'
                  : 'var(--text-secondary)'
              }}
            >
              {status === 'running' ? (activeStageLabel || 'Running...') : accepted ? 'Accepted' : status}
            </span>
          </div>
          {taskDescription && (
            <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
              {taskDescription}
            </p>
          )}
          {constraintsSummary && (
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.2rem', fontFamily: 'var(--font-mono)' }}>
              Constraints: {constraintsSummary}
            </div>
          )}
        </div>

        {/* Human Controls */}
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
          {status !== 'running' && onStart && (
            <button
              type="button"
              data-testid={`${testId}-start-btn`}
              onClick={onStart}
              className="btn btn-primary"
              style={{ fontSize: '0.76rem', padding: '0.32rem 0.72rem' }}
            >
              <Play size={12} /> {startLabel}
            </button>
          )}
          {status === 'running' && onCancel && (
            <button
              type="button"
              data-testid={`${testId}-cancel-btn`}
              onClick={onCancel}
              className="btn btn-danger"
              style={{ fontSize: '0.76rem', padding: '0.32rem 0.72rem' }}
            >
              <Square size={11} /> Cancel
            </button>
          )}
          {status !== 'running' && onEditConstraints && (
            <button
              type="button"
              data-testid={`${testId}-refine-btn`}
              onClick={onEditConstraints}
              className="btn btn-secondary"
              style={{ fontSize: '0.75rem', padding: '0.3rem 0.65rem' }}
            >
              <SlidersHorizontal size={12} /> Edit Constraints
            </button>
          )}
          {(status === 'completed' || status === 'unresolved') && !accepted && onAccept && (
            <button
              type="button"
              data-testid={`${testId}-accept-btn`}
              onClick={onAccept}
              className="btn btn-secondary"
              style={{ fontSize: '0.75rem', padding: '0.3rem 0.65rem', borderColor: 'var(--success-border)', color: 'var(--success-text)' }}
            >
              <Check size={12} /> {acceptLabel}
            </button>
          )}
          {(status === 'failed' || status === 'cancelled' || status === 'unresolved') && onRetry && (
            <button
              type="button"
              data-testid={`${testId}-retry-btn`}
              onClick={onRetry}
              className="btn btn-ghost"
              style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem' }}
            >
              <RotateCcw size={12} /> Retry
            </button>
          )}
        </div>
      </div>

      {/* Honest Running Banner (no simulated step progress) */}
      {status === 'running' && (
        <div
          data-testid={`${testId}-running-banner`}
          style={{
            marginTop: '0.7rem',
            padding: '0.55rem 0.75rem',
            borderRadius: '8px',
            background: 'rgba(255, 90, 31, 0.08)',
            border: '1px solid rgba(255, 90, 31, 0.28)',
            fontSize: '0.77rem',
            color: 'var(--text-secondary)'
          }}
        >
          Agents are executing on the server ({activeStageLabel || 'planning, retrieving, and reviewing'}). Real trace events will appear when the run completes or is cancelled.
        </div>
      )}

      {/* Trace Summary & Expandable Step Log */}
      {trace && status !== 'running' && (
        <div style={{ marginTop: '0.7rem', paddingTop: '0.65rem', borderTop: '1px solid rgba(245, 241, 234, 0.08)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', alignItems: 'center', fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
              <span><strong style={{ color: 'var(--text-primary)' }}>Rounds:</strong> {rounds}</span>
              <span><strong style={{ color: 'var(--text-primary)' }}>Tool Calls:</strong> {totalTools}</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.22rem' }}>
                <Clock size={12} /> {formatDuration(trace.durationMs)}
              </span>
              {hasRevision && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.2rem', color: 'var(--accent-violet-light)', fontWeight: 600 }}>
                  <RefreshCw size={11} /> Revised after review
                </span>
              )}
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.22rem', color: 'var(--accent-cyan-light)' }}>
                <ShieldCheck size={12} /> {stopLabel}
              </span>
            </div>

            {events.length > 0 && (
              <button
                type="button"
                data-testid={`${testId}-toggle-trace`}
                aria-expanded={expanded}
                onClick={() => setExpanded(e => !e)}
                className="btn btn-ghost"
                style={{ fontSize: '0.73rem', padding: '0.2rem 0.5rem' }}
              >
                {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                {expanded ? 'Hide Trace' : `Inspect Trace (${events.length} events)`}
              </button>
            )}
          </div>

          {expanded && events.length > 0 && (
            <ol
              data-testid={`${testId}-trace-list`}
              style={{
                listStyle: 'none',
                margin: '0.65rem 0 0',
                padding: 0,
                display: 'flex',
                flexDirection: 'column',
                gap: '0.45rem'
              }}
            >
              {events.map((ev, idx) => {
                const roleMeta = ROLE_STYLES[ev.role] || ROLE_STYLES.orchestrator;
                return (
                  <li
                    key={ev.eventId || idx}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: '0.6rem',
                      flexWrap: 'wrap',
                      padding: '0.45rem 0.65rem',
                      borderRadius: '8px',
                      background: 'rgba(9, 11, 17, 0.72)',
                      border: '1px solid rgba(245, 241, 234, 0.06)',
                      fontSize: '0.75rem'
                    }}
                  >
                    <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', marginBottom: '0.15rem' }}>
                        <span style={{ fontSize: '0.66rem', fontWeight: 700, padding: '0.08rem 0.42rem', borderRadius: '4px', background: roleMeta.bg, color: roleMeta.color }}>
                          {roleMeta.label}
                        </span>
                        <strong style={{ color: 'var(--text-primary)' }}>{ev.action}</strong>
                        {ev.toolName && (
                          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.66rem', color: 'var(--text-muted)' }}>
                            [{ev.toolName}]
                          </span>
                        )}
                      </div>
                      {ev.inputSummary && (
                        <div style={{ color: 'var(--text-muted)', fontSize: '0.71rem' }}>In: {ev.inputSummary}</div>
                      )}
                      {ev.outputSummary && (
                        <div style={{ color: 'var(--text-secondary)', fontSize: '0.73rem' }}>Out: {ev.outputSummary}</div>
                      )}
                      {Array.isArray(ev.evidenceRefs) && ev.evidenceRefs.length > 0 && (
                        <div style={{ color: 'var(--accent-cyan-light)', fontSize: '0.68rem', fontFamily: 'var(--font-mono)', marginTop: '0.12rem' }}>
                          Evidence: {ev.evidenceRefs.join(', ')}
                        </div>
                      )}
                    </div>
                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                      R{ev.round ?? 0} • {formatDuration(ev.durationMs)}
                    </div>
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
