/* tests/calendar.test.js: what /eventos draws, checked in a real browser.
 *
 * test_events.py proves the data and the markup; it cannot see what eventos.js builds out
 * of them, and the calendar's worst defect lived there: a three-day hackathon drawn as
 * three chips with the same start time, and a five-week programme as a chip on every
 * Monday plus thirty unlabelled bands (audit 2026-11-29, P1-1 in both reports). So this
 * loads the built site in headless Chrome, with the clock frozen on 2026-11-29 12:00
 * Europe/Madrid so the answer does not move with the date, and checks the drawing.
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
    await p.close();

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
    check(await p.$eval('#evp-archive', a => a.classList.contains('is-list')), 'on a phone the archive opens as a list');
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

    await browser.close();
    console.log('\n' + total + ' checks, ' + failed + ' failed');
    process.exit(failed ? 1 : 0);
})().catch(e => { console.log('FAIL the browser test crashed: ' + e); process.exit(1); });
