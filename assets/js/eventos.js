/* eventos.js: /eventos and /en/eventos. Vanilla, no dependencies.
 *
 * The page carries ONE copy of the data: a <li class="evp-card"> per row of
 * i18n/events.json, written by i18n/events.py. Everything here is built out of those
 * nodes, so the calendar, the agenda and the archive can never disagree with each other
 * or with the homepage wheel, and the only file anybody edits stays events.json.
 *
 * What the script adds, and why it is the browser's job and not the build's: which
 * events are past depends on today, and src/*.html is generated and committed. With
 * scripting off the page is the whole archive, newest first, every card complete.
 *
 * Words (month and weekday names come from Intl in the page's language; every other
 * sentence comes from i18n/strings.json through data-* on .evp) never live in this file.
 * Layout is eventos.css. The script only places a calendar bar on its week's grid
 * (column, span, lane: that IS the data).
 *
 * The page is ONE panel, the calendar (round 3, 2026-11-29). There is no separate
 * "upcoming" section any more:
 *   - what is next is the panel's own header, "Lo próximo": up to three events, on the
 *     first screen at every width;
 *   - the month is the main view. On a wide screen it is a grid of weeks, where an
 *     upcoming one-day event is a small card with its picture and a multi-day event is
 *     ONE bar per week it crosses (the audit's P1-1). Below 1024px the grid's cells are
 *     too narrow for a title, so the month is a mini calendar with a dot per event plus
 *     that month's events as a list; tapping a day narrows the list to it;
 *   - "Agenda" lists everything from today on, by month, and "Archivo" is what already
 *     happened, searchable. All three views follow the same category chips.
 */
(function () {
    'use strict';

    var root = document.querySelector('.evp');
    if (!root) return;

    var lang = root.getAttribute('data-lang') || 'es';
    var L = {
        next: root.getAttribute('data-pill-next'),
        cancelled: root.getAttribute('data-pill-cancelled'),
        approx: root.getAttribute('data-approx'),
        now: root.getAttribute('data-state-now'),
        today: root.getAttribute('data-state-today'),
        tomorrow: root.getAttribute('data-state-tomorrow'),
        days: root.getAttribute('data-state-days'),
        tbc: root.getAttribute('data-state-tbc'),
        moreInDay: root.getAttribute('data-more-in-day'),
        countMany: root.getAttribute('data-count-many'),
        countOne: root.getAttribute('data-count-one'),
        dayNone: root.getAttribute('data-day-none'),
        showing: root.getAttribute('data-showing'),
        clearN: root.getAttribute('data-clear-n'),
        continues: root.getAttribute('data-continues'),
        monthTbc: root.getAttribute('data-month-tbc'),
        monthEmpty: root.getAttribute('data-month-empty'),
        gotoNext: root.getAttribute('data-goto-next'),
        copied: root.getAttribute('data-copied')
    };

    var PAGE = 30;          // archive rows per "show more"
    var MAX_LANES = 3;      // event rows a week draws before "+N más"
    var NEXT_N = 3;         // events in "Lo próximo"
    var SVG = 'http://www.w3.org/2000/svg';

    // ---- dates: 2015, 2026-10, 2026-10-15, 2026-10-15T17:00, all local time -------------
    function at(value) {
        var m = /^(\d{4})(?:-(\d{2})(?:-(\d{2})(?:T(\d{2}):(\d{2}))?)?)?$/.exec(value || '');
        if (!m) return null;
        return new Date(+m[1], +(m[2] || 1) - 1, +(m[3] || 1), +(m[4] || 0), +(m[5] || 0), 0, 0);
    }
    function dayOf(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
    function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
    function key(d) {
        return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    }
    function daysUntil(from, to) {
        return Math.round((dayOf(to) - dayOf(from)) / 86400000);
    }
    function fold(s) {
        return (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    }
    function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
    function each(list, fn) { Array.prototype.forEach.call(list, fn); }

    // Sentence case dates out of Intl, in the page's language: "26 nov 2026", "26 Nov 2026".
    var fDay = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short' });
    var fDayY = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', year: 'numeric' });
    var fMon = new Intl.DateTimeFormat(lang, { month: 'short' });
    var fMonL = new Intl.DateTimeFormat(lang, { month: 'long' });
    var fWd = new Intl.DateTimeFormat(lang, { weekday: 'short' });
    var fWdN = new Intl.DateTimeFormat(lang, { weekday: 'narrow' });
    var fDayLong = new Intl.DateTimeFormat(lang, { weekday: 'long', day: 'numeric', month: 'long' });
    var DASH = ' – ';   // en dash, the mark for a range
    function clean(s) { return s.replace('.', ''); }
    function monthYear(d) { return cap(fMonL.format(d)) + ' ' + d.getFullYear(); }

    function whenText(ev) {
        var a = ev.start, z = ev.end;
        if (ev.precision === 'year') {
            return a.getFullYear() === z.getFullYear() ? String(a.getFullYear()) : a.getFullYear() + DASH + z.getFullYear();
        }
        if (ev.precision === 'month') {
            if (a.getFullYear() === z.getFullYear() && a.getMonth() === z.getMonth()) return monthYear(a);
            if (a.getFullYear() === z.getFullYear()) return cap(clean(fMon.format(a))) + DASH + clean(fMon.format(z)) + ' ' + z.getFullYear();
            return cap(clean(fMon.format(a))) + ' ' + a.getFullYear() + DASH + clean(fMon.format(z)) + ' ' + z.getFullYear();
        }
        if (key(ev.a) === key(ev.z)) return fDayY.format(ev.a);
        if (ev.a.getFullYear() === ev.z.getFullYear() && ev.a.getMonth() === ev.z.getMonth()) {
            return ev.a.getDate() + '–' + fDayY.format(ev.z);       // 13–15 nov 2026
        }
        if (ev.a.getFullYear() === ev.z.getFullYear()) return fDay.format(ev.a) + DASH + fDayY.format(ev.z);
        return fDayY.format(ev.a) + DASH + fDayY.format(ev.z);
    }
    function rangeShort(ev) {
        return ev.multi ? fDay.format(ev.a) + DASH + fDay.format(ev.z) : fDay.format(ev.a);
    }

    function icon(id, cls) {
        var s = document.createElementNS(SVG, 'svg');
        s.setAttribute('class', cls || 'ic');
        s.setAttribute('aria-hidden', 'true');
        s.setAttribute('focusable', 'false');
        var u = document.createElementNS(SVG, 'use');
        u.setAttribute('href', '#' + id);
        s.appendChild(u);
        return s;
    }
    function el(tag, cls, text) {
        var n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text != null) n.textContent = text;
        return n;
    }

    // ---- the events, read back out of the cards ---------------------------------------
    var archive = document.getElementById('evp-archive');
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
        var time = card.querySelector('.evp-time');
        var where = card.querySelector('.evp-where');
        var badge = card.querySelector('.evp-badge');
        var link = card.querySelector('.evp-link');
        var a = dayOf(s);
        var z = precision === 'day' ? dayOf(e) : a;
        if (z < a) z = a;
        return {
            card: card,
            index: index,
            id: card.getAttribute('data-id'),
            cat: card.getAttribute('data-cat'),
            catName: badge ? badge.textContent : '',
            kind: card.getAttribute('data-kind'),
            year: card.getAttribute('data-year'),
            start: s,
            end: e,
            last: last,
            a: a,
            z: z,
            multi: z > a,
            precision: precision,
            clock: time ? time.textContent : '',
            endClock: end.length === 16 ? end.slice(11) : '',
            place: where ? where.textContent : '',
            link: link ? link.getAttribute('href') : '',
            summary: (card.querySelector('.evp-summary') || {}).textContent || '',
            cancelled: !!card.getAttribute('data-cancelled'),
            tentative: !!card.getAttribute('data-tentative'),
            title: title ? title.textContent : '',
            haystack: fold(card.textContent),
            past: false,
            running: false
        };
    });
    var byId = {};
    events.forEach(function (ev) { byId[ev.id] = ev; });

    // ---- filters: the chips drive every view; search and year only the archive ---------
    var cats = {};          // category -> true while its chip is pressed; none pressed = all
    var query = '';
    var year = '';
    var shown = PAGE;

    function catOn(ev) {
        for (var c in cats) { if (cats[c]) return !!cats[ev.cat]; }
        return true;
    }
    function catCount() {
        var n = 0;
        for (var c in cats) { if (cats[c]) n++; }
        return n;
    }

    // ---- state of each event against today ----------------------------------------------------
    function stateText(ev, now) {
        if (ev.cancelled) return '';
        if (ev.running) return L.now;
        if (ev.tentative || ev.precision !== 'day') return L.tbc;
        var n = daysUntil(now, ev.start);
        return n <= 0 ? L.today : n === 1 ? L.tomorrow : L.days.replace('%d', n);
    }

    var today = new Date();
    var nextEv = null;
    function classify() {
        var now = new Date();
        nextEv = null;
        events.forEach(function (ev) {
            ev.past = now > ev.last;
            ev.running = !ev.past && !ev.cancelled && now >= ev.start && ev.precision !== 'year';
        });
        // "Próximo" goes to the first event that has not started yet: one that is on right
        // now says "Ahora", and wearing both was a contradiction (UX P2-7).
        events.filter(function (ev) { return !ev.past; })
            .sort(function (p, q) { return p.start - q.start; })
            .forEach(function (ev) {
                if (!nextEv && !ev.cancelled && !ev.running && ev.precision !== 'year') nextEv = ev;
            });
    }
    function upcoming() {
        return events.filter(function (ev) { return !ev.past && catOn(ev); })
            .sort(function (p, q) { return p.start - q.start || (p.title < q.title ? -1 : 1); });
    }

    // the label a screen reader hears for any control that opens an event
    function label(ev) {
        var bits = [ev.title];
        if (ev.cancelled) bits.unshift(L.cancelled);
        bits.push(ev.catName, whenText(ev) + (ev.clock ? ' ' + ev.clock : '') + (ev.tentative ? ' (' + L.approx + ')' : ''));
        return bits.join(', ');
    }
    function stateClasses(ev) {
        return ' evp-cat-' + ev.cat + (ev.cancelled ? ' is-cancelled' : '') + (ev.past ? ' is-past' : '') +
            (ev.tentative ? ' is-tentative' : '') + (ev === nextEv ? ' is-next' : '') + (ev.running ? ' is-now' : '');
    }
    // The event's picture, small: a real photo, poster or logo; a shared illustration is
    // replaced by its category's glyph on the category's tint, so ten different events do
    // not all show the same drawing side by side.
    // Where only a few events are side by side ("Lo próximo", a card in the grid) the
    // drawing is shown too: it is the repetition down a long list that it is spared.
    function thumb(ev, cls, drawing) {
        var box = el('span', (cls || 'evp-thumb') + ' is-' + ev.kind + ' evp-cat-' + ev.cat);
        box.setAttribute('aria-hidden', 'true');
        var src = ev.card.querySelector('.evp-img');
        if ((drawing || ev.kind !== 'illustration') && src) {
            var img = document.createElement('img');
            img.src = src.getAttribute('src');
            img.alt = '';
            img.width = +src.getAttribute('width');
            img.height = +src.getAttribute('height');
            img.loading = 'lazy';
            img.decoding = 'async';
            box.appendChild(img);
        } else {
            box.appendChild(icon('ic-cat-' + ev.cat, 'ic-cat'));
        }
        return box;
    }
    // the one pill that matters for an event that is not past
    function pill(ev) {
        if (ev.cancelled) return el('span', 'evp-pill is-cancelled', L.cancelled);
        if (ev.running) return el('span', 'evp-pill is-now', L.now);
        var st = stateText(ev, new Date());
        return st ? el('span', 'evp-pill' + (ev === nextEv ? ' is-next' : ''), st) : null;
    }
    function opens(b, ev) {
        b.type = 'button';
        b.setAttribute('aria-label', label(ev));
        b.addEventListener('click', function () { openDialog(ev, b); });
        return b;
    }

    // An event as a row: picture, then category, title, and when and where. Used by "Lo
    // próximo", the phone's month list and the agenda, so an event looks the same in all
    // three.
    function row(ev, opts) {
        opts = opts || {};
        var b = opens(el('button', 'evp-row' + stateClasses(ev) + (opts.cls ? ' ' + opts.cls : '')), ev);
        if (opts.thumb !== false) b.appendChild(thumb(ev, null, opts.drawing));
        var body = el('span', 'evp-row-body');
        var top = el('span', 'evp-row-top');
        top.appendChild(icon('ic-cat-' + ev.cat, 'ic-cat'));
        top.appendChild(el('span', 'evp-row-cat', ev.catName));
        if (!ev.past) { var p = pill(ev); if (p) top.appendChild(p); }
        body.appendChild(top);
        body.appendChild(el('span', 'evp-row-title', ev.title));
        var sub = [opts.when === false ? (ev.multi ? rangeShort(ev) : ev.clock) : whenText(ev) + (ev.clock ? ' · ' + ev.clock : '')].filter(Boolean);
        if (ev.place) sub.push(ev.place);
        if (sub.length) body.appendChild(el('span', 'evp-row-sub', sub.join(' · ')));
        b.appendChild(body);
        return b;
    }

    // ---- "Lo próximo": the panel's header --------------------------------------------------
    var nextList = document.getElementById('evp-next');
    function renderNext() {
        nextList.textContent = '';
        var list = upcoming().filter(function (ev) { return !ev.cancelled && ev.precision !== 'year'; }).slice(0, NEXT_N);
        list.forEach(function (ev) {
            var li = el('li');
            li.appendChild(row(ev, { cls: 'evp-nx', drawing: true }));
            nextList.appendChild(li);
        });
        root.querySelector('.evp-next-empty').hidden = list.length > 0;
        nextList.hidden = list.length === 0;
    }

    // ---- the archive ---------------------------------------------------------------------------
    var countEl = document.getElementById('evp-count');
    var moreBtn = root.querySelector('.evp-more');
    var clearBtn = root.querySelector('.evp-clear');

    function renderLists() {
        var matches = 0, shownNow = 0;
        each(archive.querySelectorAll('.evp-year-h'), function (h) { h.parentNode.removeChild(h); });
        var lastYear = null;
        events.forEach(function (ev) {
            var ok = ev.past && catOn(ev);
            if (ok && year && ev.year !== year) ok = false;
            if (ok && query && ev.haystack.indexOf(query) === -1) ok = false;
            if (ok) {
                matches++;
                if (shownNow < shown) {
                    shownNow++;
                    ev.card.hidden = false;
                    // A heading for each year, so a long scroll always says where it is.
                    if (ev.year !== lastYear) {
                        lastYear = ev.year;
                        var li = el('li', 'evp-year-h');
                        li.setAttribute('role', 'presentation');
                        li.appendChild(el('h3', null, ev.year));
                        archive.insertBefore(li, ev.card);
                    }
                } else ev.card.hidden = true;
            } else {
                ev.card.hidden = true;
            }
        });
        document.getElementById('evp-archive-empty').hidden = matches > 0;
        countEl.textContent = matches > shownNow
            ? L.showing.replace('%d', shownNow).replace('%d', matches)
            : matches === 1 ? L.countOne : L.countMany.replace('%d', matches);
        moreBtn.hidden = matches <= shownNow;
        var n = catCount() + (query ? 1 : 0) + (year ? 1 : 0);
        clearBtn.hidden = n === 0;
        clearBtn.textContent = L.clearN.replace('%d', n);
        root.querySelector('.evp-all').setAttribute('aria-pressed', catCount() ? 'false' : 'true');
    }

    // ---- the agenda: everything from today on, by month --------------------------------------
    var sched = root.querySelector('.evp-sched');
    function renderSched() {
        sched.textContent = '';
        var list = upcoming();
        var group = null, n = 0;
        list.forEach(function (ev) {
            var g = ev.running ? 'now' : ev.precision === 'year' ? String(ev.start.getFullYear()) : key(ev.start).slice(0, 7);
            if (g !== group) {
                group = g;
                var h = el('li', 'evp-sched-h');
                h.setAttribute('role', 'presentation');
                h.appendChild(el('h3', null, g === 'now' ? L.now : g.length === 4 ? g : monthYear(ev.start)));
                sched.appendChild(h);
            }
            var li = el('li', 'evp-sched-row');
            li.appendChild(dateBox(ev));
            li.appendChild(row(ev));
            sched.appendChild(li);
            n++;
        });
        document.getElementById('evp-agenda-empty').hidden = n > 0;
    }
    // the date block at the left of a row: day number and weekday, or the month
    function dateBox(ev, date) {
        var box = el('span', 'evp-adate');
        box.setAttribute('aria-hidden', 'true');
        var d = date || ev.a;
        if (!date && ev.precision !== 'day') {
            box.className += ' is-cont';
            box.appendChild(el('span', null, ev.precision === 'month' ? clean(fMon.format(ev.start)) : String(ev.start.getFullYear())));
        } else {
            box.appendChild(el('b', null, String(d.getDate())));
            box.appendChild(el('span', null, clean(fWd.format(d))));
        }
        return box;
    }

    // ---- the month ---------------------------------------------------------------------------
    var cal = root.querySelector('.evp-cal');
    var grid = cal.querySelector('.evp-grid-days');
    var mini = cal.querySelector('.evp-mini-grid');
    var agenda = cal.querySelector('.evp-agenda');
    var monthView = new Date(today.getFullYear(), today.getMonth(), 1);
    var selDay = null;      // the phone list narrowed to one day (a key), or null for the month
    var expanded = {};      // week start key -> every lane shown
    var segId = 0;

    function weekdays() {
        var box = cal.querySelector('.evp-weekdays');
        var small = cal.querySelector('.evp-mini-wd');
        box.textContent = '';
        small.textContent = '';
        for (var i = 0; i < 7; i++) {
            var d = new Date(2024, 0, 1 + i);   // 2024-01-01 is a Monday
            box.appendChild(el('span', null, cap(clean(fWd.format(d)))));
            small.appendChild(el('span', null, fWdN.format(d).toUpperCase()));
        }
    }

    // a calendar chip in the wide grid. An upcoming one-day event is a small card with its
    // picture; everything else is a slim chip, and a multi-day event a bar.
    function chip(ev, withTime) {
        var rich = !ev.past && !ev.cancelled && !ev.multi && ev.precision === 'day';
        var b = opens(el('button', 'evp-chip' + stateClasses(ev) + (rich ? ' is-rich' : '')), ev);
        if (rich) b.appendChild(thumb(ev, 'evp-chip-media', true));
        var top = rich ? el('span', 'evp-chip-top') : b;
        top.appendChild(icon('ic-cat-' + ev.cat, 'ic-cat'));
        if (withTime && ev.clock) {
            top.appendChild(el('time', null, ev.clock));
            b.className += ' has-time';
        }
        if (rich) {
            var p = pill(ev);
            if (p && !ev.running) top.appendChild(p);
            b.appendChild(top);
        }
        b.appendChild(el('span', 'evp-t', (ev.cancelled ? L.cancelled + ' · ' : '') + ev.title));
        return b;
    }

    // events with only a month: they have no cell to sit in, so they get their own strip
    function monthOnly(y, m) {
        var idx = y * 12 + m;
        return events.filter(function (ev) {
            if (ev.precision !== 'month' || !catOn(ev)) return false;
            var a = ev.start.getFullYear() * 12 + ev.start.getMonth();
            var z = ev.end.getFullYear() * 12 + ev.end.getMonth();
            return idx >= a && idx <= z;
        });
    }
    function dayEvents(from, to) {
        return events.filter(function (ev) {
            return ev.precision === 'day' && catOn(ev) && ev.z >= from && ev.a <= to;
        });
    }

    // One week of the wide grid: the seven cells and a lane for every bar.
    function renderWeek(ws, m, todayKey) {
        var we = addDays(ws, 6);
        var wk = key(ws);
        var week = el('div', 'evp-week');
        week.setAttribute('role', 'row');
        var segs = dayEvents(ws, we).map(function (ev) {
            var a = ev.a < ws ? ws : ev.a;
            var z = ev.z > we ? we : ev.z;
            return { ev: ev, col: daysUntil(ws, a), n: daysUntil(a, z) + 1, a: a, z: z };
        });
        // longest first, so a programme keeps the top lane all week; then by start
        segs.sort(function (p, q) { return q.n - p.n || p.ev.start - q.ev.start || (p.ev.title < q.ev.title ? -1 : 1); });
        var lanes = [];
        segs.forEach(function (s) {
            for (var l = 0; ; l++) {
                lanes[l] = lanes[l] || [false, false, false, false, false, false, false];
                var free = true;
                for (var c = s.col; c < s.col + s.n; c++) { if (lanes[l][c]) { free = false; break; } }
                if (free) {
                    for (c = s.col; c < s.col + s.n; c++) lanes[l][c] = true;
                    s.lane = l;
                    return;
                }
            }
        });
        var open = !!expanded[wk];
        var shownLanes = open || lanes.length <= MAX_LANES ? lanes.length : MAX_LANES;
        var hidden = [0, 0, 0, 0, 0, 0, 0];
        var perDay = [[], [], [], [], [], [], []];

        var cells = [];
        for (var i = 0; i < 7; i++) {
            var d = addDays(ws, i);
            var cell = el('div', 'evp-day' + (d.getMonth() === m ? '' : ' is-out') + (key(d) === todayKey ? ' is-today' : '') +
                (i >= 5 ? ' is-weekend' : '') + (key(d) < todayKey ? ' is-before' : ''));
            cell.setAttribute('role', 'gridcell');
            cell.setAttribute('tabindex', '-1');
            cell.style.gridColumn = String(i + 1);
            cell.appendChild(el('span', 'evp-num', String(d.getDate())));
            cell._date = d;
            cell._events = perDay[i];
            cell._owns = [];
            cells.push(cell);
            week.appendChild(cell);
        }
        segs.forEach(function (s) {
            for (var c = s.col; c < s.col + s.n; c++) {
                if (s.lane >= shownLanes) hidden[c]++;
            }
            if (s.lane >= shownLanes) return;
            var first = key(s.a) === key(s.ev.a);
            var b = chip(s.ev, first);
            b.id = 'evp-s' + (++segId);
            b.setAttribute('tabindex', '-1');
            if (s.ev.multi) b.className += ' is-multi';
            if (s.ev.a < ws) b.className += ' is-cont-l';
            if (s.ev.z > we) b.className += ' is-cont-r';
            if (s.a.getMonth() !== m && s.z.getMonth() !== m) b.className += ' is-out';
            b.style.gridColumn = (s.col + 1) + ' / span ' + s.n;
            b.style.gridRow = String(s.lane + 2);
            b._lane = s.lane;
            week.appendChild(b);
            cells[s.col]._owns.push(b.id);
            for (var c2 = s.col; c2 < s.col + s.n; c2++) perDay[c2].push(b);
        });
        var rows = shownLanes;
        if (!open && lanes.length > MAX_LANES) {
            rows++;
            hidden.forEach(function (k, c) {
                if (!k) return;
                var more = el('button', 'evp-more-day', L.moreInDay.replace('%d', k));
                more.type = 'button';
                more.id = 'evp-s' + (++segId);
                more.setAttribute('tabindex', '-1');
                more.style.gridColumn = String(c + 1);
                more.style.gridRow = String(shownLanes + 2);
                more.addEventListener('click', function () {
                    expanded[wk] = true;
                    renderCalendar();
                    var again = grid.querySelector('[data-week="' + wk + '"] .evp-chip');
                    if (again) again.focus();
                });
                week.appendChild(more);
                cells[c]._owns.push(more.id);
                perDay[c].push(more);
            });
        }
        cells.forEach(function (cell, c) {
            var n = segs.filter(function (s) { return c >= s.col && c < s.col + s.n; }).length;
            cell.setAttribute('aria-label', dayLabel(cell._date, n));
            if (cell._owns.length) cell.setAttribute('aria-owns', cell._owns.join(' '));
            perDay[c].sort(function (p, q) { return (p._lane || 0) - (q._lane || 0); });
        });
        week.setAttribute('data-week', wk);
        week.style.setProperty('--lanes', String(Math.max(1, rows)));
        return week;
    }
    function dayLabel(d, n) {
        return cap(fDayLong.format(d)) + ', ' + (n === 0 ? L.dayNone : n === 1 ? L.countOne : L.countMany.replace('%d', n));
    }

    // The narrow month: a mini calendar, a dot per event (up to three, in their category's
    // mark), today ringed and the chosen day filled.
    function renderMini(y, m, gridStart, nWeeks, todayKey) {
        mini.textContent = '';
        var list = dayEvents(gridStart, addDays(gridStart, nWeeks * 7 - 1));
        for (var w = 0; w < nWeeks; w++) {
            var r = el('div', 'evp-mini-row');
            r.setAttribute('role', 'row');
            for (var i = 0; i < 7; i++) {
                var d = addDays(gridStart, w * 7 + i);
                var k = key(d);
                var on = list.filter(function (ev) { return ev.a <= d && ev.z >= d; });
                // A programme of weeks is a line under its days, not a dot on each of
                // them: a dot is "something happens on this day".
                var long = on.filter(function (ev) { return daysUntil(ev.a, ev.z) >= 6; })[0];
                on = on.filter(function (ev) { return daysUntil(ev.a, ev.z) < 6; });
                var c = el('div', 'evp-mday' + (d.getMonth() === m ? '' : ' is-out') + (k === todayKey ? ' is-today' : '') +
                    (k === selDay ? ' is-sel' : '') + (on.length ? ' has-ev' : '') + (k < todayKey ? ' is-before' : '') +
                    (long ? ' has-long evp-cat-' + long.cat + (long.past ? ' is-long-past' : '') +
                        (key(d) === key(long.a) || i === 0 ? ' is-long-a' : '') + (key(d) === key(long.z) || i === 6 ? ' is-long-z' : '') : ''));
                c.setAttribute('role', 'gridcell');
                c.setAttribute('tabindex', '-1');
                c.setAttribute('aria-selected', k === selDay ? 'true' : 'false');
                c.setAttribute('aria-label', dayLabel(d, on.length + (long ? 1 : 0)));
                c.appendChild(el('span', 'evp-mnum', String(d.getDate())));
                var dots = el('span', 'evp-dots');
                on.slice(0, 3).forEach(function (ev) {
                    dots.appendChild(el('span', 'evp-dot evp-cat-' + ev.cat + (ev.past ? ' is-past' : '') + (ev.cancelled ? ' is-cancelled' : '')));
                });
                c.appendChild(dots);
                c._key = k;
                c._date = d;
                c._n = on.length + (long ? 1 : 0);
                c.addEventListener('click', pickDay);
                r.appendChild(c);
            }
            mini.appendChild(r);
        }
    }
    function pickDay(e) {
        var c = e.currentTarget;
        if (c.classList.contains('is-out')) {      // a day of the next or last month: go there
            monthView = new Date(c._date.getFullYear(), c._date.getMonth(), 1);
        }
        selDay = selDay === c._key ? null : c._key;
        renderCalendar();
        var again = mini.querySelector('.evp-mday[data-k="' + c._key + '"]') || mini.querySelector('.evp-mday.is-sel');
        if (again) { roving(mini, again); again.focus(); }
    }

    // The month as a list (the narrow screens): one row per event start, "Continúa" for
    // what began in an earlier month, and a "Hoy" line where today falls.
    function renderAgenda(y, m, from, to) {
        agenda.textContent = '';
        var head = cal.querySelector('.evp-daylist-h');
        if (selDay) {
            var d0 = at(selDay);
            from = d0;
            to = d0;
            head.hidden = false;
            head.querySelector('.evp-daylist-day').textContent = cap(fDayLong.format(d0));
        } else {
            head.hidden = true;
        }
        var list = dayEvents(from, to);
        var rows = {};
        var cont = [];
        list.forEach(function (ev) {
            if (ev.a < from) cont.push(ev);
            else (rows[key(ev.a)] = rows[key(ev.a)] || []).push(ev);
        });
        var todayKey = key(today);
        var thisMonth = !selDay && today.getFullYear() === y && today.getMonth() === m;
        var divider = thisMonth ? el('li', 'evp-now', L.today + ', ' + fDay.format(today)) : null;
        var any = false;
        function line(date, evs, labelText) {
            any = true;
            evs.sort(function (p, q) { return p.start - q.start; });
            var li = el('li', 'evp-arow');
            if (evs.every(function (ev) { return ev.past; })) li.className += ' is-past';
            if (date && key(date) === todayKey) li.className += ' is-today';
            var box = el('span', 'evp-adate');
            box.setAttribute('aria-hidden', 'true');
            if (date) {
                box.appendChild(el('b', null, String(date.getDate())));
                box.appendChild(el('span', null, clean(fWd.format(date))));
            } else {
                box.className += ' is-cont';
                box.appendChild(el('span', null, labelText));
            }
            var chips = el('div', 'evp-achips');
            evs.forEach(function (ev) { chips.appendChild(row(ev, { when: false, thumb: !ev.past })); });
            li.appendChild(box);
            li.appendChild(chips);
            return li;
        }
        if (cont.length) agenda.appendChild(line(null, cont, L.continues));
        Object.keys(rows).sort().forEach(function (k) {
            if (divider && k >= todayKey && !divider.parentNode) agenda.appendChild(divider);
            agenda.appendChild(line(at(k), rows[k]));
        });
        if (divider && !divider.parentNode) agenda.appendChild(divider);
        if (selDay && !any) agenda.appendChild(el('li', 'evp-arow-none', L.dayNone));
        return any;
    }

    function renderCalendar() {
        var y = monthView.getFullYear(), m = monthView.getMonth();
        if (selDay && selDay.slice(0, 7) !== key(monthView).slice(0, 7)) selDay = null;
        var title = document.getElementById('evp-month');
        title.textContent = cap(fMonL.format(monthView)) + ' ';
        title.appendChild(el('span', 'evp-year', String(y)));
        var isNow = today.getFullYear() === y && today.getMonth() === m;
        root.querySelector('.evp-today').setAttribute('aria-disabled', isNow ? 'true' : 'false');

        var lead = (new Date(y, m, 1).getDay() + 6) % 7;                // Monday first
        var gridStart = new Date(y, m, 1 - lead);
        var nWeeks = Math.ceil((lead + new Date(y, m + 1, 0).getDate()) / 7);
        var focusWas = grid.contains(document.activeElement);
        var miniFocus = mini.contains(document.activeElement);
        grid.textContent = '';
        var todayKey = key(today);
        for (var w = 0; w < nWeeks; w++) grid.appendChild(renderWeek(addDays(gridStart, w * 7), m, todayKey));
        renderMini(y, m, gridStart, nWeeks, todayKey);
        each(mini.querySelectorAll('.evp-mday'), function (c) { c.setAttribute('data-k', c._key); });

        // one tab stop for each grid: the chosen day, else today when it is on screen, else the 1st
        [grid, mini].forEach(function (g) {
            var cellsAll = g.querySelectorAll('[role=gridcell]');
            var start = g.querySelector('.is-sel') || g.querySelector('.is-today:not(.is-out)') ||
                Array.prototype.filter.call(cellsAll, function (c) { return !c.classList.contains('is-out'); })[0];
            if (start) start.setAttribute('tabindex', '0');
        });
        if (focusWas) { var f = grid.querySelector('[role=gridcell][tabindex="0"]'); if (f) f.focus(); }
        if (miniFocus) { var f2 = mini.querySelector('[role=gridcell][tabindex="0"]'); if (f2) f2.focus(); }

        renderAgenda(y, m, new Date(y, m, 1), new Date(y, m + 1, 0));
        var anyInMonth = dayEvents(new Date(y, m, 1), new Date(y, m + 1, 0)).length > 0;

        var tbc = cal.querySelector('.evp-tbc');
        tbc.textContent = '';
        var loose = monthOnly(y, m);
        if (loose.length) {
            anyInMonth = true;
            tbc.appendChild(el('h3', null, L.monthTbc));
            loose.forEach(function (ev) { tbc.appendChild(chip(ev, false)); });
        }

        var empty = cal.querySelector('.evp-empty-month');
        empty.hidden = anyInMonth;
        empty.textContent = '';
        cal.classList.toggle('is-empty', !anyInMonth);
        if (!anyInMonth) {
            empty.appendChild(el('span', null, L.monthEmpty));
            var target = upcoming().filter(function (ev) { return ev.precision !== 'year'; })[0];
            if (target) {
                var go = el('button', 'btn btn-ghost', L.gotoNext);
                go.type = 'button';
                go.addEventListener('click', function () {
                    monthView = new Date(target.start.getFullYear(), target.start.getMonth(), 1);
                    renderCalendar();
                });
                empty.appendChild(go);
            }
        }
    }

    function stepMonth(n) {
        monthView = new Date(monthView.getFullYear(), monthView.getMonth() + n, 1);
        selDay = null;
        renderCalendar();
    }

    // Keyboard, for both grids: arrows move day by day (up and down by week), Home and End
    // to the ends of the week. One Tab stop per grid (UX P2-6). In the wide grid Enter goes
    // into the day's events, arrows walk them and Escape comes back out; in the mini month
    // Enter picks the day.
    function roving(g, cell) {
        each(g.querySelectorAll('[role=gridcell]'), function (c) { c.setAttribute('tabindex', '-1'); });
        cell.setAttribute('tabindex', '0');
    }
    function gridKeys(g, enter) {
        g.addEventListener('keydown', function (e) {
            var t = e.target;
            var cells = Array.prototype.slice.call(g.querySelectorAll('[role=gridcell]'));
            function go(cell) {
                if (!cell) return;
                roving(g, cell);
                cell.focus();
                e.preventDefault();
            }
            if (t.getAttribute('role') === 'gridcell') {
                var i = cells.indexOf(t);
                var move = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 7, ArrowUp: -7 }[e.key];
                if (move) return go(cells[i + move]);
                if (e.key === 'Home') return go(cells[i - (i % 7)]);
                if (e.key === 'End') return go(cells[i - (i % 7) + 6]);
                if (e.key === 'Enter' || e.key === ' ') { enter(t, e); }
                return;
            }
            var from = g._from;
            if (!from || !from._events) return;
            var list = from._events, j = list.indexOf(t);
            if (e.key === 'Escape') { go(from); return; }
            if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { if (list[j + 1]) { list[j + 1].focus(); e.preventDefault(); } }
            if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { if (list[j - 1]) { list[j - 1].focus(); e.preventDefault(); } else go(from); }
        });
    }
    gridKeys(grid, function (t, e) {
        if (!t._events.length) return;
        grid._from = t;
        t._events[0].focus();
        e.preventDefault();
    });
    gridKeys(mini, function (t, e) {
        e.preventDefault();
        t.click();
    });

    // Swipe left and right on a touch screen changes the month (UX P2-4).
    (function () {
        var x0 = null, y0 = null;
        cal.addEventListener('pointerdown', function (e) { if (e.pointerType === 'touch') { x0 = e.clientX; y0 = e.clientY; } });
        cal.addEventListener('pointercancel', function () { x0 = null; });
        cal.addEventListener('pointerup', function (e) {
            if (x0 === null) return;
            var dx = e.clientX - x0, dy = e.clientY - y0;
            x0 = null;
            if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) stepMonth(dx < 0 ? 1 : -1);
        });
    })();

    // ---- the detail dialog ---------------------------------------------------------------------
    var dialog = document.getElementById('evp-dialog');
    var lastOpener = null;
    var icsUrl = null;

    function icsText(ev) {
        function pad(n) { return ('0' + n).slice(-2); }
        function d8(d) { return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()); }
        function esc(s) { return String(s).replace(/\\/g, '\\\\').replace(/[,;]/g, '\\$&').replace(/\n/g, '\\n'); }
        var now = new Date();
        var stamp = now.getUTCFullYear() + pad(now.getUTCMonth() + 1) + pad(now.getUTCDate()) + 'T' +
            pad(now.getUTCHours()) + pad(now.getUTCMinutes()) + '00Z';
        var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MultitecUA//eventos//' + lang.slice(0, 2).toUpperCase(),
            'CALSCALE:GREGORIAN', 'BEGIN:VEVENT', 'UID:' + ev.id + '@multitecua.com', 'DTSTAMP:' + stamp];
        if (ev.clock) {
            lines.push('DTSTART;TZID=Europe/Madrid:' + d8(ev.start) + 'T' + ev.clock.replace(':', '') + '00');
            if (ev.endClock) lines.push('DTEND;TZID=Europe/Madrid:' + d8(ev.end) + 'T' + ev.endClock.replace(':', '') + '00');
        } else {
            lines.push('DTSTART;VALUE=DATE:' + d8(ev.a));
            lines.push('DTEND;VALUE=DATE:' + d8(addDays(ev.z, 1)));
        }
        lines.push('SUMMARY:' + esc(ev.title));
        if (ev.place) lines.push('LOCATION:' + esc(ev.place));
        lines.push('DESCRIPTION:' + esc(ev.summary + (ev.link ? '\n' + ev.link : '')));
        lines.push('URL:' + location.origin + location.pathname + '#' + ev.id);
        lines.push('END:VEVENT', 'END:VCALENDAR');
        return lines.join('\r\n') + '\r\n';
    }

    function openDialog(ev, opener) {
        lastOpener = opener || null;
        var card = ev.card;
        var img = card.querySelector('.evp-img').cloneNode(false);
        img.removeAttribute('loading');
        var media = dialog.querySelector('.evp-dialog-media');
        media.textContent = '';
        media.appendChild(img);
        media.className = 'evp-dialog-media is-' + ev.kind + ' evp-cat-' + ev.cat;

        var meta = dialog.querySelector('.evp-meta');
        meta.textContent = '';
        meta.appendChild(card.querySelector('.evp-badge').cloneNode(true));
        if (ev.cancelled) meta.appendChild(el('span', 'evp-pill is-cancelled', L.cancelled));
        else if (!ev.past) {
            if (ev.running) meta.appendChild(el('span', 'evp-pill is-now', L.now));
            else if (ev === nextEv) meta.appendChild(el('span', 'evp-pill is-next', L.next));
            var st = ev.running ? '' : stateText(ev, new Date());
            if (st) meta.appendChild(el('span', 'evp-pill', st));
        }
        meta.appendChild(card.querySelector('.evp-role').cloneNode(true));

        dialog.querySelector('.evp-dialog-title').textContent = ev.title;
        dialog.querySelector('.evp-f-when').textContent = whenText(ev) + (ev.clock ? ' · ' + ev.clock : '') +
            (ev.tentative ? ' (' + L.approx + ')' : '');
        dialog.querySelector('.evp-f-where').textContent = ev.place;
        dialog.querySelector('.evp-dialog-summary').textContent = ev.summary;

        var primary = dialog.querySelector('.evp-dialog-primary');
        primary.textContent = '';
        var link = card.querySelector('.evp-link');
        if (link) {
            var a = link.cloneNode(true);
            a.className = 'btn';
            primary.appendChild(a);
        }
        var ics = dialog.querySelector('.evp-ics');
        if (icsUrl) { URL.revokeObjectURL(icsUrl); icsUrl = null; }
        if (ev.precision === 'day' && !ev.cancelled && !ev.past && window.Blob && window.URL) {
            icsUrl = URL.createObjectURL(new Blob([icsText(ev)], { type: 'text/calendar' }));
            ics.href = icsUrl;
            ics.setAttribute('download', ev.id + '.ics');
            ics.hidden = false;
        } else {
            ics.removeAttribute('href');
            ics.hidden = true;
        }
        var copy = dialog.querySelector('.evp-copy');
        copy.hidden = !(navigator.clipboard && window.isSecureContext);
        copy._ev = ev;
        copy.querySelector('span').textContent = copy._label;

        if (typeof dialog.showModal === 'function') {
            if (!dialog.open) dialog.showModal();
        } else {
            dialog.setAttribute('open', '');
        }
        dialog.querySelector('.evp-dialog-inner').scrollTop = 0;
        // the title, not the close button, takes focus: a reader hears what opened
        dialog.querySelector('.evp-dialog-title').focus();
        if (window.history && history.replaceState) {
            history.replaceState(null, '', '#' + ev.id);
        }
    }

    function closeDialog() {
        if (typeof dialog.close === 'function') dialog.close(); else dialog.removeAttribute('open');
    }
    var copyBtn = dialog.querySelector('.evp-copy');
    copyBtn._label = copyBtn.querySelector('span').textContent;
    copyBtn.addEventListener('click', function () {
        var ev = copyBtn._ev;
        if (!ev) return;
        navigator.clipboard.writeText(location.origin + location.pathname + '#' + ev.id).then(function () {
            copyBtn.querySelector('span').textContent = L.copied;
            setTimeout(function () { copyBtn.querySelector('span').textContent = copyBtn._label; }, 2000);
        }, function () {});
    });
    dialog.querySelector('.evp-dialog-title').setAttribute('tabindex', '-1');
    dialog.addEventListener('close', function () {
        if (window.history && history.replaceState && location.hash.length > 1 && byId[location.hash.slice(1)]) {
            history.replaceState(null, '', location.pathname + location.search + (view === 'month' ? '' : '#' + PANE[view]));
        }
        if (lastOpener && document.body.contains(lastOpener)) lastOpener.focus();
    });
    dialog.querySelector('.evp-dialog-close').addEventListener('click', closeDialog);
    // a click on the backdrop lands on the <dialog> itself, never on its inner box
    dialog.addEventListener('click', function (e) { if (e.target === dialog) closeDialog(); });

    // ---- views: the month, the agenda, the archive ----------------------------------------------
    var PANE = { month: 'calendario', agenda: 'agenda', archive: 'archivo' };
    var view = 'month';
    var archTitle = document.getElementById('evp-arch-h');
    var bar = root.querySelector('.evp-bar');
    // The archive's heading is the panel's title while the archive is shown: it moves up
    // into the bar, where the month's name is in the month view.
    bar.insertBefore(archTitle, root.querySelector('.evp-views'));
    archTitle.className = 'evp-viewtitle';
    // without the script it heads every event; with it, only the past ones are in there
    archTitle.textContent = root.getAttribute('data-archive-title');
    function setView(v, fromUser) {
        view = v;
        Object.keys(PANE).forEach(function (k) { document.getElementById(PANE[k]).hidden = k !== v; });
        each(root.querySelectorAll('.evp-view'), function (b) {
            b.setAttribute('aria-pressed', b.getAttribute('data-view') === v ? 'true' : 'false');
        });
        root.querySelector('.evp-monthnav').hidden = v !== 'month';
        document.getElementById('evp-agenda-h').hidden = v !== 'agenda';
        archTitle.hidden = v !== 'archive';
        root.setAttribute('data-view', v);
        if (fromUser && window.history && history.replaceState) {
            history.replaceState(null, '', location.pathname + location.search + (v === 'month' ? '' : '#' + PANE[v]));
        }
    }
    each(root.querySelectorAll('.evp-view'), function (b) {
        b.addEventListener('click', function () { setView(b.getAttribute('data-view'), true); });
    });

    // ---- wiring ----------------------------------------------------------------------------------
    // Cards: in the archive a card is a row (the date stamp, the title, category and place);
    // the title becomes a button and the whole row opens the dialog. Without this script
    // the card is simply complete (full summary, its own link, the date as written).
    events.forEach(function (ev) {
        ev.card.classList.add('is-js');
        var h = ev.card.querySelector('.evp-title');
        var b = el('button', null, ev.title);
        b.type = 'button';
        h.textContent = '';
        h.appendChild(b);
        ev.titleBtn = b;
        var t = ev.card.querySelector('.evp-when time');
        if (t) t.textContent = whenText(ev);
        var stamp = el('div', 'evp-stamp');
        stamp.setAttribute('aria-hidden', 'true');
        if (ev.precision === 'day') {
            stamp.appendChild(el('b', null, String(ev.a.getDate())));
            stamp.appendChild(el('span', null, clean(fMon.format(ev.a))));
        } else if (ev.precision === 'month') {
            stamp.appendChild(el('b', null, clean(fMon.format(ev.start))));
            stamp.appendChild(el('span', null, String(ev.start.getFullYear())));
        } else {
            stamp.appendChild(el('b', 'is-year', String(ev.start.getFullYear())));
        }
        var media = ev.card.querySelector('.evp-media');
        media.parentNode.insertBefore(stamp, media.nextSibling);
        ev.card.querySelector('.evp-inner').addEventListener('click', function (e) {
            if (e.target.closest('a')) return;
            openDialog(ev, b);
        });
    });
    archive.classList.add('is-list');

    classify();

    // controls that need scripting are in the markup as `hidden` and revealed here
    root.querySelector('.evp-head').hidden = false;
    root.querySelector('.evp-tools').hidden = false;
    document.documentElement.classList.add('evp-js');
    cal.setAttribute('aria-label', cal.getAttribute('data-label'));

    var counts = {};
    events.forEach(function (ev) { counts[ev.cat] = (counts[ev.cat] || 0) + 1; });
    function refilter() {
        shown = PAGE;
        renderNext();
        renderLists();
        renderSched();
        renderCalendar();
    }
    each(root.querySelectorAll('.evp-chipfilter'), function (btn) {
        btn.hidden = false;
        var c = btn.getAttribute('data-cat');
        if (!c) {     // "Todas"
            btn.addEventListener('click', function () {
                cats = {};
                each(root.querySelectorAll('.evp-chipfilter[data-cat]'), function (o) { o.setAttribute('aria-pressed', 'false'); });
                refilter();
            });
            return;
        }
        btn.querySelector('.evp-n').textContent = counts[c] || 0;
        btn.addEventListener('click', function () {
            cats[c] = !cats[c];
            btn.setAttribute('aria-pressed', cats[c] ? 'true' : 'false');
            refilter();
        });
    });

    var search = document.getElementById('evp-search');
    var searchClear = root.querySelector('.evp-search-clear');
    var select = document.getElementById('evp-year');
    search.addEventListener('input', function () {
        query = fold(search.value.trim());
        searchClear.hidden = !search.value;
        shown = PAGE;
        renderLists();
    });
    searchClear.addEventListener('click', function () {
        search.value = ''; query = ''; searchClear.hidden = true; shown = PAGE; renderLists(); search.focus();
    });
    select.addEventListener('change', function () { year = select.value; shown = PAGE; renderLists(); });
    clearBtn.addEventListener('click', function () {
        search.value = ''; query = ''; searchClear.hidden = true; select.value = ''; year = ''; cats = {};
        each(root.querySelectorAll('.evp-chipfilter[data-cat]'), function (btn) { btn.setAttribute('aria-pressed', 'false'); });
        refilter();
    });
    moreBtn.addEventListener('click', function () {
        var before = shown;
        shown += PAGE;
        renderLists();
        // keep the reader's place: focus goes to the first row that just appeared
        var fresh = events.filter(function (ev) { return ev.past && !ev.card.hidden; })[before];
        if (fresh) fresh.titleBtn.focus();
    });

    root.querySelector('.evp-prev').addEventListener('click', function () { stepMonth(-1); });
    root.querySelector('.evp-next-m').addEventListener('click', function () { stepMonth(1); });
    root.querySelector('.evp-today').addEventListener('click', function () {
        today = new Date();
        monthView = new Date(today.getFullYear(), today.getMonth(), 1);
        selDay = null;
        renderCalendar();
    });
    cal.querySelector('.evp-wholemonth').addEventListener('click', function () {
        selDay = null;
        renderCalendar();
    });

    weekdays();
    // Open on the month that matters: this one when something is on in it, otherwise the
    // month of the next event, otherwise this one anyway.
    function hasMonth(v) {
        var y = v.getFullYear(), m = v.getMonth();
        return dayEvents(new Date(y, m, 1), new Date(y, m + 1, 0)).length > 0 || monthOnly(y, m).length > 0;
    }
    if (nextEv && !hasMonth(monthView)) {
        monthView = new Date(nextEv.start.getFullYear(), nextEv.start.getMonth(), 1);
    }
    refilter();
    setView('month');

    // A shared link opens what it names: /eventos#gamejam-2026 that event (in its month),
    // /eventos#agenda and /eventos#archivo those views (the skip link is the second).
    function fromHash() {
        var id = decodeURIComponent((location.hash || '').slice(1));
        var hit = byId[id];
        if (!hit) {
            var v = { calendario: 'month', agenda: 'agenda', archivo: 'archive' }[id];
            if (v) setView(v);
            return;
        }
        if (hit.precision !== 'year') {
            monthView = new Date(hit.start.getFullYear(), hit.start.getMonth(), 1);
            renderCalendar();
        }
        openDialog(hit, null);
    }
    fromHash();
    window.addEventListener('hashchange', fromHash);
})();
