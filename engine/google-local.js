/* Lectern: a small stand-in for Google Sheets, so the exam code (Code.js) also runs on this computer.
   Everything is kept in this browser. Emails need the online version. */
(function (G) {
  'use strict';
  const SHEETS = 'lectern-exams-sheets', CACHE = 'lectern-exams-cache';
  const disk = G.LecternDisk || { get: (k) => localStorage.getItem(k), set: (k, v) => localStorage.setItem(k, v) };
  let db = null, cache = null, dirty = false, cacheDirty = false;

  const pack = (v) => (v instanceof Date ? { $d: v.getTime() } : v);
  const unpack = (v) => (v && typeof v === 'object' && '$d' in v ? new Date(v.$d) : v);
  function open() {
    const raw = disk.get(SHEETS);
    db = raw ? JSON.parse(raw) : { v: 1, sheets: {}, order: [], props: {} };
    cache = JSON.parse(disk.get(CACHE) || '{}');
    dirty = cacheDirty = false;
  }
  function close() {
    if (dirty) disk.set(SHEETS, JSON.stringify(db));
    if (cacheDirty) {
      const now = Date.now(); Object.keys(cache).forEach((k) => { if (cache[k].t < now) delete cache[k]; });
      disk.set(CACHE, JSON.stringify(cache));
    }
  }

  class Range {
    constructor(s, r, c, nr, nc) { Object.assign(this, { s, r, c, nr, nc }); }
    getValues() { const o = []; for (let i = 0; i < this.nr; i++) { const row = this.s.d[this.r - 1 + i] || []; const x = []; for (let j = 0; j < this.nc; j++) { const v = row[this.c - 1 + j]; x.push(v === undefined || v === null ? '' : unpack(v)); } o.push(x); } return o; }
    setValues(vals) {
      if (vals.length !== this.nr || vals.some((x) => x.length !== this.nc)) throw new Error('The number of rows or columns does not match the range.');
      vals.forEach((row, i) => { const R = this.r - 1 + i; while (this.s.d.length <= R) this.s.d.push([]); row.forEach((v, j) => { this.s.d[R][this.c - 1 + j] = pack(typeof v === 'string' && v[0] === "'" ? v.slice(1) : v === undefined || v === null ? '' : v); }); });
      dirty = true; return this;
    }
    setValue(v) { return this.setValues([[v]]); }
    clearContent() { for (let i = 0; i < this.nr; i++) { const row = this.s.d[this.r - 1 + i]; if (row) for (let j = 0; j < this.nc; j++) row[this.c - 1 + j] = ''; } dirty = true; return this; }
    setFontWeight() { return this; } setNumberFormat() { return this; } setBackground() { return this; } setWrap() { return this; }
  }
  class Sheet {
    constructor(s) { this.s = s; }
    getLastRow() { let n = this.s.d.length; while (n && !(this.s.d[n - 1] || []).some((v) => v !== '' && v !== null && v !== undefined)) n--; return n; }
    getLastColumn() { return this.s.d.reduce((m, r) => { let n = r.length; while (n && (r[n - 1] === '' || r[n - 1] === null || r[n - 1] === undefined)) n--; return Math.max(m, n); }, 0); }
    getRange(r, c, nr, nc) { return new Range(this.s, r, c, nr || 1, nc || 1); }
    getDataRange() { return this.getRange(1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); }
    appendRow(row) { this.getRange(this.getLastRow() + 1, 1, 1, row.length).setValues([row]); return this; }
    deleteRow(r) { this.s.d.splice(r - 1, 1); dirty = true; return this; }
    setFrozenRows() { return this; } setColumnWidth() { return this; } hideSheet() { return this; }
  }
  const book = {
    getSheetByName: (n) => (db.sheets[n] ? new Sheet(db.sheets[n]) : null),
    insertSheet(n) { db.sheets[n] = { d: [] }; db.order.push(n); dirty = true; return new Sheet(db.sheets[n]); },
  };
  G.SpreadsheetApp = { getActive: () => book, flush() {} };
  const store = {
    get(k) { const x = cache[k]; return x && x.t > Date.now() ? x.v : null; },
    put(k, v, sec) { cache[k] = { v: String(v), t: Date.now() + (sec || 600) * 1000 }; cacheDirty = true; },
    remove(k) { delete cache[k]; cacheDirty = true; },
    removeAll(ks) { ks.forEach((k) => store.remove(k)); },
  };
  G.CacheService = { getScriptCache: () => store };
  const props = {
    getProperty: (k) => (k in db.props ? db.props[k] : null), getProperties: () => Object.assign({}, db.props),
    setProperty(k, v) { db.props[k] = String(v); dirty = true; return props; }, deleteProperty(k) { delete db.props[k]; dirty = true; return props; },
  };
  G.PropertiesService = { getScriptProperties: () => props };
  G.LockService = { getScriptLock: () => ({ waitLock() {}, releaseLock() {}, tryLock: () => true }) };
  const noMail = () => { throw new Error('Emails can be sent only after Lectern is connected online.'); };
  G.MailApp = { getRemainingDailyQuota: noMail, sendEmail: noMail };
  G.ScriptApp = { getService: () => ({ getUrl: () => '' }) };
  // Students' files: only their names go into the sheets here; js/bridge.js keeps the contents in the browser's file store
  const files = G.LecternFiles = { add: [], drop: [] };
  const folder = { getId: () => 'practice', createFile(b) { const id = 'f' + G.Utilities.getUuid(); files.add.push({ id, bytes: b.getBytes() }); return { getId: () => id }; } };
  G.DriveApp = { createFolder: () => folder, getFolderById: () => folder, getFileById: (id) => ({ getBlob: () => blob([], '', ''), setTrashed() { files.drop.push(id); } }) };
  G.Session = { getScriptTimeZone: () => '' };
  G.Logger = { log() {} };
  G.MimeType = { PDF: 'application/pdf', HTML: 'text/html' };

  const enc = new TextEncoder(), two = (n) => String(n).padStart(2, '0');
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function blob(data, mime, name) {
    const bytes = typeof data === 'string' ? enc.encode(data) : Uint8Array.from(data, (x) => x & 255);
    return { getBytes: () => bytes, getName: () => name, getAs: (m) => blob(bytes, m, name), setName(n) { name = n; return this; } };
  }
  let table;
  function crc(b) {
    if (!table) table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
    let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = table[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0;
  }
  function zip(files, name) {
    const parts = [], dir = []; let at = 0;
    const le = (n, w) => Array.from({ length: w }, (_, i) => (n >>> (8 * i)) & 255);
    files.forEach((f) => {
      const b = f.getBytes(), n = enc.encode(f.getName()), h = [].concat(le(20, 2), le(0x800, 2), le(0, 2), le(0, 2), le(0x5c21, 2), le(crc(b), 4), le(b.length, 4), le(b.length, 4), le(n.length, 2), le(0, 2));
      parts.push(Uint8Array.from([0x50, 0x4b, 3, 4].concat(h)), n, b);
      dir.push(Uint8Array.from([0x50, 0x4b, 1, 2].concat(le(20, 2), h, le(0, 2), le(0, 2), le(0, 2), le(0, 4), le(at, 4))), n);
      at += 30 + n.length + b.length;
    });
    const size = dir.reduce((s, x) => s + x.length, 0), all = parts.concat(dir, [Uint8Array.from([0x50, 0x4b, 5, 6, 0, 0, 0, 0].concat(le(files.length, 2), le(files.length, 2), le(size, 4), le(at, 4), [0, 0]))]);
    const out = new Uint8Array(all.reduce((s, x) => s + x.length, 0)); let p = 0; all.forEach((x) => { out.set(x, p); p += x.length; });
    return blob(out, 'application/zip', name);
  }
  G.Utilities = {
    getUuid: () => { const h = Array.from(G.crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, '0')).join(''); return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join('-'); },
    formatDate: (d, z, f) => f.replace(/yyyy|MMM|MM|dd|HH|mm|ss/g, (k) => ({ yyyy: d.getFullYear(), MMM: MON[d.getMonth()], MM: two(d.getMonth() + 1), dd: two(d.getDate()), HH: two(d.getHours()), mm: two(d.getMinutes()), ss: two(d.getSeconds()) }[k])),
    newBlob: blob, zip, base64Decode: (s) => Uint8Array.from(G.atob(s), (c) => c.charCodeAt(0)),
    base64Encode(b) { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return G.btoa(s); },
  };
  /** Runs one exam function the way Google would: load, run, save. */
  G.LecternEngine = {
    SHEETS, CACHE,
    run(fn, args) { open(); try { const r = G[fn].apply(null, args || []); return r === undefined ? null : JSON.parse(JSON.stringify(r)); } finally { close(); } },
    ready() { return !!disk.get(SHEETS); },
    /** First use: makes the sheets. Sample quiz only while the app shows invented students. */
    start(sample) {
      if (this.ready()) return;
      open();
      G.setup();
      const keep = (n, f) => { const s = db.sheets[n]; s.d = s.d.filter((r, i) => !i || f(r)); };
      keep('Roster', () => false); if (!sample) ['Quizzes', 'Questions', 'Courses'].forEach((n) => keep(n, () => false));
      props.setProperty('TEACHER_PASSWORD', G.Utilities.getUuid());
      dirty = true; close();
    },
    password() { open(); return db.props.TEACHER_PASSWORD; },
    code(sid) { open(); const s = db.sheets.Roster; if (!s) return ''; const h = s.d[0], r = s.d.find((x, i) => i && String(x[h.indexOf('StudentID')]) === sid); return r ? String(r[h.indexOf('Code')]) : ''; },
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
