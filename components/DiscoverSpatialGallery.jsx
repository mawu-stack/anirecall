// components/DiscoverSpatialGallery.jsx
// Shared Spatial Gallery wrapper for Discover 'explore' (Atmospheric Depth) and 'canvas' (Pan-Anywhere) modes.
// Uses a single lazy-loaded R3F canvas on desktop, pauses when hidden/offscreen, and provides accessible HTML controls + mobile fallback.

import React, { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut, RotateCcw, Play, Info, Bookmark, Plus } from 'lucide-react';
import { LOCAL_POSTER_FALLBACK, handleImageFallback } from '../lib/image-fallback';
import { deriveArtworkAccent } from '../lib/artwork-accent';
import { getCanvasItemPosition } from './DiscoverSpatialCanvas';

const DynamicDiscoverSpatialCanvas = dynamic(() => import('./DiscoverSpatialCanvas'), {
  ssr: false
});

function detectWebGLSupport() {
  if (typeof window === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl'));
  } catch {
    return false;
  }
}

export default function DiscoverSpatialGallery({
  items = [],
  spatialMode = 'explore', // 'explore' | 'canvas'
  focusedAnime = null,
  reducedMotion = false,
  onSelectAnime,
  onPlayAnime,
  onOpenDossier,
  onSaveToLater,
  onAddToChallengePool,
  savedForLaterUids = []
}) {
  const containerRef = useRef(null);
  const boundedItems = items.slice(0, 12);
  const activeIndex = Math.max(0, boundedItems.findIndex(x => x.uid === focusedAnime?.uid));
  const activeItem = boundedItems[activeIndex] || boundedItems[0] || null;

  const [use3D, setUse3D] = useState(false);
  const [webglError, setWebglError] = useState(null);
  const [isVisible, setIsVisible] = useState(true);
  const [isTabHidden, setIsTabHidden] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [scrollVelocity, setScrollVelocity] = useState(0);
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [zoomLevel, setZoomLevel] = useState(1);

  useEffect(() => {
    const check = () => {
      const desktop = typeof window !== 'undefined' && window.innerWidth >= 960;
      setUse3D(desktop && detectWebGLSupport() && !webglError);
    };
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, [webglError]);

  useEffect(() => {
    const onVis = () => setIsTabHidden(document.visibilityState === 'hidden');
    onVis();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]) setIsVisible(entries[0].isIntersecting);
      },
      { threshold: 0.05 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // Natural page scroll progress & bounded scroll-driven depth stepping (never traps wheel events)
  const scrollAnchorYRef = useRef(0);
  useEffect(() => {
    if (typeof window !== 'undefined') scrollAnchorYRef.current = window.scrollY;
  }, [spatialMode]);

  useEffect(() => {
    if (spatialMode !== 'explore' || reducedMotion) return;
    let lastY = window.scrollY;
    let decayTimer = null;
    const onScroll = () => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 900;
      const progress = Math.max(-1, Math.min(1, (vh * 0.5 - (rect.top + rect.height * 0.5)) / vh));
      const dy = window.scrollY - lastY;
      lastY = window.scrollY;
      setScrollProgress(progress);
      setScrollVelocity(Math.max(-1.5, Math.min(1.5, dy * 0.03)));

      // Advance focused item only while section is intersecting and user scrolls >= 140px from anchor
      const inView = rect.bottom > 80 && rect.top < vh - 80;
      const anchorDelta = window.scrollY - scrollAnchorYRef.current;
      if (inView && Math.abs(anchorDelta) >= 140 && boundedItems.length > 1) {
        const dir = anchorDelta > 0 ? 1 : -1;
        scrollAnchorYRef.current = window.scrollY;
        const nextIdx = Math.max(0, Math.min(boundedItems.length - 1, activeIndex + dir));
        if (nextIdx !== activeIndex) {
          onSelectAnime?.(boundedItems[nextIdx]);
        }
      }

      clearTimeout(decayTimer);
      decayTimer = setTimeout(() => setScrollVelocity(0), 120);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      clearTimeout(decayTimer);
      window.removeEventListener('scroll', onScroll);
    };
  }, [spatialMode, reducedMotion, activeIndex, boundedItems, onSelectAnime]);

  const selectByIndex = (nextIdx) => {
    if (boundedItems.length === 0) return;
    if (typeof window !== 'undefined') scrollAnchorYRef.current = window.scrollY;
    const target = boundedItems[nextIdx];
    onSelectAnime?.(target);
    if (spatialMode === 'canvas' && zoomLevel > 1.15) {
      const pos = getCanvasItemPosition(nextIdx, boundedItems.length);
      setPanOffset({ x: pos.x, y: pos.y });
    }
  };

  const stepSelection = (delta) => {
    if (boundedItems.length === 0) return;
    const nextIdx = (activeIndex + delta + boundedItems.length) % boundedItems.length;
    selectByIndex(nextIdx);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      stepSelection(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      stepSelection(-1);
    }
  };

  const resetCanvasView = () => {
    setPanOffset({ x: 0, y: 0 });
    setZoomLevel(1);
  };

  const accent = deriveArtworkAccent(activeItem);
  const isSaved = activeItem ? savedForLaterUids.includes(activeItem.uid) : false;

  if (!activeItem) {
    return (
      <div className="panel" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
        No matching anime loaded for spatial browsing.
      </div>
    );
  }

  return (
    <section
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      data-testid={`discover-spatial-${spatialMode}`}
      aria-label={spatialMode === 'explore' ? 'Atmospheric Depth 3D Gallery' : 'Spatial Pan Canvas'}
      style={{
        position: 'relative',
        borderRadius: '20px',
        overflow: 'hidden',
        background: `radial-gradient(circle at 65% 30%, ${accent.soft}, rgba(7, 9, 15, 0.96) 65%)`,
        border: '1px solid rgba(245, 241, 234, 0.10)',
        outline: 'none'
      }}
    >
      {/* Top Bar Controls */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem', padding: '0.9rem 1.25rem', borderBottom: '1px solid rgba(245, 241, 234, 0.08)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <span className="archive-index" style={{ color: accent.hex }}>
            {spatialMode === 'explore' ? 'Depth Corridor // 3D' : 'Spatial Canvas // Pan & Zoom'}
          </span>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.74rem', color: 'var(--text-secondary)' }} data-testid="spatial-position-indicator">
            {String(activeIndex + 1).padStart(2, '0')} / {String(boundedItems.length).padStart(2, '0')} • {boundedItems.length} unique titles loaded
          </span>
        </div>

        <div className="pill-row">
          {spatialMode === 'canvas' && use3D && (
            <>
              <button type="button" data-testid="canvas-zoom-in" onClick={() => setZoomLevel(z => Math.min(1.85, +(z + 0.2).toFixed(2)))} className="btn btn-secondary" style={{ padding: '0.28rem 0.55rem', fontSize: '0.75rem' }} aria-label="Zoom in">
                <ZoomIn size={13} />
              </button>
              <button type="button" data-testid="canvas-zoom-out" onClick={() => setZoomLevel(z => Math.max(0.6, +(z - 0.2).toFixed(2)))} className="btn btn-secondary" style={{ padding: '0.28rem 0.55rem', fontSize: '0.75rem' }} aria-label="Zoom out">
                <ZoomOut size={13} />
              </button>
              <button type="button" data-testid="canvas-reset-view" onClick={resetCanvasView} className="btn btn-secondary" style={{ padding: '0.28rem 0.6rem', fontSize: '0.74rem' }}>
                <RotateCcw size={12} /> Reset View
              </button>
            </>
          )}
          <button type="button" data-testid="spatial-prev-btn" onClick={() => stepSelection(-1)} className="btn btn-secondary" style={{ padding: '0.28rem 0.6rem', fontSize: '0.75rem' }} aria-label="Previous anime">
            <ChevronLeft size={14} /> Prev
          </button>
          <button type="button" data-testid="spatial-next-btn" onClick={() => stepSelection(1)} className="btn btn-secondary" style={{ padding: '0.28rem 0.6rem', fontSize: '0.75rem' }} aria-label="Next anime">
            Next <ChevronRight size={14} />
          </button>
        </div>
      </div>

      {/* 3D Canvas on Desktop OR Lighter Touch Strip on Mobile/No-WebGL */}
      {use3D ? (
        <div style={{ height: '460px', width: '100%', position: 'relative' }}>
          <DynamicDiscoverSpatialCanvas
            items={boundedItems}
            spatialMode={spatialMode}
            activeIndex={activeIndex}
            scrollProgress={scrollProgress}
            scrollVelocity={scrollVelocity}
            panOffset={panOffset}
            zoomLevel={zoomLevel}
            reducedMotion={reducedMotion}
            paused={!isVisible || isTabHidden}
            onPanChange={setPanOffset}
            onSelect={(item, idx) => selectByIndex(idx)}
            onContextLost={(reason) => setWebglError(reason)}
          />
        </div>
      ) : (
        <div data-testid="spatial-static-fallback" style={{ display: 'flex', gap: '0.75rem', overflowX: 'auto', padding: '1rem 1.25rem', scrollSnapType: 'x mandatory' }}>
          {boundedItems.map((item, idx) => {
            const selected = idx === activeIndex;
            return (
              <button
                key={item.uid || idx}
                type="button"
                aria-pressed={selected}
                onClick={() => onSelectAnime?.(item)}
                style={{
                  flex: '0 0 120px',
                  scrollSnapAlign: 'start',
                  border: selected ? '2px solid var(--accent-signal)' : '1px solid var(--border-subtle)',
                  borderRadius: '10px',
                  padding: 0,
                  overflow: 'hidden',
                  background: 'var(--bg-card)',
                  cursor: 'pointer'
                }}
              >
                <img src={item.posterUrl || LOCAL_POSTER_FALLBACK} alt={item.title} onError={handleImageFallback} style={{ width: '100%', aspectRatio: '2 / 3', objectFit: 'cover', display: 'block' }} />
              </button>
            );
          })}
        </div>
      )}

      {/* Readable HTML Preview & Actions Footer */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', padding: '1rem 1.25rem', background: 'rgba(9, 11, 17, 0.88)', borderTop: '1px solid rgba(245, 241, 234, 0.08)' }}>
        <div style={{ minWidth: 0, flex: '1 1 280px' }}>
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem', color: accent.hex }}>
            {[activeItem.format || 'TV', activeItem.year, activeItem.averageScore ? `${activeItem.averageScore}%` : null].filter(Boolean).join(' • ')}
          </div>
          <h3 data-testid="spatial-focused-title" className="editorial-title" style={{ fontSize: '1.6rem', color: 'var(--text-primary)', margin: '0.1rem 0 0.25rem', lineHeight: 1.1 }}>
            {activeItem.title}
          </h3>
          {activeItem.synopsis && (
            <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: 0, maxWidth: '64ch' }}>
              {activeItem.synopsis.slice(0, 145)}{activeItem.synopsis.length > 145 ? '...' : ''}
            </p>
          )}
        </div>

        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
          <button type="button" onClick={() => onPlayAnime?.(activeItem)} className="btn btn-primary" style={{ fontSize: '0.8rem', padding: '0.45rem 0.9rem' }}>
            <Play size={13} /> Start Challenge
          </button>
          <button type="button" onClick={() => onOpenDossier?.(activeItem)} className="btn btn-secondary" style={{ fontSize: '0.8rem', padding: '0.45rem 0.85rem' }}>
            <Info size={13} /> Open Dossier
          </button>
          <button type="button" onClick={() => onSaveToLater?.(activeItem)} className="btn btn-secondary" style={{ fontSize: '0.8rem', padding: '0.45rem 0.85rem' }}>
            <Bookmark size={13} /> {isSaved ? 'Saved' : 'Save'}
          </button>
          {onAddToChallengePool && (
            <button type="button" data-testid="spatial-add-pool-btn" onClick={() => onAddToChallengePool(activeItem)} className="btn btn-ghost" style={{ fontSize: '0.78rem', padding: '0.45rem 0.75rem' }}>
              <Plus size={13} /> Add to Pool
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
