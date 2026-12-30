/* Lectern: the student's check-in, messages, assignments and attendance. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id), OK = '.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.odt,.odp,.ods,.rtf,.txt,.csv,image/*,audio/*,video/*,.zip', MB = 10, MAX = 5;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const when = (t) => new Date(t).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, put = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } };
  const size = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
  let H = null, K = null, stamp = '', timer = 0, code = '', task = null, files = [], sending = false;
  const device = () => { let d = get('lx_phone'); if (!d) { d = 'p' + Math.random().toString(36).slice(2, 12) + Date.now().toString(36); put('lx_phone', d); } return d; };
  const link = (u) => (u ? '<p><a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer" dir="ltr">' + esc(u.replace(/^https?:\/\//, '').slice(0, 70)) + '</a></p>' : '');

  // ---------- the home page: one list, or collections ----------
  const ICO = { words: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11M9 8h6"/>', quiz: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13l2 2 4-4"/>', tasks: '<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>', news: '<path d="M4 10v4h3l8 4V6L7 10zM18.5 9.5a4 4 0 0 1 0 5"/>', private: '<path d="M4 6h16v11H9l-5 4z"/>', live: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>', marks: '<path d="M5 20V10M12 20V4M19 20v-7"/>', bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4"/>', att: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M8.5 13.5l2.5 2.5 4.5-5"/>' };
  const NAME = { quiz: 'Quizzes', tasks: 'Assignments', news: 'Announcements', private: 'Messages', live: 'Live class', words: 'Daily words', marks: 'Marks', att: 'Attendance', bell: 'Notifications' };
  const FACE = '<span class="face"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M5 20c.6-4 3.4-6 7-6s6.4 2 7 6"/></svg></span>';
  const chip = (k) => '<span class="stu-chip k-' + k + '"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">' + ICO[k] + '</svg></span>', pill = (s) => (s ? '<span class="pill ' + s[0] + '">' + s[1] + '</span>' : '');
  const EMPTY = { notices: [], tasks: [], attendance: [], inbox: [] }; let failed = false;
  let view = get('lectern-stu-view') === 'tiles' ? 'tiles' : 'list', sec = '';
  const taskState = (t) => { const over = t.due && Date.now() > t.due; return t.returned ? ['ok', 'Returned'] : t.work ? ['info', 'Sent'] : over && !t.late ? ['bad', 'Closed'] : over ? ['warn', 'Late'] : ['warn', 'To do']; };
  const noteName = (n) => (n.answered ? 'Your teacher answered' : n.title || (n.one ? (n.read ? 'Private message' : 'New private message') : n.vanish && !n.read ? 'New message' : 'Announcement'));
  const QUIZ = { upcoming: ['info', 'Soon'], available: ['warn', 'Open'], in_progress: ['warn', 'Continue'], submitted: ['', 'Submitted'], result: ['ok', 'Result'] };
  const noteCard = (n) => '<button type="button" class="card stu-card' + (n.read ? '' : ' stu-new') + '" data-n="' + K.notices.indexOf(n) + '"><header>' + (n.read ? '' : '<span class="dot" role="img" aria-label="New"></span>') + '<h3' + (n.title && !n.answered ? ' class="own" dir="auto"' : '') + '>' + esc(noteName(n)) + '</h3></header>' +
    (n.text ? '<p class="own clip" dir="auto">' + esc(n.text) + '</p>' : '<p class="muted">Tap to read</p>') + '<p class="own muted">' + (n.course ? esc(n.course) + ' · ' : '') + when(n.at) + '</p></button>';
  const none = '<div class="card"><p class="muted" style="margin:0">Nothing here yet.</p></div>';
  /** The course name on top of the page; its short code when the name is long or there are several courses. */
  const courses = () => { const seen = {}; return ((K || {}).courses || []).filter((c) => !seen[c.id] && (seen[c.id] = 1)); };
  const short = (c, max) => (c.name.length <= max || c.id.length > 12 ? c.name : c.id);
  function heading() {
    const l = courses(), h = $('stuHead'); h.classList.toggle('own', !!l.length); if (l.length) h.dir = 'auto'; else h.removeAttribute('dir');
    h.textContent = l.length ? l.map((c) => short(c, l.length > 1 ? 10 : 22)).join(' · ') : K || failed ? 'Courses' : '\u00a0'; h.title = l.map((c) => c.name).join(' · ');
  }
  /** The course of one line: not needed when the student has only one, as it is already on top. */
  const of = (name) => { const l = courses(); if (l.length === 1 && l[0].name === name) return ''; const c = l.find((x) => x.name === name); return c ? short(c, 22) : name || ''; };
  const line = (...a) => a.filter(Boolean).join(' · ');
  const chats = () => (K || EMPTY).inbox || [], told = () => K.notices.filter((n) => n.one);
  const lately = (t) => { const d = new Date(t); return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString([], { day: 'numeric', month: 'short' }); };
  /** One line in Messages: a conversation, or a private message from the teacher. */
  const mail = (go, fresh, name, sub, at) => '<button type="button" class="stu-row mailrow' + (fresh ? ' stu-new' : '') + '" data-mail="' + go + '">' + FACE + '<span class="tx">' + name + (sub ? '<small class="muted' + (sub.own ? ' own" dir="auto' : '') + '">' + esc(sub.own || sub) + '</small>' : '') + '</span><span class="mside">' + (at ? '<small class="own muted">' + lately(at) + '</small>' : '') + (fresh ? '<span class="dot" role="img" aria-label="New"></span>' : '') + '</span></button>';
  function mails() {
    const many = courses().length > 1, l = chats().map((c, i) => ({ at: c.at, h: mail('c' + i, c.unread, many ? '<b class="own" dir="auto">' + esc(c.course) + '</b>' : '<b>Teacher</b>', c.unread ? 'New message' : many ? 'Teacher' : '', c.at) }))
      .concat(told().map((n) => ({ at: n.at, h: mail('n' + K.notices.indexOf(n), !n.read, n.title && !n.answered ? '<b class="own" dir="auto">' + esc(n.title) + '</b>' : '<b>' + noteName(n) + '</b>', n.text ? { own: n.text } : many && n.course ? { own: n.course } : '', n.at) })));
    return l.length ? '<div class="card stu-list">' + l.sort((a, b) => b.at - a.at).map((x) => x.h).join('') + '</div>' : none;
  }
  function rows() {
    const out = [];
    H.quizzes().forEach((q, i) => out.push({ k: 'quiz', go: 'q' + i, own: q.title, sub: of(q.course), pill: QUIZ[q.state], todo: q.state === 'available' || q.state === 'in_progress', at: 0 }));
    (K || EMPTY).tasks.forEach((t, i) => { const s = taskState(t); out.push({ k: 'tasks', go: 't' + i, own: t.title, sub: line(t.due && !t.work && !t.returned && when(t.due), of(t.course)), pill: s, todo: s[0] === 'warn', at: t.due || 0 }); });
    (K || EMPTY).notices.forEach((n, i) => out.push({ k: n.one ? 'private' : 'news', go: 'n' + i, own: n.title && !n.answered ? n.title : '', name: noteName(n), sub: line(when(n.at), of(n.course)), pill: n.read ? null : ['info', 'New'], todo: !n.read, at: n.at }));
    chats().forEach((c, i) => out.push({ k: 'private', go: 'c' + i, todo: c.unread, at: c.at }));
    return out;
  }
  const row = (r) => '<button type="button" class="stu-row" data-go="' + r.go + '">' + chip(r.k) + '<span class="tx"><b' + (r.own ? ' class="own" dir="auto"' : '') + '>' + esc(r.own || r.name) + '</b>' + (r.sub ? '<small class="own muted" dir="auto">' + esc(r.sub) + '</small>' : '') + '</span>' + pill(r.pill) + '</button>';
  const group = (h, l) => (l.length ? '<h3 class="stu-lab">' + h + '</h3><div class="card stu-list">' + l.map(row).join('') + '</div>' : '');
  function drawMain() {
    heading();
    const all = rows(), has = { marks: !!$('myMarks').innerHTML, att: (K || EMPTY).attendance.length > 0, words: !!window.LecternBank && !window.LecternTry }, extra = ['words', 'live', 'marks', 'att'].filter((k) => has[k] !== false);
    if (view === 'list') {
      const here = all.filter((r) => r.k !== 'private'), todo = here.filter((r) => r.todo), rest = here.filter((r) => !r.todo);      // messages are in the collections only; their number is on that button
      $('cwAll').innerHTML = (todo.length ? group('To do now', todo) : !K || exitsNow().length ? '' : '<div class="card stu-calm"><p>You have nothing to do now.</p></div>') + group('Everything else', rest) + group('More', extra.map((k) => ({ k, go: k, name: NAME[k] })));
    } else {
      $('cwAll').innerHTML = '<div class="stu-tiles">' + ['quiz', 'tasks', 'news', 'private'].concat(extra).map((k) => { const l = all.filter((r) => r.k === k), n = l.filter((r) => r.todo).length; return '<button type="button" class="card stu-tile" data-go="' + k + '">' + chip(k) + (n ? '<span class="stu-num">' + n + '</span>' : '') + '<b>' + NAME[k] + '</b><small class="muted">' + (extra.includes(k) ? 'Open' : n ? (k === 'news' || k === 'private' ? 'New' : 'To do') : l.length ? 'Up to date' : 'Nothing here yet.') + '</small></button>'; }).join('') + '</div>';
    }
    drawBell();
    if (!K) $('cwAll').insertAdjacentHTML('afterbegin', '<p class="muted" role="status">' + (failed ? 'The connection is busy or lost. Please try again.' : 'Loading…') + '</p>');
    document.querySelectorAll('[data-view]').forEach((b) => { b.classList.toggle('on', b.dataset.view === view); b.setAttribute('aria-pressed', b.dataset.view === view); });
    { const n = view === 'list' ? all.filter((r) => r.k === 'private' && r.todo).length : 0, b = document.querySelector('[data-view=tiles]'); if (n) b.dataset.n = n; else delete b.dataset.n; b.setAttribute('aria-label', n ? 'Collections, ' + n + ' new messages' : 'Collections'); }
    document.querySelectorAll('#cwAll [data-go], #moreMenu [data-go]').forEach((b) => { b.onclick = () => go(b.dataset.go, b); });
  }
  // ---------- the ⋯ menu: everything a student needs only now and then ----------
  const menu = (on) => { $('moreMenu').hidden = !on; $('btnMore').setAttribute('aria-expanded', String(on)); };
  function drawBell() {
    const s = P.state(), on = s === 'on'; $('mnBell').hidden = s === 'none';
    $('mnBell').innerHTML = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">' + ICO.bell + (on ? '' : '<path d="M4 4l16 16"/>') + '</svg><span>Notifications</span>' + pill(on ? ['ok', 'On'] : s === 'blocked' ? ['warn', 'Blocked'] : ['', 'Off']);
  }
  /** Larger text on every student screen, also in a quiz. Remembered on this phone. */
  function big(on) { document.documentElement.classList.toggle('big-text', on); $('btnBig').setAttribute('aria-pressed', String(on)); $('bigPill').textContent = on ? 'On' : 'Off'; $('bigPill').className = 'pill' + (on ? ' ok' : ''); }
  function go(k, b) {
    menu(false);
    if (NAME[k]) { if (!K && /^(tasks|news|private)$/.test(k)) return; if (k === 'private' && chats().length === 1 && !told().length) { openChat(chats()[0]); return; } sec = k; place(); scrollTo(0, 0); if (k === 'words') window.LecternWords.open(); return; }
    const i = +k.slice(1); if (k[0] === 'n') openNote(K.notices[i], b); else if (k[0] === 'c') openChat(chats()[i], b); else if (k[0] === 't') openTask(K.tasks[i]);
    else { const q = $('quizList').querySelector('button[data-i="' + i + '"]'); if (q) q.click(); else go('quiz'); }
  }
  function place() {
    document.querySelectorAll('[data-sec]').forEach((e) => { e.hidden = e.dataset.sec !== sec; });
    $('cwMain').hidden = !!sec; $('cwBack').hidden = !sec; $('btnMore').hidden = !!sec; if (sec) menu(false); H.moved();
  }
  // ---------- notifications, and the live class that is open now ----------
  const P = window.LecternPush, WHAT = 'You get a notification about new messages, assignments, quizzes and results. Private messages are not shown in it.';
  let busy = false;                                    // turning on can take a minute; a refresh must not reset the button
  function bell() {
    if (busy) return;
    const s = P.state(), first = s === 'off' && !get('lx_push_no') && !sec;
    $('cwBell').innerHTML = '<h2>Notifications</h2><div class="card"><p>' + (s === 'blocked' ? 'Notifications are blocked on this phone. Allow them for Lectern in the settings of your phone, then open Lectern again.' : WHAT) + '</p>' + (s === 'blocked' ? '' : '<button type="button" class="btn' + (s === 'on' ? ' ghost' : '') + '" data-bell="' + (s === 'on' ? 'off' : 'on') + '">' + (s === 'on' ? 'Turn off' : 'Turn on') + '</button>') + '<div class="err" role="alert"></div></div>';
    const a = $('cwAsk'); if (a) a.remove();
    if (first && K) $('cwAll').insertAdjacentHTML('beforebegin', '<div class="card stu-ask" id="cwAsk"><h3>Turn on notifications?</h3><p class="muted">' + WHAT + '</p><div class="row"><button type="button" class="btn sm" data-bell="on">Turn on</button><button type="button" class="btn ghost sm" data-bell="no">Not now</button></div><div class="err" role="alert"></div></div>');
    document.querySelectorAll('[data-bell]').forEach((b) => { b.onclick = async () => {
      const v = b.dataset.bell, err = b.closest('.card').querySelector('.err'); if (v === 'no') { put('lx_push_no', '1'); return bell(); }
      const was = b.textContent; busy = true; b.disabled = true; b.textContent = 'Loading…'; err.textContent = ''; const slow = setTimeout(() => { if (b.isConnected) err.textContent = 'This can take a minute. Keep Lectern open.'; }, 6000);
      try { if (v === 'on') { if (await P.on(H.call, H.token)) H.toast('Notifications are on'); } else { await P.off(H.call, H.token()); put('lx_push_no', '1'); } busy = false; if (K) { drawMain(); bell(); } }
      catch (e) { busy = false; b.disabled = false; b.textContent = was; if (!H.sessionError(e)) err.textContent = e.message || e; } finally { clearTimeout(slow); }
    }; });
  }
  function liveCard() {
    const l = K && K.live; $('cwLive').innerHTML = !l ? '' : '<div class="card stu-in stu-live"><h2>Live class is open</h2>' + (l.course ? '<p class="own muted" dir="auto">' + esc(l.course) + '</p>' : '') + '<button type="button" class="btn" id="liveGo">Join now</button></div>';
    if (l) $('liveGo').onclick = () => { location.href = 'live/index.html#/join?s=' + encodeURIComponent(l.code); };
  }
  function draw() {
    if (!K) return;
    liveCard(); bell(); drawExit();
    const c = K.checkin, unread = K.notices.filter((n) => !n.read), part = K.notices.filter((n) => !n.one).map(noteCard).join('') || none;
    $('cwIn').innerHTML = !c ? '' : c.done ? '<div class="card stu-in"><h2>You are checked in</h2><p class="own muted" dir="auto">' + esc(c.course) + '</p></div>'
      : '<form class="card stu-in" id="inForm"><h2>Attendance is open</h2><p class="own muted" dir="auto">' + esc(c.course) + '</p>' + (c.code ? '<label for="inCode">Type the code on the class screen</label><input type="text" id="inCode" dir="ltr" inputmode="numeric" autocomplete="off" maxlength="4" required>' : '') + '<button class="btn" id="inGo">I am here</button><div class="err" id="inErr" role="alert"></div></form>';
    $('cwNews').innerHTML = '<h2>Announcements</h2>' + part; $('cwPriv').innerHTML = '<h2>Messages</h2>' + mails();
    $('cwTasks').innerHTML = '<h2>Assignments</h2>' + (K.tasks.map((t, i) => { const s = taskState(t);
      return '<button type="button" class="card stu-card" data-t="' + i + '"><header><h3 class="own" dir="auto">' + esc(t.title) + '</h3>' + pill(s) + '</header><p class="own muted" dir="auto">' + esc(t.course) + '</p>' + (t.returned && t.mark !== null ? '<p><b class="own">' + t.mark + (t.outOf ? ' / ' + t.outOf : '') + '</b></p>' : t.due ? '<p class="muted">Send before <bdi class="own">' + when(t.due) + '</bdi></p>' : '') + '</button>'; }).join('') || none);
    $('cwAtt').innerHTML = '<h2>Attendance</h2>' + (K.attendance.map((a) => { const [held, p, l, ab, e] = a.v; return '<div class="card"><div class="own muted" dir="auto">' + esc(a.course) + '</div><div class="att-nums" style="margin-top:8px"><div><b>' + p + '</b><span class="muted">Present</span></div><div><b>' + l + '</b><span class="muted">Late</span></div><div><b>' + ab + '</b><span class="muted">Absent</span></div><div><b>' + e + '</b><span class="muted">Excused</span></div></div><p class="muted" style="margin-top:8px">Absent <bdi class="own">' + (held ? Math.round(ab / held * 1000) / 10 : 0) + '%</bdi> of <bdi class="own">' + held + '</bdi> classes</p></div>'; }).join('') || none);
    document.querySelectorAll('[data-n]').forEach((b) => { b.onclick = () => openNote(K.notices[+b.dataset.n], b); });
    document.querySelectorAll('[data-mail]').forEach((b) => { b.onclick = () => go(b.dataset.mail, b); });
    document.querySelectorAll('[data-t]').forEach((b) => { b.onclick = () => openTask(K.tasks[+b.dataset.t]); });
    if ($('inForm')) $('inForm').onsubmit = (e) => { e.preventDefault(); checkin($('inCode') ? $('inCode').value : ''); };
    drawMain(); place();
    const n = unread.length + chats().filter((x) => x.unread).length + (c && !c.done ? 1 : 0) + exitsNow().filter((e) => e.state === 'open').length; try { if (navigator.setAppBadge) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {}); } catch (e) { /* no badges here */ }
  }
  async function refresh() {
    const typed = $('inCode') && $('inCode').value, had = $('inCode') === document.activeElement;
    const tk = H.token(), k = await H.call('studentClass', tk); if (H.token() !== tk) return;   // signed out while it was loading
    K = k; stamp = K.stamp; if (K.live) K.live.end = Date.now() + K.live.left; keepExits(); draw(); flush(); window.LecternWords.send();
    if ($('inCode') && typed) $('inCode').value = typed; if ($('inCode') && had) $('inCode').focus();
    if (code && K.checkin && !K.checkin.done) { const c = code; code = ''; await checkin(c); }
  }
  async function checkin(v) {
    const b = $('inGo'); if (!b || b.disabled) return; b.disabled = true; $('inErr').textContent = '';
    try { await H.call('studentCheckin', H.token(), K.checkin.id, String(v), device()); K.checkin.done = true; if (navigator.vibrate) navigator.vibrate(60); draw(); }
    catch (e) { if (H.sessionError(e)) return; if (/closed/.test(e)) { H.toast(String(e)); return refresh(); } b.disabled = false; $('inErr').textContent = e; if ($('inCode')) { $('inCode').value = ''; $('inCode').focus(); } }
  }
  // ---------- exit ticket: the answers stay on this phone until they have arrived ----------
  let tickets = {}, thanks = {}, exitLook = '', exitBusy = false, exitRun = 0;
  const exitKey = (id) => 'lx_x_' + H.sid() + '_' + id, exitDraft = (id) => { try { return JSON.parse(get(exitKey(id))) || {}; } catch (e) { return {}; } };
  /** Tickets with answers that wait on this phone, also after the teacher has closed them. */
  const waiting = () => { const p = exitKey(''), out = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(p)) out.push(k.slice(p.length)); } } catch (e) { /* storage blocked */ } return out; };
  function keepExits() {
    const old = tickets; tickets = {}; (K.exits || []).forEach((e) => { e.end = Date.now() + e.left; if (!e.done) tickets[e.id] = e; else if (!exitDraft(e.id).go) put(exitKey(e.id), null); });
    waiting().forEach((id) => { const d = exitDraft(id); if (tickets[id]) return; if (old[id] && (d.a1 || d.a2) && !(K.exits || []).some((e) => e.id === id)) tickets[id] = Object.assign(old[id], { over: true }); else if (!d.go) put(exitKey(id), null); });
  }
  const exitsNow = () => (!K ? [] : Object.values(tickets).map((e) => ({ e, state: exitDraft(e.id).go ? 'wait' : 'open' })).concat(waiting().filter((id) => !tickets[id] && exitDraft(id).go).map((id) => ({ e: { id }, state: 'wait' })), Object.values(thanks).map((e) => ({ e, state: 'done' }))));
  function drawExit(force) {
    const l = exitsNow(), look = JSON.stringify(l.map((x) => [x.e.id, x.state, !!x.e.over, x.state === 'wait' && exitBusy])); if (look === exitLook && !force) return; exitLook = look;     // never redrawn while the student is typing
    $('cwExit').innerHTML = l.map(({ e, state }) => { const d = exitDraft(e.id), head = '<h2>Exit ticket</h2>' + (e.course && courses().length > 1 ? '<p class="own muted" dir="auto">' + esc(e.course) + '</p>' : ''), field = (n) => '<label for="x' + n + e.id + '" class="own" dir="auto">' + esc(e['q' + n]) + '</label><textarea class="own" dir="auto" rows="2" maxlength="1000" id="x' + n + e.id + '" data-a="a' + n + '">' + esc(d['a' + n] || '') + '</textarea>';
      return state === 'done' ? '<div class="card stu-exit" role="status">' + head + '<p>Thank you. Your answers were sent.</p></div>'
        : state === 'wait' ? '<div class="card stu-exit" role="status">' + head + (exitBusy ? '<p>Saved on this phone. Sending…</p>' : '<p>Saved on this phone. It will be sent when the connection is back.</p><button type="button" class="btn ghost" data-now>Try now</button>') + '</div>'
          : '<form class="card stu-exit" data-exit="' + esc(e.id) + '">' + head + (e.over ? '<p class="muted">The time is over, but you can still send your answers.</p>' : '') + field(1) + (e.q2 ? field(2) : '') + '<div class="err" role="alert"></div><button class="btn block">Send</button></form>'; }).join('');
    document.querySelectorAll('[data-now]').forEach((b) => { b.onclick = flush; });
    document.querySelectorAll('[data-exit]').forEach((f) => {
      const id = f.dataset.exit, read = (go) => { const d = { go }; f.querySelectorAll('[data-a]').forEach((t) => { d[t.dataset.a] = t.value; }); return d; };
      f.oninput = () => { f.querySelector('.err').textContent = ''; put(exitKey(id), JSON.stringify(read(false))); };
      f.onsubmit = async (ev) => {
        ev.preventDefault(); const d = read(true); if (!Object.keys(d).some((k) => k !== 'go' && d[k].trim())) { f.querySelector('.err').textContent = 'Write something first.'; f.querySelector('textarea').focus(); return; }
        put(exitKey(id), JSON.stringify(d)); if (exitDraft(id).go) { await flush(); return; }
        // this phone does not let pages save anything: send directly, and keep the text on the screen until it has arrived
        const b = f.querySelector('.btn'); b.disabled = true;
        try { await H.call('studentSendExit', H.token(), id, d); arrived(id); drawExit(); } catch (x) { b.disabled = false; if (!H.sessionError(x)) f.querySelector('.err').textContent = x; }
      };
    });
  }
  const arrived = (id) => { thanks[id] = tickets[id] || { id }; delete tickets[id]; const k = ((K || {}).exits || []).find((e) => e.id === id); if (k) k.done = true; };
  /** Sends what waits on this phone. The server keeps one answer from each student, so sending twice does no harm. */
  async function flush() {
    const tk = H && H.token(); if (!tk || exitBusy) return; const l = waiting().filter((id) => exitDraft(id).go); if (!l.length) return;
    const me = ++exitRun; exitBusy = true; drawExit(); let changed = false;
    for (const id of l) {
      const key = exitKey(id), d = exitDraft(id);
      try { await H.call('studentSendExit', tk, id, { a1: d.a1 || '', a2: d.a2 || '' }); put(key, null); if (me !== exitRun) return; arrived(id); changed = true; }
      catch (e) {
        if (me !== exitRun) return;
        if (H.sessionError(e)) break;
        if (/busy or lost/.test(e)) continue;
        delete tickets[id]; put(key, null); H.toast(String(e && e.message ? e.message : e)); changed = true;      // closed or deleted
      }
    }
    exitBusy = false; if (K) { drawExit(true); if (changed) draw(); }
  }
  addEventListener('online', () => { if (K) flush(); });
  // ---------- one message, on a page of its own ----------
  const talkHtml = (l) => l.map((x) => '<div class="tk ' + x.who + '"><small class="muted">' + (x.who === 'me' ? '<span>You</span>' : x.who === 'teacher' ? '<span>Teacher</span>' : '<span class="own" dir="auto">' + esc(x.name) + '</span>') + '<span class="own"> · ' + when(x.at) + '</span></small><p class="own" dir="auto">' + esc(x.text) + '</p></div>').join('');
  // ---------- a conversation, as in a messaging app ----------
  const day = (t) => { const a = new Date(t), b = new Date(); a.setHours(0, 0, 0, 0); b.setHours(0, 0, 0, 0); const n = Math.round((b - a) / 864e5); return n === 0 ? '<span>Today</span>' : n === 1 ? '<span>Yesterday</span>' : '<span class="own">' + new Date(t).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }) + '</span>'; };
  const bubble = (who, h, at, more) => '<div class="tk ' + who + (more ? ' more' : '') + '"><span class="vh">' + (who === 'me' ? 'You' : 'Teacher') + '</span>' + h + '<small class="own" dir="ltr">' + new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + '</small></div>';
  const bubbles = (l) => { let d = '', who = ''; return l.map((x) => { const k = day(x.at), head = k === d ? '' : '<div class="msg-day">' + k + '</div>', more = !head && who === x.who; d = k; who = x.who; return head + bubble(x.who, x.html || '<p class="own" dir="auto">' + esc(x.text) + '</p>', x.at, more); }).join(''); };
  const chatPage = (sub, f) => '<div class="nt nt-chat"><header><button type="button" class="msg-back" id="nOk" aria-label="Back"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>' + FACE + '<div><h1>Teacher</h1>' + (sub ? '<p class="own muted" dir="auto">' + esc(sub) + '</p>' : '') + '</div></header><div class="nt-body" id="msgBody"><div id="nTalk" aria-live="polite"></div></div>' + f + '</div>';
  const writeBox = (f, t, b, e, hide) => '<form id="' + f + '" class="msg-form"' + (hide ? ' hidden' : '') + '><div class="err" id="' + e + '" role="alert"></div><div class="nt-send"><textarea id="' + t + '" class="own" dir="auto" rows="1" maxlength="1500"></textarea><button class="btn msg-go" id="' + b + '" aria-label="Send"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg></button></div></form>';
  const bottom = () => { const b = $('msgBody'); if (b) b.scrollTop = b.scrollHeight; };
  /** The page is exactly as high as the free part of the screen, so the box stays above the keyboard. */
  function fit() { const n = document.querySelector('.nt-chat'), v = window.visualViewport; if (!n || !v || v.scale > 1.05) return; const z = document.documentElement.classList.contains('big-text') ? 1.2 : 1, b = $('msgBody'), low = b.scrollHeight - b.scrollTop - b.clientHeight < 60; n.style.height = v.height / z + 'px'; n.style.top = v.offsetTop / z + 'px'; if (low) bottom(); }
  if (window.visualViewport) ['resize', 'scroll'].forEach((e) => window.visualViewport.addEventListener(e, fit));
  /** The box to write in. The message is on the screen at once; if it cannot be sent, its text comes back into the box. o.send returns the new list. */
  function writing(f, t, b, err, o) {
    let key = '', busy = false; t = $(t); b = $(b); err = $(err); const name = document.documentElement.lang === 'ckb' ? 'پەیامێک بنووسە' : 'Write a message'; t.placeholder = name; t.setAttribute('aria-label', name);
    const grow = () => { t.style.height = 'auto'; t.style.height = Math.min(140, t.scrollHeight + 2) + 'px'; b.disabled = busy || !t.value.trim(); }; grow();
    t.oninput = () => { key = ''; err.textContent = ''; grow(); };
    t.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(hover: hover) and (pointer: fine)').matches) { e.preventDefault(); if (!b.disabled) $(f).requestSubmit(); } };
    $(f).onsubmit = async (e) => {
      e.preventDefault(); const text = t.value; if (busy || !text.trim()) return;
      busy = true; err.textContent = ''; key = key || Math.random().toString(36).slice(2) + Date.now().toString(36); const mine = key; t.value = ''; grow(); t.focus();
      $('nTalk').insertAdjacentHTML('beforeend', bubble('me wait', '<p class="own" dir="auto">' + esc(text.trim()) + '</p>', Date.now())); bottom();
      try { const l = await o.send(text, mine); key = ''; busy = false; if (o.open()) { o.show(l); grow(); } }
      catch (x) {
        busy = false; if (H.sessionError(x)) return; if (!o.open()) { H.toast(String(x)); return; }
        const w = $('nTalk').querySelector('.wait'); if (w) w.remove(); const more = t.value; t.value = more.trim() ? text + '\n' + more : text; key = more.trim() ? '' : mine; err.textContent = x; grow();
      }
    };
    return { busy: () => busy };
  }
  const leaveChat = (then) => { chat = null; $('v-note').innerHTML = ''; if (then) then(); H.show('v-home'); draw(); };
  /** A private message from the teacher, with the replies under it. */
  function openOne(n, m) {
    const me = chat = {}, first = (m.title ? '<b class="own" dir="auto">' + esc(m.title) + '</b>' : '') + (m.text ? '<p class="own" dir="auto">' + esc(m.text) + '</p>' : '') + link(m.link) + (m.vanish === 'day' && m.text ? '<p class="msg-note">This message disappears after one day.</p>' : '');
    const show = (l) => { $('nTalk').innerHTML = bubbles((first ? [{ who: 'teacher', html: first, at: m.at }] : []).concat(l)); bottom(); };
    $('v-note').innerHTML = chatPage(courses().length > 1 && n.course, m.replies ? writeBox('nForm', 'nText', 'nSend', 'nErr') : ''); H.show('v-note'); fit(); show(m.talk); $('nOk').focus({ preventScroll: true });
    $('nOk').onclick = () => leaveChat(() => { if (m.vanish === 'read') K.notices = K.notices.filter((x) => x !== n); });
    if (m.replies) writing('nForm', 'nText', 'nSend', 'nErr', { open: () => chat === me, show, send: (text, key) => H.call('studentReplyNotice', H.token(), n.id, { kind: 'private', text, key }) });
  }
  async function openNote(n, b) {
    const tk = H.token(); if (b) b.disabled = true;
    try {
      const m = await H.call('studentOpenNotice', tk, n.id); if (b) b.disabled = false; if (H.token() !== tk) return; n.read = true; n.answered = false; if (n.one) { openOne(n, m); return; }
      const both = m.replies === 'both'; let kind = m.replies === 'class' ? 'class' : 'private', key = '', busy = false;
      const lists = () => { const p = m.talk.filter((x) => x.kind === 'private'), c = m.talk.filter((x) => x.kind === 'class');
        $('nTalk').innerHTML = (c.length ? '<h2>Class comments</h2>' + talkHtml(c) : '') + (p.length ? '<h2>' + 'Only you and your teacher' + '</h2>' + talkHtml(p) : ''); };
      $('v-note').innerHTML = '<div class="nt"><header><h1>Announcement</h1><button type="button" class="btn ghost sm" id="nOk">Close</button></header><div class="nt-body">' +
        (m.title ? '<h2 class="own" dir="auto">' + esc(m.title) + '</h2>' : '') + (m.text ? '<p class="own stu-msg" dir="auto">' + esc(m.text) + '</p>' : '') + link(m.link) + (m.vanish === 'day' ? '<p class="muted">This message disappears after one day.</p>' : '') + '<div id="nTalk"></div></div>' +
        (m.replies ? '<form id="nForm">' + (both ? '<div class="nt-who" role="group" aria-label="Who can see it"><button type="button" data-who="private">Teacher only</button><button type="button" data-who="class">Whole class</button></div>' : '<p class="muted">' + (kind === 'class' ? 'Your class can see your comment.' : 'Only your teacher can see your reply.') + '</p>') +
          '<div class="nt-send"><textarea id="nText" class="own" dir="auto" rows="2" maxlength="1500" aria-label="Write a reply"></textarea><button class="btn" id="nSend">Send</button></div><div class="err" id="nErr" role="alert"></div></form>' : '') + '</div>';
      lists(); H.show('v-note'); $('nOk').focus({ preventScroll: true });
      $('nOk').onclick = () => { $('v-note').innerHTML = ''; if (m.vanish === 'read') K.notices = K.notices.filter((x) => x !== n); H.show('v-home'); draw(); };
      if (!m.replies) return;
      const pick = () => document.querySelectorAll('[data-who]').forEach((x) => { x.classList.toggle('on', x.dataset.who === kind); x.setAttribute('aria-pressed', x.dataset.who === kind); x.onclick = () => { kind = x.dataset.who; pick(); }; }); pick();
      $('nText').oninput = () => { key = ''; };
      $('nForm').onsubmit = async (e) => {
        e.preventDefault(); const s = $('nSend'), t = $('nText'); if (busy) return; if (!t.value.trim()) { t.focus(); return; }
        busy = s.disabled = t.readOnly = true; $('nErr').textContent = ''; key = key || Math.random().toString(36).slice(2) + Date.now().toString(36);
        try { m.talk = await H.call('studentReplyNotice', H.token(), n.id, { kind, text: t.value, key }); key = ''; if (t.isConnected) { t.value = ''; lists(); $('nTalk').lastElementChild.scrollIntoView({ block: 'nearest' }); } }
        catch (x) { if (!H.sessionError(x) && $('nErr')) $('nErr').textContent = x; }
        busy = s.disabled = t.readOnly = false;
      };
    } catch (e) { if (b) b.disabled = false; if (H.token() === tk && !H.sessionError(e)) { H.toast(String(e)); refresh().catch(() => {}); } }
  }

  // ---------- the student writes to the teacher: one conversation for each course ----------
  let chat = null;                                     // the open conversation, so an answer can appear while it is on the screen
  function openChat(c) {
    const tk = H.token(), me = chat = {}; let count = -1, shut = null;
    const show = (m) => {
      c.unread = false; c.on = m.on; if (shut !== !m.on) { shut = !m.on; $('cForm').hidden = shut; $('cShut').hidden = !shut; }
      if (m.talk.length) c.at = m.talk[m.talk.length - 1].at; c.any = m.talk.length > 0; const b = $('msgBody'), low = count < 0 || b.scrollHeight - b.scrollTop - b.clientHeight < 80, wait = !!$('nTalk').querySelector('.wait');
      if (m.talk.length === count && !wait) return; count = m.talk.length; $('nTalk').innerHTML = bubbles(m.talk); if (low || wait) bottom();
    };
    $('v-note').innerHTML = chatPage(courses().length > 1 && c.course, '<p class="muted msg-shut" id="cShut" hidden>Your teacher has closed messages from students.</p>' + writeBox('cForm', 'cText', 'cSend', 'cErr', true));
    $('nTalk').innerHTML = '<p class="muted msg-load">Loading…</p>'; H.show('v-note'); fit(); $('nOk').focus({ preventScroll: true }); $('nOk').onclick = () => leaveChat();
    const w = writing('cForm', 'cText', 'cSend', 'cErr', { open: () => chat === me, show, send: (text, key) => H.call('studentSendChat', H.token(), c.id, { text, key }) });
    let asks = 0; me.look = async () => { if (w.busy()) return; const n = ++asks, m = await H.call('studentChat', tk, c.id); if (chat === me && H.token() === tk && n === asks && !w.busy()) { if (count < 0) $('nTalk').innerHTML = ''; show(m); } };
    clearTimeout(timer); timer = setTimeout(look, 15000);
    me.look().catch((e) => { if (chat !== me || H.token() !== tk || H.sessionError(e)) return; H.toast(String(e)); leaveChat(); });
  }

  // ---------- one assignment ----------
  const draftKey = (t) => 'lx_w_' + H.sid() + '_' + t.id;   // each student has their own draft, also on a shared phone
  function openTask(t) {
    task = t; const w = t.work, shut = t.returned || (t.due && Date.now() > t.due + 60000 && !t.late), draft = get(draftKey(t)); files = w ? w.files.slice() : [];
    $('v-task').innerHTML = '<div class="card"><div class="row"><button class="btn ghost sm" id="tBack">‹ Back</button></div><h1 class="own" dir="auto" style="margin-top:12px">' + esc(t.title) + '</h1><p class="own muted" dir="auto">' + esc(t.course) + '</p>' + (t.due ? '<p class="muted">Send before <bdi class="own">' + when(t.due) + '</bdi></p>' : '') + (t.details ? '<p class="own stu-msg" dir="auto">' + esc(t.details) + '</p>' : '') + link(t.link) + ((t.rubric || []).length && !t.parts ? '<h3 style="margin:14px 0 0">How it is marked</h3><div class="parts">' + t.rubric.map((c) => '<div><span class="own" dir="auto">' + esc(c.n) + '</span><b class="own">' + c.p + '</b></div>').join('') + '</div>' : '') + '</div>' +
      (t.returned ? '<div class="card"><h2>Your result</h2>' + (t.mark !== null ? '<div class="bigscore own">' + t.mark + (t.outOf ? ' <span>/ ' + t.outOf + '</span>' : '') + '</div>' : '') + (t.parts ? '<div class="parts">' + t.rubric.map((c, i) => '<div><span class="own" dir="auto">' + esc(c.n) + '</span><b class="own">' + t.parts[i] + ' / ' + c.p + '</b></div>').join('') + '</div>' : '') + (t.comment ? '<div class="fb own" dir="auto">' + esc(t.comment) + '</div>' : '') + '</div>' : '') +
      '<div class="card"><h2>Your work</h2>' + (w ? '<p class="muted">Sent <bdi class="own">' + when(w.at) + '</bdi></p>' : '') +
      (shut ? (w ? (w.text ? '<p class="own stu-msg" dir="auto">' + esc(w.text) + '</p>' : '') + link(w.link) + '<div class="stu-files" id="tFiles"></div>' : '<p class="muted">' + (t.returned ? 'You did not send this assignment.' : 'The time for this assignment is over.') + '</p>')
        : '<label class="fld" for="tText">Write your answer here</label><textarea id="tText" class="own" dir="auto" rows="7">' + esc(draft !== null ? draft : w ? w.text : '') + '</textarea><label class="fld" for="tLink">Or add a link</label><input type="text" id="tLink" class="own" dir="ltr" inputmode="url" value="' + esc(w ? w.link : '') + '">' +
          (t.files ? '<div class="stu-files" id="tFiles"></div><div class="row tacts"><button type="button" class="btn ghost" id="tAdd">Add a file or photo</button><button type="button" class="btn ghost" id="tMic"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg><span>Record your voice</span></button></div><div id="tRec" class="rec" hidden></div><input type="file" id="tFile" accept="' + OK + '" multiple hidden>' : '') + (t.due && Date.now() > t.due ? '<p class="muted" style="margin-top:10px">The time is over. Your work will be marked as late.</p>' : '') +
          '<div class="err" id="tErr" role="alert"></div><button class="btn block" id="tSend">' + (w ? 'Send again' : 'Send to the teacher') + '</button>' + (w ? '<p class="muted" style="margin-top:8px">Your new version replaces the old one.</p>' : '')) + '</div>';
    H.show('v-task'); $('tBack').onclick = () => { if (sending) return; quiet(); H.show('v-home'); refresh().catch(() => {}); }; list(shut);
    if (shut) return;
    $('tText').oninput = () => put(draftKey(t), $('tText').value);
    if (t.files) { $('tAdd').onclick = () => $('tFile').click(); $('tFile').onchange = (e) => add([...e.target.files]); $('tMic').onclick = record; }
    $('tSend').onclick = send;
  }
  function list(shut) { const b = $('tFiles'); if (!b) return; b.innerHTML = files.map((f, i) => '<div><span class="own" dir="auto">' + esc(f.name) + '</span><small class="own muted">' + (f.up ? '' : size(f.size)) + '</small>' + (f.up ? '<small class="muted">Uploading…</small>' : shut ? '' : '<button type="button" class="btn ghost sm" data-x="' + i + '" aria-label="Remove">✕</button>') + '</div>').join(''); b.querySelectorAll('[data-x]').forEach((x) => { x.onclick = () => { files.splice(+x.dataset.x, 1); list(); }; }); }
  /** Large photos are made smaller, so they arrive quickly on a slow connection. */
  async function light(f) {
    if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(f.type) || f.size < 900000) return f;
    const u = URL.createObjectURL(f);
    try { const i = new Image(); i.src = u; await i.decode(); const s = Math.min(1, 2200 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(i.naturalWidth * s); c.height = Math.round(i.naturalHeight * s); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(i, 0, 0, c.width, c.height); const b = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85)); return b && b.size < f.size ? new File([b], f.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : f; } catch (e) { return f; } finally { URL.revokeObjectURL(u); }
  }
  async function add(l) {
    const t = task; $('tErr').textContent = ''; $('tFile').value = '';
    for (const raw of l) {
      if (files.length >= MAX) { $('tErr').textContent = 'You can add up to 5 files.'; break; }
      const row = { name: raw.name, size: raw.size, up: true }; files.push(row); list(); $('tSend').disabled = true;
      try {
        const f = await light(raw); if (f.size > MB * 1048576) throw new Error('This file is larger than 10 MB.');
        const b64 = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(new Error('This file could not be read.')); r.readAsDataURL(f); });
        const got = await H.call('studentUploadFile', H.token(), t.id, { name: f.name, type: f.type, b64, key: Math.random().toString(36).slice(2) + Date.now().toString(36) }); Object.assign(row, got, { up: false });
      } catch (e) { files.splice(files.indexOf(row), 1); if (H.sessionError(e)) return; if (task === t && $('tErr')) $('tErr').textContent = e && e.message ? e.message : e; }
      if (task !== t) return; list();
    }
    $('tSend').disabled = files.some((f) => f.up);
  }
  // ---------- a voice recording of up to one minute ----------
  let rec = null;                                              // { m: recorder, s: microphone, url, f: the finished file }
  const LONG = 60, clock = (n) => Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
  /** Stops everything and forgets a recording that was not added. */
  function quiet() { const r = rec; rec = null; if (r) { clearInterval(r.tick); if (r.m && r.m.state !== 'inactive') r.m.stop(); if (r.s) r.s.getTracks().forEach((x) => x.stop()); if (r.url) URL.revokeObjectURL(r.url); } if ($('tRec')) { $('tRec').hidden = true; $('tRec').innerHTML = ''; $('tMic').disabled = false; } }
  async function record() {
    quiet(); $('tErr').textContent = ''; if (files.length >= MAX) { $('tErr').textContent = 'You can add up to 5 files.'; return; }
    if (!window.MediaRecorder || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { $('tErr').textContent = 'This browser cannot record. Record with your phone, then add the file here.'; return; }
    const r = rec = {}, bits = []; $('tMic').disabled = true;
    try { r.s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } catch (e) { if (rec !== r) return; quiet(); $('tErr').textContent = /NotAllowed|Security/.test(e.name) ? 'The microphone is blocked. Allow it for Lectern in the settings of your phone, then try again.' : 'The microphone could not be opened. Close other apps that use it, then try again.'; return; }
    if (rec !== r) { r.s.getTracks().forEach((x) => x.stop()); return; }
    const type = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg'].find((x) => MediaRecorder.isTypeSupported(x));
    try { r.m = new MediaRecorder(r.s, Object.assign({ audioBitsPerSecond: 64000 }, type ? { mimeType: type } : {})); r.m.start(1000); } catch (e) { quiet(); $('tErr').textContent = 'The microphone could not be opened. Close other apps that use it, then try again.'; return; }
    const from = Date.now(); r.m.ondataavailable = (e) => { if (e.data.size) bits.push(e.data); }; const stop = () => { if (r.m.state !== 'inactive') r.m.stop(); };
    r.m.onstop = () => { clearInterval(r.tick); r.s.getTracks().forEach((x) => x.stop()); if (rec === r) heard(r, new Blob(bits, { type: (r.m.mimeType || type || 'audio/mp4').split(';')[0] })); };
    $('tRec').hidden = false; $('tRec').innerHTML = '<div class="rec-now"><i aria-hidden="true"></i><b>Recording</b><span class="own" dir="ltr" id="tTime">0:00 / ' + clock(LONG) + '</span></div><div class="wd-bar"><i id="tBar" style="width:0"></i></div><button type="button" class="btn" id="tStop">Stop</button>';
    $('tStop').onclick = stop; $('tStop').focus({ preventScroll: true }); $('tRec').scrollIntoView({ block: 'nearest' });
    r.tick = setInterval(() => { const n = Math.min(LONG, Math.floor((Date.now() - from) / 1000)); if (rec !== r || !$('tTime')) return; $('tTime').textContent = clock(n) + ' / ' + clock(LONG); $('tBar').style.width = n / LONG * 100 + '%'; if (n >= LONG) stop(); }, 250);
  }
  /** Listen first, then add it to the work or record again. */
  function heard(r, b) {
    if (b.size < 200) { quiet(); $('tErr').textContent = 'Nothing was recorded. Please try again.'; return; }
    const end = /mp4/.test(b.type) ? 'm4a' : /ogg/.test(b.type) ? 'ogg' : 'webm', n = files.filter((f) => /^Voice recording/.test(f.name)).length + 1; r.f = new File([b], 'Voice recording ' + n + '.' + end, { type: b.type }); r.url = URL.createObjectURL(b);
    $('tMic').disabled = false; $('tRec').innerHTML = '<p>Listen to your recording, then add it to your work.</p><audio controls src="' + r.url + '"></audio><div class="row"><button type="button" class="btn" id="tUse">Add this recording</button><button type="button" class="btn ghost" id="tAgain">Record again</button><button type="button" class="btn ghost" id="tDrop">Delete</button></div>';
    $('tUse').onclick = () => { const f = r.f; quiet(); add([f]); }; $('tAgain').onclick = record; $('tDrop').onclick = quiet; $('tUse').focus({ preventScroll: true }); $('tRec').scrollIntoView({ block: 'nearest' });
  }
  async function send() {
    if (rec) { $('tErr').textContent = 'Add or delete your voice recording first.'; return; }
    const t = task, b = $('tSend'); b.disabled = true; sending = true; $('tErr').textContent = '';
    try { await H.call('studentSendTask', H.token(), t.id, { text: $('tText').value, link: $('tLink').value, files }); put(draftKey(t), null); sending = false; H.toast('Your work was sent'); H.show('v-home'); await refresh(); } catch (e) { if (!H.sessionError(e)) $('tErr').textContent = e; }
    sending = false; b.disabled = false;
  }

  /** While the home page is open, ask from time to time whether something is new. */
  async function look() {
    clearTimeout(timer); timer = setTimeout(look, chat ? 15000 : 40000);
    if (chat && H.token() && !document.hidden) { if (!chat.look) return; const tk = H.token(); try { await chat.look(); } catch (e) { if (H.token() === tk) H.sessionError(e); } return; }
    if (!H || !H.token() || document.hidden || $('v-home').classList.contains('hidden') || !$('overlay').classList.contains('hidden')) return;
    const tk = H.token(); flush();
    try { const s = await H.call('studentPing', tk); if (H.token() === tk && (s !== stamp || (K && ((K.checkin && K.checkin.until < Date.now()) || (K.live && K.live.end < Date.now()) || (K.exits || []).some((e) => e.end < Date.now()))))) await refresh(); } catch (e) { if (H.token() === tk) H.sessionError(e); }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && K) look(); });
  function fromLink() { const m = /[#&]in=(\d{4})/.exec(location.hash); if (m) { code = m[1]; history.replaceState(null, '', location.pathname + location.search); } return !!m; }
  // opened from a notification: Daily words, or Messages
  let want = ''; const fromNote = () => { const k = { '#words': 'words', '#messages': 'private' }[location.hash]; if (!k) return false; history.replaceState(null, '', location.pathname + location.search); want = k; return true; };
  fromNote();
  const openPart = (k) => { if (H && H.token() && K && sec !== k && !$('v-home').classList.contains('hidden') && $('overlay').classList.contains('hidden')) { want = ''; go(k); } };
  addEventListener('hashchange', () => { if (fromNote()) openPart(want); });
  fromLink(); addEventListener('hashchange', () => { if (fromLink() && H && H.token()) { H.show('v-home'); refresh().catch(() => {}); } });
  window.LecternStudentClass = {
    init(host) { H = host; window.LecternWords.init(host);
      $('btnMore').onclick = () => menu($('moreMenu').hidden); big(get('lectern-stu-big') === '1'); window.LecternTheme.set(window.LecternTheme.get());   // the menu then says the right mode
      $('btnBig').onclick = () => { const on = !document.documentElement.classList.contains('big-text'); put('lectern-stu-big', on ? '1' : null); big(on); };
      document.addEventListener('click', (e) => { if (!e.target.closest('#btnMore, #moreMenu')) menu(false); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('moreMenu').hidden) { menu(false); $('btnMore').focus(); } });
      if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', (e) => { const m = e.data && e.data.lectern; if (m === 'words') openPart('words'); if (m === 'messages' && chat) look(); else if (m === 'messages') refresh().then(() => openPart('private'), () => {}); if (m === 'new' && chat) look(); else if (m === 'new' && H.token() && !$('v-home').classList.contains('hidden') && $('overlay').classList.contains('hidden')) H.reload(); }); document.querySelectorAll('[data-view]').forEach((b) => { b.onclick = () => { view = b.dataset.view; put('lectern-stu-view', view); drawMain(); }; }); $('cwBack').onclick = () => { if (sec === 'words') { window.LecternWords.stop(); window.LecternWords.send(); } sec = ''; draw(); scrollTo(0, 0); }; },
    redraw() { drawMain(); place(); },
    async home() { failed = false; P.keep(H.call, H.token(), H.sid()).then((now) => { if (now && K) { drawMain(); bell(); } }); const tk = H.token(); try { await refresh(); if (want) { const k = want; want = ''; go(k); } } catch (e) { if (H.token() !== tk) return; if (!H.sessionError(e) && !K) { failed = true; drawMain(); } } clearTimeout(timer); timer = setTimeout(look, 40000); },
    clear() { chat = null; menu(false); quiet(); window.LecternWords.clear(); K = null; tickets = {}; thanks = {}; exitLook = ''; exitBusy = false; exitRun++; task = null; files = []; busy = false; if ($('cwAsk')) $('cwAsk').remove(); sec = ''; place(); code = ''; clearTimeout(timer); ['cwLive', 'cwBell', 'cwIn', 'cwExit', 'cwAll', 'cwNews', 'cwPriv', 'cwTasks', 'cwAtt', 'v-note', 'v-task'].forEach((i) => { $(i).innerHTML = ''; }); try { if (navigator.clearAppBadge) navigator.clearAppBadge().catch(() => {}); } catch (e) { /* no badges here */ } },
  };
})();
