/* e2e.js — headless Chrome smoke test over CDP.
 * Covers: home render, local game (board -> question -> reveal -> judge -> result -> ended),
 * room creation, second player joining by code, host start, remote answer, result sync.
 * Run: node scripts/e2e.js
 */
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
];
const CHROME = CHROME_CANDIDATES.find(p => fs.existsSync(p));
if (!CHROME) { console.error('no chrome/edge found'); process.exit(1); }

const PORT = 4173 + Math.floor(Math.random() * 200);
const DBG = 9400 + Math.floor(Math.random() * 300);
const BASE = 'http://localhost:' + PORT;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let failures = 0;
function check(name, ok, extra) {
  if (ok) console.log('  PASS ' + name);
  else { failures++; console.error('  FAIL ' + name + (extra ? ' — ' + extra : '')); }
}

class Page {
  constructor(ws) { this.ws = ws; this.id = 0; this.pending = new Map(); this.exceptions = []; }
  static async connect(wsUrl) {
    const ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = (e) => rej(new Error('ws error')); });
    const p = new Page(ws);
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && p.pending.has(msg.id)) { const { res, rej } = p.pending.get(msg.id); p.pending.delete(msg.id); msg.error ? rej(new Error(msg.error.message)) : res(msg.result); }
      else if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails;
        p.exceptions.push((d.exception && d.exception.description) || d.text || 'exception');
      }
    };
    await p.send('Page.enable');
    await p.send('Runtime.enable');
    return p;
  }
  send(method, params) {
    return new Promise((res, rej) => {
      const id = ++this.id;
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params: params || {} }));
      setTimeout(() => { if (this.pending.has(id)) { this.pending.delete(id); rej(new Error('cdp timeout: ' + method)); } }, 20000);
    });
  }
  async goto(url) {
    await this.send('Page.navigate', { url });
    await sleep(600);
  }
  async ev(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('eval exception: ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text));
    return r.result ? r.result.value : undefined;
  }
  async waitFor(expr, timeout, label) {
    const start = Date.now();
    while (Date.now() - start < (timeout || 8000)) {
      try { if (await this.ev(expr)) return true; } catch (e) {}
      await sleep(150);
    }
    throw new Error('waitFor timed out: ' + (label || expr));
  }
  click(sel) { return this.ev('(function(){var e=document.querySelector(' + JSON.stringify(sel) + '); if(!e) return false; e.click(); return true;})()'); }
  text(sel) { return this.ev('(function(){var e=document.querySelector(' + JSON.stringify(sel) + '); return e ? e.innerText : "";})()'); }
  close() { try { this.ws.close(); } catch (e) {} }
}

(async () => {
  const server = spawn(process.execPath, [path.join(__dirname, 'serve.js'), String(PORT)], { stdio: 'ignore' });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'qa3da-chrome-'));
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + DBG, '--remote-allow-origins=*', '--user-data-dir=' + profile,
    '--window-size=430,900', 'about:blank'
  ], { stdio: 'ignore' });

  const cleanup = () => {
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) {}
  };

  try {
    // wait for CDP
    let version = null;
    for (let i = 0; i < 60 && !version; i++) {
      try { version = await (await fetch('http://127.0.0.1:' + DBG + '/json/version')).json(); } catch (e) { await sleep(250); }
    }
    if (!version) throw new Error('chrome CDP never came up');

    const newPage = async () => {
      const r = await fetch('http://127.0.0.1:' + DBG + '/json/new?about:blank', { method: 'PUT' });
      const info = await r.json();
      return Page.connect(info.webSocketDebuggerUrl);
    };

    /* ---------- local game ---------- */
    console.log('home + language:');
    const a = await newPage();
    await a.goto(BASE + '/');
    check('home renders', (await a.ev('document.querySelectorAll("#view .mode").length')) === 3);
    check('title ok', (await a.ev('document.title')).includes('قعدة'));
    check('stats show 48 categories', (await a.ev('document.body.innerText')).includes('48'));
    check('every mode has art icon', (await a.ev('document.querySelectorAll(".mode-ico").length')) === 3);

    // language cycle: mix -> en -> ar -> mix
    check('default lang is mix (rtl)', (await a.ev('document.documentElement.dataset.lang')) === 'mix' && (await a.ev('document.documentElement.dir')) === 'rtl');
    await a.click('[data-act="lang"]');
    check('lang cycles to en (ltr)', (await a.ev('document.documentElement.dataset.lang')) === 'en' && (await a.ev('document.documentElement.dir')) === 'ltr');
    check('english UI renders', (await a.ev('document.body.innerText')).includes('Play locally'));
    await a.click('[data-act="lang"]');
    check('lang cycles to ar', (await a.ev('document.documentElement.dataset.lang')) === 'ar' && (await a.ev('document.documentElement.dir')) === 'rtl');
    await a.click('[data-act="lang"]');
    check('lang back to mix', (await a.ev('document.documentElement.dataset.lang')) === 'mix');

    console.log('local game:');
    await a.click('[data-act="start-local"]');
    await a.waitFor('!!document.querySelector("[data-act=setup-start]")', 5000, 'setup view');
    check('setup view renders', true);
    check('per-team options offer big counts', (await a.ev('document.querySelectorAll(".seg-wrap button").length')) >= 7);
    check('category picker shows art', (await a.ev('document.querySelectorAll(".cat-pick .mini-motif").length')) > 0);
    await a.click('[data-act="cats-rand"]');
    await sleep(200);
    check('start enabled after quick pick', !(await a.ev('document.querySelector("[data-act=setup-start]").disabled')));
    await a.click('[data-act="setup-start"]');
    await a.waitFor('document.querySelectorAll(".board-grid .tile").length > 0', 5000, 'board');
    check('board tiles rendered', (await a.ev('document.querySelectorAll(".board-grid .tile").length')) > 0);
    check('board tiles have SVG motifs', (await a.ev('document.querySelectorAll(".tile .tile-motif").length')) > 0);

    let ended = false;
    for (let step = 0; step < 30 && !ended; step++) {
      await a.click('.board-grid .tile:not([disabled])');
      await a.waitFor('!!document.querySelector(".q-text")', 5000, 'question');
      if (step === 0) {
        check('question has image art (data-uri svg)', (await a.ev('(document.querySelector(".q-art")||{}).src||""')).startsWith('data:image/svg+xml'));
        check('question shows difficulty level + points', (await a.ev('!!document.querySelector(".tag-level")')));
      }
      await a.click('[data-act="reveal"]');
      await a.waitFor('!document.querySelector(".answer-reveal").classList.contains("hidden")', 3000, 'answer reveal');
      await a.click('[data-act="judge"][data-v="1"]');
      await a.waitFor('!!document.querySelector(".result-card")', 5000, 'result');
      await a.click('[data-act="next"]');
      await sleep(200);
      ended = await a.ev('!!document.querySelector(".end-card")');
    }
    check('local game reaches end screen', ended);
    check('end screen has winner text', /كسب|تعادل|wins|Tie/.test(await a.ev('document.body.innerText')));
    check('no js exceptions (local)', a.exceptions.length === 0, a.exceptions.join(' | '));
    a.close();

    /* ---------- room flow ---------- */
    console.log('room flow:');
    const host = await newPage();
    await host.goto(BASE + '/');
    await host.click('[data-act="create-room"]');
    await host.waitFor('!!document.querySelector(".code-big")', 20000, 'room code');
    const code = (await host.text('.code-big')).trim();
    check('room created with 4-char code', /^[A-Z0-9]{4}$/.test(code), 'got: ' + code);
    await host.waitFor('document.querySelector("#connChip.online") !== null', 20000, 'host online');
    check('host connected to broker', true);

    const client = await newPage();
    await client.goto(BASE + '/?r=' + code);
    check('join screen prefilled from link', (await client.ev('document.querySelector("[data-bind=join-code]").value')) === code);
    await client.ev('(function(){var e=document.querySelector("[data-bind=join-name]"); e.value="أحمد"; e.dispatchEvent(new Event("input",{bubbles:true}));})()');
    await client.click('[data-act="join-submit"]');
    await client.waitFor('!!document.querySelector(".code-big") && !!document.querySelector(".players")', 20000, 'client lobby');
    await host.waitFor('document.querySelector(".players").innerText.includes("أحمد")', 15000, 'host sees player');
    check('client joined, host sees player name', true);
    check('client online chip', await client.ev('!!document.querySelector("#connChip.online")'));

    await host.click('[data-act="room-start"]');
    await host.waitFor('document.querySelectorAll(".board-grid .tile").length > 0', 8000, 'host board');
    await client.waitFor('document.querySelectorAll(".board-grid .tile").length > 0', 15000, 'client board');
    check('both screens on board', true);

    await host.click('.board-grid .tile:not([disabled])');
    await host.waitFor('!!document.querySelector(".q-text")', 5000, 'host question');
    await client.waitFor('!!document.querySelector(".q-text")', 15000, 'client question');
    check('question synced to client', true);
    check('client sees answer options (2 or 4)', (await client.ev('document.querySelectorAll(".option").length')) >= 2);
    check('client sees question art', (await client.ev('(document.querySelector(".q-art")||{}).src||""')).startsWith('data:image/svg+xml'));

    const clientCanAnswer = await client.ev('document.querySelectorAll(".option:not([disabled])").length > 0');
    check('client on active team can answer', clientCanAnswer);
    if (clientCanAnswer) {
      await client.click('.option:not([disabled])');
      await host.waitFor('!!document.querySelector(".result-card")', 10000, 'host result after client answer');
      await client.waitFor('!!document.querySelector(".result-card")', 10000, 'client result');
      check('answer resolved and synced both ways', true);
      await host.click('[data-act="next"]');
      await host.waitFor('document.querySelectorAll(".board-grid .tile").length > 0', 5000, 'host board 2');
      await client.waitFor('document.querySelectorAll(".board-grid .tile").length > 0', 8000, 'client board 2');
      check('next question synced', true);
    }
    check('no js exceptions (host)', host.exceptions.length === 0, host.exceptions.join(' | '));
    check('no js exceptions (client)', client.exceptions.length === 0, client.exceptions.join(' | '));
    host.close(); client.close();
  } catch (e) {
    failures++;
    console.error('E2E ERROR: ' + (e && e.message || e));
  } finally {
    cleanup();
  }

  if (failures) { console.error('\n' + failures + ' failure(s)'); process.exit(1); }
  console.log('\ne2e: all checks passed');
})();
