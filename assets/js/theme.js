/* theme.js: light or dark, before the first paint, on every page of the site.
   It is the only script in <head> without defer, so it has to stay tiny. The setting is the one
   the engine of the home page uses too (localStorage "el-mode"), so a choice made on any page
   holds on all of them; with no choice the page follows the system. On the home page the engine
   handles the button itself, so this file only binds it where the engine is not loaded. */
(function (d) {
    'use strict';
    var h = d.documentElement, q = window.matchMedia('(prefers-color-scheme: dark)');
    function stored() { try { var v = localStorage.getItem('el-mode'); return v === 'dark' || v === 'light' ? v : null; } catch (e) { return null; } }
    function set(m) { h.setAttribute('data-el-mode', m); paint(m); }
    function paint(m) {
        d.querySelectorAll('[data-el-mode-toggle]').forEach(function (b) { b.setAttribute('aria-pressed', m === 'dark' ? 'true' : 'false'); });
    }
    h.classList.add('js');
    set(stored() || (q.matches ? 'dark' : 'light'));
    if (q.addEventListener) { q.addEventListener('change', function () { if (!window.Elevate && !stored()) { set(q.matches ? 'dark' : 'light'); } }); }
    d.addEventListener('DOMContentLoaded', function () {
        if (window.Elevate) { return; }
        paint(h.getAttribute('data-el-mode'));
        d.addEventListener('click', function (e) {
            if (!e.target.closest || !e.target.closest('[data-el-mode-toggle]')) { return; }
            var m = h.getAttribute('data-el-mode') === 'dark' ? 'light' : 'dark';
            try { localStorage.setItem('el-mode', m); } catch (err) { /* private mode: the choice lasts this page */ }
            set(m);
        });
    });
})(document);
