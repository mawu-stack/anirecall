// components/DiscoverHub.jsx
import React, { useState, useEffect, useCallback } from 'react';
import { Compass, Search, Play, Bookmark, Check, Info, Sparkles } from 'lucide-react';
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
  const [meta, setMeta] = useState({ label: 'Popular Anime', metricLabel: '', sourceMode: '', trendingUnavailable: false });
  const [page, setPage] = useState(1);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [activeDrawerAnime, setActiveDrawerAnime] = useState(null);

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

  return (
    <div className="fade-in" style={{ maxWidth: '1120px', margin: '0 auto' }}>
      <div className="panel" style={{ marginBottom: '1.25rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.9rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Compass size={22} color="var(--accent-cyan)" />
            <h2 style={{ fontSize: '1.3rem', fontWeight: 800, margin: 0 }}>Discover Anime</h2>
          </div>
          {meta.metricLabel && (
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', background: 'var(--bg-input)', padding: '0.25rem 0.6rem', borderRadius: 'var(--radius-full)', border: '1px solid var(--border-subtle)' }}>
              {meta.metricLabel}
            </span>
          )}
        </div>

        {/* Collection Tabs */}
        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', marginBottom: '0.9rem' }}>
          {COLLECTIONS.map(c => (
            <button
              key={c.id}
              type="button"
              data-testid={`discover-col-${c.id}`}
              onClick={() => {
                setCollection(c.id);
                if (c.id === 'by_genre' && !genre) setGenre('Sci-Fi');
              }}
              className="btn btn-secondary"
              style={{
                fontSize: '0.78rem',
                padding: '0.35rem 0.75rem',
                background: collection === c.id ? 'var(--accent-violet)' : 'var(--bg-input)',
                color: collection === c.id ? '#fff' : 'var(--text-secondary)',
                border: '1px solid var(--border-subtle)'
              }}
            >
              {c.label}
            </button>
          ))}
        </div>

        {/* Filters */}
        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '0.75rem' }}>
          <div style={{ position: 'relative', flex: '1 1 220px' }}>
            <Search size={14} style={{ position: 'absolute', left: '0.7rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Filter or search catalog by title..."
              aria-label="Filter discovery catalog"
              style={{
                width: '100%',
                background: 'var(--bg-input)',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-md)',
                padding: '0.45rem 0.75rem 0.45rem 2.1rem',
                color: 'var(--text-primary)',
                fontSize: '0.84rem'
              }}
            />
          </div>

          <select
            value={format}
            onChange={(e) => setFormat(e.target.value)}
            aria-label="Filter by format"
            style={{ background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '0.45rem 0.65rem', color: 'var(--text-primary)', fontSize: '0.82rem' }}
          >
            <option value="">All Formats</option>
            <option value="TV">TV Series</option>
            <option value="MOVIE">Movie</option>
            <option value="OVA">OVA</option>
          </select>

          <select
            value={genre}
            onChange={(e) => setGenre(e.target.value)}
            aria-label="Filter by genre"
            style={{ background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '0.45rem 0.65rem', color: 'var(--text-primary)', fontSize: '0.82rem' }}
          >
            <option value="">All Genres</option>
            {GENRES.map(g => <option key={g} value={g}>{g}</option>)}
          </select>
        </div>

        {collection === 'recommendations' && (
          <div style={{ background: 'var(--bg-input)', padding: '0.65rem 0.85rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <span>
              <Sparkles size={13} style={{ display: 'inline', marginRight: '4px', color: 'var(--accent-cyan)' }} />
              Recommendations for <strong>{recSourceAnime.title}</strong> — distinguishes metadata similarity from AniList community ratings.
            </span>
            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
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
                  className="btn btn-ghost"
                  style={{ fontSize: '0.72rem', padding: '0.2rem 0.5rem', border: recSourceAnime.title === preset.title ? '1px solid var(--accent-cyan)' : '1px solid var(--border-subtle)' }}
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

      {/* Artwork-First Poster Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(215px, 1fr))', gap: '1.1rem' }}>
        {items.map((item, idx) => {
          const isKnown = animeIKnowUids.includes(item.uid);
          const isSaved = savedForLaterUids.includes(item.uid);
          return (
            <article key={item.uid || idx} className="panel card-interactive" style={{ padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
              <button
                type="button"
                onClick={() => setActiveDrawerAnime(item)}
                style={{ border: 'none', padding: 0, background: 'transparent', cursor: 'pointer', position: 'relative', borderRadius: 'var(--radius-sm)', overflow: 'hidden' }}
                aria-label={`Inspect ${item.title}`}
              >
                <img
                  src={item.posterUrl || LOCAL_POSTER_FALLBACK}
                  alt={item.title}
                  onError={handleImageFallback}
                  style={{ width: '100%', height: '275px', objectFit: 'cover', display: 'block', borderRadius: 'var(--radius-sm)' }}
                />
                {item.averageScore && (
                  <span style={{ position: 'absolute', top: '8px', right: '8px', background: 'rgba(11,15,25,0.85)', color: 'var(--accent-cyan)', padding: '0.18rem 0.45rem', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 700 }}>
                    {item.averageScore}% Score
                  </span>
                )}
              </button>

              <div style={{ flex: 1 }}>
                <h3 style={{ fontSize: '0.94rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 0.2rem', lineHeight: 1.3 }}>
                  {item.title}
                </h3>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginBottom: '0.35rem' }}>
                  {item.format || 'TV'}{item.year ? ` • ${item.year}` : ''}{item.studio ? ` • ${item.studio}` : ''}
                </div>
                {item.reason && (
                  <p style={{ fontSize: '0.73rem', color: 'var(--accent-cyan)', lineHeight: 1.35, marginBottom: '0.35rem' }}>
                    {item.reason}
                  </p>
                )}
                <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap' }}>
                  {(item.genres || []).slice(0, 3).map(g => (
                    <span key={g} style={{ fontSize: '0.67rem', background: 'var(--bg-input)', color: 'var(--text-secondary)', padding: '0.12rem 0.4rem', borderRadius: '4px', border: '1px solid var(--border-subtle)' }}>
                      {g}
                    </span>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', paddingTop: '0.35rem', borderTop: '1px solid var(--border-subtle)' }}>
                <button
                  type="button"
                  onClick={() => onPlayAnime?.(item)}
                  className="btn btn-primary"
                  style={{ fontSize: '0.73rem', padding: '0.3rem 0.55rem', flex: '1 1 auto' }}
                >
                  <Play size={12} /> Play
                </button>
                <button
                  type="button"
                  onClick={() => onAddToAnimeIKnow?.(item)}
                  className="btn btn-secondary"
                  style={{ fontSize: '0.72rem', padding: '0.3rem 0.5rem' }}
                  title="Add to Anime I Know pool"
                >
                  <Check size={12} /> {isKnown ? 'Known' : 'Know'}
                </button>
                <button
                  type="button"
                  onClick={() => onSaveToLater?.(item)}
                  className="btn btn-secondary"
                  style={{ fontSize: '0.72rem', padding: '0.3rem 0.5rem' }}
                  title="Save for later"
                >
                  <Bookmark size={12} /> {isSaved ? 'Saved' : 'Save'}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDrawerAnime(item)}
                  className="btn btn-ghost"
                  style={{ fontSize: '0.72rem', padding: '0.3rem 0.45rem' }}
                  aria-label={`Details for ${item.title}`}
                >
                  <Info size={13} />
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {hasNextPage && (
        <div style={{ textAlign: 'center', marginTop: '1.25rem' }}>
          <button
            type="button"
            disabled={isLoading}
            onClick={() => loadCollection(page + 1, true)}
            className="btn btn-secondary"
            style={{ padding: '0.55rem 1.4rem', fontSize: '0.85rem' }}
          >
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
