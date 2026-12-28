/** Lectern: extra teacher tools, added beside Code.gs (which is unchanged). */

/** A new empty quiz, closed, with careful default settings. */
function teacherNewQuiz(token, courseId, x) {
  teacherAuth_(token);
  x = x || {};
  const course = str_(courseId).toUpperCase(), title = str_(x.title).slice(0, 150);
  if (!course) throw new Error('Choose a course first.');
  if (!title) throw new Error('Enter a title.');
  return withLock_(function () {
    const T = db_('Quizzes'), used = {};
    T.rows.forEach(function (r) { used[str_(r.QuizID).toUpperCase()] = true; });
    let n = 1; while (used[course + '-Q' + n]) n++;
    ensureCol_(T, 'WritingLast');
    appendRow_(T, { QuizID: course + '-Q' + n, Title: safeText_(title), Group: str_(x.group).toUpperCase().replace(/\s+/g, '') || 'ALL', DurationMin: Math.max(0, Math.min(600, Math.round(num_(x.duration, 0)))),
      Open: false, ShuffleQuestions: true, ShuffleOptions: true, MaxExits: 2, ShowKey: true, Released: false, Course: course, WritingLast: true });
    return { quizId: course + '-Q' + n };
  });
}

/** Every question you have written, so it can be reused in another quiz. */
function teacherBank(token) {
  teacherAuth_(token);
  const quiz = {};
  db_('Quizzes').rows.forEach(function (q) { quiz[str_(q.QuizID)] = q; });
  return db_('Questions').rows.filter(function (q) { return quiz[str_(q.QuizID)]; }).map(function (q) {
    const z = quiz[str_(q.QuizID)];
    return { quizId: str_(q.QuizID), qid: str_(q.QID), quiz: str_(z.Title), course: courseOf_(z), type: qType_(q), prompt: str_(q.Prompt), points: num_(q.Points, 1) };
  });
}
function teacherCopyQuestions(token, quizId, picks) {
  teacherAuth_(token);
  return withLock_(function () {
    const id = str_(findQuiz_(quizId).QuizID), T = db_('Questions');
    let n = 0, done = 0;
    T.rows.forEach(function (r) { const m = str_(r.QuizID) === id && str_(r.QID).match(/^Q(\d+)$/i); if (m) n = Math.max(n, Number(m[1])); });
    const all = T.rows.slice();
    (picks || []).slice(0, 200).forEach(function (p) {
      const src = all.find(function (r) { return str_(r.QuizID) === str_(p.quizId) && str_(r.QID) === str_(p.qid); });
      if (!src) return;
      const row = {};
      T.head.forEach(function (h) { row[h] = typeof src[h] === 'string' ? safeText_(src[h]) : src[h]; });
      row.QuizID = id; row.QID = 'Q' + (++n);
      appendRow_(T, row); done++;
    });
    cache_().remove('qs:' + id);
    return { count: done };
  });
}
/** Moves a question straight to a position (1 = first). */
function teacherPlaceQuestion(token, quizId, qid, pos) {
  teacherAuth_(token);
  return withLock_(function () {
    const T = db_('Questions'), mine = T.rows.filter(function (r) { return str_(r.QuizID) === str_(quizId); });
    const from = mine.findIndex(function (r) { return str_(r.QID) === str_(qid); }), to = Math.max(0, Math.min(mine.length - 1, Math.round(Number(pos)) - 1));
    if (from < 0 || isNaN(to)) throw new Error('Question not found.');
    const slots = mine.map(function (r) { return r._row; });
    mine.splice(to, 0, mine.splice(from, 1)[0]);
    mine.forEach(function (r, i) { if (r._row !== slots[i]) { r._row = slots[i]; writeRow_(T, r); } });
    cache_().remove('qs:' + str_(quizId));
    return { ok: true };
  });
}
/** Gives every question in the quiz the same marks. */
function teacherSetPoints(token, quizId, points) {
  teacherAuth_(token);
  const p = Number(points);
  if (isNaN(p) || p < 0.5 || p > 100) throw new Error('Marks: 0.5 to 100.');
  return withLock_(function () {
    const T = db_('Questions'), mine = T.rows.filter(function (r) { return str_(r.QuizID) === str_(quizId); });
    mine.forEach(function (r) { r.Points = Math.round(p * 2) / 2; writeCells_(T, r, ['Points']); });
    cache_().remove('qs:' + str_(quizId));
    return { count: mine.length };
  });
}
/** Your own message, shown to students above the rules before they start. */
function note_(quizId) { return PropertiesService.getScriptProperties().getProperty('note:' + str_(quizId)) || ''; }
function teacherNote(token, quizId) { teacherAuth_(token); return note_(quizId); }
function teacherSetNote(token, quizId, text) {
  teacherAuth_(token);
  const p = PropertiesService.getScriptProperties(), t = str_(text).slice(0, 2000), k = 'note:' + str_(findQuiz_(quizId).QuizID);
  if (t) p.setProperty(k, t); else p.deleteProperty(k);
  return { ok: true };
}
function studentNote(token, quizId) {
  const auth = studentAuth_(token), quiz = findQuiz_(quizId);
  return enrollFor_(auth, quiz) ? note_(quizId) : '';
}

/** One class list for the whole app: what the server holds, and the changes to make to it. */
function teacherClassList(token) {
  teacherAuth_(token);
  return {
    courses: courses_().map(function (c) { return { id: c.id, name: c.name, active: c.active }; }),
    students: db_('Roster').rows.map(function (r) { return { course: courseOf_(r), sid: str_(r.StudentID), name: str_(r.Name), group: str_(r.Group), code: str_(r.Code) }; })
  };
}
function teacherSyncClass(token, x) {
  teacherAuth_(token);
  x = x || {};
  return withLock_(function () {
    const C = db_('Courses'), R = db_('Roster'), used = {};
    (x.courses || []).forEach(function (c) {
      const id = str_(c.id).toUpperCase();
      if (!/^[A-Z0-9]{1,10}$/.test(id)) return;
      const row = C.rows.find(function (r) { return str_(r.CourseID).toUpperCase() === id; });
      if (row) { row.Name = safeText_(str_(c.name).slice(0, 120)); if (c.active !== undefined) row.Active = !!c.active; writeRow_(C, row); }
      else if (c.active !== false) appendRow_(C, { CourseID: id, Name: safeText_(str_(c.name).slice(0, 120)), Active: true });
    });
    R.rows.forEach(function (r) { used[str_(r.Code)] = true; });
    const at = function (s) { return R.rows.find(function (r) { return courseOf_(r) === str_(s.course).toUpperCase() && str_(r.StudentID).toUpperCase() === str_(s.sid).toUpperCase(); }); };
    (x.upsert || []).forEach(function (s) {
      const name = safeText_(str_(s.name).slice(0, 120)), group = str_(s.group).toUpperCase().slice(0, 20), row = at(s);
      if (!name || !str_(s.sid)) return;
      if (row) { row.Name = name; row.Group = group; writeRow_(R, row); return; }
      // the same student (same ID and name) on another course list keeps one code for both
      const plain = function (v) { return str_(v).replace(/^'/, '').replace(/\s+/g, ' ').toLowerCase(); };
      const twin = R.rows.find(function (r) { return str_(r.StudentID).toUpperCase() === str_(s.sid).toUpperCase() && plain(r.Name) === plain(name) && str_(r.Code); });
      const code = twin ? str_(twin.Code) : newCode_(used); used[code] = true;
      appendRow_(R, { StudentID: str_(s.sid), Name: name, Email: '', Code: code, Group: group, Course: str_(s.course).toUpperCase() });
    });
    const gone = {};
    (x.remove || []).forEach(function (s) { gone[str_(s.course).toUpperCase() + '|' + str_(s.sid).toUpperCase()] = true; });
    if (Object.keys(gone).length) rewriteRows_(R, function (r) { return !gone[courseOf_(r) + '|' + str_(r.StudentID).toUpperCase()]; });
    return { ok: true };
  });
}

/** Choices that apply to every student's phone. Kurdish is offered only when you switch it on. */
function studentSettings() {
  return { kurdish: PropertiesService.getScriptProperties().getProperty('app:kurdish') === '1' };
}
function teacherSetStudentSettings(token, x) {
  teacherAuth_(token);
  PropertiesService.getScriptProperties().setProperty('app:kurdish', x && x.kurdish ? '1' : '0');
  return studentSettings();
}
