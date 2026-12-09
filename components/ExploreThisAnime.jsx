// components/ExploreThisAnime.jsx
// Shared post-reveal & detail-drawer discovery component:
// Music from the anime (verified Jikan OP/ED metadata, spoiler-aware),
// Explained recommendations (metadata similarity vs. community), and Related characters.

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Music, Sparkles, Users, ExternalLink, Bookmark, Play, ChevronDown, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { LOCAL_POSTER_FALLBACK, handleImageFallback } from '../lib/image-fallback';
import { normalizeAnswerText } from '../lib/game-security';
import { parseThemeEntry, buildThemeSearchQuery } from '../lib/external-resources';

const clientThemeCache = new Map();
const MAX_THEME_RETRIES = 3;

export function buildSongSearchQuery(animeTitle, rawTheme = '') {
  return buildThemeSearchQuery(animeTitle, rawTheme);
}

export default function ExploreThisAnime({
  animeUid = '',
  animeTitle = '',
  malId = null,
  spoilerOptIn = false,
  initialDetails = null,
  onSaveForLater,
  onPlayFromAnime,
  onChallengeCharacter,
  onOpenAnimeDetails,
  defaultExpanded = false
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [details, setDetails] = useState(initialDetails);
  const [loading, setLoading] = useState(false);
  const [themeState, setThemeState] = useState({ status: 'idle', data: null });
  const [themeRetryCount, setThemeRetryCount] = useState(0);
  const [showLaterThemes, setShowLaterThemes] = useState(Boolean(spoilerOptIn));
  const [selectedCharIdx, setSelectedCharIdx] = useState(0);
  const themeReqSeqRef = useRef(0);
  const themeAbortRef = useRef(null);

  useEffect(() => {
    setSelectedCharIdx(0);
    setThemeRetryCount(0);
    setShowLaterThemes(Boolean(spoilerOptIn));
  }, [animeUid, animeTitle, malId, spoilerOptIn]);

  useEffect(() => {
    if (initialDetails) {
      setDetails(initialDetails);
      return;
    }
    setDetails(null);
    if (!expanded || (!animeUid && !animeTitle)) return;
    let active = true;
    const controller = new AbortController();
    setLoading(true);
    const param = animeUid ? `uid=${encodeURIComponent(animeUid)}` : `title=${encodeURIComponent(animeTitle)}`;
    fetch(`/api/anime/details?${param}`, { signal: controller.signal })
      .then(r => r.json())
      .then(json => {
        if (active && json?.success && json?.data) setDetails(json.data);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [expanded, animeUid, animeTitle, initialDetails]);

  const effectiveMalId = malId || details?.malId || initialDetails?.malId || null;
  const effectiveUid = animeUid || details?.uid || initialDetails?.uid || '';
  const effectiveTitle = details?.title || initialDetails?.title || animeTitle || '';
  const themeCacheKey = effectiveMalId ? `mal:${effectiveMalId}` : (effectiveUid || `title:${effectiveTitle.toLowerCase()}`);

  const loadThemes = useCallback(async ({ forceRefresh = false } = {}) => {
    if (!expanded || (!effectiveMalId && !effectiveUid && !effectiveTitle)) return;

    // Use initialDetails cached music only if it actually has ok/empty status (never trust unfetched/empty failures)
    const preloadedMusic = initialDetails?.externalResources?.musicInfo;
    if (!forceRefresh && preloadedMusic && (preloadedMusic.status === 'ok' || preloadedMusic.status === 'empty')) {
      setThemeState({ status: preloadedMusic.status, data: preloadedMusic });
      return;
    }

    if (!forceRefresh && clientThemeCache.has(themeCacheKey)) {
      const cached = clientThemeCache.get(themeCacheKey);
      setThemeState({ status: cached.status, data: { ...cached, cached: true } });
      return;
    }

    if (themeAbortRef.current) {
      themeAbortRef.current.abort();
    }
    const controller = new AbortController();
    themeAbortRef.current = controller;
    const reqId = ++themeReqSeqRef.current;

    setThemeState(prev => ({ status: 'loading', data: prev.data }));

    const params = new URLSearchParams();
    if (effectiveMalId) params.set('malId', String(effectiveMalId));
    if (effectiveUid) params.set('uid', effectiveUid);
    if (effectiveTitle) params.set('title', effectiveTitle);
    if (forceRefresh) params.set('refresh', '1');

    try {
      const res = await fetch(`/api/anime/themes?${params.toString()}`, { signal: controller.signal });
      const json = await res.json();
      if (reqId !== themeReqSeqRef.current) return;

      const data = json?.data;
      if (!res.ok || !json?.success || !data) {
        setThemeState(prev => ({
          status: 'provider_error',
          data: prev.data,
          error: json?.error || 'Failed to load theme metadata.'
        }));
        return;
      }

      if (data.status === 'ok' || data.status === 'empty') {
        clientThemeCache.set(themeCacheKey, data);
      }
      setThemeState({ status: data.status, data, error: data.error || null });
    } catch (err) {
      if (err?.name === 'AbortError' || reqId !== themeReqSeqRef.current) return;
      setThemeState(prev => ({
        status: 'provider_error',
        data: prev.data,
        error: 'Network error while fetching theme metadata.'
      }));
    }
  }, [expanded, effectiveMalId, effectiveUid, effectiveTitle, themeCacheKey, initialDetails]);

  useEffect(() => {
    if (!expanded) return;
    loadThemes({ forceRefresh: false });
    return () => {
      if (themeAbortRef.current) {
        themeAbortRef.current.abort();
      }
    };
  }, [expanded, loadThemes]);

  const handleRetryThemes = () => {
    if (themeRetryCount >= MAX_THEME_RETRIES) return;
    setThemeRetryCount(c => c + 1);
    loadThemes({ forceRefresh: true });
  };

  const musicData = themeState.data || details?.externalResources?.musicInfo || null;
  const rawOpenings = musicData?.openings || [];
  const rawEndings = musicData?.endings || [];
  const parsedOpenings = (musicData?.parsedOpenings && musicData.parsedOpenings.length === rawOpenings.length)
    ? musicData.parsedOpenings
    : rawOpenings.map(parseThemeEntry);
  const parsedEndings = (musicData?.parsedEndings && musicData.parsedEndings.length === rawEndings.length)
    ? musicData.parsedEndings
    : rawEndings.map(parseThemeEntry);

  const musicStatus = themeState.status !== 'idle'
    ? themeState.status
    : (musicData?.status || 'idle');
  const musicProvenance = musicData?.provenance || musicData?.source;
  const resolvedMalId = musicData?.malId || effectiveMalId;
  const hasMusic = parsedOpenings.length > 0 || parsedEndings.length > 0;
  const visibleOps = showLaterThemes ? parsedOpenings.slice(0, 8) : parsedOpenings.slice(0, 1);
  const visibleEds = showLaterThemes ? parsedEndings.slice(0, 8) : parsedEndings.slice(0, 1);
  const hasHiddenLaterThemes = !showLaterThemes && (parsedOpenings.length > 1 || parsedEndings.length > 1);

  const normCurrent = normalizeAnswerText(effectiveTitle);
  const recommendations = (details?.recommendations || [])
    .filter(r => normalizeAnswerText(r.title) !== normCurrent)
    .slice(0, 5);

  const characters = (details?.characters || []).slice(0, 6);

  return (
    <div style={{ marginTop: '0.85rem' }}>
      {!defaultExpanded && (
        <button
          type="button"
          data-testid="explore-this-anime-toggle"
          aria-expanded={expanded}
          onClick={() => setExpanded(e => !e)}
          className="btn btn-secondary"
          style={{ width: '100%', justifyContent: 'space-between', fontSize: '0.82rem' }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
            <Sparkles size={14} color="var(--accent-cyan)" />
            Explore This Anime (Music, Recommendations &amp; Cast)
          </span>
          {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
        </button>
      )}

      {expanded && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: defaultExpanded ? 0 : '0.75rem' }}>
          {/* Music from the Anime (independent of recommendations/cast loading) */}
          <section className="surface-subcard" aria-label="Music from the Anime" data-testid="explore-music-section">
            <div className="section-header" style={{ marginBottom: '0.45rem' }}>
              <h4 style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.35rem', margin: 0 }}>
                <Music size={14} color="var(--accent-cyan)" />
                Music from the Anime
              </h4>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                {musicData?.stale && (
                  <span style={{ fontSize: '0.68rem', color: 'var(--warning-text)', border: '1px solid var(--warning-border)', padding: '0.1rem 0.4rem', borderRadius: '999px' }}>
                    Cached snapshot
                  </span>
                )}
                {musicProvenance && (
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{musicProvenance}</span>
                )}
              </div>
            </div>

            {musicStatus === 'loading' && !hasMusic && (
              <p data-testid="music-loading-state" style={{ fontSize: '0.76rem', color: 'var(--text-muted)', margin: 0 }}>
                Loading OP/ED theme credits...
              </p>
            )}

            {hasMusic && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', fontSize: '0.76rem' }}>
                {visibleOps.length > 0 && (
                  <div data-testid="music-openings-list" style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                    <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--accent-violet-light)' }}>
                      Openings ({parsedOpenings.length})
                    </div>
                    {visibleOps.map((op, i) => (
                      <div key={`op-${i}`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem', flexWrap: 'wrap', color: 'var(--text-secondary)' }}>
                        <div style={{ minWidth: 0, flex: '1 1 200px' }}>
                          <strong style={{ color: 'var(--accent-violet-light)' }}>OP {op.sequence || i + 1}:</strong>{' '}
                          {op.parsed && op.title ? (
                            <>
                              <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{op.title}</span>
                              {op.artist && <span> — {op.artist}</span>}
                              {op.episodes && <span style={{ color: 'var(--text-muted)' }}> ({op.episodes})</span>}
                            </>
                          ) : (
                            <span>{op.raw}</span>
                          )}
                        </div>
                        <a
                          href={`https://www.youtube.com/results?search_query=${encodeURIComponent(buildSongSearchQuery(effectiveTitle, op))}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ fontSize: '0.71rem', color: 'var(--accent-cyan)', display: 'inline-flex', alignItems: 'center', gap: '0.2rem', flexShrink: 0 }}
                        >
                          Search YouTube <ExternalLink size={11} />
                        </a>
                      </div>
                    ))}
                  </div>
                )}

                {visibleEds.length > 0 && (
                  <div data-testid="music-endings-list" style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                    <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--accent-cyan)' }}>
                      Endings ({parsedEndings.length})
                    </div>
                    {visibleEds.map((ed, i) => (
                      <div key={`ed-${i}`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem', flexWrap: 'wrap', color: 'var(--text-secondary)' }}>
                        <div style={{ minWidth: 0, flex: '1 1 200px' }}>
                          <strong style={{ color: 'var(--accent-cyan)' }}>ED {ed.sequence || i + 1}:</strong>{' '}
                          {ed.parsed && ed.title ? (
                            <>
                              <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{ed.title}</span>
                              {ed.artist && <span> — {ed.artist}</span>}
                              {ed.episodes && <span style={{ color: 'var(--text-muted)' }}> ({ed.episodes})</span>}
                            </>
                          ) : (
                            <span>{ed.raw}</span>
                          )}
                        </div>
                        <a
                          href={`https://www.youtube.com/results?search_query=${encodeURIComponent(buildSongSearchQuery(effectiveTitle, ed))}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ fontSize: '0.71rem', color: 'var(--accent-cyan)', display: 'inline-flex', alignItems: 'center', gap: '0.2rem', flexShrink: 0 }}
                        >
                          Search YouTube <ExternalLink size={11} />
                        </a>
                      </div>
                    ))}
                  </div>
                )}

                {hasHiddenLaterThemes && (
                  <button
                    type="button"
                    data-testid="show-later-themes-btn"
                    onClick={() => setShowLaterThemes(true)}
                    className="btn btn-ghost"
                    style={{ alignSelf: 'flex-start', fontSize: '0.72rem', padding: '0.2rem 0.45rem' }}
                  >
                    Show later OP/ED themes (may include later-season titles)
                  </button>
                )}

                <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)', margin: '0.1rem 0 0' }}>
                  Theme credits only (not a complete soundtrack album catalog; audio playback/redistribution is not provided). Theme sequence numbers alone do not establish season-level spoiler safety.
                </p>

                <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', marginTop: '0.1rem', alignItems: 'center' }}>
                  {resolvedMalId && (
                    <a
                      href={`https://myanimelist.net/anime/${resolvedMalId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ fontSize: '0.73rem', color: 'var(--accent-cyan)', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}
                    >
                      Direct MyAnimeList Entry <ExternalLink size={11} />
                    </a>
                  )}
                  <a
                    href={`https://www.youtube.com/results?search_query=${encodeURIComponent(buildSongSearchQuery(effectiveTitle, visibleOps[0] || visibleEds[0]))}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}
                  >
                    Search YouTube (generic search link) <ExternalLink size={11} />
                  </a>
                  {musicData?.stale && themeRetryCount < MAX_THEME_RETRIES && (
                    <button
                      type="button"
                      data-testid="music-retry-btn"
                      onClick={handleRetryThemes}
                      className="btn btn-ghost"
                      style={{ fontSize: '0.71rem', padding: '0.18rem 0.45rem' }}
                    >
                      <RefreshCw size={11} /> Refresh
                    </button>
                  )}
                </div>
              </div>
            )}

            {!hasMusic && musicStatus !== 'loading' && musicStatus !== 'idle' && (
              <div data-testid={`music-state-${musicStatus}`} style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.76rem' }}>
                <p style={{ color: (musicStatus === 'rate_limited' || musicStatus === 'timeout' || musicStatus === 'provider_error') ? 'var(--warning-text)' : 'var(--text-muted)', margin: 0 }}>
                  {musicStatus === 'empty' && 'No opening or ending theme credits are listed for this entry on MyAnimeList / Jikan.'}
                  {musicStatus === 'missing_id' && 'No verified MyAnimeList ID is mapped for this entry, so theme credits cannot be looked up.'}
                  {musicStatus === 'rate_limited' && 'Theme provider is temporarily rate-limiting requests. Please wait a moment and retry.'}
                  {musicStatus === 'timeout' && 'Theme metadata lookup timed out before the provider responded.'}
                  {musicStatus === 'provider_error' && (themeState.error || 'Theme metadata provider returned an error.')}
                </p>
                <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  {(musicStatus === 'rate_limited' || musicStatus === 'timeout' || musicStatus === 'provider_error') && themeRetryCount < MAX_THEME_RETRIES && (
                    <button
                      type="button"
                      data-testid="music-retry-btn"
                      onClick={handleRetryThemes}
                      className="btn btn-secondary"
                      style={{ fontSize: '0.72rem', padding: '0.25rem 0.55rem' }}
                    >
                      <RefreshCw size={12} /> Retry Theme Lookup
                    </button>
                  )}
                  {resolvedMalId && (
                    <a
                      href={`https://myanimelist.net/anime/${resolvedMalId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ fontSize: '0.73rem', color: 'var(--accent-cyan)', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}
                    >
                      Direct MyAnimeList Entry <ExternalLink size={11} />
                    </a>
                  )}
                </div>
              </div>
            )}
          </section>

          {loading && !details && (
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Loading recommendations and cast...
            </div>
          )}

          {details && (
            <>

              {/* Explained Recommendations */}
              {recommendations.length > 0 && (
                <section className="surface-subcard" aria-label="Recommended Anime">
                  <h4 style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.35rem', marginBottom: '0.5rem' }}>
                    <Sparkles size={14} color="var(--accent-violet-light)" />
                    If You Liked This ({recommendations.length})
                  </h4>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                    {recommendations.map((rec, idx) => (
                      <div key={rec.uid || idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', padding: '0.45rem 0.55rem', background: 'var(--bg-card)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-subtle)' }}>
                        <div style={{ flex: '1 1 200px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: '0.82rem', color: 'var(--text-primary)' }}>{rec.title}</strong>
                            <span style={{ fontSize: '0.67rem', color: rec.recommendationSource === 'community_anilist' ? 'var(--accent-cyan)' : 'var(--accent-violet-light)' }}>
                              {rec.recommendationSource === 'community_anilist' ? 'Community + Metadata' : 'Metadata Similarity'}
                            </span>
                          </div>
                          <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>{rec.reason}</div>
                        </div>
                        <div style={{ display: 'flex', gap: '0.3rem' }}>
                          {onSaveForLater && (
                            <button type="button" onClick={() => onSaveForLater(rec)} className="btn btn-secondary" style={{ fontSize: '0.72rem', padding: '0.25rem 0.5rem' }}>
                              <Bookmark size={11} /> Save
                            </button>
                          )}
                          {onPlayFromAnime && (
                            <button type="button" onClick={() => onPlayFromAnime(rec)} className="btn btn-primary" style={{ fontSize: '0.72rem', padding: '0.25rem 0.5rem' }}>
                              <Play size={11} /> Challenge
                            </button>
                          )}
                          {onOpenAnimeDetails && (
                            <button type="button" onClick={() => onOpenAnimeDetails(rec)} className="btn btn-ghost" style={{ fontSize: '0.72rem', padding: '0.25rem 0.45rem' }}>
                              Inspect
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Related Characters (Interactive Lineup + Selected Character Profile) */}
              {characters.length > 0 && (() => {
                const activeChar = characters[selectedCharIdx] || characters[0];
                return (
                <section className="surface-subcard" aria-label="Related Characters">
                  <div className="section-header" style={{ marginBottom: '0.6rem' }}>
                    <h4 style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.35rem', margin: 0 }}>
                      <Users size={14} color="var(--accent-cyan)" />
                      Interactive Cast Lineup ({characters.length})
                    </h4>
                    {onChallengeCharacter && (
                      <button
                        type="button"
                        onClick={() => onChallengeCharacter(details)}
                        className="btn btn-secondary"
                        style={{ fontSize: '0.72rem', padding: '0.25rem 0.55rem' }}
                      >
                        Challenge Another Character
                      </button>
                    )}
                  </div>

                  {activeChar && (
                    <div data-testid="selected-character-profile" style={{ display: 'flex', gap: '0.85rem', alignItems: 'center', background: 'var(--bg-card)', padding: '0.65rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-strong)', marginBottom: '0.65rem', flexWrap: 'wrap' }}>
                      <img
                        src={activeChar.imageUrl || LOCAL_POSTER_FALLBACK}
                        alt={activeChar.name}
                        onError={handleImageFallback}
                        style={{ width: '64px', height: '86px', objectFit: 'cover', borderRadius: '4px', flexShrink: 0 }}
                      />
                      <div style={{ flex: '1 1 200px' }}>
                        <div className="archive-index" style={{ fontSize: '0.65rem' }}>
                          {activeChar.role || 'CHARACTER'} • {details.title}
                          {activeChar.voiceActor ? ` • VA: ${activeChar.voiceActor}` : ''}
                        </div>
                        <div style={{ fontSize: '0.96rem', fontWeight: 700, color: 'var(--text-primary)' }}>{activeChar.name}</div>
                        {(activeChar.bio || activeChar.description) && (
                          <p style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', lineHeight: 1.4, margin: '0.25rem 0 0' }}>
                            {(activeChar.bio || activeChar.description).slice(0, 220)}
                            {(activeChar.bio || activeChar.description).length > 220 ? '...' : ''}
                          </p>
                        )}
                        {activeChar.sourceUrl && (
                          <a href={activeChar.sourceUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.72rem', color: 'var(--accent-cyan)', display: 'inline-flex', alignItems: 'center', gap: '0.2rem', marginTop: '0.25rem' }}>
                            Verified Character Record <ExternalLink size={10} />
                          </a>
                        )}
                      </div>
                    </div>
                  )}

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.45rem', gap: '0.5rem' }}>
                    <span className="archive-index" style={{ color: 'var(--text-muted)' }}>
                      {String(selectedCharIdx + 1).padStart(2, '0')} / {String(characters.length).padStart(2, '0')} • Curved Cast Lineup
                    </span>
                    <div className="pill-row">
                      <button
                        type="button"
                        data-testid="cast-prev-btn"
                        onClick={() => setSelectedCharIdx(i => (i - 1 + characters.length) % characters.length)}
                        className="btn btn-secondary"
                        style={{ padding: '0.2rem 0.5rem', fontSize: '0.72rem' }}
                        aria-label="Previous character"
                      >
                        <ChevronLeft size={13} /> Prev
                      </button>
                      <button
                        type="button"
                        data-testid="cast-next-btn"
                        onClick={() => setSelectedCharIdx(i => (i + 1) % characters.length)}
                        className="btn btn-secondary"
                        style={{ padding: '0.2rem 0.5rem', fontSize: '0.72rem' }}
                        aria-label="Next character"
                      >
                        Next <ChevronRight size={13} />
                      </button>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '0.65rem', overflowX: 'auto', padding: '0.35rem 0.2rem 0.5rem', scrollSnapType: 'x proximity', perspective: '750px' }}>
                    {characters.map((ch, idx) => {
                      const offset = idx - selectedCharIdx;
                      const isSel = idx === selectedCharIdx;
                      const rotateY = Math.max(-18, Math.min(18, offset * -7));
                      const scale = isSel ? 1.04 : 0.92;
                      return (
                        <button
                          type="button"
                          key={ch.id || idx}
                          aria-pressed={isSel}
                          onClick={() => setSelectedCharIdx(idx)}
                          style={{
                            flex: '0 0 104px',
                            scrollSnapAlign: 'center',
                            background: isSel ? 'rgba(255, 90, 31, 0.16)' : 'var(--bg-card)',
                            borderRadius: '10px',
                            padding: '0.4rem',
                            border: isSel ? '1px solid var(--accent-signal)' : '1px solid var(--border-subtle)',
                            textAlign: 'center',
                            cursor: 'pointer',
                            transform: `perspective(700px) rotateY(${rotateY}deg) scale(${scale})`,
                            transition: 'transform 0.28s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.2s ease'
                          }}
                        >
                          <img
                            src={ch.imageUrl || LOCAL_POSTER_FALLBACK}
                            alt={ch.name}
                            loading="lazy"
                            onError={handleImageFallback}
                            style={{ width: '100%', height: '92px', objectFit: 'cover', borderRadius: '6px', marginBottom: '0.28rem' }}
                          />
                          <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.2 }}>{ch.name}</div>
                          <div style={{ fontSize: '0.64rem', color: 'var(--accent-cyan)', marginTop: '0.1rem' }}>{ch.role || 'Character'}</div>
                        </button>
                      );
                    })}
                  </div>
                </section>
                );
              })()}
            </>
          )}
        </div>
      )}
    </div>
  );
}
