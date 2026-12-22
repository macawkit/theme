// A date or time field (README, Calendar): data-dropdown on a date, time or datetime-local input puts a text field before
// it, which writes the value the locale's way, and a .calendar to pick it from; the input stays, hidden, as their value
// carrier. Each kind (date.ts, time.ts, datetime.ts) says how its value is written, read and drawn. An extra: the minimal
// builds leave it out.
import { upgrade, on, emit, make, isDisabled, writeAttr } from './core.ts';
import { anchors } from './guard.ts';
import { clearable, syncClear } from './clear.ts';
import { fieldFor, mirror } from './dropdown.ts';
import { intl, langOf, wordsOf } from './locale.ts';

export type Kind = {
    // the icon that leads the field
    icon: string,
    // what the calendar is to its field: a grid of days, or the listboxes of a time's wheels
    popup: 'grid' | 'listbox',
    // what the calendar holds from the start; id is for what the field controls
    frame: (id: string) => Node[],
    // a value as the field writes it, in parts; those of any value when given none
    parts: (native: HTMLInputElement, value: string) => Intl.DateTimeFormatPart[],
    // its parts are many: the placeholder names them in short
    brief?: boolean,
    // the value typed text names, if it names one
    read: (text: string, native: HTMLInputElement) => string | null,
    // the value in the browser's message about min or max, which is then rewritten the field's way
    bound?: RegExp,
    // the cell the arrow keys start on, by its key; none where there is nothing to pick, and the calendar then stays closed
    home: (picker: Picker) => string,
    // Draws the cells to pick from, the one keyed `at` among them when it is given, and returns them by key. A cell is
    // a <time> or holds one, whose datetime is the value the cell gives.
    draw: (picker: Picker, at?: string) => Iterable<readonly [string, HTMLElement]>,
    // the cell a key takes the cursor to; Enter, where it takes it nowhere, picks the cursor's cell and closes the calendar
    move: (picker: Picker, cursor: string, event: KeyboardEvent) => string | undefined,
    // a cell picked by the pointer leaves the calendar open: the wheels of a time are turned one after another, and a
    // day is followed by its time
    stays?: boolean
};

// a text field, the input it stands for, the calendar it opens, the id its cells' ids start with, their kind, and the
// cell the arrow keys are on once they are in the calendar
export type Picker = { id: string, field: HTMLInputElement, native: HTMLInputElement, calendar: HTMLElement, kind: Kind, cursor?: string };

// the field is before its input; a select's dropdown is before a select
const fields = 'input[role=combobox]:has(+ input[data-dropdown])';
// by any of the three
const pickers = new WeakMap<Element, Picker>();
let count = 0;

const write = ({ native, kind }: Picker, value: string) => kind.parts(native, value).map(part => part.value).join('');

export function pickerField (type: string, kind: Kind) {
    upgrade(`input[type=${type}][data-dropdown]`, HTMLInputElement, native => {
        let picker = pickers.get(native);
        if (!picker) {
            const id = `mtt-calendar-${++count}`;
            const calendar = make('div', 'calendar', ...kind.frame(id));
            const field = fieldFor(native, id, calendar);
            field.setAttribute('aria-haspopup', kind.popup);
            // the icon leads the field, as a chosen option's marker leads a combobox (picker.css)
            if (field.parentElement instanceof HTMLLabelElement) {
                const lead = make('i', `icon ${kind.icon}`);
                lead.dataset.mttLead = '';
                lead.setAttribute('aria-hidden', 'true');
                field.before(lead);
            }

            picker = { id, field, native, calendar, kind };
            for (const part of [field, native, calendar])
                pickers.set(part, picker);
        }

        const { field } = picker;
        const sample = kind.parts(native, '');
        mirror(field, native);
        field.readOnly = native.readOnly;
        field.required = native.required;
        // letters are typed only where a clock has its AM and PM
        field.inputMode = sample.some(({ type }) => type === 'dayPeriod') ? 'text' : 'numeric';
        if (!native.hasAttribute('placeholder')) {
            // what to type, in the page's words: day/month/year, Stunde:Minute
            const words = intl(Intl.DisplayNames, wordsOf(native), { type: 'dateTimeField', style: kind.brief ? 'narrow' : 'long' });
            field.placeholder = sample.map(({ type, value }) => type === 'literal' ? value : words.of(type)).join('');
        }
        // what is typed and not yet settled is the user's: a refresh leaves it
        if (field.value === field.defaultValue)
            sync(picker);
        // an open calendar follows what the page has changed, or closes where nothing is left to pick
        if (picker.calendar.matches(':popover-open'))
            if (live(field) && kind.home(picker))
                show(picker, undefined, picker.cursor);
            else
                collapse(picker);
    });
}

// the picker of a field or calendar that can be edited
export function live (part: Element | null) {
    const picker = part && pickers.get(part);
    return picker && !isDisabled(picker.field) && !picker.field.readOnly ? picker : undefined;
}

// The field shows what its input holds, and speaks for it: a hidden input can't show its own message. What is written
// is kept as the field's default, to tell typed text from it.
function sync (picker: Picker) {
    const { field, native, kind } = picker;
    const { rangeUnderflow, rangeOverflow } = native.validity;
    const bound = rangeUnderflow ? native.min : rangeOverflow ? native.max : '';
    field.value = field.defaultValue = native.value && write(picker, native.value);
    field.setCustomValidity(kind.bound && bound ? native.validationMessage.replace(kind.bound, write(picker, bound)) : native.validationMessage);
    syncClear(field);
}

// the input reports a new value itself, as if picked natively, and only when it changed
function commit (picker: Picker, value: string) {
    const { native } = picker;
    const before = native.value;
    native.value = value;
    sync(picker);
    if (native.value !== before) {
        emit(native, 'input');
        emit(native);
    }
}

// Typed text becomes the value as the field is left or Enter is pressed; text that names none gives way to the value
// held. Text the field wrote itself is left alone: the value may say more than it does (14:30:00 is written 14:30).
function settle (picker: Picker) {
    const { field, native, kind } = picker;
    if (field.value === field.defaultValue)
        return;

    const text = field.value.trim();
    const value = text === '' ? '' : kind.read(text, native);
    if (value === null)
        sync(picker);
    else
        commit(picker, value);
}

// the <time> a cell is or holds
const timeOf = (cell: Element) => cell.closest('time') ?? cell.querySelector('time');

// a cell picked gives its value
export const pick = (picker: Picker, cell: Element) => commit(picker, timeOf(cell)?.dateTime ?? '');

// The calendar shows its cells: around `at`, else around the cursor, else as they were. Each is named by its key, and
// the cursor is on one of them or on none. Only what changes is written: the arrows come here at each press.
export function show (picker: Picker, at?: string, cursor?: string) {
    const { id, field, native, calendar, kind } = picker;
    // the calendar is not in the field's label, which may set either
    const [lang, dir] = [langOf(native), field.matches(':dir(rtl)') ? 'rtl' : 'ltr'];
    if (calendar.lang !== lang)
        calendar.lang = lang;
    if (calendar.dir !== dir)
        calendar.dir = dir;
    picker.cursor = cursor;
    let on: Element | null = null;
    for (const [key, cell] of kind.draw(picker, at ?? cursor)) {
        if (cell.id !== `${id}-${key}`)
            cell.id = `${id}-${key}`;
        if (key === cursor)
            on = timeOf(cell);
    }
    const was = calendar.querySelector('time.focus');
    if (was !== on) {
        was?.classList.remove('focus');
        on?.classList.add('focus');
    }
    if (cursor)
        writeAttr(field, 'aria-activedescendant', `${id}-${cursor}`);
    else
        field.removeAttribute('aria-activedescendant');
}

// Opens on what is typed, else on the value, else on now; a manual popover, so a click on the field keeps it. It is
// drawn once it is open, as a wheel can only be turned to its place then, and the field is marked expanded after that,
// which tells a calendar being opened from one that is open.
function expand (picker: Picker, keyed = false) {
    const { field, calendar, kind } = picker;
    const home = kind.home(picker);
    if (!home)
        return;
    if (!calendar.matches(':popover-open'))
        calendar.showPopover({ source: field });
    show(picker, home, keyed ? home : undefined);
    field.setAttribute('aria-expanded', 'true');
}

// a calendar closed by any means leaves its field collapsed: by the guard, which only knows a calendar whose opening
// named its field, or here
function collapsed (picker?: Picker) {
    if (picker) {
        picker.cursor = undefined;
        picker.field.setAttribute('aria-expanded', 'false');
        picker.field.removeAttribute('aria-activedescendant');
    }
}

function collapse (picker: Picker) {
    if (picker.calendar.matches(':popover-open'))
        picker.calendar.hidePopover();
    collapsed(picker);
}

anchors('.calendar[popover]', calendar => collapsed(pickers.get(calendar)), { blur: true });

clearable(fields, {
    can: field => Boolean(live(field)?.native.value),
    clear (field) {
        const picker = live(field);
        if (picker) {
            commit(picker, '');
            collapse(picker);
            field.focus();
        }
    },
    // after the input, which must stay next to the field
    after: field => pickers.get(field)?.native ?? field
});

on('keydown', fields, HTMLInputElement, (field, event) => {
    const picker = live(field);
    if (!picker)
        return;

    const { id, calendar, kind, cursor } = picker;
    const to = cursor && kind.move(picker, cursor, event);
    if (event.key === 'Escape' && calendar.matches(':popover-open')) {
        event.preventDefault();
        collapse(picker);
    } else if (to) {
        event.preventDefault();
        show(picker, undefined, to);
    } else if (event.key === 'Enter') {
        // the cursor's cell is picked in place of submitting, if it can be; without one, typed text is settled before
        // the form checks it
        const cell = cursor && document.getElementById(`${id}-${cursor}`);
        if (cursor)
            event.preventDefault();
        if (cell && !isDisabled(cell))
            pick(picker, cell);
        else
            settle(picker);
        collapse(picker);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        // the arrows are the caret's until one of these two takes them into the calendar
        event.preventDefault();
        expand(picker, true);
    }
});

// typing takes the arrows back to the caret, and the calendar follows what is typed
on('input', fields, HTMLInputElement, field => {
    const picker = live(field);
    if (!picker)
        return;

    field.setCustomValidity('');
    if (picker.calendar.matches(':popover-open'))
        show(picker, picker.kind.read(field.value, picker.native) ?? undefined);
});

// so does a click, which opens a closed calendar
on('click', fields, HTMLInputElement, field => {
    const picker = live(field);
    if (picker?.calendar.matches(':popover-open'))
        show(picker);
    else if (picker)
        expand(picker);
});

on('focusout', fields, HTMLInputElement, field => {
    const picker = pickers.get(field);
    if (picker) {
        settle(picker);
        collapse(picker);
    }
});

// what is typed is the field's own business: only the input it stands for reports a change
document.addEventListener('change', event => {
    if (event.isTrusted && event.target instanceof Element && pickers.get(event.target)?.field === event.target)
        event.stopImmediatePropagation();
}, true);

// the focus stays in the field
on('mousedown', '.calendar[popover]', HTMLElement, (_calendar, event) => event.preventDefault());

on('click', '.calendar[popover] :is(td, [role=option]):not([aria-disabled=true])', HTMLElement, cell => {
    const picker = live(cell.closest('.calendar'));
    if (picker) {
        pick(picker, cell);
        if (picker.kind.stays)
            show(picker);
        else
            collapse(picker);
    }
});
