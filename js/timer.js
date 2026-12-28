/* Lectern: one timer for the whole app.
   It keeps running when you change pages, fills the projector if you want, and live phones show it too. */
(function () {
  'use strict';
  if (window.LecternPhone) return;
  const KEY = 'lectern-timer', PREF = 'lectern-timer-set', now = () => Date.now();
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const put = (v) => { try { if (v) localStorage.setItem(KEY, JSON.stringify(v)); else localStorage.removeItem(KEY); } catch (e) { mem = v; } paint(); };
  let mem = null;
  const pref = () => Object.assign({ phones: true, sound: true, last: 300 }, read(PREF) || {});
  const setPref = (x) => { try { localStorage.setItem(PREF, JSON.stringify(Object.assign(pref(), x))); } catch (e) { /* storage blocked */ } };
  function get() {
    const t = read(KEY) || mem; if (!t) return null;
    if (t.mode === 'down' && !t.paused && now() - t.end > 600000 || t.mode === 'up' && !t.paused && now() - t.start > 43200000) { put(null); mem = null; return null; }   // forgotten since an earlier lesson
    return t;
  }
  const left = (t) => (t.mode === 'down' ? Math.max(0, t.paused ? t.left : (t.end - now()) / 1000) : t.paused ? t.elapsed : (now() - t.start) / 1000);
  const text = (s, down) => { s = Math.max(0, down ? Math.ceil(s) : Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0'); return h ? h + ':' + String(m).padStart(2, '0') + ':' + x : m + ':' + x; };
  const T = window.LecternTimer = {
    get, text,
    /** What other screens need to know. */
    view() { const t = get(); return t ? { mode: t.mode, left: left(t), total: t.total || 0, paused: !!t.paused, label: t.label || '', phones: t.phones !== false } : null; },
    /** Changes only when you do something, not every second. */
    stamp() { const t = get(); return t ? [t.mode, t.end, t.start, t.paused, t.left, t.label, t.phones].join('|') : ''; },
    start(sec, label) { const p = pref(); if (sec > 0) { setPref({ last: sec }); put({ mode: 'down', end: now() + sec * 1000, total: sec, label: label || '', phones: p.phones }); } else put({ mode: 'up', start: now(), label: label || '', phones: p.phones }); },
    pause() { const t = get(); if (!t) return; const v = left(t); if (t.paused) { t.paused = false; if (t.mode === 'down') t.end = now() + v * 1000; else t.start = now() - v * 1000; } else { t.paused = true; if (t.mode === 'down') t.left = v; else t.elapsed = v; } put(t); },
    add(sec) { const t = get(); if (!t || t.mode !== 'down') return; const v = Math.max(0, left(t) + sec); t.total = Math.max(t.total, v); if (t.paused) t.left = v; else t.end = now() + v * 1000; if (v > 0) t.rang = false; put(t); },
    again() { const t = get(); if (t && t.mode === 'down') put(Object.assign(t, { end: now() + t.total * 1000, left: 0, paused: false, rang: false })); },
    clear() { mem = null; put(null); closeBig(); },
    open: dialog, big: openBig,
  };
  function ring() {
    if (!pref().sound) return;
    try { const C = new (window.AudioContext || window.webkitAudioContext)(); [0, 0.35, 0.7].forEach((d) => { const o = C.createOscillator(), g = C.createGain(); o.frequency.value = 784; g.gain.setValueAtTime(0.0001, C.currentTime + d); g.gain.exponentialRampToValueAtTime(0.25, C.currentTime + d + 0.02); g.gain.exponentialRampToValueAtTime(0.001, C.currentTime + d + 0.28); o.connect(g); g.connect(C.destination); o.start(C.currentTime + d); o.stop(C.currentTime + d + 0.3); }); setTimeout(() => C.close(), 1500); } catch (e) { /* no sound here */ }
  }

  // ---------- what you see ----------
  const CLOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="7"/><path d="M12 13V9M10 3h4"/></svg>';
  const embed = () => document.body.classList.contains('embed') || document.body.classList.contains('playing') || document.body.classList.contains('presenting');
  const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let pill, big, dlg, lastRangEnd = 0;
  const el = (tag, cls, html) => { const e = document.createElement(tag); e.className = cls; e.innerHTML = html || ''; document.body.appendChild(e); return e; };
  const state = (t, v) => (t.mode === 'down' && v <= 0 ? ' done' : t.mode === 'down' && v <= 10 ? ' low' : '') + (t.paused ? ' paused' : '');
  function paint() {
    if (!document.body) return;
    const t = get(), v = t ? left(t) : 0, down = t && t.mode === 'down';
    if (t && down && !t.paused && v <= 0 && !t.rang && lastRangEnd !== t.end) {
      lastRangEnd = t.end;
      const fresh = read(KEY);
      if (!fresh || !fresh.rang) { t.rang = true; try { localStorage.setItem(KEY, JSON.stringify(t)); } catch (e) { /* ignore */ } ring(); }
    }
    if (t && !embed()) {
      if (!pill) { pill = el('button', 'lt-pill'); pill.type = 'button'; pill.onclick = openBig; }
      pill.hidden = !!big; pill.className = 'lt-pill' + state(t, v); pill.innerHTML = CLOCK + '<b>' + (down && v <= 0 ? 'Time is up' : text(v, down)) + '</b>'; pill.setAttribute('aria-label', 'Timer. Open on the full screen');
    } else if (pill) pill.hidden = true;
    if (big) {
      if (!t) return closeBig();
      big.className = 'lt-big' + state(t, v); big.querySelector('.lt-num').textContent = down && v <= 0 ? 'Time is up' : text(v, down);
      big.querySelector('.lt-bar i').style.width = down ? Math.min(100, v / (t.total || 1) * 100) + '%' : '0';
      big.querySelector('.lt-label').textContent = t.label || ''; big.querySelector('[data-t=pause]').textContent = t.paused ? 'Continue' : 'Pause';
      big.querySelectorAll('[data-t=add],[data-t=again]').forEach((b) => { b.hidden = !down; }); big.querySelector('[data-t=pause]').hidden = down && v <= 0;
    }
    if (dlg && dlg.open) { const n = dlg.querySelector('.lt-now'); if (n) n.textContent = t ? text(v, down) : ''; }
  }
  const CONTROLS = '<button type="button" class="btn" data-t="add" data-s="-60">−1 min</button><button type="button" class="btn" data-t="add" data-s="-10">−10 s</button><button type="button" class="btn pri primary" data-t="pause">Pause</button><button type="button" class="btn" data-t="add" data-s="10">+10 s</button><button type="button" class="btn" data-t="add" data-s="60">+1 min</button>';
  function openBig() {
    if (!get()) return dialog(); if (dlg && dlg.open) dlg.close(); if (big) return;
    big = el('section', 'lt-big', '<div class="lt-top"><button type="button" class="btn" data-t="edit">Change…</button><button type="button" class="btn" data-t="shut">Small</button><button type="button" class="btn" data-t="clear">Stop timer</button></div><div class="lt-mid"><p class="lt-label" dir="auto"></p><output class="lt-num"></output><div class="lt-bar"><i></i></div></div><div class="lt-foot">' + CONTROLS + '<button type="button" class="btn" data-t="again">Start again</button></div>');
    big.setAttribute('aria-label', 'Timer on the full screen'); big.onclick = act; paint(); big.querySelector('[data-t=pause]').focus();
  }
  function closeBig() { if (big) { big.remove(); big = null; paint(); } }
  function dialog() {
    const t = get(), p = pref(), s = t && t.mode === 'down' ? Math.ceil(t.paused ? t.left : t.total) : p.last;
    if (!dlg) { dlg = el('dialog', 'lt-dlg'); dlg.onclick = act; dlg.addEventListener('keydown', (e) => e.stopPropagation()); dlg.addEventListener('submit', (e) => { e.preventDefault(); e.stopPropagation(); go(); }); dlg.addEventListener('change', (e) => { e.stopPropagation(); if (e.target.name === 'phones' || e.target.name === 'sound') { setPref({ [e.target.name]: e.target.checked }); const c = get(); if (c && e.target.name === 'phones') { c.phones = e.target.checked; put(c); } } }); }
    dlg.innerHTML = '<form><div class="lt-head"><h2>Timer</h2><button type="button" class="btn" data-t="close">Close</button></div>' +
      (t ? '<div class="lt-run"><output class="lt-now"></output><div class="lt-row">' + CONTROLS + '</div><div class="lt-row"><button type="button" class="btn" data-t="big">Show on the full screen</button><button type="button" class="btn" data-t="clear">Stop timer</button></div></div>' : '') +
      '<p class="lt-h">' + (t ? 'Start a new one' : 'Choose a time') + '</p><div class="lt-row">' + [30, 60, 120, 180, 300, 600, 900, 1200, 1800].map((n) => '<button type="button" class="btn" data-t="quick" data-s="' + n + '">' + (n < 60 ? n + ' s' : n / 60 + ' min') + '</button>').join('') + '</div>' +
      '<div class="lt-row lt-own"><label>Minutes<input type="number" name="m" min="0" max="300" inputmode="numeric" value="' + Math.floor(s / 60) + '"></label><label>Seconds<input type="number" name="s" min="0" max="59" inputmode="numeric" value="' + Math.round(s % 60) + '"></label><button class="btn pri primary">Start</button><button type="button" class="btn" data-t="up">Stopwatch</button></div>' +
      '<label class="lt-lab">Text above the timer (optional)<input type="text" name="label" dir="auto" maxlength="60" placeholder="For example: Discuss in your groups" value="' + esc(t ? t.label : '') + '"></label>' +
      '<label class="chk"><input type="checkbox" name="phones"' + (p.phones ? ' checked' : '') + '> Show it on the phones of students who joined the live class</label><label class="chk"><input type="checkbox" name="sound"' + (p.sound ? ' checked' : '') + '> Sound when the time is up</label></form>';
    if (!dlg.open) dlg.showModal(); paint();
  }
  const label = () => (dlg && dlg.querySelector('[name=label]') ? dlg.querySelector('[name=label]').value.trim() : '');
  function go() { const f = dlg.querySelector('form'), s = Math.min(18000, (Math.max(0, +f.elements.m.value || 0)) * 60 + Math.max(0, +f.elements.s.value || 0)); if (!s) { f.elements.m.focus(); return; } T.start(s, label()); dlg.close(); shown(); }
  // on a normal page the timer opens large; over slides and activities it stays small, so it covers nothing
  function shown() { if (!embed()) openBig(); }
  function act(e) {
    const b = e.target.closest('[data-t]'); if (!b) return; e.stopPropagation(); const k = b.dataset.t, s = +b.dataset.s;
    if (k === 'add') T.add(s); if (k === 'pause') T.pause(); if (k === 'again') T.again(); if (k === 'clear') { T.clear(); if (dlg && dlg.open) dlg.close(); }
    if (k === 'shut') closeBig(); if (k === 'edit') { closeBig(); dialog(); } if (k === 'big') openBig(); if (k === 'close') dlg.close();
    if (k === 'quick') { T.start(s, label()); dlg.close(); shown(); } if (k === 'up') { T.start(0, label()); dlg.close(); shown(); }
    if (k === 'pause' && dlg && dlg.open) dlg.querySelector('[data-t=pause]').textContent = (get() || {}).paused ? 'Continue' : 'Pause';
  }
  document.addEventListener('keydown', (e) => { if (!big) return; if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeBig(); } if (e.key === ' ' && !e.target.closest('button,input')) { e.preventDefault(); e.stopImmediatePropagation(); T.pause(); } }, true);
  document.addEventListener('click', (e) => { if (e.target.closest('[data-timer-open]')) { if (get()) openBig(); else dialog(); } });
  window.addEventListener('storage', (e) => { if (e.key === KEY) paint(); });
  setInterval(paint, 250);
  if (document.readyState !== 'loading') paint(); else document.addEventListener('DOMContentLoaded', paint);
})();
