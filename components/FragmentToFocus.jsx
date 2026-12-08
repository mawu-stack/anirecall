// components/FragmentToFocus.jsx
// Signature "Fragment to Focus" interaction:
// Memory fragments converge into the retrieved candidate's artwork ONLY after evidence exists.
// Brief, skippable, and provides an equivalent reduced-motion state.

import React, { useEffect, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { LOCAL_POSTER_FALLBACK, handleImageFallback } from '../lib/image-fallback';

export default function FragmentToFocus({
  clues = [],
  topCandidate = null,
  reducedMotion = false,
  onSkip
}) {
  const [focused, setFocused] = useState(Boolean(reducedMotion));

  useEffect(() => {
    if (reducedMotion) {
      setFocused(true);
      return;
    }
    setFocused(false);
    const t = setTimeout(() => setFocused(true), 120);
    return () => clearTimeout(t);
  }, [topCandidate?.uid, topCandidate?.title, reducedMotion]);

  if (!topCandidate) return null;

  return (
    <div
      data-testid="fragment-to-focus"
      className="archive-panel halftone-band"
      style={{
        marginBottom: '1rem',
        padding: '0.85rem 1rem',
        borderColor: 'rgba(255, 90, 31, 0.35)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '1rem',
        flexWrap: 'wrap'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem', flex: '1 1 280px' }}>
        <div
          style={{
            width: '52px',
            height: '74px',
            borderRadius: 'var(--radius-sm)',
            overflow: 'hidden',
            border: '1px solid var(--border-strong)',
            flexShrink: 0,
            transition: reducedMotion ? 'none' : 'filter 0.45s ease, transform 0.45s ease',
            filter: focused ? 'blur(0px)' : 'blur(6px)',
            transform: focused ? 'scale(1)' : 'scale(1.12)'
          }}
        >
          <img
            src={topCandidate.posterUrl || LOCAL_POSTER_FALLBACK}
            alt={topCandidate.title}
            onError={handleImageFallback}
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          />
        </div>
        <div>
          <div className="archive-index" style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', marginBottom: '0.2rem' }}>
            <Sparkles size={12} />
            Fragment to Focus • Top Retrieved Record
          </div>
          <div style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-primary)' }}>
            {topCandidate.title}
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
            {clues.length} memory fragment{clues.length === 1 ? '' : 's'} converged into candidate evidence
          </div>
        </div>
      </div>

      {onSkip && (
        <button
          type="button"
          onClick={onSkip}
          className="btn btn-ghost"
          style={{ fontSize: '0.74rem', padding: '0.25rem 0.55rem' }}
          aria-label="Dismiss fragment to focus"
        >
          <X size={13} /> Skip
        </button>
      )}
    </div>
  );
}
