/* tests/scroll.test.js: the whole home page, scrolled from top to bottom in a real browser.
 *
 * The home is one long staged scroll: layers fade in and out over each other, and a layer at
 * opacity 0 still takes the tap. That is how the join button of the phone hero did nothing for
 * two rounds of review while every picture of it looked right, and how a tablet held upright
 * lost half of the page to one exception inside the drawing loop (audit 2026-12-24). A picture
 * cannot see either. So this walks the page at many window sizes and fails on:
 *
 *   - a page error, or an error on the console (the engine drops a loop that throws, and says so there)
 *   - a link or button that is visible and is not the top element at its own centre
 *   - sideways overflow, or a page laid out wider than the phone
 *   - words with a drawing on top of them or behind them (Triny, 2026-12-24: on a small phone, or with large
 *     letters, the parachute and the runners were drawn over the text and it could not be read)
 *   - a scene, a caption or a heading that was never fully on screen
 *   - the quote of the fall readable for less than half a screen of scroll
 *   - a chat bubble over a control. The real one belongs to chat.lixsa.ai, which is not loaded
 *     here: a stand-in with the same host, shadow root, size and corner takes its place. Somewhere on the
 *     page, and by keyboard, the visitor must still reach it.
 *
 *   BASE_URL=http://localhost:8088 bash tests/test_scroll.sh         (ONLY=390x844 for one size)
 * Prints one PASS/FAIL line per check; exit 0 all pass, 1 any failed.
 */
const puppeteer = require('puppeteer');

const BASE = process.env.BASE_URL || 'http://localhost:8088';
// The fourth number is the size of the letters in the phone's settings, in %.
const SIZES = [[360, 640, 1], [390, 844, 1], [390, 664, 1], [375, 635, 1], [360, 592, 1], [412, 732, 1], [384, 700, 1], [375, 553, 1], [320, 568, 1], [300, 540, 1], [390, 664, 1, 130], [412, 800, 1, 130], [360, 640, 1, 150], [768, 1024, 1], [844, 390, 1], [1280, 720, 0], [1440, 900, 0], [1920, 1080, 0]]
    .filter(s => !process.env.ONLY || process.env.ONLY.split(',').includes(s[0] + 'x' + s[1] + (s[3] ? '@' + s[3] : '')));
// What the page is made of. Each one must be seen whole at some moment of the walk.
const SCENES = {
    'hero headline': '#home h1', 'hero join button': '#home .btn', 'fall: heading': '#about h2',
    'fall: quote': '.caida-b p', 'walk: start': '.p-salida h2', 'walk: gamejam': '.p-pca h3', 'walk: cienciathon': '.p-cristal h3',
    'walk: workshops': '.p-taller h3', 'walk: talks': '.p-salon h3', 'walk: camp': '.p-pinar h3', 'walk: rockets': '.p-campo h3',
    'multicasa: heading': '.casa-copy h2', 'multicasa: photo': '.casa-foto img', 'missing hand: heading': '.falta-copy h2',
    'missing hand: button': '.btn-hueco', 'events': '#events h2', 'members': '#members h2', 'contact': '#contact h2',
    'press': '#workstation h2', 'questions': '#faq h2', 'launch: heading': '.rampa h2', 'launch: button': '.rampa .btn'
};
let failed = 0;
function check(ok, what, detail) {
    if (ok) console.log('PASS ' + what);
    else { failed++; console.log('FAIL ' + what + (detail !== undefined ? ' (' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) + ')' : '')); }
}

// Everything that is asked at one stop of the walk; runs in the page.
function look(scenes) {
    const W = innerWidth, H = innerHeight, bad = [], seen = [];
    const alpha = n => { let a = 1; for (; n && n.nodeType === 1; n = n.parentElement) a *= +getComputedStyle(n).opacity; return a; };
    const shown = n => { const s = getComputedStyle(n); return s.visibility === 'visible' && s.display !== 'none' && !(n.checkVisibility && !n.checkVisibility()); };
    // a point outside a box that clips its content is not seen, whatever the rectangle of the link says
    const cut = (n, x, y) => { for (n = n.parentElement; n && n !== document.body; n = n.parentElement) { if (getComputedStyle(n).overflowX === 'visible') continue; const r = n.getBoundingClientRect(); if (x < r.left || x > r.right || y < r.top || y > r.bottom) return true; } return false; };
    const name = n => n ? n.tagName.toLowerCase() + (n.getAttribute('class') ? '.' + n.getAttribute('class').trim().split(/\s+/).join('.') : '') : 'nothing';
    // The rail at the right edge shows a dot until it is touched: its target is the dot, not the hidden label.
    for (const n of document.querySelectorAll('a[href], button, summary')) {
        const r = n.getBoundingClientRect(), x = n.closest('.local-nav') ? r.right - 22 : r.x + r.width / 2, y = r.y + r.height / 2;
        if (r.width < 2 || r.height < 2 || x < 0 || x >= W || y < 0 || y >= H || !shown(n) || alpha(n) < 0.6 || cut(n, x, y)) continue;
        const t = document.elementFromPoint(x, y);
        if (!t || n === t || n.contains(t) || t.contains(n) && t.closest('a, button') === n) continue;
        const bar = t.closest('.site-head');                                             // scrolled under the header
        if (bar && !n.closest('.site-head')) continue;
        if (n.closest('.ev-track') && t.closest('.ev-wheel')) continue;                  // the wheel stacks its cards on purpose
        bad.push(name(n) + ' "' + (n.textContent.trim() || n.getAttribute('aria-label') || '').slice(0, 30) + '" under ' + name(t));
    }
    for (const k in scenes) {
        const n = document.querySelector(scenes[k]); if (!n || !shown(n)) continue;
        const r = n.getBoundingClientRect(), w = n.querySelectorAll('span');
        if (r.top < 0 || r.bottom > H + 1 || r.left < -1 || r.right > W + 1 || alpha(n) < 0.95) continue;
        if (w.length && [...w].some(s => alpha(s) < 0.95)) continue;
        seen.push(k);
    }
    const c = document.querySelector('#lixsa-chat-host'), chat = !!c && shown(c) && alpha(c) > 0.6;
    return { bad, seen, chat, over: document.documentElement.scrollWidth - document.documentElement.clientWidth };
}

// The words that share the window with drawings, and what is drawn over them at this moment.
function clash() {
    const all = q => [...document.querySelectorAll(q)], out = [];
    const alpha = n => { let a = 1; for (; n && n.nodeType === 1; n = n.parentElement) { const s = getComputedStyle(n); if (s.display === 'none' || s.visibility === 'hidden') return 0; a *= +s.opacity; } return a; };
    const box = r => ({ l: r.left, t: r.top, r: r.right, b: r.bottom });
    const words = all('.hero-copy > *, .hero-caption, .caida-a h2, .caida-a p, .caida-b p, .altura, .paseo .pie .kicker, .paseo .pie h2, .paseo .pie h3, .paseo .pie p, .paseo .pie a, .casa-copy h2, .casa-copy p, .falta-copy h2, .falta-copy p, .rotulos li, .lados span, .rampa-copy h2, .rampa-copy .btn, .alto').filter(n => alpha(n) > 0.6);
    const lines = n => { const g = document.createRange(); g.selectNodeContents(n); return [...g.getClientRects()].filter(r => r.width > 2 && r.height > 2).map(box); };
    const head = document.querySelector('.site-head').getBoundingClientRect().bottom, H = innerHeight;
    const drawn = all('.corre, .casa-foto, .sala-fondo > *, .mitad .persona, .reloj').filter(n => alpha(n) > 0.4 && !(n.getBoundingClientRect().width > innerWidth * 1.8)).map(n => ({ n, b: box(n.getBoundingClientRect()) }));
    const cv = document.querySelector('canvas.campana'), front = cv && cv.classList.contains('es-front') && alpha(cv) > 0.4, c = front && cv.getBoundingClientRect();
    const name = n => (n.getAttribute('class') || n.tagName).split(' ')[0] + (n.textContent.trim() ? ' "' + n.textContent.trim().slice(0, 24) + '"' : '');
    const sets = words.map(n => ({ n, ls: lines(n) }));
    for (const { n, ls } of sets) for (const l of ls) {
        const t = Math.max(l.t, head), b = Math.min(l.b, H); if (b - t < 4) continue;
        for (const g of drawn) if (Math.min(l.r, g.b.r) - Math.max(l.l, g.b.l) > 4 && Math.min(b, g.b.b) - Math.max(t, g.b.t) > 4) out.push(name(n) + ' under ' + name(g.n));
        for (const o of sets) if (o.n !== n && !o.n.contains(n) && !n.contains(o.n)) for (const m of o.ls) if (Math.min(l.r, m.r) - Math.max(l.l, m.l) > 4 && Math.min(b, m.b) - Math.max(t, m.t) > 6) out.push(name(n) + ' over ' + name(o.n));
        if (front && !n.closest('.lona')) {      // the parachute is painted: ask its pixels
            const k = cv.width / c.width, x0 = Math.max(l.l, c.left), x1 = Math.min(l.r, c.right), y0 = Math.max(t, c.top), y1 = Math.min(b, c.bottom);
            if (x1 - x0 > 2 && y1 - y0 > 2) {
                const d = cv.getContext('2d').getImageData((x0 - c.left) * k, (y0 - c.top) * k, Math.max(1, (x1 - x0) * k), Math.max(1, (y1 - y0) * k)).data;
                let on = 0; for (let i = 3; i < d.length; i += 4) on += d[i] > 90;
                if (on * 4 / d.length > 0.01) out.push(name(n) + ' under the parachute');
            }
        }
    }
    return [...new Set(out)];
}

(async () => {
    const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium-browser', headless: 'new', args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'] });
    for (const [width, height, touch, letters] of SIZES) {
        const id = width + 'x' + height + (touch ? ' touch' : '') + (letters ? ' letters ' + letters + ' %' : ''), errors = [], ctx = await browser.createBrowserContext(), p = await ctx.newPage();
        try {
            await p.setViewport({ width, height, isMobile: !!touch, hasTouch: !!touch });
            await p.setRequestInterception(true);
            p.on('request', r => /lixsa\.ai/.test(r.url()) ? r.abort() : r.continue());
            p.on('pageerror', e => errors.push(String(e.message || e).slice(0, 160)));
            p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 160)); });
            if (letters) await p.evaluateOnNewDocument(z => document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = 'html { font-size: ' + z + '% !important }'; document.head.appendChild(s); }), letters);
            await p.goto(BASE + (process.env.PAGE || '/'), { waitUntil: 'load', timeout: 60000 });
            await p.evaluate(() => {
                document.documentElement.style.scrollBehavior = 'auto';
                const c = document.createElement('div'); c.id = 'lixsa-chat-host'; document.body.appendChild(c);
                c.attachShadow({ mode: 'open' }).innerHTML = '<div class="lixsa-webchat" style="position:fixed;right:0;bottom:0;width:64px;height:64px;z-index:1000"><button type="button" aria-label="Chat" style="position:absolute;right:24px;bottom:24px;width:64px;height:64px;border-radius:50%;background:#a30006"></button></div>';
            });
            await new Promise(r => setTimeout(r, 3500));                                  // the arrival is over
            const max = await p.evaluate(() => document.documentElement.scrollHeight - innerHeight), step = Math.round(height * 0.25);
            const covered = {}, seen = {}, mixed = {}; let over = 0, chat = 0;
            for (let y = 0; ; y = Math.min(max, y + step)) {
                await p.evaluate(y => { scrollTo(0, y); return new Promise(done => { const t0 = performance.now(); (function f() { const s = window.Elevate && Elevate.scroll, t = performance.now() - t0; if (t > 1500 || t > 90 && (!s || Math.abs(s.smoothY - scrollY) < 1)) setTimeout(done, 260); else requestAnimationFrame(f); })(); }); }, y);
                const r = await p.evaluate(look, SCENES);
                r.bad.forEach(b => { (covered[b] = covered[b] || []).push(y); }); r.seen.forEach(k => { seen[k] = (seen[k] || 0) + 1; });
                (await p.evaluate(clash)).forEach(b => { (mixed[b] = mixed[b] || []).push(y); });
                over = Math.max(over, r.over); chat += r.chat ? 1 : 0;
                if (y >= max) break;
            }
            const list = Object.keys(covered);
            check(!errors.length, id + ': no error on the page', errors.slice(0, 3));
            check(!list.length, id + ': every visible link and button is on top at its centre', list.slice(0, 8).map(k => k + ' at y ' + covered[k][0] + '-' + covered[k].slice(-1)[0]).join('; '));
            const mess = Object.keys(mixed), wide = await p.evaluate(() => innerWidth);
            if (width < 768) check(!mess.length, id + ': no words with a drawing over them', mess.slice(0, 8).map(k => k + ' at y ' + mixed[k][0] + '-' + mixed[k].slice(-1)[0]).join('; ') + (mess.length > 8 ? '; and ' + (mess.length - 8) + ' more' : ''));
            check(wide === width, id + ': the page is as wide as the phone', wide);
            check(over <= 0, id + ': no sideways overflow', over + ' px');
            const miss = Object.keys(SCENES).filter(k => !seen[k]);
            check(!miss.length, id + ': every scene was seen whole', miss.join(', '));
            const still = await p.evaluate(() => document.documentElement.dataset.mtQuieta || (document.documentElement.classList.contains('el-reduced') ? 'low window' : ''));
            console.log('INFO ' + id + ': ' + (still ? 'still page (' + still + ')' : 'staged'));
            if (!still) check((seen['fall: quote'] || 0) >= 3, id + ': the quote holds for half a screen', (seen['fall: quote'] || 0) + ' stops of 0.25');
            check(chat >= 3, id + ': the chat can be reached somewhere', chat + ' stops');
            const key = await p.evaluate(async () => {
                const c = document.querySelector('#lixsa-chat-host'), b = c.shadowRoot.querySelector('button'), s = document.querySelector('#multicasa');
                scrollTo(0, s.getBoundingClientRect().top + scrollY + innerHeight * 3); await new Promise(r => setTimeout(r, 900));
                b.focus(); await new Promise(r => setTimeout(r, 500));
                return c.shadowRoot.activeElement === b && +getComputedStyle(c).opacity > 0.9;
            });
            check(key, id + ': the chat takes the keyboard focus in the middle of a scene, and shows');
        } catch (e) { check(false, id + ': the walk could not finish', String(e.message || e).slice(0, 200)); }
        await ctx.close();
    }
    await browser.close();
    console.log(failed ? failed + ' failed' : 'all pass');
    process.exit(failed ? 1 : 0);
})().catch(e => { console.log('FAIL the browser did not start (' + String(e.message || e).slice(0, 200) + ')'); process.exit(1); });
