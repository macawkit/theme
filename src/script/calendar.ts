// A month drawn in a .calendar (README, Calendar), styled by calendar.css: in the page, a month view of the dated items
// written in it; in a popover, the picker of a date field (date.ts). An extra: the minimal builds leave them out.
import { upgrade, make, numberAttr } from './core.ts';
import { anchors } from './guard.ts';
import { intl, localeOf, wallClock, wordsOf } from './locale.ts';

declare global {
    namespace Intl {
        // week data, which TypeScript's Intl types don't know yet: Safari before 18.4 has it as a getter
        interface Locale {
            getWeekInfo?: () => { firstDay: number };
            weekInfo?: { firstDay: number };
        }
    }
}

// a day is an ISO date, reckoned in UTC so that no zone and no daylight saving moves it
export const utc = { timeZone: 'UTC', calendar: 'gregory' } as const;
export const dateOf = (day: string) => new Date(`${day}T00:00Z`);
// less its time, whatever the length of its year
export const dayOf = (date: Date) => date.toISOString().slice(0, -14);
// today where the user is (locale.ts)
export const today = (element: Element) => dayOf(wallClock(element));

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

// the days as a tag's fw names them, from Sunday as getUTCDay() counts
const weekdays = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

// How far into its week a day is, the week starting where the locale starts it: on the day its tag names (fw), which
// any browser reads so, else on the browser's day for it, else on Monday where the browser can't tell.
export function weekday (day: string, locale: string) {
    // the u extension's keywords, before any private use (x)
    const named = weekdays.indexOf(/-u-(?:\w+-)*?fw-(\w+)/.exec(locale.split('-x-')[0])?.[1] ?? '');
    const told = intl(Intl.Locale, locale);
    const first = named < 0 ? (told.getWeekInfo?.() ?? told.weekInfo)?.firstDay ?? 1 : named;
    return (dateOf(day).getUTCDay() - first + 7) % 7;
}

// what each table was last drawn as, and its cells by day
const drawn = new WeakMap<Element, { key: string, cells: Map<string, HTMLTableCellElement> }>();

// the button and the popover of a full day, and the items a day holds, from its cell: those in it, then those in that popover
const more = ':scope > [data-mtt-more]', rest = `${more} + [popover]`;
const held = `:scope > :not(time, [data-mtt-more], [data-mtt-more] + [popover]), ${rest} > :not(header)`;

// The month of a .calendar as a table.grid: a head of weekdays over whole weeks, each day a cell holding its <time>.
// The dated items of the calendar are put on their days, by the first <time datetime> of each. In a popover it is a picker:
// narrow heads, and always six weeks, so that it keeps its height from month to month; its lang and data-locale are
// those of its field. In the page, data-day-href makes a link of each day, and a day holds data-items items at most:
// the rest of a fuller one wait in a popover, behind a button that takes the last line. Returns the cells by day, the
// same ones for as long as the table stays as it was drawn.
export function draw (calendar: HTMLElement, field: Element = calendar) {
    const picker = calendar.matches('[popover]');
    const { month = '' } = calendar.dataset;
    // a picker's days are picked, never followed
    const href = picker ? '' : calendar.dataset.dayHref ?? '';
    const now = today(field);
    const first = `${/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : now.slice(0, 7)}-01`;
    const lang = wordsOf(field);
    const lead = weekday(first, localeOf(field));
    const from = shift(first, -lead);
    const weeks = picker ? 6 : Math.ceil((lead + dateOf(shift(first, -1, 1)).getUTCDate()) / 7);
    // every item: those not on a day, then those the days hold; a picker holds none
    const items = picker ? [] : calendar.querySelectorAll(`:scope > :not(table, header), ${held.replaceAll(':scope', ':scope > table td')}`);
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

    const key = [first, lang, from, weeks, now, href].join();
    const name = (options: Intl.DateTimeFormatOptions) => {
        const format = intl(Intl.DateTimeFormat, lang, { ...utc, ...options });
        return (day: string) => format.format(dateOf(day));
    };
    // a day in full, and its link
    let full: ReturnType<typeof name> | undefined;
    const date = (day: string) => (full ??= name({ dateStyle: 'full' }))(day);
    const link = (day: string, ...face: (Node | string)[]) => {
        const anchor = make('a', '', ...face);
        anchor.href = href.replaceAll('{date}', day);
        return anchor;
    };
    // named by what it shows, so that a spoken name finds it, and described by the day in full, which the number alone
    // doesn't say
    const described = <E extends Element>(element: E, day: string) => {
        element.setAttribute('aria-description', date(day));
        return element;
    };
    const kept = drawn.get(table);
    let cells = kept?.key === key ? kept.cells : undefined;
    if (!cells) {
        const short = name({ weekday: picker ? 'narrow' : 'short' });
        const long = name({ weekday: 'long' });
        const week = Array.from({ length: 7 }, (_, at) => shift(from, at));
        cells = new Map();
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
                const face = [...picker ? [] : [make('small', '', short(day))], String(Number(day.slice(-2)))];
                const time = make('time', '', ...href ? [described(link(day, ...face), day)] : face);
                time.dateTime = day;
                const cell = make('td', '', time);
                cell.toggleAttribute('data-mtt-other', !day.startsWith(first.slice(0, 7)));
                if (day === now)
                    cell.setAttribute('aria-current', 'date');
                cells!.set(day, cell);
                return cell;
            }))))
        );
        if (!picker)
            table.setAttribute('aria-label', name({ month: 'long', year: 'numeric' })(first));
        drawn.set(table, { key, cells });
    }
    if (picker)
        return cells;

    // an item with no day in these weeks waits after the table, unseen; one already on its day stays, focus and all
    for (const item of items) {
        const cell = cells.get(item.querySelector('time[datetime]')?.getAttribute('datetime')?.slice(0, 10) ?? '');
        if (cell ? item.closest('td') !== cell : item.parentElement !== calendar)
            (cell?.querySelector(':scope > [popover]') ?? cell ?? calendar).append(item);
    }

    // today stays in an agenda when it is free, its <time> saying the calendar's data-empty (calendar.css)
    const { empty } = calendar.dataset;
    const mark = cells.get(now)?.querySelector(':scope > time');
    if (empty)
        mark?.setAttribute('data-empty', empty);
    else
        mark?.removeAttribute('data-empty');

    // a day with more items than data-items shows one fewer, then the button of a popover that holds the rest under the
    // day's name; where a day changed, only the items that are out of place move
    const most = calendar.dataset.items === 'all' ? Infinity : Math.max(Math.floor(numberAttr(calendar, 'data-items', 3)), 1);
    for (const [day, cell] of cells) {
        const all = [...cell.querySelectorAll(held)];
        const shown = all.length > most ? most - 1 : all.length;
        let panel = cell.querySelector<HTMLElement>(rest);
        if (!panel && shown < all.length) {
            const button = described(make('button', 'alt small'), day);
            button.type = 'button';
            button.toggleAttribute('data-mtt-more', true);
            panel = make('div', '', make('header', '', make('strong', '', href ? link(day, date(day)) : date(day))));
            panel.popover = 'auto';
            button.popoverTargetElement = panel;
            cell.append(button, panel);
        }
        const button = cell.querySelector(more);
        button?.before(...all.slice(0, shown).filter(item => item.parentElement === panel));
        panel?.firstElementChild?.after(...all.slice(shown).filter(item => item.parentElement === cell));
        if (button && shown < all.length)
            button.textContent = (calendar.dataset.more || '+{n}').replaceAll('{n}', intl(Intl.NumberFormat, lang).format(all.length - shown));
        else {
            button?.remove();
            panel?.remove();
        }
    }
    return cells;
}

// the popover of a day closes when its button goes, as the month becomes an agenda
anchors('.calendar td > [popover]');

upgrade('.calendar:not([popover])', HTMLElement, calendar => draw(calendar));
