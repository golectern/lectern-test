/* Lectern: assignments, announcements and private messages (teacher's page). */
(function () {
  'use strict';
  const L = window.Logic, CLASS = 'lectern-class-v1', $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's'), ask = (fn, ...a) => window.LecternSync.ask(fn, ...a).catch((e) => { throw /^Unknown request/.test(e.message) && /Exit|Word|Care|Comments|Plan|Inbox|Chat|Push/.test(fn) ? new Error('This part needs the new online script. Paste the new “Class” and “Push” files into Apps Script first.') : e; });
  const when = (t) => (t ? new Date(t).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
  const local = (t) => { if (!t) return ''; const d = new Date(t - new Date(t).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };
  const tight = (g) => L.clean(g).toUpperCase().replace(/\s+/g, ''), nl = (s) => esc(s).replace(/\n/g, '<br>');
  const WP = !!window.LecternWordsPage, B = window.LecternBank; if (!WP && location.hash === '#words') { location.replace('words.html#words'); return; }      // the word lists moved to Activities
  const TABS = WP ? { bank: 'Word bank', words: 'My word lists', who: 'Students' } : { tasks: 'Assignments', news: 'Announcements', private: 'Messages', exit: 'Exit tickets', care: 'Who needs help' };
  const VAN = { '': 'Stays until you delete it', read: 'Disappears once it has been read', day: 'Disappears one day after it is read' };
  const REP = { '': 'No replies', private: 'Private replies, only you see them', class: 'Class comments, everyone sees them', both: 'The student chooses: private or class' };
  const seenKey = 'lectern-talk-seen', seen = () => { try { return JSON.parse(localStorage.getItem(seenKey)) || {}; } catch (e) { return {}; } }, fresh = (n) => (n.said || []).filter((x) => x > (seen()[n.id] || 0)).length;
  const chatId = (c, sid) => 'dm:' + c.toUpperCase() + ':' + sid.toUpperCase(), looked = (id, times) => { const s = seen(); s[id] = Math.max(s[id] || 0, 0, ...times); try { localStorage.setItem(seenKey, JSON.stringify(s)); } catch (e) { /* storage blocked */ } };
  let box = null, wrote = [];             // messages that students write: this course's conversations, and who wrote when in all courses
  const newHere = () => { const s = seen(); return wrote.filter((x) => x.course === cid.toUpperCase() && x.at > (s[chatId(x.course, x.sid)] || 0)).length; };
  // the open conversation: its student, its messages (null while they load), and what is being typed in each one
  let mview = 'chats', talkTo = '', said = null, chatErr = '', chatBusy = false; const drafts = {}, TP = window.LecternTeacherPush;
  const badge = () => { try { const s = seen(), n = wrote.filter((x) => x.at > (s[chatId(x.course, x.sid)] || 0)).length; if (navigator.setAppBadge) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {}); } catch (e) { /* no badges here */ } };
  let CHIPS = ['Correct, and clearly explained.', 'Right idea. Add an example to support it.', 'Give a reason: say why.', 'Check your verb tense.', 'Answer the question more directly.'];

  const EXIT_Q = ['What did you learn today?', 'What is still unclear?'], exitKey = 'lectern-exit-q', lastQ = () => { try { const q = JSON.parse(localStorage.getItem(exitKey)); return Array.isArray(q) && q[0] ? q : EXIT_Q; } catch (e) { return EXIT_Q; } };
  const ENDS = [['15', 'In 15 minutes'], ['30', 'In 30 minutes'], ['60', 'In one hour'], ['day', 'At the end of today'], ['next', 'At the end of tomorrow']];

  const CHIP_KEY = 'lectern-comments', RUB = { Writing: [['Content', 5], ['Organisation', 5], ['Vocabulary', 5], ['Grammar', 5]], Speaking: [['Fluency', 5], ['Pronunciation', 5], ['Vocabulary', 5], ['Grammar', 5]] };
  let chipsLoaded = false, chipEdit = false, V = null, wkey = '';
  const FN = { tasks: 'teacherTasks', exit: 'teacherExits', words: 'teacherWordSets', who: 'teacherDailyWords', care: 'teacherCare' };
  const NEED = { absent: 3, missing: 2, mark: 50 }, needKey = 'lectern-need', need = () => { try { return Object.assign({}, NEED, JSON.parse(localStorage.getItem(needKey))); } catch (e) { return NEED; } };
  let X = null, xview = 'q', names = true, xkey = '', xtimer = 0, start = location.hash === '#exit-new'; if (start) history.replaceState(null, '', '#exit');
  /** From a notification: #chat=COURSE/STUDENT, #sent=COURSE or #news=COURSE. */
  const LINK = /^#?(chat|sent|news)=([^/]*)(?:\/(.+))?$/, part = (x) => { try { return decodeURIComponent(x || ''); } catch (e) { return ''; } }, from = LINK.exec(location.hash); if (from) history.replaceState(null, '', from[1] === 'news' ? '#news' : '#private');
  let D, tab = TABS[location.hash.slice(1)] ? location.hash.slice(1) : WP ? 'bank' : 'tasks', cid = '', list = null, W = null, at = -1, err = '', filter = 'all';
  const load = () => { try { const r = localStorage.getItem(CLASS); D = r ? L.checkData(JSON.parse(r)) : window.sampleData(); } catch (e) { D = window.sampleData(); } };
  load(); addEventListener('storage', (e) => { if (e.key === CLASS) load(); });
  { let k = ''; try { k = localStorage.getItem('lectern-course'); } catch (e) { /* storage blocked */ } cid = D.courses.some((c) => c.id === k) ? k : D.ui.course && D.courses.some((c) => c.id === D.ui.course) ? D.ui.course : D.courses[0] ? D.courses[0].id : ''; }
  function follow(m) {
    const c = D.courses.find((x) => x.id.toUpperCase() === part(m[2]).toUpperCase()); if (c) { cid = c.id; try { localStorage.setItem('lectern-course', cid); } catch (e) { /* storage blocked */ } }
    tab = m[1] === 'news' ? 'news' : 'private'; mview = m[1] === 'sent' ? 'sent' : 'chats'; talkTo = m[1] === 'chat' && c ? part(m[3]) : ''; said = null; chatErr = '';
  }
  if (from) follow(from);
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
  function excel(rows, widths, sheet, name) {
    const s = document.createElement('script'); s.src = 'vendor/xlsx.full.min.js'; s.onerror = () => toast('Excel could not be loaded. Please try again.');
    s.onload = () => { const E = window.XLSX, ws = E.utils.aoa_to_sheet(rows), wb = E.utils.book_new(); ws['!cols'] = widths.map((wch) => ({ wch })); E.utils.book_append_sheet(wb, ws, sheet); save(name.replace(/[\\/:*?"<>|]/g, ' ') + '.xlsx', E.write(wb, { type: 'array', bookType: 'xlsx' })); }; document.head.append(s);
  }
  const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

  // ---------- frame ----------
  function draw() {
    const c = course();
    $('#top').innerHTML = '<button class="btn icon menu" data-act="menu" aria-label="Open menu"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>' + (WP ? '<a class="btn" href="activities.html">‹ Activities</a><h1>Daily words</h1>' : '<h1>Work and messages</h1>') + (c ? '<div class="where"><select data-chg="course" aria-label="Course">' + D.courses.map((x) => '<option value="' + esc(x.id) + '"' + (x.id === cid ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('') + '</select></div>' : '');
    if (!c) { $('#main').innerHTML = empty('Add your first course to begin.', '<a class="btn pri" href="index.html#list">Open class list</a>'); return; }
    if (W) { $('#main').innerHTML = workPage(); return; }
    if (X) { $('#main').innerHTML = exitPage(); return; }
    if (V) { $('#main').innerHTML = wordPage(); return; }
    $('#main').innerHTML = '<div class="stack"><div class="row between"><div class="seg" role="group" aria-label="Show">' + Object.keys(TABS).map((k) => '<button data-act="tab" data-k="' + k + '" class="' + (k === tab ? 'on' : '') + '" aria-pressed="' + (k === tab) + '">' + TABS[k] + (k === 'private' && newHere() ? '<span class="n" aria-label="' + newHere() + ' new">' + newHere() + '</span>' : '') + '</button>').join('') + '</div>' +
      (/^(care|bank|who)$/.test(tab) ? '' : '<button class="btn pri" data-act="new">' + { tasks: 'New assignment', news: 'New announcement', private: box && mview === 'chats' ? 'New chat' : 'New message', exit: 'New exit ticket', words: 'New word list' }[tab] + '</button>') + '</div>' +
      (window.LecternApi.online ? '' : '<p class="note"><span><b>Practice mode.</b> Students can see these on their own phones after Lectern is online.</span></p>') +
      (err ? empty(esc(err), '<button class="btn" data-act="again">Try again</button>') : !list ? '<div class="card empty"><p>Loading…</p></div>' : PAGE[tab]()) + '</div>';
    if (tab === 'private' && box && mview === 'chats') { if (talkTo) logDown(); boxSize(); } document.body.classList.toggle('chatting', tab === 'private' && !!talkTo && !!box); badge();
    { const on = $('main .seg .on'); if (on && on.offsetLeft + on.offsetWidth > on.parentNode.clientWidth) on.parentNode.scrollLeft = on.offsetLeft - 20; }
  }
  // ---------- the academic word bank ----------
  let find = '', showing = 0, around = [], plain = false, group = 'common', level = 'B1'; const opened = {}, SAY = window.LecternSay, DICT = window.LecternDict;
  const more = (w) => (w.c ? '<p class="small"><b>' + (w.k === 'idiom' ? 'When to use it' : 'Often used with') + '</b> ' + esc(w.c) + '</p>' : '') + (w.f ? '<p class="small"><b>Word family</b> ' + esc(w.f) + '</p>' : '');
  const ipa = (w) => (w.p ? '/' + esc(w.p) + '/ ' : '') + B.KIND[w.k];
  const bankRow = (w) => '<li class="bw"><div><div class="wh"><h3>' + esc(w.w) + ' <small class="muted">' + ipa(w) + '</small></h3>' + SAY.btn(w.w, w.i) + '</div><p>' + esc(w.m) + '</p>' + DICT.links(w.w) + '<p class="muted">' + esc(w.x) + '</p>' + more(w) + '</div><div class="row"><button class="btn" data-act="show" data-i="' + w.i + '">Show on screen</button></div></li>';
  const LEVEL = () => B.sets.filter((s) => s.group === group && (group !== 'common' || s.level === level));
  const ABOUT = { common: 'The most useful words of everyday English, by level.', acad: 'Words for reading, writing and speaking at university.', idioms: 'Common idioms with their meaning, an example and when to use them. Each one was checked in dictionaries.' };
  function bankList() {
    const f = L.clean(find).toLowerCase(), hit = f ? B.words.filter((w) => (w.w + ' ' + w.f + ' ' + w.m).toLowerCase().includes(f)).sort((a, b) => (b.w.toLowerCase() === f) - (a.w.toLowerCase() === f) || b.w.toLowerCase().startsWith(f) - a.w.toLowerCase().startsWith(f)) : null;
    if (hit) return hit.length ? '<div class="card"><p class="muted small">' + plural(hit.length, 'word') + (hit.length > 60 ? ', the first 60 are here' : '') + '</p><ul class="bws">' + hit.slice(0, 60).map(bankRow).join('') + '</ul></div>' : empty('Not in the word bank. Press “Look up” to open it in the dictionary.');
    const n = (g) => B.sets.reduce((a, s) => a + (s.group === g ? s.words.length : 0), 0), l = LEVEL();
    return '<div class="seg" role="group" aria-label="Kind of words">' + B.GROUPS.map((g) => '<button data-act="bgroup" data-k="' + g[0] + '" class="' + (g[0] === group ? 'on' : '') + '" aria-pressed="' + (g[0] === group) + '">' + g[1].replace(' words', '<span class="lg"> words</span>') + ' <span class="cnt">' + n(g[0]) + '</span></button>').join('') + '</div>' +
      (group === 'common' ? '<div class="row lvls" role="group" aria-label="Level">' + Object.keys(B.LEVELS).map((x) => '<button class="btn" data-act="blevel" data-k="' + x + '" aria-pressed="' + (x === level) + '"><b>' + x + '</b> <span>' + B.LEVELS[x] + '</span></button>').join('') + '</div>' : '') + '<p class="muted small">' + ABOUT[group] + '</p><div class="bsets">' +
      l.map((s) => '<details class="card bset" data-set="' + s.id + '"' + (opened[s.id] ? ' open' : '') + '><summary><b>' + esc(s.name) + '</b>' + (group === 'acad' ? '<span class="chip">' + s.level + '</span>' : '') + '<span class="muted small">' + (group === 'idioms' ? plural(s.words.length, 'idiom') : plural(s.words.length, 'word')) + '</span></summary>' + (opened[s.id] ? bankSet(s) : '') + '</details>').join('') + '</div>';
  }
  const bankSet = (s) => '<div class="row"><button class="btn" data-act="from-bank" data-k="' + s.id + '">Give these words to a class</button></div><ul class="bws">' + s.words.map(bankRow).join('') + '</ul>';
  const bankDraw = (q) => { $('#bankList').innerHTML = bankList(); const b = q && $('#bankList ' + q); if (b) b.focus({ preventScroll: true }); };
  /** One word, large, for the class. */
  function bigWord() {
    const w = B.get(showing), day = w === B.today(); dialog('<div class="bigword"><p class="muted">' + (day ? 'Word of the day' : esc(B.set(w.t).name)) + '</p><div class="wh"><h2>' + esc(w.w) + '</h2>' + SAY.btn(w.w, w.i) + '</div><p class="muted">' + ipa(w) + '</p>' + (plain ? '<p class="mean">' + esc(w.m) + '</p><p>' + esc(w.x) + '</p>' + more(w) + DICT.links(w.w) : '<button class="btn pri" data-act="mean">Show the meaning</button>') +
      '<div class="row"><button class="btn" data-act="step" data-n="-1">‹ Previous</button><button class="btn" data-act="step" data-n="1">Next ›</button><button class="btn" data-act="close">Close</button></div></div>'); }
  const PAGE = {
    bank: () => { const w = B.today(); return '<section class="hero"><div><div class="wh"><h2>' + esc(w.w) + '</h2>' + SAY.btn(w.w, w.i) + '</div><p>Word of the day: ' + esc(w.m) + '.</p></div><div class="row"><button class="btn" data-act="show" data-i="' + w.i + '">Show on screen</button></div></section><p class="muted">Students find these words on their phones under Daily words. They choose what to learn and how many new words they want each day (1, 2, 3 or 5), and turn on their own reminders. Every word opens in Cambridge, Oxford or Merriam-Webster.</p><section class="card stack"><h2>Dictionary</h2>' + DICT.box({ attr: 'data-inp="find"', value: find }) + '</section><div class="stack" id="bankList">' + bankList() + '</div>' + (SAY.any ? '<p class="small"><a href="audio/credits.html" target="_blank" rel="noopener">About the voices</a></p>' : ''); },
    who: () => { const did = list.filter((r) => r.last).sort((a, b) => b.days - a.days || b.known - a.known), none = list.filter((r) => !r.last); return !list.length ? empty('There are no students in this course yet.') : '<div class="card stack">' + meter(did.length, list.length, 'have practised') + '<ul class="xa">' + did.map((r) => '<li class="carer"><div><b dir="auto">' + esc(r.name) + '</b><small class="muted" dir="auto">' + plural(r.days, 'day') + ' in the last week · last ' + when(r.last) + (r.goal ? ' · goal ' + r.goal + ' a day' : '') + '</small></div>' + pill('P', r.known + ' of ' + r.started + ' known well') + '</li>').join('') + none.map((r) => '<li class="carer"><b dir="auto">' + esc(r.name) + '</b>' + pill('', 'Not yet') + '</li>').join('') + '</ul><p class="small muted">“Known well” means three good answers on different days.</p></div>'; },
    tasks: () => (!list.length ? empty('No assignments in this course yet. Students can send text, a link or files, and you mark them here.') : '<div class="cards">' + list.map((t) => '<article class="card wk"><header><h2 dir="auto">' + esc(t.title) + '</h2>' + (!t.open ? pill('', 'Hidden') : t.show ? pill('E', 'Planned') : '') + (t.toMark ? pill('L', t.toMark + ' to mark') : '') + '</header>' +
      '<p class="muted small">' + (t.show ? '<b>Students see it ' + when(t.show) + '</b> · ' : '') + esc(gname(t.group)) + (t.due ? ' · ' + (t.due < Date.now() ? 'Was due ' : 'Due ') + when(t.due) : ' · No end date') + (t.outOf ? ' · Out of ' + t.outOf : '') + '</p>' +
      '<div class="meter" role="img" aria-label="' + t.sent + ' of ' + t.total + ' sent"><i style="width:' + (t.total ? t.sent / t.total * 100 : 0) + '%"></i></div><p class="small"><b>' + t.sent + '</b> of ' + t.total + ' sent</p>' +
      '<div class="row"><button class="btn pri" data-act="work" data-id="' + t.id + '">Open work</button><button class="btn" data-act="edit" data-id="' + t.id + '">Edit</button><button class="btn quiet bad" data-act="del-task" data-id="' + t.id + '">Delete</button></div></article>').join('') + '</div>'),
    news: () => notes(list.filter((n) => !n.one), 'No announcements yet. They appear at the top of students\u2019 pages.'),
    private: () => (box ? inboxPage() : '') + (box && mview === 'chats' ? '' : notes(list.filter((n) => n.one), 'No messages yet. Write to one or more students here. You can also plan a message, or let it disappear after it is read.')),
    words: () => (!list.length ? empty('No word lists yet. Paste the words of the week with their meanings. Students practise them for a few minutes a day, and difficult words come back sooner.') : '<div class="cards">' + list.map((x) => '<article class="card wk"><header><h2 dir="auto">' + esc(x.title) + '</h2>' + (x.open ? '' : pill('', 'Hidden')) + '</header><p class="muted small">' + esc(gname(x.group)) + ' · ' + plural(x.words.length, 'word') + ' · ' + when(x.at) + '</p><p class="body" dir="auto">' + esc(x.words.slice(0, 8).map((w) => w.w).join(', ')) + (x.words.length > 8 ? '…' : '') + '</p>' + meter(x.sent, x.total, 'practised') +
      '<div class="row"><button class="btn pri" data-act="words" data-id="' + esc(x.id) + '">See progress</button><button class="btn" data-act="edit-words" data-id="' + esc(x.id) + '">Edit</button><button class="btn quiet bad" data-act="del-words" data-id="' + esc(x.id) + '">Delete</button></div></article>').join('') + '</div>'),
    care: () => carePage(),
    exit: () => (!list.length ? empty('No exit tickets yet. At the end of a class, students answer one or two short questions on their phones.') : '<div class="cards">' + list.map((x) => '<article class="card wk"><header><h2>' + when(x.at) + '</h2>' + (x.open ? pill('P', 'Open') : '') + '</header><p class="muted small">' + esc(gname(x.group)) + (x.open ? ' · Closes ' + when(x.until) : '') + '</p><p class="body" dir="auto">' + esc(x.q1) + (x.q2 ? '<br>' + esc(x.q2) : '') + '</p>' + meter(x.sent, x.total) +
      '<div class="row"><button class="btn pri" data-act="exit" data-id="' + esc(x.id) + '">Open answers</button><button class="btn quiet bad" data-act="del-exit" data-id="' + esc(x.id) + '">Delete</button></div></article>').join('') + '</div>'),
  };
  // ---------- Messages: the conversations on one side, the open one on the other, as in a messaging app ----------
  const I = { back: '<path d="M15 5l-7 7 7 7"/>', send: '<path d="M12 19V5M6 11l6-6 6 6"/>', bin: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>', chat: '<path d="M4 6h16v11H9l-5 4z"/>' }, svg = (k) => '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + I[k] + '</svg>';
  const eq = (a, b) => String(a).toUpperCase() === String(b).toUpperCase(), midnight = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d; }, ago = (t) => Math.round((midnight(Date.now()) - midnight(t)) / 864e5);
  const hour = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), dayName = (t) => (ago(t) === 0 ? 'Today' : ago(t) === 1 ? 'Yesterday' : new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })), lately = (t) => (ago(t) === 0 ? hour(t) : ago(t) === 1 ? 'Yesterday' : new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }));
  const face = (name) => '<span class="face" aria-hidden="true">' + esc(L.clean(name).split(' ').filter(Boolean).slice(0, 2).map((w) => [...w][0]).join('').toUpperCase() || '?') + '</span>';
  const unseen = (c) => c.said.filter((x) => x > (seen()[chatId(cid, c.sid)] || 0)).length;
  const person = (sid) => { const c = box && box.chats.find((x) => eq(x.sid, sid)), s = students().find((x) => eq(x.id, sid)); return c ? { sid: c.sid, name: c.name, group: c.group, left: c.left } : { sid, name: s ? s.name : sid, group: s ? s.group : '', left: false }; };
  const chatList = () => (box.chats.length ? '<ul class="chats">' + box.chats.map((c) => { const n = unseen(c); return '<li><button data-act="chat" data-sid="' + esc(c.sid) + '"' + (eq(c.sid, talkTo) ? ' class="on" aria-current="true"' : '') + '>' + face(c.name) + '<span class="tx"><b dir="auto">' + esc(c.name) + '</b><small class="muted last" dir="auto">' + (c.by === 'teacher' ? 'You: ' : '') + esc(c.text) + '</small></span><span class="mside"><small class="muted">' + lately(c.at) + '</small>' + (n ? '<span class="num" aria-label="' + n + ' new">' + n + '</span>' : '') + '</span></button></li>'; }).join('') + '</ul>' : '<p class="muted mx-none">No messages yet.</p>');
  function chatLog() {
    if (!said) return '<p class="muted mx-none">Loading…</p>'; let d = '', who = '';
    return said.map((m) => { const k = dayName(m.at), head = k === d ? '' : '<div class="msg-day">' + k + '</div>', more = !head && who === m.by; d = k; who = m.by;
      return head + '<div class="tk ' + m.by + (more ? ' more' : '') + (m.wait ? ' wait' : '') + '"><span class="vh">' + (m.by === 'teacher' ? 'You' : 'Student') + '</span><p dir="auto">' + esc(m.text) + '</p><small>' + hour(m.at) + '</small>' + (m.wait ? '' : '<button class="tk-x" data-act="del-line" data-id="' + esc(m.cid) + '" aria-label="Delete this message" title="Delete this message">' + svg('bin') + '</button>') + '</div>'; }).join('');
  }
  function chatPane() {
    if (!talkTo) return '<div class="mx-idle">' + svg('chat') + '<p class="muted">Choose a chat</p></div>';
    const p = person(talkTo);
    return '<header><button class="msg-back" data-act="chat-close" aria-label="Back to all chats">' + svg('back') + '</button>' + face(p.name) + '<div><h2 dir="auto">' + esc(p.name) + '</h2>' + (p.left || p.group ? '<small class="muted">' + (p.left ? 'No longer in this course' : 'Group ' + esc(p.group)) + '</small>' : '') + '</div><button class="msg-back" data-act="del-chat" data-id="' + esc(p.sid) + '" aria-label="Delete conversation" title="Delete conversation">' + svg('bin') + '</button></header>' +
      '<div class="mx-log" id="mxLog" aria-live="polite" tabindex="-1">' + chatLog() + '</div>' + (p.left ? '' : '<form data-form="chat"><p class="err" id="mxErr" role="alert">' + esc(chatErr) + '</p><div class="nt-send"><textarea name="text" data-inp="chat" dir="auto" rows="1" maxlength="1500" placeholder="Write a message" aria-label="Write a message">' + esc(drafts[chatId(cid, talkTo)] || '') + '</textarea><button class="btn pri msg-go" aria-label="Send">' + svg('send') + '</button></div></form>');
  }
  function inboxPage() {
    const news = list.filter((n) => n.one).reduce((a, n) => a + fresh(n), 0), st = TP && window.LecternApi.online ? TP.state() : 'none', iphone = /iPhone|iPad/.test(navigator.userAgent);
    return '<div class="mx-set"><div class="seg" role="group" aria-label="Kind of messages">' + [['chats', 'Chats', newHere()], ['sent', 'Sent messages', news]].map(([k, t, n]) => '<button data-act="mview" data-k="' + k + '" class="' + (mview === k ? 'on' : '') + '" aria-pressed="' + (mview === k) + '">' + t + (n ? '<span class="n" aria-label="' + n + ' new">' + n + '</span>' : '') + '</button>').join('') + '</div><div class="inbox"><label class="sw"><input type="checkbox" data-chg="inbox"' + (box.on ? ' checked' : '') + '><span>Students can write to me</span></label>' +
      (window.LecternApi.online ? '<label class="sw"><input type="checkbox" data-chg="tell"' + (st === 'on' ? ' checked' : '') + (/none|blocked/.test(st) ? ' disabled' : '') + '><span>Notify me on this device' + (st === 'blocked' ? '<small>Blocked. Allow notifications for this page in the browser first.</small>' : st === 'none' ? '<small>' + (iphone ? 'Add Lectern to your Home Screen first, then open it from there.' : 'This browser cannot show notifications.') + '</small>' : '') + '</span></label>' : '') + '</div></div>' +
      (mview === 'chats' ? '<section class="mx' + (talkTo ? ' open' : '') + '" aria-label="Chats"><div class="mx-list" id="mxList">' + chatList() + '</div><div class="mx-pane">' + chatPane() + '</div></section>' : '');
  }
  const logDown = () => { const l = $('#mxLog'); if (l) l.scrollTop = l.scrollHeight; };
  const boxSize = () => { const t = $('.mx textarea'); if (!t) return; t.style.height = 'auto'; t.style.height = Math.min(140, t.scrollHeight + 2) + 'px'; $('.mx .msg-go').disabled = chatBusy || !t.value.trim(); };
  /** Only the messages and the list are drawn again, never the box where you write. */
  function chatDraw(down) {
    const l = $('#mxLog'); if (!l || tab !== 'private') return; const low = down || l.scrollHeight - l.scrollTop - l.clientHeight < 80; l.innerHTML = chatLog(); if (low) logDown();
    const a = document.activeElement, sid = $('#mxList').contains(a) && a.dataset.sid; $('#mxList').innerHTML = chatList(); if (sid) { const b = $$('#mxList [data-sid]').find((x) => x.dataset.sid === sid); if (b) b.focus({ preventScroll: true }); }
    const n = newHere(); $$('.seg [data-k=private], .seg [data-k=chats]').forEach((b) => { const o = $('.n', b); if (o) o.remove(); if (n) b.insertAdjacentHTML('beforeend', '<span class="n" aria-label="' + n + ' new">' + n + '</span>'); }); badge(); boxSize();
  }
  /** The messages of the open conversation. What is on the screen counts as seen. */
  function chatGot(l) {
    const waits = (said || []).filter((m) => m.wait); said = l.concat(waits); const c = cid, mine = l.filter((m) => m.by === 'student').map((m) => m.at), z = l[l.length - 1]; looked(chatId(c, talkTo), mine);
    let x = box.chats.find((y) => eq(y.sid, talkTo)); if (z) { if (!x) { x = Object.assign({ said: [] }, person(talkTo)); box.chats.push(x); } Object.assign(x, { count: l.length, at: z.at, by: z.by, text: z.text.slice(0, 200), said: mine }); box.chats.sort((a, b) => b.at - a.at); } else box.chats = box.chats.filter((y) => y !== x);
  }
  let chatAsk = 0;
  async function chatLoad(down) {
    const c = cid, s = talkTo, n = ++chatAsk, l = await ask('teacherChat', c, s); if (n !== chatAsk || c !== cid || s !== talkTo || !box) return;
    const same = !down && said && said.length === l.length && l.every((m, i) => m.cid === said[i].cid); chatGot(l); if (!same) chatDraw(down);
  }
  const narrow = () => matchMedia('(max-width: 820px)').matches;
  const notes = (l, none) => (!l.length ? empty(none) : '<div class="cards">' + l.map((n) => {
    const over = n.until && n.until < Date.now(), gone = n.one && n.readAt && (n.vanish === 'read' || (n.vanish === 'day' && Date.now() > n.readAt + 864e5));
    return '<article class="card wk"><header>' + (n.one ? '<h2 dir="auto">' + esc(n.name) + '</h2>' : '<h2 dir="auto">' + esc(n.title || 'Announcement') + '</h2>') + (n.show ? pill('E', 'Planned') : n.one ? (gone ? pill('E', 'Read and gone') : n.read ? pill('P', 'Read') : pill('L', 'Not opened')) : over ? pill('', 'Ended') : '') + (fresh(n) ? pill('L', fresh(n) + ' new') : '') + '</header>' +
      (n.one && n.title ? '<p dir="auto"><b>' + esc(n.title) + '</b></p>' : '') + '<p class="body" dir="auto">' + nl(n.text) + '</p>' + (n.link ? '<p><a href="' + esc(n.link) + '" target="_blank" rel="noopener noreferrer">' + esc(n.link.replace(/^https?:\/\//, '').slice(0, 60)) + '</a></p>' : '') +
      '<p class="muted small">' + (n.show ? '<b>Students see it ' + when(n.at) + '</b>' : when(n.at)) + (n.one ? '' : ' · ' + (n.course === '*' ? 'All courses' : esc(gname(n.group)))) + (n.vanish ? ' · ' + VAN[n.vanish] : '') + (n.until ? ' · Until ' + when(n.until) : '') + (n.one && n.readAt ? ' · Opened ' + when(n.readAt) : '') + '</p>' +
      '<div class="row">' + (n.one || n.show ? '' : '<button class="btn" data-act="reads" data-id="' + n.id + '">Read by ' + n.read + ' of ' + n.total + '</button>') + (!n.show && (n.replies || n.talk) ? '<button class="btn' + (fresh(n) ? ' pri' : '') + '" data-act="talk" data-id="' + n.id + '">' + (n.one ? 'Replies' : 'Comments') + ' (' + (n.talk || 0) + ')</button>' : '') + '<button class="btn" data-act="edit-note" data-id="' + n.id + '">Edit</button><button class="btn quiet bad" data-act="del-note" data-id="' + n.id + '">Delete</button></div></article>';
  }).join('') + '</div>');

  // ---------- who needs help ----------
  function carePage() {
    const n = need(), days = Object.values((D.att || {})[cid] || {}), num = (k, t, u) => '<label>' + t + '<input type="number" data-chg="need" data-k="' + k + '" min="1" max="' + (k === 'mark' ? 100 : 30) + '" value="' + n[k] + '">' + u + '</label>';
    const l = list.map((s) => {
      const gone = days.filter((d) => { const k = Object.keys(d).find((i) => i.toUpperCase() === s.sid.toUpperCase()); return k && d[k] === 'A'; }).length, avg = s.marks.length ? Math.round(s.marks.reduce((a, m) => a + m.v / m.max * 100, 0) / s.marks.length) : null, why = [];
      if (gone >= n.absent) why.push(['A', 'Absent ' + plural(gone, 'time'), '']);
      if (s.missing.length >= n.missing) why.push(['L', plural(s.missing.length, 'missing assignment'), s.missing.join(' · ')]);
      if (avg !== null && avg < n.mark) why.push(['L', 'Quiz average ' + avg + '%', s.marks.map((m) => m.t + ': ' + m.v + ' / ' + m.max).join(' · ')]);
      return { s, why, gone };
    }).filter((x) => x.why.length).sort((a, b) => b.why.length - a.why.length || b.gone - a.gone || a.s.name.localeCompare(b.s.name));
    return '<div class="card stack"><div class="needs">' + num('absent', 'Absent', 'times or more') + num('missing', 'Missing', 'assignments or more') + num('mark', 'Quiz average under', '%') + '</div><p class="muted small">Absences are counted from the attendance on this device. Only approved quiz marks count. Students do not see this list.</p>' +
      (l.length ? '<h2>' + plural(l.length, 'student') + '</h2><ul class="xa">' + l.map(({ s, why }) => '<li class="carer"><div><b dir="auto">' + esc(s.name) + '</b> <small class="muted">' + esc(s.sid) + ' · ' + esc(s.group) + '</small><div class="row">' + why.map(([c, t]) => pill(c, t)).join('') + '</div>' + why.filter((w) => w[2]).map((w) => '<p class="muted small" dir="auto">' + esc(w[2]) + '</p>').join('') + '</div><button class="btn" data-act="write" data-sid="' + esc(s.sid) + '">Write to this student</button></li>').join('') + '</ul>' : '<p>Nobody is on this list now.</p>') + '</div>';
  }
  // ---------- word lists ----------
  /** One word on each line. Accepts a paste from Excel, or signs between the parts: | = - */
  function readWords(text) {
    const words = [], bad = [];
    String(text).split(/\r?\n/).map((x) => x.trim()).filter(Boolean).forEach((x) => { const p = (/\t/.test(x) ? x.split(/\t+/) : /\|/.test(x) ? x.split('|') : / = /.test(x) ? x.split(' = ') : x.split(/ [-–—] | ?: /)).map((y) => y.trim()); if (p[0] && p[1]) words.push({ w: p[0], m: p[1], x: p.slice(2).join(' - ') }); else bad.push(x); });
    return { words, bad };
  }
  const wordNote = () => { const e = $('#wNote'); if (!e) return; const r = readWords($('#dlg [name=words]').value); e.textContent = plural(r.words.length, 'word') + ' ready' + (r.bad.length ? '. Without a meaning: ' + r.bad.slice(0, 3).join(', ') + (r.bad.length > 3 ? '…' : '') : ''); };
  function wordDlg(x, from) {
    wkey = Math.random().toString(36).slice(2) + Date.now().toString(36); const t = x ? x.words.map((w) => [w.w, w.m].concat(w.x ? [w.x] : []).join(' | ')).join('\n') : from ? from.words.map((w) => [w.w, w.m, w.x].join(' | ')).join('\n') : '';
    dialog('<form data-form="words" data-id="' + esc(x ? x.id : '') + '"><h2>' + (x ? 'Edit word list' : 'New word list') + '</h2><p class="muted small" dir="auto">' + esc(course().name) + '</p><label class="f">Title<input type="text" name="title" dir="auto" maxlength="120" required value="' + esc(x ? x.title : from ? from.name : '') + '" placeholder="Unit 3: Travel"></label><label class="f">Words, one on each line<textarea name="words" data-inp="words" dir="auto" rows="9" required placeholder="journey | a trip from one place to another | The journey takes two hours.">' + esc(t) + '</textarea></label><p class="small muted">Write the word, its meaning and an example (optional), with | between them. You can also paste two or three columns from Excel.</p><p class="small" id="wNote" role="status"></p><label class="f">For' + groupSel(x ? x.group : 'ALL') + '</label>' + sw('open', x ? x.open : true, 'Students can see it', '') + foot(x ? 'Save' : 'Create') + '</form>'); wordNote();
  }
  function wordPage() {
    const t = V.set, hard = V.words.map((c) => Object.assign({}, c, t.words.find((w) => w.i === c.i), { n: c.right + c.wrong })).sort((a, b) => (b.n ? b.wrong / b.n : -1) - (a.n ? a.wrong / a.n : -1) || b.n - a.n), did = V.rows.filter((r) => r.last), none = V.rows.filter((r) => !r.last);
    return '<div class="stack"><div class="card stack"><div><button class="btn quiet back" data-act="wordsets">‹ All word lists</button><h2 dir="auto">' + esc(t.title) + '</h2><p class="muted small">' + esc(gname(t.group)) + ' · ' + plural(t.words.length, 'word') + '</p></div>' + meter(did.length, V.rows.length, 'practised') + '<div class="xqs"><section class="xq"><h3>Hardest words first</h3><ul class="xa">' + hard.map((w) => '<li class="carer"><div><b dir="auto">' + esc(w.w) + '</b><small class="muted" dir="auto">' + esc(w.m) + '</small></div>' + (w.n ? pill(w.wrong / w.n >= 0.4 ? 'A' : w.wrong / w.n >= 0.2 ? 'L' : 'P', Math.round(w.wrong / w.n * 100) + '% wrong') : pill('', 'Not practised')) + '</li>').join('') + '</ul></section>' +
      '<section class="xq"><h3>Students</h3><ul class="xa">' + did.sort((a, b) => b.known - a.known || b.days - a.days).map((r) => '<li class="carer"><div><b dir="auto">' + esc(r.name) + '</b><small class="muted" dir="auto">Practised on ' + plural(r.days, 'day') + ' · last ' + when(r.last) + '</small></div>' + pill('P', r.known + ' of ' + t.words.length + ' known well') + '</li>').join('') + none.map((r) => '<li class="carer"><div><b dir="auto">' + esc(r.name) + '</b></div>' + pill('', 'Not yet') + '</li>').join('') + '</ul><p class="small muted">“Known well” means three good answers on different days.</p></section></div></div></div>';
  }
  // ---------- exit tickets ----------
  const meter = (n, of, did = 'answered') => '<div class="meter" role="img" aria-label="' + n + ' of ' + of + ' ' + did + '"><i style="width:' + (of ? n / of * 100 : 0) + '%"></i></div><p class="small"><b>' + n + '</b> of ' + of + ' ' + did + '</p>';
  function exitPage() {
    const t = X.exit, got = X.rows.filter((r) => r.at), none = X.rows.filter((r) => !r.at), who = (r) => '<small class="muted" dir="auto">' + esc(r.name) + '</small>', said = (s) => '<p class="said" dir="auto">' + nl(s) + '</p>';
    const byQ = (q, k) => { const l = got.filter((r) => r[k]); return '<section class="xq"><h3 dir="auto">' + esc(q) + '</h3>' + (l.length ? '<ul class="xa">' + l.map((r) => '<li>' + said(r[k]) + (names ? who(r) : '') + '</li>').join('') + '</ul>' : '<p class="muted">No answers yet.</p>') + '</section>'; };
    const body = xview === 'q' ? '<div class="xqs">' + byQ(t.q1, 'a1') + (t.q2 ? byQ(t.q2, 'a2') : '') + '</div>'
      : xview === 's' ? (got.length ? '<ul class="xa">' + got.map((r) => '<li><b dir="auto">' + esc(r.name) + '</b> <small class="muted">' + esc(r.group) + ' · ' + when(r.at) + '</small>' + [['q1', 'a1'], ['q2', 'a2']].filter(([q]) => t[q]).map(([q, a]) => '<small class="muted" dir="auto">' + esc(t[q]) + '</small>' + (r[a] ? said(r[a]) : '<p class="muted">–</p>')).join('') + '</li>').join('') + '</ul>' : '<p class="muted">No answers yet.</p>')
        : none.length ? '<ul class="list one">' + none.map((r) => '<li><div class="who"><b dir="auto">' + esc(r.name) + '</b><span>' + esc(r.sid) + ' · ' + esc(r.group) + '</span></div></li>').join('') + '</ul>' : '<p class="muted">Everyone has answered.</p>';
    return '<div class="stack"><div class="card stack"><div class="row between"><div><button class="btn quiet back" data-act="exits">‹ All exit tickets</button><h2>' + when(t.at) + '</h2><p class="muted small">' + esc(gname(t.group)) + (t.open ? ' · Closes ' + when(t.until) : ' · Closed') + '</p></div>' + (t.open ? '<button class="btn" data-act="exit-close">Close now</button>' : '') + '</div>' + meter(got.length, X.rows.length) +
      '<div class="row between"><div class="seg" role="group" aria-label="Show">' + [['q', 'Questions'], ['s', 'Students'], ['n', 'Not answered (' + none.length + ')']].map(([k, n]) => '<button data-act="xview" data-k="' + k + '" class="' + (xview === k ? 'on' : '') + '" aria-pressed="' + (xview === k) + '">' + n + '</button>').join('') + '</div>' +
      '<div class="row">' + (xview === 'q' ? '<button class="btn" data-act="names" aria-pressed="' + !names + '">' + (names ? 'Hide names' : 'Show names') + '</button>' : '') + '<button class="btn" data-act="exit-sheet">Excel</button></div></div>' + body + '</div></div>';
  }
  function exitDlg() {
    const q = lastQ(); xkey = Math.random().toString(36).slice(2) + Date.now().toString(36);
    dialog('<form data-form="exit"><h2>Exit ticket</h2><p class="muted small" dir="auto">' + esc(course().name) + '</p><label class="f">First question<input type="text" name="q1" dir="auto" maxlength="200" required value="' + esc(q[0]) + '"></label><label class="f">Second question (optional)<input type="text" name="q2" dir="auto" maxlength="200" value="' + esc(q[1] || '') + '"></label>' +
      (q.join('|') === EXIT_Q.join('|') ? '' : '<div><button type="button" class="btn sm" data-act="exit-usual">Use the two usual questions</button></div>') + '<div class="duo"><label class="f">For' + groupSel('ALL') + '</label><label class="f">Closes' + sel('end', ENDS, '30') + '</label></div>' + foot('Open for students') + '</form>');
  }
  /** While the answers are on the screen, new ones appear by themselves. */
  async function watch() {
    clearTimeout(xtimer); if (!X) return; xtimer = setTimeout(watch, 12000);
    if (document.hidden || $('#dlg').open || X.exit.until + 36e5 < Date.now()) return;
    const id = X.exit.id; try { const n = await ask('teacherExitAnswers', id); if (X && X.exit.id === id && JSON.stringify(n) !== JSON.stringify(X)) { X = n; draw(); } } catch (e) { /* the next look tries again */ }
  }
  async function openExit(id) { X = await ask('teacherExitAnswers', id); xview = 'q'; draw(); scrollTo(0, 0); clearTimeout(xtimer); xtimer = setTimeout(watch, 12000); }

  // ---------- marking ----------
  const state = (r) => (!r.work ? ['', 'Not sent'] : r.returned ? ['P', 'Returned'] : r.mark !== null || r.comment ? ['E', 'Marked'] : ['L', 'To mark']);
  const rows = () => W.rows.filter((r) => filter === 'all' || (filter === 'mark' ? r.work && !r.returned && r.mark === null && !r.comment : filter === 'none' ? !r.work : r.work));
  function workPage() {
    const t = W.task, sent = W.rows.filter((r) => r.work).length, none = W.rows.length - sent, ready = W.rows.filter((r) => (r.mark !== null || r.comment) && !r.returned).length, files = W.rows.reduce((n, r) => n + (r.work ? r.work.files.length : 0), 0);
    return '<div class="stack"><div class="card stack"><div class="row between"><div><button class="btn quiet" data-act="back">‹ All assignments</button><h2 dir="auto">' + esc(t.title) + '</h2><p class="muted small">' + esc(gname(t.group)) + (t.due ? ' · Due ' + when(t.due) : '') + (t.outOf ? ' · Out of ' + t.outOf : '') + ' · ' + sent + ' of ' + W.rows.length + ' sent</p></div>' +
      '<button class="btn pri" data-act="return-all"' + (ready ? '' : ' disabled') + '>Return ' + (ready || '') + ' marked</button></div>' +
      '<div class="row"><button class="btn" data-act="remind"' + (none && t.open && !t.show ? '' : ' disabled') + '>Remind ' + none + ' who did not send</button><button class="btn" data-act="zip"' + (files ? '' : ' disabled') + '>Download all files' + (files ? ' (' + files + ')' : '') + '</button><button class="btn" data-act="sheet">Marks to Excel</button></div>' +
      '<div class="seg" role="group" aria-label="Show">' + [['all', 'All'], ['mark', 'To mark'], ['sent', 'Sent'], ['none', 'Not sent']].map(([k, n]) => '<button data-act="filter" data-k="' + k + '" class="' + (filter === k ? 'on' : '') + '">' + n + '</button>').join('') + '</div>' +
      '<ul class="list one">' + rows().map((r) => { const s = state(r), i = W.rows.indexOf(r); return '<li><div class="who"><b dir="auto">' + esc(r.name) + '</b><span>' + esc(r.sid) + ' · ' + esc(r.group) + (r.work ? ' · ' + when(r.work.at) + (r.work.late ? ' · <b class="lt">Late</b>' : '') : '') + '</span></div>' + (r.mark !== null ? '<b class="num">' + r.mark + (t.outOf ? ' / ' + t.outOf : '') + '</b>' : '') + pill(s[0], s[1]) + '<button class="btn" data-act="mark" data-i="' + i + '">' + (r.work ? 'Open' : 'Mark') + '</button></li>'; }).join('') + '</ul>' + (rows().length ? '' : '<p class="muted">Nobody here.</p>') + '</div></div>';
  }
  const chipRow = () => '<div class="chips" id="chips">' + CHIPS.map((c, i) => '<button type="button" class="btn sm" dir="auto" data-act="' + (chipEdit ? 'chip-del' : 'chip') + '" data-i="' + i + '"' + (chipEdit ? ' aria-label="Delete: ' + esc(c) + '"' : '') + '>' + esc(c) + (chipEdit ? ' ✕' : '') + '</button>').join('') + '</div><div class="row"><button type="button" class="btn sm quiet" data-act="chip-save">Save my comment for next time</button><button type="button" class="btn sm quiet" data-act="chip-edit" aria-pressed="' + chipEdit + '">' + (chipEdit ? 'Done' : 'Remove saved comments') + '</button></div>';
  const redoChips = () => { const e = $('#chipBox'); if (e) e.innerHTML = chipRow(); };
  /** Saved comments are kept online, so the phone and the computer show the same list. */
  async function loadChips() {
    if (chipsLoaded) return; let l = null;
    try { l = await ask('teacherComments'); chipsLoaded = true; } catch (e) { try { l = JSON.parse(localStorage.getItem(CHIP_KEY)); } catch (x) { l = null; } }
    if (Array.isArray(l)) CHIPS = l;
  }
  async function keepChips(l) {
    const old = CHIPS; CHIPS = l; redoChips();
    try { CHIPS = await ask('teacherSaveComments', l); } catch (e) { if (/full/.test(e.message)) { CHIPS = old; redoChips(); throw e; } }
    try { localStorage.setItem(CHIP_KEY, JSON.stringify(CHIPS)); } catch (e) { /* storage blocked */ }
    redoChips();
  }
  function sumParts() {
    const l = $$('#dlg [name=part]'); if (!l.length) return; const m = $('#dlg [name=mark]'), set = l.filter((i) => i.value !== '');
    if (set.length) m.value = Math.round(set.reduce((n, i) => n + Number(i.value), 0) * 100) / 100;
  }
  function markDlg(i) {
    at = i; chipEdit = false; const r = W.rows[i], w = r.work, t = W.task;
    dialog('<form data-form="mark" class="mk"><h2 dir="auto">' + esc(r.name) + '</h2>' + (w ? '<p class="muted small">Sent ' + when(w.at) + (w.late ? ' · <b class="lt">Late</b>' : '') + '</p>' + (w.text ? '<div class="sentwork" dir="auto">' + nl(w.text) + '</div>' : '') + (w.link ? '<p><a href="' + esc(w.link) + '" target="_blank" rel="noopener noreferrer">' + esc(w.link) + '</a></p>' : '') +
      (w.files.length ? '<div class="files">' + w.files.map((f) => '<button type="button" class="btn" data-act="file" data-f="' + esc(f.fid) + '"><span dir="auto">' + esc(f.name) + '</span><small>' + size(f.size) + '</small></button>').join('') + '</div><div id="look"></div>' : '') : '<p class="muted">This student has not sent anything. You can still give a mark or a comment.</p>') +
      ((t.rubric || []).length ? '<fieldset class="crit"><legend>Marking criteria</legend>' + t.rubric.map((c, k) => '<label><span dir="auto">' + esc(c.n) + '</span><input type="number" name="part" min="0" max="' + c.p + '" step="0.25" inputmode="decimal" value="' + (r.parts ? r.parts[k] : '') + '"><small>/ ' + c.p + '</small></label>').join('') + '</fieldset>' : '') +
      '<label class="f">Mark' + (t.outOf ? ' out of ' + t.outOf : '') + '<input type="number" name="mark" step="0.25" min="0"' + (t.outOf ? ' max="' + t.outOf + '"' : '') + ' inputmode="decimal"' + ((t.rubric || []).length ? ' readonly' : '') + ' value="' + (r.mark === null ? '' : r.mark) + '"></label><label class="f">Comment for this student<textarea name="comment" dir="auto" rows="3">' + esc(r.comment) + '</textarea></label>' +
      '<div id="chipBox">' + chipRow() + '</div>' + (r.returned ? '<p class="small muted">Already returned. The student sees changes at once.</p>' : '<p class="small muted">The student sees this after you return it.</p>') +
      '<p class="err" role="alert"></p><div class="row between"><button type="button" class="btn" data-act="close">Close</button><div class="row"><button class="btn" value="back">' + (r.returned ? 'Take back' : 'Save and return') + '</button><button class="btn pri" value="next">Save and next</button></div></div></form>');
  }
  const size = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');

  // ---------- forms ----------
  const critHtml = (n, p) => '<div class="critrow"><input type="text" name="cn" dir="auto" maxlength="80" aria-label="Criterion" placeholder="Criterion" value="' + esc(n) + '"><input type="number" name="cp" min="0.5" max="100" step="0.5" aria-label="Points" value="' + p + '"><button type="button" class="btn sm" data-act="crit-del" aria-label="Remove this criterion">✕</button></div>';
  const critRow = (n, p) => { $('#crits').insertAdjacentHTML('beforeend', critHtml(n, p)); critSum(); $('#crits .critrow:last-child input').focus(); };
  function critSum() { const l = $$('#crits [name=cp]'), o = $('#dlg [name=outOf]'); if (!o) return; o.readOnly = !!l.length; if (l.length) o.value = l.reduce((n, i) => n + Number(i.value || 0), 0); }
  const critSets = () => Object.keys(RUB).map((k) => [k, RUB[k]]).concat((tab === 'tasks' && list ? list : []).filter((t) => (t.rubric || []).length).map((t) => ['From: ' + t.title, t.rubric.map((c) => [c.n, c.p])]));
  /** When students see it. Until the chosen moment only the teacher does. */
  const morning = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(8, 0, 0, 0); return d.getTime(); };
  const showSel = (on, at, off) => '<label class="f">Students see it' + sel('vis', [['now', 'Now'], ['plan', 'On a day I choose']].concat(off ? [['off', 'Not yet, I am still preparing it']] : []), on) + '</label><label class="f" id="showAt"' + (on === 'plan' ? '' : ' hidden') + '>Day and time<input type="datetime-local" name="show" value="' + local(at || morning()) + '"></label>';
  let canPlan = false;
  async function showTime(f, end, what) {
    if (!f.vis || f.vis.value !== 'plan') return '';
    const t = f.show.value ? new Date(f.show.value).getTime() : 0; if (!t) throw new Error('Choose the day and time.');
    if (t <= Date.now()) throw new Error('This day and time have already passed.');
    if (end && end <= t) throw new Error(what);
    if (!canPlan) { await ask('teacherPlanReady'); canPlan = true; }          // an older online script would publish it at once
    return t;
  }
  function taskDlg(t) {
    t = t || { title: '', details: '', link: '', group: 'ALL', due: null, outOf: 10, open: true, late: true, files: true };
    dialog('<form data-form="task" data-id="' + esc(t.id || '') + '"><h2>' + (t.id ? 'Edit assignment' : 'New assignment') + '</h2><p class="muted small" dir="auto">' + esc(course().name) + '</p><label class="f">Title<input type="text" name="title" dir="auto" maxlength="150" required value="' + esc(t.title) + '"></label><label class="f">Instructions<textarea name="details" dir="auto" rows="5">' + esc(t.details) + '</textarea></label>' +
      '<label class="f">Link (optional)<input type="text" name="link" inputmode="url" value="' + esc(t.link) + '" placeholder="A reading, a video or a Google file"></label><div class="duo"><label class="f">For' + groupSel(t.group) + '</label><label class="f">Marked out of<input type="number" name="outOf" min="1" max="1000" value="' + (t.outOf || '') + '"></label></div><label class="f">Send before (optional)<input type="datetime-local" name="due" value="' + local(t.due) + '"></label>' +
      '<fieldset class="crit"><legend>Marking criteria (optional)</legend><div id="crits">' + (t.rubric || []).map((c) => critHtml(c.n, c.p)).join('') + '</div><div class="row"><button type="button" class="btn sm" data-act="crit-add">Add a criterion</button><select data-chg="crit" aria-label="Use ready criteria"><option value="">Use ready criteria…</option>' + critSets().map(([n], i) => '<option value="' + i + '">' + esc(n) + '</option>').join('') + '</select></div></fieldset>' +
      sw('files', t.files, 'Students can add files', 'PDF, Word, pictures, audio or video. Up to 5 files of 10 MB each. They can also record their voice for up to one minute.') + sw('late', t.late, 'Accept late work', 'It is clearly marked as late.') + showSel(!t.open ? 'off' : t.show ? 'plan' : 'now', t.show, true) + foot(t.id ? 'Save' : 'Create') + '</form>'); critSum();
  }
  function noteDlg(n, to) {
    const one = n ? n.one : tab === 'private' || !!to, v = n || { title: '', text: '', link: '', vanish: '', until: null, replies: '' };
    dialog('<form data-form="note" data-id="' + esc(n ? n.id : '') + '" data-one="' + (one ? 1 : '') + '"><h2>' + (n ? 'Edit' : one ? 'New private message' : 'New announcement') + '</h2>' +
      (n ? (one ? '<p>To <b dir="auto">' + esc(n.name) + '</b></p>' : '') : one ? '<div class="f"><span id="toL">To</span><input type="search" data-inp="who" placeholder="Find a student" aria-label="Find a student"><div class="picklist" role="group" aria-labelledby="toL">' + students().map((s) => '<label data-n="' + esc((s.name + ' ' + s.alt + ' ' + s.id).toLowerCase()) + '"><input type="checkbox" name="to" value="' + esc(s.id) + '"' + (to && to.toUpperCase() === s.id.toUpperCase() ? ' checked' : '') + '><span dir="auto">' + esc(s.name) + '</span><small>' + esc(s.group) + '</small></label>').join('') + '</div><small class="muted" id="toN">Each student gets a separate copy and does not see the others.</small></div>'
        : '<label class="f">To' + sel('group', [['ALL', course().name + ': all groups']].concat(course().groups.map((g) => [tight(g), course().name + ': group ' + g]), [['*', 'All my courses']]), 'ALL') + '</label>') +
      '<label class="f">Title (optional)<input type="text" name="title" dir="auto" maxlength="120" value="' + esc(v.title) + '"></label><label class="f">Message<textarea name="text" dir="auto" rows="5" required>' + esc(v.text) + '</textarea></label><label class="f">Link (optional)<input type="text" name="link" inputmode="url" value="' + esc(v.link) + '"></label>' +
      (one ? sw('replies', v.replies, 'The student can reply', 'Only you see the reply, and you can answer it.') : '<label class="f">Student comments' + sel('replies', Object.entries(REP), v.replies || '') + '</label>') +
      '<label class="f">After it is read' + sel('vanish', Object.entries(VAN), v.vanish) + '</label><label class="f">Remove it on (optional)<input type="datetime-local" name="until" value="' + local(v.until) + '"></label>' + (n && !n.show ? '' : showSel(n ? 'plan' : 'now', n && n.show)) + (one ? '<p class="small muted">You keep a copy here. A student can still take a photo of the screen before it disappears.</p>' : '') + foot(n ? 'Save' : 'Send') + '</form>');
  }
  /** A new chat: choose one student. */
  function pickDlg() {
    dialog('<div class="stack"><h2>New chat</h2><input type="search" data-inp="who" placeholder="Find a student" aria-label="Find a student"><div class="picklist chats">' + students().map((s) => '<button data-act="chat" data-sid="' + esc(s.id) + '" data-n="' + esc((s.name + ' ' + s.alt + ' ' + s.id).toLowerCase()) + '">' + face(s.name) + '<span class="tx"><b dir="auto">' + esc(s.name) + '</b></span><small class="muted">' + esc(s.group) + '</small></button>').join('') + '</div><div class="row"><button class="btn" data-act="close">Cancel</button></div></div>');
  }
  const FORM = {
    async task(f, d) { const crit = $$('#crits [name=cn]').some((e) => e.value.trim()), due = f.due.value ? new Date(f.due.value).getTime() : '', vis = f.vis.value, show = await showTime(f, due, '“Send before” must be after the day students see it.'); await ask('teacherSaveTask', { id: d.id, course: cid, title: f.title.value, details: f.details.value, link: f.link.value, group: f.group.value, outOf: f.outOf.value, rubric: $$('#crits .critrow').map((e) => ({ n: $('[name=cn]', e).value.trim(), p: Number($('[name=cp]', e).value) })).filter((c) => c.n), due, show, files: f.files.checked, late: f.late.checked, open: vis !== 'off' }); closeDlg(); toast(vis === 'plan' ? 'Planned for ' + when(show) : d.id ? 'Saved' : vis === 'now' ? 'Assignment sent to students' : 'Assignment saved. Students cannot see it yet.'); await refresh(); if (crit && list && !list.some((t) => (t.rubric || []).length)) toast('Saved, but without the criteria. They need the new online script.'); },
    async note(f, d) {
      const x = { course: cid, title: f.title.value, text: f.text.value, link: f.link.value, vanish: f.vanish.value, replies: f.replies.type === 'checkbox' ? (f.replies.checked ? 'private' : '') : f.replies.value, until: f.until.value ? new Date(f.until.value).getTime() : '' };
      if (x.until && x.until < Date.now()) throw new Error('The removal date is in the past.');
      const show = await showTime(f, x.until, 'The removal date must be after the day students see it.'); if (f.vis) x.show = show;
      if (d.id) await ask('teacherEditNotice', d.id, x);
      else if (d.one) { x.sids = $$('#dlg [name=to]:checked').map((e) => e.value); if (!x.sids.length) throw new Error('Choose at least one student.'); await ask('teacherSendNotice', x); } else { if (f.group.value === '*') x.course = '*'; else x.group = f.group.value; await ask('teacherSendNotice', x); }
      closeDlg(); toast(show ? 'Planned for ' + when(show) : d.id && !f.vis ? 'Saved' : 'Sent'); refresh();
    },
    async exit(f) {
      const q = [f.q1.value.trim(), f.q2.value.trim()], e = f.end.value, d = new Date(); if (e === 'day' || e === 'next') { d.setDate(d.getDate() + (e === 'next' ? 1 : 0)); d.setHours(23, 59, 0, 0); }
      const r = await ask('teacherOpenExit', { key: xkey, course: cid, group: f.group.value, q1: q[0], q2: q[1], until: /^\d+$/.test(e) ? Date.now() + e * 60000 : d.getTime() });
      try { localStorage.setItem(exitKey, JSON.stringify(q)); } catch (x) { /* storage blocked */ }
      closeDlg(); toast('Students can answer now'); await openExit(r.id);
    },
    async words(f, d) {
      const x = readWords(f.words.value); if (x.bad.length) throw new Error('No meaning on this line: ' + x.bad[0]);
      await ask('teacherSaveWords', { id: d.id, key: wkey, course: cid, title: f.title.value, group: f.group.value, words: x.words, open: f.open.checked }); closeDlg(); toast(d.id ? 'Saved' : 'Word list created'); if (tab !== 'words') { tab = 'words'; history.replaceState(null, '', '#words'); list = null; } refresh();
    },
    async reply(f, d) { await ask('teacherReplyNotice', d.id, { sid: d.sid, text: f.text.value }); toast('Sent'); await ACT.talk({ id: d.id }); },
    async chat(f) {
      const text = f.text.value.trim(), c = cid, to = talkTo, id = chatId(c, to); if (!text || chatBusy) return;
      if (!chatKey) chatKey = Math.random().toString(36).slice(2) + Date.now().toString(36); const key = chatKey;
      chatBusy = true; chatErr = ''; delete drafts[id]; f.text.value = ''; $('#mxErr').textContent = ''; said = (said || []).concat({ wait: true, by: 'teacher', at: Date.now(), text }); chatDraw(true); f.text.focus();
      try { await ask('teacherSendChat', c, to, { text, key }); chatKey = ''; chatBusy = false; if (c === cid && to === talkTo) { said = (said || []).map((m) => (m.wait ? Object.assign(m, { wait: false, cid: '' }) : m)); await chatLoad(true).catch(() => {}); } boxSize(); }
      catch (e) {
        chatBusy = false; const more = drafts[id]; drafts[id] = more ? text + '\n' + more : text; if (more) chatKey = '';
        if (c !== cid || to !== talkTo) throw e; said = said.filter((m) => !m.wait); chatDraw(); const t = $('.mx textarea'); if (t) { t.value = drafts[id]; $('#mxErr').textContent = e.message; boxSize(); } else toast(e.message);
      }
    },
    async mark(f, d, how) {
      const r = W.rows[at], back = how === 'back' ? !r.returned : undefined, x = { sid: r.sid, mark: f.mark.value, comment: f.comment.value }; if ((W.task.rubric || []).length) { x.parts = $$('#dlg [name=part]').map((p) => p.value); if (x.parts.every((p) => p === '')) x.mark = ''; }
      await ask('teacherSaveTaskMarks', W.task.id, [x], back); r.mark = x.mark === '' ? null : Number(x.mark); r.comment = x.comment.trim(); if (x.parts) r.parts = x.parts.every((p) => p !== '') ? x.parts.map(Number) : null; if (back !== undefined) r.returned = back;
      draw(); const l = W.rows, n = l.findIndex((y, i) => i > at && y.work && y.mark === null && !y.comment);
      if (how === 'next' && n > -1) markDlg(n); else { closeDlg(); toast(how === 'back' ? (back ? 'Returned to ' + r.name : 'Taken back') : 'Saved'); }
    },
  };
  let lastUrl = '', chatKey = '';
  const theFile = (r, fid) => ask('teacherTaskFile', W.task.id, r.sid, fid);
  const ACT = {
    menu() { $('#rail').classList.add('open'); $('#shade').classList.add('open'); }, close: closeDlg, again: refresh,
    tab(d) { tab = d.k; start = false; talkTo = ''; said = null; history.replaceState(null, '', '#' + tab); list = had[cid + tab] || null; refresh(); }, new() { if (tab === 'tasks') taskDlg(); else if (tab === 'exit') exitDlg(); else if (tab === 'words') wordDlg(); else if (tab === 'private' && !students().length) toast('There are no students in this course yet.'); else if (tab === 'private' && box && mview === 'chats') pickDlg(); else noteDlg(); },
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
      const times = l.filter((x) => x.by === 'student').map((x) => x.at); looked(n.id, times);
      n.talk = l.length; n.said = times; draw();
    },
    async chat(d) {
      if ($('#dlg').open) closeDlg(); if (narrow() && !(history.state && history.state.chat)) history.pushState({ chat: 1 }, '');
      talkTo = d.sid; said = null; chatErr = ''; chatKey = ''; draw(); const t = $('.mx textarea'); if (t && !narrow()) t.focus({ preventScroll: true });
      try { await chatLoad(true); } catch (e) { if (eq(talkTo, d.sid)) { talkTo = ''; draw(); } throw e; }
    },
    'chat-close'() { if (history.state && history.state.chat) history.back(); else { talkTo = ''; said = null; draw(); } },
    mview(d) { mview = d.k; talkTo = ''; said = null; draw(); },
    'del-line'(d) { if (!d.id) return; confirm('Delete this message?', 'It disappears for you and for the student. It cannot be undone.', 'Delete', 'del-line-go', d.id); },
    async 'del-line-go'(d) { await ask('teacherDeleteTalk', d.id); closeDlg(); await chatLoad(true); toast('Deleted'); },
    'del-chat'(d) { confirm('Delete this conversation?', 'It disappears for you and for the student. It cannot be undone.', 'Delete conversation', 'del-chat-go', d.id); },
    async 'del-chat-go'(d) { await ask('teacherDeleteChat', cid, d.id); closeDlg(); toast('Deleted'); delete drafts[chatId(cid, d.id)]; if (history.state && history.state.chat) history.back(); talkTo = ''; said = null; refresh(); },
    async 'del-talk'(d) { await ask('teacherDeleteTalk', d.cid); await ACT.talk({ id: d.id }); toast('Deleted'); },
    async work(d) { filter = 'all'; [W] = await Promise.all([ask('teacherTaskWork', d.id), loadChips()]); draw(); scrollTo(0, 0); }, back() { W = null; list = null; refresh(); }, filter(d) { filter = d.k; draw(); }, mark(d) { markDlg(+d.i); },
    show(d) { const w = B.get(+d.i); showing = w.i; around = B.set(w.t).words; plain = false; bigWord(); }, mean() { plain = true; bigWord(); }, step(d) { const k = around.findIndex((w) => w.i === showing); showing = around[(k + +d.n + around.length) % around.length].i; plain = false; bigWord(); },
    bgroup(d) { group = d.k; bankDraw('[data-act=bgroup][data-k=' + d.k + ']'); }, blevel(d) { level = d.k; bankDraw('[data-act=blevel][data-k=' + d.k + ']'); }, 'from-bank'(d) { if (course()) wordDlg(null, B.sets.find((s) => s.id === d.k)); },
    write(d) { noteDlg(null, d.sid); }, 'edit-words'(d) { wordDlg(list.find((x) => x.id === d.id)); }, async words(d) { V = await ask('teacherWordReport', d.id); draw(); scrollTo(0, 0); }, wordsets() { V = null; list = null; refresh(); },
    'del-words'(d) { confirm('Delete this word list?', 'This also deletes what students have practised in it. It cannot be undone.', 'Delete', 'del-words-go', d.id); }, async 'del-words-go'(d) { await ask('teacherDeleteWords', d.id); closeDlg(); toast('Deleted'); refresh(); },
    async exit(d) { await openExit(d.id); }, exits() { X = null; clearTimeout(xtimer); list = null; refresh(); }, xview(d) { xview = d.k; draw(); }, names() { names = !names; draw(); },
    'exit-usual'() { $('#dlg [name=q1]').value = EXIT_Q[0]; $('#dlg [name=q2]').value = EXIT_Q[1]; },
    async 'exit-close'() { await ask('teacherCloseExit', X.exit.id); X = await ask('teacherExitAnswers', X.exit.id); draw(); toast('Closed'); },
    'del-exit'(d) { confirm('Delete this exit ticket?', 'This also deletes all answers to it. It cannot be undone.', 'Delete', 'del-exit-go', d.id); }, async 'del-exit-go'(d) { await ask('teacherDeleteExit', d.id); closeDlg(); toast('Deleted'); refresh(); },
    'exit-sheet'() { const t = X.exit; excel([['Student ID', 'Name', 'Group', 'Answered', t.q1].concat(t.q2 ? [t.q2] : [])].concat(X.rows.map((r) => [r.sid, r.name, r.group, r.at ? when(r.at) : 'Not answered', r.a1].concat(t.q2 ? [r.a2] : []))), [12, 30, 10, 22, 60, 60], 'Exit ticket', 'Exit ticket ' + local(t.at).slice(0, 10)); },
    chip(d) { const t = $('#dlg [name=comment]'); t.value = (t.value.trim() ? t.value.trim() + ' ' : '') + CHIPS[+d.i]; },
    'chip-edit'() { chipEdit = !chipEdit; redoChips(); }, async 'chip-del'(d) { await keepChips(CHIPS.filter((_, i) => i !== +d.i)); },
    async 'chip-save'() { const t = $('#dlg [name=comment]').value.trim().slice(0, 300); if (!t) throw new Error('Write a comment first.'); if (!CHIPS.includes(t)) await keepChips([t].concat(CHIPS)); toast('Comment saved'); },
    'crit-add'() { critRow('', 5); }, 'crit-del'(d, b) { b.closest('.critrow').remove(); critSum(); },
    async file(d) {
      const r = W.rows[at], f = await theFile(r, d.f), b = new Blob([bytes(f.b64)], { type: f.type || '' }), k = (f.type || '').split('/')[0], box = $('#look');
      if (box && /^(image|audio|video)$/.test(k) && !/svg/.test(f.type)) { if (lastUrl) URL.revokeObjectURL(lastUrl); const u = lastUrl = URL.createObjectURL(b), e = document.createElement(k === 'image' ? 'img' : k); e.src = u; if (k !== 'image') e.controls = true; box.replaceChildren(e); const a = document.createElement('a'); a.href = u; a.download = r.sid + ' - ' + f.name; a.textContent = 'Download ' + f.name; a.className = 'btn sm'; box.append(a); } else save(r.sid + ' - ' + f.name, b);
    },
    async zip() { const out = []; let n = 0; for (const r of W.rows) for (const f of r.work ? r.work.files : []) { toast('Getting file ' + ++n + '…'); const x = await theFile(r, f.fid); out.push({ name: (r.sid + ' ' + r.name).replace(/[\\/:*?"<>|]/g, ' ') + '/' + (out.length + 1) + ' ' + f.name, data: bytes(x.b64) }); } save(W.task.title.replace(/[\\/:*?"<>|]/g, ' ') + '.zip', window.LecternAttendance.zip(out), 'application/zip'); toast(plural(out.length, 'file') + ' downloaded'); },
    async 'return-all'() { const l = W.rows.filter((r) => (r.mark !== null || r.comment) && !r.returned); await ask('teacherSaveTaskMarks', W.task.id, l.map((r) => ({ sid: r.sid, mark: r.mark === null ? '' : r.mark, comment: r.comment })), true); l.forEach((r) => { r.returned = true; }); draw(); toast(plural(l.length, 'student') + ' can now see their mark'); },
    async remind() { const r = await ask('teacherRemindTask', W.task.id); toast('Private reminder sent to ' + plural(r.count, 'student')); },
    sheet() { excel([['Student ID', 'Name', 'Group', 'Sent', 'Late', 'Mark' + (W.task.outOf ? ' / ' + W.task.outOf : '')].concat((W.task.rubric || []).map((c) => c.n + ' / ' + c.p), ['Comment'])].concat(W.rows.map((r) => [r.sid, r.name, r.group, r.work ? when(r.work.at) : 'Not sent', r.work && r.work.late ? 'Late' : '', r.mark === null ? '' : r.mark].concat((W.task.rubric || []).map((c, i) => (r.parts ? r.parts[i] : '')), [r.comment]))), [12, 30, 10, 22, 8, 10].concat((W.task.rubric || []).map(() => 14), [60]), 'Marks', W.task.title + ' marks'); },
  };
  let turn = 0, synced = false, boxOf = '';
  const had = {};
  async function refresh() {
    const me = ++turn; err = ''; if (boxOf !== cid) { box = null; boxOf = cid; } draw(); if (!cid) return;
    try {
      if (tab === 'bank') { list = B.sets; draw(); return; }                  // works without signing in
      if (!synced) { await window.LecternSync.now(await window.LecternSync.token()); synced = true; load(); }
      const priv = tab === 'private', old = (e) => { if (/new online script/.test(e.message)) return null; throw e; };      // an older online script has no student messages: then the page stays as it was
      const [r, b, w] = await Promise.all([ask(FN[tab] || 'teacherNotices', cid), priv ? ask('teacherInbox', cid).catch(old) : null, WP ? [] : ask('teacherInboxNew').catch(() => wrote)]); if (me !== turn) return; list = had[cid + tab] = r; wrote = w; if (priv) box = b; if (priv && b && talkTo) { const s = talkTo, m = await ask('teacherChat', cid, s); if (me !== turn) return; if (s === talkTo) chatGot(m); }
    } catch (e) { if (me !== turn) return; err = e.message; }
    draw(); if (start && list && tab === 'exit') { start = false; const o = list.find((x) => x.open); if (o) safely(null, () => openExit(o.id)); else exitDlg(); }
  }
  async function safely(b, fn) { if (b) b.disabled = true; { const p = $('#dlg[open] .err'); if (p) p.textContent = ''; } try { await fn(); } catch (e) { const p = $('#dlg[open] .err'); if (p) p.textContent = e.message; else toast(e.message); } if (b) b.disabled = false; }
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && !b.disabled && ACT[b.dataset.act]) { const r = ACT[b.dataset.act]; if (r.constructor.name === 'AsyncFunction' && r !== refresh) safely(b, () => r(b.dataset, b)); else r(b.dataset, b); } });
  document.addEventListener('submit', (e) => { e.preventDefault(); const f = e.target, b = e.submitter; safely(b, () => FORM[f.dataset.form](f.elements, f.dataset, b && b.value)); });
  document.addEventListener('change', async (e) => { const i = e.target; if (i.dataset.chg !== 'inbox') return; i.disabled = true; const c = cid, on = i.checked;
    try { await ask('teacherSetInbox', c, on); toast(on ? 'Students can write to you now' : 'Students cannot write now'); if (c === cid && box) { box.on = on; draw(); } } catch (x) { i.checked = !on; toast(x.message); } i.disabled = false; });
  // new messages appear while the page is open, but never while something is being written or read
  async function quietly() {
    if (document.hidden || tab !== 'private' || !list || W || X || V || $('#dlg').open || !window.LecternApi.online) return;
    if (!box || mview !== 'chats') { if (!$('#main').contains(document.activeElement)) refresh(); return; }
    if (chatBusy || (talkTo && !said)) return; const c = cid, me = turn;                 // the list and the open conversation change by themselves; the box where you write stays as it is
    try { const [b, w] = await Promise.all([ask('teacherInbox', c), ask('teacherInboxNew')]); if (c !== cid || me !== turn || tab !== 'private' || mview !== 'chats' || !box) return; box.chats = b.chats; wrote = w; if (talkTo) { if (chatBusy) return; await chatLoad(); } chatDraw(); } catch (e) { /* next time */ }
  }
  setInterval(() => { if (talkTo) quietly(); }, 15000); setInterval(() => { if (!talkTo) quietly(); }, 40000); document.addEventListener('visibilitychange', quietly);
  addEventListener('popstate', () => { if (talkTo && !(history.state && history.state.chat)) { talkTo = ''; said = null; draw(); } });
  if (navigator.serviceWorker && !WP) navigator.serviceWorker.addEventListener('message', (e) => { const m = e.data && e.data.lectern; if (m === 'new') quietly(); if (m === 'open') { const k = LINK.exec(e.data.go); if (k) { closeDlg(); W = X = V = null; list = null; box = null; follow(k); history.replaceState(null, '', '#' + tab); refresh(); } } });
  document.addEventListener('change', async (e) => { const i = e.target; if (i.dataset.chg !== 'tell') return; i.disabled = true; const on = i.checked;
    try { if (on) { if (await TP.on(ask)) toast('Notifications are on'); else i.checked = false; } else { await TP.off(ask); toast('Notifications are off'); } } catch (x) { i.checked = !on; toast(x.message); } i.disabled = TP.state() === 'blocked'; if (TP.state() === 'blocked' && !talkTo) draw(); });
  document.addEventListener('input', (e) => { if (e.target.dataset.inp !== 'chat') return; drafts[chatId(cid, talkTo)] = e.target.value; if (!chatBusy) chatKey = ''; $('#mxErr').textContent = ''; boxSize(); });
  document.addEventListener('keydown', (e) => { if (e.target.dataset && e.target.dataset.inp === 'chat' && e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(hover: hover) and (pointer: fine)').matches) { e.preventDefault(); if (!$('.mx .msg-go').disabled) e.target.form.requestSubmit(); } });
  document.addEventListener('change', (e) => { if (e.target.dataset.chg === 'course') { cid = e.target.value; try { localStorage.setItem('lectern-course', cid); } catch (x) { /* storage blocked */ } W = X = V = null; list = null; talkTo = ''; said = null; refresh(); } if (e.target.dataset.chg === 'need') { const n = need(), v = Number(e.target.value); if (v > 0) { n[e.target.dataset.k] = v; try { localStorage.setItem(needKey, JSON.stringify(n)); } catch (x) { /* storage blocked */ } draw(); } }
    if (e.target.dataset.chg === 'crit' && e.target.value !== '') { $('#crits').innerHTML = critSets()[+e.target.value][1].map(([n, p]) => critHtml(n, p)).join(''); e.target.value = ''; critSum(); }
    if (e.target.name === 'vis') { const b = $('#dlg button.pri'), plan = e.target.value === 'plan'; $('#showAt').hidden = !plan; if (b && $('#dlg [name=text]')) b.textContent = plan ? 'Plan' : 'Send'; if (plan) $('#dlg [name=show]').focus(); }
    if (e.target.name === 'to') { const n = $$('#dlg [name=to]:checked').length; $('#toN').textContent = n ? plural(n, 'student') + ' chosen. Each gets a separate copy.' : 'Each student gets a separate copy and does not see the others.'; } });
  document.addEventListener('toggle', (e) => { const k = e.target.dataset && e.target.dataset.set; if (!k) return; const s = B.sets.find((x) => x.id === k); opened[k] = e.target.open; if (e.target.open && !e.target.querySelector('ul')) e.target.insertAdjacentHTML('beforeend', bankSet(s)); }, true);
  document.addEventListener('input', (e) => { if (e.target.dataset.inp === 'find') { find = e.target.value; $('#bankList').innerHTML = bankList(); e.target.form.dataset.hits = L.clean(find) && $('#bankList .bw') ? '1' : ''; } if (e.target.dataset.inp === 'words') wordNote(); if (e.target.name === 'cp') critSum(); if (e.target.name === 'part') sumParts(); if (e.target.dataset.inp === 'who') { const q = e.target.value.toLowerCase(); $$('#dlg .picklist > *').forEach((l) => { l.hidden = !l.dataset.n.includes(q); }); } });
  addEventListener('hashchange', () => { let k = location.hash.slice(1); if (k === 'exit-new') { k = 'exit'; tab = ''; start = true; history.replaceState(null, '', '#exit'); } if (!WP && k === 'words') { location.replace('words.html#words'); return; } if (TABS[k] && k !== tab) { tab = k; W = X = V = null; list = null; talkTo = ''; said = null; refresh(); } });
  refresh(); if (TP && !WP && window.LecternApi.online) TP.keep((fn, ...a) => (sessionStorage.getItem('lx_tt') || window.LecternStay.on() ? ask(fn, ...a) : Promise.reject(new Error('later'))));
})();
