# Changelog

## Unreleased

Style passes are faster in Chromium: about a quarter less time on each, and inserting into a long list inside `.app`, `details`, a packed tile or the sidebar no longer restyles the whole list. Three markup rules are stricter for it.

### Markup to check

- **Main content of `.app`** must be a `<main>` or a `.page` right after `aside`. Any other element there is no longer laid out as the content column.
- **Submenu trigger** must be an `<a>`, `<button>`, or `<label>` that is the first child of its `<li>`, with the nested `<menu>` after it.
- **`:disabled`** dims only the native elements that can be disabled (`button`, `input`, `select`, `textarea`, `fieldset`, `option`, `optgroup`). For anything else, such as a link or a custom element, use `aria-disabled="true"`.

### Changed

- The stylesheets in `dist/` are written without CSS nesting. The sources in `src/` are nested as before.

### Fixed

- The search clear button and the date and time picker indicators brighten under the pointer.
- A time picker's wheel no longer comes to rest on a value that is not the time's when another value is picked while it is still turning.
