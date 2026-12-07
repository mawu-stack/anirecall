// components/Header.jsx
import React, { useState } from 'react';
import { Search, HelpCircle, BookmarkCheck, Sparkles, Cpu, ChevronDown, ChevronUp, AlertCircle, Compass } from 'lucide-react';

export default function Header({
  activeSection = 'recall',
  onSelectSection,
  currentMode,
  onSelectMode,
  isDemoMode,
  providerStatus = 'idle',
  geminiDiagnostics = null
}) {
  const [showDiagModal, setShowDiagModal] = useState(false);

  const renderStatusBadge = () => {
    if (providerStatus === 'idle') {
      return (
        <span
          className="badge badge-demo"
          data-testid="provider-status-badge"
          style={{ background: 'rgba(148, 163, 184, 0.12)', color: 'var(--text-secondary)', border: '1px solid var(--border-subtle)' }}
          title="Submit a search to establish live AI or catalog grounding status"
        >
          Ready — AI & Catalog Grounding Standby
        </span>
      );
    }
    if (providerStatus === 'request_failed') {
      return (
        <span
          className="badge badge-warning"
          data-testid="provider-status-badge"
          style={{ background: 'var(--danger-bg)', color: 'var(--danger-text)', border: '1px solid var(--danger-border)' }}
          title="The most recent search request failed"
        >
          Request Failed — No Active Results
        </span>
      );
    }
    if (providerStatus === 'ai_success') {
      const activeModel = geminiDiagnostics?.activeModel || 'gemini-2.5-flash';
      return (
        <button
          type="button"
          onClick={() => setShowDiagModal(!showDiagModal)}
          className="badge badge-strong"
          style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
          title="Click to view Gemini agent diagnostic details"
        >
          <Cpu size={12} />
          Live AI Agent Active ({activeModel})
          {showDiagModal ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
        </button>
      );
    }
    if (providerStatus === 'exact_title_lookup') {
      return (
        <span className="badge badge-demo" style={{ background: 'rgba(6, 182, 212, 0.15)', color: 'var(--accent-cyan)', border: '1px solid var(--accent-cyan)' }} title="Direct title match against catalog without LLM invocation">
          Exact Title Search (Direct Catalog Lookup)
        </span>
      );
    }
    if (providerStatus === 'refinement_curated') {
      return (
        <span className="badge badge-demo" style={{ background: 'rgba(139, 92, 246, 0.15)', color: 'var(--accent-violet)', border: '1px solid var(--accent-violet)' }} title="Refined using active curated memory clues and catalog filters">
          Curated Clue Refinement (Active Clue Filter)
        </span>
      );
    }
    if (providerStatus === 'extraction_failed') {
      return (
        <button
          type="button"
          onClick={() => setShowDiagModal(!showDiagModal)}
          className="badge badge-warning"
          style={{ cursor: 'pointer', background: 'rgba(239, 68, 68, 0.15)', color: '#EF4444', border: '1px solid rgba(239, 68, 68, 0.3)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
          title="Click to view diagnostic details"
        >
          <AlertCircle size={12} />
          AI Extraction Fallback (Deterministic Catalog Mode)
        </button>
      );
    }
    if (providerStatus === 'rate_limited') {
      return (
        <span className="badge badge-warning" style={{ background: 'rgba(245, 158, 11, 0.15)', color: 'var(--warning-text)', border: '1px solid var(--warning-border)' }} title="API Rate Limit reached. Running via local verified fixtures.">
          Provider Rate Limited (Curated Catalog Fallback Mode)
        </span>
      );
    }
    if (providerStatus === 'fallback_fixture') {
      return (
        <button
          type="button"
          onClick={() => setShowDiagModal(!showDiagModal)}
          className="badge badge-demo"
          style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
          title="Click to view system status"
        >
          <Cpu size={12} />
          Curated Ground-Truth Catalog Mode (Deterministic NLP Grounding)
        </button>
      );
    }
    return (
      <span className="badge badge-demo" title="Add GEMINI_API_KEY to server environment for open-ended LLM inference">
        Curated Ground-Truth Catalog Mode (Verified MAL/AniList Grounding)
      </span>
    );
  };

  return (
    <header style={{ textAlign: 'center', paddingTop: '0.25rem', marginBottom: '1.25rem' }}>
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
        <div style={{
          width: '28px',
          height: '28px',
          borderRadius: '8px',
          background: 'linear-gradient(135deg, #8B5CF6, #06B6D4)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#FFFFFF'
        }}>
          <Sparkles size={16} />
        </div>
        <span style={{
          fontSize: '1rem',
          fontWeight: 800,
          letterSpacing: '0.04em',
          textTransform: 'uppercase',
          color: 'var(--accent-violet-light)'
        }}>
          AniRecall
        </span>
      </div>

      {/* Compact Headline so useful controls stay above the fold */}
      <h1
        className="hero-title"
        style={{
          fontSize: '1.75rem',
          fontWeight: 800,
          letterSpacing: '-0.025em',
          color: 'var(--text-primary)',
          margin: '0.1rem 0 0.25rem',
          lineHeight: 1.2
        }}
      >
        What anime are you trying to remember?
      </h1>

      <p style={{
        fontSize: '0.94rem',
        color: 'var(--text-secondary)',
        marginBottom: '0.65rem',
        fontWeight: 400
      }}>
        “You remember the scene. We’ll find the anime.”
      </p>

      {/* Status Badges & Attribution */}
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', marginBottom: '0.6rem' }}>
        {renderStatusBadge()}

        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', background: 'var(--bg-input)', padding: '0.2rem 0.55rem', borderRadius: 'var(--radius-full)', border: '1px solid var(--border-subtle)' }}>
          Catalog via AniList &amp; MyAnimeList
        </span>
      </div>

      {/* Expandable Diagnostic Pill / Banner */}
      {showDiagModal && (
        <div
          className="fade-in"
          style={{
            maxWidth: '480px',
            margin: '0 auto 1.25rem',
            background: 'var(--bg-card)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-md)',
            padding: '0.85rem 1rem',
            textAlign: 'left',
            fontSize: '0.8rem',
            boxShadow: '0 4px 16px rgba(0,0,0,0.3)'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.35rem' }}>
            <span style={{ fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <Cpu size={14} color="var(--accent-cyan)" />
              Agent Diagnostic Status
            </span>
            <button
              type="button"
              onClick={() => setShowDiagModal(false)}
              className="btn btn-ghost"
              style={{ fontSize: '0.72rem', padding: '0.1rem 0.4rem' }}
            >
              Close
            </button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: '0.25rem 0.5rem', color: 'var(--text-secondary)' }}>
            <span style={{ color: 'var(--text-muted)' }}>Provider Key:</span>
            <span style={{ color: geminiDiagnostics?.hasKey ? 'var(--success-text)' : 'var(--warning-text)', fontWeight: 600 }}>
              {geminiDiagnostics?.hasKey ? 'Configured (Server-Side)' : 'Not configured'}
            </span>

            <span style={{ color: 'var(--text-muted)' }}>Active Model:</span>
            <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
              {geminiDiagnostics?.activeModel || 'gemini-2.5-flash'}
            </span>

            {geminiDiagnostics?.configuredModel && (
              <>
                <span style={{ color: 'var(--text-muted)' }}>Configured Model:</span>
                <span>{geminiDiagnostics.configuredModel}</span>
              </>
            )}

            <span style={{ color: 'var(--text-muted)' }}>Diagnostic Code:</span>
            <span>{geminiDiagnostics?.errorCode || 'NONE'}</span>

            <span style={{ color: 'var(--text-muted)' }}>Provider Status:</span>
            <span style={{ fontFamily: 'monospace', fontSize: '0.76rem' }}>{providerStatus}</span>
          </div>
        </div>
      )}

      {/* Primary Four-Section Navigation */}
      <nav className="nav-tabs" aria-label="Primary Navigation">
        <button
          type="button"
          data-testid="nav-recall"
          className={`nav-tab ${activeSection === 'recall' ? 'active' : ''}`}
          onClick={() => onSelectSection ? onSelectSection('recall') : onSelectMode?.('story')}
          aria-label="Recall"
        >
          <Search size={15} />
          Recall
        </button>

        <button
          type="button"
          data-testid="nav-discover"
          className={`nav-tab ${activeSection === 'discover' ? 'active' : ''}`}
          onClick={() => onSelectSection ? onSelectSection('discover') : onSelectMode?.('discover')}
          aria-label="Discover"
        >
          <Compass size={15} />
          Discover
        </button>

        <button
          type="button"
          data-testid="nav-challenges"
          className={`nav-tab ${activeSection === 'challenges' ? 'active' : ''}`}
          onClick={() => onSelectSection ? onSelectSection('challenges') : onSelectMode?.('mystery')}
          aria-label="Challenges"
        >
          <HelpCircle size={15} />
          Challenges
        </button>

        <button
          type="button"
          data-testid="nav-collection"
          className={`nav-tab ${activeSection === 'collection' ? 'active' : ''}`}
          onClick={() => onSelectSection ? onSelectSection('collection') : onSelectMode?.('history')}
          aria-label="My Collection"
        >
          <BookmarkCheck size={15} />
          My Collection
        </button>
      </nav>
    </header>
  );
}
