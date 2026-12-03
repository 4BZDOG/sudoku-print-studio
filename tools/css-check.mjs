#!/usr/bin/env node
// CSS syntax check — IDENTICAL in maths-suite, puzzle-suite and
// sudoku-print-studio (see DESIGN.md).
//
//   node tools/css-check.mjs <file.css | file.html> ...
//
// Parses each stylesheet (or each <style> block of an HTML file) with esbuild
// and fails on anything it warns about: an unbalanced brace, a stray value
// with no property ("2em;"), an unknown property name, a selector that lost
// its rule. A broken rule does not stop a browser: it silently drops that rule
// and sometimes every rule after it, which is how a damaged edit can ship.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let esbuild;
try { esbuild = require('esbuild'); } catch {
  console.error('css-check: esbuild is not installed. Run `npm install` (or `npm ci`) first.');
  process.exit(2);
}

const files = process.argv.slice(2);
if (!files.length) { console.error('usage: node tools/css-check.mjs <file.css|file.html> ...'); process.exit(2); }

let problems = 0;
for (const file of files) {
  const src = readFileSync(file, 'utf8');
  const chunks = [];
  if (/\.html?$/i.test(file)) {
    const re = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
    let m;
    while ((m = re.exec(src))) {
      const line = src.slice(0, m.index + m[0].indexOf('>') + 1).split('\n').length;   // line the CSS starts on
      chunks.push({ css: m[1], offset: line - 1 });
    }
  } else {
    chunks.push({ css: src, offset: 0 });
  }
  let n = 0;
  for (const { css, offset } of chunks) {
    let warnings;
    try {
      ({ warnings } = await esbuild.transform(css, { loader: 'css', logLevel: 'silent' }));
    } catch (e) {
      warnings = e.errors && e.errors.length ? e.errors : [{ text: e.message }];   // a hard parse error
    }
    for (const w of warnings) {
      n++;
      const loc = w.location ? `${w.location.line + offset}:${w.location.column + 1}` : '?';
      console.log(`${file}:${loc}  ${w.text}` + (w.location ? `\n    ${w.location.lineText.trim()}` : ''));
    }
  }
  problems += n;
  console.log(`${n ? 'FAIL' : 'ok  '} ${file} (${chunks.length} stylesheet${chunks.length === 1 ? '' : 's'}, ${n} problem${n === 1 ? '' : 's'})`);
}
process.exit(problems ? 1 : 0);
