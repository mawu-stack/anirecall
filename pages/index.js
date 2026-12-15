// pages/index.js
import React, { useState, useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import Header from '../components/Header';
import SearchBar from '../components/SearchBar';
import ClueManager from '../components/ClueManager';
import CandidateList from '../components/CandidateList';
import FollowUpConversation from '../components/FollowUpConversation';
import CompareModal from '../components/CompareModal';
import CharacterFinder from '../components/CharacterFinder';
import ScreenshotSearch from '../components/ScreenshotSearch';
import MysteryMode from '../components/MysteryMode';
import SavedHistory from '../components/SavedHistory';
import SimilarVibes from '../components/SimilarVibes';
import RecallHeroArtwork from '../components/RecallHeroArtwork';
import VisualClueHelper from '../components/VisualClueHelper';
import CelebrationModal from '../components/CelebrationModal';
import RefineModal from '../components/RefineModal';
import AgentActivity from '../components/AgentActivity';
import DiscoverHub from '../components/DiscoverHub';
import FragmentToFocus from '../components/FragmentToFocus';
import Footer from '../components/Footer';
import AgentWorkspace from '../components/AgentWorkspace';
import InvestigationBoard from '../components/InvestigationBoard';
import { deriveArtworkAccent } from '../lib/artwork-accent';

const AmbientScene3D = dynamic(() => import('../components/AmbientScene3D'), { ssr: false });
import {
  EMPTY_COLLECTION,
  loadCollectionFromStorage,
  saveCollectionToStorage,
  addAnimeToBucket,
  removeCollectionEntry,
  recordMissedQuestion,
  recordPlayedQuestionKey,
  getCanonicalAnimeUid
} from '../lib/collection-storage';

export default function Home() {
  const [activeSection, setActiveSection] = useState('recall'); // 'recall' | 'discover' | 'challenges' | 'collection'
  const [currentMode, setCurrentMode] = useState('story'); // 'story' | 'character' | 'screenshot'
  const [searchMode, setSearchMode] = useState('story'); // 'story' | 'title'
  const [query, setQuery] = useState('');
  const [clues, setClues] = useState([]);
  const [candidates, setCandidates] = useState([]);
  const [excludedIds, setExcludedIds] = useState([]);
  const [answeredCategories, setAnsweredCategories] = useState([]);
  const [previousQuestions, setPreviousQuestions] = useState([]);
  const [followUpQuestion, setFollowUpQuestion] = useState(null);
  const [reasoningSummary, setReasoningSummary] = useState('');
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [providerStatus, setProviderStatus] = useState('idle');
  const [geminiDiagnostics, setGeminiDiagnostics] = useState(null);
  const [collaborationTrace, setCollaborationTrace] = useState(null);
  const [searchSessionId, setSearchSessionId] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [recallCancelled, setRecallCancelled] = useState(false);
  const [recallAccepted, setRecallAccepted] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // Modals & sub-flows
  const [comparisonData, setComparisonData] = useState(null);
  const [confirmedAnime, setConfirmedAnime] = useState(null);
  const [celebrationAnime, setCelebrationAnime] = useState(null);
  const [refiningCandidate, setRefiningCandidate] = useState(null);
  const [showSimilarVibes, setShowSimilarVibes] = useState(false);
  const [collection, setCollection] = useState(EMPTY_COLLECTION);
  const [challengeSelectedAnime, setChallengeSelectedAnime] = useState([]);
  const [recommendLikedAnime, setRecommendLikedAnime] = useState([]);
  const [practiceMissedQueue, setPracticeMissedQueue] = useState([]);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [showFragmentFocus, setShowFragmentFocus] = useState(true);
  const [selectedExample, setSelectedExample] = useState(null);
  const [showClueBuilder, setShowClueBuilder] = useState(false);
  const [agentTrace, setAgentTrace] = useState([]);
  const [confidenceLabel, setConfidenceLabel] = useState('');
  const [usedSources, setUsedSources] = useState([]);
  const [rejectedCandidates, setRejectedCandidates] = useState([]);
  const historyItems = collection.foundAnime || [];

  // Race condition & cancellation protection: invalidate & abort stale/cancelled requests
  const activeRequestIdRef = useRef(0);
  const activeAbortControllerRef = useRef(null);

  // Load & migrate saved collection from localStorage + sync browser Back/Forward & reduced motion
  useEffect(() => {
    const { collection: loaded } = loadCollectionFromStorage();
    setCollection(loaded);

    try {
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setReducedMotion(true);
      }
      const params = new URLSearchParams(window.location.search);
      const sec = params.get('section');
      if (sec && ['recall', 'discover', 'challenges', 'collection'].includes(sec)) {
        setActiveSection(sec);
      }
      const onPopState = (e) => {
        const nextSec = e.state?.section || new URLSearchParams(window.location.search).get('section') || 'recall';
        if (['recall', 'discover', 'challenges', 'collection'].includes(nextSec)) {
          setActiveSection(nextSec);
        }
      };
      window.addEventListener('popstate', onPopState);
      return () => window.removeEventListener('popstate', onPopState);
    } catch {}
  }, []);

  const navigateToSection = (sec) => {
    setActiveSection(sec);
    if (sec === 'recall' && currentMode !== 'story' && currentMode !== 'character' && currentMode !== 'screenshot') {
      setCurrentMode('story');
    }
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('section', sec);
      window.history.pushState({ section: sec }, '', url.toString());
    } catch {}
  };

  const updateCollection = (updater) => {
    setCollection(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      saveCollectionToStorage(next);
      return next;
    });
  };

  // Helper to ensure canonical namespaced UID across providers
  const getAnimeUid = (a) => getCanonicalAnimeUid(a);

  // Save history to localStorage (Found Anime bucket)
  const saveToHistory = (anime) => {
    updateCollection(prev => addAnimeToBucket(prev, 'foundAnime', anime, {
      originalQuery: query || clues.map(c => c.text).join(', '),
      cluesSnapshot: clues
    }));
  };

  const handleSaveToLater = (anime) => {
    updateCollection(prev => addAnimeToBucket(prev, 'savedForLater', anime));
  };

  const handleAddToAnimeIKnow = (anime) => {
    updateCollection(prev => addAnimeToBucket(prev, 'animeIKnow', anime));
  };

  const deleteCollectionItem = (bucketOrId, maybeId) => {
    if (maybeId) {
      updateCollection(prev => removeCollectionEntry(prev, bucketOrId, maybeId));
    } else {
      updateCollection(prev => removeCollectionEntry(prev, 'foundAnime', bucketOrId));
    }
  };

  const restoreCollectionItem = (bucket, item) => {
    if (!bucket || !item) return;
    updateCollection(prev => {
      const existing = Array.isArray(prev[bucket]) ? prev[bucket] : [];
      if (existing.some(e => e.id === item.id)) return prev;
      return { ...prev, [bucket]: [item, ...existing] };
    });
  };

  const clearCollectionBucket = (bucketName = 'foundAnime') => {
    updateCollection(prev => ({ ...prev, [bucketName]: [] }));
  };

  const handlePlayFromAnime = (animeOrList) => {
    const list = Array.isArray(animeOrList) ? animeOrList : [animeOrList];
    setPracticeMissedQueue([]);
    setChallengeSelectedAnime(list);
    navigateToSection('challenges');
  };

  const handlePracticeMissedFromCollection = (missedList) => {
    setChallengeSelectedAnime([]);
    setPracticeMissedQueue(Array.isArray(missedList) ? missedList : []);
    navigateToSection('challenges');
  };

  const handleLooksFamiliar = (cand) => {
    if (!cand) return;
    const visualHints = [];
    const simText = `Visual affinity with "${cand.title}"`;
    visualHints.push({
      id: `familiar-visual-${Date.now()}`,
      category: 'visual_similarity',
      text: simText,
      confidence: 'maybe',
      refTitle: cand.title,
      refGenres: Array.isArray(cand.genres) ? cand.genres.slice(0, 2) : [],
      refStudio: cand.studio || null
    });
    if (Array.isArray(cand.genres) && cand.genres[0]) {
      visualHints.push({
        id: `familiar-genre-${Date.now() + 1}`,
        category: 'genre',
        text: cand.genres[0],
        confidence: 'maybe'
      });
    }
    if (cand.year) {
      visualHints.push({
        id: `familiar-era-${Date.now() + 2}`,
        category: 'approx_year',
        text: `Around ${cand.year}`,
        confidence: 'maybe'
      });
    }
    const baseClues = clues.filter(c => c.category !== 'visual_similarity');
    const existingTexts = new Set(baseClues.map(c => c.text.toLowerCase()));
    const freshHints = visualHints.filter(h => !existingTexts.has(h.text.toLowerCase()));
    if (freshHints.length === 0) return;
    const merged = [...baseClues, ...freshHints];
    setClues(merged);
    executeSearch({ customClues: merged, isRefinement: true });
  };

  const handleUnsureCandidate = (cand) => {
    if (!cand?.title) return;
    setReasoningSummary(`Marked "${cand.title}" as unsure without excluding it. Refine or add clues to narrow down.`);
  };

  // Reopen a saved search from history
  const handleReopenSearch = (historyItem) => {
    setQuery(historyItem.originalQuery || '');
    setClues(historyItem.cluesSnapshot || []);
    setExcludedIds([]);
    setAnsweredCategories([]);
    setPreviousQuestions([]);
    setCurrentMode('story');
    executeSearch({
      customQuery: historyItem.originalQuery || '',
      customClues: historyItem.cluesSnapshot || [],
      customExcluded: [],
      isRefinement: true
    });
  };

  /**
   * Explicit New Search: immediately invalidates/cancels pending requests and resets
   * prior clues, exclusions, follow-up history, comparisons, open details, and stale summaries.
   */
  const handleNewSearch = (newQuery = '', overrideMode = null) => {
    // Invalidate & cancel any in-flight request immediately, even if no replacement starts
    activeRequestIdRef.current += 1;
    if (activeAbortControllerRef.current) {
      activeAbortControllerRef.current.abort();
      activeAbortControllerRef.current = null;
    }
    setIsLoading(false);

    const q = typeof newQuery === 'string' ? newQuery : '';
    setQuery(q);
    if (overrideMode) {
      setSearchMode(overrideMode);
    }
    setClues([]);
    setCandidates([]);
    setExcludedIds([]);
    setAnsweredCategories([]);
    setPreviousQuestions([]);
    setFollowUpQuestion(null);
    setComparisonData(null);
    setConfirmedAnime(null);
    setCelebrationAnime(null);
    setRefiningCandidate(null);
    setShowSimilarVibes(false);
    setReasoningSummary('');
    setGeminiDiagnostics(null);
    setCollaborationTrace(null);
    setProviderStatus('idle');
    setIsDemoMode(false);
    setErrorMessage('');
    setSearchSessionId(prev => prev + 1);

    if (q.trim()) {
      executeSearch({
        customQuery: q,
        customClues: [],
        customExcluded: [],
        customMode: overrideMode || searchMode,
        isNewSearch: true
      });
    }
  };

  /**
   * Mode switch handler: starts a clean new search when switching between Story and Title modes
   */
  const handleChangeSearchMode = (newMode) => {
    setSearchMode(newMode);
    if (clues.length > 0 || candidates.length > 0) {
      handleNewSearch(query, newMode);
    }
  };

  const handleUnifiedModeChange = (modeId) => {
    if (modeId === 'character' || modeId === 'screenshot') {
      setCurrentMode(modeId);
      return;
    }
    setCurrentMode('story');
    const nextSearchMode = modeId === 'title' ? 'title' : 'story';
    if (nextSearchMode !== searchMode) {
      handleChangeSearchMode(nextSearchMode);
    }
  };

  const handleCancelRecall = () => {
    activeRequestIdRef.current += 1;
    if (activeAbortControllerRef.current) {
      activeAbortControllerRef.current.abort();
    }
    setIsLoading(false);
    setRecallCancelled(true);
  };

  /**
   * Main agent search execution with race condition protection.
   */
  const executeSearch = async ({
    customQuery = null,
    customClues = null,
    customExcluded = null,
    customMode = null,
    followUpAnswer = null,
    feedback = null,
    isRefinement = false,
    isNewSearch = false
  } = {}) => {
    const q = customQuery !== null ? customQuery : query;
    const activeClues = customClues !== null ? customClues : clues;
    const activeExcluded = customExcluded !== null ? customExcluded : excludedIds;
    const activeMode = customMode !== null ? customMode : searchMode;

    if (!q.trim() && activeClues.length === 0) {
      setErrorMessage('Please describe a scene, character, or title before starting an investigation.');
      return;
    }

    // Increment request ID & abort any prior in-flight request
    const currentReqId = ++activeRequestIdRef.current;
    if (activeAbortControllerRef.current) {
      activeAbortControllerRef.current.abort();
    }
    const controller = new AbortController();
    activeAbortControllerRef.current = controller;

    setIsLoading(true);
    setRecallCancelled(false);
    setRecallAccepted(false);
    setErrorMessage('');
    if (isNewSearch) {
      setCollaborationTrace(null);
      setAgentTrace([]);
      setConfidenceLabel('');
      setUsedSources([]);
      setRejectedCandidates([]);
    }

    try {
      const res = await fetch('/api/agent/recall', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          query: q,
          existingClues: isNewSearch ? [] : activeClues,
          excludedIds: isNewSearch ? [] : activeExcluded,
          followUpAnswer,
          feedback,
          mode: activeMode,
          answeredCategories: isNewSearch ? [] : answeredCategories,
          previousQuestions: isNewSearch ? [] : previousQuestions,
          isRefinement: isRefinement && !isNewSearch
        })
      });

      const json = await res.json();

      // Guard: Ignore response if a newer search began or New Search cancelled this request
      if (currentReqId !== activeRequestIdRef.current) {
        return;
      }

      if (res.ok && json.success && json.data && json.ok !== false) {
        setClues(json.data.clues || []);
        setCandidates(json.data.candidates || []);
        setFollowUpQuestion(json.data.followUpQuestion || null);
        setReasoningSummary(json.data.reasoningSummary || '');
        setIsDemoMode(Boolean(json.data.isDemoMode));
        setProviderStatus(json.data.providerStatus || 'fallback_fixture');
        setGeminiDiagnostics(json.data.geminiDiagnostics || null);
        setCollaborationTrace(json.data.collaborationTrace || null);
        setAgentTrace(json.data.trace || []);
        setConfidenceLabel(json.data.confidenceLabel || '');
        setUsedSources(json.data.usedSources || []);
        if (json.data.answeredCategories) setAnsweredCategories(json.data.answeredCategories);
        if (json.data.previousQuestions) setPreviousQuestions(json.data.previousQuestions);
      } else {
        setCandidates([]);
        setFollowUpQuestion(null);
        setReasoningSummary('');
        setCollaborationTrace(null);
        setGeminiDiagnostics(null);
        setProviderStatus('request_failed');
        const friendlyMsg = json?.error && !/Error:|TypeError|ECONN|fetch failed/i.test(json.error)
          ? json.error
          : 'We could not reach the anime catalog right now. Please check your connection and retry.';
        setErrorMessage(friendlyMsg);
      }
    } catch (err) {
      if (err?.name === 'AbortError' || currentReqId !== activeRequestIdRef.current) {
        return;
      }
      setCandidates([]);
      setFollowUpQuestion(null);
      setReasoningSummary('');
      setCollaborationTrace(null);
      setGeminiDiagnostics(null);
      setProviderStatus('request_failed');
      const isTimeoutErr = /timeout|abort/i.test(err?.message || '');
      setErrorMessage(
        isTimeoutErr
          ? 'The investigation timed out before all sources responded. Please retry.'
          : 'You appear to be offline or the catalog service is temporarily unavailable. Please retry.'
      );
    } finally {
      if (currentReqId === activeRequestIdRef.current) {
        setIsLoading(false);
      }
    }
  };

  // Follow-up question answer
  const handleAnswerQuestion = (answerData) => {
    executeSearch({ followUpAnswer: answerData, isRefinement: true });
  };

  // Follow-up question skip
  const handleSkipQuestion = () => {
    setFollowUpQuestion(null);
  };

  // Confirm candidate ("Found it!")
  const handleConfirmCandidate = (candidate) => {
    setConfirmedAnime(candidate);
    setCelebrationAnime(candidate);
    saveToHistory(candidate);
  };

  // Exclude candidate ("That's not it")
  const handleExcludeCandidate = (candidate) => {
    const candidateUid = getAnimeUid(candidate);
    const updatedExcluded = [...excludedIds, candidateUid];
    setExcludedIds(updatedExcluded);
    setRejectedCandidates(prev => [
      ...prev.filter(r => r.uid !== candidateUid),
      { uid: candidateUid, title: candidate.title, reason: 'Rejected by user ("Not this one")' }
    ]);
    // Re-filter immediately excluding this candidate with feedback into the loop
    executeSearch({
      customExcluded: updatedExcluded,
      feedback: `User rejected ${candidate.title}; find another candidate matching clues.`,
      isRefinement: true
    });
  };

  // Refine candidate ("Close, but...") opens accessible inline RefineModal
  const handleOpenRefineModal = (candidate) => {
    setRefiningCandidate(candidate);
  };

  const handleApplyRefinement = (newClue) => {
    const updatedClues = [...clues, newClue];
    setClues(updatedClues);
    executeSearch({ customClues: updatedClues, isRefinement: true });
  };

  // Compare 2 candidates side-by-side
  const handleCompareCandidates = async (cand1, cand2) => {
    try {
      const res = await fetch('/api/agent/compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id1: getAnimeUid(cand1),
          id2: getAnimeUid(cand2),
          clues
        })
      });
      const json = await res.json();
      if (json.success && json.data) {
        setComparisonData(json.data);
      }
    } catch (err) {
      alert('Could not generate comparison: ' + err.message);
    }
  };

  const hasActiveSearch = clues.length > 0 || candidates.length > 0 || excludedIds.length > 0;

  return (
    <>
      <AmbientScene3D candidates={candidates} reducedMotion={reducedMotion} />
      <div className={`app-container ${reducedMotion ? 'reduced-motion' : ''}`} style={{ position: 'relative', zIndex: 1 }}>
      {/* Header & Global Four-Section Navigation */}
      <Header
        activeSection={activeSection}
        onSelectSection={navigateToSection}
        currentMode={currentMode}
        onSelectMode={(mode) => setCurrentMode(mode)}
        isDemoMode={isDemoMode}
        providerStatus={providerStatus}
        geminiDiagnostics={geminiDiagnostics}
        reducedMotion={reducedMotion}
        onToggleReducedMotion={() => setReducedMotion(r => !r)}
      />

      {/* Error state alert */}
      {errorMessage && (
        <div
          className="fade-in"
          style={{
            background: 'var(--danger-bg)',
            border: '1px solid var(--danger-border)',
            color: 'var(--danger-text)',
            borderRadius: 'var(--radius-md)',
            padding: '0.85rem 1.15rem',
            marginBottom: '1.5rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center'
          }}
        >
          <span>{errorMessage}</span>
          <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center' }}>
            <button
              type="button"
              data-testid="recall-retry-btn"
              onClick={() => executeSearch({ isRefinement: clues.length > 0 })}
              className="btn btn-secondary"
              style={{ fontSize: '0.76rem', padding: '0.28rem 0.65rem' }}
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => setErrorMessage('')}
              className="btn-ghost"
              style={{ color: 'var(--danger-text)' }}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Mode View: Story / Scene Search (Default) */}
      <div key={activeSection} className={reducedMotion ? '' : 'section-depth-transition'}>
      {activeSection === 'recall' && currentMode === 'story' && (
        <main>
          {!hasActiveSearch && !isLoading ? (
            <section
              className="recall-hero-grid"
              aria-label="Memory Recovery"
              style={{
                backgroundImage: `radial-gradient(circle at 72% 45%, ${deriveArtworkAccent(selectedExample).soft}, transparent 54%)`,
                transition: 'background-image 0.5s ease'
              }}
            >
              {/* LEFT: Expressive Editorial Headline, Supporting Copy, Compact Search */}
              <div className="recall-hero-copy">
                <span className="archive-index" style={{ color: 'var(--accent-orange-bright)', fontWeight: 700 }}>
                  01 // MEMORY RECOVERY
                </span>
                <h1 className="recall-hero-headline">
                  Recover fragments of <span className="editorial-accent">anime memories.</span>
                </h1>
                <p className="recall-hero-sub">
                  Describe a half-remembered scene, character, or title. AniRecall compares your clues with anime catalog records.
                </p>

                <SearchBar
                  query={query}
                  onChangeQuery={(val) => {
                    setQuery(val);
                    if (selectedExample && val !== selectedExample.query) {
                      setSelectedExample(null);
                    }
                  }}
                  onSearch={() => {
                    setSelectedExample(null);
                    executeSearch({ isNewSearch: clues.length === 0 });
                  }}
                  onNewSearch={(q = '', m) => {
                    setSelectedExample(null);
                    handleNewSearch(q, m);
                  }}
                  hasActiveSearch={hasActiveSearch}
                  isLoading={isLoading}
                  searchMode={searchMode}
                  currentMode={currentMode}
                  onChangeSearchMode={handleChangeSearchMode}
                  onChangeUnifiedMode={handleUnifiedModeChange}
                  selectedExample={selectedExample}
                  showClueBuilder={showClueBuilder}
                  onToggleClueBuilder={() => setShowClueBuilder(prev => !prev)}
                  onDemoRevisionCycle={() => {
                    const demoQ = 'Girl enters a spirit bathhouse after her parents turn into pigs';
                    setSelectedExample(null);
                    setQuery(demoQ);
                    executeSearch({ customQuery: demoQ, isNewSearch: true });
                  }}
                />

                {showClueBuilder && (
                  <div style={{ width: '100%', maxWidth: '580px', marginTop: '0.9rem' }}>
                    <VisualClueHelper
                      clues={clues}
                      onUpdateClues={(newClues) => {
                        setClues(newClues);
                        executeSearch({ customClues: newClues, isRefinement: true });
                      }}
                    />
                  </div>
                )}
              </div>

              {/* RIGHT: Dominant Selected Artwork / 3D Memory Gallery */}
              <RecallHeroArtwork
                selectedId={selectedExample?.id || null}
                reducedMotion={reducedMotion}
                onSelectExample={(item) => {
                  setSelectedExample(item);
                  setQuery(item.query);
                }}
              />
            </section>
          ) : (
            <>
              <div style={{ marginBottom: '1.25rem' }}>
                <SearchBar
                  query={query}
                  onChangeQuery={(val) => setQuery(val)}
                  onSearch={() => executeSearch({ isNewSearch: clues.length === 0 })}
                  onNewSearch={(q = '', m) => {
                    setSelectedExample(null);
                    handleNewSearch(q, m);
                  }}
                  hasActiveSearch={hasActiveSearch}
                  isLoading={isLoading}
                  searchMode={searchMode}
                  currentMode={currentMode}
                  onChangeSearchMode={handleChangeSearchMode}
                  onChangeUnifiedMode={handleUnifiedModeChange}
                  showClueBuilder={showClueBuilder}
                  onToggleClueBuilder={() => setShowClueBuilder(prev => !prev)}
                />
              </div>

              {showClueBuilder && (
                <VisualClueHelper
                  clues={clues}
                  onUpdateClues={(newClues) => {
                    setClues(newClues);
                    executeSearch({ customClues: newClues, isRefinement: true });
                  }}
                />
              )}
            </>
          )}

          {/* Recovery Actions near the top when search yields 0 candidates */}
          {hasActiveSearch && candidates.length === 0 && !isLoading && (
            <div
              className="panel fade-in"
              style={{
                marginBottom: '1.25rem',
                padding: '1rem 1.25rem',
                background: 'rgba(30, 41, 59, 0.7)',
                borderColor: 'var(--border-subtle)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.75rem'
              }}
            >
              <div>
                <p style={{ fontWeight: 700, margin: '0 0 0.2rem', color: 'var(--text-primary)', fontSize: '0.92rem' }}>
                  No candidates match your current memory combination
                </p>
                <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
                  Try relaxing restrictive year/format filters, removing ambiguous clues, or searching by exact title.
                </p>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => handleNewSearch('', 'story')}
                  className="btn btn-primary"
                  style={{ fontSize: '0.8rem', padding: '0.35rem 0.8rem' }}
                >
                  Start New Search
                </button>
                <button
                  type="button"
                  onClick={() => handleChangeSearchMode('title')}
                  className="btn btn-secondary"
                  style={{ fontSize: '0.8rem', padding: '0.35rem 0.8rem' }}
                >
                  Switch to Exact Title
                </button>
                {excludedIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setExcludedIds([]);
                      executeSearch({ customExcluded: [], isRefinement: true });
                    }}
                    className="btn btn-ghost"
                    style={{ fontSize: '0.8rem', padding: '0.35rem 0.8rem' }}
                  >
                    Clear Exclusions
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Desktop Two-Column Layout (Shown during active search, loading, or cancellation) */}
          {(hasActiveSearch || isLoading || recallCancelled) && (
            <div className="main-workspace">
            {/* Left Column: Clue Management & Agent Conversation */}
            <section aria-label="Memory Clues and Follow-up Questions">
              <ClueManager
                clues={clues}
                onApplyClues={(newClues) => {
                  setClues(newClues);
                  executeSearch({ customClues: newClues, isRefinement: true });
                }}
                onUpdateClues={(newClues) => {
                  setClues(newClues);
                  executeSearch({ customClues: newClues, isRefinement: true });
                }}
                onRefreshSearch={() => executeSearch({ isRefinement: true })}
                isLoading={isLoading}
              />

              {followUpQuestion && (
                <FollowUpConversation
                  questionData={followUpQuestion}
                  onAnswerQuestion={handleAnswerQuestion}
                  onSkipQuestion={handleSkipQuestion}
                  isLoading={isLoading}
                />
              )}

              {/* Exclusions counter */}
              {excludedIds.length > 0 && (
                <div
                  data-testid="excluded-counter"
                  style={{
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-md)',
                  padding: '0.65rem 0.95rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: '0.82rem',
                  color: 'var(--text-muted)'
                }}>
                  <span>Excluded {excludedIds.length} candidate(s) from current search.</span>
                  <button
                    type="button"
                    onClick={() => {
                      setExcludedIds([]);
                      executeSearch({ customExcluded: [], isRefinement: true });
                    }}
                    className="btn btn-ghost"
                    style={{ fontSize: '0.76rem', padding: '0.2rem 0.5rem' }}
                  >
                    Reset Exclusions
                  </button>
                </div>
              )}
            </section>

            {/* Right Column: Ranked Grounded Results & Agent Activity */}
            <section aria-label="Candidate Results">
              {showFragmentFocus && candidates.length > 0 && !isLoading && (
                <FragmentToFocus
                  clues={clues}
                  topCandidate={candidates[0]}
                  reducedMotion={reducedMotion}
                  onSkip={() => setShowFragmentFocus(false)}
                />
              )}
              <InvestigationBoard
                isLoading={isLoading}
                clues={clues}
                candidates={candidates}
                rejectedCandidates={rejectedCandidates}
                trace={agentTrace}
                confidenceLabel={confidenceLabel}
                providerStatus={providerStatus}
                isDemoMode={isDemoMode}
                usedSources={usedSources}
                reducedMotion={reducedMotion}
                onConfirmTop={(cand) => {
                  setRecallAccepted(true);
                  handleConfirmCandidate(cand);
                }}
                onRejectTop={handleExcludeCandidate}
                onAddClueWithFeedback={(text) => {
                  const newClue = {
                    id: `clue-user-${Date.now()}`,
                    category: 'scene',
                    text,
                    confidence: 'sure'
                  };
                  const updatedClues = [...clues, newClue];
                  setClues(updatedClues);
                  executeSearch({
                    customClues: updatedClues,
                    feedback: `User added clue: ${text}`,
                    isRefinement: true
                  });
                }}
              />
              <AgentWorkspace
                testId="recall-agent-workspace"
                taskTitle="Investigate This Memory"
                taskDescription={reasoningSummary || 'Interpreter extracts clues, Researcher queries the catalog, and Reviewer verifies evidence before accepting.'}
                constraintsSummary={`${searchMode === 'title' ? 'Exact Title' : 'Story'} • ${clues.length} clue(s) • ${excludedIds.length} excluded`}
                status={
                  isLoading
                    ? 'running'
                    : recallCancelled
                    ? 'cancelled'
                    : errorMessage
                    ? 'failed'
                    : candidates.length === 0 && hasActiveSearch
                    ? 'unresolved'
                    : hasActiveSearch
                    ? 'completed'
                    : 'idle'
                }
                activeStageLabel="Interpreting clues, searching catalog & reviewing evidence"
                trace={collaborationTrace}
                accepted={recallAccepted}
                startLabel="Investigate this memory"
                onStart={() => executeSearch({ isNewSearch: clues.length === 0 })}
                onCancel={handleCancelRecall}
                onEditConstraints={() => setShowClueBuilder(true)}
                onAccept={() => setRecallAccepted(true)}
                onRetry={() => executeSearch({ isRefinement: clues.length > 0 })}
              />
              <CandidateList
                candidates={candidates}
                searchSessionId={searchSessionId}
                onConfirmCandidate={handleConfirmCandidate}
                onExcludeCandidate={handleExcludeCandidate}
                onLooksFamiliar={handleLooksFamiliar}
                onUnsureCandidate={handleUnsureCandidate}
                onRefineCandidate={handleOpenRefineModal}
                onCompareCandidates={handleCompareCandidates}
                onPlayFromAnime={handlePlayFromAnime}
                onSaveToLater={handleSaveToLater}
                onAddToAnimeIKnow={handleAddToAnimeIKnow}
                reasoningSummary={reasoningSummary}
                isLoading={isLoading}
              />
            </section>
            </div>
          )}
        </main>
      )}

      {/* Mode View: Character Finder */}
      {activeSection === 'recall' && currentMode === 'character' && (
        <div>
          <div style={{ marginBottom: '1rem' }}>
            <SearchBar
              query={query}
              onChangeQuery={(val) => setQuery(val)}
              onSearch={() => {}}
              onNewSearch={handleNewSearch}
              hasActiveSearch={hasActiveSearch}
              isLoading={isLoading}
              searchMode={searchMode}
              currentMode={currentMode}
              onChangeSearchMode={handleChangeSearchMode}
              onChangeUnifiedMode={handleUnifiedModeChange}
            />
          </div>
          <CharacterFinder
            onSelectAnimeFromCharacter={(title) => {
              setActiveSection('recall');
              setCurrentMode('story');
              handleNewSearch(title, 'title');
            }}
          />
        </div>
      )}

      {/* Mode View: Screenshot Search */}
      {activeSection === 'recall' && currentMode === 'screenshot' && (
        <div>
          <div style={{ marginBottom: '1rem' }}>
            <SearchBar
              query={query}
              onChangeQuery={(val) => setQuery(val)}
              onSearch={() => {}}
              onNewSearch={handleNewSearch}
              hasActiveSearch={hasActiveSearch}
              isLoading={isLoading}
              searchMode={searchMode}
              currentMode={currentMode}
              onChangeSearchMode={handleChangeSearchMode}
              onChangeUnifiedMode={handleUnifiedModeChange}
            />
          </div>
          <ScreenshotSearch
            onSelectAnime={(title) => {
              setActiveSection('recall');
              setCurrentMode('story');
              handleNewSearch(title, 'title');
            }}
          />
        </div>
      )}

      {/* Section View: Discover */}
      {activeSection === 'discover' && (
        <DiscoverHub
          onPlayAnime={handlePlayFromAnime}
          onSaveToLater={handleSaveToLater}
          onAddToAnimeIKnow={handleAddToAnimeIKnow}
          onAddToChallengePool={(anime) => {
            setChallengeSelectedAnime(prev => [...(prev || []).filter(x => x.title !== anime.title), anime]);
          }}
          initialLikedAnime={recommendLikedAnime}
          reducedMotion={reducedMotion}
          animeIKnowUids={(collection.animeIKnow || []).map(x => getAnimeUid(x.anime))}
          savedForLaterUids={(collection.savedForLater || []).map(x => getAnimeUid(x.anime))}
        />
      )}

      {/* Section View: Anime Challenges */}
      {activeSection === 'challenges' && (
        <MysteryMode
          initialSelectedAnime={challengeSelectedAnime}
          initialPracticeMissed={practiceMissedQueue}
          animeIKnowPool={(collection.animeIKnow || []).map(x => x.anime)}
          recentlyPlayedKeys={collection.recentlyPlayedKeys || []}
          onRecordPlayedKey={(key) => updateCollection(prev => recordPlayedQuestionKey(prev, key))}
          onRecordMissedQuestion={(missed) => updateCollection(prev => recordMissedQuestion(prev, missed))}
          onSaveForLater={handleSaveToLater}
          onSelectAnime={(title) => {
            setActiveSection('recall');
            setCurrentMode('story');
            handleNewSearch(title, 'title');
          }}
        />
      )}

      {/* Section View: My Collection */}
      {activeSection === 'collection' && (
        <SavedHistory
          collection={collection}
          historyItems={historyItems}
          onReopenSearch={(item) => {
            setActiveSection('recall');
            handleReopenSearch(item);
          }}
          onDeleteItem={deleteCollectionItem}
          onRestoreItem={restoreCollectionItem}
          onClearAll={clearCollectionBucket}
          onPlayAnimePool={handlePlayFromAnime}
          onRecommendFromSelected={(items) => {
            setRecommendLikedAnime(items || []);
            navigateToSection('discover');
          }}
          onPracticeMissed={handlePracticeMissedFromCollection}
          onSaveToLater={handleSaveToLater}
          onAddToAnimeIKnow={handleAddToAnimeIKnow}
        />
      )}
      </div>

      {/* Modals */}
      {refiningCandidate && (
        <RefineModal
          candidate={refiningCandidate}
          onClose={() => setRefiningCandidate(null)}
          onAddRefinement={handleApplyRefinement}
        />
      )}

      {celebrationAnime && (
        <CelebrationModal
          anime={celebrationAnime}
          onClose={() => setCelebrationAnime(null)}
          onOpenSimilarVibes={() => {
            setCelebrationAnime(null);
            setShowSimilarVibes(true);
          }}
        />
      )}

      {comparisonData && (
        <CompareModal
          comparisonData={comparisonData}
          onClose={() => setComparisonData(null)}
          onConfirmCandidate={handleConfirmCandidate}
        />
      )}

      {showSimilarVibes && confirmedAnime && (
        <SimilarVibes
          confirmedAnime={confirmedAnime}
          onClose={() => setShowSimilarVibes(false)}
          onSelectRecommended={(title) => {
            handleNewSearch(title, 'title');
          }}
        />
      )}

      {/* Global Application Footer with Developer Credits */}
      <Footer />
    </div>
    </>
  );
}
