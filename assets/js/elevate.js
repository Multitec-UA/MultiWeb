/*!
 * Elevate 2 core engine, elevate.js
 * Classic script, zero dependencies, no build step, works from file://.
 * Load it in <head> WITHOUT defer, so the page gets the "el-js" class before first paint:
 *   <link rel="stylesheet" href="engine/elevate.css">
 *   <script src="engine/elevate.js"></script>
 * Everything is driven by data-el-* attributes; see API.md. Native scroll always drives.
 */
(function (window, document) {
  'use strict';
  if (window.Elevate && window.Elevate.__core) return;

  const VERSION = '2.0.0';
  const html = document.documentElement;
  const now = () => (window.performance ? performance.now() : Date.now());

  // ------------------------------------------------------------------ storage and URL
  function safeStore(name) {
    try { const s = window[name]; s.setItem('__el', '1'); s.removeItem('__el'); return s; } catch (e) { return null; }
  }
  const session = safeStore('sessionStorage');
  const local = safeStore('localStorage');
  const query = (() => { try { return new URLSearchParams(window.location.search); } catch (e) { return null; } })();
  const hasParam = (name) => !!(query && query.has(name));

  // ------------------------------------------------------------------ environment
  const mm = (q) => (window.matchMedia ? window.matchMedia(q) : { matches: false });
  const onMedia = (m, fn) => { if (m.addEventListener) m.addEventListener('change', fn); else if (m.addListener) m.addListener(fn); };
  const MQ = {
    // Multitec: a window under 520 px high (a phone on its side, a laptop at 200 % zoom) has no room for
    // the staged scenes: it gets the same still page as reduced motion.
    reduced: mm('(prefers-reduced-motion: reduce), (max-height: 519px)'),
    phone: mm('(max-width: 767px)'),
    tablet: mm('(max-width: 1023px)'),
    coarse: mm('(pointer: coarse)'),
    hover: mm('(hover: hover)'),
    dark: mm('(prefers-color-scheme: dark)')
  };
  let reducedOverride = hasParam('el-reduced') ? true : null;
  const env = { reduced: false, phone: false, touch: false, dpr: 1, saveData: false, slow: false, vw: 0, vh: 0 };

  function readEnv() {
    const conn = navigator.connection;
    env.reduced = reducedOverride === null ? !!MQ.reduced.matches : !!reducedOverride;
    env.touch = !!MQ.coarse.matches && !MQ.hover.matches;
    env.phone = !!MQ.phone.matches || (env.touch && !!MQ.tablet.matches);
    env.dpr = Math.min(window.devicePixelRatio || 1, 2);
    env.saveData = !!(conn && conn.saveData);
    html.classList.toggle('el-reduced', env.reduced);
    html.classList.toggle('el-phone', env.phone);
    html.classList.toggle('el-touch', env.touch);
  }

  // Runs at parse time, before first paint: CSS keys every hidden state on these classes.
  html.classList.add('el-js');
  readEnv();

  const MODE_KEY = 'el-mode';
  const modeLock = (html.getAttribute('data-el-mode-lock') || '').trim();
  const storedMode = () => { const v = local && local.getItem(MODE_KEY); return v === 'light' || v === 'dark' ? v : null; };
  const systemMode = () => (MQ.dark.matches ? 'dark' : 'light');
  if (modeLock === 'light' || modeLock === 'dark') html.setAttribute('data-el-mode', modeLock);
  else html.setAttribute('data-el-mode', storedMode() || systemMode());

  const INTRO_KEY = 'el-intro-seen';
  if (!env.reduced && (hasParam('el-intro') || !(session && session.getItem(INTRO_KEY)))) {
    html.classList.add('el-intro-pending');
  }

  // ------------------------------------------------------------------ util
  const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const invLerp = (a, b, v) => (a === b ? (v >= b ? 1 : 0) : (v - a) / (b - a));
  const damp = (c, t, lambda, dt) => lerp(c, t, 1 - Math.exp(-lambda * dt));
  const smoothstep = (a, b, v) => { const t = clamp(invLerp(a, b, v)); return t * t * (3 - 2 * t); };
  const wrap = (v, m) => ((v % m) + m) % m;
  const r2 = (v) => Math.round(v * 100) / 100;
  const r4 = (v) => Math.round(v * 10000) / 10000;

  const ease = {
    linear: (t) => t,
    in2: (t) => t * t,
    out2: (t) => 1 - (1 - t) * (1 - t),
    inOut2: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
    in3: (t) => t * t * t,
    out3: (t) => 1 - Math.pow(1 - t, 3),
    inOut3: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    in4: (t) => t * t * t * t,
    out4: (t) => 1 - Math.pow(1 - t, 4),
    inOut4: (t) => (t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2),
    in5: (t) => t * t * t * t * t,
    out5: (t) => 1 - Math.pow(1 - t, 5),
    inOut5: (t) => (t < 0.5 ? 16 * Math.pow(t, 5) : 1 - Math.pow(-2 * t + 2, 5) / 2),
    inExpo: (t) => (t === 0 ? 0 : Math.pow(2, 10 * t - 10)),
    outExpo: (t) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t)),
    inOutExpo: (t) => (t === 0 || t === 1 ? t : t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2),
    inSine: (t) => 1 - Math.cos((t * Math.PI) / 2),
    outSine: (t) => Math.sin((t * Math.PI) / 2),
    inOutSine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
    outBack: (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
    outBackSoft: (t) => { const c1 = 0.9, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
    smooth: (t) => t * t * (3 - 2 * t)
  };
  const EASE_WORD = { quad: '2', cubic: '3', quart: '4', quint: '5' };
  const easeCache = {};
  // Forgiving: "out3", "ease-out", "power2.out", "easeOutCubic", "expo.out", "cubic-out" all work.
  function getEase(name, fallback) {
    if (typeof name === 'function') return name;
    if (!name) return fallback || ease.inOut2;
    const key = String(name);
    if (easeCache[key]) return easeCache[key];
    let n = key.toLowerCase().replace(/[^a-z0-9]/g, '');
    let fn = null;
    if (n === 'ease' || n === '') fn = ease.inOut2;
    else if (n === 'none' || n === 'linear') fn = ease.linear;
    else {
      n = n.replace(/^ease(?=.)/, '');
      let m = n.match(/^power(\d)(in|out|inout)?$/);
      if (m) n = (m[2] || 'out') + (Number(m[1]) + 1);
      m = n.match(/^(in|out|inout)(quad|cubic|quart|quint)$/) || n.match(/^(quad|cubic|quart|quint)(in|out|inout)$/);
      if (m) n = EASE_WORD[m[1]] ? m[2] + EASE_WORD[m[1]] : m[1] + EASE_WORD[m[2]];
      m = n.match(/^(expo|sine|back)(in|out|inout)$/);
      if (m) n = m[2] + m[1];
      if (n === 'in' || n === 'out' || n === 'inout') n += '3';
      const table = {};
      Object.keys(ease).forEach((k) => { table[k.toLowerCase()] = ease[k]; });
      fn = table[n] || null;
    }
    if (!fn) { warn(null, 'unknown easing "' + key + '".', 'use one of ' + Object.keys(ease).join(', ') + '.'); fn = fallback || ease.out3; }
    easeCache[key] = fn;
    return fn;
  }

  function hashSeed(seed) {
    if (typeof seed === 'number') return seed >>> 0;
    let h = 1779033703 ^ String(seed).length;
    for (let i = 0; i < String(seed).length; i++) { h = Math.imul(h ^ String(seed).charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    return h >>> 0;
  }
  function rng(seed) {
    let a = hashSeed(seed == null ? 1 : seed) || 1;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  // "0.2, .5 80%" -> [0.2, 0.5, 0.8]
  function parseNumberList(str, percentToUnit = true) {
    if (str == null) return [];
    const m = String(str).match(/-?\d*\.?\d+(?:e-?\d+)?%?/gi);
    if (!m) return [];
    return m.map((t) => (t.endsWith('%') && percentToUnit ? parseFloat(t) / 100 : parseFloat(t))).filter((v) => !isNaN(v));
  }
  function num(v, d) { const n = parseFloat(v); return isNaN(n) ? d : n; }
  function attr(el, name) { const v = el.getAttribute(name); return v == null ? null : v.trim(); }

  // Document offset that ignores transforms (so animated elements measure where they rest).
  function docTop(el) { let y = 0; while (el) { y += el.offsetTop; el = el.offsetParent; } return y; }

  // ------------------------------------------------------------------ warnings
  const warned = new Set();
  function describe(el) {
    if (!el || !el.tagName) return 'Elevate';
    let s = el.tagName.toLowerCase();
    if (el.id) s += '#' + el.id;
    else {
      const cls = Array.from(el.classList).filter((c) => !/^(el-|is-)/.test(c)).slice(0, 2);
      if (cls.length) s += '.' + cls.join('.');
    }
    const a = Array.from(el.attributes).find((x) => x.name.indexOf('data-el-') === 0);
    if (a) s += '[' + a.name + (a.value ? '="' + a.value.slice(0, 48) + '"' : '') + ']';
    return s;
  }
  function warn(el, problem, fix) {
    const key = problem + '|' + describe(el);
    if (warned.has(key)) return;
    warned.add(key);
    const msg = '[Elevate] ' + describe(el) + ': ' + problem + (fix ? ' Fix: ' + fix : '');
    if (el) console.warn(msg, el); else console.warn(msg);
  }

  // ------------------------------------------------------------------ events
  const listeners = {};
  const STICKY = { ready: 1, introend: 1 };
  const stickyFired = {};
  function on(ev, fn) {
    (listeners[ev] = listeners[ev] || []).push(fn);
    // ready and introend replay to late subscribers (elevate-fields.js loads after the core).
    if (STICKY[ev] && ev in stickyFired) Promise.resolve().then(() => { if ((listeners[ev] || []).indexOf(fn) >= 0) fn(stickyFired[ev]); });
    return () => off(ev, fn);
  }
  function off(ev, fn) { const l = listeners[ev]; if (!l) return; const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); }
  function emit(ev, detail) {
    if (STICKY[ev]) stickyFired[ev] = detail;
    (listeners[ev] || []).slice().forEach((fn) => { try { fn(detail); } catch (e) { console.error('[Elevate] listener for "' + ev + '" threw', e); } });
    try { document.dispatchEvent(new CustomEvent('el:' + ev, { detail })); } catch (e) { /* old browser */ }
  }

  // ------------------------------------------------------------------ frame loop
  // One shared rAF. Internal tasks read first, then write; then public onFrame callbacks.
  // The loop stops when nothing asks for another frame, and while the tab is hidden.
  const tasks = [];
  const frameSubs = new Set();
  let rafId = 0, lastT = 0, forceAll = true;
  const stats = { frames: 0, running: false, avgDt: 1 / 60 };
  let slowFrames = 0;

  function wake() {
    if (!rafId && !document.hidden) { rafId = requestAnimationFrame(tick); stats.running = true; }
  }
  function tick(t) {
    rafId = 0;
    let dt = lastT ? (t - lastT) / 1000 : 1 / 60;
    lastT = t;
    if (!(dt > 0)) dt = 1 / 60;
    const rawDt = dt;
    // Internal smoothing is frame-rate independent, so it may follow real time down to 10 fps; a 20 fps
    // floor would leave scenes trailing the scroll on a slow device. Public callbacks keep the 0.05 clamp.
    const taskDt = Math.min(dt, 0.1);
    dt = Math.min(dt, 0.05);
    stats.frames++;
    let more = false;
    for (let i = 0; i < tasks.length; i++) if (tasks[i].read && tasks[i].read(t, taskDt)) more = true;
    for (let i = 0; i < tasks.length; i++) if (tasks[i].write && tasks[i].write(t, taskDt)) more = true;
    forceAll = false;
    frameSubs.forEach((fn) => { try { fn(t, dt); } catch (e) { console.error('[Elevate] onFrame callback threw', e); frameSubs.delete(fn); } });
    watchPacing(rawDt);
    if (more || frameSubs.size) { rafId = requestAnimationFrame(tick); }
    else { lastT = 0; stats.running = false; }
  }
  // Automatic degrade: a sustained average under ~40 fps sets env.slow once and tells everyone.
  function watchPacing(rawDt) {
    if (rawDt > 0.25) return;
    stats.avgDt = lerp(stats.avgDt, rawDt, 0.05);
    if (env.slow) return;
    slowFrames = stats.avgDt > 1 / 40 ? slowFrames + 1 : 0;
    if (slowFrames > 120) { env.slow = true; html.classList.add('el-slow'); emit('degrade', { avgFps: Math.round(1 / stats.avgDt) }); }
  }
  function onFrame(fn) {
    frameSubs.add(fn);
    wake();
    return () => frameSubs.delete(fn);
  }
  function addTask(task) { tasks.push(task); return task; }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (rafId) cancelAnimationFrame(rafId); rafId = 0; lastT = 0; stats.running = false; }
    else { forceAll = true; wake(); }
  });

  // ------------------------------------------------------------------ viewport
  let vw = html.clientWidth || window.innerWidth;
  let vh = html.clientHeight || window.innerHeight;
  let rootFont = 16;
  function measureViewport() {
    const w = html.clientWidth || window.innerWidth;
    const h = html.clientHeight || window.innerHeight;
    // On touch screens the URL bar changes the height while scrolling; ignore those small jumps.
    if (!(env.touch && w === vw && Math.abs(h - vh) < 160)) vh = h;
    vw = w;
    env.vw = vw; env.vh = vh;
    rootFont = parseFloat(getComputedStyle(html).fontSize) || 16;
    html.style.setProperty('--el-vh', vh + 'px');
  }
  measureViewport();

  // ------------------------------------------------------------------ scroll tracker
  const scroll = { y: 0, smoothY: 0, v: 0, dir: 1, speed: 0, progress: 0 };
  let prevScrollY = window.scrollY || 0, fastV = 0, slowV = 0;
  scroll.y = scroll.smoothY = prevScrollY;
  const SMOOTH = 0.145;
  addTask({
    read(t, dt) {
      const y = window.scrollY || window.pageYOffset || 0;
      const dy = y - prevScrollY;
      prevScrollY = y;
      scroll.y = y;
      if (dy) scroll.dir = dy > 0 ? 1 : -1;
      // Two filters in series (research/cosmos.md): fast attack, slow release.
      const inst = dy / dt;
      fastV += (inst - fastV) * (1 - Math.exp(-dt / 0.022));
      slowV += (fastV - slowV) * (1 - Math.exp(-dt / 0.227));
      if (Math.abs(slowV) < 0.5 && Math.abs(fastV) < 0.5) { slowV = 0; fastV = 0; }
      scroll.v = slowV;
      scroll.speed = Math.abs(slowV);
      // Frame-rate independent lerp, SPEC 8.6. Jumps (anchors, Home/End) snap instead of sweeping.
      if (env.reduced || Math.abs(dy) > vh * 3) scroll.smoothY = y;
      else scroll.smoothY += (y - scroll.smoothY) * (1 - Math.pow(1 - SMOOTH, dt * 60));
      if (Math.abs(y - scroll.smoothY) < 0.1) scroll.smoothY = y;
      const max = Math.max(1, html.scrollHeight - vh);
      scroll.progress = clamp(scroll.smoothY / max);
      return scroll.smoothY !== y || slowV !== 0 || fastV !== 0;
    }
  });
  window.addEventListener('scroll', wake, { passive: true });

  // ------------------------------------------------------------------ pointer tracker
  const pointer = { x: vw / 2, y: vh / 2, nx: 0, ny: 0, vx: 0, vy: 0, speed: 0, active: false, down: false, lastMove: 0, type: 'mouse' };
  let rawPX = pointer.x, rawPY = pointer.y, prevPX = pointer.x, prevPY = pointer.y, pointerFresh = false;
  function pointerAt(e) {
    rawPX = e.clientX; rawPY = e.clientY; pointer.type = e.pointerType || 'mouse';
    if (!pointerFresh) { prevPX = rawPX; prevPY = rawPY; pointerFresh = true; }
  }
  window.addEventListener('pointermove', (e) => {
    pointerAt(e);
    if (pointer.type === 'mouse' || pointer.type === 'pen' || pointer.down) pointer.active = true;
    pointer.lastMove = now();
    wake();
  }, { passive: true });
  window.addEventListener('pointerdown', (e) => {
    pointerAt(e); pointer.down = true;
    if (e.pointerType === 'touch') { pointer.active = true; prevPX = rawPX; prevPY = rawPY; }
    pointer.lastMove = now(); wake();
  }, { passive: true });
  const pointerUp = (e) => { pointer.down = false; if (e.pointerType === 'touch') { pointer.active = false; pointerFresh = false; } wake(); };
  window.addEventListener('pointerup', pointerUp, { passive: true });
  window.addEventListener('pointercancel', pointerUp, { passive: true });
  document.addEventListener('mouseout', (e) => { if (!e.relatedTarget) { pointer.active = false; wake(); } });
  window.addEventListener('blur', () => { pointer.active = false; pointer.down = false; wake(); });
  addTask({
    read(t, dt) {
      const a = 1 - Math.exp(-dt / 0.08);
      const ivx = (rawPX - prevPX) / dt, ivy = (rawPY - prevPY) / dt;
      prevPX = rawPX; prevPY = rawPY;
      pointer.vx += (ivx - pointer.vx) * a;
      pointer.vy += (ivy - pointer.vy) * a;
      if (Math.abs(pointer.vx) < 0.5 && Math.abs(pointer.vy) < 0.5 && !ivx && !ivy) { pointer.vx = 0; pointer.vy = 0; }
      pointer.speed = Math.hypot(pointer.vx, pointer.vy);
      pointer.x = rawPX; pointer.y = rawPY;
      pointer.nx = clamp((rawPX / vw) * 2 - 1, -1, 1);
      pointer.ny = clamp((rawPY / vh) * 2 - 1, -1, 1);
      return pointer.speed > 0;
    }
  });

  // ------------------------------------------------------------------ visibility watcher
  const watchers = new Map();
  function watch(el, fn, margin) {
    margin = margin || '0px';
    if (!('IntersectionObserver' in window)) { fn(true, null); return () => {}; }
    let w = watchers.get(margin);
    if (!w) {
      const fns = new Map();
      const io = new IntersectionObserver((entries) => entries.forEach((e) => {
        const list = fns.get(e.target);
        if (list) list.slice().forEach((f) => f(e.isIntersecting, e));
      }), { rootMargin: margin });
      w = { io, fns };
      watchers.set(margin, w);
    }
    const list = w.fns.get(el);
    if (list) list.push(fn); else { w.fns.set(el, [fn]); w.io.observe(el); }
    return () => {
      const l = w.fns.get(el); if (!l) return;
      const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1);
      if (!l.length) { w.fns.delete(el); w.io.unobserve(el); }
    };
  }

  // ------------------------------------------------------------------ colour
  const colorCache = new Map();
  let cctx = null;
  function hexColor(s) {
    let h = s.slice(1);
    if (h.length === 3 || h.length === 4) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h.slice(0, 6), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1];
  }
  function rgbString(str) {
    const m = str.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i);
    if (m) return [+m[1], +m[2], +m[3], m[4] == null ? 1 : m[4].slice(-1) === '%' ? parseFloat(m[4]) / 100 : +m[4]];
    const c = str.match(/^color\(srgb\s+([\d.e-]+)\s+([\d.e-]+)\s+([\d.e-]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/i);
    if (c) return [c[1] * 255, c[2] * 255, c[3] * 255, c[4] == null ? 1 : c[4].slice(-1) === '%' ? parseFloat(c[4]) / 100 : +c[4]];
    return null;
  }
  function viaProbe(str) {
    const p = document.createElement('i');
    p.className = 'el-probe';
    p.style.color = str;
    if (!p.style.color) return null;
    (document.body || html).appendChild(p);
    const c = getComputedStyle(p).color;
    p.remove();
    return rgbString(c);
  }
  function viaCanvas(str) {
    try {
      if (!cctx) { const c = document.createElement('canvas'); c.width = c.height = 1; cctx = c.getContext('2d', { willReadFrequently: true }); }
      cctx.fillStyle = '#010203';
      cctx.fillStyle = str;
      if (cctx.fillStyle === '#010203') return viaProbe(str);
      cctx.clearRect(0, 0, 1, 1);
      cctx.fillRect(0, 0, 1, 1);
      const d = cctx.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2], d[3] / 255];
    } catch (e) { return viaProbe(str); }
  }
  function parseColor(str) {
    if (str == null) return null;
    if (Array.isArray(str)) return str;
    str = String(str).trim();
    if (!str) return null;
    if (colorCache.has(str)) return colorCache.get(str);
    let out = null;
    if (/^#[0-9a-f]{3,8}$/i.test(str)) out = hexColor(str);
    else out = rgbString(str) || viaCanvas(str);
    colorCache.set(str, out);
    return out;
  }
  const toLin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const fromLin = (c) => clamp(c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055) * 255;
  function toLab(c) {
    if (c.lab) return c.lab;
    const r = toLin(c[0]), g = toLin(c[1]), b = toLin(c[2]);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    c.lab = [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
    return c.lab;
  }
  // Mix in OKLab so cream to night passes through believable dusk, not grey.
  function mixColor(a, b, t) {
    if (!a) return b; if (!b) return a;
    if (t <= 0) return a; if (t >= 1) return b;
    const A = toLab(a), B = toLab(b);
    const L = lerp(A[0], B[0], t), aa = lerp(A[1], B[1], t), bb = lerp(A[2], B[2], t);
    const l = Math.pow(L + 0.3963377774 * aa + 0.2158037573 * bb, 3);
    const m = Math.pow(L - 0.1055613458 * aa - 0.0638541728 * bb, 3);
    const s = Math.pow(L - 0.0894841775 * aa - 1.291485548 * bb, 3);
    return [
      fromLin(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
      fromLin(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
      fromLin(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
      lerp(a[3], b[3], t)
    ];
  }
  const cssColor = (c) => (c ? 'rgb(' + Math.round(c[0]) + ' ' + Math.round(c[1]) + ' ' + Math.round(c[2]) + ' / ' + r2(c[3]) + ')' : '');
  function luminance(c) { return 0.2126 * toLin(c[0]) + 0.7152 * toLin(c[1]) + 0.0722 * toLin(c[2]); }

  // ------------------------------------------------------------------ modules, init, refresh
  const modules = [];
  const instances = new WeakMap();
  let booted = false;
  function collect(root, selector) {
    const out = [];
    if (root.nodeType === 1 && root.matches(selector)) out.push(root);
    root.querySelectorAll(selector).forEach((n) => out.push(n));
    return out;
  }
  function runModule(m, root) {
    if (!m.selector) { if (!m.ran) { m.ran = true; m.init(root, Elevate); } return; }
    collect(root, m.selector).forEach((el) => {
      if (m.seen.has(el)) return;
      m.seen.add(el);
      try {
        const inst = m.init(el, Elevate);
        if (inst !== undefined) { const map = instances.get(el) || {}; map[m.name] = inst; instances.set(el, map); }
      } catch (e) {
        warn(el, 'module "' + m.name + '" failed: ' + e.message, 'check the attribute value; the element stays in its plain state.');
        console.error(e);
      }
    });
  }
  function register(name, initFn, opts) {
    const m = { name, init: initFn, selector: opts && opts.selector, seen: new WeakSet(), ran: false };
    modules.push(m);
    if (booted) { runModule(m, document); refresh(); }
    return m;
  }
  function init(root) {
    root = root || document;
    modules.forEach((m) => runModule(m, root));
    refreshNow();
  }
  const layoutHooks = [];
  let refreshTimer = 0;
  function refresh() {
    if (!booted) return;
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(refreshNow, 60);
  }
  function refreshNow() {
    clearTimeout(refreshTimer);
    const prevW = vw, prevH = vh;
    readEnv();
    measureViewport();
    // The viewport changed (a width change, or a rotation that changes both): by now the page
    // has already reflowed, so the place is the one kept from before the change, not read now.
    const anchor = booted && (vw !== prevW || vh !== prevH) ? (keptAnchor || captureAnchor()) : null;
    layoutHooks.forEach((fn) => { try { fn(); } catch (e) { console.error('[Elevate] layout step failed', e); } });
    if (anchor) restoreAnchor(anchor);
    anchorFrozen = false;
    if (booted) keepAnchor();
    forceAll = true;
    emit('resize', { vw, vh });
    wake();
  }
  function onLayout(fn) { layoutHooks.push(fn); }

  // ------------------------------------------------------------------ text splitting
  const splitMap = new WeakMap();
  const SPLIT_SKIP = /^(SCRIPT|STYLE|SVG|IMG|BR|CANVAS|VIDEO|PICTURE|TEXTAREA|INPUT|SELECT|CODE|PRE|IFRAME)$/i;
  // Characters as the reader sees them: an emoji family or an accent stays one piece.
  let segmenter = null;
  try { if (window.Intl && Intl.Segmenter) segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' }); } catch (e) { segmenter = null; }
  function graphemes(str) {
    if (segmenter) return Array.from(segmenter.segment(str), (x) => x.segment);
    return Array.from(str);
  }
  // Wraps words (and chars) in spans. Inline children (em, a, strong) stay in place.
  // Screen readers get the plain sentence: aria-label on headings and elements with a role,
  // a visually hidden copy otherwise, and every piece is aria-hidden.
  function splitText(el, kind) {
    const prev = splitMap.get(el);
    if (prev) return prev;
    kind = kind === 'chars' ? 'chars' : kind === 'lines' ? 'lines' : 'words';
    const text = el.textContent.replace(/\s+/g, ' ').trim();
    const res = { el, kind, words: [], chars: [], inners: [], lines: 0, text, orig: Array.from(el.childNodes).map((n) => n.cloneNode(true)), labelled: false };
    const walk = (node) => {
      Array.from(node.childNodes).forEach((ch) => {
        if (ch.nodeType === 3) {
          if (!ch.data) return;
          const frag = document.createDocumentFragment();
          ch.data.split(/([ \t\n\r\f]+)/).forEach((part) => {
            if (!part) return;
            if (/^[ \t\n\r\f]+$/.test(part)) { frag.appendChild(document.createTextNode(' ')); return; }
            const w = document.createElement('span');
            w.className = 'el-w';
            w.setAttribute('aria-hidden', 'true');
            if (kind === 'chars') {
              graphemes(part).forEach((c) => {
                const s = document.createElement('span');
                s.className = 'el-c';
                s.textContent = c;
                w.appendChild(s);
                res.chars.push(s);
              });
            } else {
              const i = document.createElement('span');
              i.className = 'el-wi';
              i.textContent = part;
              w.appendChild(i);
              res.inners.push(i);
            }
            res.words.push(w);
            frag.appendChild(w);
          });
          node.replaceChild(frag, ch);
        } else if (ch.nodeType === 1 && !SPLIT_SKIP.test(ch.tagName) && !ch.classList.contains('el-sr') && !ch.hasAttribute('data-el-nosplit')) {
          if (/^(A|BUTTON)$/.test(ch.tagName) && !ch.hasAttribute('aria-label')) ch.setAttribute('aria-label', ch.textContent.replace(/\s+/g, ' ').trim());
          walk(ch);
        }
      });
    };
    walk(el);
    if (/^H[1-6]$/.test(el.tagName) || el.hasAttribute('role')) {
      if (!el.hasAttribute('aria-label')) { el.setAttribute('aria-label', text); res.labelled = true; }
    } else {
      el.insertBefore(srCopy(text), el.firstChild);
    }
    const pieces = kind === 'chars' ? res.chars : res.words;
    pieces.forEach((p, i) => p.style.setProperty('--i', i));
    el.style.setProperty('--n', pieces.length);
    el.classList.add('el-split');
    splitMap.set(el, res);
    if (kind === 'lines') indexLines(res);
    return res;
  }
  // The screen-reader copy carries its sentence in an attribute that CSS shows as generated
  // content: assistive technology reads it, but it is not a text node, so innerText, copy and
  // find in page see the sentence once (in the visible pieces), never twice.
  function srCopy(text) {
    const sr = document.createElement('span');
    sr.className = 'el-sr';
    sr.setAttribute('data-el-text', text);
    return sr;
  }
  function indexLines(res) {
    let line = -1, last = -1e9;
    const tops = res.words.map((w) => w.offsetTop);
    res.words.forEach((w, i) => {
      if (Math.abs(tops[i] - last) > 3) { line++; last = tops[i]; }
      if (w.__line !== line) { w.__line = line; w.style.setProperty('--i', line); }
    });
    res.lines = line + 1;
    res.el.style.setProperty('--n', res.lines);
  }

  // ================================================================== SCENES
  const sceneList = [];
  const sceneByEl = new WeakMap();
  const freeAnims = [];
  const freeWaypoints = [];

  function sceneOf(el) {
    const host = el && el.closest ? el.closest('[data-el-scene]') : null;
    return host ? sceneByEl.get(host) || null : null;
  }
  function scoped(s, selector) {
    return Array.from(s.el.querySelectorAll(selector)).filter((n) => n.closest('[data-el-scene]') === s.el);
  }
  // "0.2 0.6", ".2, .6", "20% 60%" and "0.2-0.6" all mean 0.2 to 0.6.
  function parseRange(str, d, el) {
    if (str == null || str === '') return d;
    const raw = String(str).replace(/(\d%?)\s*(?:-|to)\s*(?=\.?\d)/gi, '$1 ');
    const n = parseNumberList(raw);
    if (n.some((v) => v < 0 || v > 1)) warn(el || null, 'data-el-range="' + str + '" has a value outside 0 to 1.', 'write two progress values from 0 to 1, like data-el-range="0.2 0.6"; values were clamped.');
    if (n.length >= 2) return [clamp(Math.min(n[0], n[1])), clamp(Math.max(n[0], n[1]))];
    if (n.length === 1) return [clamp(n[0]), 1];
    warn(el || null, 'data-el-range="' + str + '" has no numbers.', 'write two progress values from 0 to 1, like data-el-range="0.2 0.6".');
    return d;
  }
  // A plain number attribute; warns when the value is not a number instead of silently using the default.
  function numAttr(el, name, d, hint) {
    const v = attr(el, name);
    if (v == null || v === '') return d;
    const n = Number(v);
    if (isNaN(n)) { warn(el, name + '="' + v + '" is not a number.', hint + ' Using ' + d + '.'); return d; }
    return n;
  }

  // ---- keyframe tracks: data-el-anim="0: y 40vh, opacity 0 | .5: y 0, opacity 1 | 1: scale 1.2"
  const PROP_ALIAS = {
    x: 'x', tx: 'x', translatex: 'x', y: 'y', ty: 'y', translatey: 'y', z: 'z', tz: 'z', translatez: 'z',
    s: 'scale', scale: 'scale', sx: 'scaleX', scalex: 'scaleX', sy: 'scaleY', scaley: 'scaleY',
    r: 'rotate', rot: 'rotate', rotate: 'rotate', rotation: 'rotate', rotatez: 'rotate', rz: 'rotate',
    rx: 'rotateX', rotatex: 'rotateX', ry: 'rotateY', rotatey: 'rotateY',
    skew: 'skewX', skewx: 'skewX', skewy: 'skewY',
    o: 'opacity', opacity: 'opacity', alpha: 'opacity', fade: 'opacity',
    blur: 'blur', brightness: 'brightness', saturate: 'saturate', grayscale: 'grayscale', greyscale: 'grayscale',
    clip: 'clip', inset: 'clip', circle: 'circle', wipe: 'wipe'
  };
  const PROP_KIND = {
    x: 'len', y: 'len', z: 'len', blur: 'len', circle: 'len',
    scale: 'num', scaleX: 'num', scaleY: 'num', opacity: 'num', brightness: 'num', saturate: 'num', grayscale: 'num', wipe: 'num',
    rotate: 'ang', rotateX: 'ang', rotateY: 'ang', skewX: 'ang', skewY: 'ang', clip: 'inset'
  };
  const LEN0 = { n: 0, u: 'px' };
  const PROP_DEFAULT = {
    x: LEN0, y: LEN0, z: LEN0, blur: LEN0, circle: { n: 150, u: '%' },
    scale: 1, scaleX: 1, scaleY: 1, opacity: 1, brightness: 1, saturate: 1, grayscale: 0, wipe: 1,
    rotate: 0, rotateX: 0, rotateY: 0, skewX: 0, skewY: 0, clip: [LEN0, LEN0, LEN0, LEN0]
  };
  const TRANSFORM_PROPS = ['x', 'y', 'z', 'rotate', 'rotateX', 'rotateY', 'skewX', 'skewY', 'scale', 'scaleX', 'scaleY'];
  const FILTER_PROPS = ['blur', 'brightness', 'saturate', 'grayscale'];

  function splitTop(str, sep) {
    const out = []; let depth = 0, cur = '';
    for (const ch of str) {
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      if (ch === sep && depth === 0) { out.push(cur); cur = ''; } else cur += ch;
    }
    out.push(cur);
    return out.map((s) => s.trim()).filter(Boolean);
  }
  function parseLen(v, defUnit) {
    const m = String(v).trim().match(/^(-?\d*\.?\d+(?:e-?\d+)?)\s*([a-z%]*)$/i);
    if (!m) return null;
    const u = (m[2] || defUnit).toLowerCase();
    if (!/^(px|%|vw|vh|svh|lvh|dvh|vmin|vmax|rem|em)$/.test(u)) return null;
    return { n: parseFloat(m[1]), u };
  }
  function parseAngle(v) {
    const m = String(v).trim().match(/^(-?\d*\.?\d+)\s*(deg|turn|rad|grad)?$/i);
    if (!m) return null;
    const n = parseFloat(m[1]), u = (m[2] || 'deg').toLowerCase();
    return u === 'turn' ? n * 360 : u === 'rad' ? (n * 180) / Math.PI : u === 'grad' ? n * 0.9 : n;
  }
  function parseValue(prop, kind, raw) {
    let v = raw.trim();
    if (kind === 'len') return parseLen(v, prop === 'circle' ? '%' : 'px');
    if (kind === 'ang') return parseAngle(v);
    if (kind === 'num') {
      const m = v.match(/^(-?\d*\.?\d+)(%?)$/);
      if (!m) return null;
      return m[2] ? parseFloat(m[1]) / 100 : parseFloat(m[1]);
    }
    if (kind === 'inset') {
      v = v.replace(/^inset\(/i, '').replace(/\)$/, '');
      const parts = v.split(/\s+/).map((p) => parseLen(p, '%'));
      if (!parts.length || parts.some((p) => !p)) return null;
      const [t, r = t, b = t, l = r] = parts;
      return [t, r, b, l];
    }
    return null;
  }
  function parseCustom(raw) {
    const m = raw.trim().match(/^(-?\d*\.?\d+)\s*([a-z%]*)$/i);
    return m ? { n: parseFloat(m[1]), u: m[2] || '', s: null } : { n: 0, u: '', s: raw.trim() };
  }

  function compileAnim(str, el) {
    const stops = [];
    splitTop(str, '|').forEach((chunk) => {
      const ci = chunk.indexOf(':');
      if (ci < 0) { warn(el, 'stop "' + chunk + '" has no position.', 'write stops as "0: y 40px, opacity 0 | 1: y 0, opacity 1".'); return; }
      const label = chunk.slice(0, ci).trim().toLowerCase().split(/\s+/);
      let at = null, easeName = null;
      label.forEach((tok) => {
        if (tok === 'start' || tok === 'from') at = 0;
        else if (tok === 'end' || tok === 'to') at = 1;
        else if (/^-?\d*\.?\d+%?$/.test(tok) && at === null) at = tok.slice(-1) === '%' ? parseFloat(tok) / 100 : parseFloat(tok);
        else easeName = tok;
      });
      if (at === null) { warn(el, 'stop "' + chunk + '" has no numeric position.', 'start each stop with a number from 0 to 1, like ".5: opacity 1".'); return; }
      if (at > 1 && at <= 100) { warn(el, 'stop position ' + at + ' is above 1.', 'positions are 0 to 1 (or percentages like 50%); read as ' + at / 100 + '.'); at /= 100; }
      at = clamp(at);
      const decls = {};
      splitTop(chunk.slice(ci + 1), ',').forEach((d) => {
        const m = d.match(/^(--[\w-]+|[a-zA-Z]+)\s*[:=]?\s*(.+)$/);
        if (!m) { warn(el, 'cannot read "' + d + '".', 'write "property value", like "y 40px" or "opacity 0".'); return; }
        const name = m[1];
        if (name.indexOf('--') === 0) { decls[name] = { kind: 'custom', v: parseCustom(m[2]) }; return; }
        const prop = PROP_ALIAS[name.toLowerCase()];
        if (!prop) { warn(el, 'unknown property "' + name + '" in data-el-anim.', 'use x, y, z, scale, scaleX, scaleY, rotate, rotateX, rotateY, skewX, skewY, opacity, blur, brightness, saturate, grayscale, clip, circle, wipe or a --custom-property.'); return; }
        const kind = PROP_KIND[prop];
        const v = parseValue(prop, kind, m[2]);
        if (v === null) { warn(el, 'cannot read value "' + m[2] + '" for ' + prop + '.', kind === 'len' ? 'use a number with px, %, vw, vh, rem or em.' : kind === 'ang' ? 'use degrees, like 12 or 12deg.' : kind === 'inset' ? 'use 1 to 4 lengths, like "clip 0 0 100% 0".' : 'use a plain number.'); return; }
        decls[prop] = { kind, v };
      });
      stops.push({ at, ease: easeName ? getEase(easeName) : null, decls });
    });
    stops.sort((a, b) => a.at - b.at);
    const tracks = {};
    stops.forEach((st, si) => {
      Object.keys(st.decls).forEach((prop) => {
        const d = st.decls[prop];
        if (!tracks[prop]) {
          tracks[prop] = { prop, kind: d.kind, keys: [] };
          // A property that first appears at a later stop starts from its resting value at the stop before.
          if (si > 0) tracks[prop].keys.push({ at: stops[si - 1].at, v: d.kind === 'custom' ? { n: 0, u: d.v.u, s: d.v.s } : PROP_DEFAULT[prop], ease: null });
        }
        tracks[prop].keys.push({ at: st.at, v: d.v, ease: st.ease });
      });
    });
    const list = Object.keys(tracks).map((k) => tracks[k]);
    return {
      tracks: list,
      hasTransform: list.some((t) => TRANSFORM_PROPS.indexOf(t.prop) >= 0),
      hasFilter: list.some((t) => FILTER_PROPS.indexOf(t.prop) >= 0)
    };
  }

  function resolveLen(L, elFont) {
    const n = L.n;
    switch (L.u) {
      case '%': return [0, n];
      case 'vw': return [(n * vw) / 100, 0];
      case 'vh': case 'svh': case 'lvh': case 'dvh': return [(n * vh) / 100, 0];
      case 'vmin': return [(n * Math.min(vw, vh)) / 100, 0];
      case 'vmax': return [(n * Math.max(vw, vh)) / 100, 0];
      case 'rem': return [n * rootFont, 0];
      case 'em': return [n * elFont, 0];
      default: return [n, 0];
    }
  }
  const fmtLen = (l) => (l[1] ? 'calc(' + r2(l[0]) + 'px + ' + r2(l[1]) + '%)' : r2(l[0]) + 'px');
  function evalTrack(tr, t, defEase, elFont) {
    const k = tr.keys;
    let a = k[0], b = k[0], e = 0;
    if (t <= k[0].at) { a = b = k[0]; }
    else if (t >= k[k.length - 1].at) { a = b = k[k.length - 1]; }
    else {
      for (let i = 0; i < k.length - 1; i++) {
        if (t >= k[i].at && t < k[i + 1].at) { a = k[i]; b = k[i + 1]; break; }
      }
      const span = b.at - a.at;
      e = span > 0 ? (b.ease || defEase)((t - a.at) / span) : 1;
    }
    switch (tr.kind) {
      case 'len': {
        const A = resolveLen(a.v, elFont), B = resolveLen(b.v, elFont);
        return [lerp(A[0], B[0], e), lerp(A[1], B[1], e)];
      }
      case 'inset': return a.v.map((av, i) => { const A = resolveLen(av, elFont), B = resolveLen(b.v[i], elFont); return [lerp(A[0], B[0], e), lerp(A[1], B[1], e)]; });
      case 'custom':
        if (a.v.s !== null || b.v.s !== null) return (e >= 1 ? b.v.s : a.v.s) || '';
        return r4(lerp(a.v.n, b.v.n, e)) + (a.v.u || b.v.u);
      default: return lerp(a.v, b.v, e);
    }
  }

  function makeAnim(el, scene) {
    const str = el.getAttribute('data-el-anim') || '';
    const compiled = compileAnim(str, el);
    if (!compiled.tracks.length) return null;
    const a = {
      el, scene, compiled,
      range: parseRange(attr(el, 'data-el-range'), [0, 1], el),
      ease: getEase(attr(el, 'data-el-ease') || (scene && scene.easeName) || 'inOut2'),
      by: attr(el, 'data-el-by') === 'panel' ? 'panel' : attr(el, 'data-el-by') === 'page' ? 'page' : 'scene',
      panel: null, last: {}, font: 16, top: 0, h: 0, p: -1
    };
    if (a.by === 'panel') a.panel = el.closest('.el-panel');
    if (compiled.hasTransform && el.hasAttribute('data-el-flood')) warn(el, 'data-el-anim and data-el-flood both move this element.', 'put data-el-anim on a wrapper or a child.');
    return a;
  }
  function writeAnim(a, p) {
    const local = clamp(invLerp(a.range[0], a.range[1], p));
    const el = a.el, last = a.last, v = {};
    a.compiled.tracks.forEach((tr) => { v[tr.prop] = evalTrack(tr, local, a.ease, a.font); });
    if (a.compiled.hasTransform) {
      let s = '';
      if (v.x || v.y || v.z) s += 'translate3d(' + fmtLen(v.x || [0, 0]) + ', ' + fmtLen(v.y || [0, 0]) + ', ' + fmtLen(v.z || [0, 0]) + ')';
      if (v.rotate !== undefined) s += ' rotate(' + r2(v.rotate) + 'deg)';
      if (v.rotateX !== undefined) s += ' rotateX(' + r2(v.rotateX) + 'deg)';
      if (v.rotateY !== undefined) s += ' rotateY(' + r2(v.rotateY) + 'deg)';
      if (v.skewX !== undefined || v.skewY !== undefined) s += ' skew(' + r2(v.skewX || 0) + 'deg, ' + r2(v.skewY || 0) + 'deg)';
      if (v.scale !== undefined || v.scaleX !== undefined || v.scaleY !== undefined) {
        const sc = v.scale === undefined ? 1 : v.scale;
        s += ' scale(' + r4(sc * (v.scaleX === undefined ? 1 : v.scaleX)) + ', ' + r4(sc * (v.scaleY === undefined ? 1 : v.scaleY)) + ')';
      }
      s = s.trim();
      if (s !== last.transform) { el.style.transform = s; last.transform = s; }
    }
    if (v.opacity !== undefined) { const o = String(r4(clamp(v.opacity))); if (o !== last.opacity) { el.style.opacity = o; last.opacity = o; } }
    if (a.compiled.hasFilter) {
      let f = '';
      if (v.blur) f += ' blur(' + r2(Math.max(0, v.blur[0])) + 'px)';
      if (v.brightness !== undefined) f += ' brightness(' + r4(v.brightness) + ')';
      if (v.saturate !== undefined) f += ' saturate(' + r4(v.saturate) + ')';
      if (v.grayscale !== undefined) f += ' grayscale(' + r4(v.grayscale) + ')';
      f = f.trim() || 'none';
      if (f !== last.filter) { el.style.filter = f; last.filter = f; }
    }
    if (v.clip || v.circle) {
      const c = v.clip ? 'inset(' + v.clip.map(fmtLen).join(' ') + ')' : 'circle(' + fmtLen(v.circle) + ' at 50% 50%)';
      if (c !== last.clip) { el.style.clipPath = c; last.clip = c; }
    }
    if (v.wipe !== undefined) { const w = String(r4(v.wipe)); if (w !== last.wipe) { el.style.setProperty('--wipe', w); last.wipe = w; } }
    a.compiled.tracks.forEach((tr) => {
      if (tr.kind !== 'custom') return;
      const val = String(v[tr.prop]);
      if (val !== last[tr.prop]) { el.style.setProperty(tr.prop, val); last[tr.prop] = val; }
    });
  }
  function clearAnim(a) {
    const s = a.el.style;
    s.transform = ''; s.opacity = ''; s.filter = ''; s.clipPath = ''; s.removeProperty('--wipe');
    a.compiled.tracks.forEach((tr) => { if (tr.kind === 'custom') s.removeProperty(tr.prop); });
    a.last = {};
  }

  // ---- waypoints: data-el-at="0.4" [data-el-at-class="is-dark"] [data-el-at-target="html"]
  function makeWaypoint(el, scene) {
    const raw = attr(el, 'data-el-at') || '';
    const nums = parseNumberList(raw);
    if (!nums.length) { warn(el, 'data-el-at needs a progress value.', 'write data-el-at="0.4" (0 to 1).'); return null; }
    let at = nums[0];
    if (at > 1 && at <= 100) at /= 100;
    const word = raw.replace(/-?\d*\.?\d+%?/g, '').trim().split(/\s+/)[0];
    const cls = attr(el, 'data-el-at-class') || word || 'is-at';
    const sel = attr(el, 'data-el-at-target');
    let target = el;
    if (sel) {
      target = sel === 'html' || sel === 'root' ? html : sel === 'body' ? document.body : document.querySelector(sel);
      if (!target) { warn(el, 'data-el-at-target "' + sel + '" matches nothing.', 'use "html", "body" or a CSS selector that exists.'); target = el; }
    }
    return { el, scene, at: clamp(at), cls, target, state: null, fns: [] };
  }
  function updateWaypoint(w, p) {
    const onNow = p >= w.at && !(w.at === 0 && p <= 0);
    if (onNow === w.state) return;
    const first = w.state === null;
    w.state = onNow;
    if (w.cls) w.target.classList.toggle(w.cls, onNow);
    if (first && !onNow) return;
    w.fns.forEach((f) => { try { (onNow ? f.on : f.off) && (onNow ? f.on : f.off)(w); } catch (e) { console.error(e); } });
    if (w.el) w.el.dispatchEvent(new CustomEvent('el:at', { bubbles: true, detail: { on: onNow, at: w.at } }));
    emit('at', { el: w.el, at: w.at, on: onNow, scene: w.scene ? w.scene.el : null, dir: scroll.dir });
  }

  // ---- flood: an element grows to fill the viewport and its colour becomes the next theme
  function makeFlood(el, scene) {
    const theme = (attr(el, 'data-el-flood') || '').toLowerCase();
    if (!theme) warn(el, 'data-el-flood needs the theme it floods into.', 'write data-el-flood="night" and define [data-el-theme-def="night"] in CSS.');
    return {
      el, scene, theme,
      range: parseRange(attr(el, 'data-el-range'), [0.25, 0.75], el),
      ease: getEase(attr(el, 'data-el-ease') || 'inOut3'),
      centre: attr(el, 'data-el-flood-center') !== 'false',
      dx: 0, dy: 0, S: 1, from: null, last: {}, f: -1
    };
  }
  function layoutFlood(fl) {
    const el = fl.el;
    el.style.transform = '';
    el.classList.remove('el-flooding');
    const r = el.getBoundingClientRect(), st = fl.scene.stage.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const w = Math.max(1, r.width), h = Math.max(1, r.height);
    const cx = r.left - st.left + w / 2, cy = r.top - st.top + h / 2;
    const rad = Math.min(parseFloat(cs.borderTopLeftRadius) || 0, Math.min(w, h) / 2);
    const gw = Math.max(1, w - 0.6 * rad), gh = Math.max(1, h - 0.6 * rad);
    if (fl.centre) { fl.dx = vw / 2 - cx; fl.dy = vh / 2 - cy; fl.S = Math.max(vw / gw, vh / gh) * 1.02; }
    else { fl.dx = 0; fl.dy = 0; fl.S = Math.max((2 * Math.max(cx, vw - cx)) / gw, (2 * Math.max(cy, vh - cy)) / gh) * 1.02; }
    const bg = parseColor(cs.backgroundColor);
    fl.from = bg && bg[3] > 0.01 ? bg : parseColor(themeState.current['--el-accent']) || [128, 128, 128, 1];
    fl.box = { x: cx, y: cy, w, h, rad }; // in stage coordinates: a pinned stage sits at the top left of the viewport
    fl.last = {}; fl.f = -1;
    el.classList.add('el-flooding');
  }
  // Whether the flooding element, grown to f, covers every corner of the viewport (a rounded box).
  function floodCovers(fl, f) {
    const b = fl.box, sc = 1 + (fl.S - 1) * f, X = b.x + fl.dx * f, Y = b.y + fl.dy * f;
    const hw = (b.w / 2) * sc, hh = (b.h / 2) * sc, R = b.rad * sc;
    return [[0, 0], [vw, 0], [0, vh], [vw, vh]].every(([x, y]) => {
      const qx = Math.abs(x - X), qy = Math.abs(y - Y);
      if (qx > hw || qy > hh) return false;
      if (qx <= hw - R || qy <= hh - R) return true;
      return Math.hypot(qx - (hw - R), qy - (hh - R)) <= R;
    });
  }
  // The scene progress at which the flood first covers the screen: the page changes world there,
  // so the switch is never seen and text over the flood never waits in the old ink.
  function floodCoverP(fl) {
    if (!fl.box) return fl.range[1];
    let a = fl.range[0], b = fl.range[1];
    if (!floodCovers(fl, 1)) return b;
    for (let n = 0; n < 20; n++) {
      const m = (a + b) / 2;
      if (floodCovers(fl, fl.ease(clamp(invLerp(fl.range[0], fl.range[1], m))))) b = m; else a = m;
    }
    return b;
  }
  function writeFlood(fl, p) {
    const f = fl.ease(clamp(invLerp(fl.range[0], fl.range[1], p)));
    if (f === fl.f) return;
    fl.f = f;
    const t = 'translate3d(' + r2(fl.dx * f) + 'px, ' + r2(fl.dy * f) + 'px, 0) scale(' + r4(1 + (fl.S - 1) * f) + ')';
    if (t !== fl.last.t) { fl.el.style.transform = t; fl.last.t = t; }
    const target = themeTokens(fl.theme)['--el-bg'];
    const c = cssColor(mixColor(fl.from, target, f));
    if (c !== fl.last.c) { fl.el.style.setProperty('--el-flood-bg', c); fl.last.c = c; }
    fl.el.style.setProperty('--el-flood', r4(f));
    fl.el.classList.toggle('is-flooded', f >= 0.999);
  }
  function clearFlood(fl) {
    fl.el.style.transform = ''; fl.el.style.removeProperty('--el-flood-bg'); fl.el.style.removeProperty('--el-flood');
    fl.el.classList.remove('el-flooding', 'is-flooded'); fl.last = {}; fl.f = -1;
  }

  // ---- wipe: data-el-wipe="left out .78 .99"
  function makeWipe(el, scene) {
    const raw = (attr(el, 'data-el-wipe') || '').toLowerCase();
    const dir = (raw.match(/\b(left|right|up|down)\b/) || [0, 'left'])[1];
    const mode = /\bin\b/.test(raw) ? 'in' : 'out';
    const nums = parseNumberList(raw);
    el.classList.add('el-wipe-' + dir);
    if (nums.length < 2 || !scene) return null;
    const phoneOff = /^(none|off|false)$/.test((attr(el, 'data-el-wipe-phone') || '').toLowerCase());
    return { el, scene, mode, range: [clamp(nums[0]), clamp(nums[1])], last: '', phoneOff };
  }
  function writeWipe(w, p) {
    // On a phone nothing may overlap this exit, so the wipe would leave an empty screen.
    if (w.phoneOff && env.phone) { if (w.last !== 'off') { w.el.style.removeProperty('--wipe'); w.last = 'off'; } return; }
    const q = clamp(invLerp(w.range[0], w.range[1], p));
    const v = String(r4(w.mode === 'out' ? 1 - q : q));
    if (v !== w.last) { w.el.style.setProperty('--wipe', v); w.last = v; }
  }

  // data-el-length is in viewport heights: "3". "300vh" is read as 3, with a warning.
  function sceneLength(el) {
    const v = attr(el, 'data-el-length');
    if (v == null || v === '') return null;
    const m = v.match(/^(-?\d*\.?\d+)\s*([a-z%]*)$/i);
    if (!m) { warn(el, 'data-el-length="' + v + '" is not a number.', 'write the length in viewport heights, like data-el-length="3"; using 2.'); return null; }
    let n = parseFloat(m[1]);
    const unit = m[2].toLowerCase();
    if (/^(s|l|d)?vh$|^%$/.test(unit)) { warn(el, 'data-el-length="' + v + '" has a unit.', 'the length is already in viewport heights: write data-el-length="' + r2(n / 100) + '".'); n /= 100; }
    else if (unit) { warn(el, 'data-el-length="' + v + '" has a unit.', 'write a plain number of viewport heights, like data-el-length="3"; using 2.'); return null; }
    if (n > 12) warn(el, 'data-el-length="' + v + '" makes a scene ' + n + ' screens tall.', 'the value is in viewport heights; most scenes use 2 to 5.');
    return n;
  }

  function initScene(el) {
    const outer = el.parentElement && el.parentElement.closest('[data-el-scene]');
    if (outer) {
      warn(el, 'a scene inside another scene (' + describe(outer) + ') cannot pin: the outer stage is one screen tall.', 'make the scenes siblings, or turn the inner one into a plain element with data-el-anim.');
      return undefined;
    }
    const raw = (attr(el, 'data-el-scene') || '').toLowerCase();
    let kind = 'pin';
    if (/^(h|x|horizontal|sideways|row|axis)$/.test(raw)) kind = 'horizontal';
    else if (raw && !/^(pin|pinned|v|y|vertical|true|stage)$/.test(raw)) warn(el, 'unknown scene type "' + raw + '".', 'use data-el-scene (pinned, vertical) or data-el-scene="horizontal".');
    const s = {
      el, kind, index: sceneList.length, p: 0, raw: 0, sp: 0, written: -1, top: 0, height: 0, dist: 1, mode: '',
      anims: [], waypoints: [], floods: [], wipes: [], scrubs: [], stepEls: [], callbacks: [], panels: [], seqs: [],
      steps: 0, step: 0, active: false, near: false, travel: 0, trackLeft: 0, stage: null, track: null,
      easeName: attr(el, 'data-el-ease'), length: sceneLength(el),
      ratio: numAttr(el, 'data-el-ratio', 1.5, 'use 1.2 (calm) to 2 (fast).'), smooth: null, overlap: 0, overAbove: false,
      phoneMode: 'swipe', reducedMode: 'stack'
    };
    if (s.length !== null && s.length < 1.05) { warn(el, 'data-el-length="' + s.length + '" is too short to pin.', 'use a number of viewport heights above 1, like 2.5; using 1.5.'); s.length = 1.5; }
    if (kind === 'horizontal' && s.length !== null) warn(el, 'data-el-length is ignored on a horizontal scene; its length comes from the track width.', 'remove data-el-length, and use data-el-ratio (default 1.5) to change the speed.');
    if (!(s.ratio > 0)) { warn(el, 'data-el-ratio must be a positive number.', 'use 1.2 (calm) to 2 (fast); using 1.5.'); s.ratio = 1.5; }
    const sm = (attr(el, 'data-el-smooth') || '').toLowerCase();
    if (sm === 'off' || sm === 'none' || sm === 'false' || sm === '0' || sm === '1') s.smooth = 'native';
    else if (sm) { const k = num(sm, NaN); if (k > 0 && k < 1) s.smooth = k; else warn(el, 'data-el-smooth="' + sm + '" is not a lerp factor.', 'use a number between 0 and 1 (0.08 heavy, 0.3 light) or "off".'); }
    const ov = (attr(el, 'data-el-overlap') || '').toLowerCase();
    if (ov) { s.overlap = Math.max(0, num(parseNumberList(ov)[0], 0)); s.overAbove = /above|over|top/.test(ov); }
    const pm = (attr(el, 'data-el-phone') || '').toLowerCase();
    if (pm) { if (/^(swipe|stack|pin)$/.test(pm)) s.phoneMode = pm; else warn(el, 'data-el-phone="' + pm + '" is unknown.', 'use swipe, stack or pin.'); }
    const rm = (attr(el, 'data-el-reduced') || '').toLowerCase();
    if (rm === 'swipe') s.reducedMode = 'swipe';

    let stage = Array.from(el.children).find((c) => c.classList.contains('el-stage'));
    if (!stage) {
      stage = document.createElement('div');
      stage.className = 'el-stage';
      while (el.firstChild) stage.appendChild(el.firstChild);
      el.appendChild(stage);
    }
    s.stage = stage;
    // Browsers without overflow: clip can still scroll the stage (focus, find in page); undo it at once.
    stage.addEventListener('scroll', () => { if (stage.scrollLeft || stage.scrollTop) { stage.scrollLeft = 0; stage.scrollTop = 0; } }, { passive: true });

    if (kind === 'horizontal') {
      let track = stage.querySelector('.el-track');
      if (!track) {
        const panels = stage.querySelectorAll('.el-panel');
        if (panels.length) {
          track = document.createElement('div');
          track.className = 'el-track';
          panels[0].parentNode.insertBefore(track, panels[0]);
          panels.forEach((p) => track.appendChild(p));
        } else {
          const cands = Array.from(stage.querySelectorAll('*')).filter((c) => c.children.length > 1 && c.closest('[data-el-scene]') === el);
          track = cands.sort((a, b) => b.children.length - a.children.length)[0] || null;
          if (track) { track.classList.add('el-track'); warn(el, 'horizontal scene has no .el-track; using ' + describe(track) + ' as the track.', 'mark the row with class="el-track" and each item with class="el-panel".'); }
        }
      }
      if (!track) { warn(el, 'horizontal scene has nothing to move.', 'put a <div class="el-track"> with <div class="el-panel"> children inside the scene.'); s.kind = 'pin'; }
      else {
        s.track = track;
        s.panels = Array.from(track.children);
        s.panels.forEach((p) => p.classList.add('el-panel'));
        s.panels = s.panels.map((p) => ({ el: p, left: 0, w: 0, pp: -1, pc: 2 }));
        // Panels that carry worlds keep walking on a phone: a swipe strip would drop the colour changes.
        if (!attr(el, 'data-el-phone') && s.panels.some((p) => p.el.hasAttribute('data-el-theme'))) s.phoneMode = 'pin';
        track.addEventListener('scroll', () => { s.swipeDirty = true; wake(); }, { passive: true });
      }
    }
    sceneByEl.set(el, s);
    sceneList.push(s);
    s.anims = scoped(s, '[data-el-anim]').filter((n) => attr(n, 'data-el-by') !== 'page').map((n) => makeAnim(n, s)).filter(Boolean);
    s.waypoints = scoped(s, '[data-el-at]').concat(el.hasAttribute('data-el-at') ? [el] : []).map((n) => makeWaypoint(n, s)).filter(Boolean);
    s.floods = scoped(s, '[data-el-flood]').map((n) => makeFlood(n, s));
    s.wipes = scoped(s, '[data-el-wipe]').map((n) => makeWipe(n, s)).filter(Boolean);
    s.stepEls = scoped(s, '[data-el-step]').map((n) => {
      const set = parseNumberList(n.getAttribute('data-el-step'), false).map(Math.round);
      if (!set.length) warn(n, 'data-el-step="' + n.getAttribute('data-el-step') + '" has no step number.', 'write the step numbers it shows, like data-el-step="1" or data-el-step="2 3".');
      return { el: n, set };
    });
    s.steps = Math.round(numAttr(el, 'data-el-steps', 0, 'write the number of steps, like data-el-steps="3".'));
    if (!s.steps && s.stepEls.length) s.steps = Math.max.apply(null, s.stepEls.map((x) => Math.max.apply(null, x.set.concat(1))));
    checkStickyAncestors(el);
    s.unwatch = watch(el, (vis) => { s.near = vis; el.classList.toggle('el-near', vis); }, '50% 0px 50% 0px');
    return s;
  }
  function checkStickyAncestors(el) {
    const htmlCS = getComputedStyle(html);
    const htmlVisible = htmlCS.overflowX === 'visible' && htmlCS.overflowY === 'visible';
    for (let a = el.parentElement; a && a !== html; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (/(hidden|auto|scroll)/.test(cs.overflowX + ' ' + cs.overflowY)) {
        if (a === document.body && htmlVisible) continue; // body overflow is passed to the viewport
        warn(el, 'an ancestor (' + describe(a) + ') has overflow ' + cs.overflowX + '/' + cs.overflowY + ', so the sticky stage cannot pin.', 'use overflow: clip on that ancestor instead of hidden.');
        return;
      }
    }
  }

  function sceneMode(s) {
    if (env.reduced) return s.kind === 'horizontal' ? s.reducedMode : 'static';
    if (s.kind === 'horizontal' && env.phone && s.phoneMode !== 'pin') return s.phoneMode;
    return s.kind === 'horizontal' ? 'hpin' : 'pin';
  }
  const MODE_CLASSES = ['el-scene-on', 'el-h', 'el-swipe', 'el-stack', 'el-static', 'el-over-above'];
  function layoutScenes() {
    // Pass 1, writes: modes and classes.
    sceneList.forEach((s) => {
      const mode = sceneMode(s);
      const changed = mode !== s.mode;
      s.mode = mode;
      const c = s.el.classList;
      c.toggle('el-scene-on', mode === 'pin' || mode === 'hpin');
      c.toggle('el-h', s.kind === 'horizontal');
      c.toggle('el-swipe', mode === 'swipe');
      c.toggle('el-stack', mode === 'stack');
      c.toggle('el-static', mode === 'static' || mode === 'stack' || mode === 'swipe');
      c.toggle('el-over-above', s.overAbove);
      if (s.track) s.track.style.transform = '';
      s.floods.forEach(clearFlood);
      if (mode === 'static' || mode === 'stack' || mode === 'swipe') {
        s.anims.forEach(clearAnim);
        s.wipes.forEach((w) => { w.el.style.removeProperty('--wipe'); w.last = ''; });
        s.el.style.setProperty('--p', '1');
      }
      if (changed) s.written = -1;
      const prev = s.el.previousElementSibling;
      if (prev) prev.classList.toggle('el-overlap-prev', s.overlap > 0 && !s.overAbove && (mode === 'pin' || mode === 'hpin'));
    });
    // Pass 2, reads: track widths, then heights written.
    const pinned = sceneList.filter((s) => s.mode === 'pin' || s.mode === 'hpin');
    pinned.forEach((s) => {
      if (s.mode === 'hpin') {
        s.trackLeft = s.track.offsetLeft;
        s.travel = Math.max(0, s.trackLeft + s.track.offsetWidth - vw);
        s.panels.forEach((p) => { p.left = p.el.offsetLeft; p.w = p.el.offsetWidth; });
        s.dist = Math.max(1, s.travel / s.ratio);
        s.height = s.dist + vh;
      } else {
        s.height = (s.length || 2) * vh;
        s.dist = Math.max(1, s.height - vh);
      }
    });
    pinned.forEach((s) => {
      s.el.style.setProperty('--el-h', Math.round(s.height) + 'px');
      s.el.style.setProperty('--el-ov', Math.round(s.overlap * vh) + 'px');
    });
    sceneList.forEach((s) => { if (s.mode !== 'pin' && s.mode !== 'hpin') { s.el.style.removeProperty('--el-h'); s.el.style.removeProperty('--el-ov'); } });
    // Pass 3, reads after the heights settle.
    sceneList.forEach((s) => {
      s.top = docTop(s.el);
      if (s.mode !== 'pin' && s.mode !== 'hpin') { s.height = s.el.offsetHeight; s.dist = Math.max(1, s.height - vh); }
      if (s.mode === 'swipe') { s.trackLeft = s.track.getBoundingClientRect().left; s.panels.forEach((p) => { p.left = p.el.offsetLeft; p.w = p.el.offsetWidth; }); }
      s.anims.forEach((a) => { a.font = parseFloat(getComputedStyle(a.el).fontSize) || 16; });
    });
    sceneList.forEach((s) => { if (s.mode === 'pin' || s.mode === 'hpin') s.floods.forEach(layoutFlood); });
    // Elements animated outside scenes run on their passage through the viewport.
    freeAnims.forEach((a) => {
      const t = a.el.style.transform; a.el.style.transform = '';
      a.top = docTop(a.el); a.h = a.el.offsetHeight; a.font = parseFloat(getComputedStyle(a.el).fontSize) || 16;
      a.el.style.transform = t;
      if (env.reduced) clearAnim(a);
      a.p = -1;
    });
    freeWaypoints.forEach((w) => { w.top = docTop(w.el); w.h = w.el.offsetHeight; });
  }

  function writePanels(s, x) {
    if (s.quiet) return;
    s.panels.forEach((p) => {
      const left = s.trackLeft + p.left + x;
      const pp = r4(clamp((vw - left) / (vw + p.w)));
      const pc = r4(clamp((left + p.w / 2 - vw / 2) / (vw / 2 + p.w / 2), -1, 1));
      if (pp !== p.pp) { p.el.style.setProperty('--pp', pp); p.pp = pp; }
      if (pc !== p.pc) { p.el.style.setProperty('--pc', pc); p.pc = pc; }
    });
  }

  function updateScene(s, dt) {
    const pinned = s.mode === 'pin' || s.mode === 'hpin';
    if (s.quiet === undefined) s.quiet = s.el.hasAttribute('data-el-quiet');
    let unsettled = false;
    const y = s.smooth === 'native' || typeof s.smooth === 'number' ? scroll.y : scroll.smoothY;
    s.raw = clamp((y - s.top) / s.dist);
    if (typeof s.smooth === 'number' && pinned) {
      s.sp += (s.raw - s.sp) * (1 - Math.pow(1 - s.smooth, dt * 60));
      if (Math.abs(s.raw - s.sp) < 0.0002) s.sp = s.raw; else unsettled = true;
    } else s.sp = s.raw;
    const p = s.sp;
    if (s.mode === 'swipe' && (s.swipeDirty || forceAll)) { s.swipeDirty = false; writePanels(s, -s.track.scrollLeft); }
    if (!forceAll && Math.abs(p - s.written) < 0.00005) return unsettled;
    s.written = p;
    s.p = p;
    const active = p > 0 && p < 1;
    if (active !== s.active) {
      s.active = active;
      s.el.classList.toggle('is-active', active);
      emit(active ? 'scene:enter' : 'scene:leave', { el: s.el, scene: s, dir: scroll.dir, p });
    }
    s.el.classList.toggle('is-done', p >= 1);
    s.waypoints.forEach((w) => updateWaypoint(w, p));
    if (s.steps > 0) {
      const idx = Math.min(s.steps - 1, Math.floor(p * s.steps));
      const step = idx + 1;
      if (pinned) {
        s.el.style.setProperty('--step', step);
        s.el.style.setProperty('--step-p', r4(clamp(p * s.steps - idx)));
      }
      if (step !== s.step) {
        if (s.step) s.el.classList.remove('is-step-' + s.step);
        s.el.classList.add('is-step-' + step);
        s.step = step;
        s.stepEls.forEach((x) => x.el.classList.toggle('is-active', x.set.indexOf(step) >= 0));
        emit('scene:step', { el: s.el, scene: s, step });
      }
    }
    // Callbacks run after this frame's writes (anims, floods, wipes), so they read the state of the
    // same frame, also after a jump in the scroll.
    const callbacks = () => s.callbacks.forEach((fn) => { try { fn(p, s); } catch (e) { console.error(e); } });
    if (!pinned) { callbacks(); return unsettled; }
    // Multitec: --p is inherited, so writing it restyles every node of the scene on every frame. A scene
    // with data-el-quiet is drawn by the page's own script and does not get --p, --pp or --pc.
    if (!s.quiet) s.el.style.setProperty('--p', r4(p));
    if (s.mode === 'hpin') {
      const x = -p * s.travel;
      s.track.style.transform = 'translate3d(' + r2(x) + 'px, 0, 0)';
      writePanels(s, x);
    }
    s.anims.forEach((a) => {
      if (a.by === 'panel' && a.panel) { const pp = num(a.panel.style.getPropertyValue('--pp'), 0); writeAnim(a, pp); }
      else writeAnim(a, p);
    });
    s.floods.forEach((fl) => writeFlood(fl, p));
    s.wipes.forEach((w) => writeWipe(w, p));
    s.scrubs.forEach((sc) => writeScrub(sc, p));
    s.seqs.forEach((q) => q.progress(p));
    callbacks();
    return unsettled;
  }

  addTask({
    write(t, dt) {
      let more = false;
      const ySm = scroll.smoothY;
      for (let i = 0; i < sceneList.length; i++) if (updateScene(sceneList[i], dt)) more = true;
      // The page's own progress, 0 at the top and 1 at the bottom: a carrier that crosses the
      // whole page reads it in CSS (var(--el-page-p)) or through data-el-by="page".
      const pageP = r4(scroll.progress);
      // Multitec: nothing on this site reads --el-page-p, and writing it on <html> restyles the whole page.
      lastPageP = pageP;
      if (!env.reduced) {
        freeAnims.forEach((a) => {
          const p = a.by === 'page' ? pageP : r4(clamp((ySm + vh - a.top) / (vh + a.h)));
          if (p === a.p && !forceAll) return;
          a.p = p; writeAnim(a, p);
        });
      }
      freeWaypoints.forEach((w) => updateWaypoint(w, clamp((scroll.y + vh - w.top) / (vh + w.h))));
      return more;
    }
  });

  let lastPageP = -1;
  register('scene', initScene, { selector: '[data-el-scene]' });
  register('anim', (el) => {
    if (sceneOf(el) && attr(el, 'data-el-by') !== 'page') return undefined; // owned by its scene
    const a = makeAnim(el, null);
    if (a) freeAnims.push(a);
    return a || undefined;
  }, { selector: '[data-el-anim]' });
  register('at', (el) => {
    if (sceneOf(el)) return undefined;
    const w = makeWaypoint(el, null);
    if (w) freeWaypoints.push(w);
    return w || undefined;
  }, { selector: '[data-el-at]' });
  register('wipe', (el) => { if (!sceneOf(el)) makeWipe(el, null); }, { selector: '[data-el-wipe]' });
  register('flood-check', (el) => { if (!sceneOf(el)) warn(el, 'data-el-flood only works inside a scene.', 'put the element inside <section data-el-scene data-el-length="3">.'); }, { selector: '[data-el-flood]' });
  onLayout(layoutScenes);

  // Calls made before the engine has built its scenes (a deferred page script runs before
  // DOMContentLoaded) wait for boot instead of failing.
  const early = [];
  function later(call) {
    let off = null, dead = false;
    early.push(() => { if (!dead) off = call(); });
    return () => { dead = true; if (off) off(); };
  }
  const scenesApi = {
    list: sceneList,
    get: (el) => (typeof el === 'string' ? sceneByEl.get(document.querySelector(el)) : el && el.el ? el : sceneByEl.get(el)) || null,
    at(sceneEl, at, onFn, offFn) {
      if (!booted) return later(() => scenesApi.at(sceneEl, at, onFn, offFn));
      const s = scenesApi.get(sceneEl);
      if (!s) { warn(null, 'Elevate.scenes.at: no scene for ' + (sceneEl && sceneEl.tagName ? describe(sceneEl) : '"' + sceneEl + '"') + '.', 'pass a [data-el-scene] element or its selector; a scene nested in another scene is not built.'); return () => {}; }
      const w = { el: null, scene: s, at: clamp(at), cls: null, target: s.el, state: null, fns: [{ on: onFn, off: offFn }] };
      s.waypoints.push(w); forceAll = true; wake();
      return () => { const i = s.waypoints.indexOf(w); if (i >= 0) s.waypoints.splice(i, 1); };
    },
    onProgress(sceneEl, fn) {
      if (!booted) return later(() => scenesApi.onProgress(sceneEl, fn));
      const s = scenesApi.get(sceneEl);
      if (!s) { warn(null, 'Elevate.scenes.onProgress: no scene for ' + (sceneEl && sceneEl.tagName ? describe(sceneEl) : '"' + sceneEl + '"') + '.', 'pass a [data-el-scene] element or its selector; a scene nested in another scene is not built.'); return () => {}; }
      s.callbacks.push(fn); forceAll = true; wake();
      return () => { const i = s.callbacks.indexOf(fn); if (i >= 0) s.callbacks.splice(i, 1); };
    },
    progress: (sceneEl) => { const s = scenesApi.get(sceneEl); return s ? s.p : 0; }
  };

  // ---- keyboard focus, anchors and resizes inside pinned scenes
  // Native scroll still drives: these only choose which scroll position shows the target.
  function snapScroll() {
    prevScrollY = scroll.y = scroll.smoothY = window.scrollY || 0;
    themeState.lastY = NaN;
    forceAll = true;
    wake();
  }
  // The scroll position that brings a target into view, or null when the browser's own answer is right.
  function scrollYFor(target) {
    const host = target && target.closest ? target.closest('[data-el-scene]') : null;
    const s = host ? sceneByEl.get(host) : null;
    if (!s || (s.mode !== 'pin' && s.mode !== 'hpin')) return null;
    if (s.mode === 'hpin' && s.travel > 0) {
      const p = s.panels.find((x) => x.el.contains(target));
      if (p) return Math.round(s.top + clamp((s.trackLeft + p.left + p.w / 2 - vw / 2) / s.travel) * s.dist);
    }
    const stepEl = target.closest('[data-el-step]');
    const step = stepEl && s.stepEls.find((x) => x.el === stepEl);
    if (step && step.set.length && s.steps) return Math.round(s.top + clamp((step.set[0] - 0.5) / s.steps) * s.dist);
    // An overlapped scene starts under the previous one: land where the previous one has gone.
    if (target === s.el && s.overlap > 0 && !s.overAbove) return Math.round(s.top + Math.min(s.overlap * vh, s.dist));
    return null;
  }
  function hashTarget() {
    const h = (window.location.hash || '').slice(1);
    if (!h) return null;
    let id = h;
    try { id = decodeURIComponent(h); } catch (e) { /* keep it raw */ }
    return document.getElementById(id);
  }
  function landOnHash() {
    const y = scrollYFor(hashTarget());
    if (y === null) return;
    window.scrollTo(0, y);
    snapScroll();
  }
  let userMoved = false;
  ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((e) => window.addEventListener(e, () => { userMoved = true; }, { passive: true, capture: true }));
  window.addEventListener('hashchange', () => requestAnimationFrame(landOnHash));
  document.addEventListener('click', (e) => {
    const a = e.target && e.target.closest ? e.target.closest('a[href^="#"]') : null;
    if (a) requestAnimationFrame(() => requestAnimationFrame(landOnHash));
  });
  // Keyboard focus walking through a strip moves the page, so the focused panel is on screen.
  document.addEventListener('focusin', (e) => {
    if (!booted) return;
    let keyboard = true;
    try { keyboard = e.target.matches(':focus-visible'); } catch (err) { /* old browser: assume keyboard */ }
    if (!keyboard) return;
    const y = scrollYFor(e.target);
    if (y !== null && Math.abs(y - (window.scrollY || 0)) > 2) {
      window.scrollTo(0, y); snapScroll();
      // A step that was hidden becomes the active one now, not a frame later.
      const s = sceneOf(e.target);
      if (s) { s.sp = clamp((y - s.top) / s.dist); updateScene(s, 0); }
    }
  });
  // A width change re-lays out every scene; keep the reader in the same scene at the same progress.
  function anchorElement() {
    for (const f of [0.35, 0.6, 0.15]) {
      const n = document.elementFromPoint(vw / 2, vh * f);
      let ok = !!n && n !== document.body && n !== html;
      for (let a = n; ok && a && a !== document.body; a = a.parentElement) if (getComputedStyle(a).position === 'fixed') ok = false;
      if (ok) return n;
    }
    return null;
  }
  function captureAnchor(sceneOnly) {
    const y = window.scrollY || 0;
    for (const s of sceneList) {
      if (s.height > 0 && y >= s.top && y < s.top + s.height) {
        const pinned = s.mode === 'pin' || s.mode === 'hpin';
        return { s, f: (y - s.top) / s.height, p: pinned && y <= s.top + s.dist ? (y - s.top) / s.dist : -1 };
      }
    }
    if (sceneOnly) return undefined;
    const n = anchorElement();
    return n ? { n, vo: docTop(n) - y } : null;
  }
  // The reader's place is kept continuously while the layout is known to be right, because
  // when a resize event arrives the page has already reflowed under the old scene tops.
  // A scene anchor is cheap and kept on every scroll; a plain element anchor once the scroll rests.
  let keptAnchor = null, anchorFrozen = false, anchorTimer = 0;
  function keepAnchor() {
    clearTimeout(anchorTimer);
    if (!booted || anchorFrozen) return;
    keptAnchor = captureAnchor();
  }
  window.addEventListener('scroll', () => {
    if (!booted || anchorFrozen) return;
    const a = captureAnchor(true);
    if (a) { keptAnchor = a; clearTimeout(anchorTimer); }
    else { clearTimeout(anchorTimer); anchorTimer = setTimeout(keepAnchor, 120); }
  }, { passive: true });
  function freezeAnchor() { anchorFrozen = true; clearTimeout(anchorTimer); }
  function restoreAnchor(a) {
    let y;
    if (a.s) {
      const s = a.s, pinned = s.mode === 'pin' || s.mode === 'hpin';
      y = pinned && a.p >= 0 ? s.top + a.p * s.dist : s.top + a.f * s.height;
    } else y = docTop(a.n) - a.vo;
    y = Math.max(0, Math.round(y));
    if (Math.abs(y - (window.scrollY || 0)) > 1) window.scrollTo(0, y);
    snapScroll();
  }

  // ================================================================== THEME
  const TOKENS =['--el-bg', '--el-ink', '--el-muted', '--el-accent', '--el-accent-ink', '--el-surface', '--el-line'];
  const BASE_NAMES = { base: 1, default: 1, root: 1, none: 1 };
  const themeState = { base: {}, defs: {}, js: {}, stops: [], last: {}, name: 'base', current: {}, rgb: {}, fade: null, lastY: NaN, band: 0.35, line: 0.5, inkK: {}, inkPair: -2, lastM: null, hold: null };

  function readTokenSet(cs, fallback) {
    const out = {};
    TOKENS.forEach((t) => { out[t] = parseColor(cs.getPropertyValue(t)) || (fallback && fallback[t]) || [0, 0, 0, 1]; });
    return out;
  }
  function themeTokens(name) {
    if (!name || BASE_NAMES[name]) return themeState.base;
    return themeState.defs[name] || themeState.base;
  }
  function jsThemeTokens(obj) {
    const out = {};
    Object.keys(obj || {}).forEach((k) => {
      const key = k.indexOf('--') === 0 ? k : k === 'accentInk' || k === 'accent-ink' ? '--el-accent-ink' : '--el-' + k;
      const c = parseColor(obj[k]);
      if (c) out[key] = c; else warn(null, 'theme colour "' + obj[k] + '" for ' + k + ' is not a colour.', 'use any CSS colour, like #18190f or rgb(24 25 15).');
    });
    return out;
  }
  function readThemes() {
    TOKENS.forEach((t) => html.style.removeProperty(t));
    themeState.base = readTokenSet(getComputedStyle(html));
    const names = new Set();
    document.querySelectorAll('[data-el-theme]').forEach((n) => { const v = (n.getAttribute('data-el-theme') || '').trim().toLowerCase(); if (v && !BASE_NAMES[v]) names.add(v); });
    document.querySelectorAll('[data-el-flood]').forEach((n) => { const v = (n.getAttribute('data-el-flood') || '').trim().toLowerCase(); if (v && !BASE_NAMES[v]) names.add(v); });
    Object.keys(themeState.js).forEach((n) => names.add(n));
    if (themeState.hold && !BASE_NAMES[themeState.hold]) names.add(themeState.hold);
    if (!document.body) return;
    const probe = document.createElement('div');
    probe.className = 'el-probe';
    probe.setAttribute('aria-hidden', 'true');
    document.body.appendChild(probe);
    themeState.defs = {};
    names.forEach((name) => {
      probe.setAttribute('data-el-theme-def', name);
      const set = readTokenSet(getComputedStyle(probe), themeState.base);
      const js = themeState.js[name];
      const same = TOKENS.every((t) => set[t].join() === themeState.base[t].join());
      if (same && !js) warn(null, 'theme "' + name + '" has no definition, so it looks like the base theme.', 'add [data-el-theme-def="' + name + '"] { --el-bg: ...; --el-ink: ...; --el-accent: ...; } to your CSS, or call Elevate.theme.define("' + name + '", { bg, ink, accent }).');
      themeState.defs[name] = Object.assign(set, js ? jsThemeTokens(js) : {});
    });
    probe.remove();
    // Write the tokens back at once, so nothing paints between the removal above and the next frame.
    TOKENS.forEach((t) => { if (themeState.current[t]) html.style.setProperty(t, themeState.current[t]); });
  }
  // Where a theme marker switches the page. Inside a pinned scene the document position means
  // nothing (the stage holds still), so the switch is placed by scene progress: data-el-theme-at="p",
  // or, for a panel of a horizontal scene, the progress at which the panel's centre crosses the
  // centre of the screen. In a native swipe strip panels have no scroll position: the scene's own
  // theme rules there.
  function themeStopY(n) {
    const s = n.hasAttribute('data-el-scene') ? null : sceneOf(n);
    const at = attr(n, 'data-el-theme-at');
    if (!s) return docTop(n);
    const pinned = s.mode === 'pin' || s.mode === 'hpin';
    const panel = s.kind === 'horizontal' ? s.panels.find((x) => x.el === n) : null;
    let p = null;
    if (at != null && at !== '') {
      p = clamp(num(parseNumberList(at)[0], NaN));
      if (!(p >= 0)) { warn(n, 'data-el-theme-at="' + at + '" is not a progress.', 'write a number from 0 to 1, like data-el-theme-at=".6".'); p = null; }
    } else if (panel && s.mode === 'hpin') p = s.travel > 0 ? clamp((s.trackLeft + panel.left + panel.w / 2 - vw / 2) / s.travel) : 0;
    if (panel && s.mode === 'swipe') return Infinity;
    if (p === null) return docTop(n);
    if (pinned) return s.top + p * s.dist + vh * themeState.line;
    return docTop(s.el) + p * s.el.offsetHeight;
  }
  function layoutTheme() {
    // Multitec: no blend by default (it was 0.35). A blend rewrites inherited colours on every frame of the
    // scroll and restyles the whole document; home.css eases the two large surfaces instead.
    themeState.band = clamp(num(attr(html, 'data-el-theme-blend'), 0), 0, 2);
    themeState.line = clamp(num(attr(html, 'data-el-theme-line'), 0.5));
    readThemes();
    const stops = [];
    document.querySelectorAll('[data-el-theme]').forEach((n) => {
      stops.push({ y: themeStopY(n), theme: (n.getAttribute('data-el-theme') || '').trim().toLowerCase(), band: true, el: n });
    });
    sceneList.forEach((s) => s.floods.forEach((fl) => {
      if (!fl.theme) return;
      const pinned = s.mode === 'pin' || s.mode === 'hpin';
      // While pinned, the page switches theme on the frame the flood covers the screen, so the change is unseen.
      // A flood hidden with display: none has no box (offsetTop 0): its world starts where its scene ends.
      const boxless = !pinned && !fl.el.getClientRects().length;
      const y = pinned ? s.top + floodCoverP(fl) * s.dist + vh * themeState.line
        : boxless ? docTop(s.el) + s.el.offsetHeight : docTop(fl.el) + fl.el.offsetHeight;
      stops.push({ y, theme: fl.theme, band: false, el: fl.el });
    }));
    stops.sort((a, b) => a.y - b.y);
    themeState.stops = stops;
    if (!html.hasAttribute('data-el-theme-now')) html.setAttribute('data-el-theme-now', themeState.name);
    themeState.lastY = NaN;
  }
  function computeTheme() {
    const held = themeState.hold;
    if (held) { const t = themeTokens(held); return { from: t, to: t, k: 1, kc: NO_CROSSING, i: -3, name: BASE_NAMES[held] ? 'base' : held }; }
    const st = themeState.stops;
    // Reduced motion: the theme switches in one step, so no scroll position holds a half blend.
    const band = env.reduced ? 0 : themeState.band * vh;
    const ym = scroll.smoothY + vh * themeState.line;
    let i = -1;
    for (let j = 0; j < st.length; j++) { if (st[j].y - (st[j].band ? band / 2 : 0) <= ym) i = j; else break; }
    if (i < 0) return { from: themeState.base, to: themeState.base, k: 1, kc: NO_CROSSING, i: -1, name: 'base' };
    const stop = st[i];
    const prevName = i > 0 ? st[i - 1].theme : 'base';
    const from = themeTokens(prevName), to = themeTokens(stop.theme);
    const k = stop.band && band > 0 ? smoothstep(0, 1, (ym - (stop.y - band / 2)) / band) : 1;
    if (stop.kcFrom !== from || stop.kcTo !== to) { stop.kcFrom = from; stop.kcTo = to; stop.kc = inkCrossings(from, to); }
    return { from, to, k, kc: stop.kc, i, name: k >= 0.5 ? (BASE_NAMES[stop.theme] ? 'base' : stop.theme) : (BASE_NAMES[prevName] ? 'base' : prevName) };
  }
  function contrast(a, b) { const la = luminance(a) + 0.05, lb = luminance(b) + 0.05; return la > lb ? la / lb : lb / la; }
  // Text tokens never blend against their background (both would meet in the middle at 1:1).
  // Each one switches where its own blending background gives the old and the new colour the
  // same contrast: ink and muted against --el-bg, accent-ink against --el-accent (button labels).
  // --el-line is a rule, not text, and follows the ink.
  const INK_TOKENS = { '--el-ink': 1, '--el-muted': 1, '--el-line': 1, '--el-accent-ink': 1 };
  const TEXT_ON = { '--el-ink': '--el-bg', '--el-muted': '--el-bg', '--el-accent-ink': '--el-accent' };
  const NO_CROSSING = { '--el-ink': 0.5, '--el-muted': 0.5, '--el-line': 0.5, '--el-accent-ink': 0.5 };
  function inkCrossing(from, to, tok) {
    const bgTok = TEXT_ON[tok] || '--el-bg', textTok = TEXT_ON[tok] ? tok : '--el-ink';
    const fi = from[textTok], ti = to[textTok];
    const d = (k) => { const bg = mixColor(from[bgTok], to[bgTok], k); return contrast(bg, fi) - contrast(bg, ti); };
    let a = 0, b = 1, da = d(0);
    if (da * d(1) > 0) return 0.5;
    for (let n = 0; n < 18; n++) { const c = (a + b) / 2, dc = d(c); if (da * dc <= 0) b = c; else { a = c; da = dc; } }
    return (a + b) / 2;
  }
  function inkCrossings(from, to) {
    const out = {};
    Object.keys(INK_TOKENS).forEach((tok) => { out[tok] = inkCrossing(from, to, tok); });
    return out;
  }
  // Each switch is a short timed fade (about 0.2 s), so the scroll can never rest on a half-switched colour.
  function inkSide(m, tok) { return m.k >= (m.kc[tok] == null ? 0.5 : m.kc[tok]) ? 1 : 0; }
  function inkK(m, tok, dt, reset) {
    const side = inkSide(m, tok), cur = themeState.inkK[tok];
    let v = side;
    if (!(reset || cur == null || env.reduced || forceAll)) {
      v = cur + (side - cur) * (1 - Math.exp(-dt * 16));
      if (Math.abs(side - v) < 0.004) v = side;
    }
    themeState.inkK[tok] = v;
    return v;
  }
  function inkMoving(m) { return !!m && Object.keys(INK_TOKENS).some((tok) => themeState.inkK[tok] != null && themeState.inkK[tok] !== inkSide(m, tok)); }
  // The floor a text token is held to while its background blends: what the theme itself gives it
  // at both ends, at most 4.5:1. Below it the colour moves toward black or white until it is met.
  function textFloor(m, tok) {
    const bgTok = TEXT_ON[tok];
    return Math.min(4.5, contrast(m.from[tok], m.from[bgTok]), contrast(m.to[tok], m.to[bgTok]));
  }
  const BLACK = [0, 0, 0, 1], WHITE = [255, 255, 255, 1];
  function readable(c, bg, floor) {
    if (!c || !bg || contrast(c, bg) >= floor - 0.001) return c; // the theme's own colours are never touched
    const goal = floor + 0.04; // rounding to whole rgb channels must not drop it under the floor
    const pole = (contrast(BLACK, bg) >= contrast(WHITE, bg) ? BLACK : WHITE).slice(0, 3).concat([c[3] == null ? 1 : c[3]]);
    if (contrast(pole, bg) < goal) return pole;
    let a = 0, b = 1;
    for (let n = 0; n < 14; n++) { const h = (a + b) / 2; if (contrast(mixColor(c, pole, h), bg) >= goal) b = h; else a = h; }
    return mixColor(c, pole, b);
  }
  addTask({
    write(t, dt) {
      if (!booted) return false;
      const fade = themeState.fade;
      const m0 = themeState.lastM;
      if (!forceAll && !fade && !inkMoving(m0) && scroll.smoothY === themeState.lastY) return false;
      themeState.lastY = scroll.smoothY;
      const m = computeTheme();
      themeState.lastM = m;
      const newPair = m.i !== themeState.inkPair;
      themeState.inkPair = m.i;
      let changed = false;
      const rgb = {};
      TOKENS.forEach((tok) => {
        let c = mixColor(m.from[tok], m.to[tok], INK_TOKENS[tok] ? inkK(m, tok, dt, newPair) : m.k);
        if (fade) c = mixColor(fade.from[tok], c, ease.inOut2(clamp(fade.t)));
        if (TEXT_ON[tok]) c = readable(c, rgb[TEXT_ON[tok]], textFloor(m, tok));
        rgb[tok] = c;
        const s = cssColor(c);
        if (s !== themeState.current[tok]) { html.style.setProperty(tok, s); themeState.current[tok] = s; changed = true; }
      });
      if (fade) { fade.t += dt / (fade.d || 0.45); if (fade.t >= 1) themeState.fade = null; }
      themeState.rgb = rgb;
      if (m.name !== themeState.name) { themeState.name = m.name; html.setAttribute('data-el-theme-now', m.name); }
      const dark = luminance(rgb['--el-bg']) < 0.3;
      html.classList.toggle('el-on-dark', dark);
      if (changed) emit('themechange', { name: m.name, tokens: Object.assign({}, themeState.current), rgb, dark });
      return !!themeState.fade || inkMoving(m);
    }
  });
  onLayout(layoutTheme);

  function currentMode() { return html.getAttribute('data-el-mode') || 'light'; }
  function setMode(mode) {
    if (modeLock === 'light' || modeLock === 'dark') { warn(html, 'the colour mode is locked by data-el-mode-lock.', 'remove data-el-mode-lock to allow switching.'); return; }
    if (mode === 'system') { if (local) local.removeItem(MODE_KEY); mode = systemMode(); }
    else if (mode === 'light' || mode === 'dark') { if (local) local.setItem(MODE_KEY, mode); }
    else { warn(null, 'unknown mode "' + mode + '".', 'use "light", "dark" or "system".'); return; }
    syncToggles(mode);
    if (mode === currentMode()) return;
    const snapshot = Object.assign({}, themeState.rgb);
    html.setAttribute('data-el-mode', mode);
    readThemes();
    if (!env.reduced && snapshot['--el-bg']) themeState.fade = { from: snapshot, t: 0 };
    forceAll = true;
    wake();
    emit('modechange', { mode });
  }
  onMedia(MQ.dark, () => { if (!storedMode() && !modeLock) setMode('system'); });

  // A theme held by data, not by the scroll: the state flood of a tool (calm, watch, alarm).
  // Scroll themes are ignored while a theme is held. The change fades calmly (1.2 s by default,
  // <html data-el-theme-fade>), in one step under reduced motion, with the same contrast guard
  // as the scroll blend. <html data-el-theme-hold="name"> and Elevate.theme.hold(name) are the same
  // switch; hold(null) or removing the attribute gives the page back to the scroll.
  function holdTheme(name, opts) {
    name = name == null || String(name).trim() === '' ? null : String(name).trim().toLowerCase();
    const prev = themeState.hold;
    const cur = (attr(html, 'data-el-theme-hold') || '').toLowerCase() || null;
    if (name !== cur) {
      if (name) html.setAttribute('data-el-theme-hold', name); else html.removeAttribute('data-el-theme-hold');
    }
    if (name === prev) return;
    themeState.hold = name;
    if (!booted) return;
    const snapshot = Object.assign({}, themeState.rgb);
    readThemes();
    const d = seconds(opts && opts.duration != null ? opts.duration : attr(html, 'data-el-theme-fade'), 1.2);
    if (!env.reduced && snapshot['--el-bg'] && d > 0) themeState.fade = { from: snapshot, t: 0, d };
    forceAll = true;
    wake();
    emit('statechange', { name, previous: prev });
  }
  themeState.hold = (attr(html, 'data-el-theme-hold') || '').toLowerCase() || null;
  if ('MutationObserver' in window) new MutationObserver(() => holdTheme(attr(html, 'data-el-theme-hold'))).observe(html, { attributes: true, attributeFilter: ['data-el-theme-hold'] });

  const toggles = [];
  function makeIcon() {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'el-mode-icon');
    const moon = document.createElementNS(NS, 'path');
    moon.setAttribute('class', 'el-mode-moon'); moon.setAttribute('d', 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z');
    const sun = document.createElementNS(NS, 'g');
    sun.setAttribute('class', 'el-mode-sun');
    const c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', '12'); c.setAttribute('cy', '12'); c.setAttribute('r', '4.2'); sun.appendChild(c);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4, l = document.createElementNS(NS, 'line');
      l.setAttribute('x1', r2(12 + Math.cos(a) * 7)); l.setAttribute('y1', r2(12 + Math.sin(a) * 7));
      l.setAttribute('x2', r2(12 + Math.cos(a) * 9.6)); l.setAttribute('y2', r2(12 + Math.sin(a) * 9.6));
      sun.appendChild(l);
    }
    svg.appendChild(moon); svg.appendChild(sun);
    return svg;
  }
  function syncToggles(mode) {
    mode = mode || currentMode();
    toggles.forEach((t) => {
      t.el.setAttribute('aria-pressed', mode === 'dark' ? 'true' : 'false');
      if (t.ownLabel) { const l = mode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'; t.el.setAttribute('aria-label', l); t.el.setAttribute('title', l); }
    });
  }
  register('mode-toggle', (el) => {
    const value = (attr(el, 'data-el-mode-toggle') || '').toLowerCase();
    // The page's own button (its own handler, its own theme system): the engine only mirrors
    // aria-pressed, never binds a click, never fills it, and CSS never hides it.
    if (value === 'external') { const t = { el, ownLabel: false }; toggles.push(t); syncToggles(); return t; }
    if (el.tagName !== 'BUTTON') {
      warn(el, 'a theme toggle should be a <button>.', 'use <button type="button" data-el-mode-toggle></button>; keyboard access was added for now.');
      if (!el.hasAttribute('role')) el.setAttribute('role', 'button');
      if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.click(); } });
    }
    if (el.tagName === 'BUTTON' && !el.getAttribute('type')) el.setAttribute('type', 'button');
    if (!el.textContent.trim() && !el.querySelector('svg,img')) el.appendChild(makeIcon());
    const t = { el, ownLabel: !el.hasAttribute('aria-label') };
    toggles.push(t);
    el.addEventListener('click', () => {
      if (value === 'system' || value === 'light' || value === 'dark') setMode(value);
      else setMode(currentMode() === 'dark' ? 'light' : 'dark');
    });
    syncToggles();
    return t;
  }, { selector: '[data-el-mode-toggle]' });

  const themeApi = {
    tokens: TOKENS,
    get current() { return { name: themeState.name, tokens: Object.assign({}, themeState.current), rgb: Object.assign({}, themeState.rgb), dark: html.classList.contains('el-on-dark') }; },
    get mode() { return currentMode(); },
    setMode,
    toggle() { setMode(currentMode() === 'dark' ? 'light' : 'dark'); },
    define(name, tokens) { themeState.js[String(name).toLowerCase()] = tokens; if (booted) refresh(); },
    addToken(name) { if (TOKENS.indexOf(name) < 0) { TOKENS.push(name); if (booted) refresh(); } },
    get: (name) => Object.assign({}, themeTokens(String(name || 'base').toLowerCase())),
    hold: holdTheme,
    get held() { return themeState.hold; },
    mix: mixColor,
    parse: parseColor,
    css: cssColor
  };

  // ================================================================== REVEAL
  const REVEAL_KINDS = { fade: 'fade', rise: 'fade', up: 'fade', 'fade-rise': 'fade', '': 'fade', clip: 'clip', mask: 'mask', wipe: 'mask', scale: 'scale', zoom: 'scale', blur: 'blur', lines: 'lines', line: 'lines', words: 'words', word: 'words', chars: 'chars', char: 'chars', letters: 'chars', none: 'none' };
  const PIECE = { chars: [0.022, 0.9], words: [0.06, 1.0], lines: [0.12, 0.9] };
  const revealState = new WeakMap();
  const lineSplits = [];
  let revealIO = null;
  let revealHold = [];

  function seconds(v, d) {
    const n = num(v, NaN);
    if (isNaN(n)) return d;
    return /ms\s*$/.test(String(v)) || n > 5 ? n / 1000 : n;
  }
  function inheritAttr(el, name) { const host = el.closest('[' + name + ']'); return host ? host.getAttribute(name) : null; }

  function revealNow(el, j, instant) {
    const st = revealState.get(el);
    if (!st || st.done) return;
    st.done = true;
    if (revealIO) revealIO.unobserve(el);
    el.style.setProperty('--el-delay', r2(st.delay + j * st.stagger) + 's');
    if (instant) el.classList.add('el-instant');
    el.classList.add('is-in');
    el.dispatchEvent(new CustomEvent('el:reveal', { bubbles: true }));
  }
  function onRevealEntries(entries) {
    const hits = entries.filter((e) => e.isIntersecting).map((e) => e.target);
    hits.sort((a, b) => (a.compareDocumentPosition(b) & 4 ? -1 : 1));
    if (introApi.playing) { revealHold = revealHold.concat(hits); return; }
    // In live content the stagger stops after six items, so a long list arrives in about 0.4 s.
    hits.forEach((el, j) => revealNow(el, liveRootOf(el) ? Math.min(j, 5) : j));
  }
  function writeScrub(sc, p) {
    const local = clamp(invLerp(sc.range[0], sc.range[1], p));
    if (!sc.pieces) {
      const q = String(r4(ease.out3(local)));
      if (q !== sc.last) { sc.el.style.setProperty('--q', q); sc.last = q; }
      return;
    }
    const n = sc.count, spread = n > 1 ? 0.66 : 0;
    sc.pieces.forEach((pc, i) => {
      const idx = sc.byLine ? pc.__line || 0 : i;
      const start = n > 1 ? (idx / (n - 1)) * spread : 0;
      const q = r4(ease.out3(clamp((local - start) / (1 - spread))));
      if (q !== pc.__q) { pc.style.setProperty('--q', q); pc.__q = q; }
    });
  }
  function initReveal(el) {
    const rawKind = (attr(el, 'data-el-reveal') || '').toLowerCase();
    let kind = REVEAL_KINDS[rawKind];
    if (!kind) { warn(el, 'unknown reveal "' + rawKind + '".', 'use fade, clip, mask, scale, blur, lines, words or chars.'); kind = 'fade'; }
    if (kind !== rawKind) el.setAttribute('data-el-reveal', kind);
    if (kind === 'none') return undefined;
    const st = {
      kind, done: false,
      delay: seconds(attr(el, 'data-el-delay'), 0),
      stagger: seconds(attr(el, 'data-el-stagger') || inheritAttr(el, 'data-el-stagger'), 0.07),
      split: null
    };
    revealState.set(el, st);
    if (PIECE[kind]) {
      st.split = splitText(el, kind);
      if (kind === 'lines') lineSplits.push(st.split);
      const n = kind === 'chars' ? st.split.chars.length : st.split.words.length;
      el.style.setProperty('--el-piece', r4(Math.min(PIECE[kind][0], PIECE[kind][1] / Math.max(1, n))) + 's');
    }
    const scene = sceneOf(el);
    const rangeAttr = attr(el, 'data-el-range');
    if (scene && rangeAttr) {
      const sc = { el, range: parseRange(rangeAttr, [0, 0.3], el), pieces: null, count: 1, byLine: kind === 'lines', last: '' };
      // --q is set on the word wrapper (it inherits to .el-wi) or on each char.
      if (st.split) { sc.pieces = kind === 'chars' ? st.split.chars : st.split.words; sc.split = st.split; }
      sc.count = kind === 'lines' ? 1 : sc.pieces ? sc.pieces.length : 1;
      el.classList.add('el-scrub');
      scene.scrubs.push(sc);
      st.done = true;
      return sc;
    }
    if (rangeAttr && !scene) warn(el, 'data-el-range on a reveal only works inside a scene.', 'remove data-el-range for a time-based reveal, or move the element into a [data-el-scene].');
    if (env.reduced || !('IntersectionObserver' in window)) { revealNow(el, 0, true); return st; }
    if (!revealIO) revealIO = new IntersectionObserver(onRevealEntries, { rootMargin: '0px 0px -8% 0px', threshold: 0 });
    revealIO.observe(el);
    return st;
  }
  register('reveal', initReveal, { selector: '[data-el-reveal]' });
  onLayout(() => {
    lineSplits.forEach(indexLines);
    sceneList.forEach((s) => s.scrubs.forEach((sc) => { if (sc.byLine && sc.split) sc.count = Math.max(1, sc.split.lines); }));
    if (env.reduced) document.querySelectorAll('[data-el-reveal]:not(.is-in)').forEach((el) => revealNow(el, 0, true));
  });
  on('introend', () => { const list = revealHold; revealHold = []; list.forEach((el, j) => revealNow(el, j)); });

  const revealApi = {
    split: splitText,
    show(el) { el = typeof el === 'string' ? document.querySelector(el) : el; if (el) revealNow(el, 0); },
    reset(el) {
      el = typeof el === 'string' ? document.querySelector(el) : el;
      const st = el && revealState.get(el);
      if (!st) return;
      st.done = false; el.classList.remove('is-in', 'el-instant');
      if (revealIO) revealIO.observe(el);
    }
  };

  // ================================================================== TEXT
  const SVGNS = 'http://www.w3.org/2000/svg';
  const curves = [];
  let curveId = 0;

  function catmullRom(pts, closed) {
    if (pts.length < 2) return '';
    const P = closed ? [pts[pts.length - 1]].concat(pts, [pts[0], pts[1]]) : [pts[0]].concat(pts, [pts[pts.length - 1]]);
    let d = 'M' + r2(pts[0][0]) + ' ' + r2(pts[0][1]);
    const end = closed ? pts.length : pts.length - 1;
    for (let i = 1; i <= end; i++) {
      const p0 = P[i - 1], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2];
      d += ' C' + r2(p1[0] + (p2[0] - p0[0]) / 6) + ' ' + r2(p1[1] + (p2[1] - p0[1]) / 6) + ' ' + r2(p2[0] - (p3[0] - p1[0]) / 6) + ' ' + r2(p2[1] - (p3[1] - p1[1]) / 6) + ' ' + r2(p2[0]) + ' ' + r2(p2[1]);
    }
    return d;
  }
  // Path presets sized to the box, so an agent never writes Bezier by hand.
  function curvePath(spec, w, h, pad) {
    const s = String(spec || 'wave').trim();
    if (/^[mM]/.test(s)) return { d: s, custom: true };
    const k = s.toLowerCase();
    const pts = (list) => list.map((q) => [q[0] * w, pad + q[1] * (h - 2 * pad)]);
    if (k.indexOf('points') === 0 || /^-?\d/.test(k)) {
      const nums = parseNumberList(k.replace(/^points\s*:?/, ''), false);
      const raw = [];
      for (let i = 0; i + 1 < nums.length; i += 2) raw.push([nums[i], nums[i + 1]]);
      const rel = raw.every((q) => Math.abs(q[0]) <= 1.5 && Math.abs(q[1]) <= 1.5);
      return { d: catmullRom(rel ? raw.map((q) => [q[0] * w, q[1] * h]) : raw, false) };
    }
    if (k === 'line') return { d: 'M0 ' + r2(h / 2) + ' H' + r2(w) };
    if (k === 'arc') return { d: 'M' + pad + ' ' + r2(h - pad) + ' Q' + r2(w / 2) + ' ' + r2(-h + 3 * pad) + ' ' + r2(w - pad) + ' ' + r2(h - pad) };
    if (k === 'circle') {
      const r = Math.max(10, Math.min(w, h) / 2 - pad), cx = w / 2, cy = h / 2;
      return { d: 'M' + r2(cx - r) + ' ' + r2(cy) + ' a' + r2(r) + ' ' + r2(r) + ' 0 1 1 ' + r2(2 * r) + ' 0 a' + r2(r) + ' ' + r2(r) + ' 0 1 1 ' + r2(-2 * r) + ' 0' };
    }
    if (k === 'loop') return { d: catmullRom(pts([[-0.02, 0.15], [0.22, 0.62], [0.47, 0.82], [0.66, 0.5], [0.58, 0.12], [0.44, 0.36], [0.6, 0.78], [0.82, 0.86], [1.02, 0.7]]), false) };
    if (k !== 'wave') warn(null, 'unknown curve "' + s + '".', 'use wave, loop, arc, circle, line, "points: 0,.5 .5,.2 1,.6" or SVG path data starting with M.');
    const list = [];
    for (let i = 0; i <= 8; i++) list.push([i / 8 * 1.04 - 0.02, 0.5 + 0.38 * Math.sin((i / 8) * Math.PI * 2)]);
    return { d: catmullRom(pts(list), false) };
  }

  function curve(el, opts) {
    el = typeof el === 'string' ? document.querySelector(el) : el;
    if (!el) return null;
    const o = Object.assign({
      path: attr(el, 'data-el-curve') || 'wave',
      text: null,
      speed: num(attr(el, 'data-el-speed'), 40),
      ribbon: attr(el, 'data-el-ribbon'),
      boost: num(attr(el, 'data-el-boost'), 2),
      gap: attr(el, 'data-el-gap') || ' • '
    }, opts || {});
    const text = (o.text || el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text) { warn(el, 'curved text has no text.', 'put the sentence inside the element: <div data-el-curve="wave">Your words</div>.'); return null; }
    const ribbonW = o.ribbon === null || o.ribbon === undefined || o.ribbon === 'false' || o.ribbon === false ? 0 : o.ribbon === '' || o.ribbon === true || o.ribbon === 'true' ? -1 : num(o.ribbon, -1);
    el.textContent = '';
    const sr = srCopy(text); el.appendChild(sr);
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('class', 'el-curve-svg'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('focusable', 'false');
    const id = 'el-curve-' + ++curveId;
    const path = document.createElementNS(SVGNS, 'path');
    path.setAttribute('id', id); path.setAttribute('class', ribbonW ? 'el-curve-ribbon' : 'el-curve-path');
    const tEl = document.createElementNS(SVGNS, 'text');
    tEl.setAttribute('class', 'el-curve-text');
    const tp = document.createElementNS(SVGNS, 'textPath');
    tp.setAttribute('href', '#' + id);
    tEl.appendChild(tp); svg.appendChild(path); svg.appendChild(tEl); el.appendChild(svg);
    el.classList.add('el-curve');
    if (ribbonW) el.classList.add('el-curve-has-ribbon');
    const c = { el, svg, path, tEl, tp, text, o, ribbonW, period: 1, offset: 0, visible: false, last: '' };
    c.layout = () => {
      const w = Math.max(10, el.clientWidth), h = Math.max(10, el.clientHeight || w / 3);
      const fs = parseFloat(getComputedStyle(el).fontSize) || 16;
      const rw = ribbonW < 0 ? fs * 1.9 : ribbonW;
      const pad = Math.max(fs, rw / 2 + 2);
      const P = curvePath(o.path, w, h, pad);
      path.setAttribute('d', P.d);
      let scale = 1;
      if (P.custom) {
        const vbAttr = attr(el, 'data-el-viewbox');
        let vb = vbAttr ? parseNumberList(vbAttr, false) : null;
        if (!vb || vb.length < 4) { const b = path.getBBox(); vb = [b.x - pad, b.y - pad, b.width + 2 * pad, b.height + 2 * pad]; }
        svg.setAttribute('viewBox', vb.join(' '));
        scale = Math.max(vb[2] / w, vb[3] / h);
      } else svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
      tEl.setAttribute('font-size', r2(fs * scale));
      if (rw) { path.setAttribute('stroke-width', r2(rw * scale)); tEl.setAttribute('dominant-baseline', 'central'); }
      const unit = text + o.gap;
      tp.textContent = unit;
      // A hidden element measures 0; estimate instead of repeating the text thousands of times.
      c.period = tEl.getComputedTextLength() || unit.length * fs * scale * 0.5;
      const len = path.getTotalLength();
      tp.textContent = unit.repeat(Math.min(60, Math.ceil(len / c.period) + 2));
      c.last = '';
      c.write();
    };
    c.write = () => {
      const x = r2(c.offset - c.period);
      if (x !== c.last) { tEl.setAttribute('x', x); c.last = x; }
    };
    c.step = (dt) => {
      if (!o.speed) return false;
      const mul = 1 + (scroll.speed / 1000) * o.boost;
      c.offset = wrap(c.offset + o.speed * mul * dt, c.period);
      c.write();
      return true;
    };
    c.setText = (s) => { c.text = s; sr.setAttribute('data-el-text', s); c.layout(); };
    watch(el, (v) => { c.visible = v; if (v) wake(); }, '10% 0px');
    curves.push(c);
    if (booted) c.layout();
    return c;
  }
  register('curve', (el) => curve(el) || undefined, { selector: '[data-el-curve]' });
  onLayout(() => curves.forEach((c) => c.layout()));

  // ---- odometer: rolling digit columns
  const odometers = [];
  function buildOdo(el, str) {
    el.textContent = '';
    const sr = srCopy(str); el.appendChild(sr);
    const wrapEl = document.createElement('span'); wrapEl.className = 'el-odo'; wrapEl.setAttribute('aria-hidden', 'true');
    const cols = [];
    Array.from(str).forEach((ch) => {
      if (/\d/.test(ch)) {
        const col = document.createElement('span'); col.className = 'el-odo-col';
        const strip = document.createElement('span'); strip.className = 'el-odo-strip';
        for (let d = 0; d <= 10; d++) { const cell = document.createElement('span'); cell.textContent = String(d % 10); strip.appendChild(cell); }
        // The column takes the width of its settled digit, not of the widest one, so proportional
        // figures (a narrow 1) leave no gap; the rolling strip is centred over it.
        const sizer = document.createElement('span'); sizer.className = 'el-odo-size'; sizer.textContent = ch;
        col.appendChild(strip); col.appendChild(sizer); wrapEl.appendChild(col); // the strip stays the first child
        cols.push({ strip, target: +ch, from: 0, pos: -1 });
      } else {
        const sym = document.createElement('span'); sym.className = 'el-odo-sym'; sym.textContent = ch; wrapEl.appendChild(sym);
      }
    });
    el.appendChild(wrapEl);
    return { cols, sr };
  }
  function formatLike(template, value) {
    const decimals = (template.match(/[.,](\d+)\D*$/) && !/[.,]\d{3}\D*$/.test(template)) ? template.match(/[.,](\d+)\D*$/)[1].length : 0;
    const sep = /\d[,]\d{3}/.test(template) ? ',' : /\d[.]\d{3}/.test(template) ? '.' : /\d[  ]\d{3}/.test(template) ? ' ' : '';
    const dec = sep === '.' ? ',' : '.';
    const fixed = Math.abs(value).toFixed(decimals).split('.');
    const int = sep ? fixed[0].replace(/\B(?=(\d{3})+(?!\d))/g, sep) : fixed[0];
    const body = (value < 0 ? '-' : '') + int + (decimals ? dec + fixed[1] : '');
    return template.replace(/-?[\d][\d.,  ]*\d|\d/, body);
  }
  function odometer(el, value, opts) {
    el = typeof el === 'string' ? document.querySelector(el) : el;
    if (!el) return null;
    let o = odometers.find((x) => x.el === el);
    const template = o ? o.text : (el.textContent || '').trim();
    const str = value === undefined || value === null || value === '' ? template : typeof value === 'number' ? formatLike(template || '0', value) : String(value);
    const dur = (opts && opts.duration) || seconds(attr(el, 'data-el-duration'), 1.8);
    if (!o) { o = { el, text: str, cols: [], t: 0, dur, running: false }; odometers.push(o); el.classList.add('el-odometer'); }
    const prevCols = o.cols, wasRunning = o.running, down = numKey(str) < numKey(o.text);
    const built = buildOdo(el, str);
    o.text = str; o.cols = built.cols; o.t = 0; o.dur = dur;
    const n = o.cols.length;
    o.cols.forEach((c, i) => {
      const before = prevCols[prevCols.length - n + i];
      // A new value that lands mid-roll carries on from where each digit is, never from zero.
      c.from = before ? (wasRunning && before.pos >= 0 ? before.pos : wrap(before.target, 10)) : 0;
      // Lower digits travel further, so the number rolls like a counter rather than flipping.
      const spins = before ? 0 : Math.max(0, n - 1 - i);
      c.to = c.target + 10 * Math.min(spins, 2);
      // A value that falls rolls down; one that rises rolls up.
      if (before && down) { if (c.to > c.from) c.to -= 10; } else if (c.to < c.from) c.to += 10;
      c.delay = (i / Math.max(1, n)) * 0.12;
    });
    if (env.reduced || (opts && opts.instant)) { o.cols.forEach((c) => setOdo(c, c.target)); o.running = false; return o; }
    o.cols.forEach((c) => setOdo(c, c.from));
    o.running = true;
    wake();
    return o;
  }
  // Orders two formatted numbers of the same format: sign, then digits only.
  function numKey(s) {
    const d = String(s || '').replace(/\D/g, '').replace(/^0+(?=\d)/, '');
    const v = d.length * 1e15 + parseFloat('0.' + (d || '0')) * 1e14;
    return /-\s*\d/.test(String(s)) ? -v : v;
  }
  function setOdo(c, pos) {
    const p = r4(wrap(pos, 10));
    if (p === c.pos) return;
    c.pos = p;
    c.strip.style.transform = 'translate3d(0, ' + r4((-p * 100) / 11) + '%, 0)';
  }
  register('count', (el) => {
    const v = attr(el, 'data-el-count');
    const target = v && /\d/.test(v) ? v : null;
    if (!/\d/.test(el.textContent) && !target) { warn(el, 'data-el-count has no number to count to.', 'write the final number as the text, like <span data-el-count>1,240</span>.'); return undefined; }
    if (target) el.textContent = target;
    const text = el.textContent.trim();
    const state = { el, started: false };
    const first = buildOdo(el, text);
    first.cols.forEach((c) => setOdo(c, env.reduced ? c.target : 0));
    const o = { el, text, cols: first.cols, t: 0, dur: seconds(attr(el, 'data-el-duration'), 1.8), running: false };
    odometers.push(o);
    el.classList.add('el-odometer');
    if (env.reduced) { first.cols.forEach((c) => setOdo(c, c.target)); return o; }
    const stop = watch(el, (vis) => {
      if (!vis || state.started) return;
      state.started = true; stop();
      const go = () => {
        o.cols.forEach((c, i) => { c.from = 0; c.to = c.target + 10 * Math.min(2, o.cols.length - 1 - i); c.delay = (i / Math.max(1, o.cols.length)) * 0.12; });
        o.t = 0; o.running = true; wake();
      };
      if (introApi.playing) on('introend', go); else go();
    }, '0px 0px -10% 0px');
    return o;
  }, { selector: '[data-el-count]:not([data-el-field]):not([data-el-count="live"])' });

  // ---- marquee that follows scroll velocity
  const marquees = [];
  function marquee(el, opts) {
    el = typeof el === 'string' ? document.querySelector(el) : el;
    if (!el) return null;
    const raw = (attr(el, 'data-el-marquee') || '').toLowerCase();
    const o = Object.assign({
      speed: num(parseNumberList(raw)[0], num(attr(el, 'data-el-speed'), 60)),
      boost: num(attr(el, 'data-el-boost'), 4),
      reverse: /reverse|right/.test(raw),
      follow: /follow/.test(raw),
      pause: /pause|hover/.test(raw)
    }, opts || {});
    const item = document.createElement('div'); item.className = 'el-marquee-item';
    while (el.firstChild) item.appendChild(el.firstChild);
    const track = document.createElement('div'); track.className = 'el-marquee-track';
    track.appendChild(item); el.appendChild(track);
    el.classList.add('el-marquee');
    const m = { el, track, item, o, offset: 0, width: 1, visible: false, mul: 1, hover: false, clones: [] };
    m.layout = () => {
      m.clones.forEach((c) => c.remove()); m.clones = [];
      m.width = Math.max(1, item.offsetWidth);
      if (m.width < 2) return;
      const need = Math.ceil((vw * 2) / m.width) + 1;
      for (let i = 0; i < Math.min(need, 40); i++) {
        const c = item.cloneNode(true);
        c.setAttribute('aria-hidden', 'true'); c.setAttribute('inert', '');
        c.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
        track.appendChild(c); m.clones.push(c);
      }
    };
    m.step = (dt) => {
      const target = m.hover ? 0 : 1;
      m.mul = damp(m.mul, target, 6, dt);
      let dir = o.reverse ? -1 : 1;
      if (o.follow) dir *= scroll.dir;
      const v = o.speed * (1 + (scroll.speed / 1000) * o.boost) * m.mul * dir;
      m.offset = wrap(m.offset + v * dt, m.width);
      track.style.transform = 'translate3d(' + r2(-m.offset) + 'px, 0, 0)';
      return true;
    };
    if (o.pause) { el.addEventListener('pointerenter', () => { m.hover = true; }); el.addEventListener('pointerleave', () => { m.hover = false; wake(); }); }
    watch(el, (v) => { m.visible = v; if (v) wake(); }, '10% 0px');
    marquees.push(m);
    if (booted) m.layout();
    return m;
  }
  register('marquee', (el) => marquee(el) || undefined, { selector: '[data-el-marquee]' });
  onLayout(() => marquees.forEach((m) => m.layout()));

  addTask({
    write(t, dt) {
      let more = false;
      odometers.forEach((o) => {
        if (!o.running) return;
        o.t += dt;
        let done = true;
        o.cols.forEach((c) => {
          const q = clamp((o.t - c.delay) / o.dur);
          if (q < 1) done = false;
          setOdo(c, lerp(c.from, c.to, ease.out4(q)));
        });
        if (done) o.running = false; else more = true;
      });
      if (env.reduced) return more;
      curves.forEach((c) => { if (c.visible && c.step(dt)) more = true; });
      marquees.forEach((m) => { if (m.visible && m.step(dt)) more = true; });
      return more;
    }
  });

  const textApi = { curve, odometer, marquee, split: splitText, path: curvePath };

  // ================================================================== MICRO
  const magnets = [], tilts = [], cursors = [], depths = [], drifts = [], cornerEls = [];
  function pointerFine() { return !env.touch && !env.reduced; }

  function magnetic(el, opts) {
    const m = {
      el, inner: el.querySelector('[data-el-magnetic-inner]'),
      strength: (opts && opts.strength) || clamp(num(attr(el, 'data-el-magnetic'), 0.35), 0, 1.5),
      x: 0, y: 0, tx: 0, ty: 0, hover: false, rect: null, last: ''
    };
    if (!m.strength) m.strength = 0.35;
    magnets.push(m);
    return m;
  }
  function tilt(el, opts) {
    const t = { el, max: (opts && opts.max) || num(attr(el, 'data-el-tilt'), 8) || 8, rx: 0, ry: 0, trx: 0, try: 0, mx: 0.5, my: 0.5, hover: false, last: '' };
    el.addEventListener('pointerenter', () => { t.hover = true; wake(); });
    el.addEventListener('pointerleave', () => { t.hover = false; wake(); });
    tilts.push(t);
    return t;
  }
  function cursorFollower(el, opts) {
    const c = { el, x: pointer.x, y: pointer.y, lag: (opts && opts.lag) || num(attr(el, 'data-el-cursor'), 18) || 18, hoverEl: null, last: '' };
    el.classList.add('el-cursor');
    el.setAttribute('aria-hidden', 'true');
    cursors.push(c);
    return c;
  }
  function depth(el, opts) {
    const raw = parseNumberList(attr(el, 'data-el-depth'), false);
    const d = { el, depth: (opts && opts.depth) || (raw.length ? raw[0] : 0.5), range: (opts && opts.range) || raw[1] || 30, x: 0, y: 0, last: '' };
    depths.push(d);
    return d;
  }
  register('magnetic', (el) => magnetic(el), { selector: '[data-el-magnetic]' });
  // data-el-count and data-el-tilt on a [data-el-field] host are field options, not these modules.
  register('tilt', (el) => tilt(el), { selector: '[data-el-tilt]:not([data-el-field])' });
  register('cursor', (el) => cursorFollower(el), { selector: '[data-el-cursor]' });
  register('depth', (el) => depth(el), { selector: '[data-el-depth]' });
  register('drift', (el) => {
    if (sceneOf(el)) warn(el, 'data-el-drift inside a scene fights the scene.', 'use data-el-anim="0: y 40px | 1: y -40px" inside scenes.');
    const d = { el, factor: num(attr(el, 'data-el-drift'), 0.15), top: 0, h: 0, last: '' };
    drifts.push(d);
    return d;
  }, { selector: '[data-el-drift]' });
  register('corners', (el) => corners(el), { selector: '[data-el-corners]' });

  function corners(el, max) {
    el = typeof el === 'string' ? document.querySelector(el) : el;
    if (!el) return null;
    const c = { el, max: max || num(attr(el, 'data-el-corners'), 48) || 48, t: -1, b: -1, top: 0, h: 0, lt: '', lb: '' };
    el.style.setProperty('--el-corners', c.max + 'px');
    el.classList.add('el-corners');
    cornerEls.push(c);
    if (booted) layoutCorners();
    return c;
  }
  function layoutCorners() {
    cornerEls.forEach((c) => { c.top = docTop(c.el); c.h = c.el.offsetHeight; });
    drifts.forEach((d) => {
      d.el.style.transform = '';
      d.top = docTop(d.el); d.h = d.el.offsetHeight; d.last = '';
    });
    magnets.forEach((m) => { m.rect = null; });
  }
  onLayout(layoutCorners);

  function hoverTarget(x, y) {
    const n = document.elementFromPoint(x, y);
    return n ? n.closest('a, button, [role="button"], input, select, textarea, label, summary, [data-el-cursor-text]') : null;
  }

  addTask({
    read() {
      if (!pointerFine() || !pointer.active) return false;
      magnets.forEach((m) => {
        const r = m.el.getBoundingClientRect();
        m.rect = { cx: r.left + r.width / 2 - m.x, cy: r.top + r.height / 2 - m.y, w: r.width, h: r.height };
      });
      tilts.forEach((t) => {
        if (!t.hover) return;
        const r = t.el.getBoundingClientRect();
        t.mx = clamp((pointer.x - r.left) / r.width); t.my = clamp((pointer.y - r.top) / r.height);
      });
      if (cursors.length && pointer.speed > 0) cursors.forEach((c) => { c.hoverEl = hoverTarget(pointer.x, pointer.y); });
      return false;
    },
    write(t, dt) {
      let more = false;
      const fine = pointerFine();
      magnets.forEach((m) => {
        let tx = 0, ty = 0;
        if (fine && pointer.active && m.rect) {
          const dx = pointer.x - m.rect.cx, dy = pointer.y - m.rect.cy;
          // measured per axis: a wide button must not answer to a pointer resting on the text above it,
          // and it never leaves its row by more than 8 px
          if (Math.abs(dx) < m.rect.w * 0.5 + 40 && Math.abs(dy) < m.rect.h * 0.5 + 40) { tx = clamp(dx * m.strength, -8, 8); ty = clamp(dy * m.strength, -8, 8); }
        }
        m.x = damp(m.x, tx, 14, dt); m.y = damp(m.y, ty, 14, dt);
        if (Math.abs(m.x - tx) < 0.05 && Math.abs(m.y - ty) < 0.05) { m.x = tx; m.y = ty; } else more = true;
        const s = m.x || m.y ? 'translate3d(' + r2(m.x) + 'px, ' + r2(m.y) + 'px, 0)' : '';
        if (s !== m.last) {
          m.el.style.transform = s; m.last = s;
          if (m.inner) m.inner.style.transform = s ? 'translate3d(' + r2(m.x * 0.45) + 'px, ' + r2(m.y * 0.45) + 'px, 0)' : '';
          m.el.classList.toggle('is-magnet', !!s);
        }
      });
      tilts.forEach((tl) => {
        const on = fine && tl.hover;
        const trx = on ? (0.5 - tl.my) * 2 * tl.max : 0, tryy = on ? (tl.mx - 0.5) * 2 * tl.max : 0;
        tl.rx = damp(tl.rx, trx, 10, dt); tl.ry = damp(tl.ry, tryy, 10, dt);
        if (Math.abs(tl.rx - trx) < 0.01 && Math.abs(tl.ry - tryy) < 0.01) { tl.rx = trx; tl.ry = tryy; } else more = true;
        const s = tl.rx || tl.ry ? 'perspective(900px) rotateX(' + r2(tl.rx) + 'deg) rotateY(' + r2(tl.ry) + 'deg)' : '';
        if (s !== tl.last) {
          tl.el.style.transform = s; tl.last = s;
          tl.el.style.setProperty('--mx', r4(tl.mx)); tl.el.style.setProperty('--my', r4(tl.my));
          tl.el.classList.toggle('is-tilt', !!s);
        }
      });
      cursors.forEach((c) => {
        const show = fine && pointer.active;
        c.el.classList.toggle('is-active', show);
        if (!show) return;
        c.x = damp(c.x, pointer.x, c.lag, dt); c.y = damp(c.y, pointer.y, c.lag, dt);
        if (Math.abs(c.x - pointer.x) > 0.1 || Math.abs(c.y - pointer.y) > 0.1) more = true;
        const s = 'translate3d(' + r2(c.x) + 'px, ' + r2(c.y) + 'px, 0)';
        if (s !== c.last) { c.el.style.transform = s; c.last = s; }
        const h = c.hoverEl;
        c.el.classList.toggle('is-hover', !!h);
        const label = h ? h.getAttribute('data-el-cursor-text') || '' : '';
        if (c.el.getAttribute('data-label') !== label) c.el.setAttribute('data-label', label);
      });
      depths.forEach((d) => {
        const on = fine && pointer.active;
        const tx = on ? -pointer.nx * d.depth * d.range : 0, ty = on ? -pointer.ny * d.depth * d.range : 0;
        d.x = damp(d.x, tx, 5, dt); d.y = damp(d.y, ty, 5, dt);
        if (Math.abs(d.x - tx) < 0.05 && Math.abs(d.y - ty) < 0.05) { d.x = tx; d.y = ty; } else more = true;
        const s = d.x || d.y ? 'translate3d(' + r2(d.x) + 'px, ' + r2(d.y) + 'px, 0)' : '';
        if (s !== d.last) { d.el.style.transform = s; d.last = s; }
      });
      if (!env.reduced) {
        drifts.forEach((d) => {
          const centre = d.top + d.h / 2 - scroll.smoothY;
          if (centre < -vh || centre > vh * 2) return;
          const s = 'translate3d(0, ' + r2((centre - vh / 2) * -d.factor) + 'px, 0)';
          if (s !== d.last) { d.el.style.transform = s; d.last = s; }
        });
      }
      const k = 1 - Math.pow(1 - 0.16, dt * 60);
      cornerEls.forEach((c) => {
        const top = c.top - scroll.y, bottom = top + c.h;
        if (bottom < -vh || top > vh * 2) return;
        const tt = clamp(top, 0, c.max), tb = clamp(vh - bottom, 0, c.max);
        c.t = c.t < 0 || env.reduced ? tt : c.t + (tt - c.t) * k;
        c.b = c.b < 0 || env.reduced ? tb : c.b + (tb - c.b) * k;
        if (Math.abs(c.t - tt) > 0.1 || Math.abs(c.b - tb) > 0.1) more = true;
        const a = r2(c.t) + 'px', b = r2(c.b) + 'px';
        if (a !== c.lt) { c.el.style.setProperty('--el-rt', a); c.lt = a; }
        if (b !== c.lb) { c.el.style.setProperty('--el-rb', b); c.lb = b; }
      });
      return more;
    }
  });
  const microApi = { magnetic, tilt, cursor: cursorFollower, depth };

  // ================================================================== MEDIA
  const sequences = [];
  function framePattern(pattern, i) {
    // "f_{0000}.webp", "f_####.webp" and "f_{i}.webp" all work.
    if (/\{0+\}/.test(pattern)) return pattern.replace(/\{(0+)\}/, (m, z) => String(i).padStart(z.length, '0'));
    if (/#+/.test(pattern)) return pattern.replace(/(#+)/, (m, z) => String(i).padStart(z.length, '0'));
    if (/\{[a-z]*\}/i.test(pattern)) return pattern.replace(/\{[a-z]*\}/i, String(i));
    return pattern + i;
  }
  function sequence(el, opts) {
    el = typeof el === 'string' ? document.querySelector(el) : el;
    if (!el) return null;
    const pattern = (opts && opts.pattern) || attr(el, (env.phone && el.hasAttribute('data-el-sequence-phone')) ? 'data-el-sequence-phone' : 'data-el-sequence');
    const count = Math.round((opts && opts.frames) || num(attr(el, 'data-el-frames'), 0));
    if (!pattern || !/\{|#/.test(pattern)) { warn(el, 'data-el-sequence needs a file pattern with a frame number.', 'write data-el-sequence="frames/f_{0000}.webp" data-el-frames="120".'); return null; }
    if (!(count > 1)) { warn(el, 'data-el-sequence needs data-el-frames with the number of frames.', 'add data-el-frames="120".'); return null; }
    const q = {
      el, pattern, count, frames: new Array(count), loaded: new Array(count).fill(false), canvas: null, ctx: null,
      want: 0, drawn: -1, started: false, scene: sceneOf(el), range: parseRange(attr(el, 'data-el-range'), [0, 1], el),
      w: 0, h: 0, top: 0, hgt: 0
    };
    if (env.reduced || env.saveData) return q; // the poster image stays; nothing loads
    const canvas = document.createElement('canvas');
    canvas.className = 'el-seq-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    el.insertAdjacentElement('afterend', canvas);
    q.canvas = canvas; q.ctx = canvas.getContext('2d');
    q.load = (i) => {
      if (q.frames[i]) return;
      const img = new Image();
      img.decoding = 'async';
      q.frames[i] = img;
      img.onload = () => { q.loaded[i] = true; q.draw(true); };
      img.onerror = () => { if (i === 0) warn(el, 'frame ' + framePattern(pattern, i) + ' did not load.', 'check the path and the number format in data-el-sequence.'); };
      img.src = framePattern(pattern, i);
    };
    q.start = () => {
      if (q.started) return;
      q.started = true;
      const stride = env.phone ? 2 : 1;
      for (let i = 0; i < count; i += 4) q.load(i);
      const rest = [];
      for (let i = 0; i < count; i += stride) if (i % 4) rest.push(i);
      const idle = window.requestIdleCallback || ((fn) => setTimeout(() => fn({ timeRemaining: () => 8 }), 40));
      const pump = (deadline) => {
        while (rest.length && deadline.timeRemaining() > 2) q.load(rest.shift());
        if (rest.length) idle(pump);
      };
      idle(pump);
    };
    q.nearest = (i) => {
      for (let d = 0; d < count; d++) {
        if (i - d >= 0 && q.loaded[i - d]) return i - d;
        if (i + d < count && q.loaded[i + d]) return i + d;
      }
      return -1;
    };
    q.draw = (force) => {
      const i = q.nearest(q.want);
      if (i < 0 || (i === q.drawn && !force)) return;
      q.drawn = i;
      const img = q.frames[i], cw = canvas.width, ch = canvas.height;
      const s = Math.max(cw / img.naturalWidth, ch / img.naturalHeight);
      const w = img.naturalWidth * s, h = img.naturalHeight * s;
      q.ctx.clearRect(0, 0, cw, ch);
      q.ctx.drawImage(img, (cw - w) / 2, (ch - h) / 2, w, h);
      canvas.classList.add('is-ready');
      el.classList.add('el-seq-poster');
    };
    q.progress = (p) => {
      const local = clamp(invLerp(q.range[0], q.range[1], p));
      const i = Math.round(local * (count - 1));
      if (i !== q.want) { q.want = i; q.draw(false); }
    };
    q.layout = () => {
      const r = el.getBoundingClientRect();
      const w = Math.round(r.width * env.dpr), h = Math.round(r.height * env.dpr);
      if (w && h && (w !== canvas.width || h !== canvas.height)) { canvas.width = w; canvas.height = h; q.draw(true); }
      q.top = docTop(el); q.hgt = el.offsetHeight;
    };
    watch(el, (v) => { if (v) q.start(); }, '100% 0px');
    if (q.scene) q.scene.seqs.push(q); else sequences.push(q);
    if (booted) q.layout();
    return q;
  }
  register('sequence', (el) => sequence(el) || undefined, { selector: '[data-el-sequence]' });
  onLayout(() => {
    sequences.forEach((q) => q.layout && q.layout());
    sceneList.forEach((s) => s.seqs.forEach((q) => q.layout && q.layout()));
  });
  addTask({
    write() {
      sequences.forEach((q) => { if (q.canvas) q.progress(clamp((scroll.smoothY + vh - q.top) / (vh + q.hgt))); });
      return false;
    }
  });

  function lazy(el) {
    el = typeof el === 'string' ? document.querySelector(el) : el;
    if (!el) return null;
    const isVideo = el.tagName === 'VIDEO';
    const st = { el, loaded: false, visible: false };
    const load = () => {
      if (st.loaded) return;
      st.loaded = true;
      if (isVideo) {
        el.querySelectorAll('source[data-src]').forEach((s) => { s.src = s.getAttribute('data-src'); });
        if (el.hasAttribute('data-src')) el.src = el.getAttribute('data-src');
        el.preload = 'auto';
        el.load();
      } else if (el.hasAttribute('data-src')) el.src = el.getAttribute('data-src');
      el.classList.add('is-loaded');
      el.dispatchEvent(new CustomEvent('el:load', { bubbles: true }));
    };
    const autoplay = isVideo && (el.hasAttribute('autoplay') || el.hasAttribute('data-el-autoplay'));
    if (isVideo && autoplay) { el.removeAttribute('autoplay'); el.muted = true; el.setAttribute('playsinline', ''); }
    const play = () => { if (isVideo && autoplay && st.visible && !env.reduced && !document.hidden) { const pr = el.play(); if (pr && pr.catch) pr.catch(() => {}); } };
    watch(el, (v) => { if (v) load(); }, '75% 0px');
    watch(el, (v) => {
      st.visible = v;
      if (v) play(); else if (isVideo && !el.paused) el.pause();
      el.dispatchEvent(new CustomEvent(v ? 'el:visible' : 'el:hidden', { bubbles: true }));
    }, '0px');
    document.addEventListener('visibilitychange', () => { if (document.hidden) { if (isVideo && !el.paused) el.pause(); } else play(); });
    on('reduced', () => { if (env.reduced && isVideo) el.pause(); else play(); });
    if (isVideo) watchMediaCSP();
    return st;
  }
  // The kit's strict CSP (default-src 'none' with no media-src) blocks every <video>, so a
  // blocked video keeps its poster and the author is told the two ways out, once.
  let mediaCSPWatched = false;
  function watchMediaCSP() {
    if (mediaCSPWatched) return;
    mediaCSPWatched = true;
    document.addEventListener('securitypolicyviolation', (e) => {
      const d = e.effectiveDirective || e.violatedDirective || '';
      if (d.indexOf('media-src') !== 0 || mediaCSPWatched === 'told') return;
      mediaCSPWatched = 'told';
      warn(null, 'the page\'s Content-Security-Policy blocks video (' + d + '), so the video shows only its poster.',
        'add media-src \'self\' to the CSP header, or use an image sequence (data-el-sequence), which img-src \'self\' already allows.');
    });
  }
  register('lazy', (el) => lazy(el), { selector: '[data-el-lazy]' });
  const mediaApi = { sequence, lazy, watch };

  // ================================================================== INTRO
  const introApi = { done: false, playing: false, kind: null, skip: () => {}, replay: () => {}, whenDone: (fn) => on('introend', fn) };
  let introRun = null;

  // A field canvas living in the hero is a background, never a piece of the intro.
  const introKids = (root) => Array.from(root.children).filter((c) => !c.matches('script, template, .el-field-canvas'));
  function introItems(root) {
    let pieces = Array.from(root.querySelectorAll('[data-el-piece]'));
    if (pieces.length < 2) pieces = introKids(root);
    if (pieces.length < 3) {
      const out = [];
      pieces.forEach((p) => {
        if (p.textContent.trim() && !p.querySelector('img, svg, canvas, video, picture') && p.children.length < 6) out.push.apply(out, splitText(p, 'words').words);
        else out.push(p);
      });
      pieces = out;
    }
    return pieces.slice(0, 80);
  }
  function setT(el, tr, op, filter) {
    el.style.transform = tr;
    if (op !== undefined) el.style.opacity = op;
    if (filter !== undefined) el.style.filter = filter;
  }
  function clearT(list) { list.forEach((el) => { el.style.transform = ''; el.style.opacity = ''; el.style.filter = ''; }); }

  // Each kind returns { total, update(t), cleanup() }. Every kind is burst then settle.
  const INTRO_KINDS = {
    gather(root, rnd) {
      const pieces = introItems(root);
      const vmin = Math.min(vw, vh), n = pieces.length;
      const step = Math.min(0.05, 0.6 / Math.max(1, n));
      const items = pieces.map((el, i) => {
        const a = rnd() * Math.PI * 2, d = vmin * (0.3 + rnd() * 0.4);
        return { el, dx: Math.cos(a) * d, dy: Math.sin(a) * d, rot: (rnd() - 0.5) * 50, s: 0.55 + rnd() * 0.3, delay: i * step };
      });
      const dur = 1.15;
      return {
        total: dur + step * n + 0.05,
        update(t) {
          items.forEach((it) => {
            const q = clamp((t - it.delay) / dur), e = ease.outBackSoft(q), k = 1 - e;
            setT(it.el, 'translate3d(' + r2(it.dx * k) + 'px, ' + r2(it.dy * k) + 'px, 0) rotate(' + r2(it.rot * k) + 'deg) scale(' + r4(it.s + (1 - it.s) * e) + ')', r4(clamp(q * 2.4)));
          });
        },
        cleanup() { clearT(pieces); }
      };
    },
    curtain(root) {
      const kids = introKids(root);
      const label = attr(root, 'data-el-intro-label');
      if (label) html.setAttribute('data-el-curtain-label', label);
      html.classList.add('el-intro-curtain');
      return {
        total: 1.7,
        update(t) {
          html.style.setProperty('--el-curtain', r4(ease.inOut4(clamp((t - 0.2) / 0.8))));
          html.style.setProperty('--el-curtain-2', r4(ease.inOut4(clamp((t - 0.38) / 0.8))));
          const q = ease.out4(clamp((t - 0.45) / 1.2));
          kids.forEach((k) => setT(k, 'translate3d(0, ' + r2((1 - q) * 7) + 'vh, 0) scale(' + r4(1.07 - 0.07 * q) + ')', r4(clamp(0.2 + q))));
        },
        cleanup() {
          clearT(kids);
          html.classList.remove('el-intro-curtain');
          html.style.removeProperty('--el-curtain'); html.style.removeProperty('--el-curtain-2');
          html.removeAttribute('data-el-curtain-label');
        }
      };
    },
    draw(root, rnd) {
      const shapes = Array.from(root.querySelectorAll('svg path, svg line, svg polyline, svg polygon, svg circle, svg ellipse, svg rect'))
        .filter((n) => n.hasAttribute('data-el-draw') || getComputedStyle(n).stroke !== 'none');
      if (!shapes.length) {
        warn(root, 'intro "draw" found no stroked SVG shapes.', 'put an inline <svg> with stroke="currentColor" paths inside the intro element; playing "gather" instead.');
        return INTRO_KINDS.gather(root, rnd);
      }
      shapes.forEach((n) => { if (!n.hasAttribute('pathLength')) n.setAttribute('pathLength', '1'); n.classList.add('el-draw'); });
      const others = introKids(root).filter((c) => !shapes.some((s) => c.contains(s)));
      const step = Math.min(0.08, 0.6 / shapes.length);
      return {
        total: 2.1,
        update(t) {
          shapes.forEach((n, i) => {
            const q = ease.inOut3(clamp((t - i * step) / 1.15));
            n.style.setProperty('--el-draw', r4(1 - q));
            n.style.setProperty('--el-fill', r4(clamp((t - 1.1) / 0.5)));
          });
          others.forEach((o, j) => {
            const q = ease.out4(clamp((t - 0.85 - j * 0.08) / 0.85));
            setT(o, 'translate3d(0, ' + r2((1 - q) * 26) + 'px, 0)', r4(q));
          });
        },
        cleanup() {
          shapes.forEach((n) => { n.classList.remove('el-draw'); n.style.removeProperty('--el-draw'); n.style.removeProperty('--el-fill'); });
          clearT(others);
        }
      };
    },
    assemble(root, rnd) {
      const head = root.querySelector('[data-el-intro-text]') || root.querySelector('h1') || root.querySelector('h2');
      if (!head) {
        warn(root, 'intro "assemble" needs a headline to assemble.', 'put an <h1> (or an element with data-el-intro-text) inside the intro element; playing "gather" instead.');
        return INTRO_KINDS.gather(root, rnd);
      }
      const sp = splitText(head, 'chars');
      const chars = sp.chars.length ? sp.chars : sp.words;
      const items = chars.map((el) => ({
        el, dx: (rnd() - 0.5) * vw * 0.7, dy: (rnd() - 0.5) * vh * 0.8, dz: -150 - rnd() * 650,
        rx: (rnd() - 0.5) * 160, ry: (rnd() - 0.5) * 160, delay: rnd() * 0.45
      }));
      const others = introKids(root).filter((c) => c !== head && !c.contains(head));
      const dur = 1.3;
      return {
        total: 2.15,
        update(t) {
          items.forEach((it) => {
            const q = clamp((t - it.delay) / dur), e = ease.out4(q), k = 1 - e;
            setT(it.el, 'perspective(900px) translate3d(' + r2(it.dx * k) + 'px, ' + r2(it.dy * k) + 'px, ' + r2(it.dz * k) + 'px) rotateX(' + r2(it.rx * k) + 'deg) rotateY(' + r2(it.ry * k) + 'deg)', r4(clamp(q * 3)), k > 0.04 ? 'blur(' + r2(k * 8) + 'px)' : '');
          });
          others.forEach((o, j) => {
            const q = ease.out4(clamp((t - 1.0 - j * 0.08) / 0.9));
            setT(o, 'translate3d(0, ' + r2((1 - q) * 24) + 'px, 0)', r4(q));
          });
        },
        cleanup() { clearT(chars); clearT(others); }
      };
    }
  };
  const INTRO_ALIAS = { gather: 'gather', scatter: 'gather', curtain: 'curtain', reveal: 'curtain', draw: 'draw', sketch: 'draw', assemble: 'assemble', chars: 'assemble', letters: 'assemble' };

  function finishIntro(played, kind, skipped) {
    introApi.playing = false;
    introApi.done = true;
    html.classList.remove('el-intro-pending', 'el-intro-playing');
    html.classList.add('el-intro-done');
    emit('introend', { played, kind: kind || null, skipped: !!skipped });
  }
  function startIntro(force) {
    const root = document.querySelector('[data-el-intro]');
    const pending = html.classList.contains('el-intro-pending') || force;
    if (document.querySelectorAll('[data-el-intro]').length > 1) warn(root, 'more than one data-el-intro on the page; only the first plays.', 'keep one data-el-intro, on the hero.');
    // A deep link lands away from the hero: the opening would play off screen, so it does not play
    // (and the once-per-session flag stays unspent).
    const linked = hashTarget();
    const away = (linked && root && !root.contains(linked)) || (window.scrollY || 0) > vh * 0.5;
    if (!root || !pending || env.reduced || away) { finishIntro(false, null, false); return; }
    const rawKind = (attr(root, 'data-el-intro') || '').toLowerCase();
    let kind = INTRO_ALIAS[rawKind];
    if (!kind) { warn(root, 'unknown intro "' + rawKind + '".', 'use gather, curtain, draw or assemble.'); kind = 'gather'; }
    // Reveals inside the hero belong to the intro: show them at once, the intro animates them.
    collect(root, '[data-el-reveal]').forEach((el) => revealNow(el, 0, true));
    const run = INTRO_KINDS[kind](root, rng(attr(root, 'data-el-seed') || 'elevate'));
    run.total = Math.min(run.total, 2.4);
    introApi.playing = true; introApi.done = false; introApi.kind = kind;
    run.update(0);
    html.classList.remove('el-intro-pending');
    html.classList.add('el-intro-playing');
    emit('introstart', { kind, duration: run.total });
    let t = 0, speed = 1, skipped = false, stopFrame = null;
    const startY = window.scrollY || 0;
    const skip = () => {
      if (!introApi.playing || skipped) return;
      skipped = true;
      speed = Math.max(1, (run.total - t) / 0.3);
    };
    const onScroll = () => { if (Math.abs((window.scrollY || 0) - startY) > 40) skip(); };
    const evs = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
    evs.forEach((e) => window.addEventListener(e, skip, { passive: true, capture: true }));
    window.addEventListener('scroll', onScroll, { passive: true });
    introApi.skip = skip;
    introRun = run;
    let lastTime = 0;
    stopFrame = onFrame((time) => {
      if (!lastTime) {
        // The browser may restore a scroll position after DOMContentLoaded: check again before it counts.
        if ((window.scrollY || 0) > vh * 0.5) skip();
        else if (session) session.setItem(INTRO_KEY, '1');
      }
      // Wall-clock time (capped per frame), so a slow device still finishes within the promised 2.4 s.
      t += (lastTime ? Math.min(0.1, (time - lastTime) / 1000) : 1 / 60) * speed;
      lastTime = time;
      run.update(Math.min(t, run.total));
      if (t >= run.total) {
        stopFrame();
        evs.forEach((e) => window.removeEventListener(e, skip, { capture: true }));
        window.removeEventListener('scroll', onScroll);
        run.cleanup();
        introRun = null;
        finishIntro(true, kind, skipped);
      }
    });
  }
  introApi.replay = () => {
    if (introApi.playing) return;
    delete stickyFired.introend;
    html.classList.remove('el-intro-done');
    startIntro(true);
  };

  // ================================================================== DEBUG OVERLAY
  let debugState = null;
  function debug(onOff) {
    const want = onOff === undefined ? true : !!onOff;
    if (!want) {
      if (debugState) { debugState.layer.remove(); debugState.panel.remove(); debugState.unsub(); debugState.offLayout(); debugState = null; html.classList.remove('el-debug-on'); }
      return;
    }
    if (debugState || !document.body) return;
    const layer = document.createElement('div'); layer.className = 'el-debug-layer'; layer.setAttribute('aria-hidden', 'true');
    const panel = document.createElement('div'); panel.className = 'el-debug-panel'; panel.setAttribute('aria-hidden', 'true');
    const midline = document.createElement('div'); midline.className = 'el-debug-midline';
    document.body.appendChild(layer); document.body.appendChild(panel); document.body.appendChild(midline);
    html.classList.add('el-debug-on');
    const mark = (cls, y, h, label) => {
      const m = document.createElement('div');
      m.className = 'el-debug-mark ' + cls;
      m.style.setProperty('--y', Math.round(y) + 'px');
      if (h) m.style.setProperty('--h', Math.round(h) + 'px');
      m.setAttribute('data-label', label);
      layer.appendChild(m);
    };
    const draw = () => {
      layer.textContent = '';
      sceneList.forEach((s, i) => {
        const name = '#' + (i + 1) + ' ' + (s.el.id || s.kind) + ' [' + s.mode + ']';
        mark('el-debug-scene', s.top, s.height, name + ' height ' + r2(s.height / vh) + 'vh, pin ' + r2(s.dist / vh) + 'vh' + (s.overlap ? ', overlap ' + s.overlap + 'vh' : ''));
        if (s.mode === 'pin' || s.mode === 'hpin') {
          mark('el-debug-line', s.top, 0, name + ' p=0');
          mark('el-debug-line', s.top + s.dist, 0, name + ' p=1');
          s.waypoints.forEach((w) => mark('el-debug-at', s.top + w.at * s.dist, 0, name + ' at ' + w.at + (w.cls ? ' .' + w.cls : '')));
          if (s.steps) for (let k = 1; k < s.steps; k++) mark('el-debug-step', s.top + (k / s.steps) * s.dist, 0, name + ' step ' + (k + 1));
        }
      });
      themeState.stops.forEach((st) => mark('el-debug-theme', st.y - vh * themeState.line, 0, 'theme ' + st.theme + (st.band ? '' : ' (flood)') + ' when this line reaches the top'));
    };
    draw();
    const offLayout = on('resize', draw);
    let n = 0;
    const unsub = onFrame(() => {
      if (n++ % 6) return;
      const lines = ['Elevate ' + VERSION + (env.reduced ? '  reduced' : '') + (env.phone ? '  phone' : '') + (env.slow ? '  slow' : ''),
        'y ' + Math.round(scroll.y) + '  smooth ' + Math.round(scroll.smoothY) + '  v ' + Math.round(scroll.v) + ' px/s',
        'theme ' + themeState.name + '  mode ' + currentMode() + '  fps ' + Math.round(1 / stats.avgDt)];
      sceneList.forEach((s, i) => {
        const bar = '#'.repeat(Math.round(s.p * 20)).padEnd(20, '.');
        lines.push('#' + (i + 1) + ' ' + (s.el.id || s.kind).slice(0, 14).padEnd(14) + ' ' + bar + ' ' + s.p.toFixed(3) + (s.steps ? ' step ' + s.step + '/' + s.steps : '') + (s.active ? ' *' : ''));
      });
      panel.textContent = lines.join('\n');
    });
    debugState = { layer, panel, unsub, offLayout: () => { offLayout(); midline.remove(); } };
  }

  // ================================================================== BOOT
  function setReduced(v) {
    reducedOverride = v === null || v === undefined ? null : !!v;
    const before = env.reduced;
    readEnv();
    if (before !== env.reduced) {
      if (env.reduced && introApi.playing) introApi.skip();
      refreshNow();
      emit('reduced', env.reduced);
    }
  }
  onMedia(MQ.reduced, () => setReduced(reducedOverride));
  [MQ.phone, MQ.tablet, MQ.coarse].forEach((m) => onMedia(m, () => { readEnv(); refresh(); }));

  let lastW = vw, lastH = vh;
  window.addEventListener('resize', () => {
    const w = html.clientWidth, h = html.clientHeight;
    if (env.touch && w === lastW && Math.abs(h - lastH) < 160) return;
    lastW = w; lastH = h;
    freezeAnchor();
    refresh();
  });

  function boot() {
    if (booted) return;
    booted = true;
    readEnv();
    measureViewport();
    prevScrollY = scroll.y = scroll.smoothY = window.scrollY || 0;
    modules.forEach((m) => runModule(m, document));
    early.splice(0).forEach((fn) => { try { fn(); } catch (e) { console.error('[Elevate] early call failed', e); } });
    refreshNow();
    startIntro(false);
    if (hashTarget()) {
      requestAnimationFrame(landOnHash);
      // The browser scrolls to the fragment again at load; land once more unless the reader moved.
      window.addEventListener('load', () => { if (!userMoved) requestAnimationFrame(landOnHash); });
    }
    if ('ResizeObserver' in window && document.body) {
      let lastBodyH = document.body.offsetHeight;
      new ResizeObserver(() => {
        const h = document.body.offsetHeight;
        if (Math.abs(h - lastBodyH) > 1) { lastBodyH = h; refresh(); }
      }).observe(document.body);
    }
    window.addEventListener('load', refresh);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(refresh);
    requestAnimationFrame(() => {
      html.classList.add('el-ready');
      emit('ready', Elevate);
    });
    if (hasParam('el-debug')) debug(true);
  }

  // ================================================================== DESTROY
  // Drops every engine instance whose element is inside root (or no longer in the document),
  // so a page that swaps content (client-side routing) stops updating what it removed.
  function destroy(root) {
    root = typeof root === 'string' ? document.querySelector(root) : root;
    const gone = (el) => !el || !el.isConnected || (root && root !== document && root.contains(el));
    const prune = (list, elOf) => { for (let i = list.length - 1; i >= 0; i--) if (gone(elOf(list[i]))) list.splice(i, 1); };
    const byEl = (x) => x.el;
    sceneList.forEach((s) => { if (gone(s.el)) { s.floods.forEach(clearFlood); s.callbacks.length = 0; if (s.el.isConnected) unScene(s); } });
    freeAnims.forEach((a) => { if (gone(a.el) && a.el.isConnected) clearAnim(a); });
    if (root && root.nodeType === 1) collect(root, '.el-split').forEach(unsplit);
    prune(sceneList, byEl);
    sceneList.forEach((s, i) => { s.index = i; });
    [freeAnims, freeWaypoints, curves, marquees, odometers, sequences, lineSplits, magnets, tilts, cursors, depths, drifts, cornerEls, toggles].forEach((l) => prune(l, byEl));
    // Elements still in the page may be set up again by a later Elevate.init(root).
    if (root && root.nodeType === 1) modules.forEach((m) => { if (m.selector) collect(root, m.selector).forEach((el) => m.seen.delete(el)); });
    emit('destroy', { root: root || null });
    if (booted) refresh();
  }

  // A scene that stays in the page goes back to a plain section (its .el-stage wrapper stays).
  function unScene(s) {
    const c = s.el.classList;
    MODE_CLASSES.concat(['is-active', 'is-done', 'el-near', 'is-step-' + s.step]).forEach((k) => c.remove(k));
    ['--el-h', '--el-ov', '--p', '--step', '--step-p'].forEach((p) => s.el.style.removeProperty(p));
    s.anims.forEach(clearAnim);
    s.wipes.forEach((w) => w.el.style.removeProperty('--wipe'));
    s.stepEls.forEach((x) => x.el.classList.remove('is-active'));
    if (s.track) s.track.style.transform = '';
    s.panels.forEach((p) => { p.el.style.removeProperty('--pp'); p.el.style.removeProperty('--pc'); });
    const prev = s.el.previousElementSibling;
    if (prev) prev.classList.remove('el-overlap-prev');
    if (s.unwatch) s.unwatch();
  }
  // Split text that stays in the page gets its original nodes back, as if never split.
  function unsplit(el) {
    const res = splitMap.get(el);
    if (!res) return;
    el.textContent = '';
    res.orig.forEach((n) => el.appendChild(n));
    if (res.labelled) el.removeAttribute('aria-label');
    el.classList.remove('el-split');
    el.style.removeProperty('--n');
    splitMap.delete(el);
  }

  // ================================================================== LIVE CONTENT
  // A container marked data-el-live (the whole body under <html data-el-profile="panel">) is
  // watched: elements added after boot are set up, removed ones are let go, once per frame.
  // Only the container's first batch plays its reveals (the arrival); later batches appear at
  // once, so a list that re-renders on every poll never replays. data-el-live="each" reveals
  // every batch (a feed).
  const liveRoots = new WeakMap();
  let liveMO = null, liveAdded = [], liveRemoved = [], liveQueued = false;
  const ownPiece = (n) => /^el-/.test(n.getAttribute('class') || ''); // pieces the engine builds itself
  function liveRootOf(n) {
    for (let x = n; x && x.nodeType === 1; x = x.parentElement) if (liveRoots.has(x)) return x;
    return null;
  }
  function liveWatch(root, each) {
    if (liveRoots.has(root)) return;
    const outer = liveRootOf(root.parentElement);
    liveRoots.set(root, { each, t0: root.querySelector('[data-el-reveal]') ? -1e9 : null });
    if (outer || !('MutationObserver' in window)) return;
    if (!liveMO) liveMO = new MutationObserver(onLive);
    liveMO.observe(root, { childList: true, subtree: true });
  }
  function onLive(records) {
    records.forEach((r) => {
      r.addedNodes.forEach((n) => { if (n.nodeType === 1 && !ownPiece(n)) liveAdded.push(n); });
      r.removedNodes.forEach((n) => { if (n.nodeType === 1 && !ownPiece(n)) liveRemoved.push(n); });
    });
    if ((liveAdded.length || liveRemoved.length) && !liveQueued) { liveQueued = true; requestAnimationFrame(liveFlush); }
  }
  function liveFlush() {
    liveQueued = false;
    const added = liveAdded.splice(0), removed = liveRemoved.splice(0).filter((n) => !n.isConnected);
    if (removed.length) {
      if (revealIO) removed.forEach((n) => collect(n, '[data-el-reveal]').forEach((e) => revealIO.unobserve(e)));
      if (removed.some((n) => n.matches('[class*="el-"]') || n.querySelector('[class*="el-"]'))) destroy();
    }
    const t = now();
    let any = false;
    added.forEach((n) => {
      if (!n.isConnected) return;
      const st = liveRoots.get(liveRootOf(n.parentElement));
      modules.forEach((m) => runModule(m, n));
      any = true;
      if (!st) return;
      if (st.t0 === null) st.t0 = t;
      // Batches within 0.4 s of the first one are part of the arrival; later ones show at once.
      if (!st.each && t - st.t0 > 400) collect(n, '[data-el-reveal]').forEach((el) => revealNow(el, 0, true));
    });
    if (any) refresh();
  }
  register('live', (el) => { liveWatch(el, attr(el, 'data-el-live') === 'each'); }, { selector: '[data-el-live]' });
  register('live-profile', () => { if (attr(html, 'data-el-profile') === 'panel' && document.body) liveWatch(document.body, false); });

  // ================================================================== PUBLIC API
  const Elevate = {
    __core: true,
    version: VERSION,
    env,
    onFrame,
    wake,
    pointer,
    scroll,
    stats,
    util: {
      clamp, lerp, invLerp, damp, smoothstep, wrap, ease, getEase, rng, parseNumberList,
      docTop, warn, splitText, parseColor, mixColor, cssColor, watch
    },
    register,
    init,
    refresh,
    destroy,
    instance: (el, name) => { const m = instances.get(el); return m ? (name ? m[name] : m) : null; },
    // For modules: keep an instance made outside the attribute scan, so Elevate.instance finds it.
    _own: (el, name, inst) => { if (el && inst) { const m = instances.get(el) || {}; m[name] = inst; instances.set(el, m); } return inst; },
    on,
    off,
    emit,
    setReduced,
    scenes: scenesApi,
    theme: themeApi,
    reveal: revealApi,
    text: textApi,
    intro: introApi,
    micro: microApi,
    media: mediaApi,
    corners,
    debug
  };
  const previous = window.Elevate;
  if (previous) Object.keys(previous).forEach((k) => { if (!(k in Elevate)) Elevate[k] = previous[k]; });
  window.Elevate = Elevate;

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window, document);
