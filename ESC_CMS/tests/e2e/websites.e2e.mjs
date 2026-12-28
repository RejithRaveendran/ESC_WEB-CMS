// End-to-end test: both websites driven by ESC Content Studio, in a real (headless) browser.
//
// Needs, running locally:
//   CMS   http://localhost:8080   php -S localhost:8080 -t public backend/dev-router.php
//   ESC   http://localhost:8081   (in ESC_Website/ESC_Complete_Website) php -S localhost:8081
//   DVGW  http://localhost:5173   (in ESC_DVGW, with frontend/.env.local from .env.example) npm run dev:web
// and an administrator account (E2E_EMAIL / E2E_PASSWORD). Set PHP_BIN if php is not on PATH.
//
// Run: node --experimental-websocket tests/e2e/websites.e2e.mjs      (Node 22+: no flag needed)
// Other servers (e.g. tests/bigrock-sim): set E2E_CMS, E2E_ESC, E2E_DVGW and E2E_RESET_CMD.
// Browser: Microsoft Edge or Chrome via the DevTools protocol; set BROWSER to its path if needed.
// The test reverts every change it makes to the content.

import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const CMS = process.env.E2E_CMS ?? 'http://localhost:8080/';
const ESC = process.env.E2E_ESC ?? 'http://localhost:8081/';
const DVGW = process.env.E2E_DVGW ?? 'http://localhost:5173/';
const DVGW_CONTENT = `*${new URL(DVGW).host}/content/*`;
// Command that clears the CMS form/login limits (the simulation runs it inside the container).
const RESET_LIMITS = process.env.E2E_RESET_CMD ?? `"${process.env.PHP_BIN ?? 'php'}" backend/cli.php clear-rate-limits`;
const EMAIL = process.env.E2E_EMAIL ?? 'admin@esc.local';
const PASSWORD = process.env.E2E_PASSWORD ?? 'EscAdmin2026';
const BROWSER = process.env.BROWSER ?? [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((p) => fs.existsSync(p));
const SHOTS = process.env.E2E_SCREENSHOTS; // optional folder for screenshots
const PORT = 9300 + Math.floor(Math.random() * 500);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- browser plumbing (DevTools protocol)

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'esc-e2e-'));
const browser = spawn(BROWSER, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', '--window-size=1440,1000', 'about:blank'], { stdio: 'ignore' });
let targets = [];
for (let i = 0; i < 100 && !targets.some((t) => t.type === 'page'); i++) {
  try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); } catch { await sleep(200); }
}
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));

let seq = 0;
const pending = new Map();
const problems = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Page.javascriptDialogOpening') ws.send(JSON.stringify({ id: 999999, method: 'Page.handleJavaScriptDialog', params: { accept: true } }));
  if (m.method === 'Runtime.exceptionThrown') problems.push('EXCEPTION ' + m.params.exceptionDetails.exception?.description?.split('\n')[0]);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push('CONSOLE ' + m.params.args.map((a) => a.value ?? a.description).join(' '));
  if (m.method === 'Network.responseReceived' && m.params.response.status >= 400 && !/favicon/.test(m.params.response.url)) problems.push(`HTTP ${m.params.response.status} ${m.params.response.url}`);
});
const send = (method, params = {}) => new Promise((r) => { const id = ++seq; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const js = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error('JS: ' + (r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text));
  return r.result?.result?.value;
};
const open = async (url, wait = 1200) => { await send('Page.navigate', { url }); await sleep(wait); };
const block = (urls) => send('Network.setBlockedURLs', { urls });
const shot = async (name) => {
  if (!SHOTS) return;
  const r = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(SHOTS, `${name}.png`), Buffer.from(r.result.data, 'base64'));
};
/** Sets a form field the way typing would (works for React-controlled inputs too). */
const fill = (selector, value) => js(`(() => { const el = document.querySelector(${JSON.stringify(selector)});
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)});
  el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);

// CMS API calls run inside the CMS page (same origin, session cookie + CSRF token).
let csrf = '';
async function cms(method, url, body) {
  if (!(await js('location.href')).startsWith(CMS)) { await open(CMS, 600); }
  if (!csrf) csrf = (await js(`fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: ${JSON.stringify(JSON.stringify({ email: EMAIL, password: PASSWORD }))} }).then(r => r.json())`)).csrf;
  return js(`fetch('/api${url}', { method: '${method}', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': ${JSON.stringify(csrf)} }, body: ${body ? JSON.stringify(JSON.stringify(body)) : 'undefined'} }).then(async r => ({ status: r.status, body: await r.json() }))`);
}

// ---------------------------------------------------------------- page snapshots, as a visitor sees them

const GRID = `[...document.querySelectorAll('#newsArticlesGrid .news-article-card')].map(c => ({
  id: c.querySelector('.modal-open-btn')?.dataset.article, title: c.querySelector('.card-title')?.innerText.trim(),
  label: c.querySelector('.badge-tag-rose')?.innerText.trim(), date: c.querySelector('.card-pub-date')?.innerText.trim(),
  iso: c.querySelector('time')?.getAttribute('datetime'), summary: c.querySelector('.card-description')?.innerText.trim(),
  sample: c.classList.contains('is-sample'), sampleBadge: !!c.querySelector('.badge-sample'),
  author: c.querySelector('.insight-author-name')?.innerText.trim() ?? null,
  authorPlaceholder: c.querySelector('.insight-author-name')?.classList.contains('is-placeholder') ?? null,
  img: c.querySelector('img')?.getAttribute('src'), more: c.querySelector('.modal-open-btn')?.innerText.trim() }))`;
const HOME = `[...document.querySelectorAll('.news-marquee .news-track > .news-card:not([aria-hidden])')].map(c => ({
  meta: c.querySelector('.news-meta span')?.innerText.trim(), date: c.querySelector('time')?.innerText.trim(),
  title: c.querySelector('h3')?.innerText.trim(), summary: c.querySelector('p')?.innerText.trim(), href: c.querySelector('a')?.getAttribute('href') }))`;
const MAIN = `document.querySelector('main')?.innerText`;

async function snapshot(url, expr, { withoutCms = false, lang = 'en' } = {}) {
  await block(withoutCms ? ['*/cms-data/*'] : []);
  await open(url);
  if (lang !== 'en') { await js(`document.querySelector('[data-lang="${lang}"]')?.click()`); await sleep(300); }
  const value = await js(expr);
  await js(`localStorage.removeItem('escLang')`);
  await block([]);
  return value;
}

const results = [];
async function step(name, fn) {
  const before = problems.length;
  try {
    await fn();
    const fresh = problems.slice(before).filter((p) => !/cms-data|\/content\/|\/api\/public\/forms/.test(p));
    if (fresh.length) throw new Error('Browser problems:\n' + fresh.join('\n'));
    results.push(`PASS  ${name}`);
  } catch (e) {
    results.push(`FAIL  ${name}\n      ${e.message.split('\n').slice(0, 12).join('\n      ')}`);
  }
}

await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });

// ---------------------------------------------------------------- 1. ESC site: every page loads cleanly

const pages = (await (await fetch(ESC)).text()).length ? fs.readdirSync(path.resolve(process.env.ESC_DIR ?? '../ESC_Website/ESC_Complete_Website')).filter((f) => f.endsWith('.html')) : [];
await step(`all ${pages.length} ESC pages load without errors (CSS, JS, images)`, async () => {
  assert.ok(pages.length >= 15, 'set ESC_DIR to the ESC_Complete_Website folder');
  for (const p of pages) {
    await open(ESC + p, 900);
    const styled = await js(`getComputedStyle(document.body).fontFamily !== '' && document.styleSheets.length > 0 && [...document.styleSheets].some(s => (s.href || '').includes('css/styles.css'))`);
    assert.ok(styled || p === 'news-and-blogs.html', `${p}: stylesheet not loaded`);
  }
});

// ---------------------------------------------------------------- 2. CMS-built cards equal the hand-written HTML

for (const page of ['news.html', 'insights.html']) {
  for (const lang of ['en', 'de']) {
    await step(`${page} (${lang}): cards from the CMS match the original HTML`, async () => {
      const original = await snapshot(ESC + page, GRID, { withoutCms: true, lang });
      const fromCms = await snapshot(ESC + page, GRID, { lang });
      assert.equal(fromCms.length, 10);
      assert.deepEqual(fromCms, original);
    });
  }
}
await step('homepage "Latest from ESC" from the CMS matches the original HTML (EN + DE)', async () => {
  for (const lang of ['en', 'de']) {
    assert.deepEqual(await snapshot(ESC + 'index.html', HOME, { lang }), await snapshot(ESC + 'index.html', HOME, { withoutCms: true, lang }));
  }
});
await step('careers and Technology & Innovation pages show the same content from the CMS', async () => {
  for (const p of ['careers.html', 'innovation.html']) assert.equal(await snapshot(ESC + p, MAIN), await snapshot(ESC + p, MAIN, { withoutCms: true }));
});
await step('article pop-up opens from ?article= links', async () => {
  await open(ESC + 'insights.html?article=sap-ai');
  assert.equal(await js(`document.querySelector('#articleModal[open] .modal-title')?.innerText`), 'Integrating AI into SAP Business Workflows');
});

// ---------------------------------------------------------------- 3. Publishing in the CMS changes the websites

await step('a new article published in the CMS appears first on News and the homepage (EN + DE); unpublished it disappears', async () => {
  const created = await cms('POST', '/collections/esc_news/entries', { slug: 'e2e-article', data: {
    section: 'news', date: '2099-01-01', title: { en: 'E2E article', de: 'E2E-Artikel' }, label: { en: 'Test', de: 'Test' },
    summary: { en: 'Created by the end-to-end test.', de: 'Vom End-to-End-Test erstellt.' }, image: 'assets/ISMS.jpg',
    tag: { en: 'News · Test', de: 'News · Test' }, body: { en: '<p>Body</p>', de: '<p>Text</p>' }, sample: false } });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  const id = created.body.entry.id;
  try {
    assert.ok(!(await snapshot(ESC + 'news.html', GRID)).some((c) => c.id === 'e2e-article'), 'a draft must not be on the website');
    assert.equal((await cms('POST', `/entries/${id}/publish`)).body.website.ok, true);
    assert.equal((await snapshot(ESC + 'news.html', GRID))[0].id, 'e2e-article');
    assert.equal((await snapshot(ESC + 'news.html', GRID, { lang: 'de' }))[0].title, 'E2E-Artikel');
    assert.equal((await snapshot(ESC + 'index.html', HOME))[0].href, 'news.html?article=e2e-article');
    await cms('POST', `/entries/${id}/unpublish`);
    assert.ok(!(await snapshot(ESC + 'news.html', GRID)).some((c) => c.id === 'e2e-article'));
  } finally {
    await cms('DELETE', `/entries/${id}`);
  }
});
await step('a DVGW FAQ edited in the CMS changes on the DVGW site; the site still works without CMS files', async () => {
  const list = await cms('GET', '/collections/dvgw_faqs/entries');
  const faq = (await cms('GET', `/entries/${list.body.items[0].id}`)).body.entry;
  try {
    await cms('PUT', `/entries/${faq.id}`, { slug: faq.slug, data: { ...faq.data, q: 'What is DVGW? (E2E)' }, updatedAt: faq.updatedAt });
    await cms('POST', `/entries/${faq.id}/publish`);
    await open(DVGW + 'faq', 2500);
    assert.match(await js(MAIN), /What is DVGW\? \(E2E\)/);
  } finally {
    const now = (await cms('GET', `/entries/${faq.id}`)).body.entry;
    await cms('PUT', `/entries/${faq.id}`, { slug: faq.slug, data: faq.data, updatedAt: now.updatedAt });
    await cms('POST', `/entries/${faq.id}/publish`);
  }
  await block([DVGW_CONTENT]);
  await open(DVGW + 'certification-requirements', 2500);
  await block([]);
  assert.match(await js(MAIN), /Valves/);
});

// ---------------------------------------------------------------- 4. Website forms reach the CMS inbox

const inboxIds = [];
// Earlier runs may have used up the form limit (5 per 10 minutes per IP).
execSync(RESET_LIMITS, { stdio: 'ignore' });
// Only messages created by this run count (and are deleted at the end).
const lastIdBefore = Math.max(0, ...(await cms('GET', '/submissions')).body.items.map((i) => i.id));
await step('ESC contact form sends to the CMS inbox and shows a reference number (EN and DE)', async () => {
  try {
  for (const lang of ['en', 'de']) {
    await open(ESC + 'contact.html');
    if (lang === 'de') { await js(`document.querySelector('[data-lang="de"]').click()`); await sleep(200); }
    await fill('#contactForm [name=name]', `E2E Visitor ${lang}`);
    await fill('#contactForm [name=email]', 'e2e@example.com');
    await fill('#contactForm [name=company]', 'Stadtwerke Test');
    await fill('#contactForm [name=interest]', 'General Enquiry');
    await fill('#contactForm [name=message]', 'Hello from the end-to-end test.');
    await js(`document.querySelector('#contactForm button[type=submit]').click()`);
    await sleep(1500);
    const status = await js(`document.querySelector('#contactForm .form-status').innerText`);
    assert.match(status, lang === 'en' ? /Your reference: ESC-\d{4}-\d{5}/ : /Ihre Referenz: ESC-\d{4}-\d{5}/);
    assert.equal(await js(`document.querySelector('#contactForm [name=name]').value`), '', 'form is cleared after sending');
    await shot(`contact-form-sent-${lang}`);
  }
  } finally {
    await js(`localStorage.removeItem('escLang')`); // never leave the site in German for the next check
  }
  const inbox = await cms('GET', '/submissions?site=esc');
  const mine = inbox.body.items.filter((i) => i.id > lastIdBefore && i.data.name?.startsWith('E2E Visitor'));
  assert.equal(mine.length, 2);
  assert.deepEqual(mine.map((m) => m.data.language).sort(), ['de', 'en']);
  inboxIds.push(...mine.map((m) => m.id));
});
await step('ESC contact form shows the support e-mail when the CMS cannot be reached', async () => {
  await block([`*${new URL(CMS).host}/*`]);
  await open(ESC + 'contact.html');
  await fill('#contactForm [name=name]', 'Offline Visitor');
  await fill('#contactForm [name=interest]', 'General Enquiry');
  await fill('#contactForm [name=email]', 'e2e@example.com');
  await fill('#contactForm [name=message]', 'Offline test');
  await js(`document.querySelector('#contactForm button[type=submit]').click()`);
  await sleep(1500);
  await block([]);
  assert.match(await js(`document.querySelector('#contactForm .form-status').innerText`), /could not be sent.*support@esc-ind\.com/s);
  problems.splice(0); // the blocked request is expected
});
await step('DVGW inquiry form sends to the CMS inbox and shows the reference number', async () => {
  await open(DVGW + 'contact', 2500);
  await fill('[name=companyName]', 'E2E Valves Pvt Ltd');
  await fill('[name=contactPerson]', 'E2E Tester');
  await fill('[name=email]', 'e2e@example.com');
  await fill('[name=mobile]', '+91 98765 43210');
  await js(`document.querySelector('form [type=submit]').click()`);
  await sleep(2000);
  const text = await js(MAIN);
  assert.match(text, /Your reference number is DVGW-\d{4}-\d{5}/);
  await shot('dvgw-inquiry-sent');
  const inbox = await cms('GET', '/submissions?site=dvgw');
  const mine = inbox.body.items.find((i) => i.id > lastIdBefore && i.data.companyName === 'E2E Valves Pvt Ltd');
  assert.ok(mine, 'inquiry is in the inbox');
  assert.equal(mine.data.mobile, '+91 98765 43210');
  inboxIds.push(mine.id);
});
for (const id of inboxIds) await cms('DELETE', `/submissions/${id}`);

// ---------------------------------------------------------------- report

console.log(results.join('\n'));
ws.close();
browser.kill();
await sleep(500);
try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* the browser may still hold a lock on Windows */ }
process.exit(results.some((r) => r.startsWith('FAIL')) ? 1 : 0);
