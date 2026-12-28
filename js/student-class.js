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

  function draw() {
    const c = K.checkin, unread = K.notices.filter((n) => !n.read);
    $('cwIn').innerHTML = !c ? '' : c.done ? '<div class="card stu-in"><h2>You are checked in</h2><p class="own muted" dir="auto">' + esc(c.course) + '</p></div>'
      : '<form class="card stu-in" id="inForm"><h2>Attendance is open</h2><p class="own muted" dir="auto">' + esc(c.course) + '</p>' + (c.code ? '<label for="inCode">Type the code on the class screen</label><input type="text" id="inCode" dir="ltr" inputmode="numeric" autocomplete="off" maxlength="4" required>' : '') + '<button class="btn" id="inGo">I am here</button><div class="err" id="inErr" role="alert"></div></form>';
    $('cwNews').innerHTML = !K.notices.length ? '' : '<h2>Messages</h2>' + K.notices.map((n, i) => '<button type="button" class="card stu-card' + (n.read ? '' : ' stu-new') + '" data-n="' + i + '"><header>' + (n.read ? '' : '<span class="dot" role="img" aria-label="New"></span>') + (n.title ? '<h3 class="own" dir="auto">' + esc(n.title) + '</h3>' : '<h3>' + (n.one ? (n.read ? 'Private message' : 'New private message') : n.vanish && !n.read ? 'New message' : 'Announcement') + '</h3>') + (n.one ? '<span class="pill info">Only for you</span>' : '') + '</header>' +
      (n.text ? '<p class="own clip" dir="auto">' + esc(n.text) + '</p>' : '<p class="muted">Tap to read</p>') + '<p class="own muted">' + (n.course ? esc(n.course) + ' · ' : '') + when(n.at) + '</p></button>').join('');
    $('cwTasks').innerHTML = !K.tasks.length ? '' : '<h2>Assignments</h2>' + K.tasks.map((t, i) => { const over = t.due && Date.now() > t.due, s = t.returned ? ['ok', 'Returned'] : t.work ? ['info', 'Sent'] : over && !t.late ? ['bad', 'Closed'] : over ? ['warn', 'Late'] : ['warn', 'To do'];
      return '<button type="button" class="card stu-card" data-t="' + i + '"><header><h3 class="own" dir="auto">' + esc(t.title) + '</h3><span class="pill ' + s[0] + '">' + s[1] + '</span></header><p class="own muted" dir="auto">' + esc(t.course) + '</p>' + (t.returned && t.mark !== null ? '<p><b class="own">' + t.mark + (t.outOf ? ' / ' + t.outOf : '') + '</b></p>' : t.due ? '<p class="muted">Send before <bdi class="own">' + when(t.due) + '</bdi></p>' : '') + '</button>'; }).join('');
    $('cwAtt').innerHTML = !K.attendance.length ? '' : '<h2>My attendance</h2>' + K.attendance.map((a) => { const [held, p, l, ab, e] = a.v; return '<div class="card"><div class="own muted" dir="auto">' + esc(a.course) + '</div><div class="att-nums" style="margin-top:8px"><div><b>' + p + '</b><span class="muted">Present</span></div><div><b>' + l + '</b><span class="muted">Late</span></div><div><b>' + ab + '</b><span class="muted">Absent</span></div><div><b>' + e + '</b><span class="muted">Excused</span></div></div><p class="muted" style="margin-top:8px">Absent <bdi class="own">' + (held ? Math.round(ab / held * 1000) / 10 : 0) + '%</bdi> of <bdi class="own">' + held + '</bdi> classes</p></div>'; }).join('');
    document.querySelectorAll('[data-n]').forEach((b) => { b.onclick = () => openNote(K.notices[+b.dataset.n], b); });
    document.querySelectorAll('[data-t]').forEach((b) => { b.onclick = () => openTask(K.tasks[+b.dataset.t]); });
    if ($('inForm')) $('inForm').onsubmit = (e) => { e.preventDefault(); checkin($('inCode') ? $('inCode').value : ''); };
    const n = unread.length + (c && !c.done ? 1 : 0); try { if (navigator.setAppBadge) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {}); } catch (e) { /* no badges here */ }
  }
  async function refresh() {
    const typed = $('inCode') && $('inCode').value, had = $('inCode') === document.activeElement;
    K = await H.call('studentClass', H.token()); stamp = K.stamp; draw();
    if ($('inCode') && typed) $('inCode').value = typed; if ($('inCode') && had) $('inCode').focus();
    if (code && K.checkin && !K.checkin.done) { const c = code; code = ''; await checkin(c); }
  }
  async function checkin(v) {
    const b = $('inGo'); if (!b || b.disabled) return; b.disabled = true; $('inErr').textContent = '';
    try { await H.call('studentCheckin', H.token(), K.checkin.id, String(v), device()); K.checkin.done = true; if (navigator.vibrate) navigator.vibrate(60); draw(); }
    catch (e) { if (H.sessionError(e)) return; if (/closed/.test(e)) { H.toast(String(e)); return refresh(); } b.disabled = false; $('inErr').textContent = e; if ($('inCode')) { $('inCode').value = ''; $('inCode').focus(); } }
  }
  async function openNote(n, b) {
    b.disabled = true;
    try {
      const m = await H.call('studentOpenNotice', H.token(), n.id); b.disabled = false;
      H.modal('<h2>' + (m.one ? 'Private message' : 'Announcement') + '</h2>' + (m.title ? '<p class="own" dir="auto"><b>' + esc(m.title) + '</b></p>' : '') + '<p class="own stu-msg" dir="auto">' + esc(m.text) + '</p>' + link(m.link) + (m.vanish === 'read' ? '<p class="muted">This message disappears when you close it.</p>' : m.vanish === 'day' ? '<p class="muted">This message disappears after one day.</p>' : '') + '<div class="actions"><button class="btn" id="nOk">Close</button></div>');
      n.read = true; $('nOk').focus(); $('nOk').onclick = () => { $('modal').innerHTML = ''; H.closeModal(); if (m.vanish === 'read') K.notices = K.notices.filter((x) => x !== n); draw(); };
    } catch (e) { if (!H.sessionError(e)) { H.toast(String(e)); refresh().catch(() => {}); } }
  }

  // ---------- one assignment ----------
  function openTask(t) {
    task = t; const w = t.work, shut = t.returned || (t.due && Date.now() > t.due + 60000 && !t.late), draft = get('lx_w_' + t.id); files = w ? w.files.slice() : [];
    $('v-task').innerHTML = '<div class="card"><div class="row"><button class="btn ghost sm" id="tBack">‹ Back</button></div><h1 class="own" dir="auto" style="margin-top:12px">' + esc(t.title) + '</h1><p class="own muted" dir="auto">' + esc(t.course) + '</p>' + (t.due ? '<p class="muted">Send before <bdi class="own">' + when(t.due) + '</bdi></p>' : '') + (t.details ? '<p class="own stu-msg" dir="auto">' + esc(t.details) + '</p>' : '') + link(t.link) + '</div>' +
      (t.returned ? '<div class="card"><h2>Your result</h2>' + (t.mark !== null ? '<div class="bigscore own">' + t.mark + (t.outOf ? ' <span>/ ' + t.outOf + '</span>' : '') + '</div>' : '') + (t.comment ? '<div class="fb own" dir="auto">' + esc(t.comment) + '</div>' : '') + '</div>' : '') +
      '<div class="card"><h2>Your work</h2>' + (w ? '<p class="muted">Sent <bdi class="own">' + when(w.at) + '</bdi></p>' : '') +
      (shut ? (w ? (w.text ? '<p class="own stu-msg" dir="auto">' + esc(w.text) + '</p>' : '') + link(w.link) + '<div class="stu-files" id="tFiles"></div>' : '<p class="muted">' + (t.returned ? 'You did not send this assignment.' : 'The time for this assignment is over.') + '</p>')
        : '<label class="fld" for="tText">Write your answer here</label><textarea id="tText" class="own" dir="auto" rows="7">' + esc(draft !== null ? draft : w ? w.text : '') + '</textarea><label class="fld" for="tLink">Or add a link</label><input type="text" id="tLink" class="own" dir="ltr" inputmode="url" value="' + esc(w ? w.link : '') + '">' +
          (t.files ? '<div class="stu-files" id="tFiles"></div><button type="button" class="btn ghost" id="tAdd">Add a file or photo</button><input type="file" id="tFile" accept="' + OK + '" multiple hidden>' : '') + (t.due && Date.now() > t.due ? '<p class="muted" style="margin-top:10px">The time is over. Your work will be marked as late.</p>' : '') +
          '<div class="err" id="tErr" role="alert"></div><button class="btn block" id="tSend">' + (w ? 'Send again' : 'Send to my teacher') + '</button>' + (w ? '<p class="muted" style="margin-top:8px">Your new version replaces the old one.</p>' : '')) + '</div>';
    H.show('v-task'); $('tBack').onclick = () => { if (sending) return; H.show('v-home'); refresh().catch(() => {}); }; list(shut);
    if (shut) return;
    $('tText').oninput = () => put('lx_w_' + t.id, $('tText').value);
    if (t.files) { $('tAdd').onclick = () => $('tFile').click(); $('tFile').onchange = (e) => add([...e.target.files]); }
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
  async function send() {
    const t = task, b = $('tSend'); b.disabled = true; sending = true; $('tErr').textContent = '';
    try { await H.call('studentSendTask', H.token(), t.id, { text: $('tText').value, link: $('tLink').value, files }); put('lx_w_' + t.id, null); sending = false; H.toast('Your work was sent'); H.show('v-home'); await refresh(); } catch (e) { if (!H.sessionError(e)) $('tErr').textContent = e; }
    sending = false; b.disabled = false;
  }

  /** While the home page is open, ask from time to time whether something is new. */
  async function look() {
    clearTimeout(timer); timer = setTimeout(look, 40000);
    if (!H || !H.token() || document.hidden || $('v-home').classList.contains('hidden') || !$('overlay').classList.contains('hidden')) return;
    try { const s = await H.call('studentPing', H.token()); if (s !== stamp || (K && K.checkin && K.checkin.until < Date.now())) await refresh(); } catch (e) { H.sessionError(e); }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && K) look(); });
  function fromLink() { const m = /[#&]in=(\d{4})/.exec(location.hash); if (m) { code = m[1]; history.replaceState(null, '', location.pathname + location.search); } return !!m; }
  fromLink(); addEventListener('hashchange', () => { if (fromLink() && H && H.token()) { H.show('v-home'); refresh().catch(() => {}); } });
  window.LecternStudentClass = {
    init(host) { H = host; },
    async home() { try { await refresh(); } catch (e) { H.sessionError(e); } clearTimeout(timer); timer = setTimeout(look, 40000); },
    clear() { K = null; code = ''; clearTimeout(timer); ['cwIn', 'cwNews', 'cwTasks', 'cwAtt'].forEach((i) => { $(i).innerHTML = ''; }); try { if (navigator.clearAppBadge) navigator.clearAppBadge().catch(() => {}); } catch (e) { /* no badges here */ } },
  };
})();
