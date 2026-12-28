// Generates the PDF certification checklists into frontend/dist/checklists/<slug>.pdf
// during `npm run build`, so the download buttons work on static hosting (BigRock) too.
//
// Content source: the latest published content from ESC Content Studio (VITE_CMS_URL in
// frontend/.env.production, or the environment) when reachable, otherwise shared/*.json.
// Re-run `npm run build` after editors change product categories to refresh the PDFs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeChecklistPdf } from '../backend/src/lib/checklistPdf.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'frontend', 'dist', 'checklists');
const readJson = (f) => JSON.parse(fs.readFileSync(path.join(root, 'shared', f), 'utf8'));

function cmsUrl() {
  if (process.env.VITE_CMS_URL) return process.env.VITE_CMS_URL;
  const env = path.join(root, 'frontend', '.env.production');
  const line = fs.existsSync(env) && fs.readFileSync(env, 'utf8').split('\n').find((l) => l.startsWith('VITE_CMS_URL='));
  return line ? line.slice('VITE_CMS_URL='.length).trim() : '';
}

async function fromCms(base) {
  const get = async (file) => {
    const res = await fetch(`${base.replace(/\/$/, '')}/api/public/export/dvgw/${file}`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
    return res.json();
  };
  return { categoriesData: await get('categories.json'), siteData: await get('site.json') };
}

let content;
let source = 'shared/*.json (bundled)';
const base = cmsUrl();
if (base) {
  try {
    content = await fromCms(base);
    source = `ESC Content Studio (${base})`;
  } catch (e) {
    console.warn(`  Content Studio not reachable (${e.message}); using the bundled content.`);
  }
}
content ??= { categoriesData: readJson('categories.json'), siteData: readJson('site.json') };

fs.mkdirSync(out, { recursive: true });
const slugs = content.categoriesData.categories.map((c) => c.slug);
for (const slug of slugs) {
  await new Promise((resolve, reject) => {
    const file = fs.createWriteStream(path.join(out, `${slug}.pdf`));
    file.on('finish', resolve).on('error', reject);
    writeChecklistPdf(slug, file, content);
  });
}
console.log(`  ${slugs.length} PDF checklists → frontend/dist/checklists/ (content: ${source})`);
