// End-to-end test of the Content Studio admin UI, used the way an editor uses it:
// only through the screens, buttons and forms. Checks that the websites change accordingly.
//
// Needs the CMS and the ESC website running (defaults: local dev servers; see websites.e2e.mjs),
// and an administrator account (E2E_EMAIL / E2E_PASSWORD).
// Run: node --experimental-websocket tests/e2e/admin.e2e.mjs   (Node 22+: no flag needed)
// Reverts its content changes; leaves one deactivated test user (e2e-editor@example.com).

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checklist, sleep, startBrowser } from './lib/browser.mjs';

const CMS = process.env.E2E_CMS ?? 'http://localhost:8080/';
const ESC = process.env.E2E_ESC ?? 'http://localhost:8081/';
const EMAIL = process.env.E2E_EMAIL ?? 'admin@esc.local';
const PASSWORD = process.env.E2E_PASSWORD ?? 'EscAdmin2026';
const EDITOR = { email: 'e2e-editor@example.com', password: 'EditorPass123' };
const SHOTS = process.env.E2E_SCREENSHOTS;

const b = await startBrowser();
const { step, report } = checklist(b);
const go = async (hash, wait = 900) => { await b.js(`location.hash = ${JSON.stringify(hash)}`); await sleep(wait); };
/** Waits for a toast message matching `re` (older toasts may still be on screen). */
const expectToast = (re) => b.waitFor(`[...document.querySelectorAll('.toast')].map(t => t.innerText).find(t => ${re}.test(t))`, 6000, `a toast matching ${re}`);
const escFile = async (file) => (await fetch(`${ESC}cms-data/${file}`, { cache: 'no-store' })).text();

async function signIn(email, password) {
  await b.open(CMS, 1500);
  if (await b.js(`!!document.querySelector('[aria-label="Sign out"]')`)) { await b.click('[aria-label="Sign out"]'); await sleep(800); }
  await b.fill('#email', email);
  await b.fill('#password', password);
  await b.click('button[type=submit]');
  await b.waitFor(`document.querySelector('.sidebar')`, 6000, 'the sidebar after sign-in');
}

// A small PNG to upload
const pngPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'esc-e2e-img-')), 'E2E Test Image.png');
fs.writeFileSync(pngPath, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDK+mmyAAAAABJRU5ErkJggg==', 'base64'));

// ---------------------------------------------------------------- sign-in and overview

await step('wrong password shows an error; correct password opens the dashboard', async () => {
  await b.open(CMS, 1500);
  await b.fill('#email', EMAIL);
  await b.fill('#password', 'wrong-password');
  await b.click('button[type=submit]');
  assert.match(await b.waitFor(`document.querySelector('.error-box')?.innerText`), /incorrect/);
  await signIn(EMAIL, PASSWORD);
  assert.match(await b.text('.page-header h1'), /Good (morning|afternoon|evening)/);
  assert.equal(await b.waitFor(`document.querySelectorAll('.site-card').length`), 3);
  await b.shot(SHOTS, 'admin-dashboard');
}, { allow: [/HTTP 401 .*auth\/login/] });

await step('every collection opens: list or single page, and the editor of its first entry', async () => {
  const cols = await b.js(`fetch('/api/schema').then(r => r.json()).then(s => s.collections.map(c => ({ key: c.key, singleton: c.singleton, fields: c.fields.length })))`);
  assert.equal(cols.length, 17);
  for (const c of cols) {
    await go(`#/c/${c.key}`, 900);
    assert.equal(await b.js(`!!document.querySelector('.error-box')`), false, `${c.key}: error shown`);
    if (!c.singleton) {
      await b.waitFor(`document.querySelector('.row-link, .empty')`, 5000, `${c.key}: list`);
      // Collections without entries yet (e.g. Leadership & team) open the "new" form instead.
      if (await b.js(`!!document.querySelector('.row-link')`)) await b.click('.row-link');
      else await go(`#/c/${c.key}/new`, 0);
      await sleep(900);
    }
    const fields = await b.waitFor(`document.querySelectorAll('.form-card > .field').length`, 5000, `${c.key}: editor`);
    assert.equal(fields, c.fields + (c.singleton ? 0 : 1), `${c.key}: one form field per schema field (+ ID)`);
  }
});

// ---------------------------------------------------------------- editing

await step('edit → unsaved warning → save draft → history → discard back to the published version', async () => {
  await go('#/c/esc_news');
  await b.click('.row-link');
  await b.waitFor(`document.querySelector('#f-title-de')`);
  const original = await b.js(`document.querySelector('#f-title-de').value`);
  await b.fill('#f-title-de', original + ' (E2E)');
  assert.match(await b.text('.editor-state'), /Unsaved changes/);
  await b.click('.editor-actions button', 'Save draft');
  await expectToast(/Draft saved/);
  assert.match(await b.text('.page-header .badge'), /Unpublished changes/);
  assert.doesNotMatch(await escFile('articles.js'), /\(E2E\)/, 'a draft must not reach the website');
  await b.click('.editor-actions button', 'History');
  assert.ok((await b.waitFor(`document.querySelectorAll('.history li').length`)) >= 2);
  await b.click('.modal-head .icon-btn');
  await b.click('.editor-actions button', 'Discard changes');
  await b.waitFor(`document.querySelector('.page-header .badge')?.innerText.includes('Published')`, 5000, 'Published badge');
  assert.equal(await b.js(`document.querySelector('#f-title-de').value`), original);
});

await step('leaving with unsaved changes asks for confirmation', async () => {
  await go('#/c/esc_news');
  await b.click('.row-link');
  await b.waitFor(`document.querySelector('#f-title-en')`);
  await b.fill('#f-title-en', 'Unsaved E2E change');
  const before = b.dialogs.length;
  await go('#/media');
  assert.match(b.dialogs.slice(before).join(' '), /unsaved changes/i);
});

await step('rich-text editor: toolbar and HTML source view', async () => {
  await go('#/c/esc_news');
  await b.click('.row-link');
  await b.waitFor(`document.querySelector('.rte-content')`);
  assert.ok((await b.js(`document.querySelectorAll('.rte-toolbar').length`)) === 2, 'EN and DE editors');
  await b.click('.rte-btn', 'HTML');
  assert.match(await b.waitFor(`document.querySelector('.rte-source')?.value`), /<p/);
  await b.click('.rte-btn', 'HTML');
  assert.equal(await b.js(`!!document.querySelector('.editor-state .unsaved')`), false, 'viewing HTML does not change the article');
});

await step('create a job through the form, publish it, see it on the careers data, delete it', async () => {
  await go('#/c/esc_jobs/new');
  await b.waitFor(`document.querySelector('#f-title-en')`);
  await b.fill('#f-title-en', 'E2E Test Engineer');
  await b.fill('#f-title-de', 'E2E-Testingenieur');
  await b.fill('#f-slug', 'e2e-test-engineer');
  await b.fill('#f-location-en', 'Trivandrum, IN');
  await b.click('.editor-actions button', 'Save draft');
  await b.waitFor(`location.hash.startsWith('#/e/')`, 5000, 'the new entry URL');
  await b.waitFor(`document.querySelector('.page-header .badge')?.innerText.includes('Draft')`);
  await b.click('.editor-actions button', 'Publish');
  await b.waitFor(`document.querySelector('.page-header .badge')?.innerText.includes('Published')`);
  assert.match(await escFile('careers-jobs.js'), /"e2e-test-engineer"[\s\S]*"E2E Test Engineer"/);
  assert.ok(await b.js(`!!document.querySelector('.editor-actions a[target=_blank]')`), 'View on website link');
  await b.click('.danger-zone button', 'Delete');
  await b.waitFor(`location.hash === '#/c/esc_jobs'`, 5000, 'back on the list');
  assert.doesNotMatch(await escFile('careers-jobs.js'), /e2e-test-engineer/);
});

await step('publishing with a required field empty is refused and the field is highlighted', async () => {
  await go('#/c/dvgw_faqs/new');
  await b.waitFor(`document.querySelector('#f-slug')`);
  await b.fill('#f-slug', 'e2e-incomplete-faq');
  await b.click('.editor-actions button', 'Save draft');
  await b.waitFor(`location.hash.startsWith('#/e/')`);
  await b.waitFor(`document.querySelector('.page-header .badge')?.innerText.includes('Draft')`, 6000, 'the saved draft');
  await b.click('.editor-actions button', 'Publish');
  assert.match(await b.waitFor(`document.querySelector('.error-box')?.innerText`), /correct the highlighted fields/);
  assert.match(await b.text('.has-error .field-error'), /required/);
  await b.click('.danger-zone button', 'Delete');
  await b.waitFor(`location.hash === '#/c/dvgw_faqs'`);
}, { allow: [/HTTP 422 .*publish/] });

await step('reordering jobs changes the order on the website, and back', async () => {
  const order = async () => [...(await escFile('careers-jobs.js')).matchAll(/"id": "([^"]+)"/g)].map((m) => m[1]);
  const before = await order();
  await go('#/c/esc_jobs');
  await b.click('button[aria-label$=" down"]');
  await sleep(800);
  const after = await order();
  assert.deepEqual(after, [before[1], before[0], ...before.slice(2)]);
  await b.click('button[aria-label$=" down"]');
  await sleep(800);
  assert.deepEqual(await order(), before);
});

// ---------------------------------------------------------------- media

let mediaUrl = '';
await step('media library: upload, describe, use in an article, delete', async () => {
  await go('#/media');
  await b.setFiles('.media-lib input[type=file]', [pngPath]);
  await expectToast(/uploaded/);
  await b.waitFor(`document.querySelector('.media-panel')`);
  mediaUrl = await b.js(`document.querySelector('.media-panel .copy-row input').value`);
  assert.match(mediaUrl, /\/uploads\/\d{4}\/\d{2}\/e2e-test-image-[0-9a-f]{8}\.png$/);
  assert.equal((await fetch(mediaUrl)).status, 200, 'the uploaded file is served');
  const altInputs = `[...document.querySelectorAll('.media-panel input.input:not([readonly])')]`;
  await b.js(`(() => { const [en, de] = ${altInputs}; for (const [el, v] of [[en, 'E2E image'], [de, 'E2E-Bild']]) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); } })()`);
  await b.click('.media-panel button', 'Save description');
  await expectToast(/Description saved/);

  // Pick it in an article's image field, then throw the change away.
  await go('#/c/esc_news');
  await b.click('.row-link');
  await b.waitFor(`document.querySelector('.image-input')`);
  await b.click('.image-input button', 'Choose image');
  await b.waitFor(`document.querySelector('.modal .media-card')`);
  await b.click('.modal .media-card');
  await b.click('.modal .media-panel button', 'Use this file');
  assert.equal(await b.js(`document.querySelector('.image-input input.input').value`), mediaUrl);
  await b.click('.editor-actions button', 'Save draft');
  // "Discard changes" appears once the draft is saved (unsaved edits show the same badge).
  await b.waitFor(`[...document.querySelectorAll('.editor-actions button')].some(x => x.innerText.includes('Discard changes'))`, 6000, 'the saved draft');
  await b.click('.editor-actions button', 'Discard changes');
  await b.waitFor(`document.querySelector('.page-header .badge')?.innerText.includes('Published')`);

  await go('#/media');
  await b.click('.media-card');
  await b.click('.media-panel button', 'Delete');
  await b.waitFor(`!document.querySelector('.media-card')`, 5000, 'the file to disappear');
  assert.equal((await fetch(mediaUrl)).status === 200 && (await fetch(mediaUrl)).headers.get('content-type')?.startsWith('image/'), false, 'deleted file is gone');
}, { allow: [/HTTP 404 .*uploads/] });

// ---------------------------------------------------------------- inbox

const VISITOR = `E2E Inbox ${Date.now()}`;
await step('inbox: a website message appears with its reference; status, notes, delete', async () => {
  const sent = await (await fetch(`${CMS}api/public/forms/esc/contact`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: VISITOR, email: 'inbox@example.com', message: 'Please call me.', company: 'Stadtwerke E2E' }) })).json();
  await go('#/inbox', 1200);
  await b.click('.inbox-item', VISITOR);
  assert.match(await b.waitFor(`document.querySelector('.submission')?.innerText`), new RegExp(sent.reference));
  assert.match(await b.text('.submission'), /Organisation\s+Stadtwerke E2E/);
  await b.fill('.submission-head select', 'done');
  await expectToast(/Saved/);
  await b.fill('#notes', 'Called back on Monday.');
  await b.click('.submission button', 'Save notes');
  await b.click('.submission button', 'Delete');
  await b.waitFor(`![...document.querySelectorAll('.inbox-item')].some(i => i.innerText.includes(${JSON.stringify(VISITOR)}))`, 5000, 'message removed');
});

// ---------------------------------------------------------------- users and roles

await step('administrator adds an editor for the DVGW site only', async () => {
  await go('#/users');
  const exists = await b.js(`document.querySelector('.table')?.innerText.includes(${JSON.stringify(EDITOR.email)})`);
  if (exists) {
    await b.js(`[...document.querySelectorAll('.table tr')].find(r => r.innerText.includes(${JSON.stringify(EDITOR.email)})).querySelector('button').click()`);
    await b.waitFor(`document.querySelector('#u-name')`);
    await b.js(`(() => { const c = [...document.querySelectorAll('.check input')].find(i => i.closest('label').innerText.includes('Account active')); if (c && !c.checked) c.click(); })()`);
    await b.fill('#u-pw', EDITOR.password);
  } else {
    await b.click('.page-actions button', 'Add user');
    await b.waitFor(`document.querySelector('#u-name')`);
    await b.fill('#u-name', 'E2E Editor');
    await b.fill('#u-email', EDITOR.email);
    await b.js(`[...document.querySelectorAll('.choice')].find(c => c.innerText.startsWith('Editor')).querySelector('input').click()`);
    await b.js(`(() => { for (const l of document.querySelectorAll('.choice-group.inline .check')) { const i = l.querySelector('input'); if (i.checked !== l.innerText.includes('DVGW')) i.click(); } })()`);
    await b.fill('#u-pw', EDITOR.password);
  }
  await b.click('.modal-foot button', exists ? 'Save' : 'Add user');
  await expectToast(/User (added|updated)/);
});

await step('the editor sees only the DVGW site and cannot publish', async () => {
  await signIn(EDITOR.email, EDITOR.password);
  const headings = await b.js(`[...document.querySelectorAll('.nav-heading')].map(h => h.innerText.trim()).join('|')`);
  assert.match(headings, /DVGW WEBSITE/i);
  assert.doesNotMatch(headings, /ESC WEBSITE|SHARED/i);
  await go('#/c/dvgw_faqs');
  await b.click('.row-link');
  await b.waitFor(`document.querySelector('#f-q')`);
  assert.equal(await b.js(`[...document.querySelectorAll('.editor-actions button')].some(x => x.innerText.includes('Publish'))`), false);
  assert.match(await b.text('.info-box'), /publisher or administrator puts your changes live/);
  assert.equal(await b.js(`!!document.querySelector('a[href="#/users"]')`), false, 'no Users menu');
});

await step('administrator deactivates the editor; the editor can no longer sign in', async () => {
  await signIn(EMAIL, PASSWORD);
  await go('#/users');
  await b.js(`[...document.querySelectorAll('.table tr')].find(r => r.innerText.includes(${JSON.stringify(EDITOR.email)})).querySelector('button').click()`);
  await b.waitFor(`document.querySelector('#u-name')`);
  await b.js(`[...document.querySelectorAll('.check input')].find(i => i.closest('label').innerText.includes('Account active')).click()`);
  await b.click('.modal-foot button', 'Save');
  await expectToast(/User updated/);
  const r = await fetch(`${CMS}api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(EDITOR) });
  assert.equal(r.status, 401);
});

await step('my account: change password and change it back', async () => {
  const TEMP = 'Temporary E2E 2026';
  const change = async (from, to) => {
    await b.fill('#pw-cur', from);
    await b.fill('#pw-new', to);
    await b.fill('#pw-again', to);
    await b.click('form button[type=submit]');
  };
  await go('#/account');
  await change(PASSWORD, TEMP);
  try {
    await expectToast(/Password changed/);
    await sleep(3200); // the next check must see a new message, not this one
  } finally {
    await change(TEMP, PASSWORD); // always restore, even if a check above failed
  }
  await expectToast(/Password changed/);
});

await step('activity log lists what happened', async () => {
  await go('#/activity', 1200);
  const log = await b.text('.table');
  for (const action of ['published', 'uploaded', 'created user', 'updated user', 'changed their password']) assert.match(log, new RegExp(action));
});

await step('phone layout: menu opens, dashboard readable', async () => {
  await b.viewport(390, 844, true);
  await go('#/', 1000);
  await b.click('.mobile-bar .icon-btn');
  assert.ok(await b.js(`document.querySelector('.shell').classList.contains('nav-open')`));
  await b.shot(SHOTS, 'admin-mobile-menu');
  await b.viewport(1440, 1000);
});

await step('sign out returns to the sign-in page and the session is closed', async () => {
  await b.open(CMS, 1200);
  await b.click('[aria-label="Sign out"]');
  await b.waitFor(`document.querySelector('#email')`);
  assert.equal(await b.js(`fetch('/api/auth/me').then(r => r.json()).then(j => j.user)`), null);
});

await b.close();
process.exit(report());
