# DESIGN.md — Shared desktop app shell

This file is **identical in three repositories**: `maths-suite`, `puzzle-suite`
and `sudoku-print-studio`. It is the contract that keeps the three tools
looking and behaving like one product family. If you change the shell in one
repo, change it in all three and update this file in all three.

Scope: the **screen chrome** (sidebar, toolbar, controls). The layout of the
printed sheet / PDF is each product's own business; only the colour rule in
§4 *Print colour* applies to it.

Desktop is the primary target (≥ 901 px wide, typically 1280–1920 px). Narrow
screens must keep working, but are not designed for first.

---

## 1. Tokens

Every repo declares these on `:root` with exactly these values. Names are
shared; a repo may add product-specific tokens beside them but must not
redefine these to different values.

```css
/* === SHARED SHELL TOKENS v3 — identical in maths-suite, puzzle-suite,
       sudoku-print-studio. See DESIGN.md before changing. === */
:root {
    --primary: #4f46e5;
    --primary-hover: #4338ca;
    --primary-light: #e0e7ff;
    --bg-app: #f1f5f9;
    --bg-panel: #ffffff;
    --border: #cbd5e1;
    --text-main: #0f172a;
    --text-muted: #475569;
    --danger: #ef4444;
    --success: #10b981;
    --input-bg: #f8fafc;
    --track-bg: #7c8aa0;          /* switch/slider tracks: 3:1 on panel */
    --border-control: #7c8aa0;     /* input/select/textarea edges: 3:1 */
    --hover-bg: rgba(15, 23, 42, .05);
    --primary-fill: #4f46e5;        /* fills under white text/icons */
    --primary-fill-hover: #4338ca;

    --sidebar-width: 420px;
    --radius: 12px;          /* cards, panels */
    --radius-control: 8px;   /* buttons, inputs, selects */
    --shadow-sm: 0 1px 4px rgba(0, 0, 0, 0.08);
    --shadow-card: 0 4px 6px -1px rgba(0, 0, 0, 0.1);
    --shadow-paper: 0 10px 25px -5px rgba(0, 0, 0, 0.15);

    --brand-gradient: linear-gradient(150deg, #4338ca 0%, #4f46e5 55%, #5b5cf6 100%);
}
[data-theme="dark"] {
    --primary: #818cf8;
    --primary-hover: #a5b4fc;
    --primary-light: #3730a3;
    --bg-app: #0f172a;
    --bg-panel: #1e293b;
    --border: #334155;
    --text-main: #f8fafc;
    --text-muted: #cbd5e1;
    --input-bg: #0f172a;
    --track-bg: #6b7a90;
    --border-control: #6b7a90;
    --hover-bg: rgba(255, 255, 255, .06);
    --primary-fill: #4f46e5;        /* NOT --primary: white on #818cf8 is 2.98:1 */
    --primary-fill-hover: #4338ca;
    --brand-gradient: linear-gradient(150deg, #312e81 0%, #3730a3 55%, #4338ca 100%);
}
/* === END SHARED SHELL TOKENS v3 === */
```

* **Contrast (WCAG AA)**: white text and icons always sit on
  `var(--primary-fill)`, never on `var(--primary)`. In dark mode `--primary` is
  the light indigo `#818cf8`, which is right for text, borders and switches on
  a dark panel (4.9:1) but gives white text only 2.98:1. `--primary-fill` is
  `#4f46e5` in both themes (white 6.3:1). The light brand gradient ends at
  `#5b5cf6` so the white product name keeps 4.9:1 across the whole band.
  Chrome text must reach 4.5:1 (3:1 at ≥ 24 px, or ≥ 18.66 px bold) in both
  themes; disabled controls are exempt.
* **Non-text contrast (WCAG 1.4.11)**: the edge of a text field and the track
  of an "off" switch are the only thing that shows the control is there, so
  they need 3:1 against the panel. `--border` (`#cbd5e1` / `#334155`, about
  1.5:1) is for decorative rules and card outlines only. Inputs, selects and
  textareas use `--border-control`; switch and slider tracks use `--track-bg`
  (`#7c8aa0` light: 3.5:1 on white, 3.35:1 on `--input-bg`; `#6b7a90` dark:
  3.35:1 on `#1e293b`, 4.1:1 on `#0f172a`).
* **Automated checks** (scripts identical in all three repos, run by CI on
  every pull request):
  * `tools/contrast-check.mjs` loads the app in Chromium in both themes, walks
    every sidebar tab and fails on chrome text below AA or a control edge /
    switch track below 3:1. A scenario with `"paper": true` in
    `tools/contrast-check.config.json` scans the preview sheet instead,
    against the print rule in §4.
  * `tools/css-check.mjs` parses the stylesheet with esbuild and fails on any
    syntax problem.
  * `tools/tokens-check.mjs` fails unless the stylesheet carries the token
    block above **byte for byte**, as one block, read straight from this
    file. Product tokens go in a separate `:root` / dark rule after it.
* **Theme switch**: `data-theme="dark"` on `<body>`, toggled by a moon / sun
  button in the brand band, persisted with the app's other settings. The
  printed sheet / preview paper stays white in dark mode.
* **UI typeface**: Inter (Google Fonts, weights 400–800), fallback
  `system-ui, sans-serif`. Icons: Font Awesome 6.4.0 from cdnjs.
* **Favicon + `theme-color`**: inline SVG data-URI favicon — a `#4f46e5`
  rounded square (`rx="7"` on a 32 × 32 viewBox) with a white glyph for the
  product; `<meta name="theme-color" content="#4f46e5">`.
* **Document title**: the product name, plainly — `Maths Suite`,
  `Puzzle Suite`, `Sudoku Print Studio` (an SEO suffix after an en dash is
  fine, a version number is not).

## 2. Layout

```
┌──────────── aside (var(--sidebar-width)) ───┬──────────── main ───────────────────────┐
│ BRAND BAND  [icon] Name        [actions…]   │ (☰)   [ page tabs ]     [tools] | [zoom] │ ← preview toolbar
│ NAV TABS    ( Editor | Settings | Export )  ├─────────────────────────────────────────┤
│ SCROLL AREA                                 │                                         │
│   section labels, setting cards …           │          viewport (var(--bg-app))       │
│                                             │            ┌───────────┐                │
│ FOOTER ACTIONS [Secondary] [ Primary CTA ]  │            │   paper   │                │
└─────────────────────────────────────────────┴────────────┴───────────┴────────────────┘
```

* `body` is a full-height flex row: `aside` then `main`. Only the sidebar
  scroll area and the viewport scroll; the page itself never scrolls.
* **Sidebar** width `var(--sidebar-width)` (default 420 px; resizable 300–650 px
  where the app supports a resize handle). Background `var(--bg-panel)`,
  `border-right: 1px solid var(--border)`.
* **Sidebar toggle** (`.toggle-sidebar`): 40 × 40 round button, `var(--primary-fill)`
  background, white `fa-bars`, `position: fixed; top: 12px;
  left: calc(var(--sidebar-width) + 12px)`; with `body.sidebar-closed` it moves
  to `left: 12px`. It sits in the left end of the preview toolbar, so the
  toolbar reserves `padding-left: 68px`. It must never float over the preview
  paper or the sidebar footer.
* **Narrow screens (≤ 900 px)**: the sidebar is off-canvas and starts closed;
  the toggle opens it.

## 3. Components

### Brand band (`.brand`)
* Background `var(--brand-gradient)`, no bottom border,
  `padding: 14px 16px 14px 20px`, **one row** at the default sidebar width:
  brand on the left, actions on the right (`flex-wrap: wrap` only as a fallback
  for a narrowed sidebar).
* `h1`: white, `1.1rem`, weight 800, gap 12 px; `.brand-icon` 36 × 36,
  `rgba(255,255,255,.2)` fill, `border-radius: 9px`, white glyph.
* `.brand-actions button`: **32 × 32**, `border-radius: 8px`, transparent,
  `rgba(255,255,255,.7)` icon; hover → white icon, `rgba(255,255,255,.15)` fill,
  `rgba(255,255,255,.2)` border. Order: *product pill (optional)*, dark mode,
  save, load, `.brand-actions-sep` (`rgba(255,255,255,.18)`), reset
  (`.brand-action--danger`). A product without save/load omits them; reset is
  always last.
* Interaction states must read on the gradient: focus-visible is a **white**
  2 px outline (offset 2 px), never `var(--primary)`; the reset button's
  hover / focus is `#fecaca` text on `rgba(239,68,68,.25)` with a
  `rgba(254,202,202,.35)` border, never a dark red.
* An optional status/upgrade pill sits first in the actions: 26 px tall,
  `border-radius: 13px`, white background, `#4338ca` text, weight 700,
  `0.7rem` uppercase, `padding: 0 10px`. At the default sidebar width it has
  about **70 px**, so its text is one short word or two (*Go Pro*, *Pro*,
  *School*); put the full wording in its `title`. No version numbers in the
  band.

### Nav tabs (`.nav-tabs` / `.nav-tab`)
Capsule segmented control: strip `padding: 7px 10px`, `background: var(--bg-app)`,
bottom border; tab `padding: 7px 10px`, `border-radius: 7px`, `0.79rem`, weight
600, icon + label; active = `var(--bg-panel)` fill, `var(--primary)` text,
`box-shadow: 0 1px 3px rgba(0,0,0,.1), 0 0 0 1px var(--border)`.
Dark strip background `#080d18`. A product with only one panel omits the tabs.

### Scroll area, section labels, setting cards
* `.scroll-area { padding: 14px 16px; overflow-y: auto; flex: 1; }`
* `.section-label`: `0.66rem`, weight 800, uppercase, `letter-spacing: .09em`,
  `var(--text-muted)`, followed by a hairline rule (`::after`, flex 1).
* `details.setting-card` / `.setting-card`: `var(--bg-panel)` fill,
  `1px solid var(--border)`, `border-radius: var(--radius)`,
  `box-shadow: var(--shadow-sm)`, 12 px gap between cards; summary
  `.card-header-inner` `0.83rem` weight 700 with an icon; open cards get a
  3 px `var(--primary)` left border.
* Form controls inside cards: label above or beside, `0.8rem` weight 600;
  inputs / selects `var(--input-bg)` fill, `1px solid var(--border-control)`,
  `border-radius: var(--radius-control)`, `padding: 7px 10px`, focus ring
  `0 0 0 3px var(--primary-light)` with `border-color: var(--primary)`.
* Switches use the `.switch` + `.slider-switch` pattern (track
  `var(--track-bg)`, on = `var(--primary)`).

### Footer actions (`.footer-actions`)
`padding: 12px 16px; gap: 8px; border-top: 1px solid var(--border);
box-shadow: 0 -2px 12px rgba(0,0,0,.07)`. A secondary button
(`.btn-sec`: `var(--bg-panel)`, border, `var(--text-main)`) sized to content,
then the primary call to action (`.btn-main`: `var(--primary-fill)` fill (hover `var(--primary-fill-hover)`), white,
weight 700, `flex: 1`, 44 px tall, `border-radius: var(--radius-control)`) with
an icon. The primary action is the one that produces paper: *Export Vector PDF*
or *Print PDF*.

### Preview toolbar (`.preview-toolbar`)
`var(--bg-panel)`, bottom border, `var(--shadow-sm)`, `padding: 10px 20px 10px
68px`, `min-height: 65px` (so the 40 px toggle at `top: 12px` is centred even
when a product shows no page tabs), flex row, page tabs centred, tool cluster
on the right. The row has
`flex-wrap: wrap; gap: 10px 16px` so that, when a wide sidebar leaves the
preview narrow, the tool cluster drops to a second row instead of running off
the screen; `.page-btn` is `white-space: nowrap`.
* `.page-tabs` / `.page-btn`: segmented control on `var(--input-bg)` with a
  border, `border-radius: 10px`, buttons `padding: 8px 16px`, `0.85rem`,
  weight 600, icon + label; active = panel fill + border + primary text.
* `.quick-toggle`: 32 px tall bordered button, primary-coloured icon + label,
  `aria-pressed`; off state is muted.
* `.zoom-controls` (where the app has zoom): separated by a left border;
  `.zoom-btn` 36 × 36 with Font Awesome `fa-minus` / `fa-plus`;
  `.zoom-display` button with a small `fa-magnifying-glass` and the `%`
  readout in `#zoom-level`. Clicking it switches between **100 %** (actual
  size) and **whole page** (the largest zoom at which the entire sheet is in
  view, not capped at 100 %; on screens ≤ 900 px wide it fits the width only).
  The switch is decided by a mode flag, not by the current number, so a click
  always changes something, and whole-page mode re-fits when the window or
  sidebar changes size. In whole-page mode the sheet keeps no bottom gap, so
  the viewport never gains a scrollbar; `−` / `+` step from the zoom on screen
  and leave whole-page mode. The fitted zoom is never saved as the user's
  preferred zoom.
* All toolbar buttons show a `2px solid var(--primary)` focus-visible outline.

### Viewport and paper
`.viewport`: `var(--bg-app)` background, `padding: 60px`, content centred.
Paper: white, `var(--shadow-paper)`, no border radius.

## 4. Print colour

Schools mostly print in greyscale, and contrast is a luminance ratio, so text
that reaches 4.5:1 on white stays readable when the colour is gone.

* **Text on the sheet** — screen preview and PDF alike — reaches **4.5:1**
  against the paper or the tint it sits on, whatever its size. That includes
  labels, numbers, chips, answer-key letters and diagram labels.
* **Bright accents are for marks, not words**: bars, rules, dots, outlines,
  fills and icons keep the product hue; lettering in that hue uses its darker
  (Tailwind 700) shade — emerald `#047857`, amber `#b45309`, red `#b91c1c`,
  teal `#0f766e`, indigo `#4f46e5` / `#4338ca`, blue `#1d4ed8`. White text on
  a coloured chip needs the same 4.5:1, so chip fills use those shades too.
* **Secondary grey text** is `#64748b` (4.8:1) or darker, never `#94a3b8`,
  `#9ca3af` or `#777`.
* **Paper colours are fixed**: the sheet stays white in dark mode, so text on
  it uses literal paper colours, not shell tokens such as `--text-muted` or
  `--primary`, which turn pale in dark mode.

## 5. Copy

UK English throughout (*colour*, *centre*, *organise*). Sentence case for
labels and buttons (*Export Vector PDF* and other product names excepted);
UPPERCASE only for section labels and pills.
