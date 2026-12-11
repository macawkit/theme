// The tone a meter takes from its value (README, Meter) where CSS can't read its attributes: meter.css does it elsewhere.
// An extra: the minimal builds leave both out.
import { upgrade, numberAttr } from './core.ts';

// equal stops resolve in this order, as the color-mix chain in meter.css does
const meterTones = ['danger', 'warning', 'priority', 'success', 'signature', 'info', 'plain'];

// mirrors meter.css's typed attr() rules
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

if (!CSS.supports('width', 'calc(attr(data-mtt type(<number>), 0) * 1%)'))
    upgrade('[role=meter]', HTMLElement, meter => {
        const tone = meterTone(meter, numberAttr(meter, 'aria-valuenow', 0), numberAttr(meter, 'aria-valuemin', 0), numberAttr(meter, 'aria-valuemax', 100));
        meter.style.setProperty('--tone-color', tone === 'plain' ? '' : `var(--color-${tone}-highlight)`);
        meter.style.setProperty('--tone-background', tone === 'plain' ? '' : `var(--color-${tone})`);
    });
