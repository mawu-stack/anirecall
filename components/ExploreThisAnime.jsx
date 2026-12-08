// components/ExploreThisAnime.jsx
// Shared post-reveal & detail-drawer discovery component:
// Music from the anime (verified Jikan OP/ED metadata, spoiler-aware),
// Explained recommendations (metadata similarity vs. community), and Related characters.

import React, { useState, useEffect } from 'react';
import { Music, Sparkles, Users, ExternalLink, Bookmark, Play, ChevronDown, ChevronRight } from 'lucide-react';
import { LOCAL_POSTER_FALLBACK, handleImageFallback } from '../lib/image-fallback';
import { normalizeAnswerText } from '../lib/game-security';

export function buildSongSearchQuery(animeTitle, rawTheme = '') {
  const cleanedTheme = String(rawTheme || '')
    .replace(/^\d+:\s*/, '')
    .replace(/\(eps?[^)]*\)/gi, '')
    .replace(/["“”]/g, '')
    .replace(/\s+by\s+/i, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleanedTheme) {
    return `${cleanedTheme} ${animeTitle || ''}`.trim();
  }
  return `${animeTitle || ''} anime theme`.trim();
}

export default function ExploreThisAnime({
  animeUid = '',
  animeTitle = '',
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
  const [showLaterThemes, setShowLaterThemes] = useState(Boolean(spoilerOptIn));
  const [selectedCharIdx, setSelectedCharIdx] = useState(0);

  useEffect(() => {
    if (initialDetails) {
      setDetails(initialDetails);
      return;
    }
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

  const openings = details?.externalResources?.musicInfo?.openings || [];
  const endings = details?.externalResources?.musicInfo?.endings || [];
  const musicProvenance = details?.externalResources?.musicInfo?.provenance;
  const hasMusic = openings.length > 0 || endings.length > 0;
  const visibleOps = showLaterThemes ? openings.slice(0, 5) : openings.slice(0, 1);
  const visibleEds = showLaterThemes ? endings.slice(0, 5) : endings.slice(0, 1);
  const hasHiddenLaterThemes = !showLaterThemes && (openings.length > 1 || endings.length > 1);

  const normCurrent = normalizeAnswerText(details?.title || animeTitle);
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
          {loading && !details && (
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Loading music credits, recommendations, and cast...
            </div>
          )}

          {details && (
            <>
              {/* Music from the Anime */}
              <section className="surface-subcard" aria-label="Music from the Anime">
                <div className="section-header" style={{ marginBottom: '0.45rem' }}>
                  <h4 style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.35rem', margin: 0 }}>
                    <Music size={14} color="var(--accent-cyan)" />
                    Music from the Anime
                  </h4>
                  {musicProvenance && (
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{musicProvenance}</span>
                  )}
                </div>

                {hasMusic ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.76rem' }}>
                    {visibleOps.map((op, i) => (
                      <div key={`op-${i}`} style={{ color: 'var(--text-secondary)' }}>
                        <strong style={{ color: 'var(--accent-violet-light)' }}>OP {i + 1}:</strong> {op}
                      </div>
                    ))}
                    {visibleEds.map((ed, i) => (
                      <div key={`ed-${i}`} style={{ color: 'var(--text-secondary)' }}>
                        <strong style={{ color: 'var(--accent-cyan)' }}>ED {i + 1}:</strong> {ed}
                      </div>
                    ))}
                    {hasHiddenLaterThemes && (
                      <button
                        type="button"
                        onClick={() => setShowLaterThemes(true)}
                        className="btn btn-ghost"
                        style={{ alignSelf: 'flex-start', fontSize: '0.72rem', padding: '0.2rem 0.45rem' }}
                      >
                        Show later OP/ED themes (may include later-season titles)
                      </button>
                    )}
                    <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                      Theme credits only (not a complete soundtrack album catalog; audio playback/redistribution is not provided).
                    </p>
                    {details.malId && (
                      <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', marginTop: '0.15rem' }}>
                        <a
                          href={`https://myanimelist.net/anime/${details.malId}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ fontSize: '0.73rem', color: 'var(--accent-cyan)', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}
                        >
                          Direct MyAnimeList Entry <ExternalLink size={11} />
                        </a>
                        <a
                          href={`https://www.youtube.com/results?search_query=${encodeURIComponent(buildSongSearchQuery(details.title, visibleOps[0] || visibleEds[0]))}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}
                        >
                          Search YouTube (generic search link) <ExternalLink size={11} />
                        </a>
                      </div>
                    )}
                  </div>
                ) : (
                  <p style={{ fontSize: '0.76rem', color: 'var(--text-muted)', margin: 0 }}>
                    Opening/ending theme metadata is unavailable for this entry in the current catalog response.
                  </p>
                )}
              </section>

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
                              <Play size={11} /> Play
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
                      <div style={{ flex: '1 1 180px' }}>
                        <div className="archive-index" style={{ fontSize: '0.65rem' }}>{activeChar.role || 'CHARACTER'} • {details.title}</div>
                        <div style={{ fontSize: '0.96rem', fontWeight: 700, color: 'var(--text-primary)' }}>{activeChar.name}</div>
                        {activeChar.sourceUrl && (
                          <a href={activeChar.sourceUrl} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.72rem', color: 'var(--accent-cyan)', display: 'inline-flex', alignItems: 'center', gap: '0.2rem', marginTop: '0.2rem' }}>
                            Verified Character Record <ExternalLink size={10} />
                          </a>
                        )}
                      </div>
                    </div>
                  )}

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))', gap: '0.45rem' }}>
                    {characters.map((ch, idx) => (
                      <button
                        type="button"
                        key={ch.id || idx}
                        onClick={() => setSelectedCharIdx(idx)}
                        style={{
                          background: idx === selectedCharIdx ? 'rgba(255, 90, 31, 0.14)' : 'var(--bg-card)',
                          borderRadius: 'var(--radius-sm)',
                          padding: '0.35rem',
                          border: idx === selectedCharIdx ? '1px solid var(--accent-signal)' : '1px solid var(--border-subtle)',
                          textAlign: 'center',
                          cursor: 'pointer'
                        }}
                      >
                        <img
                          src={ch.imageUrl || LOCAL_POSTER_FALLBACK}
                          alt={ch.name}
                          loading="lazy"
                          onError={handleImageFallback}
                          style={{ width: '100%', height: '82px', objectFit: 'cover', borderRadius: '4px', marginBottom: '0.25rem' }}
                        />
                        <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-primary)' }}>{ch.name}</div>
                        <div style={{ fontSize: '0.65rem', color: 'var(--accent-cyan)' }}>{ch.role || 'Character'}</div>
                      </button>
                    ))}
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
