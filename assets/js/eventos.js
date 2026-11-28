/* eventos.js — /eventos and /en/eventos. Vanilla, no dependencies.
 *
 * The page carries ONE copy of the data: a <li class="evp-card"> per row of
 * i18n/events.json, written by i18n/events.py. Everything here is built out of those
 * nodes, so the calendar, the upcoming grid and the archive can never disagree with
 * each other or with the homepage wheel, and the only file anybody edits stays
 * events.json.
 *
 * What the script adds, and why it is the browser's job and not the build's: which
 * events are past depends on today, and src/*.html is generated and committed. With
 * scripting off the page is the whole archive, newest first, every card complete.
 *
 * Words (month and weekday names come from Intl in the page's language; every other
 * sentence comes from i18n/strings.json through data-* on .evp) never live in this file.
 * Nothing here sets a width, a height or a position: layout is eventos.css.
 */
(function () {
    'use strict';

    var root = document.querySelector('.evp');
    if (!root) return;

    var lang = root.getAttribute('data-lang') || 'es';
    var L = {
        next: root.getAttribute('data-pill-next'),
        days: root.getAttribute('data-cd-days'),
        tomorrow: root.getAttribute('data-cd-tomorrow'),
        today: root.getAttribute('data-cd-today'),
        running: root.getAttribute('data-cd-running'),
        tbc: root.getAttribute('data-cd-tbc'),
        countMany: root.getAttribute('data-count-many'),
        countOne: root.getAttribute('data-count-one'),
        monthTbc: root.getAttribute('data-month-tbc'),
        monthEmpty: root.getAttribute('data-month-empty'),
        gotoNext: root.getAttribute('data-goto-next')
    };

    var PAGE = 24;   // archive cards per "show more"

    // ---- dates: 2015, 2026-10, 2026-10-15, 2026-10-15T17:00, all local time -------------
    function at(value) {
        var m = /^(\d{4})(?:-(\d{2})(?:-(\d{2})(?:T(\d{2}):(\d{2}))?)?)?$/.exec(value || '');
        if (!m) return null;
        return new Date(+m[1], +(m[2] || 1) - 1, +(m[3] || 1), +(m[4] || 0), +(m[5] || 0), 0, 0);
    }
    function dayOf(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
    function key(d) {
        return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    }
    function daysUntil(from, to) {
        return Math.round((dayOf(to) - dayOf(from)) / 86400000);
    }
    function fold(s) {
        return (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    }

    // ---- the events, read back out of the cards ---------------------------------------
    var archive = document.getElementById('evp-archive');
    var upcomingList = document.getElementById('evp-upcoming');
    var cards = Array.prototype.slice.call(archive.querySelectorAll('.evp-card'));
    var events = cards.map(function (card, index) {
        var start = card.getAttribute('data-start');
        var end = card.getAttribute('data-end') || start;
        var s = at(start), e = at(end);
        var precision = start.length === 4 ? 'year' : start.length === 7 ? 'month' : 'day';
        // A coarse date ends when its PERIOD ends, so "OCTUBRE 2026" does not go past on
        // the 2nd of October.
        var last = e;
        if (end.length === 4) last = new Date(e.getFullYear(), 11, 31, 23, 59);
        else if (end.length === 7) last = new Date(e.getFullYear(), e.getMonth() + 1, 0, 23, 59);
        else if (end.length === 10) last = new Date(e.getFullYear(), e.getMonth(), e.getDate(), 23, 59);
        var title = card.querySelector('.evp-title');
        return {
            card: card,
            index: index,
            id: card.getAttribute('data-id'),
            cat: card.getAttribute('data-cat'),
            year: card.getAttribute('data-year'),
            start: s,
            end: e,
            last: last,
            precision: precision,
            endPrecision: end.length === 4 ? 'year' : end.length === 7 ? 'month' : 'day',
            cancelled: !!card.getAttribute('data-cancelled'),
            tentative: !!card.getAttribute('data-tentative'),
            title: title ? title.textContent : '',
            haystack: fold(card.textContent),
            past: false
        };
    });

    // ---- filters --------------------------------------------------------------------------
    var cats = {};          // category -> true while its chip is pressed; none pressed = all
    var query = '';
    var year = '';
    var shown = PAGE;

    function catOn(ev) {
        for (var c in cats) { if (cats[c]) return !!cats[ev.cat]; }
        return true;
    }

    // ---- upcoming and archive -----------------------------------------------------------------
    function classify() {
        var now = new Date();
        events.forEach(function (ev) { ev.past = now > ev.last; });
        // The upcoming grid is chronological, so the soonest is first.
        var up = events.filter(function (ev) { return !ev.past; })
            .sort(function (a, b) { return a.start - b.start; });
        var firstReal = null;
        up.forEach(function (ev) {
            upcomingList.appendChild(ev.card);
            ev.card.classList.remove('is-next');
            var state = ev.card.querySelector('.evp-state');
            var media = ev.card.querySelector('.evp-media');
            var pill = ev.card.querySelector('.evp-pill.is-next');
            if (pill) pill.parentNode.removeChild(pill);
            if (!ev.cancelled && !firstReal) {
                firstReal = ev;
                ev.card.classList.add('is-next');
                var p = document.createElement('p');
                p.className = 'evp-pill is-next';
                p.textContent = L.next;
                media.appendChild(p);
            }
            if (state) {
                if (ev.cancelled) state.textContent = '';
                else if (now >= ev.start && ev.precision !== 'year') state.textContent = L.running;
                else if (ev.tentative || ev.precision !== 'day') state.textContent = L.tbc;
                else {
                    var n = daysUntil(now, ev.start);
                    state.textContent = n <= 0 ? L.today : n === 1 ? L.tomorrow : L.days.replace('%d', n);
                }
            }
        });
        return firstReal;
    }

    function renderLists() {
        var upVisible = 0, archMatches = 0, archShown = 0;
        events.forEach(function (ev) {
            var ok = catOn(ev);
            if (!ev.past) {
                ev.card.hidden = !ok;
                if (ok) upVisible++;
                return;
            }
            if (ok && year && ev.year !== year) ok = false;
            if (ok && query && ev.haystack.indexOf(query) === -1) ok = false;
            if (ok) {
                archMatches++;
                if (archShown < shown) { archShown++; ev.card.hidden = false; }
                else ev.card.hidden = true;
            } else {
                ev.card.hidden = true;
            }
        });
        document.getElementById('evp-upcoming-empty').hidden = upVisible > 0;
        document.getElementById('evp-archive-empty').hidden = archMatches > 0;
        var count = document.getElementById('evp-count');
        count.textContent = archMatches === 1 ? L.countOne : L.countMany.replace('%d', archMatches);
        var more = root.querySelector('.evp-more');
        more.hidden = archMatches <= archShown;
    }

    // ---- the month calendar ------------------------------------------------------------------
    var cal = root.querySelector('.evp-cal');
    var today = new Date();
    var view = new Date(today.getFullYear(), today.getMonth(), 1);

    var monthFmt = new Intl.DateTimeFormat(lang, { month: 'long', year: 'numeric' });
    var wdayFmt = new Intl.DateTimeFormat(lang, { weekday: 'short' });
    var wdayLong = new Intl.DateTimeFormat(lang, { weekday: 'long' });

    function weekdays() {
        var box = cal.querySelector('.evp-weekdays');
        box.textContent = '';
        for (var i = 0; i < 7; i++) {
            var span = document.createElement('span');
            span.textContent = wdayFmt.format(new Date(2024, 0, 1 + i)).replace('.', '');   // 2024-01-01 is a Monday
            box.appendChild(span);
        }
    }

    function chip(ev) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'evp-chip evp-cat-' + ev.cat + (ev.cancelled ? ' is-cancelled' : '') + (ev.past ? ' is-past' : '');
        var span = document.createElement('span');
        var time = ev.card.querySelector('.evp-time');
        span.textContent = (time && ev.precision === 'day' ? time.textContent + ' ' : '') + ev.title;
        b.appendChild(span);
        var badge = ev.card.querySelector('.evp-badge');
        var when = ev.card.querySelector('.evp-when time');
        b.setAttribute('aria-label', ev.title + ', ' + (badge ? badge.textContent : '') + ', ' + (when ? when.textContent : ''));
        b.addEventListener('click', function () { openDialog(ev, b); });
        return b;
    }

    // A long event (a five-week programme) repeated as a full chip on every day would bury
    // the calendar, so past LONG_DAYS it is drawn as a full chip on its first day and on
    // each Monday, and as a slim band on the days between.
    var LONG_DAYS = 5;

    function span(ev) {
        var a = dayOf(ev.start);
        var z = ev.endPrecision === 'day' ? dayOf(ev.end) : a;
        return { a: a, z: z < a ? a : z };
    }

    // which events fall on which day of the visible grid: { 'YYYY-MM-DD': [{ev, band}] }
    function dayMap(from, to) {
        var map = {};
        events.forEach(function (ev) {
            if (ev.precision !== 'day' || !catOn(ev)) return;
            var r = span(ev);
            if (r.z < from || r.a > to) return;
            var long = daysUntil(r.a, r.z) + 1 > LONG_DAYS;
            var d = r.a < from ? new Date(from) : new Date(r.a);
            while (d <= r.z && d <= to) {
                var band = long && d.getTime() !== r.a.getTime() && d.getDay() !== 1;
                (map[key(d)] = map[key(d)] || []).push({ ev: ev, band: band, long: long });
                d.setDate(d.getDate() + 1);
            }
        });
        Object.keys(map).forEach(function (k) {
            map[k].sort(function (a, b) { return a.ev.start - b.ev.start; });
        });
        return map;
    }

    function band(ev) {
        var s = document.createElement('span');
        s.className = 'evp-band evp-cat-' + ev.cat + (ev.cancelled ? ' is-cancelled' : '');
        s.setAttribute('aria-hidden', 'true');
        return s;
    }

    // events with only a month: they have no cell to sit in, so they get their own strip
    function monthOnly(y, m) {
        var idx = y * 12 + m;
        return events.filter(function (ev) {
            if (ev.precision !== 'month' || !catOn(ev)) return false;
            var a = ev.start.getFullYear() * 12 + ev.start.getMonth();
            var z = ev.endPrecision === 'year' ? a : ev.end.getFullYear() * 12 + ev.end.getMonth();
            return idx >= a && idx <= z;
        });
    }

    function renderCalendar() {
        var y = view.getFullYear(), m = view.getMonth();
        cal.querySelector('.evp-month').textContent = monthFmt.format(view);

        var lead = (new Date(y, m, 1).getDay() + 6) % 7;                // Monday first
        var gridStart = new Date(y, m, 1 - lead);
        var rows = Math.ceil((lead + new Date(y, m + 1, 0).getDate()) / 7);
        var gridEnd = new Date(y, m, 1 - lead + rows * 7 - 1);
        var map = dayMap(gridStart, gridEnd);

        var grid = cal.querySelector('.evp-grid-days');
        var agenda = cal.querySelector('.evp-agenda');
        grid.textContent = '';
        agenda.textContent = '';
        var anyInMonth = false;

        for (var d = new Date(gridStart); d <= gridEnd; d.setDate(d.getDate() + 1)) {
            var inMonth = d.getMonth() === m;
            var isToday = key(d) === key(today);
            var list = map[key(d)] || [];

            var cell = document.createElement('div');
            cell.className = 'evp-day' + (inMonth ? '' : ' is-out') + (isToday ? ' is-today' : '');
            var num = document.createElement('span');
            num.className = 'evp-num';
            num.textContent = d.getDate();
            cell.appendChild(num);
            list.forEach(function (it) { cell.appendChild(it.band ? band(it.ev) : chip(it.ev)); });
            grid.appendChild(cell);

            // The agenda lists a long event once: on its first day, or on the 1st when it
            // began in an earlier month.
            var agendaList = list.filter(function (it) {
                return !it.long || span(it.ev).a.getTime() === dayOf(d).getTime() || d.getDate() === 1;
            });
            if (inMonth && agendaList.length) {
                anyInMonth = true;
                var li = document.createElement('li');
                if (isToday) li.className = 'is-today';
                var date = document.createElement('div');
                date.className = 'evp-adate';
                var big = document.createElement('b');
                big.textContent = d.getDate();
                var wd = document.createElement('span');
                wd.textContent = wdayFmt.format(d).replace('.', '');
                wd.setAttribute('title', wdayLong.format(d));
                date.appendChild(big);
                date.appendChild(wd);
                var chips = document.createElement('div');
                chips.className = 'evp-achips';
                agendaList.forEach(function (it) { chips.appendChild(chip(it.ev)); });
                li.appendChild(date);
                li.appendChild(chips);
                agenda.appendChild(li);
            }
        }

        var tbc = cal.querySelector('.evp-tbc');
        tbc.textContent = '';
        var loose = monthOnly(y, m);
        if (loose.length) {
            anyInMonth = true;
            var h = document.createElement('h4');
            h.textContent = L.monthTbc;
            tbc.appendChild(h);
            loose.forEach(function (ev) { tbc.appendChild(chip(ev)); });
        }

        var empty = cal.querySelector('.evp-empty-month');
        empty.hidden = anyInMonth;
        empty.textContent = '';
        if (!anyInMonth) {
            empty.appendChild(document.createTextNode(L.monthEmpty));
            var nextEv = events.filter(function (ev) {
                return !ev.past && catOn(ev) && ev.precision !== 'year';
            }).sort(function (a, b) { return a.start - b.start; })[0];
            if (nextEv) {
                var go = document.createElement('button');
                go.type = 'button';
                go.className = 'btn btn-ghost';
                go.textContent = L.gotoNext;
                go.addEventListener('click', function () {
                    view = new Date(nextEv.start.getFullYear(), nextEv.start.getMonth(), 1);
                    renderCalendar();
                });
                empty.appendChild(go);
            }
        }
    }

    // ---- the detail dialog ---------------------------------------------------------------------
    var dialog = document.getElementById('evp-dialog');
    var lastOpener = null;

    function fill(selector, node) {
        var box = dialog.querySelector(selector);
        box.textContent = '';
        if (node) box.appendChild(node);
        return box;
    }

    function openDialog(ev, opener) {
        lastOpener = opener || null;
        var card = ev.card;
        var img = card.querySelector('.evp-img').cloneNode(false);
        img.removeAttribute('loading');
        var media = fill('.evp-dialog-media', img);
        media.classList.toggle('is-contain', card.getAttribute('data-kind') !== 'photo');

        var meta = dialog.querySelector('.evp-meta');
        meta.textContent = '';
        var pill = card.querySelector('.evp-pill:not(.is-next)');
        if (pill) {
            var cancelled = document.createElement('span');
            cancelled.className = 'evp-badge evp-cat-jornada';
            cancelled.textContent = pill.textContent;
            meta.appendChild(cancelled);
        }
        meta.appendChild(card.querySelector('.evp-badge').cloneNode(true));
        meta.appendChild(card.querySelector('.evp-role').cloneNode(true));

        dialog.querySelector('.evp-dialog-title').textContent = ev.title;
        var when = card.querySelector('.evp-when');
        dialog.querySelector('.evp-f-when').textContent = Array.prototype.map.call(
            when.children, function (n) { return n.textContent; }).join(' ');
        dialog.querySelector('.evp-f-where').textContent = card.querySelector('.evp-where').textContent;
        dialog.querySelector('.evp-dialog-summary').textContent = card.querySelector('.evp-summary').textContent;

        var actions = dialog.querySelector('.evp-dialog-actions');
        actions.textContent = '';
        var link = card.querySelector('.evp-link');
        if (link) {
            var a = link.cloneNode(true);
            a.className = 'btn btn-lg';
            actions.appendChild(a);
        }

        if (typeof dialog.showModal === 'function') {
            if (!dialog.open) dialog.showModal();
        } else {
            dialog.setAttribute('open', '');
        }
        if (window.history && history.replaceState) {
            history.replaceState(null, '', '#' + ev.id);
        }
    }

    function closeDialog() {
        if (typeof dialog.close === 'function') dialog.close(); else dialog.removeAttribute('open');
    }
    dialog.addEventListener('close', function () {
        if (window.history && history.replaceState && location.hash.length > 1 &&
            events.some(function (ev) { return '#' + ev.id === location.hash; })) {
            history.replaceState(null, '', location.pathname + location.search);
        }
        if (lastOpener && document.body.contains(lastOpener)) lastOpener.focus();
    });
    dialog.querySelector('.evp-dialog-close').addEventListener('click', closeDialog);
    // a click on the backdrop lands on the <dialog> itself, never on its inner box
    dialog.addEventListener('click', function (e) { if (e.target === dialog) closeDialog(); });

    // ---- wiring ----------------------------------------------------------------------------------
    // Cards: the title becomes a button and the whole card opens the dialog. Without this
    // script the card is simply complete (full summary, its own link).
    events.forEach(function (ev) {
        ev.card.classList.add('is-js');
        var h = ev.card.querySelector('.evp-title');
        var b = document.createElement('button');
        b.type = 'button';
        b.textContent = ev.title;
        h.textContent = '';
        h.appendChild(b);
        ev.card.querySelector('.evp-inner').addEventListener('click', function (e) {
            if (e.target.closest('a')) return;
            openDialog(ev, b);
        });
    });

    var next = classify();

    // controls that need scripting are in the markup as `hidden` and revealed here
    cal.hidden = false;
    root.querySelector('.evp-tools').hidden = false;
    Array.prototype.forEach.call(root.querySelectorAll('.evp-chipfilter'), function (btn) {
        btn.hidden = false;
        btn.addEventListener('click', function () {
            var c = btn.getAttribute('data-cat');
            cats[c] = !cats[c];
            btn.setAttribute('aria-pressed', cats[c] ? 'true' : 'false');
            shown = PAGE;
            renderLists();
            renderCalendar();
        });
    });

    var search = document.getElementById('evp-search');
    var select = document.getElementById('evp-year');
    search.addEventListener('input', function () { query = fold(search.value.trim()); shown = PAGE; renderLists(); });
    select.addEventListener('change', function () { year = select.value; shown = PAGE; renderLists(); });
    root.querySelector('.evp-reset').addEventListener('click', function () {
        search.value = ''; query = ''; select.value = ''; year = ''; cats = {}; shown = PAGE;
        Array.prototype.forEach.call(root.querySelectorAll('.evp-chipfilter'), function (btn) {
            btn.setAttribute('aria-pressed', 'false');
        });
        renderLists();
        renderCalendar();
    });
    root.querySelector('.evp-more').addEventListener('click', function () { shown += PAGE; renderLists(); });

    cal.querySelector('.evp-prev').addEventListener('click', function () {
        view = new Date(view.getFullYear(), view.getMonth() - 1, 1); renderCalendar();
    });
    cal.querySelector('.evp-next').addEventListener('click', function () {
        view = new Date(view.getFullYear(), view.getMonth() + 1, 1); renderCalendar();
    });
    cal.querySelector('.evp-today').addEventListener('click', function () {
        today = new Date();
        view = new Date(today.getFullYear(), today.getMonth(), 1); renderCalendar();
    });

    weekdays();
    // Open on the month that matters: this one when something is on in it, otherwise the
    // month of the next event, otherwise this one anyway.
    if (next && next.precision !== 'year' && !map_has_month(view)) {
        view = new Date(next.start.getFullYear(), next.start.getMonth(), 1);
    }
    function map_has_month(v) {
        var y = v.getFullYear(), m = v.getMonth();
        var from = new Date(y, m, 1), to = new Date(y, m + 1, 0);
        return Object.keys(dayMap(from, to)).length > 0 || monthOnly(y, m).length > 0;
    }
    renderLists();
    renderCalendar();

    // a shared link, /eventos#gamejam-2026, opens that event
    function fromHash() {
        var id = decodeURIComponent((location.hash || '').slice(1));
        var hit = events.filter(function (ev) { return ev.id === id; })[0];
        if (!hit) return;
        if (hit.precision !== 'year') {
            view = new Date(hit.start.getFullYear(), hit.start.getMonth(), 1);
            renderCalendar();
        }
        hit.card.hidden = false;
        openDialog(hit, null);
    }
    fromHash();
    window.addEventListener('hashchange', fromHash);
})();
