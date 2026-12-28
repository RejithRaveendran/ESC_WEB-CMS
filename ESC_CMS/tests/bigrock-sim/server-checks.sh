#!/usr/bin/env bash
# Checks the Apache behaviour of the deployed simulation: routing, HTTPS redirect,
# security headers, caching, CORS and what must never be reachable.
#   Run from ESC_CMS after deploy.sh:  bash tests/bigrock-sim/server-checks.sh
set -uo pipefail
export MSYS_NO_PATHCONV=1
ADMIN=http://localhost:8180 ESC=http://localhost:8181 DVGW=http://localhost:8182
C=esc-bigrock-sim-web-1
fails=0
pass() { echo "  OK    $1"; }
fail() { echo "  FAIL  $1"; fails=$((fails + 1)); }
status() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
header() { curl -s -D - -o /dev/null "${@:2}" | tr -d '\r' | grep -i "^$1:" | head -1 | cut -d' ' -f2-; }
expect() { [ "$2" = "$3" ] && pass "$1" || fail "$1 (got '$2', expected '$3')"; }
expect_match() { [[ "$2" =~ $3 ]] && pass "$1" || fail "$1 (got '$2')"; }

echo "== Content Studio (admin.esc-ind.com)"
expect "admin app loads" "$(status $ADMIN/)" 200
expect "deep link falls back to the admin app" "$(curl -s $ADMIN/some/deep/link | grep -c 'ESC Content Studio')" 1
expect "API answers through .htaccess routing" "$(curl -s $ADMIN/api/auth/me)" '{"user":null,"csrf":null}'
expect "unknown API path is a JSON 404" "$(status $ADMIN/api/nope)" 404
expect "HTTP is redirected to HTTPS on the real domain" "$(status -H 'Host: admin.esc-ind.com' $ADMIN/)" 301
expect_match "redirect target is https" "$(header location -H 'Host: admin.esc-ind.com' $ADMIN/x)" '^https://admin\.esc-ind\.com/x'
expect "security header nosniff" "$(header x-content-type-options $ADMIN/api/auth/me)" nosniff
expect "API pages cannot be framed" "$(header x-frame-options $ADMIN/api/auth/me)" DENY
expect "admin HTML is not cached" "$(header cache-control $ADMIN/)" no-cache
expect_match "production hides PHP errors (bad JSON body)" "$(curl -s -X POST -H 'Content-Type: application/json' -d '{bad' $ADMIN/api/auth/login)" '^\{"error":"Invalid JSON body"\}$'

echo "== Things that must never be reachable"
# The backend lives outside the web root, so these URLs only ever return the admin app's fallback page.
for url in /esc_cms_backend/config.local.php /config.local.php /backend/config.local.php /api/../config.php /bootstrap.php; do
  expect "no PHP source or password at $url" "$(curl -s "$ADMIN$url" | grep -c 'sim-password\|<?php')" 0
done
expect_match "path traversal to the backend is refused" "$(status --path-as-is $ADMIN/../esc_cms_backend/config.local.php)" '^(400|403|404)$'
docker exec -u www-data "$C" sh -c 'mkdir -p /home/cpuser/admin.esc-ind.com/uploads/2026/12 && echo "<?php echo \"EXECUTED\";" > /home/cpuser/admin.esc-ind.com/uploads/2026/12/evil.php && echo "<h1>x</h1>" > /home/cpuser/admin.esc-ind.com/uploads/2026/12/evil.html'
expect "a PHP file in uploads/ is not executed" "$(status $ADMIN/uploads/2026/12/evil.php)" 403
expect "an HTML file in uploads/ is not served" "$(status $ADMIN/uploads/2026/12/evil.html)" 403
docker exec -u www-data "$C" rm -f /home/cpuser/admin.esc-ind.com/uploads/2026/12/evil.php /home/cpuser/admin.esc-ind.com/uploads/2026/12/evil.html
expect "no directory listing of uploads/" "$(status $ADMIN/uploads/)" 403

echo "== CORS for the website forms"
expect "preflight from the ESC site is allowed" "$(header access-control-allow-origin -X OPTIONS -H 'Origin: http://localhost:8181' -H 'Access-Control-Request-Method: POST' $ADMIN/api/public/forms/esc/contact)" "http://localhost:8181"
expect "preflight from the DVGW site is allowed" "$(header access-control-allow-origin -X OPTIONS -H 'Origin: http://localhost:8182' $ADMIN/api/public/forms/dvgw/inquiry)" "http://localhost:8182"
expect "other origins get no CORS permission" "$(header access-control-allow-origin -X OPTIONS -H 'Origin: https://evil.example' $ADMIN/api/public/forms/esc/contact)" ""
expect "admin API is never opened to other origins" "$(header access-control-allow-origin -H 'Origin: http://localhost:8181' $ADMIN/api/auth/me)" ""

echo "== ESC website (www.esc-ind.com)"
expect "homepage loads" "$(status $ESC/)" 200
expect "stylesheet in css/" "$(status "$ESC/css/styles.css?v=20261210_cms2")" 200
expect "CMS data file written on publish" "$(status $ESC/cms-data/articles.js)" 200
expect "CMS data is always re-checked (no-cache)" "$(header cache-control $ESC/cms-data/articles.js)" no-cache
expect "site scripts are cached for a month" "$(header cache-control $ESC/js/nav.js)" "public, max-age=2592000"
expect "pages are re-checked" "$(header cache-control $ESC/news.html)" no-cache
expect "HTTP is redirected to HTTPS on the real domain" "$(status -H 'Host: www.esc-ind.com' $ESC/)" 301
expect "no directory listing" "$(status $ESC/js/)" 403

echo "== DVGW website (dvgw.esc-ind.com)"
expect "homepage loads" "$(status $DVGW/)" 200
expect "React route /faq is served by index.html" "$(curl -s $DVGW/faq | grep -c '<div id=\"root\">')" 1
expect "React route /certification-requirements/valves works" "$(status $DVGW/certification-requirements/valves)" 200
expect "content written by the CMS is served as JSON" "$(header content-type $DVGW/content/site.json)" "application/json"
expect "missing content file is a real 404 (not the app)" "$(status $DVGW/content/missing.json)" 404
expect_match "built assets are cached long-term" "$(header cache-control "$DVGW/assets/$(curl -s $DVGW/ | grep -o 'assets/index-[^"]*\.js' | head -1 | cut -d/ -f2)")" 'immutable'
expect "HTTP is redirected to HTTPS on the real domain" "$(status -H 'Host: dvgw.esc-ind.com' $DVGW/)" 301
expect "PDF checklists are generated into the build" "$(header content-type $DVGW/checklists/valves.pdf)" "application/pdf"

echo
[ $fails -eq 0 ] && echo "All server checks passed." || echo "$fails check(s) failed."
exit $fails
