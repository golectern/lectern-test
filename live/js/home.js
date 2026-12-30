/* Lectern — home (library & uploader), lesson editor, settings */
(function (H) {
  'use strict';
  const { h, t } = H;

  H.newLesson = (title) => ({ id: 'l_' + H.uid(), title: title || '', items: [], created: Date.now(), updated: Date.now(), ink: {} });

  async function gcBlobs() {
    // remove files no longer used by any lesson (e.g. an upload that was never saved)
    const used = new Set();
    for (const l of await H.store.lessons.all()) H.store.lessonBlobIds(l).forEach((b) => used.add(b));
    if (H.draft) H.store.lessonBlobIds(H.draft).forEach((b) => used.add(b));
    for (const k of await H.store.blobs.keys()) if (!used.has(k)) await H.store.blobs.del(k);
  }

  // ---------------- HOME ----------------
  H.routes.home = async function (app) {
    document.title = 'Lectern';
    const C = H.course, courses = C.list(), only = courses.length && !H.settings.get('allCourses', false) ? C.get() : '';
    const sorted = (x) => C.known(x.course), here = (x) => !only || x.course === only, tag = (x) => (only ? '' : (C.name(x.course) || 'No course') + ' · ');
    const allLessons = (await H.store.lessons.all()).filter((l) => !l.quick), allQuizzes = await H.store.quizzes.all(), allResults = await H.store.results.all();
    const loose = only ? [allLessons, allQuizzes, allResults].map((l) => l.filter((x) => !sorted(x)).length) : [0, 0, 0];
    const mover = (x, put) => C.pick(x.course, 'No course', async (v) => { x.course = v; await put(x); H.toast('Moved to ' + (C.name(v) || 'No course'), 'ok'); H.router.render(); }, 'Move to a course');
    const looseNote = (n, what) => (n ? h('p.loose', n + ' ' + (n === 1 ? what : what === 'quiz' ? 'quizzes' : what + 's') + (n === 1 ? ' has' : ' have') + ' no course yet. ', h('button.link-btn', { on: { click: () => { H.settings.set('allCourses', true); H.router.render(); } } }, 'Show all and choose')) : null);
    const lessons = allLessons.filter(here).sort((a, b) => b.updated - a.updated);
    const quizzes = allQuizzes.filter(here).sort((a, b) => (b.updated || 0) - (a.updated || 0));
    const results = allResults.filter(here).sort((a, b) => b.at - a.at);
    if (!H.draft) { await gcBlobs().catch(() => {}); H.draft = H.newLesson(); }
    const draft = H.draft;
    const usage = await H.store.usage();

    const page = h('div.page');
    app.appendChild(H.ui.topbar(h('button.btn.ghost.sm', { on: { click: openSettings } }, '⚙ ' + t('settings'))));
    app.appendChild(page);

    // four short tabs instead of one long page
    const TABS = [['lessons', 'Lessons', lessons.length], ['quizzes', 'Live quizzes', quizzes.length], ['past', 'Past sessions', results.length], ['backup', 'Backup and space', null]];
    let tab = H.settings.get('homeTab', 'lessons'); if (!TABS.some((x) => x[0] === tab)) tab = 'lessons';
    page.appendChild(h('section.hero',
      h('div', h('h1', 'Slides and live'), h('p.muted', 'Open a lesson and press Present. Students join from there.'),
        courses.length ? h('div.row.wrap.course-row', h('b', 'Course'), h('select.input.course-pick', { 'aria-label': 'Course', on: { change: (e) => { const v = e.target.value; H.settings.set('allCourses', !v); if (v) C.set(v); H.router.render(); } } }, courses.map((c) => h('option', { value: c.id, selected: c.id === only }, c.name)), h('option', { value: '', selected: !only }, 'All courses'))) : null),
      h('div.hero-actions',
        h('button.btn.primary', { on: { click: () => { pick('lessons'); openUp(true); } } }, '+ ' + t('newLesson')),
        h('a.btn', { href: '#/present/l_board' }, '⬜ Whiteboard'),
        h('a.btn', { href: '../activities.html' }, '💡 Activities'))));
    const bar = h('div.ltabs', { role: 'tablist' }), panes = {};
    TABS.forEach(([k, label, n]) => {
      bar.appendChild(h('button.ltab', { role: 'tab', id: 'lt-' + k, 'aria-controls': 'lp-' + k, on: { click: () => pick(k), keydown: (e) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return; const i = (TABS.findIndex((x) => x[0] === k) + d + TABS.length) % TABS.length; pick(TABS[i][0]); H.$('#lt-' + TABS[i][0]).focus(); } } }, label, n ? h('i', String(n)) : null));
      panes[k] = h('div.lpane', { role: 'tabpanel', id: 'lp-' + k, 'aria-labelledby': 'lt-' + k });
    });
    page.appendChild(bar); Object.values(panes).forEach((x) => page.appendChild(x));
    function pick(k) { tab = k; H.settings.set('homeTab', k); TABS.forEach(([x]) => { panes[x].hidden = x !== k; const b = bar.querySelector('#lt-' + x); b.classList.toggle('on', x === k); b.setAttribute('aria-selected', String(x === k)); b.tabIndex = x === k ? 0 : -1; }); }
    pick(tab);
    let up; function openUp(on) { up.hidden = !on; if (on) { up.scrollIntoView({ behavior: 'smooth', block: 'start' }); up.querySelector('input').focus({ preventScroll: true }); } }

    // uploader
    const titleIn = h('input.input.title-in', { placeholder: t('lessonTitlePh'), value: draft.title });
    titleIn.addEventListener('input', () => { draft.title = titleIn.value; });
    const startBtn = h('button.btn.primary.lg');
    const saveBtn = h('button.btn.lg');
    const refreshBtns = () => {
      startBtn.textContent = '▶ ' + t('startLesson', { n: draft.items.length });
      startBtn.disabled = saveBtn.disabled = !draft.items.length;
      saveBtn.textContent = '💾 ' + t('saveToLibrary');
    };
    const itemsEd = H.ui.itemsEditor(draft, refreshBtns);
    const commit = async () => {
      if (!draft.course) draft.course = only || '';
      if (!draft.title.trim()) draft.title = (draft.items[0] && (draft.items[0].source || draft.items[0].title)) || t('untitled');
      await H.store.saveLesson(draft);
      const id = draft.id; H.draft = null; return id;
    };
    startBtn.addEventListener('click', async () => { const id = await commit(); H.router.go('/present/' + id); });
    saveBtn.addEventListener('click', async () => { await commit(); H.toast(t('saved'), 'ok'); H.router.render(); });
    refreshBtns();
    up = h('section.card#uploader',
      h('div.card-head', h('h2', '⬆️ ' + t('newLesson')), h('button.btn.ghost.sm', { on: { click: () => openUp(false) } }, 'Close')),
      titleIn,
      H.ui.adders(async (items) => { draft.items.push(...items); itemsEd.refresh(); refreshBtns(); }),
      itemsEd,
      h('div.row.end', saveBtn, startBtn));
    up.hidden = !!lessons.length && !draft.items.length;
    panes.lessons.appendChild(up);

    // library
    const lib = h('section.card', h('div.card-head', h('h2', '📚 ' + t('library')), lessons.length > 5 ? h('input.input.lib-find', { type: 'search', placeholder: 'Search lessons', 'aria-label': 'Search lessons', on: { input: (e) => { const q = e.target.value.trim().toLowerCase(); H.$$('.lesson-row', lib).forEach((x) => { x.hidden = !x.querySelector('.lesson-title').textContent.toLowerCase().includes(q); }); } } }) : null));
    if (loose[0]) lib.appendChild(looseNote(loose[0], 'lesson'));
    if (!lessons.length) lib.appendChild(h('p.empty', t('noLessons')));
    for (const l of lessons) {
      const size = h('span.muted.sm', '…');
      H.store.lessonSize(l).then((n) => { size.textContent = H.fmtBytes(n); });
      lib.appendChild(h('div.lesson-row',
        l.items[0] ? H.ui.thumb(l.items[0]) : h('div.thumb', h('span.thumb-ico', '📁')),
        h('div.lesson-main',
          h('div.lesson-title', l.title || t('untitled')),
          h('div.muted.sm', tag(l) + t('nSlides', { n: l.items.length }), ' · ', H.fmtDate(l.updated), ' · ', size)),
        h('div.lesson-actions', mover(l, (x) => H.store.saveLesson(x)),
          h('a.btn.success', { href: '#/present/' + l.id }, '▶ ' + t('present')),
          h('a.btn.ghost', { href: '#/lesson/' + l.id }, '✎ ' + t('edit')),
          h('button.icon-btn', { title: t('duplicate'), on: { click: async () => {
            const c = JSON.parse(JSON.stringify(l)); c.id = 'l_' + H.uid(); c.title = l.title + ' (2)'; c.created = Date.now();
            await H.store.saveLesson(c); H.router.render();
          } } }, '⧉'),
          h('button.icon-btn.danger', { title: t('delete'), on: { click: async () => {
            if (await H.confirm(t('deleteLesson'), t('deleteLessonTxt', { name: l.title }), true)) { await H.store.deleteLesson(l.id); H.router.render(); }
          } } }, '✕'))));
    }
    panes.lessons.appendChild(lib);

    // quizzes
    const qz = h('section.card', h('div.card-head', h('h2', '🧠 ' + t('quizzes')),
      h('div.row',
        h('a.btn.sm', { href: '#/quiz/new' }, '+ ' + t('newQuiz')),
        h('button.btn.ghost.sm', { on: { click: () => H.quizIO.importDialog(() => H.router.render()) } }, '📥 ' + t('importExcel')),
        h('button.btn.ghost.sm', { on: { click: () => H.quizIO.template() } }, '⬇ ' + t('template')))));
    if (loose[1]) qz.appendChild(looseNote(loose[1], 'quiz'));
    if (!quizzes.length) qz.appendChild(h('p.empty', t('noQuizzes')));
    for (const q of quizzes) {
      qz.appendChild(h('div.lesson-row',
        h('div.thumb.quiz-thumb', h('span.thumb-ico', '🧠')),
        h('div.lesson-main', h('div.lesson-title', q.title || t('untitled')),
          h('div.muted.sm', tag(q) + t('nQuestions', { n: (q.questions || []).length }), q.subject ? ' · ' + q.subject : '', q.selfPaced ? ' · 🚶 ' + t('selfPaced') : H.quizIsExam(q) ? ' · 🔒 ' + t('examMode') : ' · 🎉 ' + t('liveMode'))),
        h('div.lesson-actions', mover(q, (x) => H.store.quizzes.put(x)),
          h('a.btn.ghost', { href: '#/quiz/' + q.id }, '✎ ' + t('edit')),
          h('button.icon-btn', { title: t('more'), 'aria-label': t('more'), on: { click: (e) => H.ui.menu(e.currentTarget, [
            ['⬇ ' + t('exportExcel'), () => H.quizIO.exportQuiz(q)],
            ['💾 ' + t('exportFile'), () => H.quizIO.exportFile(q)],
            ['🖨 ' + t('printPaper'), () => H.exports.quizPaper(q, false)],
            ['🔑 ' + t('answerKey'), () => H.exports.quizPaper(q, true)],
          ]) } }, '⋯'),
          h('button.icon-btn.danger', { title: t('delete'), on: { click: async () => {
            if (await H.confirm(t('delete'), q.title, true)) { await H.store.quizzes.del(q.id); H.router.render(); }
          } } }, '✕'))));
    }
    panes.quizzes.appendChild(qz);

    // results
    const rs = h('section.card', h('div.card-head', h('h2', '📊 ' + t('pastSessions'))));
    if (loose[2]) rs.appendChild(looseNote(loose[2], 'session'));
    if (!results.length) rs.appendChild(h('p.empty', t('noResults')));
    for (const r of results.slice(0, 50)) {
      rs.appendChild(h('div.lesson-row',
        h('div.thumb.quiz-thumb', h('span.thumb-ico', r.kind === 'attendance' ? '🧑‍🎓' : '🏆')),
        h('div.lesson-main', h('div.lesson-title', r.title || t('untitled')),
          h('div.muted.sm', tag(r) + H.fmtDate(r.at), ' · ', t('nPeople', { n: (r.people || []).length }))),
        h('div.lesson-actions', sorted(r) ? null : mover(r, (x) => H.store.results.put(x)),
          r.kind !== 'attendance' ? h('button.btn.ghost.sm', { on: { click: () => H.exports.resultsXlsx(r) } }, 'Excel') : null,
          r.kind !== 'attendance' ? h('button.btn.ghost.sm', { on: { click: () => H.exports.resultsPdf(r) } }, 'PDF') : null,
          r.kind !== 'attendance' ? h('button.btn.ghost.sm', { title: t('studentReports'), on: { click: () => H.exports.studentReports(r) } }, '👤') : null,
          r.kind === 'attendance' ? h('button.btn.ghost.sm', { on: { click: () => H.exports.attendanceXlsx(r) } }, 'Excel') : null,
          h('button.icon-btn.danger', { on: { click: async () => { await H.store.results.del(r.id); H.router.render(); } } }, '✕'))));
    }
    panes.past.appendChild(rs);

    // backup
    const restoreIn = h('input', { type: 'file', accept: '.lectern,.myhub,.zip', hidden: true });
    restoreIn.addEventListener('change', async () => {
      const f = restoreIn.files[0]; if (!f) return;
      try { const r = await H.store.restore(f); H.toast(t('restored', r), 'ok'); H.router.render(); } catch (e) { H.toast(e.message, 'err'); }
    });
    panes.backup.appendChild(h('section.card.subtle',
      h('div.card-head', h('h2', '🛟 ' + t('backup')), h('span.muted', t('backupSub'))),
      h('div.row.wrap',
        h('button.btn', { on: { click: async () => {
          H.toast(t('preparing'));
          const b = await H.store.backup();
          H.download(b, `Lectern-backup-${new Date().toISOString().slice(0, 10)}.lectern`);
        } } }, '⬇ ' + t('downloadBackup')),
        h('button.btn.ghost', { on: { click: () => restoreIn.click() } }, '⬆ ' + t('restoreBackup')), restoreIn),
      h('p.muted.sm', t('storage') + ': ' + H.fmtBytes(usage.used) + (usage.quota ? ' of ' + H.fmtBytes(usage.quota) : ''))));

    page.appendChild(h('footer.foot', 'Lectern · ', h('a', { href: '#/help' }, t('help'))));
    H.store.persist();
  };

  // ---------------- LESSON EDITOR ----------------
  H.routes.lesson = async function (app, [id]) {
    const lesson = await H.store.lessons.get(id);
    if (!lesson) throw new Error(t('notFound'));
    document.title = (lesson.title || 'Lesson') + ' · Lectern';
    const save = H.debounce(() => H.store.saveLesson(lesson).then(() => { saved.textContent = t('saved') + ' ✓'; }), 400);
    const saved = h('span.muted.sm');
    const changed = () => { saved.textContent = '…'; save(); };
    const titleIn = h('input.input.title-in', { value: lesson.title, placeholder: t('lessonTitlePh') });
    titleIn.addEventListener('input', () => { lesson.title = titleIn.value; changed(); });
    const ed = H.ui.itemsEditor(lesson, changed);
    app.appendChild(H.ui.topbar(h('a.btn.success.sm', { href: '#/present/' + lesson.id }, '▶ ' + t('present'))));
    app.appendChild(h('div.page',
      h('a.back', { href: '#/' }, '← ' + t('library')),
      h('section.card', h('div.card-head', h('h2', '✎ ' + t('editLesson')), saved), titleIn, ed),
      h('section.card', h('div.card-head', h('h2', '+ ' + t('addContent'))),
        H.ui.adders(async (items) => { lesson.items.push(...items); ed.refresh(); changed(); })),
      lesson.ink && Object.keys(lesson.ink).length ? h('section.card.subtle', h('div.row',
        h('span', '✏️ ' + t('savedDrawings', { n: Object.keys(lesson.ink).length })),
        h('button.btn.ghost.sm', { on: { click: () => { lesson.ink = {}; changed(); H.router.render(); } } }, t('clearDrawings')),
        h('button.btn.ghost.sm', { on: { click: () => H.exports.lessonPdf(lesson) } }, '⬇ ' + t('exportPdf')))) :
        h('section.card.subtle', h('div.row', h('button.btn.ghost.sm', { on: { click: () => H.exports.lessonPdf(lesson) } }, '⬇ ' + t('exportPdf'))))));
  };

  // ---------------- SETTINGS ----------------
  function openSettings() {
    const url = h('input.input', { value: H.settings.get('publicUrl', ''), placeholder: 'https://…' });
    const code = H.settings.get('classCode', '');
    const qtime = h('input.input.num', { type: 'number', min: 0, max: 600, value: H.settings.get('defaultTime', 30) });
    const qpts = h('input.input.num', { type: 'number', min: 0, max: 10000, value: H.settings.get('defaultPoints', 1000) });
    const autoHide = h('input', { type: 'checkbox', checked: H.settings.get('autoHideBar', true) });
    const reactions = h('input', { type: 'checkbox', checked: H.settings.get('showReactions', true) });
    const audLang = h('select.input', [['en', 'English'], ['ku', 'کوردی']].map(([v, l]) => h('option', { value: v, selected: H.settings.get('audLang', 'en') === v }, l)));
    const m = H.modal('⚙ ' + t('settings'), [
      h('label.lbl', t('publicUrl')), url, h('p.hint', t('publicUrlHint')),
      h('label.lbl', t('classCode')),
      h('div.row', h('code.code-pill', code || '—'), h('button.btn.ghost.sm', { on: { click: () => { H.settings.set('classCode', H.code()); m.close(); openSettings(); } } }, t('newCode'))),
      h('p.hint', t('classCodeHint')),
      h('div.grid2',
        h('div', h('label.lbl', t('defaultTime')), qtime),
        h('div', h('label.lbl', t('defaultPoints')), qpts)),
      h('label.check', autoHide, ' ', t('autoHideBar')),
      h('label.check', reactions, ' ', t('showReactions')),
      localStorage.getItem('lectern-ku') === '1' ? h('div', h('label.lbl', t('studentsLang')), audLang, h('p.hint', t('studentsLangHint'))) : null,
      H.teacher.hash() ? h('div', h('label.lbl', t('teacherLock')), h('p.hint', t('lockDeviceHint')),
        h('button.btn.ghost.sm', { on: { click: async () => { if (await H.confirm(t('lockDevice'), t('lockDeviceConfirm'))) { H.teacher.lock(); m.close(); H.router.render(); } } } }, '🔒 ' + t('lockDevice'))) : null,
    ], { actions: [
      h('button.btn.ghost', { on: { click: () => m.close() } }, t('cancel')),
      h('button.btn.primary', { on: { click: () => {
        H.settings.set('publicUrl', url.value.trim());
        H.settings.set('defaultTime', +qtime.value || 0);
        H.settings.set('defaultPoints', +qpts.value || 0);
        H.settings.set('autoHideBar', autoHide.checked);
        H.settings.set('showReactions', reactions.checked);
        H.settings.set('audLang', audLang.value);
        m.close(); H.toast(t('saved'), 'ok');
      } } }, t('save')),
    ] });
  }
  H.openSettings = openSettings;

  // ---------------- WELCOME (devices that aren't unlocked as a teacher device) ----------------
  H.routes.welcome = async function (app) {
    document.title = 'Lectern';
    document.body.className = 'phone';
    const inp = h('input.input.big.code-in', { maxlength: 8, placeholder: 'ABC123', autocapitalize: 'characters', 'aria-label': t('sessionCode') });
    const go = () => { const c = inp.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, ''); if (c) H.router.go('/join?s=' + c); else inp.focus(); };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    const unlock = () => {
      const pw = h('input.input', { type: 'password', autocomplete: 'current-password', placeholder: '••••-••••-••••' });
      const err = h('p.err');
      const btn = h('button.btn.primary', { on: { click: async () => {
        btn.disabled = true;
        const ok = await H.teacher.check(pw.value);
        btn.disabled = false;
        if (ok) { m.close(); H.toast(t('unlockedDevice'), 'ok'); H.router.go('/'); H.router.render(); } else { err.textContent = t('wrongPasscode'); pw.select(); }
      } } }, t('unlock'));
      pw.addEventListener('keydown', (e) => { if (e.key === 'Enter') btn.click(); });
      const m = H.modal('🔑 ' + t('teacherUnlock'), [h('p.muted', t('teacherUnlockSub')), pw, err], { actions: [h('button.btn.ghost', { on: { click: () => m.close() } }, t('cancel')), btn] });
    };
    app.appendChild(h('div.aud', h('div.card.join-card.welcome',
      h('div.aud-brand', h('img.aud-logo', { src: '../icons/lectern-l.svg', alt: '' }), h('b', 'Lectern')), h('h2', t('enterCode')), h('p.muted', t('welcomeSub')), inp,
      h('button.btn.primary.lg.block', { on: { click: go } }, t('join')),
      h('button.link-btn', { on: { click: unlock } }, '🔑 ' + t('teacherUnlock')))));
    setTimeout(() => inp.focus(), 50);
  };

  // ---------------- HELP ----------------
  H.routes.help = async function (app) {
    app.appendChild(H.ui.topbar());
    const sec = (title, lines) => h('section.card', h('h2', title), h('ul.help', lines.map((l) => h('li', { html: l }))));
    app.appendChild(h('div.page', h('a.back', { href: '#/' }, '← ' + t('library')),
      sec(t('helpKeys'), [
        '<kbd>→</kbd> <kbd>Space</kbd> <kbd>PageDown</kbd> — ' + t('next') + ' · <kbd>←</kbd> <kbd>PageUp</kbd> — ' + t('prev'),
        '<kbd>Home</kbd>/<kbd>End</kbd> — ' + t('first') + ' / ' + t('last') + ' · <kbd>G</kbd> — ' + t('overview'),
        '<kbd>L</kbd> ' + t('laser') + ' · <kbd>P</kbd> ' + t('draw') + ' · <kbd>H</kbd> ' + t('highlight') + ' · <kbd>E</kbd> ' + t('erase') + ' · <kbd>T</kbd> ' + t('textbox') + ' · <kbd>S</kbd> ' + t('spotlight') + ' · <kbd>Z</kbd> ' + t('zoom'),
        '<kbd>B</kbd> ' + t('black') + ' · <kbd>W</kbd> ' + t('white') + ' · <kbd>C</kbd> ' + t('clear') + ' · <kbd>Ctrl</kbd>+<kbd>Z</kbd> ' + t('undo'),
        '<kbd>F</kbd> ' + t('fullScreen') + ' · <kbd>N</kbd> ' + t('notes') + ' · <kbd>Q</kbd> ' + t('quiz') + ' · <kbd>R</kbd> ' + t('randomPicker') + ' · <kbd>Esc</kbd> ' + t('selectNone'),
      ]),
      sec(t('helpPhones'), [t('helpPhones1'), t('helpPhones2'), t('helpPhones3'), '⏸ Pause: every phone shows “Look at your teacher”. A timed question waits too. Press Resume to continue.', 'Answers: hidden. Nobody sees the answers on the big screen until you press “' + t('revealNow') + '”. Press the same button in the quiz bar for live answers.'])));
  };
})(window.Hub);
