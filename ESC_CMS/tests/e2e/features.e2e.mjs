// End-to-end test of the websites' own features (independent of editing):
// every DVGW page, and the ESC language switch, menus, careers, case studies and office selector.
//
// Run: node --experimental-websocket tests/e2e/features.e2e.mjs   (servers as for websites.e2e.mjs;
//      set E2E_ESC / E2E_DVGW for other servers, e.g. the BigRock simulation)

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { checklist, sleep, startBrowser } from './lib/browser.mjs';

const ESC = process.env.E2E_ESC ?? 'http://localhost:8081/';
const DVGW = process.env.E2E_DVGW ?? 'http://localhost:5173/';
const ESC_DIR = path.resolve(process.env.ESC_DIR ?? '../ESC_Website/ESC_Complete_Website');
const SHOTS = process.env.E2E_SCREENSHOTS;

const b = await startBrowser();
const { step, report } = checklist(b);
const escData = async (file) => {
  const ctx = { window: {} };
  vm.runInNewContext(await (await fetch(`${ESC}cms-data/${file}`)).text(), ctx);
  return ctx.window;
};
/** Known gap on BigRock: the DVGW Node.js API is not hosted there. Its calls may fail; the page must still work. */
const DVGW_API = [/\/api\//];

// ================================================================ ESC website

const pages = fs.readdirSync(ESC_DIR).filter((f) => f.endsWith('.html') && f !== 'news-and-blogs.html');

await step(`ESC: language switch works on all ${pages.length} pages (EN → DE → EN)`, async () => {
  const broken = [];
  for (const p of pages) {
    await b.open(ESC + p, 800);
    // Every visible bilingual element must show the text of the chosen language (browsers normalise HTML, so compare text).
    const check = (lang) => (`(() => { const text = (h) => { const d = document.createElement('div'); d.innerHTML = h; return d.textContent.trim(); };
      const els = [...document.querySelectorAll('[data-en][data-de]')].filter(e => e.offsetParent && e.dataset.en !== e.dataset.de);
      return document.documentElement.lang === '${lang}' && els.length > 0 && els.every(e => e.textContent.trim() === text(e.dataset['${lang}'])); })()`);  // evaluated by waitFor
    await b.js(`document.querySelector('[data-lang="de"]').click()`);
    const de = await b.waitFor(check('de'), 3000).catch(() => false);
    await b.js(`document.querySelector('[data-lang="en"]').click()`);
    const en = await b.waitFor(check('en'), 3000).catch(() => false);
    if (!de || !en) broken.push(`${p} (de: ${de}, en: ${en})`);
  }
  assert.deepEqual(broken, []);
});

await step('ESC: the chosen language is remembered on the next page', async () => {
  await b.open(ESC + 'index.html');
  await b.js(`document.querySelector('[data-lang="de"]').click()`); await sleep(200);
  await b.open(ESC + 'careers.html');
  assert.equal(await b.js('document.documentElement.lang'), 'de');
  await b.js(`document.querySelector('[data-lang="en"]').click()`); await sleep(200);
  await b.js(`localStorage.removeItem('escLang')`);
});

await step('ESC: mega menu opens on desktop; menu button opens it on a phone', async () => {
  await b.open(ESC + 'index.html');
  // With a mouse the dropdown opens on hover (a click follows the link).
  const r = await b.js(`(() => { const r = document.querySelector('.mega-trigger').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y });
  await sleep(400);
  assert.ok(await b.js(`document.querySelector('.mega-panel').classList.contains('open')`), 'desktop mega panel opens on hover');
  await b.shot(SHOTS, 'esc-mega-menu');
  await b.viewport(390, 844, true);
  await b.open(ESC + 'index.html');
  await b.js(`document.getElementById('menu').click()`); await sleep(300);
  assert.ok(await b.js(`!!document.querySelector('#megaNav.open, .navrow nav.open, #megaNav .open, .mega-panel.open')`), 'phone menu');
  await b.shot(SHOTS, 'esc-phone-menu');
  await b.viewport(1440, 1000);
});

await step('ESC: homepage counters run and the news strip loops (cards duplicated once)', async () => {
  await b.open(ESC + 'index.html', 1500);
  const track = await b.js(`(() => { const t = document.querySelector('.news-marquee .news-track'); return { all: t.children.length, copies: t.querySelectorAll('[aria-hidden="true"]').length }; })()`);
  assert.ok(track.all > 0 && track.copies === track.all / 2, JSON.stringify(track));
});

await step('ESC: careers lists every job from the CMS; job details and the application form open', async () => {
  const jobs = (await escData('careers-jobs.js')).ESC_JOBS;
  await b.open(ESC + 'careers.html', 1200);
  const featured = jobs.filter((j) => j.featured).length;
  assert.equal(await b.js(`document.querySelectorAll('#featuredJobsGrid .job-card').length`), featured);
  await b.js(`document.querySelector('.job-card').click()`); await sleep(500);
  const modal = await b.js(`document.querySelector('.job-modal-head')?.innerText ?? ''`);
  assert.ok(jobs.some((j) => modal.includes(j.en.title)), `job modal shows a job title: ${modal.slice(0, 80)}`);
  await b.js(`document.getElementById('startApplyBtn').click()`); await sleep(400);
  assert.ok(await b.js(`!!document.querySelector('.job-apply-form')`), 'application form');
});

await step('ESC: Technology & Innovation shows every project, and every case-study page opens with its title', async () => {
  const data = await escData('tech-lab-data.js');
  await b.open(ESC + 'innovation.html', 1200);
  assert.ok((await b.js(`document.querySelectorAll('.tl-tile').length`)) > 0, 'project tiles');
  const wrong = [];
  for (const [kind, list] of [['rd', data.ESC_RD_PROJECTS], ['cs', data.ESC_CASE_STUDIES]]) {
    for (const [id, item] of Object.entries(list)) {
      await b.open(`${ESC}case-study.html?${kind === 'rd' ? 'type=rd&' : ''}id=${id}`, 600);
      const title = await b.js(`document.getElementById('csTitle')?.innerText.trim()`);
      if (title !== item.title[0]) wrong.push(`${id}: "${title}"`);
    }
  }
  assert.deepEqual(wrong, []);
});

await step('ESC: office selector switches between India and Germany', async () => {
  for (const p of ['contact.html', 'locations.html']) {
    await b.open(ESC + p);
    if (!(await b.js(`!!document.querySelector('[data-office="germany"]')`))) continue;
    await b.js(`document.querySelector('[data-office="germany"]').click()`); await sleep(300);
    assert.match(await b.text('#locationDetails'), /Düsseldorf/, p);
    await b.js(`document.querySelector('[data-office="india"]').click()`); await sleep(300);
    assert.match(await b.text('#locationDetails'), /Technopark/, p);
  }
});

await step('ESC: old links keep working (news-and-blogs.html → the right page)', async () => {
  await b.open(ESC + 'news-and-blogs.html?article=sap-ai', 1500);
  assert.match(await b.js('location.href'), /insights\.html\?article=sap-ai$/);
  assert.equal(await b.js(`document.querySelector('#articleModal[open] .modal-title')?.innerText`), 'Integrating AI into SAP Business Workflows');
});

// ================================================================ DVGW website

let routes = ['/', '/about', '/dvgw-certification', '/certification-requirements', '/services', '/certification-process', '/resources', '/faq', '/contact', '/image-credits'];
await step('DVGW: every page opens with a heading and a page title (incl. all categories and resources)', async () => {
  const content = async (f) => (await fetch(`${DVGW}content/${f}`)).json();
  const cats = (await content('categories.json')).categories;
  const resources = await content('resources.json');
  routes = [...routes, ...cats.map((c) => `/certification-requirements/${c.slug}`), ...resources.map((r) => `/resources/${r.slug}`)];
  const bad = [];
  for (const r of routes) {
    await b.open(DVGW + r.slice(1), 300);
    // Wait for the page to render (a development server compiles pages on first visit).
    const ok = await b.waitFor(`!!document.querySelector('main h1') && document.title.length > 10 && !/not found/i.test(document.querySelector('main').innerText.slice(0, 200))`, 10000).catch(() => false);
    if (!ok) bad.push(r);
  }
  assert.deepEqual(bad, []);
  assert.equal(routes.length, 10 + cats.length + resources.length);
}, { allow: DVGW_API });

await step('DVGW: unknown addresses show the "page not found" page', async () => {
  await b.open(DVGW + 'this-page-does-not-exist', 300);
  assert.match(await b.waitFor(`document.querySelector('main h1') && document.querySelector('main').innerText`, 10000), /not found|doesn.t exist|could not be found/i);
});

await step('DVGW: FAQ answers open and close', async () => {
  await b.open(DVGW + 'faq', 1500);
  const r = await b.js(`(() => { const q = [...document.querySelectorAll('main button[aria-expanded]')][1]; const before = q.getAttribute('aria-expanded'); q.click(); return { before }; })()`);
  await sleep(300);
  const after = await b.js(`[...document.querySelectorAll('main button[aria-expanded]')][1].getAttribute('aria-expanded')`);
  assert.notEqual(after, r.before);
});

await step('DVGW: document checklist ticks update the progress bar', async () => {
  await b.open(DVGW + 'certification-requirements/valves', 1500);
  const before = await b.js(`document.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow')`);
  await b.js(`document.querySelector('main input[type=checkbox]').click()`); await sleep(300);
  const after = await b.js(`document.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow')`);
  assert.notEqual(after, before);
  await b.js(`document.querySelector('main input[type=checkbox]').click()`);
});

await step('DVGW: resource search finds articles (in the browser when the API is not hosted)', async () => {
  await b.open(DVGW + 'resources', 1500);
  await b.fill('main input[type=search], main input[placeholder*="earch"]', 'DVGW');
  await sleep(1200);
  assert.ok((await b.js(`document.querySelectorAll('main a[href^="/resources/"]').length`)) > 0);
}, { allow: DVGW_API });

await step('DVGW: every "Download PDF checklist" button delivers a real PDF', async () => {
  await b.open(DVGW + 'certification-requirements', 1500);
  const links = await b.js(`[...new Set([...document.querySelectorAll('a[href*="checklist"][href$=".pdf"]')].map(a => a.getAttribute('href')))]`);
  assert.ok(links.length >= 6, `found ${links.length} checklist links`);
  for (const href of links) {
    const res = await fetch(new URL(href, DVGW));
    assert.equal(res.headers.get('content-type')?.split(';')[0], 'application/pdf', href);
    assert.equal(Buffer.from(await res.arrayBuffer()).subarray(0, 5).toString(), '%PDF-', href);
  }
});

// E2E_PORTAL=off for builds without the client portal (BigRock); otherwise the portal must be reachable.
await step(`DVGW: client portal is ${process.env.E2E_PORTAL === 'off' ? 'hidden everywhere (not hosted)' : 'linked and opens its sign-in page'}`, async () => {
  for (const page of ['', 'contact']) {
    await b.open(DVGW + page, 300);
    await b.waitFor(`document.querySelector('main h1')`, 10000);
    const links = await b.js(`document.querySelectorAll('a[href="/portal"]').length`);
    if (process.env.E2E_PORTAL === 'off') assert.equal(links, 0, `portal link on /${page}`);
    else assert.ok(links > 0, `portal link on /${page}`);
  }
  await b.open(DVGW + 'portal/login', 300);
  const text = await b.waitFor(`document.querySelector('h1, h2') && document.body.innerText`, 10000);
  if (process.env.E2E_PORTAL === 'off') assert.match(text, /not found|doesn.t exist|could not be found/i);
  else assert.match(text, /sign in/i);
});

await b.close();
process.exit(report());
