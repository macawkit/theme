// A date field (README, Calendar): <input type="date" data-dropdown> gets a text field that writes the date the locale's
// way and a .calendar to pick it from, and stays, hidden, as their value carrier. An extra: the minimal builds leave it out.
import { upgrade, on, emit, make, isDisabled } from './core.ts';
import { anchors } from './guard.ts';
import { clearable, syncClear } from './clear.ts';
import { fieldFor } from './combobox.ts';
import { langOf, localeOf } from './locale.ts';
import { utc, dateOf, dayOf, shift, today, weekday, draw } from './calendar.ts';

// a text field, the date input it stands for and the calendar it opens
type DateField = { field: HTMLInputElement, native: HTMLInputElement, calendar: HTMLElement };

const fields = 'input[role=combobox][aria-haspopup=grid]';
// by any of the three
const dates = new WeakMap<Element, DateField>();
let count = 0;

// the locale's date in digits a field can read back
function numeric (locale: string) {
    return new Intl.DateTimeFormat(locale, { ...utc, numberingSystem: 'latn', day: '2-digit', month: '2-digit', year: 'numeric' });
}

// Typed text is its runs of digits, in the order the locale writes a date. A year of four digits typed first is a year
// in any locale (2026-12-25), one of two is the nearest such year, and digits typed in one run are cut as the locale
// writes them (25122026, 251226). A day its month doesn't have names no date, and neither does the year 0, which a date
// input doesn't take.
function typed (text: string, locale: string) {
    const order = numeric(locale).formatToParts(0).flatMap(({ type }) => type === 'literal' ? [] : [type]);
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

function dateField (native: HTMLInputElement) {
    let date = dates.get(native);
    if (!date) {
        const id = `mtt-calendar-${++count}`;
        // previous and next are named by the months they lead to, and the grid by the one shown: no words of the kit's own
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
        const calendar = make('div', 'calendar', make('header', '', step('left'), title, step('right')), table);

        const field = fieldFor(native, id, calendar);
        field.inputMode = 'numeric';
        field.setAttribute('aria-haspopup', 'grid');
        // the calendar icon leads the field, as a chosen option's marker leads a combobox (picker.css)
        if (field.parentElement instanceof HTMLLabelElement) {
            const lead = make('i', 'icon i-calendar');
            lead.dataset.mttLead = '';
            lead.setAttribute('aria-hidden', 'true');
            field.before(lead);
        }

        date = { field, native, calendar };
        for (const part of [field, native, calendar])
            dates.set(part, date);
    }

    const { field } = date;
    field.disabled = native.disabled;
    field.readOnly = native.readOnly;
    field.required = native.required;
    if (!native.hasAttribute('placeholder')) {
        // the order to type in, in the page's words: day/month/year, Tag.Monat.Jahr
        const words = new Intl.DisplayNames(langOf(native), { type: 'dateTimeField' });
        field.placeholder = numeric(localeOf(native)).formatToParts(0)
            .map(({ type, value }) => type === 'day' || type === 'month' || type === 'year' ? words.of(type) : value).join('');
    }
    // what is typed and not yet settled is the user's: a refresh leaves it
    if (field.value === field.defaultValue)
        sync(date);
}

// the date of a field or calendar that can be edited
function live (part: Element | null) {
    const date = part && dates.get(part);
    return date && !isDisabled(date.field) && !date.field.readOnly ? date : undefined;
}

// The field shows what its date input holds, and speaks for it: a hidden input can't show its own message. The browser
// writes min or max into that message its own way, so the date in it is rewritten the field's way. The year is written
// in full, as 0099 is not 1999, and what is written is kept as the field's default, to tell typed text from it.
function sync ({ field, native }: DateField) {
    const write = (day: string) => numeric(localeOf(native)).formatToParts(dateOf(day))
        .map(({ type, value }) => type === 'year' ? value.padStart(4, '0') : value).join('');
    const { rangeUnderflow, rangeOverflow } = native.validity;
    const bound = rangeUnderflow ? native.min : rangeOverflow ? native.max : '';
    field.value = field.defaultValue = native.value ? write(native.value) : '';
    field.setCustomValidity(bound ? native.validationMessage.replace(/\d+(\D{1,2}\d+){2}/, write(bound)) : native.validationMessage);
    syncClear(field);
}

// the date input reports a new value itself, as if picked natively, and only when it changed
function commit (date: DateField, day: string) {
    const { native } = date;
    const before = native.value;
    native.value = day;
    sync(date);
    if (native.value !== before) {
        emit(native, 'input');
        emit(native);
    }
}

// typed text becomes the value as the field is left or Enter is pressed; text that names no date gives way to the value held
function settle (date: DateField) {
    const text = date.field.value.trim();
    const day = text === '' ? '' : typed(text, localeOf(date.native));
    if (day === null)
        sync(date);
    else
        commit(date, day);
}

// a day held within min and max, or the years a date input takes
function within ({ native }: DateField, day: string) {
    const [min, max] = [[native.min, '0001-01-01'], [native.max, '9999-12-31']].map(([bound, end]) => /^\d{4}-\d\d-\d\d$/.test(bound) ? bound : end);
    const at = dateOf(day);
    return at < dateOf(min) ? min : at > dateOf(max) ? max : day;
}

const monthOf = ({ calendar }: DateField) => calendar.dataset.month ?? today().slice(0, 7);
// the day the arrow keys are on, once they are in the grid
const cursorOf = ({ field }: DateField) => field.getAttribute('aria-activedescendant')?.slice(-10);

// the picker shows a month: the chosen day, the days min and max leave out, and the cursor
function show (date: DateField, month: string, cursor?: string) {
    const { field, native, calendar } = date;
    const lang = langOf(native);
    const months = new Intl.DateTimeFormat(lang, { ...utc, month: 'long', year: 'numeric' });
    const days = new Intl.DateTimeFormat(lang, { ...utc, dateStyle: 'full' });
    const first = `${month}-01`;
    const [prev, title, next] = calendar.querySelectorAll(':scope > header > *');
    const id = field.getAttribute('aria-controls');
    calendar.dataset.month = month;
    // the calendar is not in the field's label, which may set either
    calendar.lang = lang;
    calendar.dir = field.matches(':dir(rtl)') ? 'rtl' : 'ltr';
    title.textContent = months.format(dateOf(first));
    // a step that min or max rules out is aria-disabled: a press on a disabled button would take the focus from the field
    for (const [button, to] of [[prev, shift(first, -1)], [next, shift(first, 0, 1)]] as const) {
        button.setAttribute('aria-label', months.format(dateOf(to)));
        button.setAttribute('aria-disabled', String(within(date, to) !== to));
    }

    for (const [day, cell] of draw(calendar, native)) {
        if (!cell.id) {
            cell.id = `${id}-${day}`;
            cell.setAttribute('role', 'gridcell');
            cell.setAttribute('aria-label', days.format(dateOf(day)));
        }
        cell.setAttribute('aria-selected', String(day === native.value));
        cell.setAttribute('aria-disabled', String(within(date, day) !== day));
        cell.querySelector('time')?.classList.toggle('focus', day === cursor);
    }
    if (cursor)
        field.setAttribute('aria-activedescendant', `${id}-${cursor}`);
    else
        field.removeAttribute('aria-activedescendant');
}

// opens on the month of what is typed, else of the value, else of today; a manual popover, so a click on the field keeps it
function expand (date: DateField, cursor = false) {
    const { field, native, calendar } = date;
    const day = within(date, typed(field.value, localeOf(native)) ?? (native.value || today()));
    show(date, day.slice(0, 7), cursor ? day : undefined);
    field.setAttribute('aria-expanded', 'true');
    if (!calendar.matches(':popover-open'))
        calendar.showPopover({ source: field });
}

// a calendar closed by any means leaves its field collapsed: by the guard, which only knows a calendar whose opening
// named its field, or here
function collapsed (field?: Element) {
    field?.setAttribute('aria-expanded', 'false');
    field?.removeAttribute('aria-activedescendant');
}

function collapse ({ field, calendar }: DateField) {
    if (calendar.matches(':popover-open'))
        calendar.hidePopover();
    collapsed(field);
}

anchors('.calendar[popover]', calendar => collapsed(dates.get(calendar)?.field));

upgrade('input[type=date][data-dropdown]', HTMLInputElement, dateField);

clearable(fields, {
    can: field => Boolean(live(field)?.native.value),
    clear (field) {
        const date = live(field);
        if (date) {
            commit(date, '');
            collapse(date);
            field.focus();
        }
    },
    // after the date input, which must stay next to the field
    after: field => dates.get(field)?.native ?? field
});

on('keydown', fields, HTMLInputElement, (field, event) => {
    const date = live(field);
    if (!date)
        return;

    const cursor = cursorOf(date);
    const turn = field.matches(':dir(rtl)') ? -1 : 1;
    const into = cursor ? weekday(cursor, localeOf(date.native)) : 0;
    // by days and by months; Home and End run to the ends of the week
    const steps: Record<string, [number, number?]> = {
        ArrowLeft: [-turn], ArrowRight: [turn], ArrowUp: [-7], ArrowDown: [7], Home: [-into], End: [6 - into],
        PageUp: [0, event.shiftKey ? -12 : -1], PageDown: [0, event.shiftKey ? 12 : 1]
    };
    const step = Object.hasOwn(steps, event.key) ? steps[event.key] : undefined;

    if (event.key === 'Escape' && date.calendar.matches(':popover-open')) {
        event.preventDefault();
        collapse(date);
    } else if (event.key === 'Enter') {
        // a cursor day is chosen in place of submitting; typed text is settled before the form checks it
        if (cursor) {
            event.preventDefault();
            commit(date, cursor);
        } else
            settle(date);
        collapse(date);
    } else if (cursor && step) {
        event.preventDefault();
        const day = within(date, shift(cursor, ...step));
        show(date, day.slice(0, 7), day);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        // the arrows are the caret's until one of these two takes them into the grid
        event.preventDefault();
        expand(date, true);
    }
});

// typing takes the arrows back to the caret, and the month shown follows what is typed
on('input', fields, HTMLInputElement, field => {
    const date = live(field);
    if (!date)
        return;

    field.setCustomValidity('');
    if (date.calendar.matches(':popover-open'))
        show(date, typed(field.value, localeOf(date.native))?.slice(0, 7) ?? monthOf(date));
});

// so does a click, which opens a closed calendar
on('click', fields, HTMLInputElement, field => {
    const date = live(field);
    if (date?.calendar.matches(':popover-open'))
        show(date, monthOf(date));
    else if (date)
        expand(date);
});

on('focusout', fields, HTMLInputElement, field => {
    const date = dates.get(field);
    if (date) {
        settle(date);
        collapse(date);
    }
});

// what is typed is the field's own business: only the date input reports a change
document.addEventListener('change', event => {
    if (event.isTrusted && event.target instanceof Element && dates.get(event.target)?.field === event.target)
        event.stopImmediatePropagation();
}, true);

// the focus stays in the field
on('mousedown', '.calendar[popover]', HTMLElement, (_calendar, event) => event.preventDefault());

on('click', '.calendar[popover] td:not([aria-disabled=true])', HTMLElement, cell => {
    const date = live(cell.closest('.calendar'));
    if (date) {
        commit(date, cell.querySelector('time')?.dateTime ?? '');
        collapse(date);
    }
});

// the first of the two buttons steps back
on('click', '.calendar[popover] > header > button:not([aria-disabled=true])', HTMLButtonElement, button => {
    const date = live(button.closest('.calendar'));
    if (date)
        show(date, shift(`${monthOf(date)}-01`, 0, button.nextElementSibling ? -1 : 1).slice(0, 7));
});
