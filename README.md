# Sudoku Print Studio

A free, single-page Sudoku generator built for printing classroom sets on A4 or US Letter paper.

**Live site:** https://4bzdog.github.io/sudoku-print-studio/

## Features

- **Four difficulty levels** (Easy, Medium, Hard, Expert), or one of each. Every puzzle has exactly one solution and is graded by the solving techniques it needs.
- **Class sets** of up to 30 unique puzzles, each with a short ID so you can match answers to puzzles.
- **1 or 2 puzzles per page.** The 2-up layout has a dashed cutting line.
- **Back-to-back printing:** solutions on the reverse side, or puzzles on both sides.
- **Answer keys:** a small upside-down key on each puzzle, and/or compact teacher answer sheets (6 per page) at the end.
- **Paper modes:** Universal (fits A4 and Letter), A4 full page, US Letter.
- **On-screen play:** type digits, with conflict highlighting, peer and matching-digit highlights, undo (Ctrl/⌘ + Z), arrow-key navigation and a "Solved!" badge.
- Your settings are remembered in your browser, and a dark mode is available from the sidebar.

## Printing tips

1. Choose your settings in the sidebar, then press **Print PDF** at the bottom of it.
2. In the print dialog, set **Margins** to *Default* and **Scale** to *100%*. Turn off *Headers and footers*.
3. For back-to-back layouts, enable **Two-sided** and **Flip on long edge**.
4. In **Universal** mode, choose A4 or Letter in the print dialog. The layout fits both.

## Running locally

There's no build step. Open `index.html` in any modern browser.

The screen layout follows the shared shell described in [DESIGN.md](DESIGN.md), which is kept identical across the sibling teacher tools.

## Licence

Free for classroom and personal use.

## Tests

`tests/run-tests.js` is a Playwright suite. It checks that every puzzle has exactly one valid solution and that class sets contain no duplicates. It also checks that the PDF page count matches the on-screen sheets for every paper, layout and answer-key combination (so nothing overflows), and covers keyboard and mobile input. It needs Node and Playwright with Chromium:

```bash
npm install
npx playwright install chromium
npm test
```

Two more checks share their code with Maths Suite and Puzzle Suite (see `DESIGN.md`):

```bash
npm run check:css        # esbuild parses the <style> blocks; fails on any syntax problem
npm run check:contrast   # light and dark: chrome text >= WCAG AA, field edges and switch tracks >= 3:1
```

GitHub Actions (`.github/workflows/ci.yml`) runs all three on every pull request and every push to `main`.
