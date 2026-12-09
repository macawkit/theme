/*
    Apply ?geometry=…&palette=… before first paint so shared links preserve the theme.
    Only the name segment of the built stylesheet's URL changes.
*/
const look = new URLSearchParams(location.search);
function wear (kind, name) {
    const link = document.querySelector(`link[href*="${kind}/"]`);
    const href = link.getAttribute('href').replace(new RegExp(`${kind}/[a-z-]+`), `${kind}/${name}`);
    // skip no-op writes: reassigning the same href makes Firefox reload and flash unstyled
    if (link.getAttribute('href') !== href)
        link.href = href;
}
for (const kind of ['geometry', 'palette'])
    if (/^[a-z-]+$/.test(look.get(kind) ?? ''))
        wear(kind, look.get(kind));
