// components/MysteryMode.jsx
// Anime Challenges: Quick Play & 10-Round Sessions, Guess the Anime, Guess the Character,
// Deep Cut Challenge, Mixed Mode, Adaptive Difficulty, Custom Anime Picker, and Visual Reveals.

import React, { useState, useEffect, useRef } from 'react';
import {
  HelpCircle,
  ChevronRight,
  ChevronDown,
  CheckCircle2,
  RotateCcw,
  Eye,
  Trophy,
  ArrowRight,
  Sparkles,
  User,
  Flame,
  ShieldCheck,
  Flag,
  Copy,
  Check,
  ExternalLink,
  AlertTriangle,
  Search,
  Plus,
  X,
  Layers
} from 'lucide-react';
import { formatChallengePreparationSummary } from '../lib/challenge-format';
import { LOCAL_POSTER_FALLBACK, handleImageFallback } from '../lib/image-fallback';

const MODE_OPTIONS = [
  { id: 'guess_anime', label: 'Guess the Anime', desc: 'Text clues or progressive poster reveal', icon: Sparkles },
  { id: 'guess_character', label: 'Guess the Character', desc: 'Portraits, traits & series links', icon: User },
  { id: 'deep_cut', label: 'Deep Cut Challenge', desc: 'Supporting cast & lower-popularity picks', icon: Flame },
  { id: 'mixed', label: 'Mixed', desc: 'Alternates anime & character rounds', icon: Layers }
];

const DIFFICULTY_OPTIONS = [
  { id: 'casual', label: 'Casual' },
  { id: 'fan', label: 'Fan' },
  { id: 'core_fan', label: 'Core Fan' },
  { id: 'adaptive', label: 'Adaptive' }
];

export default function MysteryMode({
  onSelectAnime,
  initialSelectedAnime = [],
  initialPracticeMissed = [],
  animeIKnowPool = [],
  recentlyPlayedKeys = [],
  onRecordPlayedKey,
  onRecordMissedQuestion
}) {
  const [challengeMode, setChallengeMode] = useState('guess_anime');
  const [difficulty, setDifficulty] = useState('casual');
  const [roundType, setRoundType] = useState('text'); // 'text' | 'poster_crop'
  const [spoilerOptIn, setSpoilerOptIn] = useState(false);

  // Session & Pool Configuration
  const [sessionLength, setSessionLength] = useState(1); // 1 = Quick Play, 10 = 10-Round Session
  const [poolSource, setPoolSource] = useState(initialSelectedAnime.length > 0 ? 'custom' : 'global'); // 'global' | 'known' | 'custom'
  const [customAnimeList, setCustomAnimeList] = useState(initialSelectedAnime);
  const [includeRelated, setIncludeRelated] = useState(false);
  const [allowRepeat, setAllowRepeat] = useState(false);

  // Searchable Anime Picker
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerResults, setPickerResults] = useState([]);
  const [pickerLoading, setPickerLoading] = useState(false);

  // Active Round State
  const [roundToken, setRoundToken] = useState('');
  const [challengeData, setChallengeData] = useState(null);
  const [prepSummary, setPrepSummary] = useState(null);
  const [showPrepDetails, setShowPrepDetails] = useState(false);

  const [unavailableInfo, setUnavailableInfo] = useState(null);
  const [limitationNote, setLimitationNote] = useState('');
  const [userGuess, setUserGuess] = useState('');
  const [choiceOptions, setChoiceOptions] = useState(null);
  const [multipleChoiceUsed, setMultipleChoiceUsed] = useState(false);

  const [isSolved, setIsSolved] = useState(false);
  const [isRevealed, setIsRevealed] = useState(false);
  const [answerSummary, setAnswerSummary] = useState(null);
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [rightAnimeBanner, setRightAnimeBanner] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isActionPending, setIsActionPending] = useState(false);
  const activeRoundReqRef = useRef(0);

  // Session Metrics
  const [roundIndex, setRoundIndex] = useState(1);
  const [sessionExcludedKeys, setSessionExcludedKeys] = useState([]);
  const [sessionResults, setSessionResults] = useState([]); // { answer, mode, correct, points, hintsUsed, explanation, posterUrl }
  const [sessionFinished, setSessionFinished] = useState(false);
  const [practiceQueue, setPracticeQueue] = useState(null);

  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [personalBest, setPersonalBest] = useState(0);
  const [lastAwarded, setLastAwarded] = useState(0);

  const [reportDraft, setReportDraft] = useState('');
  const [reportCopied, setReportCopied] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const hasHydratedSessionRef = useRef(false);

  useEffect(() => {
    try {
      const savedBest = Number(localStorage.getItem('anirecall_challenge_best') || 0);
      if (!Number.isNaN(savedBest) && savedBest > 0) setPersonalBest(savedBest);
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setPrefersReducedMotion(true);
      }
      if (initialSelectedAnime.length === 0 && initialPracticeMissed.length === 0) {
        const savedSession = sessionStorage.getItem('anirecall_active_session_v1');
        if (savedSession) {
          const parsed = JSON.parse(savedSession);
          if (parsed && parsed.sessionLength > 1 && !parsed.sessionFinished && parsed.roundIndex <= parsed.sessionLength) {
            setSessionLength(parsed.sessionLength);
            setRoundIndex(parsed.roundIndex);
            setScore(parsed.score || 0);
            setStreak(parsed.streak || 0);
            setSessionResults(Array.isArray(parsed.sessionResults) ? parsed.sessionResults : []);
            if (parsed.challengeMode) setChallengeMode(parsed.challengeMode);
            if (parsed.difficulty) setDifficulty(parsed.difficulty);
          }
        }
      }
    } catch {}
  }, []);

  useEffect(() => {
    if (!hasHydratedSessionRef.current) {
      hasHydratedSessionRef.current = true;
      return;
    }
    try {
      if (sessionLength > 1 && !sessionFinished) {
        sessionStorage.setItem('anirecall_active_session_v1', JSON.stringify({
          sessionLength,
          roundIndex,
          score,
          streak,
          sessionResults,
          challengeMode,
          difficulty,
          sessionFinished
        }));
      } else {
        sessionStorage.removeItem('anirecall_active_session_v1');
      }
    } catch {}
  }, [sessionLength, roundIndex, score, streak, sessionResults, challengeMode, difficulty, sessionFinished]);

  useEffect(() => {
    if (initialPracticeMissed && initialPracticeMissed.length > 0) {
      const first = initialPracticeMissed[0];
      setPracticeQueue(initialPracticeMissed);
      setSessionLength(initialPracticeMissed.length);
      setSessionFinished(false);
      setRoundIndex(1);
      setSessionResults([]);
      setScore(0);
      setStreak(0);
      startNewRound(first.mode || 'guess_anime', difficulty, roundType, spoilerOptIn, {
        nextPoolSource: 'custom',
        nextCustomAnime: [{ title: first.animeTitle || first.answer }],
        nextAllowRepeat: true,
        nextSessionLength: initialPracticeMissed.length,
        resetSession: true
      });
    } else if (initialSelectedAnime && initialSelectedAnime.length > 0) {
      setPracticeQueue(null);
      setCustomAnimeList(initialSelectedAnime);
      setPoolSource('custom');
      startNewRound(challengeMode, difficulty, roundType, spoilerOptIn, {
        nextPoolSource: 'custom',
        nextCustomAnime: initialSelectedAnime,
        resetSession: true
      });
    }
  }, [initialSelectedAnime, initialPracticeMissed]);

  const activeSelectedAnime = poolSource === 'known'
    ? animeIKnowPool
    : poolSource === 'custom'
      ? customAnimeList
      : [];

  const updateScoreAndStreak = (earned, won) => {
    setLastAwarded(earned);
    if (won) {
      const nextScore = score + earned;
      setScore(nextScore);
      setStreak(s => s + 1);
      if (nextScore > personalBest) {
        setPersonalBest(nextScore);
        try { localStorage.setItem('anirecall_challenge_best', String(nextScore)); } catch {}
      }
    } else {
      setStreak(0);
    }
  };

  const computeAdaptiveAccuracy = (results = sessionResults) => {
    if (!results.length) return null;
    const wins = results.filter(r => r.correct).length;
    return wins / results.length;
  };

  const startNewRound = async (
    nextMode = challengeMode,
    nextDiff = difficulty,
    nextRoundType = roundType,
    nextSpoilers = spoilerOptIn,
    opts = {}
  ) => {
    const reqId = ++activeRoundReqRef.current;
    const effectivePoolSource = opts.nextPoolSource || poolSource;
    const effectiveCustomAnime = opts.nextCustomAnime || customAnimeList;
    const effectiveIncludeRelated = typeof opts.nextIncludeRelated === 'boolean' ? opts.nextIncludeRelated : includeRelated;
    const effectiveAllowRepeat = typeof opts.nextAllowRepeat === 'boolean' ? opts.nextAllowRepeat : allowRepeat;
    const effectiveSessionLength = opts.nextSessionLength || sessionLength;
    const effectiveSelected = effectivePoolSource === 'known'
      ? animeIKnowPool
      : effectivePoolSource === 'custom'
        ? effectiveCustomAnime
        : [];

    const isReset = Boolean(opts.resetSession);
    const nextRoundNum = isReset ? 1 : (opts.nextRoundIndex || roundIndex);
    const nextExcluded = isReset ? [...recentlyPlayedKeys] : (opts.nextExcluded || [...recentlyPlayedKeys, ...sessionExcludedKeys]);
    setRoundIndex(nextRoundNum);

    if (isReset) {
      setRoundIndex(1);
      setSessionResults([]);
      setSessionFinished(false);
      setScore(0);
      setStreak(0);
      setSessionExcludedKeys([]);
    }

    setIsLoading(true);
    setIsActionPending(false);
    setUnavailableInfo(null);
    setLimitationNote('');
    setChallengeData(null);
    setRoundToken('');
    setPrepSummary(null);
    setIsSolved(false);
    setIsRevealed(false);
    setAnswerSummary(null);
    setFeedbackMsg('');
    setRightAnimeBanner('');
    setUserGuess('');
    setChoiceOptions(null);
    setMultipleChoiceUsed(false);
    setLastAwarded(0);
    setReportDraft('');
    setReportCopied(false);

    try {
      let res;
      const usePost = effectiveSelected.length > 0 || nextExcluded.length > 0 || effectiveSessionLength > 1 || nextDiff === 'adaptive';
      if (usePost) {
        res = await fetch('/api/mystery/game', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'start',
            mode: nextMode,
            difficulty: nextDiff,
            roundType: (nextMode === 'guess_anime' || nextMode === 'mixed') ? nextRoundType : 'text',
            spoilerOptIn: nextSpoilers,
            selectedAnime: effectiveSelected,
            includeRelated: effectiveIncludeRelated,
            excludeQuestionKeys: nextExcluded,
            allowRepeat: effectiveAllowRepeat,
            requestedRounds: effectiveSessionLength,
            adaptiveAccuracy: computeAdaptiveAccuracy(isReset ? [] : sessionResults)
          })
        });
      } else {
        const params = new URLSearchParams({
          mode: nextMode,
          difficulty: nextDiff,
          roundType: nextMode === 'guess_anime' ? nextRoundType : 'text',
          spoilers: String(nextSpoilers)
        });
        res = await fetch(`/api/mystery/game?${params.toString()}`);
      }

      const json = await res.json();
      if (reqId !== activeRoundReqRef.current) return;

      if (json.success && json.unavailable) {
        setUnavailableInfo({
          reason: json.limitationNote || 'No suitable verified challenge candidates are available for this configuration.',
          insufficientPool: Boolean(json.insufficientPool),
          poolExhausted: Boolean(json.poolExhausted),
          availableTotal: json.availableTotal || 0,
          alternatives: json.alternatives || []
        });
        setPrepSummary(json.preparationSummary || null);
      } else if (json.success && json.data) {
        setChallengeData(json.data);
        setRoundToken(json.data.roundToken || '');
        setPrepSummary(json.data.preparationSummary || null);
        setLimitationNote(json.limitationNote || '');
        setRoundIndex(nextRoundNum);
        if (json.data.questionKey) {
          setSessionExcludedKeys(prev => [...prev, json.data.questionKey]);
          onRecordPlayedKey?.(json.data.questionKey);
        }
      } else {
        setUnavailableInfo({ reason: json.error || 'Could not start challenge round.', alternatives: [] });
      }
    } catch {
      if (reqId !== activeRoundReqRef.current) return;
      setUnavailableInfo({ reason: 'Network error while preparing challenge round.', alternatives: [] });
    } finally {
      if (reqId === activeRoundReqRef.current) setIsLoading(false);
    }
  };

  useEffect(() => {
    if (initialSelectedAnime.length === 0 && initialPracticeMissed.length === 0) {
      let resumedMode = challengeMode;
      let resumedDiff = difficulty;
      let resumedLen = sessionLength;
      let resumedIdx = roundIndex;
      try {
        const savedSession = sessionStorage.getItem('anirecall_active_session_v1');
        if (savedSession) {
          const parsed = JSON.parse(savedSession);
          if (parsed && parsed.sessionLength > 1 && !parsed.sessionFinished) {
            resumedMode = parsed.challengeMode || challengeMode;
            resumedDiff = parsed.difficulty || difficulty;
            resumedLen = parsed.sessionLength;
            resumedIdx = parsed.roundIndex || 1;
          }
        }
      } catch {}
      startNewRound(resumedMode, resumedDiff, roundType, spoilerOptIn, {
        nextSessionLength: resumedLen,
        nextRoundIndex: resumedIdx
      });
    }
  }, []);

  const searchPickerAnime = async (q) => {
    setPickerQuery(q);
    if (!q.trim()) {
      setPickerResults([]);
      return;
    }
    setPickerLoading(true);
    try {
      const res = await fetch(`/api/discover?collection=popular&search=${encodeURIComponent(q.trim())}&perPage=6`);
      const json = await res.json();
      if (json?.success && json?.data?.items) {
        setPickerResults(json.data.items);
      }
    } catch {} finally {
      setPickerLoading(false);
    }
  };

  const recordRoundOutcome = ({ correct, points, summary }) => {
    const hintsUsed = challengeData?.revealedHints?.length || 1;
    const entry = {
      answer: summary?.title || 'Unknown',
      animeTitle: summary?.exploreTitle || summary?.title || 'Unknown',
      mode: challengeData?.mode || challengeMode,
      questionType: challengeData?.questionType || 'anime',
      questionKey: challengeData?.questionKey || null,
      hints: challengeData?.revealedHints || [],
      explanation: summary?.explanation || '',
      posterUrl: summary?.posterUrl || null,
      correct,
      points,
      hintsUsed
    };
    setSessionResults(prev => [...prev, entry]);
    if (!correct) {
      onRecordMissedQuestion?.(entry);
    }
  };

  const handleRevealHint = async () => {
    if (!roundToken || isActionPending || isSolved || isRevealed) return;
    const reqId = activeRoundReqRef.current;
    setIsActionPending(true);
    setFeedbackMsg('');
    try {
      const res = await fetch('/api/mystery/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roundToken, action: 'hint' })
      });
      const json = await res.json();
      if (reqId !== activeRoundReqRef.current) return;
      if (json.success && json.data) {
        setRoundToken(json.data.roundToken);
        setChallengeData(prev => prev ? { ...prev, revealedHints: json.data.revealedHints } : prev);
      } else {
        setFeedbackMsg(json.error || 'Could not reveal next hint.');
      }
    } catch {
      if (reqId === activeRoundReqRef.current) setFeedbackMsg('Failed to reveal hint.');
    } finally {
      if (reqId === activeRoundReqRef.current) setIsActionPending(false);
    }
  };

  const handleEnableChoices = async () => {
    if (!roundToken || isActionPending || isSolved || isRevealed || choiceOptions) return;
    const reqId = activeRoundReqRef.current;
    setIsActionPending(true);
    try {
      const res = await fetch('/api/mystery/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roundToken, action: 'enable_choices' })
      });
      const json = await res.json();
      if (reqId !== activeRoundReqRef.current) return;
      if (json.success && json.data) {
        setRoundToken(json.data.roundToken);
        setChoiceOptions(json.data.options || []);
        setMultipleChoiceUsed(true);
      }
    } catch {} finally {
      if (reqId === activeRoundReqRef.current) setIsActionPending(false);
    }
  };

  const submitGuessText = async (guessStr) => {
    if (!roundToken || isActionPending || isSolved || isRevealed || !guessStr.trim()) return;
    const reqId = activeRoundReqRef.current;
    setIsActionPending(true);
    setFeedbackMsg('');
    setRightAnimeBanner('');

    try {
      const res = await fetch('/api/mystery/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roundToken, action: 'guess', guess: guessStr.trim() })
      });
      const json = await res.json();
      if (reqId !== activeRoundReqRef.current) return;

      if (!json.success) {
        setFeedbackMsg(json.error || 'Could not evaluate guess.');
      } else if (json.data?.rightAnimeWrongCharacter) {
        setRoundToken(json.data.roundToken);
        setRightAnimeBanner(json.data.message || 'Right anime! Now name the character.');
      } else if (json.data?.correct) {
        setRoundToken(json.data.roundToken);
        setIsSolved(true);
        setAnswerSummary(json.data.answerSummary);
        updateScoreAndStreak(json.data.scoreAwarded || 0, true);
        recordRoundOutcome({ correct: true, points: json.data.scoreAwarded || 0, summary: json.data.answerSummary });
      } else if (json.data?.outOfAttempts) {
        setRoundToken(json.data.roundToken);
        setIsRevealed(true);
        setAnswerSummary(json.data.answerSummary);
        setFeedbackMsg(json.data.message || 'Maximum attempts reached.');
        updateScoreAndStreak(0, false);
        recordRoundOutcome({ correct: false, points: 0, summary: json.data.answerSummary });
      } else {
        setRoundToken(json.data.roundToken);
        setChallengeData(prev => prev ? { ...prev, attemptsUsed: json.data.attemptsUsed } : prev);
        setFeedbackMsg(json.data.message || 'Not quite right. Try another clue!');
      }
    } catch {
      if (reqId === activeRoundReqRef.current) setFeedbackMsg('Network error submitting guess.');
    } finally {
      if (reqId === activeRoundReqRef.current) setIsActionPending(false);
    }
  };

  const handleRevealAnswer = async () => {
    if (!roundToken || isActionPending || isSolved || isRevealed) return;
    const reqId = activeRoundReqRef.current;
    setIsActionPending(true);
    try {
      const res = await fetch('/api/mystery/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roundToken, action: 'reveal' })
      });
      const json = await res.json();
      if (reqId !== activeRoundReqRef.current) return;
      if (json.success && json.data) {
        setRoundToken(json.data.roundToken);
        setIsRevealed(true);
        setAnswerSummary(json.data.answerSummary);
        updateScoreAndStreak(0, false);
        recordRoundOutcome({ correct: false, points: 0, summary: json.data.answerSummary });
      }
    } catch {} finally {
      if (reqId === activeRoundReqRef.current) setIsActionPending(false);
    }
  };

  const handleAdvanceSession = () => {
    if (practiceQueue && practiceQueue.length > 0) {
      const nextList = practiceQueue.slice(1);
      setPracticeQueue(nextList);
      if (nextList.length === 0) {
        setSessionFinished(true);
        return;
      }
      startNewRound(nextList[0].mode || challengeMode, difficulty, roundType, spoilerOptIn, {
        nextPoolSource: 'custom',
        nextCustomAnime: [{ title: nextList[0].animeTitle || nextList[0].answer }],
        nextAllowRepeat: true,
        nextRoundIndex: roundIndex + 1
      });
      return;
    }
    if (roundIndex >= sessionLength) {
      setSessionFinished(true);
      return;
    }
    startNewRound(challengeMode, difficulty, roundType, spoilerOptIn, {
      nextRoundIndex: roundIndex + 1
    });
  };

  const handlePracticeMissed = () => {
    const missed = sessionResults.filter(r => !r.correct);
    if (!missed.length) return;
    const first = missed[0];
    setPracticeQueue(missed);
    setSessionLength(missed.length);
    setSessionFinished(false);
    setRoundIndex(1);
    setSessionResults([]);
    startNewRound(first.mode || 'guess_anime', difficulty, roundType, spoilerOptIn, {
      nextPoolSource: 'custom',
      nextCustomAnime: [{ title: first.animeTitle || first.answer }],
      nextAllowRepeat: true,
      nextSessionLength: missed.length,
      resetSession: true
    });
  };

  // Visual reveal CSS calculation (progressive blur/zoom tied to revealedHints.length)
  const hintsRevealedCount = challengeData?.revealedHints?.length || 1;
  const totalHintsCount = challengeData?.totalHints || 3;
  const isCharacterImg = challengeData?.imageKind === 'character_portrait';
  const isPosterCrop = challengeData?.imageKind === 'poster_crop';
  const revealCompleted = isSolved || isRevealed;

  const getVisualStyle = () => {
    if (revealCompleted) {
      return { filter: 'none', transform: 'scale(1)', transition: prefersReducedMotion ? 'none' : 'all 0.35s ease' };
    }
    const progress = Math.min(1, hintsRevealedCount / Math.max(1, totalHintsCount));
    if (isPosterCrop) {
      const blurPx = Math.max(0, Math.round((1 - progress) * 10));
      const scale = 1.65 - progress * 0.55;
      return {
        filter: `blur(${blurPx}px)`,
        transform: `scale(${scale.toFixed(2)})`,
        transformOrigin: 'center center',
        transition: prefersReducedMotion ? 'none' : 'all 0.35s ease'
      };
    }
    if (isCharacterImg) {
      const scale = 1.45 - progress * 0.4;
      const blurPx = hintsRevealedCount === 1 ? 2 : 0;
      return {
        filter: blurPx ? `blur(${blurPx}px)` : 'none',
        transform: `scale(${scale.toFixed(2)})`,
        transformOrigin: 'center top',
        transition: prefersReducedMotion ? 'none' : 'all 0.35s ease'
      };
    }
    return {};
  };

  const handleCreateReport = () => {
    const summaryText = `AniRecall Challenge Issue Report\nMode: ${challengeMode} | Difficulty: ${difficulty}\nRound ID: ${challengeData?.roundId || 'N/A'}\nReason: Potential bad clue or spoiler\nNotes: `;
    setReportDraft(summaryText);
  };

  const handleCopyReport = () => {
    if (!reportDraft) return;
    navigator.clipboard?.writeText(reportDraft).then(() => {
      setReportCopied(true);
      setTimeout(() => setReportCopied(false), 2000);
    }).catch(() => {});
  };

  // Final Session Summary Screen
  if (sessionFinished) {
    const totalPlayed = sessionResults.length;
    const totalCorrect = sessionResults.filter(r => r.correct).length;
    const accuracyPct = totalPlayed > 0 ? Math.round((totalCorrect / totalPlayed) * 100) : 0;
    const totalHints = sessionResults.reduce((sum, r) => sum + (r.hintsUsed || 1), 0);
    const missed = sessionResults.filter(r => !r.correct);

    return (
      <div className="fade-in" style={{ maxWidth: '820px', margin: '0 auto' }}>
        <div className="panel" data-testid="session-summary-screen">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '1rem' }}>
            <Trophy size={24} color="var(--accent-cyan)" />
            <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800 }}>Session Complete</h2>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.75rem', marginBottom: '1.25rem' }}>
            <div style={{ background: 'var(--bg-input)', padding: '0.85rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Accuracy</div>
              <div style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--accent-cyan)' }}>{accuracyPct}% ({totalCorrect}/{totalPlayed})</div>
            </div>
            <div style={{ background: 'var(--bg-input)', padding: '0.85rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Total Points</div>
              <div style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--accent-violet-light)' }}>{score}</div>
            </div>
            <div style={{ background: 'var(--bg-input)', padding: '0.85rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Hints Used</div>
              <div style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--text-primary)' }}>{totalHints}</div>
            </div>
          </div>

          {missed.length > 0 && (
            <div style={{ marginBottom: '1.25rem' }}>
              <h3 style={{ fontSize: '0.92rem', fontWeight: 700, marginBottom: '0.5rem' }}>Missed Answers ({missed.length})</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                {missed.map((m, idx) => (
                  <div key={idx} style={{ background: 'var(--bg-input)', padding: '0.55rem 0.75rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-subtle)', fontSize: '0.82rem' }}>
                    <strong>{m.answer}</strong> <span style={{ color: 'var(--text-muted)' }}>({m.mode})</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
            {missed.length > 0 && (
              <button type="button" onClick={handlePracticeMissed} className="btn btn-secondary">
                Practice missed questions ({missed.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setPracticeQueue(null);
                startNewRound(challengeMode, difficulty, roundType, spoilerOptIn, { resetSession: true });
              }}
              className="btn btn-primary"
            >
              <RotateCcw size={14} /> Play again
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fade-in" style={{ maxWidth: '880px', margin: '0 auto' }}>
      <div className="panel" style={{ marginBottom: '1.5rem' }}>
        {/* Header & Session Scoreboard */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.9rem', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <HelpCircle size={22} color="var(--accent-cyan)" />
            <h2 style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
              Anime Challenges
            </h2>
          </div>

          <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="badge badge-demo" style={{ fontSize: '0.76rem' }}>
              Round {roundIndex} / {sessionLength}
            </span>
            <span className="badge badge-demo" style={{ fontSize: '0.78rem' }}>
              <Trophy size={13} color="var(--accent-cyan)" style={{ marginRight: '4px' }} />
              Score: <strong style={{ marginLeft: '3px', color: 'var(--text-primary)' }}>{score}</strong>
            </span>
            <span className="badge badge-demo" style={{ fontSize: '0.78rem' }}>
              Streak: <strong style={{ marginLeft: '3px', color: 'var(--accent-violet-light)' }}>{streak}</strong>
            </span>
          </div>
        </div>

        {/* Casual Stateless Scoring Disclosure */}
        <div style={{ background: 'rgba(139, 92, 246, 0.08)', border: '1px solid rgba(139, 92, 246, 0.22)', borderRadius: 'var(--radius-sm)', padding: '0.45rem 0.75rem', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.9rem' }}>
          <strong>Casual mode:</strong> Scores &amp; streaks use stateless browser-local tracking (replayable across serverless instances without a persistent database).
        </div>

        {/* Session Length + Mode + Difficulty */}
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '0.75rem' }}>
          <button
            type="button"
            data-testid="session-quick-play"
            onClick={() => {
              setSessionLength(1);
              setPracticeQueue(null);
              startNewRound(challengeMode, difficulty, roundType, spoilerOptIn, { nextSessionLength: 1, resetSession: true });
            }}
            className="btn btn-secondary"
            style={{ fontSize: '0.76rem', padding: '0.32rem 0.65rem', background: sessionLength === 1 ? 'var(--accent-cyan)' : 'var(--bg-input)', color: sessionLength === 1 ? '#0B0F19' : 'var(--text-secondary)', fontWeight: 700 }}
          >
            Quick Play (1 Round)
          </button>
          <button
            type="button"
            data-testid="session-ten-rounds"
            onClick={() => {
              setSessionLength(10);
              setPracticeQueue(null);
              startNewRound(challengeMode, difficulty, roundType, spoilerOptIn, { nextSessionLength: 10, resetSession: true });
            }}
            className="btn btn-secondary"
            style={{ fontSize: '0.76rem', padding: '0.32rem 0.65rem', background: sessionLength === 10 ? 'var(--accent-cyan)' : 'var(--bg-input)', color: sessionLength === 10 ? '#0B0F19' : 'var(--text-secondary)', fontWeight: 700 }}
          >
            10-Round Session
          </button>
        </div>

        {/* Mode Selector */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '0.55rem', marginBottom: '0.9rem' }}>
          {MODE_OPTIONS.map(opt => {
            const Icon = opt.icon;
            const active = challengeMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                data-testid={`challenge-mode-${opt.id}`}
                onClick={() => {
                  setChallengeMode(opt.id);
                  startNewRound(opt.id, difficulty, roundType, spoilerOptIn, { resetSession: true });
                }}
                style={{
                  textAlign: 'left',
                  padding: '0.65rem 0.8rem',
                  borderRadius: 'var(--radius-md)',
                  border: active ? '1px solid var(--accent-cyan)' : '1px solid var(--border-subtle)',
                  background: active ? 'rgba(6, 182, 212, 0.1)' : 'var(--bg-input)',
                  color: 'var(--text-primary)',
                  cursor: 'pointer'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 700, fontSize: '0.84rem' }}>
                  <Icon size={14} color={active ? 'var(--accent-cyan)' : 'var(--text-muted)'} />
                  {opt.label}
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>{opt.desc}</div>
              </button>
            );
          })}
        </div>

        {/* Difficulty, Visual Mode & Pool Source */}
        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center', marginBottom: '0.9rem', paddingBottom: '0.75rem', borderBottom: '1px solid var(--border-subtle)' }}>
          <div style={{ display: 'flex', gap: '0.3rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginRight: '0.2rem' }}>Difficulty:</span>
            {DIFFICULTY_OPTIONS.map(d => (
              <button
                key={d.id}
                type="button"
                data-testid={`difficulty-${d.id}`}
                onClick={() => {
                  setDifficulty(d.id);
                  startNewRound(challengeMode, d.id, roundType, spoilerOptIn, { resetSession: true });
                }}
                className="btn btn-secondary"
                style={{
                  fontSize: '0.74rem',
                  padding: '0.25rem 0.6rem',
                  background: difficulty === d.id ? 'var(--accent-violet)' : 'var(--bg-input)',
                  color: difficulty === d.id ? '#fff' : 'var(--text-secondary)'
                }}
              >
                {d.label}
              </button>
            ))}
          </div>

          {(challengeMode === 'guess_anime' || challengeMode === 'mixed') && (
            <button
              type="button"
              onClick={() => {
                const nextType = roundType === 'text' ? 'poster_crop' : 'text';
                setRoundType(nextType);
                startNewRound(challengeMode, difficulty, nextType, spoilerOptIn, { resetSession: false });
              }}
              className="btn btn-secondary"
              style={{ fontSize: '0.74rem', padding: '0.25rem 0.6rem' }}
            >
              Visual Reveal: <strong>{roundType === 'poster_crop' ? 'Poster Reveal ON' : 'Text Only'}</strong>
            </button>
          )}

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.75rem', color: 'var(--text-secondary)', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={spoilerOptIn}
              onChange={(e) => {
                setSpoilerOptIn(e.target.checked);
                startNewRound(challengeMode, difficulty, roundType, e.target.checked, { resetSession: false });
              }}
            />
            Allow spoilers
          </label>
        </div>

        {/* Anime Pool Selector & Searchable Picker */}
        <div style={{ background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '0.65rem 0.85rem', marginBottom: '0.9rem' }}>
          <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Question Pool:</span>
              <button
                type="button"
                onClick={() => {
                  setPoolSource('global');
                  startNewRound(challengeMode, difficulty, roundType, spoilerOptIn, { nextPoolSource: 'global', resetSession: true });
                }}
                className="btn btn-secondary"
                style={{ fontSize: '0.73rem', padding: '0.22rem 0.55rem', background: poolSource === 'global' ? 'var(--accent-violet)' : 'var(--bg-card)' }}
              >
                Global Catalog
              </button>
              <button
                type="button"
                disabled={animeIKnowPool.length === 0}
                onClick={() => {
                  setPoolSource('known');
                  startNewRound(challengeMode, difficulty, roundType, spoilerOptIn, { nextPoolSource: 'known', resetSession: true });
                }}
                className="btn btn-secondary"
                style={{ fontSize: '0.73rem', padding: '0.22rem 0.55rem', background: poolSource === 'known' ? 'var(--accent-violet)' : 'var(--bg-card)' }}
              >
                Anime I Know ({animeIKnowPool.length})
              </button>
              <button
                type="button"
                onClick={() => setPoolSource('custom')}
                className="btn btn-secondary"
                style={{ fontSize: '0.73rem', padding: '0.22rem 0.55rem', background: poolSource === 'custom' ? 'var(--accent-violet)' : 'var(--bg-card)' }}
              >
                Custom Picker ({customAnimeList.length})
              </button>
            </div>

            {poolSource !== 'global' && (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.73rem', color: 'var(--text-secondary)', cursor: 'pointer' }} title="When enabled, catalog sequels/prequels/spin-offs are added to your selected pool.">
                <input
                  type="checkbox"
                  checked={includeRelated}
                  onChange={(e) => {
                    setIncludeRelated(e.target.checked);
                    if (activeSelectedAnime.length > 0) {
                      startNewRound(challengeMode, difficulty, roundType, spoilerOptIn, { nextIncludeRelated: e.target.checked, resetSession: true });
                    }
                  }}
                />
                Include related seasons (optional)
              </label>
            )}
          </div>

          {poolSource === 'custom' && (
            <div style={{ marginTop: '0.6rem', paddingTop: '0.6rem', borderTop: '1px solid var(--border-subtle)' }}>
              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginBottom: '0.5rem' }}>
                {customAnimeList.map((a, idx) => (
                  <span key={a.uid || a.title || idx} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', background: 'var(--bg-card)', border: '1px solid var(--accent-cyan)', borderRadius: 'var(--radius-full)', padding: '0.18rem 0.55rem', fontSize: '0.74rem' }}>
                    {a.title}
                    <button
                      type="button"
                      onClick={() => {
                        const next = customAnimeList.filter((_, i) => i !== idx);
                        setCustomAnimeList(next);
                        if (next.length > 0) {
                          startNewRound(challengeMode, difficulty, roundType, spoilerOptIn, { nextPoolSource: 'custom', nextCustomAnime: next, resetSession: true });
                        }
                      }}
                      style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 0 }}
                      aria-label={`Remove ${a.title}`}
                    >
                      <X size={12} />
                    </button>
                  </span>
                ))}
              </div>

              <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center' }}>
                <div style={{ position: 'relative', flex: 1 }}>
                  <Search size={13} style={{ position: 'absolute', left: '0.6rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    value={pickerQuery}
                    onChange={(e) => searchPickerAnime(e.target.value)}
                    placeholder="Search catalog to add anime to your challenge pool..."
                    style={{ width: '100%', background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-sm)', padding: '0.35rem 0.6rem 0.35rem 1.85rem', fontSize: '0.78rem', color: 'var(--text-primary)' }}
                  />
                </div>
              </div>

              {pickerLoading && <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.3rem' }}>Searching catalog...</div>}
              {pickerResults.length > 0 && (
                <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.45rem' }}>
                  {pickerResults.map(item => (
                    <button
                      key={item.uid || item.title}
                      type="button"
                      onClick={() => {
                        const next = [...customAnimeList.filter(x => x.title !== item.title), item];
                        setCustomAnimeList(next);
                        setPickerResults([]);
                        setPickerQuery('');
                        startNewRound(challengeMode, difficulty, roundType, spoilerOptIn, { nextPoolSource: 'custom', nextCustomAnime: next, resetSession: true });
                      }}
                      className="btn btn-secondary"
                      style={{ fontSize: '0.72rem', padding: '0.22rem 0.5rem' }}
                    >
                      <Plus size={11} /> {item.title} {item.year ? `(${item.year})` : ''}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Collapsible Question Preparation Activity */}
        {prepSummary && (() => {
          const prepDisplay = formatChallengePreparationSummary(prepSummary);
          return (
            <div style={{ marginBottom: '1rem', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', background: 'var(--bg-input)' }}>
              <button
                type="button"
                aria-expanded={showPrepDetails}
                aria-controls="challenge-prep-details"
                data-testid="challenge-prep-toggle"
                onClick={() => setShowPrepDetails(p => !p)}
                style={{
                  width: '100%', background: 'transparent', border: 'none', color: 'var(--text-secondary)',
                  padding: '0.55rem 0.85rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  flexWrap: 'wrap', gap: '0.5rem', fontSize: '0.78rem', cursor: 'pointer'
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                  {showPrepDetails ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                  <ShieldCheck size={14} color="var(--accent-cyan)" />
                  Question Preparation: <strong>{prepDisplay.modeLabel}</strong>
                  {prepSummary.revisionCount > 0 && ' • Revised once'}
                </span>
                <span style={{ color: 'var(--text-muted)' }}>Outcome: {prepDisplay.outcomeLabel}</span>
              </button>

              {showPrepDetails && (
                <div id="challenge-prep-details" style={{ padding: '0.55rem 0.85rem 0.75rem', borderTop: '1px solid var(--border-subtle)', fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                  {(prepSummary.events || []).map((ev, i) => {
                    const roleMap = {
                      curator: 'Quiz Curator',
                      ai_verifier: 'AI Evidence Verifier',
                      deterministic_guard: 'Deterministic Check',
                      verifier: 'Deterministic Check'
                    };
                    return (
                      <div key={i} style={{ marginBottom: '0.25rem' }}>
                        <strong>{roleMap[ev.role] || ev.role}:</strong> {ev.outcome}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

        {limitationNote && (
          <div style={{ background: 'var(--warning-bg)', border: '1px solid var(--warning-border)', color: 'var(--warning-text)', borderRadius: 'var(--radius-md)', padding: '0.65rem 0.9rem', fontSize: '0.8rem', marginBottom: '1rem' }}>
            {limitationNote}
          </div>
        )}

        {isLoading && (
          <div style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--text-secondary)' }}>
            Preparing verified challenge round...
          </div>
        )}

        {/* Unavailable / Small-Pool / Exhausted-Pool Recovery */}
        {!isLoading && unavailableInfo && (
          <div style={{ background: 'var(--bg-input)', border: '1px solid var(--warning-border)', borderRadius: 'var(--radius-md)', padding: '1.25rem', textAlign: 'center' }}>
            <AlertTriangle size={24} color="var(--warning-text)" style={{ marginBottom: '0.5rem' }} />
            <p style={{ fontSize: '0.92rem', color: 'var(--text-primary)', marginBottom: '0.85rem' }}>{unavailableInfo.reason}</p>
            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center', flexWrap: 'wrap' }}>
              {unavailableInfo.alternatives.includes('allow_repeat') && (
                <button
                  type="button"
                  onClick={() => {
                    setAllowRepeat(true);
                    startNewRound(challengeMode, difficulty, roundType, spoilerOptIn, { nextAllowRepeat: true });
                  }}
                  className="btn btn-primary"
                  style={{ fontSize: '0.8rem' }}
                >
                  Allow Repeats &amp; Continue
                </button>
              )}
              {unavailableInfo.alternatives.includes('shorter_session') && sessionResults.length > 0 && (
                <button type="button" onClick={() => setSessionFinished(true)} className="btn btn-secondary" style={{ fontSize: '0.8rem' }}>
                  Finish Shorter Session ({sessionResults.length} Rounds)
                </button>
              )}
              {unavailableInfo.alternatives.includes('guess_anime') && (
                <button
                  type="button"
                  onClick={() => {
                    setChallengeMode('guess_anime');
                    startNewRound('guess_anime', difficulty, roundType, spoilerOptIn);
                  }}
                  className="btn btn-secondary"
                  style={{ fontSize: '0.8rem' }}
                >
                  Switch to Anime-Only
                </button>
              )}
              {unavailableInfo.alternatives.includes('include_related') && (
                <button
                  type="button"
                  onClick={() => {
                    setIncludeRelated(true);
                    startNewRound(challengeMode, difficulty, roundType, spoilerOptIn, { nextIncludeRelated: true });
                  }}
                  className="btn btn-secondary"
                  style={{ fontSize: '0.8rem' }}
                >
                  Include Related Seasons
                </button>
              )}
            </div>
          </div>
        )}

        {/* Active Challenge Round */}
        {!isLoading && !unavailableInfo && challengeData && (
          <div>
            {/* Clear Question Prompt */}
            <div style={{ marginBottom: '0.85rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <h3 data-testid="challenge-prompt-heading" style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--accent-cyan)', margin: 0 }}>
                {challengeData.promptLabel || (challengeData.questionType === 'character' ? 'Name this character' : 'Name this anime')}
              </h3>
              {challengeData.effectiveDifficulty && (
                <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                  Difficulty: {challengeData.effectiveDifficulty}
                </span>
              )}
            </div>

            {/* Visual Reveal Artwork */}
            {challengeData.imageUrl && (
              <div style={{ marginBottom: '1rem', textAlign: 'center' }}>
                <div style={{ display: 'inline-block', overflow: 'hidden', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', maxWidth: '240px', maxHeight: '300px' }}>
                  <img
                    src={challengeData.imageUrl}
                    alt={challengeData.imageKind === 'character_portrait' ? 'Character portrait challenge' : 'Anime poster challenge'}
                    onError={handleImageFallback}
                    style={{
                      width: '220px',
                      height: '280px',
                      objectFit: 'cover',
                      display: 'block',
                      ...getVisualStyle()
                    }}
                  />
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
                  {challengeData.imageAttribution}
                  {!revealCompleted && ' • Progressive visual reveal (reduces crop/blur as hints unlock)'}
                </div>
              </div>
            )}

            {/* Revealed Hints */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', marginBottom: '1.15rem' }}>
              {(challengeData.revealedHints || []).map((hint, idx) => (
                <div
                  key={hint.stage || idx}
                  data-testid={`challenge-hint-${idx + 1}`}
                  style={{
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-md)',
                    padding: '0.75rem 0.95rem'
                  }}
                >
                  <div style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--accent-cyan)', marginBottom: '0.2rem' }}>
                    {hint.label || `Clue ${idx + 1}`}
                  </div>
                  <div style={{ fontSize: '0.9rem', color: 'var(--text-primary)', lineHeight: 1.45 }}>
                    {hint.text}
                  </div>
                </div>
              ))}
            </div>

            {/* Right Anime / Wrong Character Helpful Prompt (No Penalty) */}
            {rightAnimeBanner && (
              <div
                data-testid="right-anime-banner"
                style={{
                  background: 'rgba(6, 182, 212, 0.12)',
                  border: '1px solid var(--accent-cyan)',
                  color: 'var(--text-primary)',
                  borderRadius: 'var(--radius-md)',
                  padding: '0.65rem 0.85rem',
                  fontSize: '0.86rem',
                  fontWeight: 600,
                  marginBottom: '0.85rem'
                }}
              >
                {rightAnimeBanner}
              </div>
            )}

            {/* Guess Controls */}
            {!isSolved && !isRevealed && (
              <div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    submitGuessText(userGuess);
                  }}
                  style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.85rem', flexWrap: 'wrap' }}
                >
                  <input
                    type="text"
                    value={userGuess}
                    onChange={(e) => setUserGuess(e.target.value)}
                    placeholder={challengeData.inputPlaceholder || (challengeData.questionType === 'character' ? 'Enter character name...' : 'Enter anime title...')}
                    disabled={isActionPending}
                    style={{
                      flex: '1 1 240px',
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: 'var(--radius-md)',
                      padding: '0.6rem 0.85rem',
                      color: 'var(--text-primary)',
                      fontSize: '0.9rem'
                    }}
                  />
                  <button type="submit" className="btn btn-primary" disabled={!userGuess.trim() || isActionPending}>
                    Submit Guess
                  </button>
                </form>

                {feedbackMsg && (
                  <p style={{ fontSize: '0.84rem', color: 'var(--warning-text)', marginBottom: '0.75rem' }}>
                    {feedbackMsg}
                  </p>
                )}

                {choiceOptions && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.5rem', marginBottom: '0.85rem' }}>
                    {choiceOptions.map((opt, idx) => (
                      <button
                        key={idx}
                        type="button"
                        disabled={isActionPending}
                        onClick={() => submitGuessText(opt)}
                        className="btn btn-secondary"
                        style={{ justifyContent: 'flex-start', textAlign: 'left', fontSize: '0.84rem', padding: '0.55rem 0.75rem' }}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                )}

                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  {(challengeData.revealedHints?.length || 0) < (challengeData.totalHints || 0) && (
                    <button type="button" onClick={handleRevealHint} disabled={isActionPending} className="btn btn-secondary" style={{ fontSize: '0.8rem' }}>
                      Reveal Next Hint (-15 pts)
                    </button>
                  )}
                  {!choiceOptions && (
                    <button type="button" onClick={handleEnableChoices} disabled={isActionPending} className="btn btn-secondary" style={{ fontSize: '0.8rem' }}>
                      Show Multiple Choice (-20 pts)
                    </button>
                  )}
                  <button type="button" onClick={handleRevealAnswer} disabled={isActionPending} className="btn btn-ghost" style={{ fontSize: '0.8rem', marginLeft: 'auto' }}>
                    <Eye size={14} /> Give Up &amp; Reveal
                  </button>
                </div>
              </div>
            )}

            {/* Solved / Revealed Answer Card */}
            {(isSolved || isRevealed) && answerSummary && (
              <div style={{ background: 'var(--bg-input)', border: isSolved ? '1px solid var(--success-text)' : '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '1rem', marginTop: '0.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.65rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    {isSolved ? <CheckCircle2 size={20} color="var(--success-text)" /> : <Eye size={20} color="var(--text-muted)" />}
                    <strong style={{ fontSize: '1.05rem', color: 'var(--text-primary)' }}>
                      {isSolved ? `Correct! +${lastAwarded} pts` : 'Answer Revealed'}
                    </strong>
                  </div>
                  <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                    {onSelectAnime && (
                      <button
                        type="button"
                        onClick={() => onSelectAnime(answerSummary.exploreTitle || answerSummary.title)}
                        className="btn btn-secondary"
                        style={{ fontSize: '0.78rem' }}
                      >
                        Explore in Recall <ArrowRight size={13} />
                      </button>
                    )}
                    {sessionLength > 1 || (practiceQueue && practiceQueue.length > 0) ? (
                      <button type="button" onClick={handleAdvanceSession} className="btn btn-primary" style={{ fontSize: '0.8rem' }}>
                        {roundIndex >= sessionLength ? 'View Session Summary' : `Next Round (${roundIndex + 1}/${sessionLength})`}
                      </button>
                    ) : (
                      <button type="button" onClick={() => startNewRound()} className="btn btn-primary" style={{ fontSize: '0.8rem' }}>
                        <RotateCcw size={13} /> Play Another
                      </button>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '0.9rem', flexWrap: 'wrap' }}>
                  <img
                    src={answerSummary.posterUrl || LOCAL_POSTER_FALLBACK}
                    alt={answerSummary.title}
                    onError={handleImageFallback}
                    style={{ width: '80px', height: '112px', objectFit: 'cover', borderRadius: 'var(--radius-sm)' }}
                  />
                  <div style={{ flex: 1, minWidth: '200px' }}>
                    <h4 style={{ margin: '0 0 0.25rem', fontSize: '1rem', color: 'var(--text-primary)' }}>{answerSummary.title}</h4>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: '0.35rem' }}>
                      {answerSummary.englishTitle ? `${answerSummary.englishTitle} • ` : ''}{answerSummary.format || ''}{answerSummary.year ? ` (${answerSummary.year})` : ''}
                    </div>
                    <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.45, margin: 0 }}>
                      {answerSummary.explanation}
                    </p>
                    {answerSummary.sourceUrl && (
                      <a href={answerSummary.sourceUrl} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.75rem', color: 'var(--accent-cyan)', marginTop: '0.4rem' }}>
                        View Catalog Record <ExternalLink size={11} />
                      </a>
                    )}
                  </div>
                </div>

                <div style={{ marginTop: '0.75rem', paddingTop: '0.6rem', borderTop: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <button type="button" onClick={handleCreateReport} className="btn btn-ghost" style={{ fontSize: '0.74rem' }}>
                    <Flag size={12} /> Report Bad Clue / Spoiler
                  </button>
                  {reportDraft && (
                    <button type="button" onClick={handleCopyReport} className="btn btn-secondary" style={{ fontSize: '0.74rem' }}>
                      {reportCopied ? <Check size={12} /> : <Copy size={12} />}
                      {reportCopied ? 'Copied!' : 'Copy Report'}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
