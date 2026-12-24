/* script.js - multitecua.com. Vanilla, no jQuery (removed 2026-09-05 with Bootstrap 3).
 *
 * Three small jobs and one big one. The small ones: a hairline under the sticky header
 * once the page has scrolled, the phone menu, and closing that menu when a choice is
 * made. The FAQ needs nothing here any more - it is <details>/<summary>, which the
 * browser opens with a mouse, a keyboard or a screen reader on its own. The big one is
 * the events wheel, unchanged from 2026-08-31 and documented where it starts.
 *
 * Nothing here sets a width, a height or a position (tests/verify.sh group 15).
 */
(function () {
    'use strict';

    // ---- sticky header: a hairline once the page has moved -----------------------
    var head = document.querySelector('.site-head');
    if (head) {
        var stuck = false;
        var onScroll = function () {
            var now = window.scrollY > 8;
            if (now !== stuck) { stuck = now; head.classList.toggle('is-stuck', now); }
        };
        window.addEventListener('scroll', onScroll, { passive: true });
        onScroll();
    }

    // ---- the phone menu ----------------------------------------------------------
    // aria-expanded is kept in step with the panel: a value that never changes tells a
    // screen reader the menu is shut while it is open (tests/verify.sh group 11).
    var toggle = document.getElementById('menu-toggle');
    var panel = document.getElementById('menu-item');
    if (toggle && panel) {
        var setMenu = function (open) {
            panel.classList.toggle('show-menu', open);
            panel.classList.toggle('hide-menu', !open);
            toggle.classList.toggle('c', open);
            toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        };
        toggle.addEventListener('click', function () {
            setMenu(toggle.getAttribute('aria-expanded') !== 'true');
        });
        // Any choice inside the panel closes it: every link in there is an in-page anchor
        // or another page, so leaving it open is never right.
        panel.addEventListener('click', function (e) {
            if (e.target.closest('a')) { setMenu(false); }
        });
        // Escape closes it and focus goes back to the control that opened it.
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
                setMenu(false);
                toggle.focus();
            }
        });
    }

    // ---- "Más webs" --------------------------------------------------------------
    // A native <details>: it opens and shuts by itself, with or without this script. What
    // a dropdown is also expected to do, and <details> does not, is shut when you click
    // somewhere else or press Escape.
    var sites = document.querySelector('.nav-sites');
    if (sites) {
        document.addEventListener('click', function (e) {
            if (sites.open && !sites.contains(e.target)) { sites.open = false; }
        });
        sites.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && sites.open) {
                sites.open = false;
                sites.querySelector('summary').focus();
            }
        });
    }

    // ---- the home page's sections: mark the one being read -----------------------
    // aria-current="location" on the second row of the header, from the scroll position:
    // the last section whose top has passed under the header.
    var local = Array.prototype.slice.call(document.querySelectorAll('.local-nav a[href^="#"]'));
    if (local.length) {
        // every section of the page counts, so reading one that has no entry in the row
        // (the hero, the events wheel) marks nothing rather than the one before it
        var sections = Array.prototype.slice.call(document.querySelectorAll('main > section[id], .tierra section[id]'));
        var queued = false;
        var mark = function () {
            queued = false;
            var line = (head ? head.getBoundingClientRect().bottom : 0) + 32;
            var current = '';
            var best = -Infinity;
            sections.forEach(function (t) {
                // two sections side by side share a top: the one that was asked for wins, else the first
                var y = Math.round(t.getBoundingClientRect().top);
                if (y <= line && (y > best || (y === best && location.hash === '#' + t.id))) { best = y; current = '#' + t.id; }
            });
            local.forEach(function (a) {
                if (a.getAttribute('href') === current) { a.setAttribute('aria-current', 'location'); } else { a.removeAttribute('aria-current'); }
            });
        };
        window.addEventListener('scroll', function () {
            if (!queued) { queued = true; window.requestAnimationFrame(mark); }
        }, { passive: true });
        window.addEventListener('hashchange', mark);
        mark();
    }
})();

// ===========================================================================
// The events wheel (#events)
// ===========================================================================
// Vanilla on purpose. jQuery is loaded on this page and this could have used it, but a
// scroll handler that runs on every frame is the one place on the site where the wrapper
// costs something measurable, and there is nothing here jQuery would have made shorter.
//
// It does three jobs, and it is worth being precise about why each of them is here in the
// browser rather than in i18n/build.py, which renders everything else on this page:
//
//   * past / next / happening-now, and the countdown, depend on TODAY. src/*.html is
//     generated and committed, and tests/verify.sh fails when regenerating it would
//     change a byte, so a page with "24 days to go" baked into it would be stale the
//     next morning and red in CI by lunchtime. The dates come from data-start/data-end,
//     the words come from data-* on .ev-wheel (so they stay in i18n/strings.json like
//     every other sentence on the site), and the arithmetic happens here.
//
//   * the wheel itself is one number per card: --t, where the card sits relative to the
//     middle of the rail, -1 to +1. Every rotation, depth and arc in the CSS is a
//     function of it. With this script absent both --t and --a stay 0 and the section is
//     a flat, ordered, entirely usable row of cards.
//
//   * the two arrows are created disabled and hidden in the markup and only revealed
//     here, because a button that needs JavaScript to do anything should not be on the
//     page when there is none.
//
// Nothing here sets a width, a height or a position. The layout is CSS, at every width,
// which is the rule group 15 of tests/verify.sh exists to keep.
(function () {
    var wheel = document.querySelector('.ev-wheel');
    if (!wheel) return;

    var scroller = wheel.querySelector('.ev-scroller');
    var cards = Array.prototype.slice.call(wheel.querySelectorAll('.ev-card'));
    if (!scroller || !cards.length) return;

    var L = {
        next: wheel.getAttribute('data-pill-next'),
        past: wheel.getAttribute('data-pill-past'),
        days: wheel.getAttribute('data-cd-days'),
        tomorrow: wheel.getAttribute('data-cd-tomorrow'),
        today: wheel.getAttribute('data-cd-today'),
        running: wheel.getAttribute('data-cd-running'),
        tbc: wheel.getAttribute('data-cd-tbc')
    };

    // "2026-11-13T17:00" is local time in Europe/Madrid, which is also the timezone of
    // essentially everyone reading this page. new Date(string) on a form with no zone
    // suffix is parsed as local time, which is exactly what is wanted -- but only in the
    // date-time form, so it is spelled out rather than trusted.
    // Three shapes, because a future event often has only a month: 2026-10,
    // 2026-10-15 and 2026-10-15T17:00 are all valid. A month resolves to its first day,
    // which is only ever used for ordering and for the has-it-happened test.
    function at(value) {
        // FOUR shapes: 2015, 2026-10, 2026-10-15 and 2026-10-15T17:00. The month is
        // OPTIONAL, and that is the whole point of this rewrite - it used to require
        // `-MM`, so every year-only card fell out of here, got no state at all, and sat
        // in the middle of the wheel in full colour with no CELEBRADO pill. Five of them.
        // Sergio found it by looking at the page.
        var m = /^(\d{4})(?:-(\d{2})(?:-(\d{2})(?:T(\d{2}):(\d{2}))?)?)?$/.exec(value || '');
        if (!m) return null;
        return new Date(+m[1], +(m[2] || 1) - 1, +(m[3] || 1), +(m[4] || 0), +(m[5] || 0), 0, 0);
    }

    // A coarse date ends when its PERIOD ends, not on its first day: "OCTUBRE 2026" must
    // not go grey on the 2nd of October, and "2015" must not go grey on the 2nd of January.
    function endOf(card) {
        var raw = card.getAttribute('data-end') || card.getAttribute('data-start') || '';
        var d = at(raw);
        if (!d) return null;
        if (raw.length === 4) return new Date(d.getFullYear(), 11, 31, 23, 59);
        if (raw.length === 7) return new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59);
        return d;
    }

    // Whole days between two calendar days, counted from midnight to midnight. Not
    // (b - a) / 86400000: across the October clock change that is 24.04 days and rounds
    // to the wrong answer for exactly the week the association runs its autumn events.
    function daysUntil(from, to) {
        var a = new Date(from.getFullYear(), from.getMonth(), from.getDate());
        var b = new Date(to.getFullYear(), to.getMonth(), to.getDate());
        return Math.round((b - a) / 86400000);
    }

    function label(days) {
        // 0 is today and 1 is tomorrow, so the plural form below is only ever asked
        // for numbers that are actually plural in both languages.
        if (days <= 0) return L.today;
        if (days === 1) return L.tomorrow;
        return L.days.replace('%d', days);
    }

    // ---- pass 0: keep the recent past, not the whole archive ------------------------
    // The wheel shows every event still ahead plus the PAST_LIMIT most recent ones; the
    // rest of the history lives on /eventos, which reads the same i18n/events.json.
    // This is decided here and not in i18n/build.py for the usual reason: what is past
    // depends on today, and src/*.html is generated and committed. build.py renders the
    // newest HOME_RENDER rows, a superset, and this pass drops the oldest past ones.
    // PAST_LIMIT is mirrored by HOME_PAST in i18n/events.py; test_events.py fails if the
    // two numbers ever differ. A cancelled card counts as past when its date has passed.
    var PAST_LIMIT = 20;

    function trimPast() {
        var now = new Date();
        var past = cards.filter(function (card) {
            var end = endOf(card);
            return end && now > end;
        });
        var drop = past.slice(0, Math.max(0, past.length - PAST_LIMIT));
        drop.forEach(function (card) {
            if (card.parentNode) card.parentNode.removeChild(card);
        });
        cards = cards.filter(function (card) { return drop.indexOf(card) === -1; });
    }
    trimPast();

    // ---- pass 1: what has happened, what has not, and what is next -----------------
    var featured = null;

    function markStates() {
        var now = new Date();
        featured = null;

        cards.forEach(function (card) {
            // A cancelled card is the one state this pass does not own. It is a fact
            // about the world, not about today, so i18n/events.py renders it into the
            // HTML -- class, badge and all -- and the only thing left to do here is
            // nothing at all. Leaving early is what keeps it out of `featured`: a
            // cancelled event must never be PRÓXIMO and must never count down, and the
            // reader's real next event is the one after it.
            if (card.getAttribute('data-cancelled')) return;
            var start = at(card.getAttribute('data-start'));
            if (!start) return;
            var end = endOf(card) || start;
            var state = card.querySelector('.ev-state');
            var media = card.querySelector('.ev-media');

            card.classList.remove('is-past', 'is-next', 'is-running');
            var old = card.querySelector('.ev-pill');
            if (old) old.parentNode.removeChild(old);

            var pill = null;
            if (now > end) {
                card.classList.add('is-past');
                pill = L.past;
                // Emptied, NOT hidden: the strip below reserves this line so the
                // family mark stays on the right on every card. Sergio: "quiero que
                // estén todos siempre en el mismo sitio, y deje ese espacio para
                // texto, aunque no exista."
                if (state) { state.textContent = ''; }
            } else {
                if (!featured) featured = card;
                if (now >= start) {
                    card.classList.add('is-running');
                    if (state) { state.textContent = L.running; }
                } else if (state) {
                    // Counting down to a day nobody has committed to is a lie with a
                    // number attached. A tentative date says so instead.
                    state.textContent = card.getAttribute('data-tentative')
                        ? L.tbc : label(daysUntil(now, start));
                }
            }

            if (featured === card && !card.classList.contains('is-running')) {
                card.classList.add('is-next');
                pill = L.next;
            }

            if (pill && media) {
                var el = document.createElement('p');
                el.className = 'ev-pill';
                el.textContent = pill;
                media.appendChild(el);
            }
        });
    }

    // ---- pass 2: the wheel ----------------------------------------------------------
    // --t is read from LAYOUT (offsetLeft), never from getBoundingClientRect. The cards
    // are 3D-transformed by the value this sets, so measuring their painted rectangle
    // here would feed the transform back into its own input and the strip would shiver.
    var ticking = false;
    var centred = null;

    function centreOf(card) {
        return card.offsetLeft + card.offsetWidth / 2 - scroller.offsetLeft;
    }

    function turn() {
        ticking = false;
        var mid = scroller.scrollLeft + scroller.clientWidth / 2 + scroller.offsetLeft;
        var reach = scroller.clientWidth / 2 + cards[0].offsetWidth / 2;
        if (reach <= 0) return;
        var best = null, bestD = Infinity;
        for (var i = 0; i < cards.length; i++) {
            var c = cards[i];
            var d = c.offsetLeft + c.offsetWidth / 2 - mid;
            // Snapping leaves the card a fraction of a pixel off-centre, which made --t
            // 0.001 rather than 0: a 3D transform, and Chrome then stretched the selected
            // card's bitmap instead of drawing its text sharp (see .ev-card.is-centred).
            if (Math.abs(d) < 1) d = 0;
            var t = Math.max(-1, Math.min(1, d / reach));
            c.style.setProperty('--t', t.toFixed(3));
            c.style.setProperty('--a', Math.abs(t).toFixed(3));
            if (Math.abs(d) < bestD) { bestD = Math.abs(d); best = c; }
        }
        // One card is ALWAYS the selected one. Without this, stopping between two cards
        // left nothing marked and the strip read as broken -- which is what the arrow
        // buttons were doing, because they scrolled by a fixed distance rather than to a
        // card. Nearest-to-centre wins, so there is no in-between state to be in.
        // The half-card threshold is hysteresis: the selection changes hands when the new
        // card is genuinely closer to the middle, not the instant it becomes marginally
        // nearer. One place decides, one place applies it.
        if (!centred || (best !== centred && Math.abs(bestD) < cards[0].offsetWidth * 0.5)) {
            if (centred) centred.classList.remove('is-centred');
            best.classList.add('is-centred');
            centred = best;
        }
        syncNav();
    }

    function schedule() {
        if (ticking) return;
        ticking = true;
        window.requestAnimationFrame(turn);
    }

    // ---- the two arrows -------------------------------------------------------------
    var prev = wheel.querySelector('.ev-prev');
    var next = wheel.querySelector('.ev-next');

    // Scroll to the NEXT CARD's centre, not by "one card plus the gap". The old version
    // drifted: scroll-snap would settle wherever the arithmetic landed, and after a few
    // presses no card was in the middle at all.
    // Step from the card that is CURRENTLY MARKED, not from wherever the scroll position
    // happens to be. Recomputing from scrollLeft stalls at both ends: once the rail is
    // clamped against its limit the nearest card stops changing, so the same target is
    // chosen forever and the button appears dead. Tracking the index cannot stall.
    //
    // This function SCROLLS and nothing else. It used to also move the .is-centred class
    // straight away, and that produced a visible blink: `scroll-behavior` is smooth, so at
    // the moment of the click the rail has not moved yet - and the very next scroll frame
    // turn() found the OLD card still nearest the middle and marked it back. The class
    // ping-ponged, and with it the 8% scale. Measured over CDP: the incoming card lost
    // 39px of height at 83ms and got it back at 172ms, which is exactly the flicker Sergio
    // described. One owner for the selection, and turn() is it.
    function step(direction) {
        var i = cards.indexOf(centred);
        if (i < 0) {
            var mid = scroller.scrollLeft + scroller.clientWidth / 2, bestD = Infinity;
            for (var k = 0; k < cards.length; k++) {
                var d = Math.abs(centreOf(cards[k]) - mid);
                if (d < bestD) { bestD = d; i = k; }
            }
        }
        var next = Math.max(0, Math.min(cards.length - 1, i + direction));
        if (next === i) return;
        scroller.scrollLeft = centreOf(cards[next]) - scroller.clientWidth / 2;
    }

    function syncNav() {
        if (!prev || !next) return;
        var max = scroller.scrollWidth - scroller.clientWidth;
        prev.disabled = scroller.scrollLeft <= 1;
        next.disabled = scroller.scrollLeft >= max - 1;
    }

    if (prev && next) {
        prev.hidden = false;
        next.hidden = false;
        prev.addEventListener('click', function () { step(-1); });
        next.addEventListener('click', function () { step(1); });
    }

    // ---- start ----------------------------------------------------------------------
    markStates();

    // Open on the next event rather than on the oldest one. The instant hop has to
    // dodge `scroll-behavior: smooth`, which would otherwise animate the page's first
    // paint sideways for half a second.
    var target = featured || cards[cards.length - 1];
    var behaviour = scroller.style.scrollBehavior;
    scroller.style.scrollBehavior = 'auto';
    scroller.scrollLeft = centreOf(target) - scroller.clientWidth / 2;
    scroller.style.scrollBehavior = behaviour;

    turn();
    scroller.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);

    // A visitor who leaves the page open overnight should not be told an event that
    // happened this morning is still three hours away. Cheap, and it costs nothing while
    // the tab is in the background.
    window.setInterval(markStates, 10 * 60 * 1000);
})();
