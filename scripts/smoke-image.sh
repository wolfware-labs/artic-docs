#!/usr/bin/env bash
# Runs the built site image and checks routing, headers and the runtime user.
# Usage: scripts/smoke-image.sh <image-ref>
set -Eeuo pipefail
trap 'code=$?; [ "$BASH_SUBSHELL" -gt 0 ] || echo "FAIL: line $LINENO ended with status $code" >&2' ERR

image="${1:?usage: smoke-image.sh <image-ref>}"
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# First matches are taken with `sed -n 1p`, which reads to the end, so the writer never meets a closed pipe.
# pipefail would report that broken pipe (141), and the `||` after an assignment would hide it or blame another cause.
marker="$(grep -o '<title>[^<]*' "$root/dist/404.html" | sed -n 1p | sed 's/^<title>//')" || true
[ -n "$marker" ] || { echo "FAIL: no <title> in dist/404.html"; exit 1; }

cid=""
tmp="$(mktemp -d)"
cleanup() {
  [ -z "$cid" ] || docker rm -f "$cid" >/dev/null 2>&1 || true
  rm -rf "$tmp"
}
trap cleanup EXIT

fail() { echo "FAIL: $1"; exit 1; }
ok() { echo "ok: $1"; }

cid="$(docker run -d -p 127.0.0.1::8080 "$image")" || fail "container starts"
port="$(docker port "$cid" 8080/tcp | sed -n 1p | sed 's/.*://')" || fail "container publishes port 8080"
[ -n "$port" ] || fail "container publishes port 8080"
base="http://127.0.0.1:$port"

ready=""
for _ in $(seq 1 20); do
  if curl -fsS -o /dev/null "$base/" 2>/dev/null; then ready=1; break; fi
  sleep 0.5
done
[ -n "$ready" ] || fail "/ answers within 10s"

# Fetches a path, leaving status in $status, headers in $tmp/h, body in $tmp/b.
get() {
  status="$(curl -sS -D "$tmp/h" -o "$tmp/b" -w '%{http_code}' "$base$1")"
}
header() { grep -i "^$1:" "$tmp/h" | sed -n 1p | cut -d: -f2- | tr -d '\r' | sed 's/^ *//'; }

get /
[ "$status" = 200 ] || fail "/ returns 200 (got $status)"
grep -q '<title>' "$tmp/b" || fail "/ body contains <title>"
ok "/ returns 200 with a title"
cp "$tmp/b" "$tmp/index.html"
cp "$tmp/h" "$tmp/index.h"

[ "$(header Cache-Control)" = "no-cache" ] || fail "/ Cache-Control is no-cache"
ok "/ Cache-Control: no-cache"
[ "$(header X-Content-Type-Options)" = "nosniff" ] || fail "/ X-Content-Type-Options is nosniff"
ok "/ X-Content-Type-Options: nosniff"
[ "$(header Referrer-Policy)" = "strict-origin-when-cross-origin" ] || fail "/ Referrer-Policy"
ok "/ Referrer-Policy: strict-origin-when-cross-origin"
server="$(header Server)" || true # no Server header shows no version either
[[ "$server" != *[0-9]* ]] || fail "/ Server hides the nginx version"
ok "/ Server has no version"

get /docs/
[ "$status" = 200 ] || fail "/docs/ returns 200 (got $status)"
ok "/docs/ returns 200"

get /docs
[ "$status" = 301 ] || fail "/docs returns 301 (got $status)"
[ "$(header Location)" = "/docs/" ] || fail "/docs Location is /docs/ (got $(header Location))"
ok "/docs redirects to /docs/"

# Share cards are rendered at build time; a page's og:image must point at one that exists.
get /docs/concepts/signals/
grep -q 'property="og:image" content="https://artic.rs/og/docs/concepts/signals.png?v=' "$tmp/b" ||
  fail "/docs/concepts/signals/ links its own share card"
for card in /og/index.png /og/docs/concepts/signals.png; do
  get "$card"
  [ "$status" = 200 ] || fail "$card returns 200 (got $status)"
  [ "$(header Content-Type)" = "image/png" ] || fail "$card is a PNG (got $(header Content-Type))"
  ok "$card is a PNG"
done

# Search engines and browsers fetch /favicon.ico directly, often without reading a page.
get /favicon.ico
[ "$status" = 200 ] || fail "/favicon.ico returns 200 (got $status)"
[ "$(header Content-Type)" = "image/x-icon" ] || fail "/favicon.ico is an icon (got $(header Content-Type))"
ok "/favicon.ico is an icon"
curl -sS -H 'Accept-Encoding: gzip' -D "$tmp/h" -o /dev/null "$base/favicon.ico"
# No Content-Encoding header makes header's grep fail; that is the case to report, not to exit on.
gz="$(header Content-Encoding || true)"
[ "$gz" = "gzip" ] || fail "/favicon.ico is sent gzipped (got '${gz:-none}')"
ok "/favicon.ico is sent gzipped"
get /brand/favicon-32.png
[ "$status" = 200 ] || fail "/brand/favicon-32.png returns 200 (got $status)"
[ "$(header Content-Type)" = "image/png" ] || fail "/brand/favicon-32.png is a PNG (got $(header Content-Type))"
ok "/brand/favicon-32.png is a PNG"

get /no-such-page/
[ "$status" = 404 ] || fail "/no-such-page/ returns 404 (got $status)"
grep -qF "$marker" "$tmp/b" || fail "404 body contains '$marker'"
ok "/no-such-page/ returns the 404 page"

css="$(grep -o '/_astro/[^"]*\.css' "$tmp/index.html" | sed -n 1p)" || true
[ -n "$css" ] || fail "/ references a /_astro css file"
get "$css"
[ "$status" = 200 ] || fail "$css returns 200 (got $status)"
[ "$(header Cache-Control)" = "public, max-age=31536000, immutable" ] || fail "$css Cache-Control is immutable"
ok "$css is cached as immutable"
[ "$(header X-Content-Type-Options)" = "nosniff" ] || fail "$css keeps security headers"
ok "$css keeps security headers"

uid="$(docker exec "$cid" id -u)"
[ "$uid" != 0 ] || fail "container user is not root"
ok "container runs as uid $uid"
