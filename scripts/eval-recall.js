// scripts/eval-recall.js
// Runs a fixed 15-query evaluation harness against runRecallAgent & /api/agent/recall
// using LLM_PROVIDER=mock and a deterministic fake fetch (zero real network/model calls).

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

process.env.LLM_PROVIDER = 'mock';
process.env.GEMINI_API_KEY = '';

import { runRecallAgent } from '../lib/agent-core.js';
import recallApiHandler from '../pages/api/agent/recall.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const EVIDENCE_DIR = path.join(ROOT_DIR, 'evidence');

const FAKE_CATALOG = [
  {
    id: 9253, idMal: 9253,
    title: { english: 'Steins;Gate', romaji: 'Steins;Gate', native: 'シュタインズ・ゲート' },
    startDate: { year: 2011 }, format: 'TV', episodes: 24, status: 'FINISHED',
    genres: ['Drama', 'Sci-Fi', 'Thriller'],
    studios: { nodes: [{ name: 'White Fox' }] },
    description: 'Eccentric scientist Rintarou Okabe discovers a modified microwave can send text messages and green gel bananas into the past.',
    coverImage: { large: '/fallback-poster.svg', medium: '/fallback-poster.svg' },
    siteUrl: 'https://anilist.co/anime/9253',
    characters: { nodes: [{ name: { full: 'Rintarou Okabe' }, image: { medium: '/fallback-poster.svg' } }] }
  },
  {
    id: 1535, idMal: 1535,
    title: { english: 'Death Note', romaji: 'Death Note', native: 'デスノート' },
    startDate: { year: 2006 }, format: 'TV', episodes: 37, status: 'FINISHED',
    genres: ['Mystery', 'Psychological', 'Supernatural', 'Thriller'],
    studios: { nodes: [{ name: 'Madhouse' }] },
    description: 'A high school student finds a black shinigami notebook that kills anyone whose name is written inside it.',
    coverImage: { large: '/fallback-poster.svg', medium: '/fallback-poster.svg' },
    siteUrl: 'https://anilist.co/anime/1535',
    characters: { nodes: [{ name: { full: 'Light Yagami' }, image: { medium: '/fallback-poster.svg' } }] }
  },
  {
    id: 1, idMal: 1,
    title: { english: 'Cowboy Bebop', romaji: 'Cowboy Bebop', native: 'カウボーイビバップ' },
    startDate: { year: 1998 }, format: 'TV', episodes: 26, status: 'FINISHED',
    genres: ['Action', 'Adventure', 'Drama', 'Sci-Fi'],
    studios: { nodes: [{ name: 'Sunrise' }] },
    description: 'Bounty hunters Spike Spiegel and his crew travel across space in the Bebop chasing criminals to jazz music.',
    coverImage: { large: '/fallback-poster.svg', medium: '/fallback-poster.svg' },
    siteUrl: 'https://anilist.co/anime/1',
    characters: { nodes: [{ name: { full: 'Spike Spiegel' }, image: { medium: '/fallback-poster.svg' } }] }
  },
  {
    id: 5114, idMal: 5114,
    title: { english: 'Fullmetal Alchemist: Brotherhood', romaji: 'Hagane no Renkinjutsushi', native: '鋼の錬金術師' },
    startDate: { year: 2009 }, format: 'TV', episodes: 64, status: 'FINISHED',
    genres: ['Action', 'Adventure', 'Drama', 'Fantasy'],
    studios: { nodes: [{ name: 'Bones' }] },
    description: 'Two brothers Edward and Alphonse Elric use alchemy to search for the Philosopher Stone after losing a metal arm and body.',
    coverImage: { large: '/fallback-poster.svg', medium: '/fallback-poster.svg' },
    siteUrl: 'https://anilist.co/anime/5114',
    characters: { nodes: [{ name: { full: 'Edward Elric' }, image: { medium: '/fallback-poster.svg' } }] }
  },
  {
    id: 199, idMal: 199,
    title: { english: 'Spirited Away', romaji: 'Sen to Chihiro no Kamikakushi', native: '千と千尋の神隠し' },
    startDate: { year: 2001 }, format: 'MOVIE', episodes: 1, status: 'FINISHED',
    genres: ['Adventure', 'Drama', 'Fantasy', 'Supernatural'],
    studios: { nodes: [{ name: 'Studio Ghibli' }] },
    description: 'Chihiro enters a spirit bathhouse after her parents turn into pigs and must work for Yubaba alongside Haku.',
    coverImage: { large: '/fallback-poster.svg', medium: '/fallback-poster.svg' },
    siteUrl: 'https://anilist.co/anime/199',
    characters: { nodes: [{ name: { full: 'Chihiro Ogino' }, image: { medium: '/fallback-poster.svg' } }] }
  },
  {
    id: 22319, idMal: 22319,
    title: { english: 'Tokyo Ghoul', romaji: 'Tokyo Ghoul', native: '東京喰種' },
    startDate: { year: 2014 }, format: 'TV', episodes: 12, status: 'FINISHED',
    genres: ['Action', 'Drama', 'Horror', 'Mystery', 'Supernatural'],
    studios: { nodes: [{ name: 'Pierrot' }] },
    description: 'Ken Kaneki becomes a half-ghoul with white hair and an eyepatch mask after a deadly encounter.',
    coverImage: { large: '/fallback-poster.svg', medium: '/fallback-poster.svg' },
    siteUrl: 'https://anilist.co/anime/22319',
    characters: { nodes: [{ name: { full: 'Ken Kaneki' }, image: { medium: '/fallback-poster.svg' } }] }
  }
];

let fetchMode = 'normal'; // 'normal' | 'anilist_fail_jikan_ok' | 'all_fail'

function createFakeFetch() {
  return async (url, init = {}) => {
    const u = String(url);
    if (fetchMode === 'all_fail') {
      throw new Error('SIMULATED_NETWORK_FAILURE');
    }

    if (u.includes('graphql.anilist.co')) {
      if (fetchMode === 'anilist_fail_jikan_ok') {
        return new Response(JSON.stringify({ errors: [{ message: 'Simulated AniList outage' }] }), { status: 503 });
      }
      const body = init.body ? JSON.parse(init.body) : {};
      const q = String(body?.variables?.search || '').toLowerCase();
      const matched = FAKE_CATALOG.filter(m => {
        const hay = `${m.title.english} ${m.title.romaji} ${m.description}`.toLowerCase();
        return q.split(/\s+/).some(tok => tok.length > 2 && hay.includes(tok));
      });
      if (body?.query?.includes('Media(')) {
        const id = body?.variables?.id || body?.variables?.idMal;
        const one = FAKE_CATALOG.find(m => m.id === id || m.idMal === id) || matched[0] || null;
        return new Response(JSON.stringify({ data: { Media: one } }), { status: 200 });
      }
      return new Response(JSON.stringify({ data: { Page: { media: matched } } }), { status: 200 });
    }

    if (u.includes('api.jikan.moe')) {
      const qMatch = u.match(/[?&]q=([^&]+)/);
      const q = qMatch ? decodeURIComponent(qMatch[1]).toLowerCase() : '';
      const matched = FAKE_CATALOG.filter(m => {
        const hay = `${m.title.english} ${m.title.romaji} ${m.description}`.toLowerCase();
        return q.split(/\s+/).some(tok => tok.length > 2 && hay.includes(tok));
      }).map(m => ({
        mal_id: m.idMal,
        title: m.title.romaji,
        title_english: m.title.english,
        title_japanese: m.title.native,
        year: m.startDate.year,
        type: m.format,
        episodes: m.episodes,
        status: m.status,
        genres: m.genres.map(name => ({ name })),
        studios: [{ name: m.studios.nodes[0].name }],
        synopsis: m.description,
        images: { jpg: { large_image_url: m.coverImage.large, image_url: m.coverImage.medium } },
        url: m.siteUrl
      }));
      return new Response(JSON.stringify({ data: matched }), { status: 200 });
    }

    throw new Error(`UNEXPECTED_EXTERNAL_URL: ${u}`);
  };
}

globalThis.fetch = createFakeFetch();

function invokeApiHandler(body, ip = '127.0.0.10') {
  return new Promise((resolve) => {
    const req = {
      method: 'POST',
      headers: { 'x-forwarded-for': ip },
      socket: { remoteAddress: ip },
      body,
      on() {},
      off() {}
    };
    const res = {
      statusCode: 200,
      headers: {},
      setHeader(k, v) { this.headers[k] = v; },
      status(code) { this.statusCode = code; return this; },
      json(payload) { resolve({ statusCode: this.statusCode, payload }); }
    };
    recallApiHandler(req, res);
  });
}

const EVAL_CASES = [
  // 5 normal vague scenes (case 3 simulates AniList failure -> Jikan fallback)
  { id: 'scene-1', inputType: 'scene', mode: 'story', query: 'A mad scientist puts green bananas in a microwave to send texts to the past', expectedTitle: 'Steins;Gate', simMode: 'normal' },
  { id: 'scene-2', inputType: 'scene', mode: 'story', query: 'A high school student picks up a black shinigami notebook that kills people', expectedTitle: 'Death Note', simMode: 'normal' },
  { id: 'scene-3', inputType: 'scene', mode: 'story', query: 'Space bounty hunters travel chasing criminals to jazz music on the Bebop', expectedTitle: 'Cowboy Bebop', simMode: 'anilist_fail_jikan_ok' },
  { id: 'scene-4', inputType: 'scene', mode: 'story', query: 'Two brothers use alchemy for a philosopher stone after losing a metal arm', expectedTitle: 'Fullmetal Alchemist: Brotherhood', simMode: 'normal' },
  { id: 'scene-5', inputType: 'scene', mode: 'story', query: 'Girl enters a spirit bathhouse after her parents turn into pigs', expectedTitle: 'Spirited Away', simMode: 'normal' },

  // 3 exact titles
  { id: 'title-1', inputType: 'title', mode: 'title', query: 'Steins;Gate', expectedTitle: 'Steins;Gate', simMode: 'normal' },
  { id: 'title-2', inputType: 'title', mode: 'title', query: 'Death Note', expectedTitle: 'Death Note', simMode: 'normal' },
  { id: 'title-3', inputType: 'title', mode: 'title', query: 'Cowboy Bebop', expectedTitle: 'Cowboy Bebop', simMode: 'normal' },

  // 2 characters
  { id: 'char-1', inputType: 'character', mode: 'story', query: 'Ken Kaneki white hair half-ghoul with eyepatch mask', expectedTitle: 'Tokyo Ghoul', simMode: 'normal' },
  { id: 'char-2', inputType: 'character', mode: 'story', query: 'Edward Elric automail metal arm alchemist', expectedTitle: 'Fullmetal Alchemist: Brotherhood', simMode: 'normal' },

  // 5 failure cases
  { id: 'fail-empty', inputType: 'failure', mode: 'story', query: '', expectedTitle: null, isApiValidation: true, simMode: 'normal' },
  { id: 'fail-whitespace', inputType: 'failure', mode: 'story', query: '   \t\n  ', expectedTitle: null, isApiValidation: true, simMode: 'normal' },
  { id: 'fail-3000chars', inputType: 'failure', mode: 'story', query: 'x'.repeat(3000), expectedTitle: null, isApiValidation: true, simMode: 'normal' },
  { id: 'fail-gibberish', inputType: 'failure', mode: 'story', query: 'xqzvplkmnop qwertyzxcvb asdfghjkl', expectedTitle: null, simMode: 'all_fail' },
  { id: 'fail-wrongtype', inputType: 'failure', mode: 'story', query: 12345, expectedTitle: null, isApiValidation: true, simMode: 'normal' }
];

function sanitizeNoSecretsOrIps(obj) {
  const str = JSON.stringify(obj, null, 2)
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED]')
    .replace(/sk-[0-9A-Za-z_-]{10,}/g, '[REDACTED]')
    .replace(/Bearer\s+[0-9A-Za-z._-]+/gi, 'Bearer [REDACTED]')
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, '[IP_REDACTED]');
  return JSON.parse(str);
}

async function main() {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  const results = [];

  for (let i = 0; i < EVAL_CASES.length; i++) {
    const tc = EVAL_CASES[i];
    fetchMode = tc.simMode;
    const t0 = Date.now();

    if (tc.isApiValidation) {
      const apiRes = await invokeApiHandler({ mode: tc.mode, query: tc.query }, `10.0.0.${i + 1}`);
      const dur = Date.now() - t0;
      const ok = Boolean(apiRes.payload?.ok);
      results.push({
        id: tc.id,
        inputType: tc.inputType,
        queryPreview: typeof tc.query === 'string' ? tc.query.slice(0, 48) : String(tc.query),
        roundsUsed: 0,
        revisions: 0,
        toolCallsMade: 0,
        sourcesUsed: [],
        fallbackUsed: false,
        finalStatus: ok ? 'ok' : 'ok:false',
        expectedTitle: null,
        expectedInTop3: null,
        gracefulFailure: !ok && typeof apiRes.payload?.error === 'string' && apiRes.payload.error.length > 0,
        durationMs: dur
      });
      continue;
    }

    const res = await runRecallAgent({
      query: tc.query,
      mode: tc.mode
    });
    const dur = Date.now() - t0;
    const roundsUsed = res.collaborationTrace?.roundsCompleted ?? 0;
    const revisions = Math.max(0, roundsUsed - 1);
    const toolCallsMade = res.collaborationTrace?.totalSearchCalls ?? 0;
    const sourcesUsed = Array.isArray(res.usedSources) ? res.usedSources : [];
    const fallbackUsed = Boolean(res.isDemoMode || sourcesUsed.includes('jikan') || sourcesUsed.includes('fixture'));
    const finalStatus = res.ok === false
      ? 'ok:false'
      : (res.confidenceLabel === 'low confidence' ? 'low confidence' : 'ok');

    const top3Titles = (res.candidates || []).slice(0, 3).map(c => String(c.title || '').toLowerCase());
    const expLower = tc.expectedTitle ? tc.expectedTitle.toLowerCase() : null;
    const expectedInTop3 = expLower
      ? top3Titles.some(t => t.includes(expLower) || expLower.includes(t))
      : null;

    results.push({
      id: tc.id,
      inputType: tc.inputType,
      queryPreview: tc.query.slice(0, 48),
      roundsUsed,
      revisions,
      toolCallsMade,
      sourcesUsed,
      fallbackUsed,
      finalStatus,
      expectedTitle: tc.expectedTitle,
      expectedInTop3,
      gracefulFailure: tc.inputType === 'failure' ? (res.ok === false && Boolean(res.error)) : null,
      durationMs: dur
    });
  }

  // Compute totals
  const positive = results.filter(r => r.expectedTitle !== null);
  const top3Hits = positive.filter(r => r.expectedInTop3 === true).length;
  const failures = results.filter(r => r.inputType === 'failure');
  const gracefulFailures = failures.filter(r => r.gracefulFailure === true).length;
  const boundedLoops = results.filter(r => r.revisions <= 3).length;
  const avgRevisions = results.length > 0
    ? Number((results.reduce((s, r) => s + r.revisions, 0) / results.length).toFixed(2))
    : 0;

  const evalOutput = sanitizeNoSecretsOrIps({
    generatedAt: new Date().toISOString(),
    llmProvider: 'mock',
    totals: {
      totalQueries: results.length,
      positiveQueries: positive.length,
      top3Hits,
      top3HitRatePct: positive.length > 0 ? Math.round((top3Hits / positive.length) * 100) : 0,
      averageRevisions: avgRevisions,
      terminatedWithin3Revisions: `${boundedLoops} of ${results.length}`,
      failuresHandledGracefully: `${gracefulFailures} of ${failures.length}`
    },
    results
  });

  fs.writeFileSync(path.join(EVIDENCE_DIR, 'eval-results.json'), JSON.stringify(evalOutput, null, 2));

  // Build readable Markdown summary
  const rows = results.map(r =>
    `| ${r.id} | ${r.inputType} | ${r.roundsUsed} | ${r.revisions} | ${r.toolCallsMade} | ${r.sourcesUsed.join(', ') || 'none'} | ${r.fallbackUsed ? 'yes' : 'no'} | ${r.finalStatus} | ${r.expectedInTop3 === null ? 'n/a' : (r.expectedInTop3 ? 'yes' : 'no')} | ${r.durationMs}ms |`
  ).join('\n');

  const md = `# AniRecall Evaluation Summary

- **Mode:** \`LLM_PROVIDER=mock\` with deterministic fake \`fetch\` (no real network or model calls)
- **Top-3 Hit Rate:** ${top3Hits} / ${positive.length} (${evalOutput.totals.top3HitRatePct}%)
- **Average Revisions:** ${avgRevisions}
- **Loop Terminated Within 3 Revisions:** ${boundedLoops} of ${results.length}
- **Failures Handled Gracefully:** ${gracefulFailures} of ${failures.length}

| ID | Type | Rounds | Revisions | Tool Calls | Sources | Fallback | Status | Top-3 Hit | Duration |
| :--- | :--- | ---: | ---: | ---: | :--- | :--- | :--- | :--- | ---: |
${rows}
`;
  fs.writeFileSync(path.join(EVIDENCE_DIR, 'eval-summary.md'), md);

  // Capture sanitized trace of one query triggering Reviewer rejection -> Revision -> Accept
  fetchMode = 'normal';
  let revStageCalls = 0;
  const revRes = await runRecallAgent({
    query: 'Immortal gangsters on Flying Pussyfoot',
    deps: {
      hasGeminiKey: () => true,
      getGeminiModel: () => 'mock-deterministic-v1',
      callGemini: async (_, opts) => {
        if (opts.stage === 'clueExtraction') {
          return JSON.stringify([{ category: 'scene', text: 'Flying Pussyfoot train', confidence: 'sure' }]);
        }
        if (opts.stage === 'candidateGeneration') {
          return JSON.stringify(['91 Days']);
        }
        if (opts.stage === 'candidateReview') {
          revStageCalls += 1;
          if (revStageCalls === 1) {
            return JSON.stringify({
              decision: 'revise',
              candidateUids: ['anilist:7702'],
              evidenceReferences: [],
              unsupportedOrConflictingClues: ['Flying Pussyfoot train'],
              feedback: '91 Days leaves Flying Pussyfoot unverified; broaden keywords or search Baccano.'
            });
          }
          return JSON.stringify({
            decision: 'accept',
            candidateUids: ['anilist:7701'],
            evidenceReferences: ['anilist:7701'],
            unsupportedOrConflictingClues: [],
            feedback: 'Revision accepted: Baccano! matches Flying Pussyfoot clues.'
          });
        }
        if (opts.stage === 'researcherRevision') {
          return JSON.stringify({ titles: ['Baccano!'], queries: ['Baccano!'] });
        }
        return '[]';
      },
      searchAnime: async (q) => {
        if (String(q).toLowerCase().includes('baccano')) {
          return [{
            uid: 'anilist:7701', id: 7701, source: 'anilist', title: 'Baccano!', year: 2007,
            format: 'TV', genres: ['Action', 'Mystery'], synopsis: 'Immortal alchemists aboard the Flying Pussyfoot train.',
            posterUrl: '/fallback-poster.svg', siteUrl: 'https://anilist.co/anime/7701'
          }];
        }
        return [{
          uid: 'anilist:7702', id: 7702, source: 'anilist', title: '91 Days', year: 2016,
          format: 'TV', genres: ['Drama'], synopsis: 'Prohibition-era mafia revenge story.',
          posterUrl: '/fallback-poster.svg', siteUrl: 'https://anilist.co/anime/7702'
        }];
      },
      getAnimeDetails: async (uid) => {
        if (uid === 'anilist:7701') {
          return {
            uid: 'anilist:7701', id: 7701, source: 'anilist', title: 'Baccano!', year: 2007,
            format: 'TV', genres: ['Action', 'Mystery'], synopsis: 'Immortal alchemists aboard the Flying Pussyfoot train.',
            posterUrl: '/fallback-poster.svg', siteUrl: 'https://anilist.co/anime/7701'
          };
        }
        return {
          uid: 'anilist:7702', id: 7702, source: 'anilist', title: '91 Days', year: 2016,
          format: 'TV', genres: ['Drama'], synopsis: 'Prohibition-era mafia revenge story.',
          posterUrl: '/fallback-poster.svg', siteUrl: 'https://anilist.co/anime/7702'
        };
      }
    }
  });

  const revTrace = sanitizeNoSecretsOrIps({
    query: 'Immortal gangsters on Flying Pussyfoot',
    roundsCompleted: revRes.collaborationTrace?.roundsCompleted || 0,
    stopReason: revRes.collaborationTrace?.stopReason || '',
    trace: revRes.trace || []
  });
  fs.writeFileSync(path.join(EVIDENCE_DIR, 'revision-cycle-trace.json'), JSON.stringify(revTrace, null, 2));

  console.log('EVAL_TOTALS:', JSON.stringify(evalOutput.totals));
}

main().catch((err) => {
  console.error('EVAL_FAILED:', err);
  process.exitCode = 1;
});
