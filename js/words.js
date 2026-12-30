/* Lectern: Daily words on the student's phone: the word bank, the teacher's lists and the practice. Difficult words come back sooner; good ones after longer and longer breaks.
   What is practised stays on this phone until it has arrived, so it also works with weak internet. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id), WAIT = [0, 18, 66, 162, 330, 714], SIZE = 10, NEW = 5;       // the same hours as WORD_WAIT in Class.gs
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const get = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, put = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage blocked */ } };
  const mix = (l) => { const a = l.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const plain = (s) => String(s).toLowerCase().normalize('NFC').replace(/[\u2018\u2019]/g, "'").replace(/[.,!?;:"\u201c\u201d]/g, '').replace(/\s+/g, ' ').trim();
  let H = null, D = null, now = null, busy = false, memory = [], run = 0, extra = 0, extraDay = ''; const opened = {}, B = window.LecternBank, P = window.LecternPush, GOALS = [3, 5, 10, 15, 20];
  const box = () => 'lx_wd_' + H.sid(), wait = () => 'lx_wq_' + H.sid(), queue = () => get(wait()) || memory;
  const keep = (l) => { memory = l; put(wait(), l.length ? l : null); };
  function count(set, right, wrong, at) {
    right.forEach((i) => { const x = set.state[i] || { b: 0, d: 0, f: at }; if (at >= x.d) { x.b = Math.min(5, x.b + 1); x.d = at + WAIT[x.b] * 36e5; } set.state[i] = x; });
    wrong.forEach((i) => { set.state[i] = { b: 0, d: at, f: (set.state[i] || {}).f || at }; });
    D.hours = (D.hours || []).concat(Math.floor(at / 36e5));
  }
  /** What the server knows, plus the practice that still waits on this phone. */
  function take(d) { D = d; D.bank = d.state && B ? { id: 'bank', title: 'Daily words', words: B.words, state: d.state } : null; D.sets.concat(D.bank || []).forEach((s) => queue().filter((q) => q.id === s.id).forEach((q) => count(s, q.right, q.wrong, q.at))); }
  const due = (s) => s.words.filter((w) => s.state[w.i] && s.state[w.i].d <= Date.now()), fresh = (s) => s.words.filter((w) => !s.state[w.i]);
  // ---------- the word bank: a goal for each day ----------
  const midnight = () => new Date().setHours(0, 0, 0, 0), dayKey = (t) => new Date(t).toDateString();
  const learned = () => { const m = midnight(); return Object.values(D.bank.state).filter((x) => x.f >= m).length; };
  const more = () => (extraDay === dayKey(Date.now()) ? extra : 0), left = () => Math.max(0, D.goal + more() - learned());
  /** New words: the chosen topic first, then all the others from easier to harder. */
  const nextNew = () => { const f = fresh(D.bank); return f.filter((w) => w.t === D.topic).concat(f.filter((w) => w.t !== D.topic)); };
  function streak() {
    const days = {}; (D.hours || []).forEach((h) => { days[dayKey(h * 36e5 + 18e5)] = 1; }); const d = new Date(); let n = 0;
    if (!days[d.toDateString()]) d.setDate(d.getDate() - 1); while (days[d.toDateString()]) { n++; d.setDate(d.getDate() - 1); } return n;
  }
  const ready = (s) => Math.min(SIZE, due(s).length + Math.min(NEW, fresh(s).length));

  async function send() {
    if (busy || !H.token()) return; const me = ++run, tk = H.token(), l = queue().slice(); if (!l.length) return; busy = true;
    for (const q of l) {
      try { await H.call('studentSendWords', tk, q.id, { key: q.key, right: q.right, wrong: q.wrong }); }
      catch (e) { if (me !== run) return; if (H.sessionError(e)) break; if (/busy or lost/.test(e)) break; }      // any other answer means the list was deleted
      if (me !== run) return; keep(queue().filter((x) => x.key !== q.key));
    }
    busy = false;
  }
  async function open() {
    const me = H.token(); now = null; D = null; const old = get(box()); if (old) take(old); list(!old);
    await send(); if (H.token() !== me) return;
    const n = asked;
    try { const d = await H.call('studentWords', me); if (H.token() !== me) return; if (n !== asked && D) { d.goal = D.goal; d.topic = D.topic; } put(box(), d); if (now) return; take(d); list(); }
    catch (e) { if (H.token() === me && !H.sessionError(e) && !D) list(false, 'The connection is busy or lost. Please try again.'); }
  }
  const bar = (n, of, label) => '<div class="wd-bar" role="img" aria-label="' + label + '"><i style="width:' + (of ? Math.min(100, n / of * 100) : 0) + '%"></i></div>';
  function lists() {
    return D.sets.map((s, i) => { const n = ready(s), well = known(s.words, s.state); return '<div class="card wd"><h3 class="own" dir="auto" style="font-size:1.15rem">' + esc(s.title) + '</h3>' + bar(well, s.words.length, well + ' / ' + s.words.length) + '<p class="muted">' + well + ' of ' + s.words.length + ' known well</p>' + (n ? '<button type="button" class="btn" data-w="' + i + '">Practise ' + n + (n === 1 ? ' word' : ' words') + '</button>' : '<p>Done for now. Come back tomorrow.</p>') + '</div>'; }).join('');
  }
  const known = (words, state) => words.filter((w) => state[w.i] && state[w.i].b >= 3).length;
  function today() {
    const got = learned(), goal = D.goal + more(), back = due(D.bank).length, n = Math.min(left(), fresh(D.bank).length), row = streak();
    return '<div class="card wd"><h3 style="font-size:1.15rem">Today</h3>' + bar(got, goal, got + ' / ' + goal) + '<p>' + Math.min(got, goal) + ' of ' + goal + ' new words</p>' + (back ? '<p class="muted">' + back + ' to review</p>' : '') + (row > 1 ? '<p class="muted">' + row + ' days in a row</p>' : '') +
      (n || back ? '<button type="button" class="btn" id="wdGo">' + (got || row ? 'Continue' : 'Start') + '</button>' : '<p>You have finished your words for today.</p>' + (fresh(D.bank).length ? '<button type="button" class="btn ghost" id="wdMore">Practise more</button>' : '')) + '</div>';
  }
  const HOURS = Array.from({ length: 18 }, (_, i) => i + 6), clock = (h) => String(h).padStart(2, '0') + ':00';
  function plan() {
    const can = P.can(), w = P.words(H.sid()), line = (k, title, sub, def) => '<div class="wr"><label><input type="checkbox" data-r="' + k + '"' + (w[k] >= 0 ? ' checked' : '') + '><span><b>' + title + '</b><small class="muted">' + sub + '</small></span></label><select data-h="' + k + '" class="own" dir="ltr" aria-label="Time">' + HOURS.map((h) => '<option value="' + h + '"' + (h === (w[k] >= 0 ? w[k] : def) ? ' selected' : '') + '>' + clock(h) + '</option>').join('') + '</select></div>';
    return '<div class="card wd"><details data-d="plan"' + (opened.plan ? ' open' : '') + '><summary>My plan and reminders</summary><div class="wd"><p><b>New words a day</b></p><div class="goals" role="group" aria-label="New words a day">' + GOALS.map((g) => '<button type="button" class="btn ghost" data-g="' + g + '" aria-pressed="' + (g === D.goal) + '"><span class="own">' + g + '</span></button>').join('') + '</div>' +
      '<label for="wdTopic">Topic</label><select id="wdTopic" class="own" dir="ltr"><option value="">All topics, easier words first</option>' + B.sets.map((t) => '<option value="' + t.id + '"' + (t.id === D.topic ? ' selected' : '') + '>' + esc(t.name) + ' (' + t.level + ')</option>').join('') + '</select>' +
      '<p><b>Reminders for words</b></p><p class="muted">These are separate from the other Lectern notifications.</p>' + (can === 'yes' ? line('day', 'Word of the day', 'One word each day, with its meaning.', 9) + line('remind', 'Practice reminder', 'Only when you have not practised that day.', 18) + '<p class="muted">It can arrive up to an hour later.</p>'
        : '<p>' + (can === 'blocked' ? 'Reminders are blocked on this phone. Allow notifications for Lectern in the settings of your phone, then open Lectern again.' : 'This browser cannot show reminders. On an iPhone, add Lectern to your home screen first.') + '</p>') + '<div class="err" role="alert" id="wdErr"></div></div></details></div>';
  }
  const bank = () => '<div class="card wd"><details data-d="bank"' + (opened.bank ? ' open' : '') + '><summary>Word bank</summary><div class="wd">' + B.sets.map((t) => '<details data-t="' + t.id + '"' + (opened[t.id] ? ' open' : '') + '><summary><span class="own" dir="ltr">' + esc(t.name) + ' (' + t.level + ')</span></summary>' + bar(known(t.words, D.bank.state), t.words.length, '') + '<div class="wd" data-in></div></details>').join('') + '</div></details></div>';
  const fill = (d) => { const e = d.querySelector('[data-in]'); if (e && !e.innerHTML) e.innerHTML = B.sets.find((t) => t.id === d.dataset.t).words.map((w) => '<div class="wd" style="border-top:1px solid var(--line2);padding-top:12px">' + card(w) + '</div>').join(''); };
  function list(loading, err) {
    const wait = queue().length, w = B && B.today();
    $('cwWords').innerHTML = '<h2>Daily words</h2>' + (err ? '<div class="card"><p class="err" role="alert">' + err + '</p></div>' : loading || !D ? '<p class="muted" role="status">Loading…</p>' : (D.bank ? today() : '')) +
      (w ? '<div class="card wd"><p class="muted">Word of the day</p>' + card(w) + '<div class="row">' + voice() + '</div></div>' : '') +
      (D && !err ? (D.sets.length ? '<h3 class="stu-lab">From your teacher</h3>' + lists() : '') + (D.bank ? plan() + bank() : '') : '') +
      (wait ? '<p class="muted" role="status">Saved on this phone. It will be sent when the connection is back.</p>' : '');
    const all = (q, f) => $('cwWords').querySelectorAll(q).forEach(f), on = (id, f) => { if ($(id)) $(id).onclick = f; };
    all('[data-w]', (b) => { b.onclick = () => start(D.sets[+b.dataset.w]); }); on('wdSay', () => say(w.w)); on('wdGo', () => start(D.bank)); on('wdMore', () => { extra = more() + 5; extraDay = dayKey(Date.now()); start(D.bank); });
    all('details', (d) => { const k = d.dataset.d || d.dataset.t; if (d.open && d.dataset.t) fill(d); d.addEventListener('toggle', () => { opened[k] = d.open; if (d.open && d.dataset.t) fill(d); }); });
    all('[data-g]', (b) => { b.onclick = () => choose({ goal: +b.dataset.g }); }); if ($('wdTopic')) $('wdTopic').onchange = () => choose({ topic: $('wdTopic').value });
    all('[data-r]', (b) => { b.onchange = () => remind(b.dataset.r); }); all('[data-h]', (b) => { b.onchange = () => { if ($('cwWords').querySelector('[data-r=' + b.dataset.h + ']').checked) remind(b.dataset.h); }; });
  }
  const oops = (e) => { if (!H.sessionError(e) && $('wdErr')) $('wdErr').textContent = e.message || e; };
  /** The goal and the topic belong to the student; every phone of this student gets them. */
  let asked = 0;
  async function choose(x) {
    const was = { goal: D.goal, topic: D.topic }, tk = H.token(), me = ++asked; Object.assign(D, x); if (x.goal) extra = 0; list(); const b = x.goal && $('cwWords').querySelector('[data-g="' + x.goal + '"]'); if (b) b.focus({ preventScroll: true });
    try { await H.call('studentWordPlan', tk, { goal: D.goal, topic: D.topic }); if (H.token() !== tk) return; const o = get(box()); if (o) { o.goal = D.goal; o.topic = D.topic; put(box(), o); } if (me === asked) H.toast('Saved'); }
    catch (e) { if (H.token() !== tk || me !== asked) return; Object.assign(D, was); if (!now) { list(); oops(e); } }
  }
  /** Reminders belong to this phone. */
  async function remind(k) {
    const q = (s) => $('cwWords').querySelector(s), v = (n) => (q('[data-r=' + n + ']').checked ? +q('[data-h=' + n + ']').value : -1), tk = H.token(), all = [...$('cwWords').querySelectorAll('[data-r],[data-h]')]; const w = { day: v('day'), remind: v('remind') };
    all.forEach((e) => { e.disabled = true; }); $('wdErr').textContent = ''; const slow = setTimeout(() => { if ($('wdErr')) $('wdErr').textContent = 'This can take a minute. Keep Lectern open.'; }, 6000); let bad = null;
    try { if (await P.setWords(H.call, H.token, H.sid(), w)) H.toast('Saved'); } catch (e) { bad = e; }
    clearTimeout(slow); if (H.token() !== tk || now || !D || !$('wdErr')) return; list(); if (bad) oops(bad); const f = q('[data-r=' + k + ']'); if (f) f.focus({ preventScroll: true });
  }
  function start(s) {
    const old = mix(due(s)).sort((a, b) => s.state[a.i].b - s.state[b.i].b).slice(0, SIZE), add = (s === D.bank ? nextNew().slice(0, left()) : fresh(s)).slice(0, Math.min(NEW, SIZE - old.length));
    const steps = mix(old).map((w) => ({ w, ask: true })); add.forEach((w) => steps.push({ w, ask: false })); mix(add).forEach((w) => steps.push({ w, ask: true }));
    now = { s, steps, at: 0, right: [], wrong: [], key: Math.random().toString(36).slice(2) + Date.now().toString(36), total: steps.length }; step();
  }
  /** Saved after every word, so nothing is lost if the phone closes Lectern. */
  function save() { if (!now.right.length && !now.wrong.length) return; const l = queue().filter((q) => q.key !== now.key); l.push({ id: now.s.id, key: now.key, right: now.right, wrong: now.wrong, at: Date.now() }); keep(l); }
  const say = (t) => { try { const u = new SpeechSynthesisUtterance(t); u.lang = 'en-GB'; u.rate = 0.9; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) { /* no voice on this phone */ } };
  const voice = () => ('speechSynthesis' in window ? '<button type="button" class="btn ghost" id="wdSay">Listen</button>' : '');
  function page(html) {
    $('cwWords').innerHTML = '<div class="wd-bar" role="progressbar" aria-label="Words" aria-valuenow="' + now.at + '" aria-valuemax="' + now.steps.length + '"><i style="width:' + now.at / now.steps.length * 100 + '%"></i></div><div class="card wd" style="margin-top:14px">' + html + '</div>'; scrollTo(0, 0);
  }
  const card = (w) => '<h3 class="own" dir="auto">' + esc(w.w) + '</h3>' + (w.p ? '<p class="own muted" dir="ltr">/' + esc(w.p) + '/ ' + B.KIND[w.k] + '</p>' : '') + '<p class="own" dir="auto">' + esc(w.m) + '</p>' + (w.x ? '<p class="own muted" dir="auto">' + esc(w.x) + '</p>' : '') + (w.c ? '<div><b>Often used with</b><p class="own" dir="ltr">' + esc(w.c) + '</p></div>' : '') + (w.f ? '<div><b>Word family</b><p class="own" dir="ltr">' + esc(w.f) + '</p></div>' : '');
  /** The example with the word taken out, if the word is in it. */
  const gap = (w) => { if (!w.x) return ''; const r = new RegExp('(^|[^\\p{L}])' + w.w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=$|[^\\p{L}])', 'iu'); return r.test(w.x) ? '<p class="own muted" dir="auto">' + esc(w.x.replace(r, '$1_____')) + '</p>' : ''; };
  const level = (w) => (B.sets.find((t) => t.id === w.t) || {}).level;
  function next() { now.at++; step(); }
  function step() {
    const t = now.steps[now.at]; if (!t) return end(); const w = t.w;
    if (!t.ask) { page('<p class="muted">New word</p>' + card(w) + '<div class="row">' + voice() + '<button type="button" class="btn" id="wdNext">Next</button></div>'); if ($('wdSay')) $('wdSay').onclick = () => say(w.w); $('wdNext').onclick = next; $('wdNext').focus({ preventScroll: true }); return; }
    const st = now.s.state[w.i], others = mix(now.s.words.filter((x) => x.i !== w.i && (!w.k || (x.k === w.k && /B2/.test(level(x)) === /B2/.test(level(w)))) && plain(x.w) !== plain(w.w) && plain(x.m) !== plain(w.m))).slice(0, 3), type = (st && st.b >= 2) || !others.length;
    if (type) {
      page('<p class="muted">Type the word</p><p class="ask own" dir="auto">' + esc(w.m) + '</p>' + gap(w) + '<form class="wd" id="wdForm"><input type="text" id="wdIn" class="own" dir="auto" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="100" aria-label="Type the word"><button class="btn">Check</button></form>');
      $('wdForm').onsubmit = (e) => { e.preventDefault(); const v = $('wdIn').value; if (!v.trim()) { $('wdIn').focus(); return; } mark(t, plain(v) === plain(w.w)); }; $('wdIn').focus({ preventScroll: true });
    } else {
      const l = mix(others.concat([w]));
      page('<p class="muted">Which word is it?</p><p class="ask own" dir="auto">' + esc(w.m) + '</p>' + gap(w) + '<div class="opts">' + l.map((x, i) => '<button type="button" class="btn ghost" data-o="' + i + '"><span class="own" dir="auto">' + esc(x.w) + '</span></button>').join('') + '</div>');
      $('cwWords').querySelectorAll('[data-o]').forEach((b) => { b.onclick = () => { $('cwWords').querySelectorAll('[data-o]').forEach((o) => { o.disabled = true; if (l[+o.dataset.o] === w) o.classList.add('yes'); }); const good = l[+b.dataset.o] === w; if (!good) b.classList.add('no'); mark(t, good); }; });
    }
  }
  function mark(t, good) {
    const w = t.w, seen = now.right.includes(w.i) || now.wrong.includes(w.i);
    if (!seen) (good ? now.right : now.wrong).push(w.i); if (!good) now.steps.push({ w, ask: true });                // it comes once more at the end of this practice
    save(); if (navigator.vibrate) navigator.vibrate(good ? 30 : [40, 60, 40]);
    const box = document.createElement('div'); box.className = 'wd'; box.setAttribute('role', 'status');
    box.innerHTML = '<p><b>' + (good ? 'Correct' : 'Not yet. This is the word:') + '</b></p>' + card(w) + '<div class="row">' + voice() + '<button type="button" class="btn" id="wdNext">Next</button></div>';
    const f = $('wdForm'); if (f) f.replaceWith(box); else $('cwWords').querySelector('.card').append(box);
    if ($('wdSay')) $('wdSay').onclick = () => say(w.w); $('wdNext').onclick = next; $('wdNext').focus({ preventScroll: true }); box.scrollIntoView({ block: 'nearest' });
  }
  /** Leaving in the middle keeps what was done so far. */
  function stop() { if (!now) return null; const n = now; now = null; if (n.right.length || n.wrong.length) count(n.s, n.right, n.wrong, Date.now()); return n; }
  function end() {
    const n = stop(), all = n.right.length + n.wrong.length;
    $('cwWords').innerHTML = '<div class="card wd" role="status"><h3>Well done</h3><p>' + n.right.length + ' of ' + all + ' correct the first time</p>' + (n.wrong.length ? '<p class="muted">These come back soon:</p><p class="own" dir="auto">' + n.wrong.map((i) => esc(n.s.words.find((w) => w.i === i).w)).join(', ') + '</p>' : '') + '<button type="button" class="btn" id="wdEnd">Back</button></div>';
    $('wdEnd').onclick = () => { list(); send().then(() => { if (!now && D && $('cwWords').innerHTML && !$('wdEnd')) list(); }); }; send();
  }
  addEventListener('online', () => { if (H && !now) send(); });
  window.LecternWords = { init(h) { H = h; }, open, stop, send: () => { if (!now) send(); }, clear() { now = null; D = null; memory = []; busy = false; run++; extra = 0; $('cwWords').innerHTML = ''; } };
})();
