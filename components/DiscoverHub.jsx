// components/DiscoverHub.jsx
// Cinematic Editorial Discover Experience:
// Full-bleed featured stage with artwork-derived accents, selectable cover rail (no auto-cycling),
// asymmetric editorial spreads, and borderless filter/grid/row browsing.

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Search, Play, Bookmark, Check, Info, Sparkles, ChevronLeft, ChevronRight, LayoutGrid, Rows, Box, Move } from 'lucide-react';
import { LOCAL_POSTER_FALLBACK, handleImageFallback } from '../lib/image-fallback';
import { deriveArtworkAccent } from '../lib/artwork-accent';
import DetailDrawer from './DetailDrawer';
import DiscoverSpatialGallery from './DiscoverSpatialGallery';
import AgentWorkspace from './AgentWorkspace';

const COLLECTIONS = [
  { id: 'popular', label: 'Popular' },
  { id: 'top_rated', label: 'Highly Rated' },
  { id: 'trending', label: 'Trending Now' },
  { id: 'older_favorites', label: 'Classics (Pre-2010)' },
  { id: 'by_genre', label: 'By Genre' },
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
  onAddToChallengePool,
  initialLikedAnime = [],
  reducedMotion = false,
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
  const [layoutMode, setLayoutMode] = useState('grid'); // 'grid' | 'explore' | 'canvas' | 'row'
  const [meta, setMeta] = useState({ label: 'Popular Anime', metricLabel: '', sourceMode: '', trendingUnavailable: false });
  const [page, setPage] = useState(1);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [activeDrawerAnime, setActiveDrawerAnime] = useState(null);
  const rowScrollRef = useRef(null);

  // "Find my next anime" Agent Recommender state
  const [showAgentFinder, setShowAgentFinder] = useState(initialLikedAnime.length > 0);
  const [likedInput, setLikedInput] = useState(initialLikedAnime.map(a => a.title).filter(Boolean).join(', '));
  const [dislikedInput, setDislikedInput] = useState('');
  const [recStatus, setRecStatus] = useState('idle');
  const [recTrace, setRecTrace] = useState(null);
  const [recResults, setRecResults] = useState([]);
  const [recAccepted, setRecAccepted] = useState(false);
  const recAbortRef = useRef(null);
  const recReqSeqRef = useRef(0);

  useEffect(() => {
    if (initialLikedAnime.length > 0) {
      setLikedInput(initialLikedAnime.map(a => a.title).filter(Boolean).join(', '));
      setShowAgentFinder(true);
    }
  }, [initialLikedAnime]);

  const runFindNextAnime = async () => {
    const reqId = ++recReqSeqRef.current;
    if (recAbortRef.current) recAbortRef.current.abort();
    const controller = new AbortController();
    recAbortRef.current = controller;

    setRecStatus('running');
    setRecAccepted(false);

    const likedTitles = likedInput.split(',').map(s => s.trim()).filter(Boolean);
    const dislikedTitles = dislikedInput.split(',').map(s => s.trim()).filter(Boolean);

    try {
      const res = await fetch('/api/agent/recommend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          likedTitles,
          dislikedTitles,
          preferredGenres: genre ? [genre] : [],
          format,
          maxResults: 5
        })
      });
      const json = await res.json();
      if (reqId !== recReqSeqRef.current) return;
      if (!res.ok || !json?.success || !json?.data) {
        setRecStatus('failed');
        return;
      }
      const recs = json.data.recommendations || [];
      setRecResults(recs);
      setRecTrace(json.data.collaborationTrace || null);
      setRecStatus(recs.length > 0 ? 'completed' : 'unresolved');
    } catch (err) {
      if (err?.name === 'AbortError' || reqId !== recReqSeqRef.current) return;
      setRecStatus('failed');
    }
  };

  const cancelFindNextAnime = () => {
    recReqSeqRef.current += 1;
    if (recAbortRef.current) recAbortRef.current.abort();
    setRecStatus('cancelled');
  };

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

  const spotlightAccent = deriveArtworkAccent(spotlightAnime);
  const leadItem = items[0] || null;
  const sideItems = items.slice(1, 3);
  const galleryItems = layoutMode === 'grid' && items.length >= 3 ? items.slice(3) : items;

  const renderPosterActions = (item, compact = false) => {
    const isKnown = animeIKnowUids.includes(item.uid);
    const isSaved = savedForLaterUids.includes(item.uid);
    return (
      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onPlayAnime?.(item); }}
          className="btn btn-primary"
          style={{ fontSize: '0.73rem', padding: compact ? '0.26rem 0.6rem' : '0.32rem 0.72rem' }}
        >
          <Play size={11} /> Challenge
        </button>
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onSaveToLater?.(item); }}
          className="btn btn-ghost"
          style={{ fontSize: '0.72rem', padding: '0.26rem 0.5rem' }}
        >
          <Bookmark size={11} /> {isSaved ? 'Saved' : 'Save'}
        </button>
        {!compact && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onAddToAnimeIKnow?.(item); }}
            className="btn btn-ghost"
            style={{ fontSize: '0.72rem', padding: '0.26rem 0.5rem' }}
          >
            <Check size={11} /> {isKnown ? 'Known' : 'Know'}
          </button>
        )}
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); setActiveDrawerAnime(item); }}
          className="btn btn-ghost"
          style={{ fontSize: '0.72rem', padding: '0.26rem 0.45rem' }}
          aria-label={`Dossier for ${item.title}`}
        >
          <Info size={13} />
        </button>
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* 1. Cinematic Featured Stage */}
      {spotlightAnime && (
        <section
          key={spotlightAnime.uid || spotlightAnime.id || spotlightAnime.title}
          data-testid="discover-spotlight"
          aria-label="Featured Anime Stage"
          className="cinematic-stage spotlight-crossfade"
          style={{
            '--artwork-accent': spotlightAccent.hex,
            backgroundImage: `radial-gradient(circle at 80% 20%, ${spotlightAccent.soft}, transparent 52%), radial-gradient(circle at 15% 85%, ${spotlightAccent.secondary}, transparent 48%)`
          }}
        >
          <div className="cinematic-backdrop-layer" aria-hidden="true">
            <img
              src={spotlightAnime.bannerImage || spotlightAnime.posterUrl || LOCAL_POSTER_FALLBACK}
              alt=""
              className="cinematic-backdrop-img"
              onError={handleImageFallback}
            />
          </div>
          <div className="cinematic-backdrop-scrim" aria-hidden="true" />

          <div className="cinematic-stage-grid">
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                <span className="archive-index" style={{ color: spotlightAccent.hex }}>
                  Featured Archive // {meta.label}
                </span>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                  {[spotlightAnime.format || 'TV', spotlightAnime.year, spotlightAnime.averageScore ? `${spotlightAnime.averageScore}%` : null].filter(Boolean).join(' • ')}
                </span>
              </div>

              <h2 className="cinematic-display-title">
                {spotlightAnime.title}
              </h2>

              {spotlightAnime.synopsis && (
                <p style={{ fontSize: '0.94rem', color: 'var(--text-secondary)', lineHeight: 1.55, maxWidth: '58ch', margin: '0 0 1.25rem' }}>
                  {spotlightAnime.synopsis.slice(0, 210)}{spotlightAnime.synopsis.length > 210 ? '...' : ''}
                </p>
              )}

              <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={() => onPlayAnime?.(spotlightAnime)}
                  className="btn btn-primary"
                  style={{ padding: '0.62rem 1.25rem', fontSize: '0.88rem' }}
                >
                  <Play size={14} /> Start Challenge
                </button>
                <button
                  type="button"
                  onClick={() => setActiveDrawerAnime(spotlightAnime)}
                  className="btn btn-secondary"
                  style={{ padding: '0.6rem 1.1rem', fontSize: '0.85rem' }}
                >
                  <Info size={14} /> Open Dossier
                </button>
                <button
                  type="button"
                  onClick={() => onSaveToLater?.(spotlightAnime)}
                  className="btn btn-ghost"
                  style={{ padding: '0.58rem 0.9rem', fontSize: '0.82rem' }}
                >
                  <Bookmark size={14} /> {savedForLaterUids.includes(spotlightAnime.uid) ? 'Saved' : 'Save'}
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveDrawerAnime(spotlightAnime)}
              className="cinematic-poster-float"
              style={{ border: 'none', padding: 0, cursor: 'pointer', background: 'transparent' }}
              aria-label={`Inspect ${spotlightAnime.title} dossier`}
            >
              <img
                src={spotlightAnime.posterUrl || LOCAL_POSTER_FALLBACK}
                alt={spotlightAnime.title}
                onError={handleImageFallback}
              />
            </button>
          </div>
        </section>
      )}

      {/* 2. Selectable Cover Rail (updates featured stage without auto-cycling) */}
      {items.length > 1 && (
        <section aria-label="Featured selection rail">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '0.15rem' }}>
            <span className="archive-index">Select a cover to focus stage</span>
            <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
              {items.length} loaded titles
            </span>
          </div>
          <div className="editorial-rail">
            {items.map((item, idx) => {
              const isSelected = spotlightAnime?.uid === item.uid;
              return (
                <button
                  key={`rail-${item.uid || idx}`}
                  type="button"
                  onClick={() => setSpotlightAnime(item)}
                  aria-pressed={isSelected}
                  className="editorial-rail-card"
                  style={{ '--artwork-accent': spotlightAccent.hex }}
                >
                  <div className="editorial-rail-poster">
                    <img src={item.posterUrl || LOCAL_POSTER_FALLBACK} alt={item.title} loading="lazy" onError={handleImageFallback} />
                  </div>
                  <div style={{ fontSize: '0.76rem', fontWeight: isSelected ? 700 : 500, color: isSelected ? 'var(--text-primary)' : 'var(--text-secondary)', marginTop: '0.4rem', lineHeight: 1.25, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                    {item.title}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. Borderless Editorial Filter & Collection Bar */}
      <div className="editorial-filter-bar">
        <div className="section-header" style={{ gap: '0.75rem' }}>
          <div className="pill-row">
            <button
              type="button"
              data-testid="toggle-find-next-anime-btn"
              onClick={() => setShowAgentFinder(s => !s)}
              className={`pill-btn ${showAgentFinder ? 'accent' : ''}`}
            >
              <Sparkles size={13} /> Find my next anime
            </button>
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

          <div className="pill-row">
            {meta.metricLabel && (
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                {meta.metricLabel}
              </span>
            )}
            <button type="button" data-testid="discover-mode-grid" onClick={() => setLayoutMode('grid')} className={`pill-btn ${layoutMode === 'grid' ? 'active' : ''}`} aria-label="Grid layout">
              <LayoutGrid size={13} /> Grid
            </button>
            <button type="button" data-testid="discover-mode-explore" onClick={() => setLayoutMode('explore')} className={`pill-btn ${layoutMode === 'explore' ? 'active' : ''}`} aria-label="Explore 3D depth gallery">
              <Box size={13} /> Explore
            </button>
            <button type="button" data-testid="discover-mode-canvas" onClick={() => setLayoutMode('canvas')} className={`pill-btn ${layoutMode === 'canvas' ? 'active' : ''}`} aria-label="Spatial Canvas pan and zoom">
              <Move size={13} /> Canvas
            </button>
            <button type="button" data-testid="discover-mode-row" onClick={() => setLayoutMode('row')} className={`pill-btn ${layoutMode === 'row' ? 'active' : ''}`} aria-label="Horizontal row layout">
              <Rows size={13} /> Row
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: '420px' }}>
            <Search size={14} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Filter or search catalog by title..."
              aria-label="Filter discovery catalog"
              className="input-field"
              style={{ paddingLeft: '2.2rem', borderRadius: '999px' }}
            />
          </div>

          <select value={format} onChange={(e) => setFormat(e.target.value)} aria-label="Filter by format" className="input-field" style={{ width: 'auto', borderRadius: '999px' }}>
            <option value="">All Formats</option>
            <option value="TV">TV Series</option>
            <option value="MOVIE">Movie</option>
            <option value="OVA">OVA</option>
          </select>

          <select value={genre} onChange={(e) => setGenre(e.target.value)} aria-label="Filter by genre" className="input-field" style={{ width: 'auto', borderRadius: '999px' }}>
            <option value="">All Genres</option>
            {GENRES.map(g => <option key={g} value={g}>{g}</option>)}
          </select>
        </div>

        {collection === 'recommendations' && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem', fontSize: '0.8rem', paddingTop: '0.25rem' }}>
            <span style={{ color: 'var(--text-secondary)' }}>
              <Sparkles size={13} style={{ display: 'inline', marginRight: '4px', color: 'var(--accent-signal-light)' }} />
              Recommendations for <strong style={{ color: 'var(--text-primary)' }}>{recSourceAnime.title}</strong> — metadata similarity &amp; AniList community pairings.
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
        <div className="panel" style={{ borderColor: 'var(--danger-border)', color: 'var(--danger-text)' }}>
          {error}
        </div>
      )}

      {/* Agent-Led "Find my next anime" Workspace */}
      {showAgentFinder && (
        <div data-testid="discover-agent-finder-panel" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              type="text"
              value={likedInput}
              onChange={(e) => setLikedInput(e.target.value)}
              placeholder="Liked anime (comma-separated, e.g. Steins;Gate, Cowboy Bebop)"
              aria-label="Liked anime titles"
              className="input-field"
              style={{ flex: '1 1 240px', borderRadius: '999px' }}
            />
            <input
              type="text"
              value={dislikedInput}
              onChange={(e) => setDislikedInput(e.target.value)}
              placeholder="Avoid / disliked titles..."
              aria-label="Disliked anime titles"
              className="input-field"
              style={{ flex: '1 1 180px', borderRadius: '999px' }}
            />
          </div>

          <AgentWorkspace
            testId="discover-agent-workspace"
            taskTitle="Find My Next Anime (Preference Planner • Researcher • Reviewer)"
            taskDescription="Agents plan criteria from your likes/exclusions, search catalog records, review fit/diversity, and revise weak picks."
            constraintsSummary={`Liked: ${likedInput || 'Auto'} • Avoid: ${dislikedInput || 'None'} • Genre: ${genre || 'Any'} • Format: ${format || 'Any'}`}
            status={recStatus}
            activeStageLabel="Planning preferences, searching catalog & reviewing fit"
            trace={recTrace}
            accepted={recAccepted}
            startLabel="Find my next anime"
            onStart={runFindNextAnime}
            onCancel={cancelFindNextAnime}
            onAccept={() => setRecAccepted(true)}
            onRetry={runFindNextAnime}
          />

          {recResults.length > 0 && (
            <div data-testid="discover-agent-recommendations" className="editorial-gallery-grid" style={{ marginBottom: '0.75rem' }}>
              {recResults.map((rec, idx) => (
                <article key={`ag-rec-${rec.uid || idx}`} className="surface-subcard" style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.66rem', color: 'var(--accent-signal-light)' }}>
                    AGENT PICK 0{idx + 1}
                  </div>
                  <strong style={{ fontSize: '0.94rem', color: 'var(--text-primary)' }}>{rec.title}</strong>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', flex: 1 }}>{rec.reason}</div>
                  {renderPosterActions(rec, true)}
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4. Shared Spatial 3D Views ('explore' | 'canvas') */}
      {(layoutMode === 'explore' || layoutMode === 'canvas') && (
        <DiscoverSpatialGallery
          items={items}
          spatialMode={layoutMode}
          focusedAnime={spotlightAnime}
          reducedMotion={reducedMotion}
          onSelectAnime={(item) => setSpotlightAnime(item)}
          onPlayAnime={onPlayAnime}
          onOpenDossier={(item) => setActiveDrawerAnime(item)}
          onSaveToLater={onSaveToLater}
          onAddToChallengePool={onAddToChallengePool}
          savedForLaterUids={savedForLaterUids}
        />
      )}

      {/* 5. Varied-Scale Editorial Spread (in Grid mode when >= 3 items) */}
      {layoutMode === 'grid' && leadItem && sideItems.length === 2 && (
        <section aria-label="Editorial collection spread" className="editorial-spread-lead">
          <div
            className="editorial-feature-plate"
            style={{ cursor: 'default' }}
          >
            <img src={leadItem.bannerImage || leadItem.posterUrl || LOCAL_POSTER_FALLBACK} alt={leadItem.title} className="plate-bg" onError={handleImageFallback} />
            <div className="editorial-feature-scrim">
              <div className="archive-index" style={{ marginBottom: '0.25rem' }}>
                01 // Lead Pick • {leadItem.year || 'Catalog'}{leadItem.averageScore ? ` • ${leadItem.averageScore}%` : ''}
              </div>
              <h3 className="editorial-title" style={{ fontSize: '2.1rem', lineHeight: 1.05, margin: '0 0 0.45rem', color: 'var(--text-primary)' }}>
                {leadItem.title}
              </h3>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', margin: '0 0 0.85rem', maxWidth: '46ch' }}>
                {(leadItem.synopsis || '').slice(0, 125)}{(leadItem.synopsis || '').length > 125 ? '...' : ''}
              </p>
              <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  aria-pressed={spotlightAnime?.uid === leadItem.uid}
                  onClick={() => setSpotlightAnime(leadItem)}
                  className="discover-cover-btn btn btn-secondary"
                  style={{ fontSize: '0.73rem', padding: '0.3rem 0.65rem' }}
                  aria-label={`Select ${leadItem.title} for spotlight`}
                >
                  Focus Stage
                </button>
                {renderPosterActions(leadItem, true)}
              </div>
            </div>
          </div>

          <div className="editorial-stack-pair">
            {sideItems.map((item, sIdx) => (
              <div key={`side-${item.uid || sIdx}`} className="editorial-side-plate" style={{ cursor: 'default' }}>
                <button
                  type="button"
                  aria-pressed={spotlightAnime?.uid === item.uid}
                  onClick={() => setSpotlightAnime(item)}
                  className="discover-cover-btn"
                  aria-label={`Select ${item.title} for spotlight`}
                  style={{ padding: 0, border: 'none', background: 'transparent', cursor: 'pointer' }}
                >
                  <div style={{ aspectRatio: '2 / 3', borderRadius: '8px', overflow: 'hidden' }}>
                    <img src={item.posterUrl || LOCAL_POSTER_FALLBACK} alt={item.title} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} onError={handleImageFallback} />
                  </div>
                </button>
                <div style={{ minWidth: 0 }}>
                  <div className="archive-index" style={{ marginBottom: '0.2rem' }}>
                    0{sIdx + 2} // {item.format || 'TV'}{item.year ? ` • ${item.year}` : ''}
                  </div>
                  <h3 style={{ fontSize: '1.05rem', fontWeight: 700, margin: '0 0 0.25rem', color: 'var(--text-primary)' }}>
                    {item.title}
                  </h3>
                  {item.reason && (
                    <p style={{ fontSize: '0.73rem', color: 'var(--accent-signal-light)', margin: '0 0 0.45rem' }}>{item.reason}</p>
                  )}
                  {renderPosterActions(item, true)}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 5. Row Arrows (Row mode only) */}
      {layoutMode === 'row' && items.length > 0 && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.4rem' }}>
          <button type="button" onClick={() => scrollRowBy(-420)} className="btn btn-secondary" style={{ padding: '0.35rem 0.65rem' }} aria-label="Scroll archive row left">
            <ChevronLeft size={16} />
          </button>
          <button type="button" onClick={() => scrollRowBy(420)} className="btn btn-secondary" style={{ padding: '0.35rem 0.65rem' }} aria-label="Scroll archive row right">
            <ChevronRight size={16} />
          </button>
        </div>
      )}

      {/* 6. Gallery Grid or Horizontal Scrollable Row */}
      {(layoutMode === 'grid' || layoutMode === 'row') && (
      <div
        ref={rowScrollRef}
        className={layoutMode === 'grid' ? 'editorial-gallery-grid' : ''}
        style={layoutMode === 'row' ? { display: 'flex', gap: '1.15rem', overflowX: 'auto', paddingBottom: '0.75rem', scrollSnapType: 'x mandatory' } : undefined}
      >
        {galleryItems.map((item, idx) => {
          const isSpotlight = spotlightAnime?.uid === item.uid;
          return (
            <article
              key={item.uid || idx}
              className="editorial-poster-card"
              style={{
                minWidth: layoutMode === 'row' ? '200px' : undefined,
                scrollSnapAlign: layoutMode === 'row' ? 'start' : undefined,
                cursor: 'default'
              }}
            >
              <button
                type="button"
                aria-pressed={isSpotlight}
                onClick={() => setSpotlightAnime(item)}
                className="discover-cover-btn"
                aria-label={`Select ${item.title} for spotlight`}
              >
                <div className="poster-frame" style={{ borderRadius: '12px', boxShadow: isSpotlight ? '0 0 0 2px var(--accent-signal), 0 18px 40px rgba(0,0,0,0.7)' : '0 14px 32px rgba(0,0,0,0.55)' }}>
                  <img src={item.posterUrl || LOCAL_POSTER_FALLBACK} alt={item.title} loading="lazy" onError={handleImageFallback} />
                  {item.averageScore && (
                    <span style={{ position: 'absolute', top: '8px', right: '8px', background: 'rgba(9,11,17,0.86)', color: 'var(--accent-signal-light)', padding: '0.16rem 0.45rem', borderRadius: '4px', fontSize: '0.7rem', fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
                      {item.averageScore}%
                    </span>
                  )}
                </div>
              </button>

              <div style={{ flex: 1 }}>
                <h3 style={{ fontSize: '0.94rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 0.15rem', lineHeight: 1.28 }}>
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

              {renderPosterActions(item, true)}
            </article>
          );
        })}
      </div>
      )}

      {hasNextPage && (
        <div style={{ textAlign: 'center', marginTop: '0.5rem' }}>
          <button type="button" disabled={isLoading} onClick={() => loadCollection(page + 1, true)} className="btn btn-secondary" style={{ padding: '0.6rem 1.6rem', fontSize: '0.85rem', borderRadius: '999px' }}>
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
