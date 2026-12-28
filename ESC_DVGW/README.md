# ESC Certification & German Market Access

Website and client portal for the **DVGW Certification & German Market Access** division of ESC Utility Services Pvt. Ltd.

It uses the design system of the ESC corporate website (same navy and red, Manrope and Inter type, cards, buttons, header and footer), so it reads as another ESC division rather than a separate company.

| Layer | Technology |
|---|---|
| Frontend | React 19, React Router 7, Tailwind CSS 4, Vite |
| Backend | Node.js, Express 5, Zod validation |
| Database | PostgreSQL (`pg`). Local development falls back to embedded PGlite (Postgres in WASM, same SQL) when `DATABASE_URL` is empty |
| Auth | JWT in an httpOnly, SameSite=strict cookie; bcrypt password hashes; role-based access |

## Quick start (development)

```bash
npm install
npm run dev:api     # API on http://localhost:4000 (creates the DB and demo data on first run)
npm run dev:web     # Website on http://localhost:5173 (proxies /api to the API)
```

You don't need a Postgres server for local work. Data is stored in `backend/.data/`; delete that folder to reset.

### Demo portal accounts (development only)

All demo accounts use the password `EscDemo#2026`:

| Role | E-mail |
|---|---|
| Manufacturer (valves project) | `client@demo.esc` |
| Manufacturer (pipes project) | `client2@demo.esc` |
| Consultant | `consultant@demo.esc` |
| Certification Manager | `manager@demo.esc` |
| Administrator | `admin@demo.esc` |

Demo data is **not** created in production unless `SEED_DEMO=true`.

## Production

```bash
cp .env.example .env          # set POSTGRES_PASSWORD, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD
docker compose up -d --build  # Postgres 16 + app on port 4000
```

The Express server serves the built React app and the API from one origin. Put it behind HTTPS (for example nginx or a load balancer) and set `TRUST_PROXY=true`. The schema is applied automatically on start (it is idempotent). The first administrator is created from `ADMIN_EMAIL` / `ADMIN_PASSWORD`, and that admin then creates the other users in the portal.

Without Docker: `npm run build` → set `DATABASE_URL` and `JWT_SECRET` → `NODE_ENV=production npm start`.

### BigRock shared hosting (public website only)

The BigRock plan runs PHP and MySQL but not Node.js or PostgreSQL, so on BigRock **only the public website** is hosted, as static files:

1. Make sure Content Studio is live, then run `npm run build`. It uses `frontend/.env.production` and:
   - builds the React site, which sends inquiries to Content Studio
   - generates the **PDF checklists** into `dist/checklists/` from the latest CMS content ([scripts/build-checklists.mjs](scripts/build-checklists.mjs)); re-run the build after product categories change
   - switches the **client portal** off (`VITE_PORTAL_ENABLED=false`), so its links are hidden
2. Upload the contents of `frontend/dist/` to the `dvgw.esc-ind.com` document root. `frontend/public/.htaccess` is included and handles HTTPS and the React routes.
3. Do **not** upload or overwrite `content/` on the server; Content Studio maintains it.

On BigRock, Resources search runs in the browser (no API needed). The client portal returns once its backend is ported to PHP + MySQL or hosted elsewhere; the Docker build keeps it on (`VITE_PORTAL_ENABLED=true`).

## Tests

```bash
npm test -w backend
```

Integration tests run against a throwaway database. They cover role scoping (manufacturers only see their own organisation), staff-only actions, the CSRF header, the upload allow-list and scoped downloads, inquiry validation, user and project creation rights, knowledge-base search and PDF checklists.

## What's included

**Public website:** Home, About (with timeline), DVGW Certification (process diagrams, timeline chart, lifecycle diagram), Product Certification Requirements (searchable knowledge center plus one page per category with an interactive checklist, standards, preparation guide, common mistakes and a PDF checklist download), Services, Certification Process (10-stage timeline), Resources Center (full-text search with type filters), FAQ, Contact (all requested fields, with consultation or assessment mode), Image credits.

**Client portal (`/portal`):** dashboard with pending actions, audit schedule and recent messages; projects with milestone tracking; document upload and review; pending actions; consultant messaging; audit scheduling; reports for download. Certification Managers and Admins also get inquiry management, analytics and user and organisation management.

| Role | Can do |
|---|---|
| Manufacturer | See own organisation's projects, upload documents, complete own actions, message, download reports |
| Consultant | Everything on assigned projects: stages, milestones, actions, document review, audits, reports |
| Certification Manager | All projects, create projects, assign consultants, inquiries, analytics, create organisations |
| Administrator | Everything, plus user management (create, roles, deactivate) |

**SEO:** per-page titles, descriptions and canonical URLs, Open Graph tags, schema.org `ProfessionalService`, `FAQPage` and `Article` markup, `robots.txt` (portal disallowed), and `sitemap.xml`. In `frontend/public/sitemap.xml`, replace `https://YOUR-DOMAIN` with the real domain. For best indexing, pre-render the public routes at build time (for example with `vite-plugin-ssg` or a static pre-render step), because the site is a client-rendered SPA.

## Content (ESC Content Studio)

Website content is edited in **ESC Content Studio** (`../ESC_CMS`), the CMS shared with the ESC corporate website. When an editor publishes, the CMS writes `site.json`, `categories.json`, `resources.json` and `credits.json` into this site's `/content/` folder on the server. `loadLiveContent()` in [frontend/src/content/index.ts](frontend/src/content/index.ts) loads them before the first render.

- `shared/*.json` is the **bundled fallback**, used when `/content/` is missing (for example in local development). The backend also reads it for search and PDF checklists. Keep it in sync with `npm run content:extract` / `content:verify` in the CMS project when needed.
- In local development, the Vite dev server forwards `/content/*` to a local Content Studio (`http://localhost:8080`, see [frontend/vite.config.ts](frontend/vite.config.ts)). If the CMS is not running, the bundled content is used. Nothing is written into `frontend/public/`, so CMS data can never end up in a build.
- **Inquiry form:** when `VITE_CMS_URL` is set (see [frontend/.env.production](frontend/.env.production)), inquiries go to the Content Studio inbox and visitors get a `DVGW-YYYY-NNNNN` reference ([frontend/src/lib/cms.ts](frontend/src/lib/cms.ts)). Without it, they go to this project's own API (`/api/inquiries`). For local work with the CMS, copy `frontend/.env.example` to `frontend/.env.local`.

**Review before launch:**

- **Standards references** are indicative. Have ESC's certification experts confirm the DVGW worksheets and EN standards listed for each category (Content Studio › Product categories).
- **Case studies** in Resources are labelled *illustrative*. Replace them with approved client stories.
- **About → timeline:** add founding and milestone years (Content Studio › Company timeline).
- **Photography:** the industrial photos come from Wikimedia Commons under CC licences, with attribution at `/image-credits` and in `docs/IMAGE_CREDITS.md`. Replace them with ESC's own photography when available. The Technopark, office and water-aerial images come from the ESC corporate website.
- **Imprint and privacy links** point to the corporate site (`/imprint`, `/privacy-policy`).

## Project layout

```
shared/                    Bundled content JSON (fallback; live content comes from Content Studio)
frontend/                  React app
  src/pages/, components/, portal/
  src/content/index.ts     content types + loadLiveContent() from /content/
  src/lib/api.ts, cms.ts   this site's API client; Content Studio client (forms)
  public/.htaccess         Apache rules for BigRock
  .env.production          public build settings (VITE_CMS_URL)
backend/src/               Express app, routes/, db/ (schema.sql, seed.js), lib/checklistPdf.js
backend/test/              Integration tests
docs/                      Image credits
```
