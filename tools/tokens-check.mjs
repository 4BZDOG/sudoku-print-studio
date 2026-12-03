#!/usr/bin/env node
// Shared-shell token check — IDENTICAL in maths-suite, puzzle-suite and
// sudoku-print-studio (see DESIGN.md).
//
//   node tools/tokens-check.mjs <file.css | file.html> ...
//
// DESIGN.md (itself identical in the three repos) holds the canonical
// SHARED SHELL TOKENS block in a ```css fence. Each file given must contain
// that block exactly once, byte for byte, so the three apps can never drift
// apart on a shared colour, radius or shadow.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const START = /\/\* === SHARED SHELL TOKENS v\d+ /;
const endOf = (s, from) => {
  const m = /\/\* === END SHARED SHELL TOKENS v\d+ === \*\//.exec(s.slice(from));
  return m ? from + m.index + m[0].length : -1;
};

// Line endings are normalised, so a CRLF checkout is judged on its content.
const read = (f) => readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const designPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'DESIGN.md');
let design;
try { design = read(designPath); } catch { console.error(`tokens-check: cannot read ${designPath}`); process.exit(2); }
const a = design.search(START), b = a < 0 ? -1 : endOf(design, a);
if (a < 0 || b < 0) { console.error('tokens-check: no SHARED SHELL TOKENS block in DESIGN.md'); process.exit(2); }
const canon = design.slice(a, b);

const files = process.argv.slice(2);
if (!files.length) { console.error('usage: node tools/tokens-check.mjs <file> ...'); process.exit(2); }

let bad = 0;
for (const file of files) {
  let src;
  try { src = read(file); } catch { console.log(`FAIL ${file}: cannot read it`); bad++; continue; }
  const copies = src.split(canon).length - 1;
  const starts = (src.match(new RegExp(START.source, 'g')) || []).length;
  if (copies === 1 && starts === 1) { console.log(`ok   ${file} (shared shell tokens match DESIGN.md)`); continue; }
  bad++;
  if (copies === 0 && starts > 0) {
    // Point at the first line that differs from DESIGN.md.
    const i = src.search(START), e = endOf(src, i);
    const got = src.slice(i, e < 0 ? undefined : e).split('\n'), want = canon.split('\n');
    let n = want.findIndex((l, k) => l !== got[k]);
    if (n < 0) n = want.length - 1;   // the block runs on: its END marker is missing or late
    const line = src.slice(0, i).split('\n').length + n;
    console.log(`FAIL ${file}:${line} differs from DESIGN.md\n    DESIGN.md: ${JSON.stringify(want[n])}\n    ${file}: ${JSON.stringify(got[n])}`);
  } else {
    console.log(`FAIL ${file}: expected the DESIGN.md token block exactly once, found ${copies} exact cop${copies === 1 ? 'y' : 'ies'} among ${starts} block(s)`);
  }
}
process.exit(bad ? 1 : 0);
