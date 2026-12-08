// components/SavedHistory.jsx
// My Collection: Personal visual archive with Found Anime, Anime I Know, Saved for Later,
// Missed Questions, multi-select challenge pool creation, filters, and safe localStorage disclosure.

import React, { useState } from 'react';
import { LOCAL_POSTER_FALLBACK, handleImageFallback } from '../lib/image-fallback';
import {
  BookmarkCheck, Trash2, RotateCcw, LayoutGrid, List, Info, Play, AlertTriangle, CheckSquare, Square
} from 'lucide-react';
import DetailDrawer from './DetailDrawer';

const TABS = [
  { id: 'foundAnime', label: 'Found Anime' },
  { id: 'animeIKnow', label: 'Anime I Know' },
  { id: 'savedForLater', label: 'Saved for Later' },
  { id: 'missedQuestions', label: 'Missed Questions' }
];

export default function SavedHistory({
  collection,
  historyItems = [],
  onReopenSearch,
  onDeleteItem,
  onClearAll,
  onPlayAnimePool,
  onPracticeMissed,
  onSaveToLater,
  onAddToAnimeIKnow
}) {
  const [activeTab, setActiveTab] = useState('foundAnime');
  const [viewMode, setViewMode] = useState('gallery');
  const [filterText, setFilterText] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [activeDrawerAnime, setActiveDrawerAnime] = useState(null);

  const foundAnime = collection?.foundAnime || historyItems || [];
  const animeIKnow = collection?.animeIKnow || [];
  const savedForLater = collection?.savedForLater || [];
  const missedQuestions = collection?.missedQuestions || [];

  const counts = {
    foundAnime: foundAnime.length,
    animeIKnow: animeIKnow.length,
    savedForLater: savedForLater.length,
    missedQuestions: missedQuestions.length
  };

  const rawItems = activeTab === 'foundAnime'
    ? foundAnime
    : activeTab === 'animeIKnow'
      ? animeIKnow
      : activeTab === 'savedForLater'
        ? savedForLater
        : missedQuestions;

  const currentItems = filterText.trim()
    ? rawItems.filter(item => {
        const title = activeTab === 'missedQuestions' ? item.answer : item.anime?.title;
        return String(title || '').toLowerCase().includes(filterText.trim().toLowerCase());
      })
    : rawItems;

  const toggleSelect = (id) => {
    setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  const selectedAnimeObjects = currentItems
    .filter(item => selectedIds.includes(item.id) && item.anime)
    .map(item => item.anime);

  return (
    <div className="fade-in" style={{ maxWidth: '1120px', margin: '0 auto' }}>
      <div className="archive-panel" style={{ marginBottom: '1.5rem' }}>
        <div className="section-header" style={{ marginBottom: '0.85rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <BookmarkCheck size={22} color="var(--accent-signal-light)" />
            <h2 style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
              My Collection
            </h2>
          </div>

          <div className="pill-row">
            {activeTab !== 'missedQuestions' && (
              <>
                <button type="button" onClick={() => setViewMode('gallery')} className={`pill-btn ${viewMode === 'gallery' ? 'active' : ''}`}>
                  <LayoutGrid size={13} /> Gallery
                </button>
                <button type="button" onClick={() => setViewMode('list')} className={`pill-btn ${viewMode === 'list' ? 'active' : ''}`}>
                  <List size={13} /> List
                </button>
              </>
            )}
            <button type="button" onClick={() => onClearAll?.(activeTab)} className="btn btn-danger" style={{ padding: '0.32rem 0.7rem', fontSize: '0.76rem' }}>
              <Trash2 size={13} /> Reset Tab
            </button>
          </div>
        </div>

        <div className="pill-row" style={{ marginBottom: '0.85rem' }}>
          {TABS.map(tab => (
            <button
              key={tab.id}
              type="button"
              data-testid={`collection-tab-${tab.id}`}
              onClick={() => { setActiveTab(tab.id); setSelectedIds([]); }}
              className={`pill-btn ${activeTab === tab.id ? 'active' : ''}`}
            >
              {tab.label} ({counts[tab.id]})
            </button>
          ))}
        </div>

        {/* Filter & Multi-Select Challenge Pool Bar */}
        <div className="notice-banner section-header" style={{ marginBottom: '1rem' }}>
          <span>Stored locally in this browser only — data does not sync across devices.</span>
          <div className="pill-row">
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filter collection..."
              aria-label="Filter collection"
              className="input-field"
              style={{ width: '170px', padding: '0.28rem 0.6rem', fontSize: '0.76rem' }}
            />
            {selectedAnimeObjects.length > 0 && onPlayAnimePool && (
              <button
                type="button"
                data-testid="build-pool-selected-btn"
                onClick={() => onPlayAnimePool(selectedAnimeObjects)}
                className="btn btn-primary"
                style={{ fontSize: '0.76rem', padding: '0.3rem 0.7rem' }}
              >
                <Play size={12} /> Build Challenge Pool from Selected ({selectedAnimeObjects.length})
              </button>
            )}
            {activeTab === 'animeIKnow' && animeIKnow.length > 0 && onPlayAnimePool && (
              <button type="button" onClick={() => onPlayAnimePool(animeIKnow.map(item => item.anime))} className="btn btn-secondary" style={{ fontSize: '0.76rem', padding: '0.3rem 0.7rem' }}>
                <Play size={12} /> Play Anime I Know ({animeIKnow.length})
              </button>
            )}
            {activeTab === 'missedQuestions' && missedQuestions.length > 0 && onPracticeMissed && (
              <button type="button" onClick={() => onPracticeMissed(missedQuestions)} className="btn btn-primary" style={{ fontSize: '0.76rem', padding: '0.3rem 0.7rem' }}>
                <Play size={12} /> Practice Missed Questions ({missedQuestions.length})
              </button>
            )}
          </div>
        </div>

        {currentItems.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
            No entries in {TABS.find(t => t.id === activeTab)?.label} yet.
          </div>
        ) : activeTab === 'missedQuestions' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            {currentItems.map(item => (
              <div key={item.id} className="surface-subcard section-header">
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <AlertTriangle size={14} color="var(--warning-text)" />
                    <strong style={{ color: 'var(--text-primary)', fontSize: '0.92rem' }}>{item.answer}</strong>
                    <span style={{ fontSize: '0.72rem', color: 'var(--accent-signal-light)' }}>({item.mode})</span>
                  </div>
                  {item.explanation && (
                    <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                      {item.explanation.slice(0, 140)}{item.explanation.length > 140 ? '...' : ''}
                    </p>
                  )}
                </div>
                <button type="button" onClick={() => onDeleteItem?.('missedQuestions', item.id)} className="btn btn-ghost" style={{ fontSize: '0.74rem', color: 'var(--danger-text)' }}>
                  <Trash2 size={13} /> Delete
                </button>
              </div>
            ))}
          </div>
        ) : viewMode === 'gallery' ? (
          <div className="poster-grid">
            {currentItems.map(item => {
              const isSelected = selectedIds.includes(item.id);
              return (
                <article
                  key={item.id}
                  className="panel card-interactive"
                  style={{
                    padding: '0.7rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.45rem',
                    borderColor: isSelected ? 'var(--accent-signal)' : undefined
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setActiveDrawerAnime(item.anime)}
                    style={{ border: 'none', padding: 0, background: 'transparent', cursor: 'pointer' }}
                  >
                    <div className="poster-frame">
                      <img src={item.anime?.posterUrl || LOCAL_POSTER_FALLBACK} alt={item.anime?.title} onError={handleImageFallback} />
                    </div>
                  </button>
                  <div style={{ flex: 1 }}>
                    <h3 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 0.15rem' }}>{item.anime?.title}</h3>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      {item.anime?.format || 'TV'}{item.anime?.year ? ` • ${item.anime.year}` : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => toggleSelect(item.id)}
                      className="btn btn-secondary"
                      style={{ fontSize: '0.71rem', padding: '0.25rem 0.45rem' }}
                      aria-label={`Select ${item.anime?.title} for challenge pool`}
                    >
                      {isSelected ? <CheckSquare size={12} color="var(--accent-signal-light)" /> : <Square size={12} />}
                    </button>
                    {onPlayAnimePool && (
                      <button type="button" onClick={() => onPlayAnimePool([item.anime])} className="btn btn-primary" style={{ fontSize: '0.71rem', padding: '0.25rem 0.48rem', flex: 1 }}>
                        <Play size={11} /> Play
                      </button>
                    )}
                    <button type="button" onClick={() => setActiveDrawerAnime(item.anime)} className="btn btn-secondary" style={{ fontSize: '0.71rem', padding: '0.25rem 0.45rem' }} aria-label={`Details for ${item.anime?.title}`}>
                      <Info size={12} />
                    </button>
                    <button type="button" onClick={() => onDeleteItem?.(activeTab, item.id)} className="btn btn-ghost" style={{ fontSize: '0.71rem', padding: '0.25rem 0.42rem', color: 'var(--danger-text)' }} aria-label={`Remove ${item.anime?.title}`}>
                      <Trash2 size={12} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            {currentItems.map(item => (
              <div key={item.id} className="surface-subcard section-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <img src={item.anime?.posterUrl || LOCAL_POSTER_FALLBACK} alt={item.anime?.title} onError={handleImageFallback} style={{ width: '48px', height: '68px', objectFit: 'cover', borderRadius: '4px' }} />
                  <div>
                    <strong style={{ color: 'var(--text-primary)', fontSize: '0.92rem' }}>{item.anime?.title}</strong>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                      {item.anime?.format || 'TV'}{item.anime?.year ? ` • ${item.anime.year}` : ''}
                    </div>
                  </div>
                </div>
                <div className="pill-row">
                  {item.originalQuery && onReopenSearch && (
                    <button type="button" onClick={() => onReopenSearch(item)} className="btn btn-secondary" style={{ fontSize: '0.74rem', padding: '0.28rem 0.55rem' }}>
                      <RotateCcw size={12} /> Reopen Search
                    </button>
                  )}
                  <button type="button" onClick={() => setActiveDrawerAnime(item.anime)} className="btn btn-secondary" style={{ fontSize: '0.74rem', padding: '0.28rem 0.55rem' }}>
                    Details
                  </button>
                  <button type="button" onClick={() => onDeleteItem?.(activeTab, item.id)} className="btn btn-ghost" style={{ fontSize: '0.74rem', color: 'var(--danger-text)' }} aria-label={`Remove ${item.anime?.title}`}>
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {activeDrawerAnime && (
        <DetailDrawer
          anime={activeDrawerAnime}
          onClose={() => setActiveDrawerAnime(null)}
          onPlayThisAnime={(a) => {
            setActiveDrawerAnime(null);
            onPlayAnimePool?.([a]);
          }}
          onSaveToLater={onSaveToLater}
          onAddToAnimeIKnow={onAddToAnimeIKnow}
          onOpenAnimeDetails={(rel) => setActiveDrawerAnime(rel)}
        />
      )}
    </div>
  );
}
