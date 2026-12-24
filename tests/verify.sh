#!/usr/bin/env bash
# tests/verify.sh — the deterministic check that MultiWeb is in the state we think it is.
#
# Runs OFFLINE against the working tree. No network, no build step, no npm. Everything it
# asserts is something that has actually been wrong on this site at least once, and the
# comment above each check says which.
#
# Optional: if a preview container is already serving the site, point BASE_URL at it and
# the last group also checks the response headers nginx really sends:
#
#   docker build -t multiweb-preview . && docker run -d --rm --name multiweb-preview -p 8088:80 multiweb-preview
#   BASE_URL=http://localhost:8088 bash tests/verify.sh
#
# Exit: 0 all checks pass, 1 at least one check failed.
#
# Design detector: run separately, it needs Docker and the qpc-impeccable image.
#   DETECT=/path/to/detect.sh bash tests/verify.sh
# Exit 0 (clean) and 2 (findings) are both accepted here; 3 is NOT — 3 means the detector
# never ran, and a green build on a page nobody looked at is exactly the failure that let
# gmap.js 404 in production for years.
set -uo pipefail
# The asset lock hashes `find | sort -z`, and sort orders by the locale's collation: the
# same tree hashed 84f33e00... under en_US.UTF-8 and c902fcbd... under C (audit L-012), so
# a normal shell reported "assets/ changed without a version bump" on an untouched tree.
# A false failure trains people to ignore the real one. Pin the locale for the whole run.
export LC_ALL=C

# pipefail makes one shape in this file a liar: `printf '%s' "$page" | grep -q PAT`.
# grep -q exits at the FIRST match, printf then takes SIGPIPE, and the pipeline reports
# 141 even though the pattern was found. It behaved for years because the pages were
# small enough that printf finished writing before grep quit; at 265 KB it started
# failing, and what it printed was "/ did not answer in Spanish — something is
# negotiating on Accept-Language", about a page that was perfectly Spanish. A here-string
# has no pipe and no signal, so the status is grep's alone. Group 0 keeps it that way.

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

FAILED=0
pass() { printf '  \033[32mok\033[0m   %s\n' "$1"; }
fail() { printf '  \033[31mFAIL\033[0m %s\n' "$1"; FAILED=1; }
head1() { printf '\n== %s\n' "$1"; }

# Eight files, four pages: since 2026-08-29 every page of this site exists in Spanish
# at the URL it always had and in English under /en/, and both are generated from
# i18n/templates + i18n/strings.json (see group 24). Every check below that iterates
# HTML_PAGES therefore checks the English half too, which is the point — an accessibility
# or SEO regression that only lands on one language is exactly the kind that ships.
HTML_PAGES=(src/index.html src/inscripcion.html src/eventos.html src/enlaces.html src/404.html
            src/en/index.html src/en/inscripcion.html src/en/eventos.html src/en/enlaces.html src/en/404.html)
ES_PAGES=(src/index.html src/inscripcion.html src/eventos.html src/enlaces.html src/404.html)

# ---------------------------------------------------------------------------
head1 "0. This script cannot report a false failure through a broken pipe"
# Done in Python because a shell one-liner that greps for this shape CONTAINS the shape,
# and reports itself. Here the needle is assembled from two halves at run time, so the
# line that looks for it is not a line that matches it. Comments are skipped: this file
# explains the trap in prose near the top, and prose is not a pipeline.
offenders=$(python3 - "${BASH_SOURCE[0]}" <<'PYPIPE'
import re, sys
needle = re.compile(r"printf '%" + r"s' \"\$[A-Za-z_][A-Za-z0-9_]*\" \| grep -q")
for n, line in enumerate(open(sys.argv[1], encoding="utf-8"), 1):
    if line.lstrip().startswith("#"):
        continue
    if needle.search(line):
        print("%d:%s" % (n, line.rstrip()))
PYPIPE
)
if [ -n "$offenders" ]; then
  fail "a check pipes a captured page into grep -q; under pipefail SIGPIPE reads as a failure"
  printf '       %s\n' "$offenders"
else
  pass "no check pipes a captured page into grep -q — here-strings only"
fi

# ---------------------------------------------------------------------------
head1 "1. Every local asset a page references actually exists"
# WHY: index.html shipped <script src="../assets/js/gmap.js"> for years against a file that
# is not in the repo. nginx answered it with 404.html, so the browser downloaded 2 KB of
# HTML and tried to execute it as JavaScript, on every single page view. Nothing in the
# repo noticed. This check is the one that would have caught it.
#
# The served tree is not the source tree: the Dockerfile copies src/ to the web root and
# assets/ *beneath* it, so a page's "../assets/x" resolves to "<root>/assets/x" because the
# browser clamps ".." at the root. We resolve references the same way the browser does.
# Resolution is done in Python because it now has to be exact: with a second language
# tree under src/en/ a reference is only correct relative to the directory the page is
# SERVED from, and "../assets/x" means one thing from / and another from /en/. Doing it
# with sed the old way would have silently passed a link that 404s in the container.
python3 - > /tmp/verify-missing.$$ 2>&1 <<'PYREF'
import pathlib, posixpath, re

ROOT = pathlib.Path(".")
pages = sorted(ROOT.glob("src/*.html")) + sorted(ROOT.glob("src/en/*.html"))
# nginx serves a few pretty URLs that are not files: /enlaces, /en/enlaces, /stream.
conf = (ROOT / "nginx/default.conf").read_text(encoding="utf-8")
locations = set(re.findall(r"location\s*=\s*(/\S*)", conf))

for page in pages:
    served = "/" + str(page.relative_to("src")).replace("index.html", "")
    base = posixpath.dirname(posixpath.join("/", str(page.relative_to("src")))) + "/"
    for ref in re.findall(r'(?:href|src)="([^"]+)"', page.read_text(encoding="utf-8")):
        if re.match(r"^(https?:|//|data:|mailto:|tel:|#)", ref):
            continue
        clean = ref.split("?")[0].split("#")[0]
        if not clean:
            continue
        url = clean if clean.startswith("/") else posixpath.join(base, clean)
        url = posixpath.normpath(url)
        # a page at the root has base "//", which normpath keeps; one slash is the URL
        url = "/" + url.lstrip("/")
        if clean.endswith("/") and not url.endswith("/"):
            url += "/"
        if url in locations or url.rstrip("/") in locations:
            continue                      # nginx answers this one without a file
        rel = url.lstrip("/")
        rel = re.sub(r"^assets/v[0-9]+/", "assets/", rel)
        if rel.endswith("/") or rel == "":
            rel += "index.html"
        disk = ROOT / rel if rel.startswith("assets/") else ROOT / "src" / rel
        if not disk.is_file():
            print("MISSING %s -> %s (looked for %s)" % (page, ref, disk))
PYREF
missing=$(wc -l < /tmp/verify-missing.$$)
if [ "$missing" -eq 0 ]; then
  pass "no page references a local file that does not exist"
else
  cat /tmp/verify-missing.$$
  fail "$missing reference(s) point at a file that is not in the repo"
fi
rm -f /tmp/verify-missing.$$

# WHY: CSS can 404 too. style.css referenced ../images/3.jpg and ../images/7.jpg for years.
# Those are on dead selectors so no visitor requests them, but a dead reference in a
# stylesheet is a dead reference.
cssmissing=0
while IFS= read -r line; do
  f="${line%%:*}"; u="${line#*:}"
  clean="${u%%\?*}"; clean="${clean%%#*}"
  d="$(dirname "$f")/$clean"
  d="$(printf '%s' "$d" | sed -E 's#/[^/]+/\.\./#/#g; s#/[^/]+/\.\./#/#g')"
  [ -e "$d" ] || { echo "MISSING $f -> $u"; cssmissing=$((cssmissing+1)); }
done < <(grep -rhoE "url\(\.\./[^)\"']+\)" assets/css/style.css assets/css/enlaces.css assets/css/404.css 2>/dev/null \
         | sed -E "s#^url\(##; s#\)\$##" | sed "s#^#assets/css/x.css:#")
[ "$cssmissing" -eq 0 ] && pass "our own stylesheets reference no missing image" \
                        || fail "$cssmissing stylesheet reference(s) point at a missing file"

# ---------------------------------------------------------------------------
head1 "2. Every <img> declares width and height"
# WHY: none of the 16 <img> on the homepage declared dimensions, so the browser could not
# reserve their space and an 11,000 px document reflowed as 2.4 MB of imagery arrived.
# The attributes give the browser the aspect ratio; the CSS still decides the rendered size,
# which is why every rule that sizes an <img> must also say height: auto (checked below).
noattr=0
for page in "${HTML_PAGES[@]}"; do
  # tolerate img tags broken across lines
  imgs=$(tr '\n' ' ' < "$page" | grep -oE '<img[^>]*>')
  while IFS= read -r img; do
    [ -z "$img" ] && continue
    case "$img" in
      *width=*) ;; *) echo "NO width/height in $page: $img"; noattr=$((noattr+1)); continue ;;
    esac
    case "$img" in
      *height=*) ;; *) echo "NO width/height in $page: $img"; noattr=$((noattr+1)) ;;
    esac
  done <<< "$imgs"
done
[ "$noattr" -eq 0 ] && pass "all <img> carry width and height" \
                    || fail "$noattr <img> without width/height"

# WHY: a width/height attribute on an image the CSS also sizes will stretch it unless the
# CSS says height: auto. Adding the attributes without this is how a "no visual change"
# change becomes a squashed logo.
sizedmissingauto=0
# 2026-12-23: the wordmark is an inline SVG and the hexagon frame of the old hero is gone, so the
# two rules named here before size nothing. The images the redesign sizes from CSS take their place.
for cls in 'prensa-1 img' 'casa-foto img'; do
  block=$(awk -v c=".$cls" '$0 ~ "^"c" *\\{" {f=1} f {print} f && /\}/ {f=0}' assets/css/home.css)
  grep -qE 'height: *(auto|100%)|width: *auto' <<<"$block" \
    || { echo "  .$cls sizes an <img> but never says height: auto (or 100% of a fixed-ratio frame)"; sizedmissingauto=$((sizedmissingauto+1)); }
done
[ "$sizedmissingauto" -eq 0 ] && pass "CSS rules that size an <img> also set height: auto" \
                              || fail "$sizedmissingauto rule(s) size an <img> without height: auto"

# ---------------------------------------------------------------------------
head1 "3. Every target=\"_blank\" carries a rel"
# WHY: all 16 external links on the homepage opened a new tab with no rel, leaking the full
# referrer. enlaces.html already did it right — the pattern existed in the repo and simply
# had not been applied anywhere else.
norel=0
for page in "${HTML_PAGES[@]}"; do
  n=$(tr '\n' ' ' < "$page" | grep -oE '<a[^>]*target="_blank"[^>]*>' | grep -vc 'rel=')
  [ "$n" -gt 0 ] && { echo "  $page: $n"; norel=$((norel+n)); }
done
[ "$norel" -eq 0 ] && pass "every target=_blank has a rel" || fail "$norel target=_blank without rel"

# ---------------------------------------------------------------------------
head1 "4. Every icon-only link has an accessible name"
# WHY: the 15 social icons were <a> wrapping <li> wrapping an empty <span> styled by an icon
# font. A screen reader announced "link" fifteen times with no destination. Also: <a> is not
# a permitted child of <ul> — the nesting was inverted.
unnamed=$(tr '\n' ' ' < src/index.html src/en/index.html \
  | grep -oE '<a [^>]*>[[:space:]]*(<li>[[:space:]]*)?<span class="ion-[^"]*"[^>]*></span>' \
  | grep -vc 'aria-label=')
[ "${unnamed:-0}" -eq 0 ] && pass "no icon-only link without aria-label" \
                          || fail "$unnamed icon-only link(s) with no accessible name"

invalid=$(tr '\n' ' ' < src/index.html src/en/index.html | grep -cE '<ul[^>]*>[[:space:]]*<a ')
[ "$invalid" -eq 0 ] && pass "no <a> is a direct child of a <ul>" \
                     || fail "$invalid <ul> with an <a> as a direct child (invalid HTML)"

# ---------------------------------------------------------------------------
head1 "5. Image byte budgets"
# WHY: the byte budget on this site was precisely inverted — the hero photograph every
# visitor sees first was 58 KB while a press thumbnail eight scrolls down was 394 KB, and
# three event cards were stored at 1536 px to be displayed at 360. Budgets are set from the
# measured post-optimisation sizes with ~15% headroom, so a re-export that quietly balloons
# fails here instead of on someone's phone data plan.
# A budget that has to be raised is a decision, not an accident: raise it in this file and
# say why in the commit.
budget_check() { # <path> <max bytes>
  if [ ! -e "$1" ]; then fail "missing image $1"; return; fi
  sz=$(stat -c%s "$1")
  if [ "$sz" -le "$2" ]; then pass "$(printf '%-34s %7d B  (budget %d)' "$1" "$sz" "$2")"
  else fail "$(printf '%-34s %7d B  OVER budget %d' "$1" "$sz" "$2")"; fi
}
budget_check assets/images/news_1.webp   50000
budget_check assets/images/news_2.webp   46000
budget_check assets/images/news_3.webp   58000
budget_check assets/images/news_4.webp   58000
budget_check assets/images/news_5.webp   40000
budget_check assets/images/news_6.webp   50000
budget_check assets/images/news_7.webp   62000
budget_check assets/images/news_8.webp   82000
budget_check assets/images/cianciathon.webp    32000
budget_check assets/images/gamejam.webp        50000
budget_check assets/images/uagames-devcon.webp 68000
budget_check assets/images/eps.webp        13000
budget_check assets/images/ua.webp         18000
budget_check assets/images/pca.webp        12000
budget_check assets/images/mtua-logo.webp  30000
budget_check assets/images/multitec-logo.webp 10000


# WHY: total page weight is the number a visitor actually feels. 3.68 MB was the homepage
# before Stage 1.
#
# Split in two on 2026-08-31, and the reason matters. The homepage now carries a real event
# archive: every event the association has ever run, each with its own picture, inside a
# horizontally scrolled strip where every image is loading="lazy" and about three are
# visible at a time. A single sum-on-disk stopped measuring anything a visitor feels — it
# would fail on the fortieth event while the actual first-paint cost had not moved.
#
# So: everything a visitor loads on arrival keeps the original strict budget, and the
# gallery gets its own, with a per-file ceiling so that no single image can be careless.
CHROME=0
GALLERY=0
BIGGEST=0
for f in $(grep -oE 'assets/(v[0-9]+/)?images/([A-Za-z0-9_-]+/)?[A-Za-z0-9_.-]+' src/index.html assets/css/style.css \
           | sed -E 's#^[^:]*:##; s#assets/v[0-9]+/#assets/#' | sort -u); do
  [ -e "$f" ] || continue
  sz=$(stat -c%s "$f")
  case "$f" in
    assets/images/events/*|assets/images/emblems/*)
      GALLERY=$((GALLERY + sz))
      [ "$sz" -gt "$BIGGEST" ] && BIGGEST=$sz ;;
    *) CHROME=$((CHROME + sz)) ;;
  esac
done
# 700000 -> 950000 on 2026-09-05: the redesign put seven photographs on the page that were
# not there before (the hero, five activity tiles, the Multicasa), all under 80 KB each and
# all but the hero loading="lazy". Bootstrap, jQuery and Owl (~250 KB) left the same day, so
# what a visitor downloads on arrival is still smaller than it was.
if [ "$CHROME" -le 950000 ]; then pass "page chrome and press imagery: $CHROME B (budget 950000)"
else fail "page chrome and press imagery: $CHROME B, over the 950000 budget"; fi
# 60 KB per picture at 800x500 WebP is generous for a card drawn at 300x176; anything over
# it is an export that was not resized, which is the mistake this catches.
if [ "$BIGGEST" -le 60000 ]; then pass "largest single event image: $BIGGEST B (ceiling 60000)"
else fail "largest single event image: $BIGGEST B, over the 60000 ceiling — resize it"; fi
if [ "$GALLERY" -le 3000000 ]; then pass "event gallery (all lazy): $GALLERY B (budget 3000000)"
else fail "event gallery: $GALLERY B, over the 3000000 budget"; fi

# ---------------------------------------------------------------------------
head1 "6. nginx serves compressed, cacheable bytes"
# WHY: gzip was simply never turned on, and Cloud Run does not compress for you — 450 KB of
# text went over the wire uncompressed on every cold visit. And there was no Cache-Control
# at all, on HTML or on assets, so every repeat visitor revalidated all 48 requests.
CONF=nginx/default.conf
# whitespace-tolerant: the directives in default.conf are column-aligned
for d in 'gzip +on;' 'gzip_min_length +256;' 'gzip_types' 'gzip_vary +on;'; do
  grep -qE "^ *$d" "$CONF" && pass "nginx: ${d/ +/ }" || fail "nginx: missing ${d/ +/ }"
done
grep -q 'max-age=31536000, immutable' "$CONF" && pass "nginx: immutable cache on versioned assets" \
  || fail "nginx: no immutable Cache-Control"
grep -q 'Cache-Control "no-cache"' "$CONF" && pass "nginx: no-cache on HTML" \
  || fail "nginx: HTML is not marked no-cache"

# ---------------------------------------------------------------------------
head1 "7. The cache-busting version is consistent, and matches the assets on disk"
# WHY: 'immutable, max-age=31536000' without a busting scheme is a trap — the next edit to
# style.css would never reach a returning visitor. The scheme here is a version segment in
# the URL (/assets/v3/css/style.css), rewritten back to /assets/css/style.css by nginx, so
# bumping one number retires every cached asset at once and no build step is needed.
#
# The failure mode of that scheme is forgetting to bump it. So this check pins a manifest
# hash of assets/: change any asset without bumping the version and it fails here, with the
# exact command to fix it. That is the whole reason the long cache is safe.
declare -A vers=()
for page in "${HTML_PAGES[@]}"; do
  for v in $(grep -oE 'assets/v[0-9]+/' "$page" | sed -E 's#assets/(v[0-9]+)/#\1#' | sort -u); do
    vers["$v"]=1
  done
done
if [ "${#vers[@]}" -eq 0 ]; then
  fail "no page uses a versioned /assets/vN/ URL — the immutable cache has no busting scheme"
elif [ "${#vers[@]}" -gt 1 ]; then
  fail "pages disagree on the asset version: ${!vers[*]}"
else
  ASSET_VERSION="${!vers[*]}"
  pass "all pages use one asset version ($ASSET_VERSION)"
  # every local /assets/ URL in a page must be versioned, or it gets the short cache and
  # silently loses the benefit
  unver=0
  for page in "${HTML_PAGES[@]}"; do
    n=$(grep -oE '(href|src)="[^"]*assets/[^"]+"' "$page" | grep -cv "assets/v[0-9]*/") || true
    [ "$n" -gt 0 ] && { echo "  $page: $n unversioned /assets/ URL(s)"; unver=$((unver+n)); }
  done
  [ "$unver" -eq 0 ] && pass "no page links an unversioned /assets/ URL" \
                     || fail "$unver unversioned /assets/ URL(s)"

  LOCK=tests/assets.lock
  NOW="$(find assets -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum | cut -d' ' -f1)"
  if [ ! -f "$LOCK" ]; then
    fail "$LOCK is missing — run: tests/update-assets-lock.sh"
  else
    WANT_V=$(grep '^version=' "$LOCK" | cut -d= -f2)
    WANT_H=$(grep '^sha256=' "$LOCK" | cut -d= -f2)
    if [ "$WANT_H" = "$NOW" ] && [ "$WANT_V" = "$ASSET_VERSION" ]; then
      pass "assets/ matches the lock recorded for $ASSET_VERSION"
    else
      echo "  assets/ hash now:      $NOW"
      echo "  assets/ hash recorded: $WANT_H (for $WANT_V)"
      echo "  -> an asset changed. Bump the version in all four HTML pages, then run:"
      echo "     tests/update-assets-lock.sh"
      fail "assets/ changed without a version bump — returning visitors would keep the old file for a year"
    fi
  fi
fi

# ---------------------------------------------------------------------------
head1 "8. Nothing loads a library nothing uses"
# WHY: Magnific Popup (48 KB of JS+CSS) was loaded on two pages and driven by a selector
# that matched zero elements, and the Google Maps JS API (313 KB) was loaded only to feed a
# script that 404s. Dead weight is invisible, so it needs a test to stay dead.
for lib in magnific gmap.js maps.googleapis.com; do
  n=$(grep -rl "$lib" src/ 2>/dev/null | wc -l)
  [ "$n" -eq 0 ] && pass "no page loads $lib" || fail "$n page(s) still load $lib"
done
grep -q 'magnificPopup' assets/js/script.js \
  && fail "script.js still calls .magnificPopup() — it will throw once the library is gone" \
  || pass "script.js does not call a library that is not loaded"

# WHY: jQuery shipped unminified — 267 KB where the minified build is 86 KB. The repo had
# minified copies of its other libraries and used the unminified one anyway.
grep -rq 'jquery-3\.1\.1\.js' src/ \
  && fail "a page still loads the unminified jquery-3.1.1.js" \
  || pass "jQuery is served minified"

# ---------------------------------------------------------------------------
head1 "9. The webfonts are ours, and they are the same faces"
# WHY: three @import rules against fonts.googleapis.com sat at the top of style.css, so the
# browser had to download and parse this stylesheet before it even learned those requests
# existed — two extra DNS+TLS hops in front of first paint, and every visitor's IP going to
# Google on every page view. They are @font-face rules over self-hosted woff2 now (item 2.8).
#
# This check is what stops the move being half-done: a page that loads BOTH would download
# every family twice, and a page that loads NEITHER renders in Times New Roman.
# Comments in these files name the Google hosts on purpose (they explain what moved), so
# match the ways a file can actually *request* one: an @import, a <link href>, or a src: url().
goog_hits() {
  grep -nE "@import[^;]*['\"(]https?://fonts\.(googleapis|gstatic)\.com|(href|src)=\"[^\"]*fonts\.(googleapis|gstatic)\.com|url\(['\"]?https?://fonts\.(googleapis|gstatic)\.com" \
    "${HTML_PAGES[@]}" assets/css/*.css 2>/dev/null
}
goog=$(goog_hits | wc -l)
[ "$goog" -eq 0 ] && pass "no page or stylesheet requests fonts from Google" \
                  || { goog_hits; fail "$goog reference(s) still request a Google-hosted font"; }

# One family since 2026-09-05: Ubuntu is the brand face (brandbook p.22) and the redesign
# dropped Lora, Poppins and Raleway with the template that used them. Three weights, and
# every one must be a real file — a weight the CSS asks for and the browser has to fake
# is the defect this group was written about.
missingface=0
for w in 400 500 700; do
  grep -q "font-weight: $w; font-display: swap; src: url(../fonts/ubuntu" assets/css/style.css \
    || { echo "  no Ubuntu $w @font-face"; missingface=$((missingface+1)); }
done
grep -qE "font-family: '(Poppins|Lora|Raleway)'" assets/css/*.css \
  && { echo "  a retired family is back"; missingface=$((missingface+1)); }
[ "$missingface" -eq 0 ] && pass "Ubuntu 400, 500 and 700 are declared as @font-face, and no retired family is back" \
                         || fail "$missingface font-face problem(s)"

# WHY: the whole point of self-hosting is that the bytes are ours and bounded. latin +
# latin-ext only: the cyrillic, greek, vietnamese and devanagari subsets Google was
# offering were downloaded by nobody on a Spanish site. A budget so a "just add a weight"
# never quietly triples the image.
#
# The budget was 300000 for ten files and it did its job: adding Ubuntu 700 on 2026-08-29
# tripped it. Raised to 345000 for twelve, deliberately — that weight is not an extra, it
# is the weight `h1..h6 { font-weight: 700 }` has been asking for since this site was
# written and the browser had been faking with a synthetic smear of the regular face.
# Raised again to 360000 on 2026-08-29 for Poppins 700 (13,248 B, two files), the same
# defect as Ubuntu's and the last one: .faq-question is `font-weight: bold` and every
# <strong> in a FAQ answer is 700, in a family that only ever shipped 400.
# 360000 -> 240000 on 2026-09-05: six files, one family. Lowered, not raised.
nfonts=$(find assets/fonts -name '*.woff2' 2>/dev/null | wc -l)
fontbytes=$(find assets/fonts -name '*.woff2' -printf '%s\n' 2>/dev/null | awk '{t+=$1} END {print t+0}')
if [ "$nfonts" -gt 0 ] && [ "$fontbytes" -le 240000 ]; then
  pass "$nfonts self-hosted woff2, $fontbytes B on disk (budget 240000)"
else
  fail "self-hosted fonts: $nfonts file(s), $fontbytes B (budget 240000)"
fi

# WHY: every heading on this site is Ubuntu at font-weight 700, and until 2026-08-29 no
# 700 face was ever delivered — the @imports asked fonts.googleapis.com for
# `Ubuntu:wght@400;700`, which is v2 syntax against the v1 css? endpoint, so it silently
# returned regular and the browser synthesised the bold. Both weights must be here.
for wght in 400:ubuntu-latin 700:ubuntu-700-latin; do
  f="assets/fonts/${wght#*:}.woff2"
  [ -s "$f" ] || fail "Ubuntu ${wght%%:*} is missing: $f"
done
grep -q "font-weight: 700; font-display: swap; src: url(../fonts/ubuntu-700-latin.woff2)" assets/css/style.css \
  && pass "Ubuntu ships a real 700, not a synthetic one" \
  || fail "style.css declares no Ubuntu 700 @font-face"
grep -q "ubuntu-700-latin.woff2" assets/css/404.css \
  && pass "404.css carries the same Ubuntu 700" \
  || fail "404.css draws headings at 700 with no 700 face"


# WHY: a src: url() that 404s is a font that silently falls back to Times. Group 1 resolves
# every url(../...) in our stylesheets, but only if the rules are actually reachable from
# there, so count them here too.
faces=$(grep -c '^@font-face' assets/css/style.css)
srcs=$(grep -c 'url(\.\./fonts/' assets/css/style.css)
[ "$faces" -gt 0 ] && [ "$faces" -eq "$srcs" ] \
  && pass "$faces @font-face rules, $srcs local src: url() — none points off-site" \
  || fail "@font-face rules ($faces) and local font src ($srcs) do not match"

# ---------------------------------------------------------------------------
head1 "10. Body text meets WCAG AA on white"
# WHY: p { color: #818181 } on white is 3.90:1 and fails AA for normal text — every
# paragraph on every page. #767676 is 4.54:1 and is the minimum that passes.
grep -qE '^\s*color:\s*#818181' assets/css/style.css \
  && fail "style.css still sets #818181 body text (3.90:1, fails WCAG AA)" \
  || pass "body text is not #818181"

# ---------------------------------------------------------------------------
head1 "11. A phone has navigation"
# WHY: below 995px .menu-links is display:none, and for years nothing replaced it — a phone
# got the logo and nothing else. No way to reach any section of an 11,000px page, and no
# INSCRÍBETE, on the page students arrive at from Instagram. style.css styled the panel and
# script.js drove it; only the markup was ever missing. Audit item 2.1.
for page in src/index.html src/inscripcion.html src/eventos.html src/en/index.html src/en/inscripcion.html src/en/eventos.html; do
  flat=$(tr '\n' ' ' < "$page")
  ok=1
  case "$flat" in *'id="menu-item"'*) ;; *) echo "  $page: no #menu-item panel"; ok=0 ;; esac
  case "$flat" in *'id="menu-toggle"'*) ;; *) echo "  $page: no #menu-toggle control"; ok=0 ;; esac
  case "$flat" in *'aria-controls="menu-item"'*) ;; *) echo "  $page: toggle does not point at the panel"; ok=0 ;; esac
  case "$flat" in *'aria-expanded="false"'*) ;; *) echo "  $page: toggle has no aria-expanded"; ok=0 ;; esac
  # An inline SVG and not the template's ion-navicon: inscripcion.html loads the Ionicons
  # stylesheet without drawing a single glyph from it, so one hamburger there would have
  # pulled 110 KB of icon font onto the payment page, on a phone.
  case "$flat" in *'class="menu-icon"'*) ;; *) echo "  $page: no hamburger glyph"; ok=0 ;; esac
  case "$flat" in *'ion-navicon'*) echo "  $page: the toggle needs an icon font again"; ok=0 ;; esac
  # the panel must carry the join CTA — restoring the navigation without it misses the point
  case "$flat" in *'menu-item-cta'*) ;; *) echo "  $page: the panel has no INSCRÍBETE"; ok=0 ;; esac
  n=$(printf '%s' "$flat" | grep -oE '<div id="menu-item".*</ul>' | grep -o '<li>' | wc -l)
  [ "${n:-0}" -ge 7 ] || { echo "  $page: panel has ${n:-0} items, expected 7"; ok=0; }
  [ "$ok" -eq 1 ] && pass "$page has a working mobile menu (panel, toggle, 7 items, CTA)" \
                  || fail "$page is missing part of the mobile menu"
  # WHY: script.js binds the toggle to `.menu`, and the desktop nav container used to carry
  # that class too. With a panel in the page, an idle click anywhere in the desktop navigation
  # would have slid it open — a regression above 995px caused by a fix below it.
  case "$flat" in
    *'flex-row menu text-right'*) fail "$page: the desktop nav still carries the .menu class" ;;
    *) pass "$page: only the toggle is .menu, so the desktop nav cannot open the panel" ;;
  esac
done

# WHY: the toggle sits in its own .col-xs-8. If it were merely invisible rather than
# display:none above 995px it would still take grid columns and wrap the desktop navigation
# onto a second line.
# Since 2026-09-05 the toggle sits in .head-tools, shown by default (phone first) and hidden
# from 996px up inside the same media query that shows the desktop .nav.
awk '/min-width: 996px/{f=1} f{print} f&&/^\}/{exit}' assets/css/style.css | grep -q '\.head-tools *{ *display: *none' \
  && pass "the toggle is display:none from 996px up (desktop keeps one nav row)" \
  || fail "the mobile toggle is not display:none above the breakpoint"
grep -q 'min-width: 996px' assets/css/style.css \
  && pass "the menu breakpoint is still the site's own 996px" \
  || fail "no 996px breakpoint in style.css"

# WHY: aria-expanded that never changes is worse than none — it tells a screen reader the
# menu is shut while it is open.
grep -q "setAttribute('aria-expanded'" assets/js/script.js \
  && pass "script.js keeps aria-expanded in sync with the panel" \
  || fail "script.js never updates aria-expanded"

# ---------------------------------------------------------------------------
head1 "12. The FAQ can be opened without a mouse"
# WHY: the seven questions were <p> with a click listener — not focusable, no role, no
# aria-expanded, no key handler. A keyboard or switch user could not open any of them,
# including "¿Cómo puedo unirme?", the answer most likely to decide whether somebody pays
# the 12 euros. Audit item 2.4.
# Since 2026-09-05 each question is a native <details><summary>: focusable, toggled by
# Enter and Space, announced as expanded/collapsed, with no script and nothing to keep in
# sync. The check is that every question IS one, in both languages.
qs=$(cat src/index.html src/en/index.html | grep -c '<details class="faq-item"')
sm=$(cat src/index.html src/en/index.html | grep -c '<summary>')
[ "$qs" -ge 14 ] && [ "$qs" -eq "$sm" ] \
  && pass "all $qs FAQ questions are native <details>/<summary> (both languages)" \
  || fail "$qs <details> vs $sm <summary> — a FAQ question is not a disclosure widget"

# ---------------------------------------------------------------------------
head1 "13. The targets a thumb has to hit"
# WHY: 25 of 39 tap targets on the homepage and 8 of 8 on the Instagram bio page were under
# 44px at 390px — and the same targets were fine at 1100px, so the page shrank them exactly
# where a finger, not a cursor, was going to be used. Audit item 2.5. These are the ones the
# CSS is responsible for; the sizes are asserted here rather than in a browser because a
# rendered measurement needs Chrome and this file must run offline.
tap_rule() { # <file> <selector-regex> <description>
  awk -v s="$2" '$0 ~ s"[ ,{]" {f=1} f{print} f&&/\}/{f=0}' "$1" | grep -qE 'min-height: *((4[4-9]|5[0-9]|6[0-9])px|var\(--tap\))|line-height: *44px|width: *(44px|var\(--tap\))' \
    && pass "$3" || fail "$3 — no 44px floor found"
}
tap_rule assets/css/enlaces.css '^\.link-item' "enlaces: .link-item has a 44px floor"
tap_rule assets/css/style.css   '^\.menu'      "the mobile menu toggle is at least 44px"
tap_rule assets/css/style.css   '\.menu-item ul li a' "menu panel entries are at least 44px"
tap_rule assets/css/style.css   '^\.social-row a' "social icons are 44px at every width"
tap_rule assets/css/style.css   '^\.btn'       "every .btn clears the 44px floor"
tap_rule assets/css/style.css   '^\.nav a'     "desktop nav links clear the 44px floor"

# ---------------------------------------------------------------------------
head1 "14. The heading outline is navigable"
# WHY: a screen reader navigates by heading. The hero subtitle was an <h2> that is not a
# section, the FAQ title was an <h3> among <h2> sections, the contact title was a <p> styled
# to look like a heading, inscripcion.html had no <h1> at all and jumped <h2> to <h4>, and
# enlaces.html started at <h3>. Audit item 2.6. Every tag swap here is paired with a pinned
# font-size/line-height in the CSS, so the outline changed and the page did not.
for page in "${HTML_PAGES[@]}"; do
  levels=$(tr '\n' ' ' < "$page" | grep -oE '<h[1-6][ >]' | grep -oE '[1-6]')
  h1s=$(printf '%s\n' "$levels" | grep -c '^1$' || true)
  prev=0; skips=0
  for l in $levels; do
    [ "$prev" -ne 0 ] && [ $((l - prev)) -gt 1 ] && { echo "  $page: h$prev followed by h$l"; skips=$((skips+1)); }
    prev=$l
  done
  if [ "$h1s" -eq 1 ] && [ "$skips" -eq 0 ]; then
    pass "$(printf '%-22s outline: %s' "$(basename "$page")" "$(printf '%s' "$levels" | tr '\n' ' ')")"
  else
    fail "$(basename "$page"): $h1s <h1> (want 1), $skips skipped level(s)"
  fi
done

# ---------------------------------------------------------------------------
head1 "15. No layout is decided by JavaScript at DOM-ready"
# WHY: this is the defect that ambushed Stage 1. script.js sized the #inscription photo panel
# from $('.expert').height() read at DOM-ready, so below 768px the panel came out 729px if the
# webfont had not landed yet and 761px if it had — the page rendered differently on a fast
# connection than on a slow one, and every future speed-up silently moved a 32px band.
# Flex does the same job at the layout level with nothing to race. Audit item 2.0.
# The comment left in script.js quotes the code it replaced, so read the code only.
CODE=$(sed -E 's://.*::' assets/js/script.js)
grep -q "\$('.expert').height()" <<<"$CODE" \
  && fail "script.js still measures .expert at DOM-ready — the font-timing race is back" \
  || pass "no DOM-ready height measurement drives the layout"
# .height() with an argument is a write; $(window).height() with none is a read, and fine.
grep -qE "\.height\([^)]" <<<"$CODE" \
  && fail "script.js writes an element height from JavaScript" \
  || pass "script.js writes no element heights at all"
# 2026-12-23: the two columns moved to /inscripcion.html (.insc-grid); #inscription on the home page is
# now one row of people laid out with flex (.fila). Both must stay CSS layouts with no script behind.
awk '/^\.insc-grid \{/{f=1} f{print} f&&/\}/{exit}' assets/css/style.css | grep -q 'display: *grid' \
  && grep -qE '^\.fila \{[^}]*display: *flex' assets/css/home.css \
  && pass "the join row and the sign-up columns are laid out by CSS alone" \
  || fail "#inscription or /inscripcion has no CSS that lays out its columns"

# ---------------------------------------------------------------------------
head1 "16. Nothing pushes the page sideways"
# WHY: .vira-btn carried 80px of horizontal padding at every width, which made GESTIONAR
# SUSCRIPCIÓN 419px wide inside a 390px viewport and scrolled the payment page sideways by
# 14px. clamp() keeps the desktop value exactly. Audit items 2.2 and 2.3.
# Since 2026-09-05 the button is .btn: 24px of horizontal padding at every width, and a
# 2px border so the quiet and ghost variants still read as buttons.
awk '/^\.btn \{/{f=1} f{print} f&&/\}/{exit}' assets/css/style.css > /tmp/verify-btn.$$
grep -q 'padding: 0 var(--s5)' /tmp/verify-btn.$$ \
  && pass ".btn padding is 24px each side at every width" \
  || fail ".btn has unexpected horizontal padding"
grep -qE 'padding:[^;]*[5-9][0-9]px' /tmp/verify-btn.$$ \
  && fail ".btn carries a fixed padding wide enough to overflow a phone" \
  || pass ".btn has no padding that can overflow a 390px phone"
grep -q 'border: 2px solid' /tmp/verify-btn.$$ \
  && pass ".btn has a visible border (the quiet variants read as buttons)" \
  || fail ".btn has no border"
rm -f /tmp/verify-btn.$$

# ---------------------------------------------------------------------------
head1 "17. 404.html says what it is"
# WHY: it shipped with no lang attribute, an empty <title>, an empty description and no
# favicon — a page a search engine and a screen reader both had to guess at. Audit item 2.7.
ok=1
grep -q '<html lang=' src/404.html || { echo "  no lang attribute"; ok=0; }
grep -qE '<title>.+</title>' src/404.html || { echo "  empty <title>"; ok=0; }
grep -qE '<meta name="description" content=".+">' src/404.html || { echo "  empty description"; ok=0; }
grep -q 'rel="shortcut icon"' src/404.html || { echo "  no favicon"; ok=0; }
[ "$ok" -eq 1 ] && pass "404.html has lang, title, description and favicon" \
                || fail "404.html is still missing page metadata"

# ---------------------------------------------------------------------------
head1 "18. No third party sits in front of first paint"
# WHY: this site used to load its icons from three different third-party hosts.
# assets/css/style.css opened with an @import of the Ionicons 2.0.1 stylesheet from a 2015
# CDN — render-blocking on all three pages that load style.css, 9,216 B of CSS plus
# 110,963 B of icon font on index.html to draw five social marks, and an @import is the
# worst possible place for it because the browser cannot even discover the request until it
# has fetched and parsed the stylesheet. index.html also loaded a Font Awesome Kit script
# minted in 2016 (84,372 B behind it, plus a stats beacon fired at a third-party CDN on
# every visit). enlaces.html and inscripcion.html each pulled Font Awesome 6 from a public
# CDN — 212,733 B and 120,268 B measured. Every one of them is an inline SVG sprite now:
# no icon on this site is fetched from anywhere but this repo, and none of these hosts may
# come back.
tp=0
for host in code.ionicframework.com fonts.googleapis.com fonts.gstatic.com maps.googleapis.com use.fontawesome.com cdn.fontawesome.com cdnjs.cloudflare.com; do
  hits=$(grep -rn "$host" src assets --include='*.html' --include='*.css' --include='*.js' 2>/dev/null | grep -v '^\s*/\*' | grep -vE '^\S+:[0-9]+:\s*(\*|//|#)' || true)
  if [ -n "$hits" ]; then printf '%s\n' "$hits" | sed 's/^/    /'; tp=$((tp+1)); fi
done
[ "$tp" -eq 0 ] && pass "no CDN font or icon host is referenced from any page or stylesheet" \
                || fail "$tp third-party font/icon host(s) are back in the critical path"

# WHY: the ionicons removal only holds if the glyphs it drew were actually replaced. Five
# social marks, three places each on index.html, and every one of them must resolve to a
# <symbol> that exists in the same document — a <use href="#ic-x"> pointing at nothing
# renders as absolutely nothing, silently, and looks exactly like a page with no icons.
grep -qE 'class="(ion-social|fa fa-[a-z]|fa-solid|fa-brands|fa-regular)' src/*.html src/en/*.html \
  && fail "an icon-font glyph class is back" || pass "no icon-font glyph class left in any page"
# Every <use href="#x"> must resolve to a <symbol id="x"> in the SAME document. A <use>
# pointing at nothing renders as absolutely nothing, silently, and looks exactly like a
# page whose icons were never there — which is how the first build of the Font Awesome
# swap shipped six invisible glyphs past every other check in this file.
badref=0; totaluse=0
for page in "${HTML_PAGES[@]}"; do
  for id in $(grep -oE 'href="#ic-[a-z0-9-]+"' "$page" | sed 's/href="#//; s/"//' | sort -u); do
    grep -q "<symbol id=\"$id\"" "$page" || { echo "    $page: <use href=\"#$id\"> has no <symbol>"; badref=1; }
  done
  totaluse=$((totaluse + $(grep -cE '<use href="#ic-' "$page" || true)))
done
[ "$badref" -eq 0 ] && [ "$totaluse" -ge 74 ] \
  && pass "$totaluse inline SVG icons, every one resolving to a <symbol> in its own page" \
  || fail "the inline SVG sprites are broken ($totaluse <use>, badref=$badref)"
# And every <symbol> must carry a SQUARE viewBox. Font Awesome's are 0 0 640 512 and
# 0 0 448 512; dropped into a square CSS box they either squash or, with width:auto,
# blow out to the CSS default 300px and push the glyph clean out of its container.
sq=0; nsq=0
for vb in $(grep -ohE '<symbol id="ic-[a-z0-9-]+" viewBox="[^"]+"' src/*.html src/en/*.html | sed -E 's/.*viewBox="([^"]+)"/\1/' | tr ' ' ':'); do
  w=$(echo "$vb" | cut -d: -f3); h=$(echo "$vb" | cut -d: -f4)
  if [ "$w" = "$h" ]; then sq=$((sq+1)); else echo "    non-square symbol viewBox: $vb"; nsq=$((nsq+1)); fi
done
[ "$nsq" -eq 0 ] && pass "$sq icon symbols, all with a square viewBox" || fail "$nsq icon symbol(s) have a non-square viewBox"

# WHY: the chat widget injected https://chat.lixsa.ai/lixsa-chat.umd.cjs at parse time —
# 265,065 B measured, a quarter of the homepage, racing the association's own images for a
# bubble most visitors never press. It is live and answering, so it stays; it just may not
# be in the critical path. The guard is that lixsa.js must never contain a bare top-level
# injection again: the src has to be set inside a function that an event or an idle
# callback calls.
if grep -q 'lixsa-chat.umd.cjs' assets/js/lixsa.js; then
  grep -q 'requestIdleCallback' assets/js/lixsa.js && grep -q "addEventListener" assets/js/lixsa.js \
    && pass "the chat widget loads on interaction or on idle, not at parse time" \
    || fail "lixsa.js injects the widget without deferring it"
else
  pass "no chat widget is loaded at all"
fi

# ---------------------------------------------------------------------------
head1 "18b. The preview host asks not to be indexed, and the public one does not"
if [ -n "${BASE_URL:-}" ]; then
  for p in / /en/ /eventos /enlaces /inscripcion.html; do
    d=$(curl -s -o /dev/null -D - -H 'Host: dev.multitecua.com' "$BASE_URL$p" | grep -ci '^x-robots-tag:.*noindex' || true)
    o=$(curl -s -o /dev/null -D - -H 'Host: multitecua.com' "$BASE_URL$p" | grep -ci '^x-robots-tag' || true)
    [ "$d" = 1 ] && [ "$o" = 0 ] && pass "$p: noindex on dev only" || fail "$p: noindex on dev=$d (want 1), on the public host=$o (want 0)"
  done
else
  echo "  (skipped: needs BASE_URL)"
fi

head1 "19. sitemap.xml and robots.txt describe the site that exists"
# WHY: the sitemap listed exactly one URL — the homepage — with a lastmod of 2023-03-22,
# and left out inscripcion.html, the canonical, indexable page that carries the whole
# conversion flow. robots.txt Disallowed /inscripciones/curso-programacion, a path that has
# never existed. Both are files nothing reads back, so both rotted quietly.
# With two language trees the sitemap has two jobs, so this is Python: every <loc> has
# to resolve to a real, indexable file, every indexable file has to appear once, and the
# xhtml:link alternates have to be RECIPROCAL — Google discards a whole hreflang set the
# moment one side does not point back, which fails silently and would leave the English
# pages competing with the Spanish ones instead of complementing them.
python3 - > /tmp/verify-sitemap.$$ 2>&1 <<'PYSM'
import pathlib, re
SITE = "https://multitecua.com"
xml = pathlib.Path("src/sitemap.xml").read_text(encoding="utf-8")

def to_file(url):
    rel = url[len(SITE):].lstrip("/")
    if rel == "" or rel.endswith("/"):
        rel += "index.html"
    elif "." not in rel.rsplit("/", 1)[-1]:
        rel += ".html"          # /eventos is served from eventos.html by nginx
    return pathlib.Path("src") / rel

locs = re.findall(r"<loc>([^<]+)</loc>", xml)
for loc in locs:
    f = to_file(loc)
    if not f.is_file():
        print("    sitemap lists %s but %s does not exist" % (loc, f))
    elif re.search(r'<meta name="robots" content="[^"]*noindex', f.read_text(encoding="utf-8")):
        print("    sitemap lists %s but %s is noindex" % (loc, f))

want = []
for f in sorted(pathlib.Path("src").glob("*.html")) + sorted(pathlib.Path("src/en").glob("*.html")):
    if re.search(r'<meta name="robots" content="[^"]*noindex', f.read_text(encoding="utf-8")):
        continue
    rel = str(f.relative_to("src"))
    if rel in ("eventos.html", "en/eventos.html"):
        rel = rel[:-len(".html")]       # the canonical URL has no extension
    want.append(SITE + "/" + rel.replace("index.html", ""))
for url in want:
    if url not in locs:
        print("    %s is indexable but is not in sitemap.xml" % url)
for url in locs:
    if url not in want:
        print("    sitemap lists %s, which is not an indexable page" % url)

# reciprocity: inside every <url> block the alternates must name this loc as one of them
for block in re.findall(r"<url>(.*?)</url>", xml, re.S):
    loc = re.search(r"<loc>([^<]+)</loc>", block).group(1)
    alts = dict(re.findall(r'<xhtml:link rel="alternate" hreflang="([^"]+)" href="([^"]+)"', block))
    if set(alts) != {"es", "en", "x-default"}:
        print("    %s: alternates are %s, expected es/en/x-default" % (loc, sorted(alts)))
        continue
    if loc not in (alts["es"], alts["en"]):
        print("    %s does not list itself among its own alternates" % loc)
    if alts["x-default"] != alts["es"]:
        print("    %s: x-default is %s, it must be the Spanish URL" % (loc, alts["x-default"]))
    if not to_file(alts["es"]).is_file() or not to_file(alts["en"]).is_file():
        print("    %s: an alternate points at a file that does not exist" % loc)
PYSM
if [ ! -s /tmp/verify-sitemap.$$ ]; then
  pass "sitemap.xml lists every indexable page in both languages, with reciprocal hreflang"
else
  cat /tmp/verify-sitemap.$$
  fail "sitemap.xml and src/ disagree"
fi
rm -f /tmp/verify-sitemap.$$
grep -qE '^Sitemap: https://multitecua.com/sitemap.xml' src/robots.txt \
  && pass "robots.txt points at the sitemap" || fail "robots.txt lost its Sitemap line"
rbfail=0
while read -r line; do
  case "$line" in
    Disallow:*)
      path="$(printf '%s' "$line" | sed 's/^Disallow:[[:space:]]*//; s#/$##; s#^/##')"
      [ -z "$path" ] && continue
      # a Disallowed path must be a page in src/ or a location nginx actually defines
      [ -e "src/$path.html" ] || grep -q "location = /$path" nginx/default.conf \
        || { echo "    robots.txt Disallows /$path, which is not a page and not an nginx location"; rbfail=1; }
      ;;
  esac
done < src/robots.txt
[ "$rbfail" -eq 0 ] && pass "every Disallow names something that exists" || fail "robots.txt disallows a path that does not exist"

# ---------------------------------------------------------------------------
head1 "20. The structured data parses, and says true things"
# WHY: the JSON-LD block on index.html claimed sameAs https://www.youtube.com/@multitecua7745,
# which answers 404 — a dead handle inside the block Google reads to decide what this
# organisation is — and gave contactPoint.telephone as "601143845" with no country code.
# Nothing had ever parsed the block, either: a trailing comma would have made Google discard
# the whole thing without a word.
ld=$(python3 - <<'PY' 2>&1
import json, re, sys
s = "".join(open(f, encoding="utf-8").read() for f in ("src/index.html", "src/en/index.html"))
blocks = re.findall(r'<script type="application/ld\+json">(.*?)</script>', s, re.S)
if not blocks:
    print("NO-JSONLD"); sys.exit()
for b in blocks:
    try:
        d = json.loads(b)
    except Exception as e:
        print("PARSE-ERROR", e); sys.exit()
    for u in d.get("sameAs", []):
        if "@multitecua7745" in u:
            print("DEAD-YOUTUBE-HANDLE"); sys.exit()
    for c in d.get("contactPoint", []):
        t = c.get("telephone", "")
        if t and not t.startswith("+"):
            print("PHONE-NO-COUNTRY-CODE", t); sys.exit()
print("OK", len(blocks))
PY
)
case "$ld" in
  OK*) pass "JSON-LD parses, has no dead handle and an E.164 phone ($ld block(s))" ;;
  *)   fail "JSON-LD: $ld" ;;
esac

# ---------------------------------------------------------------------------
head1 "21. Outbound links"
# WHY: two links on this site were dead and had been for a long time. enlaces.html's primary
# call to action — the one button every visitor arriving from the Instagram bio is meant to
# press — went to https://forms.gle/NsEx9PLxG9cKZWiV8, which answers 401 to the public. And
# the JSON-LD carried a YouTube handle that 404s. Neither would ever have surfaced from
# inside the repo.
#
# The offline half runs always: the two known-dead URLs may not come back. The network half
# runs only if a control URL resolves, and it is loud about being skipped — a check that
# quietly skips is a check that lies.
deadfail=0
for dead in 'forms.gle/NsEx9PLxG9cKZWiV8' 'youtube.com/@multitecua7745'; do
  if grep -rqF "$dead" src assets 2>/dev/null; then echo "    known-dead URL is back: $dead"; deadfail=1; fi
done
[ "$deadfail" -eq 0 ] && pass "neither known-dead URL is referenced anywhere" || fail "a known-dead URL is back in the tree"

# The check that forbade any link to claude.multitecua.com was deleted on 2026-09-05: the
# board announced the seats to the members on 2026-09-04 ("Multi Claude Max x5 — ya es
# oficial", MultitecUA Oficial WhatsApp group), so the service is open and the public page
# may name it. The check said to delete it in the same commit that adds the link; this is
# that commit.

if curl -sS -o /dev/null --max-time 12 https://www.ua.es/ 2>/dev/null; then
  UA_STR='Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
  bad=0; n=0
  for u in $(grep -rhoE 'https://[^"'"'"' >]+' src/*.html src/en/*.html | sed 's/[",)]*$//' \
             | grep -vE 'schema\.org|w3\.org|multitecua\.com|sitemaps\.org' | sort -u); do
    n=$((n+1))
    code=$(curl -sS -o /dev/null -w '%{http_code}' -L --max-time 25 -A "$UA_STR" "$u" 2>/dev/null || echo 000)
    case "$code" in
      4*|5*|000) echo "    $code $u"; bad=$((bad+1)) ;;
    esac
  done
  [ "$bad" -eq 0 ] && pass "$n outbound links, none returning 4xx/5xx" \
                   || fail "$bad of $n outbound links are broken"
else
  printf '  \033[33mSKIP\033[0m the network check — https://www.ua.es/ is unreachable from here\n'
fi

# ---------------------------------------------------------------------------
if [ -n "${BASE_URL:-}" ]; then
head1 "22. Live headers from a running preview ($BASE_URL)"
# WHY: a directive in nginx.conf is a claim; the response header is the fact. gzip in
# particular is easy to configure into a location that never matches.
ASSET_V=$(grep -oE 'assets/v[0-9]+/' src/index.html | head -1 | sed -E 's#assets/(v[0-9]+)/#\1#')
css_hdr=$(curl -sSI -H 'Accept-Encoding: gzip' "$BASE_URL/assets/${ASSET_V}/css/style.css")
grep -qi '^content-encoding: gzip' <<<"$css_hdr" \
  && pass "css is served gzipped" || fail "css is NOT gzipped"
grep -qi 'max-age=31536000, immutable' <<<"$css_hdr" \
  && pass "versioned css carries the immutable cache header" || fail "versioned css has no immutable cache header"
html_hdr=$(curl -sSI -H 'Accept-Encoding: gzip' "$BASE_URL/")
grep -qi '^content-encoding: gzip' <<<"$html_hdr" \
  && pass "html is served gzipped" || fail "html is NOT gzipped"
grep -qi 'cache-control: no-cache' <<<"$html_hdr" \
  && pass "html carries no-cache" || fail "html has no no-cache header"
code=$(curl -sS -o /dev/null -w '%{http_code}' "$BASE_URL/assets/css/style.css")
[ "$code" = "200" ] && pass "unversioned asset URLs still resolve (200)" \
                    || fail "unversioned asset URL returned $code — old links would break"

# WHY: the whole language policy is a claim about what the SERVER does with an
# unqualified request. Sergio's rule is that multitecua.com is Spanish — not
# browser-negotiated, not geolocated — so this asks for the homepage with an English
# Accept-Language and insists on getting Spanish back. It is the one check that would
# catch somebody "helpfully" adding content negotiation later.
es_html=$(curl -sS -H 'Accept-Language: en-GB,en;q=0.9' "$BASE_URL/")
grep -q '<html lang="es-ES">' <<<"$es_html" \
  && pass "/ is Spanish even when the browser asks for English" \
  || fail "/ did not answer in Spanish — something is negotiating on Accept-Language"
en_html=$(curl -sS -H 'Accept-Language: es-ES,es;q=0.9' "$BASE_URL/en/")
grep -q '<html lang="en">' <<<"$en_html" \
  && pass "/en/ is English even when the browser asks for Spanish" \
  || fail "/en/ did not answer in English"
for pair in "/en:301" "/en/:200" "/en/inscripcion.html:200" "/en/eventos:200" "/eventos:200" "/en/enlaces:200" "/enlaces:200"; do
  u="${pair%%:*}"; want="${pair##*:}"
  got=$(curl -sS -o /dev/null -w '%{http_code}' "$BASE_URL$u")
  [ "$got" = "$want" ] && pass "$u -> $got" || fail "$u -> $got, expected $want"
done
# WHY: without `error_page 404 /en/404.html` inside `location /en/`, a dead English URL
# answers with the SPANISH 404 — the one place on this site the language could flip
# under a visitor without them touching anything.
en404=$(curl -sS "$BASE_URL/en/no-such-page")
grep -q 'Page not found' <<<"$en404" \
  && pass "a dead URL under /en/ gets the English 404" \
  || fail "a dead URL under /en/ does not get the English 404"
es404=$(curl -sS "$BASE_URL/no-such-page")
grep -q 'Página no encontrada' <<<"$es404" \
  && pass "a dead URL at the root gets the Spanish 404" \
  || fail "a dead URL at the root does not get the Spanish 404"
else
  head1 "22. Live headers — SKIPPED (set BASE_URL to a running preview to include)"
fi

# ---------------------------------------------------------------------------
head1 "24. Two languages that stay two languages"
# WHY: this site is Spanish by default with English one tap away (Sergio, 2026-08-29).
# The failure that needs a test is not "the translation is bad" — it is somebody editing
# the Spanish and forgetting the English, which produces a page that looks completely
# fine and is half-translated. Both languages live in ONE table, i18n/strings.json, and
# the pages in src/ are GENERATED from it; tests/test_i18n.py proves the table is
# complete and that what is committed is still what the table renders.
if python3 tests/test_i18n.py > /tmp/verify-i18n.$$ 2>&1; then
  while IFS= read -r line; do
    case "$line" in PASS\ *) pass "${line#PASS }" ;; esac
  done < /tmp/verify-i18n.$$
else
  cat /tmp/verify-i18n.$$
  fail "tests/test_i18n.py failed — the two languages have diverged"
fi
rm -f /tmp/verify-i18n.$$

# WHY: the switch is the entire mechanism. It is a plain <a> so that it works with
# JavaScript off and so that a shared URL carries its language; if it ever became a
# button, a <select> or an onclick, both of those properties would go without anything
# else in this file noticing.
python3 - > /tmp/verify-switch.$$ 2>&1 <<'PYSW'
import pathlib, re

pages = sorted(pathlib.Path("src").glob("*.html")) + sorted(pathlib.Path("src/en").glob("*.html"))
ANCHOR = re.compile(r"<a\b[^>]*>")
for page in pages:
    html = page.read_text(encoding="utf-8")
    anchors = ANCHOR.findall(html)
    # A switch is an <a> that declares the OTHER language for what is on the other end.
    # That is the marker rather than a class name, because the phone panel's copy is
    # styled by the panel and carries no class of its own. hreflang alone is not enough
    # since 2026-11-24: the links to cohetes.multitecua.com declare the page's own
    # language (hreflang="es" on /, "en" on /en/) and are not switches.
    alt_lang = "es" if page.parent.name == "en" else "en"
    switches = [a for a in anchors if 'hreflang="%s"' % alt_lang in a]
    if not switches:
        print("    %s has no language switch" % page)
    for a in switches:
        if 'href="' not in a:
            print("    %s: the switch has no href — it is not a link" % page)
        if " lang=" not in a:
            print("    %s: the switch must carry lang= as well as hreflang=" % page)
    # (the archive's year filter on /eventos is a <select>, the one control that is not a
    # switch; it is exempted by its id, not by loosening the rule)
    if re.search(r'onclick=|<select\b(?![^>]*id="evp-year")', html):
        print("    %s: the switch must stay a plain link, with no script" % page)
    # An English page that links back into the Spanish tree drops the visitor's language
    # without warning. The English pages link relatively (inscripcion.html, #faq), which
    # keeps them inside /en/ for free; the only root-absolute hrefs they may carry are
    # /en/..., /assets/... and the one switch back to Spanish.
    own, other = ("/en/", "/") if page.parent.name == "en" else ("/", "/en/")
    for a in anchors:
        if a in switches:
            continue
        m = re.search(r'href="(/[^"]*)"', a)
        if not m or m.group(1).startswith("/assets/"):
            continue
        href = m.group(1)
        in_en = href == "/en" or href.startswith("/en/")
        if (page.parent.name == "en") != in_en:
            print("    %s links into the other language outside the switch: %s" % (page, href))
PYSW
if [ ! -s /tmp/verify-switch.$$ ]; then
  pass "all 8 pages carry a plain-link language switch, and no English page leaks into Spanish"
else
  cat /tmp/verify-switch.$$
  fail "the language switch is broken on at least one page"
fi
rm -f /tmp/verify-switch.$$

# WHY: Spanish is the default, and the default is a property of the FILES, not of a
# redirect or a header — /index.html is the Spanish page and always will be.
grep -q '<html lang="es-ES">' src/index.html \
  && pass "the page at the site root is the Spanish one" \
  || fail "src/index.html is not Spanish — the default language moved"

# WHY: nginx has to answer /en/ and /en/enlaces, and a missing page under /en/ has to
# get the English 404. These are directives; group 22 checks the responses.
for d in 'location /en/' 'error_page 404 /en/404.html' 'location = /en/enlaces' 'location = /en '; do
  grep -qF "$d" nginx/default.conf && pass "nginx: ${d}" || fail "nginx: missing ${d}"
done

# ---------------------------------------------------------------------------
head1 "26. The events calendar is in its box"
# WHY: the events wheel only looks like a wheel while every card is the same card. That is
# not a CSS problem -- a 60-character summary next to a 140-character one really is a
# different box -- so the shape is enforced where the text is written: i18n/events.json has
# a hard character range per field per language, i18n/events.py refuses to load a row
# outside it, and i18n/build.py calls that loader. tests/test_events.py runs the same rules
# as a readable list, plus the ones about the file as a whole: chronological order, the
# %d countdown placeholder that build.py's {field} check cannot see, and whether the
# markup and the script still agree on the labels and class names they pass between them.
if python3 tests/test_events.py > /tmp/verify-events.$$ 2>&1; then
  while IFS= read -r line; do
    case "$line" in PASS\ *) pass "${line#PASS }" ;; esac
  done < /tmp/verify-events.$$
else
  sed -n 's/^FAIL /  /p' /tmp/verify-events.$$
  fail "tests/test_events.py reported a problem (run it directly for the detail)"
fi
rm -f /tmp/verify-events.$$

# ---------------------------------------------------------------------------
if [ -n "${DETECT:-}" ]; then
head1 "23. Design detector"
# WHY: exit 3 means the detector never ran. On 2026-08-29 impeccable exited 0 when its own
# browser failed to start and an agent recorded that as a pass. 3 is an UNCHECKED page, and
# it must never be read as a clean one. 0 and 2 are both accepted here: 2 is the site's
# known, tracked backlog of findings, most of them inside vendored libraries.
STAGE="$(mktemp -d)"
cp -r src/. "$STAGE"/ && cp -r assets "$STAGE"/assets
bash "$DETECT" "$STAGE" > /tmp/verify-detect.$$ 2>&1
rc=$?
n=$(grep -oE '^[0-9]+ anti-patterns found' /tmp/verify-detect.$$ | head -1 | cut -d' ' -f1)
rm -rf "$STAGE" /tmp/verify-detect.$$
# The ceiling is what stops "tracked findings" from becoming a place to hide new ones.
# 2026-08-29, after Stages 1-4: 10. Seven are inside vendored library CSS we do not own
# (bootstrap.min.css 5, owl.carousel.css 2); three are on inscripcion.html and are
# deliberate — the red left rule on the board-approval notice, and two full-bleed page
# sections the rule reads as unpadded cards. Lower this number when you clear one; never
# raise it without saying in the commit which finding you accepted and why.
#
# 10 -> 13 on 2026-08-29 when the site became bilingual, and the three are named:
#   src/en/inscripcion.html  [side-tab] border-left: 5px
#   src/en/inscripcion.html  [cramped-padding] <section> "inscripcion-header"
#   src/en/inscripcion.html  [cramped-padding] <section> "section"
# They are the SAME three already accepted on src/inscripcion.html, reported a second
# time because that page now exists in two languages and both are rendered from the same
# template and the same stylesheet. No new kind of finding appeared: the seven vendored
# ones did not multiply, because the CSS files are shared. If a fifth page is ever added
# in both languages this number moves by whatever that page scores, twice — and the right
# fix for all six of these is still to fix the two <section> paddings once, in the
# template, which clears three findings on each side at the same time.
# 13 -> 0 on 2026-09-05: the redesign removed the vendored CSS the seven library findings
# lived in and rebuilt inscripcion.html without the side tab and the two unpadded sections.
# A finding now is a regression, not a tracked debt.
DETECT_CEILING=${DETECT_CEILING:-0}
case "$rc" in
  0) pass "detector exit 0 — clean" ;;
  2) if [ "${n:-999}" -le "$DETECT_CEILING" ]; then
       pass "detector exit 2 — ${n:-?} findings (ceiling $DETECT_CEILING; all in vendored CSS or tracked)"
     else
       fail "detector exit 2 — ${n:-?} findings, above the ceiling of $DETECT_CEILING"
     fi ;;
  *) fail "detector exit $rc — the page was NOT checked" ;;
esac
else
  head1 "23. Design detector — SKIPPED (set DETECT=/path/to/detect.sh to include)"
fi

# ---------------------------------------------------------------------------
head1 "25. No third-party frames in the page"
# WHY: the contact section carried a Google Maps <iframe> until 2026-08-29, and it was
# removed for a reason that will not be obvious to whoever finds this file next.
#
# The iframe was NOT broken. Rendered in a clean headless Chromium at 390px wide it drew
# the map and the MultitecUA marker perfectly, and the embed URL still answers 200. It
# failed on Sergio's phone, as a grey broken-content box, because that browser blocked a
# third-party frame — which is what tracking protection, privacy-focused browsers,
# content blockers and Chrome's own tightening of third-party embedding all do. He was
# the first person to tell us; he will not be the last, and that share only grows.
#
# So the map worked only for visitors who let Google run a frame on the association's
# contact section, and every one of those visitors was disclosed to Google on page load,
# before they had chosen to ask it anything. Three third-party origins came out of this
# site the same day for that exact reason — Google Fonts, the Ionicons CDN and two Font
# Awesome CDNs. Leaving one Google frame standing would have been inconsistent, and it
# was the one piece that visibly failed.
#
# What replaced it is in the .find-us block of assets/css/style.css: an inline-SVG plate,
# the address, and a link to Google Maps that reaches Google only when somebody taps it.
# A link a visitor chooses to follow is not the same thing as a frame that phones home.
#
# If you are here because you want the map back: the thing to add is a self-hosted image
# or our own tiles, not a frame. Deleting this check is a decision, so make it in the
# same commit as whatever you add, where a reviewer can see both.
# Comments are stripped before grepping, because the block that replaced the iframe
# explains what it replaced and names the tag — a check that cannot tell markup from
# prose about markup fails on its own documentation, which is how checks get deleted.
frames=$(python3 - <<'PYFRAME' 2>&1
import glob, re, sys
bad = re.compile(r'<iframe|google\.com/maps/embed|maps\.google\.[a-z]+/maps\?', re.I)
hits = []
for f in sorted(glob.glob('src/**/*.html', recursive=True)
                + glob.glob('i18n/templates/*.html')):
    src = re.sub(r'<!--.*?-->', '', open(f, encoding='utf-8').read(), flags=re.S)
    for i, line in enumerate(src.split('\n'), 1):
        if bad.search(line):
            hits.append('%s:%d: %s' % (f, i, line.strip()[:110]))
print('\n'.join(hits), end='')
PYFRAME
)
if [ -z "$frames" ]; then
  pass "no <iframe> and no Google Maps embed in src/ or i18n/templates/"
else
  fail "a third-party frame is back"
  printf '%s\n' "$frames" | sed 's/^/    /' | head -5
fi

# The replacement has to actually be there — a check that only forbids the old thing
# passes just as happily on a contact section with a hole in it.
if grep -q 'class="find-us"' src/index.html && grep -q 'class="find-us"' src/en/index.html; then
  pass "the find-us panel is present in both languages"
else
  fail "the find-us panel is missing from at least one language"
fi

# And it must reach Google Maps only as a link the visitor taps.
if grep -q 'google.com/maps/search/?api=1' src/index.html && grep -q 'rel="noopener noreferrer"' src/index.html; then
  pass "directions are a tapped link, opened with rel=noopener noreferrer"
else
  fail "the directions link is missing or unsafe"
fi

# ---------------------------------------------------------------------------
head1 "27. The rocketry site is linked where visitors land, in their language"
# WHY: commit 64b9c5c linked cohetes.multitecua.com from the home page only, and every
# English link pointed at the Spanish site root, which serves lang="es" and does not
# negotiate (audit L-002..L-004, measured 2026-11-24). The home page, the sign-up page and
# /enlaces (the Instagram link-in-bio) each have to carry the link, and an /en/ page has to
# send its reader to /en/. The one exception is an event card heading: events.json has a
# single `link` for both languages, so the "Charla de cohetes" card opens the Spanish root
# from the English page too; it is recognised by its ev-title line and skipped.
cohetes=$(python3 - <<'PYCOH' 2>&1
import re
ES = 'https://cohetes.multitecua.com/'
EN = 'https://cohetes.multitecua.com/en/'
out = []
for page in ('index.html', 'inscripcion.html', 'enlaces.html'):
    for lang, path, want in (('es', 'src/' + page, ES), ('en', 'src/en/' + page, EN)):
        html = re.sub(r'<!--.*?-->', '', open(path, encoding='utf-8').read(), flags=re.S)
        lines = [l for l in html.split('\n') if 'class="ev-title"' not in l]
        hrefs = [h for l in lines
                 for h in re.findall(r'href="(https://cohetes\.multitecua\.com[^"]*)"', l)]
        if not hrefs:
            out.append('%s has no link to the rocketry site' % path)
        wrong = sorted(set(h for h in hrefs if h != want))
        if wrong:
            out.append('%s links %s, want %s' % (path, ', '.join(wrong), want))
        for tag in (t for l in lines
                    for t in re.findall(r'<a [^>]*href="https://cohetes\.multitecua\.com[^"]*"[^>]*>', l)):
            if 'hreflang="%s"' % lang not in tag:
                out.append('%s: no hreflang="%s" on %s' % (path, lang, tag[:80]))
print('\n'.join(out), end='')
PYCOH
)
if [ -z "$cohetes" ]; then
  pass "home, sign-up and /enlaces link the rocketry site, /en/ pages to its /en/, with hreflang"
else
  fail "the rocketry link is missing or in the wrong language"
  printf '%s\n' "$cohetes" | sed 's/^/    /' | head -8
fi

# ---------------------------------------------------------------------------
head1 "29. The header keeps pages, home sections and other websites apart"
# WHY: until round 3 (2026-11-29) one row mixed anchors of the home page (Qué es,
# Multicasa...), a page of this site (Eventos) and another website (Cohetes), all looking
# the same, and from /eventos the anchors were bare links to another page's sections.
# The header now comes from ONE partial (i18n/partials/site_head.html): page tabs with
# aria-current="page", the home sections only on the home page, and other Multitec sites
# grouped under "Más webs", each marked as leaving the site. tests/calendar.test.js
# checks the same in a browser; this is the offline half.
navcheck=$(python3 - <<'PYNAV' 2>&1
import re
want = {'index.html': '/', 'eventos.html': '/eventos', 'inscripcion.html': '/inscripcion.html'}
out = []
for page, cur in want.items():
    for prefix in ('', 'en/'):
        path = 'src/' + prefix + page
        html = open(path, encoding='utf-8').read()
        head = re.search(r'<header class="site-head[^"]*">.*?</header>', html, re.S).group(0)
        bar = re.search(r'<div class="wrap head-bar">.*?<div class="head-tools">', head, re.S)
        bar = bar.group(0) if bar else head
        current = re.findall(r'<a [^>]*href="([^"]+)"[^>]*aria-current="page"', bar)
        expect = ('/en' + cur if prefix and cur != '/' else ('/en/' if prefix else cur))
        if current != [expect]:
            out.append('%s: aria-current="page" on %s, want [%s]' % (path, current, expect))
        tabs = re.search(r'<nav class="nav nav-pages".*?</nav>', bar, re.S)
        if not tabs:
            out.append('%s: no page tabs (.nav-pages)' % path)
        elif re.search(r'href="(https?:|[^"]*#)', tabs.group(0)):
            out.append('%s: a page tab links an anchor or another site' % path)
        sites = re.search(r'<details class="nav-sites">.*?</details>', bar, re.S)
        ext = re.findall(r'<a class="ext" href="(https://[^"]+)"[^>]*>.*?</a>', sites.group(0) if sites else '', re.S)
        if len(ext) < 2 or any('//multitecua.com' in h or '//www.multitecua.com' in h for h in ext):
            out.append('%s: "Más webs" does not hold the other Multitec sites (%s)' % (path, ext))
        local = 'class="local-nav"' in head
        if local != (page == 'index.html'):
            out.append('%s: the home-sections row is %s' % (path, 'here and should not be' if local else 'missing'))
        if page != 'index.html' and re.search(r'href="#(about|activities|multicasa|members|faq|contact)"', html):
            out.append('%s: a bare #anchor to a home section, which this page does not have' % path)
        for a in re.findall(r'<a [^>]*href="https://(?!(?:www\.)?multitecua\.com)[^"]*multitecua\.com[^"]*"[^>]*>.*?</a>', head, re.S):
            if 'ic-ext' not in a:
                out.append('%s: a link to another Multitec site in the header without its mark' % path)
print('\n'.join(out), end='')
PYNAV
)
if [ -z "$navcheck" ]; then
  pass "six pages: page tabs with aria-current, home sections on the home page only, other sites grouped and marked"
else
  fail "the header mixes its three kinds of link again"
  printf '%s\n' "$navcheck" | sed 's/^/    /' | head -10
fi

# ---------------------------------------------------------------------------
# WHY: the calendar's worst defect lived in what eventos.js DRAWS, which no file check can
# see: a three-day hackathon as three chips with the same start time, a five-week programme
# as a chip every Monday plus thirty unlabelled bands (audit 2026-11-29, P1-1). So with a
# preview running, tests/calendar.test.js loads it in headless Chrome with the clock frozen
# on 2026-11-29 and checks the drawing: one bar per event per week, one Tab stop for the
# grid, the phone agenda, deep links, no sideways scroll, no page errors, no-JS fallback.
# Exit 3 from the runner means it never ran, which is never a pass.
if [ -n "${BASE_URL:-}" ]; then
  head1 "28. The calendar as a browser draws it ($BASE_URL)"
  out=$(BASE_URL="$BASE_URL" bash tests/test_calendar.sh 2>&1); rc=$?
  while IFS= read -r line; do
    case "$line" in PASS\ *) pass "${line#PASS }" ;; FAIL\ *) fail "${line#FAIL }" ;; esac
  done <<< "$out"
  if [ "$rc" -eq 3 ]; then fail "the browser test could not run: $out"; elif [ "$rc" -ne 0 ]; then fail "tests/calendar.test.js exited $rc"; fi
else
  head1 "28. The calendar in a browser: SKIPPED (set BASE_URL to a running preview to include)"
fi

# ---------------------------------------------------------------------------
# WHY: the home is one staged scroll whose layers fade over each other, and a layer at
# opacity 0 still takes the tap: the phone hero's join button did nothing through two rounds
# of review, and an exception in the drawing loop removed half of the page on a tablet held
# upright (audit 2026-12-24). No file check and no screenshot can see either, so with a
# preview running, tests/scroll.test.js walks the whole page at every window size in its list, also with large letters.
if [ -n "${BASE_URL:-}" ]; then
  head1 "30. The home page, scrolled from end to end ($BASE_URL)"
  out=$(BASE_URL="$BASE_URL" bash tests/test_scroll.sh 2>&1); rc=$?
  while IFS= read -r line; do
    case "$line" in PASS\ *) pass "${line#PASS }" ;; FAIL\ *) fail "${line#FAIL }" ;; esac
  done <<< "$out"
  if [ "$rc" -eq 3 ]; then fail "the browser test could not run: $out"; elif [ "$rc" -ne 0 ]; then fail "tests/scroll.test.js exited $rc"; fi
else
  head1 "30. The home page in a browser: SKIPPED (set BASE_URL to a running preview to include)"
fi

# ---------------------------------------------------------------------------
printf '\n'
if [ "$FAILED" -eq 0 ]; then printf '\033[32mverify.sh: all checks passed\033[0m\n'; else printf '\033[31mverify.sh: FAILURES above\033[0m\n'; fi
exit "$FAILED"
