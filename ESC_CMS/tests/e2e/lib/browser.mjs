// Small headless-browser driver over the Chrome DevTools protocol (Edge or Chrome).
// Used by the e2e tests; needs Node 22+ or `node --experimental-websocket`.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CANDIDATES = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];

export async function startBrowser({ width = 1440, height = 1000 } = {}) {
  const exe = process.env.BROWSER ?? CANDIDATES.find((p) => fs.existsSync(p));
  if (!exe) throw new Error('No Edge/Chrome found; set BROWSER to its path');
  const port = 9300 + Math.floor(Math.random() * 600);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'esc-e2e-'));
  const proc = spawn(exe, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--no-first-run', `--window-size=${width},${height}`, 'about:blank'], { stdio: 'ignore' });

  let targets = [];
  for (let i = 0; i < 100 && !targets.some((t) => t.type === 'page'); i++) {
    try { targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); } catch { await sleep(200); }
  }
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));

  let seq = 0;
  const pending = new Map();
  /** Console errors, uncaught exceptions and HTTP 4xx/5xx responses, in order. */
  const problems = [];
  /** Text of every alert/confirm/prompt shown (all are accepted). */
  const dialogs = [];
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method === 'Page.javascriptDialogOpening') {
      dialogs.push(m.params.message);
      ws.send(JSON.stringify({ id: ++seq + 1e6, method: 'Page.handleJavaScriptDialog', params: { accept: true, promptText: '' } }));
    }
    if (m.method === 'Runtime.exceptionThrown') problems.push('EXCEPTION ' + m.params.exceptionDetails.exception?.description?.split('\n')[0]);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('CONSOLE ' + m.params.args.map((a) => a.value ?? a.description).join(' '));
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400 && !/favicon/.test(m.params.response.url)) {
      problems.push(`HTTP ${m.params.response.status} ${m.params.response.url}`);
    }
  });
  const send = (method, params = {}) => new Promise((r) => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });

  const b = {
    send, problems, dialogs, sleep,
    async js(expr) {
      const r = await Promise.race([
        send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }),
        sleep(15000).then(() => { throw new Error('Browser did not answer within 15 s: ' + expr.slice(0, 120)); }),
      ]);
      if (r.result?.exceptionDetails) throw new Error('JS: ' + (r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text));
      return r.result?.result?.value;
    },
    async open(url, wait = 1200) { await send('Page.navigate', { url }); await sleep(wait); },
    async reload(wait = 1500) { await send('Page.reload'); await sleep(wait); },
    block: (urls) => send('Network.setBlockedURLs', { urls }),
    viewport: (w, h, mobile = false) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: mobile ? 2 : 1, mobile }),
    async shot(dir, name) {
      if (!dir) return;
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(dir, `${name}.png`), Buffer.from(r.result.data, 'base64'));
    },
    /** Sets a field the way typing would (works for React-controlled inputs too). */
    fill: (selector, value) => b.js(`(() => { const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) throw new Error('No element ' + ${JSON.stringify(selector)});
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, el.type === 'checkbox' ? 'checked' : 'value').set.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('click', { bubbles: true })); return true; })()`),
    /** Clicks the first element matching the selector whose text contains `text`. */
    click: (selector, text = '') => b.js(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(selector)})]
      .find(e => e.textContent.includes(${JSON.stringify(text)}) && !e.disabled);
      if (!el) throw new Error('Nothing to click: ' + ${JSON.stringify(selector + ' ' + text)});
      el.click(); return true; })()`),
    text: (selector) => b.js(`document.querySelector(${JSON.stringify(selector)})?.innerText ?? null`),
    /** Waits until the expression is truthy; returns its value. */
    async waitFor(expr, timeout = 6000, what = expr) {
      const end = Date.now() + timeout;
      for (;;) {
        // Elements cannot be returned by value, so they count as `true`.
        const v = await b.js(`(() => { const v = (${expr}); return v instanceof Node ? true : v; })()`).catch(() => null);
        if (v) return v;
        if (Date.now() > end) throw new Error('Timed out waiting for: ' + what);
        await sleep(150);
      }
    },
    /** Chooses local files for an <input type=file>. */
    async setFiles(selector, files) {
      const { result: { root } } = await send('DOM.getDocument', { depth: -1 });
      const { result: { nodeId } } = await send('DOM.querySelector', { nodeId: root.nodeId, selector });
      await send('DOM.setFileInputFiles', { nodeId, files });
    },
    async close() {
      ws.close();
      proc.kill();
      await sleep(500);
      try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* Windows may still hold a lock */ }
    },
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable'); await send('DOM.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  return b;
}

/** Runs named checks, collecting PASS/FAIL lines. Unexpected browser problems fail the check. */
export function checklist(browser, { ignore = [] } = {}) {
  const results = [];
  return {
    results,
    async step(name, fn, { allow = [] } = {}) {
      if (process.env.E2E_VERBOSE) console.error('… ' + name);
      const before = browser.problems.length;
      try {
        await fn();
        const fresh = browser.problems.slice(before).filter((p) => ![...ignore, ...allow].some((re) => re.test(p)));
        if (fresh.length) throw new Error('Browser problems:\n' + fresh.join('\n'));
        results.push(`PASS  ${name}`);
      } catch (e) {
        results.push(`FAIL  ${name}\n      ${String(e.message).split('\n').slice(0, 12).join('\n      ')}`);
      }
    },
    report() {
      console.log(results.join('\n'));
      return results.some((r) => r.startsWith('FAIL')) ? 1 : 0;
    },
  };
}
