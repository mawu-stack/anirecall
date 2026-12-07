// pages/index.js
import React, { useState, useEffect, useRef } from 'react';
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
import VisualExamples from '../components/VisualExamples';
import VisualClueHelper from '../components/VisualClueHelper';
import CelebrationModal from '../components/CelebrationModal';
import RefineModal from '../components/RefineModal';
import AgentActivity from '../components/AgentActivity';
import DiscoverHub from '../components/DiscoverHub';
import Footer from '../components/Footer';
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
  const [errorMessage, setErrorMessage] = useState('');

  // Modals & sub-flows
  const [comparisonData, setComparisonData] = useState(null);
  const [confirmedAnime, setConfirmedAnime] = useState(null);
  const [celebrationAnime, setCelebrationAnime] = useState(null);
  const [refiningCandidate, setRefiningCandidate] = useState(null);
  const [showSimilarVibes, setShowSimilarVibes] = useState(false);
  const [collection, setCollection] = useState(EMPTY_COLLECTION);
  const [challengeSelectedAnime, setChallengeSelectedAnime] = useState([]);
  const [practiceMissedQueue, setPracticeMissedQueue] = useState([]);
  const historyItems = collection.foundAnime || [];

  // Race condition & cancellation protection: invalidate & abort stale/cancelled requests
  const activeRequestIdRef = useRef(0);
  const activeAbortControllerRef = useRef(null);

  // Load & migrate saved collection from localStorage on mount
  useEffect(() => {
    const { collection: loaded } = loadCollectionFromStorage();
    setCollection(loaded);
  }, []);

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

  const clearCollectionBucket = (bucketName = 'foundAnime') => {
    if (confirm('Are you sure you want to clear this section from this browser?')) {
      updateCollection(prev => ({ ...prev, [bucketName]: [] }));
    }
  };

  const handlePlayFromAnime = (animeOrList) => {
    const list = Array.isArray(animeOrList) ? animeOrList : [animeOrList];
    setPracticeMissedQueue([]);
    setChallengeSelectedAnime(list);
    setActiveSection('challenges');
  };

  const handlePracticeMissedFromCollection = (missedList) => {
    setChallengeSelectedAnime([]);
    setPracticeMissedQueue(Array.isArray(missedList) ? missedList : []);
    setActiveSection('challenges');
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

  /**
   * Main agent search execution with race condition protection.
   */
  const executeSearch = async ({
    customQuery = null,
    customClues = null,
    customExcluded = null,
    customMode = null,
    followUpAnswer = null,
    isRefinement = false,
    isNewSearch = false
  } = {}) => {
    const q = customQuery !== null ? customQuery : query;
    const activeClues = customClues !== null ? customClues : clues;
    const activeExcluded = customExcluded !== null ? customExcluded : excludedIds;
    const activeMode = customMode !== null ? customMode : searchMode;

    if (!q.trim() && activeClues.length === 0) return;

    // Increment request ID & abort any prior in-flight request
    const currentReqId = ++activeRequestIdRef.current;
    if (activeAbortControllerRef.current) {
      activeAbortControllerRef.current.abort();
    }
    const controller = new AbortController();
    activeAbortControllerRef.current = controller;

    setIsLoading(true);
    setErrorMessage('');
    if (isNewSearch) {
      setCollaborationTrace(null);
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

      if (res.ok && json.success && json.data) {
        setClues(json.data.clues || []);
        setCandidates(json.data.candidates || []);
        setFollowUpQuestion(json.data.followUpQuestion || null);
        setReasoningSummary(json.data.reasoningSummary || '');
        setIsDemoMode(Boolean(json.data.isDemoMode));
        setProviderStatus(json.data.providerStatus || 'fallback_fixture');
        setGeminiDiagnostics(json.data.geminiDiagnostics || null);
        setCollaborationTrace(json.data.collaborationTrace || null);
        if (json.data.answeredCategories) setAnsweredCategories(json.data.answeredCategories);
        if (json.data.previousQuestions) setPreviousQuestions(json.data.previousQuestions);
      } else {
        setCandidates([]);
        setFollowUpQuestion(null);
        setReasoningSummary('');
        setCollaborationTrace(null);
        setGeminiDiagnostics(null);
        setProviderStatus('request_failed');
        setErrorMessage(json.error || 'Failed to process memory clues.');
      }
    } catch (err) {
      if (err?.name === 'AbortError' || currentReqId !== activeRequestIdRef.current) {
        return;
      }
      console.error('Search request failed:', err);
      setCandidates([]);
      setFollowUpQuestion(null);
      setReasoningSummary('');
      setCollaborationTrace(null);
      setGeminiDiagnostics(null);
      setProviderStatus('request_failed');
      setErrorMessage(err.message || 'Network error communicating with the AniRecall agent.');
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
    // Re-filter immediately excluding this candidate
    executeSearch({ customExcluded: updatedExcluded, isRefinement: true });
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
    <div className="app-container">
      {/* Header & Global Four-Section Navigation */}
      <Header
        activeSection={activeSection}
        onSelectSection={(sec) => {
          setActiveSection(sec);
          if (sec === 'recall' && currentMode !== 'story' && currentMode !== 'character' && currentMode !== 'screenshot') {
            setCurrentMode('story');
          }
        }}
        currentMode={currentMode}
        onSelectMode={(mode) => setCurrentMode(mode)}
        isDemoMode={isDemoMode}
        providerStatus={providerStatus}
        geminiDiagnostics={geminiDiagnostics}
      />

      {/* Recall Sub-Mode Switcher */}
      {activeSection === 'recall' && (
        <div style={{ display: 'flex', justifyContent: 'center', gap: '0.45rem', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
          {[
            { id: 'story', label: 'Story / Exact Title' },
            { id: 'character', label: 'Character Finder' },
            { id: 'screenshot', label: 'Screenshot Search' }
          ].map(sub => (
            <button
              key={sub.id}
              type="button"
              onClick={() => setCurrentMode(sub.id)}
              className="btn btn-secondary"
              style={{
                fontSize: '0.78rem',
                padding: '0.32rem 0.75rem',
                background: currentMode === sub.id ? 'rgba(139, 92, 246, 0.22)' : 'var(--bg-input)',
                borderColor: currentMode === sub.id ? 'var(--accent-violet)' : 'var(--border-subtle)',
                color: currentMode === sub.id ? 'var(--text-primary)' : 'var(--text-secondary)'
              }}
            >
              {sub.label}
            </button>
          ))}
        </div>
      )}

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
          <button
            type="button"
            onClick={() => setErrorMessage('')}
            className="btn-ghost"
            style={{ color: 'var(--danger-text)' }}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Mode View: Story / Scene Search (Default) */}
      {activeSection === 'recall' && currentMode === 'story' && (
        <main>
          {/* Top Search Area */}
          <SearchBar
            query={query}
            onChangeQuery={(val) => setQuery(val)}
            onSearch={() => executeSearch({ isNewSearch: clues.length === 0 })}
            onNewSearch={handleNewSearch}
            hasActiveSearch={hasActiveSearch}
            isLoading={isLoading}
            searchMode={searchMode}
            onChangeSearchMode={handleChangeSearchMode}
          />

          {/* Visual Clue Selector Helper ("Help Me Remember") */}
          <VisualClueHelper
            clues={clues}
            onUpdateClues={(newClues) => {
              setClues(newClues);
              executeSearch({ customClues: newClues, isRefinement: true });
            }}
          />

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

          {/* Image-backed Example Searches (Shown ONLY on welcoming initial start state) */}
          {!hasActiveSearch && !isLoading && (
            <VisualExamples
              onSelectExample={(exampleText) => {
                handleNewSearch(exampleText);
              }}
            />
          )}

          {/* Desktop Two-Column Layout */}
          <div className="main-workspace">
            {/* Left Column: Clue Management & Agent Conversation */}
            <section aria-label="Memory Clues and Follow-up Questions">
              <ClueManager
                clues={clues}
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
                <div style={{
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
              <AgentActivity
                trace={collaborationTrace}
                hasActiveSearch={hasActiveSearch}
                isLoading={isLoading}
              />
              <CandidateList
                candidates={candidates}
                searchSessionId={searchSessionId}
                onConfirmCandidate={handleConfirmCandidate}
                onExcludeCandidate={handleExcludeCandidate}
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
        </main>
      )}

      {/* Mode View: Character Finder */}
      {activeSection === 'recall' && currentMode === 'character' && (
        <CharacterFinder
          onSelectAnimeFromCharacter={(title) => {
            setActiveSection('recall');
            setCurrentMode('story');
            handleNewSearch(title, 'title');
          }}
        />
      )}

      {/* Mode View: Screenshot Search */}
      {activeSection === 'recall' && currentMode === 'screenshot' && (
        <ScreenshotSearch
          onSelectAnime={(title) => {
            setActiveSection('recall');
            setCurrentMode('story');
            handleNewSearch(title, 'title');
          }}
        />
      )}

      {/* Section View: Discover */}
      {activeSection === 'discover' && (
        <DiscoverHub
          onPlayAnime={handlePlayFromAnime}
          onSaveToLater={handleSaveToLater}
          onAddToAnimeIKnow={handleAddToAnimeIKnow}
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
          onClearAll={clearCollectionBucket}
          onPlayAnimePool={handlePlayFromAnime}
          onPracticeMissed={handlePracticeMissedFromCollection}
          onSaveToLater={handleSaveToLater}
          onAddToAnimeIKnow={handleAddToAnimeIKnow}
        />
      )}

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
  );
}
