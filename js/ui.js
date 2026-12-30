/* Lectern: screens and saving. All data stays in this browser; nothing is sent anywhere. */
(function () {
  'use strict';
  const L = window.Logic, KEY = 'lectern-class-v1';
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const day = (d) => { d = d || new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const nice = (iso) => new Date(iso + 'T12:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');

  const ICON = {
    home: '<path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
    att: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M8.5 13.5l2.5 2.5 4.5-5"/>',
    pick: '<circle cx="12" cy="8" r="4"/><path d="M5 20c.6-4 3.400-6 7-6s6.400 2 7 6M19 3v4M17 5h4"/>',
    groups: '<circle cx="8" cy="8" r="3"/><circle cx="16.500" cy="8" r="3"/><path d="M2.500 19c.4-3.400 2.500-5 5.500-5s5 1.600 5.500 5M16 14c3 0 5 1.600 5.500 5"/>',
    points: '<path d="m12 3.500 2.600 5.400 5.900.8-4.300 4.100 1 5.900-5.200-2.800-5.200 2.800 1-5.900L3.500 9.700l5.900-.8z"/>',
    acts: '<path d="M9 17h6M10 20h4M8.500 14a6 6 0 1 1 7 0c-.500.500-.500 1-.500 3H9c0-2 0-2.500-.500-3z"/>', timer: '<circle cx="12" cy="13" r="7"/><path d="M12 13V9M10 3h4"/>', live: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>', exams: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13l2 2 4-4"/>',
    exit: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>',
    work: '<path d="M4 6h16v11H9l-5 4zM8 10h8M8 13h5"/>', phone: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>',
    list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
    set: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>', out: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', left: '<path d="m14 6-6 6 6 6"/>', right: '<path d="m10 6 6 6-6 6"/>',
  };
  const ic = (n) => '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + ICON[n] + '</svg>';
  const VIEWS = { home: 'Home', att: 'Attendance', pick: 'Random picker', groups: 'Groups', points: 'Participation', list: 'Class list', set: 'Settings' };
  const MARK = { P: 'Present', L: 'Late', A: 'Absent', E: 'Excused' };

  // ---------- saving ----------
  let D, saveFailed = false;
  function load() {
    let raw = null;
    try { raw = localStorage.getItem(KEY); } catch (e) { saveFailed = true; }
    if (!raw) return L.checkData(window.sampleData());
    try { return L.checkData(JSON.parse(raw)); } catch (e) {
      try { localStorage.setItem(KEY + '-damaged', raw); } catch (x) { /* storage full */ }
      setTimeout(() => toast('Your saved data could not be read. A copy was kept; restore a backup in Settings.'), 300);
      return window.sampleData();
    }
  }
  function save() {
    if (D.share && D.share[D.ui.course]) share();
    try { localStorage.setItem(KEY, JSON.stringify(D)); if (D.ui.course) localStorage.setItem('lectern-course', D.ui.course); saveFailed = false; } catch (e) { saveFailed = true; }
  }
  /** Every change goes through here, so it is saved at once and can be undone. */
  function change(msg, fn, undo) {
    const before = undo === false ? null : JSON.stringify(D);
    hideToast(); fn(); save(); draw();   // an older Undo must never cancel a newer change
    if (msg) toast(msg, before && (() => { D = JSON.parse(before); fixUi(); save(); draw(); }));
  }
  window.addEventListener('storage', (e) => { if (e.key === KEY && e.newValue) { hideToast(); D = load(); fixUi(); draw(); } });

  // ---------- quizzes kept in this browser (practice mode) ----------
  const EX = 'lectern-exams-sheets', server = () => ((window.LECTERN || {}).server || '');
  const exams = () => { try { return localStorage.getItem(EX); } catch (e) { return null; } };
  const setExams = (v) => { if (v) localStorage.setItem(EX, v); else localStorage.removeItem(EX); localStorage.removeItem('lectern-exams-cache'); sessionStorage.removeItem('lx_tt'); };

  // ---------- where we are ----------
  let view = 'home', attDay = day(), today = day(), sel = null, find = '', spinning = false, projecting = false;
  const course = () => D.courses.find((c) => c.id === D.ui.course);
  const group = () => D.ui.group;
  const key = () => D.ui.course + '|' + group();
  const all = () => (course() ? D.students[D.ui.course] : []);
  const inGroup = () => all().filter((s) => group() === '*' || s.group === group());
  const byId = (id) => all().find((s) => s.id === id);
  const marks = (d) => ((D.att[D.ui.course] || {})[d || day()]) || {};
  const here = () => inGroup().filter((s) => L.isHere(marks()[s.id]));
  const ptsToday = (id) => (((D.pts[D.ui.course] || {})[day()]) || {})[id] || 0;
  const deep = (o, a, b) => { o[a] = o[a] || {}; return (o[a][b] = o[a][b] || {}); };
  function fixUi() {
    if (!course()) D.ui.course = D.courses[0] ? D.courses[0].id : '';
    const c = course();
    if (c && group() !== '*' && !c.groups.includes(group())) D.ui.group = c.groups[0];
    sel = null;
  }
  /** Start with the course you used last on any page. */
  function lastCourse() { let k = ''; try { k = localStorage.getItem('lectern-course'); } catch (e) { /* storage blocked */ } if (k && D.courses.some((c) => c.id === k)) { D.ui.course = k; fixUi(); } }
  const picked = () => (D.picks[key()] || { ids: [], last: null });
  function counts(d) {
    const m = marks(d), r = { P: 0, L: 0, A: 0, E: 0, none: 0 };
    inGroup().forEach((s) => { if (m[s.id] in r) r[m[s.id]]++; else r.none++; });
    return r;
  }

  // ---------- small pieces ----------
  let toastTimer, undoFn;
  function toast(msg, undo) {
    undoFn = undo || null;
    $('#toast').innerHTML = '<span>' + esc(msg) + '</span>' + (undo ? '<button data-act="undo">Undo</button>' : '');
    $('#toast').classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#toast').classList.remove('show'), undo ? 7000 : 3500);
  }
  const hideToast = () => { undoFn = null; $('#toast').classList.remove('show'); };
  const who = (s, extra, note) => '<div class="who"><b dir="auto">' + esc(s.name) + '</b>' + (s.alt ? '<span dir="auto">' + esc(s.alt) + '</span>' : '') + (extra ? '<span class="id">' + extra + '</span>' : '') + (note ? '<span>' + note + '</span>' : '') + '</div>';
  const empty = (t, b) => '<div class="card empty"><p>' + t + '</p>' + (b || '') + '</div>';
  const noStudents = () => empty('There are no students in this group yet.', '<button class="btn pri" data-act="go" data-v="list">Open class list</button>');
  function dialog(html) { const d = $('#dlg'); d.innerHTML = html; if (!d.open) d.showModal(); d.scrollTop = 0; }
  const closeDlg = () => { if ($('#dlg').open) $('#dlg').close(); };
  function download(name, data, type) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  let xlsx;
  function needXlsx() {
    return xlsx = xlsx || new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'vendor/xlsx.full.min.js'; s.onload = () => ok(window.XLSX); s.onerror = () => { xlsx = null; no(new Error('The Excel part of the app could not be loaded.')); }; document.head.append(s); });
  }

  // ---------- new messages from students, on the home page ----------
  let mail = null, mailAt = 0;
  /** Only when you are already signed in: the home page never asks for the password. */
  async function newMail() {
    const show = () => {
      const t = $('#workTile'); if (!t || !mail) return; let seen = {}; try { seen = JSON.parse(localStorage.getItem('lectern-talk-seen')) || {}; } catch (e) { /* storage blocked */ }
      const n = mail.filter((x) => x.at > (seen['dm:' + x.course + ':' + x.sid.toUpperCase()] || 0) && D.courses.some((c) => c.id.toUpperCase() === x.course)); if (!n.length) return;
      const to = D.courses.find((c) => c.id.toUpperCase() === n[n.length - 1].course);
      t.href = 'class.html#private'; t.classList.add('hot'); t.querySelector('span.small').textContent = plural(n.length, 'new message') + ' from students' + (D.courses.length > 1 ? ' · ' + to.name : '');
      t.onclick = () => { try { localStorage.setItem('lectern-course', to.id); } catch (e) { /* storage blocked */ } };
    };
    show(); if (!window.LecternApi.online || Date.now() - mailAt < 60000) return;
    try { if (!sessionStorage.getItem('lx_tt') && !window.LecternStay.on()) return; mailAt = Date.now(); mail = await window.LecternApi.call('teacherInboxNew', sessionStorage.getItem('lx_tt') || await window.LecternStay.resume()); if (view === 'home') show(); } catch (e) { /* the home page works without it */ }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && view === 'home') newMail(); });

  // ---------- frame ----------
  function draw() {
    const f = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.k : null, c = course();
    const link = (v) => '<button class="nav' + (view === v ? ' on' : '') + '" data-act="go" data-v="' + v + '"' + (view === v ? ' aria-current="page"' : '') + '>' + ic(v) + VIEWS[v] + '</button>';
    const page = (k, t, u) => '<a class="nav" href="' + u + '">' + ic(k) + t + '</a>';
    $('#rail').innerHTML = '<div class="logo"><img src="icons/lectern-l.svg" alt="">Lectern' + (window.LecternTheme ? window.LecternTheme.foldBtn() : '') + '</div>' + link('home') + page('live', 'Slides and live', 'live/index.html') + page('acts', 'Activities', 'activities.html') + page('exams', 'Quizzes and exams', 'exams.html') + page('work', 'Work and messages', 'class.html') + '<hr><p class="rail-h">In class</p>' + ['att', 'pick', 'groups', 'points'].map(link).join('') + '<hr><p class="rail-h">Set up</p>' + link('list') + link('set') +
      '<div class="foot">' +
        (window.LecternTheme ? '<button type="button" class="rail-util-btn" data-timer-open>' + window.LecternTheme.svg('timer') + '<span>Timer</span></button><button type="button" class="rail-util-btn" data-theme-toggle>' + window.LecternTheme.svg('theme') + '<span data-theme-label>' + (window.LecternTheme.get() === 'light' ? 'Dark mode' : 'Light mode') + '</span></button>' +
        '<button type="button" class="rail-util-btn" data-cmd-open>' + window.LecternTheme.svg('search') + '<span>Quick jump (Ctrl+K)</span></button>' : '') +
        '<p class="small muted">' + (saveFailed ? '<b style="color:var(--bad)">Not saving: this browser is blocking storage.</b>' : 'Saved in this browser only.') + '</p></div>';
    $('#top').innerHTML = '<button class="btn icon menu" data-act="menu" aria-label="Open menu">' + ic('menu') + '</button><h1>' + VIEWS[view] + '</h1>' + (c && view !== 'set' ?
      '<div class="where"><select data-chg="course" data-k="course" aria-label="Course">' + D.courses.map((x) => '<option value="' + esc(x.id) + '"' + (x.id === c.id ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('') + '</select>' +
      '<div class="seg" role="group" aria-label="Group">' + c.groups.concat('*').map((g) => '<button data-act="group" data-g="' + esc(g) + '" data-k="g-' + esc(g) + '" class="' + (g === group() ? 'on' : '') + '" aria-pressed="' + (g === group()) + '" dir="auto">' + (g === '*' ? 'All' : esc(g)) + '</button>').join('') + '</div></div>' : '');
    $('#tabs').innerHTML = window.LecternTheme ? window.LecternTheme.tabs(view, true) : '';
    document.title = VIEWS[view] + ' · Lectern';
    $('#main').innerHTML = !c && view !== 'set' ? empty('Add your first course to begin.', '<button class="btn pri" data-act="course-new">Add a course</button>') : SCREEN[view]();
    if (view === 'home' && window.LecternInstall) { document.querySelectorAll('#inst').forEach((x) => window.LecternInstall.mount(x)); }
    if (view === 'home') newMail();
    if (projecting) { const p = $('[data-project]'); if (p) p.classList.add('project'); else projecting = false; }
    if (f) { const e = document.querySelector('[data-k="' + CSS.escape(f) + '"]'); if (e) e.focus({ preventScroll: true }); }
  }

  const SCREEN = {
    home() {
      const c = course(), n = inGroup().length, k = counts(), taken = n - k.none, old = !D.demo && (!D.backup || Date.now() - D.backup > 7 * 864e5);
      const tile = (v, t, s) => '<button class="tile" data-act="go" data-v="' + v + '">' + ic(v) + '<b>' + t + '</b><span class="small muted">' + s + '</span></button>';
      const left = here().filter((s) => !picked().ids.includes(s.id)).length, made = D.made[key()];
      return '<div class="stack">' +
        (D.demo ? '<div class="note"><span><b>You are using invented students.</b> <span class="big-only">Try everything freely, then clear them.</span></span><button class="btn" data-act="demo-clear"><span>Clear<span class="big-only"> and start empty</span></span></button></div>' : '') +
        (old && all().length ? '<div class="note"><span><b>Back up your records.</b> ' + (D.backup ? 'Your last backup was more than a week ago.' : 'You have not made a backup yet.') + '</span><button class="btn" data-act="backup">Download backup</button></div>' : '') +
        (window.LecternCheckin && window.LecternCheckin.get() ? phoneRow() : '') +
        '<section class="hero"><div><h2 dir="auto">' + esc(c.name) + '</h2><p>' + nice(day()) + ' · ' + plural(n, 'student') + '</p><p>' + (taken ? (k.P + k.L) + ' here, ' + (k.A + k.E) + ' away' + (k.none ? ', ' + k.none + ' not marked' : '') : 'Attendance not taken yet') + '</p></div><button class="btn" data-act="go" data-v="att">' + (taken ? 'Continue attendance' : 'Take attendance') + '</button></section>' +
        '<div id="inst" hidden></div>' +
        '<section aria-labelledby="hIn"><h2 class="sec-h" id="hIn">In class</h2><div class="tiles quick">' +
        tile('pick', 'Pick a student', left ? left + ' still to have a turn' : 'Everyone has had a turn') +
        tile('groups', 'Make groups', made && made.date === day() ? plural(made.groups.length, 'group') + ' made today' : 'Away students are left out') +
        tile('points', 'Points', inGroup().reduce((s, x) => s + ptsToday(x.id), 0) + ' given today') +
        '<button class="tile" data-timer-open>' + ic('timer') + '<b>Timer</b><span class="small muted">On the projector and on phones</span></button>' +
        '<a class="tile" href="class.html#exit-new">' + ic('exit') + '<b>Exit ticket</b><span class="small muted">Two short questions before they leave</span></a></div></section>' +
        '<section aria-labelledby="hTe"><h2 class="sec-h" id="hTe">Teach and prepare</h2><div class="tiles rows">' +
        '<a class="tile" href="live/index.html">' + ic('live') + '<b>Slides and live</b><span class="small muted">Present, phone remote, live quizzes</span></a>' +
        '<a class="tile" href="activities.html">' + ic('acts') + '<b>Activities</b><span class="small muted">Riddles, rebus puzzles and games</span></a>' +
        '<a class="tile" href="exams.html">' + ic('exams') + '<b>Quizzes and exams</b><span class="small muted">Write, open, mark and release</span></a>' +
        '<a class="tile" id="workTile" href="class.html">' + ic('work') + '<b>Work and messages</b><span class="small muted">Assignments, messages, exit tickets, who needs help</span></a></div></section></div>';
    },

    att() {
      const list = inGroup(); if (!list.length) return noStudents();
      const m = marks(attDay), k = counts(attDay), isToday = attDay === day();
      const q = find.toLocaleLowerCase(), shown = list.filter((s) => !q || (s.name + ' ' + s.alt + ' ' + s.id).toLocaleLowerCase().includes(q));
      return '<div class="card stack att"><div class="row between"><div class="row"><button class="btn icon" data-act="day" data-n="-1" aria-label="Previous day">' + ic('left') + '</button>' +
        '<input type="date" data-chg="day" data-k="day" aria-label="Date" value="' + attDay + '" max="' + day() + '"><button class="btn icon" data-act="day" data-n="1" aria-label="Next day"' + (isToday ? ' disabled' : '') + '>' + ic('right') + '</button>' +
        (isToday ? '<b>Today</b>' : '<button class="btn quiet" data-act="day-today">Go to today</button>') + '</div>' +
        '<div class="row"><button class="btn pri" data-act="att-rest"' + (k.none ? '' : ' disabled') + '>' + (k.none === list.length ? 'Mark all present' : '<span>Mark <span class="big-only">the </span>rest present</span>') + '</button><button class="btn" data-act="att-report">Record</button><button class="btn" data-act="att-file">Download</button></div></div>' + phoneRow() +
        '<div class="row between"><div class="counts">' + Object.keys(MARK).map((x) => '<span class="chip ' + x + '">' + MARK[x] + ' <span class="num">' + k[x] + '</span></span>').join('') + '<span class="chip">Not marked <span class="num">' + k.none + '</span></span></div>' +
        '<input type="search" data-inp="find" data-k="find" aria-label="Find a student" placeholder="Find a student" value="' + esc(find) + '"></div>' +
        '<ul class="list">' + shown.map((s) => '<li>' + who(s, esc(s.id)) + '<div class="marks" role="group" aria-label="' + esc(s.name) + '">' + Object.keys(MARK).map((x) => '<button class="m' + x + (m[s.id] === x ? ' on' : '') + '" data-act="mark" data-id="' + esc(s.id) + '" data-m="' + x + '" data-k="m' + x + esc(s.id) + '" aria-pressed="' + (m[s.id] === x) + '" aria-label="' + MARK[x] + '" title="' + MARK[x] + '">' + x + '</button>').join('') + '</div></li>').join('') + '</ul>' +
        (shown.length ? '' : '<p class="muted">No student matches.</p>') + '</div>';
    },

    pick() {
      const h = here(), p = picked(); if (!inGroup().length) return noStudents();
      const last = p.last && byId(p.last), left = h.filter((s) => !p.ids.includes(s.id)).length, away = inGroup().length - h.length;
      return '<div class="stage" data-project><button class="btn icon full" data-act="project" aria-label="' + (projecting ? 'Leave full screen' : 'Show full screen') + '">' + ic(projecting ? 'close' : 'full') + '</button>' +
        '<p class="muted">' + (h.length ? left + ' of ' + h.length + ' still to have a turn' : 'Nobody is marked here today') + (away ? ' · ' + away + ' away' : '') + '</p>' +
        '<div aria-live="polite"><div class="big" id="pickName" dir="auto">' + (last ? esc(last.name) : 'Who is next?') + '</div><div class="alt" id="pickAlt" dir="auto">' + (last ? esc(last.alt) : '') + '</div></div>' +
        '<button class="btn pri go" data-act="pick" data-k="pick"' + (h.length ? '' : ' disabled') + '>' + (last ? 'Pick another' : 'Pick a student') + '</button>' +
        '<div class="row" style="justify-content:center">' + (last ? '<button class="btn" data-act="pt" data-n="1" data-id="' + esc(last.id) + '" data-k="pickpt">+1 point <span class="num">(' + ptsToday(last.id) + ' today)</span></button><button class="btn" data-act="pick-away">Not here</button>' : '') +
        (p.ids.length ? '<button class="btn" data-act="pick-reset">Start a new round</button>' : '') + '</div></div>';
    },

    groups() {
      const list = inGroup(); if (!list.length) return noStudents();
      const h = here(), u = D.ui, mode = u.mode || 'size', val = u[mode] || 4, ap = (D.apart[D.ui.course] || []).filter((x) => byId(x[0]) && byId(x[1]));
      const saved = D.made[key()], made = saved && saved.date === day() ? saved.groups : null, inside = made ? made.flat() : [];
      const late = made ? h.filter((s) => !inside.includes(s.id)) : [], gone = made ? inside.filter((id) => { const s = byId(id); return !s || !L.isHere(marks()[id]); }) : [];
      const k = L.groupCount(h.length, mode, val);
      return '<div class="card stack" data-project><div class="row between"><div class="opts"><label>Divide by<select data-chg="mode" data-k="mode"><option value="size"' + (mode === 'size' ? ' selected' : '') + '>Students in each group</option><option value="count"' + (mode === 'count' ? ' selected' : '') + '>Number of groups</option></select></label>' +
        '<div class="f"><span>' + (mode === 'size' ? 'Students' : 'Groups') + '</span><div class="step"><button class="btn icon" data-act="val" data-n="-1" data-k="v-" aria-label="Fewer">−</button><output>' + val + '</output><button class="btn icon" data-act="val" data-n="1" data-k="v+" aria-label="More">+</button></div></div>' +
        '<button class="btn" data-act="apart">Keep apart' + (ap.length ? ' (' + ap.length + ')' : '') + '</button></div>' +
        '<div class="row"><button class="btn pri" data-act="make" data-k="make"' + (h.length ? '' : ' disabled') + '>' + (made ? 'Shuffle again' : 'Make ' + plural(k, 'group')) + '</button>' +
        (made ? '<button class="btn hide" data-act="copy-groups">Copy</button><button class="btn hide" data-act="project">' + ic('full') + 'Show</button><button class="btn icon only" data-act="project" aria-label="Leave full screen">' + ic('close') + '</button>' : '') + '</div></div>' +
        (made ? (late.length || gone.length ? '<div class="note hide"><span>' + (late.length ? plural(late.length, 'student') + ' here but not in a group. ' : '') + (gone.length ? plural(gone.length, 'student') + ' in a group but now away.' : '') + '</span><button class="btn" data-act="fix-groups">Update groups</button></div>' : '') +
          '<p class="small muted hide">' + (sel ? 'Now press <b>Move here</b> on another group.' : 'To move someone, select their name.') + '</p><div class="groups">' + made.map((g, i) => '<section class="g"><header><h2>Group ' + (i + 1) + '</h2>' + (sel && !g.includes(sel) ? '<button class="btn" data-act="move" data-i="' + i + '">Move here</button>' : '<button class="btn quiet" data-act="gpt" data-i="' + i + '" aria-label="Give everyone in group ' + (i + 1) + ' one point">+1 each</button>') + '</header>' +
            g.map((id) => { const s = byId(id); return s ? '<button class="m' + (sel === id ? ' sel' : '') + '" data-act="sel" data-id="' + esc(id) + '" data-k="s' + esc(id) + '" aria-pressed="' + (sel === id) + '"><span dir="auto">' + esc(s.name) + '</span>' + (s.alt ? '<small dir="auto">' + esc(s.alt) + '</small>' : '') + '</button>' : ''; }).join('') + '</section>').join('') + '</div>'
          : '<p class="empty">' + plural(h.length, 'student') + ' will be placed in ' + plural(k, 'group') + '.' + (list.length - h.length ? ' ' + (list.length - h.length) + ' away.' : '') + '<br>Students who worked together recently are mixed where possible.</p>') + '</div>';
    },

    points() {
      const list = inGroup(); if (!list.length) return noStudents();
      const sort = D.ui.sort || 'list', tot = (s) => L.pointsTotal(D.pts[D.ui.course], s.id), rows = list.slice();
      if (sort === 'few') rows.sort((a, b) => tot(a) - tot(b));
      return '<div class="card stack"><div class="row between"><div class="seg" role="group" aria-label="Order"><button data-act="sort" data-s="list" class="' + (sort === 'list' ? 'on' : '') + '">Class order</button><button data-act="sort" data-s="few" class="' + (sort === 'few' ? 'on' : '') + '">Fewest first</button></div><span class="muted small">The large number is the total. Today is shown under the name.</span></div>' +
        '<ul class="list">' + rows.map((s) => { const away = !L.isHere(marks()[s.id]); return '<li>' + who(s, '', away ? 'Away today' : ptsToday(s.id) + ' today') + '<div class="pts"><button class="btn icon" data-act="pt" data-n="-1" data-id="' + esc(s.id) + '" data-k="p-' + esc(s.id) + '" aria-label="Take one point from ' + esc(s.name) + '"' + (tot(s) > 0 ? '' : ' disabled') + '>−</button><output class="num">' + tot(s) + '</output><button class="btn icon" data-act="pt" data-n="1" data-id="' + esc(s.id) + '" data-k="p+' + esc(s.id) + '" aria-label="Give one point to ' + esc(s.name) + '"' + (away ? ' disabled' : '') + '>+</button></div></li>'; }).join('') + '</ul></div>';
    },

    list() {
      const list = inGroup();
      return '<div class="card stack"><div class="row between"><p><b>' + plural(list.length, 'student') + '</b></p><div class="row"><button class="btn" data-act="course-edit">Course and groups</button><button class="btn" data-act="course-new">New course</button><button class="btn" data-act="import">Import</button><button class="btn pri" data-act="student" data-id="">Add student</button></div></div>' +
        (list.length ? '<ul class="list">' + list.map((s) => '<li>' + who(s, esc(s.id) + ' · ' + esc(s.group)) + '<button class="btn icon" data-act="student" data-id="' + esc(s.id) + '" aria-label="Edit ' + esc(s.name) + '">' + ic('edit') + '</button></li>').join('') + '</ul>' : '<p class="empty">No students here yet. Add them one by one, or import a list.</p>') + '</div>';
    },

    set() {
      const th = window.LecternTheme ? window.LecternTheme.get() : 'dark';
      const sn = window.LecternTheme ? window.LecternTheme.getSound() : false;
      return '<div class="two">' +
        '<section class="card stack"><h2>Appearance and sound</h2><p class="muted">Use Light mode in very bright lecture rooms. Dark mode is the default. Printed and exported pages stay white.</p><div class="row">' +
        '<button class="btn" data-theme-toggle><span data-theme-label>' + (th === 'light' ? 'Dark mode' : 'Light mode') + '</span></button>' +
        '<button class="btn" data-sound-toggle><span data-sound-label>' + (sn ? 'Sound: On' : 'Sound: Off') + '</span></button></div></section>' +
        '<section class="card stack"><h2>Backup</h2><p class="muted">Class lists, attendance, points, quizzes and activities are kept only in this browser. A backup lets you restore them, or move them to another device. Slides have their own backup under Slides and live.</p><p class="small">' + (D.backup ? 'Last backup: ' + nice(day(new Date(D.backup))) : 'No backup yet.') + '</p>' +
        '<div class="row"><button class="btn pri" data-act="backup">Download backup</button><button class="btn" data-act="restore">Restore backup</button></div></section>' +
        '<section class="card stack"><h2>Excel records</h2><p class="muted">For the chosen course' + (course() ? ': ' + esc(course().name) : '') + '.</p><div class="row"><button class="btn" data-act="att-file"' + (course() ? '' : ' disabled') + '>Attendance package</button><button class="btn" data-act="excel"' + (course() ? '' : ' disabled') + '>Participation points</button></div></section>' +
        '<section class="card stack"><h2>Students\u2019 phones</h2><p class="muted">' + (server() ? 'Lectern is connected online. Students can take quizzes on their own phones.' : 'Not connected yet. Quizzes work on this computer only, as practice. To connect, put your Apps Script address in <b>config.js</b>.') + '</p><label class="sw"><input type="checkbox" data-chg="kurdish"' + (localStorage.getItem('lectern-ku') === '1' ? ' checked' : '') + '><span>Students can choose Kurdish (<bdi>کوردی</bdi>)<small>When this is off, students see only English and no language button.</small></span></label>' + (course() ? '<label class="sw"><input type="checkbox" data-chg="share"' + (D.share[D.ui.course] ? ' checked' : '') + '><span>Students in ' + esc(course().name) + ' can see their own attendance<small>Each student sees only their own numbers.</small></span></label>' : '') + '<div class="row"><a class="btn" href="student.html" target="_blank" rel="noopener">Open the student page</a></div></section>' +
        (server() ? '<section class="card stack"><h2>Teacher sign-in</h2><p class="muted">' + (window.LecternStay.on() ? 'You stay signed in on this device. Each time you use Lectern, this continues for another 90 days.' : 'This device asks for your password. To change that, tick “Keep me signed in” the next time you sign in.') + '</p><div id="stays"></div><div class="row">' + (window.LecternStay.on() ? '<button class="btn" data-act="stay-off">Sign out on this device</button>' : '') + '<button class="btn" data-act="stay-list">See my devices</button></div></section>' : '') +
        '<section class="card stack"><h2>Clear everything</h2><p class="muted">Removes every course, student, quiz and record from this browser. Slides are kept.</p><div class="row"><button class="btn bad" data-act="wipe">Clear all data</button></div></section></div>';
    },
  };

  // ---------- phone check-in ----------
  function phoneRow() {
    const c = window.LecternCheckin && window.LecternCheckin.get(), mine = c && c.open && c.course === D.ui.course;
    return '<div class="phone-row' + (mine ? ' on' : '') + '">' + ic('phone') + '<label class="sw"><input type="checkbox" role="switch" data-chg="checkin" data-k="checkin"' + (mine ? ' checked' : '') + '><span><b>Phone check-in</b><small>' + (mine ? c.n + ' checked in so far' : 'Students mark themselves present on their phones') + '</small></span></label>' + (mine ? '<button class="btn" data-act="ci-show">Show on screen</button>' : '') + '</div>';
  }
  function checkinDlg() {
    const s = D.set.checkin || {}, sel = (n, list, on) => '<select name="' + n + '">' + list.map(([v, t]) => '<option value="' + v + '"' + (String(v) === String(on) ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>';
    dialog('<form data-form="checkin"><h2>Start phone check-in</h2><p class="muted">' + esc(course().name) + ' · ' + (group() === '*' ? 'all groups' : 'group ' + esc(group())) + ' · ' + nice(attDay) + '</p>' +
      '<label class="f">Close by itself after' + sel('minutes', [[2, '2 minutes'], [5, '5 minutes'], [10, '10 minutes'], [15, '15 minutes'], [30, '30 minutes']], s.minutes || 5) + '</label>' +
      '<label class="f">Mark as late' + sel('late', [[0, 'Never'], [3, 'After 3 minutes'], [5, 'After 5 minutes'], [10, 'After 10 minutes'], [15, 'After 15 minutes']], s.late || 0) + '</label>' +
      '<label class="sw"><input type="checkbox" name="code"' + (s.code === false ? '' : ' checked') + '><span><b>Ask for the code on the screen</b><small>It changes every minute, so students who are not in the room cannot easily use it.</small></span></label>' +
      '<p class="small muted">Marks you set yourself are not changed.</p><p class="err" role="alert" style="color:var(--bad)"></p>' + foot('Start') + '</form>');
  }
  // ---------- the attendance package ----------
  const attSet = () => Object.assign({ total: '', limit: 10, excused: false, lates: 0 }, D.attset[D.ui.course]);
  const attData = (g, from, to) => Object.assign({ title: course().name + (g === '*' ? '' : ' · ' + g), students: all().filter((s) => g === '*' || s.group === g), days: D.att[D.ui.course] || {}, from, to }, (({ total, limit, excused, lates }) => ({ total: +total || 0, limit: +limit || 0, excused, lates: +lates || 0 }))(attSet()));
  function attFileDlg() {
    const s = attSet(), ds = Object.keys(D.att[D.ui.course] || {}).sort(); if (!ds.length) return toast('No attendance has been taken for this course yet.');
    dialog('<form data-form="att-file"><h2>Attendance package</h2><p class="muted">One Excel file for <b dir="auto">' + esc(course().name) + '</b> with four sheets: a summary with percentages, every class date, a list of every absence, and totals for each day.</p>' +
      '<label class="f">Students<select name="group"><option value="*">All groups</option>' + course().groups.map((g) => '<option' + (g === group() ? ' selected' : '') + '>' + esc(g) + '</option>').join('') + '</select></label>' +
      '<div class="duo"><label class="f">From<input type="date" name="from" value="' + ds[0] + '"></label><label class="f">To<input type="date" name="to" value="' + ds[ds.length - 1] + '"></label></div>' +
      '<div class="duo"><label class="f">Classes in the whole course<input type="number" name="total" min="1" max="400" inputmode="numeric" placeholder="For example 28" value="' + esc(s.total) + '"></label><label class="f">Absence limit, %<input type="number" name="limit" min="0" max="100" inputmode="numeric" value="' + esc(s.limit) + '"></label></div>' +
      '<label class="f">Late arrivals<select name="lates">' + [[0, 'Do not count as absence'], [2, '2 lates = 1 absence'], [3, '3 lates = 1 absence'], [4, '4 lates = 1 absence']].map(([v, t]) => '<option value="' + v + '"' + (+s.lates === v ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
      '<label class="sw"><input type="checkbox" name="excused"' + (s.excused ? ' checked' : '') + '><span><b>Count excused days as absences</b></span></label>' +
      '<p class="small muted">With the number of classes in the whole course, the file also shows what percentage of the course each student has missed.</p>' + foot('Download Excel') + '</form>');
  }
  /** Students' own attendance on their phones, only for courses where you switch it on. */
  let shareT;
  function share(now) {
    clearTimeout(shareT); const c = D.ui.course; if (!D.share[c]) return Promise.resolve();
    const send = () => { const r = window.LecternAttendance.report(attData('*')), o = {}; r.rows.forEach((x) => { if (x.held) o[x.s.id.toUpperCase()] = [x.held, x.P, x.L, x.A, x.E]; }); return window.LecternSync.ask('teacherShareAttendance', c, o); };
    if (now) return send();
    shareT = setTimeout(() => { if (window.LecternApi.online && !sessionStorage.getItem('lx_tt')) return; send().catch(() => {}); }, 2500);
    return Promise.resolve();
  }

  // ---------- dialogs ----------
  const foot = (ok, extra) => '<div class="row between"><div>' + (extra || '') + '</div><div class="row"><button type="button" class="btn" data-act="dlg-close">Cancel</button><button class="btn pri">' + ok + '</button></div></div>';
  const opts = (arr, on) => arr.map((g) => '<option' + (g === on ? ' selected' : '') + '>' + esc(g) + '</option>').join('');
  function studentDlg(id) {
    const s = id ? byId(id) : { name: '', alt: '', group: group() === '*' ? course().groups[0] : group() };
    dialog('<form data-form="student" data-id="' + esc(id) + '"><h2>' + (id ? 'Edit student' : 'Add student') + '</h2><label class="f">Name<input type="text" name="name" dir="auto" required value="' + esc(s.name) + '"></label><label class="f">Second name (optional, for example in Kurdish)<input type="text" name="alt" dir="auto" value="' + esc(s.alt) + '"></label><label class="f">Group<select name="group">' + opts(course().groups, s.group) + '</select></label>' +
      '<p class="small muted">' + (id ? 'Student ID: ' + esc(id) : 'A student ID is created for you.') + '</p>' + foot(id ? 'Save' : 'Add', id ? '<button type="button" class="btn bad" data-act="student-del" data-id="' + esc(id) + '">Remove</button>' : '') + '</form>');
  }
  function courseDlg(edit) {
    const c = edit ? course() : { id: '', name: '', groups: ['A', 'B'] };
    dialog('<form data-form="course" data-edit="' + (edit ? 1 : '') + '"><h2>' + (edit ? 'Course and groups' : 'New course') + '</h2><label class="f">Course name<input type="text" name="name" dir="auto" required value="' + esc(c.name) + '"></label><label class="f">Short code (used in student IDs)<input type="text" name="id" maxlength="10" required pattern="[A-Za-z0-9]+" title="Letters and numbers only" value="' + esc(c.id) + '"' + (edit ? ' disabled' : '') + '></label>' +
      '<label class="f">Groups, separated by commas<input type="text" name="groups" dir="auto" required value="' + esc(c.groups.join(', ')) + '"></label>' + (edit ? '<p class="small muted">To rename a group, change its name and keep the same order.</p>' : '') + '<p class="err" role="alert" style="color:var(--bad)"></p>' + foot(edit ? 'Save' : 'Create', edit ? '<button type="button" class="btn bad" data-act="course-del">Remove course</button>' : '') + '</form>');
  }
  function apartDlg() {
    const list = all(), ap = D.apart[D.ui.course] || [], o = list.map((s) => '<option value="' + esc(s.id) + '">' + esc(s.name + (s.alt ? ' · ' + s.alt : '')) + '</option>').join('');
    dialog('<form data-form="apart"><h2>Keep apart</h2><p class="muted">These students are never placed in the same group, unless there is no other way.</p>' +
      ap.map((p, i) => (byId(p[0]) && byId(p[1]) ? '<div class="row between"><span><bdi>' + esc(byId(p[0]).name) + '</bdi> and <bdi>' + esc(byId(p[1]).name) + '</bdi></span><button type="button" class="btn icon" data-act="apart-del" data-i="' + i + '" aria-label="Remove this pair">' + ic('close') + '</button></div>' : '')).join('') +
      '<label class="f">Student<select name="a" dir="auto">' + o + '</select></label><label class="f">Keep apart from<select name="b" dir="auto">' + o + '</select></label><p class="err" role="alert" style="color:var(--bad)"></p><div class="row between"><button type="button" class="btn" data-act="dlg-close">Done</button><button class="btn pri">Add pair</button></div></form>');
  }
  function importDlg() {
    dialog('<form data-form="paste"><h2>Import students</h2><p class="muted">Use an Excel or CSV file with a <b>Name</b> column. Group and Student ID are optional. Emails and sign-in codes are ignored.</p><div class="row"><button type="button" class="btn" data-act="import-file">Choose a file</button></div>' +
      '<label class="f">Or paste names, one on each line<textarea name="names" dir="auto"></textarea></label><label class="f">Group for students with none<select name="group">' + opts(course().groups, group()) + '</select></label><p class="err" role="alert" style="color:var(--bad)"></p>' + foot('Check names') + '</form>');
  }
  let plan;
  function previewImport(rows, def) {
    if (!rows || !rows.length) { const e = $('#dlg .err'); if (e) e.textContent = 'No names were found. The file needs a column called Name.'; return; }
    const c = course(), extra = [];
    rows.forEach((r) => { if (r.group) { const g = c.groups.find((x) => L.same(x, r.group)); if (g) r.group = g; else if (!extra.includes(r.group)) extra.push(r.group); } });
    plan = Object.assign(L.planImport(all(), rows, c.id, def), { extra });
    dialog('<form data-form="import-go"><h2>Check before importing</h2><p><b>' + plural(plan.added, 'new student') + '</b>, ' + plan.updated + ' updated, ' + plan.same + ' unchanged.</p>' + (extra.length ? '<p>New groups will be added: <b dir="auto">' + esc(extra.join(', ')) + '</b></p>' : '') +
      (plan.repeated.length ? '<p style="color:var(--bad)">Listed more than once and added only once: <bdi>' + esc(plan.repeated.join(', ')) + '</bdi></p>' : '') + '<p class="muted small">Nobody is removed. Existing attendance and points stay as they are.</p>' + foot('Import') + '</form>');
  }
  function ask(title, text, ok, act) { dialog('<form data-form="ask" data-do="' + act + '"><h2>' + title + '</h2><p>' + text + '</p>' + foot(ok) + '</form>'); }
  function reportDlg() {
    const days = D.att[D.ui.course] || {}, n = Object.keys(days).filter((d) => inGroup().some((s) => days[d][s.id])).length;
    dialog('<div class="stack"><h2>Attendance record</h2><p class="muted">' + plural(n, 'class day') + '. Late counts as attended. Excused days do not lower the rate.</p><div class="scroll"><table><thead><tr><th>Student</th><th>P</th><th>L</th><th>A</th><th>E</th><th>Rate</th></tr></thead><tbody>' +
      inGroup().map((s) => { const r = L.attSummary(days, s.id); return '<tr><td dir="auto">' + esc(s.name) + '</td><td>' + r.P + '</td><td>' + r.L + '</td><td>' + r.A + '</td><td>' + r.E + '</td><td class="num"><b>' + (r.rate === null ? '–' : r.rate + '%') + '</b></td></tr>'; }).join('') +
      '</tbody></table></div><div class="row between"><button class="btn" data-act="att-file">Download package</button><button class="btn pri" data-act="dlg-close">Close</button></div></div>');
  }

  // ---------- actions ----------
  const setMade = (g) => { D.made[key()] = { date: day(), groups: g }; deep(D.hist, key(), day()); D.hist[key()][day()] = g.map((x) => x.slice()); Object.keys(D.hist[key()]).sort().slice(0, -8).forEach((d) => delete D.hist[key()][d]); };
  function addPoint(id, n) {
    const t = deep(D.pts, D.ui.course, day()); t[id] = (t[id] || 0) + n; if (!t[id]) delete t[id];
  }
  async function project() {
    projecting = !projecting; draw();
    try { if (projecting) await document.documentElement.requestFullscreen(); else if (document.fullscreenElement) await document.exitFullscreen(); } catch (e) { /* the page still fills the window */ }
  }
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && projecting) { projecting = false; draw(); } });
  const ACT = {
    go(d) { view = d.v; find = ''; attDay = day(); sel = null; projecting = false; ACT['menu-close'](); draw(); window.scrollTo(0, 0); },
    menu() { $('#rail').classList.add('open'); $('#shade').classList.add('open'); $('#rail').tabIndex = -1; $('#rail').focus(); },
    'menu-close'() { $('#rail').classList.remove('open'); $('#shade').classList.remove('open'); },
    group(d) { D.ui.group = d.g; sel = null; save(); draw(); },
    undo() { $('#toast').classList.remove('show'); if (undoFn) undoFn(); undoFn = null; },
    'dlg-close': closeDlg, project,

    day(d) { const x = new Date(attDay + 'T12:00'); x.setDate(x.getDate() + +d.n); if (day(x) <= day()) { attDay = day(x); draw(); } },
    'day-today'() { attDay = day(); draw(); },
    mark(d) { change('', () => { const t = deep(D.att, D.ui.course, attDay); if (t[d.id] === d.m) delete t[d.id]; else t[d.id] = d.m; if (!Object.keys(t).length) delete D.att[D.ui.course][attDay]; }, false); },
    'att-rest'() { change('Marked present', () => { const t = deep(D.att, D.ui.course, attDay); inGroup().forEach((s) => { if (!t[s.id]) t[s.id] = 'P'; }); }); },
    'att-report': reportDlg, 'att-file': attFileDlg, 'ci-show'() { window.LecternCheckin.show(); },

    pick() {
      if (spinning) return;
      const h = here(); if (!h.length) return;
      const r = L.pick(h.map((s) => s.id), picked().ids.filter((id) => h.some((s) => s.id === id)));
      const done = () => { spinning = false; if (view !== 'pick') return; if (window.LecternTheme) window.LecternTheme.chime(784, 200); change(r.newRound ? 'Everyone has had a turn. New round.' : '', () => { D.picks[key()] = { ids: r.picked, last: r.id }; }, false); };
      if (matchMedia('(prefers-reduced-motion: reduce)').matches || h.length < 2) return done();
      spinning = key(); let i = 0;
      (function spin() {
        if (view !== 'pick' || spinning !== key()) { spinning = false; return; }
        const s = h[L.rand(h.length)], n = $('#pickName'), a = $('#pickAlt'); if (n) { n.textContent = s.name; a.textContent = s.alt; }
        if (window.LecternTheme) window.LecternTheme.chime(360 + i * 28, 40);
        if (++i < 12) setTimeout(spin, 40 + i * 9); else done();
      })();
    },
    'pick-away'() { const s = byId(picked().last); change(s.name + ' marked absent', () => { deep(D.att, D.ui.course, day())[s.id] = 'A'; D.picks[key()] = { ids: picked().ids.filter((x) => x !== s.id), last: null }; }); },
    'pick-reset'() { change('New round started', () => { delete D.picks[key()]; }); },

    val(d) { const m = D.ui.mode || 'size'; D.ui[m] = Math.max(2, Math.min(40, (D.ui[m] || 4) + +d.n)); save(); draw(); },
    make() {
      sel = null;
      const past = Object.keys(D.hist[key()] || {}).filter((x) => x !== day()).map((x) => D.hist[key()][x]), mode = D.ui.mode || 'size';
      const r = L.makeGroups(here().map((s) => s.id), mode, D.ui[mode] || 4, D.apart[D.ui.course], past);
      if (window.LecternTheme) window.LecternTheme.chime(659, 140);
      change(r.broken.length ? 'Some keep-apart pairs had to share a group' : D.made[key()] && D.made[key()].date === day() ? 'Groups shuffled' : '', () => setMade(r.groups));
    },
    sel(d) { sel = sel === d.id ? null : d.id; draw(); },
    move(d) { const id = sel; sel = null; change('Moved', () => { const g = D.made[key()].groups.map((x) => x.filter((y) => y !== id)); g[+d.i].push(id); setMade(g.filter((x) => x.length)); }); const b = L.brokenPairs(D.made[key()].groups, D.apart[D.ui.course]); if (b.length) toast('Moved, but a keep-apart pair is now together', undoFn); },
    'fix-groups'() {
      change('Groups updated', () => {
        const ids = here().map((s) => s.id), g = D.made[key()].groups.map((x) => x.filter((id) => ids.includes(id))).filter((x) => x.length), ap = D.apart[D.ui.course];
        ids.filter((id) => !g.flat().includes(id)).forEach((id) => { if (!g.length) g.push([]); g.slice().sort((a, b) => L.brokenPairs([a.concat(id)], ap).length - L.brokenPairs([b.concat(id)], ap).length || a.length - b.length)[0].push(id); });
        setMade(g);
      });
    },
    gpt(d) { const g = D.made[key()].groups[+d.i].filter((id) => byId(id) && L.isHere(marks()[id])); change('+1 point for group ' + (+d.i + 1), () => g.forEach((id) => addPoint(id, 1))); },
    async 'copy-groups'() {
      const t = D.made[key()].groups.map((g, i) => 'Group ' + (i + 1) + '\n' + g.map((id) => byId(id)).filter(Boolean).map((s) => '- ' + s.name).join('\n')).join('\n\n');
      try { await navigator.clipboard.writeText(t); toast('Groups copied'); } catch (e) { dialog('<div class="stack"><h2>Copy the groups</h2><textarea dir="auto" readonly>' + esc(t) + '</textarea><div class="row"><button class="btn pri" data-act="dlg-close">Close</button></div></div>'); $('#dlg textarea').select(); }
    },
    apart: apartDlg,
    'apart-del'(d) { change('', () => D.apart[D.ui.course].splice(+d.i, 1), false); apartDlg(); },

    pt(d) { const n = +d.n; if (n < 0 && L.pointsTotal(D.pts[D.ui.course], d.id) < 1) return; change('', () => addPoint(d.id, n), false); },
    sort(d) { D.ui.sort = d.s; save(); draw(); },

    student(d) { studentDlg(d.id); },
    'student-del'(d) { const s = byId(d.id); closeDlg(); change(s.name + ' removed', () => { const c = D.ui.course; D.students[c] = D.students[c].filter((x) => x.id !== s.id); [D.att, D.pts].forEach((o) => Object.values(o[c] || {}).forEach((t) => delete t[s.id])); D.apart[c] = (D.apart[c] || []).filter((p) => !p.includes(s.id)); Object.keys(D.picks).forEach((k) => { if (k.startsWith(c + '|')) { D.picks[k].ids = D.picks[k].ids.filter((x) => x !== s.id); if (D.picks[k].last === s.id) D.picks[k].last = null; } }); [D.made, D.hist].forEach((o) => Object.keys(o).forEach((k) => { if (k.startsWith(c + '|')) { const f = (g) => g.map((x) => x.filter((y) => y !== s.id)).filter((x) => x.length); if (o === D.made) o[k].groups = f(o[k].groups); else Object.keys(o[k]).forEach((x) => { o[k][x] = f(o[k][x]); }); } })); }); },
    'course-new'() { courseDlg(false); }, 'course-edit'() { courseDlg(true); },
    'course-del'() { ask('Remove this course?', 'This removes <b dir="auto">' + esc(course().name) + '</b>, its ' + plural(all().length, 'student') + ', attendance and points.', 'Remove course', 'course'); },
    import: importDlg,
    'import-file'() { pickFile('.xlsx,.xls,.csv', async (f) => {
      const def = $('#dlg select[name=group]').value;
      try {
        const X = await needXlsx(), wb = X.read(await f.arrayBuffer(), { type: 'array' });
        let rows = null; for (const n of wb.SheetNames) { rows = L.readRows(X.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false, defval: '' })); if (rows && rows.length) break; }
        previewImport(rows, def);
      } catch (e) { const x = $('#dlg .err'); if (x) x.textContent = 'This file could not be read. ' + e.message; }
    }); },

    backup() { D.backup = Date.now(); save(); download('Lectern backup ' + day() + '.json', JSON.stringify(Object.assign({}, D, { exams: exams(), activities: localStorage.getItem('lectern-activities-v1') })), 'application/json'); draw(); toast('Backup downloaded. Keep it private: it contains student names.'); },
    restore() { pickFile('.json', async (f) => { try { const d = L.checkData(JSON.parse(await f.text())), old = exams(), ex = typeof d.exams === 'string' && JSON.parse(d.exams).sheets ? d.exams : null; const acts = typeof d.activities === 'string' ? d.activities : null; delete d.exams; delete d.activities; withExams(old, () => change('Backup restored', () => { D = d; if (!server()) setExams(ex); if (acts) localStorage.setItem('lectern-activities-v1', acts); fixUi(); })); } catch (e) { toast(e instanceof SyntaxError ? 'This is not a Lectern class backup.' : e.message); } }); },
    async excel() {
      try {
        const X = await needXlsx(), c = D.ui.course, st = D.students[c], p = D.pts[c] || {}, wb = X.utils.book_new(), base = (s) => [s.id, s.name, s.alt, s.group];
        const sheet = (name, days, head, cell, sums) => { const ds = Object.keys(days).sort(), ws = X.utils.aoa_to_sheet([['Student ID', 'Name', 'Second name', 'Group'].concat(ds, head)].concat(st.map((s) => base(s).concat(ds.map((d) => cell(days[d][s.id])), sums(s))))); ws['!cols'] = [{ wch: 12 }, { wch: 28 }, { wch: 28 }, { wch: 10 }].concat(ds.map(() => ({ wch: 11 }))); X.utils.book_append_sheet(wb, ws, name); };
        sheet('Participation', p, ['Total'], (n) => n || 0, (s) => [L.pointsTotal(p, s.id)]);
        download(c + ' participation ' + day() + '.xlsx', X.write(wb, { type: 'array', bookType: 'xlsx' }), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      } catch (e) { toast(e.message); }
    },
    async 'stay-off'() { await window.LecternStay.off(); draw(); toast('Signed out on this device'); },
    async 'stay-list'() {
      let l; try { l = await window.LecternSync.ask('teacherStays', window.LecternStay.key()); } catch (e) { return toast(/^Unknown request/.test(e.message) ? 'This needs the new online script.' : e.message); }
      const box = $('#stays'); if (box) box.innerHTML = l.length ? '<ul class="stays">' + l.map((s) => '<li><b>' + esc(s.name) + '</b><span class="small muted">' + (s.here ? 'This device · ' : '') + 'last used ' + nice(day(new Date(s.at))) + '</span></li>').join('') + '</ul><button class="btn bad" data-act="stay-clear">Sign out on all devices</button>' : '<p class="small">No device stays signed in.</p>';
    },
    async 'stay-clear'() { try { await window.LecternSync.ask('teacherStayClear'); } catch (e) { return toast(e.message); } await window.LecternStay.off(); draw(); toast('Signed out on all devices'); },
    'demo-clear'() { ask('Clear the invented students?', 'You will start with an empty Lectern and add your own courses.', 'Clear', 'wipe'); },
    wipe() { ask('Clear all data?', 'This removes every course, student, quiz and record from this browser. Slides are kept. Download a backup first if you may need them.', 'Clear all data', 'wipe'); },
  };
  /** Undo also brings the quizzes back. */
  function withExams(old, fn) { fn(); const u = undoFn; if (u) undoFn = () => { if (!server()) setExams(old); u(); }; }
  let onFile;
  function pickFile(types, fn) { const i = $('#file'); i.accept = types; i.value = ''; onFile = fn; i.click(); }
  $('#file').addEventListener('change', (e) => { if (e.target.files[0]) onFile(e.target.files[0]); });

  // Never reuse a removed student's ID while records under it still exist
  const usedIds = () => { const c = D.ui.course, ids = new Set(all().map((s) => s.id)); [D.att[c], D.pts[c]].forEach((o) => Object.values(o || {}).forEach((t) => Object.keys(t).forEach((id) => ids.add(id)))); return [...ids]; };
  const FORM = {
    async checkin(f) {
      const x = { minutes: +f.minutes.value, late: +f.late.value, code: f.code.checked }, b = $('#dlg .pri'); D.set.checkin = x; save(); b.disabled = true;
      try { await window.LecternCheckin.start(Object.assign({ course: D.ui.course, group: group(), date: attDay, name: course().name + (group() === '*' ? '' : ' · ' + group()) }, x)); closeDlg(); draw(); } catch (e) { const p = $('#dlg .err'); if (p) p.textContent = e.message; b.disabled = false; }
    },
    'att-file'(f) {
      const g = f.group.value; D.attset[D.ui.course] = { total: f.total.value, limit: f.limit.value, excused: f.excused.checked, lates: +f.lates.value }; save();
      const o = attData(g, f.from.value, f.to.value); closeDlg();
      download(D.ui.course + (g === '*' ? '' : ' ' + g) + ' attendance ' + day() + '.xlsx', window.LecternAttendance.excel(o), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); toast('Attendance package downloaded');
    },
    student(f, d) {
      const name = L.clean(f.name.value); if (!name) return;
      closeDlg();
      change(d.id ? 'Saved' : name + ' added', () => { const v = { name, alt: L.clean(f.alt.value), group: f.group.value }; if (d.id) Object.assign(byId(d.id), v); else all().push(Object.assign({ id: L.nextId(D.ui.course, usedIds()) }, v)); });
    },
    course(f, d) {
      const err = $('#dlg .err'), name = L.clean(f.name.value), gs = f.groups.value.split(/[,،]/).map(L.clean).filter(Boolean), c = d.edit ? course() : null, id = c ? c.id : f.id.value.toUpperCase();
      if (!name || !gs.length || gs.includes('*') || gs.some((g, i) => gs.findIndex((x) => L.same(x, g)) !== i)) { err.textContent = 'Give the course a name and at least one group. Group names must be different.'; return; }
      if (!c && D.courses.some((x) => x.id === id)) { err.textContent = 'Another course already uses this code.'; return; }
      if (c) {
        // Same number of groups: a changed name is a rename. Otherwise a removed group must be empty.
        const renamed = {}; if (gs.length === c.groups.length) c.groups.forEach((g, i) => { if (!gs.includes(g) && !c.groups.includes(gs[i])) renamed[g] = gs[i]; });
        const lost = c.groups.find((g) => !gs.includes(g) && !renamed[g] && all().some((s) => s.group === g));
        if (lost) { err.textContent = 'Group ' + lost + ' still has students. Move them first.'; return; }
        closeDlg();
        change('Saved', () => { c.name = name; c.groups = gs; all().forEach((s) => { if (renamed[s.group]) s.group = renamed[s.group]; }); ['picks', 'made', 'hist'].forEach((o) => { const moved = {}; Object.keys(renamed).forEach((g) => { const k = c.id + '|' + g; if (D[o][k]) { moved[c.id + '|' + renamed[g]] = D[o][k]; delete D[o][k]; } }); Object.assign(D[o], moved); }); if (renamed[group()]) D.ui.group = renamed[group()]; fixUi(); });
      } else { closeDlg(); view = 'list'; change('Course created', () => { D.courses.push({ id, name, groups: gs }); D.students[id] = []; D.ui.course = id; D.ui.group = gs[0]; }); }
    },
    apart(f) {
      const a = f.a.value, b = f.b.value, ap = D.apart[D.ui.course] = D.apart[D.ui.course] || [];
      if (a === b) { $('#dlg .err').textContent = 'Choose two different students.'; return; }
      if (!ap.some((p) => p.includes(a) && p.includes(b))) change('', () => ap.push([a, b]), false);
      apartDlg();
    },
    paste(f) { previewImport(L.readNames(f.names.value), f.group.value); },
    'import-go'() { closeDlg(); const p = plan; change(plural(p.added, 'student') + ' added', () => { D.students[D.ui.course] = p.list; course().groups = course().groups.concat(p.extra); }); },
    ask(f, d) {
      closeDlg();
      if (d.do === 'wipe') { view = 'home'; withExams(exams(), () => change('Cleared', () => { D = L.checkData({ app: 'lectern-class', v: 1, courses: [], students: {} }); if (!server()) setExams(null); fixUi(); })); }
      if (d.do === 'course') { change('Course removed', () => { const c = D.ui.course; D.courses = D.courses.filter((x) => x.id !== c); ['students', 'att', 'pts', 'apart'].forEach((o) => delete D[o][c]); ['picks', 'made', 'hist'].forEach((o) => Object.keys(D[o]).forEach((k) => { if (k.startsWith(c + '|')) delete D[o][k]; })); fixUi(); }); }
    },
  };
  const CHG = {
    async checkin(v, e) { const c = window.LecternCheckin.get(); if (e.checked) { e.checked = false; if (c && c.open) return toast('Check-in is already on for ' + c.course + '. Switch it off there first.'); checkinDlg(); } else { e.disabled = true; await window.LecternCheckin.stop(); draw(); } },
    async share(v, e) {
      const on = e.checked, c = D.ui.course; e.disabled = true;
      try { const t = await window.LecternSync.token(); await window.LecternSync.now(t); if (on) { D.share[c] = true; await share(true); } else { delete D.share[c]; await window.LecternSync.ask('teacherShareAttendance', c, null); } save(); toast(on ? 'Students can now see their own attendance' : 'Attendance is hidden from students'); } catch (x) { if (on) delete D.share[c]; toast(x.message); }
      draw();
    },
    course(v) { D.ui.course = v; D.ui.group = course().groups[0]; sel = null; find = ''; save(); draw(); },
    day(v) { attDay = v && v <= day() ? v : day(); draw(); },
    mode(v) { D.ui.mode = v; save(); draw(); },
    async kurdish(v, e) {
      const on = e.checked;
      try {
        const t = await window.LecternSync.signIn(); if (!t) throw new Error('Sign in under Quizzes and exams first, then change this.');
        await window.LecternApi.call('teacherSetStudentSettings', t, { kurdish: on }); localStorage.setItem('lectern-ku', on ? '1' : '0'); toast(on ? 'Students can now choose Kurdish' : 'Students now see English only');
      } catch (x) { e.checked = !on; toast(/SESSION/.test(x.message) ? 'Sign in under Quizzes and exams first, then change this.' : x.message); }
    },
  };

  document.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && !b.disabled && ACT[b.dataset.act]) ACT[b.dataset.act](b.dataset); });
  document.addEventListener('submit', (e) => { e.preventDefault(); const f = e.target; FORM[f.dataset.form](f.elements, f.dataset); });
  document.addEventListener('change', (e) => { const k = e.target.dataset.chg; if (k) CHG[k](e.target.value, e.target); });
  document.addEventListener('input', (e) => { if (e.target.dataset.inp === 'find') { find = e.target.value; const p = e.target.selectionStart; draw(); const n = $('[data-k=find]'); n.focus(); n.setSelectionRange(p, p); } });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { ACT['menu-close'](); if (projecting && !document.fullscreenElement) project(); }
    if (view === 'pick' && !$('#dlg').open && (e.key === ' ' || e.key === 'PageDown') && (e.key !== ' ' || !e.target.closest('button,input,select,a'))) { e.preventDefault(); ACT.pick(); }
  });
  // A page left open overnight moves on to the new day by itself.
  document.addEventListener('visibilitychange', () => { if (!document.hidden && day() !== today) { if (attDay === today) attDay = day(); today = day(); draw(); } });

  const fromLink = () => { const v = location.hash.slice(1); if (VIEWS[v]) { history.replaceState(null, '', location.pathname + location.search); ACT.go({ v }); } };
  addEventListener('hashchange', fromLink);
  D = load(); lastCourse(); fixUi();
  if (window.LecternCheckin) window.LecternCheckin.init({
    students: (c) => D.students[c] || [],
    apply(c, d, m, all) {
      const put = () => { const t = deep(D.att, c, d); Object.keys(m).forEach((id) => { if (!t[id]) t[id] = m[id]; }); };
      if (all) return change('Marked absent', put);
      put(); save(); share();
    },
    changed() { if ((view === 'att' || view === 'home') && !$('#dlg').open) draw(); },
  });
  draw(); fromLink();
  if (location.protocol.startsWith('http') && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (navigator.storage && navigator.storage.persist && !D.demo) navigator.storage.persist().catch(() => {});
})();
