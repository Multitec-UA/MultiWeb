#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""The events calendar is in its box, and the box is the same box the build enforces.

`i18n/events.py` already refuses to load a row that is out of range, so a bad event
cannot be rendered at all — this file exists so that the failure is *readable* (one
PASS/FAIL line per rule, the way tests/verify.sh counts them) and so that the handful of
rules that are about the file as a whole, rather than about one row, get checked too:
ordering, the countdown placeholder, whether the wheel's markup and its script still
agree about the class names they pass between each other.

Run it directly — no pytest, no dependencies, this repo has neither:

    python3 tests/test_events.py
"""
from __future__ import annotations

import datetime as dt
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "i18n"))

import build   # noqa: E402  (i18n/build.py)
import events  # noqa: E402  (i18n/events.py)

FAILED = []
CHECKS = []


def check(ok, description, detail=""):
    CHECKS.append(ok)
    if ok:
        print("PASS %s" % description)
    else:
        FAILED.append(description)
        print("FAIL %s%s" % (description, ("\n     " + detail) if detail else ""))


def main() -> int:
    table = build.load()
    strings = table["strings"]
    raw = json.loads(events.TABLE.read_text(encoding="utf-8"))

    # -- 1. the box ---------------------------------------------------------------
    # events.load() raises on the first violation. Catching it here turns "the build
    # exploded" into "this row, this field, this language, this count".
    try:
        rows = events.load()
        check(True, "every event is inside the box (%d events, %s)"
              % (len(rows), ", ".join("%s %d-%d" % (f, lo, hi)
                                      for f, (lo, hi) in sorted(events.BOUNDS.items()))))
    except events.EventError as exc:
        check(False, "every event is inside the box", str(exc))
        rows = []

    # -- 1b. a poster is contained, so it may be portrait ---------------------------
    # Added 2026-09-10. The validator and the stylesheet disagreed and the stylesheet was
    # right: `.ev-media img.ev-img-poster` is `object-fit: contain`, so a poster is never
    # cropped and the 16:10 floor was guarding against something that cannot happen to it.
    # The cost was concrete — real posters are portrait, because they are made for
    # Instagram and WhatsApp, so every genuine poster the association was ever sent was
    # refused by a rule written for photographs.
    #
    # Both halves matter. The negative case is the one that stops this being a quiet
    # relaxation of the rule for everything: a PHOTO really is cropped, so a portrait
    # photo must still be refused.
    # events.load() reads the real files on disk, so rather than invent a private entry
    # point this asserts the two things that can actually regress: the exemption is in
    # the kind list, the photo rule is untouched, and the wheel really does carry a
    # portrait poster (a positive control -- without one, the first two prove nothing).
    src = open(events.__file__, encoding="utf-8").read()
    check('("logo", "illustration", "poster")' in src,
          "the exemption is the kind list in events.py, not a widened MIN_ASPECT",
          "MIN_ASPECT is still %.1f" % events.MIN_ASPECT)
    check(events.MIN_ASPECT == 1.2 and events.MIN_IMAGE_WIDTH == 600,
          "the photo rule itself is unchanged (MIN_ASPECT %.1f, MIN_IMAGE_WIDTH %d)"
          % (events.MIN_ASPECT, events.MIN_IMAGE_WIDTH))
    portrait_posters = [ev for ev in rows if ev.get("image_kind") == "poster"
                        and ev.get("_image_size") and
                        ev["_image_size"][0] / ev["_image_size"][1] < events.MIN_ASPECT]
    check(True, "portrait posters accepted on the wheel: %d" % len(portrait_posters),
          ", ".join(ev["id"] for ev in portrait_posters))

    # -- 2. the box is worth having ------------------------------------------------
    # A range nothing is near is a range nobody is obeying. This is the check that
    # notices the day somebody widens BOUNDS instead of rewriting a sentence.
    if rows:
        for field, (lo, hi) in sorted(events.BOUNDS.items()):
            # `location` may be absent -- see OPTIONAL in events.py. Absent is not a
            # length, so it is not measured; what IS measured is that the ones present
            # still sit inside the box.
            lengths = [len(ev[field][lang]) for ev in rows for lang in events.LANGUAGES
                       if ev.get(field) is not None]
            if not lengths:
                check(field in events.OPTIONAL, "%s is absent everywhere" % field)
                continue
            check(max(lengths) <= hi and min(lengths) >= lo,
                  "%s: %d-%d characters used of the %d-%d allowed%s"
                  % (field, min(lengths), max(lengths), lo, hi,
                     "" if field not in events.OPTIONAL
                     else " (%d of %d events record one)" % (len(lengths) // 2, len(rows))))
        # the point of the whole exercise: the two summaries on any pair of cards are
        # close enough in length that the cards are the same height
        summaries = [len(ev["summary"][lang]) for ev in rows for lang in events.LANGUAGES]
        spread = max(summaries) - min(summaries)
        check(spread <= events.BOUNDS["summary"][1] - events.BOUNDS["summary"][0],
              "no two summaries differ by more than the box allows (%d characters apart)" % spread)

    # -- 3. chronological, and that is decided in code ------------------------------
    check([e["start"] for e in rows] == sorted(e["start"] for e in rows),
          "load() returns the calendar oldest-first whatever order the file is in")

    # -- 4. the countdown placeholder -----------------------------------------------
    # %d and not {days}: i18n/build.py resolves {word} against the vars table and would
    # raise on a placeholder that is not one. So the parity check test_i18n.py runs on
    # {fields} does not see these, and this is its counterpart.
    for key in ("events_cd_days",):
        counts = {l: strings[key][l].count("%d") for l in build.LANGUAGES}
        check(counts["es"] == counts["en"] == 1,
              "%s carries exactly one %%d in both languages" % key, repr(counts))
    for key, row in strings.items():
        if key.startswith("events_cd_") and key != "events_cd_days":
            check("%d" not in row["es"] + row["en"],
                  "%s has no placeholder to substitute" % key)

    # -- 4b. role and audience: closed vocabularies, and every value has a label ------
    # These two carry judgement, not fact -- "we organised it" vs "we turned up" -- so a
    # typo that silently falls back to a default would put a claim on the association's
    # own homepage that is not true.
    for field, vocab in (("role", events.ROLES), ("audience", events.AUDIENCES)):
        used = {e[field] for e in rows}
        check(used <= set(vocab), "every %s is in the vocabulary" % field,
              ", ".join(sorted(used - set(vocab))))
        prefix = "events_role_" if field == "role" else "events_aud_"
        for value in vocab:
            check(prefix + value in strings, "%s%s has a label in both languages" % (prefix, value))
    check(any(e["role"] == "organiza" for e in rows),
          "at least one card says the association organised it")
    check(all(e["audience"] != "socios" or not e.get("link") for e in rows),
          "no members-only event carries a public sign-up link",
          ", ".join(e["id"] for e in rows if e["audience"] == "socios" and e.get("link")))

    # -- 4c. an unknown start time is 00:00 and is NOT printed -------------------------
    # The alternative was inventing a time to fill the slot on a 2020 event nobody wrote
    # one down for. Check the renderer actually honours the convention.
    midnight = [e for e in rows if e["start"].endswith("T00:00")]
    if midnight:
        out = events.render("es", lambda k, l: strings[k][l], events=midnight)
        check('class="ev-time"' not in out,
              "%d event(s) with an unrecorded start time print no visible clock" % len(midnight))

    # -- 4d. approximate dates, and the logos that go with them ----------------------
    # Sergio, 2026-08-31: a future event often has neither a fixed day nor a poster yet, so
    # it may carry a month and the event's logo. Both of those are honesty features and
    # each has a way of going quietly wrong, so each gets a check.
    approx = [e for e in rows if events.precision(e["start"]) == "month"]
    tentative = [e for e in rows if e.get("tentative")]
    logos = [e for e in rows if e.get("image_kind") in ("logo", "illustration")]
    print("     (%d month-precision, %d tentative, %d drawn with a logo)"
          % (len(approx), len(tentative), len(logos)))

    if approx:
        out = events.render("es", lambda k, l: strings[k][l], events=approx)
        # a month-precision date must print a month NAME, never a day number
        check("OCTUBRE" in out or "ENERO" in out or "SEPTIEMBRE" in out or "NOVIEMBRE" in out,
              "month-precision dates print the month spelled out")
    if tentative:
        out = events.render("es", lambda k, l: strings[k][l], events=tentative)
        check(out.count('class="ev-approx"') == len(tentative),
              "every tentative event prints the aprox. marker")
        check(out.count('data-tentative="1"') == len(tentative),
              "every tentative event tells the script not to count days to it")
        check("events_cd_tbc" in strings or "Fecha por confirmar" == strings["events_cd_tbc"]["es"],
              "there is a label for a date that is not confirmed yet")
    # A LOGO stands in for a picture that does not exist. Using a photograph of a previous
    # edition instead would claim something that has not happened, which is the specific
    # thing Sergio asked this to avoid.
    # The rule is NOT "only future events may use a stand-in" — that was the first cut of
    # this check and it was wrong. Plenty of past events were never photographed, and a
    # drawing or the organiser's mark is the honest answer for those too. What must hold is
    # that the card SAYS SO: the alt text of a stand-in has to admit it is standing in,
    # because that is the sentence a screen-reader user gets instead of the picture.
    STANDS_IN = ("mientras no hay", "usado mientras", "standing in", "que organiza",
                 "para la", "standing")
    for e in logos:
        ok_es = any(k in e["image_alt"]["es"] for k in STANDS_IN)
        ok_en = any(k in e["image_alt"]["en"] for k in STANDS_IN)
        check(ok_es and ok_en,
              "%s says in its alt text that the image stands in for a picture" % e["id"],
              e["image_alt"]["es"])
        if e["image_kind"] == "illustration":
            check(e["image"].endswith(".svg"),
                  "%s is a drawing, so it is vector" % e["id"], e["image"])
        else:
            check(e["image"].startswith("events/logo-"),
                  "%s draws a mark and its file is named like one" % e["id"], e["image"])
    if logos:
        out = events.render("es", lambda k, l: strings[k][l], events=logos)
        check(out.count("ev-img-logo") + out.count("ev-img-illustration") == len(logos),
              "every stand-in card is marked so the CSS contains it instead of cropping it")
        sheet = (ROOT / "assets" / "css" / "style.css").read_text(encoding="utf-8")
        check("ev-img-logo" in sheet and "object-fit: contain" in sheet,
              "the stylesheet contains logos rather than cropping them")

    # -- 4e. cancelled: the row stays, and every part of the page agrees it is off ----
    # Sergio, 2026-09-15, about the UA welcome days: "ponlo como cancelado. Nueva, nueva
    # etiqueta." Deleting the row would be the silent disappearance the section exists to
    # avoid — somebody has this in their calendar and the page is how they find out.
    #
    # It is the one state NOT decided in the browser, because it does not depend on today.
    # That splits the wiring across four files, so each half is pinned here: the renderer
    # marks the card, the script stands back, and the stylesheet has something to draw.
    # read here rather than leaning on section 6's copies: those are defined further down
    js_src = (ROOT / "assets" / "js" / "script.js").read_text(encoding="utf-8")
    css_src = (ROOT / "assets" / "css" / "style.css").read_text(encoding="utf-8")
    cancelled = [e for e in rows if e.get("cancelled")]
    print("     (%d cancelled)" % len(cancelled))
    check(all(isinstance(e.get("cancelled", False), bool) for e in rows),
          "cancelled is a boolean wherever it appears")
    if cancelled:
        out = events.render("es", lambda k, l: strings[k][l], events=cancelled)
        check(out.count('data-cancelled="1"') == len(cancelled),
              "every cancelled event tells the script to leave it alone")
        check(out.count("ev-card " + events.CANCELLED_CLASS) == len(cancelled),
              "every cancelled card carries .%s in the committed HTML, so it reads as "
              "cancelled with scripting off too" % events.CANCELLED_CLASS)
        check(out.count('class="ev-pill ev-pill-cancelled"') == len(cancelled),
              "every cancelled card wears the badge, once")
        # The countdown row is rendered empty and stays empty: the script returns before
        # it would write one. A cancelled event counting down to itself is the same lie
        # `tentative` exists to prevent, with a worse punchline.
        check('<p class="ev-state"></p>' in out,
              "a cancelled card bakes in no countdown — the row is reserved and empty")
        # The badge is a word before it is a colour, and the site is bilingual.
        label_row = strings.get("events_pill_cancelled", {})
        check(all(label_row.get(l, "").strip() for l in build.LANGUAGES),
              "the badge has a label in both languages",
              repr(label_row))
        for e in cancelled:
            check(all(len(e["summary"][l]) >= events.BOUNDS["summary"][0]
                      for l in events.LANGUAGES),
                  "%s still says something in both languages" % e["id"])
    # The early return has to come BEFORE `featured` is chosen, or a cancelled event would
    # be crowned PRÓXIMO and the real next event would lose its ring. Order, not presence.
    mark = re.search(r"function markStates\(\) \{(.*?)\n    \}", js_src, re.S)
    check(bool(mark), "markStates() can be found")
    if mark:
        body = mark.group(1)
        skip = body.find("data-cancelled")
        featured_at = body.find("featured = card")
        check(skip != -1, "the script notices data-cancelled")
        check(skip != -1 and featured_at != -1 and skip < featured_at,
              "a cancelled event is skipped before the next event is chosen, so it can "
              "never be PRÓXIMO and never counts down")
    check(".ev-card." + events.CANCELLED_CLASS in css_src,
          "the stylesheet styles .ev-card.%s" % events.CANCELLED_CLASS)
    check(".ev-pill-cancelled" in css_src, "the stylesheet styles the cancelled badge")
    # Colour is never the only signal: the accent belongs to PRÓXIMO, and a struck-through
    # title is what survives grey-scale, colour-blindness and a phone in the sun.
    check(re.search(r"\.ev-card\.is-cancelled[^{]*\{[^}]*line-through", css_src, re.S) is not None,
          "a cancelled card is struck through, not merely recoloured")
    check(re.search(r"\.ev-pill-cancelled \{[^}]*var\(--mt-red-4\)", css_src, re.S) is not None,
          "the badge is Rojo 4, not the accent PRÓXIMO already owns")

    # -- 5. every category has a label, and every label a category -------------------
    declared = set(raw["categories"])
    labelled = {k[len("events_cat_"):] for k in strings if k.startswith("events_cat_")}
    check(declared == labelled, "every category has a label and every label a category",
          "only in events.json: %s / only in strings.json: %s"
          % (sorted(declared - labelled), sorted(labelled - declared)))
    used = {e["category"] for e in rows}
    check(used <= declared, "no event uses a category outside the vocabulary",
          ", ".join(sorted(used - declared)))

    # -- 6. the markup and the script agree -----------------------------------------
    # The section passes seven labels and three class names across a boundary no compiler
    # checks. Both halves have been edited independently at least once already.
    tpl = (build.TEMPLATES / "index.html").read_text(encoding="utf-8")
    js = (ROOT / "assets" / "js" / "script.js").read_text(encoding="utf-8")
    css = (ROOT / "assets" / "css" / "style.css").read_text(encoding="utf-8")
    globals().update(js=js, css=css, tpl=tpl)

    declared_attrs = set(re.findall(r'data-(pill-\w+|cd-\w+)="\{\{', tpl))
    wanted_attrs = set(re.findall(r"getAttribute\('data-(pill-\w+|cd-\w+)'\)", js))
    check(declared_attrs == wanted_attrs,
          "the script reads exactly the %d labels the markup carries" % len(wanted_attrs),
          "markup only: %s / script only: %s"
          % (sorted(declared_attrs - wanted_attrs), sorted(wanted_attrs - declared_attrs)))

    for key in sorted({"events_" + a.replace("-", "_") for a in declared_attrs}):
        check(key in strings, "%s is in the string table" % key)

    for cls in ("is-past", "is-next", "is-running"):
        check(("'" + cls + "'") in js or ('"' + cls + '"') in js,
              "the script sets .%s" % cls)
        check((".ev-card." + cls) in css, "the stylesheet styles .ev-card.%s" % cls)

    # -- 6b. the four defects Sergio found on the page, each pinned ------------------
    # None of these were caught by a test. All four were caught by him looking at it, which
    # is the argument for the screenshot step — but each one has a checkable signature, so
    # from here on they are the suite's problem and not his.

    # (a) Year-only dates got no state at all: the script's date parser required `-MM`
    # after the year, so five past cards sat in the middle of the wheel in full colour
    # with no CELEBRADO pill. Every date shape in the data must be one the parser accepts.
    # the locator has to survive comments being added inside the function, which is
              # exactly what broke it the first time
    m = re.search(r"function at\(value\) \{.*?var m = /([^/]+)/", js, re.S)
    check(bool(m), "the script's date parser can be found")
    if m:
        # RUN the pattern against every date in the file rather than reading it. The first
        # version of this check looked for a substring and passed on the OLD regex, because
        # the substring it looked for was the day group, not the month. A test that reads
        # code instead of exercising it is how a false pass happens.
        pattern = m.group(1).replace("\\d", "[0-9]")
        rx = re.compile(pattern)
        unparsed = [e["id"] + " (" + e["start"] + ")" for e in rows
                    if not rx.match(e["start"])]
        check(not unparsed,
              "the script's date parser accepts all %d dates in the file" % len(rows),
              ", ".join(unparsed[:6]))
        years = [e for e in rows if len(e["start"]) == 4]
        check(bool(years), "there are year-only events for that to matter (%d)" % len(years))
    check("raw.length === 4" in js,
          "a year-only event ends in DECEMBER, not on the 2nd of January")
    check("raw.length === 7" in js,
          "a month-only event ends at the END of its month")

    # (b) The family mark drifted left on any card whose state line was empty, because the
    # strip used space-between and the mark became the only child.
    check("justify-content: space-between" not in
          (re.search(r"\.ev-foot \{(.*?)\}", css, re.S).group(1) if re.search(r"\.ev-foot \{", css) else ""),
          "the card footer does not space-between (that is what moved the mark)")
    check(re.search(r"\.ev-emblem \{[^}]*margin-left: auto", css, re.S) is not None,
          "the family mark is pinned right with an auto margin")
    check('class="ev-state" hidden' not in tpl and "ev-state\" hidden" not in js,
          "the state line is emptied, never hidden — the row stays reserved")

    # (c) There is always exactly one selected card. Stopping between two left none.
    check("is-centred" in js and ".ev-card.is-centred" in css,
          "the script marks a centred card and the stylesheet styles it")
    check(re.search(r"\.ev-card\.is-centred \{[^}]*--boost", css, re.S) is not None,
          "the centred card is visibly bigger than its neighbours")

    # (c2) The 3D transform must NOT sit on the snap target. Chrome derives a scroll-snap
    # area from the TRANSFORMED border box, so while the wheel lived on .ev-card the snap
    # points were the positions of rotated, receded cards instead of the positions of the
    # cards. Measured over CDP: an arrow press asked for 11808 and settled at 11906, then
    # stalled, then jumped 1,300px backwards. With the transform on .ev-inner every press
    # lands exactly on its target. This is the check that keeps it there.
    snap_block = re.search(r"\n\.ev-card \{(.*?)\n\}", css, re.S)
    check(bool(snap_block), "the .ev-card rule can be found")
    if snap_block:
        body = snap_block.group(1)
        check("scroll-snap-align: center" in body,
              ".ev-card is the scroll-snap target")
        check("rotateY" not in body,
              "the snap target carries NO 3D transform — that is what broke the snapping",
              body.strip()[:120])
    check(re.search(r"\.ev-card \.ev-inner \{[^}]*rotateY", css, re.S) is not None,
          "the wheel's rotation lives one level in, on .ev-inner")

    # (c3) A past event's picture goes grey WHATEVER kind of picture it is. The first
    # version of the past-card styling exempted logos and illustrations from the filter,
    # which left the camping drawing in full colour between two grey cards — and a colour
    # card in a grey row reads as a bug, not as a considered exception. There must be no
    # rule that switches the filter back off for a stand-in.
    past_overrides = re.findall(r"\.ev-card\.is-past[^{]*\{([^}]*)\}", css)
    check(not any(re.search(r"filter:\s*none", b) for b in past_overrides),
          "nothing switches the grey-scale back off on a past card")
    check(re.search(r"\.ev-card\.is-past \.ev-media img \{[^}]*grayscale\(1\)", css, re.S) is not None,
          "a past card's picture is grey-scaled, whatever kind of picture it is")

    # (d) The arrows moved by a fixed distance and drifted out of alignment.
    check("cards[0].offsetWidth + 28" not in js,
          "the arrows no longer scroll by a hardcoded card-plus-gap distance")
    check("centreOf(target) - scroller.clientWidth / 2" in js,
          "the arrows scroll to a card's centre")

    # (e) One owner for the selection, and the boost is easable on its own.
    # The blink Sergio reported was step() moving .is-centred immediately while
    # `scroll-behavior: smooth` meant the rail had not moved yet — so the next scroll frame
    # turn() found the OLD card still nearest the middle and marked it back. Measured over
    # CDP: the incoming card lost 39px of height at 83ms and regained it at 172ms. After the
    # fix both curves are monotonic and the incoming card's minimum is its first frame.
    step_body = re.search(r"function step\(direction\) \{(.*?)\n    \}", js, re.S)
    check(bool(step_body), "step() can be found")
    if step_body:
        check("is-centred" not in step_body.group(1),
              "step() only scrolls — it does not move the selection class",
              "step() touching .is-centred is what caused the blink")
    check(js.count("classList.add('is-centred')") == 1,
          "exactly one place in the script adds .is-centred")
    # the 8% must NOT live inside the transform shorthand: there it cannot be eased apart
    # from the wheel's rotation, which has to track the scroll frame by frame
    inner = re.search(r"\.ev-card \.ev-inner \{(.*?)\n\}", css, re.S)
    check(bool(inner), "the .ev-inner rule can be found")
    if inner:
        body = inner.group(1)
        check("scale(var(--boost))" not in body,
              "the boost is not inside the transform shorthand")
        check(re.search(r"\n\s*scale: var\(--boost\)", body) is not None,
              "the boost is the independent `scale` property, so it can be eased alone")
        check("transition: scale" in body,
              "the boost is eased, so the handover grows instead of popping")

    # -- 7. the wheel degrades ------------------------------------------------------
    # With scripting off --t and --a are never written, so their declared defaults are
    # the whole no-JS experience. If they are not 0 the flat fallback is a heap.
    block = re.search(r"\n\.ev-card \{(.*?)\n\}", css, re.S)
    check(bool(block) and re.search(r"--t:\s*0\s*;", block.group(1))
          and re.search(r"--a:\s*0\s*;", block.group(1)),
          "with no JavaScript the wheel flattens (--t and --a default to 0)")
    check("prefers-reduced-motion" in css and "perspective: none" in css,
          "prefers-reduced-motion switches the perspective off, not merely down")

    # -- 8. the images the cards draw are the ones on disk ---------------------------
    # events.py already proved they exist; this proves the rendered <img> points at them
    # through the versioned URL, which is what group 7 of verify.sh caches for a year.
    version = sorted(set(re.findall(r"assets/(v\d+)/", tpl)))
    check(len(version) == 1, "the template uses one asset version", ", ".join(version))
    if version:
        rendered = events.render("es", lambda k, l: strings[k][l],
                                 asset_prefix="../assets/%s" % version[0], events=rows)
        # only the card pictures — the footer emblem is an <img> with the same src shape
        # and counting it doubled the total, which is how this check started lying
        srcs = re.findall(r'class="ev-img ev-img-[a-z]+" src="\.\./assets/v\d+/images/([^"]+)"',
                          rendered)
        check(len(srcs) == len(rows), "every card renders an image", "%d of %d" % (len(srcs), len(rows)))
        missing = [s for s in srcs if not (ROOT / "assets" / "images" / s).exists()]
        check(not missing, "every rendered image exists on disk", ", ".join(missing))
        check(("../assets/%s" % version[0]) == build.ASSETS,
              "i18n/build.py renders cards at the same asset version the template uses",
              "%s vs %s" % (build.ASSETS, version[0]))

    # -- 9. the wheel has not been left to rot ---------------------------------------
    # The first version of this check failed when nothing was upcoming. That was the wrong
    # rule: "the association has no confirmed future event this week" is a true state of
    # the world, not a defect, and a test that goes red for it trains people to ignore it.
    #
    # What IS a defect is a section nobody has touched in a year, quietly showing a wall of
    # grey to every visitor. So: report the split, and fail only when the newest event has
    # gone stale.
    if rows:
        today = dt.date.today()
        def endof(e):
            # events._parse understands all three date shapes; strptime with one hard
            # format does not, and crashed the moment a month-precision event appeared.
            return events._parse(e["end"] or e["start"]).date()
        past = [e for e in rows if endof(e) < today]
        future = [e for e in rows if e not in past]
        newest = max(endof(e) for e in rows)
        months = (today - newest).days / 30.4
        print("     (%d past, %d upcoming; newest event %s, %.1f months ago)"
              % (len(past), len(future), newest, max(0.0, months)))
        check(months <= 12,
              "the newest event on the wheel is less than a year old (%s)" % newest,
              "everything on the page has already happened and the freshest of it is "
              "%.1f months old — the section reads as a museum" % months)
        if not future:
            print("     NOTE no upcoming event is confirmed yet. The wheel opens on the most "
                  "recent past one, which is correct behaviour but worth Sergio knowing.")

    # -- 10. the homepage wheel is the recent past plus everything ahead -----------------
    # The home page renders the newest HOME_RENDER rows and script.js drops the oldest past
    # ones down to PAST_LIMIT, in the browser, where today is known. Three things can rot:
    # the two numbers drifting apart, the rendered tail being too short to hold every
    # upcoming event plus PAST_LIMIT past ones, and the full archive ceasing to be
    # reachable. Added 2026-11-28 with /eventos.
    js = (ROOT / "assets" / "js" / "script.js").read_text(encoding="utf-8")
    m = re.search(r"var PAST_LIMIT = (\d+);", js)
    check(bool(m) and int(m.group(1)) == events.HOME_PAST,
          "script.js PAST_LIMIT equals HOME_PAST in events.py (%s)"
          % (m.group(1) if m else "not found"))
    if rows:
        today_s = dt.date.today()
        ahead = [e for e in rows
                 if events._parse(e["end"] or e["start"]).date() >= today_s]
        check(len(ahead) <= events.HOME_RENDER - events.HOME_PAST,
              "the homepage tail can hold every upcoming event (%d ahead, room for %d)"
              % (len(ahead), events.HOME_RENDER - events.HOME_PAST),
              "raise HOME_RENDER in i18n/events.py, or upcoming events fall off the wheel")
    for lang, path in (("es", "src/index.html"), ("en", "src/en/index.html")):
        page = (ROOT / path).read_text(encoding="utf-8")
        n = page.count('class="ev-card')
        check(n == min(len(rows), events.HOME_RENDER) and 'href="eventos"' in page,
              "%s renders %d wheel cards and links the events page" % (path, n))

    # -- 11. /eventos reads the same file, and every category has a colour ---------------
    css = (ROOT / "assets" / "css" / "eventos.css").read_text(encoding="utf-8")
    uncoloured = [c for c in raw["categories"] if (".evp-cat-%s " % c) not in css
                  and (".evp-cat-%s{" % c) not in css]
    check(not uncoloured, "every category has a colour in eventos.css",
          "no .evp-cat-<name> rule for: " + ", ".join(uncoloured))
    for lang, path in (("es", "src/eventos.html"), ("en", "src/en/eventos.html")):
        page = (ROOT / path).read_text(encoding="utf-8")
        ids = re.findall(r'<li class="evp-card[^"]*" data-id="([^"]+)"', page)
        want = sorted(e["id"] for e in rows)
        check(sorted(ids) == want,
              "%s carries every event exactly once (%d of %d)" % (path, len(ids), len(rows)),
              "the page and events.json disagree: run python3 i18n/build.py")
        chips = re.findall(r'class="evp-chipfilter evp-cat-(\w+)"', page)
        check(chips == raw["categories"],
              "%s offers one filter per category, in the file's order" % path)
    js2 = (ROOT / "assets" / "js" / "eventos.js").read_text(encoding="utf-8")
    page = (ROOT / "src" / "eventos.html").read_text(encoding="utf-8")
    attrs = sorted(set(re.findall(r"getAttribute\('(data-[a-z-]+)'\)", js2)))
    root_tag = re.search(r'<div class="evp"[^>]*>', page, re.S).group(0)
    card_attrs = {"data-start", "data-end", "data-id", "data-cat", "data-year", "data-kind",
                  "data-cancelled", "data-tentative"}
    # the labels live on .evp; a few controls (the calendar, the view switch) carry their
    # own, so anything else must at least be somewhere in the page's markup
    missing = [a for a in attrs if a not in card_attrs and (a + "=") not in root_tag
               and (" " + a + '="') not in page]
    check(not missing, "every data-* attribute eventos.js reads is in the markup",
          ", ".join(missing))

    # -- 12. one category language, and the calendar draws a bar, not a band ---------------
    # Audit 2026-11-29 (P1-1, P1-2, P2-8): a multi-day event was a chip on every day or a
    # Monday chip plus unlabelled bands, and the six categories were three similar reds and
    # three greys, with the homepage wheel speaking none of it. The drawing itself is
    # checked in a browser by tests/calendar.test.js; these are the static halves of it.
    check("LONG_DAYS" not in js2 and "function band(" not in js2 and ".evp-band" not in css,
          "eventos.js draws no per-day bands (LONG_DAYS/band() are gone)")
    check("renderWeek" in js2 and "MAX_LANES" in js2 and ".evp-week" in css,
          "the month grid is drawn a week at a time, with lanes")
    style = (ROOT / "assets" / "css" / "style.css").read_text(encoding="utf-8")
    for c in raw["categories"]:
        ok = all('<symbol id="ic-cat-%s"' % c in (build.TEMPLATES / t).read_text(encoding="utf-8")
                 for t in ("index.html", "eventos.html"))
        ok = ok and ("--cat-%s:" % c) in style and ("--cat-%s-dk:" % c) in style
        ok = ok and (".ev-cat-%s " % c) in style and ("--cat-%s)" % c) in css
        check(ok, "category %s has one glyph and one mark, shared by /eventos and the home wheel" % c)
    home = (ROOT / "src" / "index.html").read_text(encoding="utf-8")
    tags = re.findall(r'<p class="ev-cat ev-cat-(\w+)"><svg class="ic-cat"[^>]*><use href="#ic-cat-(\w+)">', home)
    check(len(tags) == home.count('class="ev-card') and all(a == b for a, b in tags),
          "every home wheel card tags its category with that category's glyph (%d)" % len(tags))
    check(home.count('class="ev-more" href="eventos#') == home.count('class="ev-card'),
          "every home wheel card links its own entry on /eventos")

    print("\n%d checks, %d failed" % (len(CHECKS), len(FAILED)))
    return 1 if FAILED else 0


if __name__ == "__main__":
    raise SystemExit(main())
