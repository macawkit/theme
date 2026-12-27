// A chart drawn from the table in a .chart (README, Charts), styled by chart.css. An extra: the minimal builds leave both out.
import { upgrade, number, fraction, make } from './core.ts';
import { intl, wordsOf } from './locale.ts';
import { makeStroke, drawStroke } from './lines.ts';
import { tips } from './tip.ts';

const kinds = ['line', 'area'] as const;
// what each chart was last drawn from
const sources = new WeakMap<Element, string>();

// the y axis starts and ends on round numbers, at most four round steps apart; whole values keep whole steps. It starts
// at zero, or, fitted, under the lowest value: some room there leaves even the lowest bar a height.
function scale (low: number, high: number, whole: boolean, fit: boolean) {
    // fitted to values all the same, it is as rough as from zero
    const spread = (fit && high - low) || high || 1;
    const room = fit ? spread / 20 : 0;
    const power = 10 ** Math.floor(Math.log10(spread / 4));
    return [1, 2, 2.5, 5, 10, 20, 25, 50].map(nice => {
        const step = nice * power;
        const first = fit ? Math.max(Math.floor((low - room) / step + 1e-9), 0) : 0;
        return { step, first, steps: Math.ceil((high + room) / step - 1e-9) - first || 1 };
    }).find(({ step, steps }) => steps <= 4 && (!whole || Number.isInteger(step)))!;
}

// x labels are thinned to those with room: each is then centered under an odd run of rows, all of them there.
// The widths are read here and the labels hidden by what this returns, so the charts resized together are read at once.
function fit (drawn: Element) {
    const labels = [...drawn.children[2].children].filter(label => label instanceof HTMLElement);
    const room = drawn.children[2].clientWidth / labels.length;
    const stride = Math.ceil(Math.max(...labels.map(label => label.offsetWidth)) / room) | 1;
    return () => labels.forEach((label, at) => {
        const shown = at % stride === stride >> 1 && at + (stride >> 1) < labels.length;
        label.style.setProperty('visibility', shown ? '' : 'hidden');
    });
}

const resized = new ResizeObserver(entries => entries.map(entry => fit(entry.target)).forEach(hide => hide()));

function draw (chart: HTMLElement) {
    const table = chart.querySelector(':scope > table');
    // a series is a column: its head is the cell over it in the last row of the thead
    const series = [...[...table?.querySelectorAll('thead tr') ?? []].at(-1)?.children ?? []].slice(1).map(head => ({
        name: head.textContent.trim(),
        tone: head.className,
        kind: kinds.find(kind => head.classList.contains(kind)) ?? 'bar' as const
    }));
    const rows = [...table?.querySelectorAll('tbody tr') ?? []].map(row => [...row.children]);
    const fit = chart.dataset.scale === 'fit';
    let drawn = chart.querySelector(':scope > [data-mtt-chart]');
    if (!series.length || !rows.length)
        return drawn?.remove();

    // Bars stand on the bars before them and areas on the areas; a line starts from zero. A cell without a number counts
    // as zero. On a fitted scale, which may start far above it, a line or an area has a gap there, with the areas that
    // would stand on it, and the scale is not fitted down to the bars that do.
    const marks = rows.map(cells => {
        const top = { bar: 0, area: 0, line: 0 }, broken = { bar: false, area: false, line: false };
        return series.map(({ kind }, index) => {
            const cell = cells[index + 1];
            const read = number(cell instanceof HTMLElement ? cell.dataset.value ?? cell.textContent : null, NaN);
            const value = Math.max(read || 0, 0);
            const none = fit && Number.isNaN(read);
            broken[kind] = none || (kind !== 'line' && broken[kind]);
            const from = kind === 'line' ? 0 : top[kind];
            top[kind] = from + value;
            return { text: cell?.textContent.trim() ?? '', value, from, to: from + value, broken: broken[kind], gap: kind === 'bar' ? none : broken[kind] };
        });
    });
    const all = marks.flat();
    const high = Math.max(0, ...all.filter(mark => !mark.gap).map(mark => mark.to));
    const low = Math.min(high, ...all.filter(mark => !mark.broken).map(mark => mark.to));
    const { step, first, steps } = scale(low, high, all.every(mark => Number.isInteger(mark.value)), fit);
    const place = (value: number) => fraction(value, first * step, (first + steps) * step) * 100;
    const part = (to: number, from = 0) => +(place(to) - place(from)).toFixed(2);
    const names = rows.map(cells => cells[0]?.textContent.trim() ?? '');

    // drawn from the same table in the same words, the chart is left as it is, and so is a value tip over it
    const words = wordsOf(chart);
    const source = JSON.stringify([series, marks, names, fit, words]);
    if (drawn && sources.get(drawn) === source)
        return;

    // a column per row holds its marks: a bar, unless it is empty or ends under the axis, or the point of a line
    const columns = marks.map((row, at) => make('div', '', ...row.flatMap((mark, index) => {
        const { kind, tone, name } = series[index];
        if (mark.gap || (kind === 'bar' && (!mark.value || mark.to <= first * step)))
            return [];
        const item = make('i', tone);
        item.dataset.label = series.length > 1 ? `${names[at]} · ${name}` : names[at];
        item.dataset.value = mark.text;
        item.style.setProperty(kind === 'bar' ? 'height' : 'bottom', `${kind === 'bar' ? part(mark.to, mark.from) : part(mark.to)}%`);
        return item;
    })));

    // a line is one stroke across the plot, kept even as the plot stretches; an area fills down to what it stands on
    const fills: Element[] = [], strokes: Element[] = [];
    series.forEach(({ kind, tone }, index) => {
        if (kind === 'bar')
            return;
        const line = marks.map(row => row[index]);
        const stroke = makeStroke();
        stroke.setAttribute('class', tone);
        drawStroke(stroke, line.map(mark => mark.gap ? null : place(mark.to)));
        strokes.push(stroke);
        if (kind === 'line')
            return;
        // a fill for each run between gaps, along its tops and back along what it stands on
        let start = 0;
        for (const end of [...line.flatMap((mark, at) => mark.gap ? at : []), line.length]) {
            const edge = (side: 'to' | 'from') => line.slice(start, end).map((mark, at) =>
                `${+((start + at + .5) / line.length * 100).toFixed(2)}% ${+(100 - place(mark[side])).toFixed(2)}%`);
            if (end > start) {
                const fill = make('i', tone);
                fill.style.setProperty('clip-path', `polygon(${[...edge('to'), ...edge('from').reverse()].join()})`);
                fills.push(fill);
            }
            start = end + 1;
        }
    });

    // with the digits that tell a tick from the next: 1.12 and 1.14, where compact numbers are rounded to 1.1
    const maximumSignificantDigits = Math.floor(Math.log10((first + steps) * step)) - Math.floor(Math.log10(step)) + 2;
    const format = intl(Intl.NumberFormat, words, { notation: 'compact', maximumSignificantDigits });
    const ticks = Array.from({ length: steps + 1 }, (_, index) => make('small', '', format.format((first + index) * step)));
    const plot = make('div', '', ...fills, ...columns, ...strokes);
    plot.style.setProperty('background-size', `100% ${100 / steps}%`);

    // several series are told apart by a legend, as a share bar's are
    const legend = series.length > 1
        ? [make('div', 'row small', ...series.map(({ name, tone }) => make('span', `row tight ${tone}`, make('span', 'swatch small'), name)))]
        : [];

    if (!drawn) {
        drawn = make('div');
        drawn.setAttribute('data-mtt-chart', '');
        drawn.setAttribute('aria-hidden', 'true');
        chart.append(drawn);
    }
    drawn.replaceChildren(make('div', '', ...ticks), plot, make('div', '', ...names.map(name => make('small', '', name))), ...legend);
    sources.set(drawn, source);
    // its labels are fitted once laid out, before the frame paints, rather than laid out here: observed anew, it is
    // reported even at the size it had
    resized.unobserve(drawn);
    resized.observe(drawn);
}

upgrade('.chart', HTMLElement, draw);

// the nearest mark of the column pointed at; the tip of a bar sits over its whole stack
tips('[data-mtt-chart] > div:nth-child(2)', {
    marks: (_plot, at) => at.closest('[data-mtt-chart] > div > div')?.querySelectorAll('i') ?? [],
    anchor: mark => mark.matches('.line, .area') ? mark : [...mark.parentElement!.children].findLast(bar => !bar.matches('.line, .area')) ?? mark
});
