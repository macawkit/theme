# Changelog

## Unreleased

Style passes are faster in Chromium: about a quarter less time on each, and inserting into a long list inside `.app`, `details`, a packed tile or the sidebar no longer restyles the whole list. Three markup rules are stricter for it.

### Added

- **Date and time fields**: `<input type="datetime-local" data-dropdown>` becomes one text field over a month and time wheels, side by side, or one under the other on a phone. It follows `data-locale`, `data-time-zone`, `min`, `max` and `step` as the date and time fields do. Not in the minimal builds.

### Markup to check

- **Main content of `.app`** must be a `<main>` or a `.page` right after `aside`. Any other element there is no longer laid out as the content column.
- **Submenu trigger** must be an `<a>`, `<button>`, or `<label>` that is the first child of its `<li>`, with the nested `<menu>` after it.
- **`:disabled`** dims only the native elements that can be disabled (`button`, `input`, `select`, `textarea`, `fieldset`, `option`, `optgroup`). For anything else, such as a link or a custom element, use `aria-disabled="true"`.

### Changed

- **`icon.css` is optional.** The ten icons the kit draws itself (checkbox ticks, chevrons, sort arrows, field indicators and clear buttons) are now in `index.css` and `minimal.css`, and so is `i.icon`. `icon.css` holds the rest of the library: a page that uses none of it can leave it out, and one that loads it needs no change.
- The stylesheets in `dist/` are written without CSS nesting. The sources in `src/` are nested as before.
- **The info tone has a blue of its own in Hyacinth, Mulberry, Cream and Glacier.** It was the palette's neutral colors there, so `.tag.info`, `.alert.info` and a `.info` button looked like the plain ones. `--color-info`, `--color-info-highlight` and `--color-info-text` (and their `-name` tokens) hold the new colors. Hyacinth's `--color-category-1` is unchanged.
- **A tinted card's ground and outline are as strong for a deep color as for a vivid one.** On a dark palette they are mixed from `--color` at no less than a mid lightness (on a light palette, at no more than one), so a live card in a deep category color (`.category-9`–`.category-16`) no longer reads as a `.quiet` one. The mark at its edge is still `--color` itself. A toned tinted card on a dark palette (`.card.tinted.danger`) gets a stronger wash too, and an alert of a deep tone a slightly lighter outline. A browser without relative colors draws them as before.

### Fixed

- Words follow `lang` as the region of `data-locale` writes that language, where they followed `lang` alone. With `lang="en"` and `data-locale="en-GB"`, a date in full (a day's name in the date picker, the heading and description of a month view's day) now reads `Wednesday, 9 December 2026`, not `Wednesday, December 9, 2026`; a 12-hour time field writes `pm`, not `PM`; and a chart's axis reads `1.5k`, not `1.5K`. Without `data-locale` the region is the browser's.
- Bold text (`<b>`, `<strong>`) directly inside toned text keeps the tone instead of turning bright. In an alert or a card it stays bright, as before.
- Candy rules a `<td>` in a `<thead>` as it does a `<th>`, as Shell does.
- Candy lights a table row under the pointer or around the focus as one rounded block, whatever the layout of its cells. It lit each cell and rounded the ends of the first and the last, which broke where a page stacks a row's cells one over another.
- The search clear button and the date and time picker indicators brighten under the pointer.
- A time picker's wheel no longer comes to rest on a value that is not the time's when another value is picked while it is still turning.
- A notch of a mouse's wheel turns a time picker's wheel by one value, where it skipped two or three. Two wheels turned in quick succession both keep their values. A wheel stands on its value where a row is not a whole number of pixels, as with a root font size of 21px.
- `PageUp` and `PageDown` turn a time picker's wheel by ten values. They scrolled the page, which closed the picker.
- `mtt.refresh()` brings an open date or time picker up to date with its input, and closes that of an input disabled meanwhile.
- A date field's picker leaves out the days that `step` rules out.
- A date or time picker taller than its window scrolls.
- A page with a scrolling `.page` prints whole, where only its first sheet came out.
- In forced colors (Windows high contrast) buttons, fields and checks have an outline, and icons and ticks show.
