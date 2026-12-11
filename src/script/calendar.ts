// A month drawn in a .calendar (README, Calendar), styled by calendar.css: in the page, a month view of the dated items
// written in it; in a popover, the picker of a date field (date.ts). An extra: the minimal builds leave them out.
import { upgrade, make } from './core.ts';
import { langOf, localeOf } from './locale.ts';

declare global {
    namespace Intl {
        // week data, which TypeScript's Intl types don't know yet
        interface Locale {
            getWeekInfo?: () => { firstDay: number };
        }
    }
}

// a day is an ISO date, reckoned in UTC so that no zone and no daylight saving moves it
export const utc = { timeZone: 'UTC', calendar: 'gregory' } as const;
export const dateOf = (day: string) => new Date(`${day}T00:00Z`);
// less its time, whatever the length of its year
export const dayOf = (date: Date) => date.toISOString().slice(0, -14);
export const today = () => dayOf(new Date(Date.now() - new Date().getTimezoneOffset() * 60_000));

// a day moved by months, held to the end of a shorter one, then by days
export function shift (day: string, days: number, months = 0) {
    const date = dateOf(day);
    const at = date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + months + 1);
    date.setUTCDate(0);
    date.setUTCDate(Math.min(at, date.getUTCDate()) + days);
    return dayOf(date);
}

// how far into its week a day is, the week starting where the locale starts it: on Monday where the browser can't tell
export function weekday (day: string, locale: string) {
    return (dateOf(day).getUTCDay() - (new Intl.Locale(locale).getWeekInfo?.().firstDay ?? 1) + 7) % 7;
}

// what each table was last drawn as
const drawn = new WeakMap<Element, string>();

// The month of a .calendar as a table.grid: a head of weekdays over whole weeks, each day a cell holding its <time>.
// The dated items of the calendar are put on their days, by the first <time datetime> of each. In a popover it is a picker:
// narrow heads, and always six weeks, so that it keeps its height from month to month; its lang and data-locale are
// those of its field. Returns the cells by day.
export function draw (calendar: HTMLElement, field: Element = calendar) {
    const picker = calendar.matches('[popover]');
    const { month = '' } = calendar.dataset;
    const first = `${/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : today().slice(0, 7)}-01`;
    const lang = langOf(field);
    const lead = weekday(first, localeOf(field));
    const from = shift(first, -lead);
    const weeks = picker ? 6 : Math.ceil((lead + dateOf(shift(first, -1, 1)).getUTCDate()) / 7);
    const items = calendar.querySelectorAll(':scope > :not(table, header), :scope > table td > :not(time)');
    let table = calendar.querySelector(':scope > table');
    if (!table) {
        table = make('table', 'grid');
        // under a header of the page's, as the picker's is under its own; the items follow
        const header = calendar.querySelector(':scope > header');
        if (header)
            header.after(table);
        else
            calendar.prepend(table);
    }

    const now = today();
    const key = [first, lang, from, weeks, now].join();
    if (drawn.get(table) !== key) {
        const name = (options: Intl.DateTimeFormatOptions) => {
            const format = new Intl.DateTimeFormat(lang, { ...utc, ...options });
            return (day: string) => format.format(dateOf(day));
        };
        const short = name({ weekday: picker ? 'narrow' : 'short' });
        const long = name({ weekday: 'long' });
        const week = Array.from({ length: 7 }, (_, at) => shift(from, at));
        table.replaceChildren(
            make('thead', '', make('tr', '', ...week.map(day => {
                const head = make('th', '', short(day));
                head.scope = 'col';
                head.abbr = long(day);
                return head;
            }))),
            make('tbody', '', ...Array.from({ length: weeks }, (_, row) => make('tr', '', ...week.map(weekday => {
                const day = shift(weekday, row * 7);
                // the weekday shows where the days stand in a list, not under the heads
                const time = make('time', '', ...picker ? [] : [make('small', '', short(day))], String(Number(day.slice(-2))));
                time.dateTime = day;
                const cell = make('td', '', time);
                cell.toggleAttribute('data-mtt-other', !day.startsWith(first.slice(0, 7)));
                if (day === now)
                    cell.setAttribute('aria-current', 'date');
                return cell;
            }))))
        );
        if (!picker)
            table.setAttribute('aria-label', name({ month: 'long', year: 'numeric' })(first));
        drawn.set(table, key);
    }

    const cells = new Map([...table.querySelectorAll('td')].map(cell => [cell.querySelector('time')?.dateTime ?? '', cell]));
    // an item with no day in these weeks waits after the table, unseen; one already on its day stays, focus and all
    for (const item of items) {
        const home = cells.get(item.querySelector('time[datetime]')?.getAttribute('datetime')?.slice(0, 10) ?? '') ?? calendar;
        if (item.parentElement !== home)
            home.append(item);
    }
    return cells;
}

upgrade('.calendar:not([popover])', HTMLElement, calendar => draw(calendar));
