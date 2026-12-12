// How a date or a time is written, and in which words (README, Calendar).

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

// The wall clock where the user is: in the nearest data-time-zone, an IANA name that carries its zone's daylight saving,
// else in the device's zone, which may not be the one an account keeps. Read in UTC, as the kit reads a day.
export function wallClock (element: Element) {
    const clock = (timeZone?: string) => new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
    let format;
    try {
        format = clock(element.closest('[data-time-zone]')?.getAttribute('data-time-zone') || undefined);
    } catch {
        format = clock();
    }
    const at = Object.fromEntries(format.formatToParts(Date.now()).map(({ type, value }) => [type, Number(value)]));
    return new Date(Date.UTC(at.year, at.month - 1, at.day, at.hour, at.minute));
}
