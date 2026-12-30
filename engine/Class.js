/** Lectern: announcements, private messages, assignments, phone check-in and shared attendance.
 *  Students only ever add rows, so a whole class can send at the same moment without waiting for one another. */

const CLASS_SHEETS = {
  Notices:     ['ID', 'Kind', 'Course', 'Group', 'SID', 'Title', 'Text', 'Link', 'At', 'Until', 'Vanish', 'Replies', 'ShowAt'],
  NoticeReads: ['ID', 'SID', 'At'],
  NoticeTalk:  ['ID', 'SID', 'At', 'Kind', 'By', 'Text', 'CID'],
  Tasks:       ['ID', 'Course', 'Group', 'Title', 'Details', 'Link', 'DueAt', 'OutOf', 'Open', 'Late', 'Files', 'At', 'Rubric', 'ShowAt'],
  TaskWork:    ['ID', 'SID', 'At', 'Text', 'Link', 'Files', 'Late'],
  TaskMarks:   ['ID', 'SID', 'Mark', 'Comment', 'Returned', 'At', 'Parts'],
  CheckIns:    ['ID', 'SID', 'At', 'Device'],
  Exits:       ['ID', 'Course', 'Group', 'Q1', 'Q2', 'At', 'Until'],
  ExitAnswers: ['ID', 'SID', 'At', 'A1', 'A2'],
  WordSets:    ['ID', 'Course', 'Group', 'Title', 'Words', 'Open', 'At'],
  WordWork:    ['ID', 'SID', 'At', 'CID', 'Right', 'Wrong'],
  WordPlan:    ['SID', 'At', 'Goal', 'Topic', 'Tz', 'Day', 'Remind', 'Endpoint', 'P256', 'Auth']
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
/** The stamp also changes by itself at the moment when something planned appears. */
function stampNow_() {
  const p = PropertiesService.getScriptProperties(), now = Date.now();
  return String(plans_().reduce(function (m, t) { return t <= now ? Math.max(m, t) : m; }, Number(p.getProperty('cw:stamp')) || 0));
}

// ── Plan for later: ShowAt is the moment when students see an announcement, a message or an assignment ──
function plans_() { return parse_(PropertiesService.getScriptProperties().getProperty('cw:plan'), []); }
function waiting_(r) { const t = time_(r.ShowAt); return t !== null && t > Date.now(); }
/** Asked by the page before it plans anything, so that an older script never publishes a planned post at once. */
function teacherPlanReady(token) { teacherAuth_(token); return { ok: true }; }
/** Returns the time as a number, or '' for now. */
function showAt_(v, end, what) {
  const t = Number(v) || 0; if (t <= Date.now()) return '';
  if (t > Date.now() + 366 * 864e5) throw new Error('Choose a day within the next year.');
  if (end && Number(end) <= t) throw new Error(what);
  return t;
}
/** Call inside a lock. Remembers the moment; one that is no longer needed does no harm. */
function plan_(t) {
  if (!t) return;
  const l = plans_().filter(function (x) { return x > Date.now() - 864e5 && x !== t; }).concat(t).sort(function (a, b) { return a - b; });
  if (l.length > 400) throw new Error('Too many things are planned. Wait until some of them have appeared.');
  PropertiesService.getScriptProperties().setProperty('cw:plan', JSON.stringify(l));
}
/** A notification to the phones of these students. If it fails, the work itself is already saved. */
function tell_(course, group, text) {
  if (typeof pushTo_ !== 'function') return;
  try { if (pushTab_('Push').rows.length) pushTo_(pushClass_(course, group), course, text); } catch (e) { console.warn('push', String(e)); }
}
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
      readAt: one ? got[str_(n.SID).toUpperCase()] || null : null, replies: str_(n.Replies), show: waiting_(n) ? time_(n.ShowAt) : null, talk: (talk[id] || []).length,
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
  const until = Number(x.until) || '', show = showAt_(x.show, until, 'The removal date must be after the day students see it.'), base = { Course: course, Title: title, Text: text, Link: link_(x.link), At: show || Date.now(), ShowAt: show, Until: until, Vanish: /^(read|day)$/.test(x.vanish) ? x.vanish : '', Replies: replies_(x.replies, !!sids) };
  return withLock_(function () {
    ['NoticeReads', 'NoticeTalk', 'Notices'].forEach(function (n) { tb_(n, true); });
    if (sids) {
      const known = people_(course, 'ALL');
      sids.forEach(function (sid) { if (known.some(function (p) { return same_(p.sid, sid); })) add_('Notices', Object.assign({}, base, { ID: id_(), Kind: 'one', Group: 'ALL', SID: str_(sid) })); });
    } else add_('Notices', Object.assign({}, base, { ID: id_(), Kind: 'all', Group: group_(x.group) }));
    plan_(show); stamp_();
    return { ok: true, planned: !!show };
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
    const was = waiting_(n);                                        // only a message that nobody has seen yet can get another time
    if (was) {
      n.ShowAt = showAt_(x.show === undefined ? time_(n.ShowAt) : x.show, n.Until, 'The removal date must be after the day students see it.');
      n.At = n.ShowAt || Date.now(); plan_(n.ShowAt);
    }
    writeRow_(T, n); stamp_(); return { ok: true, shown: was && !n.ShowAt };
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
  const o = {}, at = function (id) { return o[id] = o[id] || { first: 0, last: 0, answer: 0, talk: 0 }; };
  tb_('NoticeReads').rows.forEach(function (r) { if (same_(r.SID, sid)) { const x = at(str_(r.ID)), t = time_(r.At); x.first = x.first ? Math.min(x.first, t) : t; x.last = Math.max(x.last, t); } });
  tb_('NoticeTalk').rows.forEach(function (r) { if (same_(r.SID, sid) && str_(r.Kind) === 'private') { const x = at(str_(r.ID)); x.talk = Math.max(x.talk, time_(r.At)); if (str_(r.By) === 'teacher') x.answer = Math.max(x.answer, time_(r.At)); } });
  return o;
}
/** A message that disappears comes back only when the teacher has answered since it was last opened. */
function gone_(n, x, grace) {
  const v = str_(n.Vanish), now = Date.now();
  return !!x.last && x.answer <= x.last && ((v === 'read' && now >= x.last + grace) || (v === 'day' && now > x.last + 864e5));
}
/** What this student may see now. Private and disappearing messages come without their text until they are opened. */
function noticesFor_(auth, places, mine) {
  const now = Date.now();
  return tb_('Notices').rows.map(function (n) {
    const p = placeFor_(places, n), one = str_(n.Kind) === 'one', x = mine[str_(n.ID)] || { first: 0, last: 0, answer: 0 }, until = time_(n.Until), v = str_(n.Vanish);
    if (!p || (one && !same_(n.SID, auth.sid)) || (until && now > until) || waiting_(n) || gone_(n, x, 0)) return null;
    const closed = one || !!v, answered = !!x.last && x.answer > x.last;
    return { id: str_(n.ID), one: one, course: str_(n.Course) === '*' ? '' : p.name, title: (closed && !x.last) || (v && answered) ? '' : plain_(n.Title), text: closed ? '' : plain_(n.Text), link: closed ? '' : str_(n.Link), at: answered ? x.answer : time_(n.At), read: !!x.last && !answered, answered: answered, vanish: v, replies: str_(n.Replies) };
  }).filter(Boolean).sort(function (a, b) { return b.at - a.at; }).slice(0, 40);
}
/** The message, if this student may see it. */
function myNotice_(auth, id) {
  const n = tb_('Notices').rows.find(function (r) { return str_(r.ID) === str_(id); });
  if (!n || waiting_(n) || !placeFor_(places_(auth), n) || (str_(n.Kind) === 'one' && !same_(n.SID, auth.sid)) || (time_(n.Until) && Date.now() > time_(n.Until))) throw new Error('This message is no longer available.');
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

// ── Messages that students write to the teacher: one conversation for each student in each course ──
// Kept in NoticeTalk under the ID "dm:COURSE". The teacher opens and closes this for each course.
function dm_(course) { return 'dm:' + str_(course).toUpperCase(); }
function inbox_() { return parse_(PropertiesService.getScriptProperties().getProperty('cw:inbox'), []); }
function chat_(course, sid) {
  const id = dm_(course);
  return tb_('NoticeTalk').rows.filter(function (r) { return str_(r.ID) === id && same_(r.SID, sid); }).sort(function (a, b) { return time_(a.At) - time_(b.At); });
}
function teacherInbox(token, course) {
  teacherAuth_(token);
  const id = dm_(course), who = {}, by = {}; people_(str_(course).toUpperCase(), 'ALL').forEach(function (p) { who[p.sid.toUpperCase()] = p; });
  tb_('NoticeTalk').rows.forEach(function (r) { if (str_(r.ID) === id) { const k = str_(r.SID).toUpperCase(); (by[k] = by[k] || []).push(r); } });
  return { on: inbox_().indexOf(str_(course).toUpperCase()) > -1, chats: Object.keys(by).map(function (k) {
    const l = by[k].sort(function (a, b) { return time_(a.At) - time_(b.At); }), z = l[l.length - 1], p = who[k];
    return { sid: str_(z.SID), name: p ? p.name : str_(z.SID), group: p ? p.group : '', left: !p, at: time_(z.At), by: str_(z.By), text: plain_(z.Text).slice(0, 200), count: l.length,
      said: l.filter(function (r) { return str_(r.By) === 'student'; }).map(function (r) { return time_(r.At); }).slice(-300) };
  }).sort(function (a, b) { return b.at - a.at; }) };
}
function teacherSetInbox(token, course, on) {
  teacherAuth_(token); const c = str_(course).toUpperCase(); if (!c) throw new Error('Choose a course first.');
  return withLock_(function () {
    if (on) ['NoticeReads', 'NoticeTalk'].forEach(function (n) { tb_(n, true); });
    PropertiesService.getScriptProperties().setProperty('cw:inbox', JSON.stringify(inbox_().filter(function (x) { return x !== c; }).concat(on ? [c] : [])));
    stamp_(); return { ok: true, on: !!on };
  });
}
/** When students last wrote, for the number on the teacher's home page. */
function teacherInboxNew(token) {
  teacherAuth_(token); const o = [];
  tb_('NoticeTalk').rows.forEach(function (r) { const id = str_(r.ID); if (id.indexOf('dm:') === 0 && str_(r.By) === 'student') o.push({ course: id.slice(3), sid: str_(r.SID), at: time_(r.At) }); });
  return o.slice(-1000);
}
function teacherChat(token, course, sid) {
  teacherAuth_(token);
  return chat_(course, sid).map(function (r) { return { cid: str_(r.CID), by: str_(r.By), at: time_(r.At), text: plain_(r.Text) }; });
}
/** x.key: the same answer, sent again after a lost connection, is kept once. */
function teacherSendChat(token, course, sid, x) {
  teacherAuth_(token); x = x || {}; const c = str_(course).toUpperCase(), text = long_(x.text, 1500), k = 'tc:' + str_(x.key).slice(0, 40); if (!text) throw new Error('Write something first.');
  const p = people_(c, 'ALL').find(function (y) { return same_(y.sid, sid); }); if (!p) throw new Error('This student is no longer in this course.');
  return withLock_(function () {
    if (x.key && cache_().get(k)) return { ok: true, again: true };
    ['NoticeReads', 'NoticeTalk'].forEach(function (n) { tb_(n, true); });
    add_('NoticeTalk', { ID: dm_(c), SID: p.sid, At: Date.now(), Kind: 'private', By: 'teacher', Text: text, CID: id_() });
    if (x.key) cache_().put(k, '1', 3600);
    stamp_(); return { ok: true };
  });
}
function teacherDeleteChat(token, course, sid) {
  teacherAuth_(token);
  return withLock_(function () {
    const T = tb_('NoticeTalk'); chat_(course, sid).map(function (r) { return r._row; }).sort(function (a, b) { return b - a; }).forEach(function (n) { T.sheet.deleteRow(n); });
    stamp_(); return { ok: true };
  });
}
/** For the student's home page: where they can write, and where an answer waits. Never the text itself. */
function inboxFor_(places, mine) {
  const on = inbox_(), done = {};
  return places.filter(function (p) { return !done[p.course] && (done[p.course] = true); }).map(function (p) {
    const x = mine[dm_(p.course)]; return { id: p.course, course: p.name, on: on.indexOf(p.course) > -1, any: !!x && x.talk > 0, unread: !!x && x.answer > x.last, at: x ? x.talk : 0 };
  }).filter(function (c) { return c.on || c.any; });
}
/** The conversation as this student sees it. What they have seen is remembered, so the answer is no longer new. */
function chatOut_(auth, course) {
  const l = chat_(course, auth.sid), id = dm_(course), last = l.reduce(function (m, r) { return str_(r.By) === 'teacher' ? Math.max(m, time_(r.At)) : m; }, 0);
  if (last && last > (seen_(auth.sid)[id] || { last: 0 }).last) add_('NoticeReads', { ID: id, SID: auth.sid, At: Date.now() });
  return { on: inbox_().indexOf(str_(course).toUpperCase()) > -1, talk: l.slice(-200).map(function (r) { const t = str_(r.By) === 'teacher'; return { who: t ? 'teacher' : 'me', name: '', kind: 'private', at: time_(r.At), text: plain_(r.Text) }; }) };
}
function myPlace_(auth, course) { const p = places_(auth).find(function (x) { return same_(x.course, course); }); if (!p) throw new Error('This course is no longer on your list.'); return p.course; }
function studentChat(token, course) {
  const auth = studentAuth_(token); return chatOut_(auth, myPlace_(auth, course));
}
function studentSendChat(token, course, x) {
  const auth = studentAuth_(token), c = cache_(), to = myPlace_(auth, course), me = auth.sid.toUpperCase(); x = x || {};
  const text = long_(x.text, 1500), key = 'tk:' + me + ':' + str_(x.key).slice(0, 40);
  if (!(x.key && c.get(key))) {
    if (inbox_().indexOf(to) < 0) throw new Error('Your teacher has closed messages from students.');
    if (!text) throw new Error('Write something first.');
    const count = Number(c.get('tn:' + me) || 0); if (count >= 20) throw new Error('Please wait a few minutes before you write again.');
    add_('NoticeTalk', { ID: dm_(to), SID: auth.sid, At: Date.now(), Kind: 'private', By: 'student', Text: text, CID: id_() });
    c.put('tn:' + me, String(count + 1), 600); if (x.key) c.put(key, '1', 3600);
  }
  return chatOut_(auth, to);
}

// ── Assignments ──
function task_(id) { const t = tb_('Tasks').rows.find(function (r) { return str_(r.ID) === str_(id); }); if (!t) throw new Error('This assignment was deleted.'); return t; }
function taskOut_(t) {
  return { id: str_(t.ID), course: courseOf_(t), group: str_(t.Group), title: plain_(t.Title), details: plain_(t.Details), link: str_(t.Link), due: time_(t.DueAt), outOf: num_(t.OutOf, null), open: bool_(t.Open), late: bool_(t.Late), files: bool_(t.Files), at: time_(t.At), show: waiting_(t) ? time_(t.ShowAt) : null, rubric: parse_(t.Rubric, []) };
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
/** Marking criteria: [{ n: name, p: points }]. */
function rubric_(l) {
  return (Array.isArray(l) ? l : []).slice(0, 10).map(function (c) { return { n: str_(c && c.n).slice(0, 80), p: Number(c && c.p) }; }).filter(function (c) { return c.n; }).map(function (c) {
    if (!(c.p > 0 && c.p <= 100)) throw new Error('Points for "' + c.n + '": 1 to 100.');
    return c;
  });
}
function partsOf_(m, rubric) { const p = m ? parse_(m.Parts, null) : null; return Array.isArray(p) && rubric.length && p.length === rubric.length ? p : null; }
function teacherSaveTask(token, x) {
  teacherAuth_(token); x = x || {};
  const title = long_(x.title, 150), course = str_(x.course).toUpperCase(), rubric = rubric_(x.rubric), outOf = rubric.length ? rubric.reduce(function (n, c) { return n + c.p; }, 0) : str_(x.outOf) === '' ? '' : Number(x.outOf);
  if (!title) throw new Error('Enter a title.');
  if (!course) throw new Error('Choose a course first.');
  if (outOf !== '' && !(outOf > 0 && outOf <= 1000)) throw new Error('Marks: 1 to 1000, or leave it empty.');
  const v = { Title: title, Details: long_(x.details, 6000), Link: link_(x.link), Group: group_(x.group), DueAt: Number(x.due) || '', OutOf: outOf, Open: !!x.open, Late: !!x.late, Files: !!x.files, Rubric: rubric.length ? JSON.stringify(rubric) : '' };
  return withLock_(function () {
    ['TaskWork', 'TaskMarks'].forEach(function (s) { tb_(s, true); });
    const T = tb_('Tasks', true), old = x.id && T.rows.find(function (r) { return str_(r.ID) === str_(x.id); });
    if (x.id && !old) throw new Error('This assignment was deleted.');
    if (x.show !== undefined || !old) { v.ShowAt = v.Open ? showAt_(x.show, v.DueAt, '"Send before" must be after the day students see it.') : ''; plan_(v.ShowAt); }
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
    return Object.assign(p, { work: workOut_(w[k]), mark: mk && str_(mk.Mark) !== '' ? Number(mk.Mark) : null, comment: mk ? plain_(mk.Comment) : '', parts: partsOf_(mk, t.rubric), returned: !!(mk && bool_(mk.Returned)) });
  }) };
}
/** list: [{ sid, mark, comment }]. Marks stay hidden from students until they are returned. */
function teacherSaveTaskMarks(token, id, list, giveBack) {
  teacherAuth_(token);
  const t = taskOut_(task_(id));
  return withLock_(function () {
    const T = tb_('TaskMarks', true); let n = 0;
    (list || []).slice(0, 400).forEach(function (x) {
      let parts = null;
      if (Array.isArray(x.parts) && t.rubric.length && x.parts.some(function (v) { return str_(v) !== ''; })) {
        parts = t.rubric.map(function (c, i) { const v = Number(x.parts[i]); if (str_(x.parts[i]) === '' || isNaN(v) || v < 0 || v > c.p) throw new Error(c.n + ': give points from 0 to ' + c.p + '.'); return Math.round(v * 100) / 100; });
        x.mark = parts.reduce(function (a, b) { return a + b; }, 0);
      }
      const mark = str_(x.mark) === '' ? '' : Math.round(Number(x.mark) * 100) / 100;
      if (mark !== '' && (isNaN(mark) || mark < 0 || (t.outOf && mark > t.outOf))) throw new Error('The mark for ' + str_(x.sid) + ' must be from 0' + (t.outOf ? ' to ' + t.outOf : '') + '.');
      const old = T.rows.find(function (r) { return str_(r.ID) === str_(id) && same_(r.SID, x.sid); }), v = { Mark: mark, Comment: long_(x.comment, 2000), At: Date.now() };
      if (Array.isArray(x.parts)) v.Parts = parts ? JSON.stringify(parts) : '';
      if (giveBack !== undefined && giveBack !== null) v.Returned = !!giveBack;
      if (old) writeRow_(T, Object.assign(old, v)); else { const row = Object.assign({ ID: str_(id), SID: str_(x.sid), Returned: false }, v); appendRow_(T, row); }
      n++;
    });
    if (giveBack !== undefined && giveBack !== null) stamp_();
    return { count: n };
  });
}
/** The teacher's saved comments; null until the list is saved for the first time. */
function teacherComments(token) { teacherAuth_(token); return parse_(PropertiesService.getScriptProperties().getProperty('cw:comments'), null); }
function teacherSaveComments(token, list) {
  teacherAuth_(token);
  const l = (Array.isArray(list) ? list : []).map(function (c) { return String(c == null ? '' : c).trim().slice(0, 300); }).filter(function (c, i, a) { return c && a.indexOf(c) === i; }), s = JSON.stringify(l);
  if (Utilities.newBlob(s).getBytes().length > 8800) throw new Error('The list of saved comments is full. Delete some first.');
  PropertiesService.getScriptProperties().setProperty('cw:comments', s);
  return l;
}
/** For the list of students who may need help: missing work and approved quiz marks. Attendance is added on the teacher's page. */
function teacherCare(token, course) {
  teacherAuth_(token);
  const now = Date.now(), tasks = tb_('Tasks').rows.filter(function (t) { return same_(t.Course, course) && bool_(t.Open) && !waiting_(t) && time_(t.DueAt) && time_(t.DueAt) < now; }), sent = {};
  tb_('TaskWork').rows.forEach(function (w) { sent[str_(w.ID) + '|' + str_(w.SID).toUpperCase()] = true; });
  const g = gradebook_(course);
  return g.students.map(function (s) {
    return { sid: s.id, name: plain_(s.name), group: s.group,
      missing: tasks.filter(function (t) { return groupMatch_(t.Group, s.group) && !sent[str_(t.ID) + '|' + s.id.toUpperCase()]; }).map(function (t) { return plain_(t.Title); }),
      marks: s.marks.map(function (m, i) { return { t: plain_(g.quizzes[i].title), v: m.v, max: g.quizzes[i].max }; }).filter(function (m) { return m.v !== '' && m.max > 0; }) };
  });
}
/** A private reminder to everyone who has not sent this assignment. */
function teacherRemindTask(token, id) {
  teacherAuth_(token);
  if (waiting_(task_(id))) throw new Error('Students cannot see this assignment yet.');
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

/** The newest row of this student for each assignment. The sheet is read once, not once for every assignment. */
function mine_(sheet, sid) { const o = {}; tb_(sheet).rows.forEach(function (r) { if (!same_(r.SID, sid)) return; const k = str_(r.ID); if (!o[k] || time_(r.At) >= time_(o[k].At)) o[k] = r; }); return o; }
function tasksFor_(auth, places) {
  const list = tb_('Tasks').rows.filter(function (t) { return bool_(t.Open) && !waiting_(t) && placeFor_(places, t); }), works = list.length ? mine_('TaskWork', auth.sid) : {}, marks = list.length ? mine_('TaskMarks', auth.sid) : {};
  return list.map(function (t) {
    const o = taskOut_(t), w = works[o.id], m = marks[o.id], back = !!(m && bool_(m.Returned));
    return { id: o.id, course: placeFor_(places, t).name, title: o.title, details: o.details, link: o.link, due: o.due, outOf: o.outOf, late: o.late, files: o.files, rubric: o.rubric, parts: back ? partsOf_(m, o.rubric) : null, work: workOut_(w),
      returned: back, mark: back && str_(m.Mark) !== '' ? Number(m.Mark) : null, comment: back ? plain_(m.Comment) : '' };
  }).sort(function (a, b) { return (a.due || 9e15) - (b.due || 9e15); });
}
/** An assignment this student may still send. */
function openTask_(auth, id) {
  const t = task_(id), o = taskOut_(t), m = marks_(id)[auth.sid.toUpperCase()];
  if (!o.open || o.show || !placeFor_(places_(auth), t)) throw new Error('This assignment is not open for you.');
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

// ── Exit ticket: one or two short questions at the end of a class ──
const EXIT_LATE = 60 * 60000;               // answers that waited on a phone without internet are still taken for an hour
/** The open tickets are kept in one property, so that a whole class can load the page without reading a sheet. */
function exits_() { return parse_(PropertiesService.getScriptProperties().getProperty('cw:exits'), []).filter(function (e) { return e.until + EXIT_LATE > Date.now(); }); }
function keepExits_(l) { PropertiesService.getScriptProperties().setProperty('cw:exits', JSON.stringify(l)); }
function exitRow_(id) { const T = tb_('Exits'), r = T.rows.find(function (x) { return str_(x.ID) === str_(id); }); if (!r) throw new Error('This exit ticket was deleted.'); return { T: T, r: r }; }
/** Only the time changes; the questions stay as they were written. */
function endExit_(T, r, now) { T.sheet.getRange(r._row, T.head.indexOf('Until') + 1).setValue(now); }
/** The newest answer of each student. */
function exitAnswers_(id) { const o = {}; tb_('ExitAnswers').rows.forEach(function (a) { if (str_(a.ID) === str_(id)) { const k = str_(a.SID).toUpperCase(); if (!o[k] || time_(a.At) >= time_(o[k].At)) o[k] = a; } }); return o; }
function exitOut_(r) { return { id: str_(r.ID), course: courseOf_(r), group: str_(r.Group), q1: plain_(r.Q1), q2: plain_(r.Q2), at: time_(r.At), until: time_(r.Until), open: time_(r.Until) > Date.now() }; }

/** x: { key, course, group, q1, q2, until }. The same key, sent again after a lost connection, opens one ticket only. */
function teacherOpenExit(token, x) {
  teacherAuth_(token); x = x || {};
  const q1 = long_(x.q1, 200), q2 = long_(x.q2, 200), course = str_(x.course).toUpperCase(), group = group_(x.group), now = Date.now(), id = 'x' + str_(x.key).replace(/[^a-z0-9]/gi, '').slice(0, 24);
  if (!q1) throw new Error('Write the first question.');
  if (!course) throw new Error('Choose a course first.');
  if (id.length < 9) throw new Error('Please try again.');
  const until = Math.min(Math.max(Number(x.until) || 0, now + 60000), now + 3 * 864e5);
  const made = withLock_(function () {
    tb_('ExitAnswers', true); const T = tb_('Exits', true); if (T.rows.some(function (r) { return str_(r.ID) === id; })) return false;
    const l = exits_(); if (l.filter(function (e) { return e.until > now; }).length >= 5) throw new Error('Five exit tickets are already open. Close one first.');
    // a new ticket for the same students takes the place of the one before
    l.forEach(function (e) { if (e.until > now && e.course === course && e.group === group) { e.until = now; T.rows.forEach(function (r) { if (str_(r.ID) === e.id) endExit_(T, r, now); }); } });
    add_('Exits', { ID: id, Course: course, Group: group, Q1: q1, Q2: q2, At: now, Until: until });
    l.push({ id: id, course: course, group: group, q1: q1.slice(1), q2: q2.slice(1), at: now, until: until });
    keepExits_(l.filter(function (e) { return e.until <= now; }).slice(-3).concat(l.filter(function (e) { return e.until > now; }))); stamp_();
    return true;
  });
  if (made) tell_(course, group, 'Exit ticket: please answer before you go');
  return { id: id };
}
function teacherCloseExit(token, id) {
  teacherAuth_(token);
  return withLock_(function () {
    const x = exitRow_(id), now = Date.now(); if (time_(x.r.Until) > now) endExit_(x.T, x.r, now);
    keepExits_(exits_().map(function (e) { if (e.id === str_(id)) e.until = Math.min(e.until, now); return e; })); stamp_();
    return { ok: true };
  });
}
function teacherDeleteExit(token, id) {
  teacherAuth_(token);
  return withLock_(function () {
    keepExits_(exits_().filter(function (e) { return e.id !== str_(id); }));
    ['Exits', 'ExitAnswers'].forEach(function (s) { drop_(s, id); });
    stamp_(); return { ok: true };
  });
}
function teacherExits(token, course) {
  teacherAuth_(token);
  const by = {}; tb_('ExitAnswers').rows.forEach(function (a) { (by[str_(a.ID)] = by[str_(a.ID)] || {})[str_(a.SID).toUpperCase()] = true; });
  return tb_('Exits').rows.filter(function (r) { return same_(r.Course, course); }).map(function (r) {
    const o = exitOut_(r), got = by[o.id] || {}, who = people_(o.course, o.group);
    o.total = who.length; o.sent = who.filter(function (p) { return got[p.sid.toUpperCase()]; }).length; return o;
  }).sort(function (a, b) { return b.at - a.at; });
}
function teacherExitAnswers(token, id) {
  teacherAuth_(token);
  const t = exitOut_(exitRow_(id).r), got = exitAnswers_(id);
  return { exit: t, rows: people_(t.course, t.group).map(function (p) { const a = got[p.sid.toUpperCase()]; return Object.assign(p, { at: a ? time_(a.At) : null, a1: a ? plain_(a.A1) : '', a2: a ? plain_(a.A2) : '' }); }) };
}
/** The quick note of who has answered lasts six hours; after that the sheet is asked. */
function exitDone_(e, sid) { const k = sid.toUpperCase(); return cache_().get('ex:' + e.id + ':' + k) === '1' || (Date.now() > e.at + 5 * 60 * 60000 && !!exitAnswers_(e.id)[k]); }
function exitsFor_(auth, places) {
  const now = Date.now();
  return exits_().filter(function (e) { return e.until > now; }).map(function (e) {
    const p = placeFor_(places, { Course: e.course, Group: e.group }); if (!p) return null;
    return { id: e.id, course: p.name, q1: e.q1, q2: e.q2, left: e.until - now, done: exitDone_(e, auth.sid) };
  }).filter(Boolean);
}
/** Only adds a row, so a whole class can send in the last minute. Sent twice after a lost connection, it still counts once. */
function studentSendExit(token, id, x) {
  const auth = studentAuth_(token), e = exits_().find(function (t) { return t.id === str_(id); }), a1 = long_(x && x.a1, 1000), a2 = long_(x && x.a2, 1000), k = 'ex:' + str_(id) + ':' + auth.sid.toUpperCase();
  if (!e) throw new Error('This exit ticket is closed.');
  if (!placeFor_(places_(auth), { Course: e.course, Group: e.group })) throw new Error('This exit ticket is for another class.');
  if (!a1 && !a2) throw new Error('Write something first.');
  if (exitDone_(e, auth.sid)) return { ok: true };
  add_('ExitAnswers', { ID: e.id, SID: auth.sid, At: Date.now(), A1: a1, A2: e.q2 ? a2 : '' });
  cache_().put(k, '1', CACHE_SEC);
  return { ok: true };
}

// ── Word lists: short practice, and difficult words come back sooner ──
const WORD_WAIT = [0, 18, 66, 162, 330, 714];          // hours until a word comes back, after 0 to 5 good answers in a row
function wordSet_(id) { const T = tb_('WordSets'), r = T.rows.find(function (x) { return str_(x.ID) === str_(id); }); if (!r) throw new Error('This word list was deleted.'); return { T: T, r: r }; }
function wordsOut_(r) { return { id: str_(r.ID), course: courseOf_(r), group: str_(r.Group), title: plain_(r.Title), open: bool_(r.Open), at: time_(r.At), words: parse_(r.Words, []) }; }
/** Every practice of one list, the oldest first; the same practice sent twice counts once. */
function wordRows_(id) {
  const had = {};
  return tb_('WordWork').rows.filter(function (r) { const k = str_(r.SID).toUpperCase() + '|' + str_(r.CID); if ((id && str_(r.ID) !== id) || had[k]) return false; had[k] = true; return true; })
    .map(function (r) { const l = function (v) { return plain_(v).split(',').filter(Boolean); }; return { id: str_(r.ID), sid: str_(r.SID).toUpperCase(), at: time_(r.At), right: l(r.Right), wrong: l(r.Wrong) }; }).sort(function (a, b) { return a.at - b.at; });
}
/** { wordId: { b: good answers in a row, d: when it comes back } }. js/words.js counts in the same way. */
function wordState_(rows) {
  const o = {};
  rows.forEach(function (r) {
    r.right.forEach(function (w) { const x = o[w] || { b: 0, d: 0, f: r.at }; if (r.at >= x.d) { x.b = Math.min(5, x.b + 1); x.d = r.at + WORD_WAIT[x.b] * 36e5; } o[w] = x; });
    r.wrong.forEach(function (w) { o[w] = { b: 0, d: r.at, f: o[w] ? o[w].f : r.at }; });
  });
  return o;
}
/** x: { id or key, course, group, title, words: [{ w, m, x }], open }. */
function teacherSaveWords(token, x) {
  teacherAuth_(token); x = x || {};
  const title = long_(x.title, 120), course = str_(x.course).toUpperCase(), group = group_(x.group), key = 'w' + str_(x.key).replace(/[^a-z0-9]/gi, '').slice(0, 24);
  if (!title) throw new Error('Enter a title.');
  if (!course) throw new Error('Choose a course first.');
  const seen = {}, list = (Array.isArray(x.words) ? x.words : []).map(function (w) { return { w: str_(w && w.w).slice(0, 80), m: str_(w && w.m).slice(0, 200), x: str_(w && w.x).slice(0, 300) }; }).filter(function (w) { const k = w.w.toLowerCase(); if (!w.w || !w.m || seen[k]) return false; seen[k] = true; return true; });
  if (list.length < 2) throw new Error('Write at least two words, each with its meaning.');
  if (list.length > 100) throw new Error('One list can have up to 100 words. Make a second list for the rest.');
  if (!x.id && key.length < 9) throw new Error('Please try again.');
  const out = withLock_(function () {
    tb_('WordWork', true); const T = tb_('WordSets', true), old = T.rows.find(function (r) { return str_(r.ID) === (x.id ? str_(x.id) : key); });
    if (x.id && !old) throw new Error('This word list was deleted.');
    if (!x.id && old) return { id: key, fresh: false };
    // a word keeps its number while the list is edited, so nobody loses their progress
    const had = {}; let n = 0; if (old) parse_(old.Words, []).forEach(function (w) { had[w.w.toLowerCase()] = w.i; n = Math.max(n, w.i); });
    list.forEach(function (w) { w.i = had[w.w.toLowerCase()] || ++n; });
    const json = JSON.stringify(list); if (json.length > 48000) throw new Error('This list is too long. Make a second list for the rest.');
    const v = { Title: title, Group: group, Words: json, Open: x.open !== false }, was = old && bool_(old.Open);
    if (old) writeRow_(T, Object.assign(old, v, { Title: title })); else add_('WordSets', Object.assign({ ID: key, Course: course, At: Date.now() }, v));
    stamp_(); return { id: old ? str_(old.ID) : key, fresh: v.Open && !was };
  });
  if (out.fresh && typeof pushWords_ === 'function') { try { pushWords_(pushClass_(course, group), 'New words from your teacher: ' + title.slice(1), course); } catch (e) { console.warn('push', String(e)); } }      // only phones with word reminders
  return { id: out.id };
}
function teacherDeleteWords(token, id) {
  teacherAuth_(token);
  return withLock_(function () { ['WordSets', 'WordWork'].forEach(function (s) { drop_(s, id); }); stamp_(); return { ok: true }; });
}
function teacherWordSets(token, course) {
  teacherAuth_(token);
  const by = {}; tb_('WordWork').rows.forEach(function (r) { (by[str_(r.ID)] = by[str_(r.ID)] || {})[str_(r.SID).toUpperCase()] = true; });
  return tb_('WordSets').rows.filter(function (r) { return same_(r.Course, course); }).map(function (r) { const o = wordsOut_(r), who = people_(o.course, o.group), got = by[o.id] || {}; o.total = who.length; o.sent = who.filter(function (p) { return got[p.sid.toUpperCase()]; }).length; return o; }).sort(function (a, b) { return b.at - a.at; });
}
function teacherWordReport(token, id) {
  teacherAuth_(token);
  const set = wordsOut_(wordSet_(id).r), rows = wordRows_(set.id), by = {}, n = {};
  rows.forEach(function (r) { (by[r.sid] = by[r.sid] || []).push(r); });
  const who = people_(set.course, set.group), mine = {}; who.forEach(function (p) { mine[p.sid.toUpperCase()] = true; });
  rows.forEach(function (r) { if (!mine[r.sid]) return; r.right.forEach(function (w) { (n[w] = n[w] || [0, 0])[0]++; }); r.wrong.forEach(function (w) { (n[w] = n[w] || [0, 0])[1]++; }); });
  return { set: set, words: set.words.map(function (w) { const c = n[w.i] || [0, 0]; return { i: w.i, right: c[0], wrong: c[1] }; }), rows: who.map(function (p) {
    const l = by[p.sid.toUpperCase()] || [], st = wordState_(l), days = {}; l.forEach(function (r) { days[Math.floor(r.at / 864e5)] = true; });
    return Object.assign(p, { days: Object.keys(days).length, last: l.length ? l[l.length - 1].at : null, known: set.words.filter(function (w) { return st[w.i] && st[w.i].b >= 3; }).length });
  }) };
}
function wordsFor_(places) { return tb_('WordSets').rows.filter(function (r) { return bool_(r.Open) && placeFor_(places, r); }).map(function (r) { return { id: str_(r.ID), title: plain_(r.Title) }; }); }
function studentWords(token) {
  const auth = studentAuth_(token), places = places_(auth), me = auth.sid.toUpperCase(), rows = wordRows_('').filter(function (r) { return r.sid === me; });
  const bank = rows.filter(function (r) { return r.id === BANK; }), hours = {}; rows.forEach(function (r) { hours[Math.floor(r.at / 36e5)] = true; }); const plan = wordPlans_().who[me] || {};
  return { now: Date.now(), goal: plan.goal || 3, topic: plan.topic || '', state: wordState_(bank), hours: Object.keys(hours).map(Number), sets: tb_('WordSets').rows.filter(function (r) { return bool_(r.Open) && placeFor_(places, r); }).map(function (r) { const o = wordsOut_(r); return { id: o.id, title: o.title, course: placeFor_(places, r).name, at: o.at, words: o.words, state: wordState_(rows.filter(function (x) { return x.id === o.id; })) }; }).sort(function (a, b) { return b.at - a.at; }) };
}
/** x: { key, right: [word numbers], wrong: [...] }: one short practice. */
function studentSendWords(token, id, x) {
  const auth = studentAuth_(token), bank = str_(id) === BANK, set = bank ? null : wordSet_(id).r, key = str_(x && x.key).replace(/[^a-z0-9]/gi, '').slice(0, 40), k = 'wd:' + auth.sid.toUpperCase() + ':' + key;
  if (!bank && !placeFor_(places_(auth), set)) throw new Error('This word list is for another class.');
  const known = {}; if (!bank) parse_(set.Words, []).forEach(function (w) { known[w.i] = true; });
  const pick = function (l) { const had = {}; return (Array.isArray(l) ? l : []).slice(0, 200).map(Number).filter(function (n) { if (!(bank ? n > 0 && n <= 9999 && n % 1 === 0 : known[n]) || had[n]) return false; had[n] = true; return true; }); };
  const wrong = pick(x && x.wrong), right = pick(x && x.right).filter(function (n) { return wrong.indexOf(n) < 0; });
  if (!key || (!right.length && !wrong.length) || cache_().get(k)) return { ok: true };
  if (!SpreadsheetApp.getActive().getSheetByName('WordWork')) withLock_(function () { tb_('WordWork', true); });
  add_('WordWork', { ID: str_(id), SID: auth.sid, At: Date.now(), CID: key, Right: long_(right.join(','), 2000), Wrong: long_(wrong.join(','), 2000) });
  cache_().put(k, '1', CACHE_SEC);
  return { ok: true };
}

// ── Daily words: the word bank (js/words-bank.js, words-common.js, words-idioms.js), a goal for each day, and reminders of their own ──
const BANK = 'bank', GOALS = [1, 2, 3, 5];
/** Words a day: 1, 2, 3 or 5. A larger number from an earlier version counts as 5. */
function wordGoal_(v) { const n = Number(v); return GOALS.indexOf(n) > -1 ? n : n > 5 ? 5 : 3; }
/** The newest row counts: of a student for the goal, and of a phone for its reminders. */
function wordPlans_() {
  const who = {}, phone = {};
  tb_('WordPlan').rows.forEach(function (r) {
    const sid = str_(r.SID), e = str_(r.Endpoint); if (sid !== '-') who[sid.toUpperCase()] = { goal: wordGoal_(r.Goal), topic: str_(r.Topic) };
    if (!e) return; if (sid === '-') delete phone[e]; else phone[e] = { sid: sid, tz: Number(r.Tz) || 0, day: Number(r.Day), remind: Number(r.Remind), endpoint: e, p256: str_(r.P256), auth: str_(r.Auth) };
  });
  return { who: who, phone: phone };
}
/** x: { goal, topic, tz: minutes from UTC, day, remind: an hour from 0 to 23, or -1 for off, sub: this phone, off: an address that stops }. */
function studentWordPlan(token, x) {
  const auth = studentAuth_(token), hour = function (v) { const n = Number(v); return v !== null && v !== '' && n >= 0 && n <= 23 && n % 1 === 0 ? n : -1; }; x = x || {};
  if (!SpreadsheetApp.getActive().getSheetByName('WordPlan')) withLock_(function () { tb_('WordPlan', true); });
  const all = wordPlans_(), old = all.who[auth.sid.toUpperCase()], goal = x.goal === undefined && old ? old.goal : wordGoal_(x.goal), topic = x.topic === undefined && old ? old.topic : str_(x.topic).replace(/[^a-z0-9]/g, '').slice(0, 20), day = hour(x.day), remind = hour(x.remind);
  if (x.off) {                                            // signing out, or both reminders switched off: only the student's own phone
    const had = all.phone[str_(x.off)]; if (had && same_(had.sid, auth.sid)) add_('WordPlan', { SID: '-', At: Date.now(), Goal: '', Topic: '', Tz: '', Day: '', Remind: '', Endpoint: str_(x.off), P256: '-', Auth: '-' });
    return { ok: true };
  }
  const row = { SID: auth.sid, At: Date.now(), Goal: goal, Topic: topic, Tz: Math.max(-840, Math.min(840, Math.round(Number(x.tz) || 0))), Day: day, Remind: remind, Endpoint: '', P256: '', Auth: '' };
  if (x.sub && (day >= 0 || remind >= 0)) { if (typeof pushPhone_ !== 'function') throw new Error('This phone cannot receive notifications.'); const s = pushPhone_(x.sub); row.Endpoint = s.endpoint; row.P256 = s.p256; row.Auth = s.auth; }
  const ph = all.phone[row.Endpoint];
  if (row.Endpoint ? !(ph && same_(ph.sid, auth.sid) && ph.day === day && ph.remind === remind && ph.tz === row.Tz && ph.p256 === row.P256 && old && old.goal === goal && old.topic === topic) : !(old && old.goal === goal && old.topic === topic)) add_('WordPlan', row);
  return { ok: true };
}
/** For the teacher: who practises, how often, and how many words each one knows well. */
function teacherDailyWords(token, course) {
  teacherAuth_(token);
  const by = {}, plans = wordPlans_().who, week = Date.now() - 7 * 864e5; wordRows_('').forEach(function (r) { (by[r.sid] = by[r.sid] || []).push(r); });
  return people_(str_(course).toUpperCase(), 'ALL').map(function (p) {
    const l = by[p.sid.toUpperCase()] || [], st = wordState_(l.filter(function (r) { return r.id === BANK; })), days = {}, plan = plans[p.sid.toUpperCase()]; l.forEach(function (r) { if (r.at > week) days[Math.floor(r.at / 864e5)] = true; });
    const ks = Object.keys(st); return Object.assign(p, { goal: plan ? plan.goal : null, days: Object.keys(days).length, last: l.length ? l[l.length - 1].at : null, started: ks.length, known: ks.filter(function (w) { return st[w].b >= 3; }).length });
  });
}

// ── "Keep me signed in" for the teacher ──
// The device keeps a long secret key; here only its fingerprint is kept. A new password ends every one of them.
const STAY_MS = 90 * 864e5, STAY_MAX = 10;
function print_(s) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8).map(function (b) { return ((b + 256) % 256).toString(16).padStart(2, '0'); }).join(''); }
function stays_() {
  const p = PropertiesService.getScriptProperties(), now = print_('stay:' + p.getProperty('TEACHER_PASSWORD')).slice(0, 16);
  return parse_(p.getProperty('cw:stay'), []).filter(function (s) { return s.p === now && s.at > Date.now() - STAY_MS; });
}
function keepStays_(l) { PropertiesService.getScriptProperties().setProperty('cw:stay', JSON.stringify(l)); }
function teacherStay(token, name) {
  teacherAuth_(token); const key = newToken_();
  withLock_(function () { keepStays_(stays_().sort(function (a, b) { return b.at - a.at; }).slice(0, STAY_MAX - 1).concat([{ k: print_(key), n: str_(name).slice(0, 40), at: Date.now(), p: print_('stay:' + PropertiesService.getScriptProperties().getProperty('TEACHER_PASSWORD')).slice(0, 16) }])); });
  return { key: key };
}
/** A new session for a device that stayed signed in. Every use keeps it going for another 90 days. */
function teacherResume(key) {
  const k = str_(key).length === 64 ? print_(str_(key)) : '', mine = k && stays_().find(function (s) { return s.k === k; });
  if (!mine) throw new Error('Please sign in with your password again.');
  if (mine.at < Date.now() - 864e5) withLock_(function () { keepStays_(stays_().map(function (s) { if (s.k === k) s.at = Date.now(); return s; })); });
  const token = newToken_(); cache_().put('t:' + token, '1', SESSION_SEC);
  return { token: token };
}
/** Signing out here. The key itself shows who is asking. */
function teacherStayOff(key) { const k = print_(str_(key)); withLock_(function () { keepStays_(stays_().filter(function (s) { return s.k !== k; })); }); return { ok: true }; }
function teacherStays(token, key) { teacherAuth_(token); const k = print_(str_(key)); return stays_().map(function (s) { return { name: s.n, at: s.at, here: s.k === k }; }).sort(function (a, b) { return b.at - a.at; }); }
function teacherStayClear(token) { teacherAuth_(token); withLock_(function () { keepStays_([]); }); return { ok: true }; }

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
function studentPing(token) { studentAuth_(token); return stampNow_(); }
function studentClass(token) {
  const auth = studentAuth_(token), places = places_(auth), p = PropertiesService.getScriptProperties(), mine = seen_(auth.sid);
  return { stamp: stampNow_(), courses: places.map(function (x) { return { id: x.course, name: x.name }; }), notices: noticesFor_(auth, places, mine), inbox: inboxFor_(places, mine), tasks: tasksFor_(auth, places), checkin: checkinFor_(auth, places), live: liveFor_(places), exits: exitsFor_(auth, places), words: wordsFor_(places),
    attendance: places.map(function (x) { const a = parse_(p.getProperty('cw:att:' + x.course), {})[auth.sid.toUpperCase()]; return a ? { course: x.name, v: a } : null; }).filter(Boolean) };
}
