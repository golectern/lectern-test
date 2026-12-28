/* Lectern: attendance sums and the Excel package. No screen code, so it can be tested on its own. */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(); else root.LecternAttendance = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const WORD = { P: 'Present', L: 'Late', A: 'Absent', E: 'Excused', '?': 'Not marked' };

  /**
   * o: { students, days: { date: { id: mark } }, from, to, total, limit, excused, lates }
   * A day counts for a student only if their own group had class: somebody in the group was marked.
   * total = classes planned for the whole course; excused = excused days count as absences; lates = this many lates make one absence.
   */
  function report(o) {
    const dates = Object.keys(o.days || {}).filter((d) => (!o.from || d >= o.from) && (!o.to || d <= o.to)).sort(), held = {};
    dates.forEach((d) => { held[d] = new Set(o.students.filter((s) => o.days[d][s.id]).map((s) => s.group)); });
    const used = dates.filter((d) => held[d].size);
    const rows = o.students.map((s) => {
      const r = { s, cells: used.map((d) => (held[d].has(s.group) ? o.days[d][s.id] || '?' : '')), P: 0, L: 0, A: 0, E: 0, '?': 0 };
      r.cells.forEach((m) => { if (m) r[m]++; });
      r.held = r.cells.filter(Boolean).length;
      r.absent = r.A + (o.excused ? r.E : 0) + (o.lates ? Math.floor(r.L / o.lates) : 0);
      r.pct = r.held ? r.absent / r.held : null; r.ofCourse = o.total ? r.absent / Math.max(o.total, r.held) : null;
      r.over = o.limit ? (o.total ? r.ofCourse : r.pct || 0) >= o.limit / 100 && r.absent > 0 : false;
      r.dates = used.filter((d, i) => r.cells[i] === 'A' || r.cells[i] === 'E');
      return r;
    });
    const byDay = [];
    used.forEach((d, i) => [...held[d]].sort().forEach((g) => { const c = { date: d, group: g, P: 0, L: 0, A: 0, E: 0, '?': 0 }; rows.forEach((r) => { if (r.s.group === g) c[r.cells[i]]++; }); byDay.push(c); }));
    return { dates: used, rows, byDay };
  }

  // ---------- a small Excel writer (with colours, which the free library cannot write) ----------
  const x = (s) => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const col = (n) => { let s = ''; for (n++; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };
  const serial = (iso) => Math.round(Date.UTC(+iso.slice(0, 4), iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5) + 25569;
  const S = { text: 0, head: 1, title: 2, soft: 3, num: 4, pct: 5, date: 6, dhead: 7, mark: 8, wrap: 9, bold: 10 };
  const D = (iso, s) => ({ v: serial(iso), s: s || S.date }), F = (f, v, s) => ({ f, v, s }), T = (v, s) => ({ v: String(v == null ? '' : v), s: s || 0, t: 1 }), N = (v, s) => ({ v, s: s || S.num });
  function sheet(o) {
    const w = o.cols.map((c, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + c + '" customWidth="1"/>').join('');
    const rows = o.rows.map((r, i) => '<row r="' + (i + 1) + '"' + (r.h ? ' ht="' + r.h + '" customHeight="1"' : '') + '>' + (r.c || r).map((c, j) => {
      if (!c || (c.v === '' && !c.f && !c.s)) return '';
      const at = ' r="' + col(j) + (i + 1) + '" s="' + (c.s || 0) + '"';
      if (c.f) return '<c' + at + (typeof c.v === 'string' ? ' t="str"' : '') + '><f>' + x(c.f) + '</f><v>' + x(c.v) + '</v></c>';
      return c.t ? '<c' + at + ' t="inlineStr"><is><t xml:space="preserve">' + x(c.v) + '</t></is></c>' : '<c' + at + '><v>' + c.v + '</v></c>';
    }).join('') + '</row>').join('');
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane' + (o.fx ? ' xSplit="' + o.fx + '"' : '') + ' ySplit="' + o.fy + '" topLeftCell="' + col(o.fx || 0) + (o.fy + 1) + '" activePane="' + (o.fx ? 'bottomRight' : 'bottomLeft') + '" state="frozen"/></sheetView></sheetViews><cols>' + w + '</cols><sheetData>' + rows + '</sheetData>' +
      (o.filter ? '<autoFilter ref="' + o.filter + '"/>' : '') + (o.cf || '') + '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>';
  }
  const fill = (c) => '<fill><patternFill patternType="solid"><fgColor rgb="FF' + c + '"/></patternFill></fill>', dxf = (f, b) => '<dxf><font><b/><color rgb="FF' + f + '"/></font><fill><patternFill><bgColor rgb="FF' + b + '"/></patternFill></fill></dxf>';
  const line = '<border><left/><right/><top/><bottom style="thin"><color rgb="FFE2E0EE"/></bottom><diagonal/></border>';
  const xf = (o) => '<xf numFmtId="' + (o.n || 0) + '" fontId="' + (o.f || 0) + '" fillId="' + (o.b || 0) + '" borderId="' + (o.l === 0 ? 0 : 1) + '" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"' + (o.h ? ' horizontal="' + o.h + '"' : '') + (o.w ? ' wrapText="1"' : '') + '/></xf>';
  const STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="3"><numFmt numFmtId="164" formatCode="ddd\\ d\\ mmm\\ yyyy"/><numFmt numFmtId="165" formatCode="d\\ mmm"/><numFmt numFmtId="166" formatCode="0.0%"/></numFmts>' +
    '<fonts count="5"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="16"/><color rgb="FF4C1D95"/><name val="Calibri"/></font><font><sz val="10"/><color rgb="FF64748B"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
    '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' + fill('5B3FD6') + '</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>' + line + '</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="11">' +
    [{ h: 'left' }, { f: 1, b: 2, w: 1 }, { f: 2, l: 0 }, { f: 3, l: 0 }, { h: 'center' }, { n: 166, h: 'center' }, { n: 164, h: 'left' }, { n: 165, f: 1, b: 2, h: 'center' }, { h: 'center' }, { w: 1 }, { f: 4 }].map(xf).join('') +
    '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles><dxfs count="5">' + dxf('166534', 'DCFCE7') + dxf('92400E', 'FEF3C7') + dxf('991B1B', 'FECACA') + dxf('1E40AF', 'DBEAFE') + dxf('64748B', 'F1F5F9') + '</dxfs></styleSheet>';
  const cf = (ref, list) => '<conditionalFormatting sqref="' + ref + '">' + list.map(([v, d], i) => '<cfRule type="cellIs" dxfId="' + d + '" priority="' + (i + 1) + '" operator="equal"><formula>"' + v + '"</formula></cfRule>').join('') + '</conditionalFormatting>';

  let table;
  function crc(b) {
    if (!table) table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
    let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = table[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0;
  }
  /** files: [{ name, data: text or bytes }] in one .zip (nothing is compressed). */
  function zip(files) {
    const enc = new TextEncoder(), parts = [], dir = []; let at = 0;
    const le = (n, w) => Array.from({ length: w }, (_, i) => (n >>> (8 * i)) & 255);
    files.forEach((f) => {
      const b = typeof f.data === 'string' ? enc.encode(f.data) : f.data, n = enc.encode(f.name), h = [].concat(le(20, 2), le(0x800, 2), le(0, 2), le(0, 2), le(0x5c21, 2), le(crc(b), 4), le(b.length, 4), le(b.length, 4), le(n.length, 2), le(0, 2));
      parts.push(Uint8Array.from([0x50, 0x4b, 3, 4].concat(h)), n, b); dir.push(Uint8Array.from([0x50, 0x4b, 1, 2].concat(le(20, 2), h, le(0, 2), le(0, 2), le(0, 2), le(0, 4), le(at, 4))), n); at += 30 + n.length + b.length;
    });
    const size = dir.reduce((s, y) => s + y.length, 0), all = parts.concat(dir, [Uint8Array.from([0x50, 0x4b, 5, 6, 0, 0, 0, 0].concat(le(files.length, 2), le(files.length, 2), le(size, 4), le(at, 4), [0, 0]))]), out = new Uint8Array(all.reduce((s, y) => s + y.length, 0)); let p = 0;
    all.forEach((y) => { out.set(y, p); p += y.length; }); return out;
  }

  /** The whole package: Summary, Register, Absences and Class dates. Change a letter in the Register and the Summary follows. */
  function excel(o) {
    const R = report(o), alt = o.students.some((s) => s.alt), who = (s) => [T(s.id), T(s.name, S.bold)].concat(alt ? [T(s.alt)] : [], [T(s.group)]), W = alt ? [12, 28, 28, 10] : [12, 30, 10], lead = W.length;
    const names = ['Student ID', 'Name'].concat(alt ? ['Second name'] : [], ['Group']), H = (a) => ({ h: 32, c: a.map((t) => T(t, S.head)) }), nd = R.dates.length;
    const range = R.dates.length ? R.dates[0] + ' to ' + R.dates[nd - 1] : 'no class days yet';
    const rules = ['Late counts as attended' + (o.lates ? ', and every ' + o.lates + ' lates count as one absence' : ''), 'excused days ' + (o.excused ? 'count' : 'do not count') + ' as absences'].join('; ') + '.';
    // Register
    const rh = 3, a = col(lead), z = col(lead + Math.max(1, nd) - 1), reg = [{ h: 24, c: [T(o.title + ': register', S.title)] }, [T('P present, L late, A absent, E excused, ? class held but not marked, empty: no class for this group', S.soft)], { h: 24, c: names.map((t) => T(t, S.head)).concat(R.dates.map((d) => D(d, S.dhead))) }]
      .concat(R.rows.map((r) => who(r.s).concat(r.cells.map((m) => (m ? T(m, S.mark) : null)))));
    // Summary, worked out from the Register
    const sHead = names.concat(['Classes held', 'Present', 'Late', 'Absent', 'Excused', 'Absences counted', '% absent (classes held)'], o.total ? ['% of course absent'] : [], o.limit ? ['Limit ' + o.limit + '%'] : [], ['Dates not present']);
    const c = (i) => col(lead + i), nice = (d) => new Date(d + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    const sum = [{ h: 24, c: [T(o.title + ': attendance', S.title)] }, [T(range + '. ' + nd + ' class dates.' + (o.total ? ' Whole course: ' + o.total + ' classes.' : ''), S.soft)], [T(rules, S.soft)], H(sHead)].concat(R.rows.map((r, i) => {
      const n = i + 5, q = i + rh + 1, rg = 'Register!$' + a + q + ':$' + z + q, cnt = (m) => 'COUNTIF(' + rg + ',"' + m + '")', A = c(5) + n;
      const cells = [F('COUNTA(' + rg + ')', r.held, S.num), F(cnt('P'), r.P, S.num), F(cnt('L'), r.L, S.num), F(cnt('A'), r.A, S.num), F(cnt('E'), r.E, S.num),
        F(c(3) + n + (o.excused ? '+' + c(4) + n : '') + (o.lates ? '+INT(' + c(2) + n + '/' + o.lates + ')' : ''), r.absent, S.num), F('IF(' + c(0) + n + '=0,"",' + A + '/' + c(0) + n + ')', r.pct === null ? '' : r.pct, S.pct)];
      if (o.total) cells.push(F(A + '/MAX(' + o.total + ',' + c(0) + n + ')', r.ofCourse, S.pct));
      if (o.limit) cells.push(F('IF(AND(' + A + '>0,N(' + c(o.total ? 7 : 6) + n + ')>=' + o.limit / 100 + '),"Over limit","")', r.over ? 'Over limit' : '', S.num));
      return who(r.s).concat(cells, [T(r.dates.map((d) => nice(d) + (o.days[d][r.s.id] === 'E' ? ' (excused)' : '')).join(', '), S.wrap)]);
    }));
    const dayName = (d) => new Date(d + 'T12:00').toLocaleDateString('en-GB', { weekday: 'long' });
    const ab = []; R.rows.forEach((r) => R.dates.forEach((d, i) => { if (r.cells[i] === 'A' || r.cells[i] === 'E') ab.push([T(r.s.id), T(r.s.name, S.bold)].concat(alt ? [T(r.s.alt)] : [], [T(r.s.group), D(d), T(dayName(d)), T(WORD[r.cells[i]], S.num)])); }));
    const sheets = [
      { name: 'Summary', d: sheet({ cols: W.concat([9, 9, 8, 9, 9, 11, 13], o.total ? [13] : [], o.limit ? [12] : [], [60]), rows: sum, fy: 4, fx: 2, filter: 'A4:' + col(sHead.length - 1) + (R.rows.length + 4), cf: o.limit ? cf(c(o.total ? 8 : 7) + '5:' + c(o.total ? 8 : 7) + (R.rows.length + 4), [['Over limit', 2]]) : '' }) },
      { name: 'Register', d: sheet({ cols: W.concat(R.dates.map(() => 8)), rows: reg, fy: 3, fx: 2, cf: nd && R.rows.length ? cf(a + '4:' + z + (R.rows.length + 3), [['P', 0], ['L', 1], ['A', 2], ['E', 3], ['?', 4]]) : '' }) },
      { name: 'Absences', d: sheet({ cols: W.concat([18, 13, 12]), rows: [{ h: 24, c: [T(o.title + ': every day a student was not present', S.title)] }, [T(ab.length + ' in total', S.soft)], H(names.concat(['Date', 'Day', 'Mark']))].concat(ab), fy: 3, filter: 'A3:' + col(lead + 2) + Math.max(4, ab.length + 3), cf: cf(col(lead + 2) + '4:' + col(lead + 2) + Math.max(4, ab.length + 3), [['Absent', 2], ['Excused', 3]]) }) },
      { name: 'Class dates', d: sheet({ cols: [18, 13, 12, 10, 8, 10, 10, 12, 14], rows: [{ h: 24, c: [T(o.title + ': class dates', S.title)] }, [T(range, S.soft)], H(['Date', 'Day', 'Group', 'Present', 'Late', 'Absent', 'Excused', 'Not marked', '% present'])].concat(R.byDay.map((d, i) => { const n = i + 4; const k = d.P + d.L + d.A + d.E; return [D(d.date), T(dayName(d.date)), T(d.group), N(d.P), N(d.L), N(d.A), N(d.E), N(d['?']), F('IF(SUM(D' + n + ':G' + n + ')=0,"",(D' + n + '+E' + n + ')/SUM(D' + n + ':G' + n + '))', k ? (d.P + d.L) / k : '', S.pct)]; })), fy: 3 }) },
    ];
    const ns = 'http://schemas.openxmlformats.org/', head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    return zip([
      { name: '[Content_Types].xml', data: head + '<Types xmlns="' + ns + 'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + sheets.map((s, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('') + '</Types>' },
      { name: '_rels/.rels', data: head + '<Relationships xmlns="' + ns + 'package/2006/relationships"><Relationship Id="rId1" Type="' + ns + 'officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
      { name: 'xl/workbook.xml', data: head + '<workbook xmlns="' + ns + 'spreadsheetml/2006/main" xmlns:r="' + ns + 'officeDocument/2006/relationships"><sheets>' + sheets.map((s, i) => '<sheet name="' + s.name + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets><calcPr fullCalcOnLoad="1"/></workbook>' },
      { name: 'xl/_rels/workbook.xml.rels', data: head + '<Relationships xmlns="' + ns + 'package/2006/relationships">' + sheets.map((s, i) => '<Relationship Id="rId' + (i + 1) + '" Type="' + ns + 'officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') + '<Relationship Id="rId9" Type="' + ns + 'officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
      { name: 'xl/styles.xml', data: STYLES },
    ].concat(sheets.map((s, i) => ({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: s.d }))));
  }
  return { report, excel, zip, WORD };
});
