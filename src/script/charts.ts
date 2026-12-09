import { upgrade, number, numberAttr, fraction } from './core.ts';
import { tips } from './tip.ts';

function drawSpark (spark: HTMLElement) {
    if (spark.hasAttribute('aria-label') || spark.hasAttribute('aria-labelledby')) {
        if (!spark.hasAttribute('role'))
            spark.setAttribute('role', 'img');
    } else if (!spark.hasAttribute('aria-hidden')) {
        spark.setAttribute('aria-hidden', 'true');
    }

    if (spark.dataset.values === undefined)
        return;

    if (spark.dataset.values.trim() === '') {
        spark.replaceChildren();
        return;
    }

    const texts = spark.dataset.values.split(',').map(value => value.trim());
    const labels = spark.dataset.labels?.split(',') ?? [];
    const values = texts.map(value => Math.max(number(value), 0));
    const top = Math.max(...values);

    // bars are kept in place, so a value tip over one follows its new value
    const bars = [...spark.children];
    for (const bar of bars.splice(values.length))
        bar.remove();
    while (bars.length < values.length) {
        const bar = document.createElement('i');
        spark.append(bar);
        bars.push(bar);
    }
    values.forEach((value, index) => {
        const bar = bars[index];
        if (!(bar instanceof HTMLElement))
            return;
        bar.style.height = `${top > 0 ? value / top * 100 : 0}%`;
        bar.dataset.value = texts[index];
        if (labels[index]?.trim())
            bar.dataset.label = labels[index].trim();
        else
            delete bar.dataset.label;
    });
}

// equal stops resolve in this order, as the color-mix chain in theme.css does
const meterTones = ['danger', 'warning', 'priority', 'success', 'signature', 'info', 'plain'];

// mirrors theme.css's typed attr() rules
function meterTone (meter: Element, value: number, min: number, max: number) {
    let tone, top = -Infinity;
    for (const name of meterTones) {
        const stop = numberAttr(meter, `data-${name}`, Infinity);
        if (value >= stop && stop > top)
            [tone, top] = [name, stop];
    }

    if (tone)
        return tone;

    const low = numberAttr(meter, 'data-low', -Infinity);
    const high = numberAttr(meter, 'data-high', Infinity);
    const optimum = numberAttr(meter, 'data-optimum', (min + max) / 2);
    const side = Number(optimum > high) - Number(optimum < low);
    const zone = Number(side > 0 ? value >= high : value > high) - Number(side < 0 ? value <= low : value < low) - side;

    return ['plain', 'warning', 'danger'][Math.abs(zone)];
}

function fillMeter (meter: HTMLElement) {
    const value = numberAttr(meter, 'aria-valuenow', 0);
    const min = numberAttr(meter, 'aria-valuemin', 0);
    const max = numberAttr(meter, 'aria-valuemax', 100);
    const tone = meterTone(meter, value, min, max);

    meter.style.setProperty('--value', `${fraction(value, min, max) * 100}%`);
    meter.style.setProperty('--tone-color', tone === 'plain' ? '' : `var(--color-${tone}-highlight)`);
    meter.style.setProperty('--tone-background', tone === 'plain' ? '' : `var(--color-${tone})`);
}

upgrade('.spark', HTMLElement, drawSpark);

// without typed attr(), the values theme.css reads from attributes are set as properties
if (!CSS.supports('width', 'calc(attr(data-mtt type(<number>), 0) * 1%)')) {
    upgrade('[role=meter]', HTMLElement, fillMeter);
    upgrade('.share > i[data-value]', HTMLElement, part => part.style.setProperty('--value', String(numberAttr(part, 'data-value', 0))));
}

// the tip sits over the whole spark, so it keeps still while scrubbing
tips('.spark', { marks: spark => spark.children, anchor: (_bar, spark) => spark, axis: 'x' });
tips('.share', { marks: share => share.children });
tips('[role=meter]', {
    value: meter => meter.getAttribute('aria-valuetext')
        ?? `${numberAttr(meter, 'aria-valuenow', 0)} / ${numberAttr(meter, 'aria-valuemax', 100)}`
});
