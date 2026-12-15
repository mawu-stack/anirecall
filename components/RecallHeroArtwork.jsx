// components/RecallHeroArtwork.jsx
import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';

export const ARCHIVE_EXAMPLE_MEMORIES = [
  {
    id: 'steins-gate',
    refCode: 'REF // 01',
    title: 'Steins;Gate',
    year: '2011',
    label: 'Microwave & bananas',
    caption: 'A mad scientist in Akihabara sends text messages to the past using a modified microwave.',
    query: 'A mad scientist in Akihabara puts green bananas in a modified microwave and accidentally sends text messages to the past.',
    posterUrl: 'https://cdn.myanimelist.net/images/anime/1935/127974.jpg'
  },
  {
    id: 'cowboy-bebop',
    refCode: 'REF // 02',
    title: 'Cowboy Bebop',
    year: '1998',
    label: 'Bounty hunters & corgi',
    caption: 'Space bounty hunters and a hyper-intelligent Welsh Corgi drift across a jazz-scored solar system.',
    query: 'A ragtag crew of space bounty hunters including a laid-back martial artist and an intelligent Welsh Corgi travel the solar system in a jazz-scored ship.',
    posterUrl: 'https://cdn.myanimelist.net/images/anime/4/19644.jpg'
  },
  {
    id: 'fmab',
    refCode: 'REF // 03',
    title: 'Fullmetal Alchemist: Brotherhood',
    year: '2009',
    label: 'Pocket watch & armor',
    caption: 'Two brothers search for the Philosopher\'s Stone after an alchemy ritual costs one his limbs and the other his body.',
    query: 'Two brothers lose parts of their bodies after a forbidden alchemy ritual and search for the Philosopher\'s Stone, one in a suit of armor.',
    posterUrl: 'https://cdn.myanimelist.net/images/anime/1223/96541.jpg'
  },
  {
    id: 'erased',
    refCode: 'REF // 04',
    title: 'Erased',
    year: '2016',
    label: 'Blue butterfly & snow',
    caption: 'A blue butterfly pulls a manga artist back 18 years to his snowy elementary school days.',
    query: 'A struggling manga artist sees a blue butterfly that sends his consciousness back 18 years to his snowy elementary school days to save a classmate.',
    posterUrl: 'https://cdn.myanimelist.net/images/anime/10/77957.jpg'
  }
];

function StaticArtworkShowcase({ activeItem, onSelectExample, testId = 'static-artwork-fallback' }) {
  return (
    <div className="artwork-showcase" data-testid={testId}>
      <div className="artwork-featured" data-testid="featured-artwork">
        <div className="poster-frame mobile-compact-poster-frame" style={{ aspectRatio: '3 / 4', marginBottom: '0.55rem' }}>
          <img
            src={activeItem.posterUrl}
            alt={`${activeItem.title} featured artwork`}
            loading="eager"
            style={{ objectPosition: 'center top' }}
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', marginBottom: '0.2rem' }}>
          <span style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.25 }}>
            {activeItem.title}
          </span>
          <span className="archive-index" style={{ fontSize: '0.65rem', color: 'var(--text-muted)', flexShrink: 0 }}>
            {activeItem.year}
          </span>
        </div>

        <p
          data-testid="featured-memory-caption"
          style={{
            fontSize: '0.78rem',
            lineHeight: 1.4,
            color: 'var(--text-secondary)',
            margin: 0
          }}
        >
          {activeItem.caption}
        </p>
      </div>

      <div className="artwork-rail" aria-label="Example memory previews">
        {ARCHIVE_EXAMPLE_MEMORIES.map((item) => {
          const isSelected = activeItem.id === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={isSelected}
              data-testid={`example-artwork-${item.id}`}
              onClick={() => onSelectExample?.(item)}
              className={`artwork-preview-item poster-3d-tilt ${isSelected ? 'selected' : ''}`}
              onPointerMove={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                const nx = (e.clientX - r.left) / Math.max(1, r.width);
                const ny = (e.clientY - r.top) / Math.max(1, r.height);
                e.currentTarget.style.setProperty('--rx', `${((0.5 - ny) * 10).toFixed(2)}deg`);
                e.currentTarget.style.setProperty('--ry', `${((nx - 0.5) * 12).toFixed(2)}deg`);
                e.currentTarget.style.setProperty('--gx', `${(nx * 100).toFixed(1)}%`);
                e.currentTarget.style.setProperty('--gy', `${(ny * 100).toFixed(1)}%`);
                e.currentTarget.style.setProperty('--lift', '-3px');
                e.currentTarget.style.setProperty('--glare-op', '0.85');
              }}
              onPointerLeave={(e) => {
                e.currentTarget.style.setProperty('--rx', '0deg');
                e.currentTarget.style.setProperty('--ry', '0deg');
                e.currentTarget.style.setProperty('--lift', '0px');
                e.currentTarget.style.setProperty('--glare-op', '0');
              }}
            >
              <span className="poster-3d-glare" aria-hidden="true" />
              <div
                className="poster-frame"
                style={{ width: '44px', minWidth: '44px', aspectRatio: '3 / 4', borderRadius: '4px' }}
              >
                <img
                  src={item.posterUrl}
                  alt={`${item.title} preview`}
                  loading="eager"
                  style={{ objectPosition: 'center top' }}
                />
              </div>
              <div style={{ minWidth: 0, width: '100%' }}>
                <div style={{ fontSize: '0.74rem', fontWeight: 700, color: isSelected ? 'var(--accent-orange-bright)' : 'var(--text-primary)', lineHeight: 1.25 }}>
                  {item.label}
                </div>
                <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {item.title}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

const DynamicMemoryGallery3D = dynamic(() => import('./MemoryGallery3DCanvas'), {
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

export default function RecallHeroArtwork({
  selectedId = null,
  reducedMotion = false,
  onSelectExample
}) {
  const activeItem = ARCHIVE_EXAMPLE_MEMORIES.find((item) => item.id === selectedId) || ARCHIVE_EXAMPLE_MEMORIES[0];
  const [use3D, setUse3D] = useState(false);
  const [webglFallbackReason, setWebglFallbackReason] = useState(null);
  const [galleryReady, setGalleryReady] = useState(false);

  useEffect(() => {
    const evaluateViewport = () => {
      const desktop = window.innerWidth >= 960;
      setUse3D(desktop && detectWebGLSupport() && !webglFallbackReason);
    };
    evaluateViewport();
    window.addEventListener('resize', evaluateViewport);
    return () => window.removeEventListener('resize', evaluateViewport);
  }, [webglFallbackReason]);

  return (
    <div aria-label="Example anime memories">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem', maxWidth: '580px', marginLeft: 'auto' }}>
        <span style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
          Start with a memory.
        </span>
        <span className="archive-index" style={{ color: 'var(--text-muted)' }}>
          {activeItem.refCode} {use3D ? '• 3D GALLERY' : ''}
        </span>
      </div>

      {use3D ? (
        <div style={{ maxWidth: '580px', marginLeft: 'auto', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
          {/* Interactive 3D Poster Gallery with immediate static fallback while loading */}
          <div style={{ position: 'relative' }}>
            {!galleryReady && (
              <div data-testid="loading-artwork-fallback" style={{ position: 'relative', zIndex: 2 }}>
                <StaticArtworkShowcase
                  activeItem={activeItem}
                  onSelectExample={onSelectExample}
                  testId="static-loading-fallback"
                />
              </div>
            )}
            <div style={galleryReady ? { position: 'relative' } : { position: 'absolute', inset: 0, opacity: 0, pointerEvents: 'none' }}>
              <DynamicMemoryGallery3D
                items={ARCHIVE_EXAMPLE_MEMORIES}
                selectedId={activeItem.id}
                reducedMotion={reducedMotion}
                onSelectExample={onSelectExample}
                onWebGLUnavailable={(reason) => setWebglFallbackReason(reason)}
                onReady={() => setGalleryReady(true)}
              />
            </div>
          </div>

          {/* Native Keyboard-Accessible Poster Selector */}
          <div
            aria-label="Example memory previews"
            style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '0.5rem' }}
          >
            {ARCHIVE_EXAMPLE_MEMORIES.map((item) => {
              const isSelected = activeItem.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={isSelected}
                  data-testid={`example-artwork-${item.id}`}
                  onClick={() => onSelectExample?.(item)}
                  className={`artwork-preview-item ${isSelected ? 'selected' : ''}`}
                  style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '0.2rem', padding: '0.5rem 0.55rem', transform: 'none' }}
                >
                  <div style={{ fontSize: '0.73rem', fontWeight: 700, color: isSelected ? 'var(--accent-orange-bright)' : 'var(--text-primary)', lineHeight: 1.25 }}>
                    {item.label}
                  </div>
                  <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', width: '100%' }}>
                    {item.title}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Borderless Editorial Caption Strip */}
          <div
            data-testid="featured-artwork"
            style={{
              paddingTop: '0.6rem',
              borderTop: '1px solid var(--border-subtle)'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem', marginBottom: '0.2rem' }}>
              <span style={{ fontSize: '0.94rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                {activeItem.title}
              </span>
              <span className="archive-index" style={{ fontSize: '0.64rem', color: 'var(--text-muted)' }}>
                {activeItem.year}
              </span>
            </div>
            <p
              data-testid="featured-memory-caption"
              style={{ fontSize: '0.8rem', lineHeight: 1.42, color: 'var(--text-secondary)', margin: 0 }}
            >
              {activeItem.caption}
            </p>
          </div>
        </div>
      ) : (
        <StaticArtworkShowcase
          activeItem={activeItem}
          onSelectExample={onSelectExample}
        />
      )}
    </div>
  );
}
