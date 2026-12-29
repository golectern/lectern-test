/* Lectern: a student's word practice. Difficult words come back sooner; good ones after longer and longer breaks.
   What is practised stays on this phone until it has arrived, so it also works with weak internet. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id), WAIT = [0, 18, 66, 162, 330, 714], SIZE = 10, NEW = 5;       // the same hours as WORD_WAIT in Class.gs
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const get = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, put = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage blocked */ } };
  const mix = (l) => { const a = l.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const plain = (s) => String(s).toLowerCase().normalize('NFC').replace(/[\u2018\u2019]/g, "'").replace(/[.,!?;:"\u201c\u201d]/g, '').replace(/\s+/g, ' ').trim();
  let H = null, D = null, now = null, busy = false, memory = [], run = 0;
  const box = () => 'lx_wd_' + H.sid(), wait = () => 'lx_wq_' + H.sid(), queue = () => get(wait()) || memory;
  const keep = (l) => { memory = l; put(wait(), l.length ? l : null); };
  function count(set, right, wrong, at) {
    right.forEach((i) => { const x = set.state[i] || { b: 0, d: 0 }; if (at >= x.d) { x.b = Math.min(5, x.b + 1); x.d = at + WAIT[x.b] * 36e5; } set.state[i] = x; });
    wrong.forEach((i) => { set.state[i] = { b: 0, d: at }; });
  }
  /** What the server knows, plus the practice that still waits on this phone. */
  function take(d) { D = d; D.sets.forEach((s) => queue().filter((q) => q.id === s.id).forEach((q) => count(s, q.right, q.wrong, q.at))); }
  const due = (s) => s.words.filter((w) => s.state[w.i] && s.state[w.i].d <= Date.now()), fresh = (s) => s.words.filter((w) => !s.state[w.i]);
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
    try { const d = await H.call('studentWords', me); if (H.token() !== me) return; put(box(), d); if (now) return; take(d); list(); }
    catch (e) { if (H.token() === me && !H.sessionError(e) && !D) list(false, 'The connection is busy or lost. Please try again.'); }
  }
  function list(loading, err) {
    const left = queue().length;
    $('cwWords').innerHTML = '<h2>Words</h2>' + (err ? '<div class="card"><p class="err" role="alert">' + err + '</p></div>' : loading || !D ? '<p class="muted" role="status">Loading…</p>' : !D.sets.length ? '<div class="card"><p class="muted" style="margin:0">Nothing here yet.</p></div>'
      : D.sets.map((s, i) => { const n = ready(s), well = s.words.filter((w) => s.state[w.i] && s.state[w.i].b >= 3).length; return '<div class="card wd"><h3 class="own" dir="auto" style="font-size:1.15rem">' + esc(s.title) + '</h3><div class="wd-bar" role="img" aria-label="' + well + ' / ' + s.words.length + '"><i style="width:' + well / s.words.length * 100 + '%"></i></div><p class="muted">' + well + ' of ' + s.words.length + ' known well</p>' + (n ? '<button type="button" class="btn" data-w="' + i + '">Practise ' + n + (n === 1 ? ' word' : ' words') + '</button>' : '<p>Done for now. Come back tomorrow.</p>') + '</div>'; }).join('')) +
      (left ? '<p class="muted" role="status">Saved on this phone. It will be sent when the connection is back.</p>' : '');
    $('cwWords').querySelectorAll('[data-w]').forEach((b) => { b.onclick = () => start(D.sets[+b.dataset.w]); });
  }
  function start(s) {
    const old = mix(due(s)).sort((a, b) => s.state[a.i].b - s.state[b.i].b).slice(0, SIZE), add = fresh(s).slice(0, Math.min(NEW, SIZE - old.length));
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
  const card = (w) => '<h3 class="own" dir="auto">' + esc(w.w) + '</h3><p class="own" dir="auto">' + esc(w.m) + '</p>' + (w.x ? '<p class="own muted" dir="auto">' + esc(w.x) + '</p>' : '');
  /** The example with the word taken out, if the word is in it. */
  const gap = (w) => { if (!w.x) return ''; const r = new RegExp('(^|[^\\p{L}])' + w.w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=$|[^\\p{L}])', 'iu'); return r.test(w.x) ? '<p class="own muted" dir="auto">' + esc(w.x.replace(r, '$1_____')) + '</p>' : ''; };
  function next() { now.at++; step(); }
  function step() {
    const t = now.steps[now.at]; if (!t) return end(); const w = t.w;
    if (!t.ask) { page('<p class="muted">New word</p>' + card(w) + '<div class="row">' + voice() + '<button type="button" class="btn" id="wdNext">Next</button></div>'); if ($('wdSay')) $('wdSay').onclick = () => say(w.w); $('wdNext').onclick = next; $('wdNext').focus({ preventScroll: true }); return; }
    const st = now.s.state[w.i], others = mix(now.s.words.filter((x) => x.i !== w.i && plain(x.w) !== plain(w.w) && plain(x.m) !== plain(w.m))).slice(0, 3), type = (st && st.b >= 2) || !others.length;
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
    $('cwWords').innerHTML = '<div class="card wd" role="status"><h3>Well done</h3><p>' + n.right.length + ' of ' + all + ' correct the first time</p>' + (n.wrong.length ? '<p class="muted">These come back soon:</p><p class="own" dir="auto">' + n.wrong.map((i) => esc(n.s.words.find((w) => w.i === i).w)).join(', ') + '</p>' : '') + '<button type="button" class="btn" id="wdEnd">Back to the word lists</button></div>';
    $('wdEnd').onclick = () => { list(); send().then(() => { if (!now && D && $('cwWords').innerHTML && !$('wdEnd')) list(); }); }; send();
  }
  addEventListener('online', () => { if (H && !now) send(); });
  window.LecternWords = { init(h) { H = h; }, open, stop, send: () => { if (!now) send(); }, clear() { now = null; D = null; memory = []; busy = false; run++; $('cwWords').innerHTML = ''; } };
})();
