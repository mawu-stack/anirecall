// components/SavedHistory.jsx
// My Collection: Personal visual archive with Found Anime, Anime I Know, Saved for Later,
// Missed Questions, multi-select challenge pool creation, filters, and safe localStorage disclosure.

import React, { useState, useEffect } from 'react';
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
  onRestoreItem,
  onClearAll,
  onPlayAnimePool,
  onRecommendFromSelected,
  onPracticeMissed,
  onSaveToLater,
  onAddToAnimeIKnow
}) {
  const [activeTab, setActiveTab] = useState('foundAnime');
  const [viewMode, setViewMode] = useState('gallery');
  const [filterText, setFilterText] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [activeDrawerAnime, setActiveDrawerAnime] = useState(null);
  const [lastDeleted, setLastDeleted] = useState(null);
  const [confirmClearTab, setConfirmClearTab] = useState(false);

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

  // Prevent filtering or deletion from leaving stale hidden selections
  useEffect(() => {
    const visibleIds = new Set(currentItems.map(item => item.id));
    setSelectedIds(prev => {
      const next = prev.filter(id => visibleIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [activeTab, filterText, rawItems.length]);

  const handleRemoveWithUndo = (bucket, item) => {
    if (!item) return;
    setSelectedIds(prev => prev.filter(id => id !== item.id));
    setLastDeleted({
      bucket,
      item,
      label: bucket === 'missedQuestions' ? item.answer : (item.anime?.title || 'Item')
    });
    onDeleteItem?.(bucket, item.id);
  };

  const handleUndoDelete = () => {
    if (!lastDeleted) return;
    onRestoreItem?.(lastDeleted.bucket, lastDeleted.item);
    setLastDeleted(null);
  };

  const toggleSelect = (id) => {
    setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  const selectedAnimeObjects = currentItems
    .filter(item => selectedIds.includes(item.id) && item.anime)
    .map(item => item.anime);

  return (
    <div className="fade-in" style={{ maxWidth: '1180px', margin: '0 auto' }}>
      <div style={{ marginBottom: '1.5rem' }}>
        <div className="section-header" style={{ marginBottom: '1rem', alignItems: 'flex-end' }}>
          <div>
            <span className="archive-index">04 // Personal Archive</span>
            <h2 className="editorial-title" style={{ fontSize: 'clamp(2.05rem, 3.8vw, 3rem)', lineHeight: 1.02, color: 'var(--text-primary)', margin: '0.2rem 0 0' }}>
              My Collection Shelf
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
            {confirmClearTab ? (
              <div className="pill-row">
                <button
                  type="button"
                  data-testid="confirm-clear-tab-btn"
                  onClick={() => {
                    onClearAll?.(activeTab);
                    setSelectedIds([]);
                    setConfirmClearTab(false);
                  }}
                  className="btn btn-danger"
                  style={{ padding: '0.32rem 0.7rem', fontSize: '0.76rem' }}
                >
                  Confirm Clear ({rawItems.length})
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearTab(false)}
                  className="btn btn-ghost"
                  style={{ padding: '0.32rem 0.6rem', fontSize: '0.76rem' }}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                data-testid="reset-tab-btn"
                disabled={rawItems.length === 0}
                onClick={() => setConfirmClearTab(true)}
                className="btn btn-danger"
                style={{ padding: '0.32rem 0.7rem', fontSize: '0.76rem', opacity: rawItems.length === 0 ? 0.5 : 1 }}
              >
                <Trash2 size={13} /> Reset Tab
              </button>
            )}
          </div>
        </div>

        <div className="pill-row" style={{ marginBottom: '0.85rem' }}>
          {TABS.map(tab => (
            <button
              key={tab.id}
              type="button"
              data-testid={`collection-tab-${tab.id}`}
              onClick={() => { setActiveTab(tab.id); setSelectedIds([]); setConfirmClearTab(false); }}
              className={`pill-btn ${activeTab === tab.id ? 'active' : ''}`}
            >
              {tab.label} ({counts[tab.id]})
            </button>
          ))}
        </div>

        {lastDeleted && (
          <div
            data-testid="collection-undo-banner"
            className="notice-banner info section-header fade-in"
            style={{ marginBottom: '0.85rem' }}
          >
            <span>Removed <strong>{lastDeleted.label}</strong> from collection.</span>
            <div className="pill-row">
              <button
                type="button"
                data-testid="collection-undo-btn"
                onClick={handleUndoDelete}
                className="btn btn-primary"
                style={{ fontSize: '0.75rem', padding: '0.26rem 0.65rem' }}
              >
                <RotateCcw size={12} /> Undo
              </button>
              <button
                type="button"
                onClick={() => setLastDeleted(null)}
                className="btn btn-ghost"
                style={{ fontSize: '0.74rem', padding: '0.24rem 0.5rem' }}
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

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
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <div data-testid="collection-challenge-stack" style={{ display: 'inline-flex', alignItems: 'center' }} aria-label={`Challenge stack of ${selectedAnimeObjects.length} titles`}>
                  {selectedAnimeObjects.slice(0, 4).map((a, idx) => (
                    <img
                      key={a.uid || a.title || idx}
                      src={a.posterUrl || LOCAL_POSTER_FALLBACK}
                      alt=""
                      onError={handleImageFallback}
                      style={{
                        width: '24px',
                        height: '34px',
                        objectFit: 'cover',
                        borderRadius: '4px',
                        border: '1px solid var(--accent-signal)',
                        marginLeft: idx === 0 ? 0 : '-8px',
                        boxShadow: '0 4px 10px rgba(0,0,0,0.6)'
                      }}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  data-testid="build-pool-selected-btn"
                  onClick={() => onPlayAnimePool(selectedAnimeObjects)}
                  className="btn btn-primary"
                  style={{ fontSize: '0.76rem', padding: '0.3rem 0.7rem' }}
                >
                  <Play size={12} /> Build Challenge Pool from Selected ({selectedAnimeObjects.length})
                </button>
                {onRecommendFromSelected && (
                  <button
                    type="button"
                    data-testid="recommend-from-selected-btn"
                    onClick={() => onRecommendFromSelected(selectedAnimeObjects)}
                    className="btn btn-secondary"
                    style={{ fontSize: '0.76rem', padding: '0.3rem 0.7rem' }}
                  >
                    Recommend something new
                  </button>
                )}
              </div>
            )}
            {activeTab === 'animeIKnow' && animeIKnow.length > 0 && onPlayAnimePool && (
              <button type="button" onClick={() => onPlayAnimePool(animeIKnow.map(item => item.anime))} className="btn btn-secondary" style={{ fontSize: '0.76rem', padding: '0.3rem 0.7rem' }}>
                <Play size={12} /> Challenge Known Anime ({animeIKnow.length})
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
                <button type="button" onClick={() => handleRemoveWithUndo('missedQuestions', item)} className="btn btn-ghost" style={{ fontSize: '0.74rem', color: 'var(--danger-text)' }}>
                  <Trash2 size={13} /> Delete
                </button>
              </div>
            ))}
          </div>
        ) : viewMode === 'gallery' ? (
          <div className="shelf-grid">
            {currentItems.map(item => {
              const isSelected = selectedIds.includes(item.id);
              return (
                <article
                  key={item.id}
                  className={`shelf-card ${isSelected ? 'selected' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveDrawerAnime(item.anime)}
                    style={{ border: 'none', padding: 0, background: 'transparent', cursor: 'pointer' }}
                  >
                    <div className="shelf-cover-wrap" style={{ boxShadow: isSelected ? '0 0 0 2px var(--accent-signal), 0 16px 36px rgba(0,0,0,0.72)' : undefined }}>
                      <img src={item.anime?.posterUrl || LOCAL_POSTER_FALLBACK} alt={item.anime?.title} onError={handleImageFallback} />
                    </div>
                  </button>
                  <div style={{ flex: 1 }}>
                    <h3 style={{ fontSize: '0.94rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 0.15rem', lineHeight: 1.28 }}>{item.anime?.title}</h3>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      {item.anime?.format || 'TV'}{item.anime?.year ? ` • ${item.anime.year}` : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap', alignItems: 'center' }}>
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => toggleSelect(item.id)}
                      className="btn btn-ghost"
                      style={{ fontSize: '0.71rem', padding: '0.25rem 0.42rem' }}
                      aria-label={`Select ${item.anime?.title} for challenge pool`}
                    >
                      {isSelected ? <CheckSquare size={13} color="var(--accent-signal-light)" /> : <Square size={13} />}
                    </button>
                    {onPlayAnimePool && (
                      <button type="button" onClick={() => onPlayAnimePool([item.anime])} className="btn btn-primary" style={{ fontSize: '0.71rem', padding: '0.25rem 0.55rem', flex: 1 }}>
                        <Play size={11} /> Challenge
                      </button>
                    )}
                    <button type="button" onClick={() => setActiveDrawerAnime(item.anime)} className="btn btn-ghost" style={{ fontSize: '0.71rem', padding: '0.25rem 0.4rem' }} aria-label={`Details for ${item.anime?.title}`}>
                      <Info size={13} />
                    </button>
                    <button type="button" onClick={() => handleRemoveWithUndo(activeTab, item)} className="btn btn-ghost" style={{ fontSize: '0.71rem', padding: '0.25rem 0.4rem', color: 'var(--danger-text)' }} aria-label={`Remove ${item.anime?.title}`}>
                      <Trash2 size={13} />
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
                  <button type="button" onClick={() => handleRemoveWithUndo(activeTab, item)} className="btn btn-ghost" style={{ fontSize: '0.74rem', color: 'var(--danger-text)' }} aria-label={`Remove ${item.anime?.title}`}>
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
