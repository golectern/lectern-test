/** Lectern: announcements, private messages, assignments, phone check-in and shared attendance.
 *  Students only ever add rows, so a whole class can send at the same moment without waiting for one another. */

const CLASS_SHEETS = {
  Notices:     ['ID', 'Kind', 'Course', 'Group', 'SID', 'Title', 'Text', 'Link', 'At', 'Until', 'Vanish', 'Replies'],
  NoticeReads: ['ID', 'SID', 'At'],
  NoticeTalk:  ['ID', 'SID', 'At', 'Kind', 'By', 'Text', 'CID'],
  Tasks:       ['ID', 'Course', 'Group', 'Title', 'Details', 'Link', 'DueAt', 'OutOf', 'Open', 'Late', 'Files', 'At'],
  TaskWork:    ['ID', 'SID', 'At', 'Text', 'Link', 'Files', 'Late'],
  TaskMarks:   ['ID', 'SID', 'Mark', 'Comment', 'Returned', 'At'],
  CheckIns:    ['ID', 'SID', 'At', 'Device']
};
const CHECKIN_SLOT = 60000;                 // the code on the screen changes every minute
const FILE_MB = 10, FILE_MAX = 5;           // for each file; files in one submission
const FILE_OK = /\.(pdf|docx?|pptx?|xlsx?|odt|odp|ods|rtf|txt|csv|jpe?g|png|gif|webp|heic|mp3|m4a|wav|ogg|aac|amr|mp4|mov|3gp|webm|zip)$/i;

/** A sheet of this part. Missing sheets count as empty; make = true creates them. */
function tb_(name, make) {
  const ss = SpreadsheetApp.getActive();
  if (!ss.getSheetByName(name)) {
    if (!make) return { sheet: null, head: CLASS_SHEETS[name], rows: [], name: name };
    const s = ss.insertSheet(name);
    s.getRange(1, 1, 1, CLASS_SHEETS[name].length).setValues([CLASS_SHEETS[name]]).setFontWeight('bold');
    s.setFrozenRows(1);
  } else if (make) {                        // a sheet made by an older version gets its new columns
    const s = ss.getSheetByName(name), n = CLASS_SHEETS[name].length;
    if (s.getLastColumn() < n) s.getRange(1, 1, 1, n).setValues([CLASS_SHEETS[name]]).setFontWeight('bold');
  }
  return db_(name);
}
/** One new row, without a lock: appendRow is safe when many people write at once. */
function add_(name, obj) {
  SpreadsheetApp.getActive().getSheetByName(name).appendRow(CLASS_SHEETS[name].map(function (h) { return obj[h] === undefined ? '' : obj[h]; }));
}
/** Written with a leading quote mark, so that Sheets keeps "1/2" or "=x" as words and never as a date or a sum. */
function long_(s, n) { s = String(s == null ? '' : s).replace(/\r/g, '').trim().slice(0, n); return s ? "'" + s : ''; }
function plain_(s) { return str_(s).replace(/^'(?=[=+\-@])/, ''); }
function link_(s) {
  s = str_(s); if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
  if (!/^https?:\/\/[^\s"'<>]+\.[^\s"'<>]+$/i.test(s) || s.length > 1000) throw new Error('This link is not a web address.');
  return s;
}
/** Deletes the rows of one item, last first: a row that a student adds at the same moment is never touched. */
function drop_(name, id) {
  const T = tb_(name); if (!T.sheet) return;
  T.rows.filter(function (r) { return str_(r.ID) === str_(id); }).map(function (r) { return r._row; }).sort(function (a, b) { return b - a; }).forEach(function (n) { T.sheet.deleteRow(n); });
}
function id_() { return 'c' + Utilities.getUuid().replace(/-/g, '').slice(0, 12); }
function group_(g) { return str_(g).toUpperCase().replace(/\s+/g, '') || 'ALL'; }
function same_(a, b) { return str_(a).toUpperCase() === str_(b).toUpperCase(); }
/** Phones ask only for this stamp, and load the rest when it has changed. */
function stamp_() { PropertiesService.getScriptProperties().setProperty('cw:stamp', String(Date.now())); }
function people_(course, group) {
  const seen = {};
  return db_('Roster').rows.filter(function (r) { return (course === '*' || courseOf_(r) === course) && groupMatch_(group, r.Group); })
    .map(function (r) { return { sid: str_(r.StudentID), name: plain_(r.Name), group: str_(r.Group), course: courseOf_(r) }; })
    .filter(function (p) { const k = (p.sid + '|' + p.name).toUpperCase(); if (course === '*' && seen[k]) return false; seen[k] = true; return true; });
}
/** The student's places in active courses. */
function places_(auth) {
  const cs = courses_(), e = enrollments_(auth);
  if (!e.length) throw new Error('SESSION_EXPIRED');
  return e.filter(function (r) { return courseInfo_(courseOf_(r), cs).active; }).map(function (r) { return { course: courseOf_(r), group: str_(r.Group), name: courseInfo_(courseOf_(r), cs).name }; });
}
function placeFor_(places, row) {
  return places.find(function (p) { return (str_(row.Course) === '*' || p.course === courseOf_(row)) && groupMatch_(row.Group, p.group); }) || null;
}

// ── Announcements and private messages ──
function teacherNotices(token, course) {
  teacherAuth_(token);
  const reads = {}; tb_('NoticeReads').rows.forEach(function (r) { (reads[str_(r.ID)] = reads[str_(r.ID)] || {})[str_(r.SID).toUpperCase()] = time_(r.At); });
  const talk = {}; tb_('NoticeTalk').rows.forEach(function (r) { (talk[str_(r.ID)] = talk[str_(r.ID)] || []).push(r); });
  const names = {}; db_('Roster').rows.map(function (r) { return { course: courseOf_(r), sid: str_(r.StudentID), name: plain_(r.Name) }; }).forEach(function (p) { names[p.course + '|' + p.sid.toUpperCase()] = p.name; });
  return tb_('Notices').rows.filter(function (n) { return str_(n.Course) === '*' || same_(n.Course, course); }).map(function (n) {
    const id = str_(n.ID), got = reads[id] || {}, one = str_(n.Kind) === 'one', to = one ? [] : people_(str_(n.Course) === '*' ? '*' : courseOf_(n), n.Group);
    return { id: id, one: one, course: str_(n.Course), group: str_(n.Group), sid: str_(n.SID), name: one ? names[courseOf_(n) + '|' + str_(n.SID).toUpperCase()] || str_(n.SID) : '',
      title: plain_(n.Title), text: plain_(n.Text), link: str_(n.Link), at: time_(n.At), until: time_(n.Until), vanish: str_(n.Vanish),
      total: one ? 1 : to.length, read: one ? (got[str_(n.SID).toUpperCase()] ? 1 : 0) : to.filter(function (p) { return got[p.sid.toUpperCase()]; }).length,
      readAt: one ? got[str_(n.SID).toUpperCase()] || null : null, replies: str_(n.Replies), talk: (talk[id] || []).length,
      said: (talk[id] || []).filter(function (r) { return str_(r.By) === 'student'; }).map(function (r) { return time_(r.At); }).slice(-300) };
  }).sort(function (a, b) { return b.at - a.at; });
}
function teacherNoticeReads(token, id) {
  teacherAuth_(token);
  const n = tb_('Notices').rows.find(function (r) { return str_(r.ID) === str_(id); }); if (!n) throw new Error('This message was deleted.');
  const got = {}; tb_('NoticeReads').rows.forEach(function (r) { if (str_(r.ID) === str_(id)) got[str_(r.SID).toUpperCase()] = true; });
  return people_(str_(n.Course) === '*' ? '*' : courseOf_(n), n.Group).map(function (p) { return { name: p.name, sid: p.sid, read: !!got[p.sid.toUpperCase()] }; });
}
/** x.sids: one private message for each student. Without it: an announcement for the course (or '*', every course). */
function teacherSendNotice(token, x) {
  teacherAuth_(token); x = x || {};
  const text = long_(x.text, 4000), title = long_(x.title, 120), course = str_(x.course).toUpperCase(), sids = Array.isArray(x.sids) ? x.sids.slice(0, 300) : null;
  if (!text) throw new Error('Write the message first.');
  if (!course) throw new Error('Choose a course first.');
  if (sids && !sids.length) throw new Error('Choose at least one student.');
  const until = Number(x.until) || '', base = { Course: course, Title: title, Text: text, Link: link_(x.link), At: Date.now(), Until: until, Vanish: /^(read|day)$/.test(x.vanish) ? x.vanish : '', Replies: replies_(x.replies, !!sids) };
  return withLock_(function () {
    ['NoticeReads', 'NoticeTalk', 'Notices'].forEach(function (n) { tb_(n, true); });
    if (sids) {
      const known = people_(course, 'ALL');
      sids.forEach(function (sid) { if (known.some(function (p) { return same_(p.sid, sid); })) add_('Notices', Object.assign({}, base, { ID: id_(), Kind: 'one', Group: 'ALL', SID: str_(sid) })); });
    } else add_('Notices', Object.assign({}, base, { ID: id_(), Kind: 'all', Group: group_(x.group) }));
    stamp_();
    return { ok: true };
  });
}
function teacherEditNotice(token, id, x) {
  teacherAuth_(token); x = x || {};
  const text = long_(x.text, 4000); if (!text) throw new Error('Write the message first.');
  return withLock_(function () {
    tb_('NoticeTalk', true);
    const T = tb_('Notices', true), n = T.rows.find(function (r) { return str_(r.ID) === str_(id); }); if (!n) throw new Error('This message was deleted.');
    if (x.replies !== undefined && x.replies !== null) n.Replies = replies_(x.replies, str_(n.Kind) === 'one');
    n.Text = text; n.Title = long_(x.title, 120); n.Link = link_(x.link); n.Until = Number(x.until) || ''; n.Vanish = /^(read|day)$/.test(x.vanish) ? x.vanish : '';
    writeRow_(T, n); stamp_(); return { ok: true };
  });
}
function teacherDeleteNotice(token, id) {
  teacherAuth_(token);
  return withLock_(function () {
    ['Notices', 'NoticeReads', 'NoticeTalk'].forEach(function (s) { drop_(s, id); });
    stamp_(); return { ok: true };
  });
}
/** Who may answer: '' nobody, 'private' only to the teacher, 'class' for everyone to see, 'both' the student chooses. */
function replies_(v, one) { v = str_(v); return one ? (v ? 'private' : '') : /^(private|class|both)$/.test(v) ? v : ''; }
/** For one student: when each message was first and last opened, and when the teacher last answered in private. */
function seen_(sid) {
  const o = {}, at = function (id) { return o[id] = o[id] || { first: 0, last: 0, answer: 0 }; };
  tb_('NoticeReads').rows.forEach(function (r) { if (same_(r.SID, sid)) { const x = at(str_(r.ID)), t = time_(r.At); x.first = x.first ? Math.min(x.first, t) : t; x.last = Math.max(x.last, t); } });
  tb_('NoticeTalk').rows.forEach(function (r) { if (same_(r.SID, sid) && str_(r.By) === 'teacher' && str_(r.Kind) === 'private') { const x = at(str_(r.ID)); x.answer = Math.max(x.answer, time_(r.At)); } });
  return o;
}
/** A message that disappears comes back only when the teacher has answered since it was last opened. */
function gone_(n, x, grace) {
  const v = str_(n.Vanish), now = Date.now();
  return !!x.last && x.answer <= x.last && ((v === 'read' && now >= x.last + grace) || (v === 'day' && now > x.last + 864e5));
}
/** What this student may see now. Private and disappearing messages come without their text until they are opened. */
function noticesFor_(auth, places) {
  const mine = seen_(auth.sid), now = Date.now();
  return tb_('Notices').rows.map(function (n) {
    const p = placeFor_(places, n), one = str_(n.Kind) === 'one', x = mine[str_(n.ID)] || { first: 0, last: 0, answer: 0 }, until = time_(n.Until), v = str_(n.Vanish);
    if (!p || (one && !same_(n.SID, auth.sid)) || (until && now > until) || gone_(n, x, 0)) return null;
    const closed = one || !!v, answered = !!x.last && x.answer > x.last;
    return { id: str_(n.ID), one: one, course: str_(n.Course) === '*' ? '' : p.name, title: (closed && !x.last) || (v && answered) ? '' : plain_(n.Title), text: closed ? '' : plain_(n.Text), link: closed ? '' : str_(n.Link), at: answered ? x.answer : time_(n.At), read: !!x.last && !answered, answered: answered, vanish: v, replies: str_(n.Replies) };
  }).filter(Boolean).sort(function (a, b) { return b.at - a.at; }).slice(0, 40);
}
/** The message, if this student may see it. */
function myNotice_(auth, id) {
  const n = tb_('Notices').rows.find(function (r) { return str_(r.ID) === str_(id); });
  if (!n || !placeFor_(places_(auth), n) || (str_(n.Kind) === 'one' && !same_(n.SID, auth.sid)) || (time_(n.Until) && Date.now() > time_(n.Until))) throw new Error('This message is no longer available.');
  return n;
}
function studentOpenNotice(token, id) {
  const auth = studentAuth_(token), n = myNotice_(auth, id), x = seen_(auth.sid)[str_(id)] || { first: 0, last: 0, answer: 0 }, v = str_(n.Vanish), now = Date.now();
  // two minutes of patience, so a lost connection never swallows a message that was not seen
  if (gone_(n, x, 120000)) throw new Error('This message is no longer available.');
  const lost = !!x.first && ((v === 'read' && (now > x.first + 120000 || x.answer > x.first)) || (v === 'day' && now > x.first + 864e5));     // only the teacher's answer is left
  if (!x.last || x.answer > x.last) add_('NoticeReads', { ID: str_(id), SID: auth.sid, At: now });
  return { title: lost ? '' : plain_(n.Title), text: lost ? '' : plain_(n.Text), link: lost ? '' : str_(n.Link), at: time_(n.At), one: str_(n.Kind) === 'one', vanish: v, replies: str_(n.Replies), talk: talkFor_(auth, n) };
}

// ── Replies and comments ──
function namesOf_(n) { const o = {}; people_(str_(n.Course) === '*' ? '*' : courseOf_(n), 'ALL').forEach(function (p) { o[p.sid.toUpperCase()] = p.name; }); return o; }
/** A student sees the class comments, and only their own private replies. */
function talkFor_(auth, n) {
  const open = /^(class|both)$/.test(str_(n.Replies)), rows = tb_('NoticeTalk').rows.filter(function (r) { return str_(r.ID) === str_(n.ID) && (str_(r.Kind) === 'class' ? open : same_(r.SID, auth.sid)); });
  if (!rows.length) return [];
  const names = namesOf_(n);
  return rows.map(function (r) {
    const t = str_(r.By) === 'teacher', me = !t && same_(r.SID, auth.sid);
    return { who: t ? 'teacher' : me ? 'me' : 'class', name: t || me ? '' : names[str_(r.SID).toUpperCase()] || 'Student', kind: str_(r.Kind), at: time_(r.At), text: plain_(r.Text) };
  }).sort(function (a, b) { return a.at - b.at; }).slice(-200);
}
function studentReplyNotice(token, id, x) {
  const auth = studentAuth_(token), n = myNotice_(auth, id), c = cache_(), me = auth.sid.toUpperCase(); x = x || {};
  const kind = x.kind === 'class' ? 'class' : 'private', may = str_(n.Replies), text = long_(x.text, 1500), key = 'tk:' + me + ':' + str_(x.key).slice(0, 40);
  if (may !== kind && may !== 'both') throw new Error('Your teacher has closed the replies.');
  if (!text) throw new Error('Write something first.');
  if (!(x.key && c.get(key))) {                                   // the same reply, sent again after a lost connection, is kept once
    const count = Number(c.get('tn:' + me) || 0); if (count >= 20) throw new Error('Please wait a few minutes before you write again.');
    add_('NoticeTalk', { ID: str_(id), SID: auth.sid, At: Date.now(), Kind: kind, By: 'student', Text: text, CID: id_() });
    c.put('tn:' + me, String(count + 1), 600); if (x.key) c.put(key, '1', 3600);
  }
  return talkFor_(auth, n);
}
function teacherNoticeTalk(token, id) {
  teacherAuth_(token);
  const n = tb_('Notices').rows.find(function (r) { return str_(r.ID) === str_(id); }); if (!n) throw new Error('This message was deleted.');
  const names = namesOf_(n);
  return tb_('NoticeTalk').rows.filter(function (r) { return str_(r.ID) === str_(id); }).map(function (r) {
    return { cid: str_(r.CID), sid: str_(r.SID), name: names[str_(r.SID).toUpperCase()] || str_(r.SID), kind: str_(r.Kind), by: str_(r.By), at: time_(r.At), text: plain_(r.Text) };
  }).sort(function (a, b) { return a.at - b.at; });
}
/** With x.sid: a private answer to that student. Without it: a comment that the class can see. */
function teacherReplyNotice(token, id, x) {
  teacherAuth_(token); x = x || {};
  const text = long_(x.text, 1500); if (!text) throw new Error('Write something first.');
  return withLock_(function () {
    tb_('NoticeTalk', true);
    const n = tb_('Notices').rows.find(function (r) { return str_(r.ID) === str_(id); }); if (!n) throw new Error('This message was deleted.');
    const one = str_(n.Kind) === 'one', sid = one ? str_(n.SID) : str_(x.sid);
    if (!sid && !/^(class|both)$/.test(str_(n.Replies))) throw new Error('Class comments are switched off for this announcement.');
    add_('NoticeTalk', { ID: str_(id), SID: sid, At: Date.now(), Kind: sid ? 'private' : 'class', By: 'teacher', Text: text, CID: id_() });
    stamp_(); return { ok: true };
  });
}
function teacherDeleteTalk(token, cid) {
  teacherAuth_(token);
  return withLock_(function () {
    const T = tb_('NoticeTalk'), r = T.rows.find(function (x) { return str_(cid) && str_(x.CID) === str_(cid); }); if (r) T.sheet.deleteRow(r._row);
    stamp_(); return { ok: true };
  });
}

// ── Assignments ──
function task_(id) { const t = tb_('Tasks').rows.find(function (r) { return str_(r.ID) === str_(id); }); if (!t) throw new Error('This assignment was deleted.'); return t; }
function taskOut_(t) {
  return { id: str_(t.ID), course: courseOf_(t), group: str_(t.Group), title: plain_(t.Title), details: plain_(t.Details), link: str_(t.Link), due: time_(t.DueAt), outOf: num_(t.OutOf, null), open: bool_(t.Open), late: bool_(t.Late), files: bool_(t.Files), at: time_(t.At) };
}
/** The newest submission of each student. */
function works_(id) { const o = {}; tb_('TaskWork').rows.forEach(function (w) { if (str_(w.ID) === str_(id)) { const k = str_(w.SID).toUpperCase(); if (!o[k] || time_(w.At) >= time_(o[k].At)) o[k] = w; } }); return o; }
function marks_(id) { const o = {}; tb_('TaskMarks').rows.forEach(function (m) { if (str_(m.ID) === str_(id)) o[str_(m.SID).toUpperCase()] = m; }); return o; }
function workOut_(w) { return w ? { at: time_(w.At), late: bool_(w.Late), text: plain_(w.Text), link: str_(w.Link), files: parse_(w.Files, []) } : null; }

function teacherTasks(token, course) {
  teacherAuth_(token);
  return tb_('Tasks').rows.filter(function (t) { return same_(t.Course, course); }).map(function (t) {
    const o = taskOut_(t), w = works_(o.id), m = marks_(o.id), who = people_(o.course, o.group);
    o.total = who.length; o.sent = who.filter(function (p) { return w[p.sid.toUpperCase()]; }).length;
    o.toMark = who.filter(function (p) { const k = p.sid.toUpperCase(); return w[k] && !(m[k] && (str_(m[k].Mark) !== '' || str_(m[k].Comment))); }).length;
    return o;
  }).sort(function (a, b) { return b.at - a.at; });
}
function teacherSaveTask(token, x) {
  teacherAuth_(token); x = x || {};
  const title = long_(x.title, 150), course = str_(x.course).toUpperCase(), outOf = str_(x.outOf) === '' ? '' : Number(x.outOf);
  if (!title) throw new Error('Enter a title.');
  if (!course) throw new Error('Choose a course first.');
  if (outOf !== '' && !(outOf > 0 && outOf <= 1000)) throw new Error('Marks: 1 to 1000, or leave it empty.');
  const v = { Title: title, Details: long_(x.details, 6000), Link: link_(x.link), Group: group_(x.group), DueAt: Number(x.due) || '', OutOf: outOf, Open: !!x.open, Late: !!x.late, Files: !!x.files };
  return withLock_(function () {
    ['TaskWork', 'TaskMarks'].forEach(function (s) { tb_(s, true); });
    const T = tb_('Tasks', true), old = x.id && T.rows.find(function (r) { return str_(r.ID) === str_(x.id); });
    if (x.id && !old) throw new Error('This assignment was deleted.');
    if (old) writeRow_(T, Object.assign(old, v)); else { v.ID = id_(); v.Course = course; v.At = Date.now(); add_('Tasks', v); }
    stamp_(); return { id: old ? str_(old.ID) : v.ID };
  });
}
function teacherDeleteTask(token, id) {
  teacherAuth_(token);
  return withLock_(function () {
    tb_('TaskWork').rows.forEach(function (w) { if (str_(w.ID) === str_(id)) parse_(w.Files, []).forEach(function (f) { try { DriveApp.getFileById(f.fid).setTrashed(true); } catch (e) { /* already gone */ } }); });
    ['Tasks', 'TaskWork', 'TaskMarks'].forEach(function (s) { drop_(s, id); });
    stamp_(); return { ok: true };
  });
}
function teacherTaskWork(token, id) {
  teacherAuth_(token);
  const t = taskOut_(task_(id)), w = works_(id), m = marks_(id);
  return { task: t, rows: people_(t.course, t.group).map(function (p) {
    const k = p.sid.toUpperCase(), mk = m[k];
    return Object.assign(p, { work: workOut_(w[k]), mark: mk && str_(mk.Mark) !== '' ? Number(mk.Mark) : null, comment: mk ? plain_(mk.Comment) : '', returned: !!(mk && bool_(mk.Returned)) });
  }) };
}
/** list: [{ sid, mark, comment }]. Marks stay hidden from students until they are returned. */
function teacherSaveTaskMarks(token, id, list, giveBack) {
  teacherAuth_(token);
  const t = taskOut_(task_(id));
  return withLock_(function () {
    const T = tb_('TaskMarks', true); let n = 0;
    (list || []).slice(0, 400).forEach(function (x) {
      const mark = str_(x.mark) === '' ? '' : Math.round(Number(x.mark) * 100) / 100;
      if (mark !== '' && (isNaN(mark) || mark < 0 || (t.outOf && mark > t.outOf))) throw new Error('The mark for ' + str_(x.sid) + ' must be from 0' + (t.outOf ? ' to ' + t.outOf : '') + '.');
      const old = T.rows.find(function (r) { return str_(r.ID) === str_(id) && same_(r.SID, x.sid); }), v = { Mark: mark, Comment: long_(x.comment, 2000), At: Date.now() };
      if (giveBack !== undefined && giveBack !== null) v.Returned = !!giveBack;
      if (old) writeRow_(T, Object.assign(old, v)); else { const row = Object.assign({ ID: str_(id), SID: str_(x.sid), Returned: false }, v); appendRow_(T, row); }
      n++;
    });
    if (giveBack !== undefined && giveBack !== null) stamp_();
    return { count: n };
  });
}
/** A private reminder to everyone who has not sent this assignment. */
function teacherRemindTask(token, id) {
  teacherAuth_(token);
  const t = taskOut_(task_(id)), w = works_(id), late = people_(t.course, t.group).filter(function (p) { return !w[p.sid.toUpperCase()]; });
  if (!late.length) return { count: 0 };
  teacherSendNotice(token, { course: t.course, sids: late.map(function (p) { return p.sid; }), title: 'Reminder', text: 'You have not sent this assignment yet: ' + t.title, until: Date.now() + 14 * 864e5 });
  return { count: late.length };
}
/** Students' files go to one private folder in your own Drive. */
function folder_() {
  const p = PropertiesService.getScriptProperties(), id = p.getProperty('cw:folder');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* deleted: a new one is made */ } }
  const f = DriveApp.createFolder('Lectern submissions'); p.setProperty('cw:folder', f.getId()); return f;
}
function fileOut_(fid) { const b = DriveApp.getFileById(fid).getBlob(); return { b64: Utilities.base64Encode(b.getBytes()) }; }
function teacherTaskFile(token, id, sid, fid) {
  teacherAuth_(token);
  let f = null; tb_('TaskWork').rows.forEach(function (w) { if (str_(w.ID) === str_(id) && same_(w.SID, sid)) parse_(w.Files, []).forEach(function (x) { if (x.fid === fid) f = x; }); });
  if (!f) throw new Error('This file was not found.');
  return Object.assign({ fid: fid, name: f.name, type: f.type }, fileOut_(fid));
}

function tasksFor_(auth, places) {
  return tb_('Tasks').rows.filter(function (t) { return bool_(t.Open) && placeFor_(places, t); }).map(function (t) {
    const o = taskOut_(t), k = auth.sid.toUpperCase(), w = works_(o.id)[k], m = marks_(o.id)[k], back = !!(m && bool_(m.Returned));
    return { id: o.id, course: placeFor_(places, t).name, title: o.title, details: o.details, link: o.link, due: o.due, outOf: o.outOf, late: o.late, files: o.files, work: workOut_(w),
      returned: back, mark: back && str_(m.Mark) !== '' ? Number(m.Mark) : null, comment: back ? plain_(m.Comment) : '' };
  }).sort(function (a, b) { return (a.due || 9e15) - (b.due || 9e15); });
}
/** An assignment this student may still send. */
function openTask_(auth, id) {
  const t = task_(id), o = taskOut_(t), m = marks_(id)[auth.sid.toUpperCase()];
  if (!o.open || !placeFor_(places_(auth), t)) throw new Error('This assignment is not open for you.');
  if (m && bool_(m.Returned)) throw new Error('Your teacher has already returned this work.');
  if (o.due && Date.now() > o.due + 60000 && !o.late) throw new Error('The time for this assignment is over.');
  return o;
}
function studentUploadFile(token, id, x) {
  const auth = studentAuth_(token), o = openTask_(auth, id); x = x || {};
  const name = str_(x.name).replace(/[\\\/:*?"<>|\u0000-\u001f]/g, ' ').slice(-120), b64 = String(x.b64 || ''), key = 'up:' + auth.sid.toUpperCase() + ':' + str_(x.key).slice(0, 40);
  if (!o.files) throw new Error('This assignment does not take files.');
  if (!FILE_OK.test(name)) throw new Error('This type of file is not accepted. Use PDF, Word, a picture, audio or video.');
  if (b64.length > FILE_MB * 1048576 * 4 / 3 + 8) throw new Error('This file is larger than ' + FILE_MB + ' MB.');
  const had = parse_(cache_().get(key), null); if (had && x.key) return had;                       // the same upload, sent again after a lost connection
  const blob = Utilities.newBlob(Utilities.base64Decode(b64), str_(x.type) || 'application/octet-stream', auth.sid + ' - ' + name);
  const f = folder_().createFile(blob), out = { fid: f.getId(), name: name, type: str_(x.type), size: Math.round(b64.length * 3 / 4) };
  if (x.key) cache_().put(key, JSON.stringify(out), CACHE_SEC);
  cache_().put('uf:' + out.fid, auth.sid.toUpperCase() + '|' + str_(id), CACHE_SEC);
  return out;
}
function studentSendTask(token, id, x) {
  const auth = studentAuth_(token), o = openTask_(auth, id), old = workOut_(works_(id)[auth.sid.toUpperCase()]); x = x || {};
  const text = long_(x.text, 20000), link = link_(x.link), files = (Array.isArray(x.files) && o.files ? x.files : []).slice(0, FILE_MAX).filter(function (f) {
    return f && (cache_().get('uf:' + f.fid) === auth.sid.toUpperCase() + '|' + str_(id) || (old && old.files.some(function (y) { return y.fid === f.fid; })));
  }).map(function (f) { return { fid: str_(f.fid), name: str_(f.name).slice(-120), type: str_(f.type).slice(0, 100), size: Number(f.size) || 0 }; });
  if (!text && !link && !files.length) throw new Error('Write something, add a link or add a file first.');
  add_('TaskWork', { ID: str_(id), SID: auth.sid, At: Date.now(), Text: text, Link: link, Files: files.length ? JSON.stringify(files) : '', Late: !!(o.due && Date.now() > o.due + 60000) });
  return { ok: true };
}

// ── Check-in: students confirm on their own phones that they are in the room ──
function checkin_() { return parse_(PropertiesService.getScriptProperties().getProperty('cw:checkin'), null); }
/** The four digits shown on the screen during one time slot. js/checkin.js works them out in the same way. */
function checkinCode_(seed, slot) { let h = 2166136261; const s = seed + ':' + slot; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; return String((h >>> 0) % 10000).padStart(4, '0'); }
function teacherStartCheckin(token, x) {
  teacherAuth_(token); x = x || {};
  const course = str_(x.course).toUpperCase(); if (!course) throw new Error('Choose a course first.');
  tb_('CheckIns', true);
  const now = Date.now(), c = { id: id_(), course: course, group: group_(x.group), date: str_(x.date).slice(0, 10), code: x.code !== false, seed: Utilities.getUuid(), at: now, until: now + Math.max(1, Math.min(180, Number(x.minutes) || 5)) * 60000 };
  PropertiesService.getScriptProperties().setProperty('cw:checkin', JSON.stringify(c)); stamp_();
  return Object.assign({ now: now, slot: CHECKIN_SLOT }, c);
}
function teacherExtendCheckin(token, id, minutes) {
  teacherAuth_(token);
  const c = checkin_(); if (!c || c.id !== id || c.until < Date.now()) throw new Error('Check-in is closed.');
  c.until += Math.max(1, Math.min(30, Number(minutes) || 2)) * 60000; PropertiesService.getScriptProperties().setProperty('cw:checkin', JSON.stringify(c)); stamp_();
  return { until: c.until };
}
function teacherStopCheckin(token, id) {
  teacherAuth_(token);
  const c = checkin_(); if (c && c.id === id && c.until > Date.now()) { c.until = Date.now(); PropertiesService.getScriptProperties().setProperty('cw:checkin', JSON.stringify(c)); stamp_(); }
  return teacherCheckinStatus(token, id);
}
function teacherCheckinStatus(token, id) {
  teacherAuth_(token);
  const c = checkin_(), seen = {}, now = Date.now();
  const list = tb_('CheckIns').rows.filter(function (r) { const k = str_(r.SID).toUpperCase(); if (str_(r.ID) !== str_(id) || seen[k]) return false; seen[k] = true; return true; })
    .map(function (r) { return { sid: str_(r.SID), at: time_(r.At), device: str_(r.Device) }; });
  return { now: now, open: !!(c && c.id === id && c.until > now), until: c && c.id === id ? c.until : 0, list: list };
}
function checkinFor_(auth, places) {
  const c = checkin_(); if (!c || c.until <= Date.now()) return null;
  const p = placeFor_(places, { Course: c.course, Group: c.group }); if (!p) return null;
  return { id: c.id, course: p.name, code: c.code, until: c.until, left: c.until - Date.now(), done: cache_().get('ci:' + c.id + ':' + auth.sid.toUpperCase()) === '1' };
}
function studentCheckin(token, id, code, device) {
  const auth = studentAuth_(token), c = checkin_(), now = Date.now(), k = 'ci:' + str_(id) + ':' + auth.sid.toUpperCase();
  if (cache_().get(k) === '1') return { ok: true };
  if (!c || c.id !== str_(id) || c.until <= now) throw new Error('Check-in is closed.');
  if (!placeFor_(places_(auth), { Course: c.course, Group: c.group })) throw new Error('This check-in is for another class.');
  if (c.code) {
    const fail = throttle_('ci:' + auth.sid.toUpperCase(), 12), slot = Math.floor(now / CHECKIN_SLOT), typed = str_(code).replace(/\D/g, '');
    if (![0, 1].some(function (b) { return checkinCode_(c.seed, slot - b) === typed; })) { fail(); throw new Error('This code is not correct or has changed. Type the code on the screen now.'); }
  }
  add_('CheckIns', { ID: c.id, SID: auth.sid, At: now, Device: str_(device).replace(/[^\w-]/g, '').slice(0, 40) });
  cache_().put(k, '1', CACHE_SEC);
  return { ok: true };
}

// ── A student's own attendance, only while the teacher shares it ──
/** data: { studentId: [classes held, present, late, absent, excused] }; null stops sharing. */
function teacherShareAttendance(token, course, data) {
  teacherAuth_(token);
  const p = PropertiesService.getScriptProperties(), k = 'cw:att:' + str_(course).toUpperCase(), s = data ? JSON.stringify(data) : '';
  if (s.length > 8800) throw new Error('This class is too large to share attendance.');
  if ((p.getProperty(k) || '') === s) return { ok: true };
  if (s) p.setProperty(k, s); else p.deleteProperty(k);
  stamp_(); return { ok: true };
}

// ── "Join now": the live class that is open at this moment ──
const LIVE_MS = 10 * 60000;                 // the teacher's page renews it every few minutes, so a closed computer ends it
function live_() { const l = parse_(PropertiesService.getScriptProperties().getProperty('cw:live'), null); return l && l.until > Date.now() ? l : null; }
/** x: { course (or '*'), code, key }. An empty code closes it, but only for the page that opened it. */
function teacherSetLive(token, x) {
  teacherAuth_(token); x = x || {};
  const p = PropertiesService.getScriptProperties(), old = live_(), code = str_(x.code).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8), course = str_(x.course).toUpperCase() || '*', key = str_(x.key).slice(0, 40);
  if (!code) { if (old && old.key === key) { p.deleteProperty('cw:live'); stamp_(); } return { ok: true }; }
  p.setProperty('cw:live', JSON.stringify({ code: code, course: course, key: key, until: Date.now() + LIVE_MS }));
  if (!old || old.code !== code || old.course !== course) stamp_();
  return { ok: true };
}
function liveFor_(places) { const l = live_(), p = l && placeFor_(places, { Course: l.course, Group: 'ALL' }); return p ? { code: l.code, course: l.course === '*' ? '' : p.name, left: l.until - Date.now() } : null; }

// ── The student's home page ──
function studentPing(token) { studentAuth_(token); return PropertiesService.getScriptProperties().getProperty('cw:stamp') || '0'; }
function studentClass(token) {
  const auth = studentAuth_(token), places = places_(auth), p = PropertiesService.getScriptProperties();
  return { stamp: p.getProperty('cw:stamp') || '0', courses: places.map(function (x) { return { id: x.course, name: x.name }; }), notices: noticesFor_(auth, places), tasks: tasksFor_(auth, places), checkin: checkinFor_(auth, places), live: liveFor_(places),
    attendance: places.map(function (x) { const a = parse_(p.getProperty('cw:att:' + x.course), {})[auth.sid.toUpperCase()]; return a ? { course: x.name, v: a } : null; }).filter(Boolean) };
}
