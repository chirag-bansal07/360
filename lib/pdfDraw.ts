// A drawing made of lines, circles and texts, measured in millimetres from the top left corner. The same list is shown on the
// screen and written into a PDF file, so both are always equal. The PDF is written here, without a library: lines stay lines and texts stay texts.
export type Shape =
  | { t: 'l'; p: number[]; c?: string; w?: number; dash?: boolean; close?: boolean; fill?: string }
  | { t: 'c'; x: number; y: number; r: number; c?: string; w?: number; fill?: string }
  | { t: 't'; x: number; y: number; v: string; s: number; b?: boolean; a?: 'm' | 'e'; c?: string }
  | { t: 'i'; x: number; y: number; w: number; h: number }; // the logo, fitted into this box
export type Sheet = { w: number; h: number; shapes: Shape[] };
export const INK = '#1d1d1f';

// Widths of Helvetica (the font every PDF reader has), in thousandths of its size. Arial on the screen has the same ones.
const REG = '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584'.split(' ').map(Number);
const BOLD = '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584'.split(' ').map(Number);
const MORE: Record<string, number> = { '°': 400, '×': 584, '·': 278, '²': 333, '±': 584, '–': 556, '—': 1000, '…': 1000, '•': 350, '‘': 222, '’': 222, '“': 333, '”': 333 };
export function textWidth(v: string, size: number, bold = false): number {
  let n = 0; for (const ch of v) { const i = ch.charCodeAt(0) - 32; n += (i >= 0 && i < 95 ? (bold ? BOLD : REG)[i] : MORE[ch]) ?? 600; }
  return (n / 1000) * size;
}
// Shortens a text to a width; a little smaller first, then cut with dots.
export function fitText(v: string, max: number, size: number, bold = false): { v: string; s: number } {
  const w = textWidth(v, size, bold); if (w <= max) return { v, s: size };
  const small = Math.max(size * 0.82, (size * max) / w); if (textWidth(v, small, bold) <= max + 0.01) return { v, s: small };
  let t = v; while (t.length > 1 && textWidth(`${t}…`, small, bold) > max) t = t.slice(0, -1);
  return { v: `${t.trimEnd()}…`, s: small };
}
export function wrapText(v: string, max: number, size: number, lines = 99): string[] {
  const out: string[] = []; let row = '';
  for (const word of v.split(/\s+/).filter(Boolean)) { const t = row ? `${row} ${word}` : word; if (row && textWidth(t, size) > max) { out.push(row); row = word; } else row = t; }
  if (row) out.push(row);
  if (out.length > lines) { out.length = lines; out[lines - 1] += ' …'; }
  return out.map((l) => fitText(l, max, size).v);
}

const ODD: Record<string, number> = { '€': 0x80, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '™': 0x99 };
const code = (ch: string) => { const c = ch.charCodeAt(0); return ODD[ch] ?? ((c >= 32 && c < 127) || (c >= 160 && c < 256) ? c : -1); };
export const plain = (v: string) => [...v].every((ch) => code(ch) >= 0);
export type Picture = { jpeg: Uint8Array; w: number; h: number }; // size in pixels
type Options = { title: string; logo?: Picture | null; raster?: (v: string, bold: boolean, color: string) => Picture | null }; // raster = a text the font has no letters for (Hindi, for example), as a picture
const MM = 72 / 25.4;
export function writePdf(sheets: Sheet[], o: Options): Uint8Array {
  const f = (n: number) => String(Math.round(n * 1000) / 1000), rgb = (c: string) => [1, 3, 5].map((i) => f(parseInt(c.slice(i, i + 2), 16) / 255)).join(' ');
  const pics: Picture[] = [], put = (p: Picture) => { const i = pics.indexOf(p); return `/P${i >= 0 ? i : pics.push(p) - 1}`; }, seen = new Map<string, Picture | null>();
  const hex = (v: string) => [...v].map((ch) => Math.max(code(ch), 0x3f * +(code(ch) < 0)).toString(16).padStart(2, '0')).join('');
  const bodies = sheets.map((sh) => {
    const y = (v: number) => f((sh.h - v) * MM), x = (v: number) => f(v * MM), out: string[] = ['1 J 1 j'];
    const image = (p: Picture, px: number, py: number, w: number, h: number) => out.push(`q ${f(w * MM)} 0 0 ${f(h * MM)} ${x(px)} ${y(py + h)} cm ${put(p)} Do Q`);
    for (const s of sh.shapes) {
      if (s.t === 'i') { if (o.logo) { const k = Math.min(s.w / o.logo.w, s.h / o.logo.h); image(o.logo, s.x, s.y + (s.h - o.logo.h * k) / 2, o.logo.w * k, o.logo.h * k); } continue; }
      if (s.t === 't') {
        const color = s.c || INK, shift = (w: number) => (s.a === 'm' ? w / 2 : s.a === 'e' ? w : 0);
        if (!s.v) continue;
        if (!plain(s.v) && o.raster) {
          const k = `${s.v}|${s.b}|${color}`; if (!seen.has(k)) seen.set(k, o.raster(s.v, !!s.b, color));
          const p = seen.get(k); if (p) { const h = s.s * 1.5, w = (p.w / p.h) * h; image(p, s.x - shift(w), s.y - h * 0.72, w, h); continue; } // the picture is one and a half letters high, its base line at 72 %
        }
        out.push(`BT ${rgb(color)} rg /${s.b ? 'B' : 'R'} ${f(s.s * MM)} Tf ${x(s.x - shift(textWidth(s.v, s.s, s.b)))} ${y(s.y)} Td <${hex(s.v)}> Tj ET`);
        continue;
      }
      const line = s.w !== 0; out.push(`${rgb(s.c || INK)} RG ${f((s.w || 0.25) * MM)} w`); if (s.fill) out.push(`${rgb(s.fill)} rg`);
      if (s.t === 'c') {
        const k = s.r * 0.5523, { x: cx, y: cy, r } = s;
        out.push(`${x(cx + r)} ${y(cy)} m ${x(cx + r)} ${y(cy - k)} ${x(cx + k)} ${y(cy - r)} ${x(cx)} ${y(cy - r)} c ${x(cx - k)} ${y(cy - r)} ${x(cx - r)} ${y(cy - k)} ${x(cx - r)} ${y(cy)} c ${x(cx - r)} ${y(cy + k)} ${x(cx - k)} ${y(cy + r)} ${x(cx)} ${y(cy + r)} c ${x(cx + k)} ${y(cy + r)} ${x(cx + r)} ${y(cy + k)} ${x(cx + r)} ${y(cy)} c h ${s.fill ? (line ? 'B' : 'f') : 'S'}`);
        continue;
      }
      if (s.dash) out.push(`[${f(1.4 * MM)} ${f(1 * MM)}] 0 d`);
      out.push(`${s.p.reduce((a, v, i) => (i % 2 ? a : `${a}${x(v)} ${y(s.p[i + 1])} ${i ? 'l' : 'm'} `), '')}${s.close ? 'h ' : ''}${s.fill ? (line ? 'B' : 'f') : 'S'}`);
      if (s.dash) out.push('[] 0 d');
    }
    return out.join('\n');
  });

  const parts: Uint8Array[] = [], at: number[] = []; let size = 0;
  const bytes = (t: string) => Uint8Array.from(t, (ch) => ch.charCodeAt(0) & 255), add = (d: string | Uint8Array) => { const b = typeof d === 'string' ? bytes(d) : d; parts.push(b); size += b.length; };
  const obj = (n: number, head: string, data?: string | Uint8Array) => { at[n] = size; add(`${n} 0 obj\n${head}`); if (data !== undefined) { add('\nstream\n'); add(data); add('\nendstream'); } add('\nendobj\n'); };
  const P = 6, C = P + sheets.length, I = C + sheets.length, last = I + pics.length;
  const utf16 = (v: string) => `<FEFF${Array.from({ length: v.length }, (_, i) => v.charCodeAt(i).toString(16).padStart(4, '0')).join('')}>`;
  add('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Count ${sheets.length} /Kids [${sheets.map((_, i) => `${P + i} 0 R`).join(' ')}] >>`);
  obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  obj(5, `<< /Title ${utf16(o.title)} /Producer (SunCraft3D) >>`);
  sheets.forEach((sh, i) => obj(P + i, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(sh.w * MM)} ${f(sh.h * MM)}] /Contents ${C + i} 0 R /Resources << /Font << /R 3 0 R /B 4 0 R >> /XObject << ${pics.map((_, k) => `/P${k} ${I + k} 0 R`).join(' ')} >> >> >>`));
  bodies.forEach((b, i) => obj(C + i, `<< /Length ${b.length} >>`, b));
  pics.forEach((p, i) => obj(I + i, `<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>`, p.jpeg));
  const xref = size;
  add(`xref\n0 ${last}\n0000000000 65535 f \n${Array.from({ length: last - 1 }, (_, i) => `${String(at[i + 1]).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${last} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const all = new Uint8Array(size); let k = 0; for (const p of parts) { all.set(p, k); k += p.length; }
  return all;
}
