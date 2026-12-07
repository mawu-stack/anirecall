// components/SavedHistory.jsx
import React, { useState } from 'react';
import { LOCAL_POSTER_FALLBACK, handleImageFallback } from '../lib/image-fallback';
import {
  BookmarkCheck,
  Trash2,
  RotateCcw,
  LayoutGrid,
  List,
  Info,
  Play,
  AlertTriangle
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

  const currentItems = activeTab === 'foundAnime'
    ? foundAnime
    : activeTab === 'animeIKnow'
      ? animeIKnow
      : activeTab === 'savedForLater'
        ? savedForLater
        : missedQuestions;

  return (
    <div className="fade-in" style={{ maxWidth: '1100px', margin: '0 auto' }}>
      <div className="panel" style={{ marginBottom: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <BookmarkCheck size={22} color="var(--accent-cyan)" />
            <h2 style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
              My Collection
            </h2>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            {activeTab !== 'missedQuestions' && (
              <div style={{ display: 'flex', background: 'var(--bg-main)', padding: '0.2rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-subtle)' }}>
                <button
                  type="button"
                  onClick={() => setViewMode('gallery')}
                  style={{
                    background: viewMode === 'gallery' ? 'var(--accent-violet)' : 'transparent',
                    color: viewMode === 'gallery' ? '#FFFFFF' : 'var(--text-secondary)',
                    border: 'none', padding: '0.25rem 0.55rem', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.3rem'
                  }}
                >
                  <LayoutGrid size={13} /> Gallery
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  style={{
                    background: viewMode === 'list' ? 'var(--accent-violet)' : 'transparent',
                    color: viewMode === 'list' ? '#FFFFFF' : 'var(--text-secondary)',
                    border: 'none', padding: '0.25rem 0.55rem', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.3rem'
                  }}
                >
                  <List size={13} /> List
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => onClearAll?.(activeTab)}
              className="btn btn-danger"
              style={{ padding: '0.35rem 0.75rem', fontSize: '0.78rem' }}
            >
              <Trash2 size={13} /> Reset Tab
            </button>
          </div>
        </div>

        {/* Category Tabs */}
        <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', marginBottom: '0.9rem' }}>
          {TABS.map(tab => (
            <button
              key={tab.id}
              type="button"
              data-testid={`collection-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className="btn btn-secondary"
              style={{
                fontSize: '0.78rem',
                padding: '0.35rem 0.75rem',
                background: activeTab === tab.id ? 'var(--accent-violet)' : 'var(--bg-input)',
                color: activeTab === tab.id ? '#FFFFFF' : 'var(--text-secondary)'
              }}
            >
              {tab.label} ({counts[tab.id]})
            </button>
          ))}
        </div>

        {/* Honest Browser-Local Disclosure */}
        <div style={{ background: 'rgba(30, 41, 59, 0.6)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '0.65rem 0.9rem', marginBottom: '1rem', fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
          <span>
            Stored locally in this browser only — data does not sync across devices.
          </span>
          {activeTab === 'animeIKnow' && animeIKnow.length > 0 && onPlayAnimePool && (
            <button
              type="button"
              onClick={() => onPlayAnimePool(animeIKnow.map(item => item.anime))}
              className="btn btn-primary"
              style={{ fontSize: '0.78rem', padding: '0.35rem 0.75rem' }}
            >
              <Play size={13} /> Play Challenge from Anime I Know ({animeIKnow.length})
            </button>
          )}
          {activeTab === 'missedQuestions' && missedQuestions.length > 0 && onPracticeMissed && (
            <button
              type="button"
              onClick={() => onPracticeMissed(missedQuestions)}
              className="btn btn-primary"
              style={{ fontSize: '0.78rem', padding: '0.35rem 0.75rem' }}
            >
              <Play size={13} /> Practice Missed Questions ({missedQuestions.length})
            </button>
          )}
        </div>

        {/* Empty State */}
        {currentItems.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
            No entries in {TABS.find(t => t.id === activeTab)?.label} yet.
          </div>
        ) : activeTab === 'missedQuestions' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            {missedQuestions.map(item => (
              <div key={item.id} style={{ background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '0.75rem 0.9rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <AlertTriangle size={14} color="var(--warning-text)" />
                    <strong style={{ color: 'var(--text-primary)', fontSize: '0.92rem' }}>{item.answer}</strong>
                    <span style={{ fontSize: '0.72rem', color: 'var(--accent-cyan)' }}>({item.mode})</span>
                  </div>
                  {item.explanation && (
                    <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                      {item.explanation.slice(0, 140)}{item.explanation.length > 140 ? '...' : ''}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteItem?.('missedQuestions', item.id)}
                  className="btn btn-ghost"
                  style={{ fontSize: '0.74rem', color: 'var(--danger-text)' }}
                >
                  <Trash2 size={13} /> Delete
                </button>
              </div>
            ))}
          </div>
        ) : viewMode === 'gallery' ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(195px, 1fr))', gap: '1rem' }}>
            {currentItems.map(item => (
              <article key={item.id} className="panel card-interactive" style={{ padding: '0.7rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setActiveDrawerAnime(item.anime)}
                  style={{ border: 'none', padding: 0, background: 'transparent', cursor: 'pointer' }}
                >
                  <img
                    src={item.anime?.posterUrl || LOCAL_POSTER_FALLBACK}
                    alt={item.anime?.title}
                    onError={handleImageFallback}
                    style={{ width: '100%', height: '240px', objectFit: 'cover', borderRadius: 'var(--radius-sm)' }}
                  />
                </button>
                <div style={{ flex: 1 }}>
                  <h3 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 0.2rem' }}>{item.anime?.title}</h3>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    {item.anime?.format || 'TV'}{item.anime?.year ? ` • ${item.anime.year}` : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
                  {onPlayAnimePool && (
                    <button type="button" onClick={() => onPlayAnimePool([item.anime])} className="btn btn-primary" style={{ fontSize: '0.72rem', padding: '0.28rem 0.5rem', flex: 1 }}>
                      <Play size={11} /> Play
                    </button>
                  )}
                  <button type="button" onClick={() => setActiveDrawerAnime(item.anime)} className="btn btn-secondary" style={{ fontSize: '0.72rem', padding: '0.28rem 0.5rem' }}>
                    <Info size={12} />
                  </button>
                  <button type="button" onClick={() => onDeleteItem?.(activeTab, item.id)} className="btn btn-ghost" style={{ fontSize: '0.72rem', padding: '0.28rem 0.45rem', color: 'var(--danger-text)' }} aria-label={`Remove ${item.anime?.title}`}>
                    <Trash2 size={12} />
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            {currentItems.map(item => (
              <div key={item.id} style={{ background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '0.75rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <img src={item.anime?.posterUrl || LOCAL_POSTER_FALLBACK} alt={item.anime?.title} onError={handleImageFallback} style={{ width: '48px', height: '68px', objectFit: 'cover', borderRadius: '4px' }} />
                  <div>
                    <strong style={{ color: 'var(--text-primary)', fontSize: '0.92rem' }}>{item.anime?.title}</strong>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                      {item.anime?.format || 'TV'}{item.anime?.year ? ` • ${item.anime.year}` : ''}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  {item.originalQuery && onReopenSearch && (
                    <button type="button" onClick={() => onReopenSearch(item)} className="btn btn-secondary" style={{ fontSize: '0.74rem', padding: '0.3rem 0.6rem' }}>
                      <RotateCcw size={12} /> Reopen Search
                    </button>
                  )}
                  <button type="button" onClick={() => setActiveDrawerAnime(item.anime)} className="btn btn-secondary" style={{ fontSize: '0.74rem', padding: '0.3rem 0.6rem' }}>
                    Details
                  </button>
                  <button type="button" onClick={() => onDeleteItem?.(activeTab, item.id)} className="btn btn-ghost" style={{ fontSize: '0.74rem', color: 'var(--danger-text)' }}>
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
