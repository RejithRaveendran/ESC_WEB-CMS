// Reads the content that is currently hard-coded in the two website projects and
// writes it as a CMS seed file (tools/seed.json) for:  php backend/cli.php import tools/seed.json
//
// Usage: node tools/extract-legacy.mjs [path-to-ESC-folder]
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(process.argv[2] ?? path.join(here, '..', '..'));
const escDir = path.join(root, 'ESC_Website', 'ESC_Complete_Website');
const dvgwDir = path.join(root, 'ESC_DVGW', 'shared');

const readJson = (f) => JSON.parse(fs.readFileSync(path.join(dvgwDir, f), 'utf8'));
const runWindowScript = (f) => {
  const ctx = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(escDir, f), 'utf8'), ctx);
  return ctx.window;
};

// [en, de] pairs -> {en, de};   [[en, de], ...] -> {en: [...], de: [...]}
const pair = (v) => ({ en: v?.[0] ?? '', de: v?.[1] ?? '' });
const pairList = (v) => ({ en: (v ?? []).map((x) => x[0]), de: (v ?? []).map((x) => x[1]) });

const MONTHS = { Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12' };
const isoDate = (s) => {
  const m = /^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$/.exec(s ?? '');
  if (!m) throw new Error(`Unrecognised date "${s}"`);
  return `${m[3]}-${MONTHS[m[1]]}-${m[2].padStart(2, '0')}`;
};

const seed = {};

// ---------------------------------------------------------------- DVGW
const site = readJson('site.json');
const cats = readJson('categories.json');
const { company } = site;

seed.shared_company = [{ slug: 'main', data: { name: company.name, addressLines: company.addressLines, phone: company.phone, email: company.email, website: '' } }];
seed.dvgw_settings = [{ slug: 'main', data: { division: company.division, tagline: company.tagline, mainSite: company.mainSite } }];

const withoutKey = (o, k) => { const { [k]: _, ...rest } = o; return rest; };
seed.dvgw_process = site.process.map((s) => ({ slug: s.key, data: withoutKey(s, 'key') }));
seed.dvgw_services = site.services.map((s) => ({ slug: s.key, data: withoutKey(s, 'key') }));
seed.dvgw_industries = site.industries.map((s) => ({ slug: s.key, data: withoutKey(s, 'key') }));
seed.dvgw_faqs = site.faqs.map((s, i) => ({ slug: `faq-${String(i + 1).padStart(2, '0')}`, data: s }));
seed.dvgw_timeline = site.timeline.map((s, i) => ({ slug: `milestone-${i + 1}`, data: s }));
seed.dvgw_common_documents = cats.commonDocuments.map((s) => ({ slug: s.key, data: withoutKey(s, 'key') }));
seed.dvgw_categories = cats.categories.map((s) => ({ slug: s.slug, data: withoutKey(s, 'slug') }));
seed.dvgw_resources = readJson('resources.json').map((s) => ({ slug: s.slug, data: withoutKey(s, 'slug') }));
seed.dvgw_credits = readJson('credits.json').map((s) => ({ slug: s.file.replace(/\.[a-z0-9]+$/i, '').toLowerCase().replace(/[^a-z0-9]+/g, '-'), data: s }));

// ---------------------------------------------------------------- ESC
// Articles come from two places: news-samples.js and the inline list at the top of news-blogs.js.
const blogsSrc = fs.readFileSync(path.join(escDir, 'js/news-blogs.js'), 'utf8');
const inlineLiteral = /const articlesData = (\{[\s\S]*?\n  \});/.exec(blogsSrc)?.[1];
if (!inlineLiteral) throw new Error('Could not find the article list in news-blogs.js');
const allArticles = { ...vm.runInNewContext(`(${inlineLiteral})`), ...runWindowScript('js/data/news-samples.js').ESC_SAMPLE_ARTICLES };

// The cards (order, section, short label, summary, "Sample" badge) only exist in news.html and insights.html.
// data-en/data-de values are HTML that the language switcher inserts with innerHTML, so decode twice for plain text.
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rarr: '→', middot: '·', ndash: '–', mdash: '—' };
const decode = (s) => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENTITIES[e] ?? m));
const text = (s) => decode(decode(s ?? '')).trim();
const cards = [];
for (const [section, file] of [['news', 'news.html'], ['insights', 'insights.html']]) {
  const html = fs.readFileSync(path.join(escDir, file), 'utf8');
  for (const block of html.match(/<article class="news-article-card[\s\S]*?<\/article>/g) ?? []) {
    const id = /data-article="([^"]+)"/.exec(block)[1];
    const badge = /class="badge-tag badge-tag-rose" data-en="([^"]*)" data-de="([^"]*)"/.exec(block);
    const desc = /class="card-description" data-en="([^"]*)" data-de="([^"]*)"/.exec(block);
    cards.push({ id, section, sample: /news-article-card is-sample/.test(block), label: badge, summary: desc });
  }
}
const missing = Object.keys(allArticles).filter((id) => !cards.some((c) => c.id === id));
if (missing.length) throw new Error(`Articles without a card: ${missing.join(', ')}`);

seed.esc_news = cards.map((c) => {
  const a = allArticles[c.id];
  if (!a) throw new Error(`Card links to unknown article ${c.id}`);
  return {
    slug: c.id,
    data: {
      section: c.section,
      date: isoDate(a.date),
      title: { en: a.title, de: a.titleDe },
      label: { en: text(c.label?.[1]), de: text(c.label?.[2]) },
      summary: { en: text(c.summary?.[1]), de: text(c.summary?.[2]) },
      image: a.image,
      tag: { en: a.tag, de: a.tagDe },
      author: { en: a.author ?? '', de: a.authorDe ?? '' },
      body: { en: a.bodyHtmlEn.trim(), de: a.bodyHtmlDe.trim() },
      sample: c.sample,
    },
  };
});

const lab = runWindowScript('js/data/tech-lab-data.js');
seed.esc_rd_projects = Object.entries(lab.ESC_RD_PROJECTS).map(([slug, p]) => ({
  slug,
  data: { date: p.date, thumb: p.thumb, img: p.img, title: pair(p.title), cat: pair(p.cat), desc: pair(p.desc), features: pairList(p.features) },
}));
seed.esc_case_studies = Object.entries(lab.ESC_CASE_STUDIES).map(([slug, c]) => ({
  slug,
  data: {
    date: c.date, num: c.num, thumb: c.thumb, img: c.img, cat: pair(c.cat), title: pair(c.title), sub: pair(c.sub), desc: pair(c.desc),
    tech: c.tech, challenge: pair(c.challenge), solution: pair(c.solution), features: pairList(c.features), benefits: pair(c.benefits), status: pair(c.status),
  },
}));

// careers.js keeps its jobs inside the page script; pull out just the array literal.
const careersSrc = fs.readFileSync(path.join(escDir, 'js/careers.js'), 'utf8');
const jobsLiteral = /const (?:fallbackJobs|jobs) = (\[[\s\S]*?\n  \]);/.exec(careersSrc)?.[1];
if (!jobsLiteral) throw new Error('Could not find the jobs list in careers.js');
const jobs = vm.runInNewContext(jobsLiteral);
const i18nKeys = ['title', 'dept', 'location', 'type', 'badge', 'summary', 'responsibilities', 'requirements'];
seed.esc_jobs = jobs.map((j) => ({
  slug: j.id,
  data: { featured: !!j.featured, ...Object.fromEntries(i18nKeys.map((k) => [k, { en: j.en[k], de: j.de[k] }])) },
}));

const out = path.join(here, 'seed.json');
fs.writeFileSync(out, JSON.stringify(seed, null, 1));
for (const [k, v] of Object.entries(seed)) console.log(`  ${k.padEnd(24)} ${v.length}`);
console.log(`Wrote ${out}`);
