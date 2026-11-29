/* Salat — phone version (PWA). Everything stays on the phone: no account. Only the closed-app reminders use a small server (Salat/push), which gets the moments to ring and nothing else.
   - prayer times are calculated here (same astronomy as praytimes.org, like the PC app)
   - the app's data files live in localStorage (prayed.json, quran.json, shop.json, ...)
   - settings (place, method, 3asr), GPS, alerts while the app is open, backup / restore */
(function () {
  'use strict';
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };

  /* ---------- calculation methods (same as PrayTimes.ps1) ---------- */
  const METHODS = {
    MWL: { label: 'Muslim World League (18° / 17°)', fajr: 18, isha: 17, ishaMin: 0, adj: {} },
    Morocco: { label: 'Maroc — Habous (19° / 17°)', fajr: 19, isha: 17, ishaMin: 0, adj: { Dhuhr: 5, Maghrib: 5 } },
    UmmAlQura: { label: 'Umm al-Qura, Makka (18.5° / 90 d9)', fajr: 18.5, isha: 0, ishaMin: 90, adj: {} },
    Egypt: { label: 'Masr (19.5° / 17.5°)', fajr: 19.5, isha: 17.5, ishaMin: 0, adj: {} },
    Karachi: { label: 'Karachi (18° / 18°)', fajr: 18, isha: 18, ishaMin: 0, adj: {} },
    ISNA: { label: 'ISNA, Amérique (15° / 15°)', fajr: 15, isha: 15, ishaMin: 0, adj: {} },
    France: { label: 'France — UOIF (12° / 12°)', fajr: 12, isha: 12, ishaMin: 0, adj: {} }
  };
  const methodFor = cc => ({ MA: 'Morocco', SA: 'UmmAlQura', AE: 'UmmAlQura', QA: 'UmmAlQura', KW: 'UmmAlQura', BH: 'UmmAlQura', OM: 'UmmAlQura', YE: 'UmmAlQura',
    EG: 'Egypt', SD: 'Egypt', LY: 'Egypt', DZ: 'Egypt', TN: 'Egypt', SY: 'Egypt', LB: 'Egypt', JO: 'Egypt', PS: 'Egypt', IQ: 'Egypt',
    PK: 'Karachi', IN: 'Karachi', BD: 'Karachi', AF: 'Karachi', US: 'ISNA', CA: 'ISNA', FR: 'France', BE: 'MWL' })[cc] || 'MWL';

  const DEF = { city: 'Casablanca', lat: 33.5731, lng: -7.5898, cc: 'MA', method: 'Morocco', asr: 1, hijri: 0, wudu: 10, notify: false, set: false };
  let cfg = Object.assign({}, DEF, LS.get('salat_cfg', {}));

  /* ---------- astronomy ---------- */
  const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
  const dsin = d => Math.sin(rad(d)), dcos = d => Math.cos(rad(d)), dtan = d => Math.tan(rad(d));
  const darcsin = x => deg(Math.asin(x)), darccos = x => deg(Math.acos(Math.max(-1, Math.min(1, x)))), darctan2 = (y, x) => deg(Math.atan2(y, x)), darccot = x => deg(Math.atan(1 / x));
  const fixA = a => { a -= 360 * Math.floor(a / 360); return a < 0 ? a + 360 : a; }, fixH = a => { a -= 24 * Math.floor(a / 24); return a < 0 ? a + 24 : a; };
  function julian(y, m, d) { if (m <= 2) { y -= 1; m += 12; } const A = Math.floor(y / 100), B = 2 - A + Math.floor(A / 4); return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5; }
  function sunPos(jd) {
    const D = jd - 2451545.0, g = fixA(357.529 + 0.98560028 * D), q = fixA(280.459 + 0.98564736 * D), L = fixA(q + 1.915 * dsin(g) + 0.020 * dsin(2 * g));
    const e = 23.439 - 0.00000036 * D, RA = darctan2(dcos(e) * dsin(L), dcos(L)) / 15;
    return { decl: darcsin(dsin(e) * dsin(L)), eqt: q / 15 - fixH(RA) };
  }
  function times(date, c) {
    const M = METHODS[c.method] || METHODS.MWL, lat = +c.lat, lng = +c.lng;
    const tz = -new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12).getTimezoneOffset() / 60;   // the phone's own time zone
    const jd = julian(date.getFullYear(), date.getMonth() + 1, date.getDate()) - lng / (15 * 24);
    const midDay = t => fixH(12 - sunPos(jd + t).eqt);
    const angleTime = (angle, t, ccw) => { const decl = sunPos(jd + t).decl, noon = midDay(t), T = darccos((-dsin(angle) - dsin(decl) * dsin(lat)) / (dcos(decl) * dcos(lat))) / 15; return ccw ? noon - T : noon + T; };
    const asrTime = (f, t) => { const decl = sunPos(jd + t).decl; return angleTime(-darccot(f + dtan(Math.abs(lat - decl))), t, false); };
    let t = { Fajr: 5, Sunrise: 6, Dhuhr: 12, Asr: 13, Maghrib: 18, Isha: 18 };
    for (let pass = 0; pass < 2; pass++) {
      const p = {}; for (const k in t) p[k] = t[k] / 24;
      t = { Fajr: angleTime(M.fajr, p.Fajr, true), Sunrise: angleTime(0.833, p.Sunrise, true), Dhuhr: midDay(p.Dhuhr), Asr: asrTime(c.asr == 2 ? 2 : 1, p.Asr), Maghrib: angleTime(0.833, p.Maghrib, false), Isha: angleTime(M.isha || 17, p.Isha, false) };
    }
    if (M.ishaMin > 0) t.Isha = t.Maghrib + M.ishaMin / 60;
    const out = {};
    for (const k of ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha']) {
      let mins = Math.round((t[k] + tz - lng / 15) * 60) + (M.adj[k] || 0); mins = ((mins % 1440) + 1440) % 1440;
      out[k] = String(Math.floor(mins / 60)).padStart(2, '0') + ':' + String(mins % 60).padStart(2, '0');
    }
    return out;
  }
  function qibla(lat, lng) { const p1 = rad(lat), p2 = rad(21.4225), dl = rad(39.8262 - lng); return Math.round((deg(Math.atan2(Math.sin(dl), Math.cos(p1) * Math.tan(p2) - Math.sin(p1) * Math.cos(dl))) + 360) % 360); }
  const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  function build() {
    const days = [], now = new Date();
    for (let i = -1; i < 61; i++) { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, 12); days.push(Object.assign({ date: ymd(d) }, times(d, cfg))); }
    return { city: cfg.city, lat: +cfg.lat, lng: +cfg.lng, wudu: +cfg.wudu || 0, method: (METHODS[cfg.method] || METHODS.MWL).label, asr: cfg.asr == 2 ? 'Hanafi' : 'Maliki / Chafi3i',
      qibla: qibla(+cfg.lat, +cfg.lng), hijriAdjust: +cfg.hijri || 0, made: new Date().toISOString(), days };
  }
  window.SALAT = build();
  window.PRAYED = LS.get('salat_f_prayed.json', {}) || {};
  window.pwaBuild = () => (window.SALAT = build());

  /* ---------- the app's "files" live on the phone ---------- */
  window.pwaApi = async (name, body) => {
    if (body === undefined) return LS.get('salat_f_' + name, null);
    LS.set('salat_f_' + name, body); return { ok: true };
  };
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}

  /* ---------- place: GPS / search ---------- */
  function gps() {
    return new Promise((res, rej) => {
      if (!navigator.geolocation) return rej(new Error('nogps'));
      navigator.geolocation.getCurrentPosition(p => res(p.coords), e => rej(e), { enableHighAccuracy: true, timeout: 20000, maximumAge: 5 * 60e3 });
    });
  }
  async function placeName(lat, lng) {
    try {
      const r = await (await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat.toFixed(3)}&longitude=${lng.toFixed(3)}&localityLanguage=fr`)).json();
      return { n: r.city || r.locality || r.principalSubdivision || 'Blasti', cc: r.countryCode || '' };
    } catch (e) { return { n: lat.toFixed(2) + ', ' + lng.toFixed(2), cc: '' }; }
  }
  function applyPlace(p, keepMethod) {
    const from = cfg.city;
    cfg = Object.assign(cfg, { city: p.n, lat: +p.lat, lng: +p.lng, cc: p.cc || cfg.cc, set: true });
    if (!keepMethod && p.cc) cfg.method = methodFor(p.cc);
    LS.set('salat_cfg', cfg); window.pwaBuild();
    LS.set('salat_f_location.json', { at: new Date().toISOString().slice(0, 19).replace('T', ' '), ok: true, status: 'applied', city: cfg.city, from, name: cfg.city, lat: cfg.lat, lng: cfg.lng, acc: 0, dist: 0, auto: true, precise: true, tzWarn: false });
    if (window.pwaRefresh) window.pwaRefresh();
    pushSync();
  }
  window.pwaLocate = async () => {
    try {
      const c = await gps(), n = await placeName(c.latitude, c.longitude);
      applyPlace({ n: n.n, lat: +c.latitude.toFixed(4), lng: +c.longitude.toFixed(4), cc: n.cc });
    } catch (e) {
      LS.set('salat_f_location.json', { at: new Date().toISOString().slice(0, 19).replace('T', ' '), ok: false, status: 'none', err: e && e.code === 1 ? '3ti l-app l-idn dyal l-localisation (Réglages › Safari/Chrome › Localisation).' : 'Ma t9derch nl9a l-blasa. Kteb smiyat l-mdina f ⚙.' });
    }
  };
  window.pwaUseLoc = async () => {};

  /* ---------- settings sheet ---------- */
  const css = `
  .pset { position: fixed; inset: 0; z-index: 60; background: rgba(3,8,10,.72); backdrop-filter: blur(6px); display: flex; align-items: flex-end; justify-content: center; animation: fade .25s; }
  .pset .sh { width: 100%; max-width: 560px; max-height: 92vh; overflow: auto; background: linear-gradient(160deg, var(--card1, #12332a), var(--bg, #0a1418) 70%); border: 1px solid var(--line, #1d3236); border-bottom: 0; border-radius: 24px 24px 0 0; padding: 18px 18px calc(22px + env(safe-area-inset-bottom)); }
  .pset h3 { margin: 0 0 4px; font-size: 20px; } .pset .sub { color: var(--muted, #8fa3ad); font-size: 13px; margin-bottom: 14px; }
  .pset label { display: block; font-size: 12px; color: var(--gold, #e9c46a); text-transform: uppercase; letter-spacing: 1px; margin: 14px 0 6px; font-weight: 700; }
  .pset .cur { display: flex; align-items: center; gap: 10px; padding: 12px; border-radius: 14px; background: rgba(0,0,0,.25); border: 1px solid var(--line, #1d3236); }
  .pset .cur b { font-size: 17px; flex: 1; } .pset input, .pset select { width: 100%; background: rgba(0,0,0,.3); border: 1px solid var(--line, #1d3236); color: var(--text, #e8edf2); border-radius: 12px; padding: 11px 12px; font: inherit; font-size: 16px; }
  .pset .row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; } .pset .bigb { width: 100%; padding: 13px; font-size: 16px; margin-top: 8px; }
  .pset .res { display: flex; flex-direction: column; gap: 5px; margin-top: 6px; }
  .pset .res button { text-align: left; background: rgba(255,255,255,.04); border: 1px solid var(--line, #1d3236); color: var(--text, #e8edf2); border-radius: 12px; padding: 10px 12px; font: inherit; }
  .pset .res span { color: var(--muted, #8fa3ad); font-size: 12px; margin-left: 6px; }
  .pset .seg2 { display: flex; gap: 6px; } .pset .seg2 button { flex: 1; padding: 10px; border-radius: 12px; border: 1px solid var(--line, #1d3236); background: rgba(0,0,0,.25); color: var(--muted, #8fa3ad); font: inherit; }
  .pset .seg2 button.on { background: rgba(52,211,153,.2); color: var(--text, #fff); border-color: var(--green, #34d399); }
  .pset .tools { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 8px; } .pset .tools .bt { padding: 10px; }
  .pset .note { font-size: 12px; color: var(--muted, #8fa3ad); margin-top: 6px; line-height: 1.4; }
  .pinst { position: fixed; left: 12px; right: 12px; bottom: calc(12px + env(safe-area-inset-bottom)); z-index: 40; display: flex; gap: 12px; align-items: center; padding: 12px 14px; border-radius: 18px;
    background: linear-gradient(135deg, rgba(18,51,41,.97), rgba(13,27,36,.97)); border: 1px solid rgba(233,196,106,.45); box-shadow: 0 12px 40px rgba(0,0,0,.5); max-width: 560px; margin: 0 auto; }
  .pinst img { width: 44px; height: 44px; border-radius: 11px; } .pinst div { flex: 1; font-size: 13px; line-height: 1.35; } .pinst b { display: block; font-size: 15px; }
  .pinst .x { background: none; border: 0; color: var(--muted, #8fa3ad); font-size: 22px; padding: 4px 6px; }`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]); }
  const TT = s => (window.T ? window.T(s) : s);   // chosen language
  function toast2(m) { if (window.toast) window.toast(m); }
  window.openSettings = function (first) {
    document.querySelectorAll('.pset').forEach(e => e.remove());
    const el = document.createElement('div'); el.className = 'pset';
    const opt = Object.keys(METHODS).map(k => `<option value="${k}" ${k === cfg.method ? 'selected' : ''}>${METHODS[k].label}</option>`).join('');
    el.innerHTML = `<div class="sh">
      <h3>${first ? '🕌 Mrehba f Salat' : '⚙ Paramètres'}</h3><div class="sub">${first ? 'Khtar blastek bach n7sbo l-aw9at dyal s-salat dyalek.' : 'Kolchi kayb9a f tilifoun dyalek.'}</div>
      <label>📍 L-blasa</label><div class="cur"><b id="psCity">${esc(cfg.city)}</b></div>
      <button class="bt bigb" id="psGps">📍 L9a blasti b GPS</button>
      <input id="psQ" placeholder="Wla kteb smiyat l-mdina (Casablanca, Paris…)" autocomplete="off" style="margin-top:8px"><div class="res" id="psRes"></div>
      <label>🧭 Tari9at l-7sab</label><select id="psM">${opt}</select>
      <div class="row"><div><label>3asr</label><div class="seg2" id="psAsr"><button data-v="1" class="${cfg.asr != 2 ? 'on' : ''}">Maliki/Chafi3i</button><button data-v="2" class="${cfg.asr == 2 ? 'on' : ''}">Hanafi</button></div></div>
        <div><label>Hijri</label><select id="psH">${[-2, -1, 0, 1, 2].map(v => `<option value="${v}" ${v == cfg.hijri ? 'selected' : ''}>${v > 0 ? '+' + v : v} nhar</option>`).join('')}</select></div></div>
      <div class="note">F l-Maghrib, l-hijri kaykoun ghaliban <b>-1</b> 3la s-Sa3oudiya (rou2yat l-hilal).</div>
      <label>🔔 Tanbih</label>
      <div class="row"><select id="psW">${[0, 5, 10, 15, 20].map(v => `<option value="${v}" ${v == cfg.wudu ? 'selected' : ''}>${v ? 'Wudu: ' + v + ' d9 9bel' : 'Bla rappel l-wudu'}</option>`).join('')}</select>
        <button class="bt ${alertsOn() ? '' : 'gh'}" id="psN">${alertsOn() ? '🔔 Mch3oul' : '🔕 Ch3el l-adan'}</button></div>
      ${window.PWA_NATIVE ? `<div class="note">L-adan kayji f wa9to 7tta w l-app msdouda. ${AD ? '' : `<a href="${APK}" style="color:var(--gold);font-weight:700">📥 7ammel l-app l-jdida (thkem f s-sout)</a> `}Ila ja m3e2ttel: <button class="bt gh" id="psEx" style="padding:4px 10px;font-size:12px">⏰ 3ti l-idn "Alarmes et rappels"</button></div>`
        : (APK_READY && /android/i.test(navigator.userAgent)) ? `<div class="note">Bach yji l-adan kamel 7tta w l-app msdouda: <a href="${APK}" style="color:var(--gold);font-weight:700">📥 7ammel l-app Android</a></div>`
        : canPush() ? `<div class="note" id="psPush">${esc(pushNote())}</div>`
        : `<div class="note">L-adan kamel kaykhdem mlli tkoun l-app m7loula. Bach yrenn t-tilifoun f kol salat 7tta w l-app msdouda:</div>`}
      ${window.PWA_NATIVE ? '' : `<button class="bt bigb gh" id="psCal">📅 Zid l-aw9at l l-Calendrier (30 yom, b rappel f kol salat)</button><div class="note">${LS.get('salat_cal', '') ? 'Akhir mrra: ' + LS.get('salat_cal', '') + ' · ' : ''}3awed kol chhar (wla ila bddelti l-blasa).</div>`}
      <label>💾 L-ma3loumat dyalek</label>
      <div class="tools"><button class="bt gh" id="psExp">⬇ Sauvegarde</button><button class="bt gh" id="psImp">⬆ Rjje3 sauvegarde</button></div>
      <div class="note">Kolchi (salawat, medalyat, jawahir…) m7fouz ghir f had t-tilifoun. Dir sauvegarde mn wa9t l wa9t.</div>
      <div class="note" style="margin-top:14px">Sout l-adan: Aaqib Azeez — Wikimedia Commons (CC BY-SA 4.0).</div>
      <button class="bt bigb" id="psOk" style="margin-top:12px">✓ Safi</button></div>`;
    document.body.appendChild(el);
    const q = el.querySelector('#psQ'), res = el.querySelector('#psRes'); let qt = null;
    el.querySelector('#psGps').onclick = async () => {
      const b = el.querySelector('#psGps'); b.textContent = '⏳ Kanl9a blastek…';
      await window.pwaLocate(); const l = LS.get('salat_f_location.json', {});
      if (l.ok) { el.querySelector('#psCity').textContent = cfg.city; el.querySelector('#psM').value = cfg.method; b.textContent = '✓ ' + cfg.city; }
      else { b.textContent = '📍 L9a blasti b GPS'; toast2('⚠️ ' + (l.err || 'Ma l9itch')); }
    };
    q.oninput = () => {
      clearTimeout(qt); const v = q.value.trim(); if (v.length < 2) { res.innerHTML = ''; return; }
      qt = setTimeout(async () => {
        try {
          const d = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(v)}&count=6&language=fr`)).json();
          res.innerHTML = (d.results || []).map((x, i) => `<button data-i="${i}"><b>${esc(x.name)}</b><span>${esc([x.admin1, x.country].filter(Boolean).join(', '))}</span></button>`).join('') || '<div class="note">Ma l9it walo</div>';
          res.querySelectorAll('button').forEach(b => b.onclick = () => { const x = d.results[+b.dataset.i]; applyPlace({ n: x.name, lat: +x.latitude.toFixed(4), lng: +x.longitude.toFixed(4), cc: x.country_code }); el.querySelector('#psCity').textContent = cfg.city; el.querySelector('#psM').value = cfg.method; res.innerHTML = ''; q.value = ''; toast2('📍 ' + cfg.city); });
        } catch (e) { res.innerHTML = '<div class="note">⚠️ Khass l-internet bach t9elleb</div>'; }
      }, 350);
    };
    el.querySelector('#psAsr').onclick = e => { const b = e.target.closest('button'); if (!b) return; el.querySelectorAll('#psAsr button').forEach(x => x.classList.toggle('on', x === b)); };
    el.querySelector('#psN').onclick = async () => {
      const b = el.querySelector('#psN');
      if (alertsOn()) { cfg.notify = false; b.textContent = '🔕 Ch3el l-adan'; b.classList.add('gh'); LS.set('salat_cfg', cfg); if (NATIVE) nativeSchedule(); else await pushOff(); showPushNote(); return; }
      if (NATIVE) { cfg.notify = true; LS.set('salat_cfg', cfg); b.textContent = '🔔 Mch3oul'; b.classList.remove('gh'); nativeSchedule(); return; }
      if (!('Notification' in window)) { toast2('3la iPhone: zid l-app l l-écran d\'accueil 9bel'); cfg.notify = true; b.textContent = '🔔 Mch3oul'; b.classList.remove('gh'); return; }
      const p = await Notification.requestPermission();
      if (p === 'granted') { cfg.notify = true; LS.set('salat_cfg', cfg); b.textContent = '🔔 Mch3oul'; b.classList.remove('gh'); await alertsHello(); showPushNote(); } else toast2('Ma 3titich l-idn l n-notifications');
    };
    const ex = el.querySelector('#psEx'); if (ex) ex.onclick = () => window.pwaExactAlarm();
    const ca = el.querySelector('#psCal'); if (ca) ca.onclick = () => window.pwaCalendar();
    el.querySelector('#psExp').onclick = () => {
      const all = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('salat_')) all[k] = localStorage.getItem(k); }
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'salat', v: 1, at: new Date().toISOString(), data: all })], { type: 'application/json' }));
      a.download = 'Salat-sauvegarde-' + ymd(new Date()) + '.json'; a.click(); toast2('✓ Sauvegarde t7ddrat');
    };
    el.querySelector('#psImp').onclick = () => {
      const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json';
      i.onchange = async () => { try { const j = JSON.parse(await i.files[0].text()); if (j.app !== 'salat') throw 0; Object.entries(j.data).forEach(([k, v]) => localStorage.setItem(k, v)); toast2('✓ Rje3 kolchi'); setTimeout(() => location.reload(), 600); } catch (e) { toast2('⚠️ Had l-fichier machi sauvegarde dyal Salat'); } };
      i.click();
    };
    const save = () => {
      cfg.method = el.querySelector('#psM').value; cfg.asr = +el.querySelector('#psAsr .on').dataset.v; cfg.hijri = +el.querySelector('#psH').value; cfg.wudu = +el.querySelector('#psW').value; cfg.set = true;
      LS.set('salat_cfg', cfg); window.pwaBuild(); if (window.pwaRefresh) window.pwaRefresh(); if (NATIVE) nativeSchedule(); else pushSync(); el.remove();
    };
    el.querySelector('#psOk').onclick = save;
    el.onclick = e => { if (e.target === el) save(); };
  };

  /* ---------- prayer alerts (while the app is open / in background on Android) ---------- */
  const APK = 'https://github.com/tamraniamine67-jpg/salat/releases/latest/download/Salat.apk';
  const APK_READY = true;   // build.ps1 turns this on once the Android app is published
  const NM = { Fajr: ['Sbe7', 'الفجر'], Dhuhr: ['Dohr', 'الظهر'], Asr: ['3asr', 'العصر'], Maghrib: ['Lmaghrib', 'المغرب'], Isha: ['L3cha', 'العشاء'] };
  async function notify(title, body, tag) {
    try {
      const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
      if (reg) reg.showNotification(title, { body, tag: tag || 'salat', icon: 'icon-192.png', badge: 'icon-192.png', vibrate: [200, 100, 200], renotify: true });
      else new Notification(title, { body, icon: 'icon-192.png' });
    } catch (e) {}
  }
  function beep() {
    try { const a = new (window.AudioContext || window.webkitAudioContext)(), o = a.createOscillator(), g = a.createGain(); o.type = 'sine'; o.frequency.value = 660; g.gain.setValueAtTime(.0001, a.currentTime); g.gain.exponentialRampToValueAtTime(.25, a.currentTime + .05); g.gain.exponentialRampToValueAtTime(.0001, a.currentTime + 1.2); o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime + 1.3); } catch (e) {}
  }
  /* ---------- the adhan sound in the app: volume (works on iPhone too), stop, length ---------- */
  const SD = () => Object.assign({ vol: 80, mute: false, dur: 'full', modes: {} }, LS.get('salat_f_sound.json', null) || {});
  const modeOf = k => { const m = (SD().modes || {})[k]; return m === 'notif' || m === 'off' ? m : 'adhan'; };
  const curve = s => (s.mute ? 0 : Math.pow(Math.max(0, Math.min(100, +s.vol)) / 100, 2));   // 50 sounds like half
  let AC = null, gainN = null, adBuf = null, adSrc = null, adTimer = 0;
  function audio() {
    if (!AC) { AC = new (window.AudioContext || window.webkitAudioContext)(); gainN = AC.createGain(); gainN.connect(AC.destination); }
    return AC;
  }
  const session = t => { try { if (navigator.audioSession) navigator.audioSession.type = t; } catch (e) {} };
  // phones only allow sound after a touch: each touch wakes the sound up, so the adhan can start alone later (music of other apps keeps playing)
  function unlock() { if (NATIVE && AD) return; try { if (!AC) session('ambient'); const c = audio(); if (c.state !== 'running') c.resume().catch(() => {}); } catch (e) {} }
  ['pointerdown', 'touchend', 'keydown'].forEach(e => document.addEventListener(e, unlock, { passive: true }));
  async function loadAdhan() {
    if (adBuf) return adBuf;
    const raw = await (await fetch('adhan.mp3')).arrayBuffer();
    adBuf = await new Promise((ok, no) => { const p = audio().decodeAudioData(raw, ok, no); if (p && p.then) p.then(ok, no); });
    return adBuf;
  }
  function stopWeb() { clearTimeout(adTimer); if (adSrc) { try { adSrc.onended = null; adSrc.stop(); } catch (e) {} adSrc = null; } session('ambient'); hideBar(); adBuf = null; }
  async function playAdhan(label) {
    try {
      stopWeb(); const c = audio(); session('playback');
      const b = await loadAdhan();
      if (c.state !== 'running') await Promise.race([c.resume().catch(() => {}), new Promise(r => setTimeout(r, 600))]);
      if (c.state !== 'running') { showBar(label, () => playAdhan(label)); return false; }   // not touched yet: one tap starts it
      const s = SD(), len = s.dur === 'full' ? b.duration : Math.min(+s.dur || b.duration, b.duration), fade = c.createGain(), t = c.currentTime;
      gainN.gain.setValueAtTime(curve(s), t);
      fade.gain.setValueAtTime(0.1, t); fade.gain.linearRampToValueAtTime(1, t + 2);
      if (len < b.duration) { fade.gain.setValueAtTime(1, t + len - 3); fade.gain.linearRampToValueAtTime(0.001, t + len); }
      adSrc = c.createBufferSource(); adSrc.buffer = b; adSrc.connect(fade); fade.connect(gainN); adSrc.start();
      adSrc.onended = stopWeb; adTimer = setTimeout(stopWeb, len * 1000 + 200);
      showBar(label); return true;
    } catch (e) { hideBar(); beep(); return false; }
  }
  function hideBar() { document.querySelectorAll('.adbar').forEach(e => e.remove()); }
  function showBar(label, tap) {
    hideBar(); const el = document.createElement('div'); el.className = 'adbar';
    el.innerHTML = '<b></b><input type="range" min="0" max="100" aria-label="Volume"><button class="bt"></button>';
    el.querySelector('b').textContent = label; el.querySelector('.bt').textContent = tap ? '▶ Sme3' : '⏹ Wqqef';
    const r = el.querySelector('input'); r.value = SD().vol;
    r.oninput = () => { const s = Object.assign(SD(), { vol: +r.value, mute: false }); LS.set('salat_f_sound.json', s); soundLive(s); };
    el.querySelector('.bt').onclick = () => (tap ? tap() : window.pwaSound.stop());
    document.body.appendChild(el);
    if (tap) setTimeout(() => el.remove(), 10 * 6e4);
  }
  function soundLive(s) { if (gainN && AC) gainN.gain.setTargetAtTime(curve(s), AC.currentTime, 0.03); if (AD) AD.setSound(soundArgs(s)).catch(() => {}); }
  const soundArgs = s => ({ vol: Math.round(+s.vol), mute: !!s.mute, dur: s.dur === 'full' ? 0 : +s.dur || 0 });
  window.pwaSound = {
    test: () => (AD ? AD.test({ title: TT('Tajriba dyal s-sout') }).catch(() => {}) : playAdhan(TT('Tajriba dyal s-sout'))),
    stop: () => { stopWeb(); if (AD) AD.stop().catch(() => {}); },
    live: soundLive,
    changed: () => { if (NATIVE) nativeSchedule(); else pushSync(); },
    note: () => NATIVE && AD ? (alertsOn() ? ['L-adan kayji f wa9to 7tta w l-app msdouda, b7al l-mnebbeh: kaytsme3 7tta ila kan t-tilifoun sakt. Wqqfo mn notification.'] : ['⚠️ L-adan mtfi: ch3lou f ⚙ (🔔).', 1])
      : NATIVE ? ['⚠️ Bach tthkem f sout l-adan: 7ammel l-app mn jdid f ⚙ (📥).', 1]
      : !alertsOn() ? ['⚠️ L-adan mtfi: ch3lou f ⚙ (🔔).', 1]
      : ['L-adan kamel kaytsme3 mlli tkoun l-app m7loula. Mlli tkoun msdouda katjik notification b sout dyal t-tilifoun.']
  };
  function checkAlerts() {
    if (!cfg.notify || NATIVE) return;
    const now = new Date(), d = (window.SALAT.days || []).find(x => x.date === ymd(now)); if (!d) return;
    const fired = LS.get('salat_fired', {}), S = SD();
    for (const k of Object.keys(NM)) {
      const mode = modeOf(k); if (mode === 'off') continue;
      const t = new Date(d.date + 'T' + d[k] + ':00'), jum = k === 'Dhuhr' && now.getDay() === 5, nm = jum ? ['Jumu3a', 'الجمعة'] : NM[k];
      const ev = [{ id: d.date + k, at: t, ti: `🕌 Daba l-adan dyal ${nm[0]} · ${d[k]}`, bo: `${nm[1]} — 9oum tsalli. T9abbal Allah` }];
      if (cfg.wudu) ev.push({ id: d.date + k + 'w', at: new Date(t - cfg.wudu * 6e4), ti: `💧 B9aw ${cfg.wudu} d9aye9 l ${nm[0]}`, bo: 'Sir twdda daba.' });
      for (const e of ev) { const late = now - e.at; if (late >= 0 && late < 3 * 6e4 && !fired[e.id]) { fired[e.id] = 1; if (!pushOk()) notify(TT(e.ti), TT(e.bo), e.id); toast2(e.ti); if (!S.mute) { if (e.id.endsWith('w') || mode === 'notif') beep(); else playAdhan('🕌 ' + TT(nm[0]) + ' · ' + nm[1]); } if (navigator.vibrate) navigator.vibrate([200, 100, 200]); } }
    }
    const keep = {}; Object.keys(fired).filter(k => k >= ymd(new Date(now - 864e5))).forEach(k => keep[k] = 1); LS.set('salat_fired', keep);
  }
  setInterval(checkAlerts, 2000); setTimeout(checkAlerts, 3000);

  /* ---------- reminders when the app is closed (iPhone 16.4+ on the Home Screen, Android, PC) ----------
     the phone computes 60 days of moments and gives them to the server; the server only rings */
  const PUSH = { url: 'https://salat-push.salat-aila.workers.dev', key: 'BKDKamiTF3lz6RcIUeOe9dZndncu7vCC6VJ_K5lkvL5K2m-0yRI-ZCgrFRV7wEczpSDUKjovs0h-Qfm79SXziBk' };
  function canPush() { return !NATIVE && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; }
  function alertsOn() { return !!cfg.notify && (NATIVE || !('Notification' in window) || Notification.permission === 'granted'); }
  function pushOk() { const p = LS.get('salat_push', null); return canPush() && alertsOn() && !!(p && p.ok && p.till > Date.now()); }
  function pushNote() {
    if (!alertsOn()) return 'Ch3el l-adan: kayjik rappel f kol salat 7tta w l-app msdouda.';
    return pushOk() ? '✓ R-rappel kayji f kol salat 7tta w l-app msdouda. L-adan kamel kaysme3 mlli tkoun l-app m7loula. Serveur kay3ref ghir wa9t r-rappel.' : '⚠️ Mazal ma tsejjlouch r-rappels (khass l-internet). L-app ghadi t3awed bo7dha.';
  }
  function showPushNote() { const n = document.getElementById('psPush'); if (n) n.textContent = pushNote(); }
  function pushPlan() {
    const now = Date.now(), keys = Object.keys(NM), texts = [], events = [], idx = {};
    const txt = (t, b) => { const k = t + '|' + b; if (!(k in idx)) { idx[k] = texts.length; texts.push([t, b]); } return idx[k]; };
    build().days.forEach(d => keys.forEach(k => {
      if (modeOf(k) === 'off') return;
      const t = +new Date(d.date + 'T' + d[k] + ':00'), nm = k === 'Dhuhr' && new Date(t).getDay() === 5 ? ['Jumu3a', 'الجمعة'] : NM[k];
      if (t > now) events.push([Math.round(t / 6e4), txt(TT(`🕌 Daba l-adan dyal ${nm[0]}`), TT(`${nm[1]} — 9oum tsalli. T9abbal Allah`))]);
      const w = t - (cfg.wudu || 0) * 6e4;
      if (cfg.wudu && w > now) events.push([Math.round(w / 6e4), txt(TT(`💧 B9aw ${cfg.wudu} d9aye9 l ${nm[0]}`), TT('Sir twdda daba.'))]);
    }));
    return { texts, events };
  }
  const post = (path, o) => fetch(PUSH.url + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o), signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined });
  let pushing = null;
  function pushSync(hello) {
    if (!canPush() || !alertsOn()) return Promise.resolve(false);
    // one at a time; a later call always sends the newest plan
    return (pushing = (pushing || Promise.resolve()).then(() => pushSend(hello)).catch(() => false));
  }
  async function pushSend(hello) {
    if (!alertsOn()) return false;
    const plan = pushPlan(), last = LS.get('salat_push', null);
    const reg = await navigator.serviceWorker.ready; let sub = await reg.pushManager.getSubscription();
    const key = Uint8Array.from(atob(PUSH.key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    const sig = [sub.endpoint, cfg.lat, cfg.lng, cfg.method, cfg.asr, cfg.wudu, JSON.stringify(SD().modes || {}), new Date().getTimezoneOffset(), plan.texts.map(x => x[0]).sort().join()].join('|');
    if (!hello && last && last.ok && last.sig === sig && Date.now() - last.at < 12 * 36e5) return true;   // nothing new
    const j = sub.toJSON();
    const r = await post('/on', { endpoint: j.endpoint, keys: { p256dh: j.keys.p256dh, auth: j.keys.auth }, texts: plan.texts, events: plan.events, hello: hello ? [TT('🕌 Salat'), TT('Mzyan! Ghadi nfakkrek b s-salat.')] : undefined });
    if (!r.ok) { if (last) LS.set('salat_push', Object.assign(last, { sig: '' })); return false; }
    const o = await r.json().catch(() => ({}));
    LS.set('salat_push', { ok: true, sig, at: Date.now(), till: plan.events.length ? plan.events[plan.events.length - 1][0] * 6e4 : 0 });
    showPushNote();
    return hello ? (o.sent >= 200 && o.sent < 300) : true;
  }
  async function pushOff() {
    LS.set('salat_push', null);
    try { const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription(); if (sub) { await post('/off', { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); } } catch (e) {}
  }
  async function alertsHello() { if (!canPush() || !await pushSync(true)) notify(TT('🕌 Salat'), TT('Mzyan! Ghadi nfakkrek b s-salat.')); }
  window.pwaPushSync = pushSync;
  window.addEventListener('load', () => setTimeout(() => pushSync(), 4000));
  window.addEventListener('online', () => pushSync());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pushSync(); });
  // installed on the phone but not allowed yet: ask once with a clear button (a tap is required by the phone)
  function askAlerts() {
    if (!canPush() || !standalone() || !cfg.set || Notification.permission !== 'default' || LS.get('salat_noask', 0) > Date.now() || document.querySelector('.pset, .pinst')) return;
    const el = document.createElement('div'); el.className = 'pinst';
    el.innerHTML = '<img src="icon-192.png" alt=""><div><b>Ch3el r-rappels dyal s-salat</b>Kayjiw 7tta w l-app msdouda.</div><button class="bt" id="askB">🔔 Ch3el</button><button class="x" aria-label="Sedd">×</button>';
    document.body.appendChild(el);
    el.querySelector('.x').onclick = () => { LS.set('salat_noask', Date.now() + 3 * 864e5); el.remove(); };
    el.querySelector('#askB').onclick = async () => { const p = await Notification.requestPermission(); el.remove(); if (p === 'granted') { cfg.notify = true; LS.set('salat_cfg', cfg); await alertsHello(); } else toast2('Ma 3titich l-idn l n-notifications'); };
  }
  window.addEventListener('load', () => setTimeout(askAlerts, 6000));

  /* ---------- install hints (Android button / iPhone instructions) ---------- */
  let deferred = null;
  const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; showInstall(); });
  function showInstall() {
    if (standalone() || LS.get('salat_noinst', 0) > Date.now()) return;
    document.querySelectorAll('.pinst').forEach(e => e.remove());
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !deferred, andr = APK_READY && /android/i.test(navigator.userAgent);
    if (NATIVE || (!deferred && !ios && !andr)) return;
    const el = document.createElement('div'); el.className = 'pinst';
    el.innerHTML = `<img src="icon-192.png" alt=""><div><b>Zid Salat l t-tilifoun</b>${ios ? 'F Safari: click 3la <b style="display:inline">⎋ Partager</b> l-ta7t, men b3d <b style="display:inline">"Sur l\'écran d\'accueil"</b>.' : (andr ? 'Application Android b l-adan kamel f wa9t kol salat.' : 'Tkhdem bla internet, b7al chi application.')}</div>${ios ? '' : andr ? `<a class="bt" href="${APK}" style="text-decoration:none">📥 7ammel</a>` : '<button class="bt" id="pinB">Installer</button>'}<button class="x" aria-label="Sedd">×</button>`;
    document.body.appendChild(el);
    el.querySelector('.x').onclick = () => { LS.set('salat_noinst', Date.now() + 3 * 864e5); el.remove(); };
    const b = el.querySelector('#pinB'); if (b) b.onclick = async () => { el.remove(); deferred.prompt(); try { await deferred.userChoice; } catch (e) {} deferred = null; };
  }
  window.addEventListener('load', () => setTimeout(showInstall, 2500));

  /* ---------- Android app (Capacitor): real scheduled notifications with the full adhan, even when the app is closed ---------- */
  const NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  window.PWA_NATIVE = NATIVE;
  const AD = NATIVE && window.Capacitor.Plugins && window.Capacitor.Plugins.Adhan;   // own player (APK from 2026-11-29): volume, stop, rings like an alarm
  const LN = NATIVE && window.Capacitor.Plugins && window.Capacitor.Plugins.LocalNotifications;
  async function nativeSetup() {
    if (!LN) return;
    try {
      await LN.createChannel({ id: 'adhan3', name: TT('L-adan'), description: TT('L-adan f wa9t kol salat'), importance: 5, visibility: 1, sound: 'adhan.mp3', vibration: true, lights: true, lightColor: '#34D399' });
      await LN.createChannel({ id: 'wudu', name: TT('Rappel l-wudu'), description: TT('Chi d9aye9 9bel l-adan'), importance: 4, visibility: 1, vibration: true });
      await LN.registerActionTypes({ types: [{ id: 'PRAY', actions: [{ id: 'sallit', title: TT('Sallit ✓') }] }] });
      LN.addListener('localNotificationActionPerformed', a => {
        const x = a && a.notification && a.notification.extra; if (!x || !x.k) return;
        if (a.actionId === 'sallit') {
          const p = LS.get('salat_f_prayed.json', {}) || {}, l = new Set(p[x.day] || []); l.add(x.k);
          p[x.day] = ['Fajr', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'].filter(k => l.has(k)); LS.set('salat_f_prayed.json', p);
          if (window.reloadData) window.reloadData(); toast2('✓ T9abbal Allah');
        }
      });
    } catch (e) {}
  }
  async function nativeSchedule() {
    if (!LN) return;
    try {
      const pend = await LN.getPending(); if (pend.notifications && pend.notifications.length) await LN.cancel({ notifications: pend.notifications.map(n => ({ id: n.id })) });
      if (!cfg.notify) { if (AD) await AD.schedule(Object.assign({ events: '[]' }, soundArgs(SD()))); return; }
      const perm = await LN.requestPermissions(); if (perm.display !== 'granted') { toast2('Khass l-idn dyal n-notifications'); return; }
      const now = new Date(), list = [], evs = [], keys = Object.keys(NM);
      (window.SALAT.days || []).forEach((d, di) => keys.forEach((k, ki) => {
        const mode = modeOf(k); if (mode === 'off') return;
        const t = new Date(d.date + 'T' + d[k] + ':00'), fri = k === 'Dhuhr' && t.getDay() === 5, nm = fri ? ['Jumu3a', 'الجمعة'] : NM[k], base = (di * 10 + ki) * 2 + 1000;
        const title = `🕌 ${TT(nm[0])} · ${d[k]} — ${nm[1]}`, body = TT('Daba l-adan. 9oum tsalli, t9abbal Allah');
        if (AD) { if (t > now) evs.push({ t: +t, k, day: d.date, title, body, mode }); }
        else if (t > now && di < 16) list.push({ id: base, title, body, channelId: 'adhan3', schedule: { at: t, allowWhileIdle: true }, actionTypeId: 'PRAY', extra: { day: d.date, k }, smallIcon: 'ic_stat_salat', iconColor: '#34D399' });
        const w = new Date(t - (cfg.wudu || 0) * 6e4);
        if (cfg.wudu && w > now && di < 16) list.push({ id: base + 1, title: TT(`💧 B9aw ${cfg.wudu} d9aye9 l ${nm[0]}`), body: TT('Sir twdda daba.'), channelId: 'wudu', schedule: { at: w, allowWhileIdle: true }, smallIcon: 'ic_stat_salat', iconColor: '#38BDF8' });
      }));
      if (AD) await AD.schedule(Object.assign({ events: JSON.stringify(evs), lStop: TT('⏹ Wqqef'), lDone: TT('Sallit ✓'), lChan: TT('L-adan'), lNotif: TT('Tanbih') }, soundArgs(SD())));
      if (list.length) await LN.schedule({ notifications: list });
      try { const ex = await LN.checkExactNotificationSetting(); if (ex && ex.exact_alarm && ex.exact_alarm !== 'granted') toast2('⏰ Bach yji l-adan f d-d9i9a: 3ti l-idn "Alarmes et rappels" f ⚙'); } catch (e) {}
    } catch (e) { toast2('⚠️ Ma t9derch nbrmej l-adan'); }
  }
  window.pwaNativeSchedule = nativeSchedule;
  // "Sallit" pressed in the notification while the app was closed
  async function takePending() {
    if (!AD) return;
    try {
      const l = JSON.parse((await AD.takePending()).list || '[]'); if (!l.length) return;
      const p = LS.get('salat_f_prayed.json', {}) || {};
      l.forEach(x => { if (!NM[x.k] || !/^\d{4}-\d\d-\d\d$/.test(x.day)) return; const s = new Set(p[x.day] || []); s.add(x.k); p[x.day] = Object.keys(NM).filter(k => s.has(k)); });
      LS.set('salat_f_prayed.json', p); if (window.reloadData) window.reloadData(); toast2('✓ T9abbal Allah');
    } catch (e) {}
  }
  if (AD) {
    try { AD.addListener('state', s => { if (s && s.playing) showBar(s.title || '🕌'); else hideBar(); }); } catch (e) {}
    AD.status && AD.status().then(s => { if (s.playing) showBar(s.title || '🕌'); }).catch(() => {});
    window.addEventListener('load', () => setTimeout(takePending, 1500));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) takePending(); });
  }
  function widgetPush() {
    const W = NATIVE && window.Capacitor.Plugins && window.Capacitor.Plugins.SalatWidget; if (!W) return;
    const t = ymd(new Date()), days = (window.SALAT.days || []).filter(d => d.date >= t).slice(0, 3);
    let streak = ''; try { const s = typeof window.currentStreak === 'function' ? window.currentStreak() : 0; streak = s ? '🔥 ' + s + ' ' + TT('yom') : ''; } catch (e) {}
    W.update({ data: JSON.stringify({ city: cfg.city, streak: TT(streak), days, names: Object.keys(NM).map(k => TT(NM[k][0])), friday: TT('Jumu3a'), today: TT('lyoum'), tomorrow: TT('ghedda'), left: TT('BA9I') }) }).catch(() => {});
  }
  window.pwaWidget = widgetPush;

  /* ---------- iPhone (and any phone): the next 30 days of prayers in the Calendar, each with an alarm that rings even when the app is closed ---------- */
  window.pwaCalendar = function () {
    const now = new Date(), z = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''), esc2 = s => String(s).replace(/[\\,;]/g, m => '\\' + m);
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Salat//Awqat//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:' + esc2('Salat — ' + cfg.city)];
    (window.SALAT.days || []).filter(d => d.date >= ymd(now)).slice(0, 30).forEach(d => Object.keys(NM).forEach(k => {
      const t = new Date(d.date + 'T' + d[k] + ':00'); if (t < now) return;
      const fri = k === 'Dhuhr' && t.getDay() === 5, nm = fri ? ['Jumu3a', 'الجمعة'] : NM[k];
      L.push('BEGIN:VEVENT', `UID:salat-${d.date}-${k}@salat.family`, 'DTSTAMP:' + z(now), 'DTSTART:' + z(t), 'DTEND:' + z(new Date(+t + 10 * 6e4)),
        'SUMMARY:' + esc2(`🕌 ${TT(nm[0])} · ${nm[1]}`), 'DESCRIPTION:' + esc2(TT(`Wa9t ${nm[0]} f ${cfg.city}. 9oum tsalli, t9abbal Allah.`)), 'TRANSP:TRANSPARENT',
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc2(TT(`🕌 Daba l-adan dyal ${nm[0]}`)), 'TRIGGER:PT0S', 'END:VALARM');
      if (cfg.wudu) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc2(TT(`💧 B9aw ${cfg.wudu} d9aye9 l ${nm[0]}`)), `TRIGGER:-PT${cfg.wudu}M`, 'END:VALARM');
      L.push('END:VEVENT');
    }));
    L.push('END:VCALENDAR');
    const file = new File([L.join('\r\n') + '\r\n'], 'Salat-aw9at.ics', { type: 'text/calendar' }), url = URL.createObjectURL(file);
    LS.set('salat_cal', ymd(now));
    if (/iphone|ipad|ipod/i.test(navigator.userAgent)) { location.href = url; return; }   // Safari opens it in "Ajouter au calendrier"
    const a = document.createElement('a'); a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
    toast2('📅 7ell l-fichier bach yzid l-aw9at l l-calendrier');
  };
  if (NATIVE) {
    if (LS.get('salat_cfg', null) === null) cfg.notify = true;   // the app is installed for the adhan: on by default
    nativeSetup().then(nativeSchedule).then(widgetPush); setInterval(widgetPush, 10 * 6e4);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { window.pwaBuild(); nativeSchedule(); setTimeout(widgetPush, 1500); } else widgetPush(); });
  }
  window.pwaExactAlarm = async () => { try { await LN.changeExactNotificationSetting(); } catch (e) {} };

  /* ---------- offline + updates ---------- */
  // every phone updates itself from the link: checks when the app opens / comes back, and every 15 min; then reloads quietly
  if ('serviceWorker' in navigator) {
    const hadCtrl = !!navigator.serviceWorker.controller;
    let reloading = false;
    const doReload = () => { if (reloading) return; reloading = true; try { sessionStorage.setItem('salat_updated', '1'); } catch (e) {} location.reload(); };
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadCtrl) return;   // first install, not an update
      if (document.querySelector('.pset, .celebrate')) { window._needReload = true; return; }   // never in the middle of something
      doReload();
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden && window._needReload) doReload(); });
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').then(reg => {
        const check = () => reg.update().catch(() => {});
        setInterval(check, 15 * 60e3);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
      }).catch(() => {});
      try { if (sessionStorage.getItem('salat_updated')) { sessionStorage.removeItem('salat_updated'); setTimeout(() => toast2('✨ L-app tjeddat'), 1200); } } catch (e) {}
    });
  }

  // first time: ask for the place
  window.addEventListener('load', () => { if (!cfg.set) setTimeout(() => window.openSettings(true), 600); });
})();
