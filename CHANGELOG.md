# Changelog

Changes that may break a page are under "Markup to check".

## 0.6.4 "Daisy" (2026-12-27)

### Added

- **A palette**: Daisy (light), after a cow: pink panels on milk, black for what is focused or checked, and baby blue in charts and meters.
- **Fitted scale** (#61): `data-scale="fit"` on a `.chart` or a `.spark` fits the scale to the values, where it starts at zero otherwise. It works for bars, lines and areas. On a fitted `.chart`, a cell without a number is a gap in a line or an area, not a zero.
- **Sparks of a list on one scale** (#56): `data-max="100"` on a `.spark` sets the top of its scale, for bars and line series.
- **Zeros that show** (#56): with `data-zero` on a `.spark`, a bar of `0` is a thin mark on the base line, any value above it is visibly taller, and an empty entry shows nothing.
- **Tables that fold** (#55): below `600px`, a `table.fold` shows each row as a block, with every value under its column's name. Heads that sort stay above the list. Not in the minimal builds.
- `mtt.tips` documents and types `anchor` and `axis` (#60). An SVG mark needs no `anchor` any more.

### Changed

- **Search in a combobox takes the best match** (#59): `Enter` picks an option with the typed text as a whole word, then one with a word that starts with it, then any other. An exact code wins over a match inside a longer word.
- **Long button labels** (#62): a button is no wider than what holds it, and a label in a `<span>` ends in an ellipsis. Items of a top bar are no wider than the bar either.
- In Safari 26.4 and later, `.tiles.packed` puts each tile in the shortest column instead of filling one column after another.

### Fixed

- Safari shows every panel of `.tiles.packed` (#57). Before 26.4 it sets them in plain rows.
- A tap shows a value tip in Safari (#58).
- `mtt.refresh()` draws a chart again when its `lang` or `data-locale` has changed.
- An empty entry of a `.spark` with `data-labels` shows no value tip.

## 0.6.3 "Datetime" (2026-12-22)

### Added

- **Date and time fields**: `<input type="datetime-local" data-dropdown>` picks a date and a time in one field. It follows `data-locale`, `data-time-zone`, `min`, `max` and `step`. Not in the minimal builds.

### Changed

- **`icon.css` is optional.** The icons the kit draws itself, such as ticks, chevrons and clear buttons, are now in `index.css` and `minimal.css`. `icon.css` holds the rest: leave it out if the page uses none of them.
- **The info tone is blue in Hyacinth, Mulberry, Cream and Glacier**, where it looked like the plain colors.
- **Tinted cards** in a deep color (`.category-9`–`.category-16`) are as strong as in a vivid one, and toned ones are stronger on dark palettes.

### Fixed

- Dates, `am`/`pm` and the numbers of a chart follow the region of `data-locale` as well as `lang`: `lang="en"` with `data-locale="en-GB"` writes `9 December 2026`, `pm` and `1.5k`.
- Bold text directly inside toned text keeps the tone instead of turning bright.
- Candy rules a `<td>` in a `<thead>` as it does a `<th>`, and lights a table row as one rounded block, whatever the layout of its cells.
- A time picker's wheels turn by one value for a notch of the mouse's wheel and by ten for `PageUp` and `PageDown`, and always come to rest on the value of the time.
- `mtt.refresh()` brings an open date or time picker up to date with its input, and closes that of an input disabled meanwhile.
- A date field's picker leaves out the days that `step` rules out.
- A date or time picker taller than its window scrolls.
- A page with a scrolling `.page` prints whole, where only its first sheet came out.
- In forced colors (Windows high contrast) buttons, fields and checks have an outline, and icons and ticks show.

## 0.6.2 "Bloating" (2026-12-16)

Style passes are faster in Chromium: about a quarter less time on each, and inserting into a long list inside `.app`, `details`, a packed tile or the sidebar no longer restyles the whole list (#51). Three markup rules are stricter for it.

### Markup to check

- **Main content of `.app`** must be a `<main>` or a `.page` right after `aside`. Any other element there is no longer laid out as the content column.
- **Submenu trigger** must be an `<a>`, `<button>`, or `<label>` that is the first child of its `<li>`, with the nested `<menu>` after it.
- **`:disabled`** dims only the native elements that can be disabled (`button`, `input`, `select`, `textarea`, `fieldset`, `option`, `optgroup`). For anything else, such as a link or a custom element, use `aria-disabled="true"`.

### Changed

- The stylesheets in `dist/` are written without CSS nesting.

### Fixed

- The search clear button and the date and time picker indicators brighten under the pointer.

## 0.6.1 "Boring" (2026-12-13)

### Added

- About fifty icons, for mail, files, and the like: `i-reply`, `i-forward`, `i-archive`, `i-folder`, `i-flag` and others.
- **Calendar**: `data-day-href` links the days, `data-items` and `data-more` fold a full day behind a popover, and `data-empty` fills an agenda with nothing in it. The agenda always keeps today.
- `data-time-zone` sets whose today the calendar and the date and time fields go by.
- `--cell-padding` for tables, and a stronger rule between the `<tbody>` groups of one.

### Markup to check

- **Colored cards** need `.tinted`: `class="card compact category-3"` is now `class="card compact tinted category-3"`. Any `.card` can take it, not only a compact one.
- The token `--card-edge` is gone.

### Changed

- A `.box` is as tall as a button. `.small` gives it the height it had.

### Fixed

- The field of a `data-dropdown` takes over `aria-invalid` and `aria-errormessage` from its control.
- Long words wrap in a card's row.
- On right-to-left pages, drawers, sticky headers, breadcrumbs, chevrons, ranges, switches and radios are drawn the right way round.

## 0.6.0 "Emerald" (2026-12-11)

### Added

- **Calendar**: `.calendar` lays events out as a month, or as an agenda.
- **Date and time pickers**: `data-dropdown` on an `<input type="date">` or `<input type="time">` replaces the browser's picker with the kit's. `data-locale` sets how they, and other dates and numbers, are written.
- **Two palettes**: Emerald (dark) and Lagoon, which joins Sunset in the middle between dark and light.
- A `.spark` draws several series of lines.

The calendar, the pickers and the series are not in the minimal builds.

### Markup to check

- **The minimal builds** no longer have the tone stops and zones of a meter (`data-warning`, `data-low` and the like), nor submenus.

### Changed

- A list with `.stack`, `.row`, `.cols` or `.tiles` has no bullets.

## 0.5.7 "Charts" (2026-12-10)

### Added

- **Charts**: `.chart` draws a table as bars, lines (`.line`) or areas (`.area`). The table stays what a screen reader reads.
- **Value tips** over charts, sparks and the like, with `mtt.tips` for your own marks and `data-no-tip` to turn them off. `[popover=hint]` is styled as a tip.
- **Minimal builds**: `minimal.css` and `minimal.js`, for a page that needs only the basics.
- TypeScript types ship with the package.
- An open list, menu, picker or drawer closes when the button that opened it is removed, disabled or scrolled out of sight. `mtt.anchors` does the same for your own popovers.

### Markup to check

- **`theme.css` is now `index.css`, and `general.js` is `index.js`.** Import the script from `@macawkit/theme`, where it was `@macawkit/theme/general`.

### Fixed

- The chipped corners of Shell are mirrored on right-to-left pages.
- The mark of a compact card glows as it should on dark palettes.

## 0.5.6 "Quality of Life" (2026-12-06)

### Added

- **Layout**: `.tiles.packed` fills columns with tiles of uneven height, `.tiles.even` stretches them to one, `.double` takes two columns, and a `<fieldset class="tiles">` sets its fields side by side.
- **`.card.row`**, a card laid out as a row, for lists of records.
- **Tables**: sort marks from `aria-sort` on a column's head, and `table.grid` for a grid of cells.
- **Meters**: `data-warning="75"` and the like change the tone from a value up, and `data-low`, `data-high` and `data-optimum` work as on `<meter>`. A value above the minimum shows at least a sliver.
- **`.category-1` to `.category-16`** set a category's color without an inline style, for pages under a strict Content-Security-Policy.
- Any tone on a button, `a.quiet`, `.unseen` for text only a screen reader reads, and `i-download`, `i-edit` and `i-play`.
- A `<textarea>` without `rows` grows with its text, between `--textarea-min` and `--textarea-max`.
- A checkbox or radio takes a label of two lines, wrapped in a `<span>`.

### Changed

- Badges and tags stay on one line.

### Fixed

- A closed dialog returns the focus in Safari, which doesn't focus a clicked button.

## 0.5.5 "Optimization" (2026-12-02)

Pages draw faster (#11).

### Added

- **`select[data-dropdown]`** builds a dropdown from a `<select>`, with its options and groups.
- Typing letters in a dropdown jumps to the option that starts with them.
- `aria-disabled="true"` on an option keeps it from being picked.
- `.field` gives any container, such as a rich-text editor, the look of a field.

### Markup to check

- The tokens `--animation-duration-fast` and `--transition-fast` are gone.

### Changed

- Anything that can take the keyboard focus shows the mark of the kit, custom controls included.

### Fixed

- A label is dimmed only when its own control is disabled.

## 0.5.4 "Focus, busy" (2026-11-29)

### Added

- **Busy buttons**: `aria-busy="true"` swaps the label for moving marks and keeps the button's width.
- **Listbox outside a combobox**, for a list of messages or files, of `<li>` or table rows. The option with the class `focus` is the cursor.
- `data-value` on the parts of a `.share`, beside `--value`.
- `.small` on `input` and `select`.

### Changed

- **Keyboard focus** is drawn anew: a ring, or corner brackets on Shell. `--focus-width`, `--focus-color`, `--focus-gap`, `--focus-line` and `--focus-bracket` set it.
- A table row lights up when a control inside it has the keyboard focus.
- An open list grows to its longest option.

### Fixed

- Long words in a `<small>` wrap.

## 0.5.3 "Contrasts and Clean ups" (2026-11-28)

### Changed

- **Contrast**: muted text meets WCAG AA, and the outline of an unchecked checkbox, radio or switch has a contrast of at least 3:1 (#6).
- Reduced motion is followed throughout.
- Toned text is in the text shade of its tone, so it is easier to read.

## 0.5.2 "Menu" (2026-11-26)

### Added

- **Menus**: a `<menu>` is a toolbar, and `<menu popover>` a dropdown, with submenus and separators. They work in the top bar's navigation too, and close when an action is clicked.

## 0.5.1 "Large one" (2026-11-23)

### Added

- **Drawer**: on a phone, an `aside` with `popover` slides out from the side. `header.mobile` holds its button, and `i-menu` is the icon for it.
- **Folded surfaces**: `<details>` as a panel, a card or a well.
- **Swatch picker**: `.swatches` chooses a color, in the page or in a popover from `button.picker`.
- `header.sticky` keeps the head of a page in sight.
- `.numbered` numbers links and panels on Shell. Candy leaves them unnumbered.
- A `<footer>` right in `.app` sits under the navigation, or at the end of the page on a phone.
- `data-clear` adds a clear button to a combobox or a picker, and `data-placeholder` the text of an empty picker.

### Changed

- On a phone the whole window scrolls in `.app`, not only its `.page`.

### Fixed

- A `dialog[data-open]` returns the focus to where it was.

## 0.5.0 "Tempest" (2026-11-23)

### Added

- **Two palettes**: Tempest (dark) and Glacier (light).
- Color, range, file, number and button inputs are styled, and `i-upload` is there for a file.
- A field shows the swatch, icon or picture of the chosen option.

### Fixed

- Comboboxes follow a reset of their form.

## 0.4.3 "Cleanup" (2026-11-22)

### Added

- `header .title`, a heading with a link back.
- `.wide` tiles take a whole row, and `--tiles-max` limits the columns.
- A dialog's footer stays in sight while its content scrolls.

### Changed

- `mtt.refresh(element)` includes the element itself.

## 0.4.2 "Toggles" (2026-11-22)

### Added

- **Pagination**: `nav.pages`, with `i-chevron-left` and `i-chevron-right`.
- A top bar in `.app`, from its `<header>`.

### Changed

- Toggle buttons show their state more clearly, `.alt` ones most of all.

## 0.4.1 "Boxes" (2026-11-20)

### Added

- `.page` scrolls on its own, apart from the navigation.
- `dialog[data-open]` is open when the page loads, and returns the focus when it closes.
- An option with an empty `data-value` names the choice of nothing, such as "All students" in a filter.
- The mark of the chosen tab slides in Candy.

### Changed

- A combobox fires `change` only when its value has changed (#5).

## 0.4.0 "Sunset" (2026-11-20)

### Added

- **Two palettes**: Mulberry (dark) and Sunset, a warm one between dark and light.
- `.card.compact`, a small card that takes a color (#4).

## 0.3.3 "Combobox" (2026-11-19)

### Added

- **Choice of many**: `aria-multiselectable="true"` on the list of a combobox or a dropdown, with a checkbox in each option.

### Changed

- A combobox shows its text from the start once it is left.

## 0.3.2 "Demo" (2026-11-19)

### Added

- `.swatch` shows a color, with `.small` and `.quiet`.
- `mtt.refresh()` sets up sparks, meters and tabs added after the page has loaded.

### Fixed

- The text of a button in Candy no longer jumps after it moves.
- A `<textarea>` keeps its padding and height in Shell.

## 0.3.1 "Names" (2026-11-18)

### Added

- Every color of a palette has a name, in a token that ends in `-name`.

### Markup to check

- The token `--press-scale` is gone.

### Changed

- Buttons in Candy lift under the pointer and give when pressed.

## 0.3.0 "Candy" (2026-11-18)

### Added

- **Candy**, a second geometry: round and glossy, set in Nunito. Any geometry goes with any palette.

## 0.2.1 "Adaptive" (2026-11-17)

### Added

- **`.app`**, a page with a column of navigation, and `.center`, a page of one thing.
- `.empty`, `.num` and `.scroll`.
- A hidden input after a combobox limits it to the options of its list. `data-label`, `data-find` and `data-empty` go with it.
- Sixteen category colors.
- `i-calendar` and `i-clock`, also in date and time fields.

### Changed

- The layout adapts to a phone at one width, 600px, and controls are taller on a touch screen.

## 0.2.0 "Cream" (2026-11-16)

### Added

- **Cream**, a light palette.
- **Comboboxes and dropdowns**, with sections.
- **Dialogs**, also in browsers without `commandfor`.
- Breadcrumbs (`nav.crumbs`), links and toggle buttons.
- One look for the keyboard focus.

### Changed

- `[hidden]` always hides.

## 0.1.1 "Initial" (2026-11-16)

### Fixed

- A `<select>` has a crisp arrow, and its open list is readable on every system.

## 0.1.0 (2026-11-16)

The first release: one geometry, Shell, and one palette, the dark Hyacinth.

- Panels, wells, cards, alerts, badges, tags, tabs, tables and form controls with a switch.
- Meters, sparks and share bars.
- Layout with `.stack`, `.row`, `.tiles` and `.cols`.
- Nineteen icons, and the fonts Space Grotesk and JetBrains Mono.
