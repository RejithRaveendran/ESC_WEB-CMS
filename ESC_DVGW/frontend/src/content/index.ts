import categoriesJson from '@shared/categories.json';
import siteJson from '@shared/site.json';
import resourcesJson from '@shared/resources.json';
import creditsJson from '@shared/credits.json';

export type Standard = { code: string; title: string };
export type Category = {
  slug: string;
  name: string;
  image: string;
  summary: string;
  products: string[];
  standards: Standard[];
  testFocus: string[];
  extraDocuments: string[];
  preparation: string[];
  mistakes: string[];
  timeline: string;
};
export type DocItem = { key: string; title: string; detail: string };
export type Stage = { n: number; key: string; title: string; duration: string; text: string; deliverables: string[] };
export type Service = { key: string; icon: string; title: string; short: string; points: string[] };
export type Faq = { group: string; q: string; a: string };
export type Block = { p?: string; h?: string; ul?: string[] };
export type Resource = {
  slug: string;
  type: string;
  title: string;
  summary: string;
  date: string;
  readMinutes: number;
  tags: string[];
  body: Block[];
};
export type Credit = { file: string; author: string; license: string; licenseUrl: string; source: string };

export const COMMON_DOCUMENTS = categoriesJson.commonDocuments as DocItem[];
export const CATEGORIES = categoriesJson.categories as Category[];
export const COMPANY = siteJson.company;
export const PROCESS = siteJson.process as Stage[];
export const SERVICES = siteJson.services as Service[];
export const INDUSTRIES = siteJson.industries;
export const FAQS = siteJson.faqs as Faq[];
export const TIMELINE = siteJson.timeline;
export const RESOURCES = resourcesJson as Resource[];
export const CREDITS = creditsJson as Credit[];

export const RESOURCE_TYPES = ['DVGW Article', 'Certification Guide', 'Export Guide', 'German Standards', 'Industry Update', 'White Paper', 'Success Story'];

// ---------------------------------------------------------------------------
// Live content from ESC Content Studio.
//
// When an editor publishes, the CMS writes site.json, categories.json, resources.json
// and credits.json into /content/ on this website. They are loaded once at start-up
// and replace the bundled copies above in place, so every page sees the new content.
// If the files are missing or slow, the bundled content is used.
// ---------------------------------------------------------------------------

const CONTENT_BASE = import.meta.env.VITE_CONTENT_URL ?? '/content';

function replaceList<T>(target: T[], next: unknown) {
  if (Array.isArray(next) && next.length) target.splice(0, target.length, ...(next as T[]));
}

function replaceObject(target: Record<string, unknown>, next: unknown) {
  if (!next || typeof next !== 'object' || Array.isArray(next)) return;
  for (const k of Object.keys(target)) delete target[k];
  Object.assign(target, next);
}

async function fetchJson(name: string, signal: AbortSignal): Promise<unknown> {
  const res = await fetch(`${CONTENT_BASE}/${name}`, { signal, cache: 'no-cache' });
  if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) throw new Error(`${name}: ${res.status}`);
  return res.json();
}

export async function loadLiveContent(timeoutMs = 3000): Promise<void> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const [site, cats, resources, credits] = (await Promise.all(
      ['site.json', 'categories.json', 'resources.json', 'credits.json'].map((f) => fetchJson(f, ctrl.signal)),
    )) as [Record<string, unknown>, Record<string, unknown>, unknown, unknown];
    replaceObject(COMPANY as Record<string, unknown>, site.company);
    replaceList(PROCESS, site.process);
    replaceList(SERVICES, site.services);
    replaceList(INDUSTRIES, site.industries);
    replaceList(FAQS, site.faqs);
    replaceList(TIMELINE, site.timeline);
    replaceList(COMMON_DOCUMENTS, cats.commonDocuments);
    replaceList(CATEGORIES, cats.categories);
    replaceList(RESOURCES, resources);
    replaceList(CREDITS, credits);
  } catch {
    // Keep the bundled content.
  } finally {
    clearTimeout(timer);
  }
}
