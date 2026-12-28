# BigRock simulation (pre-deployment check)

A local copy of the BigRock hosting setup in Docker, used to test a release **before** uploading it:

| Container | Stands in for |
|---|---|
| `web`: Apache 2.4 + PHP 8.3, `.htaccess` enabled | the cPanel web server, with the account layout `/home/cpuser/…` |
| `db`: MariaDB 10.6 | the cPanel MySQL database (created as `latin1`, the worst case) |
| `mysql8`: MySQL 8.0 (optional profile) | a server running MySQL instead of MariaDB |

| Address | Site |
|---|---|
| http://localhost:8180 | admin.esc-ind.com: Content Studio (sign in as `admin@esc.local` / `EscAdmin2026`) |
| http://localhost:8181 | www.esc-ind.com: ESC website |
| http://localhost:8182 | dvgw.esc-ind.com: DVGW website (static build, client portal off) |

## Run

Requirements: Docker Desktop, Node 20+, Microsoft Edge or Chrome.

```bash
bash tests/bigrock-sim/check-all.sh      # build, deploy, run every check (about 10 minutes)
```

It runs the same steps as a real deployment (README › Deployment): build, upload without `cms-data/` and `content/`, then `migrate` (twice), `import`, `create-admin` and `publish`. After that it runs:

| Suite | What it checks |
|---|---|
| `server-checks.sh` | HTTPS redirects, `/api` routing, admin and React route fallbacks, security headers, caching, CORS, PDF checklists. Also checks that config files, PHP source and uploaded scripts are never served |
| `tests/e2e/websites.e2e.mjs` | Every ESC page loads; CMS-built cards equal the original HTML (EN/DE); publishing changes both sites; both forms reach the inbox |
| `tests/e2e/admin.e2e.mjs` | The whole admin UI, used through its buttons: every collection, editing, drafts, history, publish/unpublish/delete, validation, reordering, media library, inbox, users and roles, password change, activity log, phone layout |
| `tests/e2e/features.e2e.mjs` | ESC language switch on every page, menus, careers, all case studies, office selector; every DVGW page, FAQ, checklist, search, PDF downloads, client portal hidden |

Individual steps: `docker compose -f tests/bigrock-sim/docker-compose.yml up -d --build`, then `bash tests/bigrock-sim/deploy.sh` and `bash tests/bigrock-sim/server-checks.sh`.

Stop it with `docker compose -f tests/bigrock-sim/docker-compose.yml down` (add `-v` to delete the databases).
