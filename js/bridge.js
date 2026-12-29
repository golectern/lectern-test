/* Lectern: carries every request from the exam pages to the exam code.
   Online: to your Google Apps Script. Otherwise: to the copy running in this browser. */
(function () {
  'use strict';
  const server = /^https:\/\/script\.google\.com\/|^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test((window.LECTERN || {}).server || '') ? window.LECTERN.server : '';
  // Safe to send again if the connection fails: repeating them changes nothing
  const REPEAT = /^(student\w+|startQuiz|saveAnswers|submitQuiz|teacher(Login|Quizzes|Board|Detail|QuizInfo|Questions|Lesson|Note|Bank|Roster|Courses|ClassList|MarksInfo|Analysis|AiPack|Gradebook|MarksExcel|Export|Template|Slips|Notices|NoticeReads|NoticeTalk|DeleteTalk|SetLive|Tasks|TaskWork|TaskFile|CheckinStatus|StopCheckin|OpenExit|CloseExit|Exits|ExitAnswers|Comments|SaveComments|Care|SaveWords|WordSets|WordReport|ShareAttendance|SaveTaskMarks))$/;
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
  const call = (fn, ...args) => (server ? online(fn, args) : local(fn, JSON.parse(JSON.stringify(args.map((a) => (a === undefined ? null : a))))));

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
