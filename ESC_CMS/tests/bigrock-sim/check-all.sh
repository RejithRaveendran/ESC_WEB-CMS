#!/usr/bin/env bash
# Pre-deployment check: deploys all three projects into the BigRock simulation and runs every
# server and browser test against it. Run from ESC_CMS:  bash tests/bigrock-sim/check-all.sh
set -uo pipefail
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")/../.."

docker compose -f tests/bigrock-sim/docker-compose.yml up -d --build --wait >/dev/null || exit 1
bash tests/bigrock-sim/deploy.sh || exit 1

export E2E_CMS=http://localhost:8180/ E2E_ESC=http://localhost:8181/ E2E_DVGW=http://localhost:8182/ E2E_PORTAL=off
export E2E_RESET_CMD="docker exec -u www-data -w /home/cpuser/esc_cms_backend esc-bigrock-sim-web-1 php cli.php clear-rate-limits"
NODE="node --experimental-websocket --no-warnings"
failed=0

echo; echo "######## Server (Apache, .htaccess, security)"
bash tests/bigrock-sim/server-checks.sh || failed=$((failed + 1))
for suite in websites admin features; do
  echo; echo "######## Browser: $suite"
  eval "$E2E_RESET_CMD" >/dev/null
  $NODE "tests/e2e/$suite.e2e.mjs" || failed=$((failed + 1))
done

echo
if [ $failed -eq 0 ]; then echo "ALL CHECKS PASSED: ready to deploy."; else echo "$failed SUITE(S) FAILED: do not deploy."; fi
exit $failed
