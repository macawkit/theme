// A date field (README, Calendar): the field (field.ts) of <input type="date" data-dropdown>, which writes the date
// in digits, in the locale's order, and picks it from a month drawn by calendar.ts. A date and time field (datetime.ts)
// shares it all. An extra: the minimal builds leave it out.
import { on, make, writeAttr } from './core.ts';
import { intl, localeOf, wordsOf } from './locale.ts';
import { utc, dateOf, dayOf, shift, today, weekday, draw } from './calendar.ts';
import { pickerField, live, show, type Picker } from './field.ts';

// the locale's date in digits a field can read back
function numeric (locale: string) {
    return intl(Intl.DateTimeFormat, locale, { ...utc, numberingSystem: 'latn', day: '2-digit', month: '2-digit', year: 'numeric' });
}

// a day as the field writes it, or any day when given none; the year is written in full, as 0099 is not 1999
export const dayParts = (native: HTMLInputElement, day: string) => numeric(localeOf(native)).formatToParts(day ? dateOf(day) : 0)
    .map(part => part.type === 'year' ? { ...part, value: part.value.padStart(4, '0') } : part);

// the browser writes min or max into its message its own way
export const dayBound = /\d+(\D{1,2}\d+){2}/;

// Typed text is its runs of digits, in the order the locale writes a date. A year of four digits typed first is a year
// in any locale (2026-12-25), one of two is the nearest such year, and digits typed in one run are cut as the locale
// writes them (25122026, 251226). A day its month doesn't have names no date, and neither does the year 0, which a date
// input doesn't take.
export function readDay (text: string, native: HTMLInputElement) {
    const order = numeric(localeOf(native)).formatToParts(0).flatMap(({ type }) => type === 'literal' ? [] : [type]);
    let runs: string[] = text.match(/\d+/g) ?? [];
    const [run] = runs;
    if (runs.length === 1 && (run.length === 6 || run.length === 8)) {
        let at = 0;
        runs = order.map(type => run.slice(at, at += type === 'year' ? run.length - 4 : 2));
    }
    if (runs.length !== 3)
        return null;

    const { year, month, day } = Object.fromEntries((runs[0].length === 4 ? ['year', 'month', 'day'] : order).map((type, at) => [type, runs[at]]));
    const from = new Date().getFullYear() - 50;
    const full = year.length < 3 ? from + (Number(year) - from % 100 + 100) % 100 : year;
    const iso = `${String(full).padStart(4, '0')}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
    // V8 rolls 31 February over where others refuse it
    const date = dateOf(iso);
    return iso >= '0001' && !isNaN(date.getTime()) && dayOf(date) === iso ? iso : null;
}

// a day held within the days of min and max, which may come with a time, or within the years a date input takes
function within ({ native }: Picker, day: string) {
    const [min, max] = [[native.min, '0001-01-01'], [native.max, '9999-12-31']].map(([bound, end]) => /^\d{4}-\d\d-\d\d(?![^T ])/.test(bound) ? bound.slice(0, 10) : end);
    const at = dateOf(day);
    return at < dateOf(min) ? min : at > dateOf(max) ? max : day;
}

// a date's step counts days, from min, else from the value the input was written with
function stepped ({ min, defaultValue, step }: HTMLInputElement, day: string) {
    const [from = 0] = [min, defaultValue].map(date => dateOf(date).getTime()).filter(at => !isNaN(at));
    return (dateOf(day).getTime() - from) / 864e5 % (Math.round(Number(step)) || 1) === 0;
}

const monthOf = ({ calendar, native }: Picker) => calendar.dataset.month ?? today(native).slice(0, 7);

// what the cells of each month drawn were last told
const told = new WeakMap<object, string>();

// a picker's month: previous and next are named by the months they lead to, and the grid by the one shown, with no words
// of the kit's own
export function monthFrame (id: string) {
    const step = (icon: string) => {
        const button = make('button', 'ghost small', make('i', `icon i-chevron-${icon}`));
        button.type = 'button';
        button.tabIndex = -1;
        return button;
    };
    const title = make('strong');
    title.id = `${id}-month`;
    const table = make('table', 'grid');
    table.id = id;
    table.setAttribute('role', 'grid');
    table.setAttribute('aria-labelledby', title.id);
    return [make('header', '', step('left'), title, step('right')), table];
}

// A day's month, else the month shown: the chosen day and the days min, max and step leave out. The same cells
// (calendar.ts) with the same to tell are left as they are, which is every move of the cursor within a month. `gives` is the
// value a day gives, or none where it can't be picked, and `known` what that value follows from.
export function drawDays (date: Picker, at?: string, gives = (day: string) => day, ...known: unknown[]) {
    const { native, calendar } = date;
    const lang = wordsOf(native);
    const first = `${at?.slice(0, 7) ?? monthOf(date)}-01`;
    if (calendar.dataset.month !== first.slice(0, 7))
        calendar.dataset.month = first.slice(0, 7);
    const cells = draw(calendar, native);
    const key = JSON.stringify([lang, native.min, native.max, native.value, ...known]);
    if (told.get(cells) === key)
        return cells;

    told.set(cells, key);
    const months = intl(Intl.DateTimeFormat, lang, { ...utc, month: 'long', year: 'numeric' });
    const days = intl(Intl.DateTimeFormat, lang, { ...utc, dateStyle: 'full' });
    const [prev, title, next] = calendar.querySelectorAll(':scope > header > *');
    title.textContent = months.format(dateOf(first));
    // a step that min or max rules out is aria-disabled: a press on a disabled button would take the focus from the field
    for (const [button, to] of [[prev, shift(first, -1)], [next, shift(first, 0, 1)]] as const) {
        writeAttr(button, 'aria-label', months.format(dateOf(to)));
        writeAttr(button, 'aria-disabled', String(within(date, to) !== to));
    }

    // only what differs is written: a new value, min or max changes a few days of the month
    for (const [day, cell] of cells) {
        writeAttr(cell, 'role', 'gridcell');
        writeAttr(cell, 'aria-label', days.format(dateOf(day)));
        const value = within(date, day) === day ? gives(day) : '';
        writeAttr(cell.children[0], 'datetime', value || day);
        writeAttr(cell, 'aria-selected', String(day === native.value.slice(0, 10)));
        writeAttr(cell, 'aria-disabled', String(!value));
    }
    return cells;
}

// by days and by months; Home and End run to the ends of the week
export function moveDay (date: Picker, cursor: string, event: KeyboardEvent) {
    const turn = date.field.matches(':dir(rtl)') ? -1 : 1;
    const into = weekday(cursor, localeOf(date.native));
    const steps: Record<string, [number, number?]> = {
        ArrowLeft: [-turn], ArrowRight: [turn], ArrowUp: [-7], ArrowDown: [7], Home: [-into], End: [6 - into],
        PageUp: [0, event.shiftKey ? -12 : -1], PageDown: [0, event.shiftKey ? 12 : 1]
    };
    return Object.hasOwn(steps, event.key) ? within(date, shift(cursor, ...steps[event.key])) : undefined;
}

pickerField('date', {
    icon: 'i-calendar',
    popup: 'grid',
    frame: monthFrame,
    parts: dayParts,
    read: readDay,
    bound: dayBound,
    // the day typed, else the value, else today
    home: date => within(date, readDay(date.field.value, date.native) ?? (date.native.value || today(date.native))),
    draw: (date, at) => drawDays(date, at, day => stepped(date.native, day) ? day : '', date.native.step),
    move: moveDay
});

// the first of the two buttons steps back
on('click', '.calendar[popover] > header > button:not([aria-disabled=true])', HTMLButtonElement, button => {
    const date = live(button.closest('.calendar'));
    if (date)
        show(date, shift(`${monthOf(date)}-01`, 0, button.nextElementSibling ? -1 : 1));
});
