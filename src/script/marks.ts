// The bars of a spark, and meters and share bars where CSS can't read their attributes: the marks every build draws,
// styled by marks.css.
import { upgrade, number, numberAttr, fraction } from './core.ts';

export const entries = (list?: string) => list?.trim() ? list.split(',').map(entry => entry.trim()) : [];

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

    const texts = entries(own);
    const labels = spark.dataset.labels?.split(',') ?? [];
    const values = texts.map(value => Math.max(number(value), 0));
    const top = Math.max(...values);

    keep(spark, 'i:not([data-values])', values.length, () => document.createElement('i')).forEach((bar, index) => {
        bar.style.height = `${top > 0 ? values[index] / top * 100 : 0}%`;
        bar.dataset.value = texts[index];
        caption(bar, labels[index]);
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
