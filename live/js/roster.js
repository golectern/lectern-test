/* Slides and live: links phones that join to the class list. Runs only on the teacher's computer. */
(function (H) {
  'use strict';
  let list = null;
  const fails = {};
  const CLASS = 'lectern-class-v1';
  const classData = () => { try { const r = localStorage.getItem(CLASS); return r ? JSON.parse(r) : window.sampleData ? window.sampleData() : { courses: [] }; } catch (e) { return { courses: [] }; } };
  /** The course you are working in. It is the same one as on the other pages. */
  H.course = {
    list: () => (classData().courses || []).map((c) => ({ id: c.id, name: c.name })),
    known: (id) => H.course.list().some((c) => c.id === id),
    name: (id) => (H.course.list().find((c) => c.id === id) || {}).name || '',
    get() { const l = H.course.list(), k = localStorage.getItem('lectern-course') || (classData().ui || {}).course; return l.some((c) => c.id === k) ? k : l[0] ? l[0].id : ''; },
    set(id) { try { localStorage.setItem('lectern-course', id); } catch (e) { /* storage blocked */ } },
    /** A small list for choosing the course of a lesson, quiz or live class. */
    pick(value, none, fn, label) { const s = H.h('select.input.course-pick', { 'aria-label': label || 'Course', on: { change: () => fn(s.value) } }, H.h('option', { value: '' }, none), H.course.list().map((c) => H.h('option', { value: c.id, selected: c.id === value }, c.name))); return s; },
  };
  const mine = () => (list || []).filter((s) => !H.roster.course || s.course === H.roster.course);
  H.roster = {
    course: '',                                   // only this course may join; empty = any student on your lists
    has: (sid) => mine().some((s) => s.sid === sid),
    ready: () => !!(list && list.length && mine().length),
    on() { return this.ready() && H.settings.get('needId', true); },
    async load() {
      if (window.LecternPhone) return;
      try {
        const token = await window.LecternSync.signIn();
        if (!token) return;                       // online and not signed in under Quizzes yet
        await window.LecternSync.now(token).catch(() => {});
        list = (await window.LecternApi.call('teacherClassList', token)).students;
      } catch (e) { console.warn('class list', e); }
    },
    check(sid, code, pid) {
      const id = String(sid || '').trim().toUpperCase(), now = Date.now();
      for (const k of ['p:' + pid, 's:' + id]) if (fails[k] && fails[k].n >= 8) { if (now - fails[k].at < 60000) return { ok: false, wait: true }; delete fails[k]; }
      const plain = (c) => String(c || '').trim().toUpperCase().replace(/^0+(?=.)/, '');
      const fits = (x) => x.sid.toUpperCase() === id && plain(x.code) && plain(x.code) === plain(code), known = id && (list || []).find(fits),
        // same ID and name on two course lists: either code is right
        s = id && (mine().find(fits) || known && mine().find((x) => x.sid === known.sid && x.name === known.name));
      if (s) { delete fails['p:' + pid]; return { ok: true, id: s.sid, name: s.name }; }
      if (known) return { ok: false, elsewhere: H.course.name(H.roster.course) };   // a real student, but of another course
      ['p:' + pid, 's:' + id].forEach((k) => { fails[k] = { n: (fails[k] ? fails[k].n : 0) + 1, at: now }; });
      return { ok: false };
    },
    /** Marks today's attendance for students who joined, without changing marks you already made. */
    present(ids) {
      let n = 0;
      try {
        const D = JSON.parse(localStorage.getItem(CLASS)), d = new Date(), day = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        D.courses.filter((c) => c.id === H.roster.course).forEach((c) => (D.students[c.id] || []).forEach((s) => {
          if (!ids.includes(s.id)) return;
          const a = D.att[c.id] = D.att[c.id] || {}, t = a[day] = a[day] || {};
          if (!t[s.id]) { t[s.id] = 'P'; n++; }
        }));
        localStorage.setItem(CLASS, JSON.stringify(D));
      } catch (e) { console.warn(e); }
      return n;
    },
  };
})(window.Hub);
