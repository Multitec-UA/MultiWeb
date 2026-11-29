/* tests/calendar.test.js: what /eventos draws, checked in a real browser.
 *
 * test_events.py proves the data and the markup; it cannot see what eventos.js builds out
 * of them, and the calendar's worst defect lived there: a three-day hackathon drawn as
 * three chips with the same start time, and a five-week programme as a chip on every
 * Monday plus thirty unlabelled bands (audit 2026-11-29, P1-1 in both reports). So this
 * loads the built site in headless Chrome, with the clock frozen on 2026-11-29 12:00
 * Europe/Madrid so the answer does not move with the date, and checks the drawing.
 *
 * Round 3 (2026-11-29) made the calendar the page: no separate "upcoming" section, the
 * next event in the panel's own header and on the first screen at 390 and 1440, and a
 * header that keeps pages, home sections and other websites apart. Those are checked
 * here too, and every one of them fails on 2189140, the build before it.
 *
 * Run through tests/test_calendar.sh, which starts it in the puppeteer image:
 *   BASE_URL=http://localhost:8088 bash tests/test_calendar.sh
 * Prints one PASS/FAIL line per check; exit 0 all pass, 1 any failed.
 */
const puppeteer = require('puppeteer');

const BASE = process.env.BASE_URL || 'http://localhost:8088';
const NOW = [2026, 10, 29, 12, 0];          // 29 Nov 2026, 12:00 local
let failed = 0, total = 0;
function check(ok, what, detail) {
    total++;
    if (ok) console.log('PASS ' + what);
    else { failed++; console.log('FAIL ' + what + (detail !== undefined ? ' (' + JSON.stringify(detail) + ')' : '')); }
}

// A block that throws on a page without the structure it checks counts as failed checks,
// not as a crash that hides every check after it (the negative control runs on 2189140).
async function guard(what, fn) {
    try { await fn(); } catch (e) { check(false, what + ' (threw: ' + String(e.message || e).slice(0, 90) + ')'); }
}

function freeze(now) {
    const fixed = new Date(now[0], now[1], now[2], now[3], now[4]).getTime();
    const Real = Date;
    class Fixed extends Real {
        constructor(...a) { if (a.length === 0) super(fixed); else super(...a); }
        static now() { return fixed; }
    }
    window.Date = Fixed;
}

(async () => {
    const browser = await puppeteer.launch({
        executablePath: '/usr/bin/chromium-browser', headless: 'new', args: ['--no-sandbox', '--disable-gpu']
    });
    async function open(path, width, opts) {
        opts = opts || {};
        const p = await browser.newPage();
        await p.emulateTimezone('Europe/Madrid');
        await p.setViewport({ width, height: width < 500 ? 844 : 900, isMobile: width < 500, hasTouch: width < 500 });
        if (opts.nojs) await p.setJavaScriptEnabled(false);
        else await p.evaluateOnNewDocument(freeze, NOW);
        p._errors = [];
        p.on('pageerror', e => p._errors.push(String(e)));
        await p.goto(BASE + path, { waitUntil: 'networkidle0', timeout: 60000 });
        return p;
    }
    // every element the month grid draws for an event, by title
    const drawn = (p, title) => p.evaluate(t => {
        const grid = document.querySelector('.evp-grid-days');
        const day = grid.querySelector('.evp-day');
        const dayW = day ? day.getBoundingClientRect().width : 0;
        const weeks = [...grid.querySelectorAll('.evp-week')];
        return [...grid.querySelectorAll('button')]
            .filter(b => (b.getAttribute('aria-label') || b.textContent).indexOf(t) !== -1)
            .map(b => ({ week: weeks.indexOf(b.closest('.evp-week')),
                         spanDays: dayW ? Math.round(b.getBoundingClientRect().width / dayW * 10) / 10 : 0 }));
    }, title);

    // ---- November 2026 at 1440: the month the page opens on -------------------------
    let p = await open('/eventos', 1440);
    check(await p.$eval('.evp-month', e => e.textContent.replace(/\s+/g, ' ').trim()) === 'Noviembre 2026',
        'the calendar opens on November 2026 (frozen 29 Nov), titled in sentence case');
    let nasa = await drawn(p, 'NASA Space Apps');
    check(nasa.length === 1, 'NASA Space Apps (13-15 Nov) is ONE bar in the grid, not a chip per day', nasa.length);
    check(nasa.length === 1 && nasa[0].spanDays >= 2.6, 'that bar spans its three days', nasa[0] && nasa[0].spanDays);
    const acc = await drawn(p, 'Hackathon Accesible');
    check(acc.length === 2 && acc[0].week !== acc[1].week && acc.every(s => s.week >= 0),
        'Hackathon Accesible (26 Nov-3 Dec) is one bar per week row it crosses: 2 bars in 2 weeks', acc);
    check(await p.$$eval('.evp-band', b => b.length) === 0, 'no unlabelled .evp-band anywhere');
    const stops = await p.$eval('.evp-grid-days', g => [...g.querySelectorAll('*')].filter(e => e.tabIndex >= 0 &&
        (e.getAttribute('tabindex') === '0' || (e.matches('button, a') && e.getAttribute('tabindex') !== '-1'))).length);
    check(stops === 1, 'the whole month grid is ONE Tab stop (roving focus)', stops);
    check(await p.$eval('.evp-grid-days', g => g.getAttribute('role') === 'grid' &&
        !!g.querySelector('[role=row] [role=gridcell][aria-label]')), 'the grid has grid/row/gridcell roles and day labels');
    const lanes = await p.$$eval('.evp-week', ws => ws.map(w => new Set([...w.querySelectorAll('.evp-chip')].map(c => c.style.gridRow)).size));
    check(lanes.length > 0 && lanes.every(n => n <= 3), 'no week draws more than three lanes of events', lanes);
    check(await p.$$eval('.evp-grid-days .evp-chip.is-next, .evp-grid-days .evp-chip.is-now', c => c.length > 0),
        'the running or next event is marked in the grid');
    // keyboard: from today (29 Nov), three days back is the 26th, and Enter goes into its event
    let keyed = false;
    if (await p.$('.evp-day[tabindex="0"]')) {
        await p.focus('.evp-day[tabindex="0"]');
        for (let i = 0; i < 3; i++) await p.keyboard.press('ArrowLeft');
        await p.keyboard.press('Enter');
        keyed = await p.evaluate(() => (document.activeElement.getAttribute('aria-label') || '').indexOf('Hackathon Accesible') === 0);
    }
    check(keyed, 'arrows move day by day and Enter focuses the day\'s event');
    check(p._errors.length === 0, 'no page errors at 1440', p._errors);

    // the next event is a picture card in its own day, not a line of text
    const rich = await p.evaluate(() => [...document.querySelectorAll('.evp-grid-days .evp-chip.is-rich')]
        .map(b => ({ t: b.getAttribute('aria-label'), img: !!b.querySelector('img') })));
    check(rich.some(r => r.t.indexOf('Entrena tu negocio') === 0 && r.img), 'an upcoming one-day event is a small card with its picture in the grid', rich);
    await p.close();

    // ---- round 3: the calendar IS the page ----------------------------------------
    for (const w of [1440, 390]) {
        p = await open('/eventos', w);
        const r = await p.evaluate(() => {
            const sec = document.querySelector('#proximos, #evp-upcoming, .evp-upcoming');
            const nx = document.querySelector('.evp-app .evp-next .evp-row.is-next');
            const b = nx ? nx.getBoundingClientRect() : null;
            return { separate: !!sec, scrollY: scrollY, vh: innerHeight,
                     title: nx ? nx.textContent : '', top: b && Math.round(b.top), bottom: b && Math.round(b.bottom) };
        });
        check(!r.separate, 'at ' + w + 'px there is no separate upcoming section', r.separate);
        check(r.title.indexOf('Entrena tu negocio') !== -1 && r.scrollY === 0 && r.top >= 0 && r.bottom <= r.vh,
            'at ' + w + 'px the next event is whole on the first screen, in the calendar panel\'s header', r);
        await p.close();
    }
    await guard('the three views and the shared filters', async () => {
    p = await open('/eventos', 1440);
    const views = await p.evaluate(() => {
        const vis = id => !document.getElementById(id).hidden && document.getElementById(id).offsetParent !== null;
        const out = { month: vis('calendario') && !vis('agenda') && !vis('archivo') };
        document.querySelector('.evp-view[data-view=agenda]').click();
        out.agenda = vis('agenda') && !vis('calendario') &&
            [...document.querySelectorAll('.evp-sched .evp-row')].map(b => b.getAttribute('aria-label').split(',')[0]);
        document.querySelector('.evp-view[data-view=archive]').click();
        out.archive = vis('archivo') && !vis('agenda') && [...document.querySelectorAll('#evp-archive .evp-card')].filter(c => !c.hidden).length;
        document.querySelector('.evp-chipfilter[data-cat=hackathon]').click();
        out.filteredArchive = [...document.querySelectorAll('#evp-archive .evp-card')].filter(c => !c.hidden).every(c => c.getAttribute('data-cat') === 'hackathon');
        document.querySelector('.evp-view[data-view=month]').click();
        out.filteredMonth = [...document.querySelectorAll('.evp-grid-days .evp-chip')].every(c => c.classList.contains('evp-cat-hackathon'));
        out.filteredNext = [...document.querySelectorAll('.evp-next .evp-row')].every(c => c.classList.contains('evp-cat-hackathon'));
        return out;
    });
    check(views.month, 'the page opens on the month view');
    check(Array.isArray(views.agenda) && views.agenda[0] === 'Hackathon Accesible' && views.agenda.indexOf('Entrena tu negocio') === 1,
        'the agenda view lists what is on and what is coming, in order', views.agenda);
    check(views.archive >= 24, 'the archive view shows the past events', views.archive);
    check(views.filteredArchive && views.filteredMonth && views.filteredNext, 'one category chip filters the archive, the month and "Lo próximo" alike', views);
    await p.close();
    p = await open('/eventos#archivo', 1100);
    check(await p.evaluate(() => !document.getElementById('archivo').hidden && document.getElementById('calendario').hidden),
        'a link to #archivo (the skip link) opens the archive view');
    await p.close();

    });

    // ---- October 2026: the five-week programme -----------------------------------
    p = await open('/eventos', 1440);
    await p.evaluate(() => document.querySelector('.evp-prev').click());
    const founder = await drawn(p, 'MODO FOUNDER');
    const weeks = new Set(founder.map(s => s.week));
    check(founder.length === 4 && weeks.size === 4,
        'Modo Founder (6 Oct-10 Nov) in October is one bar per week it touches: 4 bars, not a chip a Monday plus bands', founder.length);
    const cien = await drawn(p, 'VIII Cienciathon');
    check(cien.length === 1, 'VIII Cienciathon (16-18 Oct) is one bar', cien.length);
    await p.close();

    // ---- the phone agenda, deep links, widths ------------------------------------
    p = await open('/eventos', 390);
    const agendaNasa = await p.$$eval('.evp-agenda button', bs => bs.filter(b => b.textContent.indexOf('NASA Space Apps') !== -1).length);
    check(agendaNasa === 1, 'the phone agenda lists NASA Space Apps once, with its range', agendaNasa);
    check(await p.$eval('.evp-agenda', a => !!a.querySelector('.evp-now')), 'the agenda marks today');
    check(await p.$eval('#evp-archive', a => a.classList.contains('is-list')), 'the archive is a list of rows');
    await guard('the phone mini calendar', async () => {
    const miniM = await p.evaluate(() => {
        const cells = [...document.querySelectorAll('.evp-mini-grid [role=gridcell]')];
        const vis = !!document.querySelector('.evp-mini-grid').offsetParent && !document.querySelector('.evp-grid-days').offsetParent;
        cells.find(c => c.getAttribute('data-k') === '2026-11-26').click();
        const rows = [...document.querySelectorAll('.evp-agenda .evp-row')].map(b => b.getAttribute('aria-label').split(',')[0]);
        const stops = cells.length && [...document.querySelectorAll('.evp-mini-grid [tabindex="0"]')].length;
        return { n: cells.length, vis, rows, stops };
    });
    check(miniM.vis && miniM.n === 42, 'on a phone the month is a mini calendar (the six weeks November 2026 touches)', miniM);
    check(miniM.rows.length === 1 && miniM.rows[0] === 'Hackathon Accesible', 'tapping 26 Nov narrows the list to that day', miniM.rows);
    check(miniM.stops === 1, 'the mini calendar is one Tab stop', miniM.stops);
    });
    await p.close();

    for (const w of [1440, 1100, 768, 390]) {
        p = await open('/eventos', w);
        const m = await p.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
        check(m[0] === m[1] && p._errors.length === 0, 'at ' + w + 'px: no sideways scroll and no page errors', { sw: m[0], cw: m[1], errors: p._errors });
        await p.close();
    }

    p = await open('/eventos#nasa-space-apps-2026', 1100);
    check(await p.evaluate(() => document.getElementById('evp-dialog').open &&
        document.querySelector('.evp-dialog-title').textContent === 'NASA Space Apps'), 'a deep link #event-id opens that event');
    await p.close();

    p = await open('/en/eventos', 1100);
    check(await p.$eval('.evp-month', e => e.textContent.replace(/\s+/g, ' ').trim()) === 'November 2026', 'the English page draws the English calendar');
    await p.close();

    // ---- without scripting the page is the archive ----------------------------------
    p = await open('/eventos', 1100, { nojs: true });
    const nojs = await p.evaluate(() => ({
        cards: [...document.querySelectorAll('#evp-archive .evp-card')].filter(c => c.offsetParent).length,
        all: document.querySelectorAll('#evp-archive .evp-card').length,
        bar: !!(document.querySelector('.evp-toolbar') || {}).offsetParent
    }));
    check(nojs.cards === nojs.all && nojs.all > 100 && !nojs.bar, 'with scripting off every card shows and the filter bar does not', nojs);
    await p.close();

    // ---- the homepage wheel speaks the same category language -------------------------
    p = await open('/', 1440);
    const home = await p.evaluate(() => {
        const cards = [...document.querySelectorAll('.ev-card')];
        return {
            n: cards.length,
            glyphs: cards.filter(c => c.querySelector('.ev-cat use[href^="#ic-cat-"]')).length,
            links: cards.filter(c => { const a = c.querySelector('.ev-more'); return a && a.getAttribute('href') === 'eventos#' + c.getAttribute('data-id'); }).length
        };
    });
    check(home.n > 0 && home.glyphs === home.n, 'every wheel card tags its category with the same glyph as /eventos', home);
    check(home.n > 0 && home.links === home.n, 'every wheel card links its own entry on /eventos', home);
    await p.close();

    // ---- the header: pages, home sections and other websites, kept apart ------------
    const SITE = /^(https?:\/\/(www\.)?multitecua\.com|\/|#|[a-z])/;
    for (const [path, cur] of [['/', '/'], ['/eventos', '/eventos'], ['/inscripcion.html', '/inscripcion.html'], ['/en/eventos', '/en/eventos'], ['/en/', '/en/']]) {
        p = await open(path, 1440);
        await guard(path + ': the header groups', async () => {
        const nav = await p.evaluate(() => {
            const head = document.querySelector('.site-head');
            const hrefs = sel => [...head.querySelectorAll(sel)].map(a => a.getAttribute('href'));
            const current = [...head.querySelectorAll('.head-bar [aria-current="page"]')].map(a => new URL(a.href).pathname);
            return {
                pages: hrefs('.nav-pages a'),
                sites: [...head.querySelectorAll('.nav-sites a')].map(a => ({ h: a.getAttribute('href'), marked: a.classList.contains('ext') && !!a.querySelector('use[href="#ic-ext"]') })),
                local: hrefs('.local-nav a'),
                current,
                menuGroups: [...head.querySelectorAll('#menu-item .menu-h')].length,
                menuExt: [...head.querySelectorAll('#menu-item a')].filter(a => /^https?:/.test(a.getAttribute('href'))).every(a => a.classList.contains('ext')),
                footAnchors: [...document.querySelectorAll('.site-foot a[href*="#"]')].map(a => a.getAttribute('href'))
            };
        });
        const home = path === '/' || path === '/en/';
        check(nav.pages.length >= 2 && nav.pages.every(h => !/^https?:/.test(h) && h.indexOf('#') === -1),
            path + ': the page tabs link pages of this site only', nav.pages);
        check(nav.sites.length >= 2 && nav.sites.every(s => /^https:\/\//.test(s.h) && !/\/\/(www\.)?multitecua\.com/.test(s.h) && s.marked),
            path + ': other Multitec websites are grouped apart, each marked as leaving the site', nav.sites);
        check(nav.current.length === 1 && nav.current[0] === cur, path + ': the page you are on is aria-current="page", once', nav.current);
        check(home ? nav.local.length >= 5 && nav.local.every(h => h[0] === '#') : nav.local.length === 0,
            path + ': home sections are a row of anchors ' + (home ? 'on the home page' : 'that this page does not show'), nav.local);
        check(nav.menuGroups === (home ? 3 : 2) && nav.menuExt, path + ': the phone menu has the same groups, external links marked', nav);
        check(home || nav.footAnchors.every(h => /^\/(en\/)?#/.test(h)), path + ': section links from another page go to the home page', nav.footAnchors);
        });
        await p.close();
    }
    p = await open('/', 1440);
    await guard('"Más webs"', async () => {
    await p.click('.nav-sites summary');
    const opened = await p.evaluate(() => { const r = document.querySelector('.nav-sites-panel').getBoundingClientRect(); return r.width > 0 && r.height > 0; });
    await p.evaluate(() => document.querySelector('main h1, main h2').dispatchEvent(new MouseEvent('click', { bubbles: true })));
    const shut = await p.evaluate(() => !document.querySelector('.nav-sites').open);
    check(opened && shut, '"Más webs" opens on a click and shuts on a click elsewhere', { opened, shut });
    });
    await p.close();

    await browser.close();
    console.log('\n' + total + ' checks, ' + failed + ' failed');
    process.exit(failed ? 1 : 0);
})().catch(e => { console.log('FAIL the browser test crashed: ' + e); process.exit(1); });
