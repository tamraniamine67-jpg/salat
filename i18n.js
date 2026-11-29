/* Salat — languages: Darija (the app's own text) · English · Français · العربية
   The texts are translated two ways:
   1) the app's data (prayer names, days, medals, missions, colors…) is translated once before the first render (i18nPrepare)
   2) everything else on screen is translated as it appears (text nodes + titles/placeholders), with {0} parts kept
   Dictionary: i18n-dict.js (window.I18N_DICT = { darija: [en, fr, ar] }) */
(function () {
  'use strict';
  const LANGS = { dz: 'Darija', en: 'English', fr: 'Français', ar: 'العربية' };
  let lang = null; try { lang = localStorage.getItem('salat_lang'); } catch (e) {}
  const L = LANGS[lang] ? lang : 'dz';
  window.I18N_LANG = L;
  const idx = { en: 0, fr: 1, ar: 2 }[L];
  const exact = new Map(), pats = [], memo = new Map();
  const norm = s => s.replace(/\s+/g, ' ').trim();
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function load() {
    const D = window.I18N_DICT || {};
    for (const k of Object.keys(D)) {
      const t = D[k] && D[k][idx]; if (!t) continue;
      if (/\{\d+\}/.test(k)) {
        const order = []; let re = '^', lit = 0;
        k.split(/(\{\d+\})/).forEach(p => { const m = p.match(/^\{(\d+)\}$/); if (m) { re += '(.+?)'; order.push(+m[1]); } else { re += esc(p); lit += p.length; } });
        pats.push({ re: new RegExp(re + '$'), order, t, lit });
      } else exact.set(norm(k), t);
    }
    pats.sort((a, b) => b.lit - a.lit);   // the most specific pattern first
  }
  function tr(s) {
    if (idx === undefined || s == null) return s;
    s = String(s); const core = norm(s); if (!core || !/[A-Za-z]/.test(core)) return s;
    if (memo.has(core)) { const r = memo.get(core); return r === null ? s : s.replace(s.trim(), () => r); }
    let r = exact.has(core) ? exact.get(core) : null;
    if (r === null) for (const p of pats) {
      const m = core.match(p.re); if (!m) continue;
      r = p.t.replace(/\{(\d+)\}/g, (_, n) => { const gi = p.order.indexOf(+n); if (gi < 0) return ''; const v = m[gi + 1]; return exact.has(norm(v)) ? exact.get(norm(v)) : v; });
      break;
    }
    if (memo.size > 5000) memo.clear();
    memo.set(core, r);
    return r === null ? s : s.replace(s.trim(), () => r);
  }
  if (idx !== undefined) load();   // the dictionaries are loaded before this file
  window.T = tr;

  /* ---- 1) translate the app's own data before the first render (called by salat.html right before boot()) ---- */
  window.i18nPrepare = function () {
    if (idx === undefined) return;
    const fx = (arr, keys) => { try { (arr || []).forEach(o => keys.forEach(k => { if (o && typeof o[k] === 'string') o[k] = tr(o[k]); })); } catch (e) {} };
    const ax = arr => { try { for (let i = 0; i < arr.length; i++) if (typeof arr[i] === 'string') arr[i] = tr(arr[i]); } catch (e) {} };
    const G = n => { try { return eval(n); } catch (e) { return null; } };   // the app's const arrays live in the shared global scope
    fx(G('P'), ['dz']); ax(G('DAYS') || []);
    if (L === 'ar') { const D = G('DAYS'); if (D) for (let i = 0; i < D.length; i++) D[i] = D[i].replace(/^ال/, ''); } ax(G('DIRS') || []); ax(G('HMONTHS') || []);
    fx(G('FT'), ['n']); fx(G('VERSES'), ['d', 's']); fx(G('DUAS'), ['d', 's']); fx(G('GEMS'), ['n', 'd']);
    fx(G('AWARDS'), ['n', 'd']); fx(G('MIS'), ['n', 'd', 'u']); fx(G('NAW'), ['n']);
    fx(G('WTH'), ['n', 'd']); fx(G('ATH'), ['n', 'd']); fx(G('CTH'), ['n', 'd']); fx(G('PTH'), ['n', 'd']);
    try { const R = G('RAR'); for (const k in R) R[k][3] = tr(R[k][3]); } catch (e) {}
    try { G('ASMA').forEach(a => { a[2] = tr(a[2]); }); } catch (e) {}
    try { G('EVENTS').forEach(e => { e[2] = tr(e[2]); }); G('BIG').forEach(b => { b[2] = tr(b[2]); }); } catch (e) {}
    try { const W = G('WX'); for (const k in W) W[k][2] = tr(W[k][2]); } catch (e) {}
    try { const A = G('ADHKAR'); for (const m in A) A[m].forEach(x => { if (x.s) x.s = tr(x.s); }); } catch (e) {}
    observe();
  };

  /* ---- 2) translate what appears on screen ---- */
  const ATTRS = ['title', 'placeholder', 'aria-label'];
  function doNode(n) {
    if (n.nodeType === 3) {
      const p = n.parentNode; if (p && (p.nodeName === 'SCRIPT' || p.nodeName === 'STYLE')) return;
      const v = n.nodeValue, t = tr(v); if (t !== v) n.nodeValue = t;
    } else if (n.nodeType === 1) {
      if (n.nodeName === 'SCRIPT' || n.nodeName === 'STYLE') return;
      for (const a of ATTRS) { const v = n.getAttribute && n.getAttribute(a); if (v) { const t = tr(v); if (t !== v) n.setAttribute(a, t); } }
      if ((n.nodeName === 'INPUT' || n.nodeName === 'BUTTON') && n.type === 'button' && n.value) { const t = tr(n.value); if (t !== n.value) n.value = t; }
      for (let c = n.firstChild; c; c = c.nextSibling) doNode(c);
    }
  }
  function observe() {
    doNode(document.body); document.title = tr(document.title);
    new MutationObserver(ms => {
      for (const m of ms) {
        if (m.type === 'characterData') doNode(m.target);
        else if (m.type === 'attributes') doNode(m.target);
        else m.addedNodes.forEach(doNode);
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  // text drawn on canvas (the certificates) and native dialogs
  if (idx !== undefined) {
    try {
      const C = CanvasRenderingContext2D.prototype, ft = C.fillText, mt = C.measureText;
      C.fillText = function (t, ...a) { return ft.call(this, tr(t), ...a); };
      C.measureText = function (t) { return mt.call(this, tr(t)); };
      const cf = window.confirm; window.confirm = m => cf(tr(m));
      // dates in the chosen language (the app formats them in French)
      const loc = { en: 'en-GB', fr: 'fr-FR', ar: 'ar-MA-u-nu-latn' }[L];
      const dl = Date.prototype.toLocaleDateString, tl = Date.prototype.toLocaleTimeString;
      Date.prototype.toLocaleDateString = function (l, o) { return dl.call(this, l === 'fr-FR' ? loc : l, o); };
      Date.prototype.toLocaleTimeString = function (l, o) { return tl.call(this, l === 'fr-FR' ? loc : l, o); };
    } catch (e) {}
    document.documentElement.lang = { en: 'en', fr: 'fr', ar: 'ar' }[L];
    if (L === 'ar') document.documentElement.dir = 'rtl';
  }

  /* ---- language chooser (first launch + the 🌐 button) ---- */
  window.i18nChoose = function (first) {
    document.querySelectorAll('.lgpick').forEach(e => e.remove());
    const el = document.createElement('div'); el.className = 'lgpick';
    el.innerHTML = `<div class="lgbox"><div class="lgic">🌐</div><b>${first ? 'Khtar l-lougha · Choose your language' : 'L-lougha · Language'}</b>
      <div class="lgsub">Choisissez la langue · اختر اللغة</div>
      ${Object.entries(LANGS).map(([k, n]) => `<button data-l="${k}" class="${k === L ? 'on' : ''}"><span>${n}</span><small>${{ dz: 'Darija b l-7rouf l-latiniya', en: 'English', fr: 'Français', ar: 'العربية' }[k]}</small></button>`).join('')}</div>`;
    document.body.appendChild(el);
    el.onclick = e => {
      const b = e.target.closest('button[data-l]');
      if (b) { try { localStorage.setItem('salat_lang', b.dataset.l); } catch (x) {} if (b.dataset.l !== L) location.reload(); else el.remove(); return; }
      if (e.target === el && !first) el.remove();
    };
  };
  const css = document.createElement('style');
  css.textContent = `.lgpick { position: fixed; inset: 0; z-index: 90; background: rgba(3,8,10,.88); backdrop-filter: blur(8px); display: flex; align-items: center; justify-content: center; padding: 18px; }
  .lgbox { width: 100%; max-width: 360px; text-align: center; background: linear-gradient(160deg, #12332a, #0a1418 70%); border: 1px solid rgba(233,196,106,.35); border-radius: 22px; padding: 22px 18px; display: flex; flex-direction: column; gap: 8px; color: #e8edf2; }
  .lgbox .lgic { font-size: 40px; } .lgbox b { font-size: 18px; } .lgbox .lgsub { color: #8fa3ad; font-size: 13px; margin-bottom: 6px; }
  .lgbox button { display: flex; justify-content: space-between; align-items: center; padding: 13px 16px; border-radius: 14px; border: 1px solid #1d3236; background: rgba(0,0,0,.25); color: #e8edf2; font: inherit; font-size: 16px; font-weight: 700; cursor: pointer; }
  .lgbox button small { color: #8fa3ad; font-weight: 400; font-size: 12px; } .lgbox button.on { border-color: #34d399; background: rgba(52,211,153,.15); }
  html[dir="rtl"] body { font-family: "Segoe UI", "Amiri", Tahoma, sans-serif; }`;
  document.head.appendChild(css);
  window.addEventListener('load', () => { let set = null; try { set = localStorage.getItem('salat_lang'); } catch (e) {} if (!set) setTimeout(() => window.i18nChoose(true), 300); });
})();
