// Prints /guide to public/guide/SunCraft3D-User-Guide.pdf.   PLAYWRIGHT=… CHROME=… BASE=… node scripts/guide/pdf.mjs
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { chromium } = createRequire(path.join(process.env.PLAYWRIGHT || ROOT, 'x.js'))('playwright');
const out = process.env.PDF || path.join(ROOT, 'public', 'guide', 'SunCraft3D-User-Guide.pdf');
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const page = await browser.newPage();
await page.goto(`${process.env.BASE || 'http://127.0.0.1:3611'}/guide`, { waitUntil: 'networkidle' });
// the report's own print rule has no margins; the guide needs room for them and for the page number
await page.addStyleTag({ content: '@page { size: A4 portrait; margin: 16mm 15mm 18mm; }' });
await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
await page.pdf({ path: out, format: 'A4', printBackground: true, preferCSSPageSize: true, displayHeaderFooter: true, outline: true, tagged: true, headerTemplate: '<span></span>',
  footerTemplate: '<div style="width:100%;font:8px Segoe UI,Arial;color:#6e6e73;padding:0 15mm;display:flex;justify-content:space-between"><span>SunCraft3D user guide</span><span class="pageNumber"></span></div>' });
await browser.close();
console.log('written', out);
