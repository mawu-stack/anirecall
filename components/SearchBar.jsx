// components/SearchBar.jsx
import React, { useState } from 'react';
import { Search, X, RotateCcw, AlignLeft, SlidersHorizontal } from 'lucide-react';

const CONSOLIDATED_MODES = [
  { id: 'story', label: 'Scene & Story' },
  { id: 'title', label: 'Exact Title' },
  { id: 'character', label: 'Character' },
  { id: 'screenshot', label: 'Screenshot' }
];

export default function SearchBar({
  query,
  onChangeQuery,
  onSearch,
  onNewSearch,
  hasActiveSearch = false,
  isLoading,
  searchMode = 'story',
  currentMode = 'story',
  onChangeSearchMode,
  onChangeUnifiedMode,
  selectedExample = null,
  onToggleClueBuilder,
  showClueBuilder = false,
  onDemoRevisionCycle
}) {
  const [isMultiline, setIsMultiline] = useState(false);

  const activeUnifiedMode = currentMode === 'character'
    ? 'character'
    : currentMode === 'screenshot'
      ? 'screenshot'
      : searchMode === 'title'
        ? 'title'
        : 'story';

  const handleModeClick = (modeId) => {
    if (onChangeUnifiedMode) {
      onChangeUnifiedMode(modeId);
    } else if (onChangeSearchMode) {
      onChangeSearchMode(modeId === 'title' ? 'title' : 'story');
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (query.trim() && !isLoading) {
      onSearch();
    }
  };

  const handleKeyDown = (e) => {
    if (isMultiline) {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        handleSubmit(e);
      }
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const placeholder = activeUnifiedMode === 'title'
    ? 'Enter anime title (e.g. Steins;Gate, Cowboy Bebop)...'
    : 'Describe a scene, character, power, or memory fragment...';

  return (
    <div className="compact-search-shell">
      {/* Consolidated Mode Selector */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.65rem' }}>
        <div
          role="tablist"
          aria-label="Search Mode"
          className="search-mode-grid"
          style={{
            display: 'inline-flex',
            flexWrap: 'wrap',
            gap: '0.25rem',
            background: 'rgba(23, 26, 36, 0.72)',
            padding: '0.22rem',
            borderRadius: '999px',
            border: '1px solid var(--border-subtle)'
          }}
        >
          {CONSOLIDATED_MODES.map((m) => {
            const isActive = activeUnifiedMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleModeClick(m.id)}
                style={{
                  background: isActive ? 'var(--accent-signal)' : 'transparent',
                  color: isActive ? '#FFFFFF' : 'var(--text-secondary)',
                  border: 'none',
                  padding: '0.26rem 0.7rem',
                  borderRadius: '999px',
                  fontSize: '0.75rem',
                  fontWeight: isActive ? 700 : 500,
                  cursor: 'pointer',
                  transition: 'background 0.15s ease, color 0.15s ease'
                }}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        {hasActiveSearch && (
          <button
            type="button"
            onClick={() => onNewSearch()}
            className="btn btn-ghost"
            style={{ padding: '0.25rem 0.6rem', fontSize: '0.76rem' }}
            title="Reset clues, candidate history, exclusions, and start fresh"
          >
            <RotateCcw size={13} />
            <span>New Search</span>
          </button>
        )}
      </div>

      {/* Compact Expanding Input + Single Primary Submit Action */}
      {(activeUnifiedMode === 'story' || activeUnifiedMode === 'title') && (
        <form onSubmit={handleSubmit}>
          <div className={`compact-search-bar ${isMultiline ? 'is-multiline' : ''}`}>
            {isMultiline ? (
              <textarea
                id="recall-input"
                rows={3}
                value={query}
                onChange={(e) => onChangeQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={placeholder}
                aria-label="Describe what you remember"
                style={{
                  flex: 1,
                  width: '100%',
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-primary)',
                  fontSize: '0.94rem',
                  lineHeight: 1.45,
                  resize: 'vertical',
                  outline: 'none',
                  fontFamily: 'inherit',
                  padding: '0.35rem 0'
                }}
              />
            ) : (
              <input
                id="recall-input"
                type="text"
                value={query}
                onChange={(e) => onChangeQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={placeholder}
                aria-label="Describe what you remember"
                style={{
                  flex: 1,
                  width: '100%',
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-primary)',
                  fontSize: '0.94rem',
                  outline: 'none',
                  fontFamily: 'inherit',
                  padding: '0.45rem 0'
                }}
              />
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0, justifyContent: 'flex-end' }}>
              {query && (
                <button
                  type="button"
                  onClick={() => onChangeQuery('')}
                  className="btn btn-ghost"
                  style={{ padding: '0.35rem', borderRadius: 'var(--radius-sm)' }}
                  aria-label="Clear search input"
                >
                  <X size={15} />
                </button>
              )}

              <button
                type="submit"
                data-testid="primary-recall-submit"
                disabled={isLoading || !query.trim()}
                className="btn btn-primary"
                style={{
                  padding: '0.52rem 1rem',
                  borderRadius: 'var(--radius-md)',
                  opacity: isLoading || !query.trim() ? 0.58 : 1,
                  whiteSpace: 'nowrap'
                }}
                aria-label="Recall Anime"
              >
                <Search size={15} />
                <span>{isLoading ? 'Recalling...' : 'Recall'}</span>
              </button>
            </div>
          </div>

          {/* Concise Selected Example Label (never duplicates submit button) */}
          {selectedExample && (
            <div
              data-testid="selected-example-label"
              style={{
                marginTop: '0.5rem',
                fontSize: '0.78rem',
                color: 'var(--text-secondary)'
              }}
            >
              Selected memory: <strong style={{ color: 'var(--accent-orange-bright)' }}>{selectedExample.title}</strong> &mdash; {selectedExample.label}
            </div>
          )}

          {isMultiline && (
            <div style={{ marginTop: '0.35rem', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              Enter inserts a new line. Press Ctrl+Enter or click Recall to search.
            </div>
          )}

          {/* Secondary Actions: Multiline Expand & Clue Builder */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', marginTop: '0.6rem' }}>
            <button
              type="button"
              data-testid="toggle-multiline-btn"
              onClick={() => setIsMultiline(prev => !prev)}
              aria-expanded={isMultiline}
              className="btn btn-ghost"
              style={{ fontSize: '0.76rem', padding: '0.2rem 0.45rem', color: 'var(--text-secondary)' }}
            >
              <AlignLeft size={13} />
              <span>{isMultiline ? 'Compact single line' : 'Longer memory (multiline)'}</span>
            </button>

            {onToggleClueBuilder && (
              <button
                type="button"
                data-testid="toggle-clue-builder-btn"
                onClick={onToggleClueBuilder}
                aria-expanded={showClueBuilder}
                className="btn btn-ghost"
                style={{ fontSize: '0.76rem', padding: '0.2rem 0.45rem', color: showClueBuilder ? 'var(--accent-cyan)' : 'var(--text-secondary)' }}
              >
                <SlidersHorizontal size={13} />
                <span>{showClueBuilder ? 'Hide clue builder' : 'Open visual clue builder'}</span>
              </button>
            )}

            {onDemoRevisionCycle && (
              <button
                type="button"
                data-testid="demo-revision-btn"
                disabled={isLoading}
                onClick={onDemoRevisionCycle}
                className="btn btn-ghost"
                title="Runs a preset vague demo query to show Reviewer rejection and agent revision"
                style={{ fontSize: '0.76rem', padding: '0.2rem 0.5rem', color: 'var(--accent-orange-bright)' }}
              >
                <RotateCcw size={12} />
                <span>Demo a revision cycle (preset)</span>
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
