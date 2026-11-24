// Builds docs/Manual-de-Usuario.pdf from docs/manual-usuario.md.
//
//   node scripts/build-manual.mjs
//
// The Markdown is rendered to HTML with `marked`, styled with print CSS (screenshots included
// as embedded images) and printed to PDF with the installed Microsoft Edge through
// playwright-core. Run `node scripts/screenshots.mjs` first if the screenshots changed.
// Environment override: EDGE_PATH.
import { readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { marked } from 'marked';
import { chromium } from 'playwright-core';

const EDGE_PATH = process.env.EDGE_PATH ?? 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const DOCS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs');
const SOURCE = path.join(DOCS_DIR, 'manual-usuario.md');
const TEMP_HTML = path.join(DOCS_DIR, '.manual-usuario.tmp.html');
const OUTPUT = path.join(DOCS_DIR, 'Manual-de-Usuario.pdf');

const CSS = `
  @page { size: A4; margin: 18mm 16mm 20mm; }
  * { box-sizing: border-box; }
  body { font: 10.5pt/1.5 'Segoe UI', Arial, sans-serif; color: #1b2430; margin: 0; }
  h1, h2, h3 { font-family: Georgia, 'Times New Roman', serif; color: #0b3a5c; line-height: 1.25; }
  h2 { font-size: 17pt; border-bottom: 2px solid #b93c0a; padding-bottom: 4px; margin-top: 26px; break-before: page; }
  h2.first { break-before: auto; }
  h3 { font-size: 13pt; margin-top: 20px; break-after: avoid; }
  p, li { orphans: 3; widows: 3; }
  a { color: #0b3a5c; }
  code { background: #eef2f6; padding: 1px 4px; border-radius: 3px; font-size: 0.92em; }
  img { max-width: 100%; height: auto; border: 1px solid #d5dce5; border-radius: 4px; display: block; margin: 8px auto 14px; max-height: 165mm; object-fit: contain; }
  p > img { break-inside: avoid; }
  p:has(+ p > img), h3 + p { break-after: avoid; }
  table { border-collapse: collapse; width: 100%; margin: 10px 0 14px; break-inside: avoid; font-size: 9.5pt; }
  th, td { border: 1px solid #d5dce5; padding: 5px 8px; text-align: left; vertical-align: top; }
  th { background: #e3edf5; color: #0b3a5c; }
  td img { margin: 0 auto; border-radius: 3px; max-height: 120mm; }
  blockquote { margin: 10px 0; padding: 6px 12px; background: #fff1c9; border-left: 4px solid #f5b400; color: #6b4600; }
  blockquote p { margin: 4px 0; }
  .cover { text-align: center; padding: 70mm 10mm 0; break-after: page; }
  .cover h1 { font-size: 34pt; margin-bottom: 4px; }
  .cover .brand-news { color: #b93c0a; }
  .cover p { font-size: 13pt; color: #546070; }
  .toc { break-after: page; }
  .toc h2 { break-before: auto; }
  .toc ol { line-height: 2; font-size: 12pt; }
`;

function splitTitle(html) {
  // Remove the document title (h1) and the course line; the cover page repeats them.
  return html.replace(/<h1>[\s\S]*?<\/h1>\s*(<p>[\s\S]*?<\/p>)?/, '');
}

async function main() {
  const markdown = await readFile(SOURCE, 'utf8');
  let body = splitTitle(await marked.parse(markdown, { gfm: true }));

  const headings = [];
  body = body.replace(/<h2>([\s\S]*?)<\/h2>/g, (_match, text) => {
    const id = `sec-${headings.length + 1}`;
    headings.push({ id, text });
    return `<h2 id="${id}">${text}</h2>`;
  });
  const toc = `<section class="toc"><h2>Contenido</h2><ol>${headings
    .map((h) => `<li><a href="#${h.id}">${h.text.replace(/^\d+\.\s*/, '')}</a></li>`)
    .join('')}</ol></section>`;
  body = body.replace('<h2 id="sec-1">', '<h2 id="sec-1" class="first">');

  const cover = `<section class="cover">
    <h1>Global<span class="brand-news">News</span></h1>
    <h1 style="font-size:22pt">Manual de Usuario</h1>
    <p>Perfiles Cliente, Cliente Publicitario y Administrador</p>
    <p>Programación en Ambiente Web II &middot; III Cuatrimestre 2026</p>
  </section>`;

  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Manual de Usuario - GlobalNews</title>
    <style>${CSS}</style></head><body>${cover}${toc}${body}</body></html>`;
  await writeFile(TEMP_HTML, html, 'utf8');

  const browser = await chromium.launch({ executablePath: EDGE_PATH, headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(pathToFileURL(TEMP_HTML).href, { waitUntil: 'load' });
    // Make sure every screenshot finished decoding before printing.
    await page.waitForFunction(() => [...document.images].every((img) => img.complete && img.naturalWidth > 0));
    await page.pdf({
      path: OUTPUT,
      format: 'A4',
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate:
        '<div style="width:100%;font:8px Arial;color:#546070;padding:0 16mm;display:flex;justify-content:space-between">' +
        '<span>GlobalNews - Manual de Usuario</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>',
    });
    const images = await page.evaluate(() => document.images.length);
    console.log(`PDF written to ${OUTPUT} (${images} images embedded)`);
  } finally {
    await browser.close();
    await rm(TEMP_HTML, { force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
