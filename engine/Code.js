/**
 * Lectern Exams — secure quiz backend
 * Google Apps Script, bound to a Google Sheet (Extensions → Apps Script).
 *
 * The pages are published separately, at APP_URL.
 *
 * Answer keys, marks and student records stay in the Sheet and on the server.
 * Nothing secret is ever sent to a student's browser before results are released.
 */

// 1. Set your teacher password here, then run setup() once
const TEACHER_PASSWORD = 'change-this-password';
const DEFAULT_PASSWORD = 'change-this-password';

const GRACE_SEC = 60;              // extra seconds allowed after the timer ends
const SESSION_SEC = 6 * 60 * 60;   // sign-in lasts 6 hours
const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E', 'F'];
const FLUSH_SEC = 30;               // answers are kept in the fast cache and copied to the sheet at most this often
const CACHE_SEC = 21600;            // 6 hours (the CacheService maximum)

// Courses and email
const DEFAULT_COURSE = 'LLA';                          // used for rows with an empty Course cell
const APP_URL = '';                                    // the web address where the app is published (used for the student link in emails)
const SENDER_NAME = 'Lectern';  // name students see as the email sender
const EMAIL_INCLUDE_LINK = false;                      // links to script.google.com push emails into spam
const CODE_EMAIL_INCLUDE_LINK = true;                  // sign-in emails carry the student link (ask students to check Spam)

const SCHEMA = {
  Courses:   ['CourseID', 'Name', 'Active'],
  Roster:    ['StudentID', 'Name', 'Email', 'Code', 'Group', 'Course', 'ExtraTime', 'CodeSent'],
  Quizzes:   ['QuizID', 'Title', 'Group', 'DurationMin', 'Open', 'ShuffleQuestions', 'ShuffleOptions', 'MaxExits', 'ShowKey', 'Released', 'Course', 'OpensAt', 'ClosesAt', 'Archived', 'OutOf', 'StartCode', 'Draw', 'Lesson', 'WritingLast'],
  Questions: ['QuizID', 'QID', 'Type', 'Prompt', 'A', 'B', 'C', 'D', 'E', 'Answer', 'Accept', 'Points', 'Explanation', 'F', 'Image', 'Pool'],
  Attempts:  ['AttemptID', 'QuizID', 'StudentID', 'Name', 'Status', 'StartedAt', 'SubmittedAt', 'Exits', 'ExitLog',
              'AutoScore', 'MaxScore', 'FinalScore', 'Feedback', 'Approved', 'Emailed', 'Order', 'Answers', 'Items', 'Course', 'Marking', 'Deadline', 'TimeX']
};

// Setup
function setup() {
  const ss = SpreadsheetApp.getActive();
  Object.keys(SCHEMA).forEach(function (name) {
    let s = ss.getSheetByName(name);
    if (!s) s = ss.insertSheet(name);
    if (s.getLastRow() === 0) {
      s.getRange(1, 1, 1, SCHEMA[name].length).setValues([SCHEMA[name]]).setFontWeight('bold');
      s.setFrozenRows(1);
    } else {
      // Upgrade older sheets: add any missing column at the end; existing rows go to the default course
      const head = s.getRange(1, 1, 1, s.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); });
      SCHEMA[name].forEach(function (h) {
        if (head.indexOf(h) > -1) return;
        const col = s.getLastColumn() + 1;
        s.getRange(1, col).setValue(h).setFontWeight('bold');
        if (h === 'Course' && s.getLastRow() > 1) s.getRange(2, col, s.getLastRow() - 1, 1).setValue(DEFAULT_COURSE);
        head.push(h);
      });
    }
  });
  PropertiesService.getScriptProperties().setProperty('TEACHER_PASSWORD', TEACHER_PASSWORD);
  CacheService.getScriptCache().removeAll(Object.keys(SCHEMA).map(function (n) { return 'hd:' + n; }));

  if (ss.getSheetByName('Courses').getLastRow() === 1) {
    ss.getSheetByName('Courses').appendRow([DEFAULT_COURSE, 'Language Learning Approaches', true]);
  }
  // Sample content (only added when the sheets are empty)
  if (ss.getSheetByName('Roster').getLastRow() === 1) {
    ss.getSheetByName('Roster').appendRow(['S001', 'Test Student', '', '1234', 'A', DEFAULT_COURSE]);
  }
  if (ss.getSheetByName('Quizzes').getLastRow() === 1) {
    ss.getSheetByName('Quizzes').appendRow(['LLA-Q1', 'LLA Quiz 1 (sample)', 'A', 10, false, true, true, 2, true, false, DEFAULT_COURSE]);
    const q = ss.getSheetByName('Questions');
    q.appendRow(['LLA-Q1', 'Q1', 'mcq', 'Which method relies mainly on translation and the explicit study of grammar rules?',
      'Grammar-Translation Method', 'Direct Method', 'Audiolingual Method', 'Communicative Language Teaching', '',
      'A', '', 1, 'The Grammar-Translation Method centres on rules and translating texts.']);
    q.appendRow(['LLA-Q1', 'Q2', 'mcq', 'The Audiolingual Method draws mainly on which theory of learning?',
      'Cognitivism', 'Behaviourism', 'Constructivism', 'Nativism', '',
      'B', '', 1, 'Audiolingualism is built on behaviourist habit formation (stimulus–response–reinforcement).']);
    q.appendRow(['LLA-Q1', 'Q3', 'short', 'Who proposed the Input Hypothesis (i + 1)?',
      '', '', '', '', '', 'Krashen', 'Stephen Krashen|S. Krashen', 1, 'Stephen Krashen proposed the Input Hypothesis.']);
  }
  Logger.log('Setup complete.');
}

// Web app entry
/** The students' page of the published app, or '' while APP_URL is empty. */
function appUrl_() { return APP_URL ? APP_URL.replace(/index\.html$/, '').replace(/\/*$/, '/') + 'student.html' : ''; }

/** The pages live at APP_URL. Anyone who opens this address directly gets a link to them. */
function doGet() {
  const u = appUrl_();
  return HtmlService.createHtmlOutput('<p style="font:18px sans-serif;padding:24px">Lectern is connected.' + (u ? ' <a target="_top" href="' + esc_(u) + '">Open the student page</a>' : '') + '</p>').setTitle('Lectern');
}

function include(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

// Sheet helpers
function db_(name) {
  const s = SpreadsheetApp.getActive().getSheetByName(name);
  if (!s) throw new Error('Sheet "' + name + '" is missing. Run setup() first.');
  const values = s.getDataRange().getValues();
  const head = values.shift().map(function (h) { return String(h).trim(); });
  const rows = [];
  values.forEach(function (r, i) {
    if (r[0] === '' || r[0] === null) return;
    const o = { _row: i + 2 };
    head.forEach(function (h, j) { o[h] = r[j]; });
    rows.push(o);
  });
  cache_().put('hd:' + name, JSON.stringify(head), 600);
  return { sheet: s, head: head, rows: rows, name: name };
}

function writeRow_(t, obj) {
  const row = t.head.map(function (h) { return obj[h] === undefined ? '' : obj[h]; });
  t.sheet.getRange(obj._row, 1, 1, row.length).setValues([row]);
  touched_(t, obj);
}

function appendRow_(t, obj) {
  const row = t.head.map(function (h) { return obj[h] === undefined ? '' : obj[h]; });
  t.sheet.appendRow(row);
  obj._row = t.sheet.getLastRow();
  t.rows.push(obj);
  touched_(t, obj);
}

/** Writes only the named cells of one row (used where a full-row write could undo a teacher's change). */
function writeCells_(t, obj, fields) {
  fields.forEach(function (f) {
    const col = t.head.indexOf(f);
    if (col > -1) t.sheet.getRange(obj._row, col + 1).setValue(obj[f] === undefined ? '' : obj[f]);
  });
  touched_(t, obj);
}

/** Keeps the fast caches in step with the sheet after every write. */
function touched_(t, obj) {
  if (t.name === 'Attempts') putMeta_(obj);
  if (t.name === 'Quizzes') cache_().remove('qz:' + str_(obj.QuizID));
}

// Fast paths: a full class saving at once must not queue behind one lock or re-read whole sheets
function cache_() { return CacheService.getScriptCache(); }
/** One sheet row by number, without reading the whole sheet. Returns null if the row no longer holds this ID. */
function lite_(name) {
  const s = SpreadsheetApp.getActive().getSheetByName(name);
  let head = parse_(cache_().get('hd:' + name), null);
  if (!head) {
    head = s.getRange(1, 1, 1, s.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); });
    cache_().put('hd:' + name, JSON.stringify(head), 600);
  }
  return { sheet: s, head: head, rows: [], name: name };
}
function rowAt_(t, row, id) {
  if (!row || row < 2 || row > t.sheet.getLastRow()) return null;
  const v = t.sheet.getRange(row, 1, 1, t.head.length).getValues()[0];
  const o = { _row: row };
  t.head.forEach(function (h, j) { o[h] = v[j]; });
  return str_(o[t.head[0]]) === str_(id) ? o : null;
}
function quizCached_(quizId) {
  const k = 'qz:' + str_(quizId);
  const hit = parse_(cache_().get(k), null);
  if (hit) return hit;
  const q = findQuiz_(quizId);
  cache_().put(k, JSON.stringify(q), 30);
  return q;
}
function questionsCached_(quizId) {
  const k = 'qs:' + str_(quizId);
  const hit = parse_(cache_().get(k), null);
  if (hit) return hit;
  const qs = questionsFor_(quizId);
  try { cache_().put(k, JSON.stringify(qs), 60); } catch (e) { /* too large to cache */ }
  return qs;
}
function metaOf_(a) {
  return { id: str_(a.AttemptID), sid: str_(a.StudentID), quizId: str_(a.QuizID), row: a._row, status: str_(a.Status),
    started: a.StartedAt ? new Date(a.StartedAt).getTime() : Date.now(), deadline: time_(a.Deadline), order: parse_(a.Order, []), x: num_(a.TimeX, 1) };
}
function putMeta_(a) {
  if (!str_(a.AttemptID)) return;
  try { cache_().put('am:' + str_(a.AttemptID), JSON.stringify(metaOf_(a)), CACHE_SEC); } catch (e) {}
}
/** The attempt as a light record (from cache), checked against the signed-in student. */
function attemptMeta_(attemptId, sid) {
  let m = parse_(cache_().get('am:' + str_(attemptId)), null);
  if (!m) { const a = findAttempt_(db_('Attempts'), attemptId); putMeta_(a); m = metaOf_(a); }
  if (m.sid.toUpperCase() !== str_(sid).toUpperCase()) throw new Error('Attempt not found.');
  return m;
}
/** The attempt's full row, read on its own (falls back to a full read if rows have moved). */
function attemptRow_(attemptId, sid) {
  const m = attemptMeta_(attemptId, sid);
  const t = lite_('Attempts');
  const a = rowAt_(t, m.row, attemptId);
  if (a) return { T: t, a: a };
  const T = db_('Attempts');
  const b = ownAttempt_(T, attemptId, sid);
  putMeta_(b);
  return { T: T, a: b };
}
/** Latest answers: the cache holds what the student saved most recently; the sheet copy may be up to FLUSH_SEC older. */
function latestAnswers_(a) {
  const c = cache_().get('ans:' + str_(a.AttemptID));
  return c || str_(a.Answers) || '{}';
}

// Scheduling: a quiz with OpensAt opens itself; ClosesAt always closes it
function time_(v) {
  if (v === null || v === undefined || v === '') return null;
  const t = (v instanceof Date) ? v.getTime() : (typeof v === 'number' ? v : new Date(v).getTime());
  return isNaN(t) ? null : t;
}
function isOpen_(q, now) {
  now = now || Date.now();
  const o = time_(q.OpensAt), c = time_(q.ClosesAt);
  return (o !== null ? now >= o : bool_(q.Open)) && (c === null || now < c);
}
/** A student may continue an unfinished attempt while the quiz is open, or until their own extended deadline. */
function canContinue_(quiz, a) {
  const d = time_(a.Deadline);
  return isOpen_(quiz) || (d !== null && d > Date.now());
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function str_(v) { return v === null || v === undefined ? '' : String(v).trim(); }
/** Sign-in codes match even when Sheets has stored "0412" as the number 412. */
function codeEq_(a, b) {
  const n = function (v) { const s = str_(v); return /^\d+$/.test(s) ? s.replace(/^0+(?=\d)/, '') : s; };
  return n(a) === n(b);
}
function bool_(v) { return v === true || /^(true|yes|y|1)$/i.test(str_(v)); }
function num_(v, d) { const n = Number(v); return str_(v) === '' || isNaN(n) ? d : n; }
function parse_(s, d) { try { return s ? JSON.parse(s) : d; } catch (e) { return d; } }
function safeText_(s) { s = String(s == null ? '' : s); return /^[=+\-@]/.test(s) ? "'" + s : s; }
function fmtTime_(d) {
  if (!d) return '';
  return Utilities.formatDate(new Date(d), Session.getScriptTimeZone(), 'dd MMM HH:mm');
}
function shuffle_(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}
function addLog_(a, text) {
  const t = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'HH:mm:ss');
  a.ExitLog = (str_(a.ExitLog) ? str_(a.ExitLog) + '\n' : '') + t + '  ' + text;
}
function isFinished_(a) { return str_(a.Status) !== 'in_progress'; }

/** Earlier papers kept after a retake have QuizID "QUIZ~R1", "QUIZ~R2"…; this gives the quiz they belong to. */
function baseQuizId_(id) { return str_(id).replace(/~R\d+$/, ''); }
function findQuiz_(quizId) {
  quizId = baseQuizId_(quizId);
  const all = db_('Quizzes').rows.filter(function (r) { return str_(r.QuizID) === str_(quizId); });
  if (!all.length) throw new Error('Quiz not found.');
  if (all.length > 1) throw new Error('QuizID "' + str_(quizId) + '" is used more than once. Each quiz needs its own QuizID.');
  return all[0];
}

// Courses: every Roster, Quizzes and Attempts row belongs to exactly one course
function courseOf_(r) { return str_(r.Course).toUpperCase() || DEFAULT_COURSE; }
function courses_() {
  let rows = [];
  try { rows = db_('Courses').rows; } catch (e) { rows = []; }
  return rows.map(function (c) {
    return { id: str_(c.CourseID).toUpperCase(), name: str_(c.Name) || str_(c.CourseID), active: str_(c.Active) === '' || bool_(c.Active) };
  });
}
function courseInfo_(id, list) {
  return (list || courses_()).find(function (c) { return c.id === id; }) || { id: id, name: id, active: true };
}
/** Roster rows that belong to the signed-in student (same ID and same code), one per course. */
function enrollments_(auth) {
  return db_('Roster').rows.filter(function (r) {
    return str_(r.StudentID).toUpperCase() === str_(auth.sid).toUpperCase() && codeEq_(r.Code, auth.code);
  });
}
/** The student's roster row for this quiz's course and group, or null. */
function enrollFor_(auth, quiz, list) {
  if (!courseInfo_(courseOf_(quiz), list).active) return null;
  return enrollments_(auth).find(function (r) { return courseOf_(r) === courseOf_(quiz) && groupMatch_(quiz.Group, r.Group); }) || null;
}
function questionsFor_(quizId) {
  return db_('Questions').rows.filter(function (r) { return str_(r.QuizID) === str_(quizId); }).map(function (r) {
    // Sheets turns typed "True"/"False" into yes/no values: show them as words again
    OPTION_KEYS.forEach(function (k) { if (r[k] === true) r[k] = 'True'; else if (r[k] === false) r[k] = 'False'; });
    return r;
  });
}
function groupMatch_(quizGroup, studentGroup) {
  const g = str_(quizGroup).toUpperCase();
  if (!g || g === 'ALL') return true;
  return g.split(',').map(function (x) { return x.trim(); }).indexOf(str_(studentGroup).toUpperCase()) > -1;
}
function qType_(q) {
  const t = str_(q.Type).toLowerCase();
  return /^(short|text)$/.test(t) ? 'short' : /^(essay|writing|long)$/.test(t) ? 'essay' :
    /^(match|matching)$/.test(t) ? 'match' : /^(order|ordering)$/.test(t) ? 'order' : 'mcq';
}
/** Matching option cells hold "left | right". */
function pairOf_(q, k) {
  const v = str_(q[k]).replace(/^'/, ''), i = v.indexOf('|');
  return i < 0 ? { l: v, r: '' } : { l: v.slice(0, i).trim(), r: v.slice(i + 1).trim() };
}
/** Share of the question earned automatically (0–1). Matching: per correct pair. Ordering: per item in the right place. */
function credit_(q, given) {
  const t = qType_(q), g = str_(given);
  if (!g || t === 'essay') return 0;
  if (t === 'match' || t === 'order') {
    const keys = optionKeys_(q);
    if (!keys.length) return 0;
    let right = 0;
    if (t === 'match') {
      const m = {};
      g.split(';').forEach(function (p) { const kv = p.split('='); m[kv[0]] = kv[1]; });
      keys.forEach(function (k) { if (m[k] === k) right++; });
    } else {
      const arr = g.split(',');
      keys.forEach(function (k, i) { if (arr[i] === k) right++; });
    }
    return right / keys.length;
  }
  return isCorrect_(q, g) ? 1 : 0;
}
function earnedOf_(q, given) { return Math.round(num_(q.Points, 1) * credit_(q, given) * 100) / 100; }
/** Readable answer and key (teacher view, results, email, downloads). */
function answerText_(q, given) {
  const t = qType_(q), g = str_(given);
  if (!g) return '';
  if (t === 'mcq') return str_(q[g.toUpperCase()]).replace(/^'/, '');
  if (t === 'match') return g.split(';').map(function (p) {
    const kv = p.split('='); return pairOf_(q, kv[0]).l + ' → ' + pairOf_(q, kv[1]).r;
  }).join('; ');
  if (t === 'order') return g.split(',').map(function (k) { return str_(q[k]).replace(/^'/, ''); }).join(' → ');
  return g;
}
function keyText_(q, withAccept) {
  const t = qType_(q);
  if (t === 'mcq') return str_(q[str_(q.Answer).toUpperCase()]).replace(/^'/, '');
  if (t === 'match') return optionKeys_(q).map(function (k) { const p = pairOf_(q, k); return p.l + ' → ' + p.r; }).join('; ');
  if (t === 'order') return optionKeys_(q).map(function (k) { return str_(q[k]).replace(/^'/, ''); }).join(' → ');
  if (t === 'short' && withAccept) return [str_(q.Answer)].concat(str_(q.Accept).split('|').map(str_)).filter(Boolean).join(' / ');
  return str_(q.Answer).replace(/^'/, '');
}
/** A shuffled copy that is never in the original order (used where the original order is the answer). */
function derange_(keys) {
  let out = keys.slice();
  for (let i = 0; i < 12 && keys.length > 1; i++) { out = shuffle_(keys.slice()); if (out.join() !== keys.join()) break; }
  return out;
}
/** "A:2, B:3" → { A: 2, B: 3 }: how many questions to draw from each pool. */
function parseDraw_(v) {
  const o = {};
  str_(v).split(/[,;]/).forEach(function (x) { const m = x.match(/^\s*([^:=]+?)\s*[:=]\s*(\d+)\s*$/); if (m) o[m[1].toUpperCase()] = Number(m[2]); });
  return o;
}
/** The questions one student gets: all questions without a pool, plus a random draw from each pool. */
function drawQuestions_(quiz, qs) {
  const spec = parseDraw_(quiz.Draw), keep = [], byPool = {};
  qs.forEach(function (q) {
    const p = str_(q.Pool).toUpperCase();
    if (p && spec[p] !== undefined) (byPool[p] = byPool[p] || []).push(q); else keep.push(q);
  });
  Object.keys(byPool).forEach(function (p) { shuffle_(byPool[p].slice()).slice(0, spec[p]).forEach(function (q) { keep.push(q); }); });
  return qs.filter(function (q) { return keep.indexOf(q) > -1; });
}
function effectiveCount_(quiz, qs) {
  const spec = parseDraw_(quiz.Draw), pools = {};
  let n = 0;
  qs.forEach(function (q) { const p = str_(q.Pool).toUpperCase(); if (p && spec[p] !== undefined) pools[p] = (pools[p] || 0) + 1; else n++; });
  Object.keys(pools).forEach(function (p) { n += Math.min(spec[p], pools[p]); });
  return n;
}
/** Standing extra time from the roster: "1.5", "50%", "+50%" or "x1.5" → 1.5 (1 to 3). */
function timeFactor_(v) {
  const s = str_(v).toLowerCase().replace(/\s+/g, '');
  if (!s) return 1;
  let f;
  const pct = s.match(/^\+?(\d+(?:\.\d+)?)%$/);
  if (pct) f = 1 + Number(pct[1]) / 100; else f = Number(s.replace(/^x/, ''));
  return isNaN(f) || f < 1 ? 1 : Math.min(3, Math.round(f * 100) / 100);
}
/** Final mark scaled to the quiz's "report out of" value (e.g. 12/15 → 1.6/2), or null. */
function scaled_(final, max, outOf) {
  const o = Number(outOf);
  if (str_(outOf) === '' || isNaN(o) || o <= 0 || !(max > 0)) return null;
  return Math.round(final / max * o * 100) / 100;
}
function optionKeys_(q) { return OPTION_KEYS.filter(function (k) { return str_(q[k]) !== ''; }); }
/** Image column → a picture address phones can load. Google Drive links (shared "Anyone with the link") are converted. */
function imageUrl_(v) {
  const u = str_(v);
  if (!u) return '';
  const m = u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=|thumbnail\?id=)([\w-]{20,})/) || u.match(/docs\.google\.com\/uc\?.*id=([\w-]{20,})/);
  if (m) return 'https://drive.google.com/thumbnail?id=' + m[1] + '&sz=w1200';
  return /^https:\/\//i.test(u) ? u : '';
}

/** Seconds left: the student's own extended deadline if set; otherwise the timer, cut short by the quiz's closing time. */
function remaining_(quiz, a) {
  const now = Date.now();
  const own = time_(a.Deadline);
  if (own !== null) return Math.round((own - now) / 1000);
  const d = num_(quiz.DurationMin, 0), x = Math.max(1, num_(a.TimeX, 1));
  let close = time_(quiz.ClosesAt);
  if (close !== null && x > 1 && d) close += d * (x - 1) * 60000;   // standing extra time also extends the closing time
  let end = d ? new Date(a.StartedAt).getTime() + d * x * 60000 : null;
  if (close !== null) end = end === null ? close : Math.min(end, close);
  return end === null ? null : Math.round((end - now) / 1000);
}
function expired_(quiz, a) { const r = remaining_(quiz, a); return r !== null && r <= -GRACE_SEC; }

// Scoring
function norm_(s) {
  return String(s == null ? '' : s).toLowerCase()
    .replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"')
    .replace(/\s+/g, ' ').trim().replace(/[.!?;,]+$/, '').trim();
}
function isCorrect_(q, given) {
  if (str_(given) === '' || qType_(q) === 'essay') return false;   // essays are always marked by the teacher
  if (qType_(q) === 'mcq') return str_(given).toUpperCase() === str_(q.Answer).toUpperCase();
  const accepted = [q.Answer].concat(str_(q.Accept).split('|')).map(norm_).filter(Boolean);
  return accepted.indexOf(norm_(given)) > -1;
}

/** fresh = a.Answers was just set by the student's own submit; otherwise the latest saved answers are used. */
function finalize_(T, a, quiz, status, fresh) {
  const map = {};
  questionsCached_(quiz.QuizID).forEach(function (q) { map[str_(q.QID)] = q; });
  if (!fresh) a.Answers = latestAnswers_(a);
  const ans = parse_(a.Answers, {});
  let auto = 0, max = 0;
  const items = parse_(a.Order, []).map(function (o) {
    const q = map[o.q];
    if (!q) return null;
    const pts = num_(q.Points, 1), earned = earnedOf_(q, ans[o.q]);
    auto += earned; max += pts;
    return { q: o.q, ok: earned >= pts, earned: earned, points: pts };
  }).filter(Boolean);
  a.Status = status;
  a.SubmittedAt = new Date();
  a.AutoScore = auto;
  a.MaxScore = max;
  a.FinalScore = auto;
  a.Items = JSON.stringify(items);
  writeRow_(T, a);
  cache_().removeAll(['ans:' + str_(a.AttemptID), 'af:' + str_(a.AttemptID)]);
}

/**
 * Collects an unfinished attempt for the teacher. T may have been read a few seconds ago: if the student
 * submitted in the meantime, their own (newer) submission is kept and nothing is overwritten.
 */
function collect_(T, a, quiz, status, note) {
  const m = parse_(cache_().get('am:' + str_(a.AttemptID)), null);
  if (m && m.status !== 'in_progress') {
    const now = rowAt_(lite_('Attempts'), a._row, a.AttemptID);
    if (now && isFinished_(now)) return false;
  }
  addLog_(a, note);
  finalize_(T, a, quiz, status);
  return true;
}
/** How many essay answers on a finished paper still have no mark from the teacher (blank essays need none). */
function essaysToMark_(a, essays) {
  if (!essays.length || !isFinished_(a)) return 0;
  const m = parse_(a.Marking, {}), ans = parse_(a.Answers, {}), seen = parse_(a.Order, []).map(function (o) { return o.q; });
  return essays.filter(function (q) { return seen.indexOf(q) > -1 && str_(ans[q]) !== '' && !(m[q] && str_(m[q].pts) !== ''); }).length;
}

/** Question-by-question view of an attempt (used for teacher review and released results). */
function detail_(a, quiz, qmap) {
  const map = qmap || {};
  if (!qmap) questionsFor_(quiz.QuizID).forEach(function (q) { map[str_(q.QID)] = q; });
  const ans = parse_(a.Answers, {});
  const marking = parse_(a.Marking, {});
  return parse_(a.Order, []).map(function (o, i) {
    const q = map[o.q];
    if (!q) return null;
    const type = qType_(q);
    const given = str_(ans[o.q]);
    const pts = num_(q.Points, 1);
    const auto = earnedOf_(q, given), ok = auto >= pts;
    const mk = marking[o.q] || {};
    const marked = mk.pts !== undefined && mk.pts !== null && str_(mk.pts) !== '';
    return {
      n: i + 1, qid: o.q, type: type, prompt: str_(q.Prompt), image: imageUrl_(q.Image), points: pts, auto: auto, ok: ok,
      earned: marked ? num_(mk.pts, 0) : auto, marked: marked, comment: str_(mk.c), raw: given,
      given: answerText_(q, given),
      correct: keyText_(q, false),
      explanation: str_(q.Explanation)
    };
  }).filter(Boolean);
}
/** 'Correct' / 'Partly correct' / 'Incorrect' from the marks actually awarded. */
function verdict_(it) {
  if (it.earned >= it.points) return { label: 'Correct', color: '#15803d', cls: 'ok' };
  if (it.earned > 0) return { label: 'Partly correct', color: '#b45309', cls: 'part' };
  return { label: 'Incorrect', color: '#b91c1c', cls: 'bad' };
}

// Sessions
function newToken_() { return Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''); }

function throttle_(key, limit) {
  const c = CacheService.getScriptCache();
  const n = Number(c.get('f:' + key) || 0);
  if (n >= (limit || 8)) throw new Error('Too many failed attempts. Wait 10 minutes and try again.');
  return function () { c.put('f:' + key, String(n + 1), 600); };
}

function studentAuth_(token) {
  const c = CacheService.getScriptCache();
  const auth = parse_(token ? c.get('s:' + token) : null, null);
  if (!auth || !auth.sid) throw new Error('SESSION_EXPIRED');
  if (c.get('cur:' + auth.sid.toUpperCase()) !== token) throw new Error('SIGNED_IN_ELSEWHERE');
  return auth;
}

function teacherAuth_(token) {
  if (!token || CacheService.getScriptCache().get('t:' + token) !== '1') throw new Error('SESSION_EXPIRED');
}

function ownAttempt_(T, attemptId, sid) {
  const a = T.rows.find(function (r) { return str_(r.AttemptID) === str_(attemptId); });
  if (!a || str_(a.StudentID).toUpperCase() !== str_(sid).toUpperCase()) throw new Error('Attempt not found.');
  return a;
}

function findAttempt_(T, attemptId) {
  const a = T.rows.find(function (r) { return str_(r.AttemptID) === str_(attemptId); });
  if (!a) throw new Error('Attempt not found.');
  return a;
}

// STUDENT API
function studentLogin(id, code) {
  id = str_(id); code = str_(code);
  if (!id || !code) throw new Error('Enter your student ID and code.');
  const fail = throttle_('s:' + id.toUpperCase());
  const st = db_('Roster').rows.find(function (r) { return str_(r.StudentID).toUpperCase() === id.toUpperCase() && codeEq_(r.Code, code); });
  if (!st) { fail(); throw new Error('Student ID or code is incorrect.'); }
  const sid = str_(st.StudentID);
  const token = newToken_();
  const c = CacheService.getScriptCache();
  c.put('s:' + token, JSON.stringify({ sid: sid, code: code }), SESSION_SEC);
  c.put('cur:' + sid.toUpperCase(), token, SESSION_SEC);   // newest sign-in wins; older devices are signed out
  return { token: token, name: str_(st.Name), id: sid };
}

// LESSON BEFORE A QUIZ: a few cards (title, text, picture) a student studies before pressing Start.
// Shown only before the student starts, and again with their released result; hidden while they answer.
const LESSON_MAX = 45000;   // a Sheets cell holds 50,000 characters
function lessonClean_(cards) {
  if (!cards) return [];
  if (typeof cards === 'string') cards = parse_(cards, []);
  if (!Array.isArray(cards)) throw new Error('The lesson could not be read.');
  return cards.slice(0, 8).map(function (c) {
    c = c || {};
    const img = str_(c.img), t = str_(c.t).slice(0, 120), x = str_(c.x).slice(0, 2000);
    const okImg = /^data:image\/(png|jpeg|gif|webp|svg\+xml);base64,[A-Za-z0-9+\/=]+$/.test(img) ? img : imageUrl_(img);
    return { t: t, x: x, img: okImg };
  }).filter(function (c) { return c.t || c.x || c.img; });
}
function lessonText_(cards) {
  const list = lessonClean_(cards);
  if (!list.length) return '';
  const txt = JSON.stringify(list);
  if (txt.length > LESSON_MAX) throw new Error('The lesson is too large (' + Math.round(txt.length / 1000) + ' KB). Use smaller pictures or picture links.');
  return txt;
}
function lessonCards_(q) { return str_(q.Lesson) ? lessonClean_(str_(q.Lesson)) : []; }
function teacherLesson(token, quizId) { teacherAuth_(token); return { cards: lessonCards_(findQuiz_(quizId)) }; }
/** cards = [{ t, x, img }] or empty to remove the lesson. */
function teacherSetLesson(token, quizId, cards) {
  teacherAuth_(token);
  const txt = lessonText_(cards);
  return withLock_(function () {
    const T = db_('Quizzes');
    ensureCol_(T, 'Lesson');
    const q = findQuizIn_(T, quizId);
    q.Lesson = txt;
    writeCells_(T, q, ['Lesson']);
    cache_().remove('qz:' + str_(q.QuizID));
    return { lesson: lessonCards_(q).length };
  });
}
function studentLesson(token, quizId) {
  const auth = studentAuth_(token), sid = auth.sid;
  const quiz = findQuiz_(quizId);
  if (!enrollFor_(auth, quiz)) throw new Error('This quiz is not assigned to you.');
  const a = db_('Attempts').rows.find(function (x) { return str_(x.StudentID).toUpperCase() === sid.toUpperCase() && str_(x.QuizID) === str_(quiz.QuizID); });
  const before = !a && isOpen_(quiz);
  const after = a && isFinished_(a) && bool_(quiz.Released) && bool_(a.Approved);
  if (!before && !after) throw new Error('The lesson is shown before you start, and again with your result.');
  return { title: str_(quiz.Title), cards: lessonCards_(quiz) };
}

function studentHome(token) {
  const auth = studentAuth_(token), sid = auth.sid;
  const enr = enrollments_(auth);
  if (!enr.length) throw new Error('SESSION_EXPIRED');
  const clist = courses_();
  const atts = db_('Attempts').rows.filter(function (a) { return str_(a.StudentID).toUpperCase() === sid.toUpperCase(); });
  const qRows = db_('Questions').rows;
  const list = [];
  const passes = retakePasses_();
  db_('Quizzes').rows.forEach(function (q) {
    const me = enrollFor_(auth, q, clist);
    if (!me) return;
    const a = atts.find(function (x) { return str_(x.QuizID) === str_(q.QuizID); });
    let state;
    let opensAt = null;
    const pass = !a && (passes['rt:' + str_(q.QuizID) + ':' + sid.toUpperCase()] || 0) > Date.now();
    if (a && isFinished_(a)) state = bool_(q.Released) && bool_(a.Approved) ? 'result' : 'submitted';
    else if (a ? canContinue_(q, a) : (isOpen_(q) || pass)) state = a ? 'in_progress' : 'available';
    else if (!a && time_(q.OpensAt) !== null && time_(q.OpensAt) > Date.now()) { state = 'upcoming'; opensAt = time_(q.OpensAt); }
    else return;
    list.push({ opensAt: opensAt, closesAt: time_(q.ClosesAt),
      quizId: str_(q.QuizID), title: str_(q.Title), state: state, course: courseInfo_(courseOf_(q), clist).name,
      duration: Math.round(num_(q.DurationMin, 0) * (a && a.TimeX ? num_(a.TimeX, 1) : timeFactor_(me.ExtraTime))),
      maxExits: str_(q.MaxExits) === '' ? null : num_(q.MaxExits, 0),
      needsCode: state === 'available' && !!str_(q.StartCode) && !pass, retake: pass, hasLesson: !!str_(q.Lesson),
      count: effectiveCount_(q, qRows.filter(function (r) { return str_(r.QuizID) === str_(q.QuizID); }))
    });
  });
  return { name: str_(enr[0].Name), id: sid, quizzes: list };
}

function startQuiz(token, quizId, startCode) {
  const auth = studentAuth_(token), sid = auth.sid;
  const quiz = findQuiz_(quizId);
  const st = enrollFor_(auth, quiz);
  if (!st) throw new Error('This quiz is not assigned to you.');
  const key = 'at:' + str_(quiz.QuizID) + ':' + sid.toUpperCase();
  let T, a;
  const find = function () {
    T = db_('Attempts');
    a = T.rows.find(function (x) { return str_(x.StudentID).toUpperCase() === sid.toUpperCase() && str_(x.QuizID) === str_(quiz.QuizID); });
  };
  find();   // read without the lock; only creating a new attempt needs it
  if (a && isFinished_(a)) return { finished: true, status: str_(a.Status) };
  const qs = questionsFor_(quiz.QuizID);

  if (!a) {
    const pass = retakePass_(quiz.QuizID, sid);   // the teacher let this student retake, possibly after closing
    if (!isOpen_(quiz) && !pass) throw new Error('This quiz is closed.');
    if (!qs.length) throw new Error('This quiz has no questions yet.');
    const code = pass ? '' : str_(quiz.StartCode);
    if (code) {   // a code shown in class, so nobody starts from home
      if (!str_(startCode)) throw new Error('START_CODE');
      const fail = throttle_('c:' + sid.toUpperCase(), 8);
      if (str_(startCode).toUpperCase() !== code.toUpperCase()) { fail(); throw new Error('That start code is not right. Check the code on the board.'); }
    }
    const order = drawQuestions_(quiz, qs).map(function (q) {
      const t = qType_(q);
      if (t === 'match') { const ks = optionKeys_(q); return { q: str_(q.QID), t: 'm', o: shuffle_(ks.slice()), r: derange_(ks) }; }
      if (t === 'order') return { q: str_(q.QID), t: 'r', o: derange_(optionKeys_(q)) };
      const o = t === 'mcq' ? optionKeys_(q) : [];
      const tf = o.length === 2 && /^true$/i.test(str_(q.A)) && /^false$/i.test(str_(q.B));   // True/False keeps its order
      return { q: str_(q.QID), o: bool_(quiz.ShuffleOptions) && !tf ? shuffle_(o) : o };
    });
    if (bool_(quiz.ShuffleQuestions)) shuffle_(order);
    if (bool_(quiz.WritingLast)) {   // writing (essay) questions stay at the end, in their own order
      const essayIds = qs.filter(function (q) { return qType_(q) === 'essay'; }).map(function (q) { return str_(q.QID); });
      const isEssay = function (x) { return essayIds.indexOf(x.q) > -1; };
      const rank = function (x) { return essayIds.indexOf(x.q); };   // sheet order
      const last = order.filter(isEssay).sort(function (x, y) { return rank(x) - rank(y); });
      const rest = order.filter(function (x) { return !isEssay(x); });
      order.length = 0; rest.concat(last).forEach(function (x) { order.push(x); });
    }
    withLock_(function () {
      if (cache_().get(key)) { find(); if (a) return; }   // started a moment ago on another device
      a = {
        AttemptID: 'A' + Date.now().toString(36) + Math.floor(Math.random() * 1e8).toString(36),
        QuizID: str_(quiz.QuizID), StudentID: sid, Name: str_(st.Name), Status: 'in_progress',
        StartedAt: new Date(), Exits: 0, ExitLog: '', Order: JSON.stringify(order), Answers: '{}',
        Approved: false, Emailed: false, Course: courseOf_(quiz), TimeX: timeFactor_(st.ExtraTime) > 1 ? timeFactor_(st.ExtraTime) : ''
      };
      const prev = T.rows.filter(function (x) { return str_(x.StudentID).toUpperCase() === sid.toUpperCase() && baseQuizId_(x.QuizID) === str_(quiz.QuizID) && str_(x.QuizID) !== str_(quiz.QuizID); }).length;
      if (pass && !isOpen_(quiz)) {   // quiz closed for the class: this student gets their own deadline
        const dur = num_(quiz.DurationMin, 0), x = Math.max(1, num_(a.TimeX, 1));
        a.Deadline = new Date(dur ? Date.now() + dur * x * 60000 : pass);
      }
      addLog_(a, 'started' + (prev ? ' (retake ' + (prev + 1) + ')' : '') + (a.TimeX ? ' (extra time ×' + a.TimeX + ')' : ''));
      appendRow_(T, a);
      cache_().put(key, str_(a.AttemptID), CACHE_SEC);
      if (pass) clearRetakePass_(quiz.QuizID, sid);
    });
    if (isFinished_(a)) return { finished: true, status: str_(a.Status) };
  } else {
    if (!canContinue_(quiz, a)) throw new Error('This quiz is closed.');
    addLog_(a, 'rejoined (signed in again)');
    writeCells_(T, a, ['ExitLog']);
  }

  if (expired_(quiz, a)) {
    withLock_(function () { finalize_(T, a, quiz, 'timeout'); });
    return { finished: true, status: 'timeout' };
  }

  const map = {};
  qs.forEach(function (q) { map[str_(q.QID)] = q; });
  const entries = {};
  const questions = parse_(a.Order, []).map(function (o) {
    const q = map[o.q];
    if (!q) return null;
    entries[o.q] = o;
    const out = { qid: o.q, type: qType_(q), prompt: str_(q.Prompt), points: num_(q.Points, 1), image: imageUrl_(q.Image), options: [] };
    if (o.t === 'm') {
      out.left = o.o.map(function (k) { return { key: k, text: pairOf_(q, k).l }; });
      out.right = o.r.map(function (k, i) { return { id: i + 1, text: pairOf_(q, k).r }; });
    } else if (o.t === 'r') {
      out.items = o.o.map(function (k, i) { return { id: i + 1, text: str_(q[k]) }; });
    } else {
      out.options = o.o.filter(function (k) { return str_(q[k]) !== ''; }).map(function (k) { return { key: k, text: str_(q[k]) }; });
    }
    return out;
  }).filter(Boolean);
  const saved = parse_(latestAnswers_(a), {}), answers = {};
  Object.keys(saved).forEach(function (k) { answers[k] = toClient_(entries[k], saved[k]); });

  return {
    finished: false, attemptId: str_(a.AttemptID), title: str_(quiz.Title),
    remainingSec: remaining_(quiz, a), exits: num_(a.Exits, 0),
    maxExits: str_(quiz.MaxExits) === '' ? null : num_(quiz.MaxExits, 0),
    answers: answers, questions: questions, watermark: str_(st.Name) + ' · ' + sid
  };
}

function cleanAnswers_(answers, a) {
  const entries = {};
  parse_(a.Order, []).forEach(function (o) { entries[o.q] = o; });
  const out = {};
  Object.keys(answers || {}).forEach(function (k) {
    const o = entries[k];
    if (!o) return;
    let v = String(answers[k] == null ? '' : answers[k]);
    if (o.t === 'm') v = fromClientMatch_(o, v);
    else if (o.t === 'r') v = fromClientOrder_(o, v);
    else if (o.o.length) { v = v.slice(0, 5); if (v && o.o.indexOf(v.toUpperCase()) === -1) v = null; }   // invalid option
    else v = v.slice(0, 6000);
    if (v !== null) out[k] = v;
  });
  return out;
}
/**
 * Phones never see which right-hand item belongs to which left one (or the correct order):
 * they send positions ("A=2;B=1" / "3,1,2"), stored here as letters ("A=C;B=A" / "C,A,B").
 */
function fromClientMatch_(o, v) {
  if (!v) return '';
  const res = [];
  v.split(';').forEach(function (p) {
    const kv = p.split('='), n = Number(kv[1]);
    if (o.o.indexOf(kv[0]) > -1 && n >= 1 && n <= o.r.length && res.every(function (x) { return x.indexOf(kv[0] + '=') !== 0; })) res.push(kv[0] + '=' + o.r[n - 1]);
  });
  return res.join(';');
}
function fromClientOrder_(o, v) {
  if (!v) return '';
  const ids = v.split(',').map(Number);
  if (ids.length !== o.o.length || ids.slice().sort(function (x, y) { return x - y; }).join() !== o.o.map(function (x, i) { return i + 1; }).join()) return null;
  return ids.map(function (i) { return o.o[i - 1]; }).join(',');
}
function toClient_(o, v) {
  if (!v || !o) return v;
  if (o.t === 'm') return v.split(';').map(function (p) { const kv = p.split('='); return kv[0] + '=' + (o.r.indexOf(kv[1]) + 1); }).join(';');
  if (o.t === 'r') return v.split(',').map(function (k) { return o.o.indexOf(k) + 1; }).join(',');
  return v;
}

/** Autosave and heartbeat. Fast path: no lock and no sheet read; the sheet copy is refreshed every FLUSH_SEC. */
function saveAnswers(token, attemptId, answers) {
  const sid = studentAuth_(token).sid;
  const c = cache_();
  const m = attemptMeta_(attemptId, sid);
  if (m.status !== 'in_progress') return { finished: true, status: m.status };
  const quiz = quizCached_(m.quizId);
  const view = { StartedAt: m.started, Deadline: m.deadline, Order: JSON.stringify(m.order), TimeX: m.x || 1 };
  if (expired_(quiz, view)) {
    return withLock_(function () {
      const r = attemptRow_(attemptId, sid);
      if (!isFinished_(r.a)) finalize_(r.T, r.a, quizCached_(r.a.QuizID), 'timeout');
      return { finished: true, status: str_(r.a.Status) };
    });
  }
  const json = JSON.stringify(cleanAnswers_(answers, view));
  c.put('ans:' + m.id, json, CACHE_SEC);
  if (Date.now() - Number(c.get('af:' + m.id) || 0) > FLUSH_SEC * 1000) {
    c.put('af:' + m.id, String(Date.now()), CACHE_SEC);
    const r = attemptRow_(attemptId, sid);
    if (isFinished_(r.a)) return { finished: true, status: str_(r.a.Status) };
    r.a.Answers = json;
    writeCells_(r.T, r.a, ['Answers']);
    return { ok: true, remainingSec: remaining_(quiz, r.a) };
  }
  return { ok: true, remainingSec: remaining_(quiz, view) };
}

/** count === false records a note only (e.g. focus lost while the page stayed visible). */
function logExit(token, attemptId, kind, count) {
  const sid = studentAuth_(token).sid;
  const r = attemptRow_(attemptId, sid), T = r.T, a = r.a;
  if (isFinished_(a)) return { finished: true, status: str_(a.Status) };
  const quiz = quizCached_(a.QuizID);
  if (count === false) {
    addLog_(a, 'note (not counted): ' + str_(kind).slice(0, 60));
    writeCells_(T, a, ['ExitLog']);
    return { finished: false, noted: true };
  }
  a.Exits = num_(a.Exits, 0) + 1;
  addLog_(a, 'EXIT ' + a.Exits + ': ' + str_(kind).slice(0, 60));
  const max = str_(quiz.MaxExits) === '' ? null : num_(quiz.MaxExits, 0);
  if (max !== null && a.Exits > max) {
    finalize_(T, a, quiz, 'locked');
    return { finished: true, status: 'locked', exits: a.Exits, max: max };
  }
  writeCells_(T, a, ['Exits', 'ExitLog']);
  return { finished: false, exits: a.Exits, max: max };
}

/** Submits one student's own row; other students are never blocked by it. */
function submitQuiz(token, attemptId, answers) {
  const sid = studentAuth_(token).sid;
  const r = attemptRow_(attemptId, sid), a = r.a;
  if (isFinished_(a)) return { finished: true, status: str_(a.Status) };
  const quiz = quizCached_(a.QuizID);
  const late = expired_(quiz, a);
  if (!late) a.Answers = JSON.stringify(cleanAnswers_(answers, a));
  finalize_(r.T, a, quiz, late ? 'timeout' : 'submitted', !late);
  return { finished: true, status: str_(a.Status) };
}

function studentResult(token, quizId) {
  const sid = studentAuth_(token).sid;
  const quiz = findQuiz_(quizId);
  const a = db_('Attempts').rows.find(function (x) {
    return str_(x.StudentID).toUpperCase() === sid.toUpperCase() && str_(x.QuizID) === str_(quizId);
  });
  if (!a || !isFinished_(a) || !bool_(quiz.Released) || !bool_(a.Approved)) throw new Error('Results are not released yet.');
  return {
    title: str_(quiz.Title), score: num_(a.FinalScore, 0), max: num_(a.MaxScore, 0),
    reported: scaled_(num_(a.FinalScore, 0), num_(a.MaxScore, 0), quiz.OutOf), outOf: str_(quiz.OutOf) === '' ? null : num_(quiz.OutOf, 0),
    feedback: str_(a.Feedback).replace(/^'/, ''), items: studentItems_(a, quiz)
  };
}
/** With ShowKey: every question. Without: only questions the teacher commented on, without the key. */
function studentItems_(a, quiz) {
  const items = detail_(a, quiz);
  items.forEach(function (it) { if (it.type === 'essay') it.correct = ''; });
  if (bool_(quiz.ShowKey)) return items;
  const notes = items.filter(function (it) { return it.comment; }).map(function (it) {
    return { n: it.n, prompt: it.prompt, image: it.image, points: it.points, earned: it.earned, comment: it.comment, given: it.given, hideKey: true };
  });
  return notes.length ? notes : null;
}

// TEACHER API
/** device = a random ID kept by the teacher's browser: wrong guesses on one device no longer lock everyone out. */
function teacherLogin(pw, device) {
  const saved = PropertiesService.getScriptProperties().getProperty('TEACHER_PASSWORD');
  if (!saved || saved === DEFAULT_PASSWORD) throw new Error('Set TEACHER_PASSWORD in Code.gs and run setup() first.');
  const dev = str_(device).replace(/[^\w-]/g, '').slice(0, 40) || 'unknown';
  const failDevice = throttle_('teacher:' + dev, 8);
  const failAll = throttle_('teacher-all', 200);       // backstop against mass guessing
  if (str_(pw) !== saved) { failDevice(); failAll(); throw new Error('Wrong password.'); }
  const token = newToken_();
  CacheService.getScriptCache().put('t:' + token, '1', SESSION_SEC);
  return { token: token };
}

function teacherQuizzes(token) {
  teacherAuth_(token);
  const qRows = db_('Questions').rows;
  const aRows = db_('Attempts').rows;
  const roster = db_('Roster').rows;
  const quizzes = db_('Quizzes').rows.map(function (q) {
    const id = str_(q.QuizID);
    return {
      quizId: id, title: str_(q.Title), group: str_(q.Group), open: isOpen_(q), released: bool_(q.Released), archived: bool_(q.Archived),
      course: courseOf_(q),
      count: qRows.filter(function (r) { return str_(r.QuizID) === id; }).length,
      attempts: aRows.filter(function (r) { return str_(r.QuizID) === id; }).length
    };
  });
  // Courses from the Courses sheet, plus any course code used in Roster/Quizzes but not listed there
  const list = courses_();
  roster.concat(db_('Quizzes').rows).forEach(function (r) {
    const id = courseOf_(r);
    if (!list.some(function (c) { return c.id === id; })) list.push({ id: id, name: id, active: true });
  });
  const courses = list.filter(function (c) { return c.active; }).map(function (c) {
    return {
      id: c.id, name: c.name,
      students: roster.filter(function (r) { return courseOf_(r) === c.id; }).length,
      quizzes: quizzes.filter(function (q) { return q.course === c.id && !q.archived; }).length
    };
  });
  let url = '';
  try { url = appUrl_(); } catch (e) {}
  return { courses: courses, quizzes: quizzes, url: url };
}

function teacherBoard(token, quizId) {
  teacherAuth_(token);
  const quiz = findQuiz_(quizId);
  let T = db_('Attempts');
  // Collect attempts whose time (or the quiz's closing time) has passed but were never submitted
  const stale = T.rows.filter(function (a) { return str_(a.QuizID) === str_(quizId) && !isFinished_(a) && expired_(quiz, a); });
  if (stale.length) withLock_(function () {
    T = db_('Attempts');
    T.rows.forEach(function (a) {
      if (str_(a.QuizID) === str_(quizId) && !isFinished_(a) && expired_(quiz, a)) collect_(T, a, quiz, 'timeout', 'time ended (collected automatically)');
    });
  });
  const atts = T.rows.filter(function (a) { return str_(a.QuizID) === str_(quizId); });
  const earlier = {};   // papers kept from before a retake, by student
  T.rows.forEach(function (a) {
    if (str_(a.QuizID) === str_(quizId) || baseQuizId_(a.QuizID) !== str_(quizId)) return;
    const k = str_(a.StudentID).toUpperCase();
    (earlier[k] = earlier[k] || []).push({ attemptId: str_(a.AttemptID), status: str_(a.Status), started: fmtTime_(a.StartedAt),
      auto: str_(a.AutoScore) === '' ? null : num_(a.AutoScore, 0), max: str_(a.MaxScore) === '' ? null : num_(a.MaxScore, 0) });
  });
  const allQs = questionsFor_(quiz.QuizID);
  const essays = allQs.filter(function (q) { return qType_(q) === 'essay'; }).map(function (q) { return str_(q.QID); });
  const toMark = function (a) { return essaysToMark_(a, essays); };
  const roster = db_('Roster').rows.filter(function (s) { return courseOf_(s) === courseOf_(quiz) && groupMatch_(quiz.Group, s.Group); });
  const rows = [];
  const seen = {};
  atts.forEach(function (a) {
    seen[str_(a.StudentID).toUpperCase()] = true;
    const st = roster.find(function (s) { return str_(s.StudentID).toUpperCase() === str_(a.StudentID).toUpperCase(); });
    rows.push({
      attemptId: str_(a.AttemptID), sid: str_(a.StudentID), name: str_(a.Name), status: str_(a.Status),
      hasEmail: !!(st && str_(st.Email)), exits: num_(a.Exits, 0), log: str_(a.ExitLog),
      started: fmtTime_(a.StartedAt), submitted: fmtTime_(a.SubmittedAt),
      remainingSec: isFinished_(a) ? null : remaining_(quiz, a), extended: time_(a.Deadline) !== null,
      answered: answeredCount_(isFinished_(a) ? a.Answers : latestAnswers_(a)),
      auto: str_(a.AutoScore) === '' ? null : num_(a.AutoScore, 0),
      max: str_(a.MaxScore) === '' ? null : num_(a.MaxScore, 0),
      final: str_(a.FinalScore) === '' ? null : num_(a.FinalScore, 0),
      feedback: str_(a.Feedback), approved: bool_(a.Approved), emailed: bool_(a.Emailed), toMark: toMark(a),
      timeX: num_(a.TimeX, 1) > 1 ? num_(a.TimeX, 1) : null, earlier: earlier[str_(a.StudentID).toUpperCase()] || []
    });
  });
  const passes = retakePasses_();
  roster.forEach(function (s) {
    if (seen[str_(s.StudentID).toUpperCase()]) return;
    const until = passes['rt:' + str_(quiz.QuizID) + ':' + str_(s.StudentID).toUpperCase()] || 0;
    rows.push({ attemptId: '', sid: str_(s.StudentID), name: str_(s.Name), status: 'not_started', exits: 0,
      timeX: timeFactor_(s.ExtraTime) > 1 ? timeFactor_(s.ExtraTime) : null, earlier: earlier[str_(s.StudentID).toUpperCase()] || [],
      retakeUntil: until > Date.now() ? until : null });
  });
  return {
    quiz: {
      quizId: str_(quiz.QuizID), title: str_(quiz.Title), open: isOpen_(quiz), released: bool_(quiz.Released),
      opensAt: time_(quiz.OpensAt), closesAt: time_(quiz.ClosesAt), count: effectiveCount_(quiz, allQs),
      outOf: str_(quiz.OutOf) === '' ? null : num_(quiz.OutOf, 0), startCode: str_(quiz.StartCode),
      essays: essays.length, archived: bool_(quiz.Archived), lesson: lessonCards_(quiz).length,
      course: courseOf_(quiz), courseName: courseInfo_(courseOf_(quiz)).name,
      maxExits: str_(quiz.MaxExits) === '' ? null : num_(quiz.MaxExits, 0), duration: num_(quiz.DurationMin, 0), group: str_(quiz.Group) || 'ALL'
    },
    rows: rows
  };
}

function answeredCount_(json) {
  const o = parse_(json, {});
  return Object.keys(o).filter(function (k) { return str_(o[k]) !== ''; }).length;
}

function teacherDetail(token, attemptId) {
  teacherAuth_(token);
  const a = findAttempt_(db_('Attempts'), attemptId);
  const quiz = findQuiz_(a.QuizID);
  if (!isFinished_(a)) a.Answers = latestAnswers_(a);
  return { name: str_(a.Name), sid: str_(a.StudentID), log: str_(a.ExitLog), items: detail_(a, quiz),
    finished: isFinished_(a), final: num_(a.FinalScore, 0), max: num_(a.MaxScore, 0), earlier: str_(a.QuizID) !== str_(quiz.QuizID) };
}

function teacherSave(token, attemptId, finalScore, feedback, approved) {
  teacherAuth_(token);
  return withLock_(function () {
    const T = db_('Attempts');
    const a = findAttempt_(T, attemptId);
    if (!isFinished_(a)) throw new Error('This attempt is still in progress.');
    const n = Number(finalScore);
    if (str_(finalScore) === '' || isNaN(n) || n < 0) throw new Error('Enter a valid score.');
    const top = num_(a.MaxScore, 0);
    if (top > 0 && n > top) throw new Error('The Final mark cannot be more than ' + top + ' for this paper.');
    a.FinalScore = n;
    a.Feedback = safeText_(String(feedback || '').slice(0, 2000));
    a.Approved = !!approved;
    writeRow_(T, a);
    return { ok: true };
  });
}

/** marks = { QID: { pts: number or '', c: comment } }. Recalculates the Final mark from the per-question marks. */
function teacherSaveMarking(token, attemptId, marks) {
  teacherAuth_(token);
  return withLock_(function () {
    const T = db_('Attempts');
    if (T.head.indexOf('Marking') === -1) throw new Error('The Attempts sheet needs a Marking column: run setup() once in the script editor.');
    const a = findAttempt_(T, attemptId);
    if (!isFinished_(a)) throw new Error('This attempt is still in progress.');
    const quiz = findQuiz_(a.QuizID);
    const qmap = {};
    questionsFor_(quiz.QuizID).forEach(function (q) { qmap[str_(q.QID)] = q; });
    const clean = {};
    Object.keys(marks || {}).forEach(function (qid) {
      const q = qmap[qid];
      if (!q) return;
      const pts = num_(q.Points, 1), m = marks[qid] || {}, entry = {};
      if (str_(m.pts) !== '') {
        const v = Number(m.pts);
        if (isNaN(v) || v < 0 || v > pts) throw new Error('Question ' + qid + ': marks must be between 0 and ' + pts + '.');
        entry.pts = v;
      }
      const c = String(m.c == null ? '' : m.c).trim().slice(0, 1000);
      if (c) entry.c = c;
      if (Object.keys(entry).length) clean[qid] = entry;
    });
    a.Marking = Object.keys(clean).length ? JSON.stringify(clean) : '';
    a.FinalScore = detail_(a, quiz).reduce(function (sum, it) { return sum + it.earned; }, 0);
    writeRow_(T, a);
    return { final: num_(a.FinalScore, 0), max: num_(a.MaxScore, 0) };
  });
}

function teacherApproveAll(token, quizId) {
  teacherAuth_(token);
  return withLock_(function () {
    const T = db_('Attempts');
    const essays = questionsFor_(quizId).filter(function (q) { return qType_(q) === 'essay'; }).map(function (q) { return str_(q.QID); });
    let n = 0, skipped = 0;
    T.rows.forEach(function (a) {
      if (str_(a.QuizID) !== str_(quizId) || !isFinished_(a) || bool_(a.Approved)) return;
      if (essaysToMark_(a, essays)) { skipped++; return; }   // an unmarked essay would be released as 0
      a.Approved = true; writeRow_(T, a); n++;
    });
    return { approved: n, skipped: skipped };
  });
}

function teacherSetQuiz(token, quizId, field, value) {
  teacherAuth_(token);
  if (['Open', 'Released'].indexOf(field) === -1) throw new Error('Invalid setting.');
  return withLock_(function () {
    const T = db_('Quizzes');
    const q = T.rows.find(function (r) { return str_(r.QuizID) === str_(quizId); });
    if (!q) throw new Error('Quiz not found.');
    q[field] = !!value;
    if (field === 'Open' && value && str_(q.StartCode)) q.StartCode = newStartCode_();   // a fresh start code each time the quiz is opened
    if (field === 'Open') {   // switching by hand replaces any schedule
      q.OpensAt = '';
      if (!value || (time_(q.ClosesAt) !== null && time_(q.ClosesAt) <= Date.now())) q.ClosesAt = '';
    }
    writeRow_(T, q);
    return { ok: true, startCode: str_(q.StartCode) };
  });
}
/** 4 characters without look-alikes (no 0/O, 1/I/L). */
function newStartCode_() {
  const a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let c = '';
  for (let i = 0; i < 4; i++) c += a.charAt(Math.floor(Math.random() * a.length));
  return /^\d+$/.test(c) ? newStartCode_() : c;   // all digits could be stored as a number by Sheets
}
/** Teacher changes the start code from the quiz page; '' = random new code. */
function teacherSetStartCode(token, quizId, code) {
  teacherAuth_(token);
  code = str_(code).toUpperCase().replace(/\s+/g, '');
  if (code && !/^[A-Z0-9]{3,12}$/.test(code)) throw new Error('Start code: 3–12 letters or numbers.');
  return withLock_(function () {
    const T = db_('Quizzes'), q = findQuizIn_(T, quizId);
    if (T.head.indexOf('StartCode') === -1) throw new Error('The Quizzes sheet needs new columns: run setup() once in the script editor.');
    q.StartCode = code || newStartCode_();
    writeRow_(T, q);
    return { startCode: str_(q.StartCode) };
  });
}
/** Adds minutes to every student answering this quiz right now (works past the closing time too). */
function teacherExtraTimeAll(token, quizId, minutes) {
  teacherAuth_(token);
  const add = Number(minutes);
  if (isNaN(add) || add < 1 || add > 600) throw new Error('Enter extra minutes between 1 and 600.');
  return withLock_(function () {
    const T = db_('Attempts');
    if (T.head.indexOf('Deadline') === -1) throw new Error('The Attempts sheet needs a Deadline column: run setup() once in the script editor.');
    const quiz = findQuiz_(quizId), now = Date.now();
    let n = 0;
    T.rows.forEach(function (a) {
      if (str_(a.QuizID) !== str_(quizId) || isFinished_(a)) return;
      const rem = remaining_(quiz, a);
      if (rem === null) return;   // no time limit and no closing time: nothing to extend
      a.Deadline = new Date(now + Math.max(0, rem) * 1000 + add * 60000);
      addLog_(a, 'extra time +' + add + ' min (whole class)');
      writeRow_(T, a);
      n++;
    });
    return { students: n };
  });
}

/** opens/closes = milliseconds (from the teacher's browser clock zone) or '' to clear. */
function teacherSchedule(token, quizId, opens, closes) {
  teacherAuth_(token);
  const o = str_(opens) === '' ? null : Number(opens), c = str_(closes) === '' ? null : Number(closes);
  if ((o !== null && isNaN(o)) || (c !== null && isNaN(c))) throw new Error('Enter a valid date and time.');
  if (o !== null && c !== null && c <= o) throw new Error('The closing time must be after the opening time.');
  if (c !== null && c <= Date.now()) throw new Error('The closing time is already past.');
  return withLock_(function () {
    const T = db_('Quizzes');
    if (T.head.indexOf('OpensAt') === -1) throw new Error('The Quizzes sheet needs OpensAt and ClosesAt columns: run setup() once in the script editor.');
    const q = T.rows.find(function (r) { return str_(r.QuizID) === str_(quizId); });
    if (!q) throw new Error('Quiz not found.');
    q.OpensAt = o === null ? '' : new Date(o);
    q.ClosesAt = c === null ? '' : new Date(c);
    if (o === null && c !== null) q.Open = true;      // only a closing time: open now, close later
    if (o !== null) q.Open = false;                   // the opening time takes over
    if (o !== null && str_(q.StartCode)) q.StartCode = newStartCode_();   // fresh code for the scheduled opening
    writeRow_(T, q);
    return { open: isOpen_(q), opensAt: o, closesAt: c };
  });
}

function teacherCloseQuiz(token, quizId) {
  teacherAuth_(token);
  return withLock_(function () {
    const QT = db_('Quizzes');
    const quiz = QT.rows.find(function (r) { return str_(r.QuizID) === str_(quizId); });
    if (!quiz) throw new Error('Quiz not found.');
    quiz.Open = false; quiz.OpensAt = ''; quiz.ClosesAt = '';
    writeRow_(QT, quiz);
    const T = db_('Attempts');
    let n = 0;
    T.rows.forEach(function (a) {
      if (str_(a.QuizID) === str_(quizId) && !isFinished_(a)) { if (collect_(T, a, quiz, 'closed', 'collected by teacher')) n++; }
    });
    return { collected: n };
  });
}

function teacherForceSubmit(token, attemptId) {
  teacherAuth_(token);
  return withLock_(function () {
    const T = db_('Attempts');
    const a = findAttempt_(T, attemptId);
    if (isFinished_(a)) return { ok: true };
    collect_(T, a, findQuiz_(a.QuizID), 'closed', 'submitted by teacher');
    return { ok: true };
  });
}

/**
 * Gives one student more time, or reopens their finished attempt so they can continue (answers are kept).
 * minutes = extra minutes from now (or from their current end time if time is still running). 0 = just reopen.
 */
function teacherReopen(token, attemptId, minutes) {
  teacherAuth_(token);
  const add = Number(minutes || 0);
  if (isNaN(add) || add < 0 || add > 600) throw new Error('Enter extra minutes between 0 and 600.');
  return withLock_(function () {
    const T = db_('Attempts');
    if (T.head.indexOf('Deadline') === -1) throw new Error('The Attempts sheet needs a Deadline column: run setup() once in the script editor.');
    const a = findAttempt_(T, attemptId);
    const quiz = findQuiz_(a.QuizID);
    const now = Date.now(), was = str_(a.Status), done = isFinished_(a);
    const rem = remaining_(quiz, a);
    let end = time_(a.Deadline);
    if (add > 0) end = (rem === null ? now : now + Math.max(0, rem) * 1000) + add * 60000;
    if (rem !== null && rem < 60 && add === 0) throw new Error('Time is up for this student: add at least 1 extra minute.');
    if (!isOpen_(quiz) && !(end !== null && end > now)) throw new Error('The quiz is closed: add extra minutes so this student can continue.');
    if (!done && add === 0) return { ok: true };
    if (end !== null) a.Deadline = new Date(end);
    if (done) {
      a.Answers = str_(a.Answers) || '{}';
      a.Status = 'in_progress';
      a.SubmittedAt = ''; a.AutoScore = ''; a.MaxScore = ''; a.FinalScore = ''; a.Items = ''; a.Marking = '';
      a.Approved = false; a.Emailed = false;
      if (was === 'locked') a.Exits = 0;
      addLog_(a, 'reopened by teacher' + (add ? ' (+' + add + ' min)' : '') + (was === 'locked' ? ', warning count reset' : ''));
    } else {
      addLog_(a, 'extra time +' + add + ' min');
    }
    writeRow_(T, a);
    return { ok: true, remainingSec: remaining_(quiz, a) };
  });
}
/**
 * Retake: the student starts this quiz again from the beginning (new question order, full time, no answers).
 * Their current paper is kept for the record (QuizID becomes "QUIZ~R1"): it leaves the marks, downloads and emails,
 * and the board shows it under "Earlier paper". hours > 0 also lets them start while the quiz is closed,
 * without the start code, until that time (their own timer still applies).
 */
function teacherRetake(token, attemptId, hours) {
  teacherAuth_(token);
  const h = Number(hours || 0);
  if (isNaN(h) || h < 0 || h > 24 * 14) throw new Error('Choose how long the retake stays available (up to 14 days).');
  return withLock_(function () {
    const T = db_('Attempts');
    const a = findAttempt_(T, attemptId);
    const quiz = findQuiz_(a.QuizID);
    if (str_(a.QuizID) !== str_(quiz.QuizID)) throw new Error('This is already an earlier paper.');
    const sid = str_(a.StudentID).toUpperCase();
    const n = T.rows.filter(function (x) { return str_(x.StudentID).toUpperCase() === sid && baseQuizId_(x.QuizID) === str_(quiz.QuizID); }).length;
    if (!isFinished_(a)) { a.Answers = latestAnswers_(a); a.Status = 'reset'; a.SubmittedAt = new Date(); }
    a.QuizID = str_(quiz.QuizID) + '~R' + n;
    addLog_(a, 'reset by teacher for a retake (kept as earlier paper ' + n + ')');
    writeRow_(T, a);
    cache_().removeAll(['at:' + str_(quiz.QuizID) + ':' + sid, 'ans:' + str_(a.AttemptID), 'af:' + str_(a.AttemptID)]);
    let until = null;
    if (h > 0) { until = Date.now() + h * 3600000; PropertiesService.getScriptProperties().setProperty('rt:' + str_(quiz.QuizID) + ':' + sid, String(until)); }
    else clearRetakePass_(quiz.QuizID, sid);
    return { ok: true, until: until, open: isOpen_(quiz), startCode: !!str_(quiz.StartCode) };
  });
}
/** Lets a student who has not started yet begin while the quiz is closed (hours > 0), or removes that (hours = 0). */
function teacherRetakePass(token, quizId, studentId, hours) {
  teacherAuth_(token);
  const quiz = findQuiz_(quizId), sid = str_(studentId).toUpperCase(), h = Number(hours || 0);
  if (isNaN(h) || h < 0 || h > 24 * 14) throw new Error('Choose up to 14 days.');
  if (!h) { clearRetakePass_(quiz.QuizID, sid); return { ok: true, until: null }; }
  const until = Date.now() + h * 3600000;
  PropertiesService.getScriptProperties().setProperty('rt:' + str_(quiz.QuizID) + ':' + sid, String(until));
  return { ok: true, until: until };
}
function retakePasses_() {
  const all = PropertiesService.getScriptProperties().getProperties(), out = {};
  Object.keys(all).forEach(function (k) { if (k.indexOf('rt:') === 0) out[k] = Number(all[k]) || 0; });
  return out;
}
function retakePass_(quizId, sid) {
  const v = Number(PropertiesService.getScriptProperties().getProperty('rt:' + str_(quizId) + ':' + str_(sid).toUpperCase()) || 0);
  return v > Date.now() ? v : 0;
}
function clearRetakePass_(quizId, sid) { PropertiesService.getScriptProperties().deleteProperty('rt:' + str_(quizId) + ':' + str_(sid).toUpperCase()); }
/** Older name kept so a cached teacher page still works. */
function teacherUnlock(token, attemptId) { return teacherReopen(token, attemptId, 0); }

function esc_(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

/** Builds the result email (plain text + HTML) for one approved attempt. */
function resultEmail_(a, quiz, course, items, url) {
  const score = num_(a.FinalScore, 0), max = num_(a.MaxScore, 0);
  const pct = max > 0 ? Math.round(score / max * 100) : 0;
  const rep = scaled_(score, max, quiz.OutOf), outOf = num_(quiz.OutOf, 0);
  const fb = str_(a.Feedback).replace(/^'/, '');
  const title = str_(quiz.Title);
  const subject = course + ' | ' + title + ' | Your result';

  let body = 'Dear ' + str_(a.Name) + ',\n\n' +
    'Your result for "' + title + '" (' + course + ') has been released.\n\n' +
    (rep !== null ? 'Mark: ' + rep + ' / ' + outOf + '  (' + score + ' / ' + max + ' points, ' + pct + '%)\n' : 'Score: ' + score + ' / ' + max + ' (' + pct + '%)\n');
  if (fb) body += '\nTeacher feedback:\n' + fb + '\n';
  if (items) {
    body += '\nYour answers:\n';
    items.forEach(function (it) {
      body += '\n' + it.n + '. ' + it.prompt + '\n' +
        '   Your answer: ' + (it.given || '(no answer)') + '  [' + verdict_(it).label + ', ' + it.earned + ' / ' + it.points + ']\n' +
        (it.hideKey || !it.correct || it.earned >= it.points ? '' : '   Correct answer: ' + it.correct + '\n') +
        (it.explanation && !it.hideKey ? '   Note: ' + it.explanation + '\n' : '') +
        (it.comment ? "   Teacher's comment: " + it.comment + '\n' : '');
    });
  }
  if (url) body += '\nView online: ' + url + '\n';
  body += '\n' + SENDER_NAME + '\nThis is an automated message. Please reply to this email if you have a question about your result.';

  const td = 'padding:10px 12px;border-bottom:1px solid #e2e8f0;vertical-align:top;font-size:14px;';
  let rows = '';
  if (items) {
    items.forEach(function (it) {
      rows += '<tr>' +
        '<td style="' + td + 'color:#64748b;width:28px">' + it.n + '</td>' +
        '<td style="' + td + '"><div style="font-weight:bold;color:#1f2937">' + esc_(it.prompt) + '</div>' +
        '<div style="margin-top:4px;color:#475569">Your answer: <b>' + (it.given ? esc_(it.given) : '<i>no answer</i>') + '</b></div>' +
        (it.hideKey || !it.correct || it.earned >= it.points ? '' : '<div style="color:#475569">Correct answer: <b>' + esc_(it.correct) + '</b></div>') +
        (it.explanation && !it.hideKey ? '<div style="margin-top:4px;color:#64748b;font-style:italic">' + esc_(it.explanation) + '</div>' : '') +
        (it.comment ? '<div style="margin-top:6px;padding:6px 8px;background:#fef3c7;border-radius:6px;color:#78350f"><b>Teacher\'s comment:</b> ' + esc_(it.comment).replace(/\n/g, '<br>') + '</div>' : '') + '</td>' +
        '<td style="' + td + 'text-align:right;white-space:nowrap;font-weight:bold;color:' + verdict_(it).color + '">' +
        verdict_(it).label + '<div style="font-weight:normal;color:#64748b;font-size:12px">' + it.earned + ' / ' + it.points + '</div></td>' +
        '</tr>';
    });
  }
  const html =
    '<div style="background:#f4f6f9;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;color:#1f2937">' +
    '<div style="max-width:620px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden">' +
    '<div style="background:#1e3a5f;color:#ffffff;padding:18px 24px">' +
    '<div style="font-size:12px;letter-spacing:.6px;text-transform:uppercase;opacity:.8">' + esc_(course) + '</div>' +
    '<div style="font-size:20px;font-weight:bold;margin-top:2px">' + esc_(title) + '</div></div>' +
    '<div style="padding:22px 24px">' +
    '<p style="margin:0 0 12px;font-size:15px">Dear ' + esc_(a.Name) + ',</p>' +
    '<p style="margin:0 0 18px;font-size:15px">Your result for this quiz has been released.</p>' +
    '<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;background:#e8f0fa;border-radius:10px;margin-bottom:18px"><tr>' +
    '<td style="padding:16px 18px"><div style="font-size:12px;color:#475569;text-transform:uppercase;letter-spacing:.5px">Score</div>' +
    '<div style="font-size:30px;font-weight:bold;color:#1e3a5f">' + (rep !== null ? rep : score) + ' <span style="font-size:18px;color:#64748b">/ ' + (rep !== null ? outOf : max) + '</span></div>' +
    (rep !== null ? '<div style="font-size:12px;color:#64748b">' + score + ' / ' + max + ' points</div>' : '') + '</td>' +
    '<td style="padding:16px 18px;text-align:right;font-size:22px;font-weight:bold;color:#1e3a5f">' + pct + '%</td></tr></table>' +
    (fb ? '<div style="border-left:4px solid #2f6fb0;background:#f8fafc;padding:12px 14px;margin-bottom:18px;font-size:14px">' +
          '<div style="font-weight:bold;margin-bottom:4px">Teacher feedback</div>' + esc_(fb).replace(/\n/g, '<br>') + '</div>' : '') +
    (rows ? '<div style="font-weight:bold;font-size:15px;margin:6px 0 4px">Your answers</div>' +
            '<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse">' + rows + '</table>' : '') +
    (url ? '<p style="margin:18px 0 0;font-size:14px"><a href="' + esc_(url) + '" style="color:#2f6fb0">View online</a></p>' : '') +
    '</div>' +
    '<div style="padding:14px 24px;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b">' + esc_(SENDER_NAME) +
    '<br>This is an automated message. Please reply to this email if you have a question about your result.</div>' +
    '</div></div>';
  return { subject: subject, body: body, html: html };
}

function teacherEmail(token, quizId) {
  teacherAuth_(token);
  return withLock_(function () {
    const quiz = findQuiz_(quizId);
    if (!bool_(quiz.Released)) throw new Error('Release the results first, then send emails.');
    const emails = {};
    db_('Roster').rows.forEach(function (s) { emails[courseOf_(s) + '|' + str_(s.StudentID).toUpperCase()] = str_(s.Email); });
    const url = EMAIL_INCLUDE_LINK ? appUrl_() : '';
    const course = courseInfo_(courseOf_(quiz)).name;
    const T = db_('Attempts');
    let quota = MailApp.getRemainingDailyQuota();
    let sent = 0, noEmail = 0, waiting = 0;
    const failed = [];
    T.rows.forEach(function (a) {
      if (str_(a.QuizID) !== str_(quizId) || !isFinished_(a) || !bool_(a.Approved) || bool_(a.Emailed)) return;
      const to = emails[courseOf_(quiz) + '|' + str_(a.StudentID).toUpperCase()];
      if (!to) { noEmail++; return; }
      if (quota <= 0) { waiting++; return; }
      const mail = resultEmail_(a, quiz, course, studentItems_(a, quiz), url);
      try { MailApp.sendEmail({ to: to, subject: mail.subject, body: mail.body, htmlBody: mail.html, name: SENDER_NAME }); }
      catch (e) { failed.push(str_(a.Name) + ' (' + to + ')'); return; }
      a.Emailed = true;
      writeRow_(T, a);
      sent++; quota--;
    });
    return { sent: sent, noEmail: noEmail, waiting: waiting, quotaLeft: quota, failed: failed };
  });
}

// EXPORT: Word (.docx) and PDF records of submitted attempts
const STATUS_TEXT = {
  submitted: 'Submitted by the student', timeout: 'Submitted automatically when time ran out',
  locked: 'Submitted automatically (left the exam screen too often)', closed: 'Collected by the teacher', in_progress: 'In progress'
};
const STATUS_SHORT = { submitted: 'Submitted', timeout: 'Time ran out', locked: 'Auto-submitted (left screen)', closed: 'Collected by teacher' };
function fmtFull_(d) { return d ? Utilities.formatDate(new Date(d), Session.getScriptTimeZone(), 'dd MMM yyyy, HH:mm') : ''; }
function duration_(a) {
  if (!a.StartedAt || !a.SubmittedAt) return '';
  const s = Math.max(0, Math.round((new Date(a.SubmittedAt).getTime() - new Date(a.StartedAt).getTime()) / 1000));
  return Math.floor(s / 60) + ' min ' + (s % 60) + ' s';
}

/** One student's paper: every question as that student saw it, with their answer and the key. */
function paper_(a, quiz, qmap, group) {
  const ans = parse_(a.Answers, {});
  const marking = parse_(a.Marking, {});
  let auto = 0, max = 0;
  const items = parse_(a.Order, []).map(function (o, i) {
    const q = qmap[o.q];
    if (!q) return null;
    const type = qType_(q), given = str_(ans[o.q]), pts = num_(q.Points, 1), got = earnedOf_(q, given), ok = got >= pts;
    const key = str_(q.Answer).toUpperCase();
    const mk = marking[o.q] || {};
    const marked = mk.pts !== undefined && mk.pts !== null && str_(mk.pts) !== '';
    auto += got; max += pts;
    return {
      n: i + 1, qid: o.q, prompt: str_(q.Prompt) + (imageUrl_(q.Image) ? ' [picture]' : ''), type: type, points: pts, auto: got, ok: ok,
      earned: marked ? num_(mk.pts, 0) : got, marked: marked, comment: str_(mk.c),
      options: type === 'mcq' ? o.o.filter(function (k) { return str_(q[k]) !== ''; }).map(function (k, j) {
        return { label: String.fromCharCode(65 + j), text: str_(q[k]), chosen: given.toUpperCase() === k, correct: k === key };
      }) : [],
      given: answerText_(q, given),
      correct: keyText_(q, true),
      explanation: str_(q.Explanation)
    };
  }).filter(Boolean);
  const finalScore = str_(a.FinalScore) === '' ? auto : num_(a.FinalScore, 0);
  const maxScore = str_(a.MaxScore) === '' ? max : num_(a.MaxScore, 0);
  return {
    name: str_(a.Name), sid: str_(a.StudentID), group: group || '', status: STATUS_TEXT[str_(a.Status)] || str_(a.Status),
    started: fmtFull_(a.StartedAt), submitted: fmtFull_(a.SubmittedAt), duration: duration_(a),
    exits: num_(a.Exits, 0), log: str_(a.ExitLog), auto: auto, final: finalScore, max: maxScore,
    pct: maxScore > 0 ? Math.round(finalScore / maxScore * 100) : 0,
    reported: scaled_(finalScore, maxScore, quiz.OutOf), outOf: str_(quiz.OutOf) === '' ? null : num_(quiz.OutOf, 0),
    statusShort: STATUS_SHORT[str_(a.Status)] || str_(a.Status),
    approved: bool_(a.Approved), feedback: str_(a.Feedback).replace(/^'/, ''), items: items
  };
}

/** attemptId given: that student's paper. Otherwise: every approved, submitted attempt of the quiz. */
function exportData_(quizId, attemptId) {
  const quiz = findQuiz_(quizId);
  const qmap = {};
  questionsFor_(quiz.QuizID).forEach(function (q) { qmap[str_(q.QID)] = q; });
  const groups = {};
  db_('Roster').rows.forEach(function (s) { if (courseOf_(s) === courseOf_(quiz)) groups[str_(s.StudentID).toUpperCase()] = str_(s.Group); });
  let atts = db_('Attempts').rows.filter(function (a) { return str_(a.QuizID) === str_(quiz.QuizID) && isFinished_(a); });
  if (attemptId) {
    atts = atts.filter(function (a) { return str_(a.AttemptID) === str_(attemptId); });
    if (!atts.length) throw new Error('This attempt has not been submitted yet.');
  } else {
    atts = atts.filter(function (a) { return bool_(a.Approved); });
    if (!atts.length) throw new Error('No approved attempts yet. Approve marks first, then download.');
  }
  atts.sort(function (x, y) { return str_(x.Name).localeCompare(str_(y.Name)); });
  return {
    course: courseInfo_(courseOf_(quiz)).name, title: str_(quiz.Title), quizId: str_(quiz.QuizID),
    group: str_(quiz.Group) || 'ALL', exported: fmtFull_(new Date()), single: !!attemptId,
    questions: questionsFor_(quiz.QuizID).map(function (q) { return { qid: str_(q.QID), prompt: str_(q.Prompt) + (imageUrl_(q.Image) ? ' [picture]' : '') }; }),
    papers: atts.map(function (a) { return paper_(a, quiz, qmap, groups[str_(a.StudentID).toUpperCase()]); })
  };
}

function teacherExport(token, quizId, attemptId, format) {
  teacherAuth_(token);
  const d = exportData_(quizId, attemptId || '');
  const who = d.single ? d.papers[0].sid + ' ' + d.papers[0].name : 'approved papers';
  const base = (d.quizId + ' - ' + who + ' - ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'))
    .replace(/[\\\/:*?"<>|]+/g, '-');
  let blob, mime;
  if (format === 'pdf') {
    blob = Utilities.newBlob(exportHtml_(d), MimeType.HTML, base + '.html').getAs(MimeType.PDF);
    mime = 'application/pdf';
    return { name: base + '.pdf', mime: mime, b64: Utilities.base64Encode(blob.getBytes()) };
  }
  blob = exportDocx_(d, base + '.docx');
  mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  return { name: base + '.docx', mime: mime, b64: Utilities.base64Encode(blob.getBytes()) };
}

function summary_(d) {
  const ps = d.papers, n = ps.length;
  const avg = n ? Math.round(ps.reduce(function (s, p) { return s + p.pct; }, 0) / n) : 0;
  return { n: n, avg: avg, high: n ? Math.max.apply(null, ps.map(function (p) { return p.pct; })) : 0,
    low: n ? Math.min.apply(null, ps.map(function (p) { return p.pct; })) : 0 };
}

/** Class list: one row per approved student, plus how the class did on each question. */
function classList_(d) {
  const head = ['No', 'Student', 'ID', 'Group', 'Score', '%', 'Question results', 'Time taken', 'Submitted', 'Exits', 'Status', 'Teacher feedback'];
  const rows = d.papers.map(function (p, i) {
    const byId = {};
    p.items.forEach(function (it) { byId[it.qid] = it; });
    const marks = d.questions.map(function (q, j) {
      const it = byId[q.qid];
      return (j + 1) + ' ' + (!it ? '·' : it.earned >= it.points ? '✓' : it.earned > 0 ? '½' : it.given ? '✗' : '–');
    }).join('   ');
    return [String(i + 1), p.name, p.sid, p.group, p.final + ' / ' + p.max + (p.reported !== null ? '  (= ' + p.reported + ' / ' + p.outOf + ')' : ''), p.pct + '%', marks, p.duration, p.submitted, String(p.exits), p.statusShort, p.feedback];
  });
  const questions = d.questions.map(function (q, j) {
    let right = 0;
    d.papers.forEach(function (p) { p.items.forEach(function (it) { if (it.qid === q.qid && it.earned >= it.points) right++; }); });
    const n = d.papers.length;
    return [String(j + 1), q.prompt.length > 110 ? q.prompt.slice(0, 107) + '…' : q.prompt, right + ' / ' + n, (n ? Math.round(right / n * 100) : 0) + '%'];
  });
  return { head: head, rows: rows, qhead: ['Q', 'Question', 'Correct', '%'], questions: questions };
}

// PDF (via HTML)
function exportHtml_(d) {
  const e = esc_;
  const RTLRE = /[\u0590-\u08FF]/;
  const nm = function (s) { return RTLRE.test(s) ? '<span dir="rtl">' + e(s) + '</span>' : e(s); };
  const cell = 'padding:5px 8px;border:1px solid #cbd5e1;font-size:10pt;vertical-align:top;';
  const head = 'padding:5px 8px;border:1px solid #1e3a5f;background:#1e3a5f;color:#ffffff;font-size:9.5pt;text-align:left;';
  const lab = cell + 'background:#f1f5f9;color:#475569;width:30%;font-weight:bold;';
  let h = '<html><head><meta charset="utf-8"></head><body style="font-family:Arial,Helvetica,sans-serif;color:#1f2937;font-size:10.5pt">';
  const top = function (sub) {
    return '<div style="font-size:9pt;color:#64748b;text-transform:uppercase;letter-spacing:1px">' + e(d.course) + '</div>' +
      '<div style="font-size:17pt;font-weight:bold;color:#1e3a5f;margin:2px 0 2px">' + e(d.title) + '</div>' +
      '<div style="font-size:9.5pt;color:#64748b;margin-bottom:10px">' + e(sub) + '</div>';
  };
  if (!d.single) {
    const s = summary_(d), L = classList_(d);
    const sm = 'padding:4px 6px;border:1px solid #cbd5e1;font-size:8.5pt;vertical-align:top;';
    const hd = 'padding:4px 6px;border:1px solid #1e3a5f;background:#1e3a5f;color:#ffffff;font-size:8.5pt;text-align:left;';
    h = h.replace('<head><meta charset="utf-8"></head>', '<head><meta charset="utf-8"><style>@page { size: A4 landscape; margin: 1.5cm; }</style></head>');
    h += top('Class results · Quiz ' + d.quizId + ' · Group ' + d.group + ' · Exported ' + d.exported);
    h += '<table style="border-collapse:collapse;margin-bottom:10px"><tr>' +
      ['Approved papers: ' + s.n, 'Average: ' + s.avg + '%', 'Highest: ' + s.high + '%', 'Lowest: ' + s.low + '%'].map(function (t) {
        return '<td style="padding:6px 12px;background:#e8f0fa;border:2px solid #ffffff;font-weight:bold;color:#1e3a5f">' + t + '</td>'; }).join('') + '</tr></table>';
    h += '<table style="border-collapse:collapse;width:100%"><tr>' + L.head.map(function (t) { return '<th style="' + hd + '">' + t + '</th>'; }).join('') + '</tr>';
    L.rows.forEach(function (r) {
      h += '<tr style="page-break-inside:avoid">' + r.map(function (t, j) {
        return '<td style="' + sm + (j === 6 ? 'white-space:nowrap;' : '') + '">' + (j === 1 ? nm(t) : e(t).replace(/\n/g, '<br>')) + '</td>'; }).join('') + '</tr>';
    });
    h += '</table>';
    h += '<div style="font-size:8.5pt;color:#64748b;margin:4px 0 14px">Question results: ✓ correct · ½ part marks · ✗ incorrect · – not answered. Numbers follow the question order in the Questions sheet. Exits = times the student left the exam screen.</div>';
    h += '<div style="font-size:11pt;font-weight:bold;color:#1e3a5f;margin:6px 0 4px">Results by question</div>';
    h += '<table style="border-collapse:collapse;width:100%"><tr>' + L.qhead.map(function (t) { return '<th style="' + hd + '">' + t + '</th>'; }).join('') + '</tr>';
    L.questions.forEach(function (r) { h += '<tr>' + r.map(function (t) { return '<td style="' + sm + '">' + e(t) + '</td>'; }).join('') + '</tr>'; });
    h += '</table>';
  }
  d.papers.forEach(function (p, i) {
    if (!d.single) return;   // class download is a list only
    h += '<div style="' + (i > 0 || !d.single ? 'page-break-before:always;' : '') + '">';
    h += top('Student record · Quiz ' + d.quizId + ' · Exported ' + d.exported);
    h += '<table style="border-collapse:collapse;width:100%;margin-bottom:12px">' + [
      ['Student', nm(p.name) + ' (' + e(p.sid) + ')' + (p.group ? ' · Group ' + e(p.group) : '')],
      ['Score', '<b style="font-size:12pt;color:#1e3a5f">' + p.final + ' / ' + p.max + ' (' + p.pct + '%)</b>' + (p.final !== p.auto ? ' &nbsp;· automatic score was ' + p.auto : '')],
      ['Status', e(p.status) + (p.approved ? ' · Approved' : ' · <b style="color:#b91c1c">Not approved yet</b>')],
      ['Started / submitted', e(p.started) + ' &nbsp;→&nbsp; ' + e(p.submitted) + (p.duration ? ' (' + e(p.duration) + ')' : '')],
      ['Left the exam screen', p.exits + (p.exits === 1 ? ' time' : ' times')],
      ['Teacher feedback', p.feedback ? e(p.feedback).replace(/\n/g, '<br>') : '<span style="color:#94a3b8">None</span>']
    ].map(function (r) { return '<tr><td style="' + lab + '">' + r[0] + '</td><td style="' + cell + '">' + r[1] + '</td></tr>'; }).join('') + '</table>';
    h += '<div style="font-size:12pt;font-weight:bold;color:#1e3a5f;margin:6px 0">Answers</div>';
    p.items.forEach(function (it) {
      h += '<table style="border-collapse:collapse;width:100%;margin-bottom:8px;page-break-inside:avoid"><tr>' +
        '<td style="' + cell + 'background:#f8fafc"><b>' + it.n + '. ' + e(it.prompt) + '</b></td>' +
        '<td style="' + cell + 'background:#f8fafc;width:22%;text-align:right;font-weight:bold;color:' + verdict_(it).color + '">' +
        verdict_(it).label + ' · ' + it.earned + ' / ' + it.points + '</td></tr><tr><td colspan="2" style="' + cell + '">';
      if (it.type === 'mcq') {
        it.options.forEach(function (o) {
          const mark = (o.correct ? '<b style="color:#15803d">&#10003; correct answer</b>' : '') +
            (o.chosen ? (o.correct ? ' · ' : '') + '<b style="color:' + (o.correct ? '#15803d' : '#b91c1c') + '">student\'s answer</b>' : '');
          h += '<div style="margin:2px 0;' + (o.chosen || o.correct ? '' : 'color:#475569') + '">' + o.label + ') ' + e(o.text) + (mark ? ' &nbsp;— ' + mark : '') + '</div>';
        });
        if (!it.given) h += '<div style="color:#b91c1c;margin-top:3px">No answer given</div>';
      } else {
        h += '<div>Student\'s answer: <b>' + (it.given ? e(it.given) : '<span style="color:#b91c1c">no answer</span>') + '</b></div>' +
          (it.correct ? '<div>' + (it.type === 'essay' ? 'Marking guide' : 'Accepted answer(s)') + ': <b>' + e(it.correct) + '</b></div>' : '');
      }
      if (it.explanation) h += '<div style="margin-top:4px;color:#64748b;font-style:italic">' + e(it.explanation) + '</div>';
      if (it.comment) h += '<div style="margin-top:5px;padding:5px 7px;background:#fef3c7;color:#78350f"><b>Teacher\'s comment:</b> ' + e(it.comment).replace(/\n/g, '<br>') + '</div>';
      h += '</td></tr></table>';
    });
    h += '<div style="font-size:11pt;font-weight:bold;color:#1e3a5f;margin:10px 0 4px">Activity log</div>' +
      '<div style="font-family:Courier New,monospace;font-size:9pt;background:#f1f5f9;padding:6px 8px">' + e(p.log || 'No activity recorded.').replace(/\n/g, '<br>') + '</div>';
    h += '</div>';
  });
  return h + '</body></html>';
}

// Word (.docx), built directly as Office Open XML
function x_(s) {
  return String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
/** Splits mixed text into right-to-left (Kurdish/Arabic) and left-to-right pieces. */
function rtlSegs_(t) {
  const re = /[\u0590-\u08FF\u200C\u200D]+(?:[\s\u060C\u061F]+[\u0590-\u08FF\u200C\u200D]+)*[\u060C\u061F]?/g;
  const out = []; let last = 0, m;
  while ((m = re.exec(t))) { if (m.index > last) out.push([t.slice(last, m.index), false]); out.push([m[0], true]); last = re.lastIndex; }
  if (last < t.length || !out.length) out.push([t.slice(last), false]);
  return out;
}
function wr_(text, o) {
  o = o || {};
  const base = (o.mono ? '<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:cs="Courier New"/>' : '') +
    (o.b ? '<w:b/><w:bCs/>' : '') + (o.i ? '<w:i/><w:iCs/>' : '') + (o.color ? '<w:color w:val="' + o.color + '"/>' : '') +
    (o.sz ? '<w:sz w:val="' + Math.round(o.sz * 2) + '"/><w:szCs w:val="' + Math.round(o.sz * 2) + '"/>' : '');
  return String(text == null ? '' : text).split('\n').map(function (line, i) {
    return rtlSegs_(line).map(function (sg, j) {
      const pr = base + (sg[1] ? '<w:rtl/>' : '');
      return '<w:r>' + (pr ? '<w:rPr>' + pr + '</w:rPr>' : '') + (i && !j ? '<w:br/>' : '') + '<w:t xml:space="preserve">' + x_(sg[0]) + '</w:t></w:r>';
    }).join('');
  }).join('');
}
function wp_(runs, o) {
  o = o || {};
  const pr = (o.keep ? '<w:keepNext/>' : '') + (o.pageBreak ? '<w:pageBreakBefore/>' : '') +
    (o.fill ? '<w:shd w:val="clear" w:color="auto" w:fill="' + o.fill + '"/>' : '') +
    '<w:spacing w:before="' + (o.before || 0) + '" w:after="' + (o.after == null ? 60 : o.after) + '"/>' +
    (o.indent ? '<w:ind w:left="' + o.indent + '"/>' : '') + (o.align ? '<w:jc w:val="' + o.align + '"/>' : '');
  return '<w:p><w:pPr>' + pr + '</w:pPr>' + runs + '</w:p>';
}
function wtable_(rows, widths, o) {
  o = o || {};
  const b = function (t) { return '<w:' + t + ' w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>'; };
  let x = '<w:tbl><w:tblPr><w:tblW w:w="' + widths.reduce(function (s, w) { return s + w; }, 0) + '" w:type="dxa"/>' +
    '<w:tblBorders>' + ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(b).join('') + '</w:tblBorders>' +
    '<w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="50" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="50" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr>' +
    '<w:tblGrid>' + widths.map(function (w) { return '<w:gridCol w:w="' + w + '"/>'; }).join('') + '</w:tblGrid>';
  rows.forEach(function (r, ri) {
    const isHead = o.header && ri === 0;
    x += '<w:tr>' + (isHead ? '<w:trPr><w:tblHeader/></w:trPr>' : (o.cantSplit ? '<w:trPr><w:cantSplit/></w:trPr>' : ''));
    let gi = 0;   // grid column index (a spanned cell covers several columns)
    r.forEach(function (c) {
      c = typeof c === 'object' && c !== null ? c : { t: c };
      const fill = isHead ? '1E3A5F' : c.fill;
      const w = widths.slice(gi, gi + (c.span || 1)).reduce(function (s, v) { return s + v; }, 0);
      gi += c.span || 1;
      x += '<w:tc><w:tcPr><w:tcW w:w="' + w + '" w:type="dxa"/>' + (c.span ? '<w:gridSpan w:val="' + c.span + '"/>' : '') +
        (fill ? '<w:shd w:val="clear" w:color="auto" w:fill="' + fill + '"/>' : '') + '</w:tcPr>' +
        (c.xml || wp_(wr_(c.t, { b: isHead || c.b, color: isHead ? 'FFFFFF' : c.color, sz: c.sz || (isHead ? 9.5 : 10) }), { after: 0, align: c.align })) + '</w:tc>';
    });
    x += '</w:tr>';
  });
  return x + '</w:tbl>';
}
function exportDocx_(d, filename) {
  const body = [];
  const top = function (sub, pageBreak) {
    body.push(wp_(wr_(d.course.toUpperCase(), { sz: 9, color: '64748B' }), { pageBreak: pageBreak, after: 0 }));
    body.push(wp_(wr_(d.title, { b: true, sz: 17, color: '1E3A5F' }), { after: 0 }));
    body.push(wp_(wr_(sub, { sz: 9.5, color: '64748B' }), { after: 160 }));
  };
  if (!d.single) {
    const s = summary_(d), L = classList_(d);
    top('Class results · Quiz ' + d.quizId + ' · Group ' + d.group + ' · Exported ' + d.exported, false);
    body.push(wtable_([[
      { t: 'Approved papers: ' + s.n, b: true, fill: 'E8F0FA', color: '1E3A5F' }, { t: 'Average: ' + s.avg + '%', b: true, fill: 'E8F0FA', color: '1E3A5F' },
      { t: 'Highest: ' + s.high + '%', b: true, fill: 'E8F0FA', color: '1E3A5F' }, { t: 'Lowest: ' + s.low + '%', b: true, fill: 'E8F0FA', color: '1E3A5F' }]], [3642, 3643, 3642, 3643]));
    body.push(wp_('', { after: 120 }));
    const cellOf = function (t, j) { return { t: t, sz: 8.5 }; };
    body.push(wtable_([L.head.map(function (t) { return { t: t, sz: 8.5 }; })].concat(L.rows.map(function (r) { return r.map(cellOf); })),
      [500, 2050, 850, 750, 800, 700, 2200, 1000, 1450, 650, 1320, 2300], { header: true, cantSplit: true }));
    body.push(wp_(wr_('Question results: ✓ correct · ½ part marks · ✗ incorrect · – not answered. Numbers follow the question order in the Questions sheet. Exits = times the student left the exam screen.', { sz: 8, color: '64748B' }), { before: 60, after: 200 }));
    body.push(wp_(wr_('Results by question', { b: true, sz: 11, color: '1E3A5F' }), { after: 80, keep: true }));
    body.push(wtable_([L.qhead.map(function (t) { return { t: t, sz: 8.5 }; })].concat(L.questions.map(function (r) { return r.map(cellOf); })),
      [600, 11170, 1600, 1200], { header: true, cantSplit: true }));
  }
  d.papers.forEach(function (p, i) {
    if (!d.single) return;   // class download is a list only
    top('Student record · Quiz ' + d.quizId + ' · Exported ' + d.exported, i > 0 || !d.single);
    const lab = function (t) { return { t: t, b: true, fill: 'F1F5F9', color: '475569' }; };
    body.push(wtable_([
      [lab('Student'), { xml: wp_(wr_(p.name, { b: true }) + wr_(' (' + p.sid + ')' + (p.group ? ' · Group ' + p.group : '')), { after: 0 }) }],
      [lab('Score'), { xml: wp_(wr_(p.final + ' / ' + p.max + ' (' + p.pct + '%)', { b: true, sz: 12, color: '1E3A5F' }) +
        (p.final !== p.auto ? wr_('   · automatic score was ' + p.auto, { color: '64748B' }) : ''), { after: 0 }) }],
      [lab('Status'), { xml: wp_(wr_(p.status) + (p.approved ? wr_(' · Approved') : wr_(' · Not approved yet', { b: true, color: 'B91C1C' })), { after: 0 }) }],
      [lab('Started / submitted'), p.started + '  →  ' + p.submitted + (p.duration ? ' (' + p.duration + ')' : '')],
      [lab('Left the exam screen'), p.exits + (p.exits === 1 ? ' time' : ' times')],
      [lab('Teacher feedback'), p.feedback ? p.feedback : { t: 'None', color: '94A3B8' }]
    ], [2890, 6748]));
    body.push(wp_(wr_('Answers', { b: true, sz: 12, color: '1E3A5F' }), { before: 200, after: 80, keep: true }));
    p.items.forEach(function (it) {
      let inner = '';
      if (it.type === 'mcq') {
        it.options.forEach(function (o) {
          inner += wp_(wr_(o.label + ') ' + o.text, { color: o.chosen || o.correct ? null : '475569' }) +
            (o.correct ? wr_('  — ✓ correct answer', { b: true, color: '15803D' }) : '') +
            (o.chosen ? wr_((o.correct ? ' · ' : '  — ') + "student's answer", { b: true, color: o.correct ? '15803D' : 'B91C1C' }) : ''), { after: 20 });
        });
        if (!it.given) inner += wp_(wr_('No answer given', { color: 'B91C1C' }), { after: 20 });
      } else {
        inner += wp_(wr_("Student's answer: ") + (it.given ? wr_(it.given, { b: true }) : wr_('no answer', { b: true, color: 'B91C1C' })), { after: 20 });
        if (it.correct) inner += wp_(wr_(it.type === 'essay' ? 'Marking guide: ' : 'Accepted answer(s): ') + wr_(it.correct, { b: true }), { after: 20 });
      }
      if (it.explanation) inner += wp_(wr_(it.explanation, { i: true, color: '64748B' }), { before: 40, after: 0 });
      if (it.comment) inner += wp_(wr_("Teacher's comment: ", { b: true, color: '78350F' }) + wr_(it.comment, { color: '78350F' }), { fill: 'FEF3C7', before: 60, after: 0 });
      body.push(wtable_([
        [{ t: it.n + '. ' + it.prompt, b: true, fill: 'F8FAFC' }, { t: verdict_(it).label + ' · ' + it.earned + ' / ' + it.points, b: true, fill: 'F8FAFC', color: verdict_(it).color.slice(1).toUpperCase(), align: 'right' }],
        [{ xml: inner, span: 2 }]
      ], [7438, 2200], { cantSplit: true }));
      body.push(wp_('', { after: 60 }));
    });
    body.push(wp_(wr_('Activity log', { b: true, sz: 11, color: '1E3A5F' }), { before: 120, after: 60, keep: true }));
    body.push(wp_(wr_(p.log || 'No activity recorded.', { mono: true, sz: 8.5 }), { fill: 'F1F5F9', after: 0 }));
  });
  const docXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + body.join('') +
    '<w:sectPr>' + (d.single ? '<w:pgSz w:w="11906" w:h="16838"/>' : '<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>') + '<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>' +
    '</w:body></w:document>';
  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr>' +
    '<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/><w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="en-GB" w:bidi="ar-IQ"/>' +
    '</w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="60" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>';
  const types = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>';
  const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
  const docRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
  return Utilities.zip([
    Utilities.newBlob(types, 'application/xml', '[Content_Types].xml'),
    Utilities.newBlob(rels, 'application/xml', '_rels/.rels'),
    Utilities.newBlob(docXml, 'application/xml', 'word/document.xml'),
    Utilities.newBlob(styles, 'application/xml', 'word/styles.xml'),
    Utilities.newBlob(docRels, 'application/xml', 'word/_rels/document.xml.rels')
  ], filename);
}


// ============================================================================
// IMPORT a quiz made for Lectern (the teacher's page reads the .xlsx and sends the rows)
// ============================================================================
/**
 * q = { quizId, title, group, duration, maxExits, questions: [{ type: 'mcq'|'short', prompt, options: {A..F}, answer, accept, points, explanation, image }] }
 * The new quiz starts closed, in the given course.
 */
function teacherImportQuiz(token, courseId, q) {
  teacherAuth_(token);
  const course = str_(courseId).toUpperCase();
  if (!course) throw new Error('Choose a course first.');
  q = q || {};
  const id = str_(q.quizId).toUpperCase().replace(/\s+/g, '-');
  if (!/^[A-Z0-9][A-Z0-9_.-]{1,39}$/.test(id)) throw new Error('Quiz ID: use 2–40 letters, numbers or dashes (for example SLL-W02).');
  const title = str_(q.title).slice(0, 150);
  if (!title) throw new Error('Enter a title.');
  const list = (q.questions || []).slice(0, 200);
  if (!list.length) throw new Error('There are no questions to import.');
  const rows = list.map(function (x, i) { return questionRow_(id, 'Q' + (i + 1), x, i + 1); });
  const lesson = lessonText_(q.lesson);
  return withLock_(function () {
    const QT = db_('Quizzes'), QS = db_('Questions');
    if (lesson) ensureCol_(QT, 'Lesson');
    ensureCol_(QT, 'WritingLast');
    if (QS.head.indexOf('F') === -1 || QS.head.indexOf('Image') === -1) throw new Error('The Questions sheet needs F and Image columns: run setup() once in the script editor.');
    if (QT.rows.some(function (r) { return str_(r.QuizID).toUpperCase() === id; })) throw new Error('The Quiz ID "' + id + '" is already used. Choose another.');
    const dur = Number(q.duration), mx = str_(q.maxExits) === '' ? '' : Number(q.maxExits);
    appendRow_(QT, {
      QuizID: id, Title: safeText_(title), Group: str_(q.group).toUpperCase() || 'ALL', DurationMin: isNaN(dur) || dur < 0 ? 0 : Math.round(dur),
      Open: false, ShuffleQuestions: q.shuffleQuestions !== false, ShuffleOptions: q.shuffleOptions !== false, MaxExits: mx === '' || isNaN(mx) ? '' : Math.max(0, Math.round(mx)),
      ShowKey: q.showKey !== false, Released: false, Course: course,
      OutOf: str_(q.outOf) !== '' && Number(q.outOf) > 0 ? Number(q.outOf) : '', Draw: str_(q.draw).slice(0, 200),
      Lesson: lesson, WritingLast: q.writingLast !== false
    });
    const block = rows.map(function (r) { return QS.head.map(function (h) { return r[h] === undefined ? '' : r[h]; }); });
    QS.sheet.getRange(QS.sheet.getLastRow() + 1, 1, block.length, QS.head.length).setValues(block);
    cache_().remove('qs:' + id);
    return { quizId: id, count: rows.length };
  });
}

// ============================================================================
// GRADEBOOK: approved final marks for every quiz in a course, as an Excel file
// ============================================================================
function gradebook_(courseId) {
  const course = str_(courseId).toUpperCase();
  const quizzes = db_('Quizzes').rows.filter(function (q) { return courseOf_(q) === course; });
  const qrows = db_('Questions').rows;
  const max = {};
  quizzes.forEach(function (q) {
    max[str_(q.QuizID)] = qrows.filter(function (r) { return str_(r.QuizID) === str_(q.QuizID); })
      .reduce(function (s, r) { return s + num_(r.Points, 1); }, 0);
  });
  const atts = {};
  db_('Attempts').rows.forEach(function (a) {
    if (courseOf_(a) !== course || !isFinished_(a)) return;
    atts[str_(a.QuizID) + '|' + str_(a.StudentID).toUpperCase()] = a;
  });
  const students = db_('Roster').rows.filter(function (r) { return courseOf_(r) === course; });
  return {
    course: courseInfo_(course).name, code: course,
    quizzes: quizzes.map(function (q) { return { id: str_(q.QuizID), title: str_(q.Title), max: str_(q.OutOf) !== '' && num_(q.OutOf, 0) > 0 ? num_(q.OutOf, 0) : max[str_(q.QuizID)] }; }),
    students: students.map(function (s) {
      const marks = quizzes.map(function (q) {
        const a = atts[str_(q.QuizID) + '|' + str_(s.StudentID).toUpperCase()];
        if (!a) return { v: '', note: '' };
        if (!bool_(a.Approved)) return { v: '', note: 'not approved' };
        const rep = scaled_(num_(a.FinalScore, 0), num_(a.MaxScore, 0), q.OutOf);
        return { v: rep !== null ? rep : num_(a.FinalScore, 0), note: '' };
      });
      return { id: str_(s.StudentID), name: str_(s.Name), group: str_(s.Group), marks: marks };
    })
  };
}
function xcol_(n) { let s = ''; n++; while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
/** A single-sheet .xlsx (used for the marks file). */
function xlsx_(sheetName, rows, widths, filename, freeze) {
  return xlsxBook_([{ name: sheetName, rows: rows, widths: widths, freeze: freeze }], filename);
}
/**
 * A small .xlsx writer. sheets = [{ name, rows, widths, freeze: {x, y}, validations: [{ sqref, list }] }].
 * Cells: plain values or {v, s, f}. Styles s: 0 normal, 1 header, 2 grey note, 3 bold, 4 wrapped, 5 title.
 */
function xlsxBook_(sheets, filename) {
  const cell = function (c, r, ci) {
    c = (c !== null && typeof c === 'object') ? c : { v: c };
    const ref = xcol_(ci) + (r + 1), st = c.s ? ' s="' + c.s + '"' : '';
    if (c.f) return '<c r="' + ref + '"' + st + '><f>' + x_(c.f) + '</f></c>';
    if (c.v === '' || c.v === null || c.v === undefined) return st ? '<c r="' + ref + '"' + st + '/>' : '';
    if (typeof c.v === 'number') return '<c r="' + ref + '"' + st + '><v>' + c.v + '</v></c>';
    return '<c r="' + ref + '"' + st + ' t="inlineStr"><is><t xml:space="preserve">' + x_(c.v) + '</t></is></c>';
  };
  const sheetXml = function (sh) {
    const fz = sh.freeze;
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetViews><sheetView workbookViewId="0"' + (sh.tab0 ? ' tabSelected="1"' : '') + '>' +
      (fz ? '<pane' + (fz.x ? ' xSplit="' + fz.x + '"' : '') + (fz.y ? ' ySplit="' + fz.y + '"' : '') + ' topLeftCell="' + xcol_(fz.x || 0) + ((fz.y || 0) + 1) +
        '" activePane="' + (fz.x && fz.y ? 'bottomRight' : fz.y ? 'bottomLeft' : 'topRight') + '" state="frozen"/>' : '') + '</sheetView></sheetViews>' +
      '<cols>' + sh.widths.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') + '</cols><sheetData>' +
      sh.rows.map(function (r, ri) { return '<row r="' + (ri + 1) + '">' + r.map(function (c, ci) { return cell(c, ri, ci); }).join('') + '</row>'; }).join('') +
      '</sheetData>' +
      (sh.validations && sh.validations.length ? '<dataValidations count="' + sh.validations.length + '">' + sh.validations.map(function (v) {
        return '<dataValidation type="list" allowBlank="1" showErrorMessage="1" sqref="' + v.sqref + '"><formula1>"' + x_(v.list.join(',')) + '"</formula1></dataValidation>';
      }).join('') + '</dataValidations>' : '') +
      '</worksheet>';
  };
  sheets[0].tab0 = true;
  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="5"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' +
    '<font><i/><sz val="10"/><color rgb="FF64748B"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FF1E3A5F"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="14"/><color rgb="FF1E3A5F"/><name val="Calibri"/></font></fonts>' +
    '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1E3A5F"/><bgColor indexed="64"/></patternFill></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top"/></xf>' +
    '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top"/></xf>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>' +
    '<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>' +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  const wb = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
    sheets.map(function (sh, i) { return '<sheet name="' + x_(sh.name.replace(/[\\\/?*\[\]:]/g, ' ').slice(0, 31)) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets></workbook>';
  const types = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    sheets.map(function (sh, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>';
  const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  const wbRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    sheets.map(function (sh, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') +
    '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
  const files = [
    Utilities.newBlob(types, 'application/xml', '[Content_Types].xml'),
    Utilities.newBlob(rels, 'application/xml', '_rels/.rels'),
    Utilities.newBlob(wb, 'application/xml', 'xl/workbook.xml'),
    Utilities.newBlob(wbRels, 'application/xml', 'xl/_rels/workbook.xml.rels'),
    Utilities.newBlob(styles, 'application/xml', 'xl/styles.xml')
  ];
  sheets.forEach(function (sh, i) { files.push(Utilities.newBlob(sheetXml(sh), 'application/xml', 'xl/worksheets/sheet' + (i + 1) + '.xml')); });
  return Utilities.zip(files, filename);
}
function teacherGradebook(token, courseId) {
  teacherAuth_(token);
  const g = gradebook_(courseId);
  if (!g.students.length) throw new Error('This course has no students yet.');
  if (!g.quizzes.length) throw new Error('This course has no quizzes yet.');
  const H = function (t) { return { v: t, s: 1 }; };
  const nq = g.quizzes.length, totalMax = g.quizzes.reduce(function (s, q) { return s + q.max; }, 0);
  const rows = [
    [H('Student ID'), H('Name'), H('Group')].concat(g.quizzes.map(function (q) { return H(q.title + ' (/' + q.max + ')'); }), [H('Total (/' + totalMax + ')'), H('Not yet approved')])
  ];
  g.students.forEach(function (s, i) {
    const r = i + 2;
    const pending = g.quizzes.filter(function (q, j) { return s.marks[j].note; }).map(function (q) { return q.title; });
    rows.push([s.id, s.name, s.group].concat(s.marks.map(function (m) { return m.v; }),
      [{ f: 'IF(COUNT(D' + r + ':' + xcol_(2 + nq) + r + ')=0,"",SUM(D' + r + ':' + xcol_(2 + nq) + r + '))' }, pending.length ? { v: pending.join(', '), s: 2 } : '']));
  });
  rows.push([]);
  rows.push([{ v: g.course + ' · approved final marks only · exported ' + fmtFull_(new Date()) + ' · empty = not taken or not approved', s: 2 }]);
  const name = (g.code + ' - marks - ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd') + '.xlsx').replace(/[\\\/:*?"<>|]+/g, '-');
  const widths = [11, 30, 8].concat(g.quizzes.map(function () { return 16; }), [12, 30]);
  const blob = xlsx_(g.code + ' marks', rows, widths, name, { x: 3, y: 1 });
  return { name: name, mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', b64: Utilities.base64Encode(blob.getBytes()) };
}

// ============================================================================
// ROSTER on the teacher's page
// ============================================================================
function rosterCourse_(courseId) {
  const c = str_(courseId).toUpperCase();
  if (!c) throw new Error('Choose a course first.');
  return c;
}
function newCode_(used) {
  for (let i = 0; i < 50; i++) {
    const c = String(1000 + Math.floor(Math.random() * 9000));
    if (!used[c]) return c;
  }
  return String(1000 + Math.floor(Math.random() * 9000));
}
function teacherRoster(token, courseId) {
  teacherAuth_(token);
  const course = rosterCourse_(courseId);
  const atts = {};
  db_('Attempts').rows.forEach(function (a) { if (courseOf_(a) === course) atts[str_(a.StudentID).toUpperCase()] = (atts[str_(a.StudentID).toUpperCase()] || 0) + 1; });
  const rows = db_('Roster').rows.filter(function (r) { return courseOf_(r) === course; });
  return {
    course: course, courseName: courseInfo_(course).name,
    students: rows.map(function (r) {
      return { sid: str_(r.StudentID), name: str_(r.Name), email: str_(r.Email), group: str_(r.Group), code: str_(r.Code), attempts: atts[str_(r.StudentID).toUpperCase()] || 0,
        extra: timeFactor_(r.ExtraTime) > 1 ? timeFactor_(r.ExtraTime) : '', sent: codeSent_(r) };
    }),
    groups: rows.map(function (r) { return str_(r.Group).toUpperCase(); }).filter(function (g, i, a) { return g && a.indexOf(g) === i; }).sort()
  };
}
/** s = { sid ('' for a new student), name, email, group }. New students get the next ID (COURSE-NN) and a random 4-digit code. */
function teacherSaveStudent(token, courseId, s) {
  teacherAuth_(token);
  const course = rosterCourse_(courseId);
  s = s || {};
  const name = str_(s.name).slice(0, 120), email = str_(s.email).slice(0, 200), group = str_(s.group).toUpperCase().slice(0, 20);
  if (!name) throw new Error('Enter the student’s name.');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('The email address does not look right.');
  return withLock_(function () {
    const T = db_('Roster');
    if (str_(s.sid)) {
      const r = T.rows.find(function (x) { return str_(x.StudentID).toUpperCase() === str_(s.sid).toUpperCase() && courseOf_(x) === course; });
      if (!r) throw new Error('Student not found.');
      r.Name = safeText_(name); r.Email = email; r.Group = group;
      if (s.extra !== undefined) r.ExtraTime = timeFactor_(s.extra) > 1 ? timeFactor_(s.extra) : '';
      writeRow_(T, r);
      return { sid: str_(r.StudentID), code: str_(r.Code), created: false };
    }
    const used = {}, ids = {};
    T.rows.forEach(function (x) { used[str_(x.Code)] = true; ids[str_(x.StudentID).toUpperCase()] = true; });
    let n = 0;
    T.rows.forEach(function (x) {
      const m = str_(x.StudentID).toUpperCase().match(new RegExp('^' + course.replace(/[^A-Z0-9]/g, '') + '-(\\d+)$'));
      if (m) n = Math.max(n, Number(m[1]));
    });
    let sid;
    do { n++; sid = course.replace(/[^A-Z0-9]/g, '') + '-' + (n < 10 ? '0' + n : n); } while (ids[sid]);
    const row = { StudentID: sid, Name: safeText_(name), Email: email, Code: newCode_(used), Group: group, Course: course,
      ExtraTime: timeFactor_(s.extra) > 1 ? timeFactor_(s.extra) : '' };
    appendRow_(T, row);
    return { sid: sid, code: row.Code, created: true };
  });
}
/** A new sign-in code; the student's old code (and any signed-in phone) stops working. */
function teacherResetCode(token, courseId, sid) {
  teacherAuth_(token);
  const course = rosterCourse_(courseId);
  return withLock_(function () {
    const T = db_('Roster');
    const r = T.rows.find(function (x) { return str_(x.StudentID).toUpperCase() === str_(sid).toUpperCase() && courseOf_(x) === course; });
    if (!r) throw new Error('Student not found.');
    const used = {}; T.rows.forEach(function (x) { used[str_(x.Code)] = true; });
    r.Code = newCode_(used);
    writeRow_(T, r);
    cache_().remove('cur:' + str_(r.StudentID).toUpperCase());
    return { sid: str_(r.StudentID), code: str_(r.Code) };
  });
}
/** Removes the student from this course's list. Their submitted papers stay in Attempts. */
function teacherRemoveStudent(token, courseId, sid) {
  teacherAuth_(token);
  const course = rosterCourse_(courseId);
  return withLock_(function () {
    const T = db_('Roster');
    const r = T.rows.find(function (x) { return str_(x.StudentID).toUpperCase() === str_(sid).toUpperCase() && courseOf_(x) === course; });
    if (!r) throw new Error('Student not found.');
    T.sheet.deleteRow(r._row);
    cache_().remove('cur:' + str_(r.StudentID).toUpperCase());
    return { ok: true };
  });
}
/** Sign-in details count as sent only for this exact address and code: a corrected email or a new code is sent again. */
function sentKey_(r) { return str_(r.Email).toLowerCase() + '|' + str_(r.Code); }
function codeSent_(r) { return !!str_(r.Email) && str_(r.CodeSent) === sentKey_(r); }
/** Adds a column to a sheet made by an older version (no need to run setup() again). */
function ensureCol_(T, name) {
  if (T.head.indexOf(name) > -1) return;
  T.sheet.getRange(1, T.head.length + 1).setValue(name).setFontWeight('bold');
  T.head.push(name);
  cache_().remove('hd:' + T.name);
}
function codeEmail_(r, course, url) {
  const name = str_(r.Name).replace(/^'/, ''), sid = str_(r.StudentID), code = str_(r.Code);
  const how = url ? 'Student link: ' + url + '\nOpen it on your phone and sign in with your ID and code when your teacher gives a quiz.'
                  : 'Your teacher will share the quiz link in class. Sign in on your phone with these details.';
  const keep = 'Keep your code private and do not share it. If you think someone else knows it, ask your teacher for a new one.';
  const body = 'Dear ' + name + ',\n\nHere are your sign-in details for Lectern (' + course + '):\n\n' +
    'Student ID: ' + sid + '\nCode: ' + code + '\n\n' + how + '\n' + keep + '\n\n' + SENDER_NAME + '\nThis is an automated message.';
  const cell = 'padding:10px 14px;font-size:15px;border-bottom:1px solid #e2e8f0;';
  const html =
    '<div style="background:#f4f6f9;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;color:#1f2937">' +
    '<div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden">' +
    '<div style="background:#1e3a5f;color:#ffffff;padding:18px 24px"><div style="font-size:12px;letter-spacing:.6px;text-transform:uppercase;opacity:.8">' + esc_(course) + '</div>' +
    '<div style="font-size:20px;font-weight:bold;margin-top:2px">Your sign-in details</div></div>' +
    '<div style="padding:22px 24px"><p style="margin:0 0 14px;font-size:15px">Dear ' + esc_(name) + ',</p>' +
    '<p style="margin:0 0 14px;font-size:15px">Here are your sign-in details for Lectern.</p>' +
    '<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;background:#e8f0fa;border-radius:10px;margin-bottom:16px">' +
    '<tr><td style="' + cell + 'color:#475569;width:40%">Student ID</td><td style="' + cell + 'font-family:Courier New,monospace;font-size:18px;font-weight:bold;color:#1e3a5f">' + esc_(sid) + '</td></tr>' +
    '<tr><td style="' + cell + 'color:#475569;border-bottom:0">Code</td><td style="' + cell + 'border-bottom:0;font-family:Courier New,monospace;font-size:18px;font-weight:bold;color:#1e3a5f;letter-spacing:2px">' + esc_(code) + '</td></tr></table>' +
    (url ? '<p style="margin:0 0 8px;font-size:14px">Open the student page on your phone and sign in with your ID and code when your teacher gives a quiz.</p>' +
      '<p style="margin:0 0 8px"><a href="' + esc_(url) + '" style="display:inline-block;background:#2f6fb0;color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;padding:10px 18px;border-radius:8px">Open Lectern</a></p>' +
      '<p style="margin:0 0 14px;font-size:12px;color:#64748b;word-break:break-all">Student link: <a href="' + esc_(url) + '" style="color:#2f6fb0">' + esc_(url) + '</a></p>'
        : '<p style="margin:0 0 10px;font-size:14px">' + esc_(how) + '</p>') +
    '<p style="margin:0;font-size:14px;color:#78350f;background:#fef3c7;border-radius:8px;padding:10px 12px">' + esc_(keep) + '</p></div>' +
    '<div style="padding:14px 24px;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b">' + esc_(SENDER_NAME) + '<br>This is an automated message.</div></div></div>';
  return { subject: course + ' | Your Lectern sign-in details', body: body, html: html };
}
/**
 * Emails each student in the course their Student ID and code. Students who already received them
 * (same address, same code) are skipped. sids given = only those students, sent even if sent before.
 */
function teacherEmailCodes(token, courseId, sids, group) {
  teacherAuth_(token);
  const course = rosterCourse_(courseId);
  const only = (sids || []).map(function (x) { return str_(x).toUpperCase(); });
  const grp = group == null ? null : str_(group).toUpperCase();  // null = every group; '' = students with no group
  const c = cache_(), busyKey = 'codes:' + course;
  if (c.get(busyKey)) throw new Error('Emails for this course are already being sent. Wait a minute and try again.');
  c.put(busyKey, '1', 300);
  try {
    const T = db_('Roster');
    ensureCol_(T, 'CodeSent');
    const cname = courseInfo_(course).name;
    const url = CODE_EMAIL_INCLUDE_LINK ? appUrl_() : '';
    let quota = MailApp.getRemainingDailyQuota();
    let sent = 0, already = 0, noEmail = 0, waiting = 0;
    const failed = [];
    T.rows.forEach(function (r) {
      if (courseOf_(r) !== course) return;
      if (only.length && only.indexOf(str_(r.StudentID).toUpperCase()) === -1) return;
      if (grp !== null && str_(r.Group).toUpperCase() !== grp) return;
      if (!str_(r.Email)) { noEmail++; return; }
      if (!only.length && codeSent_(r)) { already++; return; }
      if (quota <= 0) { waiting++; return; }
      const mail = codeEmail_(r, cname, url);
      try { MailApp.sendEmail({ to: str_(r.Email), subject: mail.subject, body: mail.body, htmlBody: mail.html, name: SENDER_NAME }); }
      catch (e) { failed.push(str_(r.Name).replace(/^'/, '') + ' (' + str_(r.Email) + ')'); return; }
      r.CodeSent = sentKey_(r);
      writeCells_(T, r, ['CodeSent']);
      sent++; quota--;
    });
    return { sent: sent, already: already, noEmail: noEmail, waiting: waiting, failed: failed, quotaLeft: quota };
  } finally { c.remove(busyKey); }
}
/** Word file of cut-out sign-in slips (name, ID, code) for the whole course or the listed IDs. */
function teacherSlips(token, courseId, sids) {
  teacherAuth_(token);
  const course = rosterCourse_(courseId);
  const want = (sids || []).map(function (x) { return str_(x).toUpperCase(); });
  const list = db_('Roster').rows.filter(function (r) {
    return courseOf_(r) === course && (!want.length || want.indexOf(str_(r.StudentID).toUpperCase()) > -1);
  });
  if (!list.length) throw new Error('No students to print.');
  const cname = courseInfo_(course).name;
  const slip = function (r) {
    if (!r) return { t: '' };
    return { xml:
      wp_(wr_('LECTERN EXAMS · ' + cname.toUpperCase(), { sz: 7.5, color: '64748B' }), { after: 40 }) +
      wp_(wr_(str_(r.Name), { b: true, sz: 12, color: '1E3A5F' }), { after: 60 }) +
      wp_(wr_('Student ID:  ', { sz: 10, color: '475569' }) + wr_(str_(r.StudentID), { b: true, sz: 13, mono: true }), { after: 20 }) +
      wp_(wr_('Code:  ', { sz: 10, color: '475569' }) + wr_(str_(r.Code), { b: true, sz: 13, mono: true }) +
          (str_(r.Group) ? wr_('      Group ' + str_(r.Group), { sz: 9, color: '64748B' }) : ''), { after: 40 }) +
      wp_(wr_('Keep your code private. Sign in on your phone with your ID and code.', { i: true, sz: 7.5, color: '64748B' }), { after: 0 }) };
  };
  const rows = [];
  for (let i = 0; i < list.length; i += 2) rows.push([slip(list[i]), slip(list[i + 1])]);
  const body = wp_(wr_(cname + ' · sign-in slips', { b: true, sz: 13, color: '1E3A5F' }), { after: 40 }) +
    wp_(wr_('Cut along the lines and give each student their own slip.', { sz: 9, color: '64748B' }), { after: 160 }) +
    wtable_(rows, [4819, 4819], { cantSplit: true });
  const name = (course + ' - sign-in slips - ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd') + '.docx').replace(/[\\\/:*?"<>|]+/g, '-');
  const blob = docxPackage_(body, '<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="851" w:right="1134" w:bottom="851" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/>', name);
  return { name: name, mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', b64: Utilities.base64Encode(blob.getBytes()) };
}
function docxPackage_(bodyXml, sectPr, filename) {
  const docXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + bodyXml + '<w:sectPr>' + sectPr + '</w:sectPr></w:body></w:document>';
  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr>' +
    '<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/><w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="en-GB" w:bidi="ar-IQ"/>' +
    '</w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="60" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>';
  const types = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>';
  const rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>';
  const docRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
  return Utilities.zip([
    Utilities.newBlob(types, 'application/xml', '[Content_Types].xml'),
    Utilities.newBlob(rels, 'application/xml', '_rels/.rels'),
    Utilities.newBlob(docXml, 'application/xml', 'word/document.xml'),
    Utilities.newBlob(styles, 'application/xml', 'word/styles.xml'),
    Utilities.newBlob(docRels, 'application/xml', 'word/_rels/document.xml.rels')
  ], filename);
}


/** One question from the teacher page or an import, checked and turned into a Questions row. */
function questionRow_(quizId, qid, x, n) {
  x = x || {};
  const t = str_(x.type).toLowerCase();
  const type = t === 'short' ? 'short' : t === 'essay' ? 'essay' : t === 'match' ? 'match' : t === 'order' ? 'order' : 'mcq';
  const label = 'Question ' + n;
  const prompt = str_(x.prompt).slice(0, 3000);
  if (!prompt) throw new Error(label + ' has no text.');
  const opts = {};
  const withOpts = type === 'mcq' || type === 'match' || type === 'order';
  OPTION_KEYS.forEach(function (k) { opts[k] = withOpts ? str_((x.options || {})[k]).slice(0, 500) : ''; });
  let answer = str_(x.answer).slice(0, 3000);
  if (type === 'match' || type === 'order') {
    const keys = OPTION_KEYS.filter(function (k) { return opts[k]; });
    if (keys.length < 2) throw new Error(label + ' needs at least two ' + (type === 'match' ? 'pairs.' : 'items.'));
    if (keys.join('') !== OPTION_KEYS.slice(0, keys.length).join('')) throw new Error(label + ': fill the boxes from A without gaps.');
    if (type === 'match') keys.forEach(function (k) {
      const v = opts[k], i = v.indexOf('|');
      if (i < 1 || !v.slice(i + 1).trim()) throw new Error(label + ', ' + k + ': write the pair as "left | right".');
      opts[k] = v.slice(0, i).trim() + ' | ' + v.slice(i + 1).trim();
    });
    answer = '';
  } else if (type === 'mcq') {
    answer = answer.toUpperCase();
    if (OPTION_KEYS.indexOf(answer) === -1 || !opts[answer]) throw new Error(label + ': choose the correct option (A–F) and make sure it has text.');
    if (OPTION_KEYS.filter(function (k) { return opts[k]; }).length < 2) throw new Error(label + ' needs at least two options.');
  } else if (type === 'short' && !answer) throw new Error(label + ': enter the expected answer.');
  const pts = Number(x.points);
  if (str_(x.image) && !imageUrl_(x.image)) throw new Error(label + ': the picture link must start with https://');
  return {
    QuizID: quizId, QID: qid, Type: type, Prompt: safeText_(prompt),
    A: safeText_(opts.A), B: safeText_(opts.B), C: safeText_(opts.C), D: safeText_(opts.D), E: safeText_(opts.E), F: safeText_(opts.F),
    Answer: safeText_(answer), Accept: type === 'short' ? safeText_(str_(x.accept).slice(0, 1000)) : '',
    Points: isNaN(pts) || pts <= 0 ? 1 : Math.min(Math.round(pts * 2) / 2, 100), Explanation: safeText_(str_(x.explanation).slice(0, 1500)),
    Image: str_(x.image), Pool: str_(x.pool).toUpperCase().replace(/\s+/g, '').slice(0, 20)
  };
}
function findQuizIn_(T, quizId) {
  const q = T.rows.find(function (r) { return str_(r.QuizID) === str_(quizId); });
  if (!q) throw new Error('Quiz not found.');
  return q;
}
/** Rewrites a sheet keeping only rows where keep(row) is true (one write instead of many row deletions). */
function rewriteRows_(T, keep) {
  const kept = T.rows.filter(keep);
  const removed = T.rows.length - kept.length;
  if (!removed) return 0;
  const last = T.sheet.getLastRow();
  if (last > 1) T.sheet.getRange(2, 1, last - 1, T.head.length).clearContent();
  if (kept.length) T.sheet.getRange(2, 1, kept.length, T.head.length).setValues(kept.map(function (r) {
    return T.head.map(function (h) { return r[h] === undefined ? '' : r[h]; });
  }));
  kept.forEach(function (r, i) { r._row = i + 2; });
  T.rows = kept;
  return removed;
}

// ============================================================================
// QUIZ CONTROLS on the teacher page (settings, questions, duplicate, archive, delete, re-mark)
// ============================================================================
function quizInfo_(q) {
  return {
    quizId: str_(q.QuizID), title: str_(q.Title), group: str_(q.Group) || 'ALL', duration: num_(q.DurationMin, 0),
    maxExits: str_(q.MaxExits) === '' ? '' : num_(q.MaxExits, 0), shuffleQuestions: bool_(q.ShuffleQuestions),
    shuffleOptions: bool_(q.ShuffleOptions), showKey: bool_(q.ShowKey), course: courseOf_(q), archived: bool_(q.Archived),
    outOf: str_(q.OutOf) === '' ? '' : num_(q.OutOf, 0), startCode: str_(q.StartCode), draw: parseDraw_(q.Draw),
    pools: pools_(q.QuizID), lesson: lessonCards_(q).length, writingLast: bool_(q.WritingLast)
  };
}
/** Pools used by a quiz's questions: { NAME: { count, marks: [distinct marks] } }. */
function pools_(quizId) {
  const out = {};
  questionsFor_(quizId).forEach(function (q) {
    const p = str_(q.Pool).toUpperCase();
    if (!p) return;
    const e = out[p] = out[p] || { count: 0, marks: [] };
    e.count++;
    if (e.marks.indexOf(num_(q.Points, 1)) === -1) e.marks.push(num_(q.Points, 1));
  });
  return out;
}
function teacherQuizInfo(token, quizId) { teacherAuth_(token); return quizInfo_(findQuiz_(quizId)); }
function teacherUpdateQuiz(token, quizId, x) {
  teacherAuth_(token);
  x = x || {};
  const title = str_(x.title).slice(0, 150);
  if (!title) throw new Error('Enter a title.');
  const dur = Number(x.duration), mx = str_(x.maxExits);
  if (isNaN(dur) || dur < 0 || dur > 600) throw new Error('Time limit: 0–600 minutes.');
  if (mx !== '' && (isNaN(Number(mx)) || Number(mx) < 0 || Number(mx) > 20)) throw new Error('Warnings: 0–20, or empty.');
  const outOf = str_(x.outOf), code = str_(x.startCode).toUpperCase().replace(/\s+/g, '');
  if (outOf !== '' && (isNaN(Number(outOf)) || Number(outOf) <= 0 || Number(outOf) > 1000)) throw new Error('"Report marks out of" must be a number above 0, or empty.');
  if (code && !/^[A-Z0-9]{3,12}$/.test(code)) throw new Error('Start code: 3–12 letters or numbers, or empty.');
  const draw = x.draw || {}, drawText = Object.keys(draw).filter(function (k) { return str_(draw[k]) !== ''; }).map(function (k) {
    const n = Number(draw[k]);
    if (isNaN(n) || n < 0 || n !== Math.round(n)) throw new Error('Pool ' + k + ': enter a whole number of questions.');
    return k.toUpperCase() + ':' + n;
  }).join(', ');
  return withLock_(function () {
    const T = db_('Quizzes'), q = findQuizIn_(T, quizId);
    q.Title = safeText_(title); q.Group = str_(x.group).toUpperCase().replace(/\s+/g, '') || 'ALL'; q.DurationMin = Math.round(dur);
    q.MaxExits = mx === '' ? '' : Math.round(Number(mx));
    q.ShuffleQuestions = !!x.shuffleQuestions; q.ShuffleOptions = !!x.shuffleOptions; q.ShowKey = !!x.showKey;
    if (T.head.indexOf('OutOf') === -1) throw new Error('The Quizzes sheet needs new columns: run setup() once in the script editor.');
    q.OutOf = outOf === '' ? '' : Number(outOf); q.StartCode = code; q.Draw = drawText;
    ensureCol_(T, 'WritingLast'); q.WritingLast = !!x.writingLast;
    writeRow_(T, q);
    return quizInfo_(q);
  });
}
function teacherQuestions(token, quizId) {
  teacherAuth_(token);
  const quiz = findQuiz_(quizId);
  const started = db_('Attempts').rows.filter(function (a) { return str_(a.QuizID) === str_(quiz.QuizID); }).length;
  return {
    quiz: quizInfo_(quiz), started: started,
    questions: questionsFor_(quiz.QuizID).map(function (q) {
      const o = { qid: str_(q.QID), type: qType_(q), prompt: str_(q.Prompt).replace(/^'/, ''), answer: str_(q.Answer).replace(/^'/, ''),
        accept: str_(q.Accept), points: num_(q.Points, 1), explanation: str_(q.Explanation).replace(/^'/, ''), image: str_(q.Image), options: {},
        pool: str_(q.Pool) };
      OPTION_KEYS.forEach(function (k) { o.options[k] = str_(q[k]).replace(/^'/, ''); });
      return o;
    })
  };
}
/** x.qid empty = add a new question at the end. */
function teacherSaveQuestion(token, quizId, x) {
  teacherAuth_(token);
  return withLock_(function () {
    const quiz = findQuiz_(quizId), T = db_('Questions');
    const mine = T.rows.filter(function (r) { return str_(r.QuizID) === str_(quiz.QuizID); });
    let qid = str_(x && x.qid);
    const existing = qid ? mine.find(function (r) { return str_(r.QID) === qid; }) : null;
    if (qid && !existing) throw new Error('Question not found.');
    if (!qid) {
      let n = 0;
      mine.forEach(function (r) { const m = str_(r.QID).match(/^Q(\d+)$/i); if (m) n = Math.max(n, Number(m[1])); });
      qid = 'Q' + (n + 1);
    }
    const row = questionRow_(str_(quiz.QuizID), qid, x, existing ? mine.indexOf(existing) + 1 : mine.length + 1);
    if (existing) { Object.keys(row).forEach(function (k) { existing[k] = row[k]; }); writeRow_(T, existing); }
    else appendRow_(T, row);
    cache_().remove('qs:' + str_(quiz.QuizID));
    return { qid: qid };
  });
}
function teacherDeleteQuestion(token, quizId, qid) {
  teacherAuth_(token);
  return withLock_(function () {
    const T = db_('Questions');
    const r = T.rows.find(function (x) { return str_(x.QuizID) === str_(quizId) && str_(x.QID) === str_(qid); });
    if (!r) throw new Error('Question not found.');
    T.sheet.deleteRow(r._row);
    cache_().remove('qs:' + str_(quizId));
    return { ok: true };
  });
}
/** Moves a question up (-1) or down (+1) in the quiz (the order students see when questions are not shuffled). */
function teacherMoveQuestion(token, quizId, qid, dir) {
  teacherAuth_(token);
  return withLock_(function () {
    const T = db_('Questions');
    const mine = T.rows.filter(function (x) { return str_(x.QuizID) === str_(quizId); });
    const i = mine.findIndex(function (x) { return str_(x.QID) === str_(qid); }), j = i + (dir < 0 ? -1 : 1);
    if (i < 0 || j < 0 || j >= mine.length) return { ok: false };
    const a = mine[i], b = mine[j], ra = a._row, rb = b._row;
    a._row = rb; b._row = ra;
    writeRow_(T, a); writeRow_(T, b);
    cache_().remove('qs:' + str_(quizId));
    return { ok: true };
  });
}
function teacherDuplicateQuiz(token, quizId, newId, newTitle, courseId) {
  teacherAuth_(token);
  const id = str_(newId).toUpperCase().replace(/\s+/g, '-');
  if (!/^[A-Z0-9][A-Z0-9_.-]{1,39}$/.test(id)) throw new Error('Quiz ID: use 2–40 letters, numbers or dashes.');
  if (!str_(newTitle)) throw new Error('Enter a title.');
  return withLock_(function () {
    const QT = db_('Quizzes'), QS = db_('Questions');
    const src = findQuizIn_(QT, quizId);
    if (QT.rows.some(function (r) { return str_(r.QuizID).toUpperCase() === id; })) throw new Error('The Quiz ID "' + id + '" is already used.');
    const copy = {};
    QT.head.forEach(function (h) { copy[h] = src[h]; });
    copy.QuizID = id; copy.Title = safeText_(str_(newTitle).slice(0, 150)); copy.Open = false; copy.Released = false;
    copy.OpensAt = ''; copy.ClosesAt = ''; copy.Archived = false; copy.Course = str_(courseId).toUpperCase() || courseOf_(src);
    appendRow_(QT, copy);
    const qs = QS.rows.filter(function (r) { return str_(r.QuizID) === str_(src.QuizID); });
    if (qs.length) QS.sheet.getRange(QS.sheet.getLastRow() + 1, 1, qs.length, QS.head.length).setValues(qs.map(function (r) {
      return QS.head.map(function (h) { return h === 'QuizID' ? id : (r[h] === undefined ? '' : r[h]); });
    }));
    return { quizId: id, count: qs.length, course: copy.Course };
  });
}
/** Archived quizzes are closed and hidden from your quiz list; papers, marks and students' released results stay. */
function teacherArchiveQuiz(token, quizId, archived) {
  teacherAuth_(token);
  return withLock_(function () {
    const T = db_('Quizzes');
    if (T.head.indexOf('Archived') === -1) throw new Error('The Quizzes sheet needs an Archived column: run setup() once in the script editor.');
    const q = findQuizIn_(T, quizId);
    q.Archived = !!archived;
    if (archived) { q.Open = false; q.OpensAt = ''; q.ClosesAt = ''; }
    writeRow_(T, q);
    let collected = 0;
    if (archived) {
      const A = db_('Attempts');
      A.rows.forEach(function (a) { if (str_(a.QuizID) === str_(quizId) && !isFinished_(a)) { if (collect_(A, a, q, 'closed', 'collected (quiz archived)')) collected++; } });
    }
    return { archived: !!archived, collected: collected };
  });
}
/** Deletes the quiz, its questions and every paper. confirmId must repeat the Quiz ID. */
function teacherDeleteQuiz(token, quizId, confirmId) {
  teacherAuth_(token);
  if (str_(confirmId).toUpperCase() !== str_(quizId).toUpperCase()) throw new Error('Type the Quiz ID exactly to confirm.');
  return withLock_(function () {
    const id = str_(quizId);
    findQuizIn_(db_('Quizzes'), id);
    const papers = rewriteRows_(db_('Attempts'), function (r) { return baseQuizId_(r.QuizID) !== id; });
    const questions = rewriteRows_(db_('Questions'), function (r) { return str_(r.QuizID) !== id; });
    rewriteRows_(db_('Quizzes'), function (r) { return str_(r.QuizID) !== id; });
    cache_().removeAll(['qs:' + id, 'qz:' + id]);
    return { questions: questions, papers: papers };
  });
}
/**
 * Re-marks submitted papers after you correct an answer key: automatic marks are recalculated;
 * marks you set by hand (per question or the Final box) are kept.
 */
function teacherRemark(token, quizId) {
  teacherAuth_(token);
  return withLock_(function () {
    cache_().remove('qs:' + str_(quizId));
    const quiz = findQuiz_(quizId), map = {};
    questionsFor_(quiz.QuizID).forEach(function (q) { map[str_(q.QID)] = q; });
    const T = db_('Attempts');
    let changed = 0;
    T.rows.forEach(function (a) {
      if (str_(a.QuizID) !== str_(quiz.QuizID) || !isFinished_(a)) return;
      const old = {}; parse_(a.Items, []).forEach(function (it) { old[it.q] = it; });
      const marking = parse_(a.Marking, {}), ans = parse_(a.Answers, {});
      const manual = function (q) { return marking[q] && str_(marking[q].pts) !== ''; };
      let auto = 0, max = 0, delta = 0;
      const items = parse_(a.Order, []).map(function (o) {
        const q = map[o.q];
        if (!q) return null;
        const pts = num_(q.Points, 1), earned = earnedOf_(q, ans[o.q]), ok = earned >= pts;
        auto += earned; max += pts;
        if (!manual(o.q)) delta += earned - (old[o.q] ? num_(old[o.q].earned, 0) : 0);
        return { q: o.q, ok: ok, earned: earned, points: pts };
      }).filter(Boolean);
      Object.keys(old).forEach(function (k) { if (!map[k]) delta -= manual(k) ? num_(marking[k].pts, 0) : num_(old[k].earned, 0); });
      const items2 = JSON.stringify(items);
      if (auto === num_(a.AutoScore, 0) && max === num_(a.MaxScore, 0) && !delta && items2 === str_(a.Items)) return;
      a.AutoScore = auto; a.MaxScore = max; a.Items = items2;
      a.FinalScore = Math.max(0, Math.round((num_(a.FinalScore, 0) + delta) * 100) / 100);
      writeRow_(T, a);
      changed++;
    });
    return { changed: changed };
  });
}

// ============================================================================
// COURSES on the teacher page
// ============================================================================
function teacherCourses(token) {
  teacherAuth_(token);
  const roster = db_('Roster').rows, quizzes = db_('Quizzes').rows;
  return courses_().map(function (c) {
    return { id: c.id, name: c.name, active: c.active,
      students: roster.filter(function (r) { return courseOf_(r) === c.id; }).length,
      quizzes: quizzes.filter(function (q) { return courseOf_(q) === c.id; }).length };
  });
}
/** c = { id, name, active, isNew } */
function teacherSaveCourse(token, c) {
  teacherAuth_(token);
  c = c || {};
  const id = str_(c.id).toUpperCase(), name = str_(c.name).slice(0, 120);
  if (!/^[A-Z0-9][A-Z0-9-]{0,14}$/.test(id)) throw new Error('Course code: 1–15 letters, numbers or dashes (for example SLL).');
  if (!name) throw new Error('Enter the course name.');
  return withLock_(function () {
    const T = db_('Courses');
    const r = T.rows.find(function (x) { return str_(x.CourseID).toUpperCase() === id; });
    if (c.isNew) {
      if (r) throw new Error('The course code ' + id + ' is already used.');
      appendRow_(T, { CourseID: id, Name: safeText_(name), Active: true });
    } else {
      if (!r) throw new Error('Course not found.');
      r.Name = safeText_(name); r.Active = c.active !== false;
      writeRow_(T, r);
    }
    return { id: id };
  });
}

// ============================================================================
// AI-ASSISTED MARKING: papers go out with codes (P01, P02 …), never names; marks come back for you to check
// ============================================================================
function teacherAiPack(token, quizId) {
  teacherAuth_(token);
  const quiz = findQuiz_(quizId), qmap = {};
  const qs = questionsFor_(quiz.QuizID);
  qs.forEach(function (q) { qmap[str_(q.QID)] = q; });
  const papers = db_('Attempts').rows.filter(function (a) { return str_(a.QuizID) === str_(quiz.QuizID) && isFinished_(a); })
    .sort(function (x, y) { return str_(x.Name).localeCompare(str_(y.Name)); })
    .map(function (a) {
      const ans = parse_(a.Answers, {}), answers = {};
      Object.keys(ans).forEach(function (k) {
        const q = qmap[k];
        if (!q) return;
        answers[k] = qType_(q) === 'mcq' ? (str_(ans[k]) ? str_(ans[k]).toUpperCase() + ') ' + str_(q[str_(ans[k]).toUpperCase()]) : '') : answerText_(q, ans[k]);
      });
      return { attemptId: str_(a.AttemptID), name: str_(a.Name), sid: str_(a.StudentID), approved: bool_(a.Approved),
        answers: answers, marking: parse_(a.Marking, {}) };
    });
  return {
    course: courseInfo_(courseOf_(quiz)).name, title: str_(quiz.Title),
    questions: qs.map(function (q, i) {
      const type = qType_(q);
      return { qid: str_(q.QID), n: i + 1, type: type, prompt: str_(q.Prompt).replace(/^'/, ''), points: num_(q.Points, 1),
        answer: type === 'mcq' ? str_(q.Answer).toUpperCase() + ') ' + str_(q[str_(q.Answer).toUpperCase()]) : keyText_(q, false),
        accept: type === 'short' ? str_(q.Accept) : '', explanation: str_(q.Explanation).replace(/^'/, ''),
        options: type === 'mcq' ? optionKeys_(q).map(function (k) { return k + ') ' + str_(q[k]); }) : type === 'order' ? optionKeys_(q).map(function (k) { return str_(q[k]); }) : [] };
    }),
    papers: papers
  };
}
/** items = [{ attemptId, qid, pts, c }]. Merged into the per-question marks; the Final mark is recalculated; nothing is approved. */
function teacherApplyMarks(token, quizId, items) {
  teacherAuth_(token);
  if (!items || !items.length) throw new Error('There are no marks to apply.');
  return withLock_(function () {
    const quiz = findQuiz_(quizId), qmap = {};
    questionsFor_(quiz.QuizID).forEach(function (q) { qmap[str_(q.QID)] = q; });
    const T = db_('Attempts'), by = {};
    items.forEach(function (it) { (by[str_(it.attemptId)] = by[str_(it.attemptId)] || []).push(it); });
    let papers = 0, marks = 0;
    Object.keys(by).forEach(function (id) {
      const a = findAttempt_(T, id);
      if (str_(a.QuizID) !== str_(quiz.QuizID)) throw new Error('A paper does not belong to this quiz.');
      if (!isFinished_(a)) return;
      const m = parse_(a.Marking, {});
      by[id].forEach(function (it) {
        const q = qmap[str_(it.qid)];
        if (!q) return;
        const max = num_(q.Points, 1), v = Number(it.pts);
        if (isNaN(v) || v < 0 || v > max) throw new Error(a.Name + ', ' + it.qid + ': marks must be between 0 and ' + max + '.');
        const e = m[str_(it.qid)] || {};
        e.pts = Math.round(v * 100) / 100;
        const c = str_(it.c).slice(0, 1000);
        if (c) e.c = c;
        m[str_(it.qid)] = e; marks++;
      });
      a.Marking = JSON.stringify(m);
      a.FinalScore = detail_(a, quiz).reduce(function (s, it) { return s + it.earned; }, 0);
      addLog_(a, 'marks applied from AI-assisted marking (' + by[id].length + ')');
      writeRow_(T, a);
      papers++;
    });
    return { papers: papers, marks: marks };
  });
}

// ============================================================================
// STUDENT IMPORT (from the teacher page: an .xlsx or .csv read in the browser)
// ============================================================================
/** list = [{ name, email, group, sid, code }]. Matches existing students by ID, then by name; others are added. */
function teacherImportStudents(token, courseId, list) {
  teacherAuth_(token);
  const course = rosterCourse_(courseId);
  list = (list || []).slice(0, 1000);
  if (!list.length) throw new Error('The file has no students.');
  return withLock_(function () {
    const T = db_('Roster');
    const used = {}, ids = {};
    T.rows.forEach(function (x) { used[str_(x.Code)] = true; if (courseOf_(x) === course) ids[str_(x.StudentID).toUpperCase()] = x; });
    const prefix = course.replace(/[^A-Z0-9]/g, '');
    let n = 0;
    T.rows.forEach(function (x) { const m = str_(x.StudentID).toUpperCase().match(new RegExp('^' + prefix + '-(\\d+)$')); if (m) n = Math.max(n, Number(m[1])); });
    const mine = T.rows.filter(function (x) { return courseOf_(x) === course; });
    const errors = [], fresh = [];
    let added = 0, updated = 0;
    list.forEach(function (s, i) {
      const line = 'Row ' + (i + 2);
      const name = str_(s.name).slice(0, 120), email = str_(s.email).slice(0, 200);
      const group = str_(s.group).toUpperCase().slice(0, 20), sid = str_(s.sid).toUpperCase().slice(0, 30), code = str_(s.code).slice(0, 20);
      if (!name) { errors.push(line + ': no name'); return; }
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { errors.push(line + ' (' + name + '): email does not look right'); return; }
      if (code && !/^[A-Za-z0-9]{4,20}$/.test(code)) { errors.push(line + ' (' + name + '): code must be 4–20 letters or numbers'); return; }
      let r = sid ? ids[sid] : null;
      if (!r && !sid) r = mine.find(function (x) { return str_(x.Name).replace(/^'/, '').toLowerCase() === name.toLowerCase(); }) || null;
      if (r) {
        r.Name = safeText_(name);
        if (email) r.Email = email;
        if (group) r.Group = group;
        if (code) r.Code = code;
        if (str_(s.extra) !== '') r.ExtraTime = timeFactor_(s.extra) > 1 ? timeFactor_(s.extra) : '';
        writeRow_(T, r); updated++;
        return;
      }
      let id = sid;
      if (!id) { do { n++; id = prefix + '-' + (n < 10 ? '0' + n : n); } while (ids[id]); }
      const row = { StudentID: id, Name: safeText_(name), Email: email, Code: code || newCode_(used), Group: group, Course: course,
        ExtraTime: timeFactor_(s.extra) > 1 ? timeFactor_(s.extra) : '' };
      used[row.Code] = true; ids[id] = row; mine.push(row); fresh.push(row); added++;
    });
    if (fresh.length) {
      T.sheet.getRange(T.sheet.getLastRow() + 1, 1, fresh.length, T.head.length).setValues(fresh.map(function (r) {
        return T.head.map(function (h) { return r[h] === undefined ? '' : r[h]; });
      }));
    }
    return { added: added, updated: updated, errors: errors };
  });
}

// ============================================================================
// TEMPLATES (Excel files the teacher fills in, then imports on the teacher page)
// ============================================================================
function teacherTemplate(token, kind) {
  teacherAuth_(token);
  const book = kind === 'students' ? studentsTemplate_() : quizTemplate_();
  const blob = xlsxBook_(book.sheets, book.name);
  return { name: book.name, mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', b64: Utilities.base64Encode(blob.getBytes()) };
}
function quizTemplate_() {
  const H = function (t) { return { v: t, s: 1 }; }, N = function (t) { return { v: t, s: 2 }; }, B = function (t) { return { v: t, s: 3 }; };
  const W = function (t) { return { v: t, s: 4 }; };
  const quiz = [
    [{ v: 'Lectern · quiz settings', s: 5 }], [N('Fill in column B. Then fill in the Questions sheet and import this file on the teacher page.')], [],
    [H('Setting'), H('Value'), H('Notes')],
    [B('Title'), 'Week 5 quiz', N('What students see')],
    [B('Quiz ID'), 'SLL-W05', N('Unique code: letters, numbers, dashes. Start with the course code')],
    [B('Time limit (minutes)'), 15, N('0 = no time limit')],
    [B('Warnings before auto-submit'), 2, N('How many times a student may leave the screen. 0 = submit at the first exit. Empty = never submit automatically')],
    [B('Groups'), 'ALL', N('ALL, or the groups that take it, e.g. A,B')],
    [B('Shuffle questions'), 'Yes', N('Yes = each student gets a different order')],
    [B('Shuffle options'), 'Yes', N('Yes = options A–F are mixed for each student (True/False is never mixed)')],
    [B('Writing questions last'), 'Yes', N('Yes = writing (Essay) questions always come at the end, even when questions are shuffled')],
    [B('Show answers in results'), 'Yes', N('Yes = after you release results, students see the correct answers and explanations')],
    [B('Report marks out of'), '', N('Optional. E.g. 2: a student with 12/15 is reported as 1.6/2 (results, emails, downloads, Marks to Excel)')],
    [B('Pools (questions to draw)'), '', N('Optional. E.g. A:3, B:2 = each student gets 3 random questions from pool A and 2 from pool B (see the Pool column)')]
  ];
  const qhead = ['Type', 'Question', 'A', 'B', 'C', 'D', 'E', 'F', 'Answer / marking guide', 'Also accept', 'Marks', 'Explanation (students see it with results)', 'Picture link', 'Pool'];
  const questions = [qhead.map(H),
    ['Choice', 'Which of these is a function word?', 'teacher', 'beautiful', 'the', 'quickly', '', '', 'C', '', 1, '"the" is an article, a function word.', ''],
    ['True/False', 'An L2 learner already knows another language.', '', '', '', '', '', '', 'True', '', 1, '', ''],
    ['Short', 'In SLA, what does "TL" stand for? (2 words)', '', '', '', '', '', '', 'target language', 'the target language | TL', 1, '', ''],
    [W('Essay'), W('In 80–120 words, explain one difference between L1 and L2 acquisition. Give an example.'), '', '', '', '', '', '', W('Clear difference (2) · example (1) · accurate terms (1) · organisation (1)'), '', 5, '', ''],
    ['Matching', 'Match each method with its founder.', 'Silent Way | Gattegno', 'Suggestopedia | Lozanov', 'Total Physical Response | Asher', 'Community Language Learning | Curran', '', '', '', '', 2, '', ''],
    ['Ordering', 'Put the stages of Willis’s task cycle in order.', 'Pre-task', 'Task', 'Planning', 'Report', 'Language focus', '', '', '', 2, '', '']
  ];
  const help = [
    [{ v: 'How to fill in this template', s: 5 }], [],
    [H('Column'), H('What to write')],
    [B('Type'), W('Choice (multiple choice), True/False, Short (one word or phrase, marked automatically), Essay (writing, marked by you or with AI help), Matching or Ordering. Choose from the list.')],
    [B('Question'), W('The question text. Line breaks are kept.')],
    [B('A – F'), W('Options for Choice questions (2 to 6). Leave empty for the other types.')],
    [B('Answer / marking guide'), W('Choice: the letter (A–F). True/False: True or False. Short: the expected answer. Essay: your marking guide or model answer. Students never see an essay marking guide; it is used when you mark, and in AI-assisted marking.')],
    [B('Also accept'), W('Short only: other answers that are also correct, separated by | (spelling variants, with/without "the", etc.). Capitals and final full stops are ignored.')],
    [B('Marks'), W('Marks for the question (halves allowed, e.g. 1.5). Empty = 1.')],
    [B('Explanation'), W('Optional. Shown to students with their results if "Show answers in results" is Yes.')],
    [B('Picture link'), W('Optional. A Google Drive link to a picture shared as "Anyone with the link → Viewer", or any https:// picture address.')],
    [B('Matching'), W('Write each pair in one option cell as "left | right" (2 to 6 pairs, from A). Students see the right-hand items mixed and choose a match for each left item. Each correct pair earns its share of the marks.')],
    [B('Ordering'), W('Write the items in the CORRECT order in A, B, C… (2 to 6). Students see them mixed and put them in order. Each item in the right place earns its share of the marks. Lectern "Order" questions import the same way.')],
    [B('Pool'), W('Optional. Give questions a pool name (e.g. A). In the Quiz sheet, "Pools" says how many to draw from each pool, so students get different questions. Keep the marks equal inside a pool.')],
    [], [B('Import'), W('Teacher page → choose the course → Import quiz… → choose this file. The quiz arrives closed, so you can check it under Quiz ▾ → Questions before opening it.')],
    [B('Lectern files'), W('Your Lectern quiz files can also be imported directly. Ordering and opinion questions are skipped.')],
    [], [B('Lesson sheet'), W('Optional. Each row is one card (Title, Text, Picture link) that students study BEFORE they start. The lesson closes when they press Start and comes back with their released result. Delete the sheet, or leave it empty, for a quiz without a lesson. In Text, **two stars** make a word bold. Example row: Modals for opinions | Use **should** to give your opinion and **must** for a very strong one. | (a picture link)')]
  ];
  const lesson = [['Title', 'Text', 'Picture link'].map(H)];   // empty = no lesson; see Help for an example
  return { name: 'Lectern - quiz template.xlsx', sheets: [
    { name: 'Quiz', rows: quiz, widths: [30, 30, 90], validations: [{ sqref: 'B10:B12', list: ['Yes', 'No'] }] },
    { name: 'Questions', rows: questions, widths: [12, 60, 26, 26, 26, 26, 18, 18, 34, 28, 8, 40, 30, 8], freeze: { x: 0, y: 1 },
      validations: [{ sqref: 'A2:A300', list: ['Choice', 'True/False', 'Short', 'Essay', 'Matching', 'Ordering'] }] },
    { name: 'Lesson', rows: lesson, widths: [28, 80, 40], freeze: { x: 0, y: 1 } },
    { name: 'Help', rows: help, widths: [24, 110] }
  ] };
}
function studentsTemplate_() {
  const H = function (t) { return { v: t, s: 1 }; }, N = function (t) { return { v: t, s: 2 }; }, B = function (t) { return { v: t, s: 3 }; }, W = function (t) { return { v: t, s: 4 }; };
  return { name: 'Lectern - students template.xlsx', sheets: [
    { name: 'Students', rows: [
      [H('Name'), H('Email'), H('Group'), H('Student ID'), H('Code'), H('Extra time')],
      ['ئارین هیمن عبداللە', 'arin@example.com', 'A', '', '', ''],
      ['Sara Omar', '', 'B', '', '', '50%']
    ], widths: [36, 32, 10, 14, 10, 12], freeze: { x: 0, y: 1 }, validations: [{ sqref: 'F2:F500', list: ['25%', '50%', '100%'] }] },
    { name: 'Help', rows: [
      [{ v: 'How to fill in this template', s: 5 }], [],
      [H('Column'), H('What to write')],
      [B('Name'), W('Required. Kurdish or English.')],
      [B('Email'), W('Optional. Used only to email results.')],
      [B('Group'), W('Optional, e.g. A or E (the section).')],
      [B('Student ID'), W('Leave empty: new students get the next ID (e.g. SLL-07). Fill it only to update a student who already exists.')],
      [B('Code'), W('Leave empty: a random 4-digit code is made. Or write your own (4–20 letters/numbers).')],
      [B('Extra time'), W('Optional standing extra time on every timed quiz: 25%, 50% or 100%. Only that student sees it.')],
      [], [B('Import'), W('Teacher page → Students & codes… → Import from file… A student already on the list (same ID, or same name) is updated, not added twice.')],
      [N('CSV files with the same headings also work.')]
    ], widths: [20, 110] }
  ] };
}


// ============================================================================
// QUESTION ANALYSIS: how hard each question was, and whether it separated stronger from weaker students
// ============================================================================
function teacherAnalysis(token, quizId) {
  teacherAuth_(token);
  const quiz = findQuiz_(quizId), qs = questionsFor_(quiz.QuizID), qmap = {};
  qs.forEach(function (q) { qmap[str_(q.QID)] = q; });
  const papers = db_('Attempts').rows.filter(function (a) { return str_(a.QuizID) === str_(quiz.QuizID) && isFinished_(a); })
    .map(function (a) {
      const items = detail_(a, quiz, qmap), byQ = {};
      let got = 0, max = 0;
      items.forEach(function (it) { got += it.earned; max += it.points; byQ[it.qid] = it; });
      return { pct: max ? got / max : 0, byQ: byQ };
    });
  const n = papers.length;
  const totals = papers.map(function (p) { return p.pct * 100; }).sort(function (x, y) { return x - y; });
  const sorted = papers.slice().sort(function (x, y) { return y.pct - x.pct; });
  const g = Math.max(1, Math.round(n * 0.27)), top = sorted.slice(0, g), bottom = sorted.slice(-g);
  const fac = function (list, qid) {
    const seen = list.filter(function (p) { return p.byQ[qid]; });
    if (!seen.length) return null;
    return seen.reduce(function (s, p) { return s + p.byQ[qid].earned / p.byQ[qid].points; }, 0) / seen.length;
  };
  const items = qs.map(function (q, i) {
    const qid = str_(q.QID), type = qType_(q), seen = papers.filter(function (p) { return p.byQ[qid]; });
    const f = fac(papers, qid), ft = fac(top, qid), fb = fac(bottom, qid);
    const disc = n >= 5 && ft !== null && fb !== null ? Math.round((ft - fb) * 100) / 100 : null;
    const out = { n: i + 1, qid: qid, type: type, prompt: str_(q.Prompt).replace(/^'/, ''), points: num_(q.Points, 1), pool: str_(q.Pool),
      seen: seen.length, facility: f === null ? null : Math.round(f * 100), disc: disc, options: [], answers: [] };
    if (type === 'mcq') {
      const counts = {};
      seen.forEach(function (p) { const r = str_(p.byQ[qid].raw).toUpperCase(); counts[r || '-'] = (counts[r || '-'] || 0) + 1; });
      out.options = optionKeys_(q).map(function (k) { return { key: k, text: str_(q[k]).replace(/^'/, ''), count: counts[k] || 0, correct: k === str_(q.Answer).toUpperCase() }; });
      out.blank = counts['-'] || 0;
    } else if (type === 'short' || type === 'match' || type === 'order') {
      const counts = {};
      seen.forEach(function (p) {
        const it = p.byQ[qid];
        if (it.auto >= it.points) return;
        const t = it.given || '(no answer)';
        counts[t] = (counts[t] || 0) + 1;
      });
      out.answers = Object.keys(counts).sort(function (x, y) { return counts[y] - counts[x]; }).slice(0, type === 'short' ? 6 : 3).map(function (t) { return { text: t, count: counts[t] }; });
    }
    out.flag = out.facility === null ? '' : disc !== null && disc < 0 ? 'Check this question: weaker students did better than stronger ones (wrong key?)' :
      disc !== null && disc < 0.2 && out.facility < 90 ? 'Low discrimination: it does not separate stronger and weaker students well' :
      out.facility < 25 ? 'Very hard: check the key and the wording' : out.facility > 95 && n >= 5 ? 'Very easy' : '';
    return out;
  });
  const mid = Math.floor(totals.length / 2);
  return {
    title: str_(quiz.Title), papers: n,
    summary: n ? { mean: Math.round(totals.reduce(function (s, v) { return s + v; }, 0) / n), median: Math.round(n % 2 ? totals[mid] : (totals[mid - 1] + totals[mid]) / 2),
      high: Math.round(totals[n - 1]), low: Math.round(totals[0]) } : null,
    items: items
  };
}
