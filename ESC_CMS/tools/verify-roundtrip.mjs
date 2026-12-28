// Checks that what the CMS exports matches the content the websites had before the CMS.
// Usage: node tools/verify-roundtrip.mjs <export-folder> [path-to-ESC-folder]
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const exp = path.resolve(process.argv[2]);
const root = path.resolve(process.argv[3] ?? path.join(here, '..', '..'));
const escDir = path.join(root, 'ESC_Website', 'ESC_Complete_Website');
const dvgwDir = path.join(root, 'ESC_DVGW', 'shared');

const win = (file) => { const ctx = { window: {} }; vm.runInNewContext(fs.readFileSync(file, 'utf8'), ctx); return JSON.parse(JSON.stringify(ctx.window)); };
const plain = (v) => JSON.parse(JSON.stringify(v));
let failed = 0;
const check = (label, actual, expected) => {
  try { assert.deepStrictEqual(actual, expected); console.log(`  OK    ${label}`); }
  catch (e) { failed++; console.log(`  DIFF  ${label}\n${e.message.split('\n').slice(0, 30).join('\n')}`); }
};

for (const f of ['site.json', 'categories.json', 'resources.json', 'credits.json']) {
  check(`dvgw/${f}`, JSON.parse(fs.readFileSync(path.join(exp, 'dvgw', f), 'utf8')), JSON.parse(fs.readFileSync(path.join(dvgwDir, f), 'utf8')));
}

// Articles: the pop-up fields must equal the old data (news-samples.js + the inline list in news-blogs.js).
const blogs = fs.readFileSync(path.join(escDir, 'js/news-blogs.js'), 'utf8');
const legacy = { ...plain(vm.runInNewContext(`(${/const articlesData = (\{[\s\S]*?\n  \});/.exec(blogs)[1]})`)), ...win(path.join(escDir, 'js/data/news-samples.js')).ESC_SAMPLE_ARTICLES };
for (const a of Object.values(legacy)) { a.bodyHtmlEn = a.bodyHtmlEn.trim(); a.bodyHtmlDe = a.bodyHtmlDe.trim(); }
const MODAL = ['tag', 'tagDe', 'date', 'dateDe', 'title', 'titleDe', 'image', 'bodyHtmlEn', 'bodyHtmlDe', 'author', 'authorDe'];
const exported = win(path.join(exp, 'esc', 'articles.js')).ESC_ARTICLES;
// The HTML sanitiser writes a bare "&" as "&amp;"; browsers show both the same.
const normHtml = (k, v) => (k.startsWith('bodyHtml') ? v.replace(/&(?![a-z]+;|#\d+;|#x[0-9a-f]+;)/gi, '&amp;') : v);
const pick = (a) => Object.fromEntries(MODAL.filter((k) => a[k] !== undefined).map((k) => [k, normHtml(k, a[k])]));
check('esc/articles.js (article pop-ups)', Object.fromEntries(Object.entries(exported).map(([k, a]) => [k, pick(a)])), Object.fromEntries(Object.entries(legacy).map(([k, a]) => [k, pick(a)])));

check('esc/tech-lab-data.js', win(path.join(exp, 'esc', 'tech-lab-data.js')), win(path.join(escDir, 'js/data/tech-lab-data.js')));

const src = fs.readFileSync(path.join(escDir, 'js/careers.js'), 'utf8');
const jobs = plain(vm.runInNewContext(/const (?:fallbackJobs|jobs) = (\[[\s\S]*?\n  \]);/.exec(src)[1]));
// careers.js sometimes omits "featured: false"; the CMS always writes it.
const norm = (list) => list.map((j) => ({ ...j, featured: !!j.featured }));
check('esc/careers-jobs.js', norm(win(path.join(exp, 'esc', 'careers-jobs.js')).ESC_JOBS), norm(jobs));

console.log(failed ? `\n${failed} file(s) differ` : '\nAll exports match the current website content.');
process.exit(failed ? 1 : 0);
