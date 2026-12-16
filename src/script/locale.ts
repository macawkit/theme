// How a date or a time is written, and in which words (README, Calendar).

// the tag of the nearest such attribute; one Intl does not take counts as none
function tag (element: Element, name: string) {
    try {
        return Intl.getCanonicalLocales(element.closest(`[${name}]`)?.getAttribute(name) ?? [])[0];
    } catch {
        return undefined;
    }
}

// An Intl object is slow to make and says the same for as long as it lives, so one is kept for each kind, locale and
// options, and none for what Intl does not take. A page has a few of each; one that goes through many starts over.
const made = new Map<string, unknown>();
export function intl<A extends unknown[], T> (Kind: new (...args: A) => T, ...args: A) {
    const key = Kind.name + JSON.stringify(args);
    if (!made.has(key)) {
        const one = new Kind(...args);
        if (made.size >= 64)
            made.clear();
        made.set(key, one);
    }
    return made.get(key) as T;
}

// the browser's own locale, which is where Firefox tells the system's regional settings: asked once, as a page keeps it
let own: string | undefined;

// the conventions: the nearest data-locale, else the browser's own
export const localeOf = (element: Element) => tag(element, 'data-locale') ?? (own ??= new Intl.DateTimeFormat().resolvedOptions().locale);

// the language: the nearest lang, else that of the conventions
export const langOf = (element: Element) => tag(element, 'lang') ?? localeOf(element);

// the words: that language as the region of the conventions writes it, which is where it orders a date in full and
// groups a number (en-GB, not en, where the conventions are British)
export const wordsOf = (element: Element) =>
    intl(Intl.Locale, langOf(element), { region: intl(Intl.Locale, localeOf(element)).region }).toString();

// The wall clock where the user is: in the nearest data-time-zone, an IANA name that carries its zone's daylight saving,
// else in the device's zone, which may not be the one an account keeps. Read in UTC, as the kit reads a day.
export function wallClock (element: Element) {
    const now = new Date(Date.now());
    const timeZone = element.closest('[data-time-zone]')?.getAttribute('data-time-zone');
    try {
        if (timeZone) {
            const clock = intl(Intl.DateTimeFormat, 'en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
            const at = Object.fromEntries(clock.formatToParts(now).map(({ type, value }) => [type, Number(value)]));
            return new Date(Date.UTC(at.year, at.month - 1, at.day, at.hour, at.minute));
        }
    } catch {
        // a zone Intl does not know counts as none
    }
    // the device's zone is the one a Date is read in, and may change under an open page
    return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes()));
}
