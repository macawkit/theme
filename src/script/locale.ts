// How a date is written, and in which words (README, Calendar). A time will ask the same two.

// the tag of the nearest such attribute; one Intl does not take counts as none
function tag (element: Element, name: string) {
    try {
        return Intl.getCanonicalLocales(element.closest(`[${name}]`)?.getAttribute(name) ?? [])[0];
    } catch {
        return undefined;
    }
}

// the conventions: the nearest data-locale, else the browser's own, which is where Firefox tells the system's regional settings
export const localeOf = (element: Element) => tag(element, 'data-locale') ?? new Intl.DateTimeFormat().resolvedOptions().locale;

// the words: the nearest lang, else the same
export const langOf = (element: Element) => tag(element, 'lang') ?? localeOf(element);
