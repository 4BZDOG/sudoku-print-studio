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

## 0. Direction: the proof table

These tools make paper. A teacher checks a sheet on screen, then prints it for
a class. The chrome is the proofing table the sheet lies on: a cool grey-green
surface, ink-black type, one ink-teal accent, and flat surfaces. Five decisions
carry the identity.

1. **One accent, used for state.** Ink teal (`--primary`) marks the active tab,
   the focused control, an on switch and the primary action. It is never
   decoration.
2. **Flat, not glossy.** No gradients and no tinted washes. Separation comes
   from a 1 px rule. Only the paper lifts off the table (`--shadow-paper`).
3. **The print rule carries over.** The brand band ends in a 2 px ink rule,
   the same rule a printed title sits on.
4. **The wordmark is set like the Band 6 writing coach.** It is heavy italic
   capitals in Inter 900, the same face and style as that app's header. The
   print titles on the sheet keep their 12° shear, so the paper is unchanged.
5. **A legible face for a school audience.** The UI is set in Atkinson
   Hyperlegible Next, whose letterforms separate 1, l and I, and 0 and O.
   Worksheets are full of those characters. The paper keeps whatever typeface
   the teacher chooses for it.

The shape language has two radii only: 8 px for panels and cards, 6 px for
controls. Pills are fully rounded and outlined or solid, never tinted. Labels
are sentence case; uppercase is kept for the wordmark and pills.

## 1. Tokens

Every repo declares these on `:root` with exactly these values. Names are
shared; a repo may add product-specific tokens beside them but must not
redefine these to different values.

```css
/* === SHARED SHELL TOKENS v4 — identical in maths-suite, puzzle-suite,
       sudoku-print-studio. See DESIGN.md before changing. === */
:root {
    --font-ui: 'Atkinson Hyperlegible Next', system-ui, sans-serif;
    --primary: #0d6e6e;
    --primary-hover: #095757;
    --primary-light: #d3ebe8;
    --bg-app: #e6ebe9;
    --bg-panel: #ffffff;
    --border: #c9d3d0;
    --text-main: #14201e;
    --text-muted: #46544f;
    --danger: #b42318;
    --success: #15724a;
    --input-bg: #f5f8f7;
    --track-bg: #6f7d79;          /* switch/slider tracks: 3:1 on panel */
    --border-control: #6f7d79;    /* input/select/textarea edges: 3:1 */
    --hover-bg: rgba(20, 32, 30, .05);
    --primary-fill: #0d6e6e;      /* fills under white text/icons */
    --primary-fill-hover: #095757;
    --brand-rule: #14201e;        /* the print rule under the brand band */

    --sidebar-width: 480px;
    --radius: 8px;           /* cards, panels */
    --radius-control: 6px;   /* buttons, inputs, selects */
    --shadow-sm: 0 1px 2px rgba(20, 32, 30, .08);
    --shadow-card: 0 1px 2px rgba(20, 32, 30, .08), 0 4px 12px -6px rgba(20, 32, 30, .16);
    --shadow-paper: 0 1px 2px rgba(20, 32, 30, .10), 0 14px 32px -14px rgba(20, 32, 30, .35);
}
[data-theme="dark"] {
    --primary: #5fc4bb;
    --primary-hover: #8ad8d0;
    --primary-light: #144a48;
    --bg-app: #0d1412;
    --bg-panel: #17201e;
    --border: #2c3b37;
    --text-main: #eef4f2;
    --text-muted: #b5c4c0;
    --input-bg: #0d1412;
    --track-bg: #6a7c77;
    --border-control: #6a7c77;
    --hover-bg: rgba(238, 244, 242, .06);
    --primary-fill: #0d6e6e;      /* NOT --primary: white on #5fc4bb is 2.1:1 */
    --primary-fill-hover: #095757;
    --brand-rule: #5d6f6a;
}
/* === END SHARED SHELL TOKENS v4 === */
```

* **Contrast (WCAG AA)**: white text and icons always sit on
  `var(--primary-fill)`, never on `var(--primary)`. In dark mode `--primary` is
  the light teal `#5fc4bb`, which is right for text, borders and switches on a
  dark panel (8.0:1) but gives white text only 2.1:1. `--primary-fill` is
  `#0d6e6e` in both themes (white 6.1:1). Chrome text must reach 4.5:1 (3:1 at
  ≥ 24 px, or ≥ 18.66 px bold) in both themes; disabled controls are exempt.
* **Non-text contrast (WCAG 1.4.11)**: the edge of a text field and the track
  of an "off" switch are the only thing that shows the control is there, so
  they need 3:1 against the panel. `--border` (about 1.5:1) is for decorative
  rules and card outlines only. Inputs, selects and textareas use
  `--border-control`; switch and slider tracks use `--track-bg`.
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
* **UI typeface**: Atkinson Hyperlegible Next (Google Fonts, weights 400–800),
  fallback `system-ui, sans-serif`. The wordmark is the one display element,
  set in Inter 900 italic (Google Fonts, `Inter:ital,wght@1,900`). The paper
  keeps the typeface the teacher picks, and its own print fonts. Icons: Font Awesome 6.4.0 from cdnjs.
* **Favicon + `theme-color`**: inline SVG data-URI favicon, a `#0d6e6e`
  rounded square (`rx="7"` on a 32 × 32 viewBox) with a white glyph for the
  product; `<meta name="theme-color" content="#0d6e6e">`.
* **Document title**: the product name, plainly — `Maths Suite`,
  `Puzzle Suite`, `Sudoku Print Studio` (an SEO suffix after an en dash is
  fine, a version number is not).

## 2. Layout

```
┌──────────── aside (var(--sidebar-width)) ───┬──────────── main ───────────────────────┐
│ BRAND BAND  [icon] NAME        [actions…]   │ (☰)   [ page tabs ]     [tools] | [zoom] │ ← preview toolbar
│ ═══════════════════════════════════════════ │                                         │ ← 2 px print rule
│ NAV TABS    Editor   Settings   Export      ├─────────────────────────────────────────┤
│ SCROLL AREA                                 │                                         │
│   section labels, setting cards …           │          viewport (var(--bg-app))       │
│                                             │            ┌───────────┐                │
│ FOOTER ACTIONS [Secondary] [ Primary CTA ]  │            │   paper   │                │
└─────────────────────────────────────────────┴────────────┴───────────┴────────────────┘
```

* `body` is a full-height flex row: `aside` then `main`. Only the sidebar
  scroll area and the viewport scroll; the page itself never scrolls.
* **Sidebar** width `var(--sidebar-width)` (default 480 px; resizable 300–650 px
  where the app supports a resize handle). Background `var(--bg-panel)`,
  `border-right: 1px solid var(--border)`. No drop shadow.
* **Sidebar toggle** (`.toggle-sidebar`): 40 × 40, `var(--radius-control)`,
  `var(--primary-fill)` background, white `fa-bars`, `position: fixed; top: 12px;
  left: calc(var(--sidebar-width) + 12px)`; with `body.sidebar-closed` it moves
  to `left: 12px`. It sits in the left end of the preview toolbar, so the
  toolbar reserves `padding-left: 68px`. It must never float over the preview
  paper or the sidebar footer.
* **Narrow screens (≤ 900 px)**: the sidebar is off-canvas and starts closed;
  the toggle opens it.

## 3. Components

### Brand band (`.brand`)
* Background `var(--bg-panel)`, `border-bottom: 2px solid var(--brand-rule)`
  (the print rule), `padding: 14px 16px 14px 20px`, **one row** at the default
  sidebar width: brand on the left, actions on the right (`flex-wrap: wrap`
  only as a fallback for a narrowed sidebar).
* `h1`: `var(--text-main)`, `1.5rem` (24 px, the Band 6 header's size), weight
  900, `line-height: 1`, gap 8 px. The name sits in `.brand-name`: Inter 900,
  true italic, uppercase, `letter-spacing: -0.025em`. The italic is the face's
  own, not a skew, and the icon is never italic. The name holds one row beside
  the actions only at the default 480 px sidebar. puzzle-suite is the tightest
  case, because its pro pill takes 66 px; at 420 px the actions wrap below it.
* `.brand-icon` 32 × 32, `var(--text-main)` fill, `var(--radius-control)`,
  glyph in `var(--bg-panel)`.
* `.brand-actions button`: **32 × 32**, `var(--radius-control)`, transparent,
  `var(--text-muted)` icon; hover → `var(--text-main)` icon, `var(--hover-bg)`
  fill. Order: *product pill (optional)*, dark mode, save, load,
  `.brand-actions-sep` (`var(--border)`), reset (`.brand-action--danger`). A
  product without save/load omits them; reset is always last, and its icon is
  `fa-trash-can`, not a turning arrow, which reads as Undo.
* Focus-visible is a 2 px `var(--primary)` outline, offset 2 px. The reset
  button's hover / focus is `var(--danger)` icon on `rgba(180, 35, 24, .08)`.
* An optional status / upgrade pill sits first in the actions: 24 px tall,
  pill radius, `var(--primary-fill)` fill, white text, weight 700, `0.7rem`
  uppercase, `padding: 0 10px`. At the default sidebar width it has about
  **70 px**, so its text is one short word or two (*Go Pro*, *Pro*,
  *School*); put the full wording in its `title`. No version numbers in the
  band.

### Nav tabs (`.nav-tabs` / `.nav-tab`)
An underline tab row, not a segmented control. Strip `padding: 0 10px`,
`var(--bg-panel)` background, `border-bottom: 1px solid var(--border)`, gap 4 px.
Tab `padding: 10px 8px 9px`, `0.82rem`, weight 600, `var(--text-muted)`,
icon + label, `border-bottom: 2px solid transparent` (margin-bottom −1 px so
the indicator sits on the strip rule). Hover → `var(--text-main)`. Active →
`var(--text-main)` text and a `2px solid var(--primary)` indicator. A product
with only one panel omits the tabs.

### Scroll area, section labels, setting cards
* `.scroll-area { padding: 14px 16px; overflow-y: auto; flex: 1; }`
* `.section-label`: sentence case, `0.78rem`, weight 700, `var(--text-muted)`,
  followed by a hairline rule (`::after`, flex 1, `var(--border)`). No
  uppercase, no tracking.
* `details.setting-card` / `.setting-card`: `var(--bg-panel)` fill,
  `1px solid var(--border)`, `border-radius: var(--radius)`,
  `box-shadow: var(--shadow-sm)`, 12 px gap between cards; summary
  `.card-header-inner` `0.85rem` weight 700 with an icon; open cards get a
  3 px `var(--primary)` accent along the left edge as an inset box-shadow
  (`inset 3px 0 0`), not a border, so it follows the rounded corners. The
  open summary is transparent so the accent runs unbroken.
* Form controls inside cards: label above or beside, `0.8rem` weight 600.
  Inputs / selects `var(--input-bg)` fill, `1px solid var(--border-control)`,
  `border-radius: var(--radius-control)`, `padding: 7px 10px`. Selects use
  `appearance: none` with one custom chevron (`--select-chevron`), 12 px from
  the right edge, and `padding-right: 32px`. Ticks and radios take
  `accent-color: var(--primary-fill)`, never the browser blue. Focus ring
  `0 0 0 3px var(--primary-light)` with `border-color: var(--primary)`.
* **A control that is off stays readable.** Its label and hint keep
  `var(--text-main)` and `var(--text-muted)`; only a control that is
  unavailable (for example a setting that needs another one turned on) is
  dimmed, and it says why in its hint.
* Switches use the `.switch` + `.slider-switch` pattern (track
  `var(--track-bg)`, on = `var(--primary)`).

### Footer actions (`.footer-actions`)
`padding: 12px 16px; gap: 8px; border-top: 1px solid var(--border);
background: var(--bg-panel)`. No shadow. A secondary button (`.btn-sec`:
`var(--bg-panel)`, `1px solid var(--border-control)`, `var(--text-main)`) sized
to content, then the primary call to action (`.btn-main`:
`var(--primary-fill)` fill, hover `var(--primary-fill-hover)`, white, weight
700, `flex: 1`, 44 px tall, `border-radius: var(--radius-control)`) with an
icon. The primary action is the one that produces paper, and it is always
named **Export PDF** (see §5).

### Preview toolbar (`.preview-toolbar`)
`var(--bg-panel)`, bottom border, `var(--shadow-sm)`, `padding: 10px 20px 10px
68px`, `min-height: 65px` (so the 40 px toggle at `top: 12px` is centred even
when a product shows no page tabs), flex row, page tabs centred, tool cluster
on the right. The row has `flex-wrap: wrap; gap: 10px 16px` so that, when a
wide sidebar leaves the preview narrow, the tool cluster drops to a second row
instead of running off the screen; `.page-btn` is `white-space: nowrap`.
On screens 900 px wide or less the tool cluster (`.toolbar-tools`) wraps too,
`flex-wrap: wrap; justify-content: center; row-gap: 8px`, so its buttons drop to a
second row and sit centred there. Without it the zoom group runs off a phone. There the zoom group also drops its left divider
(`border-left: 0`), so a wrapped zoom row has no stray line.
* `.page-tabs` / `.page-btn`: segmented control on `var(--input-bg)` with a
  border, `border-radius: var(--radius-control)`, buttons `padding: 8px 14px`,
  `0.85rem`, weight 600, icon + label; active = panel fill + border + primary
  text.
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
Paper: white, `var(--shadow-paper)`, no border radius. The paper is the only
element on the table that casts a shadow.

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
  `--primary`, which turn pale in dark mode. The shell's ink teal
  (`#0d6e6e`) is a screen colour and never appears on the paper as text.

## 5. Copy

UK English throughout (*colour*, *centre*, *organise*). Sentence case for
labels and buttons, product names excepted. UPPERCASE only for the wordmark and
pills. Action names stay the same wherever they appear.

* The primary action that produces the PDF is **Export PDF** in all three
  products. Printing is what the teacher does with the file afterwards.
* Secondary actions name what they do: *Regenerate*, *New puzzles*, *Undo*.
