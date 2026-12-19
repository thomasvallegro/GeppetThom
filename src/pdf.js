// Mini scrittore PDF (A4, Helvetica/Courier, immagini JPEG), senza dipendenze.
const W = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const FOLD = { 'à':'a','á':'a','è':'e','é':'e','ì':'i','í':'i','ò':'o','ó':'o','ù':'u','ú':'u','À':'A','È':'E','É':'E','Ì':'I','Ò':'O','Ù':'U' };
const clean = (s) => String(s).replace(/[\u2013\u2014]/g, '-').replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/\u2192/g, '->').replace(/\u2265/g, '>=').replace(/\u2264/g, '<=').replace(/\u2248/g, '~').replace(/\u2022/g, '-').replace(/[^\x00-\xFF]/g, '?');
const cw = (c, mono, bold) => { if (mono) return 600; const b = FOLD[c] || c; const k = b.charCodeAt(0); const w = k >= 32 && k <= 126 ? W[k - 32] : 556; return bold ? w * 1.06 : w; };
export const textW = (s, size, o = {}) => { let t = 0; for (const c of s) t += cw(c, o.mono, o.bold); return t * size / 1000; };
const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

export class Doc {
  constructor(title) { this.title = title; this.pages = []; this.images = []; this.M = 54; this.PW = 595.28; this.PH = 841.89; this.newPage(); }
  newPage() { this.cur = { ops: [], imgs: new Set() }; this.pages.push(this.cur); this.y = this.PH - this.M; }
  need(h) { if (this.y - h < this.M + 18) this.newPage(); }
  text(s, x, y, size, o = {}) { const f = o.mono ? 'F3' : o.bold ? 'F2' : 'F1'; const col = o.color || [0, 0, 0]; this.cur.ops.push(`BT ${col.join(' ')} rg /${f} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td (${esc(clean(s))}) Tj ET`); }
  wrap(s, size, width, o = {}) {
    const out = []; for (const para of clean(s).split('\n')) {
      let line = ''; for (const wd of para.split(/(\s+)/)) { if (!wd) continue; if (textW(line + wd, size, o) > width && line.trim()) { out.push(line.trimEnd()); line = wd.trimStart(); } else line += wd; }
      out.push(line.trimEnd()); }
    return out;
  }
  h1(s) { this.need(40); this.y -= 8; this.text(s, this.M, this.y - 20, 20, { bold: true, color: [0.75, 0.45, 0.1] }); this.y -= 34; }
  h2(s) { this.need(30); this.y -= 8; this.text(s, this.M, this.y - 14, 13, { bold: true, color: [0.2, 0.2, 0.25] }); this.y -= 24; }
  p(s, o = {}) { const size = o.size || 10, lh = size * 1.4, x = this.M + (o.indent || 0); for (const l of this.wrap(s, size, this.PW - 2 * this.M - (o.indent || 0), o)) { this.need(lh); this.y -= lh; this.text(l, x, this.y, size, o); } this.y -= 4; }
  ul(items, o = {}) { const size = 10, lh = 14; for (const it of items) { const ls = this.wrap(it, size, this.PW - 2 * this.M - 16); ls.forEach((l, i) => { this.need(lh); this.y -= lh; if (i === 0) this.text('-', this.M + 4, this.y, size); this.text(l, this.M + 16, this.y, size); }); } this.y -= 4; }
  ol(items) { const size = 10, lh = 14; items.forEach((it, n) => { const ls = this.wrap(it, size, this.PW - 2 * this.M - 22); ls.forEach((l, i) => { this.need(lh); this.y -= lh; if (i === 0) this.text((n + 1) + '.', this.M + 2, this.y, size, { bold: true }); this.text(l, this.M + 22, this.y, size); }); this.y -= 2; }); this.y -= 4; }
  table(rows, widths, o = {}) { const size = 9, pad = 3; const tw = widths.reduce((a, b) => a + b, 0);
    rows.forEach((r, ri) => { const cells = r.map((c, i) => this.wrap(String(c), size, widths[i] - 2 * pad, { bold: ri === 0 && o.header !== false })); const n = Math.max(...cells.map(c => c.length)); const h = n * 12 + 2 * pad; this.need(ri === 0 ? h + 34 : h);
      if (ri === 0 && o.header !== false) this.cur.ops.push(`0.93 0.9 0.85 rg ${this.M} ${(this.y - h).toFixed(2)} ${tw} ${h} re f`);
      let x = this.M; cells.forEach((c, i) => { c.forEach((l, k) => this.text(l, x + pad, this.y - pad - 9 - k * 12, size, { bold: ri === 0 && o.header !== false })); x += widths[i]; });
      this.cur.ops.push(`0.8 w 0.7 G ${this.M} ${(this.y - h).toFixed(2)} m ${this.M + tw} ${(this.y - h).toFixed(2)} l S`); this.y -= h; }); this.y -= 8; }
  code(s) { const size = 8, lh = 10.5; const lines = []; for (const l of String(s).split('\n')) { const t = clean(l); const max = Math.floor((this.PW - 2 * this.M - 12) / (size * 0.6)); for (let i = 0; i < Math.max(1, t.length); i += max) lines.push(t.slice(i, i + max)); }
    let i = 0; while (i < lines.length) { const room = Math.max(3, Math.floor((this.y - this.M - 24) / lh)); const chunk = lines.slice(i, i + room); const h = chunk.length * lh + 8; this.need(h); this.cur.ops.push(`0.95 0.95 0.95 rg ${this.M} ${(this.y - h).toFixed(2)} ${this.PW - 2 * this.M} ${h} re f`); chunk.forEach((l, k) => this.text(l, this.M + 6, this.y - 11 - k * lh, size, { mono: true })); this.y -= h + 2; i += chunk.length; } this.y -= 6; }
  image(jpeg, w, h, width, caption) { const id = this.images.length; this.images.push({ data: jpeg, w, h }); const dw = Math.min(width, this.PW - 2 * this.M), dh = dw * h / w; this.need(dh + 18); const x = this.M + (this.PW - 2 * this.M - dw) / 2;
    this.cur.imgs.add(id); this.cur.ops.push(`q ${dw.toFixed(2)} 0 0 ${dh.toFixed(2)} ${x.toFixed(2)} ${(this.y - dh).toFixed(2)} cm /Im${id} Do Q`); this.y -= dh + 4; if (caption) { this.text(caption, this.M, this.y - 8, 8.5, { color: [0.4, 0.4, 0.4] }); this.y -= 16; } }
  gap(n = 8) { this.y -= n; }
  build() {
    const objs = []; const add = (b) => { objs.push(b); return objs.length; };
    const enc = (s) => { const a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i) & 255; return a; };
    const cat = add(null), pages = add(null), f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'), f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'), f3 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>');
    const imgIds = this.images.map(im => add({ stream: im.data, dict: `/Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode` }));
    const pageIds = [];
    this.pages.forEach((pg, i) => {
      pg.ops.push(`BT 0.5 0.5 0.5 rg /F1 8 Tf ${this.M} 28 Td (GeppetThom - ${esc(clean(this.title))} - pagina ${i + 1} di ${this.pages.length}) Tj ET`);
      const content = add({ stream: enc(pg.ops.join('\n')), dict: '' });
      const xo = [...pg.imgs].map(k => `/Im${k} ${imgIds[k]} 0 R`).join(' ');
      pageIds.push(add(`<< /Type /Page /Parent ${pages} 0 R /MediaBox [0 0 ${this.PW} ${this.PH}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R /F3 ${f3} 0 R >> /XObject << ${xo} >> >> /Contents ${content} 0 R >>`));
    });
    objs[cat - 1] = `<< /Type /Catalog /Pages ${pages} 0 R >>`; objs[pages - 1] = `<< /Type /Pages /Kids [${pageIds.map(i => i + ' 0 R').join(' ')}] /Count ${pageIds.length} >>`;
    const chunks = []; let off = 0; const offs = []; const push = (u) => { chunks.push(u); off += u.length; };
    push(enc('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'));
    objs.forEach((o, i) => { offs.push(off); push(enc(`${i + 1} 0 obj\n`)); if (typeof o === 'string') push(enc(o)); else { push(enc(`<< ${o.dict} /Length ${o.stream.length} >>\nstream\n`)); push(o.stream); push(enc('\nendstream')); } push(enc('\nendobj\n')); });
    const xr = off; push(enc(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${objs.length + 1} /Root ${cat} 0 R >>\nstartxref\n${xr}\n%%EOF\n`));
    const out = new Uint8Array(off); let p = 0; for (const c of chunks) { out.set(c, p); p += c.length; } return out;
  }
}
