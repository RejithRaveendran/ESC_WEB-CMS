// Build-time switches for where the site is hosted (see frontend/.env.production).

/**
 * The client portal needs the Node.js backend. On BigRock (static hosting) it is switched off with
 * VITE_PORTAL_ENABLED=false: its links are hidden and /portal shows the "not found" page.
 */
export const PORTAL_ENABLED = import.meta.env.VITE_PORTAL_ENABLED !== 'false';

/**
 * PDF checklists: generated into /checklists/ by `npm run build` (scripts/build-checklists.mjs).
 * In development (`npm run dev:web`) they come live from this project's API (`npm run dev:api`).
 */
export const checklistUrl = (slug: string) => (import.meta.env.DEV ? `/api/checklists/${slug}.pdf` : `/checklists/${slug}.pdf`);
