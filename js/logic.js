/* Lectern: rules with no screen code (random picks, groups, class-list import, attendance sums).
   Kept apart from ui.js so these rules can be tested on their own. */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(); else root.Logic = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** Whole number from 0 to n-1, every value equally likely. */
  function rand(n) {
    const c = globalThis.crypto, lim = Math.floor(4294967296 / n) * n, b = new Uint32Array(1);
    do { c.getRandomValues(b); } while (b[0] >= lim);
    return b[0] % n;
  }
  function shuffle(a) {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  /** Absent and excused students are out; anyone not marked yet still counts as here. */
  const isHere = (mark) => mark !== 'A' && mark !== 'E';

  /** Fair pick: nobody is chosen twice until everyone here has had a turn. */
  function pick(hereIds, picked) {
    if (!hereIds.length) return null;
    let pool = hereIds.filter((id) => !picked.includes(id)), newRound = false;
    let next = picked.slice();
    if (!pool.length) {
      newRound = true;
      const last = picked[picked.length - 1];
      pool = hereIds.length > 1 ? hereIds.filter((id) => id !== last) : hereIds.slice();
      next = [];
    }
    const id = pool[rand(pool.length)];
    next.push(id);
    return { id, picked: next, newRound };
  }

  function groupCount(n, mode, val) {
    if (n < 1) return 0;
    if (mode === 'count') return Math.max(1, Math.min(n, val));
    const size = Math.max(2, val);
    let k = Math.ceil(n / size);
    if (k > 1 && Math.floor(n / k) < 2) k = Math.max(1, Math.floor(n / size));   // never leave one student alone
    return k;
  }

  /**
   * Even random groups. Keep-apart pairs matter most; then students who were together recently are mixed.
   * recent: earlier groupings, each a list of lists of ids.
   */
  function makeGroups(ids, mode, val, apart, recent) {
    const n = ids.length, k = groupCount(n, mode, val);
    if (!k) return { groups: [], broken: [] };
    const at = new Map(ids.map((id, i) => [id, i]));
    const w = Array.from({ length: n }, () => new Float64Array(n));
    const add = (a, b, x) => { const i = at.get(a), j = at.get(b); if (i !== undefined && j !== undefined && i !== j) { w[i][j] += x; w[j][i] += x; } };
    (recent || []).forEach((gs) => gs.forEach((g) => { for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) add(g[i], g[j], 1); }));
    (apart || []).forEach(([a, b]) => add(a, b, 100000));

    let best = null, bestCost = Infinity;
    for (let t = 0; t < 12 && bestCost > 0; t++) {
      const slot = shuffle(ids.map((_, i) => i));            // slot p belongs to group p % k
      const inGroup = (p, who) => { let s = 0; for (let q = p % k; q < n; q += k) if (q !== p) s += w[who][slot[q]]; return s; };
      let cost = 0;
      for (let p = 0; p < n; p++) cost += inGroup(p, slot[p]) / 2;
      for (let it = 0; it < 4000 && cost > 0 && k > 1; it++) {
        const p = rand(n), q = rand(n);
        if (p % k === q % k) continue;
        const d = inGroup(p, slot[q]) + inGroup(q, slot[p]) - inGroup(p, slot[p]) - inGroup(q, slot[q]);
        if (d <= 0) { [slot[p], slot[q]] = [slot[q], slot[p]]; cost += d; }
      }
      if (cost < bestCost) { bestCost = cost; best = slot.slice(); }
    }
    const groups = Array.from({ length: k }, () => []);
    best.forEach((i, p) => groups[p % k].push(ids[i]));
    return { groups, broken: brokenPairs(groups, apart) };
  }
  function brokenPairs(groups, apart) {
    return (apart || []).filter(([a, b]) => groups.some((g) => g.includes(a) && g.includes(b)));
  }

  function attSummary(days, sid) {
    const r = { P: 0, L: 0, A: 0, E: 0 };
    Object.keys(days || {}).forEach((d) => { const m = days[d][sid]; if (m in r) r[m]++; });
    const counted = r.P + r.L + r.A;                         // excused days do not lower the rate
    r.rate = counted ? Math.round(((r.P + r.L) / counted) * 100) : null;
    return r;
  }
  function pointsTotal(days, sid) {
    return Object.keys(days || {}).reduce((s, d) => s + (days[d][sid] || 0), 0);
  }

  const clean = (v) => String(v == null ? '' : v).normalize('NFC').replace(/[\u0000-\u001f\u200e\u200f\u202a-\u202e]/g, ' ').replace(/\s+/g, ' ').trim();
  const same = (a, b) => clean(a).toLocaleLowerCase() === clean(b).toLocaleLowerCase();
  function nextId(prefix, used) {
    let n = 0;
    used.forEach((id) => { const m = String(id).match(/(\d+)$/); if (m && String(id).toUpperCase().startsWith(prefix.toUpperCase() + '-')) n = Math.max(n, +m[1]); });
    let id;
    do { n++; id = prefix + '-' + String(n).padStart(2, '0'); } while (used.some((u) => same(u, id)));
    return id;
  }

  const HEAD = {
    name: ['name', 'student name', 'full name', 'student', 'ناو', 'ناوی قوتابی', 'ناوی خوێندکار'],
    alt: ['other name', 'second name', 'kurdish name', 'name (kurdish)', 'english name'],
    group: ['group', 'section', 'گروپ', 'گرووپ'],
    id: ['student id', 'studentid', 'id'],
  };
  /** Finds the class list in a sheet (rows of cells). Emails and sign-in codes are never read. */
  function readRows(rows) {
    for (let r = 0; r < Math.min(rows.length, 15); r++) {
      const head = (rows[r] || []).map((c) => clean(c).toLowerCase());
      const col = {};
      Object.keys(HEAD).forEach((k) => { col[k] = head.findIndex((h) => HEAD[k].includes(h)); });
      if (col.name < 0) continue;
      return rows.slice(r + 1).map((row) => {
        const get = (k) => (col[k] < 0 ? '' : clean(row[col[k]]));
        return { name: get('name'), alt: get('alt'), group: get('group'), id: get('id') };
      }).filter((s) => s.name);
    }
    return null;
  }
  function readNames(text) {
    return String(text).split(/\r?\n/).map((l) => clean(l.replace(/^\s*\d+\s*[.)\-\u2013]\s*/, ''))).filter(Boolean).map((name) => ({ name, alt: '', group: '', id: '' }));
  }
  /** Works out what an import would do, without changing anything. */
  function planImport(existing, incoming, prefix, defGroup) {
    const list = existing.map((s) => Object.assign({}, s)), used = list.map((s) => s.id);
    incoming.forEach((s) => { if (s.id) used.push(s.id); });
    const touched = new Set(), out = { list, added: 0, updated: 0, same: 0, repeated: [] };
    incoming.forEach((s) => {
      const old = s.id ? list.find((x) => same(x.id, s.id))
        : list.find((x) => same(x.name, s.name) && (!s.group || same(x.group, s.group)));
      if (old && touched.has(old.id)) { out.repeated.push(s.name); return; }
      if (old) {
        touched.add(old.id);
        const before = JSON.stringify(old);
        old.name = s.name; if (s.alt) old.alt = s.alt; if (s.group) old.group = s.group;
        if (JSON.stringify(old) === before) out.same++; else out.updated++;
        return;
      }
      const id = s.id || nextId(prefix, used);
      used.push(id); touched.add(id);
      list.push({ id, name: s.name, alt: s.alt || '', group: s.group || defGroup });
      out.added++;
    });
    return out;
  }

  const obj = (x) => x && typeof x === 'object' && !Array.isArray(x);
  /** Checks a backup file and fills in anything missing. Throws if it is not a Lectern backup. */
  function checkData(d) {
    if (!obj(d) || d.app !== 'lectern-class' || !Array.isArray(d.courses) || !obj(d.students)) throw new Error('This is not a Lectern class backup.');
    if (d.v > 1) throw new Error('This backup was made by a newer version of Lectern.');
    const okCourse = d.courses.every((c) => obj(c) && c.id && c.name && Array.isArray(c.groups) && c.groups.length);
    const okStudents = Object.values(d.students).every((l) => Array.isArray(l) && l.every((s) => obj(s) && typeof s.id === 'string' && typeof s.name === 'string'));
    if (!okCourse || !okStudents) throw new Error('This backup file is damaged.');
    ['att', 'pts', 'picks', 'made', 'hist', 'apart', 'ui', 'set', 'share', 'attset'].forEach((k) => { if (!obj(d[k])) d[k] = {}; });
    d.courses.forEach((c) => { if (!d.students[c.id]) d.students[c.id] = []; });
    return d;
  }


  const tight = (g) => clean(g).toUpperCase().replace(/\s+/g, '');
  /**
   * Joins the class list here (D) with the one used for quizzes (T). D.synced remembers the last shared version,
   * so a change on either side is recognised. If both changed the same student, the quiz side wins.
   */
  function mergeClass(D, T) {
    D = JSON.parse(JSON.stringify(D));
    const base = obj(D.synced) ? D.synced : { courses: {}, st: {} }, next = { courses: {}, st: {} };
    const push = { courses: [], upsert: [], remove: [] }, theirs = {};
    T.courses.forEach((c) => { theirs[c.id] = c; });
    const byCourse = {}; T.students.forEach((s) => { (byCourse[s.course] = byCourse[s.course] || []).push(s); });

    T.courses.forEach((c) => {
      if (D.courses.some((x) => x.id === c.id) || !c.active) return;
      if (c.id in base.courses) { push.courses.push({ id: c.id, name: c.name, active: false }); return; }   // removed here: hidden there, papers kept
      const gs = []; (byCourse[c.id] || []).forEach((s) => { const g = clean(s.group); if (g && !gs.some((x) => tight(x) === tight(g))) gs.push(g); });
      D.courses.push({ id: c.id, name: c.name, groups: gs.length ? gs : ['A'] }); D.students[c.id] = [];
    });
    D.courses.forEach((c) => {
      const t = theirs[c.id], old = base.courses[c.id];
      if (!t) push.courses.push({ id: c.id, name: c.name });
      else if (t.name !== c.name) { if (old !== undefined && c.name !== old && t.name === old) push.courses.push({ id: c.id, name: c.name }); else c.name = t.name; }
      next.courses[c.id] = c.name;

      const b = (base.st || {})[c.id] || {}, B = next.st[c.id] = {}, mine = new Map((D.students[c.id] || []).map((s) => [s.id.toUpperCase(), s])), other = new Map((byCourse[c.id] || []).map((s) => [s.sid.toUpperCase(), s]));
      const group = (g) => { const v = clean(g); if (!v) return c.groups[0]; const hit = c.groups.find((x) => tight(x) === tight(v)); if (hit) return hit; c.groups.push(v); return v; };
      const out = [];
      mine.forEach((s, id) => {
        const o = other.get(id), was = b[id];
        if (!o) { if (was) return; push.upsert.push({ course: c.id, sid: s.id, name: s.name, group: tight(s.group) }); out.push(s); return; }   // was shared and is gone there: removed
        const changedThere = was && (o.name !== was[0] || tight(o.group) !== was[1]), differs = o.name !== s.name || tight(o.group) !== tight(s.group);
        if (differs && !changedThere) push.upsert.push({ course: c.id, sid: s.id, name: s.name, group: tight(s.group) });
        else if (differs) { s.name = o.name; s.group = group(o.group); }
        out.push(s);
      });
      other.forEach((o, id) => {
        if (mine.has(id)) return;
        if (b[id]) push.remove.push({ course: c.id, sid: o.sid });
        else out.push({ id: o.sid, name: o.name, alt: '', group: group(o.group) });
      });
      D.students[c.id] = out;
      out.forEach((s) => { B[s.id.toUpperCase()] = [s.name, tight(s.group)]; });
    });
    D.synced = next;
    return { data: D, push };
  }

  return { mergeClass, rand, shuffle, isHere, pick, groupCount, makeGroups, brokenPairs, attSummary, pointsTotal, clean, same, nextId, readRows, readNames, planImport, checkData };
});
