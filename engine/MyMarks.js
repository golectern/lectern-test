/**
 * Lectern Exams — "My marks" (course marks card on the student's home screen)
 *
 * The teacher uploads one Excel file per course (Student ID + one column per mark, headed "Label (/max)"),
 * then can edit any mark, add a note for a student, add or remove students, rename the card and download the marks.
 * Each student sees only their own row, and only after the teacher switches "Show to students" on.
 * Marks are kept in the CourseMarks sheet (created automatically); settings per course in Script Properties.
 */
const CM_SHEET = 'CourseMarks';
const CM_HEAD = ['Course', 'StudentID', 'Marks', 'UpdatedAt'];
const CM_NOTE_MAX = 300;

function cmSheet_() {
  const ss = SpreadsheetApp.getActive();
  let s = ss.getSheetByName(CM_SHEET);
  if (!s) {
    s = ss.insertSheet(CM_SHEET);
    s.getRange(1, 1, 1, CM_HEAD.length).setValues([CM_HEAD]).setFontWeight('bold');
    s.setFrozenRows(1);
  }
  return s;
}
/** The Marks cell holds {"v":[...], "n":"note"} (older rows: a plain [...] list). */
function cmCell_(s) {
  const p = parse_(str_(s), []);
  return Array.isArray(p) ? { vals: p, note: '' } : { vals: (p && p.v) || [], note: str_(p && p.n) };
}
function cmAll_() {
  const s = SpreadsheetApp.getActive().getSheetByName(CM_SHEET);
  if (!s || s.getLastRow() < 2) return [];
  return s.getRange(2, 1, s.getLastRow() - 1, CM_HEAD.length).getValues().filter(function (r) { return str_(r[0]) !== ''; });
}
function cmRows_(course) {
  return cmAll_().filter(function (r) { return str_(r[0]).toUpperCase() === course; }).map(function (r) {
    const c = cmCell_(r[2]);
    return { sid: str_(r[1]).toUpperCase(), vals: c.vals, note: c.note, at: r[3] };
  });
}
/** Rewrites the sheet: every other course's rows as they are, then this course's rows (list of {sid, vals, note, at}). */
function cmWrite_(course, list) {
  const s = cmSheet_();
  const others = cmAll_().filter(function (r) { return str_(r[0]).toUpperCase() !== course; });
  const last = s.getLastRow();
  if (last > 1) s.getRange(2, 1, last - 1, CM_HEAD.length).clearContent();
  const rows = others.concat(list.map(function (r) {
    return [course, r.sid, JSON.stringify(r.note ? { v: r.vals, n: r.note } : { v: r.vals }), r.at || new Date()];
  }));
  if (rows.length) {
    s.getRange(2, 3, rows.length, 1).setNumberFormat('@');   // keep the JSON as plain text
    s.getRange(2, 1, rows.length, CM_HEAD.length).setValues(rows);
  }
}
function cmMeta_(course) { return parse_(PropertiesService.getScriptProperties().getProperty('cm:' + course), null); }
function cmPutMeta_(course, m) {
  const p = PropertiesService.getScriptProperties();
  if (m) p.setProperty('cm:' + course, JSON.stringify(m)); else p.deleteProperty('cm:' + course);
}
function cmNum_(v) {
  if (v === null || v === undefined || str_(v) === '') return null;
  const n = Number(String(v).replace(',', '.'));
  return isNaN(n) ? NaN : Math.round(n * 100) / 100;
}
function cmRoster_(course) {
  const m = {};
  db_('Roster').rows.forEach(function (r) {
    if (courseOf_(r) === course) m[str_(r.StudentID).toUpperCase()] = { name: str_(r.Name).replace(/^'/, ''), group: str_(r.Group) };
  });
  return m;
}
/** Checks one student's marks against the columns; returns the cleaned list or throws. */
function cmVals_(sid, cols, vals) {
  return cols.map(function (c, j) {
    const v = cmNum_((vals || [])[j]);
    if (v !== null && (isNaN(v) || v < 0 || v > c.max)) throw new Error(sid + ': ' + c.label + ' must be a number from 0 to ' + c.max + '.');
    return v;
  });
}

// TEACHER
function teacherMarksInfo(token, courseId) {
  teacherAuth_(token);
  const course = rosterCourse_(courseId);
  const meta = cmMeta_(course);
  const rows = cmRows_(course);
  const ros = cmRoster_(course), inList = {};
  rows.forEach(function (r) { inList[r.sid] = true; });
  return {
    meta: meta, count: rows.length,
    rows: rows.map(function (r) { const x = ros[r.sid] || {}; return { sid: r.sid, name: x.name || '', group: x.group || '', vals: r.vals, note: r.note }; }),
    others: Object.keys(ros).filter(function (k) { return !inList[k]; }).map(function (k) { return { sid: k, name: ros[k].name, group: ros[k].group }; })
      .sort(function (a, b) { return a.sid < b.sid ? -1 : 1; })
  };
}

/** data = { title, cols: [{label, max}], rows: [{sid, vals: [...]}] }. Replaces this course's marks (notes are kept). */
function teacherSaveMarks(token, courseId, data) {
  teacherAuth_(token);
  const course = rosterCourse_(courseId);
  data = data || {};
  const cols = (data.cols || []).slice(0, 20).map(function (c) {
    return { label: str_(c.label).slice(0, 80), max: cmNum_(c.max) };
  });
  if (!cols.length) throw new Error('The file has no mark columns. Head each one like "Quiz 1 (/5)".');
  cols.forEach(function (c) { if (!c.label || !(c.max > 0)) throw new Error('Every mark column needs a name and a maximum, e.g. "Quiz 1 (/5)".'); });
  const ros = cmRoster_(course);
  const seen = {}, unknown = [], dup = [], keep = [];
  (data.rows || []).slice(0, 1000).forEach(function (r) {
    const sid = str_(r.sid).toUpperCase();
    if (!sid) return;
    if (!ros[sid]) { unknown.push(sid); return; }
    if (seen[sid]) { dup.push(sid); return; }
    seen[sid] = true;
    keep.push({ sid: sid, vals: cmVals_(sid, cols, r.vals) });
  });
  if (!keep.length) throw new Error('None of the Student IDs in the file belong to this course.');
  return withLock_(function () {
    const notes = {};
    cmRows_(course).forEach(function (r) { if (r.note) notes[r.sid] = r.note; });
    keep.forEach(function (r) { r.note = notes[r.sid] || ''; });
    cmWrite_(course, keep);
    const old = cmMeta_(course) || {};
    cmPutMeta_(course, { title: str_(data.title).slice(0, 80) || old.title || 'Course marks', cols: cols, released: !!old.released, updated: Date.now() });
    return { saved: keep.length, unknown: unknown, dup: dup, released: !!old.released };
  });
}

/**
 * Edits on the teacher page. x = { title, rows: [{sid, vals, note}] (changed or added students), remove: [sid] }.
 * Columns stay as uploaded; a student must be on this course's roster.
 */
function teacherUpdateMarks(token, courseId, x) {
  teacherAuth_(token);
  const course = rosterCourse_(courseId);
  x = x || {};
  return withLock_(function () {
    const m = cmMeta_(course);
    if (!m) throw new Error('Upload the marks first.');
    const ros = cmRoster_(course);
    const list = cmRows_(course), at = {};
    list.forEach(function (r, i) { at[r.sid] = i; });
    let changed = 0, added = 0, removed = 0;
    (x.rows || []).slice(0, 1000).forEach(function (r) {
      const sid = str_(r.sid).toUpperCase();
      if (!ros[sid]) throw new Error(sid + ' is not on this course\'s list of students.');
      const row = { sid: sid, vals: cmVals_(sid, m.cols, r.vals), note: str_(r.note).slice(0, CM_NOTE_MAX), at: new Date() };
      if (at[sid] === undefined) { at[sid] = list.length; list.push(row); added++; } else { list[at[sid]] = row; changed++; }
    });
    const gone = {};
    (x.remove || []).forEach(function (s) { s = str_(s).toUpperCase(); if (at[s] !== undefined) { gone[s] = true; removed++; } });
    cmWrite_(course, list.filter(function (r) { return !gone[r.sid]; }));
    if (x.title !== undefined && str_(x.title)) m.title = str_(x.title).slice(0, 80);
    m.updated = Date.now();
    cmPutMeta_(course, m);
    return { changed: changed, added: added, removed: removed, released: !!m.released };
  });
}

function teacherReleaseMarks(token, courseId, on) {
  teacherAuth_(token);
  const course = rosterCourse_(courseId);
  const m = cmMeta_(course);
  if (!m) throw new Error('Upload the marks first.');
  m.released = !!on;
  cmPutMeta_(course, m);
  return { released: m.released };
}

function teacherClearMarks(token, courseId) {
  teacherAuth_(token);
  const course = rosterCourse_(courseId);
  return withLock_(function () {
    if (SpreadsheetApp.getActive().getSheetByName(CM_SHEET)) cmWrite_(course, []);
    cmPutMeta_(course, null);
    return { cleared: true };
  });
}

/** The course's marks as they are now, as an Excel file (same layout as the upload file, so it can be edited and uploaded again). */
function teacherMarksExcel(token, courseId) {
  teacherAuth_(token);
  const course = rosterCourse_(courseId);
  const m = cmMeta_(course);
  if (!m) throw new Error('Upload the marks first.');
  const ros = cmRoster_(course);
  const H = function (t) { return { v: t, s: 1 }; };
  const rows = [[H('Student ID'), H('Name'), H('Group')].concat(m.cols.map(function (c) { return H(c.label + ' (/' + c.max + ')'); }), [H('Note to student')])];
  cmRows_(course).sort(function (a, b) { return a.sid < b.sid ? -1 : 1; }).forEach(function (r) {
    const x = ros[r.sid] || {};
    rows.push([r.sid, x.name || '', x.group || ''].concat(m.cols.map(function (c, j) { return r.vals[j] === null || r.vals[j] === undefined ? '' : r.vals[j]; }), [r.note || '']));
  });
  rows.push([]);
  rows.push([{ v: courseInfo_(course).name + ' · ' + m.title + ' · ' + (m.released ? 'shown to students' : 'hidden from students') + ' · exported ' + fmtFull_(new Date()), s: 2 }]);
  const name = (course + ' - My marks - ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd') + '.xlsx').replace(/[\\\/:*?"<>|]+/g, '-');
  const blob = xlsx_('My marks', rows, [11, 30, 8].concat(m.cols.map(function () { return 14; }), [40]), name, { x: 3, y: 1 });
  return { name: name, mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', b64: Utilities.base64Encode(blob.getBytes()) };
}

// STUDENT: only the signed-in student's own row, only for released courses they are enrolled in
function studentMarks(token) {
  const auth = studentAuth_(token), sid = str_(auth.sid).toUpperCase();
  const enr = enrollments_(auth);
  if (!enr.length) throw new Error('SESSION_EXPIRED');
  const clist = courses_();
  const out = [], done = {};
  enr.forEach(function (r) {
    const course = courseOf_(r);
    if (done[course]) return;
    done[course] = true;
    const info = courseInfo_(course, clist);
    if (!info.active) return;
    const m = cmMeta_(course);
    if (!m || !m.released) return;
    const mine = cmRows_(course).find(function (x) { return x.sid === sid; });
    if (!mine) return;
    out.push({ course: info.name, title: m.title, updated: m.updated, note: mine.note || '',
      items: m.cols.map(function (c, j) { return { label: c.label, max: c.max, v: mine.vals[j] === undefined ? null : mine.vals[j] }; }) });
  });
  return out;
}
