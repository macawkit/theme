// A date and time field (README, Calendar): the field (field.ts) of <input type="datetime-local" data-dropdown>, which
// writes the date (date.ts) and then the time (time.ts) as their own fields do, and picks them from the month and the
// wheels side by side. An extra: the minimal builds leave it out.
import { isDisabled, make } from './core.ts';
import { wallClock } from './locale.ts';
import { dateOf, dayOf } from './calendar.ts';
import { pickerField, pick, type Picker } from './field.ts';
import { dayBound, dayParts, drawDays, monthFrame, moveDay, readDay } from './date.ts';
import { DAY, drawWheels, held, hourOf, into, readTime, stamp, taken, timeBound, timeParts, turnWheel, valueOf } from './time.ts';

const [FIRST, LAST] = ['0001-01-01T00:00', '9999-12-31T23:59:59.999'].map(stamp);
const dayAt = (at: number) => dayOf(new Date(at));
// the cells of the month are keyed by their days, those of the wheels by a part of the time
const isDay = (key = '') => /^\d/.test(key);

// a day at the time the input takes on it that is nearest a time of day; NaN where it takes none
function onDay (native: HTMLInputElement, day: string, time: number) {
    const from = dateOf(day).getTime();
    return taken(native, from).near(from + time);
}

// What the month and the wheels show: the date and time held, else, in an empty field or on a day with no time to take,
// the nearest there is to that or to now; NaN where the input takes none at all.
function shown (moment: Picker) {
    const { native } = moment;
    const at = held(moment);
    return isNaN(at) || isNaN(onDay(native, dayAt(at), 0))
        ? taken(native, FIRST, LAST).near(isNaN(at) ? wallClock(native).getTime() : at)
        : at;
}

// Typed text is a date, then a time, each as its own field reads it, with a space or a comma between them or the T of a
// value (2026-12-25T14:30); digits typed in one run are cut so too (251220261430, 2512261430). A date alone takes the
// time of the value, else the one nearest now, as a day picked does.
function typed (text: string, native: HTMLInputElement) {
    const [, date = '', rest = ''] = /^\D*(\d{8}|\d{6}|\d+\D+\d+\D+\d+)(?!\d)(.*)$/.exec(text.trim().replace(/^(\d{8}|\d{6})(\d{4}|\d{6})$/, '$1 $2')) ?? [];
    const day = readDay(date, native);
    if (!day)
        return null;

    // less what the locale writes after a date
    const { type, value } = dayParts(native, day).at(-1)!;
    const after = type === 'literal' && rest.startsWith(value) ? rest.slice(value.length) : rest;
    if (after.trim()) {
        const time = /^([\s,]|T\d)/i.test(after) ? readTime(after.replace(/^T/i, ''), native) : null;
        return time && `${day}T${time}`;
    }
    const was = stamp(native.value);
    const time = into(isNaN(was) ? wallClock(native).getTime() : was, DAY);
    const at = onDay(native, day, time);
    return valueOf(native, isNaN(at) ? dateOf(day).getTime() + time : at);
}

pickerField('datetime-local', {
    icon: 'i-calendar',
    popup: 'grid',
    frame: id => [...monthFrame(id), make('div')],
    parts: (native, value) => [...dayParts(native, value.slice(0, 10)), { type: 'literal', value: ' ' }, ...timeParts(native, value)],
    brief: true,
    read: typed,
    bound: new RegExp(`${dayBound.source}\\W{1,3}?T?${timeBound}`, 'iu'),
    stays: true,
    // on the day shown
    home (moment) {
        const at = shown(moment);
        return isNaN(at) ? '' : dayAt(at);
    },
    // Each day gives itself at the time shown, or at the nearest it has. The month is turned by the cursor and by its own
    // buttons, else it stays for as long as the day shown is in it.
    draw (moment, at) {
        const { id, native } = moment;
        const now = shown(moment);
        if (isNaN(now))
            return [];

        const day = dayAt(now);
        const time = into(now, DAY);
        const month = isDay(at) ? at : document.getElementById(`${id}-${day}`) ? undefined : day;
        const days = drawDays(moment, month, each => {
            const gives = onDay(native, each, time);
            return isNaN(gives) ? '' : valueOf(native, gives);
        }, native.step, time);
        return [...days, ...drawWheels(moment, now)];
    },
    // Enter on a day picks it and goes on to the hours. The month is beside the first wheel, or, in a page written from the
    // right, the last: the arrow that leads off that wheel goes back to the day shown.
    move (moment, cursor, event) {
        const { id, field, native } = moment;
        if (!isDay(cursor)) {
            const to = turnWheel(moment, cursor, event);
            return to === cursor && event.key === (field.matches(':dir(rtl)') ? 'ArrowRight' : 'ArrowLeft') ? dayAt(shown(moment)) : to;
        }
        if (event.key !== 'Enter')
            return moveDay(moment, cursor, event);

        const cell = document.getElementById(`${id}-${cursor}`);
        if (!cell || isDisabled(cell))
            return undefined;
        pick(moment, cell);
        return hourOf(native, shown(moment));
    }
});
