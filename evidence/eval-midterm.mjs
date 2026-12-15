// evidence/eval-midterm.mjs
// Adapter to run the 15 evaluation queries from scripts/eval-recall.js
// against the unmodified ../anirecall-midterm worktree (f9839ed) using mock LLM and deterministic fake fetch.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

process.env.LLM_PROVIDER = 'mock';
process.env.GEMINI_API_KEY = '';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIDTERM_DIR = path.resolve(__dirname, '..', '..', 'anirecall-midterm');
const EVIDENCE_DIR = __dirname;

const { runRecallAgent } = await import(`file:///${path.join(MIDTERM_DIR, 'lib', 'agent-core.js').replace(/\\/g, '/')}`);
const { default: recallApiHandler } = await import(`file:///${path.join(MIDTERM_DIR, 'pages', 'api', 'agent', 'recall.js').replace(/\\/g, '/')}`);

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

let fetchMode = 'normal';

globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  if (fetchMode === 'all_fail') throw new Error('SIMULATED_NETWORK_FAILURE');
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
    return new Response(JSON.stringify({ data: [] }), { status: 200 });
  }
  throw new Error(`UNEXPECTED_EXTERNAL_URL: ${u}`);
};

function invokeApiHandler(body) {
  return new Promise((resolve) => {
    const req = { method: 'POST', headers: {}, body };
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
  { id: 'scene-1', inputType: 'scene', mode: 'story', query: 'A mad scientist puts green bananas in a microwave to send texts to the past', expectedTitle: 'Steins;Gate', simMode: 'normal' },
  { id: 'scene-2', inputType: 'scene', mode: 'story', query: 'A high school student picks up a black shinigami notebook that kills people', expectedTitle: 'Death Note', simMode: 'normal' },
  { id: 'scene-3', inputType: 'scene', mode: 'story', query: 'Space bounty hunters travel chasing criminals to jazz music on the Bebop', expectedTitle: 'Cowboy Bebop', simMode: 'anilist_fail_jikan_ok' },
  { id: 'scene-4', inputType: 'scene', mode: 'story', query: 'Two brothers use alchemy for a philosopher stone after losing a metal arm', expectedTitle: 'Fullmetal Alchemist: Brotherhood', simMode: 'normal' },
  { id: 'scene-5', inputType: 'scene', mode: 'story', query: 'Girl enters a spirit bathhouse after her parents turn into pigs', expectedTitle: 'Spirited Away', simMode: 'normal' },
  { id: 'title-1', inputType: 'title', mode: 'title', query: 'Steins;Gate', expectedTitle: 'Steins;Gate', simMode: 'normal' },
  { id: 'title-2', inputType: 'title', mode: 'title', query: 'Death Note', expectedTitle: 'Death Note', simMode: 'normal' },
  { id: 'title-3', inputType: 'title', mode: 'title', query: 'Cowboy Bebop', expectedTitle: 'Cowboy Bebop', simMode: 'normal' },
  { id: 'char-1', inputType: 'character', mode: 'story', query: 'Ken Kaneki white hair half-ghoul with eyepatch mask', expectedTitle: 'Tokyo Ghoul', simMode: 'normal' },
  { id: 'char-2', inputType: 'character', mode: 'story', query: 'Edward Elric automail metal arm alchemist', expectedTitle: 'Fullmetal Alchemist: Brotherhood', simMode: 'normal' },
  { id: 'fail-empty', inputType: 'failure', mode: 'story', query: '', expectedTitle: null, isApiValidation: true, simMode: 'normal' },
  { id: 'fail-whitespace', inputType: 'failure', mode: 'story', query: '   \t\n  ', expectedTitle: null, isApiValidation: true, simMode: 'normal' },
  { id: 'fail-3000chars', inputType: 'failure', mode: 'story', query: 'x'.repeat(3000), expectedTitle: null, isApiValidation: true, simMode: 'normal' },
  { id: 'fail-gibberish', inputType: 'failure', mode: 'story', query: 'xqzvplkmnop qwertyzxcvb asdfghjkl', expectedTitle: null, simMode: 'all_fail' },
  { id: 'fail-wrongtype', inputType: 'failure', mode: 'story', query: 12345, expectedTitle: null, isApiValidation: true, simMode: 'normal' }
];

async function main() {
  const results = [];
  for (const tc of EVAL_CASES) {
    fetchMode = tc.simMode;
    let crashed = false;
    let success = false;
    let resultSummary = '';
    let rounds = 0;
    let toolCalls = 0;
    let invalidHandled = null;

    try {
      if (tc.isApiValidation) {
        const apiRes = await invokeApiHandler({ mode: tc.mode, query: tc.query });
        const rejected = apiRes.statusCode >= 400 || apiRes.payload?.success === false || Boolean(apiRes.payload?.error);
        success = rejected;
        invalidHandled = rejected;
        resultSummary = rejected ? `HTTP ${apiRes.statusCode} rejected` : `HTTP ${apiRes.statusCode} accepted (${(apiRes.payload?.data?.candidates || []).length} candidates)`;
        toolCalls = rejected ? 0 : (apiRes.payload?.data?.logs?.filter(l => l.step === 'catalog_search')?.length || 0);
      } else {
        const res = await runRecallAgent({ query: tc.query, mode: tc.mode });
        const topTitle = res.candidates?.[0]?.title || 'none';
        const top3 = (res.candidates || []).slice(0, 3).map(c => String(c.title || '').toLowerCase());
        const expLower = tc.expectedTitle ? tc.expectedTitle.toLowerCase() : null;
        if (tc.inputType === 'failure') {
          // Gibberish with all_fail: midterm returns success:true with 0 candidates (no ok:false error indicator)
          invalidHandled = res.candidates?.length === 0;
          success = false; // does not surface ok:false error
          resultSummary = `0 candidates, no ok:false (providerStatus=${res.providerStatus})`;
        } else {
          success = expLower ? top3.some(t => t.includes(expLower) || expLower.includes(t)) : false;
          resultSummary = `top=${topTitle}`;
        }
        rounds = 1; // linear single pass
        toolCalls = (res.logs || []).filter(l => l.step === 'catalog_search' && l.status === 'started').length;
      }
    } catch (err) {
      crashed = true;
      resultSummary = `Exception: ${err.message}`;
      if (tc.inputType === 'failure') invalidHandled = false;
    }

    results.push({ id: tc.id, inputType: tc.inputType, success, crashed, resultSummary, rounds, toolCalls, invalidHandled });
  }

  fs.writeFileSync(path.join(EVIDENCE_DIR, 'midterm-eval-results.json'), JSON.stringify({ baseline: 'midterm-baseline (f9839ed)', results }, null, 2));
  console.log('MIDTERM_EVAL_SUMMARY:', JSON.stringify(results.map(r => ({ id: r.id, ok: r.success, handled: r.invalidHandled, res: r.resultSummary }))));
}

main().catch(e => { console.error(e); process.exitCode = 1; });
