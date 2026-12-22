// A time field (README, Calendar): the field (field.ts) of <input type="time" data-dropdown>, which writes the time on
// the locale's clock, of 12 hours or 24, and picks it on wheels, one for each part of the time. A date and time
// field (datetime.ts) shares it all, on the day it shows. An extra: the minimal builds leave it out.
import { make, on, isDisabled, writeAttr } from './core.ts';
import { intl, localeOf, wallClock, wordsOf } from './locale.ts';
import { utc, dayOf } from './calendar.ts';
import { pickerField, live, show, pick, type Picker } from './field.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

// a value is reckoned in milliseconds, one with no day into its own; what is no time is NaN
export const stamp = (value: string) => Date.parse(`${value.includes('-') ? value.replace(' ', 'T') : `1970-01-01T${value}`}Z`);
// how far into its turn a time is, before 1970 as well
export const into = (at: number, turn: number) => (at % turn + turn) % turn;
// a time is written with seconds, and parts of one, only when it has them
const iso = (at: number) => new Date(at).toISOString().slice(-13, -1).replace(/(:00)?\.000$/, '');
// and as the value of an input, with its day where the input has one
export const valueOf = (native: HTMLInputElement, at: number) => (native.type === 'time' ? '' : `${dayOf(new Date(at))}T`) + iso(at);
// a text's runs of letters, with the marks that tell one from another
const letters = (text: string) => text.toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? [];
// the first of those least far off
const nearest = <T>(all: T[], off: (each: T) => number) => all.toSorted((a, b) => Math.abs(off(a)) - Math.abs(off(b))).at(0);
const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a;

// AM and PM in a language's words
function halves (lang: string) {
    const format = intl(Intl.DateTimeFormat, lang, { ...utc, hour: 'numeric', hour12: true });
    return [0, 12 * HOUR].map(at => format.formatToParts(at).find(({ type }) => type === 'dayPeriod')?.value ?? '');
}

// How a time input writes a time: on the locale's clock, in digits a field can read back, with AM and PM in the page's
// words and in two halves, where a locale's own may split the day further. Seconds are written where the time has them
// or the step asks for them.
function writer (native: HTMLInputElement, time: number) {
    const clock = intl(Intl.DateTimeFormat, localeOf(native), { ...utc, numberingSystem: 'latn', timeStyle: time % MINUTE || Number(native.step) % 60 ? 'medium' : 'short' });
    const half = halves(wordsOf(native));
    return (at: number) => clock.formatToParts(at).map(part => part.type === 'dayPeriod' ? { ...part, value: half[Number(into(at, DAY) >= 12 * HOUR)] } : part);
}

// Typed text is its runs of digits, hours first; digits in one run are cut in pairs from the end (930, 1430, 143015).
// Its letters name a half of the day when they begin either AM or PM and not both, in the page's words, the locale's or
// English (9p, 9 pm, 오후 9); those the locale writes between the digits name none (2 h 30). Without them the hour is on
// the 24-hour clock, whatever the locale's, and 24 is midnight on a clock that writes it so.
export function readTime (text: string, native: HTMLInputElement) {
    const runs = text.match(/\d+/g) ?? [];
    const [hour, minute = 0, second = 0, ...more] = (runs.length === 1 ? runs[0].replace(/\B(?=(\d\d)+$)/g, ' ').split(' ') : runs).map(Number);
    // midnight, with its seconds
    const sample = writer(native, 1)(0);
    const between = sample.flatMap(({ type, value }) => type === 'literal' ? letters(value) : []);
    const said = letters(text).filter(run => !between.includes(run)).join('');
    const half = [wordsOf(native), localeOf(native), 'en'].map(tag => halves(tag).map(word => letters(word).join('').startsWith(said))).find(([am, pm]) => am !== pm)?.[1];
    const whole = hour === 24 && sample.some(({ type, value }) => type === 'hour' && value === '24') ? 0 : hour;
    const full = half === undefined || whole > 12 ? whole : whole % 12 + 12 * Number(half);
    return full < 24 && minute < 60 && second < 60 && !more.length ? iso((full * 60 + minute) * MINUTE + second * 1000) : null;
}

// What an input takes from `first` to `last`, a time's one day or a day of a date and time: the times within min and max,
// which run over midnight when min is the later of two times of day, on a step from min, else from the value the input was
// written with. `near` gives the one nearest `to` among those from `from` to `till`, or NaN where there is none; `values`
// gives the values a part of the time has in them.
export function taken (native: HTMLInputElement, first = 0, last = first + DAY - 1) {
    const [min, max, value] = [native.min, native.max, native.defaultValue].map(stamp);
    const seconds = Number(native.step);
    const step = /^any$/i.test(native.step) ? 0 : (seconds > 0 ? seconds : 60) * 1000;
    const base = isNaN(min) ? value || 0 : min;
    const spans = native.type === 'time' && min > max ? [[first, max], [min, last]] : [[isNaN(min) ? first : Math.max(min, first), isNaN(max) ? last : Math.min(max, last)]];
    const back = spans.toReversed();
    // the first it takes in a stretch, or the last
    const reach = (from: number, till: number, up: boolean) => {
        for (const [low, high] of up ? spans : back) {
            const [start, end] = [Math.max(from, low), Math.min(till, high)];
            const edge = up ? start : end;
            const at = step ? base + (up ? Math.ceil : Math.floor)((edge - base) / step) * step : edge;
            if (at >= start && at <= end)
                return at;
        }
        return NaN;
    };
    const near = (to: number, from = first, till = last) => {
        const [after, before] = [reach(to, till, true), reach(from, to, false)];
        return isNaN(before) || to - before > after - to ? after : before;
    };
    // A part has `count` values, each lasting `unit`. Each stretch is read from one value's time to the first taken
    // after that value, and no further than the values come round: times a whole number of steps and of the part's
    // turns apart have the same one.
    const values = (unit: number, count: number) => {
        const turn = unit * count;
        const round = !step ? turn : Number.isInteger(step) ? step / gcd(step, turn) * turn : Infinity;
        const found = new Set<number>();
        for (const [low, high] of spans) {
            const start = reach(low, high, true);
            for (let at = start; at < start + round && found.size < count; at = reach(at - into(at, unit) + unit, high, true))
                found.add(Math.floor(into(at, turn) / unit));
        }
        return found;
    };
    return { near, values };
}

// the time typed, else the value: text the field wrote may say less than the value it stands for
export const held = ({ field, native, kind }: Picker) =>
    stamp(field.value === field.defaultValue ? native.value : kind.read(field.value, native) ?? native.value);

// the time a time field's wheels show: the one held, else, in an empty field, the one nearest now
function shown (time: Picker) {
    const at = held(time);
    return isNaN(at) ? taken(time.native).near(into(wallClock(time.native).getTime(), DAY)) || 0 : at;
}

// The wheels that show a time, one for each part of the time, in the order the locale writes them. A wheel
// lists the values of its part that the input takes at any time. Each gives the time nearest the one shown that has
// that value and the same coarser parts, if the input takes one: an hour may move the minutes, a minute never the hour.
// With `only`, the wheel of that part alone.
function wheelsOf (native: HTMLInputElement, at: number, only?: string) {
    const { near, values } = taken(native, at - into(at, DAY));
    const value = stamp(native.value);
    const write = writer(native, at);
    const parts = write(at);
    // how long a value of each part lasts, and how many it has
    const sizes: Record<string, [number, number]> = {
        dayPeriod: [12 * HOUR, 2], hour: [HOUR, parts.some(({ type }) => type === 'dayPeriod') ? 12 : 24], minute: [MINUTE, 60], second: [1000, 60]
    };
    return parts.flatMap(({ type }) => {
        if (!Object.hasOwn(sizes, type) || only && type !== only)
            return [];

        const [unit, count] = sizes[type];
        const turn = unit * count;
        const listed = values(unit, count);
        const partOf = (time: number) => Math.floor(into(time, turn) / unit);
        const from = at - into(at, turn);
        const here = partOf(at);
        const options = Array.from({ length: count }, (_, part) => part)
            .filter(part => listed.has(part))
            .map(part => {
                const to = at + (part - here) * unit;
                const gives = near(to, from + part * unit, from + (part + 1) * unit - 1);
                return {
                    part,
                    to,
                    key: `${type}-${part}`,
                    time: isNaN(gives) ? '' : valueOf(native, gives),
                    chosen: part === partOf(value)
                };
            });
        // it stands on the part of the time shown, or on the nearest it lists; one with nothing to list is no wheel
        const rest = options.indexOf(nearest(options, ({ part }) => part - here)!);
        return options.length ? [{ type, options, rest, label: (to: number) => write(to).find(each => each.type === type)?.value ?? '' }] : [];
    });
}

// what the wheels of each box list, and the option each wheel stands on
const drawn = new WeakMap<Element, string>();
const rests = new WeakMap<Element, HTMLElement>();
// the wheels a hand is turning: one the script turns to its place gives no value as it comes to rest
const turned = new WeakSet<Element>();
// how far down its wheel an option is, whatever part of a pixel a row ends in
const down = (option: HTMLElement) => option.offsetTop - (option.parentElement!.children[0] as HTMLElement).offsetTop;
// The browser writes min or max into its message its own way: Firefox as the attribute has it, Chromium on the clock of
// its interface, with that language's AM or PM.
const marks = halves(navigator.language).map(word => word.replace(/[^\p{L}\p{M}]/gu, '.')).join('|');
export const timeBound = `(?:(?:${marks})\\s?)?\\d+(?:[:.]\\d+)+(?:\\s?(?:${marks}))?`;

// a time as the field writes it, or any time when given none
export function timeParts (native: HTMLInputElement, value: string) {
    const at = stamp(value) || 0;
    return writer(native, at)(at);
}

// where the cursor starts on the wheels that show a time: on the hours, if there are any
export function hourOf (native: HTMLInputElement, at: number) {
    const [hours] = wheelsOf(native, at, 'hour');
    return hours?.options[hours.rest].key ?? '';
}

// The wheels stand in a box of their own, each a listbox of <time> options, named by its part in the page's words. They
// are made anew only when what they list changes, so that one being turned is left alone, and an option is written only
// where it changes: the arrows come here at each press.
export function drawWheels (time: Picker, at: number) {
    const { id, field, native, calendar, cursor } = time;
    const lang = wordsOf(native);
    const box = calendar.querySelector(':scope > div')!;
    const wheels = wheelsOf(native, at);
    const key = JSON.stringify([lang, localeOf(native), wheels.map(({ type, options }) => [type, options.map(({ part }) => part)])]);
    if (drawn.get(box) !== key) {
        const words = intl(Intl.DisplayNames, lang, { type: 'dateTimeField' });
        box.replaceChildren(...wheels.map(({ type, options, label }) => {
            const rows = options.map(({ to }) => {
                const option = make('time', '', label(to));
                option.setAttribute('role', 'option');
                return option;
            });
            const list = make('div', '', ...rows);
            list.id = `${id}-${type}`;
            list.setAttribute('role', 'listbox');
            // the field keeps the focus: a wheel is no stop of its own, as a scrolling box would be
            list.tabIndex = -1;
            list.setAttribute('aria-label', words.of(type) ?? '');
            // a notch of a mouse's wheel turns it by one value, though it would scroll by several
            list.addEventListener('wheel', event => {
                const row = rows[0].offsetHeight;
                if (event.cancelable && !event.ctrlKey && Math.abs(event.deltaY) > row) {
                    event.preventDefault();
                    list.scrollBy({ top: Math.sign(event.deltaY) * row, behavior: 'instant' });
                }
            }, { passive: false });
            return list;
        }));
        drawn.set(box, key);
        // the month beside them too, if there is one
        writeAttr(field, 'aria-controls', [...calendar.querySelectorAll('table, [role=listbox]')].map(part => part.id).join(' '));
    }

    const lists = wheels.map(({ type, options, rest }, at) => {
        const list = box.children[at];
        // the kit marks a cursor option only in a listbox that has the focus
        list.classList.toggle('focus', Boolean(cursor?.startsWith(type)));
        const cells = options.map(({ key, time, chosen }, index) => {
            const option = list.children[index] as HTMLElement;
            writeAttr(option, 'datetime', time);
            writeAttr(option, 'aria-selected', String(chosen));
            writeAttr(option, 'aria-disabled', String(!time));
            return [key, option] as const;
        });
        const [, on] = cells[rest];
        // one a hand is turning is left to come to rest, unless its value has changed under it; as a picker opens, before its
        // field is marked expanded, a turn it closed on is over
        const turning = turned.has(list) && rests.get(list) === on && field.getAttribute('aria-expanded') === 'true';
        if (!turning)
            turned.delete(list);
        rests.set(list, on);
        return { list, cells, on, turning };
    });
    // every wheel is written before any is measured: the layout is then worked out once, not once a wheel
    const places = lists.filter(({ turning }) => !turning).map(({ list, on }) => ({ list, top: down(on) }));
    // at once: a smooth scroll the browser can drop on its way, and the wheel is then left between two values
    for (const { list, top } of places)
        list.scrollTo({ top, behavior: 'instant' });
    return lists.flatMap(({ cells }) => cells);
}

// ↑ and ↓ turn the cursor's wheel to the next value that can be picked, PageUp and PageDown by ten, Home and End to its
// first and last, and the time follows at once; ← and → take the cursor to the wheel beside it
export function turnWheel (time: Picker, cursor: string, event: KeyboardEvent) {
    const option = document.getElementById(`${time.id}-${cursor}`);
    const list = option?.parentElement;
    if (!option || !list)
        return undefined;

    const wheels = [...list.parentElement!.children];
    const options = [...list.children];
    const free = (each: Element) => !isDisabled(each);
    const from = options.indexOf(option);
    const steps: Record<string, () => Element | undefined> = {
        ArrowUp: () => options.slice(0, from).findLast(free),
        ArrowDown: () => options.slice(from + 1).find(free),
        Home: () => options.find(free),
        End: () => options.findLast(free),
        PageUp: () => options.slice(0, Math.max(from - 9, 0)).findLast(free) ?? options.find(free),
        PageDown: () => options.slice(from + 10).find(free) ?? options.findLast(free),
        ArrowLeft: () => rests.get(wheels[wheels.indexOf(list) - 1]),
        ArrowRight: () => rests.get(wheels[wheels.indexOf(list) + 1])
    };
    if (!Object.hasOwn(steps, event.key))
        return undefined;

    const to = steps[event.key]() ?? option;
    if (to.parentElement === list && to !== option)
        pick(time, to);
    // a cell's id ends with its key
    return to.id.slice(time.id.length + 1);
}

pickerField('time', {
    icon: 'i-clock',
    popup: 'listbox',
    frame: () => [make('div')],
    parts: timeParts,
    read: readTime,
    bound: new RegExp(timeBound, 'iu'),
    stays: true,
    home: time => hourOf(time.native, shown(time)),
    draw: time => drawWheels(time, shown(time)),
    move: turnWheel
});

// A wheel turned by hand comes to rest on a value: the one in its middle, or the nearest to it that can be picked,
// becomes the time's. A wheel left between values, or on one that can't be picked, goes back to its place; so does one
// no hand is turning, where a turn lands only after the script has put the wheel on its place.
const wheel = '.calendar[popover] > div > [role=listbox]';
for (const type of ['wheel', 'touchmove'] as const)
    on(type, wheel, HTMLElement, list => turned.add(list));
on('scrollend', wheel, HTMLElement, list => {
    const time = live(list.closest('.calendar'));
    const rest = rests.get(list);
    if (!time || !rest || !time.calendar.matches(':popover-open'))
        return;

    const off = (option: HTMLElement) => down(option) - list.scrollTop;
    const hand = turned.delete(list);
    const to = hand ? nearest([...list.querySelectorAll('time')].filter(each => !isDisabled(each)), off) : rest;
    if (to && to !== rest) {
        pick(time, to);
        show(time);
    // the script's own turn of a wheel ends here as well, on its place: that one is left alone, but for one that Chromium
    // carries a few pixels on, with what was left of the turn before
    } else if (hand || Math.abs(off(rest)) > 2)
        show(time, undefined, time.cursor);
}, true);
