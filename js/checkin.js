/* Lectern: phone check-in. The teacher switches it on; students confirm on their phones; the marks go into Attendance. */
(function () {
  'use strict';
  const KEY = 'lectern-checkin', slot = () => C.slot || 15000, $ = (s, r) => (r || document).querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  let C = null, box = null, H = null, timer = 0, tick = 0, big = true, busy = false, note = '', drawn = '', halting = false;
  const stopping = () => halting;
  try { C = JSON.parse(localStorage.getItem(KEY)); } catch (e) { C = null; }
  const keep = () => { try { if (C) localStorage.setItem(KEY, JSON.stringify(C)); else localStorage.removeItem(KEY); } catch (e) { /* storage blocked */ } };
  const now = () => Date.now() + (C.skew || 0), open = () => !!C && !C.ended && now() < C.until;
  /** The same sum as checkinCode_ in engine/Class.js. */
  function code() { let h = 2166136261; const s = C.seed + ':' + Math.floor(now() / slot()); for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; return String((h >>> 0) % 10000).padStart(4, '0'); }
  const page = () => (location.protocol.startsWith('http') ? new URL('student.html', location.href.split('#')[0]).href : '');
  function qr(text) {
    if (!text || !window.qrcode) return '';
    const q = window.qrcode(0, 'M'); q.addData(text); q.make(); const n = q.getModuleCount(); let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += 'M' + (x + 3) + ' ' + (y + 3) + 'h1v1h-1z';
    return '<svg viewBox="0 0 ' + (n + 6) + ' ' + (n + 6) + '" shape-rendering="crispEdges" role="img" aria-label="QR code for the student page"><rect width="100%" height="100%" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
  }
  const names = (id) => { const s = H.students(C.course).find((x) => x.id.toUpperCase() === id.toUpperCase()); return s ? s.name : id; };
  const expected = () => H.students(C.course).filter((s) => C.group === '*' || s.group === C.group);
  const shared = () => { const by = {}; (C.list || []).forEach((x) => { if (x.device) (by[x.device] = by[x.device] || []).push(x.sid); }); return Object.values(by).filter((l) => l.length > 1); };

  function show() {
    if (!box) {
      box = document.createElement('section'); box.className = 'ci'; box.setAttribute('aria-label', 'Phone check-in'); document.body.append(box);
      box.addEventListener('click', (e) => { const b = e.target.closest('[data-ci]'); if (b) DO[b.dataset.ci](b); });
    }
    if (C && C.wait === undefined) C.wait = false;
    box.hidden = !big; document.body.classList.toggle('ci-open', big); draw();
  }
  function draw() {
    if (!box || !big || !C) return;
    const all = expected(), got = new Set((C.list || []).map((x) => x.sid.toUpperCase())), missing = all.filter((s) => !got.has(s.id.toUpperCase())), on = open(), left = Math.max(0, Math.ceil((C.until - now()) / 1000)), sh = shared(), last = (C.list || []).slice(-6).reverse();
    const c = on && C.code ? code() : '', url = page();
    // the buttons are rebuilt only when something changes, so a press is never lost; the clock and the bar move on their own
    const h = '<div class="ci-top"><b dir="auto">' + esc(C.name) + '</b><span>' + (on ? 'Closes in <b class="ci-left"></b>' : 'Check-in is closed') + '</span><button class="btn icon" data-ci="hide" aria-label="Close this screen">×</button></div>' +
      (on ? '<div class="ci-mid">' + (url ? '<div class="ci-qr">' + qr(url + (c ? '#in=' + c : '')) + '<p>Scan with your camera</p></div>' : '') +
        '<div class="ci-code"><p>' + (C.code ? 'Open Lectern on your phone and type this code' : 'Open Lectern on your phone and press <b>I am here</b>') + '</p>' + (c ? '<div class="ci-n" aria-live="off">' + c.split('').map((x) => '<span>' + x + '</span>').join('') + '</div><div class="ci-bar"><i></i></div>' : '') +
        (url ? '<p class="ci-url">' + esc(url.replace(/^https?:\/\//, '')) + '</p>' : '<p class="ci-url">Practice: phones can join after Lectern is online.</p>') + '</div></div>' : '') +
      '<div class="ci-count"><strong>' + got.size + '</strong> of ' + all.length + ' checked in</div>' + (on ? '<p class="ci-last" dir="auto">' + last.map((x) => esc(names(x.sid))).join(' · ') + '</p>' : '') +
      (note ? '<p class="ci-note">' + esc(note) + '</p>' : '') +
      (!on && !C.wait ? (sh.length ? '<p class="ci-note">Same phone used for: ' + sh.map((l) => l.map((x) => esc(names(x))).join(' and ')).join('; ') + '. Please check.</p>' : '') +
        (missing.length ? '<div class="ci-miss"><b>' + plural(missing.length, 'student') + ' did not check in</b><p dir="auto">' + missing.map((s) => esc(s.name)).join(' · ') + '</p></div>' : '') : '') +
      '<div class="ci-foot">' + (C.wait ? '<p>Collecting the last answers…</p>' : on ? '<button class="btn" data-ci="more">+2 minutes</button><button class="btn pri" data-ci="stop">Stop check-in</button>' : (missing.length ? '<button class="btn" data-ci="absent">Mark them absent</button>' : '') + '<button class="btn pri" data-ci="done">' + (missing.length ? 'Leave them unmarked' : 'Done') + '</button>') + '</div>';
    if (h !== drawn) {
      const k = box.contains(document.activeElement) && document.activeElement.dataset.ci; box.innerHTML = drawn = h;
      const f = k && $('[data-ci="' + k + '"]', box); if (f) f.focus();
    }
    const l = $('.ci-left', box), i = $('.ci-bar i', box); if (l) l.textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0'); if (i) i.style.width = 100 - (now() % slot()) / slot() * 100 + '%';
  }
  /** Each new check-in becomes Present, or Late after the chosen time. Marks you set yourself are never changed. */
  function take(r) {
    C.skew = r.now - Date.now(); C.list = r.list; if (r.until) C.until = r.until; if (!r.open) C.ended = true;
    const m = {}; r.list.forEach((x) => { const s = H.students(C.course).find((y) => y.id.toUpperCase() === x.sid.toUpperCase()); if (s && !C.done.includes(s.id)) { m[s.id] = C.late && x.at > C.at + C.late * 60000 ? 'L' : 'P'; C.done.push(s.id); } });
    if (Object.keys(m).length) H.apply(C.course, C.date, m);
    keep(); H.changed();
  }
  async function poll() {
    clearTimeout(timer); if (!C || C.closed || busy) return;
    busy = true; const id = C.id;
    try { const r = await window.LecternSync.ask('teacherCheckinStatus', id); if (C && C.id === id) { take(r); note = ''; } } catch (e) { note = e.message; }
    busy = false; if (!C) return; if (C.ended && C.id === id && !stopping()) { C.wait = false; keep(); }
    draw(); if (open()) timer = setTimeout(poll, big ? 4000 : 9000);
  }
  function run() { clearInterval(tick); tick = setInterval(() => { if (!C || C.closed) return clearInterval(tick); if (!open() && !C.ended) { C.ended = C.wait = true; keep(); setTimeout(poll, 1500); H.changed(); } draw(); }, 500); poll(); }
  const DO = {
    hide() { if (C && C.wait) return; big = false; show(); H.changed(); if (!open()) DO.done(); },
    async stop() { const id = C.id; C.ended = C.wait = true; keep(); draw(); H.changed(); let r = null; halting = true; try { r = await window.LecternSync.ask('teacherStopCheckin', id); } catch (e) { note = e.message; } halting = false; if (!C || C.id !== id) return; C.wait = false; if (r) take(r); keep(); big = true; show(); H.changed(); },
    async more() { C.until += 120000; keep(); draw(); try { const r = await window.LecternSync.ask('teacherExtendCheckin', C.id, 2); C.until = r.until; keep(); } catch (e) { note = e.message; } },
    absent() { const got = new Set(C.list.map((x) => x.sid.toUpperCase())), m = {}; expected().forEach((s) => { if (!got.has(s.id.toUpperCase())) m[s.id] = 'A'; }); H.apply(C.course, C.date, m, true); DO.done(); },
    done() { C.closed = true; C = null; keep(); note = ''; big = false; clearTimeout(timer); clearInterval(tick); if (box) box.hidden = true; document.body.classList.remove('ci-open'); H.changed(); },
  };
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && big && box && !box.hidden) DO.hide(); });
  window.LecternCheckin = {
    /** host: { students(course), apply(course, date, marks, undo), changed() } */
    init(host) { H = host; if (C) { C.wait = false; big = false; run(); } },
    get() { return C && !C.closed ? { open: open(), course: C.course, date: C.date, n: (C.list || []).length } : null; },
    async start(x) {
      const token = await window.LecternSync.token(); await window.LecternSync.now(token);
      const r = await window.LecternSync.ask('teacherStartCheckin', { course: x.course, group: x.group === '*' ? 'ALL' : x.group, date: x.date, code: x.code, minutes: x.minutes });
      C = { id: r.id, seed: r.seed, slot: r.slot, at: r.at, until: r.until, skew: r.now - Date.now(), code: x.code, late: x.late, course: x.course, group: x.group, date: x.date, name: x.name, list: [], done: [] };
      keep(); big = true; show(); run();
    },
    show() { big = true; show(); poll(); }, stop() { return DO.stop({}); },
  };
})();
