// components/DiscoverHub.jsx
// Archive Exploration: Featured Spotlight driven by user selection (no auto-cycling),
// Horizontal artwork row with Left/Right arrows + keyboard access, and scannable grid toggle.

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Compass, Search, Play, Bookmark, Check, Info, Sparkles, ChevronLeft, ChevronRight, LayoutGrid, Rows } from 'lucide-react';
import { LOCAL_POSTER_FALLBACK, handleImageFallback } from '../lib/image-fallback';
import DetailDrawer from './DetailDrawer';

const COLLECTIONS = [
  { id: 'popular', label: 'Popular Anime' },
  { id: 'top_rated', label: 'Highly Rated' },
  { id: 'trending', label: 'Trending Now' },
  { id: 'older_favorites', label: 'Older Favorites (Pre-2010)' },
  { id: 'by_genre', label: 'Browse by Genre' },
  { id: 'recommendations', label: 'Recommendations' }
];

const GENRES = [
  'Action', 'Adventure', 'Comedy', 'Drama', 'Fantasy',
  'Mystery', 'Psychological', 'Romance', 'Sci-Fi', 'Slice of Life', 'Thriller'
];

export default function DiscoverHub({
  onPlayAnime,
  onSaveToLater,
  onAddToAnimeIKnow,
  animeIKnowUids = [],
  savedForLaterUids = []
}) {
  const [collection, setCollection] = useState('popular');
  const [genre, setGenre] = useState('');
  const [format, setFormat] = useState('');
  const [searchText, setSearchText] = useState('');
  const [recSourceAnime, setRecSourceAnime] = useState({ uid: 'mal:9253', title: 'Steins;Gate' });
  const [items, setItems] = useState([]);
  const [spotlightAnime, setSpotlightAnime] = useState(null);
  const [layoutMode, setLayoutMode] = useState('grid'); // 'grid' | 'row'
  const [meta, setMeta] = useState({ label: 'Popular Anime', metricLabel: '', sourceMode: '', trendingUnavailable: false });
  const [page, setPage] = useState(1);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [activeDrawerAnime, setActiveDrawerAnime] = useState(null);
  const rowScrollRef = useRef(null);

  const loadCollection = useCallback(async (targetPage = 1, append = false) => {
    setIsLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        collection,
        page: String(targetPage),
        perPage: '12'
      });
      if (genre) params.set('genre', genre);
      if (format) params.set('format', format);
      if (searchText.trim()) params.set('search', searchText.trim());
      if (collection === 'recommendations') {
        if (recSourceAnime?.uid) params.set('animeUid', recSourceAnime.uid);
        if (recSourceAnime?.title) params.set('animeTitle', recSourceAnime.title);
      }
      const res = await fetch(`/api/discover?${params.toString()}`);
      const json = await res.json();
      if (!res.ok || !json?.success) throw new Error(json?.error || 'Failed to load discovery catalog.');
      const data = json.data;
      setItems(prev => {
        if (!append) return data.items || [];
        const seen = new Set(prev.map(x => x.uid || x.title));
        const nextNew = (data.items || []).filter(x => !seen.has(x.uid || x.title));
        return [...prev, ...nextNew];
      });
      if (!append && data.items?.length > 0) {
        setSpotlightAnime(data.items[0]);
      }
      setMeta({
        label: data.label || 'Discover Anime',
        metricLabel: data.metricLabel || '',
        sourceMode: data.sourceMode || '',
        trendingUnavailable: Boolean(data.trendingUnavailable)
      });
      setPage(data.page || targetPage);
      setHasNextPage(Boolean(data.hasNextPage));
    } catch (err) {
      setError(err.message || 'Unable to load discovery catalog.');
    } finally {
      setIsLoading(false);
    }
  }, [collection, genre, format, searchText, recSourceAnime]);

  useEffect(() => {
    loadCollection(1, false);
  }, [loadCollection]);

  const scrollRowBy = (dx) => {
    rowScrollRef.current?.scrollBy({ left: dx, behavior: 'smooth' });
  };

  return (
    <div className="fade-in" style={{ maxWidth: '1160px', margin: '0 auto' }}>
      {/* Featured Archive Spotlight (Driven by selection, never auto-cycled) */}
      {spotlightAnime && (
        <section
          key={spotlightAnime.uid || spotlightAnime.id}
          data-testid="discover-spotlight"
          className="archive-panel halftone-band spotlight-crossfade"
          style={{
            marginBottom: '1.25rem',
            display: 'grid',
            gridTemplateColumns: 'minmax(130px, 165px) 1fr',
            gap: '1.25rem',
            alignItems: 'center',
            borderColor: 'rgba(255, 90, 31, 0.35)'
          }}
        >
          <div className="poster-frame" style={{ border: '1px solid var(--border-strong)' }}>
            <img src={spotlightAnime.posterUrl || LOCAL_POSTER_FALLBACK} alt={spotlightAnime.title} onError={handleImageFallback} />
          </div>
          <div>
            <div className="archive-index" style={{ marginBottom: '0.25rem' }}>
              Archive Spotlight • {spotlightAnime.format || 'TV'}{spotlightAnime.year ? ` (${spotlightAnime.year})` : ''}{spotlightAnime.averageScore ? ` • ${spotlightAnime.averageScore}% Score` : ''}
            </div>
            <h2 className="editorial-title" style={{ fontSize: '1.9rem', color: 'var(--text-primary)', margin: '0 0 0.4rem', lineHeight: 1.15 }}>
              {spotlightAnime.title}
            </h2>
            <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: '0.85rem', maxWidth: '720px' }}>
              {(spotlightAnime.synopsis || '').slice(0, 220)}{(spotlightAnime.synopsis || '').length > 220 ? '...' : ''}
            </p>
            <div className="pill-row">
              <button type="button" onClick={() => onPlayAnime?.(spotlightAnime)} className="btn btn-primary" style={{ fontSize: '0.82rem' }}>
                <Play size={13} /> Play This Anime
              </button>
              <button type="button" onClick={() => setActiveDrawerAnime(spotlightAnime)} className="btn btn-secondary" style={{ fontSize: '0.82rem' }}>
                <Info size={13} /> Open Dossier
              </button>
              <button type="button" onClick={() => onSaveToLater?.(spotlightAnime)} className="btn btn-secondary" style={{ fontSize: '0.82rem' }}>
                <Bookmark size={13} /> Save
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Controls & Filters */}
      <div className="archive-panel" style={{ marginBottom: '1.25rem' }}>
        <div className="section-header" style={{ marginBottom: '0.85rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Compass size={20} color="var(--accent-signal-light)" />
            <h2 style={{ fontSize: '1.2rem', fontWeight: 700, margin: 0 }}>Discover Anime</h2>
          </div>
          <div className="pill-row">
            {meta.metricLabel && (
              <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)', background: 'var(--bg-input)', padding: '0.22rem 0.6rem', borderRadius: 'var(--radius-full)', border: '1px solid var(--border-subtle)' }}>
                {meta.metricLabel}
              </span>
            )}
            <button type="button" onClick={() => setLayoutMode('grid')} className={`pill-btn ${layoutMode === 'grid' ? 'active' : ''}`} aria-label="Grid layout">
              <LayoutGrid size={13} /> Grid
            </button>
            <button type="button" onClick={() => setLayoutMode('row')} className={`pill-btn ${layoutMode === 'row' ? 'active' : ''}`} aria-label="Horizontal row layout">
              <Rows size={13} /> Row
            </button>
          </div>
        </div>

        <div className="pill-row" style={{ marginBottom: '0.85rem' }}>
          {COLLECTIONS.map(c => (
            <button
              key={c.id}
              type="button"
              data-testid={`discover-col-${c.id}`}
              onClick={() => {
                setCollection(c.id);
                if (c.id === 'by_genre' && !genre) setGenre('Sci-Fi');
              }}
              className={`pill-btn ${collection === c.id ? 'active' : ''}`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '0.75rem' }}>
          <div style={{ position: 'relative', flex: '1 1 220px' }}>
            <Search size={14} style={{ position: 'absolute', left: '0.7rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Filter or search catalog by title..."
              aria-label="Filter discovery catalog"
              className="input-field"
              style={{ paddingLeft: '2.1rem' }}
            />
          </div>

          <select value={format} onChange={(e) => setFormat(e.target.value)} aria-label="Filter by format" className="input-field" style={{ width: 'auto' }}>
            <option value="">All Formats</option>
            <option value="TV">TV Series</option>
            <option value="MOVIE">Movie</option>
            <option value="OVA">OVA</option>
          </select>

          <select value={genre} onChange={(e) => setGenre(e.target.value)} aria-label="Filter by genre" className="input-field" style={{ width: 'auto' }}>
            <option value="">All Genres</option>
            {GENRES.map(g => <option key={g} value={g}>{g}</option>)}
          </select>
        </div>

        {collection === 'recommendations' && (
          <div className="surface-subcard section-header" style={{ fontSize: '0.8rem' }}>
            <span>
              <Sparkles size={13} style={{ display: 'inline', marginRight: '4px', color: 'var(--accent-signal-light)' }} />
              Recommendations for <strong>{recSourceAnime.title}</strong> — distinguishes metadata similarity from AniList community ratings.
            </span>
            <div className="pill-row">
              {[
                { uid: 'mal:9253', title: 'Steins;Gate' },
                { uid: 'mal:1', title: 'Cowboy Bebop' },
                { uid: 'mal:1535', title: 'Death Note' },
                { uid: 'mal:52991', title: 'Frieren' }
              ].map(preset => (
                <button
                  key={preset.uid}
                  type="button"
                  onClick={() => setRecSourceAnime(preset)}
                  className={`pill-btn ${recSourceAnime.title === preset.title ? 'accent' : ''}`}
                >
                  {preset.title}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="panel" style={{ borderColor: 'var(--danger-border)', color: 'var(--danger-text)', marginBottom: '1rem' }}>
          {error}
        </div>
      )}

      {layoutMode === 'row' && items.length > 0 && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.4rem', marginBottom: '0.5rem' }}>
          <button type="button" onClick={() => scrollRowBy(-420)} className="btn btn-secondary" style={{ padding: '0.35rem 0.65rem' }} aria-label="Scroll archive row left">
            <ChevronLeft size={16} />
          </button>
          <button type="button" onClick={() => scrollRowBy(420)} className="btn btn-secondary" style={{ padding: '0.35rem 0.65rem' }} aria-label="Scroll archive row right">
            <ChevronRight size={16} />
          </button>
        </div>
      )}

      {/* Artwork Grid or Horizontal Scrollable Row */}
      <div
        ref={rowScrollRef}
        className={layoutMode === 'grid' ? 'poster-grid' : ''}
        style={layoutMode === 'row' ? { display: 'flex', gap: '1rem', overflowX: 'auto', paddingBottom: '0.75rem', scrollSnapType: 'x mandatory' } : undefined}
      >
        {items.map((item, idx) => {
          const isKnown = animeIKnowUids.includes(item.uid);
          const isSaved = savedForLaterUids.includes(item.uid);
          const isSpotlight = spotlightAnime?.uid === item.uid;
          return (
            <article
              key={item.uid || idx}
              className="panel card-interactive"
              style={{
                padding: '0.7rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
                minWidth: layoutMode === 'row' ? '210px' : undefined,
                scrollSnapAlign: layoutMode === 'row' ? 'start' : undefined,
                borderColor: isSpotlight ? 'var(--accent-signal)' : undefined
              }}
            >
              <button
                type="button"
                aria-pressed={isSpotlight}
                onClick={() => setSpotlightAnime(item)}
                className="discover-cover-btn"
                aria-label={`Select ${item.title} for spotlight`}
              >
                <div className="poster-frame">
                  <img src={item.posterUrl || LOCAL_POSTER_FALLBACK} alt={item.title} loading="lazy" onError={handleImageFallback} />
                  {item.averageScore && (
                    <span style={{ position: 'absolute', top: '8px', right: '8px', background: 'rgba(9,11,17,0.88)', color: 'var(--accent-signal-light)', padding: '0.16rem 0.45rem', borderRadius: '4px', fontSize: '0.7rem', fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
                      {item.averageScore}%
                    </span>
                  )}
                </div>
              </button>

              <div style={{ flex: 1 }}>
                <h3 style={{ fontSize: '0.92rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 0.2rem', lineHeight: 1.3 }}>
                  {item.title}
                </h3>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: '0.35rem' }}>
                  {item.format || 'TV'}{item.year ? ` • ${item.year}` : ''}{item.studio ? ` • ${item.studio}` : ''}
                </div>
                {item.reason && (
                  <p style={{ fontSize: '0.72rem', color: 'var(--accent-signal-light)', lineHeight: 1.35, marginBottom: '0.35rem' }}>
                    {item.reason}
                  </p>
                )}
              </div>

              <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap', paddingTop: '0.35rem', borderTop: '1px solid var(--border-subtle)' }}>
                <button type="button" onClick={() => onPlayAnime?.(item)} className="btn btn-primary" style={{ fontSize: '0.72rem', padding: '0.28rem 0.55rem', flex: '1 1 auto' }}>
                  <Play size={11} /> Play
                </button>
                <button type="button" onClick={() => onAddToAnimeIKnow?.(item)} className="btn btn-secondary" style={{ fontSize: '0.71rem', padding: '0.28rem 0.48rem' }}>
                  <Check size={11} /> {isKnown ? 'Known' : 'Know'}
                </button>
                <button type="button" onClick={() => onSaveToLater?.(item)} className="btn btn-secondary" style={{ fontSize: '0.71rem', padding: '0.28rem 0.48rem' }}>
                  <Bookmark size={11} /> {isSaved ? 'Saved' : 'Save'}
                </button>
                <button type="button" onClick={() => setActiveDrawerAnime(item)} className="btn btn-ghost" style={{ fontSize: '0.71rem', padding: '0.28rem 0.42rem' }} aria-label={`Dossier for ${item.title}`}>
                  <Info size={13} />
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {hasNextPage && (
        <div style={{ textAlign: 'center', marginTop: '1.25rem' }}>
          <button type="button" disabled={isLoading} onClick={() => loadCollection(page + 1, true)} className="btn btn-secondary" style={{ padding: '0.55rem 1.4rem', fontSize: '0.85rem' }}>
            {isLoading ? 'Loading...' : 'Load More Anime'}
          </button>
        </div>
      )}

      {activeDrawerAnime && (
        <DetailDrawer
          anime={activeDrawerAnime}
          onClose={() => setActiveDrawerAnime(null)}
          onPlayThisAnime={(a) => {
            setActiveDrawerAnime(null);
            onPlayAnime?.(a);
          }}
          onSaveToLater={onSaveToLater}
          onAddToAnimeIKnow={onAddToAnimeIKnow}
          onOpenAnimeDetails={(rel) => setActiveDrawerAnime(rel)}
        />
      )}
    </div>
  );
}
