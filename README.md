# Theme

A small CSS kit for interface chrome: panels, controls, status markers, and page layout. Write semantic HTML and the kit styles it.

See every component in the [live demo](https://macawkit.github.io/theme/) ([`src/demo/`](src/demo)). The kit is still early; details may change between minor versions.

## Contents

- [Install](#install)
- [Use](#use)
- [Minimal builds](#minimal-builds)
- [Layout](#layout)
- [Components](#components)
- [Forms](#forms)
- [Responsive behavior](#responsive-behavior)
- [Script](#script)
- [Licenses](#licenses)
- [Develop](#develop)

## Install

```sh
npm install @macawkit/theme
# or
bun add @macawkit/theme
```

## Use

Load `index.css`, one **geometry**, one **palette**, and the script, with `icon.css` for the icon library:

```js
import '@macawkit/theme/index.css';
import '@macawkit/theme/geometry/shell.css';
import '@macawkit/theme/palette/hyacinth.css';
import '@macawkit/theme/icon.css';
import '@macawkit/theme';
```

Or link the built files directly without a bundler:

```html
<link rel="stylesheet" href="node_modules/@macawkit/theme/dist/index.css">
<link rel="stylesheet" href="node_modules/@macawkit/theme/dist/geometry/shell.css">
<link rel="stylesheet" href="node_modules/@macawkit/theme/dist/palette/hyacinth.css">
<link rel="stylesheet" href="node_modules/@macawkit/theme/dist/icon.css">
<script src="node_modules/@macawkit/theme/dist/index.js" defer></script>
```

- **`index.css`** — shared structure and behavior across all geometries.
- **Geometry** — shape, typography, and motion: `shell` (sharp, chipped, console-lit) or `candy` (rounded, glossy, soft).
- **Palette** — colors: `emerald`, `hyacinth`, `mulberry`, and `tempest` (dark); `lagoon` and `sunset` (medium); `cream`, `daisy`, and `glacier` (light). Any geometry pairs with any palette.
- **`icon.css`** — optional: the icon library for `<i class="icon i-…"></i>`. The main stylesheet already draws the controls' own icons, and has `i-check`, `i-x`, `i-search`, `i-upload`, `i-calendar`, `i-clock`, `i-chevron-left`, `i-chevron-right`, `i-arrow`, `i-swap`, and your [custom icons](#markers-icons-and-typography) without it. Icons use `data:` URIs, so a strict CSP needs `img-src data:`.
- **The script** (`dist/index.js`) — enhances tabs, comboboxes, swatch pickers, calendars, date and time fields, charts, sparklines, value tips, range fills, fallback meters and share bars, folding tables, `data-open` dialogs, popover anchor guards, menu/drawer auto-close, `form.reset()` sync, and a `commandfor` polyfill. See [Script](#script).

### Minimal builds

`minimal.css` and `minimal.js` omit the heavier components (`import '@macawkit/theme/minimal.css'` and `import '@macawkit/theme/minimal.js'`). Geometries, palettes, and `icon.css` are the same for both. The [minimal demo](https://macawkit.github.io/theme/minimal.html) goes without `icon.css`.

| Left out of `minimal` | Behavior without it |
|---|---|
| [Charts](#charts) | `<table>` renders as written |
| [Comboboxes](#combobox) | `select[data-dropdown]` stays a native `<select>` |
| [Calendars](#calendar) | dated items render as written |
| [Date and time fields](#calendar) | `input[type=date\|time\|datetime-local][data-dropdown]` stay native inputs |
| Popover [swatch picker](#swatch-picker) (`button.picker`) | inline `.swatches` still work |
| [Value tips](#data-visualizations) and `mtt.tips` | marks render without tips |
| Multi-series [sparklines](#data-visualizations) | `.spark` draws bar sparklines from `data-values` only |
| Meter [tone stops and zones](#data-visualizations) | meters keep their own tone |
| [Submenus](#toolbars-menus-and-top-navigation) | dropdown menus are one level deep |
| [Folding tables](#markers-icons-and-typography) (`table.fold`) | `<table>` stays a table at any width |

Author `[popover=hint]` popovers keep their hint styling in `minimal`. Always pair `minimal.css` with `minimal.js` (and `index.css` with `index.js`); mixing builds or using an excluded component on a minimal page is not supported.

## Layout

### `.app`: sidebar and main content

```html
<div class="app">
    <header class="mobile">
        <button type="button" class="ghost small" popovertarget="nav" aria-label="Menu"><i class="icon i-menu" aria-hidden="true"></i></button>
        <strong>Studio</strong>
    </header>
    <aside id="nav" popover>
        <button type="button" class="ghost small" popovertarget="nav" popovertargetaction="hide" aria-label="Close menu"><i class="icon i-x" aria-hidden="true"></i></button>
        <strong>Studio</strong>
        <nav><ul><li><a href="/" aria-current="true">Home</a></li>…</ul></nav>
    </aside>
    <main class="page">…</main>
    <footer><small>Pinned to the sidebar on desktop, below the page on mobile</small></footer>
</div>
```

- **`aside`** is the sidebar (`--nav-width`). A `nav` inside renders a vertical link list: `aria-current` marks the active link, a trailing `<small>` aligns to the end as a count, and wrapping the label in `<span>` truncates long text with `…`. Any trailing non-`nav` child pins to the bottom of `aside`.
- **`.numbered`** on a sidebar `<nav>`, a panel container (`<main class="page numbered">`, `.tiles.numbered`), or `.app.numbered` numbers links and panel headers (`01`, `02`, …) in Shell while Candy stays unnumbered.
- **Main content** is the `<main>` or `.page` immediately after `aside`.
- **`<header>` before `aside`** spans both columns as a top bar. Add `.mobile` to hide it at `>= 600px` for a mobile-only drawer bar, or keep a permanent `<header>` and put `.mobile` only on its `<button popovertarget="nav">`.
- **`<footer>` direct child of `.app`** sits at the bottom of the sidebar column on desktop and below the main content on mobile.
- **Mobile drawer (`aside[popover]`)**: adding `popover` to `aside` (with a `popovertarget` trigger and optional `popovertargetaction="hide"` close button) turns it into a slide-out drawer below `600px` with native backdrop, light-dismiss, `Escape`, and focus return. The script closes it on nav link clicks, desktop resize, or when its trigger disappears. Without `popover`, `aside` renders inline as a compact horizontal strip above the content on mobile.

### `.page`: independent pane scrolling

Adding `class="page"` to the main area locks `.app` to `100dvh` at `>= 600px` so the sidebar and page scroll independently, and moves the geometry's top backdrop (Shell's grid, Candy's sky) onto `.page` so it scrolls with content. Without `.page`, the whole window scrolls.

### `.center`: single-panel page

`<main class="center"><section class="panel">…</section></main>` centers a single dialog-width panel in the viewport (sign-in, confirmation, or error pages).

### Layout utilities

| Class | Purpose |
|---|---|
| `.stack` | Vertical flex column, gap `--margin` |
| `.row` | Wrapping flex row, gap `--margin-tight` (`.row.between` pushes ends apart) |
| `.tiles` | Responsive equal-width grid (`--tile-width` min per column, `--tiles-max` max columns); `.wide` spans a full row |
| `.double` | Inside `.tiles` (not `.packed`), spans two columns when two fit and one otherwise; requires `.tiles` to have a definite outer width |
| `.tiles.even` | Stretches tiles in each row to the tallest tile |
| `.tiles.packed` | Column-packed masonry layout for uneven heights (cap columns with `--tiles-max`). Each tile goes to the shortest column where the browser supports `display: grid-lanes` (Safari 26.4 and later); elsewhere one column fills after another, and older Safari keeps plain rows |
| `.cols` | Non-wrapping equal-column grid for aligned figures; set `--rows` to break into multiple rows |
| `.tight` | Uses `--margin-tight` gap on `.stack`, `.tiles`, `fieldset`, or open `details` (`.row` uses it by default) |
| `.scroll` | Horizontal scroll container for wide content, especially tables |
| `.unseen` | Visually hidden text for screen readers; focusable elements reveal themselves on focus (e.g. `<a class="unseen" href="#content">Skip to content</a>`) |

Sizing tokens (`--tile-width`, `--tiles-max`, `--key-width`, `--rows`, `--card-row-width`, `--cell-padding`, `--fold-width`) are standard custom properties set at any scope. Under a Content-Security-Policy without `'unsafe-inline'` in `style-src`, set them in your stylesheet instead of inline `style` attributes.

Gap-spaced containers (`.stack`, `.row`, `.tiles`, `.card`, `.alert`, `.empty`, `footer`, and `.app` panes) zero vertical margins on direct children; padded containers (`.panel`, `.well`, `dt`, `dd`) zero outer margins on first/last children. All resets use `:where()`, so custom margins always win.

## Components

### Surfaces

- **`.panel`** — primary surface. A `<header>` inside holds a title and actions, wrapping when tight, and reserves `--element-height-small` so side-by-side panel headers align.
- **Sticky page head (`header.sticky`)** — pins a page `<header>` to the top of `.page` (or viewport) and reveals a solid theme band once stuck, matching each geometry's `--page-inset-top` / `--page-inset-start` with no JS. Below `600px` inside an `.app` with a `<header>` and popover drawer, it flows statically so two sticky bars never stack. If you cap page content width, set `--page-width` on the page so the band aligns with it.
- **Folded surface (`<details>`)** — native `<details>` with a header-styled `<summary>`, rotating chevron, and pure-CSS open/close animation; composes with `.panel`, `.card`, `.well`, or bare `<details>`.
- **Back link + heading (`.title`)** — keeps a back button beside the heading while trailing header actions drop below:

  ```html
  <header>
      <div class="title">
          <a class="button ghost" href="/students" aria-label="Back to Students"><i class="icon i-chevron-left"></i></a>
          <h1>Ida Lind</h1>
      </div>
      <button class="alt">Edit</button>
  </header>
  ```

- **`.card`** — nested surface inside a panel (`a.card` is interactive). Modifiers combine freely: `.row`, `.tinted`, `.compact`.
- **`.card.row`** — record-row card:
  - The first child takes available space and wraps (breaking long unbroken words); the last child (value, badge, or `menu`) sits at the end of the first line.
  - When the first child would shrink below `--card-row-width` (default `--column-width`), the last child drops underneath, still aligned to the end. Set `--card-row-width: max-content` to wrap only when both cannot fit on one line.
  - Group multiple trailing items in a `.row` as the last child: `<div class="row"><b>99.50 EUR</b><menu class="small">…</menu></div>`.
  - A `ul` or `ol` of `li.card`, or any list with `.stack`, `.row`, `.cols`, or `.tiles`, strips bullets and padding (with a layout class, the card can also be a link inside `<li>`):

  ```html
  <ul class="stack tight">
      <li class="card row">
          <div class="row"><strong>Ida Lind</strong><small>ida@example.com</small></div>
          <menu class="small">
              <li><button class="alt">Edit</button></li>
              <li><button class="ghost danger" title="Delete"><i class="icon i-trash"></i></button></li>
          </menu>
      </li>
  </ul>
  ```

- **`.card.tinted`** — washed ground, lit outline, and leading accent mark colored by `--color` (from a tone class, `.category-N`, or custom `--color`): `<li class="card row tinted warning">`, `<a class="card tinted category-3" href="…">`. The ground and the outline come out as strong for a deep color as for a vivid one; the mark is `--color` itself. Without `.tinted`, a tone class on a card colors only its contents. Add `.quiet` to mute completed or past items.
- **`.card.compact`** — dense card for tight spaces; combined with `.tinted`, it styles calendar event chips: `<a class="card compact tinted category-3" href="…">`.
- **`.alert`** — status banner styled like a tinted card with icon, body, and optional action (no `.tinted` needed): `<div class="alert warning" role="status"><i class="icon i-warn"></i><div class="stack">…</div><button class="ghost small">…</button></div>`. Supports tone classes only; use a tinted card for category colors.
- **`.well`** — recessed container inside a panel.
- **`.empty`** — centered empty state: `<div class="well empty">` with an icon, `<strong>` headline, `<small>` note, and optional action button.
- **`dialog`** — panel-styled modal with end-aligned `<footer>` actions.

### Buttons

- `button`, `<input type="submit|reset|button">`, or `.button` on `<a>` or `<label>`.
- **Variants**: `.alt` (secondary), `.ghost` (transparent until hovered), `.small` (compact height).
- **Tones**: any tone class paints a button in that tone (`.danger`, `.success`, etc.). A toned `.alt` keeps its outlined face and fills when pressed (`<button class="alt success" aria-pressed="true">Done</button>`). A toned `.ghost` uses the tone for hover and pressed states. Buttons ignore ancestor tone classes except `.ghost`.
- **Busy**: `aria-busy="true"` on `<button>` or `.button` replaces the label with three pulsing marks (static under reduced motion), preserves width, and ignores pointer clicks while staying focusable; guard duplicate Enter/Space submits in script.
- **Toggles**: use `aria-pressed` on `<button>`, or wrap a checkbox/radio in `<label class="button">` so it stays natively focusable and submits with forms.
- **Long labels**: a label in a `<span>` truncates with `…` where the button has no room for it, while its icon and `.badge` stay whole; add `title` if the full label matters.
- **Icon buttons**: icon-only buttons get equal insets to stay square: `<button class="alt" title="Retry"><i class="icon i-refresh"></i></button>` (always add `title` or `aria-label`). Direct `<svg>` or `<img>` children of buttons, tabs, and page links size to `--icon-size` (`1.2em`).

### Toolbars, menus, and top navigation

A `<menu>` is a toolbar, `<menu popover>` is a dropdown opened by `popovertarget`, a nested `<menu>` inside a dropdown item is a cascading submenu, and `<nav><menu>` is a top bar. All work without JS (the script only adds auto-close on item clicks and window blur).

```html
<menu class="small" aria-label="Message tools">
    <li><label class="button ghost" title="Filter"><input type="checkbox"><i class="icon i-filter"></i></label></li>
    <li role="separator"></li>
    <li><button type="button" class="ghost" popovertarget="message" title="Message"><i class="icon i-menu"></i></button></li>
</menu>
<menu popover id="message" aria-label="Message">
    <li role="presentation">Delivery</li>
    <li><button type="button"><i class="icon i-send"></i>Send now<small>Ctrl ↵</small></button></li>
    <li><label><input type="checkbox" checked>Read receipt</label></li>
    <li>
        <button type="button"><i class="icon i-arrow"></i>Move to</button>
        <menu>
            <li><button type="button">Inbox</button></li>
            <li><button type="button">Archive</button><menu>…</menu></li>
        </menu>
    </li>
    <li role="separator"></li>
    <li><button type="button" class="danger"><i class="icon i-trash"></i>Delete</button></li>
</menu>

<header>
    <strong>Postmaster</strong>
    <nav aria-label="Site">
        <menu>
            <li><a href="/" aria-current="page">Queue</a></li>
            <li><button type="button" popovertarget="domains">Domains</button><menu popover id="domains">…</menu></li>
        </menu>
    </nav>
</header>
```

- **Toolbar items**: buttons, `a.button`, or `label.button` around a checkbox/radio; `menu.small` shrinks all of them.
- **Dropdown and top-bar items**: bare `<a>`, `<button>`, or `<label>` around a checkbox/radio. Styled flat like sidebar links (`aria-current` highlights, tone classes tint). Keep `.button` calls to action outside `nav` and dropdowns.
- **Headings and dividers**: `<li role="presentation">` is a sticky section heading; `<li role="separator">` is a vertical divider in toolbars and horizontal in dropdowns. Trailing `<small>` hints align to the end.
- **Dropdowns**: anchor to their trigger and flip at viewport edges, with native light-dismiss, `Escape`, and focus return. Popover triggers stay still on press so open menus don't shift.
- **Submenus** (excluded from [minimal builds](#minimal-builds)): a `<menu>` after the item's `<a>`, `<button>`, or `<label>`, which must be the first child of its `<li>`. They open on hover or keyboard focus to any depth, with a trailing chevron and brief open/close delays so the pointer can cross siblings. Below `600px` or without `anchor-scope`, they render inline and indented.
- **Closing**: with the script, clicking a link or action closes the dropdown while toggles, submenu triggers, and disabled items keep it open. Without the script, add `commandfor="…" command="hide-popover"`.
- **Accessibility**: give icon-only items `title` or `aria-label`. Do not add `role="menu"` — it promises arrow-key navigation, whereas `<menu>` works as a standard Tab-navigable list.

### Navigation

- **`nav.tabs`** — horizontal link tabs (`aria-current="page"` on the active link). For in-page panel switching, see [Tabs](#tabs).
- **`nav.crumbs`** — breadcrumb trail, current page last.
- **`nav.pages`** — pagination links directly inside `<nav>` or in a `<ul>`/`<ol>`. Mark the current page with `aria-current="page"`, previous/next links with `rel="prev"` / `rel="next"`, and gaps (`…`) as non-link items:

  ```html
  <nav class="pages" aria-label="Pages">
      <ul>
          <li><a href="?page=3" rel="prev">Previous</a></li>
          <li><a href="?page=1">1</a></li>
          <li>…</li>
          <li><a href="?page=4" aria-current="page">4</a></li>
          <li><a href="?page=5" rel="next">Next</a></li>
      </ul>
  </nav>
  ```

  `rel="prev"` and `rel="next"` render as `.alt` buttons (square when icon-only). On the first/last page, omit the inactive link or render it without `href` as `role="link" aria-disabled="true"`. Add `.small` for compact height.

### Markers, icons, and typography

- **Icons**: `<i class="icon i-mail"></i>` (see the demo for all built-in icons). Icons inherit `currentColor` and font size and align to the text baseline.
  - **Custom icons**: define a class setting `--svg: url("data:image/svg+xml,…")` (or an absolute URL) and use `<i class="icon i-tooth"></i>`. The SVG acts as a CSS mask, so it inherits text color. To match built-ins, use `viewBox='0 0 24 24'`, `fill='none'`, `stroke='black'`, `stroke-width='2'`, and round caps/joins (percent-encode `<`, `>`, `#` in `data:` URIs).
- **`.badge` / `.tag`**: compact single-line labels (`.badge` adds a status dot) that truncate with `…` when tight; add `title` if the full label matters. Place the icon first with no whitespace before the label: `<span class="badge">Active</span>`, `<span class="tag"><i class="icon i-lock"></i>Locked</span>`.
- **`.box`**: square frame for a single icon or value (`<div class="box"><i class="icon i-user"></i></div>`), matching button height (`.small` matches small buttons; `.active` lights it like a pressed `.alt`).
- **`.swatch`**: color indicator (`<span class="swatch category-7" aria-hidden="true"></span>`). Use `.category-1`–`.category-16` or set `--color`. Modifiers: `.small`, `.quiet`.
- **`.hero`**, **`.label`**, **`.note`**: large KPI figure, accented small-caps label, and muted small-caps label.
- **`.num`**: end-aligned tabular numbers for table cells (`white-space: nowrap`); inline, keeps dates or IDs together (`<time class="num">2026-12-05</time>`).
- **`a.quiet`**: subtle link (brand name, row title) — no underline, inherited color, brighter on hover.
- **`small` / `.small`**: secondary caption text one step down; wraps long unbroken strings. A `<small>` inside a heading or `summary` keeps normal weight.
- **Sortable column heads**: place a link directly in `thead th` (`<th><a href="?sort=size">Size</a></th>`) and set `aria-sort="ascending|descending|none"` on the `th` (set `none` on inactive sortable columns to prevent column width shifts).
- **`table.grid`**: ruled cell grid (timetables, rollout matrices, seat maps) with no row hover. `aria-current` highlights a `td` or `th` (lit bottom edge in Shell, rounded tile in Candy).
- **`table.fold`** (not in `minimal`): below `600px`, each row becomes a block, with its first cell as the title and the others side by side under it, each under its column's name:

  ```html
  <table class="fold">
      <thead><tr><th>Name</th><th class="num">Size</th><th>Changed</th></tr></thead>
      <tbody><tr><td><a href="/files/plan">Plan</a></td><td class="num">390 kB</td><td>Yesterday</td></tr></tbody>
  </table>
  ```

  - The first column is the title, so put what names the record there, not a checkbox. A `rowspan` keeps its cell in the row it starts in.
  - Names come from the `thead`: with several rows of heads, from the lowest one that has text over the column. An empty cell (`<td></td>`) takes no room.
  - Column heads that hold a link or a control stay above the list, so a phone can still sort. The others are left to screen readers.
  - `--fold-width` (`100px`) is the least width of a value; set it to `100%` for one per line.
  - Call `mtt.refresh(table)` after changing its heads or adding rows. A `table.grid` doesn't fold.
- **Row groups**: multiple `<tbody>` elements in any table get a stronger rule between groups.
- **`--cell-padding`**: overrides `td` padding on a table, row, or cell while `th` keeps its own (avoid `0` if cells contain focusable elements).
- **`dl`**: key/value grid that stacks below `600px` and wraps long strings. `--key-width` (`120px`) takes any grid track size (e.g. `fit-content(40%)`).

### Data visualizations

- **Meter**: `<div role="meter" aria-label="Storage" aria-valuenow="37" aria-valuemin="0" aria-valuemax="100"></div>` (`aria-valuemin`/`aria-valuemax` default to `0`/`100`). Uses typed CSS `attr()` where supported and falls back to the script elsewhere (call `mtt.refresh()` after updates). Any value above the minimum renders at least a visible sliver.
  - **Tone stops** (not in `minimal`): `data-<tone>="N"` applies that tone from `N` upward (`data-warning="75" data-danger="90"`). The highest reached stop wins; `data-plain="N"` returns to the meter's own tone (useful for meters that empty toward danger: `data-danger="0" data-warning="10" data-plain="25"`).
  - **Zones** (not in `minimal`): `data-low`, `data-high`, and `data-optimum` mirror native `<meter>` (`data-optimum` defaults to the midpoint). The optimum zone keeps the meter's tone; adjacent is `warning`; two zones away is `danger`. A reached tone stop overrides zones. Stops and zones support values within ±1,000,000 (~6 significant digits).
- **Sparkline**: `<div class="spark" aria-label="Delivered, rising" data-values="40,45,44,55"></div>` draws proportional bars scaled to the max value (`width: fit-content`; set `width` to stretch). Without `aria-label`/`aria-labelledby`, it gets `aria-hidden="true"`.
  - **Scale**: `data-max="100"` sets the top of the scale, so the sparks of a list can share one (higher values are cut at it). `data-scale="fit"` runs the scale around the values instead of from zero. Both work on bars and on line series.
  - **Zeros**: with `data-zero`, a bar of `0` is a thin mark on the base line, any value above it is visibly taller, and an empty entry (`0,,4`) shows nothing.
  - **Line series** (not in `minimal`): put `<i data-values="…">` children inside `.spark` instead of `data-values` on the container (`<div class="spark" aria-label="…"><i class="info" data-label="Opened" data-values="45,50,43,59"></i>…</div>`). Series share one scale, zero-based unless fitted, with an end-point dot; empty entries (`,,40,60`) draw gaps. Color each `<i>` with a tone, `.category-N`, or `--color`.
- **Share bar**: `<div class="share"><i class="success" data-value="23"></i><i class="warning" data-value="37"></i></div>` splits a bar into proportional segments (`data-value` or `style="--value: 23"`).
- **Value tip** (not in `minimal`): hovering, tapping, or keyboard-focusing a spark bar, share segment, chart mark, or meter displays a hint popover and sets `data-mtt-shown` on the mark and `data-mtt-showing` on its ancestors up to the chart. Labels come from `data-label` (`data-labels="Jan,Feb,…"` on bar sparks); values come from `data-values`, `data-value`, or `aria-valuetext` (falling back to `now / max`). Multi-series sparks show all series at the hovered column (`Opened 59 · Clicked 22`).
  - `data-no-tip` on a chart or ancestor disables tips. Requires CSS anchor positioning and `showPopover({ source })`.
  - **Custom charts**: `mtt.tips(selector, { marks, label, value, anchor, axis })`. Without `marks`, the matched element is the mark; `label`/`value` default to `data-label`/`data-value`. Later registrations win. Example: `mtt.tips('table.report tbody tr', { label: row => row.cells[0].textContent, value: row => row.cells[1].textContent })`. `anchor(mark, chart)` returns the element the tip stands over (default: the mark, or the closest HTML element around an SVG one). `axis: 'x'` finds the nearest mark by its column alone, at any height. A chart drawn as SVG, with the tip over the whole figure:

    ```js
    mtt.tips('svg.line', {
        marks: chart => chart.querySelectorAll('.mark'),
        anchor: (_mark, chart) => chart.closest('figure'),
        axis: 'x'
    });
    ```
- **Hints**: any `[popover=hint]` receives tip styling and anchors above its invoker (`<button interestfor="tip-1">…</button><div popover="hint" id="tip-1"><span>Apr</span>59</div>`); a leading `<span>` renders as a muted caption.

### Charts

Not in [minimal builds](#minimal-builds). Wrap a plain `<table>` in `.chart`: each `<tbody>` row is an x-axis step (named by its first cell), and each remaining column is a series named by its `<th>`.

```html
<div class="chart">
    <table>
        <thead><tr><th>Day</th><th class="info">Sent</th><th class="line danger">Bounced</th></tr></thead>
        <tbody>
            <tr><th>Mon</th><td data-value="1204">1,204</td><td>4</td></tr>
            <tr><th>Tue</th><td>960</td><td>9</td></tr>
        </tbody>
    </table>
</div>
```

- **Series types** (class on `<th>`): default is bar (stacked), `.area` is stacked filled line, `.line` is unstacked line. All share one y scale, zero-based unless fitted.
- **Scale**: `data-scale="fit"` on `.chart` starts the y axis at a round number below the lowest value instead of at zero, for values that move within a narrow band (`1.09`–`1.17`). Bars and areas then stand on that number, so compare their tops with the ticks, not their heights with each other; in a stack, the first series is the one cut.
- **Color**: add a tone or `.category-N` class on `<th>`.
- **Values**: parsed from cell text, or `data-value` when text is formatted. Non-numeric or negative values count as `0`; on a fitted scale, a cell without a number does not affect the scale and is a gap in a line or an area, and in the areas stacked on it.
- **Behavior**: once drawn, the `<table>` stays accessible to screen readers while the chart renders y-axis ticks, thinned x labels, a multi-series legend, and value tips. Without JS, the table renders normally.
- **Size**: default plot height is `3 × --element-height`; set `height` on `.chart` to stretch. Call `mtt.refresh()` after table changes.

### Calendar

Not in [minimal builds](#minimal-builds). `.calendar` renders a month view around dated items; the same component powers date-picker grids, time-picker wheels, and the two together.

```html
<div class="calendar" data-month="2026-12" data-day-href="/day?date={date}">
    <a class="card compact tinted category-5" href="…"><time datetime="2026-12-09">9 Dec</time><b>Release</b></a>
    <a class="card compact tinted category-1" href="…"><time datetime="2026-12-09T14:00">14:00</time><b>Retro</b></a>
</div>

<label>Due <input type="date" data-dropdown name="due" min="2026-12-03" data-clear></label>
<label>At <input type="time" data-dropdown name="at" min="09:00" max="17:30" step="900"></label>
<label>Starts <input type="datetime-local" data-dropdown name="starts" min="2026-12-03T09:00"></label>
```

- **Month view**: `data-month="YYYY-MM"` selects the month (defaults to current month). Items are placed by their first `<time datetime>`; date-only `<time>` elements hide inside cells while times of day stay visible. Items outside the visible weeks are hidden.
  - `data-day-href="/day?date={date}"` links each day number (`{date}` → `YYYY-MM-DD`).
  - Rows have equal height and show up to `3` items per day (`data-items="5"` changes the cap; `data-items="all"` lets rows grow). Overflowing days show a `+N` popover button (`data-more="See {n} more"` customizes the label).
  - Below `600px` container width, the month collapses into an agenda list of non-empty days plus today. `data-empty="Nothing planned"` labels an empty today or an empty agenda month.
  - A leading `<header>` stays above the grid for month navigation. Call `mtt.refresh()` after changing attributes or items. Without JS, items show as written (`class="calendar stack tight"` spaces them).
- **Date field (`<input type="date" data-dropdown>`)**: inserts a locale-formatted text input and calendar popover while keeping the hidden date input as the value carrier (`name`, `value`, `min`, `max`, `required`, `disabled`, `readonly`, `form`, and `form.reset()` work natively, and `input`/`change` fire on the `<input>`).
  - Accepts locale-ordered dates with any separators (`25/12/2026`, `25.12.26`, `25122026`) and ISO `YYYY-MM-DD` in every locale. Invalid text reverts on blur. Days that `min`, `max`, or `step` rule out can't be picked.
  - Mirrors `class`, `disabled`, `placeholder`, `data-clear`, `form`, and `aria-label` / `aria-labelledby` / `aria-describedby` / `aria-invalid` / `aria-errormessage` from the native input (call `mtt.refresh()` after updating them).
- **Time field (`<input type="time" data-dropdown>`)**: inserts a locale-formatted text input and scroll-snap wheels (hours, minutes, optional seconds when `step` or the value has them, and AM/PM on 12-hour clocks). Supports `min`, `max` (including overnight ranges where `min > max`), and `step`.
  - Accepts 12- or 24-hour typed input (`14:30`, `1430`, `9`, `9:30 pm`, `9p`; hours without AM/PM use 24-hour time).
  - Wheels list only values permitted by `min`, `max`, and `step`; scrolling (one value per notch of a mouse wheel) or clicking updates the value immediately while keeping the popover open until blur or `Enter`. Out-of-range typed values trigger native constraint validation.
- **Date and time field (`<input type="datetime-local" data-dropdown>`)**: the two above in one text input and one popover, the month beside the wheels (or above them, on viewports under `600px`). Give it about `300px` of width.
  - Accepts a date followed by a time, each as its own field does (`25/12/2026 14:30`, `25.12.26 9p`, `251220261430`), and `YYYY-MM-DDTHH:MM`. A date alone keeps the time of the value.
  - Picking a day keeps the time and turning a wheel keeps the day; the popover stays open until blur, `Escape`, or `Enter` on a wheel. In an empty field, the first pick takes the other half from what the popover shows: today and now, or the nearest `min`, `max`, and `step` allow.
  - Wheels list only the times allowed on the day shown. A day moves the time to the nearest it allows; a day with none is disabled.
- **Keyboard**: `↓`/`↑` opens the picker; `Enter` commits/closes; `Escape` closes; typing or clicking returns arrows to text editing. In date grids: arrows move by day/week, `Home`/`End` jump to week ends, `PageUp`/`PageDown` step by month (`Shift` by year). In time wheels: `↑`/`↓`/`Home`/`End` turn a wheel, `PageUp`/`PageDown` by ten values, `←`/`→` switch wheels. In a date and time picker, `Enter` on a day goes on to the hours, and `←` from the first wheel returns to the month (`→` from the last in right-to-left pages).
- **Locale (`data-locale`)**: set a BCP 47 tag (including Unicode extensions like `en-US-u-fw-mon` or `en-US-u-hc-h23`) on the element or an ancestor to control date order, first weekday, 12/24-hour clock, and separators. Defaults to the browser locale. Words (weekday, month, AM/PM) follow `lang`, written the way the locale's region writes that language: `lang="en"` with `data-locale="en-GB"` reads `Wednesday, 9 December 2026` for a date in full, `pm` for PM, and `1.5k` on a chart's axis.
- **Time zone (`data-time-zone`)**: set an IANA zone (`Europe/Berlin`) on the element or an ancestor to control "today" and empty-field defaults (falls back to the device timezone).

### Tones and category colors

`.info`, `.signature`, `.success`, `.priority`, `.warning`, and `.danger` apply a semantic tone to text and nested badges, tags, alerts, tinted cards, meters, sparks, and ghost buttons. On buttons, apply the tone class directly to the button. Bold text (`<b>`, `<strong>`) directly inside toned text keeps the tone: `<span class="danger"><b>−120.00</b> EUR</span>`. In an alert or a card it stays the bright title.

Each palette defines 16 category colors (`--color-category-1`–`--color-category-16`) with matching `-name` string tokens (e.g. `--color-category-3-name`: `"Hot pink"` in Hyacinth, `"Peony"` in Cream). Use `.category-1`–`.category-16` to set both `--color` and `--name` in a CSP-safe way (`class="swatch category-3"`, `class="card compact tinted category-3"`, `<input type="radio" class="category-3">`), or set `--color` (and `--name`) directly for custom colors.

## Forms

- Place `input`, `select`, and `textarea` inside `<label>`, with label text before the control and an optional `<small>` hint after it. `<fieldset>` stacks labels in a grid under `<legend>`.
- Add `.tiles` to `<fieldset>` for responsive multi-column fields (`--tile-width` min width; `.double` spans two columns, `.wide` spans the row).
- `:user-invalid` or `aria-invalid="true"` marks a field invalid and tints its `<small>` hint with `.danger`.
- `<input type="checkbox" class="switch">` renders a toggle switch; `checkbox.indeterminate = true` draws a mixed state. Wrap checkbox/radio text in `<span>` for a two-line label (`<label><input type="checkbox"><span><b>Title</b><small>Note</small></span></label>`).
- `aria-disabled="true"` dims elements like `:disabled` (useful on links and custom controls; `:disabled` itself dims only the native elements that can be disabled).
- Native `color`, `range`, `date`, `time`, `datetime-local`, and `file` inputs are styled directly; a standalone `<input type="color">` collapses to a compact swatch. For the kit's custom date/time pickers, see [Calendar](#calendar).
- `.small` on `input` or `select` matches small button height (e.g. a search field in a panel header).

A `<textarea>` without `rows` auto-grows via `field-sizing: content` from `--textarea-min` (`64px`) to `--textarea-max` (`16lh`), then scrolls (`resize: vertical` works everywhere; `rows` fixes the height).

`.field` gives any container (such as a rich-text or code editor) field styling, tracking focus via `:focus-within` and supporting `aria-invalid` and `aria-disabled`.

### Combobox

Not in [minimal builds](#minimal-builds). Pair `<input role="combobox">` with `[role="listbox"][popover]` via `aria-controls`, and give each `[role="option"]` an `id`.

```html
<label>
    Time zone
    <input role="combobox" aria-controls="zones" aria-expanded="false" autocomplete="off">
    <input type="hidden" name="zone">
</label>
<ul role="listbox" id="zones" aria-label="Time zone" popover data-empty="No matches">
    <li role="presentation">Europe</li>
    <li role="option" id="tz-berlin" data-value="Europe/Berlin" data-find="cet">Berlin</li>
    …
</ul>
```

- **Free text**: typing filters options and highlights matches. Without a trailing `<input type="hidden">`, custom text is allowed and submitted directly.
- **Dropdown (`inputmode="none"`)**: click/keyboard-only selection with type-ahead jumping and native `required` validation.
- **From a `<select>` (`<select data-dropdown>`)**: builds a dropdown from `<option>` and `<optgroup>` elements while keeping the hidden `<select>` as the value carrier. Mirrors `class`, `disabled`, `placeholder`, `data-clear`, `form`, and `aria-*` attributes (call `mtt.refresh()` after changing them). `multiple` and `size` selects stay native.
- **Single choice**: a trailing `<input type="hidden">` restricts selection to listed options (submits `data-value`; displays `data-label` or text). An option with `data-value=""` acts as the empty/reset option.
- **Best match**: while searching in a single choice or multi-select, `Enter` takes the option with a whole word equal to the typed text (such as a code), else one with a word that starts with it, else the first that holds it. The options keep their order, and `data-label` and `data-find` count too.
- **Multi-select**: add `aria-multiselectable="true"` on the listbox and put `<input type="checkbox">` inside each option. Checkboxes submit values while the field displays a comma-separated summary.
- **Rich options & leading markers**: options can hold `.swatch`, `i.icon`, `svg`, `img`, or trailing `<small>` hints. In single-choice comboboxes and dropdowns (except `type="search"`), a leading marker on the chosen option is mirrored inside the field.
- **Helpers**: `data-find` adds search keywords, `data-empty` sets the empty message, `data-clear` (or `data-clear="Clear …"`) adds an inline clear button, `role="presentation"` creates sticky group headings, and `aria-disabled="true"` disables an option.
- **Events**: `change` fires only when the value actually changes. Select programmatically with `option.click()`.

### Listbox and rows

A focusable `[role="listbox"]` outside a combobox (`<ul>` of `<li role="option">` or `<table>` of `<tr role="option">`) uses the same option styling; your script handles keyboard navigation and selection.

- **Cursor**: put `.focus` on the `aria-activedescendant` option; its ring shows only while the listbox has focus (otherwise the listbox itself shows focus).
- **Rows with controls**: any plain `tbody tr` highlights when a control inside it receives keyboard focus.

### Swatch picker

Use `.swatches` with native `<input type="radio">` inputs — either **inline** (no JS) or in a **popover** paired with `button.picker` (not in [minimal builds](#minimal-builds)):

```html
<!-- Inline -->
<div class="swatches" role="radiogroup" aria-label="Student color">
    <input type="radio" name="color" value="" aria-label="None">
    <input type="radio" class="category-1" name="color" value="1">
    <input type="radio" class="category-3" name="color" value="3" checked>
</div>

<!-- Popover dropdown -->
<label>
    Student color
    <button type="button" class="picker" popovertarget="student-colors" data-clear>None</button>
</label>
<div class="swatches" id="student-colors" role="radiogroup" aria-label="Student color" popover>
    <input type="radio" class="category-1" name="color" value="1">
    <input type="radio" class="category-3" name="color" value="3" checked>
</div>
```

- **Pure CSS color & name**: `.category-1`–`.category-16` (or custom `--color` / `--name`) render palette-aware colors and names via `content: var(--name)` with no JS style lookups, so palette switches update live. Omit `--color` (`value=""`) for a "None" swatch; omit `--name` for swatch-only or `data-label`/`aria-label` text.
- **Clear button**: add `data-clear` (or `data-clear="Clear color"`) on `button.picker` inside `<label>` for an inline `×` clear button without adding a "None" swatch to the grid.
- **Native form behavior**: `checked`, `required`, `disabled`, form submission, `form.reset()`, and radio arrow keys all work natively.
- **Standalone trigger**: outside `<label>`, `button.picker` collapses to a compact square/circle swatch button (supports `.small`).
- **Grid sizing**: popover `.swatches` wraps at `--swatch-columns` (`8` by default) and fits within field width when bound to a `<label>`. Use `.small` or override `--swatch-size` (`24px`) and `--swatch-gap`. `data-placeholder` sets the empty trigger label (defaults to the button's initial text).

### Dialogs

Use `<button commandfor="edit" command="show-modal">` and `command="close"` with `<dialog id="edit">` (the script polyfills `commandfor`). Wrap content in `<form method="dialog">` with a `<footer>` for actions — tall dialogs scroll their body while keeping `<footer>` pinned.

Add `data-open` to open a dialog modally on load or after dynamic insertion (e.g. server-rendered errors or htmx swaps). On close, focus returns to the previously focused element, else the last clicked control (for Safari), else an external `commandfor` trigger.

### Tabs

```html
<div role="tablist" aria-label="Queue">
    <button type="button" role="tab" id="t-all" aria-controls="p-all" aria-selected="true">All</button>
    <button type="button" role="tab" id="t-hold" aria-controls="p-hold" aria-selected="false">Hold</button>
</div>
<div id="p-all" role="tabpanel" aria-labelledby="t-all">…</div>
<div id="p-hold" role="tabpanel" aria-labelledby="t-hold" hidden>…</div>
```

Clicking or pressing Arrow keys, `Home`, or `End` switches tabs (skipping disabled tabs) and toggles linked panels. Overflowing tab rows scroll horizontally and keep the active tab in view. Add `.small` for compact height (`nav.tabs.small` does the same for link tabs).

## Responsive behavior

- **Single breakpoint (`600px`)**: below it, `dl` stacks, `.app`'s sidebar moves above content (or into a drawer), submenus render inline, and spacing tightens.
- **RTL (`dir="rtl"`)**: layout, icons, chevrons, drawers, switches, ranges, and keyboard arrows mirror automatically via logical properties and `:dir(rtl)`.
- **Overflow**: wrap wide tables in `.scroll` (enforces `--table-min-width`, `450px` by default), or give lists of records [`table.fold`](#markers-icons-and-typography). Headers wrap, tab bars scroll, and headings break long words.
- **Touch (`pointer: coarse`)**: controls grow taller — size custom controls with `--element-height` and `--element-height-small` so they match.
- **Focus & glow overhang**: focus marks and glows extend `--overhang` past an element's box; give custom clipping/scrolling containers at least `--overhang` padding. Customize focus rings via `--focus-width`, `--focus-color`, `--focus-gap`, `--focus-line`, and `--focus-bracket`.

## Script

- **Delegation & `mtt.refresh(root?)`**: clicks, keyboard events, menu/drawer auto-close, and `form.reset()` sync use document-level delegation. Elements that need initialization — charts, calendars, date/time fields, sparks, fallback meters and share bars, range fills, folding tables, `data-open` dialogs, new tablists, scripted combobox changes, and `select[data-dropdown]` — initialize on load; call `mtt.refresh()` (or `mtt.refresh(element)`) after inserting or updating them dynamically.
- **Popover anchor guards & `mtt.anchors(selector, closed?, { blur }?)`**: open combobox lists, date/time pickers, menus, swatch pickers, drawers, and hints close automatically if their trigger (`popovertarget`, `commandfor`, `interestfor`, or `showPopover({ source })`) is removed, hidden, disabled, made `inert`, or scrolled out of view. Lists, menus, and pickers also close on window blur / tab switch. Call `mtt.anchors(...)` to guard custom popovers the same way (`{ blur: true }` adds window-blur closing).
- **Custom value tips**: `mtt.tips(selector, options)` (full build only; see [Data visualizations](#data-visualizations)).
- **TypeScript**: importing the script declares global `mtt`. If loading via `<script>`, add `"types": ["@macawkit/theme"]` (or `"@macawkit/theme/minimal.js"`) to `tsconfig.json` `compilerOptions`.

## Licenses

Code is MIT. Bundled fonts (Space Grotesk, Nunito, JetBrains Mono) are licensed under the SIL Open Font License; license files sit alongside the fonts.

## Develop

- **Sources (`src/`)**: shared styles in `src/style/`, scripts in `src/script/`, geometries in `src/geometry/`, palettes in `src/palette/`, demo in `src/demo/`. `src/minimal.css` and `src/script/base.ts` define the minimal builds; `src/index.css` and `src/script/index.ts` add the extras.
- **Build (`dist/`)**: emits full and minimal bundles, standalone geometries/palettes/icons, the full demo (`dist/index.html`), the minimal demo (`dist/minimal.html`), and per-section pages (`dist/demo/<section>.html`, accepting `?geometry=…&palette=…`). Demo sources support `<!-- full -->…<!-- /full -->` and `<!-- minimal -->…<!-- /minimal -->` fences; source comments are stripped and the Icons section is generated automatically from `src/style/icon.css` (the icons the kit draws itself) and, in the full demo, `src/icon.css` (the library).
- **Selectors**: a browser tries a rule only on the elements that have a tag, class or attribute of its last compound, and on every element when a list hides them (`:is(a, b)`, `:where(a, b)`, a nested `&` under a selector list). The builds write such a selector once per key, with `:where(key)` before the compound, and flatten the nesting; the sources stay as written. A selector that styles any element (`> *`, `:first-child`) is still tried everywhere, so give it a tag or a class where the markup allows. After a sibling combinator such a selector costs more: Chromium then watches every list under the rule's ancestors and restyles all the later siblings on an insert. Where the element cannot be named, test its parent first: `summary + :is(details > *)`, not `details > summary + *`.

```sh
npm run build          # build dist/ (build:release minifies)
npm run watch          # rebuild on change
npm test               # tsc and unit tests
npm run test:browser   # build, then test in Chromium and Firefox on PATH (or CHROMIUM, FIREFOX)
```
