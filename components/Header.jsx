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
  geminiDiagnostics = null,
  reducedMotion = false,
  onToggleReducedMotion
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

  const getShortStatusLabel = () => {
    if (providerStatus === 'idle') return 'Standby';
    if (providerStatus === 'request_failed') return 'Request Failed';
    if (providerStatus === 'ai_success') return `Live AI (${geminiDiagnostics?.activeModel || 'gemini-2.5-flash'})`;
    if (providerStatus === 'exact_title_lookup') return 'Direct Catalog';
    if (providerStatus === 'refinement_curated') return 'Clue Filter';
    if (providerStatus === 'extraction_failed') return 'Catalog Fallback';
    if (providerStatus === 'rate_limited') return 'Rate Limited';
    return 'Catalog Grounded';
  };

  const statusTone = providerStatus === 'ai_success'
    ? 'var(--success-text)'
    : providerStatus === 'request_failed' || providerStatus === 'extraction_failed'
      ? 'var(--danger-text)'
      : providerStatus === 'rate_limited'
        ? 'var(--warning-text)'
        : 'var(--accent-cyan)';

  return (
    <header>
      <div className="top-bar">
        {/* Compact Archive Branding */}
        <button
          type="button"
          onClick={() => onSelectSection ? onSelectSection('recall') : onSelectMode?.('story')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.55rem',
            background: 'transparent',
            border: 'none',
            padding: 0,
            cursor: 'pointer',
            textAlign: 'left'
          }}
        >
          <svg width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true">
            <rect x="2" y="2" width="24" height="24" rx="5" fill="#171A24" stroke="#FF5A1F" strokeWidth="1.5" />
            <circle cx="14" cy="14" r="5" stroke="#F5F1EA" strokeWidth="1.5" />
            <path d="M14 4V8M14 20V24M4 14H8M20 14H24" stroke="#FF5A1F" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <div>
            <div style={{ fontSize: '0.94rem', fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase', color: 'var(--text-primary)', lineHeight: 1.1 }}>
              AniRecall
            </div>
            <div className="archive-index" style={{ fontSize: '0.6rem', color: 'var(--text-muted)' }}>
              Memory Archive
            </div>
          </div>
        </button>

        {/* Primary Four-Section Navigation */}
        <nav className="nav-tabs" aria-label="Primary Navigation">
          <button
            type="button"
            data-testid="nav-recall"
            className={`nav-tab ${activeSection === 'recall' ? 'active' : ''}`}
            onClick={() => onSelectSection ? onSelectSection('recall') : onSelectMode?.('story')}
            aria-label="Recall"
          >
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem', opacity: 0.75 }}>01</span>
            Recall
          </button>

          <button
            type="button"
            data-testid="nav-discover"
            className={`nav-tab ${activeSection === 'discover' ? 'active' : ''}`}
            onClick={() => onSelectSection ? onSelectSection('discover') : onSelectMode?.('discover')}
            aria-label="Discover"
          >
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem', opacity: 0.75 }}>02</span>
            Discover
          </button>

          <button
            type="button"
            data-testid="nav-challenges"
            className={`nav-tab ${activeSection === 'challenges' ? 'active' : ''}`}
            onClick={() => onSelectSection ? onSelectSection('challenges') : onSelectMode?.('mystery')}
            aria-label="Challenges"
          >
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem', opacity: 0.75 }}>03</span>
            Challenges
          </button>

          <button
            type="button"
            data-testid="nav-collection"
            className={`nav-tab ${activeSection === 'collection' ? 'active' : ''}`}
            onClick={() => onSelectSection ? onSelectSection('collection') : onSelectMode?.('history')}
            aria-label="My Collection"
          >
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem', opacity: 0.75 }}>04</span>
            My Collection
          </button>
        </nav>

        {/* Unobtrusive Expandable Status & Motion Control */}
        <div className="pill-row">
          <button
            type="button"
            data-testid="provider-status-badge"
            aria-expanded={showDiagModal}
            onClick={() => setShowDiagModal(prev => !prev)}
            className="pill-btn"
            style={{ fontSize: '0.72rem', padding: '0.24rem 0.65rem', minHeight: '28px', gap: '0.4rem' }}
            title="Inspect search & catalog grounding status"
          >
            <span style={{ width: '7px', height: '7px', borderRadius: '999px', background: statusTone, display: 'inline-block' }} />
            <span>{getShortStatusLabel()}</span>
            {showDiagModal ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>

          {onToggleReducedMotion && (
            <button
              type="button"
              onClick={onToggleReducedMotion}
              className="pill-btn"
              style={{ fontSize: '0.72rem', padding: '0.24rem 0.6rem', minHeight: '28px' }}
              title="Toggle interface motion"
            >
              Motion: {reducedMotion ? 'Reduced' : 'Full'}
            </button>
          )}
        </div>
      </div>

      {/* Expandable Diagnostic Panel */}
      {showDiagModal && (
        <div
          className="fade-in"
          style={{
            maxWidth: '460px',
            marginLeft: 'auto',
            marginBottom: '1rem',
            background: 'var(--bg-card)',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-md)',
            padding: '0.85rem 1rem',
            textAlign: 'left',
            fontSize: '0.78rem',
            boxShadow: '0 10px 28px rgba(0,0,0,0.4)'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.35rem' }}>
            <span style={{ fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <Cpu size={14} color="var(--accent-cyan)" />
              System & Grounding Status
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
            <span style={{ color: 'var(--text-muted)' }}>Mode:</span>
            <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{renderStatusBadge()}</span>

            <span style={{ color: 'var(--text-muted)' }}>Provider Key:</span>
            <span style={{ color: geminiDiagnostics?.hasKey ? 'var(--success-text)' : 'var(--warning-text)', fontWeight: 600 }}>
              {geminiDiagnostics?.hasKey ? 'Configured (Server-Side)' : 'Not configured (Offline / Catalog)'}
            </span>

            <span style={{ color: 'var(--text-muted)' }}>Active Model:</span>
            <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
              {geminiDiagnostics?.activeModel || 'gemini-2.5-flash'}
            </span>

            <span style={{ color: 'var(--text-muted)' }}>Diagnostic Code:</span>
            <span>{geminiDiagnostics?.errorCode || 'NONE'}</span>
          </div>
        </div>
      )}

      {/* Mobile Fixed Bottom Navigation (<= 768px) */}
      <nav className="mobile-bottom-nav" data-testid="mobile-bottom-nav" aria-label="Mobile Navigation">
        {[
          { id: 'recall', label: 'Recall', icon: Search, legacy: 'story' },
          { id: 'discover', label: 'Discover', icon: Compass, legacy: 'discover' },
          { id: 'challenges', label: 'Challenges', icon: HelpCircle, legacy: 'mystery' },
          { id: 'collection', label: 'Collection', icon: BookmarkCheck, legacy: 'history' }
        ].map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`mobile-nav-${item.id}`}
              aria-current={isActive ? 'page' : undefined}
              className={`mobile-bottom-nav-btn ${isActive ? 'active' : ''}`}
              onClick={() => onSelectSection ? onSelectSection(item.id) : onSelectMode?.(item.legacy)}
            >
              <Icon size={18} strokeWidth={isActive ? 2.2 : 1.8} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </header>
  );
}
