#!/usr/bin/env node
'use strict';
/*
 * Playwright QA harness for the single-file "Printable A4 Sudoku Studio" app.
 *
 * Usage:   node run-tests.js <path-to-html>
 * Output:  PASS/FAIL lines on stdout, JSON summary in results-<basename>.json
 *          next to this script.
 */
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright');
const { isCompleteValid, countSolutions } = require('./solver');

const htmlArg = process.argv[2];
if (!htmlArg) {
  console.error('usage: node run-tests.js <path-to-html>');
  process.exit(2);
}
const HTML = path.resolve(htmlArg);
const BASE = path.basename(HTML, path.extname(HTML));
const FILE_URL = pathToFileURL(HTML).href;
const RESULTS_PATH = path.join(__dirname, `results-${BASE}.json`);

const TITLES = {
  T1: 'Puzzle validity (per difficulty)',
  T2: 'Class-set uniqueness and generation time',
  T3: 'Page counts vs PDF pages (print overflow)',
  T4: 'Interaction',
  T5: 'Console / page errors',
  T6: 'Paper rule (pageRuleStyle)',
  T7: 'Sidebar (focus, drawer, layout)',
};

const checks = [];
const info = {};
const consoleErrors = [];

function record(test, name, pass, detail = '') {
  checks.push({ test, name, pass: !!pass, detail: String(detail) });
  const tag = pass ? 'PASS' : 'FAIL';
  const d = detail ? `  (${detail})` : '';
  console.log(`${tag}  [${test}] ${name}${d}`);
}

function note(test, key, value) {
  if (!info[test]) info[test] = {};
  info[test][key] = value;
}

async function scenario(test, label, fn) {
  try {
    return await fn();
  } catch (e) {
    const msg = String((e && e.message) || e).split('\n')[0];
    record(test, `${label}: scenario threw`, false, msg);
    return undefined;
  }
}

/* ---------------- page helpers ---------------- */

async function waitIdle(page, timeout = 900000) {
  await page.waitForFunction(
    () => !document.querySelector('.progress-banner') && !document.getElementById('newPuzzlesBtn').disabled,
    undefined,
    { timeout, polling: 100 }
  );
}

async function openApp(browser, label, size = { width: 1280, height: 900 }) {
  const ctx = await browser.newContext({ viewport: size });
  const page = await ctx.newPage();
  page.setDefaultTimeout(120000);
  page.on('pageerror', (e) => consoleErrors.push({ scenario: label, kind: 'pageerror', text: e.message }));
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push({ scenario: label, kind: 'console.error', text: m.text() });
  });
  await page.goto(FILE_URL, { waitUntil: 'load' });
  await waitIdle(page);
  return { ctx, page };
}

// Applies control values in an order that avoids needless regeneration:
// difficulty first, the custom count is written before the batch select is
// changed (the custom input is hidden until batch=custom), label last.
async function setControls(page, o) {
  if (o.difficulty) await page.selectOption('#difficultySelect', o.difficulty);
  if (o.perPage) await page.selectOption('#perPageSelect', o.perPage);
  if (o.duplex) await page.selectOption('#duplexSelect', o.duplex);
  if (o.paper) await page.selectOption('#paperSelect', o.paper);
  if (o.customCount !== undefined) {
    await page.evaluate((v) => {
      document.getElementById('customCountInput').value = String(v);
    }, o.customCount);
  }
  if (o.batch) await page.selectOption('#batchSelect', o.batch);
  if (o.mini !== undefined) await page.setChecked('#miniKeyCheck', o.mini);
  if (o.master !== undefined) await page.setChecked('#masterKeyCheck', o.master);
  if (o.label !== undefined) {
    await page.fill('#customLabelInput', o.label);
    await page.waitForTimeout(400); // label input is debounced by 180 ms
  }
  await waitIdle(page);
}

// Returns every rendered grid in document order, with enough detail to grade it.
async function readGrids(page) {
  return page.evaluate(() => {
    const out = [];
    document.querySelectorAll('#sheetsContainer > section.sheet').forEach((sec, si) => {
      sec.querySelectorAll('.sudoku-grid').forEach((g) => {
        const isPuzzle = g.hasAttribute('data-puzzle-id');
        const cells = Array.from(g.querySelectorAll(':scope > .cell'));
        const given = cells.map((c) => c.classList.contains('given'));
        const values = cells.map((c) => {
          if (c.classList.contains('given')) return c.textContent.trim();
          if (isPuzzle) {
            const inp = c.querySelector('input.cell-input');
            return inp ? inp.value : '?';
          }
          const s = c.querySelector('span.solution-digit');
          return s ? s.textContent.trim() : '?';
        });
        const card = g.closest('.card-2up');
        let displayedClues = null;
        if (card) {
          const meta = card.querySelector('.card-2up-meta');
          if (meta) {
            const span = Array.from(meta.children).find((e) => /clues$/.test(e.textContent.trim()));
            displayedClues = span ? span.textContent.trim() : null;
          }
        }
        out.push({
          sheet: si,
          isPuzzle,
          id: g.dataset.puzzleId || null,
          cellCount: cells.length,
          given,
          values,
          displayedClues,
        });
      });
    });
    return out;
  });
}

// Minimal PDF page accounting from the raw bytes.
function pdfInfo(buf) {
  const s = buf.toString('latin1');
  const pages = (s.match(/\/Type\s*\/Page(?!s)/g) || []).length;
  const countM = s.match(/\/Type\s*\/Pages[\s\S]{0,300}?\/Count\s+(\d+)/);
  const mbM = s.match(/\/MediaBox\s*\[\s*([-\d.\s]+?)\s*\]/);
  const mediaBox = mbM ? mbM[1].trim().split(/\s+/).map(Number) : null;
  return { pages, count: countM ? Number(countM[1]) : null, mediaBox };
}

function mediaBoxText(mb) {
  if (!mb || mb.length !== 4) return 'unknown';
  const w = mb[2] - mb[0];
  const h = mb[3] - mb[1];
  return `${w.toFixed(2)}x${h.toFixed(2)} pt (${((w / 72) * 25.4).toFixed(1)}x${((h / 72) * 25.4).toFixed(1)} mm)`;
}

/* ---------------- T1: puzzle validity ---------------- */

const TARGET_CLUES = { easy: 40, medium: 33, hard: 27, expert: 23 };

async function testT1(browser) {
  const T = 'T1';
  for (const diff of ['easy', 'medium', 'hard', 'expert']) {
    await scenario(T, diff, async () => {
      const { ctx, page } = await openApp(browser, `${T}-${diff}`);
      try {
        const t0 = Date.now();
        await setControls(page, {
          difficulty: diff,
          perPage: '2',
          duplex: 'solutions',
          paper: 'safe',
          customCount: 6,
          batch: 'custom',
        });
        const genMs = Date.now() - t0;
        const grids = await readGrids(page);
        const puzzles = grids.filter((g) => g.isPuzzle);
        const solutions = grids.filter((g) => !g.isPuzzle);
        record(
          T,
          `${diff}: 6 puzzle grids and 6 solution grids rendered`,
          puzzles.length === 6 && solutions.length === 6,
          `puzzles=${puzzles.length} solutions=${solutions.length}`
        );

        const badSolution = [];
        const badAgree = [];
        const notUnique = [];
        const badClueLabel = [];
        const clueCounts = [];

        for (let k = 0; k < puzzles.length; k++) {
          const p = puzzles[k];
          const s = solutions[k];
          if (!s || p.cellCount !== 81 || s.cellCount !== 81) {
            badSolution.push(`${p.id}: missing/short grid`);
            continue;
          }
          const givens = p.given.map((isG, i) => (isG ? Number(p.values[i]) : 0));
          const sol = s.values.map((v) => Number(v));

          if (!isCompleteValid(sol)) badSolution.push(p.id);

          const agree =
            givens.every((g, i) => g === 0 || (s.given[i] && sol[i] === g)) &&
            s.given.every((isG, i) => !isG || (givens[i] === sol[i]));
          if (!agree) badAgree.push(p.id);

          const n = countSolutions(givens, 2);
          if (n !== 1) notUnique.push(`${p.id}=${n >= 2 ? '>=2' : n}`);

          const nClues = givens.filter((g) => g !== 0).length;
          clueCounts.push(nClues);
          if (p.displayedClues !== `${nClues} clues`) {
            badClueLabel.push(`${p.id} label="${p.displayedClues}" givens=${nClues}`);
          }
        }

        record(T, `${diff}: every solution is a complete valid sudoku`, badSolution.length === 0, badSolution.join(', '));
        record(
          T,
          `${diff}: every solution agrees with the puzzle givens (pairing ok)`,
          badAgree.length === 0,
          badAgree.join(', ')
        );
        record(T, `${diff}: every puzzle has exactly one solution`, notUnique.length === 0, notUnique.join(', '));
        record(T, `${diff}: displayed clue count matches givens`, badClueLabel.length === 0, badClueLabel.join('; '));

        const min = Math.min(...clueCounts);
        const max = Math.max(...clueCounts);
        const avg = clueCounts.reduce((a, b) => a + b, 0) / clueCounts.length;
        note(T, `clues_${diff}`, { min, avg: Number(avg.toFixed(2)), max, perPuzzle: clueCounts, appTarget: TARGET_CLUES[diff] });
        note(T, `genMs_${diff}`, genMs);
      } finally {
        await ctx.close();
      }
    });
  }
}

/* ---------------- T2: class-set uniqueness and timing ---------------- */

async function testT2(browser) {
  const T = 'T2';
  for (const diff of ['expert', 'mixed']) {
    await scenario(T, diff, async () => {
      const { ctx, page } = await openApp(browser, `${T}-${diff}`);
      try {
        const t0 = Date.now();
        await setControls(page, { difficulty: diff, batch: '30', perPage: '2', duplex: 'off', paper: 'safe' });
        const ms = Date.now() - t0;
        note(T, `genMs_batch30_${diff}`, ms);

        const puzzles = (await readGrids(page)).filter((g) => g.isPuzzle);
        record(T, `${diff}: batch=30 renders 30 puzzles`, puzzles.length === 30, `rendered=${puzzles.length}`);

        const ids = puzzles.map((p) => p.id);
        const idSet = new Set(ids);
        record(T, `${diff}: all 30 puzzle IDs distinct`, idSet.size === ids.length, `distinct=${idSet.size}`);

        const patterns = puzzles.map((p) => p.given.map((g, i) => (g ? p.values[i] : '0')).join(''));
        const patSet = new Set(patterns);
        record(T, `${diff}: all 30 given-patterns distinct`, patSet.size === patterns.length, `distinct=${patSet.size}`);

        const bad = [];
        for (const p of puzzles) {
          const givens = p.given.map((g, i) => (g ? Number(p.values[i]) : 0));
          if (countSolutions(givens, 2) !== 1) bad.push(p.id);
        }
        record(T, `${diff}: all 30 puzzles have exactly one solution`, bad.length === 0, bad.join(', '));
      } finally {
        await ctx.close();
      }
    });
  }
}

/* ---------------- T3: page counts vs PDF pages ---------------- */

async function testT3(browser) {
  const T = 'T3';
  const mediaByPaper = {};
  const papers = ['safe', 'a4full', 'letter'];

  for (const paper of papers) {
    for (const perPage of ['1', '2']) {
      for (const duplex of ['off', 'solutions', 'puzzles']) {
        // Mini key and answer-key-at-end are both disabled in the UI for
        // duplex=solutions, so that combination only has one variant.
        const combos = duplex === 'solutions' ? [null] : [[false, false], [true, false], [false, true], [true, true]];
        for (const combo of combos) {
          const mini = combo ? combo[0] : undefined;
          const master = combo ? combo[1] : undefined;
          const name =
            `${paper} | ${perPage}-up | duplex=${duplex}` +
            (combo ? ` | mini ${mini ? 'on' : 'off'} | key ${master ? 'on' : 'off'}` : '');
          await scenario(T, name, async () => {
            const { ctx, page } = await openApp(browser, `${T} ${name}`);
            try {
              const useLabel = !!(mini || master);
              await setControls(page, {
                perPage,
                duplex,
                paper,
                mini,
                master,
                batch: '5',
                label: useLabel ? 'Class 7B' : undefined,
              });
              await page.emulateMedia({ media: 'print' });
              const sheets = await page.locator('#sheetsContainer > section.sheet').count();

              const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
              const r = pdfInfo(pdf);
              if (!mediaByPaper[paper] && r.mediaBox) mediaByPaper[paper] = mediaBoxText(r.mediaBox);
              record(
                T,
                `${name}: PDF pages == sheets`,
                r.pages === sheets,
                `sheets=${sheets} pdfPages=${r.pages} /Count=${r.count} mediaBox=${mediaBoxText(r.mediaBox)}`
              );

              if (paper === 'safe') {
                const pdf2 = await page.pdf({ preferCSSPageSize: false, format: 'Letter', printBackground: true });
                const r2 = pdfInfo(pdf2);
                record(
                  T,
                  `${name}: [safe] format=Letter (preferCSSPageSize=false) PDF pages == sheets`,
                  r2.pages === sheets,
                  `sheets=${sheets} pdfPages=${r2.pages} /Count=${r2.count} mediaBox=${mediaBoxText(r2.mediaBox)}`
                );
              }
            } finally {
              await ctx.close();
            }
          });
        }
      }
    }
  }
  note(T, 'mediaBoxByPaperMode', mediaByPaper);
}

/* ---------------- T4: interaction ---------------- */

async function singlePuzzle(browser, label) {
  const { ctx, page } = await openApp(browser, label);
  await setControls(page, { perPage: '1', duplex: 'off', paper: 'safe', customCount: 1, batch: 'custom' });
  const n = await page.locator('.sudoku-grid[data-puzzle-id]').count();
  if (n !== 1) throw new Error(`expected 1 puzzle, found ${n}`);
  return { ctx, page };
}

const firstEmptyIdx = (page) =>
  page.evaluate(() => Number(document.querySelector('.cell-input').dataset.index));

const valueAt = (page, idx) =>
  page.evaluate((i) => document.querySelector(`.cell-input[data-index="${i}"]`).value, idx);

async function setInputValue(page, idx, v) {
  await page.evaluate(
    ([i, val]) => {
      const el = document.querySelector(`.cell-input[data-index="${i}"]`);
      el.value = val;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    },
    [idx, v]
  );
}

async function testT4(browser) {
  const T = 'T4';

  // 4a: digit entry, backspace, undo
  await scenario(T, 'typing', async () => {
    const { ctx, page } = await singlePuzzle(browser, `${T}-typing`);
    try {
      const idx = await firstEmptyIdx(page);
      const inp = page.locator(`.cell-input[data-index="${idx}"]`);
      await inp.focus();
      await page.keyboard.press('5');
      const v1 = await inp.inputValue();
      record(T, 'key "5" on empty cell shows 5 in the input', v1 === '5', `value="${v1}"`);

      await page.keyboard.press('Backspace');
      const v2 = await inp.inputValue();
      record(T, 'Backspace clears the cell', v2 === '', `value="${v2}"`);

      await page.keyboard.press('3');
      await page.keyboard.press('Control+z');
      const v3 = await inp.inputValue();
      record(T, 'Ctrl+Z undoes the last digit (3 removed)', v3 === '', `value="${v3}"`);

      await page.keyboard.press('Control+z');
      const v4 = await inp.inputValue();
      record(T, 'second Ctrl+Z restores the earlier cleared digit (5)', v4 === '5', `value="${v4}"`);
    } finally {
      await ctx.close();
    }
  });

  // 4b: conflict highlighting
  await scenario(T, 'conflict', async () => {
    const { ctx, page } = await singlePuzzle(browser, `${T}-conflict`);
    try {
      const target = await page.evaluate(() => {
        const cells = Array.from(document.querySelectorAll('.sudoku-grid[data-puzzle-id] > .cell'));
        for (const inp of document.querySelectorAll('.cell-input')) {
          const i = Number(inp.dataset.index);
          const r = Math.floor(i / 9);
          for (let k = 0; k < 9; k++) {
            const c = cells[r * 9 + k];
            if (c.classList.contains('given')) {
              return { idx: i, digit: Number(c.textContent.trim()), givenIdx: r * 9 + k };
            }
          }
        }
        return null;
      });
      if (!target) throw new Error('no empty cell sharing a row with a given');
      const inp = page.locator(`.cell-input[data-index="${target.idx}"]`);
      await inp.focus();
      await page.keyboard.press(String(target.digit));
      const hasConflict = await inp.evaluate((el) => el.classList.contains('conflict'));
      record(
        T,
        `digit ${target.digit} duplicating a row given gets class "conflict"`,
        hasConflict,
        `input.conflict=${hasConflict}`
      );
      const givenConflict = await page.evaluate(
        (gi) => document.querySelectorAll('.sudoku-grid[data-puzzle-id] > .cell')[gi].classList.contains('conflict'),
        target.givenIdx
      );
      note(T, 'givenCellConflictClass', givenConflict);
    } finally {
      await ctx.close();
    }
  });

  // 4c: arrow-key focus movement
  await scenario(T, 'arrows', async () => {
    const { ctx, page } = await singlePuzzle(browser, `${T}-arrows`);
    try {
      const start = await firstEmptyIdx(page);
      for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp']) {
        await page.locator(`.cell-input[data-index="${start}"]`).focus();
        const expected = await page.evaluate(
          ([idx, k]) => {
            const dr = k === 'ArrowUp' ? -1 : k === 'ArrowDown' ? 1 : 0;
            const dc = k === 'ArrowLeft' ? -1 : k === 'ArrowRight' ? 1 : 0;
            let r = Math.floor(idx / 9);
            let c = idx % 9;
            for (let s = 0; s < 9; s++) {
              r = (r + dr + 9) % 9;
              c = (c + dc + 9) % 9;
              const n = r * 9 + c;
              if (document.querySelector(`.cell-input[data-index="${n}"]`)) return n;
            }
            return null;
          },
          [start, key]
        );
        await page.keyboard.press(key);
        const actual = await page.evaluate(() => {
          const a = document.activeElement;
          return a && a.classList.contains('cell-input') ? Number(a.dataset.index) : null;
        });
        record(T, `${key} from cell ${start} moves focus to cell ${expected}`, actual === expected, `focused=${actual}`);
      }
    } finally {
      await ctx.close();
    }
  });

  // 4d: mobile-style input and Ctrl+1
  await scenario(T, 'mobile-input', async () => {
    const { ctx, page } = await singlePuzzle(browser, `${T}-mobile`);
    try {
      const idx = await firstEmptyIdx(page);
      const inp = page.locator(`.cell-input[data-index="${idx}"]`);

      await setInputValue(page, idx, '7');
      const a = await valueAt(page, idx);
      record(T, 'input event with value "7" stores 7', a === '7', `value="${a}"`);

      await setInputValue(page, idx, '7a');
      const b = await valueAt(page, idx);
      record(T, 'input event with value "7a" (cell holding 7) keeps 7', b === '7', `value="${b}"`);

      await inp.focus();
      await page.keyboard.press('Control+1');
      const c = await valueAt(page, idx);
      record(T, 'Ctrl+1 in a cell holding 7 leaves it unchanged', c === '7', `value="${c}"`);
    } finally {
      await ctx.close();
    }
  });
}

/* ---------------- T5: errors (evaluated last, covers all scenarios) ---------------- */

function testT5() {
  const T = 'T5';
  const n = consoleErrors.length;
  const sample = consoleErrors.slice(0, 5).map((e) => `[${e.scenario}] ${e.kind}: ${e.text}`).join(' | ');
  record(T, 'no pageerror or console.error in any scenario', n === 0, n ? `${n} errors; first: ${sample}` : '');
  note(T, 'errorCount', n);
  note(T, 'errors', consoleErrors);
}

/* ---------------- T6: paper rule ---------------- */

async function testT6(browser) {
  const T = 'T6';
  const expectSize = { safe: 'portrait', a4full: 'A4 portrait', letter: 'letter portrait' };
  for (const paper of ['safe', 'a4full', 'letter']) {
    await scenario(T, paper, async () => {
      const { ctx, page } = await openApp(browser, `${T}-${paper}`);
      try {
        await setControls(page, { paper });
        const txt = (await page.textContent('#pageRuleStyle')).replace(/\s+/g, ' ').trim();
        note(T, `rule_${paper}`, txt);
        const m = txt.match(/size:\s*([^;]+);/);
        const size = m ? m[1].trim() : '(none)';
        record(T, `${paper}: @page size is "${expectSize[paper]}"`, size === expectSize[paper], `rule="${txt}"`);
      } finally {
        await ctx.close();
      }
    });
  }
}

/* ---------------- T7: sidebar (focus, drawer, layout) ---------------- */

async function testT7(browser) {
  const T = 'T7';

  // Desktop: a closed sidebar is off-screen, so its controls must not take focus.
  await scenario(T, 'desktop closed', async () => {
    const { ctx, page } = await openApp(browser, `${T}-desktop`, { width: 1440, height: 900 });
    try {
      await page.click('#sidebarToggle');
      await page.waitForTimeout(400);
      const r = await page.evaluate(() => {
        const aside = document.querySelector('aside');
        const els = [...aside.querySelectorAll('button, input, select, textarea, a[href]')].filter((e) => !e.disabled);
        let took = 0;
        for (const e of els) {
          e.focus();
          if (document.activeElement === e) took++;
        }
        return { total: els.length, took };
      });
      record(T, 'closed desktop sidebar takes no keyboard focus', r.took === 0, `${r.took} of ${r.total} controls took focus`);
    } finally {
      await ctx.close();
    }
  });

  // Phone: the drawer is an overlay, so Escape closes it and the menu button reports it.
  await scenario(T, 'phone escape', async () => {
    const { ctx, page } = await openApp(browser, `${T}-phone`, { width: 390, height: 844 });
    try {
      await page.click('#sidebarToggle');
      await page.waitForTimeout(350);
      const opened = await page.evaluate(() => !document.body.classList.contains('sidebar-closed'));
      await page.keyboard.press('Escape');
      await page.waitForTimeout(350);
      const st = await page.evaluate(() => ({
        closed: document.body.classList.contains('sidebar-closed'),
        expanded: document.getElementById('sidebarToggle').getAttribute('aria-expanded'),
      }));
      record(T, 'phone: menu button opens the drawer', opened, '');
      record(T, 'phone: Escape closes the open drawer', st.closed, `closed=${st.closed}`);
      record(T, 'phone: menu button reports aria-expanded="false" after Escape', st.expanded === 'false', `aria-expanded=${st.expanded}`);
    } finally {
      await ctx.close();
    }
  });

  // Sideways phone: the settings list keeps usable height beside the fixed brand and tabs.
  await scenario(T, 'sideways', async () => {
    const { ctx, page } = await openApp(browser, `${T}-sideways`, { width: 844, height: 390 });
    try {
      await page.click('#sidebarToggle');
      await page.waitForTimeout(350);
      const h = await page.evaluate(() => Math.round(document.querySelector('.scroll-area').getBoundingClientRect().height));
      record(T, 'sideways phone (844x390): settings list has at least 150 px', h >= 150, `scroll-area=${h}px`);
    } finally {
      await ctx.close();
    }
  });

  // Tablet drawer: nothing inside it runs past the drawer's right edge.
  await scenario(T, 'tablet', async () => {
    const { ctx, page } = await openApp(browser, `${T}-tablet`, { width: 820, height: 1180 });
    try {
      await page.click('#sidebarToggle');
      await page.waitForTimeout(350);
      const clipped = await page.evaluate(() => {
        const aside = document.querySelector('aside');
        const ar = aside.getBoundingClientRect();
        const out = [];
        for (const e of aside.querySelectorAll('*')) {
          const cs = getComputedStyle(e);
          if (cs.display === 'none' || cs.visibility === 'hidden') continue;
          const r = e.getBoundingClientRect();
          if (r.width === 0) continue;
          if (r.right > ar.right + 1) out.push(`${e.id || e.tagName} +${Math.round(r.right - ar.right)}px`);
        }
        return out;
      });
      record(T, 'tablet drawer (820 px): no control runs past the drawer edge', clipped.length === 0, clipped.slice(0, 4).join('; '));
    } finally {
      await ctx.close();
    }
  });
}

/* ---------------- main ---------------- */

(async () => {
  const started = new Date();
  console.log(`Sudoku Studio harness  app=${HTML}`);
  const browser = await chromium.launch();
  try {
    await testT1(browser);
    await testT2(browser);
    await testT3(browser);
    await testT4(browser);
    await testT6(browser);
    await testT7(browser);
    testT5(); // last, so it sees errors from every scenario above
  } finally {
    await browser.close();
  }

  const summary = {};
  for (const t of Object.keys(TITLES)) {
    const cs = checks.filter((c) => c.test === t);
    const failed = cs.filter((c) => !c.pass).length;
    summary[t] = {
      title: TITLES[t],
      status: cs.length && failed === 0 ? 'PASS' : 'FAIL',
      passed: cs.length - failed,
      failed,
      total: cs.length,
    };
  }
  const totalFailed = checks.filter((c) => !c.pass).length;

  const report = {
    app: HTML,
    startedAt: started.toISOString(),
    finishedAt: new Date().toISOString(),
    summary,
    overall: totalFailed === 0 ? 'PASS' : 'FAIL',
    checks,
    info,
  };
  fs.writeFileSync(RESULTS_PATH, JSON.stringify(report, null, 2));

  console.log('\n==== SUMMARY ====');
  for (const t of Object.keys(TITLES)) {
    const s = summary[t];
    console.log(`${s.status}  ${t} ${s.title}  (${s.passed}/${s.total} checks passed)`);
  }
  console.log(`Overall: ${report.overall}  (${checks.length - totalFailed}/${checks.length} checks)`);
  console.log(`JSON: ${RESULTS_PATH}`);
  process.exitCode = totalFailed === 0 ? 0 : 1;
})().catch((e) => {
  console.error('harness crashed:', e);
  process.exitCode = 2;
});
