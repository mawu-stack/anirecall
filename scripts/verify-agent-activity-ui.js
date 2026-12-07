// scripts/verify-agent-activity-ui.js
// Local headless Edge browser test verifying AgentActivity UI with clearly labeled mocked API responses.
// Covers: Round 1 accept, Round 2 revision->accept, deadline/API failure, deterministic fallback,
// absent trace, stale-response isolation, keyboard toggle (aria-expanded), and 375px mobile layout.

import { spawn } from 'child_process';

const EDGE_PATH = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 3099;
const TARGET_URL = `http://127.0.0.1:${PORT}`;
const DEBUG_PORT = 9229;

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.msgId = 0;
    this.pending = new Map();
  }
  async connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.onopen = () => resolve();
      this.ws.onerror = (err) => reject(err);
      this.ws.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve, reject } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) reject(msg.error);
          else resolve(msg.result);
        }
      };
    });
  }
  async send(method, params = {}) {
    const id = ++this.msgId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evaluate(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    return res?.result?.value;
  }
}

let passed = 0;
let failed = 0;
function assert(cond, msg) {
  if (cond) {
    passed++;
    console.log(`  ✓ PASS: ${msg}`);
  } else {
    failed++;
    console.error(`  ✗ FAIL: ${msg}`);
  }
}

async function run() {
  console.log('=====================================================');
  console.log('   ANIRECALL AGENT ACTIVITY UI BROWSER TESTS (MOCKED)');
  console.log('=====================================================\n');

  const serverProc = spawn('npx', ['next', 'start', '-p', String(PORT)], {
    shell: true,
    stdio: 'ignore'
  });

  // Wait for Next.js server
  let serverReady = false;
  for (let i = 0; i < 30; i++) {
    await sleep(400);
    try {
      const r = await fetch(TARGET_URL);
      if (r.ok) { serverReady = true; break; }
    } catch (e) {}
  }
  if (!serverReady) {
    console.error('Failed to start local Next.js server.');
    serverProc.kill();
    process.exit(1);
  }

  const profileDir = `${process.env.TEMP}\\edge-agent-ui-${Date.now()}`;
  const browserProc = spawn(EDGE_PATH, [
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--headless=new',
    '--disable-gpu',
    '--disable-extensions',
    '--no-first-run',
    '--no-default-browser-check',
    `--user-data-dir=${profileDir}`,
    TARGET_URL
  ]);

  let wsUrl = null;
  for (let i = 0; i < 30; i++) {
    await sleep(400);
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`);
      if (res.ok) {
        const targets = await res.json();
        const page = targets.find(t => t.type === 'page');
        if (page?.webSocketDebuggerUrl) { wsUrl = page.webSocketDebuggerUrl; break; }
      }
    } catch (e) {}
  }

  if (!wsUrl) {
    console.error('Failed to connect to headless Edge CDP.');
    browserProc.kill();
    serverProc.kill();
    process.exit(1);
  }

  const cdp = new CDPClient(wsUrl);
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await sleep(1200);

  // Install mocked window.fetch interceptor for /api/agent/recall
  await cdp.evaluate(`(() => {
    window.__mockScenario = 'round1_accept';
    const origFetch = window.fetch.bind(window);
    window.fetch = async (url, opts) => {
      if (typeof url === 'string' && url.includes('/api/agent/recall')) {
        const body = JSON.parse(opts?.body || '{}');
        const scenario = window.__mockScenario;
        const makeResp = (data, status = 200) => new Response(JSON.stringify(data), {
          status,
          headers: { 'Content-Type': 'application/json' }
        });

        if (scenario === 'stale_race') {
          if (body.mode !== 'title') {
            await new Promise(r => setTimeout(r, 250));
            return makeResp({
              success: true,
              data: {
                clues: [{ id: 'c1', category: 'scene', text: 'Old slow clue', confidence: 'sure' }],
                candidates: [{ uid: 'anilist:1', id: 1, title: 'Old Slow Anime', score: 15, matchTier: 'Strong match', matchingClues: ['Old'], conflictingClues: [], unverifiedClues: [], genres: [] }],
                reasoningSummary: 'Old slow summary',
                isDemoMode: false,
                providerStatus: 'ai_success',
                collaborationTrace: {
                  executionMode: 'multi_agent_ai',
                  stopReason: 'accepted',
                  roundsCompleted: 1,
                  totalDurationMs: 250,
                  events: [{ eventId: 'evt-old', role: 'orchestrator', round: 1, action: 'stop', toolName: null, inputSummary: 'OLD_SLOW', outputSummary: 'Old Slow Result', evidenceRefs: [], durationMs: 250 }]
                }
              }
            });
          }
          await new Promise(r => setTimeout(r, 30));
          return makeResp({
            success: true,
            data: {
              clues: [{ id: 'c2', category: 'scene', text: 'New fast clue', confidence: 'sure' }],
              candidates: [{ uid: 'anilist:2', id: 2, title: 'New Fast Anime', score: 18, matchTier: 'Strong match', matchingClues: ['New'], conflictingClues: [], unverifiedClues: [], genres: [] }],
              reasoningSummary: 'New fast summary',
              isDemoMode: false,
              providerStatus: 'ai_success',
              collaborationTrace: {
                executionMode: 'multi_agent_ai',
                stopReason: 'accepted',
                roundsCompleted: 1,
                totalDurationMs: 30,
                events: [{ eventId: 'evt-new', role: 'orchestrator', round: 1, action: 'stop', toolName: null, inputSummary: 'NEW_FAST', outputSummary: 'New Fast Result', evidenceRefs: [], durationMs: 30 }]
              }
            }
          });
        }

        if (scenario === 'api_failure') {
          return makeResp({ success: false, error: 'Simulated 504 deadline failure' }, 504);
        }

        if (scenario === 'absent_trace') {
          return makeResp({
            success: true,
            data: {
              clues: [{ id: 'c3', category: 'scene', text: 'Some clue', confidence: 'sure' }],
              candidates: [],
              reasoningSummary: 'No trace returned',
              isDemoMode: true,
              providerStatus: 'fallback_fixture'
            }
          });
        }

        if (scenario === 'fallback') {
          return makeResp({
            success: true,
            data: {
              clues: [{ id: 'c4', category: 'scene', text: 'Microwave banana', confidence: 'sure' }],
              candidates: [{ uid: 'mal:9253', id: 9253, title: 'Steins;Gate', score: 16, matchTier: 'Strong match', matchingClues: ['Microwave'], conflictingClues: [], unverifiedClues: [], genres: ['Sci-Fi'] }],
              reasoningSummary: 'Deterministic fallback mode',
              isDemoMode: true,
              providerStatus: 'missing_credentials',
              collaborationTrace: {
                executionMode: 'fallback',
                stopReason: 'missing_credentials',
                roundsCompleted: 1,
                totalDurationMs: 12,
                events: [
                  { eventId: 'evt-fb1', role: 'interpreter', round: 0, action: 'extract_clues', toolName: 'extractCluesTool', inputSummary: 'Query', outputSummary: 'Extracted 1 clue (missing_credentials)', evidenceRefs: [], durationMs: 2 },
                  { eventId: 'evt-fb2', role: 'orchestrator', round: 1, action: 'stop', toolName: null, inputSummary: '1 round', outputSummary: 'Stopped (missing_credentials)', evidenceRefs: ['mal:9253'], durationMs: 12 }
                ]
              }
            }
          });
        }

        if (scenario === 'revision_accept') {
          return makeResp({
            success: true,
            data: {
              clues: [{ id: 'c5', category: 'scene', text: 'Flying Pussyfoot train', confidence: 'sure' }],
              candidates: [{ uid: 'anilist:7701', id: 7701, title: 'Baccano!', score: 17, matchTier: 'Strong match', matchingClues: ['Flying Pussyfoot'], conflictingClues: [], unverifiedClues: [], genres: ['Action'] }],
              reasoningSummary: 'Revision succeeded',
              isDemoMode: false,
              providerStatus: 'ai_success',
              collaborationTrace: {
                executionMode: 'multi_agent_ai',
                stopReason: 'accepted',
                roundsCompleted: 2,
                totalDurationMs: 840,
                events: [
                  { eventId: 'evt-r1', role: 'reviewer', round: 1, action: 'review_evidence', toolName: 'callGemini', inputSummary: 'Reviewed 91 Days', outputSummary: 'decision=revise; 91 Days has no verified mention of train; seeking stronger evidence.', evidenceRefs: ['anilist:7702'], durationMs: 220 },
                  { eventId: 'evt-r2', role: 'researcher', round: 2, action: 'revise_search_strategy', toolName: 'generateRevisedSearchQueries', inputSummary: 'Feedback received', outputSummary: 'Proposed Baccano!', evidenceRefs: ['Baccano!'], durationMs: 180 },
                  { eventId: 'evt-r3', role: 'reviewer', round: 2, action: 'review_revision', toolName: 'callGemini', inputSummary: 'Reviewed Baccano!', outputSummary: 'decision=accept; Matches Flying Pussyfoot.', evidenceRefs: ['anilist:7701'], durationMs: 210 }
                ]
              }
            }
          });
        }

        // Default: round1_accept
        return makeResp({
          success: true,
          data: {
            clues: [{ id: 'c0', category: 'scene', text: 'Flying Pussyfoot', confidence: 'sure' }],
            candidates: [{ uid: 'anilist:7701', id: 7701, title: 'Baccano!', score: 17, matchTier: 'Strong match', matchingClues: ['Flying Pussyfoot'], conflictingClues: [], unverifiedClues: [], genres: ['Action'] }],
            reasoningSummary: 'Accepted in round 1',
            isDemoMode: false,
            providerStatus: 'ai_success',
            collaborationTrace: {
              executionMode: 'multi_agent_ai',
              stopReason: 'accepted',
              roundsCompleted: 1,
              totalDurationMs: 420,
              events: [
                { eventId: 'evt-a1', role: 'interpreter', round: 0, action: 'extract_clues', toolName: 'extractCluesTool', inputSummary: 'Query', outputSummary: 'Extracted 1 clue', evidenceRefs: [], durationMs: 110 },
                { eventId: 'evt-a2', role: 'reviewer', round: 1, action: 'review_evidence', toolName: 'callGemini', inputSummary: 'Reviewed Baccano!', outputSummary: 'decision=accept; Strong match.', evidenceRefs: ['anilist:7701'], durationMs: 150 }
              ]
            }
          }
        });
      }
      return origFetch(url, opts);
    };
  })()`);

  const triggerSearch = async (text) => {
    await cdp.evaluate(`(() => {
      const input = document.querySelector('textarea, input[type="text"]');
      const nativeSetter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set;
      nativeSetter.call(input, ${JSON.stringify(text)});
      input.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await sleep(100);
    await cdp.evaluate(`(() => {
      const btn = document.querySelector('button[type="submit"]') || Array.from(document.querySelectorAll('button')).find(b => /find anime/i.test(b.textContent));
      if (btn) btn.click();
    })()`);
    await sleep(350);
  };

  // 1. Round 1 Accept + Keyboard Toggle
  console.log('1. Mocked Round 1 Accept & Keyboard Toggle');
  await triggerSearch('Train Flying Pussyfoot');
  const r1Mode = await cdp.evaluate(`document.querySelector('[data-testid="agent-activity-mode"]')?.textContent`);
  const r1Stop = await cdp.evaluate(`document.querySelector('[data-testid="agent-activity-stop-reason"]')?.textContent`);
  const r1ExpandedBefore = await cdp.evaluate(`document.querySelector('[data-testid="agent-activity-toggle"]')?.getAttribute('aria-expanded')`);
  assert(r1Mode === 'Multi-Agent AI Collaboration', `Mode label is Multi-Agent AI Collaboration (Got: ${r1Mode})`);
  assert(r1Stop === 'Accepted by Reviewer', `Stop reason is Accepted by Reviewer (Got: ${r1Stop})`);
  assert(r1ExpandedBefore === 'false', 'Panel is collapsed by default (aria-expanded=false)');

  // Keyboard toggle via focus + Enter
  await cdp.evaluate(`document.querySelector('[data-testid="agent-activity-toggle"]').focus()`);
  await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: '\r', unmodifiedText: '\r' });
  await cdp.send('Input.dispatchKeyEvent', { type: 'char', text: '\r' });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
  await sleep(150);
  const r1ExpandedAfter = await cdp.evaluate(`document.querySelector('[data-testid="agent-activity-toggle"]')?.getAttribute('aria-expanded')`);
  const disclosureText = await cdp.evaluate(`document.querySelector('[data-testid="agent-activity-events"]')?.textContent || ''`);
  assert(r1ExpandedAfter === 'true', 'Keyboard Enter expanded panel (aria-expanded=true)');
  assert(disclosureText.includes('recorded after request completion'), 'Displays honest post-completion disclosure');

  // 2. Revision Followed by Acceptance
  console.log('\n2. Mocked Revision Followed by Acceptance');
  await cdp.evaluate(`window.__mockScenario = 'revision_accept'`);
  await triggerSearch('Immortal gangsters on Flying Pussyfoot');
  const revBadge = await cdp.evaluate(`document.querySelector('[data-testid="agent-activity-revision-badge"]')?.textContent`);
  const revEvents = await cdp.evaluate(`document.querySelector('[data-testid="agent-activity-events"]')?.textContent || ''`);
  assert(Boolean(revBadge && revBadge.includes('Revised')), `Shows revision sequence badge (Got: ${revBadge})`);
  assert(revEvents.includes('Reviewed Initial Evidence') && revEvents.includes('Revised Search Strategy') && revEvents.includes('Reviewed Revised Evidence'), 'Displays Reviewer -> Researcher Revision -> Second Review sequence');

  // 3. Deterministic Fallback
  console.log('\n3. Mocked Deterministic Fallback');
  await cdp.evaluate(`window.__mockScenario = 'fallback'`);
  await triggerSearch('Microwave banana');
  const fbMode = await cdp.evaluate(`document.querySelector('[data-testid="agent-activity-mode"]')?.textContent`);
  const fbStop = await cdp.evaluate(`document.querySelector('[data-testid="agent-activity-stop-reason"]')?.textContent`);
  assert(fbMode === 'Deterministic Fallback', `Fallback mode labeled honestly (Got: ${fbMode})`);
  assert(fbStop === 'Offline Fallback (No API Key)', `Fallback stop reason labeled honestly (Got: ${fbStop})`);

  // 4. Absent Trace
  console.log('\n4. Absent Trace Handling');
  await cdp.evaluate(`window.__mockScenario = 'absent_trace'`);
  await triggerSearch('Some clue');
  const absentText = await cdp.evaluate(`document.querySelector('[data-testid="agent-activity-absent"]')?.textContent`);
  assert(Boolean(absentText && absentText.includes('unavailable')), 'Gracefully handles absent trace without fabricating events');

  // 5. API / Deadline Failure
  console.log('\n5. API / Deadline Failure');
  await cdp.evaluate(`
    const newBtn = Array.from(document.querySelectorAll('button')).find(b => /new search/i.test(b.textContent));
    if (newBtn) newBtn.click();
  `);
  await sleep(100);
  await cdp.evaluate(`window.__mockScenario = 'api_failure'`);
  await triggerSearch('Failing query');
  const errPanelAbsent = await cdp.evaluate(`!document.querySelector('[data-testid="agent-activity-panel"]')`);
  const errVisible = await cdp.evaluate(`document.body.innerText.includes('504') || document.body.innerText.includes('deadline')`);
  assert(errPanelAbsent, 'Clears trace panel on API failure');
  assert(errVisible, 'Displays API failure alert');

  // 6. Stale-Response Isolation (slow initial search superseded by mode-switch new search)
  console.log('\n6. Stale-Response Isolation');
  await cdp.evaluate(`window.__mockScenario = 'round1_accept'`);
  await triggerSearch('Setup active clues');
  await cdp.evaluate(`window.__mockScenario = 'stale_race'`);
  await cdp.evaluate(`(() => {
    const input = document.querySelector('textarea, input[type="text"]');
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set;
    const findBtn = document.querySelector('button[type="submit"]') || Array.from(document.querySelectorAll('button')).find(b => /find anime/i.test(b.textContent));
    setter.call(input, 'OLD_SLOW query');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    setTimeout(() => {
      findBtn.click();
      setTimeout(() => {
        // Trigger a new search via Exact Title mode toggle while OLD_SLOW is still in-flight
        const titleModeBtn = Array.from(document.querySelectorAll('button')).find(b => /exact title/i.test(b.textContent));
        if (titleModeBtn) titleModeBtn.click();
      }, 30);
    }, 10);
  })()`);
  await sleep(550);
  await cdp.evaluate(`(() => {
    const t = document.querySelector('[data-testid="agent-activity-toggle"]');
    if (t && t.getAttribute('aria-expanded') === 'false') t.click();
  })()`);
  await sleep(150);
  const raceEvents = await cdp.evaluate(`document.querySelector('[data-testid="agent-activity-events"]')?.textContent || ''`);
  assert(raceEvents.includes('New Fast Result') && !raceEvents.includes('Old Slow Result'), 'Stale slow response did not overwrite newer search trace');

  // 7. Mobile Layout Check (375x812)
  console.log('\n7. Mobile Layout (375x812)');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
  await sleep(200);
  const mobileOverflow = await cdp.evaluate(`document.documentElement.scrollWidth > window.innerWidth`);
  assert(mobileOverflow === false, 'No horizontal overflow on 375px mobile viewport');

  // Preserve Developer Credits check
  const hasCredits = await cdp.evaluate(`document.body.innerText.includes('Developed by Mawutorwu Klu and Skythen Therlonge.')`);
  assert(hasCredits, 'Developer credits preserved in footer');

  browserProc.kill();
  serverProc.kill();

  console.log('\n=====================================================');
  console.log(`MOCKED UI BROWSER TESTS: ${passed + failed} | PASSED: ${passed} | FAILED: ${failed}`);
  console.log('=====================================================\n');
  if (failed > 0) process.exit(1);
}

run().catch(err => {
  console.error('Fatal UI test error:', err);
  process.exit(1);
});
