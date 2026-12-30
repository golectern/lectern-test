/* Lectern: carries every request from the exam pages to the exam code.
   Online: to your Google Apps Script. Otherwise: to the copy running in this browser. */
(function () {
  'use strict';
  const server = /^https:\/\/script\.google\.com\/|^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test((window.LECTERN || {}).server || '') ? window.LECTERN.server : '';
  // Safe to send again if the connection fails: repeating them changes nothing
  const REPEAT = /^(student\w+|startQuiz|saveAnswers|submitQuiz|teacher(Login|PushKey|PushOn|PushOff|Inbox|InboxNew|SetInbox|Chat|SendChat|Quizzes|Board|Detail|QuizInfo|Questions|Lesson|Note|Bank|Roster|Courses|ClassList|MarksInfo|Analysis|AiPack|Gradebook|MarksExcel|Export|Template|Slips|Notices|NoticeReads|NoticeTalk|DeleteTalk|SetLive|Tasks|TaskWork|TaskFile|CheckinStatus|StopCheckin|OpenExit|CloseExit|Exits|ExitAnswers|Comments|SaveComments|Care|SaveWords|WordSets|WordReport|DailyWords|Stay|Resume|StayOff|Stays|StayClear|ShareAttendance|SaveTaskMarks))$/;
  const BUSY = 'The connection is busy or lost. Please try again.';
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  async function online(fn, args) {
    const tries = REPEAT.test(fn) ? 6 : 1;
    for (let n = 1; ; n++) {
      let m = null;
      try {
        const stop = new AbortController(), t = setTimeout(() => stop.abort(), 45000);
        // text/plain keeps this a simple request; Apps Script cannot answer the browser's permission check
        const r = await fetch(server, { method: 'POST', body: JSON.stringify({ fn, args }), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow', signal: stop.signal, credentials: 'omit' });
        m = JSON.parse(await r.text()); clearTimeout(t);
      } catch (e) { m = null; }
      if (m && m.ok) return m.result;
      if (m && m.error && !/simultaneous|too many times|Lock timeout|Service (invoked|unavailable)/i.test(m.error)) throw new Error(m.error);
      if (n >= tries) throw new Error(BUSY);
      await wait(400 * Math.pow(1.7, n) * (0.5 + Math.random()));   // spread a whole class out over a few seconds
    }
  }
  /** Practice mode: students' files stay in this browser. */
  function files(mode, fn) {
    return new Promise((ok, no) => {
      const o = indexedDB.open('lectern-files', 1); o.onupgradeneeded = () => o.result.createObjectStore('f'); o.onerror = () => no(o.error);
      o.onsuccess = () => { const t = o.result.transaction('f', mode), r = fn(t.objectStore('f')); t.oncomplete = () => { o.result.close(); ok(r && r.result); }; t.onerror = t.onabort = () => { o.result.close(); no(new Error('This browser has no more space for files.')); }; };
    });
  }
  async function local(fn, args) {
    const go = () => window.LecternEngine.run(fn, args);
    const r = navigator.locks ? await navigator.locks.request('lectern-exams', go) : go();
    const F = window.LecternFiles;
    if (F && (F.add.length || F.drop.length)) { const add = F.add.splice(0), drop = F.drop.splice(0); await files('readwrite', (s) => { add.forEach((f) => s.put(new Blob([f.bytes]), f.id)); drop.forEach((id) => s.delete(id)); }); }
    if (fn === 'teacherTaskFile') { const b = await files('readonly', (s) => s.get(args[3])); if (!b) throw new Error('This file is no longer in this browser.'); r.b64 = await new Promise((ok) => { const x = new FileReader(); x.onload = () => ok(String(x.result).split(',')[1] || ''); x.readAsDataURL(b); }); }
    if (fn === 'teacherExport' && args[3] === 'pdf') { const b = atob(r.b64); return { print: true, html: new TextDecoder().decode(Uint8Array.from(b, (c) => c.charCodeAt(0))) }; }
    return r;
  }
  // "Keep me signed in" for the teacher: this device keeps a secret key and gets a new session with it when the old one ends
  const KEY = 'lectern-stay', WANT = 'lectern-stay-want', EXPIRED = 'SESSION_EXPIRED', swap = {};
  const get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, put = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } };
  const tab = (v) => { try { sessionStorage.setItem('lx_tt', v); } catch (e) { /* storage blocked */ } };
  /** Signed out here: this device must not show who wrote. */
  const quiet = () => { if (!get('lx_tpush')) return; put('lx_tpush', null); if (navigator.serviceWorker) navigator.serviceWorker.getRegistration().then((r) => r && r.pushManager && r.pushManager.getSubscription()).then((s) => s && s.unsubscribe()).catch(() => {}); };
  let resuming = null;
  function resume() {
    return resuming = resuming || online('teacherResume', [get(KEY)]).then((r) => { tab(r.token); return r.token; }, (e) => { if (e.message === BUSY) throw e; put(KEY, null); throw new Error(EXPIRED); }).finally(() => { resuming = null; });
  }
  async function teacher(fn, args) {
    const first = args[0], now = () => { let t = first; while (swap[t]) t = swap[t]; return t; }, used = now();
    try { return await online(fn, [used].concat(args.slice(1))); }
    catch (e) { if (e.message !== EXPIRED || !get(KEY)) throw e; if (now() === used) { const t = await resume(); if (now() === used && t !== used) swap[used] = t; } return online(fn, [now()].concat(args.slice(1))); }
  }
  const phone = () => /iPhone|iPad|Android|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform || ''));
  const device = () => { const u = navigator.userAgent, o = /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) || (/Mac/.test(u) && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Mac/.test(u) ? 'Mac' : 'Device'; return o + ', ' + (/Edg/.test(u) ? 'Edge' : /SamsungBrowser/.test(u) ? 'Samsung Internet' : /Firefox|FxiOS/.test(u) ? 'Firefox' : /Chrome|CriOS/.test(u) ? 'Chrome' : 'Safari'); };
  window.LecternStay = {
    phone,
    on: () => !!(server && get(KEY)), key: () => get(KEY) || '', resume,
    /** The choice under the password. On a phone it is ticked at first; on a computer it may be a shared one in a classroom. */
    box: () => '<label class="stayme"><input type="checkbox" data-stay' + ((get(WANT) || (phone() ? '1' : '0')) === '1' ? ' checked' : '') + '><span>Keep me signed in on this device<small>Not on a shared classroom computer</small></span></label>',
    /** After signing in with the password. An older online script does not know this yet: then nothing changes. */
    async after(token, on) { put(WANT, on ? '1' : '0'); const old = get(KEY); if (old) { put(KEY, null); online('teacherStayOff', [old]).catch(() => {}); } if (on) try { put(KEY, (await online('teacherStay', [token, device()])).key); } catch (e) { /* asks again next time */ } },
    off() { const k = get(KEY); put(KEY, null); quiet(); try { sessionStorage.removeItem('lx_tt'); } catch (e) { /* storage blocked */ } return k ? online('teacherStayOff', [k]).catch(() => {}) : Promise.resolve(); },
  };
  const call = (fn, ...args) => (server ? (/^teacher(?!Login$|Resume$|StayOff$)/.test(fn) ? teacher(fn, args) : online(fn, args)) : local(fn, JSON.parse(JSON.stringify(args.map((a) => (a === undefined ? null : a))))));

  window.LecternApi = { server, online: !!server, call };
  const chain = (ok, bad) => new Proxy({}, { get: (_, k) => k === 'withSuccessHandler' ? (f) => chain(f, bad) : k === 'withFailureHandler' ? (f) => chain(ok, f) : (...a) => {
    call(k, ...a).then((r) => { if (ok) ok(r); if (window.LecternSync) window.LecternSync.after(k); }, (e) => { if (bad) bad(e); });
  } });
  window.google = { script: { run: chain() } };
  /** Local PDFs use the browser's own "Save as PDF". */
  window.LecternPrint = (html) => {
    const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0'; f.srcdoc = html;
    f.onload = () => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 60000); };
    document.body.append(f);
  };
  if (!server && !window.LecternNoEngine) ['engine/google-local.js', 'engine/Code.js', 'engine/MyMarks.js', 'engine/Extra.js', 'engine/Class.js'].forEach((s) => document.write('<script src="' + (window.LecternBase || '') + s + '"><\/script>'));
})();
