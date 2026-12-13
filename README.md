# Theme

A small CSS kit for interface chrome: panels, controls, status markers, and page layout. Write semantic HTML and the kit styles it.

See every component in the [live demo](https://macawkit.github.io/theme/) ([`src/demo/`](src/demo)). The kit is still early; details may change between minor versions.

## Install

```sh
npm install @macawkit/theme
# or
bun add @macawkit/theme
```

## Use

Load `index.css`, one **geometry**, one **palette**, `icon.css`, and the script:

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
- **Palette** — colors: `emerald`, `hyacinth`, `mulberry` and `tempest` (dark), `lagoon` and `sunset` (medium: a turquoise and a warm orange ground), `cream` and `glacier` (light). Any geometry pairs with any palette.
- **`icon.css`** — required even if you don't use `<i class="icon i-…"></i>`; it also supplies checkbox ticks, option checkmarks, date/time/file pickers, search icons, and the clear button of search fields, comboboxes and pickers. Icons use `data:` URIs, so a strict CSP needs `img-src data:`.
- **The script** (`dist/index.js`) — powers tabs, comboboxes, swatch pickers, calendars, date and time fields, charts, sparklines, value tips on charts, range fills, fallback meters and share bars, `data-open` dialogs, menu and drawer auto-close, and a `commandfor` polyfill. See [Script](#script).

### Minimal builds

`minimal.css` and `minimal.js` are the same builds with some components left out. Load them in place of `index.css` and the script (`import '@macawkit/theme/minimal.js'`); the geometries, the palettes and `icon.css` are the same for both. The demo shows what the minimal builds hold on a [page of its own](https://macawkit.github.io/theme/minimal.html).

| Left out of `minimal` | Without it |
|---|---|
| [Charts](#charts) | the `<table>` shows as it is |
| [Comboboxes](#combobox) | `select[data-dropdown]` stays a native select |
| [Calendars](#calendar) | the dated items show as they are written |
| [Date and time fields](#calendar) | `input[type=date][data-dropdown]` and `input[type=time][data-dropdown]` stay native inputs |
| The [swatch picker](#swatch-picker)'s `button.picker` | inline `.swatches` work |
| [Value tips](#data-visualizations) and `mtt.tips` | the marks show without them |
| A spark's [series](#data-visualizations) | a spark draws only bars, from its own `data-values` |
| A meter's [tone stops and zones](#data-visualizations) | a meter keeps its own tone |
| [Submenus](#toolbars-menus-and-top-navigation) | a dropdown is one level deep |

The builds come in pairs: `minimal.css` with `minimal.js`, `index.css` with `index.js`. Mixing them, or a left-out component on a minimal page, is not supported: nothing stops it, but it renders broken.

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

- `aside` is the sidebar (width controlled by `--nav-width`). A `nav` inside it renders a vertical link list; `aria-current` marks the active link, a trailing `<small>` inside a link aligns to the end as a count, and wrapping the label in `<span>` truncates long labels with `…` instead of wrapping. Any trailing non-`nav` child inside `aside` also pins to the bottom of the sidebar.
- Add `.numbered` to a sidebar `<nav>`, a panel container (such as `<main class="page numbered">` or `.tiles.numbered`), or `.app.numbered` for both: Shell automatically numbers links and panel heads (`01`, `02`, …) via CSS counters while Candy stays unnumbered.
- The sibling after `aside` is the main content area.
- A `<header>` before `aside` spans across both the sidebar and the main area as a top bar. Add `.mobile` to hide it on desktop (`>= 600px`) when you only want a slim mobile drawer bar—or keep a permanent `<header>` and put `.mobile` on just the `<button popovertarget="nav">` trigger inside it.
- A `<footer>` direct child of `.app` sits at the bottom of the sidebar column on desktop and moves below the main content at the bottom of the page on mobile.
- Adding native `popover` to `aside` (paired with a `<button popovertarget="…">` trigger and optional `popovertargetaction="hide"` close button) turns it into a pure-CSS slide-out drawer below `600px` with native backdrop, click-outside light-dismiss, `Escape`, and focus restoration (the script only adds auto-close on in-page nav link clicks, desktop resize, and its trigger going). Without `popover` on `aside`, it renders inline as a compact horizontal strip above the content on mobile.

### `.page`: independent pane scrolling

Adding `class="page"` to the main area locks `.app` to the viewport height so the sidebar and page scroll independently (from `600px` up; below that the whole window scrolls). The geometry's top backdrop (Shell's lit grid, Candy's sky) renders on `.page` and scrolls with its content. Without `.page`, the whole window scrolls and the backdrop renders on `body` (or on the main pane under an `.app > header` in Candy).

### `.center`: single-panel page

`<main class="center"><section class="panel">…</section></main>` centers a single dialog-width panel in the viewport—useful for sign-in, confirmation, or error pages.

### Layout utilities

| Class | Purpose |
|---|---|
| `.stack` | Vertical flex column, gap `--margin` |
| `.row` | Wrapping flex row, gap `--margin-tight` (`.row.between` pushes ends apart) |
| `.tiles` | Responsive equal-width grid, at least `--tile-width` per column and at most `--tiles-max` columns; `.wide` spans a full row |
| `.double` | In `.tiles`, a tile that takes two columns where two fit and one otherwise. The tiles then need a width set from outside (a block, a grid cell, a flex item with a basis), not from their content. Not available in `.tiles.packed` |
| `.tiles.even` | Stretches the tiles of each row to the tallest one, for cards of nearly equal height |
| `.tiles.packed` | Same columns, filled top to bottom so tiles of uneven height leave no holes; order runs down each column, and a column left unused stays empty (cap with `--tiles-max`) |
| `.cols` | Non-wrapping equal-column grid for aligned figures; set `--rows` to stack into multiple rows |
| `.tight` | Uses `--margin-tight` gap on `.stack`, `.tiles`, a `fieldset`, or an open `details` (`.row` has it already) |
| `.scroll` | Horizontal scroll container for wide content, especially tables |
| `.unseen` | Text a screen reader reads and the page doesn't show: a field's label under a shared heading, the name behind an icon, "(opens in a new tab)". A focusable one shows while it has the focus, for a skip link: `<a class="unseen" href="#content">Skip to content</a>` |

Sizing tokens (`--tile-width`, `--tiles-max`, `--key-width`, `--rows`, `--card-row-width`, `--cell-padding`) are plain custom properties: the `style="…"` in the examples is one way to set them, and a rule in your own stylesheet is another, at any scope (`:root`, a class, one element). On a page whose Content Security Policy forbids inline styles, use the stylesheet: `.settings { --tile-width: 320px; }`.

Gap-spaced containers (`.stack`, `.row`, `.tiles`, `.card`, `.alert`, `.empty`, `footer`, and `.app` panes) strip vertical margins from direct children; padded containers (`.panel`, `.well`, `dt`, `dd`) strip outer margins from first/last children. All resets use `:where()`, so custom margins always win.

## Components

### Surfaces

- **`.panel`** — primary surface. A `<header>` inside holds a title and actions, wrapping when tight. Headers reserve `--element-height-small` so title-only and `.small`-button heads align across side-by-side panels.
- **Sticky page head (`header.sticky`)** — pins a page `<header>` to the top of `.page` (or the viewport) and reveals a solid theme-native band once scrolled (full-bleed console band on Shell, floating rounded bar on Candy), automatically matching each geometry's `--page-inset-top` / `--page-inset-start` offsets with no JS. Below `600px` inside an `.app` with a sticky `<header>` and popover drawer, it flows normally so two sticky bars never stack. If you cap the content width of the page, set `--page-width` to that cap on the page so the bar stays aligned with the content.
- **Folded surface (`<details>`)** — native `<details>` with `<summary>` styled like a header, a rotating chevron, and smooth pure-CSS open/close animation; composes with `.panel`, `.card`, `.well`, or bare `<details>` with no JS.
- **Back link + heading (`.title`)** — wrap a back button and heading inside `.title` so the heading wraps beside the button while trailing header actions drop below:

  ```html
  <header>
      <div class="title">
          <a class="button ghost" href="/students" aria-label="Back to Students"><i class="icon i-chevron-left"></i></a>
          <h1>Ida Lind</h1>
      </div>
      <button class="alt">Edit</button>
  </header>
  ```

- **`.card`** — nested surface inside a panel. `a.card` is interactive. Its modifiers are independent and combine freely: `.row` sets the layout, `.tinted` the color, `.compact` the density.
- **`.card.row`** — a card laid out as a row, for lists of records. The first child takes the room and wraps, breaking a word too long for it (a name with no spaces); the last child (a value, a badge, a `menu` of buttons) sits at the end of the first line. Where the card is too narrow for both, the last child drops under the first, still at the end; that happens once the first child would get narrower than `--card-row-width` (default `--column-width`). The token is the first child's flex basis and takes any value of one: with `max-content` the last child drops only when the two don't fit on one line. An end of several things (a value and a `menu`) is a `.row` as the last child, and stays at the end as it wraps: `<div class="row"><b>99.50 EUR</b><menu class="small">…</menu></div>`. A `ul` or `ol` of `li.card`, or one with a layout class (`.stack`, `.row`, `.cols`, `.tiles`), drops its bullets and padding; with the class, the card can be a link inside the `li` (`<li><a class="card row" href="…">`):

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
- **`.card.tinted`** — a card in a color: a washed ground, a lit outline and a mark along its leading edge. The color is `--color`, from a tone class, a `.category-N` class or set directly: `<li class="card row tinted warning">`, `<a class="card tinted category-3" href="…">`. Without `.tinted`, a tone class on a card colors only what is inside it. Add `.quiet` to a tinted card to mute a completed or past item.
- **`.card.compact`** — a dense card, for tight spots. Tinted, it is the chip of a calendar event: `<a class="card compact tinted category-3" href="…">`. This is new after 0.6.0, where `.compact` alone was tinted: add `.tinted` to keep the look.
- **`.alert`** — a banner with the look of a tinted card, in a tone: `<div class="alert warning" role="status"><i class="icon i-warn"></i><div class="stack">…</div><button class="ghost small">…</button></div>`. It lays out an icon, the text and an action, and needs no `.tinted`. It takes the tones only; for a category color use a tinted card.
- **`.well`** — recessed container inside a panel.
- **`.empty`** — empty-state layout: `<div class="well empty">` with an icon, `<strong>` headline, `<small>` note, and optional action button.
- **`dialog`** — styled like a panel, with `<footer>` actions aligned to the end.

### Buttons

- `button`, `<input type="submit|reset|button">`, or `.button` on `<a>` or `<label>`.
- Variants: `.alt` (secondary), `.ghost` (transparent until hovered), `.danger` (destructive), `.small` (compact height).
- **Tones**: any tone class paints a button in that tone, `.danger` for a destructive action or `.success` for a confirming one. A toned `.alt` keeps its plain outlined face and fills with the tone when pressed, so a row of toggles can show each state in its own colour: `<button class="alt success" aria-pressed="true">Done</button>`. A toned `.ghost` marks its hover and pressed states in the tone. A button takes a tone only from its own class, not from a toned ancestor, except `.ghost`.
- **Busy**: `aria-busy="true"` on a `<button>` or `.button` swaps its label for three pulsing marks (a still ellipsis under reduced motion), keeping its width, and ignores pointer clicks while it stays focusable; keyboard Enter/Space still fire, so guard re-submits in script.
- **Toggles**: use `aria-pressed` on a `<button>`, or wrap a checkbox/radio in `<label class="button">` so it stays natively focusable and submits with forms.
- **Icon buttons**: icons receive equal horizontal and vertical inset, making icon-only buttons square: `<button class="alt" title="Retry"><i class="icon i-refresh"></i></button>`. Always provide `title` or `aria-label`. An `<svg>` or `<img>` directly inside a button, tab or page link is sized like an icon (`--icon-size`, `1.2em` by default).

### Toolbars, menus, and top navigation

A `<menu>` is a toolbar. A `<menu popover>` is a dropdown that opens from whichever `<button type="button" popovertarget>` invokes it. A `<menu>` nested in a dropdown item is a submenu that cascades out to the side. Inside a `<nav>`, a `<menu>` is a site bar whose items drop down menus. None of it needs a script.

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

- **Toolbar items** are buttons, `a.button`, or `label.button` around a checkbox or radio, in any variant. `menu.small` shrinks them all.
- **Dropdown and top-bar items** are bare `<a>`, `<button>`, or `<label>` around a checkbox or radio. They look like sidebar links: a flat fill on hover, the accent on `aria-current`, and tones such as `.danger` tint them. Inside a `nav` or a dropdown, a `<button>` is an item without button chrome, so keep `.button` calls to action outside them.
- **Headings and dividers:** `<li role="presentation">` is a sticky category heading. `<li role="separator">` is a divider, vertical in a toolbar and horizontal in a dropdown. A trailing `<small>` hint aligns to the end.
- **Dropdowns** anchor to their trigger and flip at the viewport edge. Light-dismiss, `Escape`, and focus return are native. Popover triggers don't hop or squeeze when pressed, so the open menu stays put.
- **Submenus** (not in the [minimal builds](#minimal-builds)) open on hover or keyboard focus, as many levels deep as you need. A chevron marks the item. They open a beat late and close a beat late, so the pointer can cut across sibling items on its way in. Each level flips against the viewport edge on its own. Below `600px`, or without `anchor-scope`, they show inline, indented.
- **Closing:** with the script, a link or action closes its dropdown, while toggles, submenu triggers, and disabled items keep it open. Without the script, add `commandfor="…" command="hide-popover"` to an item.
- **Accessibility:** give icon-only items `title` or `aria-label`. Don't add `role="menu"`: it promises arrow-key navigation, while `<menu>` is announced as a plain list that Tab moves through.

### Navigation

- **`nav.tabs`** — horizontal link tabs (`aria-current="page"` on the active link). For in-page panel switching, see [Tabs](#tabs).
- **`nav.crumbs`** — breadcrumb trail, current page last.
- **`nav.pages`** — pagination links, either directly inside `<nav>` or inside a `<ul>`/`<ol>`. Mark the current page with `aria-current="page"`, previous/next links with `rel="prev"` / `rel="next"`, and any non-link item (such as `…`) as a gap:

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

  `rel="prev"` and `rel="next"` render as `.alt` buttons (square when icon-only). On the first/last page, omit the inactive link or render it without `href` using `role="link" aria-disabled="true"`. Add `.small` to match small button height, e.g. `<footer class="row between"><small>61–80 of 128</small><nav class="pages small">…</nav></footer>`.

### Markers, icons, and typography

- **Icons**: `<i class="icon i-mail"></i>` (see the demo for the full built-in set). An icon takes the color and size of the text around it and sits centred on its line; a button, a `.box` or a row that starts with an icon is aligned by the baseline of that text.
  - **Your own icon** is a class that sets `--svg` to the `url()` of an SVG: `.i-tooth { --svg: url("data:image/svg+xml,…"); }`, then `<i class="icon i-tooth"></i>`. Use a `data:` URI, as the kit does, or an absolute URL. The SVG is a mask: its shape counts and its color doesn't, so the icon takes the text color as the built-in ones do. To match them, draw on `viewBox='0 0 24 24'` with `fill='none'`, `stroke='black'`, `stroke-width='2'` and round caps and joins; without a stroke nothing shows. In a `data:` URI write `<`, `>` and `#` as `%3C`, `%3E` and `%23`.
- **`.badge` / `.tag`**: compact inline labels (`.badge` adds a leading status dot). The label stays on one line; where there's no room for it, it truncates with `…` after the dot or icon. Add `title` if the full label matters. Write the label right after the opening tag, or right after the icon, which always comes first; whitespace there widens the gap: `<span class="badge">Active</span>`, `<span class="tag"><i class="icon i-lock"></i>Locked</span>`.
- **`.box`**: square frame for a single icon or value (`<div class="box"><i class="icon i-user"></i></div>`). It looks like a resting `.alt` button and is as tall as one, so it lines up with buttons and fields in a row; `.small` makes it as tall as a small button, and `.active` lights it like a pressed one. This is new after 0.6.0, where `.box` had the small size only: add `.small` to keep it.
- **`.swatch`**: color indicator using `--color` (`<span class="swatch" aria-hidden="true" style="--color: var(--color-category-7)"></span>`). Modifiers: `.small`, `.quiet`.
- **`.hero`**, **`.label`**, **`.note`**: large KPI figure, accented small-caps label, and muted small-caps label.
- **`.num`**: end-aligned tabular numbers for table cells, kept on one line. On inline text it only keeps a date or an ID whole: `<time class="num">2026-12-05</time>`.
- **`a.quiet`**: a link that reads as the text around it (a brand name, a row title): no underline, inherited color, brighter on hover.
- **`small` / `.small`**: caption text one step down; unbroken strings (addresses, hashes) wrap. `.small` also suits a block such as `<ul class="small">`. A `<small>` sub-line inside a heading or `summary` keeps normal weight.
- **Sortable column heads**: a link directly in a `thead th` reads as the header (`<th><a href="?sort=size">Size</a></th>`). `aria-sort` on the `th` adds the mark: `ascending` / `descending` light the column and show an arrow, `none` shows a neutral pair. Set `none` on the other sortable columns so widths don't shift when the sorted column changes.
- **`table.grid`**: a table that is a grid of cells, not a list of rows (a rollout matrix, a seat map, a timetable; a month is a [Calendar](#calendar)). Every cell is ruled, no row lights up under the pointer, and `aria-current` on a `td` or `th` marks the current cell or column head with a dimmed ground, lit along its bottom edge in Shell and a rounded tile in Candy: `<th aria-current="true">Canary</th>`, `<td aria-current="true">…</td>`. Links and cards inside cells keep their own hover and focus.
- **Row groups**: rows in several `<tbody>` are groups, with a stronger rule between them, in any table: a `<tbody>` for each hour in a timetable of half hours.
- **`--cell-padding`** sets the padding of a table's `td` cells, on the table, a row or one cell; the heads keep theirs. For cells that cards fill: `<table class="grid" style="--cell-padding: var(--margin-minimal)">`. With `0` a focus mark has no room at the table's edges.
- **`dl`**: key/value grid that stacks keys above values below `600px` and wraps unbroken strings (hashes, addresses). `--key-width` (`120px`) sets the key column and takes any grid track size: `dl { --key-width: fit-content(40%); }` sizes it to the longest key, up to 40% of the list.

### Data visualizations

- **Meter**: `<div role="meter" aria-label="Storage" aria-valuenow="37" aria-valuemin="0" aria-valuemax="100"></div>` (`aria-valuemin` / `aria-valuemax` default to `0` and `100`). Browsers with typed CSS `attr()` update purely in CSS; others fall back to the script (call `mtt.refresh()` after script updates).
  - A value above the minimum always shows at least a sliver, so a small value is not mistaken for none.
  - **Tone stops** (not in the [minimal builds](#minimal-builds), nor are zones): `data-<tone>="N"` gives the meter that tone from `N` up, for any tone name: `data-warning="75" data-danger="90"`. The highest stop reached wins; below the first stop the meter keeps its own tone, and `data-plain="N"` returns to it. A meter that empties toward danger starts from a stop at its minimum: `data-danger="0" data-warning="10" data-plain="25"`.
  - **Zones**: `data-low`, `data-high`, and `data-optimum` work as `low`, `high`, and `optimum` do on `<meter>`. The meter keeps its own tone in the zone that holds the optimum, is `warning` in the adjacent zone and `danger` two zones away: `data-low="75" data-high="90" data-optimum="0"`. Without `data-optimum` the optimum is the midpoint. A reached tone stop outranks zones.
  - Stops and zones use the units of `aria-valuenow`, within ±1 000 000 and about six significant digits.
- **Sparkline**: `<div class="spark" aria-label="Delivered, rising" data-values="40,45,44,55"></div>` renders proportional bars scaled to the highest value. It sizes to `width: fit-content`; set a `width` to stretch it. Without `aria-label` or `aria-labelledby`, it is marked `aria-hidden="true"` so adjacent text carries the meaning.
  - **Series**: not in the [minimal builds](#minimal-builds). With an `<i data-values>` per series in place of its own `data-values`, a spark draws them as lines: `<div class="spark" aria-label="Opened and clicked, both rising"><i class="info" data-label="Opened" data-values="45,50,43,59"></i><i class="priority" data-label="Clicked" data-values="20,18,25,22"></i></div>`. A tone or `.category-N` class or a `--color` on the `<i>` colors its line, which otherwise takes the spark's tone, and `data-label` names it in the value tip. One `<i>` makes a single line.
  - The lines share one scale, from zero to the highest value of them all, and a point marks where each ends; a series with fewer values ends earlier, and an empty entry (`,,40,60`) is a gap. The spark is as wide as bars of as many values, and a `width` on it stretches the lines to it.
- **Share bar**: `<div class="share"><i class="success" data-value="23"></i><i class="warning" data-value="37"></i></div>` splits a bar into proportional segments. Like meters, `data-value` is read in CSS where typed `attr()` is supported and by the script elsewhere; `style="--value: 23"` works too.
- **Value tip**: not in the [minimal builds](#minimal-builds). With the script, pointing at a spark bar, a share segment or a meter shows its value in a hint over it, and marks the mark `data-mtt-shown` and what holds it, up to its chart, `data-mtt-showing`. `data-label` names the value (a spark takes `data-labels="Jan,Feb,…"`); the value is the bar's entry in `data-values`, the segment's `data-value`, or the meter's `aria-valuetext`, else `now / max`. A spark of series shows what all of them have at the value pointed at, each after its `data-label`: `Opened 59 · Clicked 22`.
  - A mouse or pen shows the nearest mark, a tap toggles it, and keyboard focus shows a focused mark. `Escape`, a press, a scroll or the mark going (see Script) closes it.
  - `data-no-tip` on a chart or any ancestor turns it off.
  - **Custom charts**: `mtt.tips(selector, { marks, label, value })`. Without `marks` the matched element is the mark; `marks(chart)` returns the chart's marks. `label` and `value` default to `data-label` and `data-value`. A later registration wins. For a `<table>`: `mtt.tips('table.report tbody tr', { label: row => row.cells[0].textContent, value: row => row.cells[1].textContent })`.
  - Needs CSS anchor positioning and `showPopover({ source })`; elsewhere there is no tip.
- **Hints**: any `[popover=hint]` gets the tip's look and sits over its invoker: `<button interestfor="tip-1">…</button><div popover="hint" id="tip-1"><span>Apr</span>59</div>`. A leading `<span>` is the muted caption.

### Charts

Not in the [minimal builds](#minimal-builds). A `.chart` holds a plain `<table>`: each body row is a step along the x axis, named by its first cell, and each further column is a series, named by its `<th>`.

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

- **Kinds**, by the column's `<th>`: no class is a bar, `.line` a line, `.area` a filled line. Bars stand on the bars before them and areas on the areas before them, so several columns make a stacked chart; lines never stack. All share one y scale, from zero up to a round number.
- **Color**: a tone or `.category-N` class on the `<th>`.
- **Values**: a cell's text, or its `data-value` when the text is formatted. Anything else, or a negative, counts as zero.
- **Drawn**, the table is left to screen readers, and the chart gets ticks, x labels (as many as fit), a legend when it has several series, and a value tip on each mark. Without the script the table shows as it is.
- **Size**: the plot is `3 × --element-height` tall and as wide as the `.chart`; a `height` on the `.chart` stretches it.
- After changing the table, call `mtt.refresh()`.

### Calendar

Not in the [minimal builds](#minimal-builds). A `.calendar` holds dated items, and the script draws the month around them. The same month is the picker of a date field, and a time field opens the same popover on wheels of hours and minutes.

```html
<div class="calendar" data-month="2026-12" data-day-href="/day?date={date}">
    <a class="card compact tinted category-5" href="…"><time datetime="2026-12-09">9 Dec</time><b>Release</b></a>
    <a class="card compact tinted category-1" href="…"><time datetime="2026-12-09T14:00">14:00</time><b>Retro</b></a>
</div>

<label>Due <input type="date" data-dropdown name="due" min="2026-12-03" data-clear></label>
<label>At <input type="time" data-dropdown name="at" min="09:00" max="17:30" step="900"></label>
```

- **Month view**: `data-month="YYYY-MM"` names the month; without it, it is this month. Each item goes on the day of its first `<time datetime>`. A date-only `<time>` is hidden there, since the cell names the day; one with a time of day stays. Items outside the weeks shown are hidden. The seven columns are equal whatever the days hold, and today is marked.
  - `data-day-href="/day?date={date}"` makes each day's number a link, `{date}` standing for the day as `YYYY-MM-DD`; it is named by the number it shows and described by the date in full, as is the button to the rest of a full day. Without it the days are plain.
  - The weeks are as tall as each other, and a day holds three items; this is new after 0.6.0, where each week grew with its days. `data-items="5"` sets another number, and `data-items="all"` brings the growing weeks back. A day with more shows one item fewer and a button, "+4", that opens the rest in a popover headed by the date. `data-more="See {n} more"` words the button, `{n}` standing for the count.
  - A `.calendar` narrower than 600px becomes an agenda: the days that hold items, stacked as a list, each in full. When the month shown holds today, today stays in it though it holds nothing, so the list shows where today is. `data-empty="Nothing planned"` on the `.calendar` puts that line beside a free today, in muted text, and under the month where the list has no day at all.
  - Links to other months are yours; a `<header>` written first in the `.calendar` stays above the month. After changing `data-month`, another of these attributes or the items, call `mtt.refresh()`.
  - Without the script the items show as written; `class="calendar stack tight"` spaces them.
- **Date field**: `data-dropdown` on an `<input type="date">` puts a text field before it, with the calendar to pick from. The date input stays, hidden, as the value carrier: `name`, `value`, `min`, `max`, `required`, `disabled`, `readonly` and `form.reset()` work as on any date input, and it fires `input` and `change` when the date changes.
  - The field writes the date in digits, in the locale's order, and reads what is typed the same way, with any separators: `25/12/2026`, `25.12.26`, `25122026`, and `2026-12-25` in every locale. Text that names no date gives way to the last value when the field is left.
  - `data-clear` adds the clear button, and a `placeholder` replaces the one made from the locale (`day/month/year`).
  - The field takes the input's class and its `aria-label`, `aria-labelledby`, `aria-describedby`, `aria-invalid` and `aria-errormessage`, so write them on the date input. After changing any of these, call `mtt.refresh()`.
- **Time field**: `data-dropdown` on an `<input type="time">` does the same for a time: a text field before it, and a picker of wheels, one for each part of the time, in the order the locale writes them: hours, minutes, seconds where `step` asks for them, AM and PM on a 12-hour clock. The time input stays, hidden, as the value carrier, and `min`, `max` and `step` work as on any time input, a `min` later than `max` running over midnight.
  - The field writes the time on the locale's clock, of 12 hours or 24, and reads what is typed on either: `14:30`, `1430`, `9`, `9:30 pm`, `9p`. Without AM or PM the hour is read on the 24-hour clock. Seconds are written when the value has them or `step` asks for them.
  - A wheel is turned by scrolling it, and the value it comes to rest on is the time's at once; a click on a value turns the wheel to it. The picker stays open, and closes as the field is left. A wheel lists only what `min`, `max` and `step` allow at some time of the day: the quarters with `step="900"`, one minute with `step="3600"`. An hour that doesn't take the minutes shown moves them to the nearest it takes. What they rule out can still be typed, and is then reported as invalid, as natively.
- **Keys**: `↓` or `↑` opens the picker and takes the arrow keys into it; `Enter` picks, `Escape` closes, and typing or a click gives the arrows back to the text.
  - Among days the arrows move by day and week, `Home` and `End` to the ends of the week, `PageUp` and `PageDown` by month (by year with `Shift`).
  - Among the wheels `↑` and `↓` turn one, the time following at once, `Home` and `End` turn it to its ends, and `←` and `→` go to the wheel beside it. `Enter` closes the picker.
- **Locale**: `data-locale` on the element or any ancestor (`<html data-locale="en-GB">`) sets the conventions: the order of day, month and year, the first day of the week, the clock of 12 hours or 24, and the separators. It takes a BCP 47 tag with its extensions: `en-US-u-fw-mon` is the US order with weeks from Monday (read so in any browser, while a locale's own first day needs the browser's week data, else Monday), `en-US-u-hc-h23` the same on a 24-hour clock, and `new Intl.Locale('en-US', { hourCycle: 'h23' }).toString()` builds such a tag from a user's preferences. Without it the browser's own locale is used. Firefox takes that from the system's regional settings and Chromium from its interface language, so set `data-locale` from a user preference where the conventions matter. Month and weekday names, AM and PM follow `lang`.
- **Time zone**: `data-time-zone` on the element or any ancestor (`<html data-time-zone="Europe/Berlin">`) sets where today is, for the month's marked day, the month a calendar or an empty date field opens on, and the time an empty time field's wheels rest near. It takes an IANA name, which carries the zone's daylight saving. Today is read as the month is drawn, so a page left open past midnight marks the new day at its next `mtt.refresh()`. Without it, or with a name the browser doesn't know, the device's zone is used, so set it where a user's account keeps a zone of its own.

### Tones and category colors

`.info`, `.signature`, `.success`, `.priority`, `.warning`, and `.danger` apply a semantic tone to text and nested badges, tags, alerts, tinted cards, meters, sparks, and ghost buttons. On a button the class tones the button itself (see Buttons).

Each palette also defines 16 non-semantic category colors (`--color-category-1` through `--color-category-16`) for distinguishing items. Every palette color has a matching human-readable `-name` string token (e.g. `--color-category-3-name: "Hot pink"` in Hyacinth, `"Peony"` in Cream), usable via `content: var(--color-category-3-name)` in CSS or inside `.swatches` pickers without JS resolution.

`.category-1` through `.category-16` set `--color` and `--name` to those tokens, so `class="swatch category-3"`, `class="card compact tinted category-3"` and `<input type="radio" class="category-3">` in `.swatches` do the same as the inline `style` shown elsewhere. Under a Content-Security-Policy without `'unsafe-inline'` in `style-src`, inline `style` attributes are dropped: use these classes, and set any other token (`--color`, sizes) from a class of your own.

## Forms

Use plain `input`, `select`, and `textarea` elements inside `<label>`, with label text before the control and an optional `<small>` hint after it. A `<fieldset>` lays out its labels in a vertical grid with `<legend>` as the heading. Add `.tiles` to set fields side by side where there is room, each at least `--tile-width` wide, with `.double` on a label that should take two columns and `.wide` on one that should span the row: `<fieldset class="tiles" style="--tile-width: 190px">`. `:user-invalid` or `aria-invalid="true"` styles the field as invalid and turns its `<small>` hint to the danger tone. `<input type="checkbox" class="switch">` renders a toggle switch, and a checkbox with its `indeterminate` property set gets its own mixed-state mark. A checkbox or radio takes a two-line label when the text is wrapped in a `<span>`: `<label><input type="checkbox"><span><b>Title</b><small>Note</small></span></label>`. `aria-disabled="true"` dims any element like `:disabled`, for things that cannot be disabled natively, such as `a.button`. `<input type="color">`, `<input type="range">`, `<input type="date">`, and `<input type="file">` are styled natively (standalone `<input type="color">` collapses to a compact square/circle swatch). For a date or time field with the kit's own picker, see [Calendar](#calendar). `.small` on an `input` or `select` matches small button height, e.g. a search field in a panel `<header>`: `<label><input type="search" class="small" aria-label="Filter"></label>`.

A `<textarea>` without `rows` grows with its text from `--textarea-min` (`64px`) to `--textarea-max` (`16lh`), then scrolls; set either token on the field or an ancestor, e.g. `--textarea-min: 6lh`. Both heights include the field's padding. With `rows` it keeps that fixed size. Growing relies on `field-sizing: content`; browsers without it show the minimum height, and `resize: vertical` works everywhere.

`.field` gives any container (a rich-text or code editor) the field look, taking focus from `:focus-within`; `aria-invalid` and `aria-disabled` work as on inputs.

### Combobox

Not in the [minimal builds](#minimal-builds). Pair an `<input role="combobox">` with a `[role="listbox"][popover]` linked by `aria-controls`. Give every `[role="option"]` an `id` so assistive tech can follow the active option. The list opens below its field, at least as wide as it, and closes when the field goes (see Script).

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

- **Free text**: typing filters options and highlights matches. Without a trailing `<input type="hidden">`, the input submits its own text (custom values allowed).
- **Dropdown**: add `inputmode="none"` to make it click/keyboard-only while keeping native `required` validation. Typing letters jumps to the next option whose label starts with them, as in a native `<select>`.
- **From a `<select>`**: add `data-dropdown` to a `<select>` to get a dropdown built from its options and groups; the select stays, hidden, as the value carrier, and the dropdown takes its class and its `aria-label`, `aria-labelledby`, `aria-describedby`, `aria-invalid` and `aria-errormessage`; after changing any of these, call `mtt.refresh()`. `multiple` and `size` selects stay native.
- **Single choice**: a trailing `<input type="hidden">` restricts selection to listed options; the hidden input submits `data-value` while the visible field displays `data-label` (or text content). An option with `data-value=""` acts as the empty/reset option (e.g. "All students").
- **Multi-select**: add `aria-multiselectable="true"` on the listbox and place a `<input type="checkbox">` inside each option. The list stays open while toggling, checkboxes submit the form values, and the field shows a comma-separated summary.
- **Rich options & leading markers**: options can contain custom HTML—such as `<span class="swatch" aria-hidden="true" style="--color: var(--color-category-3)"></span>`, `<i class="icon i-…"></i>`, `<svg>`, `<img>`, or trailing `<small>` hints. In single-choice comboboxes and dropdowns (except `type="search"`), a leading `.swatch`, `i.icon`, `svg`, or `img` on the chosen option is automatically mirrored inside the closed field, making it easy to build palette color pickers, icon dropdowns, or avatar selectors without custom controls.
- **Helpers**: `data-find` adds extra search terms, `data-empty` sets the empty-state message, `data-clear` (or `data-clear="Clear …"` for a custom `aria-label`) adds an inline clear button whenever a value is present, `role="presentation"` renders sticky group headings, and `aria-disabled="true"` shows an option that can't be picked.
- **Events**: `change` fires only when the value actually changes (matching `<select>`). To select an option programmatically, call `option.click()`.

### Listbox and rows

A focusable `[role="listbox"]` outside a combobox (a message list, a file list) is styled the same way; your script owns the keys and selection. It can be a `<ul>` of `<li role="option">` or a `<table>` whose `<tr role="option">` rows keep their columns.

- **Cursor**: give the option referenced by `aria-activedescendant` the class `focus`. It shows a focus ring only while the listbox itself has keyboard focus, and combines with `aria-selected="true"` and hover. Without a cursor option the listbox rings itself.
- **Rows with controls**: a plain `tbody tr` highlights like hover whenever a control inside it has keyboard focus.

### Swatch picker

Use `.swatches` with native `<input type="radio">` elements to pick from CSS palette colors—either **inline** (zero JS) or inside a **popover** paired with `button.picker`, which is not in the [minimal builds](#minimal-builds):

```html
<!-- Inline -->
<div class="swatches" role="radiogroup" aria-label="Student color">
    <input type="radio" name="color" value="" aria-label="None">
    <input type="radio" name="color" value="1" style="--color: var(--color-category-1); --name: var(--color-category-1-name)">
    <input type="radio" name="color" value="3" style="--color: var(--color-category-3); --name: var(--color-category-3-name)" checked>
</div>

<!-- Popover dropdown reusing the exact same .swatches -->
<label>
    Student color
    <button type="button" class="picker" popovertarget="student-colors" data-clear>None</button>
</label>
<div class="swatches" id="student-colors" role="radiogroup" aria-label="Student color" popover>
    <input type="radio" name="color" value="1" style="--color: var(--color-category-1); --name: var(--color-category-1-name)">
    <input type="radio" name="color" value="3" style="--color: var(--color-category-3); --name: var(--color-category-3-name)" checked>
</div>
```

- **Pure CSS color & name**: `--color` paints the swatch and `--name` renders the palette-dependent name via CSS `content: var(--name)`—no CSS resolution in JS, so palette switches update immediately. Omit `--color` (e.g. `value=""`) for a "None" swatch; omit `--name` for swatch-only or `data-label`/`aria-label` text.
- **Clear button**: add `data-clear` (or `data-clear="Clear color"`) on `button.picker` inside `<label>` to show an inline `×` button whenever a color is selected, so the popover stays a clean 2×8 grid of 16 colors without needing a "None" swatch.
- **Native form control**: preselection (`checked`), `required` validation, `disabled`, form submission, `form.reset()`, and arrow-key navigation work natively on the radio inputs.
- **Standalone trigger**: outside `<label>`, `button.picker` collapses to a compact square/circle swatch trigger (supports `.small`).
- **Grid sizing**: `.swatches` wraps at `--swatch-columns` (`8` by default) in popovers; add `.small` for compact swatches, or set `--swatch-size` (`24px`) and `--swatch-gap`. `data-placeholder` on `button.picker` sets the label shown while nothing is chosen (the button's own text by default).

### Dialogs

Use `<button commandfor="edit" command="show-modal">` and `command="close"` to control `<dialog id="edit">` without custom JS (the script polyfills browsers without `commandfor`). Wrap dialog contents in `<form method="dialog">` with a `<footer>` for actions; on tall dialogs, the body scrolls while the footer stays pinned.

Add `data-open` to open a dialog as a modal on page load or after dynamic insertion (for example, server-rendered form errors or htmx-fetched dialogs). On close, focus returns to whatever element had focus when the dialog opened, or, where nothing had it (Safari doesn't focus a clicked button or link), to the control pressed last; failing both, to an external button targeting that dialog via `commandfor`.

### Tabs

```html
<div role="tablist" aria-label="Queue">
    <button type="button" role="tab" id="t-all" aria-controls="p-all" aria-selected="true">All</button>
    <button type="button" role="tab" id="t-hold" aria-controls="p-hold" aria-selected="false">Hold</button>
</div>
<div id="p-all" role="tabpanel" aria-labelledby="t-all">…</div>
<div id="p-hold" role="tabpanel" aria-labelledby="t-hold" hidden>…</div>
```

Clicking or using Arrow keys, Home, and End switches tabs (skipping disabled tabs) and toggles their linked panels. Overflowing tab rows scroll horizontally and keep the active tab in view. Add `.small` to shorten the bar; `nav.tabs.small` does the same for link tabs.

## Responsive behavior

- Most components adapt to their container: headers wrap, tab bars scroll horizontally, and headings break long words.
- Wrap wide tables in `.scroll`. Tables inside `.scroll` enforce a minimum width of `--table-min-width` (`450px` by default).
- The kit uses one viewport breakpoint (`600px`): below it, `dl` stacks vertically, `.app`'s sidebar moves above the content, and spacing tightens.
- On coarse pointers (touch), controls grow taller—use `--element-height` and `--element-height-small` instead of hardcoded pixels so custom elements follow.
- Focus rings and glows extend `--overhang` beyond an element's box. Custom clipping/scrolling containers should add at least `--overhang` padding to avoid clipping them.
- The keyboard focus mark is set by `--focus-width`, `--focus-color` and `--focus-gap` (negative draws it inside the element's rim). A geometry can swap the ring for an image with `--focus-line: none` and `--focus-bracket`, as Shell does with its corner brackets.

## Script

The script uses document-level event delegation, so dynamically added tabs, comboboxes, and dialog triggers work automatically. A link or action in an open `<menu popover>` closes it, and a link in the drawer closes the drawer. Elements that require initialization—charts, calendars, date and time fields, sparks, fallback meters and share bars, range fills, `data-open` dialogs, new tablists, scripted combobox changes, and `select[data-dropdown]`—are initialized on load. After inserting or updating those dynamically, call `mtt.refresh()` (or `mtt.refresh(element)` to scope it to a subtree).

An open combobox list, date picker, menu, swatch picker, drawer or hint closes when the trigger that opened it is removed, hidden, disabled, made `inert` or scrolled out of sight; a faded or click-through trigger keeps it. Lists, menus and pickers also close when the window loses focus. The trigger is the `popovertarget`, `commandfor` or `interestfor` button, or the `source` of `showPopover({ source })`; a popover opened without one is not guarded. `mtt.anchors(selector, closed)` guards your own popovers the same way, calling `closed(popover, trigger)` when one closes.

In a TypeScript project, importing the script declares `mtt`; when it is loaded with a `<script>` instead, add `"types": ["@macawkit/theme"]` (or `"@macawkit/theme/minimal.js"`) to the `compilerOptions`.

## Licenses

Code is MIT. Bundled fonts (Space Grotesk, Nunito, JetBrains Mono) are licensed under the SIL Open Font License; license files sit alongside the fonts.

## Develop

Sources are in `src/` (the stylesheet's parts in `src/style/`, the script's in `src/script/`, the demo in `src/demo/`); `minimal.css` and `minimal.ts` list what the minimal builds hold, and `index.css` and `index.ts` add the rest; the build writes `dist/`, with the demo as `dist/index.html` and, on the minimal builds, `dist/minimal.html`. Wrap what one of them leaves out in `<!-- full -->…<!-- /full -->` or `<!-- minimal -->…<!-- /minimal -->`.

```sh
npm run build          # dist/ (build:release minifies)
npm run watch          # rebuild on change
npm test               # tsc and unit tests
npm run test:browser   # build, then test in the Chromium and Firefox on PATH (or CHROMIUM, FIREFOX)
```
