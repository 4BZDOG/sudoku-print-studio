#!/usr/bin/env node
// Screen-chrome contrast check — IDENTICAL in maths-suite, puzzle-suite and
// sudoku-print-studio (see DESIGN.md). Repo-specific setup lives in
// tools/contrast-check.config.json; change this file in all three repos at once.
//
//   node tools/contrast-check.mjs [--config <file>] [--url <url>] [--all]
//
// Loads the app in headless Chromium, in the light and the dark theme, for
// every scenario in the config (the main screen, then any modals), opens every
// sidebar tab and setting card, scrolls the sidebar, and checks:
//
//   text      WCAG 1.4.3  4.5:1, or 3:1 for large text (>= 24 px, >= 18.66 px bold)
//   controls  WCAG 1.4.11 3:1 for the edge of a text field / select / textarea
//                         and for a switch track, against the panel behind it
//
// The paper (.page, .sheet) is skipped unless a scenario sets "paper": true;
// then the worksheet's own text is checked too (it prints, so it must read in
// greyscale: the 4.5:1 luminance ratio is exactly what survives a mono
// printer). Gradients are judged at both extremes, keeping the worse.
// Disabled controls are listed but exempt, as WCAG allows. Exit code 1 on any
// failure.
//
// Config keys: root (directory to serve), page (path under root), settle (ms
// to wait after load), skip (extra selectors never scanned), allow
// [{ selector, reason }] (reported as exempt with the reason instead of
// failing: keep it short and justify every entry), scenarios
// [{ name, setup (JS run in the page), scope (selector to scan), tabs (bool),
// paper (bool: include the worksheet), scroll (selector to scroll through) }].
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { readFileSync, existsSync, statSync, createReadStream } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve, extname, normalize, sep } from 'node:path';

const require = createRequire(import.meta.url);
function loadPlaywright() {
  try { return require('playwright'); } catch { /* fall back to a global install */ }
  const root = execSync('npm root -g').toString().trim();
  return require(join(root, 'playwright'));
}

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const showAll = args.includes('--all');
const configPath = opt('--config') || 'tools/contrast-check.config.json';
const config = JSON.parse(readFileSync(configPath, 'utf8'));

const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.woff2': 'font/woff2', '.ttf': 'font/ttf',
};
function serve(dir) {
  const base = resolve(dir);
  const server = createServer((req, res) => {
    let path;
    try { path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)); } catch { res.writeHead(400); res.end(); return; }
    const file = join(base, path);
    if (!file.startsWith(base + sep) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' });
    createReadStream(file).pipe(res);
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

// Runs in the page. Returns every text run and every control edge in scope.
const scan = ({ scope, skip, allow, paper }) => {
  const parse = (s) => {
    const m = s && s.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const lum = (c) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const blend = (top, bot) => ({
    r: top.r * top.a + bot.r * (1 - top.a), g: top.g * top.a + bot.g * (1 - top.a),
    b: top.b * top.a + bot.b * (1 - top.a), a: 1,
  });
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const rgb = (c) => `rgb(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)})`;
  const round = (n) => Math.round(n * 100) / 100;

  // Composite every ancestor's background, bottom-up. A gradient contributes its
  // lightest stop (mode 'light') or its darkest (mode 'dark'); callers judge both
  // and keep the worse, since which extreme is worst depends on the foreground.
  const bgOf = (start, mode = 'light') => {
    const layers = [];
    for (let e = start; e; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.backgroundImage && cs.backgroundImage.includes('gradient')) {
        const stops = (cs.backgroundImage.match(/rgba?\([^)]+\)/g) || []).map(parse);
        if (stops.length) {
          layers.push(stops.reduce((m, c) => ((mode === 'dark' ? lum(c) < lum(m) : lum(c) > lum(m)) ? c : m)));
          if (stops.every((s) => s.a === 1)) break;
        }
      }
      const c = parse(cs.backgroundColor);
      if (c && c.a > 0) { layers.push(c); if (c.a === 1) break; }
    }
    let bg = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = layers.length - 1; i >= 0; i--) bg = blend(layers[i], bg);
    return bg;
  };
  const opacityOf = (el) => { let op = 1; for (let e = el; e; e = e.parentElement) op *= +getComputedStyle(e).opacity; return op; };
  const skipSel = [...(paper ? [] : ['.page', '.sheet', '.katex']), 'script', 'style', 'noscript', 'template',
    '#loading-overlay', '.katex-mathml', ...skip].join(', ');
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return false;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || +cs.opacity === 0) return false;
    if (!el.offsetParent && cs.position !== 'fixed') return false;   // display:none ancestor
    return opacityOf(el) >= 0.05;                                      // e.g. a drop overlay at rest
  };
  const allowed = (el) => { const a = allow.find((x) => el.matches(x.selector)); return a ? a.reason : ''; };
  const isDisabled = (el) => {
    const ctl = el.closest('button, input, select, textarea, label, [aria-disabled]');
    return !!(el.closest('[disabled], .disabled, [aria-disabled="true"]') || (ctl && ctl.matches(':disabled')));
  };
  const name = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '')
    + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '');

  const root = document.querySelector(scope);
  if (!root) throw new Error(`scope "${scope}" matched nothing (did the scenario's setup open it?)`);
  const out = [];

  // 1. Text.
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  while (walker.nextNode()) {
    const text = walker.currentNode.textContent.trim();
    const el = walker.currentNode.parentElement;
    if (!text || !el || seen.has(el)) continue;
    seen.add(el);
    if (el.closest(skipSel) || !visible(el)) continue;
    const cs = getComputedStyle(el);
    const fgRaw = parse(cs.color); if (!fgRaw) continue;
    const op = opacityOf(el);
    const [r, fg, bg] = ['light', 'dark'].map((mode) => {
      const b = bgOf(el, mode), f = blend({ ...fgRaw, a: fgRaw.a * op }, b);
      return [ratio(f, b), f, b];
    }).reduce((w, x) => (x[0] < w[0] ? x : w));
    const size = parseFloat(cs.fontSize), weight = parseInt(cs.fontWeight, 10);
    const need = size >= 24 || (size >= 18.66 && weight >= 700) ? 3 : 4.5;
    out.push({ kind: 'text', key: name(el) + '|' + text.slice(0, 40), label: `"${text.slice(0, 40)}"`, el: name(el),
      ratio: round(r), need, disabled: isDisabled(el), allowed: allowed(el), fg: rgb(fg), bg: rgb(bg) });
  }

  // 2. Text-field edges: the border against the panel outside it and the fill inside it.
  const fields = root.querySelectorAll('input:not([type]), input[type="text"], input[type="number"], input[type="search"], '
    + 'input[type="email"], input[type="url"], input[type="password"], select, textarea');
  for (const el of fields) {
    if (el.closest(skipSel) || !visible(el)) continue;
    const outside = bgOf(el.parentElement);
    const inside = bgOf(el);
    const edgeOf = (e) => {
      const s = getComputedStyle(e);
      const c = parse(s.borderBottomColor);
      return parseFloat(s.borderBottomWidth) > 0 && s.borderBottomStyle !== 'none' && c && c.a > 0 ? c : null;
    };
    let r, fg, via = '';
    const edge = edgeOf(el);
    const wrap = el.parentElement;
    if (edge) {
      fg = blend(edge, outside);
      r = Math.min(ratio(fg, outside), ratio(blend(edge, inside), inside));
    } else if (wrap && edgeOf(wrap) && wrap.parentElement) {
      // A borderless field inside an outlined row (e.g. a seed box): the row is its edge.
      const around = bgOf(wrap.parentElement), within = bgOf(wrap), wEdge = edgeOf(wrap);
      fg = blend(wEdge, around);
      r = Math.min(ratio(fg, around), ratio(blend(wEdge, within), within));
      via = ' via ' + name(wrap);
    } else {
      fg = inside;                     // no border anywhere: the fill itself must stand out
      r = ratio(inside, outside);
    }
    out.push({ kind: 'edge', key: name(el), label: '(field edge' + via + ')', el: name(el), ratio: round(r), need: 3,
      disabled: el.matches(':disabled') || isDisabled(el), allowed: allowed(el), fg: rgb(fg), bg: rgb(outside) });
  }

  // 3. Switch tracks (.slider-switch after a checkbox), on and off.
  for (const el of root.querySelectorAll('.slider-switch')) {
    if (el.closest(skipSel) || !visible(el)) continue;
    const input = el.previousElementSibling && el.previousElementSibling.matches('input') ? el.previousElementSibling
      : el.parentElement.querySelector('input');
    const track = parse(getComputedStyle(el).backgroundColor);
    if (!track) continue;
    const outside = bgOf(el.parentElement);
    const fg = blend(track, outside);
    out.push({ kind: 'track', key: name(el) + '|' + (input && input.id), label: `(switch ${input && input.checked ? 'on' : 'off'}${input && input.id ? ' #' + input.id : ''})`,
      el: name(el), ratio: round(ratio(fg, outside)), need: 3,
      disabled: !!(input && input.disabled) || isDisabled(el), allowed: allowed(el), fg: rgb(fg), bg: rgb(outside) });
  }
  return out;
};

async function setTheme(page, theme) {
  await page.evaluate((theme) => {
    const isDark = () => (document.body.dataset.theme || document.documentElement.dataset.theme) === 'dark';
    if (isDark() === (theme === 'dark')) return;
    const btn = document.getElementById('btn-dark');
    if (btn) btn.click(); else if (window.toggleDarkMode) window.toggleDarkMode();
  }, theme);
  await page.waitForTimeout(400);
  const now = await page.evaluate(() => document.body.dataset.theme || document.documentElement.dataset.theme || 'light');
  if ((now === 'dark') !== (theme === 'dark')) throw new Error(`could not switch to the ${theme} theme (no #btn-dark or toggleDarkMode?)`);
}

async function scanView(page, scenario, rows, tab) {
  let seen = 0;
  const scroller = scenario.scroll || 'aside .scroll-area, aside .sidebar-scroll, aside [class*="scroll"]';
  await page.evaluate(() => {
    document.querySelectorAll('aside details').forEach((d) => { d.open = true; });
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  });
  await page.waitForTimeout(250);
  const steps = scenario.scope && !scenario.scroll ? 1 : await page.evaluate((sel) => {
    const s = document.querySelector(sel); return s ? Math.ceil(s.scrollHeight / s.clientHeight) : 1;
  }, scroller);
  for (let i = 0; i < steps; i++) {
    if (steps > 1) {
      await page.evaluate(([sel, i]) => { const s = document.querySelector(sel); if (s) s.scrollTop = i * s.clientHeight; }, [scroller, i]);
      await page.waitForTimeout(80);
    }
    for (const r of await page.evaluate(scan, { scope: scenario.scope || 'body', skip: config.skip || [], allow: config.allow || [], paper: !!scenario.paper })) {
      seen++;
      // The same element can appear in several views: keep its worst reading.
      const prev = rows.get(r.key);
      if (!prev || !(r.ratio >= prev.ratio)) rows.set(r.key, { ...r, where: scenario.name + (tab ? ' / ' + tab : '') });
    }
  }
  if (!seen) throw new Error(`nothing visible to check in "${scenario.name}"${tab ? ' / ' + tab : ''}`);
}

const browser = await loadPlaywright().chromium.launch();
let server = null;
let failures = 0;
const errors = [];
const below = (r) => !(r.ratio >= r.need);   // NaN counts as a failure, never a pass

try {
  let url = opt('--url');
  if (!url) {
    server = await serve(config.root || '.');
    url = `http://127.0.0.1:${server.address().port}/${config.page || 'index.html'}`;
  }
  const scenarios = config.scenarios && config.scenarios.length ? config.scenarios : [{ name: 'main' }];

  for (const theme of ['light', 'dark']) {
    const rows = new Map();
    for (const scenario of scenarios) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      page.on('pageerror', (e) => errors.push(`${theme} / ${scenario.name}: ${e.message}`));
      const res = await page.goto(url, { waitUntil: 'load' });
      if (res && !res.ok()) throw new Error(`${url} answered HTTP ${res.status()}`);
      // Measure settled colours, not a frame halfway through a theme transition.
      await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; animation: none !important; }' });
      await page.waitForTimeout(config.settle ?? 1500);
      await setTheme(page, theme);
      if (scenario.setup) { await page.evaluate(scenario.setup); await page.waitForTimeout(600); }
      const tabs = scenario.tabs === false || scenario.scope ? []
        : await page.$$eval('.nav-tab', (els) => els.map((e) => e.dataset.tab).filter(Boolean));
      for (const tab of tabs.length ? tabs : [null]) {
        if (tab) {
          const ok = await page.evaluate((t) => { if (!window.switchTab) return false; window.switchTab(t); return true; }, tab);
          if (!ok) throw new Error('the page has .nav-tab buttons but no window.switchTab()');
          await page.waitForTimeout(300);
        }
        await scanView(page, scenario, rows, tab);
      }
      await page.close();
    }
    const list = [...rows.values()];
    const bad = list.filter((r) => below(r) && !r.disabled && !r.allowed);
    const exempt = list.filter((r) => below(r) && r.disabled);
    const allowedRows = list.filter((r) => below(r) && !r.disabled && r.allowed);
    const count = (k) => list.filter((r) => r.kind === k).length;
    failures += bad.length;
    console.log(`\n=== ${theme}: ${count('text')} text runs, ${count('edge')} field edges, ${count('track')} switch tracks; `
      + `${bad.length} below the minimum` + (exempt.length ? ` (+${exempt.length} on disabled controls, exempt)` : ''));
    for (const r of (showAll ? list : bad).sort((a, b) => a.ratio - b.ratio))
      console.log(`  ${String(r.ratio).padEnd(5)} need ${r.need}  [${r.where}] ${r.el} ${r.label}  ${r.fg} on ${r.bg}`);
    for (const reason of new Set(allowedRows.map((r) => r.allowed)))
      console.log(`  allowed (${allowedRows.filter((r) => r.allowed === reason).length}): ${reason}`);
  }
} catch (e) {
  console.error(`\nERROR: ${e.message}`);
  failures = failures || 1;
} finally {
  await browser.close();
  if (server) await new Promise((ok) => server.close(ok));
}

if (errors.length) console.log('\nPage errors (not failures):\n  ' + [...new Set(errors)].join('\n  '));
console.log(failures ? `\nFAIL: ${failures} contrast problem(s).` : '\nPASS: all chrome text and controls meet the minimum.');
process.exit(failures ? 1 : 0);
