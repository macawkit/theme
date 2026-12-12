// A time field (README, Calendar): the field (field.ts) of <input type="time" data-dropdown>, which writes the time on
// the locale's clock, of 12 hours or 24, and picks it on wheels, one for each part of the time. An extra: the minimal
// builds leave it out.
import { make, on, isDisabled } from './core.ts';
import { langOf, localeOf, wallClock } from './locale.ts';
import { utc } from './calendar.ts';
import { pickerField, live, show, commit, type Picker } from './field.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// a time is reckoned in milliseconds into its day; what is no time is NaN
const stamp = (time: string) => Date.parse(`1970-01-01T${time}Z`);
// and written with seconds, and parts of one, only when it has them
const iso = (at: number) => new Date(at).toISOString().slice(11, 23).replace(/(:00)?\.000$/, '');
// a text's runs of letters, with the marks that tell one from another
const letters = (text: string) => text.toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? [];

// AM and PM in a language's words
function halves (lang: string) {
    const format = new Intl.DateTimeFormat(lang, { ...utc, hour: 'numeric', hour12: true });
    return [0, 12 * HOUR].map(at => format.formatToParts(at).find(({ type }) => type === 'dayPeriod')?.value ?? '');
}

// How a time input writes a time: on the locale's clock, in digits a field can read back, with AM and PM in the page's
// words and in two halves, where a locale's own may split the day further. Seconds are written where the time has them
// or the step asks for them.
function writer (native: HTMLInputElement, time: number) {
    const clock = new Intl.DateTimeFormat(localeOf(native), { ...utc, numberingSystem: 'latn', timeStyle: time % MINUTE || Number(native.step) % 60 ? 'medium' : 'short' });
    const half = halves(langOf(native));
    return (at: number) => clock.formatToParts(at).map(part => part.type === 'dayPeriod' ? { ...part, value: half[Number(at >= 12 * HOUR)] } : part);
}

// Typed text is its runs of digits, hours first; digits in one run are cut in pairs from the end (930, 1430, 143015).
// Its letters name a half of the day when they begin either AM or PM and not both, in the page's words, the locale's or
// English (9p, 9 pm, 오후 9); those the locale writes between the digits name none (2 h 30). Without them the hour is on
// the 24-hour clock, whatever the locale's, and 24 is midnight on a clock that writes it so.
function typed (text: string, native: HTMLInputElement) {
    const runs = text.match(/\d+/g) ?? [];
    const [hour, minute = 0, second = 0, ...more] = (runs.length === 1 ? runs[0].replace(/\B(?=(\d\d)+$)/g, ' ').split(' ') : runs).map(Number);
    // midnight, with its seconds
    const sample = writer(native, 1)(0);
    const between = sample.flatMap(({ type, value }) => type === 'literal' ? letters(value) : []);
    const said = letters(text).filter(run => !between.includes(run)).join('');
    const half = [langOf(native), localeOf(native), 'en'].map(tag => halves(tag).map(word => letters(word).join('').startsWith(said))).find(([am, pm]) => am !== pm)?.[1];
    const whole = hour === 24 && sample.some(({ type, value }) => type === 'hour' && value === '24') ? 0 : hour;
    const full = half === undefined || whole > 12 ? whole : whole % 12 + 12 * Number(half);
    return full < 24 && minute < 60 && second < 60 && !more.length ? iso((full * 60 + minute) * MINUTE + second * 1000) : null;
}

// What a time input takes: the times within min and max, which run over midnight when min is the later, on a step from
// min, else from the value the input was written with. Returns the one nearest `to` among those from `from` to `till`,
// or NaN where there is none.
function taken (native: HTMLInputElement) {
    const [min, max, value] = [native.min, native.max, native.defaultValue].map(stamp);
    const seconds = Number(native.step);
    const step = /^any$/i.test(native.step) ? 0 : (seconds > 0 ? seconds : 60) * 1000;
    const base = isNaN(min) ? value || 0 : min;
    const spans = min > max ? [[0, max], [min, DAY - 1]] : [[min || 0, isNaN(max) ? DAY - 1 : max]];
    // the first it takes in a stretch, or the last
    const reach = (from: number, till: number, up: boolean) => {
        for (const [low, high] of up ? spans : spans.toReversed()) {
            const [start, end] = [Math.max(from, low), Math.min(till, high)];
            const edge = up ? start : end;
            const at = step ? base + (up ? Math.ceil : Math.floor)((edge - base) / step) * step : edge;
            if (at >= start && at <= end)
                return at;
        }
        return NaN;
    };
    return (from: number, till: number, to = from) => {
        const [after, before] = [reach(to, till, true), reach(from, to, false)];
        return isNaN(before) || to - before > after - to ? after : before;
    };
}

// The wheels of a time field's picker, one for each part of the time, in the order the locale writes them. A wheel
// lists the values of its part that the input takes at any time. Each gives the time nearest the one shown that has
// that value and the same coarser parts, if the input takes one: an hour may move the minutes, a minute never the hour.
// The time shown is the one typed, else the value, else, in an empty field, the one nearest now.
function wheelsOf ({ field, native }: Picker) {
    const near = taken(native);
    const value = stamp(native.value);
    // text the field wrote may say less than the value it stands for
    const held = stamp(field.value === field.defaultValue ? native.value : typed(field.value, native) ?? native.value);
    // the wall clock's time of day, to the minute
    const at = isNaN(held) ? near(0, DAY - 1, wallClock(native).getTime() % DAY) || 0 : held;
    const write = writer(native, at);
    const parts = write(at);
    // how long a value of each part lasts, and how many it has
    const sizes: Record<string, [number, number]> = {
        dayPeriod: [12 * HOUR, 2], hour: [HOUR, parts.some(({ type }) => type === 'dayPeriod') ? 12 : 24], minute: [MINUTE, 60], second: [1000, 60]
    };
    return parts.flatMap(({ type }) => {
        if (!Object.hasOwn(sizes, type))
            return [];

        const [unit, count] = sizes[type];
        const turn = unit * count;
        const turns = Array.from({ length: DAY / turn }, (_, each) => each * turn);
        const partOf = (time: number) => Math.floor(time % turn / unit);
        const from = at - at % turn;
        const here = partOf(at);
        const options = Array.from({ length: count }, (_, part) => part)
            .filter(part => turns.some(start => !isNaN(near(start + part * unit, start + (part + 1) * unit - 1))))
            .map(part => {
                const to = at + (part - here) * unit;
                const gives = near(from + part * unit, from + (part + 1) * unit - 1, to);
                return {
                    part,
                    key: `${type}-${part}`,
                    text: write(to).find(each => each.type === type)?.value ?? '',
                    time: isNaN(gives) ? '' : iso(gives),
                    chosen: part === partOf(value)
                };
            });
        // it stands on the part of the time shown, or on the nearest it lists; one with nothing to list is no wheel
        const rest = options.reduce((best, { part }, index) => Math.abs(part - here) < Math.abs(options[best].part - here) ? index : best, 0);
        return options.length ? [{ type, options, rest }] : [];
    });
}

// what each calendar's wheels list, and the option each wheel stands on
const drawn = new WeakMap<Element, string>();
const rests = new WeakMap<Element, HTMLElement>();
// the wheels a hand is turning: one the script turns to its place gives no value as it comes to rest
const turned = new WeakSet<Element>();
// The browser writes min or max into its message its own way: Firefox as the attribute has it, Chromium on the clock of
// its interface, with that language's AM or PM.
const marks = halves(navigator.language).map(word => word.replace(/[^\p{L}\p{M}]/gu, '.')).join('|');

pickerField('time', {
    icon: 'i-clock',
    popup: 'listbox',
    parts (native, time) {
        const at = stamp(time) || 0;
        return writer(native, at)(at);
    },
    read: typed,
    bound: new RegExp(`(?:(?:${marks})\\s?)?\\d+(?:[:.]\\d+)+(?:\\s?(?:${marks}))?`, 'iu'),
    stays: true,
    // on the hours, if there are any
    home (time) {
        const hours = wheelsOf(time).find(({ type }) => type === 'hour');
        return hours?.options[hours.rest]?.key ?? '';
    },
    // Each wheel is a listbox of <time> options, named by its part in the page's words. The wheels are made anew only
    // when what they list changes, so that one being turned is left alone.
    draw (time) {
        const { id, field, native, calendar, cursor } = time;
        const lang = langOf(native);
        const words = new Intl.DisplayNames(lang, { type: 'dateTimeField' });
        const wheels = wheelsOf(time);
        const key = JSON.stringify([lang, wheels.map(({ type, options }) => [type, options.map(({ text }) => text)])]);
        // a wheel turns to its place, but stands in it when it is new or its picker opens (field.ts)
        const fresh = drawn.get(calendar) !== key || field.getAttribute('aria-expanded') !== 'true';
        if (drawn.get(calendar) !== key) {
            calendar.replaceChildren(...wheels.map(({ type, options }) => {
                const list = make('div', '', ...options.map(({ text }) => {
                    const option = make('time', '', text);
                    option.setAttribute('role', 'option');
                    return option;
                }));
                list.id = `${id}-${type}`;
                list.setAttribute('role', 'listbox');
                // the field keeps the focus: a wheel is no stop of its own, as a scrolling box would be
                list.tabIndex = -1;
                list.setAttribute('aria-label', words.of(type) ?? '');
                return list;
            }));
            drawn.set(calendar, key);
        }
        field.setAttribute('aria-controls', wheels.map(({ type }) => `${id}-${type}`).join(' '));

        return wheels.flatMap(({ type, options, rest }, at) => {
            const list = calendar.children[at];
            // the kit marks a cursor option only in a listbox that has the focus
            list.classList.toggle('focus', Boolean(cursor?.startsWith(type)));
            const cells = options.map(({ key, time, chosen }, index) => {
                const option = list.children[index] as HTMLTimeElement;
                option.dateTime = time;
                option.setAttribute('aria-selected', String(chosen));
                option.setAttribute('aria-disabled', String(!time));
                return [key, option] as const;
            });
            const [, on] = cells[rest];
            rests.set(list, on);
            turned.delete(list);
            list.scrollTo({ top: rest * on.offsetHeight, behavior: fresh ? 'instant' : 'auto' });
            return cells;
        });
    },
    // ↑ and ↓ turn the cursor's wheel to the next value that can be picked, Home and End to its first and last, and the
    // time follows at once; ← and → take the cursor to the wheel beside it
    move (time, cursor, event) {
        const option = document.getElementById(`${time.id}-${cursor}`);
        const list = option?.parentElement;
        if (!option || !list)
            return undefined;

        const wheels = [...time.calendar.children];
        const options = [...list.children];
        const free = (each: Element) => !isDisabled(each);
        const from = options.indexOf(option);
        const steps: Record<string, () => Element | undefined> = {
            ArrowUp: () => options.slice(0, from).findLast(free),
            ArrowDown: () => options.slice(from + 1).find(free),
            Home: () => options.find(free),
            End: () => options.findLast(free),
            ArrowLeft: () => rests.get(wheels[wheels.indexOf(list) - 1]),
            ArrowRight: () => rests.get(wheels[wheels.indexOf(list) + 1])
        };
        if (!Object.hasOwn(steps, event.key))
            return undefined;

        const to = steps[event.key]() ?? option;
        if (to.parentElement === list && to !== option)
            commit(time, to.closest('time')?.dateTime ?? '');
        // a cell's id ends with its key
        return to.id.slice(time.id.length + 1);
    }
});

// A wheel turned by hand comes to rest on a value: the one in its middle, or the nearest to it that can be picked,
// becomes the time's. A wheel left between values, or on one that can't be picked, goes back to its place.
const wheel = '.calendar[popover] > [role=listbox]';
for (const type of ['wheel', 'touchmove'] as const)
    on(type, wheel, HTMLElement, list => turned.add(list));
on('scrollend', wheel, HTMLElement, list => {
    const time = live(list.parentElement);
    const rest = rests.get(list);
    if (!time || !rest || !turned.delete(list) || !time.calendar.matches(':popover-open'))
        return;

    const options = [...list.children];
    const middle = list.scrollTop / rest.offsetHeight;
    const to = options.filter(each => !isDisabled(each))
        .reduce<Element | undefined>((best, each) => best && Math.abs(options.indexOf(best) - middle) <= Math.abs(options.indexOf(each) - middle) ? best : each, undefined);
    if (to && to !== rest) {
        commit(time, to.closest('time')?.dateTime ?? '');
        show(time);
    } else
        show(time, undefined, time.cursor);
}, true);
