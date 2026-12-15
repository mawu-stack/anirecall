// components/MysteryMode.jsx
// Anime Challenges: Separated Setup, Focused Gameplay, Session Results, Exact Missed Practice,
// Small-Pool Validation, and Shared Post-Reveal Exploration.

import React, { useState, useEffect, useRef } from 'react';
import {
  HelpCircle, ChevronRight, ChevronDown, CheckCircle2, RotateCcw, Eye, Trophy,
  ArrowRight, Sparkles, User, Flame, ShieldCheck, Flag, Copy, Check,
  ExternalLink, AlertTriangle, Search, Plus, X, Layers, SlidersHorizontal, Play
} from 'lucide-react';
import { formatChallengePreparationSummary } from '../lib/challenge-format';
import { LOCAL_POSTER_FALLBACK, handleImageFallback } from '../lib/image-fallback';
import ExploreThisAnime from './ExploreThisAnime';
import AgentWorkspace from './AgentWorkspace';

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
  onSaveForLater,
  initialSelectedAnime = [],
  initialPracticeMissed = [],
  animeIKnowPool = [],
  recentlyPlayedKeys = [],
  onRecordPlayedKey,
  onRecordMissedQuestion
}) {
  // Phase: 'setup' | 'playing' | 'summary'
  const [phase, setPhase] = useState('setup');

  // Setup Configuration (changing these does NOT auto-generate rounds)
  const [challengeMode, setChallengeMode] = useState('guess_anime');
  const [difficulty, setDifficulty] = useState('casual');
  const [roundType, setRoundType] = useState('text'); // 'text' | 'poster_crop'
  const [spoilerOptIn, setSpoilerOptIn] = useState(false);
  const [showOptionalSettings, setShowOptionalSettings] = useState(false);

  const [sessionLength, setSessionLength] = useState(1); // 1 = Quick Play, 10 = 10-Round Session
  const [poolSource, setPoolSource] = useState(initialSelectedAnime.length > 0 ? 'custom' : 'global');
  const [customAnimeList, setCustomAnimeList] = useState(initialSelectedAnime);
  const [includeRelated, setIncludeRelated] = useState(false);
  const [allowRepeat, setAllowRepeat] = useState(false);

  // Searchable Anime Picker
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerResults, setPickerResults] = useState([]);
  const [pickerLoading, setPickerLoading] = useState(false);
  const pickerInputRef = useRef(null);

  // Active Round State
  const [roundToken, setRoundToken] = useState('');
  const [challengeData, setChallengeData] = useState(null);
  const [prepSummary, setPrepSummary] = useState(null);
  const [showPrepDetails, setShowPrepDetails] = useState(false);

  const [unavailableInfo, setUnavailableInfo] = useState(null);
  const [singleAnimePrompt, setSingleAnimePrompt] = useState(null);
  const [limitationNote, setLimitationNote] = useState('');
  const [userGuess, setUserGuess] = useState('');
  const [choiceOptions, setChoiceOptions] = useState(null);
  const [multipleChoiceUsed, setMultipleChoiceUsed] = useState(false);

  const [isSolved, setIsSolved] = useState(false);
  const [isRevealed, setIsRevealed] = useState(false);
  const [roundOutcomeKind, setRoundOutcomeKind] = useState(''); // 'correct' | 'skipped' | 'out_of_attempts'
  const [answerSummary, setAnswerSummary] = useState(null);
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [rightAnimeBanner, setRightAnimeBanner] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isActionPending, setIsActionPending] = useState(false);
  const activeRoundReqRef = useRef(0);

  // Agent Challenge Session Preparation State
  const [prepStatus, setPrepStatus] = useState('idle'); // 'idle' | 'running' | 'completed' | 'unresolved' | 'cancelled' | 'failed'
  const [prepTrace, setPrepTrace] = useState(null);
  const [preparedRounds, setPreparedRounds] = useState([]);
  const [prepAccepted, setPrepAccepted] = useState(false);
  const prepAbortRef = useRef(null);
  const prepReqSeqRef = useRef(0);

  // Session Metrics
  const [roundIndex, setRoundIndex] = useState(1);
  const [sessionExcludedKeys, setSessionExcludedKeys] = useState([]);
  const [sessionResults, setSessionResults] = useState([]);
  const [practiceQueue, setPracticeQueue] = useState(null);

  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [personalBest, setPersonalBest] = useState(0);
  const [lastAwarded, setLastAwarded] = useState(0);

  const [reportDraft, setReportDraft] = useState('');
  const [reportCopied, setReportCopied] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const hasHydratedSessionRef = useRef(false);

  // Restore active multi-round session on refresh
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
          if (parsed && parsed.sessionLength > 1 && parsed.phase === 'playing' && parsed.roundIndex <= parsed.sessionLength) {
            setSessionLength(parsed.sessionLength);
            setRoundIndex(parsed.roundIndex);
            setScore(parsed.score || 0);
            setStreak(parsed.streak || 0);
            setSessionResults(Array.isArray(parsed.sessionResults) ? parsed.sessionResults : []);
            if (parsed.challengeMode) setChallengeMode(parsed.challengeMode);
            if (parsed.difficulty) setDifficulty(parsed.difficulty);
            setPhase('playing');
            startNewRound(parsed.challengeMode || 'guess_anime', parsed.difficulty || 'casual', roundType, spoilerOptIn, {
              nextSessionLength: parsed.sessionLength,
              nextRoundIndex: parsed.roundIndex
            });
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
      if (sessionLength > 1 && phase === 'playing') {
        sessionStorage.setItem('anirecall_active_session_v1', JSON.stringify({
          phase,
          sessionLength,
          roundIndex,
          score,
          streak,
          sessionResults,
          challengeMode,
          difficulty
        }));
      } else {
        sessionStorage.removeItem('anirecall_active_session_v1');
      }
    } catch {}
  }, [phase, sessionLength, roundIndex, score, streak, sessionResults, challengeMode, difficulty]);

  // Handle incoming "Play from this anime" or "Practice Missed Questions"
  useEffect(() => {
    if (initialPracticeMissed && initialPracticeMissed.length > 0) {
      startPracticeMissedSession(initialPracticeMissed);
    } else if (initialSelectedAnime && initialSelectedAnime.length > 0) {
      setPracticeQueue(null);
      setCustomAnimeList(initialSelectedAnime);
      setPoolSource('custom');
      if (initialSelectedAnime.length === 1 && challengeMode === 'guess_anime' && !includeRelated) {
        setSingleAnimePrompt({
          title: initialSelectedAnime[0]?.title || initialSelectedAnime[0]?.englishTitle || String(initialSelectedAnime[0]),
          animeObj: initialSelectedAnime[0]
        });
        setPhase('setup');
      } else {
        startNewRound(challengeMode, difficulty, roundType, spoilerOptIn, {
          nextPoolSource: 'custom',
          nextCustomAnime: initialSelectedAnime,
          resetSession: true
        });
      }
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
    return results.filter(r => r.correct).length / results.length;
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
    const nextSessionOnlyExcluded = isReset ? [] : sessionExcludedKeys;

    // Pre-session validation for 1-title Guess the Anime
    if (effectiveSelected.length === 1 && nextMode === 'guess_anime' && !effectiveIncludeRelated && !opts.confirmSingleAnimeRound && !opts.targetQuestionKey) {
      const onlyTitle = effectiveSelected[0]?.title || effectiveSelected[0]?.englishTitle || String(effectiveSelected[0]);
      setSingleAnimePrompt({ title: onlyTitle, animeObj: effectiveSelected[0] });
      setUnavailableInfo(null);
      setChallengeData(null);
      setIsLoading(false);
      setPhase('setup');
      return;
    }

    setSingleAnimePrompt(null);
    setPhase('playing');
    setRoundIndex(nextRoundNum);

    if (isReset) {
      setRoundIndex(1);
      setSessionResults([]);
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
    setRoundOutcomeKind('');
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
      const usePost = effectiveSelected.length > 0 || nextExcluded.length > 0 || effectiveSessionLength > 1 || nextDiff === 'adaptive' || Boolean(opts.targetQuestionKey);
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
            sessionExcludedKeys: nextSessionOnlyExcluded,
            targetQuestionKey: opts.targetQuestionKey || '',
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
          exactEntityUnavailable: Boolean(json.exactEntityUnavailable),
          availableTotal: json.availableTotal || 0,
          availableCharacterCount: json.availableCharacterCount || 0,
          playedThisSessionCount: json.playedThisSessionCount || 0,
          playedEarlierCount: json.playedEarlierCount || 0,
          alternatives: json.alternatives || []
        });
        setPrepSummary(json.preparationSummary || null);
      } else if (json.success && json.data) {
        setChallengeData(json.data);
        setRoundToken(json.data.roundToken || '');
        setPrepSummary(json.data.preparationSummary || null);
        let note = json.limitationNote || '';
        const rem = json.data.poolInfo?.remainingUnplayed;
        if (typeof rem === 'number' && rem > 0 && !effectiveAllowRepeat) {
          const maxPossibleRounds = (nextRoundNum - 1) + rem;
          if (effectiveSessionLength > maxPossibleRounds) {
            setSessionLength(maxPossibleRounds);
            note = note
              ? `${note} Session adjusted to ${maxPossibleRounds} round(s) to match available distinct questions.`
              : `Adjusted session to ${maxPossibleRounds} round(s) to match the ${rem} currently available distinct unplayed question(s).`;
          }
        }
        setLimitationNote(note);
        setRoundIndex(nextRoundNum);
        if (json.data.questionKey && !opts.targetQuestionKey) {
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

  const startPracticeMissedSession = (missedList) => {
    if (!missedList || missedList.length === 0) return;
    const first = missedList[0];
    setPracticeQueue(missedList);
    setSessionLength(missedList.length);
    setRoundIndex(1);
    setSessionResults([]);
    setScore(0);
    setStreak(0);
    startNewRound(first.mode || 'guess_anime', difficulty, roundType, spoilerOptIn, {
      nextPoolSource: 'custom',
      nextCustomAnime: [{ title: first.animeTitle || first.answer }],
      targetQuestionKey: first.questionKey || '',
      nextAllowRepeat: true,
      nextSessionLength: missedList.length,
      resetSession: true
    });
  };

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
      if (json?.success && json?.data?.items) setPickerResults(json.data.items);
    } catch {} finally {
      setPickerLoading(false);
    }
  };

  const recordRoundOutcome = ({ correct, kind, points, summary }) => {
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
      outcomeKind: kind,
      points,
      hintsUsed
    };
    setSessionResults(prev => [...prev, entry]);
    if (!correct) onRecordMissedQuestion?.(entry);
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
        setRoundOutcomeKind('correct');
        setAnswerSummary(json.data.answerSummary);
        updateScoreAndStreak(json.data.scoreAwarded || 0, true);
        recordRoundOutcome({ correct: true, kind: 'correct', points: json.data.scoreAwarded || 0, summary: json.data.answerSummary });
      } else if (json.data?.outOfAttempts) {
        setRoundToken(json.data.roundToken);
        setIsRevealed(true);
        setRoundOutcomeKind('out_of_attempts');
        setAnswerSummary(json.data.answerSummary);
        setFeedbackMsg(json.data.message || 'Maximum attempts reached.');
        updateScoreAndStreak(0, false);
        recordRoundOutcome({ correct: false, kind: 'out_of_attempts', points: 0, summary: json.data.answerSummary });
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
        setRoundOutcomeKind('skipped');
        setAnswerSummary(json.data.answerSummary);
        updateScoreAndStreak(0, false);
        recordRoundOutcome({ correct: false, kind: 'skipped', points: 0, summary: json.data.answerSummary });
      }
    } catch {} finally {
      if (reqId === activeRoundReqRef.current) setIsActionPending(false);
    }
  };

  const handlePrepareSession = async () => {
    const reqId = ++prepReqSeqRef.current;
    if (prepAbortRef.current) prepAbortRef.current.abort();
    const controller = new AbortController();
    prepAbortRef.current = controller;

    setPrepStatus('running');
    setPrepAccepted(false);
    setPreparedRounds([]);

    const effectiveSelected =
      poolSource === 'known'
        ? animeIKnowPool
        : poolSource === 'custom'
        ? customAnimeList
        : [];

    try {
      const res = await fetch('/api/mystery/prepare-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          mode: challengeMode,
          difficulty,
          roundType,
          spoilerOptIn,
          selectedAnime: effectiveSelected,
          includeRelated,
          excludeQuestionKeys: recentlyPlayedKeys,
          requestedRounds: Math.min(5, Math.max(1, sessionLength))
        })
      });
      const json = await res.json();
      if (reqId !== prepReqSeqRef.current) return;
      if (!res.ok || !json?.success || !json?.data) {
        setPrepStatus('failed');
        return;
      }
      const { rounds = [], collaborationTrace } = json.data;
      setPreparedRounds(rounds);
      setPrepTrace(collaborationTrace || null);
      setPrepStatus(rounds.length > 0 ? 'completed' : 'unresolved');
    } catch (err) {
      if (err?.name === 'AbortError' || reqId !== prepReqSeqRef.current) return;
      setPrepStatus('failed');
    }
  };

  const handleCancelPreparation = () => {
    prepReqSeqRef.current += 1;
    if (prepAbortRef.current) prepAbortRef.current.abort();
    setPrepStatus('cancelled');
  };

  const launchPreparedRound = (item, idx = 1, total = 1) => {
    setPhase('playing');
    setRoundIndex(idx);
    setSessionLength(total);
    setScore(idx === 1 ? 0 : score);
    setStreak(idx === 1 ? 0 : streak);
    setSessionResults(idx === 1 ? [] : sessionResults);
    setChallengeData(item.challengePublic);
    setRoundToken(item.roundToken);
    setLimitationNote(item.limitationNote || '');
    setUserGuess('');
    setFeedbackMsg('');
    setRightAnimeBanner('');
    setIsSolved(false);
    setIsRevealed(false);
    setRoundOutcomeKind('');
    setAnswerSummary(null);
    setChoiceOptions(null);
    setMultipleChoiceUsed(false);
    setLastAwarded(0);
    setUnavailableInfo(null);
  };

  const handleAcceptPreparedSession = () => {
    if (preparedRounds.length === 0) return;
    setPrepAccepted(true);
    const [first, ...rest] = preparedRounds;
    setPreparedRounds(rest);
    launchPreparedRound(first, 1, preparedRounds.length);
  };

  const handleAdvanceSession = () => {
    if (preparedRounds.length > 0) {
      const [nextItem, ...rest] = preparedRounds;
      setPreparedRounds(rest);
      launchPreparedRound(nextItem, roundIndex + 1, sessionLength);
      return;
    }
    if (practiceQueue && practiceQueue.length > 0) {
      const nextList = practiceQueue.slice(1);
      setPracticeQueue(nextList);
      if (nextList.length === 0) {
        setPhase('summary');
        return;
      }
      startNewRound(nextList[0].mode || challengeMode, difficulty, roundType, spoilerOptIn, {
        nextPoolSource: 'custom',
        nextCustomAnime: [{ title: nextList[0].animeTitle || nextList[0].answer }],
        targetQuestionKey: nextList[0].questionKey || '',
        nextAllowRepeat: true,
        nextRoundIndex: roundIndex + 1
      });
      return;
    }
    if (roundIndex >= sessionLength) {
      setPhase('summary');
      return;
    }
    startNewRound(challengeMode, difficulty, roundType, spoilerOptIn, {
      nextRoundIndex: roundIndex + 1
    });
  };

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
      return { filter: `blur(${blurPx}px)`, transform: `scale(${scale.toFixed(2)})`, transformOrigin: 'center center', transition: prefersReducedMotion ? 'none' : 'all 0.35s ease' };
    }
    if (isCharacterImg) {
      const scale = 1.45 - progress * 0.4;
      const blurPx = hintsRevealedCount === 1 ? 2 : 0;
      return { filter: blurPx ? `blur(${blurPx}px)` : 'none', transform: `scale(${scale.toFixed(2)})`, transformOrigin: 'center top', transition: prefersReducedMotion ? 'none' : 'all 0.35s ease' };
    }
    return {};
  };

  // =========================================================
  // PHASE 3: SESSION SUMMARY SCREEN
  // =========================================================
  if (phase === 'summary') {
    const totalPlayed = sessionResults.length;
    const totalCorrect = sessionResults.filter(r => r.correct).length;
    const totalSkipped = sessionResults.filter(r => r.outcomeKind === 'skipped').length;
    const totalIncorrect = sessionResults.filter(r => !r.correct && r.outcomeKind !== 'skipped').length;
    const accuracyPct = totalPlayed > 0 ? Math.round((totalCorrect / totalPlayed) * 100) : 0;
    const totalHints = sessionResults.reduce((sum, r) => sum + (r.hintsUsed || 1), 0);
    const missed = sessionResults.filter(r => !r.correct);

    return (
      <div className="fade-in" style={{ maxWidth: '820px', margin: '0 auto' }}>
        <div className="panel" data-testid="session-summary-screen">
          <div className="section-header" style={{ marginBottom: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <Trophy size={24} color="var(--accent-cyan)" />
              <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800 }}>Session Complete</h2>
            </div>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              Casual browser-local session
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: '0.75rem', marginBottom: '1.25rem' }}>
            <div className="surface-subcard">
              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Total Points</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--accent-violet-light)' }}>{score}</div>
            </div>
            <div className="surface-subcard">
              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Accuracy (Correct / Played)</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--accent-cyan)' }}>{accuracyPct}% ({totalCorrect}/{totalPlayed})</div>
            </div>
            <div className="surface-subcard">
              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Hints Used</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--text-primary)' }}>{totalHints}</div>
            </div>
            <div className="surface-subcard">
              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Round Breakdown</div>
              <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '0.25rem' }}>
                {totalCorrect} correct • {totalIncorrect} incorrect • {totalSkipped} skipped
              </div>
            </div>
          </div>

          {missed.length > 0 && (
            <div style={{ marginBottom: '1.25rem' }}>
              <h3 style={{ fontSize: '0.92rem', fontWeight: 700, marginBottom: '0.55rem' }}>Missed Answers ({missed.length})</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {missed.map((m, idx) => (
                  <div key={idx} className="surface-subcard" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.55rem 0.75rem' }}>
                    <img src={m.posterUrl || LOCAL_POSTER_FALLBACK} alt={m.answer} onError={handleImageFallback} style={{ width: '40px', height: '56px', objectFit: 'cover', borderRadius: '4px' }} />
                    <div>
                      <strong style={{ fontSize: '0.88rem', color: 'var(--text-primary)' }}>{m.answer}</strong>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                        {m.animeTitle && m.animeTitle !== m.answer ? `${m.animeTitle} • ` : ''}{m.mode} • {m.outcomeKind === 'skipped' ? 'Skipped / Revealed' : 'Out of attempts'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="pill-row">
            <button
              type="button"
              onClick={() => {
                setPracticeQueue(null);
                startNewRound(challengeMode, difficulty, roundType, spoilerOptIn, { resetSession: true });
              }}
              className="btn btn-primary"
            >
              <RotateCcw size={14} /> Play Again
            </button>
            {missed.length > 0 && (
              <button type="button" onClick={() => startPracticeMissedSession(missed)} className="btn btn-secondary">
                Practice Missed Questions ({missed.length})
              </button>
            )}
            <button type="button" onClick={() => setPhase('setup')} className="btn btn-ghost">
              Change Settings
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================
  // PHASE 1: CHALLENGE SETUP (GAME-LIKE MODE STAGE)
  // =========================================================
  if (phase === 'setup') {
    const MODE_GRADIENTS = [
      'radial-gradient(circle at 85% 15%, rgba(255, 90, 31, 0.28), transparent 60%)',
      'radial-gradient(circle at 85% 15%, rgba(167, 139, 250, 0.28), transparent 60%)',
      'radial-gradient(circle at 85% 15%, rgba(56, 189, 248, 0.24), transparent 60%)',
      'radial-gradient(circle at 85% 15%, rgba(52, 211, 153, 0.24), transparent 60%)'
    ];
    return (
      <div className="fade-in" style={{ maxWidth: '1080px', margin: '0 auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' }}>
          <div>
            <span className="archive-index">03 // Challenge Arena</span>
            <h2 className="editorial-title" style={{ fontSize: 'clamp(2.1rem, 4vw, 3.2rem)', lineHeight: 1.02, margin: '0.25rem 0 0.35rem', color: 'var(--text-primary)' }}>
              Choose Your Trial
            </h2>
            <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', margin: 0, maxWidth: '56ch' }}>
              Select a game mode, tune your anime pool, and enter the sealed-identity arena. Scores use browser-local tracking.
            </p>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="archive-index" style={{ color: 'var(--text-muted)' }}>Personal Best</div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: '1.35rem', fontWeight: 700, color: 'var(--accent-signal-light)' }}>
              {personalBest} pts
            </div>
          </div>
        </div>

        {/* 1. Large Illustrated Mode Cards with Layered Depth & Pointer Tilt */}
        <div style={{ marginBottom: '1.5rem' }}>
          <div className="archive-index" style={{ color: 'var(--text-muted)', marginBottom: '0.6rem' }}>
            1. Select Mode
          </div>
          <div className="challenge-mode-grid">
            {MODE_OPTIONS.map((opt, idx) => {
              const Icon = opt.icon;
              const active = challengeMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`challenge-mode-${opt.id}`}
                  aria-pressed={active}
                  onClick={() => {
                    setChallengeMode(opt.id);
                    setSingleAnimePrompt(null);
                  }}
                  onPointerMove={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const rx = ((e.clientY - rect.top) / rect.height - 0.5) * -8;
                    const ry = ((e.clientX - rect.left) / rect.width - 0.5) * 10;
                    e.currentTarget.style.setProperty('--rx', `${rx.toFixed(2)}deg`);
                    e.currentTarget.style.setProperty('--ry', `${ry.toFixed(2)}deg`);
                  }}
                  onPointerLeave={(e) => {
                    e.currentTarget.style.setProperty('--rx', '0deg');
                    e.currentTarget.style.setProperty('--ry', '0deg');
                  }}
                  className={`challenge-mode-card ${active ? 'active' : ''}`}
                  style={{
                    backgroundImage: `${MODE_GRADIENTS[idx % MODE_GRADIENTS.length]}, linear-gradient(180deg, rgba(20, 25, 38, 0.92), rgba(10, 13, 20, 0.98))`,
                    transform: active
                      ? 'perspective(700px) rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg)) translateY(-6px) scale(1.02)'
                      : 'perspective(700px) rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg))'
                  }}
                >
                  {/* Original Layered Mode Illustration (answer-safe) */}
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 180 120"
                    style={{
                      position: 'absolute',
                      top: '6px',
                      right: '6px',
                      width: '132px',
                      height: '88px',
                      opacity: active ? 0.42 : 0.22,
                      pointerEvents: 'none',
                      transition: 'opacity 0.25s ease, transform 0.3s ease',
                      transform: active ? 'translateZ(18px) scale(1.06)' : 'none'
                    }}
                  >
                    {opt.id === 'guess_anime' && (
                      <>
                        <rect x="26" y="14" width="94" height="68" rx="6" fill="none" stroke="#FF5A1F" strokeWidth="2.5" />
                        <rect x="44" y="26" width="94" height="68" rx="6" fill="rgba(255,90,31,0.16)" stroke="#F5F1EA" strokeWidth="1.5" />
                        <circle cx="91" cy="60" r="14" fill="none" stroke="#FF7847" strokeWidth="2" />
                        <polygon points="87,53 99,60 87,67" fill="#FF7847" />
                      </>
                    )}
                    {opt.id === 'guess_character' && (
                      <>
                        <circle cx="105" cy="40" r="22" fill="rgba(167,139,250,0.22)" stroke="#A78BFA" strokeWidth="2" />
                        <path d="M68 104 C72 74, 138 74, 142 104 Z" fill="rgba(167,139,250,0.18)" stroke="#F5F1EA" strokeWidth="1.5" />
                        <path d="M40 28 L155 18" stroke="#A78BFA" strokeWidth="1.5" strokeDasharray="4 4" />
                      </>
                    )}
                    {opt.id === 'deep_cut' && (
                      <>
                        <rect x="38" y="20" width="96" height="72" rx="4" fill="rgba(56,189,248,0.12)" stroke="#38BDF8" strokeWidth="1.8" />
                        <circle cx="108" cy="56" r="24" fill="none" stroke="#38BDF8" strokeWidth="2" />
                        <circle cx="108" cy="56" r="10" fill="none" stroke="#F5F1EA" strokeWidth="1.5" />
                        <line x1="126" y1="74" x2="148" y2="96" stroke="#38BDF8" strokeWidth="3" strokeLinecap="round" />
                      </>
                    )}
                    {opt.id === 'mixed' && (
                      <>
                        <polygon points="95,12 145,56 95,100 45,56" fill="rgba(52,211,153,0.16)" stroke="#34D399" strokeWidth="2" />
                        <rect x="65" y="30" width="60" height="52" rx="6" fill="rgba(255,90,31,0.14)" stroke="#F5F1EA" strokeWidth="1.5" />
                      </>
                    )}
                  </svg>

                  <span
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      top: '0.65rem',
                      right: '0.9rem',
                      fontFamily: 'var(--font-mono)',
                      fontSize: '1.6rem',
                      fontWeight: 800,
                      lineHeight: 1,
                      color: active ? 'rgba(255, 90, 31, 0.42)' : 'rgba(245, 241, 234, 0.12)'
                    }}
                  >
                    0{idx + 1}
                  </span>
                  <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '36px', height: '36px', borderRadius: '10px', background: active ? 'rgba(255, 90, 31, 0.18)' : 'rgba(245, 241, 234, 0.06)', marginBottom: 'auto' }}>
                    <Icon size={18} color={active ? 'var(--accent-signal-light)' : 'var(--text-secondary)'} />
                  </div>
                  <div style={{ marginTop: '1.1rem', position: 'relative', zIndex: 2 }}>
                    <div className="archive-index" style={{ fontSize: '0.62rem', color: active ? 'var(--accent-signal-light)' : 'var(--text-muted)', marginBottom: '0.2rem' }}>
                      CASE 0{idx + 1}
                    </div>
                    <div style={{ fontWeight: 700, fontSize: '1.02rem', color: 'var(--text-primary)' }}>
                      {opt.label}
                    </div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: '0.25rem', lineHeight: 1.35 }}>
                      {opt.desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Concise Pool & Settings Strip */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem', padding: '1.25rem 0', borderTop: '1px solid var(--border-subtle)', borderBottom: '1px solid var(--border-subtle)', marginBottom: '1.25rem' }}>
          <div>
            <div className="archive-index" style={{ color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
              2. Anime Pool
            </div>
            <div className="pill-row">
              <button
                type="button"
                onClick={() => { setPoolSource('global'); setSingleAnimePrompt(null); }}
                className={`pill-btn ${poolSource === 'global' ? 'active' : ''}`}
              >
                Global Catalog
              </button>
              <button
                type="button"
                disabled={animeIKnowPool.length === 0}
                onClick={() => { setPoolSource('known'); setSingleAnimePrompt(null); }}
                className={`pill-btn ${poolSource === 'known' ? 'active' : ''}`}
              >
                Anime I Know ({animeIKnowPool.length})
              </button>
              <button
                type="button"
                onClick={() => { setPoolSource('custom'); setSingleAnimePrompt(null); }}
                className={`pill-btn ${poolSource === 'custom' ? 'active' : ''}`}
              >
                Custom Selection ({customAnimeList.length})
              </button>
            </div>

            {poolSource === 'custom' && (
              <div style={{ marginTop: '0.75rem', paddingTop: '0.7rem', borderTop: '1px solid var(--border-subtle)' }}>
                {customAnimeList.length > 0 && (
                  <div className="pill-row" style={{ marginBottom: '0.55rem' }}>
                    {customAnimeList.map((a, idx) => (
                      <span key={a.uid || a.title || idx} className="pill-btn accent">
                        {a.title}
                        <button
                          type="button"
                          onClick={() => setCustomAnimeList(prev => prev.filter((_, i) => i !== idx))}
                          style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 0 }}
                          aria-label={`Remove ${a.title}`}
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <div style={{ position: 'relative' }}>
                  <Search size={13} style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    ref={pickerInputRef}
                    type="text"
                    value={pickerQuery}
                    onChange={(e) => searchPickerAnime(e.target.value)}
                    placeholder="Search catalog to add anime to your challenge pool..."
                    className="input-field"
                    style={{ paddingLeft: '2rem', fontSize: '0.82rem' }}
                  />
                </div>
                {pickerLoading && <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>Searching catalog...</div>}
                {pickerResults.length > 0 && (
                  <div className="pill-row" style={{ marginTop: '0.45rem' }}>
                    {pickerResults.map(item => (
                      <button
                        key={item.uid || item.title}
                        type="button"
                        onClick={() => {
                          setCustomAnimeList(prev => [...prev.filter(x => x.title !== item.title), item]);
                          setPickerResults([]);
                          setPickerQuery('');
                          setSingleAnimePrompt(null);
                        }}
                        className="pill-btn"
                      >
                        <Plus size={11} /> {item.title} {item.year ? `(${item.year})` : ''}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 3. Difficulty & Session Length */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.9rem' }}>
            <div className="pill-row">
              <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Difficulty:</span>
              {DIFFICULTY_OPTIONS.map(d => (
                <button
                  key={d.id}
                  type="button"
                  data-testid={`difficulty-${d.id}`}
                  onClick={() => setDifficulty(d.id)}
                  className={`pill-btn ${difficulty === d.id ? 'active' : ''}`}
                >
                  {d.label}
                </button>
              ))}
            </div>

            <div className="pill-row">
              <button
                type="button"
                data-testid="session-quick-play"
                onClick={() => setSessionLength(1)}
                className={`pill-btn ${sessionLength === 1 ? 'accent' : ''}`}
              >
                Quick Play (1 Round)
              </button>
              <button
                type="button"
                data-testid="session-ten-rounds"
                onClick={() => setSessionLength(10)}
                className={`pill-btn ${sessionLength === 10 ? 'accent' : ''}`}
              >
                10-Round Session
              </button>
            </div>
          </div>

          {/* 4. Collapsed Optional Settings */}
          <div style={{ marginBottom: '1rem' }}>
            <button
              type="button"
              onClick={() => setShowOptionalSettings(s => !s)}
              className="btn btn-ghost"
              style={{ fontSize: '0.78rem', padding: '0.25rem 0.5rem' }}
            >
              <SlidersHorizontal size={13} />
              Optional Settings (Visual Reveal, Spoilers, Related Seasons)
              {showOptionalSettings ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            </button>

            {showOptionalSettings && (
              <div className="surface-subcard" style={{ marginTop: '0.45rem', display: 'flex', gap: '1rem', flexWrap: 'wrap', fontSize: '0.78rem' }}>
                {(challengeMode === 'guess_anime' || challengeMode === 'mixed') && (
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
                    <input type="checkbox" checked={roundType === 'poster_crop'} onChange={(e) => setRoundType(e.target.checked ? 'poster_crop' : 'text')} />
                    Progressive poster artwork reveal
                  </label>
                )}
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
                  <input type="checkbox" checked={spoilerOptIn} onChange={(e) => setSpoilerOptIn(e.target.checked)} />
                  Allow major plot spoilers
                </label>
                {poolSource !== 'global' && (
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
                    <input type="checkbox" checked={includeRelated} onChange={(e) => { setIncludeRelated(e.target.checked); setSingleAnimePrompt(null); }} />
                    Include related seasons &amp; spin-offs
                  </label>
                )}
              </div>
            )}
          </div>

          {/* Single-Title Validation Card */}
          {singleAnimePrompt && (
            <div data-testid="single-anime-prompt" className="notice-banner info" style={{ textAlign: 'center', padding: '1rem', marginBottom: '1rem' }}>
              <h3 style={{ fontSize: '1rem', fontWeight: 800, margin: '0 0 0.35rem' }}>One anime selected for Guess the Anime</h3>
              <p style={{ marginBottom: '0.75rem' }}>
                With only <strong>{singleAnimePrompt.title}</strong> selected in Guess the Anime, the answer would always be that title.
              </p>
              <div className="pill-row" style={{ justifyContent: 'center' }}>
                <button
                  type="button"
                  onClick={() => {
                    setSessionLength(1);
                    startNewRound('guess_anime', difficulty, roundType, spoilerOptIn, {
                      nextSessionLength: 1,
                      confirmSingleAnimeRound: true,
                      resetSession: true
                    });
                  }}
                  className="btn btn-primary"
                  style={{ fontSize: '0.8rem' }}
                >
                  Play One Anime Round
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setChallengeMode('guess_character');
                    startNewRound('guess_character', difficulty, roundType, spoilerOptIn, { resetSession: true });
                  }}
                  className="btn btn-secondary"
                  style={{ fontSize: '0.8rem' }}
                >
                  Guess Characters From This Anime
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPoolSource('custom');
                    setSingleAnimePrompt(null);
                    setTimeout(() => pickerInputRef.current?.focus(), 60);
                  }}
                  className="btn btn-secondary"
                  style={{ fontSize: '0.8rem' }}
                >
                  Add More Anime
                </button>
              </div>
            </div>
          )}

          </div>

          <AgentWorkspace
            testId="challenge-agent-workspace"
            taskTitle="Build My Challenge (Session Planner • Quiz Curator • Evidence Verifier)"
            taskDescription={
              preparedRounds.length > 0
                ? `Prepared ${preparedRounds.length} verified round(s) ready to play without per-guess AI calls. Zero answers disclosed.`
                : 'Agents plan your session, curate verified questions, and run anti-leakage verification before you enter the arena.'
            }
            constraintsSummary={`Mode: ${challengeMode} • Difficulty: ${difficulty} • Rounds: ${Math.min(5, sessionLength)} • Pool: ${poolSource === 'custom' ? `${customAnimeList.length} selected` : poolSource}`}
            status={prepStatus}
            activeStageLabel="Planning session, curating questions & verifying zero leakage"
            trace={prepTrace}
            accepted={prepAccepted}
            startLabel="Build my challenge"
            acceptLabel={`Enter Arena (${preparedRounds.length} ready)`}
            onStart={handlePrepareSession}
            onCancel={handleCancelPreparation}
            onEditConstraints={() => setShowOptionalSettings(true)}
            onAccept={handleAcceptPreparedSession}
            onRetry={handlePrepareSession}
          />

          {/* Primary Start Action */}
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              data-testid="start-challenge-btn"
              disabled={poolSource === 'custom' && customAnimeList.length === 0}
              onClick={() => startNewRound(challengeMode, difficulty, roundType, spoilerOptIn, { resetSession: true })}
              className="btn btn-primary"
              style={{ padding: '0.75rem 1.85rem', fontSize: '0.98rem', fontWeight: 700, borderRadius: '999px' }}
            >
              <Play size={16} />
              Start Challenge
            </button>
          </div>
      </div>
    );
  }

  // =========================================================
  // PHASE 2: ACTIVE GAMEPLAY (SEALED IDENTITY ARENA)
  // =========================================================
  return (
    <div className="fade-in" data-testid="challenge-arena" style={{ maxWidth: '960px', margin: '0 auto' }}>
      <div className="arena-stage">
        {/* Compact Gameplay Status Bar */}
        <div className="section-header" style={{ marginBottom: '1rem', paddingBottom: '0.85rem', borderBottom: '1px solid var(--border-subtle)' }}>
          <div className="pill-row">
            <span className="archive-index" style={{ color: 'var(--accent-orange-bright)', fontWeight: 700 }}>
              CASE {String(roundIndex).padStart(2, '0')} / {String(sessionLength).padStart(2, '0')}
            </span>
            <span className="badge badge-demo">
              <Trophy size={12} color="var(--accent-cyan)" /> Score: <strong style={{ color: 'var(--text-primary)' }}>{score}</strong>
            </span>
            <span className="badge badge-demo">
              Streak: <strong style={{ color: 'var(--accent-violet-light)' }}>{streak}</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              if (sessionResults.length > 0 && !confirm('Return to Challenge Setup? Current session progress will remain until you start a new session.')) return;
              setPhase('setup');
            }}
            className="btn btn-ghost"
            style={{ fontSize: '0.76rem', padding: '0.28rem 0.6rem' }}
          >
            <SlidersHorizontal size={13} /> Change Settings
          </button>
        </div>

        {/* Collapsed Preparation Details */}
        {prepSummary && (() => {
          const prepDisplay = formatChallengePreparationSummary(prepSummary);
          return (
            <div className="surface-subcard" style={{ padding: 0, marginBottom: '0.9rem', overflow: 'hidden' }}>
              <button
                type="button"
                aria-expanded={showPrepDetails}
                aria-controls="challenge-prep-details"
                data-testid="challenge-prep-toggle"
                onClick={() => setShowPrepDetails(p => !p)}
                style={{
                  width: '100%', background: 'transparent', border: 'none', color: 'var(--text-secondary)',
                  padding: '0.5rem 0.8rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  flexWrap: 'wrap', gap: '0.4rem', fontSize: '0.76rem', cursor: 'pointer'
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                  {showPrepDetails ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  <ShieldCheck size={13} color="var(--accent-cyan)" />
                  Question Preparation: <strong>{prepDisplay.modeLabel}</strong>
                  {prepSummary.revisionCount > 0 && ' • Revised once'}
                </span>
                <span style={{ color: 'var(--text-muted)' }}>Outcome: {prepDisplay.outcomeLabel}</span>
              </button>
              {showPrepDetails && (
                <div id="challenge-prep-details" style={{ padding: '0.5rem 0.8rem 0.7rem', borderTop: '1px solid var(--border-subtle)', fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
                  {(prepSummary.events || []).map((ev, i) => {
                    const roleMap = { curator: 'Quiz Curator', ai_verifier: 'AI Evidence Verifier', deterministic_guard: 'Deterministic Check', verifier: 'Deterministic Check' };
                    return <div key={i} style={{ marginBottom: '0.2rem' }}><strong>{roleMap[ev.role] || ev.role}:</strong> {ev.outcome}</div>;
                  })}
                </div>
              )}
            </div>
          );
        })()}

        {limitationNote && (
          <div className="notice-banner warning" style={{ marginBottom: '0.9rem' }}>
            {limitationNote}
          </div>
        )}

        {isLoading && (
          <div style={{ textAlign: 'center', padding: '2.5rem 1rem', color: 'var(--text-secondary)' }}>
            Preparing verified challenge round...
          </div>
        )}

        {/* Pool Completed / Unavailable Recovery */}
        {!isLoading && unavailableInfo && (
          <div data-testid={unavailableInfo.poolExhausted ? 'pool-completed-card' : 'pool-unavailable-card'} className="surface-subcard" style={{ textAlign: 'center', padding: '1.25rem', borderColor: unavailableInfo.poolExhausted ? 'var(--accent-cyan)' : 'var(--warning-border)' }}>
            {unavailableInfo.poolExhausted ? <CheckCircle2 size={26} color="var(--accent-cyan)" style={{ marginBottom: '0.4rem' }} /> : <AlertTriangle size={24} color="var(--warning-text)" style={{ marginBottom: '0.4rem' }} />}
            <h3 style={{ fontSize: '1.05rem', fontWeight: 800, margin: '0 0 0.4rem' }}>
              {unavailableInfo.poolExhausted ? 'Pool completed' : 'Pool needs adjustment'}
            </h3>
            <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', marginBottom: '0.55rem' }}>{unavailableInfo.reason}</p>
            {unavailableInfo.poolExhausted && (
              <p style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: '0.85rem' }}>
                Distinct questions: <strong>{unavailableInfo.availableTotal}</strong> • Played this session: <strong>{unavailableInfo.playedThisSessionCount}</strong> • Played earlier: <strong>{unavailableInfo.playedEarlierCount}</strong>
              </p>
            )}
            <div className="pill-row" style={{ justifyContent: 'center' }}>
              {sessionResults.length > 0 && (
                <button type="button" onClick={() => setPhase('summary')} className="btn btn-primary" style={{ fontSize: '0.8rem' }}>
                  Finish Session ({sessionResults.length} Round{sessionResults.length === 1 ? '' : 's'})
                </button>
              )}
              {unavailableInfo.alternatives.includes('add_more_anime') && (
                <button type="button" onClick={() => { setPoolSource('custom'); setPhase('setup'); }} className="btn btn-secondary" style={{ fontSize: '0.8rem' }}>
                  Add More Anime
                </button>
              )}
              {(unavailableInfo.alternatives.includes('switch_to_characters') || (unavailableInfo.poolExhausted && challengeMode !== 'guess_character' && unavailableInfo.availableCharacterCount > 0)) && (
                <button type="button" onClick={() => { setChallengeMode('guess_character'); startNewRound('guess_character', difficulty, roundType, spoilerOptIn, { resetSession: false }); }} className="btn btn-secondary" style={{ fontSize: '0.8rem' }}>
                  Switch to Characters
                </button>
              )}
              {unavailableInfo.alternatives.includes('allow_repeat') && (
                <button type="button" onClick={() => { setAllowRepeat(true); startNewRound(challengeMode, difficulty, roundType, spoilerOptIn, { nextAllowRepeat: true, resetSession: false }); }} className="btn btn-ghost" style={{ fontSize: '0.8rem' }}>
                  Allow Repeats
                </button>
              )}
              {unavailableInfo.exactEntityUnavailable && practiceQueue && practiceQueue.length > 0 && (
                <button type="button" onClick={() => handleAdvanceSession()} className="btn btn-secondary" style={{ fontSize: '0.8rem' }}>
                  Skip to Next Missed Item
                </button>
              )}
            </div>
          </div>
        )}

        {/* Active Round Gameplay */}
        {!isLoading && !unavailableInfo && challengeData && (
          <div>
            <div style={{ textAlign: 'center', marginBottom: '1.15rem' }}>
              <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '0.35rem' }}>
                <span className="archive-index" style={{ color: (isSolved || isRevealed) ? 'var(--success-text)' : 'var(--accent-cyan)' }}>
                  {(isSolved || isRevealed)
                    ? 'REVEALED EXHIBIT // VERIFIED'
                    : (challengeData.questionType === 'character' ? 'SEALED EXHIBIT // CHARACTER' : 'SEALED EXHIBIT // SERIES')}
                </span>
                <span className="archive-index" style={{ color: 'var(--text-muted)' }}>
                  ATTEMPTS {challengeData.attemptsUsed || 0} / {challengeData.maxAttempts || 5}
                </span>
              </div>
              <h3 data-testid="challenge-prompt-heading" className="editorial-title" style={{ fontSize: 'clamp(1.65rem, 3.2vw, 2.25rem)', color: 'var(--text-primary)', margin: 0 }}>
                {challengeData.questionType === 'character' ? 'Name This Character' : 'Name This Anime'}
              </h3>
            </div>

            {challengeData.imageUrl && (
              <div style={{ marginBottom: '1.35rem', textAlign: 'center' }}>
                <div
                  className="poster-frame"
                  style={{
                    display: 'inline-block',
                    width: 'min(290px, 78vw)',
                    aspectRatio: '3 / 4',
                    background: 'var(--bg-void)',
                    border: '1px solid rgba(255, 90, 31, 0.38)',
                    boxShadow: '0 22px 48px rgba(0,0,0,0.55)'
                  }}
                >
                  <img
                    src={challengeData.imageUrl}
                    alt={challengeData.imageKind === 'character_portrait' ? 'Character portrait challenge' : 'Anime poster artwork'}
                    onError={handleImageFallback}
                    className="challenge-artwork-img"
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', ...getVisualStyle() }}
                  />
                </div>
                <div className="archive-index" style={{ color: 'var(--text-muted)', marginTop: '0.55rem' }}>
                  {challengeData.imageAttribution}
                  {!(isSolved || isRevealed) && ' • Progressive client-side blur/crop reveal tied to hints'}
                </div>
              </div>
            )}

            <div className="hint-archive-stack" style={{ marginBottom: '1.15rem' }}>
              {(challengeData.revealedHints || []).map((hint, idx) => (
                <div
                  key={hint.stage || idx}
                  data-testid={`challenge-hint-${idx + 1}`}
                  className="surface-subcard hint-archive-card hint-card-reveal"
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
                    <span className="archive-index" style={{ color: 'var(--accent-orange-bright)' }}>
                      CLUE {String(idx + 1).padStart(2, '0')} // {(hint.label || 'Hint').toUpperCase()}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.92rem', color: 'var(--text-primary)', lineHeight: 1.45 }}>{hint.text}</div>
                </div>
              ))}
            </div>

            {rightAnimeBanner && (
              <div data-testid="right-anime-banner" className="notice-banner info" style={{ fontWeight: 600, marginBottom: '0.85rem' }}>
                {rightAnimeBanner}
              </div>
            )}

            {!isSolved && !isRevealed && (
              <div>
                <form
                  onSubmit={(e) => { e.preventDefault(); submitGuessText(userGuess); }}
                  style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.8rem', flexWrap: 'wrap' }}
                >
                  <input
                    type="text"
                    value={userGuess}
                    onChange={(e) => setUserGuess(e.target.value)}
                    placeholder={challengeData.inputPlaceholder || (challengeData.questionType === 'character' ? 'Enter character name...' : 'Enter anime title...')}
                    disabled={isActionPending}
                    className="input-field"
                    style={{ flex: '1 1 240px', width: 'auto' }}
                  />
                  <button type="submit" className="btn btn-primary" disabled={!userGuess.trim() || isActionPending}>
                    Submit Guess
                  </button>
                </form>

                {feedbackMsg && <p style={{ fontSize: '0.84rem', color: 'var(--warning-text)', marginBottom: '0.7rem' }}>{feedbackMsg}</p>}

                {choiceOptions && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.5rem', marginBottom: '0.8rem' }}>
                    {choiceOptions.map((opt, idx) => (
                      <button key={idx} type="button" disabled={isActionPending} onClick={() => submitGuessText(opt)} className="btn btn-secondary" style={{ justifyContent: 'flex-start', textAlign: 'left', fontSize: '0.84rem' }}>
                        {opt}
                      </button>
                    ))}
                  </div>
                )}

                <div className="pill-row">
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

            {/* Solved / Revealed Card: A) Answer & Score Breakdown, B) Primary Next Round, C) Optional ExploreThisAnime */}
            {(isSolved || isRevealed) && answerSummary && (
              <div data-testid="challenge-answer-reveal" className="surface-subcard arena-reveal-burst" style={{ borderColor: isSolved ? 'var(--success-border)' : 'var(--border-strong)', marginTop: '0.75rem', padding: '1.25rem' }}>
                <div className="section-header" style={{ marginBottom: '0.75rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    {isSolved ? <CheckCircle2 size={20} color="var(--success-text)" /> : <Eye size={20} color="var(--text-muted)" />}
                    <strong style={{ fontSize: '1.05rem', color: 'var(--text-primary)' }}>
                      {isSolved ? `Correct! +${lastAwarded} pts` : (roundOutcomeKind === 'skipped' ? 'Skipped & Revealed' : 'Out of Attempts')}
                    </strong>
                  </div>

                  {/* Hierarchy B: Primary Progression Action */}
                  {sessionLength > 1 || (practiceQueue && practiceQueue.length > 0) ? (
                    <button type="button" data-testid="challenge-next-round-btn" onClick={handleAdvanceSession} className="btn btn-primary" style={{ fontSize: '0.84rem', fontWeight: 700 }}>
                      {roundIndex >= sessionLength ? 'View Session Summary' : `Next Round (${roundIndex + 1}/${sessionLength})`}
                      <ArrowRight size={14} />
                    </button>
                  ) : (
                    <button type="button" data-testid="challenge-play-another-btn" onClick={() => startNewRound(challengeMode, difficulty, roundType, spoilerOptIn, { resetSession: true })} className="btn btn-primary" style={{ fontSize: '0.84rem', fontWeight: 700 }}>
                      <RotateCcw size={13} /> Play Another
                    </button>
                  )}
                </div>

                {/* Understandable Score Breakdown */}
                <div data-testid="challenge-score-breakdown" className="pill-row" style={{ marginBottom: '0.85rem', fontSize: '0.74rem' }}>
                  <span className="badge badge-demo">
                    Hints used: <strong>{Math.max(0, (challengeData.revealedHints?.length || 1) - 1)}</strong>
                  </span>
                  <span className="badge badge-demo">
                    Multiple choice: <strong>{choiceOptions ? 'Yes (-20 pts)' : 'No'}</strong>
                  </span>
                  <span className="badge badge-demo">
                    Attempts: <strong>{challengeData.attemptsUsed || 0} / {challengeData.maxAttempts || 5}</strong>
                  </span>
                  <span className="badge badge-demo" style={{ borderColor: isSolved ? 'var(--success-border)' : 'var(--border-subtle)' }}>
                    Awarded: <strong>{isSolved ? `+${lastAwarded} pts` : '0 pts'}</strong>
                  </span>
                </div>

                <div style={{ display: 'flex', gap: '0.9rem', flexWrap: 'wrap' }}>
                  <img src={answerSummary.posterUrl || LOCAL_POSTER_FALLBACK} alt={answerSummary.title} onError={handleImageFallback} style={{ width: '78px', height: '110px', objectFit: 'cover', borderRadius: 'var(--radius-sm)' }} />
                  <div style={{ flex: 1, minWidth: '200px' }}>
                    <h4 style={{ margin: '0 0 0.25rem', fontSize: '1rem', color: 'var(--text-primary)' }}>{answerSummary.title}</h4>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: '0.35rem' }}>
                      {answerSummary.englishTitle ? `${answerSummary.englishTitle} • ` : ''}{answerSummary.format || ''}{answerSummary.year ? ` (${answerSummary.year})` : ''}
                    </div>
                    <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.45, margin: 0 }}>
                      {answerSummary.explanation}
                    </p>
                  </div>
                </div>

                {/* Hierarchy C: Optional Explore This Anime (Music, Recommendations, Cast) */}
                <ExploreThisAnime
                  animeTitle={answerSummary.exploreTitle || answerSummary.title}
                  spoilerOptIn={spoilerOptIn}
                  defaultExpanded={false}
                  onSaveForLater={onSaveForLater}
                  onPlayFromAnime={(rec) => {
                    setCustomAnimeList([rec]);
                    setPoolSource('custom');
                    startNewRound('guess_character', difficulty, roundType, spoilerOptIn, {
                      nextPoolSource: 'custom',
                      nextCustomAnime: [rec],
                      resetSession: true
                    });
                  }}
                  onChallengeCharacter={(det) => {
                    setCustomAnimeList([det]);
                    setPoolSource('custom');
                    setChallengeMode('guess_character');
                    startNewRound('guess_character', difficulty, roundType, spoilerOptIn, {
                      nextPoolSource: 'custom',
                      nextCustomAnime: [det],
                      resetSession: true
                    });
                  }}
                />

                <div style={{ marginTop: '0.75rem', paddingTop: '0.55rem', borderTop: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                  {onSelectAnime && (
                    <button type="button" onClick={() => onSelectAnime(answerSummary.exploreTitle || answerSummary.title)} className="btn btn-ghost" style={{ fontSize: '0.75rem' }}>
                      Explore in Recall <ArrowRight size={12} />
                    </button>
                  )}
                  <button type="button" onClick={() => setReportDraft(`AniRecall Issue | Mode: ${challengeMode} | Round: ${challengeData?.roundId}`)} className="btn btn-ghost" style={{ fontSize: '0.74rem' }}>
                    <Flag size={12} /> Report Bad Clue / Spoiler
                  </button>
                  {reportDraft && (
                    <button type="button" onClick={() => { navigator.clipboard?.writeText(reportDraft); setReportCopied(true); }} className="btn btn-secondary" style={{ fontSize: '0.74rem' }}>
                      {reportCopied ? <Check size={12} /> : <Copy size={12} />} {reportCopied ? 'Copied!' : 'Copy Report'}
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
