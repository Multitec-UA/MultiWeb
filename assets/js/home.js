/* home.js: the performance of the home page.
 *
 * One object does everything: the red parachute. It is drawn on ONE fixed canvas by one function
 * whose shape goes from a side view (t = 0) to the Multitec hexagon seen from below (t = 1), then
 * grows until it covers the screen, and from then on the same canvas sits BEHIND the page and is
 * the cloth ceiling of the Multicasa. Nothing here holds content: with this file absent, or with
 * reduced motion, home.css shows a still drawing of every scene instead.
 *
 *   pose()     where the canopy is, read from the scroll only (scrub both ways, no state)
 *   wind       springs moved by the pointer, a touch, or the speed of the scroll
 *   cloth()    draws it
 *   walk()     the crew: a figure stands in its doorway, reaches its slot, and runs
 *   sala()     under the cloth: the room, then the two halves of the crowd that hold the hem
 *   carry()    the way back: somebody brings the canopy, rolled up, along the plain bands
 *   launch()   the last scene: the canopy goes into the next rocket, and it leaves
 *
 * Speed: the scenes that hold many figures carry data-el-quiet, so the engine writes no inherited
 * custom property on them; everything is a transform or an opacity set here, only when it changes.
 */
(function (d, w) {
    'use strict';
    var E = w.Elevate, html = d.documentElement;
    var cv = d.querySelector('canvas.campana');
    if (!E || !cv || !cv.getContext) { return; }

    var $ = function (s) { return d.querySelector(s); };
    var clamp = function (x, a, b) { return x < a ? a : x > b ? b : x; };
    var mix = function (a, b, t) { return a + (b - a) * t; };
    var ramp = function (x, a, b) { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
    var PI = Math.PI;

    E.on('ready', function () {
        var ctx = cv.getContext('2d'), W = 0, H = 0, D = 1, phone = false;
        var hero = $('#home'), about = $('#about'), walkEl = $('#activities'), casa = $('#multicasa'), join = $('#inscription'), ramp3 = $('.rampa'), events = $('#events'), ground = $('.tierra');
        var campus = $('.campus'), sky = $('.cielo'), altN = $('.altura-n'), alt = $('.altura'), clock = $('.reloj'), shade = $('.sombra');
        var panels = [].slice.call(d.querySelectorAll('.paseo .el-panel'));
        var pies = panels.map(function (p) { return { box: p.querySelector('.pie'), text: p.querySelector('.pie-in') || p.querySelector('.pie') }; });
        var runners = [].slice.call(d.querySelectorAll('.corre'));
        var S = function (el) { return E.scenes.get(el); };
        var P = function (el) { var s = S(el); return s ? s.p : 0; };
        var all = function (q) { return [].slice.call(d.querySelectorAll(q)); };
        // write a style only when it changes
        function put(el, k, v) { var c = el.__p || (el.__p = {}); if (c[k] !== v) { c[k] = v; el.style[k] = v; } }
        function t3(el, x, y, more) { put(el, 'transform', 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)' + (more || '')); }
        function flag(el, name, on) { var k = '__' + name; if (el[k] !== on) { el[k] = on; el.classList.toggle(name, on); } }
        if (E.env.reduced) { html.classList.add('mt-go'); }

        // ------------------------------------------------------------------ sizes
        // "Phone" is what home.css calls a phone, by width alone. The engine also counts a tablet held upright
        // as one; asking the engine here once left two of five people without a place and stopped the canvas.
        var narrow = w.matchMedia('(max-width: 767px)'), LOW = 780, FULL = 0, short = false;      // LOW: the same number as the low-window block of home.css
        var topEvents = 0, topGround = 0, unit = 1, altW = 0, room = 0, tall = false, gk = 0.76, dist3 = 1, copy = $('.hero-copy'), caption = $('.hero-caption'), headH = 64, copyR = 0, quoteL = 0, quote = $('.caida-b');
        // how far to the right the words of the hero really reach (their box is wider than they are)
        function inkRight() {
            var x = 0, l = copy.getBoundingClientRect().left;
            [].forEach.call(copy.children, function (n) { var r = d.createRange(); r.selectNodeContents(n); x = Math.max(x, r.getBoundingClientRect().right - l); });
            return x;
        }
        function docTop(el) { var y = 0; while (el) { y += el.offsetTop; el = el.offsetParent; } return y; }
        function size() {
            if (E.env.reduced) { return; }       // the still page is composed by home.css alone
            W = html.clientWidth; H = w.innerHeight; phone = narrow.matches; tall = !phone && W < 996 && H > W; short = phone && H < 700; gk = phone ? (short ? 0.66 : 0.72) : H < LOW ? 0.69 : 0.76;
            // a phone's URL bar changes innerHeight; the canvas covers the tallest viewport
            cv.style.width = cv.style.height = ''; FULL = Math.max(H, cv.clientHeight || 0); box.on = -1; box.low = false; wall.ok = false;
            paths.forEach(function (q) { q.top = docTop(q.n); q.h = q.n.offsetHeight; q.u = q.f.getBoundingClientRect().width / 112 || 1; }); room = docTop(copy) - headH - 14; topEvents = docTop(events); topGround = docTop(ground);
            copyR = phone || tall ? 0 : docLeft(copy) + inkRight(); quoteL = phone || tall ? 0 : docLeft(quote);
            altW = alt ? alt.offsetWidth : 0; measure(); placeCaption(); crowd(); lastY = -1; lastKey = ''; judge(); wake();
        }

        // Is there room on this phone for the words AND the drawings? The stages are laid out in parts of the window
        // and the words in letters, so a small phone, or large letters in the phone's settings, puts one on top of the
        // other (Triny, 2026-12-24: "se solapan animaciones con texto y no se puede leer"). Asked of the layout itself,
        // never of a list of phones: when one line does not fit, the reader gets the still page, where nothing overlaps.
        function low(q) { var n = $(q); return n ? n.offsetTop + n.offsetHeight : 0; }
        function crampedBy() {
            var h = html.clientHeight, rr = clamp(room / 2.72, 40, W * 0.36), hang = h * 0.25 + rr * 0.77 + Math.min(h * 0.115, rr * 0.88) * 1.2;      // hang: where the rocket under the canopy ends
            var hall = $('.sala'), r3 = hall.offsetWidth / 1440, bad = [];
            if (html.scrollWidth > html.clientWidth + 1) { bad.push('width'); }
            if (room < 104) { bad.push('hero'); }
            if ($('.caida-a').offsetTop < hang) { bad.push('fall'); }
            if (quote.offsetTop < hang + (alt ? alt.offsetHeight : 0) * 0.8) { bad.push('quote'); }
            if (pies.some(function (p) { return p.box && p.box.offsetTop + p.box.offsetHeight > h + 2; })) { bad.push('captions'); }
            if (low('.casa-copy') > hall.offsetTop - 398 * r3) { bad.push('room'); }      // 398: the top of the tallest thing in .sala-fondo
            if (all('.rotulos li').some(function (n) { return hall.offsetTop + n.offsetTop + n.offsetHeight > h + 2; })) { bad.push('labels'); }
            if (low('.falta-copy') > h * HEM - 10) { bad.push('crowd'); }
            if (all('.lados span').some(function (n) { return n.scrollWidth > n.clientWidth + 14; })) { bad.push('gifts'); }
            if (low('.rampa-copy') > $('.alto').offsetTop) { bad.push('launch'); }
            return bad;
        }
        // Asked until the page has loaded with its fonts, and again when the width changes; not when only the height
        // does: a keyboard that opens for the chat must not turn the page into another one under the reader.
        var settled = false, judgedW = 0, cramped = false;
        function judge() {
            if (!phone || E.env.reduced || !html.classList.contains('el-ready') || settled && judgedW === W) { return; }
            judgedW = W; var bad = crampedBy();
            if (bad.length) { cramped = true; html.setAttribute('data-mt-quieta', bad.join(' ')); E.setReduced(true); }
        }

        // The canvas is only as large as what is on it. While the canopy hangs in the sky that is a small box
        // that travels with it (a full-screen canvas has to be copied to the screen whole, on every frame);
        // from the moment it turns into the hexagon it is the whole window.
        // On a machine that cannot keep up (three slow frames in a row, measured) the full-window cloth is drawn with
        // fewer pixels while the page moves, and sharp again as soon as it rests.
        var box = { on: -1, x: 0, y: 0, w: 0, h: 0, low: false }, pace = 0.016, poor = false, moving = false;
        function frameBox() {
            var small = arrived && !o.back && o.f === 0 && o.look === 0, on = small ? 1 : o.f > 0 || o.back ? 2 : 0;
            if (on === 1) {
                var R = o.R * 1.42 + 24, L = o.L, cl = o.R * o.cord, x0 = o.x + o.wx - R - L * 0.3, x1 = o.x + o.wx + R + L * 0.3, y0 = o.y + o.wy - o.R * 1.75 - 12, y1 = o.y + o.wy + cl * 1.02 + L * 1.2 + 12;
                if (o.held > 0) { x0 = Math.min(x0, crewX - L * 0.6); x1 = Math.max(x1, crewX + L * 0.7); y1 = Math.max(y1, crewY + L * 0.6); }
                x0 = Math.floor(clamp(x0, 0, W)); y0 = Math.floor(clamp(y0, 0, FULL)); x1 = clamp(x1, 0, W); y1 = clamp(y1, 0, FULL);
                var nw = x1 - x0, nh = y1 - y0;
                if (box.on !== 1 || nw > box.w || nh > box.h || nw * nh < box.w * box.h * 0.45) {
                    box.w = Math.min(W, Math.ceil(nw * 1.08 / 32) * 32); box.h = Math.min(FULL, Math.ceil(nh * 1.08 / 32) * 32);
                    D = Math.min(w.devicePixelRatio || 1, 1.6); fit();
                }
                box.x = Math.max(0, Math.min(x0, W - box.w)); box.y = Math.max(0, Math.min(y0, FULL - box.h));
            } else if (box.on !== on || box.low !== (poor && moving && on === 2)) {
                box.low = poor && moving && on === 2; box.x = box.y = 0; box.w = W; box.h = FULL;
                D = Math.min(w.devicePixelRatio || 1, on === 2 ? 1.25 : 1.6) * (box.low ? 0.6 : 1); fit();      // cloth from edge to edge has no fine lines
            }
            box.on = on; put(cv, 'transform', on === 1 ? 'translate3d(' + box.x + 'px,' + box.y + 'px,0)' : 'none');
        }
        function fit() {
            cv.width = Math.round(box.w * D); cv.height = Math.round(box.h * D);
            cv.style.width = box.w === W ? '' : box.w + 'px'; cv.style.height = box.h === FULL ? '' : box.h + 'px'; lastKey = '';
        }

        // ------------------------------------------------------------------ the arrival (in time)
        // The rocket climbs, tips over, the canopy snaps open and that jolt drops the headline.
        var born = 0, arrived = false, armed = !E.env.reduced && !(w.scrollY > 40) && !(location.hash.length > 1 && location.hash !== '#home');
        function go() { html.classList.add('mt-go'); }
        function skip() { if (!arrived) { arrived = true; go(); wake(); } }
        if (!armed) { arrived = true; go(); }
        ['wheel', 'keydown', 'pointerdown', 'touchstart'].forEach(function (e) { w.addEventListener(e, skip, { passive: true, once: true }); });

        // ------------------------------------------------------------------ the pose, from the scroll
        var o = {};
        function pose() {
            var y = E.scroll.smoothY != null ? E.scroll.smoothY : w.scrollY;
            var h = clamp(y / H, 0, 1), p1 = P(about), p2 = P(walkEl), sc3 = S(casa), T = sc3 ? P(casa) * sc3.dist / H : 0;      // T: screens scrolled inside scene 3
            var heroR = phone ? clamp(room / 2.72, 40, W * 0.36) : Math.min(W * 0.175, H * 0.33);
            var walkR = phone ? Math.min(W * 0.2, H * 0.11) : Math.min(W * 0.108, H * 0.163);
            var hexR = phone ? W * 0.425 : Math.min(H * 0.36, W * 0.4);
            var a = ramp(p1, 0.24, 0.4), g = ramp(p1, 0.74, 0.98), c = ramp(p2, 0.79, 0.88), l = ramp(p2, 0.885, 1);
            var hx = phone ? 0.5 : 0.765, sx = phone ? 0.42 : tall ? 0.5 : 0.29, wx = phone ? 0.64 : 0.62;
            o.x = W * mix(mix(mix(hx, sx, a), wx, g), 0.5, l);
            o.y = H * mix(mix(mix(phone ? (headH + 10 + heroR * 0.95) / H : tall ? 0.33 : 0.4, phone ? 0.25 : tall ? 0.27 : 0.42, a), phone ? 0.2 : 0.232, g), phone ? 0.44 : 0.43, l);
            o.y += H * (phone ? 0.075 : 0.085) * c * (1 - l);
            o.R = mix(mix(mix(heroR, heroR * 0.94, a), walkR, g), hexR, l);
            o.t = mix(0.17 + 0.05 * Math.sin(p1 * 9), 1, l);
            o.rot = 0.34 * Math.sin(PI * ramp(p1, 0.62, 0.99)) - 0.1 * Math.sin(PI * a) + 0.05 * Math.sin(p2 * 40) * (1 - l);
            o.cord = mix(phone ? 0.82 : 1.05, 1.3, g); o.L = phone ? Math.min(H * 0.115, heroR * 0.88) : H * mix(0.135, 0.112, g);
            o.held = c; o.look = l; o.T = T; o.p1 = p1; o.p2 = p2; o.h = h; o.hexR = hexR;
            // the flood
            var f = clamp((T - 1) / 0.9, 0, 1); f = f * f * (3 - 2 * f); f = f * f * (1.6 - 0.6 * f);
            o.f = f;
            o.R = mix(o.R, 1.32 * Math.hypot(W, FULL) / 2 / 0.866, f);
            o.y = mix(o.y, H * 0.5, Math.sqrt(f));
            o.back = T >= 1.905;
            o.k = ramp(T, 1.92, 2.45);                        // the tent: hands lift the cloth
            o.lamp = ramp(T, 2.45, 2.7);
            o.come = ramp(T, 3.6, 4.55);                      // the crowd walks in and holds the hem
            var ev = clamp((y - topEvents + H) / H, 0, 1);
            o.screen = ramp(ev, 0.12, 0.62);                  // they leave: the cloth behind them is a screen
            o.left = sc3 ? Math.max(0, y - sc3.top - sc3.dist) : 0;      // how far the held scene has scrolled away
            o.gone = y > topGround + 60;
            o.y0 = y;
        }

        // ------------------------------------------------------------------ the wind
        var pt = { x: 0, y: 0, on: 0 }, sp = { lean: 0, vl: 0, sway: 0, vs: 0, dx: 0, vx: 0, dy: 0, vy: 0, gust: 0, bx: 0, by: 0, ba: 0, pull: 0, vp: 0, want: 0 };
        var lastP = { x: 0, y: 0 };
        function finger(e) {
            var t = e.touches && e.touches[0];
            if (!t) { pt.on = 0; return; }
            if (pt.on) { sp.vl += clamp((t.clientX - pt.x) * 0.012, -0.5, 0.5); }
            pt.x = t.clientX; pt.y = t.clientY; pt.on = 1; wake();
        }
        w.addEventListener('touchstart', finger, { passive: true });
        w.addEventListener('touchmove', finger, { passive: true });
        w.addEventListener('touchend', function () { pt.on = 0; }, { passive: true });
        w.addEventListener('pointermove', function (e) {
            if (e.pointerType === 'touch') { return; }
            var dx = e.clientX - pt.x, dy = e.clientY - pt.y;
            if (pt.on) { sp.vl += clamp(dx * 0.006, -0.35, 0.35); sp.vy += clamp(dy * 0.5, -30, 30); }
            pt.x = e.clientX; pt.y = e.clientY; pt.on = 1; wake();
        }, { passive: true });
        d.addEventListener('pointerleave', function () { pt.on = 0; });
        function wind(dt) {
            // a push away from the hand, strongest when it is close, never gone while it is there
            var tl = 0, tx = 0, ty = 0;
            if (pt.on && !o.back) {
                var ex = o.x - pt.x, ey = (o.y - o.R * 0.4) - pt.y, dist = Math.hypot(ex, ey) || 1, k = 1 / (1 + Math.pow(dist / (o.R * 1.6), 2));
                tl = clamp(ex / (o.R * 1.2), -1, 1) * (0.1 + 0.42 * k) * (1 - o.f);
                tx = clamp(ex / dist, -1, 1) * o.R * (0.1 + 0.42 * k) * (1 - o.f); ty = clamp(ey / dist, -1, 1) * o.R * (0.05 + 0.16 * k) * (1 - o.f);
            }
            var v = clamp((E.scroll.v || 0) / 2600, -1, 1); tl += v * 0.16 * (1 - o.f); ty -= v * o.R * 0.1 * (1 - o.look);
            sp.vl += ((tl - sp.lean) * 34 - sp.vl * 4.6) * dt; sp.lean += sp.vl * dt;
            sp.vx += ((tx - sp.dx) * 26 - sp.vx * 6) * dt; sp.dx += sp.vx * dt;
            sp.vy += ((ty - sp.dy) * 26 - sp.vy * 6) * dt; sp.dy += sp.vy * dt;
            sp.vs += ((-sp.lean * 1.1 - o.rot * 0.8 - sp.sway) * 14 - sp.vs * 1.5) * dt; sp.sway += sp.vs * dt;
            var on = pt.on && o.f > 0.6 ? 1 : 0, pl = sp.pull;
            sp.vp += ((sp.want - pl) * 46 - sp.vp * 11) * dt; sp.pull = clamp(pl + sp.vp * dt, 0, 1.06);
            // people hold it now: the hexagon still breathes, but it no longer flies about
            var held = 1 - 0.8 * ramp(o.T, 0, 0.3) * (1 - o.f);
            sp.ba += (on - sp.ba) * Math.min(1, dt * 5);
            if (sp.ba < 0.03) { sp.bx = pt.x; sp.by = pt.y; }
            sp.bx += (pt.x - sp.bx) * Math.min(1, dt * 9); sp.by += (pt.y - sp.by) * Math.min(1, dt * 9);
            var wx = sp.dx * held, half = o.R * 1.03;
            // the hand may push the canopy about, but never over the words beside it
            if (copyR && o.h < 1) { wx = clamp(wx, Math.min(0, copyR + 14 - (o.x - half)), Math.max(0, Math.min(44, W - 12 - o.x - half))); }
            if (quoteL && o.p1 > 0.3 && o.p1 < 0.76) { wx = Math.min(wx, Math.max(0, quoteL - 14 - (o.x + half))); }
            o.wx = wx; o.wy = sp.dy * held * (o.T > 0 ? 0.5 : 1);
            return Math.abs(sp.want - sp.pull) * 4 + Math.abs(sp.vl) + Math.abs(sp.vs) + (Math.abs(sp.vx) + Math.abs(sp.vy)) / 60 + Math.abs(on - sp.ba) * 2 + (Math.abs(pt.x - sp.bx) + Math.abs(pt.y - sp.by)) * sp.ba / 60;
        }

        // ------------------------------------------------------------------ the cloth
        var C = { R: [163, 0, 6], L: [219, 0, 8], D: [99, 0, 4], K: [51, 0, 2], F: [255, 58, 65], G: [246, 246, 246], I: [30, 33, 33], M: [124, 132, 132] };
        function rgb(a, b, t) { t = t || 0; b = b || a; return 'rgb(' + Math.round(mix(a[0], b[0], t)) + ',' + Math.round(mix(a[1], b[1], t)) + ',' + Math.round(mix(a[2], b[2], t)) + ')'; }
        function rgba(a, al) { return 'rgba(' + a[0] + ',' + a[1] + ',' + a[2] + ',' + al + ')'; }
        var HX = [0, 1, 2, 3, 4, 5, 6].map(function (i) { return [Math.cos(i * PI / 3), Math.sin(i * PI / 3)]; });
        var bumps = [], time = 0, open = 1, tent = [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]], tentA = [0, 0];

        function setTent() {
            var side = 0.7, low = 0.8;
            var q = [[1.12, side], [0.8, low], [0.2, low], [-0.12, side], [-0.35, -0.7], [1.35, -0.7], [1.12, side]];
            for (var i = 0; i < 7; i++) { tent[i][0] = q[i][0] * W; tent[i][1] = q[i][1] * H; }
            tentA[0] = W * 0.5; tentA[1] = -H * 0.06;
            setHem();
        }
        // The hem is one line across the screen, kept in a table that is filled once per frame. With nobody
        // there it lies on the floor in three folds; every hand that arrives lifts it, and between two
        // hands it sags with the distance, so the widest gap, the one over the button, hangs lowest.
        var HN = 72, hem = new Float32Array(HN + 1), hands = [], hemA = -0.16, hemB = 1.32;
        function rest(u) { var t = u < 0.2 ? (u + 0.12) / 0.32 : u < 0.8 ? (u - 0.2) / 0.6 : (u - 0.8) / 0.32; return H * ((phone ? 0.73 : 0.79) - 0.05 * Math.abs(Math.sin(PI * clamp(t, 0, 1)))); }
        function setHem() {
            var n = hands.length, j = 0, pull = ramp(sp.pull, 0.45, 1);
            for (var k = 0; k <= HN; k++) {
                var u = hemA + hemB * k / HN, x = u * W, y = rest(u);
                if (n) {
                    while (j < n && hands[j].x < x) { j++; }
                    var a = hands[j - 1], b = hands[j], h;
                    if (!a) { h = b.y + (b.x - x) * 0.25; } else if (!b) { h = a.y + (x - a.x) * 0.25; } else {
                        var gap = b.x - a.x, q = (x - a.x) / gap, sag = H * 0.62 * (1 - Math.exp(-Math.pow(gap / W / (phone ? 0.62 : 0.5), 2)));
                        if (a.inner && b.inner) { sag = sag * (1 - 0.94 * pull) + 0; h = mix(a.y, b.y, q) + 4 * q * (1 - q) * sag + pull * H * 0.012 * Math.abs(Math.sin(2 * PI * q)); } else { h = mix(a.y, b.y, q) + 4 * q * (1 - q) * sag; }
                    }
                    y = Math.min(y - o.left, h);
                }
                hem[k] = o.drop ? y + H * 1.7 : y;
            }
        }
        function hemY(x) { var g = clamp((x / W - hemA) / hemB, 0, 0.9999) * HN, k = g | 0; return mix(hem[k], hem[k + 1], g - k); }
        // The rim of the hexagon where five people hold it: up at each hand, down between two of them. The same
        // sums as pnt(), at the hem: a hand put here is on the cloth whatever its size and its folds.
        var grips = [];
        function rim(x) {
            var X = (x - o.x - o.wx) / o.R, a = Math.abs(X), k = a <= 0.5 ? 1 : 1 - clamp((a - 0.5) * 2, 0, 1) * 0.6;
            var an = (a <= 0.5 ? 1.5 - X : X > 0 ? 2 - 2 * a : 1 + 2 * a) * PI / 3, am = o.f > 0 ? 0.045 * o.R * Math.sin(PI * clamp(o.f * 1.15, 0, 1)) : 0;
            return o.y + o.wy + 0.866 * o.R - Math.max(0, a - 0.5) * 1.732 * o.R + wave(x) * k + am * Math.cos(4 * an + 5 - o.T * 14);
        }
        function wave(x) {
            var n = grips.length; if (!n || o.f >= 1) { return 0; }
            var j = 0; while (j < n && grips[j].x < x) { j++; }
            var a = grips[j - 1], b = grips[j], e = o.hexR * 0.22;
            if (!a) { return b.up * clamp(1 - (b.x - x) / e, 0, 1); } if (!b) { return a.up * clamp(1 - (x - a.x) / e, 0, 1); }
            var q = (x - a.x) / (b.x - a.x); return mix(a.up, b.up, q) + 4 * q * (1 - q) * o.hexR * 0.035 * o.grab;
        }
        // The point of gore i, s across it (0..1), v from the apex (0) to the hem (1).
        var out = [0, 0];
        function pnt(i, s, v) {
            var a = HX[i], b = HX[i + 1], qx = mix(a[0], b[0], s), qy = mix(a[1], b[1], s);
            var sn = Math.sin(v * PI / 2), cs = Math.cos(v * PI / 2), t = o.t, q = 1 - t;
            var arch = Math.sin(PI * s) * v * v * v * v;
            var rr = sn * o.R * open * (1 + 0.05 * Math.sin(PI * s) * sn * q);
            var X = qx * rr, Y = qy * rr * t - (cs + 0.1 * arch) * o.R * 0.92 * q * mix(1.5, 1, open);
            // the wind leans the crown more than the hem, and fills the side it blows from
            X += sp.lean * o.R * 0.55 * cs * q + sp.lean * o.R * 0.1 * t * v; Y += sp.lean * o.R * 0.16 * qx * sn * q;
            var r0 = o.rot * q + sp.lean * 0.35 * q, cr = Math.cos(r0), sr = Math.sin(r0);
            var x = o.x + o.wx + X * cr - Y * sr, y = o.y + o.wy + X * sr + Y * cr;
            if (o.grab > 0 && i < 3 && v > 0.5 && o.k === 0) { y += wave(x) * Math.pow(v, 9) * (i === 1 ? 1 : v > 0.9 ? 1 - Math.abs((i ? 1 - s : s)) * 0.6 : 0.6); }
            if (o.f > 0 && o.k < 1) {       // cloth in the air: the folds travel
                var am = 0.045 * o.R * Math.sin(PI * clamp(o.f * 1.15, 0, 1)) * v;
                var an = (i + s) * PI / 3; x += am * Math.sin(5 * an + v * 4 - o.T * 17); y += am * Math.cos(4 * an + v * 5 - o.T * 14);
            }
            if (o.k > 0) {
                var rx = mix(tent[i][0], tent[i + 1][0], s), ry = i < 3 ? hemY(rx) : mix(tent[i][1], tent[i + 1][1], s);
                var tx = mix(tentA[0], rx, v), ty = mix(tentA[1], ry, v) + Math.sin(PI * v) * H * 0.05;
                x = mix(x, tx, o.k); y = mix(y, ty, o.k);
            }
            for (var n = 0; n < bumps.length; n++) {
                var B = bumps[n], ex = x - B.x, ey = y - B.y, g = Math.exp(-(ex * ex + ey * ey) / (B.r * B.r)) * B.a;
                x += ex * 0.75 * g; y += ey * 0.75 * g - B.r * 0.42 * g;
            }
            out[0] = x; out[1] = y;
        }
        function path(i, s0, s1, N) {
            var k; ctx.beginPath();
            for (k = 0; k <= N; k++) { pnt(i, s0(k / N), k / N); if (k) { ctx.lineTo(out[0], out[1]); } else { ctx.moveTo(out[0], out[1]); } }
            var a = s0(1), b = s1(1), M = i < 3 && (o.k > 0 || o.grab > 0) ? Math.max(3, Math.round(Math.abs(b - a) * 34)) : Math.max(2, Math.round(Math.abs(b - a) * 10));
            for (k = 1; k < M; k++) { pnt(i, mix(a, b, k / M), 1); ctx.lineTo(out[0], out[1]); }
            for (k = N; k >= 0; k--) { pnt(i, s1(k / N), k / N); ctx.lineTo(out[0], out[1]); }
            ctx.closePath();
        }
        var zero = function () { return 0; }, one = function () { return 1; };
        function area(i) { pnt(i, 0, 0.02); var ax = out[0], ay = out[1]; pnt(i, 0, 1); var bx = out[0], by = out[1]; pnt(i, 1, 1); return (bx - ax) * (out[1] - ay) - (by - ay) * (out[0] - ax); }

        function gore(i, inside, dark) {
            if (o.k >= 1 && i === 4) { return; }      // the back of the tent is above the screen
            var N = o.k >= 1 && !bumps.length ? 6 : o.f > 0 || o.k > 0 ? 14 : 9, flat = o.t, base, lit;
            var lona = dark && o.back;
            if (inside) { base = lona ? C.D : C.R; } else { base = i % 2 ? C.R : C.L; }
            pnt(i, 0.5, 0); var ax = out[0], ay = out[1]; pnt(i, 0.5, 1);
            var g = ctx.createLinearGradient(ax, ay, out[0], out[1]);
            if (inside) {
                // seen from below: dark while it is a dome, and the light comes through as it flattens
                var deep = clamp((1 - flat) * 1.3, 0, 1) * (1 - o.k);
                lit = lona ? C.R : C.L;
                var turn = [0.1, 0.34, 0.2, 0.02, 0.26, 0.4][i] * (0.35 + 0.65 * Math.max(o.f, o.k));
                g.addColorStop(0, rgb(rgbMix(base, lit, turn + 0.12), C.K, deep * 0.7));
                g.addColorStop(0.62, rgb(rgbMix(base, lit, turn * 0.5), C.K, deep * 0.75));
                g.addColorStop(1, rgb(rgbMix(base, lona ? C.K : C.D, 0.12 + 0.42 * o.k), C.K, deep * 0.55));
            } else {
                g.addColorStop(0, rgb(base, C.F, 0.28)); g.addColorStop(0.55, rgb(base)); g.addColorStop(1, rgb(base, C.D, 0.42));
            }
            if (flat > 0.2 && flat < 0.99) {      // half way over, the crown stands proud of the rim: fill it in bands
                ctx.fillStyle = ctx.strokeStyle = g; ctx.lineWidth = 1;
                for (var b = 0; b < N; b++) { ctx.beginPath(); pnt(i, 0, b / N); ctx.moveTo(out[0], out[1]); pnt(i, 1, b / N); ctx.lineTo(out[0], out[1]); pnt(i, 1, (b + 1) / N); ctx.lineTo(out[0], out[1]); pnt(i, 0, (b + 1) / N); ctx.lineTo(out[0], out[1]); ctx.closePath(); ctx.fill(); ctx.stroke(); }
            }
            path(i, zero, one, N); ctx.fillStyle = g; ctx.fill();
            // folds: a shadow and, beside it, the light on its edge
            var big = Math.max(o.f, o.k), F = big > 0 ? [0.2, 0.42, 0.63, 0.83] : [0.3, 0.68];
            for (var n = 0; n < F.length; n++) {
                var c = F[n], wd = (big > 0 ? 0.052 : 0.07) * (n % 2 ? 1 : 0.7), wob = 0.02 * Math.sin(i * 2 + n * 3 + o.T * 6) * big;
                (function (c, wd) {
                    path(i, function (v) { return c - wd * v; }, function (v) { return c + wd * v * 0.4; }, N);
                    ctx.fillStyle = rgba(lona ? C.K : inside ? C.D : C.D, inside ? 0.2 + 0.34 * big : 0.3); ctx.fill();
                    path(i, function (v) { return c + wd * v * 0.4; }, function (v) { return c + wd * v * 1.5; }, N);
                    ctx.fillStyle = rgba(lona ? C.R : C.F, inside ? 0.1 + 0.16 * big : 0.24); ctx.fill();
                })(c + wob, wd);
            }
            // the seam
            ctx.beginPath(); for (var k = 0; k <= N; k++) { pnt(i, 0, k / N); if (k) { ctx.lineTo(out[0], out[1]); } else { ctx.moveTo(out[0], out[1]); } }
            ctx.lineWidth = Math.max(1.2, o.R * 0.006) * (1 + o.k); ctx.strokeStyle = rgba(lona ? C.K : C.D, 0.9); ctx.stroke();
            ctx.lineWidth *= 0.4; ctx.strokeStyle = rgba(lona ? C.R : C.F, 0.35 + 0.3 * big); ctx.stroke();
        }
        function rgbMix(a, b, t) { t = clamp(t, 0, 1); return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]; }
        // A soft light. Each colour is painted once, small, and stretched: a gradient worked out for every pixel of
        // the window, three times per frame, was the dearest line of this file.
        var lights = {};
        function glow(x, y, r, col, al) {
            var k = col.join(), c = lights[k];
            if (!c) {
                c = lights[k] = d.createElement('canvas'); c.width = c.height = 96; var g2 = c.getContext('2d'), g = g2.createRadialGradient(48, 48, 0, 48, 48, 48);
                g.addColorStop(0, rgba(col, 1)); g.addColorStop(0.5, rgba(col, 0.42)); g.addColorStop(1, rgba(col, 0)); g2.fillStyle = g; g2.fillRect(0, 0, 96, 96);
            }
            var was = ctx.globalAlpha; ctx.globalAlpha = was * clamp(al, 0, 1); ctx.drawImage(c, x - r, y - r, 2 * r, 2 * r); ctx.globalAlpha = was;
        }
        function mark(al) {
            // the white mark of the imagotipo: three joined nodes, only when the shape is exact
            var r = o.R; ctx.save(); ctx.translate(o.x + o.wx, o.y + o.wy); ctx.globalAlpha = al; ctx.fillStyle = rgb([255, 255, 255]);
            // one single shape, or the joints show through each other while it fades
            var N = [[-0.332, 0, 0.2], [0.274, -0.446, 0.162], [0.259, 0.461, 0.16]]; ctx.beginPath();
            for (var k = 0; k < 3; k++) { var q = N[k]; ctx.moveTo((q[0] + q[2]) * r, q[1] * r); ctx.arc(q[0] * r, q[1] * r, q[2] * r, 0, 2 * PI); ctx.closePath(); }
            for (k = 1; k < 3; k++) { var a = N[0], b = N[k], dx = b[0] - a[0], dy = b[1] - a[1], f = 0.0575 / Math.hypot(dx, dy), nx = dy * f, ny = -dx * f; ctx.moveTo((a[0] + nx) * r, (a[1] + ny) * r); ctx.lineTo((b[0] + nx) * r, (b[1] + ny) * r); ctx.lineTo((b[0] - nx) * r, (b[1] - ny) * r); ctx.lineTo((a[0] - nx) * r, (a[1] - ny) * r); ctx.closePath(); }
            ctx.fill();
            ctx.restore();
        }
        function rocket(x, y, a, L) {
            // Lucentum: a slim black tube, MULTITEC in red down its side, an orange-red nose. Origin: the nose tip.
            var b = L * 0.13; ctx.save(); ctx.translate(x, y); ctx.rotate(a);
            ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(-b / 2, L * 0.2); ctx.lineTo(b / 2, L * 0.2); ctx.lineTo(b / 2, L * 0.86); ctx.lineTo(b * 1.35, L); ctx.lineTo(-b * 1.35, L); ctx.lineTo(-b / 2, L * 0.86); ctx.closePath();
            ctx.lineWidth = 3; ctx.strokeStyle = rgb(C.G); ctx.stroke(); ctx.fillStyle = rgb(C.F); ctx.fill();
            ctx.fillStyle = rgb(C.I); ctx.fillRect(-b / 2, L * 0.2, b, L * 0.8);
            ctx.beginPath(); ctx.moveTo(-b / 2, L * 0.205); ctx.quadraticCurveTo(-b / 2, L * 0.07, 0, 0); ctx.quadraticCurveTo(b / 2, L * 0.07, b / 2, L * 0.205); ctx.closePath(); ctx.stroke(); ctx.fillStyle = rgb(C.F); ctx.fill();
            ctx.fillStyle = 'rgba(246,246,246,.14)'; ctx.fillRect(-b * 0.32, L * 0.2, b * 0.18, L * 0.8);
            ctx.rotate(PI / 2); ctx.font = '700 ' + (b * 0.72).toFixed(1) + 'px Ubuntu, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = rgb(C.F); ctx.fillText('MULTITEC', L * 0.6, 0);
            ctx.restore();
        }

        // They let go and leave upwards with the hem in their hands. What the events are projected on is the cloth
        // unrolled down to the floor: a second canvas, painted once, that comes through over the first.
        var wall = { cv: $('.campana-2'), ok: false, dark: '', on: 0 }, lights1 = $('.luz-1'), lights2 = $('.luz-2');
        function show(a) { if (a !== wall.on) { wall.on = a; put(wall.cv, 'visibility', a > 0 ? 'visible' : 'hidden'); put(wall.cv, 'opacity', a.toFixed(3)); } }
        function paint() {
            // the two lights of the tent never move: they are two layers of the page, not paint
            put(lights1, 'opacity', o.back ? ((1 - 0.55 * o.k)).toFixed(3) : '0'); put(lights2, 'opacity', o.back ? (o.lamp * (1 - 0.6 * o.screen)).toFixed(3) : '0');
            o.drop = 0; if (!o.back || o.screen <= 0) { show(0); draw(); return; }
            if (o.screen >= 1 && sp.ba > 0.02) { o.drop = 1; show(0); draw(); return; }
            var mode1 = html.getAttribute('data-el-mode');
            if (!wall.ok || wall.dark !== mode1 || fading > 0) {
                var was = o.screen, ba = sp.ba; o.screen = o.drop = 1; sp.ba = 0; draw(); o.screen = was; sp.ba = ba; o.drop = 0;
                wall.cv.width = cv.width; wall.cv.height = cv.height; wall.cv.getContext('2d').drawImage(cv, 0, 0); wall.ok = true; wall.dark = mode1;
            }
            show(o.screen); if (o.screen < 1) { draw(); }
        }

        var rk = { x: 0, y: 0, a: 0 };
        function draw() {
            var dark = html.classList.contains('el-on-dark') || html.getAttribute('data-el-mode') === 'dark', nightMode = html.getAttribute('data-el-mode') === 'dark';
            ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.setTransform(D, 0, 0, D, -box.x * D, -box.y * D);
            var full = FULL, i, L = o.L, A = 1, launching = false;
            open = 1;
            if (!arrived) {
                A = (time - born) / 1000;
                if (A > 1.75) { arrived = true; }
                launching = A < 0.95;
                var u = clamp((A - 0.95) / 0.75, 0, 1);
                open = u <= 0 ? 0 : 1 + 0.38 * Math.exp(-5.2 * u) * Math.sin(u * 15) - Math.exp(-11 * u);
                if (A > 1.0) { go(); }
            }
            bumps.length = 0;
            if (sp.ba > 0.02) { bumps.push({ x: sp.bx, y: sp.by, r: phone ? 70 : 105, a: sp.ba * ramp(o.f, 0.6, 1) }); }
            // the hands that lift it, at the foot of the screen
            var push = Math.sin(PI * clamp((o.T - 1.78) / 0.62, 0, 1));
            if (push > 0.01) { for (i = 0; i < 5; i++) { bumps.push({ x: W * (0.1 + i * 0.2), y: H * (1.04 - (0.3 + 0.09 * (i % 2)) * push), r: (phone ? 0.12 : 0.075) * W + 24, a: 0.95 * push }); } }

            if (o.back) {
                setTent();
                // the floor of the room, seen when the cloth is lifted
                var fl = ctx.createLinearGradient(0, full * 0.5, 0, full);
                fl.addColorStop(0, rgb(nightMode ? C.I : C.D, C.K, nightMode ? 0.7 : 0.15)); fl.addColorStop(1, rgb(C.K)); ctx.fillStyle = fl; ctx.fillRect(0, 0, W, full);
                if (o.lamp > 0) { ctx.save(); ctx.translate(W / 2, H * 0.93); ctx.scale(1, 0.24); glow(0, 0, W * (phone ? 0.75 : 0.5), C.F, 0.34 * o.lamp * (1 - o.screen)); ctx.restore(); }
            }
            // cords and rocket first: they hang from the hem, behind the front of the canopy
            var hang = !(o.look > 0.02) && o.f === 0;
            var cr = Math.cos(o.rot + sp.lean * 0.35), sr = Math.sin(o.rot + sp.lean * 0.35);
            var cl = o.R * o.cord, sw = sp.sway + o.rot * 0.5;
            var cx = o.x + o.wx - sr * cl * 0.7 + Math.sin(sw) * cl * 0.35, cy = o.y + o.wy + cr * cl * 0.72 + Math.cos(sw) * cl * 0.28;
            if (hang && !launching && o.held < 0.98) {
                ctx.lineWidth = phone ? 1.1 : 1.5; ctx.strokeStyle = rgba(dark ? C.G : [80, 83, 83], (dark ? 0.6 : 0.75) * (1 - o.held));
                for (i = 0; i < 6; i++) { pnt(i, 0, 1); ctx.beginPath(); ctx.moveTo(out[0], out[1]); ctx.quadraticCurveTo(mix(out[0], cx, 0.5) + sp.lean * 12, mix(out[1], cy, 0.5), cx, cy); ctx.stroke(); }
                ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.sin(sw) * L * 0.12, cy + L * 0.12); ctx.stroke();
            }
            // the gores: those that show their inner side first, those that show the outer side on top
            if (!launching) {
                var front = [], order = [4, 3, 5, 0, 2, 1];
                for (i = 0; i < 6; i++) { var g = order[i]; if (o.back || area(g) > 0) { gore(g, true, nightMode); } else { front.push(g); } }
                front.sort(function (a, b) { return (a === 4) - (b === 4); }).forEach(function (q) { gore(q, false, nightMode); });
                if (dark && !o.back) {      // a lit edge, or the red disappears in the night
                    ctx.beginPath(); for (i = 0; i < 6; i++) { for (var s = 0; s < 6; s++) { pnt(i, s / 6, 1); if (i + s) { ctx.lineTo(out[0], out[1]); } else { ctx.moveTo(out[0], out[1]); } } }
                    ctx.closePath(); ctx.lineWidth = phone ? 1.6 : 2.2; ctx.strokeStyle = rgb(C.F); ctx.stroke();
                }
            }
            var seam = ramp(o.T, 3.55, 3.85); if (o.back && seam > 0 && o.screen < 1) {      // the hem itself: a sewn band, dark, with the light on its upper edge
                ctx.beginPath(); for (i = 0; i <= HN; i++) { var hxx = (hemA + hemB * i / HN) * W; if (i) { ctx.lineTo(hxx, mix(H * 1.4, hem[i], o.k)); } else { ctx.moveTo(hxx, mix(H * 1.4, hem[i], o.k)); } }
                var hb = H * (phone ? 0.014 : 0.018); ctx.lineJoin = 'round';
                ctx.globalAlpha = seam; ctx.lineWidth = hb; ctx.strokeStyle = rgb(nightMode ? C.R : C.L); ctx.stroke();
                ctx.lineWidth = hb * 0.22; ctx.strokeStyle = rgba(C.G, 0.75); ctx.setLineDash([hb * 1.1, hb * 0.9]); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
            }
            // light through the cloth, and the head-sized bump of the hand
            ctx.globalCompositeOperation = 'source-atop';
            if (!o.back && (o.look > 0.2 || o.f > 0)) {
                var lx = mix(o.x - o.R * 0.35, W * 0.34, o.f), ly = mix(o.y - o.R * 0.45, H * 0.2, o.f), str = 0.4 * ramp(o.look, 0.2, 1) * (1 - 0.55 * o.k);
                glow(lx + o.wx, ly + o.wy, Math.min(o.R, Math.max(W, H)) * 0.95, C.F, str);
            }
// the lamp of the room: .luz-2
            for (i = 0; i < bumps.length; i++) {
                var B = bumps[i];
                glow(B.x + B.r * 0.3, B.y + B.r * 0.35, B.r * 1.25, C.K, 0.62 * B.a); glow(B.x - B.r * 0.22, B.y - B.r * 0.4, B.r * 0.85, C.F, 0.66 * B.a);
            }
            ctx.globalCompositeOperation = 'source-over';
            if (o.grab > 0 && o.f < 0.6) {      // the fists, closed over the rim, each at the end of its own arm (sky5)
                for (i = 0; i < fists.length; i++) {
                    var gp = fists[i]; ctx.fillStyle = gp.skin; ctx.beginPath(); ctx.ellipse(gp.x, gp.y, gp.w * 0.86, gp.w, 0, 0, 7); ctx.fill();
                    ctx.strokeStyle = rgba(C.D, 0.55); ctx.lineWidth = Math.max(1, gp.w * 0.13); for (var fk = -1; fk < 2; fk++) { ctx.beginPath(); ctx.moveTo(gp.x + fk * gp.w * 0.4, gp.y - gp.w * 0.62); ctx.lineTo(gp.x + fk * gp.w * 0.4, gp.y + gp.w * 0.05); ctx.stroke(); }
                }
            }
            var ma = ramp(o.t, 0.94, 1) * (1 - ramp(o.f, 0.16, 0.6)); if (ma > 0.01) { mark(ma); }

            // the rocket
            if (o.f === 0 && o.look < 1) {
                if (launching) {
                    var up = clamp(A / 0.72, 0, 1), e = 1 - Math.pow(1 - up, 3), tip = ramp(A, 0.62, 0.95);
                    rk.x = o.x - W * 0.06 * (1 - e); rk.y = mix(H * 1.05, o.y + o.R * 0.35, e); rk.a = 0.12 * (1 - e) + tip * 1.25;
                    var tail = L * 1.05, tr = H * 0.34 * (1 - e) + L * 0.4 * (1 - tip);
                    var tg = ctx.createLinearGradient(rk.x, rk.y + tail, rk.x - tr * 0.12, rk.y + tail + tr); tg.addColorStop(0, rgba(C.F, 0.85 * (1 - tip))); tg.addColorStop(0.25, rgba(C.M, 0.5 * (1 - tip))); tg.addColorStop(1, rgba(C.M, 0));
                    ctx.fillStyle = tg; ctx.beginPath(); ctx.moveTo(rk.x - L * 0.06, rk.y + tail * 0.95); ctx.lineTo(rk.x + L * 0.04, rk.y + tail * 0.95); ctx.lineTo(rk.x + tr * 0.03, rk.y + tail + tr); ctx.lineTo(rk.x - tr * 0.28, rk.y + tail + tr); ctx.fill();
                    if (A > 0.9) { sp.sway = 1.1; sp.vs = -2; }
                } else {
                    var hx = cx + Math.sin(sw) * L * 0.12, hy = cy + L * 0.12, ha = -sw;
                    // caught: it lies across eight raised hands, then sinks out of the frame with them
                    var hold = o.held, cxx = crewX, cyy = crewY + o.look * H * 0.72;
                    rk.x = mix(hx, cxx + L * 0.55, hold); rk.y = mix(hy, cyy, hold); rk.a = mix(ha, PI / 2 + 0.05, hold);
                }
                rocket(rk.x, rk.y, rk.a, L);
            }
        }

        // ------------------------------------------------------------------ the walk
        var STARTS = [[0, 470], [1, 1210], [2, 640], [3, 720], [4, 1010], [5, 830], [6, 170], [6, 330]];
        var lefts = [], widths = [], pieW = [], crewX = 0, crewY = 0, figH = 0;
        function measure() {
            var s = S(walkEl);
            unit = parseFloat(getComputedStyle(walkEl).getPropertyValue('--u-px')) || H / 1000;
            unit = H * (phone ? 0.00078 : 0.001);
            if (s && s.panels.length) { lefts = s.panels.map(function (p) { return p.left; }); widths = s.panels.map(function (p) { return p.w; }); }
            pieW = pies.map(function (p) { return p.box ? p.box.offsetWidth : 0; });
            figH = 176 * unit;
        }
        var RUN = 260;
        function limb(el, k, v) { if (el['_' + k] !== v) { el['_' + k] = v; el.style.setProperty('--' + k, v + 'deg'); } }
        // On a phone a caption never slides: it stands still while its place goes by and changes when the
        // edge between two places is half way across. Where day meets night it waits for its own pavement.
        var night = panels.map(function (p) { return p.classList.contains('w-noche'); });
        function caption1(box, k, x, down) {
            var L = lefts[k] - x, R = L + widths[k], f = W * 0.1, n = lefts.length - 1;
            var a = k === 0 ? 1 : night[k] === night[k - 1] ? ramp(W * 0.55 - L, 0, f) : ramp(20 - L, -f, 0);
            var z = k === n ? 1 - ramp(o.look, 0.1, 0.45) : night[k] === night[k + 1] ? ramp(R - W * 0.55, 0, f) : ramp(R - W, -f * 0.5, f * 0.5);
            var v = Math.min(a, z);
            // opacity only, never visibility: Tab and a screen reader still reach its link (and the focus scrolls here)
            put(box, 'opacity', v.toFixed(3)); put(box, 'pointerEvents', v > 0.5 ? '' : 'none');
            if (v > 0.01) { box.style.transform = 'translate3d(' + (20 - L).toFixed(1) + 'px,' + down.toFixed(1) + 'px,0)'; }
        }
        function walk() {
            var s = S(walkEl); if (!s || s.mode !== 'hpin') { return; }
            var x = s.p * s.travel, i, base = phone ? 0.5 : 0.5, step = phone ? 0.115 : 0.056, many = phone ? 5 : 8;
            var down = o.look * H * 0.72, fadeSky = (1 - ramp(o.look, 0.15, 0.95)).toFixed(3);
            // only the last two places are on screen while the ground sinks
            sinks.forEach(function (n) { t3(n, 0, down); }); lastPlace.forEach(function (n) { put(n, 'opacity', fadeSky); });
            places(x);
            pies.forEach(function (p, k) {
                if (!p.box) { return; }
                if (phone) { caption1(p.box, k, x, down); return; }
                put(p.box, 'pointerEvents', down > H * 0.2 ? 'none' : '');     // it has sunk out of the stage: its link is not there any more
                var L = lefts[k] - x, pad = W * 0.045, hold = clamp(pad - L, pad, Math.max(pad, widths[k] - pieW[k] - pad * 1.2));
                if (L < W && L + widths[k] > 0) { p.box.style.transform = 'translate3d(' + hold.toFixed(1) + 'px,' + down.toFixed(1) + 'px,0)'; }
            });
            var phase = x / (RUN * unit) * PI, catching = ramp(o.p2, 0.77, 0.86), shown = 0, ground = H * gk;
            for (i = 0; i < runners.length; i++) {
                var r = runners[i], n = +r.getAttribute('class').replace(/.*c(\d).*/, '$1') - 1, st = STARTS[n], off = n >= many && n < 8;
                if (off) { r.style.visibility = 'hidden'; continue; }
                var world = lefts[st[0]] + st[1] * unit - x, slot = W * (base - n * step), sx = Math.max(slot, world), run = world <= slot;
                if (sx > W + 80) { if (r._v !== 0) { r._v = 0; r.style.visibility = 'hidden'; } continue; }
                if (r._v !== 1) { r._v = 1; r.style.visibility = 'visible'; }
                shown++;
                var near = 1 - clamp((world - slot) / (190 * unit), 0, 1), ph = phase + n * 1.13, q = near * (1 - catching), sn = Math.sin(ph), hop = Math.abs(Math.cos(ph)) * 9 * q * unit;
                // at the pad they close up under the rocket, arms high
                var cw = W * (phone ? 0.5 : 0.5) + (n - (many - 1) / 2) * 46 * unit; sx = mix(sx, cw, catching);
                r.style.transform = 'translate3d(' + sx.toFixed(1) + 'px,' + (ground + down - hop).toFixed(1) + 'px,0)';
                var up = catching * (162 + 8 * Math.sin(n * 2.1));
                limb(r, 'l1', Math.round(-sn * 44 * q)); limb(r, 'k1', Math.round((24 + 44 * Math.max(0, Math.cos(ph))) * q));
                limb(r, 'l2', Math.round(sn * 44 * q)); limb(r, 'k2', Math.round((24 + 44 * Math.max(0, -Math.cos(ph))) * q));
                limb(r, 'a1', Math.round(sn * 46 * q - up + 6)); limb(r, 'e1', Math.round(-62 * q - 4 - 8 * catching));
                limb(r, 'a2', Math.round(-sn * 46 * q - up - 14)); limb(r, 'e2', Math.round(-62 * q - 6 + 4 * catching));
                limb(r, 'b', Math.round(9 * q)); limb(r, 'h', Math.round(-16 * (1 - q * 0.45) - 12 * catching));
            }
            crewX = W * 0.5; crewY = ground - 206 * unit;
            if (shade) { shade.style.transform = 'translate3d(' + (o.x + o.wx).toFixed(1) + 'px,' + (ground + down).toFixed(1) + 'px,0)'; }
            if (clock && lefts.length) {
                // the sign keeps its place on the screen, clear of the canopy, and runs its 48 hours there: to the
                // right of it, or to the left where the window is too narrow for both
                var stand = phone ? 20 : Math.min(W * 0.765, W - clockW - 24), rimR = o.x + o.R;
                if (!phone && stand < rimR + 16) { stand = W * 0.045; }
                var cw0 = stand - (lefts[1] - x), c0 = (phone ? 330 : 700) * unit, c1 = (phone ? 1330 : 1890) * unit - clockW, cp = clamp((cw0 - c0) / (c1 - c0), 0, 1);
                t3(clock, clamp(cw0, c0, c1), 0);
                // on its way in or out it has to pass behind the canopy: red on red reads as neither, so it fades there
                { var cx = lefts[1] - x + clamp(cw0, c0, c1); put(clock, 'opacity', ramp(Math.max(cx - o.wx - rimR, o.x + o.wx - o.R - cx - clockW), -6, 14).toFixed(2)); }
                var left = Math.round(48 * 60 * (1 - cp)), tx = ('0' + Math.floor(left / 60)).slice(-2) + ':' + ('0' + (left % 60)).slice(-2); if (clock.textContent !== tx) { clock.textContent = tx; }
            }
        }
        // what each place does as it goes by; q is how far the place has crossed the screen, 0 to 1
        var sinks = panels.slice(-2).reduce(function (a, p) { return a.concat([].slice.call(p.querySelectorAll('.arte, .foto, .marca'))); }, []), lastPlace = [].slice.call(panels[panels.length - 1].querySelectorAll('.arte, .foto'));
        var windows = $('.p-pca .lugar'), piece1 = $('.p-cristal .pieza'), shutter = $('.p-taller .cierre'), piece2 = $('.p-taller .pieza'), bridge = $('.p-taller .puente'), spot = $('.p-salon .foco'), clockW = 0, lit = -1;
        function places(x) {
            var q = function (k) { return clamp((W - lefts[k] + x) / (W + widths[k]), 0, 1); }, a = q(1), n = 0;
            [0.16, 0.22, 0.28, 0.33, 0.38, 0.43, 0.48, 0.54].forEach(function (v) { if (a > v) { n++; } });
            if (n !== lit) { if (lit > 0) { windows.classList.remove('n' + lit); } if (n) { windows.classList.add('n' + n); } lit = n; }
            if (piece1) { put(piece1, 'transform', 'scaleY(' + clamp((q(2) - 0.18) * 2.2, 0.08, 1).toFixed(3) + ')'); }
            var t = q(3), grow = clamp((t - 0.34) * 2.6, 0.1, 1); put(shutter, 'transform', 'translateY(' + (clamp((t - 0.22) * 4, 0, 1) * -400).toFixed(1) + 'px)');
            put(piece2, 'transform', 'scaleY(' + grow.toFixed(3) + ')'); put(bridge, 'transform', 'translateY(' + ((1 - grow) * 126).toFixed(1) + 'px)');
            put(spot, 'transform', 'rotate(' + ((q(4) - 0.5) * -26).toFixed(1) + 'deg)');
        }

        // ------------------------------------------------------------------ under the cloth
        var lookers = all('.miran .persona'), casaCopy = $('.casa-copy'), bulb = $('.bombilla'), dark3 = $('.penumbra'), sala = $('.sala'), labels = all('.rotulos li');
        var joinCopy = $('.falta-copy'), halves = all('.mitad'), you = $('.tu'), front = $('.f1'), btn = $('.btn-hueco'), figs = [], HEM = 0.42, youU = 1, lookU = [];
        var skin = lookers.map(function (n) { var u = n.querySelector('use:last-child'), q = u && d.querySelector(u.getAttribute('href') + ' .p-e1 path'); return q ? q.getAttribute('fill') : '#DEE5E5'; });
        // A figure is 112 x 176 units, its feet at (56, 172); with the arms up its hands are REACH above them.
        function crowd() {
            HEM = short ? 0.5 : phone ? 0.44 : 0.425; figs = []; clockW = clock ? clock.offsetWidth : 0;
            halves.forEach(function (h, side) {
                var b = 0, f = 0;
                [].forEach.call(h.children, function (n) {
                    var w0 = n.getBoundingClientRect().width || n.offsetWidth; if (getComputedStyle(n).display === 'none') { return; }
                    var back = n.classList.contains('f3'), u = parseFloat(getComputedStyle(n).width) / 112 || w0 / 112;
                    var away = phone ? (back ? 0.15 + 0.105 * b : 0.2 + 0.115 * f) : (back ? 0.118 + 0.07 * b : 0.152 + 0.1 * f); if (back) { b++; } else { f++; }
                    var x = W * (0.5 + (side ? away : -away)), y = H * (HEM + 0.012 * Math.sin(figs.length * 2.4));
                    n.style.transform = 'translate3d(' + (x - 56 * u).toFixed(1) + 'px,' + (y + (REACH - 172) * u).toFixed(1) + 'px,0)'; n.style.zIndex = back ? 0 : 1;
                    figs.push({ x: x, y: y, side: side, inner: back && b === 1 });
                });
            });
            figs.sort(function (a, b) { return a.x - b.x; });
            youU = you ? parseFloat(getComputedStyle(you).width) / 112 : 1;
            lookU = lookers.map(function (n) { return getComputedStyle(n).display === 'none' ? 0 : parseFloat(getComputedStyle(n).width) / 112; });
        }
        // Under the flat edge three of them hold with both hands, arms open in a V and the head between them. The
        // two at the corners hold with the near hand and wave with the other. OFF is in hexagon radii.
        var OFF = [-0.72, -0.33, 0, 0.33, 0.72], OFFP = [-0.86, 0, 0.86], ARM = 156, ELB = 18, fists = [];
        var REACH = 182;      // the height of raised hands in .falta, 0.8 * (132 + 71 * 1.35): see --al in home.css
        // Where a fist is, from its shoulder, in units of the figure: upper arm turned by a and stretched by al, forearm by e.
        function hand(a, e, al) {
            a *= PI / 180; e *= PI / 180; var px = -Math.sin(e) * 35, py = (38 + Math.cos(e) * 35) * al;
            return [Math.cos(a) * px - Math.sin(a) * py, Math.sin(a) * px + Math.cos(a) * py];
        }
        function sky5() {
            // five people under the hexagon: arms up, contact, and then the cloth comes down over them
            var c = S(casa), on = o.T < 1.9 && o.look > 0.3, r = o.hexR, up = ramp(o.T, 0, 0.3); grips.length = fists.length = 0; o.grab = on ? up : 0; if (!c) { return; }
            var off = phone ? OFFP : OFF, k = 0, set = [], h0 = hand(ARM, ELB, 1.35), hold = up > 0.96 && o.y0 >= c.top;
            lookers.forEach(function (n, i) {
                if (!lookU[i]) { return; }
                var q = off[k++], there = on && q !== undefined; put(n, 'visibility', there ? 'visible' : 'hidden'); if (!there) { return; }
                var u = lookU[i] * 0.8, x = W / 2 + q * r + o.wx, side = q < -0.5 ? 1 : q > 0.5 ? -1 : 0;       // side: the hand that holds, 0 both
                set.push({ n: n, i: i, u: u, x: x, side: side }); grips.push({ x: x + side * 42 * u, up: -r * (0.03 + 0.03 * Math.sin(o.T * 9 + i * 1.9)) * up });
            });
            set.forEach(function (g) {
                var n = g.n, u = g.u, wv = 8 * Math.sin(o.T * 11 + g.i), yl = rim(g.x + (-12 + h0[0]) * u), yr = rim(g.x + (14 - h0[0]) * u);
                var y = (g.side > 0 ? yr : g.side < 0 ? yl : Math.max(yl, yr)) - (h0[1] - 132) * u;        // the feet: the lower hand sets the height
                [[-1, yl, 'a1', 'e1', '--al1'], [1, yr, 'a2', 'e2', '--al2']].forEach(function (m) {
                    var free = g.side === -m[0], a = Math.round(mix(24, free ? 150 + wv : ARM, up)), e = Math.round(mix(-30, free ? 14 : ELB, up)), al = 1.35;
                    if (!free && up > 0.5) {       // stretch this arm until its fist is on the cloth
                        var one = hand(a, e, 1)[1], two = hand(a, e, 2)[1]; al = mix(1.35, clamp(1 + ((m[1] - y) / u + 132 - one) / (two - one), 1, 2.4), ramp(up, 0.5, 1));
                    }
                    limb(n, m[2], -m[0] * a); limb(n, m[3], -m[0] * e); if (n[m[4]] !== (al = +al.toFixed(3))) { n[m[4]] = al; n.style.setProperty(m[4], al); }
                    if (hold && !free) { var f = hand(a, e, al); fists.push({ x: g.x + ((m[0] < 0 ? -12 : 14) - m[0] * f[0]) * u, y: y + (f[1] - 132) * u, w: 9.5 * u, skin: skin[g.i] }); }
                });
                t3(n, g.x - 70 * u, y - 215 * u + 30 * (1 - up) * u);
            });
        }
        var WALKIN = 0.62; o.shift = W; o.bob = 0;
        function crew2() {
            // where every hand is this frame; the hem is hung from them
            hands.length = 0; if (o.T < 3.55) { return; }
            var e = o.come, sh = (1 - e) * W * WALKIN, bob = Math.abs(Math.sin(e * PI * 4)) * H * 0.008 * (e < 1 ? 1 : 0);
            for (var i = 0; i < figs.length; i++) { var g = figs[i]; hands.push({ x: g.x + (g.side ? sh : -sh), y: g.y - bob - o.left, inner: g.inner }); }
            o.shift = sh; o.bob = bob;
        }
        var roomGone = false;
        function sala3() {
            var T = o.T, up = ramp(T, 1.95, W < 996 ? 2.24 : 2.5), late = phone ? 0.25 : 0, out3 = ramp(T, 4.0, 4.5);
            if (T < 4.6 || !roomGone) {       // once more after it has gone: a jump in the scroll must not leave it half way
                roomGone = T >= 4.6;
                var a = ramp(T, 2.1, 2.4) * (1 - ramp(T, 3.42 + late * 0.6, 3.62 + late * 0.6));
                put(casaCopy, 'opacity', a.toFixed(3)); t3(casaCopy, 0, (1 - ramp(T, 2.05, 2.45)) * H * 0.1);
                t3(bulb, 0, -H * 0.4 * (1 - ramp(T, 2.05, 2.4)) - H * 0.45 * ramp(T, 3.5, 3.9)); flag(bulb, 'luz', T > 2.45);
                t3(dark3, W * 1.55 * ramp(T, 2.42, 3.1), 0); put(dark3, 'opacity', ramp(T, 1.95, 2.2).toFixed(3));
                var rr = sala.offsetWidth / 1440, pan = 0;
                if (W < 996) { pan = (720 - mix(mix(262, 730, ramp(T, 2.72, 2.98)), 1216, ramp(T, 3.22, 3.48))) * rr; }
                put(sala, 'opacity', (up * (1 - (phone ? ramp(T, 3.94, 4.12) : ramp(T, 4.25, 4.5)))).toFixed(3));      // on a phone the gifts come up through the place of the furniture: it leaves first
                 t3(sala, pan, (1 - up) * H * 0.26 + out3 * H * 0.3);
                var lab = W < 996 ? 1 - ramp(T, 3.88, 4.04) : 1 - ramp(T, 3.62, 3.85);     // the last stop of the panned room needs its time too
                labels.forEach(function (n, i) {
                    // in the panned room only the words of the stop on screen are there
                    var v = lab; if (W < 996) { v *= i < 3 ? 1 - ramp(T, 2.7, 2.8) : i < 5 ? ramp(T, 2.88, 2.98) * (1 - ramp(T, 3.2, 3.3)) : ramp(T, 3.38, 3.48); }
                    put(n, 'opacity', v.toFixed(2));
                });
            }
            if (T > 3.45) {
                put(joinCopy, 'opacity', ramp(T, 3.72 + late * 0.4, 3.95 + late * 0.4).toFixed(3)); t3(joinCopy, 0, (1 - ramp(T, 3.68, 4.0)) * H * 0.06);
                t3(halves[0], -o.shift, -o.bob); t3(halves[1], o.shift, -o.bob);
                t3(front, 0, (1 - ramp(T, phone ? 4.1 : 4.05, 4.6)) * H * 0.62);
                // touch: when the button has arrived, one pair of arms shows once what it is for
                if (touch && !shown1 && T > 4.75) { shown1 = true; sp.want = 1; setTimeout(function () { if (!over) { sp.want = 0; wake(); } }, 2600); }
                var p = sp.pull; put(you, 'visibility', p > 0.02 ? 'visible' : 'hidden');
                if (p > 0.02) { t3(you, W / 2 - 56 * youU, hemY(W / 2) + o.left + (REACH - 172) * youU + (1 - ramp(p, 0, 0.6)) * H * 0.5); put(you, 'opacity', ramp(p, 0.02, 0.4).toFixed(2)); }
            }
        }
        var over = false, shown1 = false, touch = E.env.touch;
        if (btn) {
            ['pointerenter', 'focus', 'pointerdown'].forEach(function (e) { btn.addEventListener(e, function () { over = true; sp.want = 1; wake(); }); });
            ['pointerleave', 'blur', 'pointercancel'].forEach(function (e) { btn.addEventListener(e, function () { over = false; sp.want = 0; wake(); }); });
        }

        // ------------------------------------------------------------------ the way back
        // Somebody has rolled the canopy up and carries it along the ground of the plain bands, one stretch in
        // each, to the rocket that waits at the end of the page.
        var paths = all('.camino').map(function (n) { return { n: n, f: n.querySelector('.lleva'), top: 0, h: 0, u: 1 }; });
        function stride(n, ph, q) {
            var sn = Math.sin(ph); limb(n, 'l1', Math.round(-sn * 32 * q)); limb(n, 'l2', Math.round(sn * 32 * q));
            limb(n, 'k1', Math.round(34 * Math.max(0, Math.cos(ph)) * q)); limb(n, 'k2', Math.round(34 * Math.max(0, -Math.cos(ph)) * q));
        }
        function carry(y) {
            paths.forEach(function (g) {
                if (g.top > y + H || g.top + g.h < y) { return; }
                var q = (y + H - g.top) / (H + g.h), x = mix(-130 * g.u, W + 20 * g.u, q), ph = x / (66 * g.u);
                t3(g.f, x, -Math.abs(Math.cos(ph)) * 4 * g.u); stride(g.f, ph, 1);
            });
        }

        // ------------------------------------------------------------------ the last scene
        var rk3 = $('.cohete'), trail = $('.estela'), smoke = all('.humo'), flames = all('.llama'), mira = $('.mira'), roll = $('.mira .rollo'), num = $('.alto-n'), sep = (html.lang || 'es').slice(0, 2) === 'es' ? '.' : ',';
        function launch(y) {
            var s = S(ramp3); if (!s || s.mode !== 'pin' || y < s.top - H * 1.1) { return; }
            var T = (y - s.top) / H, u = (rk3.getBoundingClientRect().width || 98) / 98, fire = ramp(T, 0.3, 0.52), c = clamp((T - 0.44) / 0.86, 0, 1), rise = c * c * (0.45 + 0.55 * c) * (H + 430 * u);
            var shake = fire * (1 - ramp(T, 0.52, 0.8)) * Math.sin(T * 260) * 1.6;
            t3(rk3, shake, -rise);
            flames.forEach(function (f, i) { put(f, 'opacity', fire > 0.05 ? (0.75 + 0.25 * Math.sin(T * 90 + i * 2)).toFixed(2) : '0'); });
            put(trail, 'opacity', (ramp(rise, 0, 60 * u) * (1 - 0.45 * ramp(T, 1.3, 1.6))).toFixed(2)); put(trail, 'transform', 'scaleY(' + (rise / H).toFixed(4) + ')');
            smoke.forEach(function (n, i) { var g = ramp(T, 0.28 + i * 0.07, 0.95 + i * 0.2); put(n, 'opacity', (ramp(g, 0, 0.15) * (1 - 0.35 * ramp(T, 1.2, 1.6))).toFixed(2)); put(n, 'transform', 'scale(' + (0.18 + 0.95 * g).toFixed(3) + ',' + (0.2 + 1.05 * g).toFixed(3) + ')'); });
            // the canopy arrives on a pair of shoulders and goes into the rocket; whoever brought it steps back, and looks up
            var come = clamp((T + 0.32) / 0.42, 0, 1), dx = -(1 - come) * W * (phone ? 0.62 : 0.42), load = ramp(T, 0.12, 0.29), st = ramp(T, 0.3, 0.5), look = ramp(T, 0.52, 0.9), has = 1 - ramp(T, 0.1, 0.16), toss = Math.sin(PI * clamp((T - 0.1) / 0.24, 0, 1));
            t3(mira, dx - st * 150 * u * (phone ? 0.75 : 1), 0);
            if (come < 1) { stride(mira, dx / (66 * u), 1); } else { stride(mira, st * PI * 3, st < 1 ? 0.8 : 0); }
            put(roll, 'transform', 'translate(' + (141 * load).toFixed(1) + 'px,' + (-158 - 90 * load - 60 * Math.sin(PI * load)).toFixed(1) + 'px) rotate(' + (-7 - 83 * load).toFixed(1) + 'deg) scale(' + (1 - 0.45 * load).toFixed(3) + ')'); put(roll, 'opacity', (1 - ramp(T, 0.25, 0.3)).toFixed(2));
            limb(mira, 'h', Math.round(-22 * (1 - has) - 16 * look));
            limb(mira, 'a1', Math.round(mix(6 + 158 * Math.max(look, toss), 70, has))); limb(mira, 'e1', Math.round(mix(-6, 110, has)));
            limb(mira, 'a2', Math.round(mix(-12 - 146 * Math.max(toss, ramp(T, 0.9, 1.2)), -70, has))); limb(mira, 'e2', Math.round(mix(-6, -110, has)));
            // the height: it passes the 459 m of the first one, and goes on to 2.400
            var m = Math.round(2400 * Math.pow(ramp(T, 0.47, 1.38), 1.35)), txt = m > 999 ? Math.floor(m / 1000) + sep + ('00' + m % 1000).slice(-3) : '' + m;
            if (num.textContent !== txt) { num.textContent = txt; }
        }

        function placeCaption() {
            // beside the rocket, never under it, whatever the width of the window
            if (phone || tall || W < 900) { caption.style.left = caption.style.right = caption.style.width = caption.style.textAlign = caption.style.bottom = ''; return; }
            var hr = caption.offsetParent ? docLeft(caption.offsetParent) : 0, room0 = W - W * 0.765 - 120 - 64, side = room0 >= 130, wide = side ? Math.min(room0, 210) : 176;
            // no room on its right: the caption stands on its left, against it
            caption.style.left = (W * 0.765 + (side ? 120 : -110 - wide) - hr).toFixed(0) + 'px'; caption.style.right = 'auto'; caption.style.width = wide.toFixed(0) + 'px'; caption.style.textAlign = side ? '' : 'right'; caption.style.bottom = side ? '' : '11svh';
        }
        function docLeft(el) { var x = 0; while (el) { x += el.offsetLeft; el = el.offsetParent; } return x; }
        var aboutA = $('.caida-a');
        function fall() {
            var s = clamp(o.h * 0.3 + o.p1 * 0.85, 0, 1), k = 0.42 + 0.58 * s * s, out1 = ramp(o.p1, 0.76, 1);
            put(campus, 'transform', 'translate3d(-50%,' + (out1 * 125).toFixed(1) + '%,0) scale(' + k.toFixed(4) + ')');
            // the words of the fall do not scroll in across the roofs of the campus: they stand in their place
            put(aboutA, 'opacity', (ramp(o.h, 0.42, 0.6) * (1 - ramp(o.p1, 0.25, 0.32))).toFixed(3));
            put(aboutA, 'pointerEvents', o.p1 < 0.3 && o.h > 0.6 ? 'auto' : 'none');
            t3(aboutA, 0, -(1 - o.h) * H - Math.max(0, o.p1 - 0.25) * 0.26 * H);
            // on a phone the words scroll up through the place where the canopy hangs: they leave first
            copy.style.opacity = (phone || tall) && arrived ? (1 - ramp(o.h, 0.08, 0.32)).toFixed(3) : '';
            caption.style.opacity = arrived && o.h > 0.01 ? (1 - ramp(o.h, 0.03, 0.2)).toFixed(3) : '';
            if (alt) {
                var v = Math.round(459 * (1 - ramp(o.p1, 0.02, 0.8))) + '';
                if (altN.textContent !== v) { altN.textContent = v; }
                var ax = rk.x + (phone ? 36 : 44); if (ax + altW > W - 10) { ax = rk.x - altW - 44; }      // on the side where it fits
                t3(alt, ax, rk.y + H * 0.05);
                put(alt, 'opacity', (ramp(o.p1, 0.02, 0.08) * (1 - ramp(o.p1, 0.62, 0.69))).toFixed(2));
            }
        }

        // ------------------------------------------------------------------ the loop: it sleeps when nothing moves
        var lastKey = '', off = null, calm = 0, lastY = -1, mode = '', tick = 0;
        function frame(ms, dt) {
            time = ms; if (!born) { born = ms; }
            pose();
            var m = o.gone ? 'off' : o.back ? 'back' : 'front';
            if (m !== mode) { mode = m; cv.className = 'campana es-' + m; if (m !== 'back') { put(lights1, 'opacity', '0'); put(lights2, 'opacity', '0'); } casa.classList.toggle('dentro', m === 'back'); }
            var e = wind(Math.min(dt || 0.016, 0.033));
            // one number that is not a number must cost one frame, never the rest of the page
            if (!isFinite(o.x + o.y + o.R + o.wx + o.wy + sp.lean + sp.sway + sp.pull)) { for (var bad in sp) { sp[bad] = 0; } lastY = -1; return; }
            var moved = Math.abs(o.y0 - lastY) > 0.2; lastY = o.y0;
            put(campus, 'visibility', o.p2 > 0.02 || o.back || o.gone ? 'hidden' : 'visible'); put(sky, 'opacity', o.back || o.gone ? '0' : '1');
            if (moved) { pace += (Math.min(dt || 0.016, 0.2) - pace) * 0.25; if (pace > 0.03) { poor = true; } }
            moving = moved; launch(o.y0); carry(o.y0);
            if (o.gone) { show(0); if (!moved && ++calm > 8) { stop(); } return; }
            // idle: the canopy keeps one slow breath, at a third of the frame rate
            var breath = 1 + 0.008 * Math.sin(ms / 900);
            tick++;
            var busy = moved || e > 0.02 || !arrived || E.theme.current && fading > 0;
            if (fading > 0) { fading -= dt; }
            if (!busy && (tick % 3 || o.back)) { calm++; if (box.low) { frameBox(); wall.ok = false; paint(); } if (o.back && calm > 20) { stop(); } return; }
            calm = 0;
            if (!o.f) { o.R *= breath; o.y += Math.sin(ms / 1300) * o.R * 0.01; }
            flag(casa, 'llegan', o.back && o.T > 3.5); flag(casa, 'llena', o.T > 4.55);
            sky5(); crew2();
            // a full-screen cloth is the dearest thing on the page: draw it only when something in it has changed
            var key = !o.back ? '' : [Math.min(o.T, o.T > 2.72 && o.T < 3.55 ? 2.72 : 4.6).toFixed(4), o.left < H * 1.2 && o.screen < 1 ? o.left.toFixed(1) : 'x', o.screen.toFixed(4), sp.ba > 0.02 ? sp.bx.toFixed(1) + ',' + sp.by.toFixed(1) + ',' + sp.ba.toFixed(2) : '', sp.pull.toFixed(3), fading > 0 ? ms : ''].join('|');
            if (!key || key !== lastKey) { frameBox(); paint(); lastKey = key; }
            if (o.back) { sala3(); }
            if (!o.back) { if (o.p1 > 0.4) { walk(); } fall(); }
        }
        var fading = 0;
        // Reduced motion switched on, or a phone turned on its side: take back every style this file wrote.
        function still() {
            stop(); go(); arrived = true;
            all('body *').forEach(function (n) {
                if (!n.__p && !n.matches('.persona, .corre, .pie, .hero-copy, .hero-caption, .sombra, .campana')) { return; }
                n.removeAttribute('style'); delete n.__p; delete n._v; delete n['--al1']; delete n['--al2']; wall.on = 0;
                ['l1', 'l2', 'k1', 'k2', 'a1', 'a2', 'e1', 'e2', 'b', 'h'].forEach(function (k) { delete n['_' + k]; });
            });
            ['dentro', 'llegan', 'llena'].forEach(function (c) { casa.classList.remove(c); delete casa['__' + c]; });
            html.classList.remove('mt-escena'); was = false; mode = ''; lastKey = ''; hands.length = grips.length = fists.length = 0;
            num.textContent = '2' + sep + '400'; if (clock) { clock.textContent = '48:00'; }
        }
        function wake() { calm = 0; if (!off && !E.env.reduced) { off = E.onFrame(frame); } }
        function stop() { if (off) { off(); off = null; } }
        E.on('themechange', function () { fading = 0.4; wake(); });
        E.on('modechange', function () { fading = 0.8; wake(); });
        E.on('resize', function () {
            if (cramped && html.clientWidth !== judgedW) { cramped = false; html.removeAttribute('data-mt-quieta'); E.setReduced(null); }      // turned, or a wider window: ask again
            size(); setTimeout(size, 60);
        });
        w.addEventListener('load', function () { setTimeout(function () { settled = true; }, 1500); });
        E.on('reduced', function (e) { var r = E.env.reduced; if (r) { still(); } else { size(); setTimeout(size, 60); } });
        w.addEventListener('scroll', wake, { passive: true });
        if (!E.env.reduced) { size(); setTimeout(size, 50); setTimeout(size, 400); w.addEventListener('load', function () { setTimeout(size, 100); }); }
        // Where a link to a staged scene lands. The browser and the engine know the top of a section; whoever
        // asks for the Multicasa by name wants the room, not the hexagon in the sky before it.
        var STOPS = { multicasa: function (c) { return S(casa).top + 3.12 * H; }, inscription: function () { return S(casa).top + 4.95 * H; }, activities: function () { return S(walkEl).top + S(walkEl).dist * 0.02; } };
        function land(id) {
            var c = S(casa); if (!STOPS[id] || !c || c.mode !== 'pin') { return false; }
            w.scrollTo({ top: Math.round(STOPS[id]()), behavior: 'auto' }); size(); return true;
        }
        function openFaq(id) { var n = /^faq-\d$/.test(id) && d.getElementById(id); if (n) { n.open = true; } }
        // capture on window: this runs before the engine's own hash landing, which would override it
        w.addEventListener('click', function (e) {
            var l = e.target.closest && e.target.closest('a[href*="#"]');
            if (!l || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || l.pathname !== location.pathname || l.host !== location.host) { return; }
            var id = l.hash.slice(1); openFaq(id);
            if (!STOPS[id] || E.env.reduced) { return; }
            e.preventDefault();
            if (l.hash !== location.hash) { history.pushState(null, '', l.hash); }
            // after the menu has closed and the engine has had its two frames
            var n = 0; (function next() { if (n++ < 3) { w.requestAnimationFrame(next); } else { land(id); } })();
        }, true);
        w.addEventListener('hashchange', function () { var id = location.hash.slice(1); openFaq(id); setTimeout(function () { land(id); }, 60); });
        (function () {
            var id = location.hash.slice(1), moved = false; openFaq(id);
            if (!STOPS[id] || E.env.reduced) { return; }
            ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach(function (e) { w.addEventListener(e, function () { moved = true; }, { passive: true, once: true }); });
            var go2 = function () { if (!moved) { land(id); } };
            setTimeout(go2, 350); if (d.readyState !== 'complete') { w.addEventListener('load', function () { setTimeout(go2, 300); }); }
        })();
        // Reloading in the middle: the browser puts the page back before the scenes have their height, and at some
        // places ends up more than a screen away (measured 2026-12-24). So the place is kept here too.
        w.addEventListener('pagehide', function () { try { sessionStorage.setItem('mt-y', [location.pathname, w.innerWidth, w.innerHeight, Math.round(w.scrollY)].join('|')); } catch (e) { /* no storage: the browser's own guess stays */ } });
        (function () {
            var nav = w.performance && performance.getEntriesByType && performance.getEntriesByType('navigation')[0], kept = null, hand = false;
            try { kept = (sessionStorage.getItem('mt-y') || '').split('|'); } catch (e) { return; }
            if (!nav || nav.type === 'navigate' || !kept || kept[0] !== location.pathname || +kept[1] !== w.innerWidth || +kept[2] !== w.innerHeight || !(+kept[3] > 0)) { return; }
            ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach(function (e) { w.addEventListener(e, function () { hand = true; }, { passive: true, once: true }); });
            var back = function () { if (!hand && Math.abs(w.scrollY - kept[3]) > 2) { w.scrollTo({ top: +kept[3], behavior: 'auto' }); } };
            back(); var after = function () { setTimeout(back, 120); setTimeout(back, 700); };
            if (d.readyState === 'complete') { after(); } else { w.addEventListener('load', after); }
        })();

        // The engine brings a focused stop of the walk to the middle; for the last one that is after its
        // ground has begun to sink, so stop just before.
        d.addEventListener('focusin', function (e) {
            var s = S(walkEl); if (!s || s.mode !== 'hpin' || !walkEl.contains(e.target) || !e.target.matches(':focus-visible')) { return; }
            var lim = s.top + s.dist * 0.86; if (w.scrollY > lim) { w.scrollTo(0, Math.round(lim)); }
        });

        // Tab reaches the links of the last place in the crowd from anywhere: bring its held state to the screen.
        casa.addEventListener('focusin', function (e) {
            var c = S(casa); if (!c || c.mode !== 'pin' || !join.contains(e.target) || !e.target.matches(':focus-visible')) { return; }
            var T = (w.scrollY - c.top) / H; if (T < 4.62 || T > 5.62) { w.scrollTo({ top: Math.round(c.top + 4.95 * H), behavior: 'auto' }); }
        });

        // The chat bubble is somebody else's fixed box in the corner where the captions, the join button and the
        // last frame are. It steps aside while a scene is on screen (home.css) and is there in the plain bands and,
        // on a wide window, over the hero. Tab always finds it, and an open conversation is never closed.
        // Their widget lives in the shadow root of #lixsa-chat-host: only the host can be styled from this page, and
        // "open" is a class inside it (the closed window is still 520 px tall, only invisible).
        var was = false, foot = $('.site-foot');
        // is there a link under the place of the bubble (64 px, 24 px from the corner)? Then the link wins.
        function onLink() {
            for (var i = 0; i < 25; i++) {      // 20 px apart and from 8 px outside the bubble: a small hexagon icon cannot slip between, nor stop at its edge
                var under = d.elementsFromPoint(html.clientWidth - 16 - 20 * (i % 5), w.innerHeight - 16 - 20 * (i / 5 | 0));
                for (var k = 0; k < under.length; k++) { if (under[k].closest('a, button') && !under[k].closest('.local-nav')) { return true; } }
            }
            return false;
        }
        function aside() {
            var y = w.scrollY, wide = W >= 996, on, last = S(ramp3);
            if (E.env.reduced) {       // the still page: only the arrows of the wheel and the icons of the footer are in that corner
                on = y + w.innerHeight > docTop(events) && y < docTop(ground) - 80 || y + w.innerHeight > docTop(foot) + 60;
            } else {
                on = y < topGround - H * 0.1 && !(wide && y < H * 0.4 && H >= LOW);
                if (last && last.mode === 'pin' && y > last.top - H * 0.4 && (!wide || y < last.top + last.dist)) { on = true; }
            }
            if (!on && onLink()) { on = true; }
            var host = on && d.getElementById('lixsa-chat-host'); if (host && host.shadowRoot && host.shadowRoot.querySelector('.lixsa-chat-window--open')) { on = false; }
            if (on !== was) { was = on; html.classList.toggle('mt-escena', on); }
        }
        w.addEventListener('scroll', aside, { passive: true });
        E.on('resize', function () { setTimeout(aside, 80); }); w.addEventListener('load', aside); aside();
    });
})(document, window);
