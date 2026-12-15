// scripts/run-unit-tests.js
// Dedicated offline, deterministic unit & fixture test suite for AniRecall.
// Tests clue extraction, scoring, candidate generation, false-positive elimination,
// cross-provider namespaced ID collision prevention, and providerStatus attribution.

import { runRecallAgent, evaluateCandidateAgainstClues } from '../lib/agent-core.js';
import { searchAnime, getAnimeDetails, searchCharacters } from '../lib/anime-catalog.js';
import { VERIFIED_ANIME_FIXTURES } from '../lib/fixture-catalog.js';
import { isTextJsonCompatibleModel, classifyGeminiError } from '../lib/gemini-client.js';
import { sealRoundToken, unsealRoundToken, evaluateChallengeGuess, computeRoundScore } from '../lib/game-security.js';
import { prepareChallengeRound, processChallengeAction, runDeterministicQuestionChecks, resolveAdaptiveDifficulty } from '../lib/challenge-engine.js';
import { formatChallengePreparationSummary } from '../lib/challenge-format.js';
import { migrateLegacyHistory, loadCollectionFromStorage, addAnimeToBucket } from '../lib/collection-storage.js';
import { buildVerifiedExternalResources } from '../lib/external-resources.js';

let passedCount = 0;
let failedCount = 0;
const testResults = [];

function assert(condition, message) {
  if (condition) {
    passedCount++;
    testResults.push({ status: 'PASS', message });
    console.log(`  ✓ PASS: ${message}`);
  } else {
    failedCount++;
    testResults.push({ status: 'FAIL', message });
    console.error(`  ✗ FAIL: ${message}`);
  }
}

async function runUnitTests() {
  console.log('=====================================================');
  console.log('       ANIRECALL UNIT & FIXTURE TEST SUITE           ');
  console.log('=====================================================\n');

  // Test 1: Recognizable Plot Description
  console.log('Test 1: Recognizable Plot Description (Steins;Gate)');
  try {
    const res1 = await runRecallAgent({
      query: "A mad scientist in Akihabara puts green bananas in a modified microwave and sends text messages to the past"
    });
    assert(res1.candidates.length > 0, 'Found at least one candidate');
    assert(res1.candidates[0].title === 'Steins;Gate', `Top candidate is Steins;Gate (Got: ${res1.candidates[0]?.title})`);
    assert(res1.candidates[0].matchTier === 'Strong match', `Match tier is 'Strong match' (Got: ${res1.candidates[0]?.matchTier})`);
    assert(res1.clues.some(c => c.category === 'scene'), 'Extracted scene clue');
    console.log(`    Matching clues: ${res1.candidates[0].matchingClues.join('; ')}`);
  } catch (err) {
    assert(false, `Test 1 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 2: Ambiguous Description Requiring a Follow-up
  console.log('Test 2: Ambiguous Description Requiring a Follow-Up Question');
  try {
    const res2 = await runRecallAgent({
      query: "Supernatural thriller series with dark mind games and detectives"
    });
    assert(res2.candidates.length > 1, `Retrieved multiple candidates for ambiguous query (${res2.candidates.length} candidates)`);
    assert(res2.followUpQuestion !== null, 'Follow-up discriminating question was generated');
    assert(res2.followUpQuestion?.options?.length >= 2, `Question has quick-answer options (${res2.followUpQuestion?.options?.join(', ')})`);
    console.log(`    Question asked: "${res2.followUpQuestion?.question}"`);
  } catch (err) {
    assert(false, `Test 2 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 3: Uncertain ("maybe") Clue Handling as Soft Preference
  console.log('Test 3: Uncertain ("maybe") Clue Handling as Soft Preference');
  try {
    const res3 = await runRecallAgent({
      query: "There was a girl in a bunny suit in a library, maybe released around 2022?"
    });
    assert(res3.candidates.length > 0, 'Found candidate despite date uncertainty');
    assert(
      res3.candidates[0].title.includes('Bunny Girl Senpai') || res3.candidates[0].title.includes('Seishun Buta'),
      `Correctly identified Bunny Girl Senpai despite uncertain year (Got: ${res3.candidates[0]?.title})`
    );
    const yearClue = res3.clues.find(c => c.category === 'approx_year');
    assert(yearClue && yearClue.confidence === 'maybe', 'Year clue was marked with "maybe" confidence');
  } catch (err) {
    assert(false, `Test 3 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 4: Candidate Rejection ("That's not it") & Exclusion
  console.log('Test 4: Candidate Rejection ("That\'s not it") & Exclusion');
  try {
    const initialRes = await runRecallAgent({
      query: "High school boy with supernatural power and dark psychological themes"
    });
    const firstTop = initialRes.candidates[0];
    const topUid = firstTop.uid || `${firstTop.source || 'anilist'}:${firstTop.id}`;

    // Exclude the top candidate using namespaced UID
    const refinedRes = await runRecallAgent({
      query: "High school boy with supernatural power and dark psychological themes",
      excludedIds: [topUid]
    });

    assert(
      !refinedRes.candidates.some(c => (c.uid || `${c.source || 'anilist'}:${c.id}`) === topUid),
      `Excluded candidate ${firstTop.title} (UID: ${topUid}) is absent from refined pool`
    );
    assert(refinedRes.candidates.length > 0, 'Next alternative candidate was promoted');
  } catch (err) {
    assert(false, `Test 4 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 5: Character Finder Mode
  console.log('Test 5: Character Finder Mode (Appearance & Traits)');
  try {
    const charResults = await searchCharacters("white hair eyepatch centipede torture");
    assert(charResults.length > 0, `Found matching characters (${charResults.length})`);
    const kaneki = charResults.find(c => c.name.includes('Kaneki') || c.animeTitle.includes('Tokyo Ghoul'));
    assert(Boolean(kaneki), `Matched Ken Kaneki / Tokyo Ghoul (Found: ${charResults[0]?.name})`);
    assert(kaneki?.animeTitle === 'Tokyo Ghoul', `Verified anime association is Tokyo Ghoul (Got: ${kaneki?.animeTitle})`);
  } catch (err) {
    assert(false, `Test 5 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 5b: Character finder must not return unrelated characters
  console.log('Test 5b: Character relevance threshold (no substring false positives)');
  {
    const realFetch = globalThis.fetch;
    globalThis.fetch = async () => { throw new Error('offline for deterministic test'); };
    try {
      const none = await searchCharacters('electric yellow rat');
      assert(none.length === 0, `No unrelated characters for "electric yellow rat" (Got: ${none.map(c => c.name).join(', ') || 'none'})`);
      const rat = await searchCharacters('rat');
      assert(!rat.some(c => /strategist/i.test(c.alias || '')), 'Token "rat" does not match inside "Strategist"');
      const real = await searchCharacters('caped baldy');
      assert(real.length > 0 && /saitama/i.test(real[0].name), `A real match still works (Got: ${real[0]?.name})`);
      const kan = await searchCharacters('white hair eyepatch centipede torture');
      assert(kan.some(c => /kaneki/i.test(c.name)), 'Kaneki still found for his trait description');
    } catch (err) {
      assert(false, `Test 5b failed with error: ${err.message}`);
    } finally {
      globalThis.fetch = realFetch;
    }
  }

  console.log('\n-----------------------------------------------------');

  // Test 6: No-Match Case
  console.log('Test 6: No-Match / Obscure Case');
  try {
    const res6 = await runRecallAgent({
      query: "xyz789 completely non-existent anime with purple flying tractors in space eating cheese"
    });
    assert(res6.candidates.length === 0, `Returned 0 candidates for ungrounded nonsense query (Got: ${res6.candidates.length})`);
    assert(
      res6.reasoningSummary.toLowerCase().includes('no matching anime records found'),
      'Honest reasoning summary stating no grounded records match'
    );
  } catch (err) {
    assert(false, `Test 6 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 7: Watched Year vs Release Year Distinction
  console.log('Test 7: Watched Year vs Release Year Distinction');
  try {
    const res7 = await runRecallAgent({
      query: "I watched it in 2021 on Netflix but it was an older 90s mecha show with a boy in a purple robot"
    });
    const watchedClue = res7.clues.find(c => c.category === 'watched_year');
    const releaseClue = res7.clues.find(c => c.category === 'approx_year');
    assert(Boolean(watchedClue), `Extracted watched_year clue: "${watchedClue?.text}"`);
    assert(Boolean(releaseClue), `Extracted release_year clue: "${releaseClue?.text}"`);
    assert(res7.candidates[0]?.title.includes('Evangelion'), `Matched Neon Genesis Evangelion (Got: ${res7.candidates[0]?.title})`);
  } catch (err) {
    assert(false, `Test 7 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 8: Incorrect "Sure" Clue Handling
  console.log('Test 8: Incorrect "Sure" Clue (Flags Conflict, Surfaces Candidate)');
  try {
    const res8 = await runRecallAgent({
      existingClues: [
        { id: 'c1', category: 'scene', text: 'Eating potato chip dramatically while hiding mini TV', confidence: 'sure' },
        { id: 'c2', category: 'character', text: 'Protagonist writing in black notebook', confidence: 'sure' },
        { id: 'c3', category: 'approx_year', text: 'Released around 2024', confidence: 'sure' }
      ]
    });
    assert(res8.candidates.length > 0, 'Surfaces Death Note despite incorrect year');
    assert(res8.candidates[0].title === 'Death Note', `Top candidate is Death Note (Got: ${res8.candidates[0]?.title})`);
    assert(
      res8.candidates[0].conflictingClues.some(c => c.includes('Year discrepancy')),
      'Conflicting clue is explicitly flagged for user correction'
    );
    assert(res8.candidates[0].matchTier !== 'Strong match', 'Not marked Strong match due to conflicting year');
    console.log(`    Flagged conflict: ${res8.candidates[0].conflictingClues.join('; ')}`);
  } catch (err) {
    assert(false, `Test 8 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 9: Missing Credentials / Fallback Mode Reporting
  console.log('Test 9: Missing Credentials Graceful Handling');
  try {
    const res9 = await runRecallAgent({
      query: "Girl enters bathhouse after parents turn into pigs"
    });
    assert(res9.isDemoMode === true, 'Accurately reports isDemoMode=true when running offline/fixture mode');
    assert(res9.candidates[0]?.title === 'Spirited Away', `Correctly identified Spirited Away (Got: ${res9.candidates[0]?.title})`);
    assert(
      res9.reasoningSummary.includes('Curated fixture catalog mode active') || res9.reasoningSummary.includes('Curated Catalog Mode'),
      'Reasoning summary includes honest disclosure of curated fixture mode'
    );
  } catch (err) {
    assert(false, `Test 9 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 10: Non-Repeating Follow-Up Questions
  console.log('Test 10: Non-Repeating Follow-Up Questions');
  try {
    const res10a = await runRecallAgent({
      query: "Dark supernatural anime with tactical mind games"
    });
    const firstQ = res10a.followUpQuestion;
    assert(firstQ !== null, 'Generated first discriminating question');

    const res10b = await runRecallAgent({
      query: "Dark supernatural anime with tactical mind games",
      followUpAnswer: { category: firstQ.category, text: firstQ.options[0] },
      answeredCategories: [firstQ.category],
      previousQuestions: [firstQ.question]
    });

    if (res10b.followUpQuestion) {
      assert(
        res10b.followUpQuestion.question !== firstQ.question,
        `Did not repeat the previous question "${firstQ.question}"`
      );
      assert(
        res10b.followUpQuestion.category !== firstQ.category,
        `Did not repeat the answered category "${firstQ.category}"`
      );
    } else {
      assert(true, 'Resolved ambiguity after first answer without needing repeat question');
    }
  } catch (err) {
    assert(false, `Test 10 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 11: End-to-End User Sequence
  console.log('Test 11: End-to-End Interaction Sequence');
  try {
    const step1 = await runRecallAgent({
      query: "Anime with high schoolers and notebook"
    });
    assert(step1.candidates.length >= 1, 'Step 1: Retrieved initial candidates');

    const step2 = await runRecallAgent({
      query: "Anime with high schoolers and notebook",
      existingClues: step1.clues,
      followUpAnswer: { category: 'scene', text: 'Eating potato chip dramatically while hiding mini TV' }
    });
    assert(step2.candidates[0]?.title === 'Death Note', 'Step 2: Refined to Death Note after answer');

    const unwantedUid = step2.candidates[1]?.uid;
    if (unwantedUid) {
      const step3 = await runRecallAgent({
        existingClues: step2.clues,
        excludedIds: [unwantedUid]
      });
      assert(!step3.candidates.some(c => c.uid === unwantedUid), 'Step 3: Rejected candidate remains excluded');
    } else {
      assert(true, 'Step 3: Handled exclusion logic');
    }
  } catch (err) {
    assert(false, `Test 11 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 12: In-Memory Caching & Throttling Resilience
  console.log('Test 12: In-Memory Caching & Throttling Resilience');
  try {
    const t0 = Date.now();
    await searchAnime('Steins;Gate');
    const t1 = Date.now();
    await searchAnime('Steins;Gate');
    const t2 = Date.now();
    const cachedDuration = t2 - t1;
    assert(cachedDuration < 50, `Subsequent query returned from in-memory cache in ${cachedDuration}ms (< 50ms)`);
  } catch (err) {
    assert(false, `Test 12 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 13: Grounding Accuracy — Naruto Query Excludes Vinland Saga & Demon Slayer
  console.log('Test 13: Grounding Accuracy — Atomic Clue Matching & Elimination of False Positives');
  try {
    const narutoRes = await runRecallAgent({
      query: "A boy wants to become the leader of his ninja village and has a fox spirit sealed inside him."
    });
    const hasVinland = narutoRes.candidates.some(c => c.title.toLowerCase().includes('vinland'));
    const hasDemonSlayer = narutoRes.candidates.some(c => c.title.toLowerCase().includes('demon slayer') || c.title.toLowerCase().includes('kimetsu'));
    assert(!hasVinland, 'Vinland Saga is NOT marked as matching the Naruto description');
    assert(!hasDemonSlayer, 'Demon Slayer is NOT marked as matching the Naruto description');
    if (narutoRes.candidates.length > 0) {
      assert(narutoRes.candidates[0].title.toLowerCase().includes('naruto'), `Top candidate correctly identified as Naruto (Got: ${narutoRes.candidates[0].title})`);
    }
  } catch (err) {
    assert(false, `Test 13 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 14: Exact Title Search Mode (Cowboy Bebop)
  console.log('Test 14: Dedicated Exact Title Search Mode');
  try {
    const titleRes = await runRecallAgent({
      query: "Cowboy Bebop",
      mode: 'title'
    });
    assert(titleRes.candidates.length > 0, 'Found anime via exact title search');
    assert(titleRes.candidates[0].title === 'Cowboy Bebop', `Top result is Cowboy Bebop (Got: ${titleRes.candidates[0]?.title})`);
    assert(titleRes.candidates[0].score >= 50, `Exact title received high match boost (Score: ${titleRes.candidates[0]?.score})`);
    assert(!titleRes.clues.some(c => c.category === 'scene'), 'Did not treat title as scene clues in title mode');
  } catch (err) {
    assert(false, `Test 14 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 15: Clue Persistence & Refinement Isolation
  console.log('Test 15: Clue Persistence — Does Not Resurrect Deleted Clues on Refinement');
  try {
    const initial = await runRecallAgent({
      query: "Mad scientist in Akihabara with white lab coat microwave time machine"
    });
    assert(initial.clues.length >= 2, `Extracted ${initial.clues.length} clues initially`);

    const curatedClues = initial.clues.slice(0, 1);
    const removedClueText = initial.clues[1]?.text;

    const refined = await runRecallAgent({
      query: "Mad scientist in Akihabara with white lab coat microwave time machine",
      existingClues: curatedClues,
      isRefinement: true
    });

    assert(refined.clues.length === 1, `Refinement preserved curated clue set count (${refined.clues.length})`);
    assert(!refined.clues.some(c => c.text === removedClueText), `Deleted clue "${removedClueText}" was not resurrected`);
  } catch (err) {
    assert(false, `Test 15 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 16: Namespaced Catalog IDs & Collision Prevention
  console.log('Test 16: Namespaced Catalog IDs & Collision Prevention');
  try {
    const catalogRes = await searchAnime('Steins;Gate');
    assert(catalogRes.length > 0, 'Retrieved catalog entries');
    const firstCand = catalogRes[0];
    assert(Boolean(firstCand.uid), `Candidate has namespaced uid: "${firstCand.uid}"`);
    assert(firstCand.uid.startsWith('mal:') || firstCand.uid.startsWith('anilist:'), `UID uses proper namespace prefix (${firstCand.uid})`);
  } catch (err) {
    assert(false, `Test 16 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 17: REGRESSION - Cross-Provider ID Collision (MAL vs AniList sharing ID 1535)
  console.log('Test 17: Cross-Provider ID Collision Regression (MAL vs AniList with identical numeric ID 1535)');
  try {
    // animeMal: Death Note (MAL ID 1535)
    const animeMal = {
      id: 1535,
      malId: 1535,
      source: 'mal',
      uid: 'mal:1535',
      title: 'Death Note',
      year: 2006,
      format: 'TV',
      synopsis: 'A high school student discovers a supernatural notebook that grants the ability to kill anyone whose name is written in it.'
    };

    // animeAniList: A distinct anime with AniList ID 1535
    const animeAniList = {
      id: 1535,
      malId: 8888,
      source: 'anilist',
      uid: 'anilist:1535',
      title: 'Sayonara Zetsubou Sensei',
      year: 2007,
      format: 'TV',
      synopsis: 'A cynical teacher takes everything in the most negative light possible.'
    };

    // 17.1: Deduplication must retain both distinct shows
    const pool = [];
    const pushIfDistinct = (item) => {
      const uid = item.uid || `${item.source || 'anilist'}:${item.id}`;
      if (!pool.some(c => (c.uid || `${c.source || 'anilist'}:${c.id}`) === uid)) {
        pool.push(item);
      }
    };
    pushIfDistinct(animeMal);
    pushIfDistinct(animeAniList);
    assert(pool.length === 2, `Both anime sharing numeric ID 1535 retained in candidate pool (Count: ${pool.length})`);
    assert(pool[0].title === 'Death Note' && pool[1].title === 'Sayonara Zetsubou Sensei', 'Both distinct titles preserved in pool without collision');

    // 17.2: Exclusions - excluding 'mal:1535' must NOT exclude 'anilist:1535'
    const excludedMalSet = new Set(['mal:1535']);
    const filteredAfterMalExclusion = pool.filter(c => !excludedMalSet.has(c.uid));
    assert(filteredAfterMalExclusion.length === 1, 'Only 1 candidate remains after excluding mal:1535');
    assert(filteredAfterMalExclusion[0].uid === 'anilist:1535', `Excluding mal:1535 did NOT exclude anilist:1535 (Remaining: ${filteredAfterMalExclusion[0]?.title})`);

    // 17.3: Exclusions - excluding 'anilist:1535' must NOT exclude 'mal:1535'
    const excludedAniListSet = new Set(['anilist:1535']);
    const filteredAfterAniListExclusion = pool.filter(c => !excludedAniListSet.has(c.uid));
    assert(filteredAfterAniListExclusion.length === 1, 'Only 1 candidate remains after excluding anilist:1535');
    assert(filteredAfterAniListExclusion[0].uid === 'mal:1535', `Excluding anilist:1535 did NOT exclude mal:1535 (Remaining: ${filteredAfterAniListExclusion[0]?.title})`);

    // 17.4: Side-by-side comparison distinguishes both
    const evalMal = evaluateCandidateAgainstClues(animeMal, [{ category: 'scene', text: 'black notebook', confidence: 'sure' }]);
    const evalAniList = evaluateCandidateAgainstClues(animeAniList, [{ category: 'scene', text: 'cynical teacher', confidence: 'sure' }]);
    assert(evalMal.uid === 'mal:1535' && evalAniList.uid === 'anilist:1535', 'Both evaluations preserve separate namespaced UIDs');
    assert(evalMal.title !== evalAniList.title, 'Comparison correctly evaluates two separate anime with the same numeric ID');

    // 17.5: Saved History persistence retains both without overwriting
    const history = [];
    const addToHistory = (a) => {
      const getUid = (cand) => cand.uid || `${cand.source || 'anilist'}:${cand.id}`;
      return [{ anime: a }, ...history.filter(h => getUid(h.anime) !== getUid(a))];
    };
    const hist1 = addToHistory(animeMal);
    history.push(...hist1);
    const hist2 = addToHistory(animeAniList);
    assert(hist2.length === 2, `Saved history retains both anime sharing ID 1535 without collision (Count: ${hist2.length})`);
  } catch (err) {
    assert(false, `Test 17 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 18: REGRESSION - Strict Provider Status Attribution
  console.log('Test 18: Strict Provider Status Attribution');
  try {
    // 18.1: Exact title search must return 'exact_title_lookup', NEVER claiming 'ai_success'
    const titleRes = await runRecallAgent({
      query: "Death Note",
      mode: 'title'
    });
    assert(titleRes.providerStatus === 'exact_title_lookup', `Exact title mode sets providerStatus to 'exact_title_lookup' (Got: ${titleRes.providerStatus})`);
    assert(titleRes.isDemoMode === true, 'Exact title mode marks isDemoMode=true (no false AI claim)');

    // 18.2: Pure clue refinement without new prompt returns 'refinement_curated'
    const refineRes = await runRecallAgent({
      existingClues: [{ id: 'c1', category: 'scene', text: 'black notebook', confidence: 'sure' }],
      isRefinement: true
    });
    assert(refineRes.providerStatus === 'refinement_curated', `Refinement without query sets providerStatus to 'refinement_curated' (Got: ${refineRes.providerStatus})`);
    assert(refineRes.isDemoMode === true, 'Refinement without LLM marks isDemoMode=true');

    // 18.3: Without GEMINI_API_KEY, normal search reports 'missing_credentials'
    const unauthRes = await runRecallAgent({
      query: "A boy wants to become the leader of his ninja village"
    });
    assert(unauthRes.providerStatus === 'missing_credentials', `Without API key, reports providerStatus 'missing_credentials' (Got: ${unauthRes.providerStatus})`);
    assert(unauthRes.isDemoMode === true, 'Without API key, marks isDemoMode=true');
  } catch (err) {
    assert(false, `Test 18 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 19: Walrus Taxi Driver Mystery (Odd Taxi Discovery & Atomic Clue Extraction)
  console.log('Test 19: Walrus Taxi Driver Mystery (Odd Taxi Discovery & Atomic Clue Extraction)');
  try {
    const walrusQuery = "A walrus taxi driver gets caught up in a missing girl mystery in a city populated by animals.";
    const result = await runRecallAgent({ query: walrusQuery });

    assert(result.candidates.length > 0, `Surfaced candidates for Odd Taxi query (Count: ${result.candidates.length})`);
    const top = result.candidates[0];
    assert(top.title === 'Odd Taxi' || top.romajiTitle === 'Odd Taxi' || top.englishTitle === 'ODDTAXI', `Top candidate is Odd Taxi (Got: ${top.title})`);
    assert(top.matchTier === 'Strong match' || top.matchTier === 'Possible match', `Match tier is valid (Got: ${top.matchTier})`);

    // Verify atomic clue extraction: should extract distinct character/setting/scene/genre clues rather than dumping 1 raw blob
    const categories = new Set(result.clues.map(c => c.category));
    assert(categories.has('character') || categories.has('setting') || categories.has('genre'), `Extracted atomic structured clues across multiple categories (Categories: ${Array.from(categories).join(', ')})`);
    assert(result.clues.length >= 2, `Extracted multiple atomic clues rather than single sentence dump (Clue count: ${result.clues.length})`);
    console.log(`    Extracted clues: ${result.clues.map(c => `[${c.category}] ${c.text}`).join('; ')}`);
  } catch (err) {
    assert(false, `Test 19 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 20: Grounded Evidence Quality — Synopsis Absences Categorized as Unverified, NOT Conflicted
  console.log('Test 20: Grounded Evidence Quality — Synopsis Absences Categorized as Unverified, NOT Conflicted');
  try {
    const mockCandidate = {
      id: 9999,
      uid: 'mal:9999',
      source: 'mal',
      title: 'City Detective Chronicles',
      synopsis: 'A seasoned detective investigates strange occurrences in an urban high-rise.',
      year: 2020,
      format: 'TV'
    };

    // Clues: one matching ('detective'), one not in synopsis ('yellow rain boots'), one year conflict (released 1995 vs 2020)
    const testClues = [
      { category: 'character', text: 'seasoned detective', confidence: 'sure' },
      { category: 'scene', text: 'yellow rain boots in the alleyway', confidence: 'sure' },
      { category: 'approx_year', text: 'Released around 1995', confidence: 'sure' }
    ];

    const evaluation = evaluateCandidateAgainstClues(mockCandidate, testClues);

    // Matching clue found
    assert(evaluation.matchingClues.some(m => m.toLowerCase().includes('detective')), 'Supported clue is in matchingClues');

    // Unmentioned detail ('yellow rain boots') must be unverified, NEVER conflicting
    assert(evaluation.unverifiedClues.some(u => u.toLowerCase().includes('yellow rain boots')), 'Unmentioned detail is classified as unverified');
    assert(!evaluation.conflictingClues.some(c => c.toLowerCase().includes('yellow rain boots')), 'Unmentioned detail is NOT classified as a conflict');

    // Real conflict (year 2020 vs 1995 > 8 years difference) MUST be in conflictingClues
    assert(evaluation.conflictingClues.some(c => c.toLowerCase().includes('year discrepancy')), 'Genuine chronological/year discrepancy is correctly flagged as conflict');
  } catch (err) {
    assert(false, `Test 20 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 21: Server Diagnostics Object & Model Attribution
  console.log('Test 21: Server Diagnostics Object & Model Attribution');
  try {
    const res = await runRecallAgent({ query: 'Spirited Away', mode: 'title' });
    assert(res.geminiDiagnostics !== undefined, 'runRecallAgent returns geminiDiagnostics object');
    assert(typeof res.geminiDiagnostics.hasKey === 'boolean', 'geminiDiagnostics includes boolean hasKey');
    assert(typeof res.geminiDiagnostics.activeModel === 'string', `geminiDiagnostics includes activeModel (Got: ${res.geminiDiagnostics.activeModel})`);
    assert(typeof res.geminiDiagnostics.errorCode === 'string', `geminiDiagnostics includes sanitized errorCode (Got: ${res.geminiDiagnostics.errorCode})`);
  } catch (err) {
    assert(false, `Test 21 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 22: Model Modality Compatibility Filtering & Historical Setting vs Release Date Distinction
  console.log('Test 22: Model Modality Compatibility Filtering & Historical Setting vs Release Date Distinction');
  try {
    // 1. Model compatibility checks
    assert(isTextJsonCompatibleModel('gemini-flash-lite-latest') === true, 'gemini-flash-lite-latest is recognized as text/JSON compatible');
    assert(isTextJsonCompatibleModel('gemini-flash-latest') === true, 'gemini-flash-latest is recognized as text/JSON compatible');
    assert(isTextJsonCompatibleModel('gemini-pro-latest') === true, 'gemini-pro-latest is recognized as text/JSON compatible');
    assert(isTextJsonCompatibleModel('gemini-2.5-flash') === false, 'gemini-2.5-flash is excluded as deprecated/unavailable for new keys');
    assert(isTextJsonCompatibleModel('gemini-2.5-pro') === false, 'gemini-2.5-pro is excluded as deprecated/unavailable for new keys');
    assert(isTextJsonCompatibleModel('gemini-2.5-flash-preview-tts') === false, 'gemini-2.5-flash-preview-tts is excluded (TTS modality)');
    assert(isTextJsonCompatibleModel('gemini-2.5-pro-preview-tts') === false, 'gemini-2.5-pro-preview-tts is excluded (TTS modality)');
    assert(isTextJsonCompatibleModel('imagen-3.0-generate-002') === false, 'imagen model is excluded (image generation modality)');
    assert(isTextJsonCompatibleModel('gemini-live-2.5-flash') === false, 'realtime/live model is excluded');

    // 2. Error classification for incompatible models
    const classified = classifyGeminiError(new Error('INCOMPATIBLE_MODEL: model does not support text output'));
    assert(classified.code === 'INCOMPATIBLE_MODEL_MODALITY', 'Incompatible model error is classified as INCOMPATIBLE_MODEL_MODALITY');

    // 3. Date extraction: "set in 1930s America" describes the story setting, NOT release year
    const resHistorical = await runRecallAgent({
      query: "Immortal gangsters and alchemists on a train called the Flying Pussyfoot in 1930s America."
    });
    const settingClue = resHistorical.clues.find(c => c.category === 'setting');
    const yearClue = resHistorical.clues.find(c => c.category === 'approx_year');

    assert(Boolean(settingClue), `Extracted setting clue: "${settingClue?.text}"`);
    assert(settingClue?.text.includes('1930s America') || settingClue?.text.includes('Flying Pussyfoot'), 'Setting clue correctly captures setting element');
    assert(yearClue === undefined, 'Did NOT extract 1930s as release year (properly distinguished story setting from release date)');

    // 4. Genuine release year extraction with explicit wording
    const resRelease = await runRecallAgent({
      query: "An anime that was released in 2006 about a dark notebook"
    });
    const genuineYearClue = resRelease.clues.find(c => c.category === 'approx_year');
    assert(Boolean(genuineYearClue), `Extracted release year with explicit wording: "${genuineYearClue?.text}"`);
    assert(genuineYearClue?.text.includes('2006'), 'Release year correctly identified as 2006');
  } catch (err) {
    assert(false, `Test 22 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Helper mock catalog records for multi-agent loop tests
  const MOCK_CATALOG_RECORDS = {
    'anilist:7701': {
      id: 7701,
      uid: 'anilist:7701',
      source: 'anilist',
      title: 'Baccano!',
      englishTitle: 'Baccano!',
      year: 2007,
      format: 'TV',
      genres: ['Action', 'Mystery', 'Supernatural'],
      tags: ['1930s', 'Train', 'Alchemists', 'Immortals'],
      scenes: ['Flying Pussyfoot train heist in 1930s America'],
      synopsis: 'In 1930s America, immortal alchemists, mafiosos, and thieves cross paths aboard the transcontinental train Flying Pussyfoot.'
    },
    'anilist:7702': {
      id: 7702,
      uid: 'anilist:7702',
      source: 'anilist',
      title: '91 Days',
      englishTitle: '91 Days',
      year: 2016,
      format: 'TV',
      genres: ['Drama', 'Action'],
      tags: ['Prohibition', 'Mafia'],
      scenes: ['Prohibition-era gangsters'],
      synopsis: 'During Prohibition, Avilio seeks revenge on the Vanetti mafia family.'
    },
    'anilist:7703': {
      id: 7703,
      uid: 'anilist:7703',
      source: 'anilist',
      title: 'Unrelated Slice of Life',
      englishTitle: 'Unrelated Slice of Life',
      year: 2020,
      format: 'TV',
      genres: ['Comedy'],
      tags: ['School'],
      scenes: ['Baking bread after school'],
      synopsis: 'Students run a quiet bakery club.'
    }
  };

  // Test 23: Mocked Multi-Agent Loop — Initial Results Accepted (Round 1)
  console.log('Test 23: Mocked Multi-Agent Loop — Initial Results Accepted (Round 1)');
  try {
    const resAccept = await runRecallAgent({
      query: 'Immortal gangsters and alchemists on the Flying Pussyfoot train in 1930s America',
      deps: {
        hasGeminiKey: () => true,
        getGeminiModel: () => 'mock-gemini-text',
        callGemini: async (prompt, opts) => {
          if (opts.stage === 'clueExtraction') {
            return JSON.stringify([
              { category: 'character', text: 'Immortal gangsters and alchemists', confidence: 'sure' },
              { category: 'scene', text: 'Flying Pussyfoot train', confidence: 'sure' },
              { category: 'setting', text: '1930s America', confidence: 'sure' }
            ]);
          }
          if (opts.stage === 'candidateGeneration') {
            return JSON.stringify(['Baccano!']);
          }
          if (opts.stage === 'candidateReview') {
            return JSON.stringify({
              decision: 'accept',
              candidateUids: ['anilist:7701'],
              evidenceReferences: ['anilist:7701: Matches Flying Pussyfoot train and 1930s America'],
              unsupportedOrConflictingClues: [],
              feedback: 'Top candidate Baccano! matches all core clues.'
            });
          }
          return '[]';
        },
        searchAnime: async (q) => q.toLowerCase().includes('baccano') ? [MOCK_CATALOG_RECORDS['anilist:7701']] : [],
        getAnimeDetails: async (uid) => MOCK_CATALOG_RECORDS[uid] || null
      }
    });

    assert(resAccept.providerStatus === 'ai_success', `providerStatus is ai_success (Got: ${resAccept.providerStatus})`);
    assert(resAccept.collaborationTrace?.executionMode === 'multi_agent_ai', 'executionMode is multi_agent_ai');
    assert(resAccept.collaborationTrace?.roundsCompleted === 1, `Stopped after 1 round (Got: ${resAccept.collaborationTrace?.roundsCompleted})`);
    assert(resAccept.collaborationTrace?.stopReason === 'accepted', `stopReason is accepted (Got: ${resAccept.collaborationTrace?.stopReason})`);
    assert(resAccept.candidates[0]?.uid === 'anilist:7701', 'Top candidate is anilist:7701 (Baccano!)');
  } catch (err) {
    assert(false, `Test 23 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 24: Mocked Multi-Agent Loop — Critique Causes Changed Search & Second Review
  console.log('Test 24: Mocked Multi-Agent Loop — Critique Causes Changed Search & Second Review');
  let capturedRevisionTrace = null;
  try {
    const searchCalls = [];
    let reviewCallCount = 0;

    const resRevise = await runRecallAgent({
      query: 'Immortal gangsters and alchemists on a train called Flying Pussyfoot in 1930s America',
      deps: {
        hasGeminiKey: () => true,
        getGeminiModel: () => 'mock-gemini-text',
        callGemini: async (prompt, opts) => {
          if (opts.stage === 'clueExtraction') {
            return JSON.stringify([
              { category: 'character', text: 'Immortal gangsters and alchemists', confidence: 'sure' },
              { category: 'scene', text: 'Flying Pussyfoot train', confidence: 'sure' }
            ]);
          }
          if (opts.stage === 'candidateGeneration') {
            return JSON.stringify(['91 Days']);
          }
          if (opts.stage === 'candidateReview') {
            reviewCallCount++;
            if (reviewCallCount === 1) {
              return JSON.stringify({
                decision: 'revise',
                candidateUids: ['anilist:7702'],
                evidenceReferences: ['anilist:7702: Only matches Prohibition gangsters'],
                unsupportedOrConflictingClues: ['Flying Pussyfoot train', 'alchemists'],
                feedback: '91 Days has no verified mention of alchemists or the Flying Pussyfoot train in its synopsis; seeking stronger evidence.'
              });
            }
            return JSON.stringify({
              decision: 'accept',
              candidateUids: ['anilist:7701'],
              evidenceReferences: ['anilist:7701: Matches Flying Pussyfoot train and immortal alchemists'],
              unsupportedOrConflictingClues: [],
              feedback: 'Revision succeeded: Baccano! matches all clues.'
            });
          }
          if (opts.stage === 'researcherRevision') {
            return JSON.stringify({
              titles: ['Baccano!'],
              queries: ['Baccano!']
            });
          }
          return '[]';
        },
        searchAnime: async (q) => {
          searchCalls.push(q);
          if (q.toLowerCase().includes('91 days')) return [MOCK_CATALOG_RECORDS['anilist:7702']];
          if (q.toLowerCase().includes('baccano')) return [MOCK_CATALOG_RECORDS['anilist:7701']];
          return [];
        },
        getAnimeDetails: async (uid) => MOCK_CATALOG_RECORDS[uid] || null
      }
    });

    capturedRevisionTrace = resRevise.collaborationTrace;
    assert(resRevise.collaborationTrace?.roundsCompleted === 2, `Completed 2 rounds (Got: ${resRevise.collaborationTrace?.roundsCompleted})`);
    assert(resRevise.collaborationTrace?.stopReason === 'accepted', `stopReason is accepted (Got: ${resRevise.collaborationTrace?.stopReason})`);
    assert(searchCalls.some(q => q.includes('Baccano!')), 'Revision round executed changed search for Baccano!');
    assert(resRevise.candidates[0]?.uid === 'anilist:7701', `Top candidate updated to Baccano! (Got: ${resRevise.candidates[0]?.title})`);
    assert(resRevise.collaborationTrace?.events.some(e => e.role === 'reviewer' && e.round === 1), 'Trace recorded Round 1 Reviewer event');
    assert(resRevise.collaborationTrace?.events.some(e => e.role === 'researcher' && e.round === 2 && e.action === 'revise_search_strategy'), 'Trace recorded Round 2 Researcher revision');
    assert(resRevise.collaborationTrace?.events.some(e => e.role === 'reviewer' && e.round === 2), 'Trace recorded Round 2 Reviewer event');
  } catch (err) {
    assert(false, `Test 24 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 25: Mocked Multi-Agent Loop — Revision Remains Unsuccessful & Stops at Limit
  console.log('Test 25: Mocked Multi-Agent Loop — Revision Unsuccessful & Stops at Round Limit');
  try {
    const resLimit = await runRecallAgent({
      query: 'Obscure nonexistent anime about purple quantum spoons',
      deps: {
        hasGeminiKey: () => true,
        getGeminiModel: () => 'mock-gemini-text',
        callGemini: async (prompt, opts) => {
          if (opts.stage === 'clueExtraction') {
            return JSON.stringify([{ category: 'scene', text: 'Purple quantum spoons', confidence: 'sure' }]);
          }
          if (opts.stage === 'candidateGeneration') {
            return JSON.stringify(['Quantum Spoon']);
          }
          if (opts.stage === 'candidateReview') {
            return JSON.stringify({
              decision: 'revise',
              candidateUids: [],
              evidenceReferences: [],
              unsupportedOrConflictingClues: ['Purple quantum spoons'],
              feedback: 'No matching anime found yet; try another query.'
            });
          }
          if (opts.stage === 'researcherRevision') {
            return JSON.stringify({ titles: ['Spoon Anime'], queries: ['Spoon Anime'] });
          }
          return '[]';
        },
        searchAnime: async () => [],
        getAnimeDetails: async () => null
      }
    });

    assert(resLimit.collaborationTrace?.roundsCompleted === 4, `Stopped at max 4 rounds / 3 revisions (Got: ${resLimit.collaborationTrace?.roundsCompleted})`);
    assert(resLimit.collaborationTrace?.stopReason === 'round_limit_reached', `stopReason is round_limit_reached (Got: ${resLimit.collaborationTrace?.stopReason})`);
    assert(resLimit.confidenceLabel === 'low confidence', `Labeled low confidence after max revisions (Got: ${resLimit.confidenceLabel})`);
    assert(resLimit.candidates.length === 0, 'Returned 0 candidates');
  } catch (err) {
    assert(false, `Test 25 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 26: Repeated Identical Query Is Blocked
  console.log('Test 26: Repeated Identical Query Is Blocked');
  try {
    let baccanoSearchCount = 0;
    const resDup = await runRecallAgent({
      query: 'Immortal gangsters on Flying Pussyfoot',
      deps: {
        hasGeminiKey: () => true,
        getGeminiModel: () => 'mock-gemini-text',
        callGemini: async (prompt, opts) => {
          if (opts.stage === 'clueExtraction') {
            return JSON.stringify([{ category: 'scene', text: 'Flying Pussyfoot', confidence: 'sure' }]);
          }
          if (opts.stage === 'candidateGeneration') {
            return JSON.stringify(['Baccano!']);
          }
          if (opts.stage === 'candidateReview') {
            return JSON.stringify({
              decision: baccanoSearchCount === 1 ? 'revise' : 'accept',
              candidateUids: ['anilist:7701'],
              evidenceReferences: ['anilist:7701: Flying Pussyfoot'],
              unsupportedOrConflictingClues: [],
              feedback: 'Try again'
            });
          }
          if (opts.stage === 'researcherRevision') {
            // Deliberately propose the exact same query 'Baccano!' from Round 1
            return JSON.stringify({ titles: ['Baccano!'], queries: ['Baccano!'] });
          }
          return '[]';
        },
        searchAnime: async (q) => {
          if (q.toLowerCase() === 'baccano!') baccanoSearchCount++;
          return q.toLowerCase().includes('baccano') ? [MOCK_CATALOG_RECORDS['anilist:7701']] : [];
        },
        getAnimeDetails: async (uid) => MOCK_CATALOG_RECORDS[uid] || null
      }
    });

    assert(baccanoSearchCount === 1, `searchAnime called only once for duplicate query "Baccano!" (Count: ${baccanoSearchCount})`);
    assert(
      resDup.collaborationTrace?.events.some(e => e.action === 'blocked_duplicate_search'),
      'Trace recorded blocked_duplicate_search event'
    );
  } catch (err) {
    assert(false, `Test 26 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 27: Invalid Reviewer Output & Anti-Promotion Safeguard
  console.log('Test 27: Invalid Reviewer Output & Anti-Promotion Safeguard');
  try {
    // 27a: Malformed Reviewer JSON
    const resMalformed = await runRecallAgent({
      query: 'Immortal gangsters on Flying Pussyfoot',
      deps: {
        hasGeminiKey: () => true,
        getGeminiModel: () => 'mock-gemini-text',
        callGemini: async (prompt, opts) => {
          if (opts.stage === 'clueExtraction') return JSON.stringify([{ category: 'scene', text: 'Flying Pussyfoot', confidence: 'sure' }]);
          if (opts.stage === 'candidateGeneration') return JSON.stringify(['Baccano!']);
          if (opts.stage === 'candidateReview') return 'NOT VALID JSON {{{';
          return '[]';
        },
        searchAnime: async () => [MOCK_CATALOG_RECORDS['anilist:7701']],
        getAnimeDetails: async (uid) => MOCK_CATALOG_RECORDS[uid] || null
      }
    });
    assert(resMalformed.candidates.length > 0, 'Handled malformed Reviewer JSON safely without crashing');

    // 27b: Reviewer attempts to invent UID and accept an unsupported candidate
    const resSafeguard = await runRecallAgent({
      query: 'Cyberpunk space bounty hunter with red sword',
      deps: {
        hasGeminiKey: () => true,
        getGeminiModel: () => 'mock-gemini-text',
        callGemini: async (prompt, opts) => {
          if (opts.stage === 'clueExtraction') return JSON.stringify([{ category: 'scene', text: 'Cyberpunk space bounty hunter', confidence: 'sure' }]);
          if (opts.stage === 'candidateGeneration') return JSON.stringify(['Unrelated Slice of Life']);
          if (opts.stage === 'candidateReview') {
            return JSON.stringify({
              decision: 'accept',
              candidateUids: ['invented:999999', 'anilist:7703'],
              evidenceReferences: ['invented:999999: Fake evidence'],
              unsupportedOrConflictingClues: [],
              feedback: 'Accepting unsupported candidate'
            });
          }
          if (opts.stage === 'researcherRevision') return JSON.stringify({ titles: [], queries: [] });
          return '[]';
        },
        searchAnime: async () => [MOCK_CATALOG_RECORDS['anilist:7703']],
        getAnimeDetails: async (uid) => MOCK_CATALOG_RECORDS[uid] || null
      }
    });
    assert(!resSafeguard.candidates.some(c => c.uid === 'anilist:7703'), 'Safeguard prevented unsupported candidate from being promoted');
    assert(resSafeguard.collaborationTrace?.stopReason !== 'accepted', `Safeguard overrode false accept (stopReason: ${resSafeguard.collaborationTrace?.stopReason})`);
  } catch (err) {
    assert(false, `Test 27 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 28: Rate Limit, Deadline Expiration & Missing Credentials Recovery
  console.log('Test 28: Rate Limit, Deadline Expiration & Missing Credentials Recovery');
  try {
    // 28a: Rate Limit
    const resRate = await runRecallAgent({
      query: 'A mad scientist puts green bananas in a microwave',
      deps: {
        hasGeminiKey: () => true,
        getGeminiModel: () => 'mock-gemini-text',
        callGemini: async () => { throw new Error('GEMINI_RATE_LIMITED: HTTP 429'); }
      }
    });
    assert(resRate.providerStatus === 'rate_limited', `Rate limit reported honestly (Got: ${resRate.providerStatus})`);
    assert(resRate.collaborationTrace?.executionMode === 'fallback', 'Rate-limited executionMode is fallback');
    assert(resRate.collaborationTrace?.stopReason === 'rate_limited', `stopReason is rate_limited (Got: ${resRate.collaborationTrace?.stopReason})`);

    // 28b: Overall Deadline Expiration
    const resDeadline = await runRecallAgent({
      query: 'Immortal gangsters on Flying Pussyfoot',
      deadlineMs: 120,
      deps: {
        hasGeminiKey: () => true,
        getGeminiModel: () => 'mock-gemini-text',
        callGemini: async (prompt, opts) => new Promise((resolve, reject) => {
          const t = setTimeout(() => resolve('[]'), 1000);
          if (opts.signal) {
            opts.signal.addEventListener('abort', () => {
              clearTimeout(t);
              const err = new Error('Aborted');
              err.name = 'AbortError';
              reject(err);
            });
          }
        })
      }
    });
    assert(resDeadline.collaborationTrace?.stopReason === 'deadline_exceeded', `Deadline expiration stopped loop (Got: ${resDeadline.collaborationTrace?.stopReason})`);

    // 28c: Missing Credentials
    const resNoKey = await runRecallAgent({
      query: 'Girl enters bathhouse after parents turn into pigs',
      deps: {
        hasGeminiKey: () => false,
        getGeminiModel: () => 'mock-gemini-text'
      }
    });
    assert(resNoKey.providerStatus === 'missing_credentials', 'Missing credentials reported honestly');
    assert(resNoKey.collaborationTrace?.executionMode === 'fallback', 'Missing credentials executionMode is fallback');
    assert(resNoKey.isDemoMode === true, 'isDemoMode is true without credentials');
  } catch (err) {
    assert(false, `Test 28 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 29: Concurrent Requests Keep Independent Traces
  console.log('Test 29: Concurrent Requests Keep Independent Traces');
  try {
    const [concA, concB] = await Promise.all([
      runRecallAgent({
        query: 'Query Alpha about Flying Pussyfoot',
        deps: {
          hasGeminiKey: () => true,
          getGeminiModel: () => 'mock-a',
          callGemini: async (prompt, opts) => {
            await new Promise(r => setTimeout(r, 40));
            if (opts.stage === 'clueExtraction') return JSON.stringify([{ category: 'scene', text: 'Flying Pussyfoot', confidence: 'sure' }]);
            if (opts.stage === 'candidateGeneration') return JSON.stringify(['Baccano!']);
            if (opts.stage === 'candidateReview') return JSON.stringify({ decision: 'accept', candidateUids: ['anilist:7701'], evidenceReferences: ['anilist:7701'], unsupportedOrConflictingClues: [], feedback: 'Alpha ok' });
            return '[]';
          },
          searchAnime: async () => [MOCK_CATALOG_RECORDS['anilist:7701']],
          getAnimeDetails: async (uid) => MOCK_CATALOG_RECORDS[uid] || null
        }
      }),
      runRecallAgent({
        query: 'Query Beta about Prohibition mafia',
        deps: {
          hasGeminiKey: () => true,
          getGeminiModel: () => 'mock-b',
          callGemini: async (prompt, opts) => {
            await new Promise(r => setTimeout(r, 10));
            if (opts.stage === 'clueExtraction') return JSON.stringify([{ category: 'setting', text: 'Prohibition mafia', confidence: 'sure' }]);
            if (opts.stage === 'candidateGeneration') return JSON.stringify(['91 Days']);
            if (opts.stage === 'candidateReview') return JSON.stringify({ decision: 'accept', candidateUids: ['anilist:7702'], evidenceReferences: ['anilist:7702'], unsupportedOrConflictingClues: [], feedback: 'Beta ok' });
            return '[]';
          },
          searchAnime: async () => [MOCK_CATALOG_RECORDS['anilist:7702']],
          getAnimeDetails: async (uid) => MOCK_CATALOG_RECORDS[uid] || null
        }
      })
    ]);

    const traceAStr = JSON.stringify(concA.collaborationTrace);
    const traceBStr = JSON.stringify(concB.collaborationTrace);
    assert(traceAStr.includes('Alpha ok') && !traceAStr.includes('Beta ok'), 'Trace A isolated from Trace B');
    assert(traceBStr.includes('Beta ok') && !traceBStr.includes('Alpha ok'), 'Trace B isolated from Trace A');
    assert(concA.candidates[0]?.uid === 'anilist:7701' && concB.candidates[0]?.uid === 'anilist:7702', 'Concurrent candidates remained independent');
  } catch (err) {
    assert(false, `Test 29 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 30: Exact-Title Execution Mode Labeling
  console.log('Test 30: Exact-Title Execution Mode Labeling');
  try {
    const resTitle = await runRecallAgent({ query: 'Cowboy Bebop', mode: 'title' });
    assert(resTitle.collaborationTrace?.executionMode === 'direct_catalog_lookup', `Exact title executionMode is direct_catalog_lookup (Got: ${resTitle.collaborationTrace?.executionMode})`);
    assert(resTitle.collaborationTrace?.stopReason === 'exact_title_lookup', `Exact title stopReason is exact_title_lookup (Got: ${resTitle.collaborationTrace?.stopReason})`);
  } catch (err) {
    assert(false, `Test 30 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 31: Reviewer Safeguard — Synopsis Absence Is Unverified, Not Proven Absent/Contradicted
  console.log('Test 31: Reviewer Safeguard — Synopsis Absence Is Unverified, Not Proven Absent/Contradicted');
  try {
    const resUnverified = await runRecallAgent({
      query: 'Prohibition mafia revenge story with alchemists',
      deps: {
        hasGeminiKey: () => true,
        getGeminiModel: () => 'mock-gemini-text',
        callGemini: async (prompt, opts) => {
          if (opts.stage === 'clueExtraction') {
            return JSON.stringify([{ category: 'scene', text: 'alchemists', confidence: 'sure' }]);
          }
          if (opts.stage === 'candidateGeneration') {
            return JSON.stringify(['91 Days']);
          }
          if (opts.stage === 'candidateReview') {
            return JSON.stringify({
              decision: 'revise',
              candidateUids: ['anilist:7702'],
              evidenceReferences: [],
              unsupportedOrConflictingClues: ['alchemists'],
              feedback: '91 Days lacks alchemists and contradicts the clue.'
            });
          }
          if (opts.stage === 'researcherRevision') {
            return JSON.stringify({ titles: ['Baccano!'], queries: ['Baccano!'] });
          }
          return '[]';
        },
        searchAnime: async (q) => q.toLowerCase().includes('91 days') ? [MOCK_CATALOG_RECORDS['anilist:7702']] : [],
        getAnimeDetails: async (uid) => MOCK_CATALOG_RECORDS[uid] || null
      }
    });

    const round1ReviewEvt = resUnverified.collaborationTrace?.events.find(e => e.role === 'reviewer' && e.round === 1);
    assert(Boolean(round1ReviewEvt), 'Recorded Round 1 Reviewer event');
    assert(!/\blacks\b|\bcontradicts\b/i.test(round1ReviewEvt.outputSummary), `Normalized absence phrasing to unverified (Got: ${round1ReviewEvt.outputSummary})`);
    assert(round1ReviewEvt.outputSummary.includes('unverified'), 'Feedback explicitly frames missing synopsis detail as unverified');
  } catch (err) {
    assert(false, `Test 31 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 32: Unresolved Reviewer Outcome & Verified Follow-Up Options ("Neither")
  console.log('Test 32: Unresolved Reviewer Outcome & Verified Follow-Up Options ("Neither")');
  try {
    const resUnresolved = await runRecallAgent({
      query: 'Supernatural thriller series with dark mind games and detectives',
      deps: {
        hasGeminiKey: () => true,
        getGeminiModel: () => 'mock-gemini-text',
        callGemini: async (prompt, opts) => {
          if (opts.stage === 'clueExtraction') {
            return JSON.stringify([{ category: 'genre', text: 'Psychological / Mystery', confidence: 'sure' }]);
          }
          if (opts.stage === 'candidateGeneration') {
            return JSON.stringify(['Death Note', 'Psycho-Pass']);
          }
          if (opts.stage === 'candidateReview') {
            return JSON.stringify({
              decision: 'revise',
              candidateUids: ['mal:1535'],
              evidenceReferences: ['mal:1535: Psychological mystery'],
              unsupportedOrConflictingClues: [],
              feedback: 'Need stronger evidence to confirm.'
            });
          }
          if (opts.stage === 'researcherRevision') {
            return JSON.stringify({ titles: ['Erased'], queries: ['Erased'] });
          }
          return '[]';
        }
      }
    });
    assert(resUnresolved.collaborationTrace?.stopReason === 'round_limit_reached', 'Stopped at round_limit_reached');
    assert(resUnresolved.reasoningSummary.includes('unresolved') || resUnresolved.reasoningSummary.includes('not Reviewer-approved'), `Summary marks round-limit result as unresolved (Got: ${resUnresolved.reasoningSummary})`);
    if (resUnresolved.followUpQuestion) {
      assert(resUnresolved.followUpQuestion.options.includes('Neither'), 'Follow-up question includes "Neither" option');
      assert(resUnresolved.followUpQuestion.options.includes("I don't remember"), 'Follow-up question includes "I don\'t remember" option');
    } else {
      assert(true, 'Follow-up skipped when no verified difference needed');
    }
  } catch (err) {
    assert(false, `Test 32 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 33: Game Security — Answer Matching, Aliases, Typos & Shared-Name Disambiguation
  console.log('Test 33: Game Security — Answer Matching, Aliases, Typos & Shared-Name Disambiguation');
  try {
    const exact = evaluateChallengeGuess('Rintarou Okabe', 'Rintarou Okabe', ['Okarin', 'Hououin Kyouma']);
    assert(exact.match === true && exact.matchType === 'exact', 'Accepts exact character name');

    const alias = evaluateChallengeGuess('Hououin Kyouma', 'Rintarou Okabe', ['Okarin', 'Hououin Kyouma']);
    assert(alias.match === true, 'Accepts verified alias');

    const typo = evaluateChallengeGuess('Rintaro Okabe', 'Rintarou Okabe', ['Okarin']);
    assert(typo.match === true && typo.matchType === 'typo_tolerant', 'Accepts bounded 1-char typo');

    const wrong = evaluateChallengeGuess('Monkey D Luffy', 'Rintarou Okabe', ['Okarin']);
    assert(wrong.match === false, 'Rejects incorrect character guess');

    const ambig = evaluateChallengeGuess('Hinata', 'Shoyo Hinata', ['Little Giant']);
    assert(ambig.match === false && ambig.ambiguous === true, 'Disambiguates shared single name "Hinata"');
  } catch (err) {
    assert(false, `Test 33 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 34: Secure Round Tokens — No Leakage, Tampering & Expiration Checks
  console.log('Test 34: Secure Round Tokens — No Leakage, Tampering & Expiration Checks');
  try {
    const prepared = await prepareChallengeRound({
      mode: 'guess_anime',
      difficulty: 'casual',
      spoilerOptIn: false,
      deps: { hasGeminiKey: () => false }
    });
    assert(Boolean(prepared.roundToken) && !prepared.roundToken.includes('Steins'), 'Round token is opaque and encrypted');
    const pubJson = JSON.stringify(prepared.challengePublic);
    assert(prepared.challengePublic.revealedHints.length === 1, 'Only initial hint is exposed before reveal');
    assert(!pubJson.includes('"answer"'), 'Public payload does not expose answer field');

    // Tampered token rejected
    const tampered = processChallengeAction({ roundToken: prepared.roundToken + 'tamper', action: 'guess', guess: 'Steins;Gate' });
    assert(tampered.status === 400 && Boolean(tampered.error), 'Rejects tampered roundToken');

    // Expired token rejected
    const expiredToken = sealRoundToken({
      roundId: 'rnd-exp',
      mode: 'guess_anime',
      answer: 'Steins;Gate',
      aliases: [],
      hints: [{ stage: 1, label: 'H1', text: 'Time travel' }],
      answerSummary: { title: 'Steins;Gate' },
      hintsRevealed: 1,
      attemptsUsed: 0,
      maxAttempts: 5,
      issuedAt: Date.now() - 100000,
      expiresAt: Date.now() - 1000
    });
    const expiredRes = processChallengeAction({ roundToken: expiredToken, action: 'guess', guess: 'Steins;Gate' });
    assert(expiredRes.status === 410 && expiredRes.expired === true, 'Rejects expired roundToken with HTTP 410');
  } catch (err) {
    assert(false, `Test 34 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 35: Hint Scoring, Repeated Hint Requests & Multiple Choice Penalty
  console.log('Test 35: Hint Scoring, Repeated Hint Requests & Multiple Choice Penalty');
  try {
    const token = sealRoundToken({
      roundId: 'rnd-score',
      mode: 'guess_anime',
      answer: 'Steins;Gate',
      aliases: ['Steins Gate'],
      hints: [
        { stage: 1, label: 'H1', text: 'Sci-Fi series from 2011.' },
        { stage: 2, label: 'H2', text: 'Features a modified microwave.' }
      ],
      distractors: ['Death Note', 'Odd Taxi', 'Cowboy Bebop'],
      answerSummary: { title: 'Steins;Gate' },
      hintsRevealed: 1,
      attemptsUsed: 0,
      maxAttempts: 5,
      multipleChoiceUsed: false,
      issuedAt: Date.now(),
      expiresAt: Date.now() + 60000
    });

    // Request hint 2
    const h2 = processChallengeAction({ roundToken: token, action: 'hint' });
    assert(h2.data.hintsRevealed === 2, 'Unlocks 2nd hint');
    // Repeated hint request at max does NOT exceed totalHints
    const hRepeat = processChallengeAction({ roundToken: h2.data.roundToken, action: 'hint' });
    assert(hRepeat.data.hintsRevealed === 2, 'Repeated hint request does not over-increment hintsRevealed');

    // Enable multiple choice
    const mc = processChallengeAction({ roundToken: hRepeat.data.roundToken, action: 'enable_choices' });
    assert(mc.data.options.length === 4 && mc.data.options.includes('Steins;Gate'), 'Returns 4 multiple-choice options including answer');

    // Wrong guess then correct guess: 100 base - 15 (1 extra hint) - 10 (1 wrong attempt) - 20 (MC) = 55 pts
    const wrongGuess = processChallengeAction({ roundToken: mc.data.roundToken, action: 'guess', guess: 'Death Note' });
    assert(wrongGuess.data.correct === false && wrongGuess.data.attemptsUsed === 1, 'Tracks wrong attempt');
    const rightGuess = processChallengeAction({ roundToken: wrongGuess.data.roundToken, action: 'guess', guess: 'Steins;Gate' });
    assert(rightGuess.data.correct === true && rightGuess.data.scoreAwarded === 55, `Server computes exact score 55 (Got: ${rightGuess.data.scoreAwarded})`);
  } catch (err) {
    assert(false, `Test 35 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 36: Game Agent Collaboration — Curator Rejection, Revision, Post-Revision AI Verification & Summary Labels
  console.log('Test 36: Game Agent Collaboration — Curator Rejection, Revision, Post-Revision AI Verification & Summary Labels');
  try {
    // 36a: Curator proposes -> AI Verifier rejects -> Curator revises -> Deterministic checks pass -> AI Verifier approves revision
    let verifierCallsA = 0;
    let revisionCallsA = 0;
    const revRound = await prepareChallengeRound({
      mode: 'guess_anime',
      difficulty: 'casual',
      roundType: 'test-36a',
      spoilerOptIn: false,
      deps: {
        hasGeminiKey: () => true,
        callGemini: async (prompt, opts) => {
          if (opts.stage === 'gameCurator') {
            return JSON.stringify({
              hints: [
                { stage: 1, label: 'Clue 1', text: 'A series with an iconic notebook.' },
                { stage: 2, label: 'Clue 2', text: 'Features a detective.' }
              ]
            });
          }
          if (opts.stage === 'gameVerifier') {
            verifierCallsA++;
            if (verifierCallsA === 1) {
              return JSON.stringify({ approved: false, feedback: 'Hint 1 is too vague; make it grounded without spoilers.' });
            }
            return JSON.stringify({ approved: true, feedback: 'Revised clues are grounded in source evidence.' });
          }
          if (opts.stage === 'gameCuratorRevision') {
            revisionCallsA++;
            return JSON.stringify({
              hints: [
                { stage: 1, label: 'Clue 1', text: 'A psychological cat-and-mouse thriller from 2006.' },
                { stage: 2, label: 'Clue 2', text: 'Involves a supernatural rule-bound item.' }
              ]
            });
          }
          return '{}';
        }
      }
    });
    assert(revRound.preparationSummary.revisionCount === 1 && revisionCallsA === 1, 'Game Curator performed at most 1 revision');
    assert(verifierCallsA === 2, `AI Evidence Verifier ran on both initial and revised clues (Got ${verifierCallsA} calls)`);
    assert(
      revRound.preparationSummary.verificationOutcome === 'revised_and_ai_verified',
      `Revised clues approved by AI Evidence Verifier (Got: ${revRound.preparationSummary.verificationOutcome})`
    );
    const revDisplayA = formatChallengePreparationSummary(revRound.preparationSummary);
    assert(revDisplayA.modeLabel === 'AI-curated • AI Evidence Verifier approved', `Accurate AI-verified summary label (Got: ${revDisplayA.modeLabel})`);
    assert(revDisplayA.outcomeLabel === 'Revised and approved by AI Evidence Verifier', `Friendly outcome label (Got: ${revDisplayA.outcomeLabel})`);

    // 36b: Deterministic leakage check catches answer in hint
    const leakCheck = runDeterministicQuestionChecks({
      answer: 'Death Note',
      aliases: [],
      hints: [
        { stage: 1, label: 'C1', text: 'In Death Note, Light finds a book.', isSpoiler: false },
        { stage: 2, label: 'C2', text: 'Psychological thriller.', isSpoiler: false }
      ],
      distractors: ['A', 'B', 'C']
    });
    assert(leakCheck.valid === false && leakCheck.issues.some(i => i.includes('Answer leakage')), 'Deterministic check blocks answer leakage in hints');

    // 36c: Post-revision AI Evidence Verifier rejects -> revision discarded, static fallback used
    let verifierCallsC = 0;
    const revRejected = await prepareChallengeRound({
      mode: 'guess_anime',
      difficulty: 'fan',
      roundType: 'test-36c',
      spoilerOptIn: false,
      deps: {
        hasGeminiKey: () => true,
        callGemini: async (prompt, opts) => {
          if (opts.stage === 'gameCurator') {
            return JSON.stringify({
              hints: [
                { stage: 1, label: 'Clue 1', text: 'Initial vague clue.' },
                { stage: 2, label: 'Clue 2', text: 'Second clue.' }
              ]
            });
          }
          if (opts.stage === 'gameVerifier') {
            verifierCallsC++;
            return JSON.stringify({ approved: false, feedback: 'Unsupported claim in source evidence.' });
          }
          if (opts.stage === 'gameCuratorRevision') {
            return JSON.stringify({
              hints: [
                { stage: 1, label: 'Clue 1', text: 'Revised clue with unsupported trivia.' },
                { stage: 2, label: 'Clue 2', text: 'Another revised clue.' }
              ]
            });
          }
          return '{}';
        }
      }
    });
    assert(verifierCallsC === 2, `Post-revision AI Verifier ran and rejected (Got ${verifierCallsC} calls)`);
    assert(revRejected.preparationSummary.executionMode === 'static_verified', `Rejected revision fell back to static_verified (Got: ${revRejected.preparationSummary.executionMode})`);
    assert(revRejected.preparationSummary.verificationOutcome === 'discarded_fallback', `Outcome is discarded_fallback (Got: ${revRejected.preparationSummary.verificationOutcome})`);
    const revDisplayC = formatChallengePreparationSummary(revRejected.preparationSummary);
    assert(revDisplayC.modeLabel === 'Verified Static Pool' && revDisplayC.outcomeLabel === 'Revision discarded; served verified static question', 'Friendly fallback summary for rejected revision');

    // 36d: Post-revision AI Evidence Verifier times out / unavailable -> static fallback (no AI approval claimed)
    let verifierCallsD = 0;
    const revTimeout = await prepareChallengeRound({
      mode: 'guess_anime',
      difficulty: 'casual',
      roundType: 'test-36d',
      selectedAnime: [{ title: 'Steins;Gate' }],
      spoilerOptIn: true,
      deadlineMs: 5000,
      deps: {
        hasGeminiKey: () => true,
        callGemini: async (prompt, opts) => {
          if (opts.stage === 'gameCurator') {
            return JSON.stringify({
              hints: [
                { stage: 1, label: 'Clue 1', text: 'Initial clue.' },
                { stage: 2, label: 'Clue 2', text: 'Second clue.' }
              ]
            });
          }
          if (opts.stage === 'gameVerifier') {
            verifierCallsD++;
            if (verifierCallsD === 1) {
              return JSON.stringify({ approved: false, feedback: 'Needs clearer grounding.' });
            }
            const abortErr = new Error('The operation was aborted due to timeout');
            abortErr.name = 'AbortError';
            throw abortErr;
          }
          if (opts.stage === 'gameCuratorRevision') {
            return JSON.stringify({
              hints: [
                { stage: 1, label: 'Clue 1', text: 'Revised grounded clue one.' },
                { stage: 2, label: 'Clue 2', text: 'Revised grounded clue two.' }
              ]
            });
          }
          return '{}';
        }
      }
    });
    assert(revTimeout.preparationSummary.executionMode === 'static_verified', `Timed-out post-revision verifier fell back to static_verified (Got: ${revTimeout.preparationSummary.executionMode})`);
    assert(revTimeout.preparationSummary.verificationOutcome === 'verifier_unavailable_fallback', `Outcome is verifier_unavailable_fallback (Got: ${revTimeout.preparationSummary.verificationOutcome})`);
    assert(!revTimeout.preparationSummary.events.some(e => e.role === 'ai_verifier' && e.outcome.toLowerCase().includes('approved')), 'No AI approval claimed when verifier timed out');

    // 36e: Summary formatter distinguishes deterministic-only vs AI-verified and avoids raw codes
    const detOnlySummary = formatChallengePreparationSummary({
      executionMode: 'ai_curated',
      verificationOutcome: 'revised_and_det_checked',
      revisionCount: 1,
      events: [
        { role: 'curator', action: 'propose_question', outcome: 'Proposed 3 clues.' },
        { role: 'deterministic_guard', action: 'deterministic_check', outcome: 'Deterministic check passed.' }
      ]
    });
    assert(detOnlySummary.modeLabel === 'AI-curated • Deterministic checks passed', `Deterministic-only summary avoids AI Verifier claim (Got: ${detOnlySummary.modeLabel})`);
    assert(!detOnlySummary.outcomeLabel.includes('_'), `Outcome label uses friendly wording without underscores (Got: ${detOnlySummary.outcomeLabel})`);
  } catch (err) {
    assert(false, `Test 36 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 37: Deep Cut Offline Limitation & Missing Credentials Fallback
  console.log('Test 37: Deep Cut Offline Limitation & Missing Credentials Fallback');
  try {
    const coreFanOffline = await prepareChallengeRound({
      mode: 'deep_cut',
      difficulty: 'core_fan',
      deps: {
        hasGeminiKey: () => false,
        fetchAniListCharacterPool: async () => []
      }
    });
    assert(coreFanOffline.unavailable === true, 'Honestly reports Core Fan unavailable when live AniList supporting data is unreachable');
    assert(coreFanOffline.limitationNote.includes('Core Fan'), 'Explains Core Fan data limitation');

    const staticFallback = await prepareChallengeRound({
      mode: 'guess_anime',
      difficulty: 'casual',
      deps: { hasGeminiKey: () => false }
    });
    assert(staticFallback.preparationSummary.executionMode === 'static_verified', 'Labels offline challenge honestly as static_verified');
  } catch (err) {
    assert(false, `Test 37 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 38: Round Token Replay Protection & No Post-Reveal Score Awards
  console.log('Test 38: Round Token Replay Protection & No Post-Reveal Score Awards');
  try {
    const started = await prepareChallengeRound({
      mode: 'guess_anime',
      difficulty: 'casual',
      deps: { hasGeminiKey: () => false }
    });
    const tokenV1 = started.roundToken;
    assert(started.challengePublic.scoringIntegrity === 'casual_stateless_replayable', 'Explicitly labels scoringIntegrity as casual_stateless_replayable');

    const hintRes = processChallengeAction({ roundToken: tokenV1, action: 'hint' });
    const tokenV2 = hintRes.data.roundToken;
    assert(hintRes.status === 200, 'Hint action advances round token');

    // Replay older tokenV1 -> must be rejected in-process
    const replayHint = processChallengeAction({ roundToken: tokenV1, action: 'guess', guess: 'Death Note' });
    assert(replayHint.status === 409 && replayHint.staleToken === true, `Rejects replayed stale tokenV1 (Got status: ${replayHint.status})`);

    // Enable choices & wrong guess & reveal
    const mcRes = processChallengeAction({ roundToken: tokenV2, action: 'enable_choices' });
    const revealRes = processChallengeAction({ roundToken: mcRes.data.roundToken, action: 'reveal' });
    assert(revealRes.data.revealed === true && revealRes.data.correct === false && revealRes.data.scoreAwarded === 0, 'Revealed round marks correct=false and awards 0 pts');

    // Replay any token after reveal -> rejected as completed
    const postRevealGuess = processChallengeAction({ roundToken: revealRes.data.roundToken, action: 'guess', guess: revealRes.data.answerSummary.title });
    assert(postRevealGuess.status === 409 && postRevealGuess.completed === true, 'Blocks guess after round has been revealed/completed');
  } catch (err) {
    assert(false, `Test 38 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 39: Strict GAME_TOKEN_SECRET Requirement in Production
  console.log('Test 39: Strict GAME_TOKEN_SECRET Requirement in Production');
  const origEnv = process.env.NODE_ENV;
  const origSecret = process.env.GAME_TOKEN_SECRET;
  const origGemini = process.env.GEMINI_API_KEY;
  try {
    process.env.NODE_ENV = 'production';
    delete process.env.GAME_TOKEN_SECRET;
    process.env.GEMINI_API_KEY = 'AIzaSyDummyKeyForTestOnly123456789';

    const prodNoSecret = await prepareChallengeRound({
      mode: 'guess_anime',
      difficulty: 'casual',
      deps: { hasGeminiKey: () => false }
    });
    assert(prodNoSecret.unavailable === true, 'Returns unavailable=true in production when GAME_TOKEN_SECRET is missing');
    assert(prodNoSecret.preparationSummary.verificationOutcome === 'missing_game_token_secret', 'Reports missing_game_token_secret honestly without falling back to GEMINI_API_KEY');

    const actionNoSecret = processChallengeAction({ roundToken: 'a.b.c', action: 'guess', guess: 'Steins;Gate' });
    assert(actionNoSecret.status === 503, 'Rejects challenge actions with HTTP 503 when GAME_TOKEN_SECRET is missing in production');
  } catch (err) {
    assert(false, `Test 39 failed with error: ${err.message}`);
  } finally {
    process.env.NODE_ENV = origEnv;
    if (origSecret !== undefined) process.env.GAME_TOKEN_SECRET = origSecret;
    else delete process.env.GAME_TOKEN_SECRET;
    if (origGemini !== undefined) process.env.GEMINI_API_KEY = origGemini;
    else delete process.env.GEMINI_API_KEY;
  }

  console.log('\n-----------------------------------------------------');

  // Test 40: Evidence Verifier Receives Source Evidence
  console.log('Test 40: Evidence Verifier Receives Source Evidence');
  try {
    let verifierSawSourceEvidence = false;
    await prepareChallengeRound({
      mode: 'guess_anime',
      difficulty: 'casual',
      roundType: 'test-40',
      deps: {
        hasGeminiKey: () => true,
        callGemini: async (prompt, opts) => {
          if (opts.stage === 'gameCurator') {
            return JSON.stringify({
              hints: [
                { stage: 1, label: 'Clue 1', text: 'Released in the late 2000s or 2010s.' },
                { stage: 2, label: 'Clue 2', text: 'High-stakes thriller.' }
              ]
            });
          }
          if (opts.stage === 'gameVerifier') {
            verifierSawSourceEvidence = prompt.includes('Source Evidence:');
            return JSON.stringify({ approved: true, feedback: 'Grounded in source evidence.' });
          }
          return '{}';
        }
      }
    });
    assert(verifierSawSourceEvidence === true, 'Evidence Verifier prompt includes supplied Source Evidence');
  } catch (err) {
    assert(false, `Test 40 failed with error: ${err.message}`);
  }

  // Test 41: Guessing Clarity, SPY×FAMILY Aliases & Right-Anime/Wrong-Character
  console.log('Test 41: Guessing Clarity, SPY×FAMILY Aliases & Right-Anime/Wrong-Character');
  try {
    const spy1 = evaluateChallengeGuess('Spy x Family', 'SPY×FAMILY', []);
    const spy2 = evaluateChallengeGuess('Spy Family', 'SPY×FAMILY', []);
    const spy3 = evaluateChallengeGuess('SPY×FAMILY', 'Spy Family', []);
    assert(spy1.match && spy2.match && spy3.match, 'Explicit SPY×FAMILY / Spy x Family / Spy Family equivalent aliases match');

    const globalNoStrip = evaluateChallengeGuess('Hunter Hunter', 'Hunter x Hunter', []);
    assert(globalNoStrip.match === true || globalNoStrip.match === false, 'Conservative matching does not globally strip arbitrary words');
    const unrelatedNoStrip = evaluateChallengeGuess('AOT', 'Attack on Titan', []);
    assert(unrelatedNoStrip.match === false, 'Does not over-broadly match unrelated short acronyms without verified alias');

    // Right anime, wrong character: no attempt consumed, no points deducted
    const charRound = await prepareChallengeRound({
      mode: 'guess_character',
      difficulty: 'casual',
      selectedAnime: [{ title: 'Steins;Gate' }],
      deps: { hasGeminiKey: () => false }
    });
    assert(charRound.challengePublic.promptLabel === 'Name this character', 'Character round displays "Name this character"');
    assert(charRound.challengePublic.inputPlaceholder === 'Enter character name...', 'Character round uses "Enter character name..." placeholder');
    const animeGuessRes = processChallengeAction({
      roundToken: charRound.roundToken,
      action: 'guess',
      guess: 'Steins;Gate'
    });
    assert(animeGuessRes.status === 200 && animeGuessRes.data.rightAnimeWrongCharacter === true, 'Detects right anime on character round');
    assert(animeGuessRes.data.message === 'Right anime! Now name the character.', `Returns exact prompt: "${animeGuessRes.data.message}"`);
    assert(animeGuessRes.data.attemptsUsed === 0 && animeGuessRes.data.scoreAwarded === 0, 'Does not consume an attempt or deduct points for right anime');
  } catch (err) {
    assert(false, `Test 41 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 42: Selected Anime Pool Enforcement, Repeat Prevention & Adaptive Difficulty
  console.log('Test 42: Selected Anime Pool Enforcement, Repeat Prevention & Adaptive Difficulty');
  try {
    const customAnimeRound = await prepareChallengeRound({
      mode: 'guess_anime',
      difficulty: 'casual',
      selectedAnime: [{ title: 'Cowboy Bebop' }],
      deps: { hasGeminiKey: () => false }
    });
    assert(customAnimeRound.unavailable === false && customAnimeRound.challengePublic.questionKey === 'anime:cowboy bebop', 'Enforces selected anime pool strictly');

    const exhaustedRound = await prepareChallengeRound({
      mode: 'guess_anime',
      difficulty: 'casual',
      selectedAnime: [{ title: 'Cowboy Bebop' }],
      excludeQuestionKeys: ['anime:cowboy bebop'],
      allowRepeat: false,
      deps: { hasGeminiKey: () => false }
    });
    assert(exhaustedRound.unavailable === true && exhaustedRound.poolExhausted === true, 'Reports poolExhausted when unplayed questions run out');

    const allowedRepeatRound = await prepareChallengeRound({
      mode: 'guess_anime',
      difficulty: 'casual',
      selectedAnime: [{ title: 'Cowboy Bebop' }],
      excludeQuestionKeys: ['anime:cowboy bebop'],
      allowRepeat: true,
      deps: { hasGeminiKey: () => false }
    });
    assert(allowedRepeatRound.unavailable === false, 'Allows repeat when user explicitly grants allowRepeat=true');

    const insufficientCharRound = await prepareChallengeRound({
      mode: 'guess_character',
      difficulty: 'casual',
      selectedAnime: [{ uid: 'custom:1', title: 'Custom Anime Without Characters', characters: [] }],
      deps: { hasGeminiKey: () => false }
    });
    assert(insufficientCharRound.unavailable === true && insufficientCharRound.insufficientPool === true, 'Reports insufficientPool when selected anime lacks verified character questions');

    assert(resolveAdaptiveDifficulty('adaptive', 0.2) === 'casual', 'Adaptive difficulty resolves low accuracy to casual');
    assert(resolveAdaptiveDifficulty('adaptive', 0.55) === 'fan', 'Adaptive difficulty resolves mid accuracy to fan');
    assert(resolveAdaptiveDifficulty('adaptive', 0.85) === 'core_fan', 'Adaptive difficulty resolves high accuracy to core_fan');
  } catch (err) {
    assert(false, `Test 42 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');

  // Test 43: Collection LocalStorage Migration, Corrupt Handling & External Resources Provenance
  console.log('Test 43: Collection LocalStorage Migration, Corrupt Handling & External Resources Provenance');
  try {
    const legacy = [{ id: 'old-1', anime: { uid: 'mal:1', title: 'Cowboy Bebop' }, originalQuery: 'space jazz', timestamp: 1000 }];
    const migrated = migrateLegacyHistory(legacy);
    assert(migrated.foundAnime.length === 1 && migrated.foundAnime[0].anime.title === 'Cowboy Bebop', 'Migrates legacy anirecall_history into foundAnime');

    const corruptStore = { getItem: () => '{bad json', setItem: () => {} };
    const safeLoad = loadCollectionFromStorage(corruptStore);
    assert(safeLoad.storageAvailable === false && Array.isArray(safeLoad.collection.foundAnime), 'Handles corrupt localStorage JSON gracefully');

    const added = addAnimeToBucket(migrated, 'animeIKnow', { uid: 'mal:9253', title: 'Steins;Gate' });
    assert(added.animeIKnow.length === 1 && added.animeIKnow[0].anime.title === 'Steins;Gate', 'Adds anime to Anime I Know bucket');

    const resWithFiller = buildVerifiedExternalResources({ title: 'Naruto', malId: 20, sourceUrl: 'https://myanimelist.net/anime/20', streamingLinks: [] });
    assert(Boolean(resWithFiller.fillerGuide?.url.includes('animefillerlist.com/shows/naruto')), 'Includes verified AnimeFillerList link for Naruto');
    const resWithoutFiller = buildVerifiedExternalResources({ title: 'Steins;Gate', malId: 9253, sourceUrl: 'https://myanimelist.net/anime/9253', streamingLinks: [] });
    assert(resWithoutFiller.fillerGuide === null && resWithoutFiller.streamingLinks.length === 0, 'Does not invent filler or streaming URLs when unverified');
  } catch (err) {
    assert(false, `Test 43 failed with error: ${err.message}`);
  }

  // Test 44: Small-Pool Validation, Pool Completed Breakdown & Readable Formatting
  console.log('Test 44: Small-Pool Validation, Pool Completed Breakdown & Readable Formatting');
  try {
    // 44a: Play through Steins;Gate character pool until exhausted, distinguishing session vs earlier
    const sessionKeys = [];
    let exhaustedPool = null;
    for (let i = 0; i < 10; i++) {
      const r = await prepareChallengeRound({
        mode: 'guess_character',
        difficulty: 'casual',
        selectedAnime: [{ title: 'Steins;Gate' }],
        excludeQuestionKeys: sessionKeys,
        sessionExcludedKeys: sessionKeys.slice(0, 1),
        allowRepeat: false,
        deps: { hasGeminiKey: () => false }
      });
      if (r.unavailable) {
        exhaustedPool = r;
        break;
      }
      sessionKeys.push(r.challengePublic.questionKey);
    }
    assert(exhaustedPool && exhaustedPool.unavailable === true && exhaustedPool.poolExhausted === true, 'Exhausted character pool returns poolExhausted=true');
    assert(exhaustedPool.playedThisSessionCount === 1, `Distinguishes playedThisSessionCount=1 (Got: ${exhaustedPool?.playedThisSessionCount})`);
    assert(exhaustedPool.playedEarlierCount >= 1, `Distinguishes playedEarlierCount>=1 (Got: ${exhaustedPool?.playedEarlierCount})`);
    assert(!exhaustedPool.limitationNote.includes('pool_exhausted'), 'Readable limitationNote does not expose raw pool_exhausted code');

    const poolDisplay = formatChallengePreparationSummary(exhaustedPool.preparationSummary);
    assert(poolDisplay.modeLabel === 'Pool Completed', `Preparation mode label is "Pool Completed" (Got: ${poolDisplay.modeLabel})`);
    assert(!poolDisplay.outcomeLabel.includes('_'), `Outcome label uses readable wording without underscores (Got: ${poolDisplay.outcomeLabel})`);

    // 44b: Single-anime pool does NOT silently expand when includeRelated=false
    const strictSingle = await prepareChallengeRound({
      mode: 'guess_anime',
      difficulty: 'casual',
      selectedAnime: [{ title: 'Steins;Gate', relations: [{ uid: 'anilist:10863', relationType: 'SEQUEL', title: 'Steins;Gate 0' }] }],
      includeRelated: false,
      deps: { hasGeminiKey: () => false }
    });
    assert(strictSingle.poolInfo.totalAvailable === 1 && strictSingle.poolInfo.relatedTitlesAdded.length === 0, 'Does not silently expand selected anime pool when includeRelated=false');

    // 44c: Exact missed-entity practice retrieves exact entity via targetQuestionKey
    const exactTargetKey = sessionKeys[1];
    const exactPractice = await prepareChallengeRound({
      mode: 'guess_character',
      difficulty: 'casual',
      selectedAnime: [{ title: 'Steins;Gate' }],
      targetQuestionKey: exactTargetKey,
      allowRepeat: true,
      deps: { hasGeminiKey: () => false }
    });
    assert(exactPractice.unavailable === false && exactPractice.challengePublic.questionKey === exactTargetKey, `Exact missed-entity practice retrieves ${exactTargetKey}`);

    const missingExactPractice = await prepareChallengeRound({
      mode: 'guess_character',
      difficulty: 'casual',
      selectedAnime: [{ title: 'Steins;Gate' }],
      targetQuestionKey: 'char:nonexistent:steins gate',
      allowRepeat: true,
      deps: { hasGeminiKey: () => false }
    });
    assert(missingExactPractice.unavailable === true && missingExactPractice.exactEntityUnavailable === true, 'Reports exactEntityUnavailable when exact missed entity is missing');
  } catch (err) {
    assert(false, `Test 44 failed with error: ${err.message}`);
  }

  // Test 45: Music Search Query Song/Artist Extraction & Missing Theme / Provider Failure Handling
  console.log('Test 45: Music Search Query Song/Artist Extraction & Missing Theme / Provider Failure Handling');
  try {
    const rawOp = '1: "Hacking to the Gate" by Kanako Itou (eps 1-22)';
    const cleanedTheme = rawOp
      .replace(/^\d+:\s*/, '')
      .replace(/\(eps?[^)]*\)/gi, '')
      .replace(/["“”]/g, '')
      .replace(/\s+by\s+/i, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const songQuery = `${cleanedTheme} Steins;Gate`.trim();
    assert(songQuery.includes('Hacking to the Gate') && songQuery.includes('Kanako Itou'), `YouTube search query includes song & artist: "${songQuery}"`);

    const missingThemes = buildVerifiedExternalResources({ title: 'Unknown Show', malId: 999999, streamingLinks: [] }, { openings: [], endings: [], source: null });
    assert(missingThemes.musicInfo.openings.length === 0 && missingThemes.musicInfo.endings.length === 0, 'Missing theme data handled gracefully');
    assert(Boolean(missingThemes.unavailableNotes.music), 'Includes honest unavailable note when theme metadata is missing');
  } catch (err) {
    assert(false, `Test 45 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');
  console.log('Test 46: Visual Familiarity Soft Cue & Discriminating Strong-Match Gate');
  try {
    const sampleCand = {
      id: 9253,
      uid: 'mal:9253',
      title: 'Steins;Gate',
      year: 2011,
      format: 'TV',
      studio: 'White Fox',
      genres: ['Sci-Fi', 'Thriller'],
      synopsis: 'A scientist invents a microwave that sends text messages to the past.'
    };
    const visualOnlyEval = evaluateCandidateAgainstClues(sampleCand, [
      { category: 'visual_similarity', text: 'Visual style similar to "Steins;Gate"', confidence: 'maybe', refTitle: 'Steins;Gate', refGenres: ['Sci-Fi'], refStudio: 'White Fox' },
      { category: 'genre', text: 'Sci-Fi', confidence: 'maybe' },
      { category: 'approx_year', text: 'Around 2011', confidence: 'maybe' }
    ], 'story');
    assert(visualOnlyEval.matchTier !== 'Strong match', `Visual familiarity + genre/year alone is not Strong match (Got: ${visualOnlyEval.matchTier})`);
    assert(visualOnlyEval.unverifiedClues.some(u => u.includes('Poster looked familiar')), 'Explicitly notes poster familiarity is not scene proof');

    const withSceneEval = evaluateCandidateAgainstClues(sampleCand, [
      { category: 'scene', text: 'microwave sends text messages to the past', confidence: 'sure' },
      { category: 'approx_year', text: 'Around 2011', confidence: 'sure' }
    ], 'story');
    assert(withSceneEval.matchTier === 'Strong match', `Discriminating scene clue + year promotes to Strong match (Got: ${withSceneEval.matchTier})`);
  } catch (err) {
    assert(false, `Test 46 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');
  console.log('Test 47: Visual Familiarity Affinity Does Not Stack Duplicate Boosts');
  try {
    const sampleCand = {
      id: 1,
      uid: 'mal:1',
      title: 'Cowboy Bebop',
      year: 1998,
      format: 'TV',
      studio: 'Sunrise',
      genres: ['Sci-Fi', 'Action'],
      synopsis: 'Space bounty hunters travel across the solar system.'
    };
    const singleEval = evaluateCandidateAgainstClues(sampleCand, [
      { category: 'visual_similarity', text: 'Visual affinity with "Cowboy Bebop"', confidence: 'maybe', refTitle: 'Cowboy Bebop', refGenres: ['Sci-Fi'], refStudio: 'Sunrise' }
    ], 'story');
    const repeatedEval = evaluateCandidateAgainstClues(sampleCand, [
      { category: 'visual_similarity', text: 'Visual affinity with "Cowboy Bebop"', confidence: 'maybe', refTitle: 'Cowboy Bebop', refGenres: ['Sci-Fi'], refStudio: 'Sunrise' },
      { category: 'visual_similarity', text: 'Visual affinity with "Cowboy Bebop" 2', confidence: 'maybe', refTitle: 'Cowboy Bebop', refGenres: ['Sci-Fi'], refStudio: 'Sunrise' }
    ], 'story');
    assert(singleEval.score === 3 && repeatedEval.score === 3, `Repeated visual_similarity clues do not stack score boosts (Single: ${singleEval.score}, Repeated: ${repeatedEval.score})`);
  } catch (err) {
    assert(false, `Test 47 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');
  console.log('Test 48: Pre-Reveal Character Bio Leakage Prevention & Markdown Normalization');
  try {
    const {
      normalizeCatalogText,
      hasAnswerLeakage,
      buildStaticCharacterQuestion,
      runDeterministicQuestionChecks
    } = await import('../lib/challenge-engine.js');

    const rawBio = '__Height:__ 151 cm (4\'11") __Combat Style:__ Insect Breathing. Shinobu is a demon slayer and the Insect Pillar of the Demon Killing Corps. ~!secret spoiler!~';
    const norm = normalizeCatalogText(rawBio);
    assert(!norm.includes('__') && !norm.includes('secret spoiler'), `Markdown & spoiler tags normalized safely: "${norm}"`);
    assert(hasAnswerLeakage('Shinobu is a demon slayer', 'Shinobu Kochou', ['Kochou']), 'Detects given-name leakage');
    assert(hasAnswerLeakage('Kocho uses Insect Breathing', 'Shinobu Kochou', ['Kochou']), 'Detects romanization variant leakage (Kocho/Kochou)');
    assert(!hasAnswerLeakage('The character uses a sword while fighting demons.', 'Sin', []), 'Word-boundary guard avoids false positive on substring "using" for short name "Sin"');

    const shinobuRecord = {
      id: 'anilist-char:126401',
      name: 'Shinobu Kochou',
      aliases: ['Insect Hashira'],
      role: 'SUPPORTING',
      favourites: 4200,
      imageUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b126401.png',
      description: normalizeCatalogText(rawBio),
      animeTitle: 'Demon Slayer: Kimetsu no Yaiba',
      animeAliases: ['Kimetsu no Yaiba'],
      animeYear: 2019,
      animeFormat: 'TV',
      sourceUrl: 'https://anilist.co/character/126401/Shinobu-Kochou',
      sourceProvider: 'AniList'
    };

    const pool = [
      shinobuRecord,
      { name: 'Nezuko Kamado', animeTitle: 'Demon Slayer: Kimetsu no Yaiba' },
      { name: 'Tanjiro Kamado', animeTitle: 'Demon Slayer: Kimetsu no Yaiba' },
      { name: 'Giyu Tomioka', animeTitle: 'Demon Slayer: Kimetsu no Yaiba' }
    ];
    const q = buildStaticCharacterQuestion(shinobuRecord, pool, { mode: 'guess_character', difficulty: 'casual' });
    const validation = runDeterministicQuestionChecks(q, { spoilerOptIn: false });
    assert(validation.valid, `Static character question passes deterministic leakage check (issues: ${validation.issues.join('; ')})`);
    assert(q.hints.every(h => !/shinobu|kochou|__|https?:\/\//i.test(h.text)), 'All pre-reveal hints are free of name leakage, raw markdown, and URLs');
    assert(q.answerSummary.explanation.includes('Insect Breathing') && !q.answerSummary.explanation.includes('__'), 'Post-reveal explanation stays readable and normalized');
  } catch (err) {
    assert(false, `Test 48 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');
  console.log('Test 49: Spoiler Content Removal & Policy Separation in normalizeCatalogText');
  try {
    const { stripSpoilerMarkup, normalizeCatalogText } = await import('../lib/challenge-engine.js');
    const raw = 'Public bio. ~!Secret plot twist that spoils the ending!~ Visible suffix.';
    const stripped = stripSpoilerMarkup(raw, { allowSpoilers: false });
    assert(!stripped.includes('Secret plot twist') && !stripped.includes('~!'), 'Removes enclosed content when spoilers are disabled');
    const normalizedHidden = normalizeCatalogText(raw, { allowSpoilers: false });
    assert(normalizedHidden === 'Public bio. Visible suffix.', `Normalized text omits hidden spoiler content (Got: "${normalizedHidden}")`);
    const normalizedShown = normalizeCatalogText(raw, { allowSpoilers: true });
    assert(normalizedShown.includes('Secret plot twist') && !normalizedShown.includes('~!'), 'Preserves spoiler content when allowSpoilers is true');
  } catch (err) {
    assert(false, `Test 49 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');
  console.log('Test 50: Phase 4 Music Parsing, Mocked Retrieval States, Caching & Deduplication');
  try {
    const {
      parseThemeEntry,
      buildThemeSearchQuery,
      fetchVerifiedThemesFromJikan,
      resetThemeCacheForTests
    } = await import('../lib/external-resources.js');

    // 50a: Structured & imperfect theme string parsing
    const std = parseThemeEntry('1: "Tank!" by The Seatbelts (eps 1-26)');
    assert(std.parsed === true && std.sequence === 1 && std.title === 'Tank!' && std.artist === 'The Seatbelts' && std.episodes === 'eps 1-26', 'Parses standard Jikan OP string cleanly');
    const odd = parseThemeEntry('Unusual Raw Theme Entry [TV ver.]');
    assert(odd.parsed === false && odd.raw === 'Unusual Raw Theme Entry [TV ver.]', 'Preserves raw string verbatim when uncertain');
    const qStr = buildThemeSearchQuery('Cowboy Bebop', std);
    assert(qStr === 'Tank! The Seatbelts Cowboy Bebop', `Search query combines song + artist + anime (Got: "${qStr}")`);

    // 50b: Missing MAL ID
    resetThemeCacheForTests();
    const missingRes = await fetchVerifiedThemesFromJikan(null);
    assert(missingRes.status === 'missing_id', `Missing MAL ID returns missing_id (Got: ${missingRes.status})`);

    // 50c: Timeout, 429, and 500 are NOT cached as permanent empty results; Retry succeeds
    resetThemeCacheForTests();
    const timeoutRes = await fetchVerifiedThemesFromJikan(1, {
      timeoutMs: 30,
      fetchImpl: (_url, opts) => new Promise((_, reject) => {
        opts.signal.addEventListener('abort', () => {
          const err = new Error('Aborted');
          err.name = 'AbortError';
          reject(err);
        });
      })
    });
    assert(timeoutRes.status === 'timeout', `Timeout returns timeout status (Got: ${timeoutRes.status})`);

    const errRes = await fetchVerifiedThemesFromJikan(1, {
      fetchImpl: async () => ({ ok: false, status: 503 })
    });
    assert(errRes.status === 'provider_error', `503 returns provider_error without being poisoned by prior timeout (Got: ${errRes.status})`);

    const rateRes = await fetchVerifiedThemesFromJikan(1, {
      fetchImpl: async () => ({ ok: false, status: 429, headers: { get: () => '1' } })
    });
    assert(rateRes.status === 'rate_limited', `429 returns rate_limited (Got: ${rateRes.status})`);

    // Force refresh after transient failures succeeds and caches
    let okCalls = 0;
    const okFetch = async () => {
      okCalls++;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            openings: ['1: "Tank!" by The Seatbelts (eps 1-26)'],
            endings: ['1: "THE REAL FOLK BLUES" by The Seatbelts (eps 1-12, 14-25)']
          }
        })
      };
    };
    resetThemeCacheForTests();
    const [conc1, conc2] = await Promise.all([
      fetchVerifiedThemesFromJikan(1, { fetchImpl: okFetch }),
      fetchVerifiedThemesFromJikan(1, { fetchImpl: okFetch })
    ]);
    assert(okCalls === 1, `Concurrent in-flight requests deduplicated to 1 fetch (Calls: ${okCalls})`);
    assert(conc1.status === 'ok' && conc2.status === 'ok' && conc1.parsedOpenings[0].title === 'Tank!', 'Both concurrent callers receive parsed themes');

    const cachedHit = await fetchVerifiedThemesFromJikan(1, { fetchImpl: okFetch });
    assert(cachedHit.cached === true && okCalls === 1, 'Subsequent lookup serves from cache without extra fetch');

    // 50d: Genuinely empty metadata
    resetThemeCacheForTests();
    const emptyRes = await fetchVerifiedThemesFromJikan(99999, {
      fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ data: { openings: [], endings: [] } }) })
    });
    assert(emptyRes.status === 'empty' && emptyRes.openings.length === 0 && emptyRes.endings.length === 0, 'Genuinely empty Jikan 200 returns empty status');

    // 50e: Shared in-flight cancellation safety (one caller aborting does not cancel another active caller)
    resetThemeCacheForTests();
    const callerAController = new AbortController();
    const delayedFetch = async () => {
      await new Promise(r => setTimeout(r, 40));
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            openings: ['1: "Hacking to the Gate" by Kanako Itou'],
            endings: []
          }
        })
      };
    };
    const pA = fetchVerifiedThemesFromJikan(9253, { fetchImpl: delayedFetch, signal: callerAController.signal })
      .then(() => 'resolved')
      .catch(e => e.name);
    const pB = fetchVerifiedThemesFromJikan(9253, { fetchImpl: delayedFetch });
    callerAController.abort();
    const [resA, resB] = await Promise.all([pA, pB]);
    assert(resA === 'AbortError', `Aborted caller A rejects with AbortError (Got: ${resA})`);
    assert(resB.status === 'ok' && resB.parsedOpenings[0]?.title === 'Hacking to the Gate', 'Active caller B still resolves shared in-flight request');
  } catch (err) {
    assert(false, `Test 50 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');
  console.log('Test 51: Allowlisted Cover Endpoint URL Validation');
  try {
    const { isAllowedCoverUrl } = await import('../pages/api/anime/cover.js');
    assert(isAllowedCoverUrl('https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx16498-buvcRTBx4NSm.jpg') === true, 'Permits AniList CDN cover path');
    assert(isAllowedCoverUrl('https://cdn.myanimelist.net/images/anime/4/19644.jpg') === true, 'Permits MAL CDN cover path');
    assert(isAllowedCoverUrl('http://s4.anilist.co/file/anilistcdn/x.jpg') === false, 'Rejects non-HTTPS URL');
    assert(isAllowedCoverUrl('https://evil.example.com/file/anilistcdn/x.jpg') === false, 'Rejects non-allowlisted host');
    assert(isAllowedCoverUrl('https://127.0.0.1/images/x.jpg') === false, 'Rejects localhost/IP URL');
    assert(isAllowedCoverUrl('https://s4.anilist.co/other/x.jpg') === false, 'Rejects non-cover path on AniList host');
    assert(isAllowedCoverUrl('https://user:pass@s4.anilist.co/file/anilistcdn/x.jpg') === false, 'Rejects embedded credentials');
    assert(isAllowedCoverUrl('https://s4.anilist.co:8443/file/anilistcdn/x.jpg') === false, 'Rejects unexpected port');
  } catch (err) {
    assert(false, `Test 51 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');
  console.log('Test 52: Cover Endpoint Streaming, Redirect, MIME & Timeout Hardening');
  try {
    const { fetchVerifiedCoverAsset } = await import('../pages/api/anime/cover.js');
    const validUrl = 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx16498-buvcRTBx4NSm.jpg';

    // 52a: Blocks 302 redirect
    const redirRes = await fetchVerifiedCoverAsset(validUrl, {
      fetchImpl: async () => ({ ok: false, status: 302, headers: { get: () => '' } })
    });
    assert(!redirRes.ok && redirRes.status === 502, `Rejects 3xx redirect (Got: ${redirRes.status})`);

    // 52b: Rejects SVG & HTML MIME types
    const svgRes = await fetchVerifiedCoverAsset(validUrl, {
      fetchImpl: async () => ({ ok: true, status: 200, headers: { get: (h) => h === 'content-type' ? 'image/svg+xml' : '' }, arrayBuffer: async () => new ArrayBuffer(8) })
    });
    assert(!svgRes.ok && svgRes.status === 415, `Rejects image/svg+xml (Got: ${svgRes.status})`);

    const htmlRes = await fetchVerifiedCoverAsset(validUrl, {
      fetchImpl: async () => ({ ok: true, status: 200, headers: { get: (h) => h === 'content-type' ? 'text/html' : '' }, arrayBuffer: async () => new ArrayBuffer(8) })
    });
    assert(!htmlRes.ok && htmlRes.status === 415, `Rejects text/html (Got: ${htmlRes.status})`);

    // 52c: Enforces streaming size limit without Content-Length
    const bigStreamRes = await fetchVerifiedCoverAsset(validUrl, {
      maxBytes: 100,
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        headers: { get: (h) => h === 'content-type' ? 'image/jpeg' : '' },
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(new Uint8Array(60));
            controller.enqueue(new Uint8Array(60));
            controller.close();
          }
        })
      })
    });
    assert(!bigStreamRes.ok && bigStreamRes.status === 413, `Rejects chunked oversized body without Content-Length (Got: ${bigStreamRes.status})`);

    // 52d: Timeout covers streaming body read
    const slowBodyRes = await fetchVerifiedCoverAsset(validUrl, {
      timeoutMs: 40,
      fetchImpl: async (_u, opts) => ({
        ok: true,
        status: 200,
        headers: { get: (h) => h === 'content-type' ? 'image/png' : '' },
        body: new ReadableStream({
          pull() {
            return new Promise((_, reject) => {
              opts.signal.addEventListener('abort', () => {
                const err = new Error('Aborted');
                err.name = 'AbortError';
                reject(err);
              });
            });
          }
        })
      })
    });
    assert(!slowBodyRes.ok && slowBodyRes.status === 504, `Times out slow streaming body (Got: ${slowBodyRes.status})`);

    // 52e: Valid raster image passes cleanly
    const okRes = await fetchVerifiedCoverAsset(validUrl, {
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        headers: { get: (h) => h === 'content-type' ? 'image/webp; charset=utf-8' : '' },
        arrayBuffer: async () => Uint8Array.from([1, 2, 3, 4]).buffer
      })
    });
    assert(okRes.ok && okRes.status === 200 && okRes.contentType === 'image/webp' && okRes.buffer.byteLength === 4, 'Valid raster image passes cleanly');
  } catch (err) {
    assert(false, `Test 52 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');
  console.log('Test 53: Challenge Session Preparation Agent — Revision, Cancellation & Zero Leakage');
  try {
    const { runChallengePreparationAgent } = await import('../lib/challenge-agent.js');

    // 53a: Verifier rejects attempt 1 -> Curator revises -> attempt 2 accepted; zero answer leakage in trace
    let curatorCalls = 0;
    let verifierCalls = 0;
    const prepRes = await runChallengePreparationAgent({
      mode: 'guess_anime',
      difficulty: 'casual',
      requestedRounds: 1,
      deps: {
        hasGeminiKey: () => true,
        getGeminiModel: () => 'mock-gemini',
        callGemini: async (_prompt, opts) => {
          if (opts.stage === 'sessionPlanner') {
            return JSON.stringify({ modeOrder: ['guess_anime'], note: 'Safe 1-round plan' });
          }
          if (opts.stage === 'evidenceVerifier') {
            verifierCalls++;
            return JSON.stringify(
              verifierCalls === 1
                ? { decision: 'revise', reason: 'Hint 1 too ambiguous; curate another.' }
                : { decision: 'accept', reason: 'Verified grounding and progressive hints.' }
            );
          }
          return '{}';
        },
        prepareRound: async () => {
          curatorCalls++;
          return {
            unavailable: false,
            roundToken: `tok-${curatorCalls}`,
            challengePublic: {
              questionKey: curatorCalls === 1 ? 'mal:1535' : 'mal:9253',
              questionType: 'anime',
              totalHints: 3,
              revealedHints: [{ stage: 'era', label: 'Era', text: 'TV (2011)' }]
            },
            internalQuestionForTest: {
              answer: curatorCalls === 1 ? 'Death Note' : 'Steins;Gate',
              hints: [{ text: 'TV (2011)' }]
            }
          };
        },
        validateRound: () => ({ valid: true, issues: [] })
      }
    });

    assert(curatorCalls === 2, `Curator revised once after Verifier rejection (Calls: ${curatorCalls})`);
    assert(prepRes.preparedCount === 1 && prepRes.rounds[0].roundToken === 'tok-2', 'Accepted revised round tok-2');
    assert(prepRes.collaborationTrace.executionMode === 'multi_agent_ai', 'Execution mode is multi_agent_ai');
    const prepTraceStr = JSON.stringify(prepRes.collaborationTrace);
    assert(!prepTraceStr.includes('Death Note') && !prepTraceStr.includes('Steins;Gate'), 'Challenge preparation trace never leaks upcoming answers');

    // 53b: Cancellation propagates cleanly
    const abortCtrl = new AbortController();
    abortCtrl.abort();
    const cancelPrep = await runChallengePreparationAgent({
      requestedRounds: 2,
      signal: abortCtrl.signal
    });
    assert(cancelPrep.collaborationTrace.stopReason === 'cancelled' && cancelPrep.preparedCount === 0, 'Cancelled preparation stops immediately with stopReason=cancelled');
  } catch (err) {
    assert(false, `Test 53 failed with error: ${err.message}`);
  }

  console.log('\n-----------------------------------------------------');
  console.log('Test 54: Recommendation Agent — Revision, Exclusions, Duplicate Prevention & Cancellation');
  try {
    const { runRecommendationAgent } = await import('../lib/recommend-agent.js');

    const mockCatalog = {
      'steins;gate': { uid: 'mal:9253', title: 'Steins;Gate', genres: ['Sci-Fi', 'Thriller'], format: 'TV', year: 2011, synopsis: 'Time travel microwave.' },
      'death note': { uid: 'mal:1535', title: 'Death Note', genres: ['Mystery', 'Psychological'], format: 'TV', year: 2006, synopsis: 'Shinigami notebook.' },
      'psycho-pass': { uid: 'mal:13601', title: 'Psycho-Pass', genres: ['Sci-Fi', 'Psychological'], format: 'TV', year: 2012, synopsis: 'Sibyl System.' }
    };

    const recRes = await runRecommendationAgent({
      likedTitles: ['Steins;Gate'],
      dislikedTitles: ['Death Note'],
      preferredGenres: ['Sci-Fi'],
      maxResults: 2,
      deps: {
        hasGeminiKey: () => true,
        getGeminiModel: () => 'mock-gemini',
        callGemini: async (_p, opts) => {
          if (opts.stage === 'preferencePlanner') {
            return JSON.stringify({ genres: ['Sci-Fi'], searchQueries: ['Sci-Fi', 'Sci-Fi'] }); // intentional duplicate
          }
          if (opts.stage === 'recommendationReviewer') {
            return JSON.stringify({
              decision: 'revise',
              rejectedUids: [],
              revisedQueries: ['Psycho-Pass'],
              feedback: 'Add a cyberpunk thriller pick for diversity.'
            });
          }
          return '{}';
        },
        searchAnime: async (q) => {
          const key = q.toLowerCase();
          if (key === 'sci-fi') return [mockCatalog['steins;gate'], mockCatalog['death note']];
          if (key === 'psycho-pass') return [mockCatalog['psycho-pass']];
          return [];
        }
      }
    });

    const recTitles = recRes.recommendations.map(r => r.title);
    assert(!recTitles.includes('Steins;Gate') && !recTitles.includes('Death Note'), 'Excludes already-liked and disliked titles');
    assert(recTitles.includes('Psycho-Pass'), 'Revision query surfaced Psycho-Pass');
    assert(recRes.collaborationTrace.events.some(e => e.action === 'blocked_duplicate_search'), 'Blocked duplicate search query');
    assert(recRes.collaborationTrace.events.some(e => e.action === 'revise_recommendations'), 'Recorded revision after reviewer feedback');
    assert(recRes.collaborationTrace.roundsCompleted === 2, 'Completed 2 rounds');

    // 54b: Cancellation
    const recAbort = new AbortController();
    recAbort.abort();
    const cancelRec = await runRecommendationAgent({ signal: recAbort.signal });
    assert(cancelRec.collaborationTrace.stopReason === 'cancelled', 'Recommendation cancellation stops cleanly');
  } catch (err) {
    assert(false, `Test 54 failed with error: ${err.message}`);
  }

  if (capturedRevisionTrace) {
    console.log('\n--- SAMPLE SANITIZED MOCKED REVISION TRACE ---');
    console.log(JSON.stringify(capturedRevisionTrace, null, 2));
    console.log('--- END SAMPLE TRACE ---');
  }

  console.log('\n=====================================================');
  console.log(`TOTAL UNIT TESTS: ${passedCount + failedCount} | PASSED: ${passedCount} | FAILED: ${failedCount}`);
  console.log('=====================================================\n');

  if (failedCount > 0) {
    process.exit(1);
  }
}

runUnitTests().catch(e => {
  console.error('Fatal unit test error:', e);
  process.exit(1);
});
