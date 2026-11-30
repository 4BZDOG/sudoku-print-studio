'use strict';
/*
 * Independent sudoku helpers for the harness. Deliberately NOT shared with the
 * app's own engine, so the checks do not depend on the code under test.
 */

// True when `g` (81 ints, row-major) is a completed grid: every row, column and
// 3x3 box holds the digits 1..9 exactly once.
function isCompleteValid(g) {
  if (!Array.isArray(g) || g.length !== 81) return false;
  for (let u = 0; u < 9; u++) {
    const row = new Set();
    const col = new Set();
    const box = new Set();
    for (let k = 0; k < 9; k++) {
      row.add(g[u * 9 + k]);
      col.add(g[k * 9 + u]);
      const br = Math.floor(u / 3) * 3 + Math.floor(k / 3);
      const bc = (u % 3) * 3 + (k % 3);
      box.add(g[br * 9 + bc]);
    }
    for (const s of [row, col, box]) {
      if (s.size !== 9) return false;
      for (let d = 1; d <= 9; d++) if (!s.has(d)) return false;
    }
  }
  return true;
}

// Counts solutions of a puzzle (0 = empty) by plain backtracking with
// minimum-remaining-values cell selection. Stops once `limit` is reached.
function countSolutions(puzzle, limit = 2) {
  const g = puzzle.slice();
  let count = 0;

  function candidates(i) {
    const r = Math.floor(i / 9);
    const c = i % 9;
    const used = new Set();
    for (let k = 0; k < 9; k++) {
      used.add(g[r * 9 + k]);
      used.add(g[k * 9 + c]);
    }
    const br = Math.floor(r / 3) * 3;
    const bc = Math.floor(c / 3) * 3;
    for (let dr = 0; dr < 3; dr++) {
      for (let dc = 0; dc < 3; dc++) used.add(g[(br + dr) * 9 + bc + dc]);
    }
    const out = [];
    for (let d = 1; d <= 9; d++) if (!used.has(d)) out.push(d);
    return out;
  }

  function rec() {
    if (count >= limit) return;
    let best = -1;
    let bestC = null;
    for (let i = 0; i < 81; i++) {
      if (g[i] !== 0) continue;
      const cs = candidates(i);
      if (cs.length === 0) return;
      if (best < 0 || cs.length < bestC.length) {
        best = i;
        bestC = cs;
        if (cs.length === 1) break;
      }
    }
    if (best < 0) {
      count++;
      return;
    }
    for (const d of bestC) {
      g[best] = d;
      rec();
      g[best] = 0;
      if (count >= limit) return;
    }
  }

  rec();
  return count;
}

module.exports = { isCompleteValid, countSolutions };
