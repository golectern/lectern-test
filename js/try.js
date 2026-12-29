/* Lectern: the teacher tries a quiz as a student (student.html#try, inside the quiz page).
   It runs on a copy in memory only: nothing is saved, nothing is sent, and the teacher's own data is not touched. */
(function () {
  'use strict';
  if (!/^#try\b/.test(location.hash) || window.parent === window) return;
  let seed = null; try { seed = JSON.parse(window.parent.sessionStorage.getItem('lectern-try')); } catch (e) { /* opened by hand */ }
  if (!seed) return;
  const box = () => { const m = new Map(); return { getItem: (k) => (m.has(String(k)) ? m.get(String(k)) : null), setItem: (k, v) => { m.set(String(k), String(v)); }, removeItem: (k) => { m.delete(String(k)); }, clear: () => m.clear(), key: (i) => [...m.keys()][i] || null, get length() { return m.size; } }; };
  const look = localStorage.getItem('lectern-theme');
  ['localStorage', 'sessionStorage'].forEach((n) => Object.defineProperty(window, n, { value: box(), configurable: true }));
  if (localStorage instanceof Storage) return;                             // this browser does not allow it: then the page stays the normal one
  if (look) localStorage.setItem('lectern-theme', look);
  const disk = new Map(); window.LecternDisk = { get: (k) => (disk.has(k) ? disk.get(k) : null), set: (k, v) => { disk.set(k, v); } };
  Object.defineProperty(window, 'LECTERN', { get: () => ({ server: '' }), set() {} });                  // never the online script
  let token = '', reload = null;
  const run = (fn, ...a) => window.LecternEngine.run(fn, a), Q = () => seed.quiz.quizId;
  window.LecternTry = {
    /** Makes the quiz and one invented student in memory; returns how to sign in. */
    begin(again) {
      reload = again; const E = window.LecternEngine, q = seed.quiz, course = q.course || 'TRY'; E.start(false); token = run('teacherLogin', E.password(), 'try').token;
      const group = !q.group || q.group === 'ALL' ? 'A' : String(q.group).split(/[,;/+ ]+/)[0];
      run('teacherSyncClass', token, { courses: [{ id: course, name: seed.course || course }], upsert: [{ course, sid: 'PREVIEW', name: 'Preview student', group }], remove: [] });
      run('teacherImportQuiz', token, course, { quizId: Q(), title: q.title, group: q.group, duration: q.duration, maxExits: q.maxExits, shuffleQuestions: q.shuffleQuestions, shuffleOptions: q.shuffleOptions, showKey: q.showKey, outOf: q.outOf, writingLast: q.writingLast, questions: seed.questions });
      if ((seed.lesson || []).length) run('teacherSetLesson', token, Q(), seed.lesson);
      if (seed.note) run('teacherSetNote', token, Q(), seed.note);
      run('teacherSetQuiz', token, Q(), 'Open', true); run('teacherUpdateQuiz', token, Q(), q);      // in this order the start code stays the teacher's own
      return { sid: 'PREVIEW', code: E.code('PREVIEW') };
    },
    /** Shows the result, as after "Release". Writing is not marked here. */
    result() {
      run('teacherBoard', token, Q()).rows.filter((r) => r.toMark && r.attemptId).forEach((r) => run('teacherSave', token, r.attemptId, r.auto || 0, 'Writing is not marked in the preview.', true)); run('teacherApproveAll', token, Q()); run('teacherSetQuiz', token, Q(), 'Released', true); if (reload) reload(); },
  };
})();
