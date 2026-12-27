// The bars of a spark, and meters and share bars where CSS can't read their attributes: the marks every build draws,
// styled by marks.css.
import { upgrade, number, numberAttr, fraction } from './core.ts';

// the entries of a data-values as written and as values: an empty one is none, any other text that is no number is zero
export function read (list?: string) {
    const texts = list?.trim() ? list.split(',').map(entry => entry.trim()) : [];
    return { texts, values: texts.map(text => text ? Math.max(number(text), 0) : null) };
}

// as many marks of a kind in their holder as it takes: those that stay are kept in place, so a value tip over one follows its new value
export function keep<E extends Element> (holder: Element, selector: string, count: number, make: () => E) {
    const marks = [...holder.querySelectorAll<E>(`:scope > ${selector}`)];
    for (const mark of marks.splice(count))
        mark.remove();
    while (marks.length < count) {
        const mark = make();
        holder.append(mark);
        marks.push(mark);
    }
    return marks;
}

export function caption (mark: HTMLElement, label?: string) {
    if (label?.trim())
        mark.dataset.label = label.trim();
    else
        delete mark.dataset.label;
}

// Where the values of a spark stand on its scale, in percent. It runs from zero to the highest value; data-max ends it
// elsewhere, so that a list of sparks can share it, and data-scale="fit" has it run around the values, with some room.
export function scaled (spark: HTMLElement, values: (number | null)[]) {
    const known = values.filter(value => value !== null);
    const limit = numberAttr(spark, 'data-max', 0);
    const end = limit > 0 ? limit : Math.max(0, ...known);
    const lowest = Math.min(end, ...known);
    // values all the same stand in the middle
    const room = spark.dataset.scale === 'fit' ? (end - lowest || end) / 10 : 0;
    const from = room && Math.max(lowest - room, 0);
    const to = limit > 0 ? end : end + room;
    return (value: number) => fraction(value, from, to) * 100;
}

function drawSpark (spark: HTMLElement) {
    if (spark.hasAttribute('aria-label') || spark.hasAttribute('aria-labelledby')) {
        if (!spark.hasAttribute('role'))
            spark.setAttribute('role', 'img');
    } else if (!spark.hasAttribute('aria-hidden')) {
        spark.setAttribute('aria-hidden', 'true');
    }

    // its own values are bars; without them a spark keeps what it holds, as its series (lines.ts)
    const own = spark.dataset.values;
    if (own === undefined)
        return;

    const { texts, values } = read(own);
    const labels = spark.dataset.labels?.split(',') ?? [];
    const place = scaled(spark, values);

    keep(spark, 'i:not([data-values])', values.length, () => document.createElement('i')).forEach((bar, index) => {
        const value = values[index];
        bar.style.height = `${value === null ? 0 : place(value)}%`;
        bar.dataset.value = texts[index];
        // told from an empty entry, for the foot data-foot gives it
        bar.toggleAttribute('data-mtt-zero', value === 0);
        // with no value there is nothing for a tip to say
        caption(bar, value === null ? '' : labels[index]);
    });
}

upgrade('.spark', HTMLElement, drawSpark);

// whether CSS reads numbers from attributes itself, as marks.css does (and meter.css, in the full builds)
export const typedAttr = CSS.supports('width', 'calc(attr(data-mtt type(<number>), 0) * 1%)');

// without typed attr(), the values marks.css reads from attributes are set as properties
if (!typedAttr) {
    upgrade('[role=meter]', HTMLElement, meter => meter.style.setProperty('--value',
        `${fraction(numberAttr(meter, 'aria-valuenow', 0), numberAttr(meter, 'aria-valuemin', 0), numberAttr(meter, 'aria-valuemax', 100)) * 100}%`));
    upgrade('.share > i[data-value]', HTMLElement, part => part.style.setProperty('--value', String(numberAttr(part, 'data-value', 0))));
}
