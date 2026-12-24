#!/usr/bin/env bash
# tests/test_scroll.sh: run tests/scroll.test.js against a running preview.
#
#   docker build -t multiweb-preview . && docker run -d --rm --name multiweb-preview -p 8088:80 multiweb-preview
#   BASE_URL=http://localhost:8088 bash tests/test_scroll.sh
#
# It needs a browser, so it runs in the puppeteer image (this host's Node is too old and
# its Chrome cannot be driven from the sandbox). Exit: 0 all pass, 1 a check failed,
# 3 it could not run at all, which is never a pass.
set -uo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BASE_URL="${BASE_URL:-http://localhost:8088}"
IMAGE="${PUPPETEER_IMAGE:-zenika/alpine-chrome:with-puppeteer}"
command -v docker >/dev/null || { echo "test_scroll: docker not found"; exit 3; }
docker image inspect "$IMAGE" >/dev/null 2>&1 || { echo "test_scroll: image $IMAGE missing (docker pull $IMAGE)"; exit 3; }
curl -fsS -o /dev/null "$BASE_URL/" || { echo "test_scroll: nothing serves $BASE_URL/"; exit 3; }
docker run --rm --network host -v "$ROOT/tests:/tests:ro" -w /usr/src/app \
  -e NODE_PATH=/usr/src/app/node_modules -e BASE_URL="$BASE_URL" -e ONLY="${ONLY:-}" -e PAGE="${PAGE:-/}" \
  --entrypoint node "$IMAGE" /tests/scroll.test.js
