#!/usr/bin/env bash
# Deploys the three projects into the BigRock simulation exactly as the README describes
# for the real server, then sets up the CMS with MariaDB.
#   Run from ESC_CMS:  bash tests/bigrock-sim/deploy.sh
set -euo pipefail
# Git Bash on Windows: keep container paths (/home/cpuser/...) as they are, convert local paths explicitly.
export MSYS_NO_PATHCONV=1
host() { if command -v cygpath >/dev/null; then cygpath -m "$1"; else echo "$1"; fi; }

CMS="$(cd "$(dirname "$0")/../.." && pwd)"
ROOT="$(cd "$CMS/.." && pwd)"
C=esc-bigrock-sim-web-1
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

echo "== Build: admin UI and DVGW site (as for production, but pointing at the simulated CMS)"
(cd "$CMS/admin" && npm run build >/dev/null)
(cd "$ROOT/ESC_DVGW" && VITE_CMS_URL=http://localhost:8180 npm run build >/dev/null)

echo "== Stage the upload (never the generated cms-data/ or content/ folders)"
mkdir -p "$STAGE/admin" "$STAGE/backend" "$STAGE/esc" "$STAGE/dvgw"
cp -r "$CMS/public/." "$STAGE/admin/"
find "$STAGE/admin/uploads" -mindepth 1 ! -name .htaccess -exec rm -rf {} + 2>/dev/null || true
cp -r "$CMS/backend/." "$STAGE/backend/"
rm -rf "$STAGE/backend/data" "$STAGE/backend/config.local.php"
cp -r "$ROOT/ESC_Website/ESC_Complete_Website/." "$STAGE/esc/"
rm -rf "$STAGE/esc/cms-data"
cp -r "$ROOT/ESC_DVGW/frontend/dist/." "$STAGE/dvgw/"
test ! -e "$STAGE/dvgw/content" || { echo "ERROR: the DVGW build contains content/"; exit 1; }
# The live config.js points at https://admin.esc-ind.com; the simulation's CMS is on :8180.
sed -i "s#local ? 'http://localhost:8080'#local ? 'http://localhost:8180'#" "$STAGE/esc/js/config.js"

cat > "$STAGE/backend/config.local.php" <<'PHP'
<?php
// Simulation of the BigRock config.local.php
return [
    'env' => 'production',
    'db' => ['driver' => 'mysql', 'host' => 'db', 'port' => 3306, 'name' => 'cpuser_esccms', 'user' => 'cpuser_esccms', 'pass' => 'sim-password-123'],
    'public_url' => 'http://localhost:8180',
    'upload_dir' => '/home/cpuser/admin.esc-ind.com/uploads',
    'publish_dirs' => ['esc' => '/home/cpuser/public_html/cms-data', 'dvgw' => '/home/cpuser/dvgw.esc-ind.com/content'],
    'site_urls' => ['esc' => 'http://localhost:8181/', 'dvgw' => 'http://localhost:8182/'],
    'cors_origins' => ['http://localhost:8181', 'http://localhost:8182'],
    'secure_cookies' => false, // the simulation runs without HTTPS
];
PHP

echo "== Upload (fresh copy, like a first deployment)"
docker exec "$C" sh -c 'rm -rf /home/cpuser/admin.esc-ind.com/* /home/cpuser/admin.esc-ind.com/.htaccess /home/cpuser/public_html/* /home/cpuser/public_html/.htaccess /home/cpuser/dvgw.esc-ind.com/* /home/cpuser/dvgw.esc-ind.com/.htaccess /home/cpuser/esc_cms_backend/*'
docker cp "$(host "$STAGE/admin")/." "$C:/home/cpuser/admin.esc-ind.com/"
docker cp "$(host "$STAGE/backend")/." "$C:/home/cpuser/esc_cms_backend/"
docker cp "$(host "$STAGE/esc")/." "$C:/home/cpuser/public_html/"
docker cp "$(host "$STAGE/dvgw")/." "$C:/home/cpuser/dvgw.esc-ind.com/"
docker cp "$(host "$CMS/tools/seed.json")" "$C:/home/cpuser/seed.json"
docker exec "$C" chown -R www-data:www-data /home/cpuser

echo "== Fresh, empty database (worst case: an older server whose default charset is latin1)"
docker exec esc-bigrock-sim-db-1 mariadb -uroot -proot-sim -e "DROP DATABASE IF EXISTS cpuser_esccms; CREATE DATABASE cpuser_esccms CHARACTER SET latin1; GRANT ALL PRIVILEGES ON cpuser_esccms.* TO 'cpuser_esccms'@'%';"
docker exec esc-bigrock-sim-db-1 mariadb -uroot -proot-sim -N -e "SELECT CONCAT('   database default charset: ', DEFAULT_CHARACTER_SET_NAME) FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = 'cpuser_esccms'"

echo "== Set up the CMS (README step 7), as the hosting user"
docker exec -u www-data -w /home/cpuser/esc_cms_backend "$C" php cli.php migrate
docker exec -u www-data -w /home/cpuser/esc_cms_backend "$C" php cli.php migrate   # must be safe to run twice
docker exec -u www-data -w /home/cpuser/esc_cms_backend "$C" php cli.php import ../seed.json
docker exec -u www-data -w /home/cpuser/esc_cms_backend -e CMS_ADMIN_PASSWORD=EscAdmin2026 "$C" php cli.php create-admin admin@esc.local "ESC Administrator"
docker exec -u www-data -w /home/cpuser/esc_cms_backend "$C" php cli.php publish
echo "== Deployed: admin http://localhost:8180  ESC http://localhost:8181  DVGW http://localhost:8182"
