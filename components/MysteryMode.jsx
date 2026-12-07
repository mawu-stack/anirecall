// components/MysteryMode.jsx
// Anime Challenges: Guess the Anime, Guess the Character, and Deep Cut Challenge.
// Uses server-sealed round tokens, progressive hints, optional multiple choice,
// spoiler-light defaults, collapsible Curator/Verifier activity, and accessible controls.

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
  AlertTriangle
} from 'lucide-react';
import { formatChallengePreparationSummary } from '../lib/challenge-format';
import { LOCAL_POSTER_FALLBACK, handleImageFallback } from '../lib/image-fallback';

const MODE_OPTIONS = [
  { id: 'guess_anime', label: 'Guess the Anime', desc: 'Text clues or zoomed poster artwork', icon: Sparkles },
  { id: 'guess_character', label: 'Guess the Character', desc: 'Portraits, traits & series links', icon: User },
  { id: 'deep_cut', label: 'Deep Cut Challenge', desc: 'Supporting cast & lower-popularity picks', icon: Flame }
];

const DIFFICULTY_OPTIONS = [
  { id: 'casual', label: 'Casual' },
  { id: 'fan', label: 'Fan' },
  { id: 'core_fan', label: 'Core Fan' }
];

export default function MysteryMode({ onSelectAnime }) {
  const [challengeMode, setChallengeMode] = useState('guess_anime');
  const [difficulty, setDifficulty] = useState('casual');
  const [roundType, setRoundType] = useState('text'); // 'text' | 'poster_crop'
  const [spoilerOptIn, setSpoilerOptIn] = useState(false);

  const [roundToken, setRoundToken] = useState('');
  const [challengeData, setChallengeData] = useState(null);
  const [prepSummary, setPrepSummary] = useState(null);
  const [showPrepDetails, setShowPrepDetails] = useState(false);

  const [unavailableNote, setUnavailableNote] = useState('');
  const [limitationNote, setLimitationNote] = useState('');
  const [userGuess, setUserGuess] = useState('');
  const [choiceOptions, setChoiceOptions] = useState(null);
  const [multipleChoiceUsed, setMultipleChoiceUsed] = useState(false);

  const [isSolved, setIsSolved] = useState(false);
  const [isRevealed, setIsRevealed] = useState(false);
  const [answerSummary, setAnswerSummary] = useState(null);
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isActionPending, setIsActionPending] = useState(false);
  const activeRoundReqRef = useRef(0);

  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [personalBest, setPersonalBest] = useState(0);
  const [lastAwarded, setLastAwarded] = useState(0);

  const [reportDraft, setReportDraft] = useState('');
  const [reportCopied, setReportCopied] = useState(false);

  useEffect(() => {
    try {
      const savedBest = Number(localStorage.getItem('anirecall_challenge_best') || 0);
      if (!Number.isNaN(savedBest) && savedBest > 0) {
        setPersonalBest(savedBest);
      }
    } catch (e) {}
  }, []);

  const updateScoreAndStreak = (earned, won) => {
    setLastAwarded(earned);
    if (won) {
      const nextScore = score + earned;
      setScore(nextScore);
      setStreak(s => s + 1);
      if (nextScore > personalBest) {
        setPersonalBest(nextScore);
        try {
          localStorage.setItem('anirecall_challenge_best', String(nextScore));
        } catch (e) {}
      }
    } else {
      setStreak(0);
    }
  };

  const startNewRound = async (
    nextMode = challengeMode,
    nextDiff = difficulty,
    nextRoundType = roundType,
    nextSpoilers = spoilerOptIn
  ) => {
    const reqId = ++activeRoundReqRef.current;
    setIsLoading(true);
    setIsActionPending(false);
    setUnavailableNote('');
    setLimitationNote('');
    setChallengeData(null);
    setRoundToken('');
    setPrepSummary(null);
    setIsSolved(false);
    setIsRevealed(false);
    setAnswerSummary(null);
    setFeedbackMsg('');
    setUserGuess('');
    setChoiceOptions(null);
    setMultipleChoiceUsed(false);
    setLastAwarded(0);
    setReportDraft('');
    setReportCopied(false);

    try {
      const params = new URLSearchParams({
        mode: nextMode,
        difficulty: nextDiff,
        roundType: nextMode === 'guess_anime' ? nextRoundType : 'text',
        spoilers: String(nextSpoilers)
      });
      const res = await fetch(`/api/mystery/game?${params.toString()}`);
      const json = await res.json();
      if (reqId !== activeRoundReqRef.current) return;

      if (json.success && json.unavailable) {
        setUnavailableNote(json.limitationNote || 'No suitable verified challenge candidates are available for this configuration.');
        setPrepSummary(json.preparationSummary || null);
      } else if (json.success && json.data) {
        setChallengeData(json.data);
        setRoundToken(json.data.roundToken || '');
        setPrepSummary(json.data.preparationSummary || null);
        setLimitationNote(json.limitationNote || '');
      } else {
        setFeedbackMsg(json.error || 'Failed to load challenge round.');
      }
    } catch (err) {
      if (reqId === activeRoundReqRef.current) {
        setFeedbackMsg('Network error loading challenge round.');
      }
    } finally {
      if (reqId === activeRoundReqRef.current) {
        setIsLoading(false);
      }
    }
  };

  useEffect(() => {
    startNewRound('guess_anime', 'casual', 'text', false);
  }, []);

  const handleModeSelect = (newMode) => {
    setChallengeMode(newMode);
    startNewRound(newMode, difficulty, roundType, spoilerOptIn);
  };

  const handleDifficultySelect = (newDiff) => {
    setDifficulty(newDiff);
    startNewRound(challengeMode, newDiff, roundType, spoilerOptIn);
  };

  const handleRoundTypeSelect = (newType) => {
    setRoundType(newType);
    startNewRound(challengeMode, difficulty, newType, spoilerOptIn);
  };

  const handleSpoilerToggle = (checked) => {
    setSpoilerOptIn(checked);
    startNewRound(challengeMode, difficulty, roundType, checked);
  };

  const handleRevealHint = async () => {
    if (!roundToken || isSolved || isRevealed || isActionPending) return;
    setIsActionPending(true);
    setFeedbackMsg('');
    try {
      const res = await fetch('/api/mystery/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roundToken, action: 'hint' })
      });
      const json = await res.json();
      if (json.success && json.data) {
        setRoundToken(json.data.roundToken);
        setChallengeData(prev => ({
          ...prev,
          revealedHints: json.data.revealedHints
        }));
      } else {
        setFeedbackMsg(json.error || 'Could not reveal hint.');
      }
    } catch (e) {
      setFeedbackMsg('Network error revealing hint.');
    } finally {
      setIsActionPending(false);
    }
  };

  const handleEnableChoices = async () => {
    if (!roundToken || choiceOptions || isSolved || isRevealed || isActionPending) return;
    setIsActionPending(true);
    setFeedbackMsg('');
    try {
      const res = await fetch('/api/mystery/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roundToken, action: 'enable_choices' })
      });
      const json = await res.json();
      if (json.success && json.data) {
        setRoundToken(json.data.roundToken);
        setChoiceOptions(json.data.options || []);
        setMultipleChoiceUsed(true);
      } else {
        setFeedbackMsg(json.error || 'Could not load choices.');
      }
    } catch (e) {
      setFeedbackMsg('Network error loading multiple-choice options.');
    } finally {
      setIsActionPending(false);
    }
  };

  const submitGuessText = async (guessValue) => {
    if (!roundToken || !guessValue.trim() || isSolved || isRevealed || isActionPending) return;
    setIsActionPending(true);
    setFeedbackMsg('');
    try {
      const res = await fetch('/api/mystery/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roundToken, action: 'guess', guess: guessValue.trim() })
      });
      const json = await res.json();
      if (!json.success) {
        setFeedbackMsg(json.error || 'Could not validate guess.');
        return;
      }

      const d = json.data;
      if (d.roundToken) setRoundToken(d.roundToken);
      setChallengeData(prev => prev ? { ...prev, attemptsUsed: d.attemptsUsed } : prev);

      if (d.correct) {
        setIsSolved(true);
        setAnswerSummary(d.answerSummary);
        updateScoreAndStreak(d.scoreAwarded || 10, true);
      } else if (d.outOfAttempts) {
        setIsRevealed(true);
        setAnswerSummary(d.answerSummary);
        setFeedbackMsg(d.message || 'Out of attempts.');
        updateScoreAndStreak(0, false);
      } else {
        setFeedbackMsg(d.message || 'Not quite right. Try another hint or guess!');
      }
    } catch (e) {
      setFeedbackMsg('Network error verifying guess.');
    } finally {
      setIsActionPending(false);
    }
  };

  const handleRevealAnswer = async () => {
    if (!roundToken || isSolved || isRevealed || isActionPending) return;
    setIsActionPending(true);
    try {
      const res = await fetch('/api/mystery/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roundToken, action: 'reveal' })
      });
      const json = await res.json();
      if (json.success && json.data?.answerSummary) {
        if (json.data.roundToken) setRoundToken(json.data.roundToken);
        setIsRevealed(true);
        setAnswerSummary(json.data.answerSummary);
        updateScoreAndStreak(0, false);
      } else {
        setFeedbackMsg(json.error || 'Could not reveal round answer.');
      }
    } catch (e) {
      setFeedbackMsg('Network error revealing answer.');
    } finally {
      setIsActionPending(false);
    }
  };

  const handleGenerateReport = () => {
    if (!answerSummary) return;
    const summary = [
      `AniRecall Challenge Issue Summary`,
      `Round ID: ${challengeData?.roundId || 'unknown'}`,
      `Mode: ${challengeMode} | Difficulty: ${difficulty}`,
      `Subject: ${answerSummary.title}`,
      `Source: ${answerSummary.sourceUrl || 'N/A'}`,
      `Issue: [Describe inaccuracy, ambiguity, or spoiler concern here]`
    ].join('\n');
    setReportDraft(summary);
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(summary).then(() => {
        setReportCopied(true);
        setTimeout(() => setReportCopied(false), 2500);
      }).catch(() => {});
    }
  };

  const hintsCount = challengeData?.revealedHints?.length || 1;
  const cropScale = isSolved || isRevealed ? 1 : Math.max(1.25, 2.6 - (hintsCount - 1) * 0.45);
  const roundEnded = isSolved || isRevealed;

  return (
    <div className="fade-in" style={{ maxWidth: '840px', margin: '0 auto' }}>
      <div className="panel" style={{ marginBottom: '1.5rem' }}>
        {/* Header & Scoreboard */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.85rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <HelpCircle size={22} color="var(--accent-violet)" />
            <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
              Anime Challenges
            </h2>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', background: 'var(--bg-input)', padding: '0.28rem 0.7rem', borderRadius: 'var(--radius-full)', border: '1px solid var(--border-subtle)', fontSize: '0.8rem', fontWeight: 700 }}>
              <Trophy size={14} color="#FBBF24" />
              Score: {score} pts
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', background: 'var(--bg-input)', padding: '0.28rem 0.7rem', borderRadius: 'var(--radius-full)', border: '1px solid var(--border-subtle)', fontSize: '0.8rem', fontWeight: 600, color: 'var(--accent-cyan-light)' }}>
              <Flame size={14} color="var(--accent-cyan)" />
              Streak: {streak}
            </span>
            <span
              title="Browser-local personal best stored in localStorage (not tamper-proof)"
              style={{ fontSize: '0.76rem', color: 'var(--text-muted)', padding: '0.25rem 0.5rem' }}
            >
              Local Best: {personalBest} pts
            </span>
          </div>
        </div>

        {/* Mode Selector */}
        <div role="tablist" aria-label="Challenge Mode" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.6rem', marginBottom: '1rem' }}>
          {MODE_OPTIONS.map(m => {
            const Icon = m.icon;
            const active = challengeMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`challenge-mode-${m.id}`}
                onClick={() => handleModeSelect(m.id)}
                style={{
                  textAlign: 'left',
                  padding: '0.7rem 0.85rem',
                  borderRadius: 'var(--radius-md)',
                  border: active ? '1px solid var(--accent-violet)' : '1px solid var(--border-subtle)',
                  background: active ? 'rgba(139, 92, 246, 0.14)' : 'var(--bg-input)',
                  color: 'var(--text-primary)',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.2rem'
                }}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 700, fontSize: '0.88rem' }}>
                  <Icon size={15} color={active ? 'var(--accent-violet-light)' : 'var(--text-muted)'} />
                  {m.label}
                </span>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{m.desc}</span>
              </button>
            );
          })}
        </div>

        {/* Sub-controls: Round Type / Difficulty / Spoiler Opt-In */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', paddingBottom: '0.85rem', borderBottom: '1px solid var(--border-subtle)', marginBottom: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            {challengeMode === 'guess_anime' && (
              <>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>Format:</span>
                <button
                  type="button"
                  onClick={() => handleRoundTypeSelect('text')}
                  className={roundType === 'text' ? 'btn btn-primary' : 'btn btn-ghost'}
                  style={{ padding: '0.25rem 0.65rem', fontSize: '0.78rem' }}
                >
                  Text Clues
                </button>
                <button
                  type="button"
                  onClick={() => handleRoundTypeSelect('poster_crop')}
                  className={roundType === 'poster_crop' ? 'btn btn-primary' : 'btn btn-ghost'}
                  style={{ padding: '0.25rem 0.65rem', fontSize: '0.78rem' }}
                >
                  Poster Crop
                </button>
              </>
            )}

            {challengeMode === 'deep_cut' && (
              <>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 600 }}>Difficulty:</span>
                {DIFFICULTY_OPTIONS.map(d => (
                  <button
                    key={d.id}
                    type="button"
                    data-testid={`difficulty-${d.id}`}
                    onClick={() => handleDifficultySelect(d.id)}
                    className={difficulty === d.id ? 'btn btn-primary' : 'btn btn-ghost'}
                    style={{ padding: '0.25rem 0.65rem', fontSize: '0.78rem' }}
                  >
                    {d.label}
                  </button>
                ))}
              </>
            )}
          </div>

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.78rem', color: 'var(--text-secondary)', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={spoilerOptIn}
              onChange={(e) => handleSpoilerToggle(e.target.checked)}
            />
            Include Major Spoilers
          </label>
        </div>

        {/* Scoring Rule & Spoiler Guarantee Note */}
        <p style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: '1rem', lineHeight: 1.45 }}>
          Scoring: <strong>{challengeMode === 'deep_cut' ? '120' : '100'} pts</strong> base, <strong>-15</strong> per extra hint, <strong>-10</strong> per wrong attempt, <strong>-20</strong> for Multiple Choice (min 10 pts; 0 on Skip/Reveal). Casual mode: scores/streaks are stateless across serverless instances and local bests are not tamper-proof.
          {!spoilerOptIn && ' Spoiler-light default active (season-specific spoiler filtering is not guaranteed where catalog metadata lacks per-season tags).'}
        </p>

        {/* Collapsible Question Preparation Activity (Answer-Free) */}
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
                width: '100%',
                background: 'transparent',
                border: 'none',
                color: 'var(--text-secondary)',
                padding: '0.55rem 0.85rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.5rem',
                fontSize: '0.78rem',
                cursor: 'pointer'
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
          <p style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
            Preparing verified challenge round...
          </p>
        )}

        {!isLoading && unavailableNote && (
          <div style={{ background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '1.25rem', textAlign: 'center' }}>
            <AlertTriangle size={22} color="var(--warning-text)" style={{ marginBottom: '0.5rem' }} />
            <p style={{ color: 'var(--text-primary)', fontWeight: 600, marginBottom: '0.4rem' }}>Challenge Difficulty Unavailable</p>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.84rem', marginBottom: '1rem' }}>{unavailableNote}</p>
            <button type="button" onClick={() => handleDifficultySelect('casual')} className="btn btn-primary" style={{ fontSize: '0.82rem' }}>
              Switch to Casual Difficulty
            </button>
          </div>
        )}

        {!isLoading && challengeData && (
          <div>
            {/* Artwork / Portrait / Poster Crop Display */}
            {challengeData.imageUrl && (
              <div style={{ marginBottom: '1rem', textAlign: 'center' }}>
                <div style={{ display: 'inline-block', width: '180px', height: '240px', overflow: 'hidden', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', background: 'var(--bg-main)' }}>
                  <img
                    src={challengeData.imageUrl || LOCAL_POSTER_FALLBACK}
                    alt={challengeData.imageKind === 'character_portrait' ? 'Challenge character portrait' : 'Zoomed anime poster artwork'}
                    onError={handleImageFallback}
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover',
                      transform: challengeData.imageKind === 'poster_crop' ? `scale(${cropScale})` : 'none',
                      transformOrigin: '50% 35%',
                      transition: 'transform 0.3s ease'
                    }}
                  />
                </div>
                <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
                  {challengeData.imageKind === 'poster_crop'
                    ? 'Zoomed Poster Artwork (not an anime scene screenshot) • '
                    : ''}
                  {challengeData.imageAttribution || 'Verified catalog artwork'}
                </p>
              </div>
            )}

            {/* Revealed Hints */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', marginBottom: '1.1rem' }}>
              {(challengeData.revealedHints || []).map((h, i) => (
                <div
                  key={i}
                  data-testid={`challenge-hint-${i + 1}`}
                  style={{
                    background: h.isSpoiler ? 'rgba(239, 68, 68, 0.08)' : 'var(--bg-input)',
                    border: h.isSpoiler ? '1px solid var(--danger-border)' : '1px solid var(--border-subtle)',
                    borderRadius: 'var(--radius-md)',
                    padding: '0.8rem 1rem'
                  }}
                >
                  <div style={{ fontSize: '0.73rem', fontWeight: 700, color: h.isSpoiler ? 'var(--danger-text)' : 'var(--accent-cyan)', textTransform: 'uppercase', marginBottom: '0.2rem' }}>
                    Hint {i + 1}: {h.label}
                  </div>
                  <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-primary)', lineHeight: 1.5 }}>{h.text}</p>
                </div>
              ))}
            </div>

            {/* Active Guess Controls */}
            {!roundEnded && (
              <div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    submitGuessText(userGuess);
                  }}
                  style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}
                >
                  <input
                    type="text"
                    value={userGuess}
                    maxLength={120}
                    onChange={(e) => setUserGuess(e.target.value)}
                    placeholder={challengeMode === 'guess_anime' ? 'Enter anime title...' : 'Enter character full name...'}
                    aria-label="Challenge guess input"
                    style={{
                      flex: '1 1 220px',
                      padding: '0.6rem 0.9rem',
                      borderRadius: 'var(--radius-md)',
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-subtle)',
                      color: 'var(--text-primary)',
                      fontSize: '0.9rem'
                    }}
                  />
                  <button type="submit" className="btn btn-primary" disabled={!userGuess.trim() || isActionPending}>
                    Submit Guess
                  </button>
                </form>

                {/* Optional Multiple Choice */}
                {choiceOptions && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.5rem', marginBottom: '0.85rem' }}>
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

                {feedbackMsg && (
                  <p role="status" style={{ fontSize: '0.84rem', color: 'var(--warning-text)', marginBottom: '0.75rem' }}>
                    {feedbackMsg}
                  </p>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    {hintsCount < (challengeData.totalHints || 1) && (
                      <button type="button" disabled={isActionPending} onClick={handleRevealHint} className="btn btn-secondary" style={{ fontSize: '0.82rem' }}>
                        Reveal Next Hint (-15 pts)
                        <ChevronRight size={15} />
                      </button>
                    )}
                    {!multipleChoiceUsed && (
                      <button type="button" disabled={isActionPending} onClick={handleEnableChoices} className="btn btn-ghost" style={{ fontSize: '0.82rem' }}>
                        Show Multiple Choice (-20 pts)
                      </button>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                    <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                      Attempts: {challengeData.attemptsUsed || 0}/{challengeData.maxAttempts || 5}
                    </span>
                    <button type="button" disabled={isActionPending} onClick={handleRevealAnswer} className="btn btn-ghost" style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                      <Eye size={14} />
                      Skip / Reveal
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Results Screen */}
            {roundEnded && answerSummary && (
              <div
                className="fade-in"
                data-testid="challenge-result"
                style={{
                  background: isSolved ? 'var(--success-bg)' : 'var(--bg-input)',
                  border: isSolved ? '1px solid var(--success-border)' : '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-md)',
                  padding: '1.1rem'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    <CheckCircle2 size={18} color={isSolved ? 'var(--success-text)' : 'var(--text-secondary)'} />
                    <strong style={{ color: isSolved ? 'var(--success-text)' : 'var(--text-primary)', fontSize: '0.96rem' }}>
                      {isSolved ? `Solved! +${lastAwarded} pts` : 'Round Revealed (0 pts)'}
                    </strong>
                  </div>

                  <button type="button" onClick={() => startNewRound()} className="btn btn-primary" style={{ fontSize: '0.82rem', padding: '0.35rem 0.75rem' }}>
                    <RotateCcw size={14} />
                    Next Round
                  </button>
                </div>

                <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'flex-start' }}>
                  <img
                    src={answerSummary.posterUrl || LOCAL_POSTER_FALLBACK}
                    alt={answerSummary.title}
                    onError={handleImageFallback}
                    style={{ width: '92px', height: '132px', objectFit: 'cover', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-subtle)' }}
                  />
                  <div style={{ flex: '1 1 240px' }}>
                    <h3 style={{ margin: '0 0 0.2rem', fontSize: '1.08rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                      {answerSummary.title}
                    </h3>
                    {answerSummary.englishTitle && (
                      <p style={{ margin: '0 0 0.35rem', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                        {answerSummary.englishTitle} {answerSummary.year ? `(${answerSummary.year})` : ''}
                      </p>
                    )}
                    <p style={{ margin: '0 0 0.75rem', fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                      {answerSummary.explanation}
                    </p>

                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                      {onSelectAnime && answerSummary.exploreTitle && (
                        <button
                          type="button"
                          onClick={() => onSelectAnime(answerSummary.exploreTitle)}
                          className="btn btn-secondary"
                          style={{ fontSize: '0.78rem', padding: '0.3rem 0.65rem' }}
                        >
                          Explore in AniRecall
                          <ArrowRight size={13} />
                        </button>
                      )}
                      {answerSummary.sourceUrl && (
                        <a
                          href={answerSummary.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-ghost"
                          style={{ fontSize: '0.78rem', padding: '0.3rem 0.65rem', textDecoration: 'none' }}
                        >
                          <ExternalLink size={13} />
                          Verified Source
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={handleGenerateReport}
                        className="btn btn-ghost"
                        style={{ fontSize: '0.78rem', padding: '0.3rem 0.65rem', color: 'var(--text-muted)' }}
                      >
                        {reportCopied ? <Check size={13} color="var(--success-text)" /> : <Flag size={13} />}
                        {reportCopied ? 'Issue Summary Copied' : 'Report Incorrect Question'}
                      </button>
                    </div>
                  </div>
                </div>

                {reportDraft && (
                  <div style={{ marginTop: '0.85rem', padding: '0.65rem', background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-sm)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.3rem', fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                      <span>Copyable issue summary (no backend submission endpoint configured):</span>
                      <Copy size={12} />
                    </div>
                    <pre style={{ margin: 0, fontSize: '0.74rem', color: 'var(--text-secondary)', whiteSpace: 'pre-wrap' }}>{reportDraft}</pre>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
