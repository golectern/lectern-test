/* Lectern: riddles, rebus puzzles and class games.
   Remembers what each class has already done, so a random pick never repeats for them. */
(function () {
  'use strict';
  const L = window.Logic, X = window.ActData, KEY = 'lectern-activities-v1', CLASS = 'lectern-class-v1', EMBED = document.body.classList.contains('embed');
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const day = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's'), LEVEL = { 1: 'Easy', 2: 'Medium', 3: 'Hard' };
  const TEAM = ['#8b5cf6', '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#ec4899'];

  // ---------- saved data ----------
  const loadClass = () => { try { const r = localStorage.getItem(CLASS); return r ? L.checkData(JSON.parse(r)) : window.sampleData(); } catch (e) { return window.sampleData(); } };
  let D = loadClass();
  window.addEventListener('storage', (e) => { if (e.key === CLASS) D = loadClass(); });
  let A; try { A = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { A = {}; }
  ['used', 'own', 'edits', 'hidden', 'teams'].forEach((k) => { if (!A[k] || typeof A[k] !== 'object') A[k] = {}; });
  function save() { try { localStorage.setItem(KEY, JSON.stringify(A)); return true; } catch (e) { toast('This browser is full. Remove some of your own pictures.'); return false; } }
  { // the same course as on the other pages, or the one of the lesson that opened this
    let k = new URLSearchParams(location.search).get('course'); try { k = k || localStorage.getItem('lectern-course'); } catch (e) { /* storage blocked */ }
    const c = D.courses.find((x) => x.id === k); if (c && c.id !== A.course) { A.course = c.id; A.group = c.groups[0]; }
  }
  if (!D.courses.some((c) => c.id === A.course)) { A.course = D.ui.course && D.courses.some((c) => c.id === D.ui.course) ? D.ui.course : D.courses[0] ? D.courses[0].id : ''; A.group = D.ui.group || '*'; }
  const course = () => D.courses.find((c) => c.id === A.course), groups = () => (!course() ? ['*'] : A.group === '*' ? course().groups : [A.group]);
  const keys = () => groups().map((g) => A.course + '|' + g), cls = () => (course() ? course().name + (A.group === '*' ? '' : ' · ' + A.group) : 'No class');
  const usedOn = (id) => { for (const k of keys()) if (A.used[k] && A.used[k][id]) return A.used[k][id]; return ''; };
  function mark(id, on) { keys().forEach((k) => { const u = A.used[k] = A.used[k] || {}; if (on) u[id] = u[id] || day(); else delete u[id]; }); save(); }

  const KIND = {
    riddles: { name: 'Riddle', many: 'Riddles', sub: 'Show the riddle, give a hint, then show the answer', tag: ['Whole class', 'Phones'], icon: '<path d="M9 17h6M10 20h4M8.500 14a6 6 0 1 1 7 0c-.500.500-.500 1-.500 3H9c0-2 0-2.500-.500-3z"/>' },
    rebus: { name: 'Rebus puzzle', many: 'Rebus puzzles', sub: 'Pictures and letters that hide a word or saying', tag: ['Whole class', 'Phones'], icon: '<path d="M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM16.500 13v6M13.500 16h6"/>' },
    board: { name: 'Team board', many: 'Team board', sub: 'Teams choose numbered tiles and win points', tag: ['Groups'], icon: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9.300h16M4 14.700h16M9.300 4v16M14.700 4v16"/>' },
    dont: { name: 'Don\u2019t say it', many: 'Don\u2019t say it', sub: 'Describe the word without the forbidden words', tag: ['Groups', 'Speaking'], icon: '<path d="M4 5h16v11H9l-5 4zM9 8l6 5M15 8l-6 5"/>' },
    guess: { name: 'Hidden word', many: 'Hidden word', sub: 'Find the word letter by letter before the chances run out', tag: ['One student', 'Groups'], icon: '<path d="M4 17h3M10.500 17h3M17 17h3M5 6l1.500-2L8 6M11 12l1-3 1 3"/>' },
    scramble: { name: 'Mixed letters', many: 'Mixed letters', sub: 'Put the letters in order; the fastest wins', tag: ['One student', 'Groups', 'Phones'], icon: '<path d="M4 7h4l8 10h4M4 17h4l2-2.500M14 9.500 16 7h4M18 5l2 2-2 2M18 15l2 2-2 2"/>' },
    pairs: { name: 'Find the pairs', many: 'Find the pairs', sub: 'Remember the cards and match words with meanings', tag: ['One student', 'Groups'], icon: '<rect x="4" y="6" width="9" height="12" rx="1.500"/><path d="M15 6.500l4.500 1.200-2.800 10.500-3.700-1"/>' },
    talk: { name: 'Speaking card', many: 'Speaking cards', sub: 'Would you rather, one-minute talks, stories, opinions', tag: ['One student', 'Groups', 'Speaking'], icon: '<path d="M4 5h12v8H8l-4 3zM16 9h4v10l-3-2h-6v-2"/>' },
  };
  const ORDER = ['riddles', 'rebus', 'board', 'dont', 'guess', 'scramble', 'pairs', 'talk'], BANK = { guess: 'words', scramble: 'words' };
  const bankOf = (k) => BANK[k] || k, ic = (k) => '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + (KIND[k] ? KIND[k].icon : k) + '</svg>';
  const usedId = (k, id) => (k === 'scramble' ? 's' + id : id);             // Hidden word and Mixed letters keep separate records
  function items(k, all) {   // countries and languages belong to Mixed letters only
    const bank = bankOf(k);
    return X[bank].filter((x) => !x.only || x.only === k).map((x) => (A.edits[x.id] ? Object.assign({}, x, A.edits[x.id]) : x)).concat(A.own[bank] || []).filter((x) => all || !A.hidden[x.id]);
  }

  // ---------- drawing a rebus ----------
  const PAPER = ['#fff7e0', '#e8f3ff', '#eafaf0', '#fdeef4', '#f2eeff', '#fff0e8'], pic = (n) => (window.ActPics || {})[n] || '';
  function svg(draw, id) {
    const bg = PAPER[[...String(id || '')].reduce((n, c) => n + c.charCodeAt(0), 0) % PAPER.length];
    const turn = (d) => { const t = (d.r ? 'rotate(' + d.r + ' ' + d.x + ' ' + d.y + ')' : '') + (d.sy ? 'translate(0 ' + d.y * (1 - d.sy) + ') scale(1 ' + d.sy + ')' : '') + (d.flip ? 'translate(' + 2 * d.x + ' 0) scale(-1 1)' : ''); return t ? ' transform="' + t + '"' : ''; };
    const p = draw.map((d) => (d.p ? '<g' + turn(d) + '><svg x="' + (d.x - d.z / 2) + '" y="' + (d.y - d.z / 2) + '" width="' + d.z + '" height="' + d.z + '" viewBox="0 0 32 32">' + pic(d.p) + '</svg></g>' : d.line ? '<path d="M' + d.line[0] + ' ' + d.line[1] + 'L' + d.line[2] + ' ' + d.line[3] + '" stroke="#14141b" stroke-width="6" stroke-linecap="round"/>'
      : d.box ? '<rect x="' + d.box[0] + '" y="' + d.box[1] + '" width="' + d.box[2] + '" height="' + d.box[3] + '" fill="none" stroke="#14141b" stroke-width="6" rx="8"/>'
        : '<text x="' + d.x + '" y="' + d.y + '" font-size="' + d.z + '" font-weight="' + (d.w || 800) + '" fill="' + (d.c || '#14141b') + '" text-anchor="middle" dominant-baseline="central" xml:space="preserve"' + turn(d) + '>' + esc(d.s) + '</text>')).join('');
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" font-family="Inter, Arial, \'Segoe UI\', \'Noto Sans Arabic\', sans-serif"><rect width="640" height="360" rx="22" fill="' + bg + '"/>' + p + '</svg>';
  }
  const ownDraw = (lines) => { const z = Math.min(110, 240 / lines.length), longest = Math.max(...lines.map((s) => s.length), 1), f = Math.min(z, 900 / longest); return lines.map((s, i) => ({ s, x: 320, y: 180 + (i - (lines.length - 1) / 2) * z * 1.15, z: f })); };
  const rebusSvg = (x) => svg(x.draw || ownDraw(x.lines || [x.a]), x.id);
  const picture = (x) => (x.img ? '<img src="' + esc(x.img) + '" alt="Rebus puzzle">' : rebusSvg(x));

  // ---------- small pieces ----------
  let toastT, undoFn;
  function toast(m, undo) { undoFn = undo; const t = $('#toast'); t.innerHTML = '<span>' + esc(m) + '</span>' + (undo ? '<button data-act="undo">Undo</button>' : ''); t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), undo ? 6000 : 3500); }
  const beep = (f, ms) => { if (window.LecternTheme) window.LecternTheme.chime(f, ms); };
  function dialog(h) { const d = $('#dlg'); d.innerHTML = h; if (!d.open) d.showModal(); d.scrollTop = 0; }
  const closeDlg = () => { if ($('#dlg').open) $('#dlg').close(); };
  const seg = (name, val, opts) => '<div class="seg" role="group">' + opts.map((o) => '<button data-act="set" data-n="' + name + '" data-v="' + esc(o[0]) + '" class="' + (String(val) === String(o[0]) ? 'on' : '') + '" aria-pressed="' + (String(val) === String(o[0])) + '">' + esc(o[1]) + '</button>').join('') + '</div>';

  // ---------- screens ----------
  let view = 'hub', ui = { show: 'new', level: '0', topic: '', find: '', answers: '0' }, picks = [];
  function draw() {
    const c = course();
    $('#top').innerHTML = (EMBED ? '' : '<button class="btn icon menu" id="railBtn2" data-act="menu" aria-label="Open menu"><svg class="i" viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>') +
      (view === 'hub' ? '<h1>Activities</h1>' : '<button class="btn" data-act="hub">‹ All activities</button><h1>' + KIND[view].many + '</h1>') +
      '<div class="where"><label class="small muted big-only" for="aCourse">Class</label><select id="aCourse" data-chg="course">' + (c ? '' : '<option>No class</option>') + D.courses.map((x) => '<option value="' + esc(x.id) + '"' + (x.id === A.course ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('') + '</select>' +
      (c ? '<div class="seg" role="group" aria-label="Group">' + c.groups.concat('*').map((g) => '<button data-act="group" data-g="' + esc(g) + '" class="' + (g === A.group ? 'on' : '') + '" aria-pressed="' + (g === A.group) + '">' + (g === '*' ? 'All' : esc(g)) + '</button>').join('') + '</div>' : '') + '</div>' +
      (EMBED ? '<button class="btn" data-act="leave">Back to the lesson</button>' : '');
    $('#main').innerHTML = view === 'hub' ? hub() : list();
  }
  function left(k) { return items(k).filter((x) => !usedOn(usedId(k, x.id))).length; }
  function hub() {
    return '<div class="stack"><section class="hero"><div><h2>Something quick for ' + esc(cls()) + '?</h2><p>Lectern picks one this class has not seen yet.</p></div><div class="row"><button class="btn" data-act="random" data-k="riddles">Random riddle</button><button class="btn" data-act="random" data-k="rebus">Random rebus</button></div></section><section class="tiles rows">' + (EMBED ? '' : '<a class="tile" href="words.html">' + ic('<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11M9 8h6"/>') + '<b>Daily words</b><span class="small muted">Everyday and academic words, idioms, a word of the day, and your own word lists</span><span class="tags"><i>Whole class</i><i>Phones</i></span></a>') +
      ORDER.map((k) => '<button class="tile" data-act="open" data-k="' + k + '">' + ic(k) + '<b>' + KIND[k].many + '</b><span class="small muted">' + KIND[k].sub + '</span><span class="tags">' + KIND[k].tag.map((t) => '<i>' + t + '</i>').join('') + '</span>' + (k === 'board' ? '' : '<span class="small left">' + left(k) + ' new for this class</span>') + '</button>').join('') + '</section></div>';
  }
  const NAMES = ['Countries', 'Languages'], topicOk = (x) => !ui.topic || (ui.topic === '*words' ? !NAMES.includes(x.topic) : x.topic === ui.topic);
  function filtered() {
    const k = view, f = ui.find.toLowerCase();
    return items(k, ui.show === 'hidden').filter((x) => {
      const u = usedOn(usedId(k, x.id)), hid = A.hidden[x.id];
      return (ui.show === 'hidden' ? hid : ui.show === 'new' ? !u : ui.show === 'done' ? u : true) && (ui.level === '0' || !x.level || String(x.level) === ui.level) && topicOk(x) && (!f || ((x.q || '') + ' ' + (x.topic || '') + ' ' + (ui.answers === '1' || k === 'dont' ? x.a || '' : '')).toLowerCase().includes(f));
    });
  }
  function list() {
    const k = view, rows = filtered(), b = bankOf(k), topics = [...new Set(items(k).map((x) => x.topic).filter(Boolean))], secret = !['talk', 'pairs'].includes(k), phones = KIND[k].tag.includes('Phones');
    return '<div class="card stack"><div class="row between"><div class="row"><button class="btn pri" data-act="random" data-k="' + k + '"' + (left(k) ? '' : ' disabled') + '>Random new one</button>' +
      (picks.length ? '<button class="btn" data-act="show-picks">Show ' + picks.length + ' selected</button>' + (phones ? '<button class="btn" data-act="phone-picks">Send ' + picks.length + ' to phones</button>' : '') : '') + '</div><div class="row"><button class="btn" data-act="reset">Start again for this class</button>' + (k === 'pairs' ? '' : '<button class="btn" data-act="edit" data-id="">Add your own</button>') + (k === 'rebus' ? '<button class="btn" data-act="many">Add many pictures</button>' : '') + '</div></div>' +
      '<div class="row">' + seg('show', ui.show, [['new', 'New (' + items(k).filter((x) => topicOk(x) && !usedOn(usedId(k, x.id))).length + ')'], ['done', 'Done'], ['all', 'All'], ['hidden', 'Hidden']]) + (k === 'pairs' ? '' : seg('level', ui.level, [['0', 'Any level'], ['1', 'Easy'], ['2', 'Medium'], ['3', 'Hard']])) +
      (k === 'scramble' ? seg('topic', ui.topic, [['', 'Everything'], ['*words', 'Words'], ['Countries', 'Countries'], ['Languages', 'Languages']]) : topics.length > 1 && k !== 'pairs' ? '<select data-chg="topic" aria-label="Topic"><option value="">All topics</option>' + topics.map((t) => '<option' + (t === ui.topic ? ' selected' : '') + '>' + esc(t) + '</option>').join('') + '</select>' : '') + '<input type="search" data-inp="find" placeholder="Search" aria-label="Search" value="' + esc(ui.find) + '">' +
      (secret ? '<label class="chk"><input type="checkbox" data-chg="answers"' + (ui.answers === '1' ? ' checked' : '') + '> Show answers in this list</label>' : '') + '</div>' +
      '<ul class="acts">' + rows.map((x) => {
        const u = usedOn(usedId(k, x.id)), on = picks.includes(x.id), show = ui.answers === '1';
        const main = k === 'rebus' ? '<span class="mini">' + picture(x) + '</span>' : '<b dir="auto">' + esc(k === 'riddles' || k === 'talk' ? (k === 'talk' ? x.topic + ': ' : '') + x.q : k === 'pairs' ? x.topic : k === 'dont' ? (show ? x.a : 'Card ' + x.id.replace(/\D/g, '')) : x.hint) + '</b>';
        const ans = k === 'riddles' || k === 'rebus' || b === 'words' ? (show ? '<span class="ans" dir="auto">' + esc(x.a) + '</span>' : '') : k === 'dont' && show ? '<span class="ans">Not allowed: ' + esc(x.no.join(', ')) + '</span>' : k === 'pairs' ? '<span class="ans">' + x.list.length + ' pairs</span>' : '';
        return '<li>' + (['board', 'pairs', 'guess', 'dont', 'talk'].includes(k) ? '' : '<input type="checkbox" data-chg="tick" data-id="' + esc(x.id) + '" aria-label="Select"' + (on ? ' checked' : '') + '>') + '<div class="who">' + main + ans + '<span class="small">' + [x.level ? LEVEL[x.level] : '', k === 'talk' ? '' : x.topic, x.own ? 'Yours' : '', u ? 'Done ' + new Date(u + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : ''].filter(Boolean).map(esc).join(' · ') + '</span></div>' +
          '<div class="row acts-b"><button class="btn sm" data-act="show" data-id="' + esc(x.id) + '">' + (k === 'riddles' || k === 'rebus' || k === 'talk' ? 'Show' : 'Play') + '</button><button class="btn sm quiet" data-act="done" data-id="' + esc(x.id) + '">' + (u ? 'Mark as new' : 'Mark as done') + '</button>' + (k === 'pairs' ? '' : '<button class="btn sm quiet" data-act="edit" data-id="' + esc(x.id) + '">Edit</button>') + (x.own ? '<button class="btn sm quiet" data-act="remove" data-id="' + esc(x.id) + '">Delete</button>' : '<button class="btn sm quiet" data-act="hide" data-id="' + esc(x.id) + '">' + (A.hidden[x.id] ? 'Bring back' : 'Hide') + '</button>') + '</div></li>';
      }).join('') + '</ul>' + (rows.length ? '' : '<p class="empty">' + (ui.show === 'new' && !ui.find ? 'This class has done all of these. Press "Start again for this class", or add your own.' : 'Nothing here.') + '</p>') + '</div>';
  }

  // ---------- teams ----------
  const teamKey = () => A.course + '|' + A.group;
  const teams = () => (A.teams[teamKey()] = A.teams[teamKey()] || { on: false, turn: 0, list: [{ n: 'Team 1', s: 0 }, { n: 'Team 2', s: 0 }] });
  const madeToday = () => { D = loadClass(); const m = D.made[teamKey()]; return m && m.date === day() ? m.groups : null; };
  function teamBar(turns) {
    const T = teams(); if (!T.on) return '<button class="btn" data-act="teams">Teams and points</button>';
    return '<div class="teambar">' + T.list.map((x, i) => '<div class="team' + (turns && i === T.turn ? ' turn' : '') + '" style="--t:' + TEAM[i % 6] + '"><button class="pm" data-act="score" data-i="' + i + '" data-n="-1" aria-label="Minus one for ' + esc(x.n) + '">−</button><span class="tn"><b dir="auto">' + esc(x.n) + '</b><output>' + x.s + '</output></span><button class="pm" data-act="score" data-i="' + i + '" data-n="1" aria-label="Plus one for ' + esc(x.n) + '">+</button></div>').join('') + '<button class="btn icon" data-act="teams" aria-label="Change teams"><svg class="i" viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg></button></div>';
  }
  function teamsDlg() {
    const T = teams(), m = madeToday();
    dialog('<form data-form="teams"><h2>Teams and points</h2><label class="f">Number of teams<select name="n" data-chg="team-n">' + [2, 3, 4, 5, 6].map((n) => '<option' + (n === T.list.length ? ' selected' : '') + '>' + n + '</option>').join('') + '</select></label><div id="tNames" class="stack" style="gap:8px">' + names(T.list) + '</div>' +
      (m && m.length >= 2 ? '<p class="small muted">You made ' + plural(m.length, 'group') + ' today. <button type="button" class="btn sm" data-act="use-groups">Use today\u2019s groups</button></p>' : '') +
      '<label class="chk"><input type="checkbox" name="zero"> Set all points to zero</label><div class="row between"><button type="button" class="btn" data-act="teams-off">No teams</button><button class="btn pri">Use these teams</button></div></form>');
  }
  const names = (l) => l.map((x, i) => '<input type="text" name="t' + i + '" dir="auto" maxlength="24" value="' + esc(x.n) + '" aria-label="Name of team ' + (i + 1) + '"' + (x.g !== undefined ? ' data-g="' + x.g + '"' : '') + ' style="border-left:6px solid ' + TEAM[i % 6] + '!important">').join('');
  function winners() {
    const T = teams(), top = Math.max(...T.list.map((x) => x.s)), w = T.list.filter((x) => x.s === top), m = madeToday();
    const ids = m ? w.filter((x) => x.g !== undefined && m[x.g]).flatMap((x) => m[x.g]) : [];
    return { w, ids, top };
  }

  // ---------- the big screen ----------
  const TMR = window.LecternTimer; let tmStamp = 0;
  setInterval(() => {
    if (!P) return; const v = TMR.view(), s = v ? 1 : 0; if (s !== tmStamp) { tmStamp = s; stage(); }
    const e = $('#tclock'); if (e && v) { const d = v.mode === 'down'; e.textContent = d && v.left <= 0 ? 'Time is up' : TMR.text(v.left, d); e.classList.toggle('low', d && v.left <= 10); }
  }, 200);
  window.addEventListener('message', (e) => {   // the phone remote, through the lesson behind this page
    if (!EMBED || e.source !== parent || !P || !e.data) return;
    if (e.data.lectern === 'hint' && P.x && P.x.hint && !P.step && answerable(P.k)) ACT.hint();
    if (e.data.lectern === 'next') { if (answerable(P.k)) { if (P.step) next(); else ACT.answer(); } else if (P.k === 'talk') next(); }
  });
  let P = null, tick = null;
  const play = $('#play');
  function openPlay(p) { P = Object.assign({ step: 0, left: null }, p); closeDlg(); play.hidden = false; document.body.classList.add('playing'); stage(); if (!EMBED && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {}); }
  function closePlay() { stopTimer(); P = null; play.hidden = true; document.body.classList.remove('playing'); if (document.fullscreenElement && !EMBED) document.exitFullscreen().catch(() => {}); draw(); }
  function stopTimer() { clearInterval(tick); tick = null; if (P) P.left = null; }
  function startTimer(sec, done) {
    clearInterval(tick); P.left = sec; P.end = Date.now() + sec * 1000;
    tick = setInterval(() => { if (!P) return clearInterval(tick); P.left = Math.max(0, Math.ceil((P.end - Date.now()) / 1000)); const e = $('#clock'); if (e) { e.textContent = clock(P.left); e.classList.toggle('low', P.left <= 5); } if (P.left <= 0) { clearInterval(tick); tick = null; beep(330, 500); if (done) done(); } }, 250);
    stage();
  }
  const clock = (s) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  function randomOf(k, not) { const pool = items(k).filter((x) => !usedOn(usedId(k, x.id)) && x.id !== not && (view !== k || ui.level === '0' || String(x.level) === ui.level) && (view !== k || topicOk(x))); return pool.length ? pool[L.rand(pool.length)] : null; }
  const find = (k, id) => items(k, true).find((x) => x.id === id);

  function start(k, x, queue) {
    if (k === 'board') return boardDlg();
    if (!x) return toast('This class has done all of these. Choose "Start again for this class" in the list.');
    mark(usedId(k, x.id), true);
    const p = { k, x, queue: queue || null };
    if (k === 'guess') Object.assign(p, { got: [], bad: [] });
    if (k === 'scramble') { let s; let n = 0; do { s = L.shuffle([...x.a]).join(''); } while (s === x.a && ++n < 20); p.mix = s; }
    if (k === 'dont') Object.assign(p, { ready: false, got: 0, seen: 1 });
    if (k === 'pairs') { const chosen = L.shuffle(x.list).slice(0, 8); p.cards = L.shuffle(chosen.flatMap((y, i) => [{ i, s: y[0] }, { i, s: y[1] }])); p.open = []; p.found = []; }
    openPlay(p);
  }
  function next() {
    const k = P.k; stopTimer(); if (P.tm) TMR.clear();
    if (P.queue) { const q = P.queue.slice(1); if (q.length) return start(k, find(k, q[0]), q); toast('That was the last one you selected.'); return closePlay(); }
    const x = randomOf(k, P.x.id); if (!x) { toast('This class has now done all of these.'); return closePlay(); }
    start(k, x);
  }
  const answerable = (k) => ['riddles', 'rebus', 'scramble'].includes(k);
  function head() {
    return '<div class="phead"><span class="chip">' + KIND[P.k].name + (P.k === 'scramble' && P.x.topic === 'Countries' ? ' · A country' : P.k === 'scramble' && P.x.topic === 'Languages' ? ' · A language' : '') + (P.x && P.x.level ? ' · ' + LEVEL[P.x.level] : '') + '</span>' + (P.left !== null ? '<output class="clock" id="clock">' + clock(P.left) + '</output>' : TMR.view() ? '<button class="clock" id="tclock" data-act="timer-open" aria-label="Change the timer"></button>' : '') + '<div class="row">' + (P.k !== 'dont' ? '<button class="btn" data-act="timer" data-s="30">30 s</button><button class="btn" data-act="timer" data-s="60">1 min</button><button class="btn" data-act="timer" data-s="120">2 min</button><button class="btn" data-act="timer-open">Timer…</button>' : '') + '<button class="btn icon" data-act="close-play" aria-label="Close"><svg class="i" viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg></button></div></div>';
  }
  function stage() {
    const x = P.x, k = P.k; let mid = '', foot = '';
    const nextB = '<button class="btn" data-act="next">' + (P.queue ? (P.queue.length > 1 ? 'Next (' + (P.queue.length - 1) + ' left)' : 'Finish') : 'Another one') + '</button>';
    if (answerable(k)) {
      mid = (k === 'riddles' ? '<p class="ask" dir="auto">' + esc(x.q) + '</p>' : k === 'rebus' ? '<div class="pic">' + picture(x) + '</div>' : '<div class="letters">' + [...P.mix].map((c) => '<span>' + esc(c) + '</span>').join('') + '</div>') +
        '<p class="hintline" dir="auto">' + (P.hint && x.hint ? esc(x.hint) : '&nbsp;') + '</p><div aria-live="polite" class="answer' + (P.step ? ' on' : '') + '" dir="auto">' + (P.step ? esc(x.a) : '') + '</div>';
      foot = (x.hint && !P.hint && !P.step ? '<button class="btn" data-act="hint">Hint</button>' : '') + (P.step ? '' : '<button class="btn pri" data-act="answer">Show the answer</button><button class="btn" data-act="phones">Answer on phones</button>') + nextB;
    } else if (k === 'talk') {
      mid = '<p class="kicker">' + esc(x.topic) + '</p><p class="ask" dir="auto">' + esc(x.q) + '</p>'; foot = nextB;
    } else if (k === 'guess') {
      const won = [...x.a].every((c) => P.got.includes(c)), lost = P.bad.length >= 7;
      mid = '<p class="kicker">' + (P.hint ? esc(x.hint) : esc(x.topic || '') + ' · ' + x.a.length + ' letters') + '</p><div class="blanks">' + [...x.a].map((c) => '<span class="' + (P.got.includes(c) ? 'on' : lost ? 'miss' : '') + '">' + (P.got.includes(c) || lost ? esc(c) : '') + '</span>').join('') + '</div><p class="hintline">' + (won ? 'Well done!' : lost ? 'No chances left. The word was "' + esc(x.a) + '".' : plural(7 - P.bad.length, 'chance') + ' left') + '</p><div class="keys">' + 'abcdefghijklmnopqrstuvwxyz'.split('').map((c) => '<button data-act="letter" data-c="' + c + '" class="' + (P.got.includes(c) ? 'yes' : P.bad.includes(c) ? 'no' : '') + '"' + (won || lost || P.got.includes(c) || P.bad.includes(c) ? ' disabled' : '') + '>' + c + '</button>').join('') + '</div>';
      foot = (P.hint || won || lost ? '' : '<button class="btn" data-act="hint">Show the clue</button>') + nextB;
    } else if (k === 'dont') {
      const T = teams();
      mid = !P.ready ? '<p class="ask">' + (P.over ? 'Time! ' + plural(P.got, 'word') + '.' : 'One student faces the screen. The team turns around.') + '</p><p class="hintline">' + (P.over ? (T.on ? 'Next: ' + esc(T.list[T.turn].n) : 'Next team, get ready.') : 'Describe the word. Do not say it, and do not say the words in red.') + '</p>'
        : '<p class="ask">' + esc(x.a) + '</p><div class="nos">' + x.no.map((n) => '<span>' + esc(n) + '</span>').join('') + '</div>';
      foot = !P.ready ? '<button class="btn pri" data-act="go60">Start 1 minute</button>' : '<button class="btn pri" data-act="correct">Correct</button><button class="btn" data-act="skip">Skip</button>';
    } else if (k === 'pairs') {
      const done = P.found.length * 2 === P.cards.length;
      mid = '<p class="kicker">' + esc(x.topic) + (done ? ' · all found!' : '') + '</p><div class="cards">' + P.cards.map((c, i) => { const f = P.found.includes(c.i), o = f || P.open.includes(i); return '<button data-act="card" data-i="' + i + '" class="' + (f ? 'found' : o ? 'open' : '') + '"' + (o ? ' disabled' : '') + ' aria-label="' + (o ? esc(c.s) : 'Card ' + (i + 1)) + '">' + (o ? esc(c.s) : i + 1) + '</button>'; }).join('') + '</div>'; foot = '<button class="btn" data-act="again">Play again</button>' + nextB;
    } else if (k === 'board') {
      const open = P.at !== null && P.tiles[P.at], done = P.tiles.every((t) => t.done);
      if (open) {
        mid = open.power ? '<p class="kicker">Surprise</p><p class="ask">' + esc(open.power.text) + '</p>' : '<p class="kicker">' + open.pts + ' points · ' + esc(teams().list[teams().turn].n) + '</p>' + (open.q.draw || open.q.img || open.q.lines ? '<div class="pic">' + picture(open.q) + '</div>' : '<p class="ask' + (open.q.opts || open.q.pic ? ' mid' : '') + '" dir="auto">' + esc(open.q.q) + '</p>' + (open.q.pic ? '<div class="pic"><img src="' + esc(open.q.pic) + '" alt=""></div>' : '') + (open.q.opts ? '<ol class="bopts">' + open.q.opts.map((o) => '<li dir="auto">' + esc(o) + '</li>').join('') + '</ol>' : '')) + '<div class="answer' + (P.step ? ' on' : '') + '" dir="auto">' + (P.step ? esc(open.q.a) : '') + '</div>';
        foot = open.power ? '<button class="btn pri" data-act="b-power">Continue</button>' : !P.step ? '<button class="btn pri" data-act="answer">Show the answer</button>' : '<button class="btn pri" data-act="b-win" data-ok="1">Correct: +' + open.pts + '</button><button class="btn" data-act="b-win" data-ok="">Not correct</button>' + (teams().list.length > 1 ? '<button class="btn" data-act="b-steal">Another team answered</button>' : '');
      } else if (done) { const w = winners(); mid = '<p class="kicker">Game over</p><p class="ask">' + (w.w.length > 1 ? 'A draw: ' : 'Winner: ') + esc(w.w.map((x2) => x2.n).join(' and ')) + '</p><p class="hintline">' + w.top + ' points</p>'; foot = (w.ids.length && !P.paid ? '<button class="btn pri" data-act="b-pay">Give the winners +1 participation</button>' : '') + '<button class="btn" data-act="open-board">New game</button>'; }
      else { mid = '<div class="tilesb" style="--n:' + P.cols + '">' + P.tiles.map((t, i) => '<button data-act="b-open" data-i="' + i + '"' + (t.done ? ' disabled' : '') + '>' + (t.done ? '' : i + 1) + '</button>').join('') + '</div>'; foot = '<span class="chip">' + esc(teams().list[teams().turn].n) + ' chooses a number</span>'; }
    }
    play.innerHTML = head() + '<div class="pmid ' + k + '">' + mid + '</div><div class="pfoot">' + foot + '</div>' + '<div class="pteams">' + (k === 'dont' ? '' : '<button class="btn" data-act="who">Pick a student</button>' + (P.who ? '<span class="chip who-chip" dir="auto">' + esc(P.who) + '</span>' : '')) + teamBar(k === 'board' || k === 'dont') + '</div>';
  }

  // ---------- team board ----------
  async function boardDlg() {
    dialog('<form data-form="board"><h2>Team board</h2><p class="muted">Teams take turns to choose a number. Only questions this class has not done are used.</p><label class="f">Questions<select name="src"><option value="mix">Riddles and rebus puzzles</option><option value="riddles">Riddles</option><option value="rebus">Rebus puzzles</option><option value="words">Vocabulary: guess the word</option></select></label><label class="f">Number of tiles<select name="n"><option>9</option><option selected>12</option><option>16</option><option>20</option></select></label><label class="chk"><input type="checkbox" name="power" checked> Surprise tiles (bonus points, swap, lose a turn)</label><p class="err" role="alert" style="color:var(--bad)"></p><div class="row between"><button type="button" class="btn" data-act="dlg-close">Cancel</button><button class="btn pri">Start</button></div></form>');
    try {   // your own quizzes can also be played
      const t = await window.LecternSync.signIn(); if (!t) return;
      const q = (await window.LecternApi.call('teacherQuizzes', t)).quizzes.filter((x) => x.course === A.course && !x.archived && x.count), s = $('#dlg select[name=src]');
      if (s) q.forEach((x) => { const o = document.createElement('option'); o.value = 'quiz:' + x.quizId; o.textContent = 'Your quiz: ' + x.title; s.append(o); });
    } catch (e) { /* the other sources still work */ }
  }
  async function boardStart(f) {
    const src = f.src.value, n = +f.n.value; let qs = [];
    const fresh = (b) => items(b).filter((x) => !usedOn(x.id));
    if (src.startsWith('quiz:')) {
      const d = await window.LecternApi.call('teacherQuestions', await window.LecternSync.signIn(), src.slice(5));
      qs = d.questions.filter((q) => ['mcq', 'short'].includes(q.type)).map((q) => ({ q: q.prompt, img: q.image || '', opts: q.type === 'mcq' ? ['A', 'B', 'C', 'D', 'E', 'F'].filter((k) => q.options[k]).map((k) => q.options[k]) : null, a: q.type === 'mcq' ? q.options[q.answer] : q.answer }));
      qs.forEach((q) => { if (q.img) { q.pic = q.img; delete q.img; } });
    } else if (src === 'words') qs = fresh('words').map((x) => ({ id: x.id, level: x.level, q: x.hint + ' (' + x.a.length + ' letters)', a: x.a }));
    else qs = (src === 'mix' ? fresh('riddles').concat(fresh('rebus')) : fresh(src)).slice();
    const powers = f.power.checked ? Math.max(1, Math.floor(n / 6)) : 0; qs = L.shuffle(qs).slice(0, n - powers);
    if (qs.length < 4) { const e = $('#dlg .err'); if (e) e.textContent = 'There are not enough new questions here. Choose another source, or press "Start again for this class" in its list.'; return; }
    const T = teams(); T.on = true; T.turn = 0; T.list.forEach((x) => { x.s = 0; }); save();
    const PW = [{ t: 'bonus', text: 'Bonus! Your team gets 20 points.' }, { t: 'swap', text: 'Swap! Change points with the best other team.' }, { t: 'lose', text: 'Oh no! Your team loses 10 points.' }, { t: 'all', text: 'Everybody wins 10 points!' }];
    const tiles = L.shuffle(qs.map((q) => ({ q, pts: (q.level || 2) * 10 })).concat(L.shuffle(PW).slice(0, powers).map((p) => ({ power: p }))));
    openPlay({ k: 'board', tiles, at: null, cols: tiles.length <= 9 ? 3 : tiles.length <= 16 ? 4 : 5 });
  }
  function turn() { const T = teams(); T.turn = (T.turn + 1) % T.list.length; P.tiles[P.at].done = true; P.at = null; P.step = 0; stopTimer(); save(); stage(); }

  // ---------- phones ----------
  const accepts = (x) => { const s = new Set(); [x.a].concat((x.ok || '').split('|')).forEach((v) => { v = String(v).trim(); if (!v) return; const w = v.replace(/["“”.?!]/g, '').trim(); s.add(w); const c = w.replace(/^(a|an|the|your|my|it's|its)\s+/i, ''); s.add(c); if (/^the letter /i.test(w)) s.add(w.slice(11)); ['a ', 'an ', 'the '].forEach((p) => s.add(p + c)); }); return [...s].join('; '); };
  function toPhones(k, list) {
    const qs = list.map((x, i) => ({ id: 'a' + i + '_' + x.id, type: 'open', text: k === 'riddles' ? x.q : k === 'rebus' ? 'What does this puzzle say?' : 'Put the letters in order' + (x.topic === 'Countries' ? ' (a country): ' : x.topic === 'Languages' ? ' (a language): ' : ': ') + L.shuffle([...x.a]).join(' ').toUpperCase(), image: k === 'rebus' ? x.img || 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(rebusSvg(x)) : '', options: [], correct: 0, time: 60, points: 1000, scoring: x.a.length > 40 ? 'manual' : 'auto', speedBonus: true, source: '', accept: x.a.length > 40 ? '' : accepts(x) }));
    list.forEach((x) => mark(usedId(k, x.id), true));
    dialog('<form data-form="phones"><h2>Answer on phones</h2><p>Students who joined the live class type their answers. Fast correct answers win more points.</p><label class="f">Play as<select name="teams"><option value="0">Individuals</option><option value="2">2 teams</option><option value="3">3 teams</option><option value="4">4 teams</option></select></label><div class="row between"><button type="button" class="btn" data-act="dlg-close">Cancel</button><button class="btn pri">Send</button></div></form>');
    toPhones.quiz = { id: 'z_act', course: A.course || '', title: KIND[k].many, subject: '', exam: false, questions: qs };
  }

  // ---------- your own items ----------
  let newImg = '';
  function editDlg(id) {
    const k = view, b = bankOf(k), x = id ? find(k, id) : { level: 2, topic: '', q: '', a: '', hint: '', no: [], lines: [] }; newImg = x.img || '';
    const fld = (n, t, v, area) => '<label class="f">' + t + (area ? '<textarea name="' + n + '" dir="auto" rows="3" style="min-height:80px">' + esc(v) + '</textarea>' : '<input type="text" name="' + n + '" dir="auto" value="' + esc(v) + '">') + '</label>';
    dialog('<form data-form="own" data-id="' + esc(id) + '"><h2>' + (id ? 'Edit' : 'Add your own') + '</h2>' +
      (k === 'riddles' ? fld('q', 'Riddle', x.q, 1) + fld('a', 'Answer', x.a) + fld('ok', 'Other correct answers, separated by | (for phones)', x.ok || '') + fld('hint', 'Hint (optional)', x.hint) : '') +
      (k === 'rebus' ? (x.draw ? '<p class="muted small">The drawing stays the same. You can change the answer and the hint.</p>' : fld('lines', 'Puzzle text or emojis, one line under another', (x.lines || []).join('\n'), 1) + '<div class="row"><button type="button" class="btn" data-act="pick-img">Or use a picture</button><span class="small muted" id="imgInfo">' + (newImg ? 'Picture added' : 'No picture') + '</span></div>') + fld('a', 'Answer', x.a) + fld('ok', 'Other correct answers, separated by | (for phones)', x.ok || '') + fld('hint', 'Hint (optional)', x.hint) : '') +
      (b === 'words' ? fld('a', 'Word (letters only)', x.a) + fld('hint', 'Clue', x.hint) : '') + (k === 'dont' ? fld('a', 'Word to describe', x.a) + fld('no', 'Forbidden words, separated by commas', x.no.join(', ')) : '') + (k === 'talk' ? fld('topic', 'Type of card', x.topic || 'One-minute talk') + fld('q', 'Card', x.q, 1) : fld('topic', 'Topic (optional)', x.topic || '')) +
      '<label class="f">Level<select name="level">' + [1, 2, 3].map((n) => '<option value="' + n + '"' + (n === x.level ? ' selected' : '') + '>' + LEVEL[n] + '</option>').join('') + '</select></label><p class="err" role="alert" style="color:var(--bad)"></p><div class="row between"><div>' + (id && A.edits[id] ? '<button type="button" class="btn" data-act="original" data-id="' + esc(id) + '">Back to the original</button>' : '') + '</div><div class="row"><button type="button" class="btn" data-act="dlg-close">Cancel</button><button class="btn pri">Save</button></div></div></form>');
  }
  const FORM = {
    teams(f) { const T = teams(), old = T.list; T.list = []; for (let i = 0; i < 6; i++) { const e = f['t' + i]; if (!e) break; const o = { n: e.value.trim() || 'Team ' + (i + 1), s: f.zero.checked ? 0 : (old[i] || { s: 0 }).s }; if (e.dataset.g !== undefined) o.g = +e.dataset.g; T.list.push(o); } T.on = true; T.turn = T.turn % T.list.length; save(); closeDlg(); if (P) stage(); },
    board(f) { boardStart(f).catch((e) => { const x = $('#dlg .err'); if (x) x.textContent = e.message; }); },
    phones(f) {
      const q = Object.assign(toPhones.quiz, { teams: +f.teams.value }); closeDlg();
      if (EMBED) { parent.postMessage({ lectern: 'quiz', quiz: q }, '*'); if (P) closePlay(); } else { try { sessionStorage.setItem('lectern-act-quiz', JSON.stringify(q)); } catch (e) { return toast('This browser is blocking storage.'); } location.href = 'live/index.html#/present/l_act'; }
    },
    own(f, d) {
      const k = view, b = bankOf(k), v = {}, err = $('#dlg .err'), old = d.id ? find(k, d.id) : null;
      ['q', 'a', 'ok', 'hint', 'topic'].forEach((n) => { if (f[n]) v[n] = f[n].value.trim(); }); v.level = +f.level.value;
      if (f.no) v.no = f.no.value.split(/[,،]/).map((s) => s.trim()).filter(Boolean).slice(0, 6);
      if (f.lines) { v.lines = f.lines.value.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 5); v.img = newImg; }
      if (b === 'words') v.a = v.a.toLowerCase();
      const bad = k === 'talk' ? !v.q : !v.a || (k === 'riddles' && !v.q) || (b === 'words' && (!/^[a-z]{3,16}$/.test(v.a) || !v.hint)) || (k === 'dont' && v.no.length < 2) || (f.lines && !v.lines.length && !v.img);
      if (bad) { err.textContent = b === 'words' ? 'Write one word with 3 to 16 English letters, and a clue.' : k === 'dont' ? 'Write the word and at least two forbidden words.' : 'Please fill in the puzzle and its answer.'; return; }
      if (old && !old.own) A.edits[d.id] = v; else if (old) Object.assign((A.own[b] || []).find((x) => x.id === d.id), v); else (A.own[b] = A.own[b] || []).push(Object.assign({ id: 'o' + Date.now().toString(36), own: true }, v));
      if (save()) { closeDlg(); draw(); toast('Saved'); }
    },
  };
  const reset = { fn: null };
  const ACT = {
    menu() { $('#rail').classList.add('open'); $('#shade').classList.add('open'); }, hub() { view = 'hub'; picks = []; draw(); }, leave() { parent.postMessage({ lectern: 'close' }, '*'); },
    group(d) { A.group = d.g; picks = []; save(); draw(); }, undo() { $('#toast').classList.remove('show'); if (undoFn) undoFn(); undoFn = null; }, 'dlg-close': closeDlg,
    open(d) { if (d.k === 'board') return boardDlg(); view = d.k; picks = []; ui = { show: 'new', level: '0', topic: '', find: '', answers: '0' }; draw(); scrollTo(0, 0); }, 'open-board'() { boardDlg(); },
    set(d) { ui[d.n] = d.v; draw(); }, random(d) { start(d.k, randomOf(d.k)); }, show(d) { start(view, find(view, d.id)); },
    'show-picks'() { const q = picks.slice(); picks = []; start(view, find(view, q[0]), q); }, 'phone-picks'() { toPhones(view, picks.map((id) => find(view, id))); picks = []; },
    done(d) { const id = usedId(view, d.id); mark(id, !usedOn(id)); draw(); },
    hide(d) { if (A.hidden[d.id]) delete A.hidden[d.id]; else A.hidden[d.id] = 1; save(); draw(); }, edit(d) { editDlg(d.id); },
    remove(d) { const b = bankOf(view), before = JSON.stringify(A); A.own[b] = A.own[b].filter((x) => x.id !== d.id); save(); draw(); toast('Deleted', () => { A = JSON.parse(before); save(); draw(); }); },
    original(d) { delete A.edits[d.id]; save(); closeDlg(); draw(); },
    reset() { const before = JSON.stringify(A), k = view, ids = items(k, true).map((x) => usedId(k, x.id)); keys().forEach((c) => { if (A.used[c]) ids.forEach((id) => delete A.used[c][id]); }); save(); draw(); toast(KIND[k].many + ' are new again for this class', () => { A = JSON.parse(before); save(); draw(); }); },
    many() { dialog('<div class="stack"><h2>Add many pictures</h2><p>Use this for puzzles you downloaded. Each picture becomes one puzzle, and the <b>file name becomes its answer</b>: <code>piece of cake.png</code> gives the answer "piece of cake".</p><p class="muted small">Use pictures that are free to use in class. You can correct an answer later with Edit.</p><div class="row between"><button class="btn" data-act="dlg-close">Cancel</button><button class="btn pri" data-act="many-go">Choose pictures</button></div></div>'); },
    'many-go'() { closeDlg(); $('#files').value = ''; $('#files').click(); },
    'pick-img'() { $('#file').value = ''; $('#file').click(); },
    teams: teamsDlg, 'teams-off'() { teams().on = false; save(); closeDlg(); if (P) stage(); },
    'use-groups'() { const m = madeToday(); $('#dlg select[name=n]').value = Math.min(6, m.length); $('#tNames').innerHTML = names(m.slice(0, 6).map((g, i) => ({ n: 'Group ' + (i + 1), g: i }))); },
    score(d) { const t = teams().list[+d.i]; t.s += +d.n; beep(d.n > 0 ? 660 : 300, 90); save(); stage(); },
    'close-play': closePlay, next, hint() { P.hint = true; stage(); }, answer() { P.step = 1; stopTimer(); if (P.tm) { P.tm = false; TMR.clear(); } beep(784, 220); stage(); }, phones() { const k = P.k, x = P.x; toPhones(k, [x]); },
    timer(d) { P.tm = true; TMR.start(+d.s); }, 'timer-open'() { TMR.open(); }, who() { D = loadClass(); const m = (D.att[A.course] || {})[day()] || {}, l = (D.students[A.course] || []).filter((s) => (A.group === '*' || s.group === A.group) && L.isHere(m[s.id])); if (!l.length) return toast('There are no students marked here in this class today.'); const ck = teamKey() + '|' + day(), c = A.called && A.called.k === ck ? A.called : (A.called = { k: ck, ids: [] }); let free = l.filter((s) => !c.ids.includes(s.id)); if (!free.length) { c.ids = []; free = l; } const s = free[L.rand(free.length)]; c.ids.push(s.id); save(); P.who = s.name; beep(660, 120); stage(); },
    letter(d) { if (!P || P.k !== 'guess' || P.got.includes(d.c) || P.bad.includes(d.c)) return; const ok = P.x.a.includes(d.c); (ok ? P.got : P.bad).push(d.c); beep(ok ? 660 : 240, 90); stage(); },
    go60() { P.ready = true; P.over = false; P.got = 0; startTimer(60, () => { P.ready = false; P.over = true; P.left = null; const T = teams(); if (T.on) { T.turn = (T.turn + 1) % T.list.length; save(); } const x = randomOf('dont', P.x.id); if (x) { P.x = x; mark(x.id, true); } stage(); }); },
    correct() { P.got++; const T = teams(); if (T.on) { T.list[T.turn].s++; save(); } beep(784, 120); ACT.skip(); }, skip() { const x = randomOf('dont', P.x.id); if (!x) { toast('This class has now done all the cards.'); return closePlay(); } P.x = x; mark(x.id, true); stage(); },
    card(d) { if (P.wait) return; const i = +d.i; P.open.push(i); if (P.open.length === 2) { const [a, b] = P.open; if (P.cards[a].i === P.cards[b].i) { P.found.push(P.cards[a].i); P.open = []; beep(784, 160); } else { P.wait = true; const me = P; setTimeout(() => { if (P !== me) return; P.open = []; P.wait = false; stage(); }, 1300); } } stage(); },
    again() { start(P.k, P.x); }, 'b-open'(d) { P.at = +d.i; P.step = 0; const q = P.tiles[P.at].q; if (q && q.id) mark(q.id, true); stage(); },
    'b-win'(d) { if (d.ok) { teams().list[teams().turn].s += P.tiles[P.at].pts; beep(880, 200); } turn(); },
    'b-steal'() { const T = teams(); dialog('<div class="stack"><h2>Which team answered?</h2><div class="row">' + T.list.map((x, i) => (i === T.turn ? '' : '<button class="btn" data-act="b-give" data-i="' + i + '">' + esc(x.n) + '</button>')).join('') + '</div></div>'); },
    'b-give'(d) { closeDlg(); teams().list[+d.i].s += P.tiles[P.at].pts; turn(); },
    'b-power'() { const T = teams(), me = T.list[T.turn], p = P.tiles[P.at].power.t; if (p === 'bonus') me.s += 20; if (p === 'lose') me.s -= 10; if (p === 'all') T.list.forEach((x) => { x.s += 10; }); if (p === 'swap') { const o = T.list.filter((x) => x !== me).sort((a, b) => b.s - a.s)[0]; if (o) [me.s, o.s] = [o.s, me.s]; } turn(); },
    'b-pay'() { const ids = winners().ids; try { const d = JSON.parse(localStorage.getItem(CLASS)), c = d.pts[A.course] = d.pts[A.course] || {}, t = c[day()] = c[day()] || {}; ids.forEach((id) => { t[id] = (t[id] || 0) + 1; }); localStorage.setItem(CLASS, JSON.stringify(d)); P.paid = true; toast('+1 point for ' + plural(ids.length, 'student')); stage(); } catch (e) { toast('The points could not be saved.'); } },
  };
  const CHG = {
    course(e) { A.course = e.value; A.group = course().groups[0]; picks = []; try { localStorage.setItem('lectern-course', A.course); } catch (x) { /* storage blocked */ } save(); draw(); }, topic(e) { ui.topic = e.value; draw(); }, answers(e) { ui.answers = e.checked ? '1' : '0'; draw(); },
    tick(e) { const id = e.dataset.id; picks = e.checked ? picks.concat(id) : picks.filter((x) => x !== id); const y = scrollY; draw(); scrollTo(0, y); }, 'team-n'(e) { const l = teams().list; $('#tNames').innerHTML = names(Array.from({ length: +e.value }, (_, i) => l[i] || { n: 'Team ' + (i + 1) })); },
  };
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && !b.disabled && ACT[b.dataset.act]) ACT[b.dataset.act](b.dataset); });
  document.addEventListener('change', (e) => { const k = e.target.dataset.chg; if (k && CHG[k]) CHG[k](e.target); });
  document.addEventListener('submit', (e) => { e.preventDefault(); FORM[e.target.dataset.form](e.target.elements, e.target.dataset); });
  document.addEventListener('input', (e) => { if (e.target.dataset.inp !== 'find') return; ui.find = e.target.value; const p = e.target.selectionStart; draw(); const n = $('[data-inp=find]'); n.focus(); n.setSelectionRange(p, p); });
  $('#files').addEventListener('change', async (e) => {
    const list = [...e.target.files], own = A.own.rebus = A.own.rebus || []; let n = 0, same = 0, bad = 0;
    for (const f of list) {
      const a = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/^\s*\d+[.)]?\s+/, '').trim(), key = a.toLowerCase();
      if (!a || items('rebus', true).some((x) => String(x.a).toLowerCase() === key)) { same++; continue; }
      try { own.push({ id: 'o' + Date.now().toString(36) + n, own: true, level: 2, topic: 'My pictures', a: a[0].toUpperCase() + a.slice(1), hint: '', ok: '', lines: [], img: await shrink(f, 640, 0.72) }); } catch (x) { bad++; continue; }
      try { localStorage.setItem(KEY, JSON.stringify(A)); n++; } catch (x) { own.pop(); save(); toast(plural(n, 'puzzle') + ' added. This browser has no more space for pictures.'); return draw(); }
    }
    draw(); toast(plural(n, 'puzzle') + ' added' + (same ? ', ' + same + ' already there' : '') + (bad ? ', ' + bad + ' could not be read' : ''));
  });
  async function shrink(f, max, q) {
    const u = URL.createObjectURL(f);
    try { const i = new Image(); i.src = u; await i.decode(); const s = Math.min(1, max / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(i.naturalWidth * s); c.height = Math.round(i.naturalHeight * s); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(i, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', q); } finally { URL.revokeObjectURL(u); }
  }
  $('#file').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { newImg = await shrink(f, 900, 0.8); $('#imgInfo').textContent = 'Picture added'; } catch (x) { $('#dlg .err').textContent = 'This picture could not be read.'; }
  });
  document.addEventListener('keydown', (e) => {
    if (!P || $('#dlg').open || e.target.closest('input,textarea,select') || e.ctrlKey || e.metaKey) return;
    if (P.k === 'guess' && /^[a-z]$/i.test(e.key)) { ACT.letter({ c: e.key.toLowerCase() }); return; }
    if (e.key === 'Escape') { e.preventDefault(); closePlay(); }
    if ((e.key === ' ' || e.key === 'PageDown' || e.key === 'ArrowRight') && !e.target.closest('button')) {
      if (answerable(P.k)) { e.preventDefault(); if (P.step) next(); else ACT.answer(); return; }
      if (P.k === 'talk') { e.preventDefault(); next(); return; }
      if (P.k === 'board' && P.at !== null && !P.tiles[P.at].power && !P.step) { e.preventDefault(); ACT.answer(); return; }
    }
    if ((e.key === 'ArrowLeft' || e.key === 'PageUp') && !e.target.closest('button') && answerable(P.k) && P.x && P.x.hint && !P.hint && !P.step) { e.preventDefault(); ACT.hint(); }
  });
  draw();
  const want = location.hash.slice(1); if (KIND[want]) ACT.open({ k: want });
})();
