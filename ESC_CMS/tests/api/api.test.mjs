// Integration tests for the CMS API. Starts PHP's built-in server against a throwaway database.
// Usage: node --test tests/          (set PHP_BIN if php is not on PATH)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PHP = process.env.PHP_BIN || 'php';
const PORT = 8790 + Math.floor(Math.random() * 100);
const BASE = `http://127.0.0.1:${PORT}`;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'esc-cms-test-'));
const env = { ...process.env, CMS_TEST_DIR: tmp };
let server;

class Client {
  cookie = '';
  csrf = '';
  async req(method, url, body, { raw = false, headers = {} } = {}) {
    const h = { ...headers };
    if (this.cookie) h.Cookie = this.cookie;
    if (this.csrf && method !== 'GET') h['X-CSRF-Token'] = this.csrf;
    let payload = body;
    if (body && !(body instanceof FormData)) { h['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    const res = await fetch(BASE + '/api' + url, { method, headers: h, body: payload });
    const set = res.headers.getSetCookie?.() ?? [];
    for (const c of set) if (c.startsWith('esc_cms=')) this.cookie = c.split(';')[0];
    const text = await res.text();
    return { status: res.status, headers: res.headers, body: raw ? text : (text ? JSON.parse(text) : null) };
  }
  async login(email, password) {
    const r = await this.req('POST', '/auth/login', { email, password });
    if (r.status === 200) this.csrf = r.body.csrf;
    return r;
  }
}

const ADMIN = ['admin@test.esc', 'AdminPass123'];

before(async () => {
  const cli = path.join(root, 'backend', 'cli.php');
  execFileSync(PHP, [cli, 'create-admin', ADMIN[0], 'Test Admin'], { env: { ...env, CMS_ADMIN_PASSWORD: ADMIN[1] } });
  execFileSync(PHP, [cli, 'import', path.join(root, 'tools', 'seed.json')], { env });
  server = spawn(PHP, ['-S', `127.0.0.1:${PORT}`, '-t', path.join(root, 'public'), path.join(root, 'backend', 'dev-router.php')], { env, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { await fetch(BASE + '/api/auth/me'); return; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  throw new Error('PHP server did not start');
});
after(() => { server?.kill(); fs.rmSync(tmp, { recursive: true, force: true }); });

const admin = new Client();

test('rejects wrong password and requires sign-in', async () => {
  const anon = new Client();
  assert.equal((await anon.login(ADMIN[0], 'wrong-password')).status, 401);
  assert.equal((await anon.req('GET', '/schema')).status, 401);
  const me = await anon.req('GET', '/auth/me');
  assert.equal(me.body.user, null);
});

test('admin signs in and sees all collections', async () => {
  const r = await admin.login(...ADMIN);
  assert.equal(r.status, 200);
  assert.equal(r.body.user.role, 'admin');
  const s = await admin.req('GET', '/schema');
  assert.ok(s.body.collections.some((c) => c.key === 'esc_news'));
  assert.ok(s.body.collections.some((c) => c.key === 'dvgw_faqs'));
});

test('state-changing requests need the CSRF token', async () => {
  const noToken = new Client();
  noToken.cookie = admin.cookie;
  const r = await noToken.req('POST', '/collections/esc_news/entries', { slug: 'n-x', data: { title: { en: 'X' } } });
  assert.equal(r.status, 403);
});

test('draft → publish workflow and public visibility', async () => {
  const created = await admin.req('POST', '/collections/esc_news/entries', {
    slug: 'n-test-article',
    data: { section: 'news', title: { en: 'Test article', de: 'Testartikel' }, date: '2026-12-01', body: { en: '<p>Hello<script>alert(1)</script> <a href="javascript:alert(1)">x</a></p>', de: '' } },
  });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  const e = created.body.entry;
  assert.equal(e.status, 'draft');
  assert.equal(e.data.body.en, '<p>Hello <a>x</a></p>', 'script and javascript: URL removed');

  let pub = await admin.req('GET', '/public/esc/esc_news/n-test-article');
  assert.equal(pub.status, 404, 'drafts are not public');

  const published = await admin.req('POST', `/entries/${e.id}/publish`);
  assert.equal(published.body.entry.status, 'published');
  pub = await admin.req('GET', '/public/esc/esc_news/n-test-article');
  assert.equal(pub.body.item.title.de, 'Testartikel');

  const js = await admin.req('GET', '/public/export/esc/articles.js', null, { raw: true });
  assert.match(js.body, /"n-test-article"/);
  assert.match(js.body, /"date": "Dec 1, 2026"/);
  assert.match(js.body, /"dateDe": "1\. Dez 2026"/);

  // Edit after publishing: public keeps the old version until republished.
  const saved = await admin.req('PUT', `/entries/${e.id}`, { slug: 'n-test-article', updatedAt: published.body.entry.updatedAt, data: { ...e.data, title: { en: 'Changed', de: 'Geändert' } } });
  assert.equal(saved.body.entry.status, 'changed');
  pub = await admin.req('GET', '/public/esc/esc_news/n-test-article');
  assert.equal(pub.body.item.title.en, 'Test article');

  // Stale save is refused.
  const stale = await admin.req('PUT', `/entries/${e.id}`, { slug: 'n-test-article', updatedAt: '2000-01-01 00:00:00', data: e.data });
  assert.equal(stale.status, 409);

  const revs = await admin.req('GET', `/entries/${e.id}/revisions`);
  assert.ok(revs.body.revisions.length >= 3);
});

test('validation errors are reported per field', async () => {
  const r = await admin.req('POST', '/collections/esc_news/entries', { slug: 'Bad Slug!', data: { title: { en: '' }, date: '12/01/2026' } });
  assert.equal(r.status, 422);
  assert.ok(r.body.fields['title.en'] || r.body.fields.slug);
  const dup = await admin.req('POST', '/collections/esc_news/entries', { slug: 'n-test-article', data: { title: { en: 'Dup' } } });
  assert.equal(dup.status, 422);
  assert.ok(dup.body.fields.slug);

  // Incomplete drafts can be saved, but not published.
  const draft = await admin.req('POST', '/collections/esc_news/entries', { slug: 'n-incomplete', data: { title: { en: 'Half done' } } });
  assert.equal(draft.status, 200, 'draft without date and section is saved');
  const pub = await admin.req('POST', `/entries/${draft.body.entry.id}/publish`);
  assert.equal(pub.status, 422);
  assert.equal(pub.body.fields.date, 'Required');
  assert.equal(pub.body.fields.section, 'Required');
  await admin.req('DELETE', `/entries/${draft.body.entry.id}`);
});

test('editors are limited to their sites and cannot publish', async () => {
  const u = await admin.req('POST', '/users', { email: 'editor@test.esc', name: 'DVGW Editor', role: 'editor', sites: ['dvgw'], password: 'EditorPass123' });
  assert.equal(u.status, 200, JSON.stringify(u.body));
  const ed = new Client();
  assert.equal((await ed.login('editor@test.esc', 'EditorPass123')).status, 200);

  const schema = await ed.req('GET', '/schema');
  assert.ok(schema.body.collections.every((c) => c.site === 'dvgw'));
  assert.equal((await ed.req('GET', '/collections/esc_news/entries')).status, 403);
  assert.equal((await ed.req('GET', '/users')).status, 403);

  const faqs = await ed.req('GET', '/collections/dvgw_faqs/entries');
  const id = faqs.body.items[0].id;
  const entry = (await ed.req('GET', `/entries/${id}`)).body.entry;
  const saved = await ed.req('PUT', `/entries/${id}`, { slug: entry.slug, data: { ...entry.data, a: entry.data.a + ' (edited)' } });
  assert.equal(saved.status, 200);
  assert.equal((await ed.req('POST', `/entries/${id}/publish`)).status, 403);
  assert.equal((await ed.req('DELETE', `/entries/${id}`)).status, 403);
});

test('shared company details flow into the DVGW site.json', async () => {
  const c = await admin.req('GET', '/collections/shared_company/singleton');
  const e = c.body.entry;
  await admin.req('PUT', `/entries/${e.id}`, { data: { ...e.data, phone: '+91 000 000' } });
  await admin.req('POST', `/entries/${e.id}/publish`);
  const site = await admin.req('GET', '/public/export/dvgw/site.json');
  assert.equal(site.body.company.phone, '+91 000 000');
  assert.equal(site.body.company.division, 'Certification & German Market Access');
});

test('media upload accepts images and rejects other files', async () => {
  // 1x1 PNG
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const fd = new FormData();
  fd.append('file', new Blob([png], { type: 'image/png' }), 'Hero Image.png');
  const ok = await admin.req('POST', '/media', fd);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.item.width, 1);
  assert.match(ok.body.item.url, /\/uploads\/\d{4}\/\d{2}\/hero-image-[0-9a-f]{8}\.png$/);

  const bad = new FormData();
  bad.append('file', new Blob(['<?php echo 1;'], { type: 'image/png' }), 'evil.php.png');
  assert.equal((await admin.req('POST', '/media', bad)).status, 415);

  // A file used by an entry cannot be deleted without force.
  const news = (await admin.req('GET', '/collections/esc_news/entries')).body.items[0];
  const entry = (await admin.req('GET', `/entries/${news.id}`)).body.entry;
  await admin.req('PUT', `/entries/${news.id}`, { slug: entry.slug, data: { ...entry.data, image: ok.body.item.url } });
  const del = await admin.req('DELETE', `/media/${ok.body.item.id}`);
  assert.equal(del.status, 409);
  assert.equal(del.body.usedIn.length, 1);
});

test('website forms: validation, reference numbers, inbox, spam trap and rate limit', async () => {
  const anon = new Client();
  const r = await anon.req('POST', '/public/forms/esc/contact', { name: 'Visitor', email: 'v@example.com', message: 'Hello', company: 'Stadtwerke X', extra: 'dropped' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.match(r.body.reference, /^ESC-\d{4}-\d{5}$/);

  assert.equal((await anon.req('POST', '/public/forms/esc/unknown', { email: 'v@example.com' })).status, 404);
  const bad = await anon.req('POST', '/public/forms/esc/contact', { email: 'not-an-email' });
  assert.equal(bad.status, 422);
  assert.deepEqual(Object.keys(bad.body.fields).sort(), ['email', 'message', 'name']);

  const dvgw = await anon.req('POST', '/public/forms/dvgw/inquiry', {
    kind: 'assessment', companyName: 'Acme Valves Pvt Ltd', contactPerson: 'R. Kumar', email: 'rk@acme.example', mobile: '+91 98765 43210', productCategory: 'Valves',
  });
  assert.equal(dvgw.status, 200, JSON.stringify(dvgw.body));
  assert.match(dvgw.body.reference, /^DVGW-\d{4}-\d{5}$/);
  const badMobile = await anon.req('POST', '/public/forms/dvgw/inquiry', { companyName: 'Acme', contactPerson: 'RK', email: 'rk@acme.example', mobile: 'call me' });
  assert.equal(badMobile.body.fields.mobile, 'Please enter a valid mobile number');

  const inbox = await admin.req('GET', '/submissions');
  const esc = inbox.body.items.find((i) => i.form === 'contact');
  assert.equal(esc.data.message, 'Hello');
  assert.equal(esc.data.extra, undefined, 'only defined fields are stored');
  assert.equal(esc.reference, r.body.reference);
  const inq = inbox.body.items.find((i) => i.form === 'inquiry');
  assert.equal(inq.data.kind, 'assessment');
  assert.equal(inq.reference, dvgw.body.reference);

  const before = inbox.body.items.length;
  const trap = await anon.req('POST', '/public/forms/esc/contact', { name: 'Bot', email: 'bot@example.com', message: 'spam', website: 'http://spam' });
  assert.equal(trap.status, 200);
  assert.equal((await admin.req('GET', '/submissions')).body.items.length, before, 'spam trap stores nothing');

  let last;
  for (let i = 0; i < 6; i++) last = await anon.req('POST', '/public/forms/esc/contact', { name: 'Visitor', email: 'v@example.com', message: 'again' });
  assert.equal(last.status, 429);
});

test('publishing writes the website data files, drafts do not', async () => {
  const file = path.join(tmp, 'site-esc', 'articles.js');
  const before = fs.readFileSync(file, 'utf8');
  assert.match(before, /window\.ESC_ARTICLES = /);
  assert.ok(fs.existsSync(path.join(tmp, 'site-esc', '.htaccess')));
  assert.ok(fs.existsSync(path.join(tmp, 'site-dvgw', 'site.json')));

  const created = await admin.req('POST', '/collections/esc_news/entries', {
    slug: 'n-website-file-test', data: { section: 'insights', date: '2026-12-09', title: { en: 'File test', de: 'Dateitest' }, summary: { en: 'Card text', de: 'Kartentext' } },
  });
  assert.equal(fs.readFileSync(file, 'utf8'), before, 'saving a draft leaves the website alone');

  const pub = await admin.req('POST', `/entries/${created.body.entry.id}/publish`);
  assert.deepEqual(pub.body.website, { ok: true, problems: [] });
  const after = fs.readFileSync(file, 'utf8');
  assert.match(after, /"n-website-file-test"/);
  assert.match(after, /"section": "insights"/);
  assert.match(after, /"summaryDe": "Kartentext"/);

  await admin.req('DELETE', `/entries/${created.body.entry.id}`);
  assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /n-website-file-test/, 'deleting removes it from the website');
});

test('drafts are only visible in preview to signed-in users', async () => {
  const anon = new Client();
  assert.equal((await anon.req('GET', '/public/export/esc/articles.js?preview=1', null, { raw: true })).status, 401);
  const prev = await admin.req('GET', '/public/export/esc/articles.js?preview=1', null, { raw: true });
  assert.match(prev.body, /"Changed"/);
});

test('sign-in limits count only failed attempts (an office shares one IP)', async () => {
  for (let i = 0; i < 25; i++) {
    assert.equal((await new Client().login(...ADMIN)).status, 200, `successful sign-in #${i + 1} must never be blocked`);
  }
  await admin.req('POST', '/users', { email: 'locked@test.esc', name: 'Locked', role: 'editor', sites: ['esc'], password: 'LockedPass123' });
  for (let i = 0; i < 5; i++) assert.equal((await new Client().login('locked@test.esc', 'wrong-password')).status, 401);
  assert.equal((await new Client().login('locked@test.esc', 'LockedPass123')).status, 429, 'account locked after 5 failures');
  assert.equal((await new Client().login(...ADMIN)).status, 200, 'other accounts on the same IP still work');
});
