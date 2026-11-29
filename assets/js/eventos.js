/* eventos.js: /eventos and /en/eventos. Vanilla, no dependencies.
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
 * Layout is eventos.css. The script only places a calendar bar on its week's grid
 * (column, span, lane: that IS the data) and publishes the toolbar's measured height as
 * --toolbar-h, so anchors and the archive's year headings land under it.
 *
 * The month grid (audit 2026-11-29, P1-1 in both reports): every week is its own CSS
 * grid of seven columns. The day cells are the background layer, spanning every row; an
 * event is ONE button per week it touches, spanning its days, in the lowest lane that is
 * free. Three lanes are drawn; what does not fit becomes "+N más" in its day, and that
 * opens the week. A five-week programme is therefore one labelled bar per week, not a chip
 * on every Monday and a band on every other day, and a three-day hackathon is one bar.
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

    var PAGE_GRID = 24;     // archive cards per "show more" as image cards
    var PAGE_LIST = 30;     // ... and as list rows, which are a sixth of the height
    var MAX_LANES = 3;      // event rows a week draws before "+N más"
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

    // Sentence case dates out of Intl, in the page's language: "26 nov 2026", "26 Nov 2026".
    var fDay = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short' });
    var fDayY = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'short', year: 'numeric' });
    var fMon = new Intl.DateTimeFormat(lang, { month: 'short' });
    var fMonL = new Intl.DateTimeFormat(lang, { month: 'long' });
    var fWd = new Intl.DateTimeFormat(lang, { weekday: 'short' });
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

    // ---- filters --------------------------------------------------------------------------
    var cats = {};          // category -> true while its chip is pressed; none pressed = all
    var query = '';
    var year = '';
    // Below 1024px (the same line where the calendar becomes an agenda) the archive opens
    // as a list: image cards one or two per row made the phone page 19,500px (UX P1-3).
    var narrow = window.matchMedia && window.matchMedia('(max-width: 1023px)').matches;
    var view = narrow ? 'list' : 'grid';
    function page() { return view === 'list' ? PAGE_LIST : PAGE_GRID; }
    var shown = page();

    function catOn(ev) {
        for (var c in cats) { if (cats[c]) return !!cats[ev.cat]; }
        return true;
    }
    function activeCount() {
        var n = 0;
        for (var c in cats) { if (cats[c]) n++; }
        return n + (query ? 1 : 0) + (year ? 1 : 0);
    }

    // ---- state of each event against today ----------------------------------------------------
    function stateText(ev, now) {
        if (ev.cancelled) return '';
        if (ev.running) return L.now;
        if (ev.tentative || ev.precision !== 'day') return L.tbc;
        var n = daysUntil(now, ev.start);
        return n <= 0 ? L.today : n === 1 ? L.tomorrow : L.days.replace('%d', n);
    }

    var nextEv = null, nowEvs = [];
    function classify() {
        var now = new Date();
        nowEvs = [];
        nextEv = null;
        events.forEach(function (ev) {
            ev.past = now > ev.last;
            ev.running = !ev.past && !ev.cancelled && now >= ev.start && ev.precision !== 'year';
            if (ev.running) nowEvs.push(ev);
        });
        // The upcoming grid is chronological, so the soonest is first.
        var up = events.filter(function (ev) { return !ev.past; })
            .sort(function (a, b) { return a.start - b.start; });
        up.forEach(function (ev) {
            upcomingList.appendChild(ev.card);
            // "Próximo" goes to the first event that has not started yet: one that is on
            // right now says "Ahora", and wearing both was a contradiction (UX P2-7).
            if (!nextEv && !ev.cancelled && !ev.running && ev.precision !== 'year') nextEv = ev;
        });
        up.forEach(function (ev) {
            var pills = ev.card.querySelector('.evp-pills');
            var keep = pills.querySelector('.evp-pill.is-cancelled');
            pills.textContent = '';
            if (keep) pills.appendChild(keep);
            ev.card.classList.toggle('is-next', ev === nextEv);
            ev.card.classList.toggle('is-now', ev.running);
            if (ev.running) {
                pills.appendChild(el('span', 'evp-pill is-now', L.now));
            } else {
                if (ev === nextEv) pills.appendChild(el('span', 'evp-pill is-next', L.next));
                var st = stateText(ev, now);
                if (st) pills.appendChild(el('span', 'evp-pill', st));
            }
        });
    }

    // ---- the hero's one live line: what is on now, and what is next --------------------------
    function nextLine() {
        var p = document.querySelector('.evp-nextline');
        if (!p) return;
        p.textContent = '';
        var rows = nowEvs.slice(0, 1).map(function (ev) { return [L.now, ev]; });
        if (nextEv) rows.push([L.next, nextEv]);
        rows.forEach(function (r) {
            var line = el('span', 'evp-nextrow');
            line.appendChild(el('span', 'evp-dot'));
            line.appendChild(document.createTextNode(r[0] + ': '));
            var a = el('a', null, r[1].title);
            a.href = '#' + r[1].id;
            line.appendChild(a);
            line.appendChild(document.createTextNode(', ' + whenText(r[1])));
            p.appendChild(line);
        });
        p.hidden = rows.length === 0;
    }

    // ---- upcoming and archive -----------------------------------------------------------------
    var countEl = document.getElementById('evp-count');
    var moreBtn = root.querySelector('.evp-more');
    var clearBtn = root.querySelector('.evp-clear');
    var active = root.querySelector('.evp-active');

    function renderLists() {
        var upVisible = 0, archMatches = 0, archShown = 0;
        Array.prototype.forEach.call(archive.querySelectorAll('.evp-year-h'), function (h) { h.parentNode.removeChild(h); });
        var lastYear = null;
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
                if (archShown < shown) {
                    archShown++;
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
        document.getElementById('evp-upcoming-empty').hidden = upVisible > 0;
        document.getElementById('evp-archive-empty').hidden = archMatches > 0;
        countEl.textContent = archMatches > archShown
            ? L.showing.replace('%d', archShown).replace('%d', archMatches)
            : archMatches === 1 ? L.countOne : L.countMany.replace('%d', archMatches);
        moreBtn.hidden = archMatches <= archShown;

        // what is filtered, said once in the bar and once above the archive
        var n = activeCount();
        clearBtn.hidden = n === 0;
        clearBtn.textContent = L.clearN.replace('%d', n);
        var bits = [];
        Array.prototype.forEach.call(root.querySelectorAll('.evp-chipfilter[data-cat]'), function (b) {
            if (cats[b.getAttribute('data-cat')]) bits.push(b.querySelector('.evp-cname').textContent);
        });
        if (year) bits.push(year);
        if (query) bits.push('«' + search.value.trim() + '»');
        active.hidden = n === 0;
        active.querySelector('.evp-active-list').textContent = bits.join(' · ');
        root.querySelector('.evp-all').setAttribute('aria-pressed', Object.keys(cats).some(function (c) { return cats[c]; }) ? 'false' : 'true');
        return archShown;
    }

    // ---- the month calendar ------------------------------------------------------------------
    var cal = root.querySelector('.evp-cal');
    var grid = cal.querySelector('.evp-grid-days');
    var agenda = cal.querySelector('.evp-agenda');
    var today = new Date();
    var monthView = new Date(today.getFullYear(), today.getMonth(), 1);
    var expanded = {};      // week start key -> every lane shown
    var segId = 0;

    function weekdays() {
        var box = cal.querySelector('.evp-weekdays');
        box.textContent = '';
        for (var i = 0; i < 7; i++) {
            box.appendChild(el('span', null, cap(clean(fWd.format(new Date(2024, 0, 1 + i))))));   // 2024-01-01 is a Monday
        }
    }

    function label(ev) {
        var bits = [ev.title];
        if (ev.cancelled) bits.unshift(L.cancelled);
        bits.push(ev.catName, whenText(ev) + (ev.clock ? ' ' + ev.clock : '') + (ev.tentative ? ' (' + L.approx + ')' : ''));
        return bits.join(', ');
    }

    function chipClasses(ev) {
        return 'evp-chip evp-cat-' + ev.cat + (ev.cancelled ? ' is-cancelled' : '') + (ev.past ? ' is-past' : '') +
            (ev.tentative ? ' is-tentative' : '') + (ev === nextEv ? ' is-next' : '') + (ev.running ? ' is-now' : '');
    }

    // a calendar chip: glyph, time on the first day only, the title
    function chip(ev, withTime) {
        var b = el('button', chipClasses(ev));
        b.type = 'button';
        b.appendChild(icon('ic-cat-' + ev.cat, 'ic-cat'));
        if (withTime && ev.clock) {
            b.appendChild(el('time', null, ev.clock));
            b.className += ' has-time';
        }
        b.appendChild(el('span', 'evp-t', (ev.cancelled ? L.cancelled + ' · ' : '') + ev.title));
        b.setAttribute('aria-label', label(ev));
        b.addEventListener('click', function () { openDialog(ev, b); });
        return b;
    }

    // a phone agenda row's chip: category, title, then the range and the place
    function achip(ev) {
        var b = el('button', chipClasses(ev) + ' evp-achip');
        b.type = 'button';
        var top = el('span', 'evp-achip-cat');
        top.appendChild(icon('ic-cat-' + ev.cat, 'ic-cat'));
        top.appendChild(document.createTextNode(ev.catName));
        b.appendChild(top);
        b.appendChild(el('span', 'evp-achip-title', (ev.cancelled ? L.cancelled + ' · ' : '') + ev.title));
        var sub = [ev.multi ? rangeShort(ev) : ev.clock].filter(Boolean);
        if (ev.place) sub.push(ev.place);
        if (sub.length) b.appendChild(el('span', 'evp-achip-sub', sub.join(' · ')));
        b.setAttribute('aria-label', label(ev));
        b.addEventListener('click', function () { openDialog(ev, b); });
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

    // One week: the seven cells and a lane for every bar.
    function renderWeek(ws, m, isTodayKey) {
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
            var cell = el('div', 'evp-day' + (d.getMonth() === m ? '' : ' is-out') + (key(d) === isTodayKey ? ' is-today' : '') + (i >= 5 ? ' is-weekend' : ''));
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
            cell.setAttribute('aria-label', cap(fDayLong.format(cell._date)) + ', ' +
                (n === 0 ? L.dayNone : n === 1 ? L.countOne : L.countMany.replace('%d', n)));
            if (cell._owns.length) cell.setAttribute('aria-owns', cell._owns.join(' '));
            perDay[c].sort(function (p, q) { return (p._lane || 0) - (q._lane || 0); });
        });
        week.setAttribute('data-week', wk);
        week.style.setProperty('--lanes', String(Math.max(1, rows)));
        return week;
    }

    function renderAgenda(y, m, from, to) {
        agenda.textContent = '';
        var list = dayEvents(from, to);
        var rows = {};
        var cont = [];
        list.forEach(function (ev) {
            if (ev.a < from) cont.push(ev);
            else (rows[key(ev.a)] = rows[key(ev.a)] || []).push(ev);
        });
        var todayKey = key(today);
        var thisMonth = today.getFullYear() === y && today.getMonth() === m;
        var divider = null;
        if (thisMonth) {
            divider = el('li', 'evp-now', L.today + ', ' + fDay.format(today));
        }
        var any = false;
        function row(date, evs, labelText) {
            any = true;
            evs.sort(function (p, q) { return p.start - q.start; });
            var li = el('li', 'evp-arow');
            var past = evs.every(function (ev) { return ev.past; });
            if (past) li.className += ' is-past';
            if (date && key(date) === todayKey) li.className += ' is-today';
            var box = el('div', 'evp-adate');
            if (date) {
                box.appendChild(el('b', null, String(date.getDate())));
                box.appendChild(el('span', null, clean(fWd.format(date))));
            } else {
                box.className += ' is-cont';
                box.appendChild(el('span', null, labelText));
            }
            var chips = el('div', 'evp-achips');
            evs.forEach(function (ev) { chips.appendChild(achip(ev)); });
            li.appendChild(box);
            li.appendChild(chips);
            return li;
        }
        if (cont.length) agenda.appendChild(row(null, cont, L.continues));
        Object.keys(rows).sort().forEach(function (k) {
            var d = at(k);
            if (divider && k >= todayKey && !divider.parentNode) agenda.appendChild(divider);
            agenda.appendChild(row(d, rows[k]));
        });
        if (divider && !divider.parentNode) agenda.appendChild(divider);
        return any;
    }

    function renderCalendar() {
        var y = monthView.getFullYear(), m = monthView.getMonth();
        var title = cal.querySelector('.evp-month');
        title.textContent = cap(fMonL.format(monthView)) + ' ';
        title.appendChild(el('span', 'evp-year', String(y)));
        var isNow = today.getFullYear() === y && today.getMonth() === m;
        cal.querySelector('.evp-today').setAttribute('aria-disabled', isNow ? 'true' : 'false');

        var lead = (new Date(y, m, 1).getDay() + 6) % 7;                // Monday first
        var gridStart = new Date(y, m, 1 - lead);
        var nWeeks = Math.ceil((lead + new Date(y, m + 1, 0).getDate()) / 7);
        var focusWas = grid.contains(document.activeElement);
        grid.textContent = '';
        var todayKey = key(today);
        for (var w = 0; w < nWeeks; w++) grid.appendChild(renderWeek(addDays(gridStart, w * 7), m, todayKey));

        // one tab stop for the whole grid: today when it is on screen, else the 1st
        var cellsAll = grid.querySelectorAll('.evp-day');
        var start = grid.querySelector('.evp-day.is-today:not(.is-out)') ||
            Array.prototype.filter.call(cellsAll, function (c) { return !c.classList.contains('is-out'); })[0];
        if (start) start.setAttribute('tabindex', '0');
        if (focusWas && start) start.focus();

        var anyInMonth = renderAgenda(y, m, new Date(y, m, 1), new Date(y, m + 1, 0));

        var tbc = cal.querySelector('.evp-tbc');
        tbc.textContent = '';
        var loose = monthOnly(y, m);
        if (loose.length) {
            anyInMonth = true;
            tbc.appendChild(el('h4', null, L.monthTbc));
            loose.forEach(function (ev) { tbc.appendChild(chip(ev, false)); });
        }

        var empty = cal.querySelector('.evp-empty-month');
        empty.hidden = anyInMonth;
        empty.textContent = '';
        if (!anyInMonth) {
            empty.appendChild(document.createTextNode(L.monthEmpty));
            var target = events.filter(function (ev) {
                return !ev.past && catOn(ev) && ev.precision !== 'year';
            }).sort(function (a, b) { return a.start - b.start; })[0];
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
        renderCalendar();
    }

    // Keyboard: arrows move day by day (up and down by week), Enter goes into the day's
    // events, arrows walk them, Escape comes back out. One Tab stop in total (UX P2-6).
    grid.addEventListener('keydown', function (e) {
        var t = e.target;
        var cells = Array.prototype.slice.call(grid.querySelectorAll('.evp-day'));
        function go(cell) {
            if (!cell) return;
            cells.forEach(function (c) { c.setAttribute('tabindex', '-1'); });
            cell.setAttribute('tabindex', '0');
            cell.focus();
            e.preventDefault();
        }
        if (t.classList.contains('evp-day')) {
            var i = cells.indexOf(t);
            var move = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 7, ArrowUp: -7 }[e.key];
            if (move) return go(cells[i + move]);
            if (e.key === 'Home') return go(cells[i - (i % 7)]);
            if (e.key === 'End') return go(cells[i - (i % 7) + 6]);
            if ((e.key === 'Enter' || e.key === ' ') && t._events.length) {
                grid._from = t;
                t._events[0].focus();
                e.preventDefault();
            }
            return;
        }
        var from = grid._from;
        if (!from || !from._events) return;
        var list = from._events, j = list.indexOf(t);
        if (e.key === 'Escape') { go(from); return; }
        if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { if (list[j + 1]) { list[j + 1].focus(); e.preventDefault(); } }
        if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { if (list[j - 1]) { list[j - 1].focus(); e.preventDefault(); } else go(from); }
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
            history.replaceState(null, '', location.pathname + location.search);
        }
        if (lastOpener && document.body.contains(lastOpener)) lastOpener.focus();
    });
    dialog.querySelector('.evp-dialog-close').addEventListener('click', closeDialog);
    // a click on the backdrop lands on the <dialog> itself, never on its inner box
    dialog.addEventListener('click', function (e) { if (e.target === dialog) closeDialog(); });

    // ---- wiring ----------------------------------------------------------------------------------
    // Cards: the title becomes a button and the whole card opens the dialog; the date is
    // rewritten in sentence case and gets a stamp. Without this script the card is simply
    // complete (full summary, its own link, the date as the build wrote it).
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
        var media = ev.card.querySelector('.evp-media');
        var pills = el('div', 'evp-pills');
        var cancelled = media.querySelector('.evp-pill');
        if (cancelled) { cancelled.className = 'evp-pill is-cancelled'; pills.appendChild(cancelled); }
        media.appendChild(pills);
        // the archive shows an illustration's category instead of the shared drawing
        if (ev.kind === 'illustration') media.appendChild(icon('ic-cat-' + ev.cat, 'ic-cat evp-ph'));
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
        media.parentNode.insertBefore(stamp, media.nextSibling);
        ev.card.querySelector('.evp-inner').addEventListener('click', function (e) {
            if (e.target.closest('a')) return;
            openDialog(ev, b);
        });
    });

    classify();
    nextLine();

    // controls that need scripting are in the markup as `hidden` and revealed here
    var toolbar = root.querySelector('.evp-toolbar');
    toolbar.hidden = false;
    document.getElementById('proximos').hidden = false;
    document.getElementById('calendario').hidden = false;
    root.querySelector('.evp-tools').hidden = false;
    document.documentElement.classList.add('evp-js');
    cal.setAttribute('aria-label', cal.getAttribute('data-label'));
    cal.setAttribute('role', 'region');

    function publishToolbar() {
        document.documentElement.style.setProperty('--toolbar-h', toolbar.offsetHeight + 'px');
    }
    publishToolbar();
    window.addEventListener('resize', publishToolbar);

    var counts = {};
    events.forEach(function (ev) { counts[ev.cat] = (counts[ev.cat] || 0) + 1; });
    function refilter() {
        shown = page();
        renderLists();
        renderCalendar();
    }
    Array.prototype.forEach.call(root.querySelectorAll('.evp-chipfilter'), function (btn) {
        btn.hidden = false;
        var c = btn.getAttribute('data-cat');
        if (!c) {     // "Todas"
            btn.addEventListener('click', function () {
                cats = {};
                Array.prototype.forEach.call(root.querySelectorAll('.evp-chipfilter[data-cat]'), function (o) { o.setAttribute('aria-pressed', 'false'); });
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
        shown = page();
        renderLists();
    });
    searchClear.addEventListener('click', function () {
        search.value = ''; query = ''; searchClear.hidden = true; shown = page(); renderLists(); search.focus();
    });
    select.addEventListener('change', function () { year = select.value; shown = page(); renderLists(); });
    function resetAll() {
        search.value = ''; query = ''; searchClear.hidden = true; select.value = ''; year = ''; cats = {};
        Array.prototype.forEach.call(root.querySelectorAll('.evp-chipfilter[data-cat]'), function (btn) {
            btn.setAttribute('aria-pressed', 'false');
        });
        refilter();
    }
    root.querySelector('.evp-reset').addEventListener('click', resetAll);
    clearBtn.addEventListener('click', resetAll);
    moreBtn.addEventListener('click', function () {
        var before = shown;
        shown += page();
        renderLists();
        // keep the reader's place: focus goes to the first card that just appeared
        var fresh = events.filter(function (ev) { return ev.past && !ev.card.hidden; })[before];
        if (fresh) fresh.titleBtn.focus();
    });

    function setView(v) {
        view = v;
        archive.classList.toggle('is-list', v === 'list');
        Array.prototype.forEach.call(root.querySelectorAll('.evp-view-btn'), function (b) {
            b.setAttribute('aria-pressed', b.getAttribute('data-view') === v ? 'true' : 'false');
        });
        shown = Math.max(shown, page());
        renderLists();
    }
    Array.prototype.forEach.call(root.querySelectorAll('.evp-view-btn'), function (b) {
        b.addEventListener('click', function () { setView(b.getAttribute('data-view')); });
    });
    archive.classList.toggle('is-list', view === 'list');
    Array.prototype.forEach.call(root.querySelectorAll('.evp-view-btn'), function (b) {
        b.setAttribute('aria-pressed', b.getAttribute('data-view') === view ? 'true' : 'false');
    });

    cal.querySelector('.evp-prev').addEventListener('click', function () { stepMonth(-1); });
    cal.querySelector('.evp-next').addEventListener('click', function () { stepMonth(1); });
    cal.querySelector('.evp-today').addEventListener('click', function () {
        today = new Date();
        monthView = new Date(today.getFullYear(), today.getMonth(), 1);
        renderCalendar();
    });

    // the tab of the section being read is marked in the bar
    var tabs = Array.prototype.slice.call(root.querySelectorAll('.evp-tabs a'));
    var sections = tabs.map(function (a) { return document.getElementById(a.getAttribute('href').slice(1)); });
    var ticking = false;
    function markTab() {
        ticking = false;
        var line = toolbar.getBoundingClientRect().bottom + 24;
        var current = -1;
        sections.forEach(function (s, i) { if (s && s.getBoundingClientRect().top <= line) current = i; });
        tabs.forEach(function (a, i) {
            if (i === current) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
        });
    }
    window.addEventListener('scroll', function () {
        if (!ticking) { ticking = true; window.requestAnimationFrame(markTab); }
    }, { passive: true });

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
    renderLists();
    renderCalendar();
    markTab();

    // a shared link, /eventos#gamejam-2026, opens that event
    function fromHash() {
        var id = decodeURIComponent((location.hash || '').slice(1));
        var hit = byId[id];
        if (!hit) return;
        if (hit.precision !== 'year') {
            monthView = new Date(hit.start.getFullYear(), hit.start.getMonth(), 1);
            renderCalendar();
        }
        hit.card.hidden = false;
        openDialog(hit, null);
    }
    fromHash();
    window.addEventListener('hashchange', fromHash);
})();
