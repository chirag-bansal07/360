// Prints /guide to public/guide/SunCraft3D-User-Guide.pdf.   PLAYWRIGHT=… CHROME=… BASE=… node scripts/guide/pdf.mjs
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { chromium } = createRequire(path.join(process.env.PLAYWRIGHT || ROOT, 'x.js'))('playwright');
const out = process.env.PDF || path.join(ROOT, 'public', 'guide', 'SunCraft3D-User-Guide.pdf');
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const page = await browser.newPage();
await page.goto(`${process.env.BASE || 'http://127.0.0.1:3611'}/guide`, { waitUntil: 'networkidle' });
// the report's own print rule has no margins; the guide needs room for the running head and the page number
await page.evaluate(() => {
  const text = "font: 8.5pt 'Segoe UI', Arial, sans-serif; color: #5b5b60;";
  const inner = (name, head) => `@page ${name} { size: A4 portrait; margin: 21mm 15mm 18mm; @top-left { content: "SunCraft3D User Guide"; ${text} } @top-right { content: "${head}"; ${text} } @bottom-right { content: counter(page); ${text} font-weight: 600; } }`;
  const heads = [...document.querySelectorAll('.g-ch')].map((h, i) => inner('ch' + (i + 1), [...h.childNodes].map((n) => n.textContent.trim()).join('  ')));
  const s = document.createElement('style');
  s.textContent = `@page { size: A4 portrait; margin: 0; } @page cover { size: A4 portrait; margin: 0; } ${inner('front', 'Contents')} ${heads.join(' ')}`;
  document.head.append(s);
});
await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
const print = () => page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true, outline: true, tagged: true });

// Which page every linked heading is on, read from the printed file: the page tree gives the order of the pages, "Dests" the page of each heading.
function pagesOf(pdf) {
  const src = pdf.toString('latin1'), objs = new Map([...src.matchAll(/(?:^|\n)(\d+) 0 obj\s([\s\S]*?)\sendobj/g)].map((m) => [m[1], m[2]]));
  const root = objs.get(src.match(/\/Root (\d+) 0 R/)[1]), order = [];
  const walk = (n) => { const o = objs.get(n) || ''; if (/\/Type\s*\/Pages\b/.test(o)) for (const k of o.match(/\/Kids\s*\[([^\]]*)\]/)[1].matchAll(/(\d+) 0 R/g)) walk(k[1]); else order.push(n); };
  walk(root.match(/\/Pages (\d+) 0 R/)[1]);
  const d = root.match(/\/Dests (\d+) 0 R/), dests = d ? objs.get(d[1]) : src, out = {};
  for (const m of dests.matchAll(/\/([A-Za-z0-9-]+)\s*\[(\d+) 0 R\s*\/XYZ/g)) out[m[1]] = order.indexOf(m[2]) + 1;
  return out;
}
const fill = (at) => page.evaluate((map) => { const lost = []; for (const e of document.querySelectorAll('.g-toc em[data-page]')) { const n = map[e.dataset.page]; if (n) e.textContent = n; else lost.push(e.dataset.page); } return lost; }, at);
const first = pagesOf(await print()), lost = await fill(first);
if (lost.length) throw new Error('No page found for: ' + lost.join(', '));
const file = await print(), again = pagesOf(file);
for (const k of Object.keys(first)) if (first[k] !== again[k]) throw new Error(`"${k}" moved from page ${first[k]} to ${again[k]} when the contents were filled in`);
fs.writeFileSync(out, file);
await browser.close();
console.log('written', out);
