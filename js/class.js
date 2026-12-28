/* Lectern: assignments, announcements and private messages (teacher's page). */
(function () {
  'use strict';
  const L = window.Logic, CLASS = 'lectern-class-v1', $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's'), ask = (fn, ...a) => window.LecternSync.ask(fn, ...a);
  const when = (t) => (t ? new Date(t).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
  const local = (t) => { if (!t) return ''; const d = new Date(t - new Date(t).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };
  const tight = (g) => L.clean(g).toUpperCase().replace(/\s+/g, ''), nl = (s) => esc(s).replace(/\n/g, '<br>');
  const TABS = { tasks: 'Assignments', news: 'Announcements', private: 'Private messages' };
  const VAN = { '': 'Stays until you delete it', read: 'Disappears once it has been read', day: 'Disappears one day after it is read' };
  const REP = { '': 'No replies', private: 'Private replies, only you see them', class: 'Class comments, everyone sees them', both: 'The student chooses: private or class' };
  const seenKey = 'lectern-talk-seen', seen = () => { try { return JSON.parse(localStorage.getItem(seenKey)) || {}; } catch (e) { return {}; } }, fresh = (n) => (n.said || []).filter((x) => x > (seen()[n.id] || 0)).length;
  const CHIPS = ['Correct, and clearly explained.', 'Right idea. Add an example to support it.', 'Give a reason: say why.', 'Check your verb tense.', 'Answer the question more directly.'];

  let D, tab = TABS[location.hash.slice(1)] ? location.hash.slice(1) : 'tasks', cid = '', list = null, W = null, at = -1, err = '', filter = 'all';
  const load = () => { try { const r = localStorage.getItem(CLASS); D = r ? L.checkData(JSON.parse(r)) : window.sampleData(); } catch (e) { D = window.sampleData(); } };
  load(); addEventListener('storage', (e) => { if (e.key === CLASS) load(); });
  { let k = ''; try { k = localStorage.getItem('lectern-course'); } catch (e) { /* storage blocked */ } cid = D.courses.some((c) => c.id === k) ? k : D.ui.course && D.courses.some((c) => c.id === D.ui.course) ? D.ui.course : D.courses[0] ? D.courses[0].id : ''; }
  const course = () => D.courses.find((c) => c.id === cid), students = () => D.students[cid] || [], gname = (g) => (g === 'ALL' ? 'All groups' : 'Group ' + ((course() && course().groups.find((x) => tight(x) === g)) || g));
  const alt = (sid) => { const s = students().find((x) => x.id.toUpperCase() === sid.toUpperCase()); return s ? s.alt : ''; };

  // ---------- small pieces ----------
  let tt; function toast(m) { const t = $('#toast'); t.innerHTML = '<span>' + esc(m) + '</span>'; t.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), 3800); }
  function dialog(h) { const d = $('#dlg'); d.innerHTML = h; if (!d.open) d.showModal(); d.scrollTop = 0; }
  const closeDlg = () => { if ($('#dlg').open) $('#dlg').close(); };
  const foot = (ok, extra) => '<p class="err" role="alert"></p><div class="row between"><div>' + (extra || '') + '</div><div class="row"><button type="button" class="btn" data-act="close">Cancel</button><button class="btn pri">' + ok + '</button></div></div>';
  const confirm = (h, p, ok, act, id) => dialog('<div class="stack"><h2>' + h + '</h2><p>' + p + '</p><div class="row between"><button class="btn" data-act="close">Cancel</button><button class="btn bad" data-act="' + act + '" data-id="' + esc(id) + '">' + ok + '</button></div></div>');
  const empty = (t, b) => '<div class="card empty"><p>' + t + '</p>' + (b || '') + '</div>', pill = (c, t) => '<span class="chip ' + c + '">' + t + '</span>';
  const sel = (name, o, on) => '<select name="' + name + '">' + o.map(([v, t]) => '<option value="' + esc(v) + '"' + (v === on ? ' selected' : '') + '>' + esc(t) + '</option>').join('') + '</select>';
  const groupSel = (on) => sel('group', [['ALL', 'All groups']].concat(course().groups.map((g) => [tight(g), 'Group ' + g])), on || 'ALL');
  const sw = (name, on, t, s) => '<label class="sw"><input type="checkbox" name="' + name + '"' + (on ? ' checked' : '') + '><span><b>' + t + '</b>' + (s ? '<small>' + s + '</small>' : '') + '</span></label>';
  function save(name, data, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: type || 'application/octet-stream' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 8000); }
  const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

  // ---------- frame ----------
  function draw() {
    const c = course();
    $('#top').innerHTML = '<button class="btn icon menu" data-act="menu" aria-label="Open menu"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button><h1>Work and messages</h1>' + (c ? '<div class="where"><select data-chg="course" aria-label="Course">' + D.courses.map((x) => '<option value="' + esc(x.id) + '"' + (x.id === cid ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('') + '</select></div>' : '');
    if (!c) { $('#main').innerHTML = empty('Add your first course to begin.', '<a class="btn pri" href="index.html#list">Open class list</a>'); return; }
    if (W) { $('#main').innerHTML = workPage(); return; }
    $('#main').innerHTML = '<div class="stack"><div class="row between"><div class="seg" role="group" aria-label="Show">' + Object.keys(TABS).map((k) => '<button data-act="tab" data-k="' + k + '" class="' + (k === tab ? 'on' : '') + '" aria-pressed="' + (k === tab) + '">' + TABS[k] + '</button>').join('') + '</div>' +
      '<button class="btn pri" data-act="new">' + { tasks: 'New assignment', news: 'New announcement', private: 'New message' }[tab] + '</button></div>' +
      (window.LecternApi.online ? '' : '<p class="note"><span><b>Practice mode.</b> Students can see these on their own phones after Lectern is online.</span></p>') +
      (err ? empty(esc(err), '<button class="btn" data-act="again">Try again</button>') : !list ? '<div class="card empty"><p>Loading…</p></div>' : PAGE[tab]()) + '</div>';
  }
  const PAGE = {
    tasks: () => (!list.length ? empty('No assignments in this course yet. Students can send text, a link or files, and you mark them here.') : '<div class="cards">' + list.map((t) => '<article class="card wk"><header><h2 dir="auto">' + esc(t.title) + '</h2>' + (t.open ? '' : pill('', 'Hidden')) + (t.toMark ? pill('L', t.toMark + ' to mark') : '') + '</header>' +
      '<p class="muted small">' + esc(gname(t.group)) + (t.due ? ' · ' + (t.due < Date.now() ? 'Was due ' : 'Due ') + when(t.due) : ' · No end date') + (t.outOf ? ' · Out of ' + t.outOf : '') + '</p>' +
      '<div class="meter" role="img" aria-label="' + t.sent + ' of ' + t.total + ' sent"><i style="width:' + (t.total ? t.sent / t.total * 100 : 0) + '%"></i></div><p class="small"><b>' + t.sent + '</b> of ' + t.total + ' sent</p>' +
      '<div class="row"><button class="btn pri" data-act="work" data-id="' + t.id + '">Open work</button><button class="btn" data-act="edit" data-id="' + t.id + '">Edit</button><button class="btn quiet bad" data-act="del-task" data-id="' + t.id + '">Delete</button></div></article>').join('') + '</div>'),
    news: () => notes(list.filter((n) => !n.one), 'No announcements yet. They appear at the top of students\u2019 pages.'),
    private: () => notes(list.filter((n) => n.one), 'No private messages yet. Only the student you choose can see each one.'),
  };
  const notes = (l, none) => (!l.length ? empty(none) : '<div class="cards">' + l.map((n) => {
    const over = n.until && n.until < Date.now(), gone = n.one && n.readAt && (n.vanish === 'read' || (n.vanish === 'day' && Date.now() > n.readAt + 864e5));
    return '<article class="card wk"><header>' + (n.one ? '<h2 dir="auto">' + esc(n.name) + '</h2>' : '<h2 dir="auto">' + esc(n.title || 'Announcement') + '</h2>') + (n.one ? (gone ? pill('E', 'Read and gone') : n.read ? pill('P', 'Read') : pill('L', 'Not opened')) : over ? pill('', 'Ended') : '') + (fresh(n) ? pill('L', fresh(n) + ' new') : '') + '</header>' +
      (n.one && n.title ? '<p dir="auto"><b>' + esc(n.title) + '</b></p>' : '') + '<p class="body" dir="auto">' + nl(n.text) + '</p>' + (n.link ? '<p><a href="' + esc(n.link) + '" target="_blank" rel="noopener noreferrer">' + esc(n.link.replace(/^https?:\/\//, '').slice(0, 60)) + '</a></p>' : '') +
      '<p class="muted small">' + when(n.at) + (n.one ? '' : ' · ' + (n.course === '*' ? 'All courses' : esc(gname(n.group)))) + (n.vanish ? ' · ' + VAN[n.vanish] : '') + (n.until ? ' · Until ' + when(n.until) : '') + (n.one && n.readAt ? ' · Opened ' + when(n.readAt) : '') + '</p>' +
      '<div class="row">' + (n.one ? '' : '<button class="btn" data-act="reads" data-id="' + n.id + '">Read by ' + n.read + ' of ' + n.total + '</button>') + (n.replies || n.talk ? '<button class="btn' + (fresh(n) ? ' pri' : '') + '" data-act="talk" data-id="' + n.id + '">' + (n.one ? 'Replies' : 'Comments') + ' (' + (n.talk || 0) + ')</button>' : '') + '<button class="btn" data-act="edit-note" data-id="' + n.id + '">Edit</button><button class="btn quiet bad" data-act="del-note" data-id="' + n.id + '">Delete</button></div></article>';
  }).join('') + '</div>');

  // ---------- marking ----------
  const state = (r) => (!r.work ? ['', 'Not sent'] : r.returned ? ['P', 'Returned'] : r.mark !== null || r.comment ? ['E', 'Marked'] : ['L', 'To mark']);
  const rows = () => W.rows.filter((r) => filter === 'all' || (filter === 'mark' ? r.work && !r.returned && r.mark === null && !r.comment : filter === 'none' ? !r.work : r.work));
  function workPage() {
    const t = W.task, sent = W.rows.filter((r) => r.work).length, none = W.rows.length - sent, ready = W.rows.filter((r) => (r.mark !== null || r.comment) && !r.returned).length, files = W.rows.reduce((n, r) => n + (r.work ? r.work.files.length : 0), 0);
    return '<div class="stack"><div class="card stack"><div class="row between"><div><button class="btn quiet" data-act="back">‹ All assignments</button><h2 dir="auto">' + esc(t.title) + '</h2><p class="muted small">' + esc(gname(t.group)) + (t.due ? ' · Due ' + when(t.due) : '') + (t.outOf ? ' · Out of ' + t.outOf : '') + ' · ' + sent + ' of ' + W.rows.length + ' sent</p></div>' +
      '<button class="btn pri" data-act="return-all"' + (ready ? '' : ' disabled') + '>Return ' + (ready || '') + ' marked</button></div>' +
      '<div class="row"><button class="btn" data-act="remind"' + (none && t.open ? '' : ' disabled') + '>Remind ' + none + ' who did not send</button><button class="btn" data-act="zip"' + (files ? '' : ' disabled') + '>Download all files' + (files ? ' (' + files + ')' : '') + '</button><button class="btn" data-act="sheet">Marks to Excel</button></div>' +
      '<div class="seg" role="group" aria-label="Show">' + [['all', 'All'], ['mark', 'To mark'], ['sent', 'Sent'], ['none', 'Not sent']].map(([k, n]) => '<button data-act="filter" data-k="' + k + '" class="' + (filter === k ? 'on' : '') + '">' + n + '</button>').join('') + '</div>' +
      '<ul class="list one">' + rows().map((r) => { const s = state(r), i = W.rows.indexOf(r); return '<li><div class="who"><b dir="auto">' + esc(r.name) + '</b><span>' + esc(r.sid) + ' · ' + esc(r.group) + (r.work ? ' · ' + when(r.work.at) + (r.work.late ? ' · <b class="lt">Late</b>' : '') : '') + '</span></div>' + (r.mark !== null ? '<b class="num">' + r.mark + (t.outOf ? ' / ' + t.outOf : '') + '</b>' : '') + pill(s[0], s[1]) + '<button class="btn" data-act="mark" data-i="' + i + '">' + (r.work ? 'Open' : 'Mark') + '</button></li>'; }).join('') + '</ul>' + (rows().length ? '' : '<p class="muted">Nobody here.</p>') + '</div></div>';
  }
  function markDlg(i) {
    at = i; const r = W.rows[i], w = r.work, t = W.task;
    dialog('<form data-form="mark" class="mk"><h2 dir="auto">' + esc(r.name) + '</h2>' + (w ? '<p class="muted small">Sent ' + when(w.at) + (w.late ? ' · <b class="lt">Late</b>' : '') + '</p>' + (w.text ? '<div class="sentwork" dir="auto">' + nl(w.text) + '</div>' : '') + (w.link ? '<p><a href="' + esc(w.link) + '" target="_blank" rel="noopener noreferrer">' + esc(w.link) + '</a></p>' : '') +
      (w.files.length ? '<div class="files">' + w.files.map((f) => '<button type="button" class="btn" data-act="file" data-f="' + esc(f.fid) + '"><span dir="auto">' + esc(f.name) + '</span><small>' + size(f.size) + '</small></button>').join('') + '</div><div id="look"></div>' : '') : '<p class="muted">This student has not sent anything. You can still give a mark or a comment.</p>') +
      '<label class="f">Mark' + (t.outOf ? ' out of ' + t.outOf : '') + '<input type="number" name="mark" step="0.25" min="0"' + (t.outOf ? ' max="' + t.outOf + '"' : '') + ' inputmode="decimal" value="' + (r.mark === null ? '' : r.mark) + '"></label><label class="f">Comment for this student<textarea name="comment" dir="auto" rows="3">' + esc(r.comment) + '</textarea></label>' +
      '<div class="chips">' + CHIPS.map((c) => '<button type="button" class="btn sm" data-act="chip" data-c="' + esc(c) + '">' + esc(c) + '</button>').join('') + '</div>' + (r.returned ? '<p class="small muted">Already returned. The student sees changes at once.</p>' : '<p class="small muted">The student sees this after you return it.</p>') +
      '<p class="err" role="alert"></p><div class="row between"><button type="button" class="btn" data-act="close">Close</button><div class="row"><button class="btn" value="back">' + (r.returned ? 'Take back' : 'Save and return') + '</button><button class="btn pri" value="next">Save and next</button></div></div></form>');
  }
  const size = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');

  // ---------- forms ----------
  function taskDlg(t) {
    t = t || { title: '', details: '', link: '', group: 'ALL', due: null, outOf: 10, open: true, late: true, files: true };
    dialog('<form data-form="task" data-id="' + esc(t.id || '') + '"><h2>' + (t.id ? 'Edit assignment' : 'New assignment') + '</h2><p class="muted small" dir="auto">' + esc(course().name) + '</p><label class="f">Title<input type="text" name="title" dir="auto" maxlength="150" required value="' + esc(t.title) + '"></label><label class="f">Instructions<textarea name="details" dir="auto" rows="5">' + esc(t.details) + '</textarea></label>' +
      '<label class="f">Link (optional)<input type="text" name="link" inputmode="url" value="' + esc(t.link) + '" placeholder="A reading, a video or a Google file"></label><div class="duo"><label class="f">For' + groupSel(t.group) + '</label><label class="f">Marked out of<input type="number" name="outOf" min="1" max="1000" value="' + (t.outOf || '') + '"></label></div><label class="f">Send before (optional)<input type="datetime-local" name="due" value="' + local(t.due) + '"></label>' +
      sw('files', t.files, 'Students can add files', 'PDF, Word, pictures, audio or video. Up to 5 files of 10 MB each.') + sw('late', t.late, 'Accept late work', 'It is clearly marked as late.') + sw('open', t.open, 'Students can see it', 'Switch this off to prepare it first.') + foot(t.id ? 'Save' : 'Create') + '</form>');
  }
  function noteDlg(n) {
    const one = n ? n.one : tab === 'private', v = n || { title: '', text: '', link: '', vanish: '', until: null, replies: '' };
    dialog('<form data-form="note" data-id="' + esc(n ? n.id : '') + '" data-one="' + (one ? 1 : '') + '"><h2>' + (n ? 'Edit' : one ? 'New private message' : 'New announcement') + '</h2>' +
      (n ? (one ? '<p>To <b dir="auto">' + esc(n.name) + '</b></p>' : '') : one ? '<div class="f"><span id="toL">To</span><input type="search" data-inp="who" placeholder="Find a student" aria-label="Find a student"><div class="picklist" role="group" aria-labelledby="toL">' + students().map((s) => '<label data-n="' + esc((s.name + ' ' + s.alt + ' ' + s.id).toLowerCase()) + '"><input type="checkbox" name="to" value="' + esc(s.id) + '"><span dir="auto">' + esc(s.name) + '</span><small>' + esc(s.group) + '</small></label>').join('') + '</div><small class="muted" id="toN">Each student gets a separate copy and does not see the others.</small></div>'
        : '<label class="f">To' + sel('group', [['ALL', course().name + ': all groups']].concat(course().groups.map((g) => [tight(g), course().name + ': group ' + g]), [['*', 'All my courses']]), 'ALL') + '</label>') +
      '<label class="f">Title (optional)<input type="text" name="title" dir="auto" maxlength="120" value="' + esc(v.title) + '"></label><label class="f">Message<textarea name="text" dir="auto" rows="5" required>' + esc(v.text) + '</textarea></label><label class="f">Link (optional)<input type="text" name="link" inputmode="url" value="' + esc(v.link) + '"></label>' +
      (one ? sw('replies', v.replies, 'The student can reply', 'Only you see the reply, and you can answer it.') : '<label class="f">Student comments' + sel('replies', Object.entries(REP), v.replies || '') + '</label>') +
      '<label class="f">After it is read' + sel('vanish', Object.entries(VAN), v.vanish) + '</label><label class="f">Remove it on (optional)<input type="datetime-local" name="until" value="' + local(v.until) + '"></label>' + (one ? '<p class="small muted">You keep a copy here. A student can still take a photo of the screen before it disappears.</p>' : '') + foot(n ? 'Save' : 'Send') + '</form>');
  }
  const FORM = {
    async task(f, d) { await ask('teacherSaveTask', { id: d.id, course: cid, title: f.title.value, details: f.details.value, link: f.link.value, group: f.group.value, outOf: f.outOf.value, due: f.due.value ? new Date(f.due.value).getTime() : '', files: f.files.checked, late: f.late.checked, open: f.open.checked }); closeDlg(); toast(d.id ? 'Saved' : f.open.checked ? 'Assignment sent to students' : 'Assignment saved. Students cannot see it yet.'); refresh(); },
    async note(f, d) {
      const x = { course: cid, title: f.title.value, text: f.text.value, link: f.link.value, vanish: f.vanish.value, replies: f.replies.type === 'checkbox' ? (f.replies.checked ? 'private' : '') : f.replies.value, until: f.until.value ? new Date(f.until.value).getTime() : '' };
      if (x.until && x.until < Date.now()) throw new Error('The removal date is in the past.');
      if (d.id) await ask('teacherEditNotice', d.id, x);
      else if (d.one) { x.sids = $$('#dlg [name=to]:checked').map((e) => e.value); if (!x.sids.length) throw new Error('Choose at least one student.'); await ask('teacherSendNotice', x); } else { if (f.group.value === '*') x.course = '*'; else x.group = f.group.value; await ask('teacherSendNotice', x); }
      closeDlg(); toast(d.id ? 'Saved' : 'Sent'); refresh();
    },
    async reply(f, d) { await ask('teacherReplyNotice', d.id, { sid: d.sid, text: f.text.value }); toast('Sent'); await ACT.talk({ id: d.id }); },
    async mark(f, d, how) {
      const r = W.rows[at], back = how === 'back' ? !r.returned : undefined, x = { sid: r.sid, mark: f.mark.value, comment: f.comment.value };
      await ask('teacherSaveTaskMarks', W.task.id, [x], back); r.mark = x.mark === '' ? null : Number(x.mark); r.comment = x.comment.trim(); if (back !== undefined) r.returned = back;
      draw(); const l = W.rows, n = l.findIndex((y, i) => i > at && y.work && y.mark === null && !y.comment);
      if (how === 'next' && n > -1) markDlg(n); else { closeDlg(); toast(how === 'back' ? (back ? 'Returned to ' + r.name : 'Taken back') : 'Saved'); }
    },
  };
  const theFile = (r, fid) => ask('teacherTaskFile', W.task.id, r.sid, fid);
  const ACT = {
    menu() { $('#rail').classList.add('open'); $('#shade').classList.add('open'); }, close: closeDlg, again: refresh,
    tab(d) { tab = d.k; history.replaceState(null, '', '#' + tab); list = null; refresh(); }, new() { if (tab === 'tasks') taskDlg(); else if (tab === 'private' && !students().length) toast('There are no students in this course yet.'); else noteDlg(); },
    edit(d) { taskDlg(list.find((t) => t.id === d.id)); }, 'edit-note'(d) { noteDlg(list.find((n) => n.id === d.id)); },
    'del-task'(d) { confirm('Delete this assignment?', 'This also deletes the work and files that students sent, and their marks. It cannot be undone.', 'Delete assignment', 'del-task-go', d.id); },
    async 'del-task-go'(d) { await ask('teacherDeleteTask', d.id); closeDlg(); toast('Assignment deleted'); refresh(); },
    'del-note'(d) { confirm('Delete this message?', 'Students can no longer see it.', 'Delete', 'del-note-go', d.id); }, async 'del-note-go'(d) { await ask('teacherDeleteNotice', d.id); closeDlg(); toast('Deleted'); refresh(); },
    async reads(d) { const l = await ask('teacherNoticeReads', d.id), part = (on, t) => { const x = l.filter((p) => p.read === on); return '<h3>' + t + ' (' + x.length + ')</h3><p dir="auto">' + (x.map((p) => esc(p.name)).join(' · ') || '–') + '</p>'; }; dialog('<div class="stack"><h2>Who has read it</h2>' + part(false, 'Not yet') + part(true, 'Read') + '<div class="row"><button class="btn pri" data-act="close">Close</button></div></div>'); },
    async talk(d) {
      const n = list.find((x) => x.id === d.id), l = await ask('teacherNoticeTalk', d.id), can = n.replies === 'class' || n.replies === 'both', box = (sid, ph) => '<form data-form="reply" data-id="' + esc(n.id) + '" data-sid="' + esc(sid) + '"><textarea name="text" dir="auto" rows="1" required maxlength="1500" placeholder="' + ph + '" aria-label="' + ph + '"></textarea><button class="btn pri">Send</button></form>';
      const line = (x) => '<div class="tk ' + x.by + '"><div><small class="muted" dir="auto">' + (x.by === 'teacher' ? 'You' : esc(x.name)) + ' · ' + when(x.at) + '</small><button class="btn sm quiet" data-act="del-talk" data-id="' + esc(n.id) + '" data-cid="' + esc(x.cid) + '" aria-label="Delete this comment">Delete</button></div><p dir="auto">' + esc(x.text) + '</p></div>';
      const open = l.filter((x) => x.kind === 'class'), by = {}; l.filter((x) => x.kind !== 'class').forEach((x) => { (by[x.sid.toUpperCase()] = by[x.sid.toUpperCase()] || []).push(x); });
      dialog('<div class="stack talk"><h2 dir="auto">' + (n.one ? esc(n.name) : esc(n.title || 'Announcement')) + '</h2>' + (n.one ? '<p class="muted" dir="auto">' + nl(n.text) + '</p>' + l.map(line).join('') + (l.length ? '' : '<p class="muted">No reply yet.</p>') + box(n.sid, 'Answer this student') :
        (can || open.length ? '<section><h3>Class comments</h3>' + (open.map(line).join('') || '<p class="muted">No comments yet.</p>') + (can ? box('', 'Write to the whole class') : '') + '</section>' : '') +
        Object.keys(by).map((s) => '<section><h3 dir="auto">' + esc(by[s][0].name) + ' <small class="muted">· private</small></h3>' + by[s].map(line).join('') + box(by[s][0].sid, 'Answer in private') + '</section>').join('') + (!can && !l.length ? '<p class="muted">No private replies yet.</p>' : '')) + '<p class="err" role="alert"></p><div class="row"><button class="btn" data-act="close">Close</button></div></div>');
      const times = l.filter((x) => x.by === 'student').map((x) => x.at), s = seen(); s[n.id] = Math.max(s[n.id] || 0, 0, ...times); try { localStorage.setItem(seenKey, JSON.stringify(s)); } catch (e) { /* storage blocked */ }
      n.talk = l.length; n.said = times; draw();
    },
    async 'del-talk'(d) { await ask('teacherDeleteTalk', d.cid); await ACT.talk({ id: d.id }); toast('Deleted'); },
    async work(d) { filter = 'all'; W = await ask('teacherTaskWork', d.id); draw(); scrollTo(0, 0); }, back() { W = null; list = null; refresh(); }, filter(d) { filter = d.k; draw(); }, mark(d) { markDlg(+d.i); },
    chip(d) { const t = $('#dlg textarea'); t.value = (t.value.trim() ? t.value.trim() + ' ' : '') + d.c; },
    async file(d) {
      const r = W.rows[at], f = await theFile(r, d.f), b = new Blob([bytes(f.b64)], { type: f.type || '' }), k = (f.type || '').split('/')[0], box = $('#look');
      if (box && /^(image|audio|video)$/.test(k) && !/svg/.test(f.type)) { const u = URL.createObjectURL(b), e = document.createElement(k === 'image' ? 'img' : k); e.src = u; if (k !== 'image') e.controls = true; box.replaceChildren(e); const a = document.createElement('a'); a.href = u; a.download = r.sid + ' - ' + f.name; a.textContent = 'Download ' + f.name; a.className = 'btn sm'; box.append(a); } else save(r.sid + ' - ' + f.name, b);
    },
    async zip() { const out = []; let n = 0; for (const r of W.rows) for (const f of r.work ? r.work.files : []) { toast('Getting file ' + ++n + '…'); const x = await theFile(r, f.fid); out.push({ name: (r.sid + ' ' + r.name).replace(/[\\/:*?"<>|]/g, ' ') + '/' + (out.length + 1) + ' ' + f.name, data: bytes(x.b64) }); } save(W.task.title.replace(/[\\/:*?"<>|]/g, ' ') + '.zip', window.LecternAttendance.zip(out), 'application/zip'); toast(plural(out.length, 'file') + ' downloaded'); },
    async 'return-all'() { const l = W.rows.filter((r) => (r.mark !== null || r.comment) && !r.returned); await ask('teacherSaveTaskMarks', W.task.id, l.map((r) => ({ sid: r.sid, mark: r.mark === null ? '' : r.mark, comment: r.comment })), true); l.forEach((r) => { r.returned = true; }); draw(); toast(plural(l.length, 'student') + ' can now see their mark'); },
    async remind() { const r = await ask('teacherRemindTask', W.task.id); toast('Private reminder sent to ' + plural(r.count, 'student')); },
    sheet() { const s = document.createElement('script'); s.src = 'vendor/xlsx.full.min.js'; s.onload = () => { const X = window.XLSX, ws = X.utils.aoa_to_sheet([['Student ID', 'Name', 'Group', 'Sent', 'Late', 'Mark' + (W.task.outOf ? ' / ' + W.task.outOf : ''), 'Comment']].concat(W.rows.map((r) => [r.sid, r.name, r.group, r.work ? when(r.work.at) : 'Not sent', r.work && r.work.late ? 'Late' : '', r.mark === null ? '' : r.mark, r.comment]))), wb = X.utils.book_new(); ws['!cols'] = [12, 30, 10, 22, 8, 10, 60].map((wch) => ({ wch })); X.utils.book_append_sheet(wb, ws, 'Marks'); save(W.task.title.replace(/[\\/:*?"<>|]/g, ' ') + ' marks.xlsx', X.write(wb, { type: 'array', bookType: 'xlsx' })); }; document.head.append(s); },
  };
  let turn = 0, synced = false;
  async function refresh() {
    const me = ++turn; err = ''; draw(); if (!cid) return;
    try {
      if (!synced) { await window.LecternSync.now(await window.LecternSync.token()); synced = true; load(); }
      const r = await ask(tab === 'tasks' ? 'teacherTasks' : 'teacherNotices', cid); if (me !== turn) return; list = r;
    } catch (e) { if (me !== turn) return; err = e.message; }
    draw();
  }
  async function safely(b, fn) { if (b) b.disabled = true; { const p = $('#dlg[open] .err'); if (p) p.textContent = ''; } try { await fn(); } catch (e) { const p = $('#dlg[open] .err'); if (p) p.textContent = e.message; else toast(e.message); } if (b) b.disabled = false; }
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && !b.disabled && ACT[b.dataset.act]) { const r = ACT[b.dataset.act]; if (r.constructor.name === 'AsyncFunction' && r !== refresh) safely(b, () => r(b.dataset)); else r(b.dataset); } });
  document.addEventListener('submit', (e) => { e.preventDefault(); const f = e.target, b = e.submitter; safely(b, () => FORM[f.dataset.form](f.elements, f.dataset, b && b.value)); });
  document.addEventListener('change', (e) => { if (e.target.dataset.chg === 'course') { cid = e.target.value; try { localStorage.setItem('lectern-course', cid); } catch (x) { /* storage blocked */ } W = null; list = null; refresh(); } if (e.target.name === 'to') { const n = $$('#dlg [name=to]:checked').length; $('#toN').textContent = n ? plural(n, 'student') + ' chosen. Each gets a separate copy.' : 'Each student gets a separate copy and does not see the others.'; } });
  document.addEventListener('input', (e) => { if (e.target.dataset.inp === 'who') { const q = e.target.value.toLowerCase(); $$('#dlg .picklist label').forEach((l) => { l.hidden = !l.dataset.n.includes(q); }); } });
  addEventListener('hashchange', () => { const k = location.hash.slice(1); if (TABS[k] && k !== tab) { tab = k; W = null; list = null; refresh(); } });
  refresh();
})();
