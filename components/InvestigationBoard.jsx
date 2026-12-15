// components/InvestigationBoard.jsx
// Interactive Investigation Case Board, "How I found this" agent trace panel,
// Sealed Identity Reveal (Confirm / Reject / Add a clue), and honest source labels.

import React, { useState, useEffect } from 'react';
import dynamic from 'next/dynamic';
import {
  Check,
  X,
  Plus,
  Eye,
  ShieldAlert,
  Sparkles,
  ChevronDown,
  ChevronRight,
  Database,
  AlertCircle
} from 'lucide-react';
import { LOCAL_POSTER_FALLBACK, handleImageFallback } from '../lib/image-fallback';

const AgentLoop3D = dynamic(() => import('./AgentLoop3D'), { ssr: false });

function computeConfidencePct(cand, maxScore) {
  if (!cand) return 0;
  const raw = Number(cand.score) || 0;
  const denom = Math.max(25, maxScore || 25);
  return Math.max(12, Math.min(98, Math.round((raw / denom) * 100)));
}

export default function InvestigationBoard({
  isLoading = false,
  clues = [],
  candidates = [],
  rejectedCandidates = [],
  trace = [],
  confidenceLabel = '',
  providerStatus = '',
  isDemoMode = false,
  usedSources = [],
  reducedMotion = false,
  onConfirmTop,
  onRejectTop,
  onAddClueWithFeedback
}) {
  const [identityRevealed, setIdentityRevealed] = useState(false);
  const [identityConfirmed, setIdentityConfirmed] = useState(false);
  const [addingClue, setAddingClue] = useState(false);
  const [newClueText, setNewClueText] = useState('');
  const [traceExpanded, setTraceExpanded] = useState(true);

  const topCandidate = candidates[0] || null;
  const topUid = topCandidate ? (topCandidate.uid || `${topCandidate.source || 'anilist'}:${topCandidate.id}`) : '';

  useEffect(() => {
    setIdentityRevealed(false);
    setIdentityConfirmed(false);
    setAddingClue(false);
    setNewClueText('');
  }, [topUid]);

  const maxScore = candidates.reduce((m, c) => Math.max(m, Number(c?.score) || 0), 25);

  const hasFixture = isDemoMode || providerStatus === 'missing_credentials' || providerStatus === 'fallback_fixture' || usedSources.includes('fixture');
  const hasJikan = usedSources.includes('jikan') || candidates.some(c => c?.source === 'mal' || String(c?.uid || '').startsWith('mal:'));
  const traceList = Array.isArray(trace) ? trace : [];
  const reviewerFeedbackSteps = traceList.filter(t => t.agent === 'Reviewer' || t.role === 'reviewer');
  const interpCount = traceList.filter(t => t.agent === 'Interpreter' || t.role === 'interpreter').length;
  const searchToolSteps = traceList.filter(t => t.role === 'catalog_tool');
  const fallbackCount = searchToolSteps.filter(t => t.status === 'fallback').length;
  const rejectionCount = reviewerFeedbackSteps.filter(t => /decision=revise|decision=insufficient_evidence/i.test(t.summary || '')).length;
  const revisionRounds = new Set(traceList.filter(t => (t.round || 0) > 1).map(t => t.round)).size;
  const resultSummaryLabel = confidenceLabel === 'low confidence' ? 'low confidence' : (candidates.length > 0 ? 'ok' : 'no match');
  const lastStep = traceList.length > 0 ? traceList[traceList.length - 1] : null;
  const activeAgentName = isLoading
    ? 'Searcher'
    : (lastStep?.agent === 'Reviewer' || reviewerFeedbackSteps.length > 0 ? 'Reviewer' : (lastStep?.agent || 'Interpreter'));
  const hasHandoff = Array.isArray(trace) && trace.some(t => t.agent === 'Searcher') && (isLoading || trace.some(t => t.agent === 'Reviewer'));

  const AGENT_ORBS = [
    { id: 'Interpreter', color: '#8b5cf6', glow: 'rgba(139, 92, 246, 0.72)', label: 'Clue Structuring' },
    { id: 'Searcher', color: '#fb7185', glow: 'rgba(251, 113, 133, 0.72)', label: 'Catalog Retrieval' },
    { id: 'Reviewer', color: '#34d399', glow: 'rgba(52, 211, 153, 0.72)', label: 'Evidence Audit' }
  ];

  const handleClueSubmit = (e) => {
    e.preventDefault();
    const cleaned = newClueText.trim();
    if (!cleaned || !onAddClueWithFeedback) return;
    onAddClueWithFeedback(cleaned);
    setNewClueText('');
    setAddingClue(false);
  };

  return (
    <div
      data-testid="investigation-case-board"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
        marginBottom: '1.25rem'
      }}
    >
      {/* Top Status & Honest Source Bar */}
      <div
        className="case-board-perspective"
        style={{
          background: 'rgba(13, 17, 28, 0.9)',
          border: '1px solid var(--border-subtle)',
          borderRadius: '14px',
          padding: '1rem 1.15rem'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
            <Sparkles size={16} color="var(--accent-signal-light)" />
            <strong style={{ fontSize: '0.94rem', color: 'var(--text-primary)' }}>
              {isLoading ? 'Case Investigation in Progress...' : 'Case Board & Evidence Summary'}
            </strong>
            {confidenceLabel === 'low confidence' && !isLoading && (
              <span
                data-testid="low-confidence-badge"
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  padding: '0.18rem 0.55rem',
                  borderRadius: '999px',
                  background: 'var(--warning-bg)',
                  border: '1px solid var(--warning-border)',
                  color: 'var(--warning-text)'
                }}
              >
                low confidence
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
            {hasFixture && (
              <span
                data-testid="source-honesty-badge"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.3rem',
                  fontSize: '0.72rem',
                  padding: '0.18rem 0.55rem',
                  borderRadius: '999px',
                  background: 'rgba(148, 163, 184, 0.14)',
                  border: '1px solid rgba(148, 163, 184, 0.3)',
                  color: 'var(--text-secondary)'
                }}
              >
                <Database size={11} /> offline catalog
              </span>
            )}
            {hasJikan && (
              <span
                data-testid="source-jikan-badge"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.3rem',
                  fontSize: '0.72rem',
                  padding: '0.18rem 0.55rem',
                  borderRadius: '999px',
                  background: 'rgba(6, 182, 212, 0.12)',
                  border: '1px solid rgba(6, 182, 212, 0.35)',
                  color: 'var(--accent-cyan-light)'
                }}
              >
                backup source: Jikan
              </span>
            )}
          </div>
        </div>

        {/* Real-time 3D view of the agent loop (falls back to the 2D orbs below) */}
        <AgentLoop3D
          activeAgent={activeAgentName}
          ran={['Interpreter', 'Searcher', 'Reviewer'].filter(a => Array.isArray(trace) && trace.some(t => t.agent === a))}
          isLoading={isLoading}
          hasHandoff={hasHandoff}
          revising={revisionRounds > 0 || rejectionCount > 0}
          reducedMotion={reducedMotion}
        />

        {/* Agent Orbs & Handoff Spark driven by trace */}
        <div className="agent-orbs-track" data-testid="agent-orbs-track" aria-label="Agent pipeline activity">
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: '8%',
              right: '8%',
              top: '50%',
              height: '1px',
              background: 'linear-gradient(90deg, rgba(139,92,246,0.45), rgba(251,113,133,0.45), rgba(52,211,153,0.45))',
              zIndex: 0
            }}
          />
          {!reducedMotion && (isLoading || hasHandoff) && (
            <span className="agent-orb-spark" aria-hidden="true" />
          )}
          {AGENT_ORBS.map((orb) => {
            const isActive = activeAgentName === orb.id || (isLoading && orb.id === 'Searcher');
            const ran = Array.isArray(trace) && trace.some(t => t.agent === orb.id);
            return (
              <div key={orb.id} className="agent-orb-node">
                <span
                  className={`agent-orb-sphere ${isActive ? 'active' : ''}`}
                  style={{ '--orb-color': orb.color, '--orb-glow': orb.glow, opacity: isActive || ran || isLoading ? 1 : 0.48 }}
                />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-primary)' }}>{orb.id}</div>
                  <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {orb.label}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Active Investigation Stages when loading (replaces plain spinner) */}
        {isLoading && (
          <div
            data-testid="investigation-loading-stages"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
              gap: '0.6rem',
              marginTop: '0.85rem'
            }}
          >
            {[
              { name: '1. Interpreter', desc: 'Structuring memory clues' },
              { name: '2. Searcher', desc: 'Querying AniList / Jikan' },
              { name: '3. Reviewer', desc: 'Verifying clue overlap' }
            ].map((stage, i) => (
              <div
                key={stage.name}
                style={{
                  padding: '0.6rem 0.75rem',
                  borderRadius: '10px',
                  background: 'rgba(255,255,255,0.03)',
                  border: '1px solid rgba(255,255,255,0.08)',
                  animation: reducedMotion ? 'none' : `pulse 1.6s ease-in-out ${i * 0.25}s infinite`
                }}
              >
                <div style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--accent-signal-light)' }}>{stage.name}</div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{stage.desc}</div>
              </div>
            ))}
          </div>
        )}

        {/* Per-agent Status Summary Line computed from trace */}
        {!isLoading && traceList.length > 0 && (
          <div
            data-testid="agent-status-summary-line"
            style={{
              marginTop: '0.65rem',
              padding: '0.45rem 0.65rem',
              borderRadius: '8px',
              background: 'rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(255, 255, 255, 0.07)',
              fontFamily: 'var(--font-mono)',
              fontSize: '0.7rem',
              color: 'var(--text-secondary)',
              lineHeight: 1.5
            }}
          >
            Interpreter: {interpCount} clue set{interpCount === 1 ? '' : 's'} | Searcher: {searchToolSteps.length} tool call{searchToolSteps.length === 1 ? '' : 's'}, {fallbackCount} fallback | Reviewer: {rejectionCount} rejection{rejectionCount === 1 ? '' : 's'}, {revisionRounds} revision{revisionRounds === 1 ? '' : 's'} | Result: {resultSummaryLabel}
          </div>
        )}

        {/* Clue Chips as Pinned Notes */}
        {clues.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', marginTop: '0.85rem' }}>
            {clues.slice(0, 10).map((clue, idx) => (
              <span
                key={clue.id || `chip-${idx}`}
                data-testid="investigation-clue-chip"
                className={`case-pinned-note ${reducedMotion ? '' : 'fade-in'}`}
                style={{
                  '--note-rot': `${(idx % 2 === 0 ? -1 : 1) * (0.6 + (idx % 3) * 0.4)}deg`,
                  fontSize: '0.74rem',
                  padding: '0.24rem 0.65rem',
                  borderRadius: '8px',
                  background: clue.confidence === 'sure' ? 'rgba(249, 115, 22, 0.16)' : 'rgba(139, 92, 246, 0.16)',
                  border: `1px solid ${clue.confidence === 'sure' ? 'rgba(249, 115, 22, 0.45)' : 'rgba(139, 92, 246, 0.4)'}`,
                  color: 'var(--text-primary)'
                }}
              >
                <strong style={{ opacity: 0.78, textTransform: 'uppercase', fontSize: '0.64rem', marginRight: '0.3rem' }}>
                  {clue.category}
                </strong>
                {clue.text}
              </span>
            ))}
          </div>
        )}

        {/* Glowing Clue-to-Candidate Connector SVG */}
        {!isLoading && clues.length > 0 && candidates.length > 0 && (
          <svg
            aria-hidden="true"
            viewBox="0 0 600 28"
            preserveAspectRatio="none"
            style={{ width: '100%', height: '24px', display: 'block', margin: '0.35rem 0 0.15rem', overflow: 'visible' }}
          >
            <defs>
              <linearGradient id="clueGlowGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.65" />
                <stop offset="50%" stopColor="#f97316" stopOpacity="0.8" />
                <stop offset="100%" stopColor="#34d399" stopOpacity="0.6" />
              </linearGradient>
            </defs>
            {candidates.slice(0, 3).map((_, idx) => {
              const startX = 60 + idx * 140;
              const endX = 110 + idx * 185;
              return (
                <path
                  key={`conn-${idx}`}
                  d={`M ${startX} 2 C ${startX} 16, ${endX} 12, ${endX} 26`}
                  fill="none"
                  stroke="url(#clueGlowGrad)"
                  strokeWidth="1.4"
                  strokeDasharray="4 3"
                />
              );
            })}
          </svg>
        )}

        {/* Candidate Confidence Cards with Depth */}
        {!isLoading && candidates.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', marginTop: '0.35rem' }}>
            {candidates.slice(0, 4).map((cand, idx) => {
              const pct = computeConfidencePct(cand, maxScore);
              return (
                <div
                  key={cand.uid || idx}
                  data-testid="investigation-candidate-bar"
                  className={`case-candidate-depth-card ${reducedMotion ? '' : 'fade-in'}`}
                >
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'minmax(120px, 1fr) 120px 44px',
                      alignItems: 'center',
                      gap: '0.65rem',
                      fontSize: '0.78rem'
                    }}
                  >
                    <span style={{ color: 'var(--text-primary)', fontWeight: idx === 0 ? 700 : 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      #{idx + 1} {cand.title}
                    </span>
                    <div style={{ height: '7px', borderRadius: '999px', background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
                      <div
                        className="confidence-bar-fill"
                        style={{
                          width: `${pct}%`,
                          height: '100%',
                          borderRadius: '999px',
                          background: idx === 0 ? 'var(--accent-signal)' : 'var(--accent-violet-light)',
                          transition: reducedMotion ? 'none' : 'width 320ms ease'
                        }}
                      />
                    </div>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', color: 'var(--text-muted)', textAlign: 'right' }}>
                      {pct}%
                    </span>
                  </div>
                  {Array.isArray(cand.matchingClues) && cand.matchingClues.length > 0 && (
                    <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      Linked clues: {cand.matchingClues.slice(0, 2).join(' • ')}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Rejected / Faded Candidates with Reviewer Reason */}
        {rejectedCandidates.length > 0 && (
          <div style={{ marginTop: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            {rejectedCandidates.map((rej, idx) => (
              <div
                key={`rej-${rej.uid || idx}`}
                data-testid="investigation-rejected-card"
                className="case-rejected-fall"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  fontSize: '0.74rem',
                  color: 'var(--text-muted)',
                  padding: '0.38rem 0.65rem',
                  borderRadius: '8px',
                  background: 'rgba(239, 68, 68, 0.08)',
                  border: '1px dashed rgba(239, 68, 68, 0.32)'
                }}
              >
                <AlertCircle size={13} color="var(--danger-text)" />
                <span style={{ textDecoration: 'line-through' }}>{rej.title}</span>
                <span>— {rej.reason || 'Excluded after review'}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Sealed Identity Reveal */}
      {!isLoading && topCandidate && (
        <section
          data-testid="sealed-identity-card"
          aria-label="Sealed identity top match"
          className={identityConfirmed && !reducedMotion ? 'sealed-card-confirmed' : ''}
          style={{
            position: 'relative',
            overflow: 'hidden',
            borderRadius: '14px',
            border: '1px solid rgba(249, 115, 22, 0.35)',
            background: 'rgba(16, 20, 32, 0.94)',
            padding: '1rem 1.15rem'
          }}
        >
          {identityConfirmed && !reducedMotion && <span className="sealed-sweep-beam" aria-hidden="true" />}
          <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <div
              className="sealed-poster-flip"
              style={{
                position: 'relative',
                width: '74px',
                height: '104px',
                borderRadius: '8px',
                overflow: 'hidden',
                flexShrink: 0,
                background: '#0b0e17',
                transform: identityConfirmed && !reducedMotion ? 'perspective(600px) rotateY(360deg)' : 'none'
              }}
            >
              <img
                src={topCandidate.posterUrl || LOCAL_POSTER_FALLBACK}
                alt={identityRevealed ? topCandidate.title : 'Sealed anime cover'}
                onError={handleImageFallback}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  filter: identityRevealed ? 'blur(0px)' : 'blur(16px) brightness(0.72)',
                  transform: identityRevealed ? 'scale(1)' : 'scale(1.08)',
                  transition: reducedMotion ? 'none' : 'filter 280ms ease, transform 280ms ease'
                }}
              />
            </div>

            <div style={{ flex: 1, minWidth: '210px' }}>
              <div style={{ fontSize: '0.7rem', fontFamily: 'var(--font-mono)', color: 'var(--accent-signal-light)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                {identityRevealed ? 'Identity Confirmed' : 'Sealed Identity • Top Match'}
              </div>
              <h3 style={{ margin: '0.2rem 0 0.35rem', fontSize: '1.12rem', color: 'var(--text-primary)' }}>
                {identityRevealed ? topCandidate.title : 'Match ready — reveal or challenge'}
              </h3>
              <p style={{ margin: '0 0 0.65rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                {topCandidate.matchingClues?.slice(0, 2).join(' • ') || 'Matched against catalog evidence.'}
              </p>

              <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  data-testid="sealed-confirm-btn"
                  onClick={() => {
                    setIdentityRevealed(true);
                    setIdentityConfirmed(true);
                    if (onConfirmTop) onConfirmTop(topCandidate);
                  }}
                  className="btn btn-primary"
                  style={{ fontSize: '0.76rem', padding: '0.32rem 0.72rem' }}
                >
                  <Check size={13} /> Confirm
                </button>
                <button
                  type="button"
                  data-testid="sealed-reject-btn"
                  onClick={() => onRejectTop && onRejectTop(topCandidate)}
                  className="btn btn-secondary"
                  style={{ fontSize: '0.76rem', padding: '0.32rem 0.72rem' }}
                >
                  <X size={13} /> Reject
                </button>
                <button
                  type="button"
                  data-testid="sealed-add-clue-toggle"
                  onClick={() => setAddingClue(prev => !prev)}
                  className="btn btn-ghost"
                  style={{ fontSize: '0.76rem', padding: '0.32rem 0.65rem' }}
                >
                  <Plus size={13} /> Add a clue
                </button>
                {!identityRevealed && (
                  <button
                    type="button"
                    data-testid="sealed-peek-btn"
                    onClick={() => setIdentityRevealed(true)}
                    className="btn btn-ghost"
                    style={{ fontSize: '0.76rem', padding: '0.32rem 0.65rem' }}
                  >
                    <Eye size={13} /> Peek
                  </button>
                )}
              </div>

              {addingClue && (
                <form onSubmit={handleClueSubmit} style={{ display: 'flex', gap: '0.45rem', marginTop: '0.6rem', flexWrap: 'wrap' }}>
                  <input
                    type="text"
                    value={newClueText}
                    onChange={(e) => setNewClueText(e.target.value)}
                    placeholder="Add missing detail (e.g. main character wears a white lab coat)..."
                    aria-label="Additional clue"
                    className="input-field"
                    style={{ flex: '1 1 200px', fontSize: '0.8rem', padding: '0.35rem 0.65rem' }}
                  />
                  <button type="submit" className="btn btn-primary" style={{ fontSize: '0.76rem', padding: '0.32rem 0.72rem' }}>
                    Re-run with clue
                  </button>
                </form>
              )}
            </div>
          </div>
        </section>
      )}

      {/* "How I found this" Trace Panel */}
      {trace.length > 0 && (
        <section
          data-testid="how-i-found-this"
          aria-label="How I found this"
          style={{
            background: 'rgba(11, 15, 26, 0.88)',
            border: '1px solid var(--border-subtle)',
            borderRadius: '14px',
            padding: '0.85rem 1.05rem'
          }}
        >
          <button
            type="button"
            onClick={() => setTraceExpanded(prev => !prev)}
            aria-expanded={traceExpanded}
            style={{
              width: '100%',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              background: 'transparent',
              border: 'none',
              color: 'var(--text-primary)',
              cursor: 'pointer',
              padding: 0,
              fontSize: '0.86rem',
              fontWeight: 700
            }}
          >
            <span>How I found this ({trace.length} agent steps)</span>
            {traceExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          </button>

          {traceExpanded && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginTop: '0.7rem' }}>
              {trace.map((step, i) => (
                <div
                  key={`how-${i}`}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'baseline',
                    gap: '0.65rem',
                    fontSize: '0.76rem',
                    padding: '0.35rem 0.55rem',
                    borderRadius: '8px',
                    background: step.agent === 'Reviewer' ? 'rgba(251, 191, 36, 0.08)' : 'rgba(255, 255, 255, 0.025)'
                  }}
                >
                  <div>
                    <strong style={{ color: step.agent === 'Reviewer' ? '#FBBF24' : 'var(--accent-cyan-light)', marginRight: '0.4rem' }}>
                      [R{step.round} • {step.agent}]
                    </strong>
                    <span style={{ color: 'var(--text-secondary)' }}>{step.summary}</span>
                    {(step.role === 'catalog_tool' || step.query || step.source) && (
                      <div
                        data-testid="how-tool-call-meta"
                        style={{
                          marginTop: '0.2rem',
                          fontSize: '0.7rem',
                          color: 'var(--text-muted)',
                          fontFamily: 'var(--font-mono)',
                          display: 'flex',
                          flexWrap: 'wrap',
                          gap: '0.55rem'
                        }}
                      >
                        {step.source && <span>source: {step.source}</span>}
                        {step.query && <span>query: "{step.query}"</span>}
                        {typeof step.resultCount === 'number' && <span>results: {step.resultCount}</span>}
                        <span>status: {step.status || 'ok'}</span>
                      </div>
                    )}
                  </div>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.68rem', color: 'var(--text-muted)', flexShrink: 0 }}>
                    {step.durationMs}ms
                  </span>
                </div>
              ))}
              {reviewerFeedbackSteps.length > 0 && (
                <div style={{ fontSize: '0.74rem', color: 'var(--warning-text)', marginTop: '0.2rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <ShieldAlert size={13} />
                  <span>Latest Reviewer check: {reviewerFeedbackSteps[reviewerFeedbackSteps.length - 1].summary}</span>
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
