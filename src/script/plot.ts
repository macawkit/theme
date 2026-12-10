// A chart drawn from the table in a .chart (README, Charts), styled by chart.css. An extra: the minimal builds leave both out.
import { upgrade, number } from './core.ts';
import { tips } from './tip.ts';

const kinds = ['line', 'area'] as const;
// what each chart was last drawn from
const sources = new WeakMap<Element, string>();

function make (tag: string, className = '', ...children: (Node | string)[]) {
    const element = document.createElement(tag);
    if (className)
        element.className = className;
    element.append(...children);
    return element;
}

// the y axis ends on a round number, at most four round steps up; whole values keep whole steps
function scale (max: number, whole: boolean) {
    const rough = (max || 1) / 4;
    const power = 10 ** Math.floor(Math.log10(rough));
    const step = [1, 2, 2.5, 5, 10].map(nice => nice * power).find(step => step >= rough && (!whole || Number.isInteger(step)))!;
    return { step, steps: Math.ceil(max / step - 1e-9) || 1 };
}

// a page's lang may not be one Intl takes
function compact () {
    try {
        return new Intl.NumberFormat(document.documentElement.lang || undefined, { notation: 'compact' });
    } catch {
        return new Intl.NumberFormat(undefined, { notation: 'compact' });
    }
}

// x labels are thinned to those with room: each is then centred under an odd run of rows, all of them there
function fit (drawn: Element) {
    const labels = [...drawn.children[2].children].filter(label => label instanceof HTMLElement);
    const room = drawn.children[2].clientWidth / labels.length;
    const stride = Math.ceil(Math.max(...labels.map(label => label.offsetWidth)) / room) | 1;
    labels.forEach((label, at) => {
        const shown = at % stride === stride >> 1 && at + (stride >> 1) < labels.length;
        label.style.setProperty('visibility', shown ? '' : 'hidden');
    });
}

const resized = new ResizeObserver(entries => entries.forEach(entry => fit(entry.target)));

function draw (chart: HTMLElement) {
    const table = chart.querySelector(':scope > table');
    // a series is a column: its head is the cell over it in the last row of the thead
    const series = [...[...table?.querySelectorAll('thead tr') ?? []].at(-1)?.children ?? []].slice(1).map(head => ({
        name: head.textContent.trim(),
        tone: head.className,
        kind: kinds.find(kind => head.classList.contains(kind)) ?? 'bar' as const
    }));
    const rows = [...table?.querySelectorAll('tbody tr') ?? []].map(row => [...row.children]);
    let drawn = chart.querySelector(':scope > [data-mtt-chart]');
    if (!series.length || !rows.length)
        return drawn?.remove();

    // bars stand on the bars before them and areas on the areas; a line starts from zero
    const marks = rows.map(cells => {
        const top = { bar: 0, area: 0, line: 0 };
        return series.map(({ kind }, index) => {
            const cell = cells[index + 1];
            const value = Math.max(number(cell instanceof HTMLElement ? cell.dataset.value ?? cell.textContent : null), 0);
            const from = kind === 'line' ? 0 : top[kind];
            top[kind] = from + value;
            return { text: cell?.textContent.trim() ?? '', value, from, to: from + value };
        });
    });
    const { step, steps } = scale(Math.max(...marks.flat().map(mark => mark.to)), marks.flat().every(mark => Number.isInteger(mark.value)));
    const part = (value: number) => +(value / (step * steps) * 100).toFixed(2);
    const names = rows.map(cells => cells[0]?.textContent.trim() ?? '');

    // drawn from the same table, the chart is left as it is, and so is a value tip over it
    const source = JSON.stringify([series, marks, names]);
    if (drawn && sources.get(drawn) === source)
        return;

    // a column per row holds its marks: a bar, unless it is empty, or the point of a line
    const columns = marks.map((row, at) => make('div', '', ...row.flatMap((mark, index) => {
        const { kind, tone, name } = series[index];
        if (kind === 'bar' && !mark.value)
            return [];
        const item = make('i', tone);
        item.dataset.label = series.length > 1 ? `${names[at]} · ${name}` : names[at];
        item.dataset.value = mark.text;
        item.style.setProperty(kind === 'bar' ? 'height' : 'bottom', `${part(kind === 'bar' ? mark.value : mark.to)}%`);
        return item;
    })));

    // a line is one stroke across the plot, kept even as the plot stretches; an area fills down to what it stands on
    const fills: Element[] = [], strokes: Element[] = [];
    series.forEach(({ kind, tone }, index) => {
        if (kind === 'bar')
            return;
        const edge = (side: 'to' | 'from') => marks.map((row, at) => [at + .5, 100 - part(row[index][side])]);
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        svg.setAttribute('class', tone);
        svg.setAttribute('viewBox', `0 0 ${rows.length} 100`);
        svg.setAttribute('preserveAspectRatio', 'none');
        path.setAttribute('d', `M${edge('to').join('L')}`);
        svg.append(path);
        strokes.push(svg);
        if (kind === 'area') {
            const fill = make('i', tone);
            const shape = [...edge('to'), ...edge('from').reverse()].map(([x, y]) => `${+(x / rows.length * 100).toFixed(2)}% ${y}%`);
            fill.style.setProperty('clip-path', `polygon(${shape.join()})`);
            fills.push(fill);
        }
    });

    const format = compact();
    const ticks = Array.from({ length: steps + 1 }, (_, index) => make('small', '', format.format(index * step)));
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
        resized.observe(drawn);
    }
    drawn.replaceChildren(make('div', '', ...ticks), plot, make('div', '', ...names.map(name => make('small', '', name))), ...legend);
    sources.set(drawn, source);
    fit(drawn);
}

upgrade('.chart', HTMLElement, draw);

// the nearest mark of the column pointed at; the tip of a bar sits over its whole stack
tips('[data-mtt-chart] > div:nth-child(2)', {
    marks: (_plot, at) => at.closest('[data-mtt-chart] > div > div')?.querySelectorAll('i') ?? [],
    anchor: mark => mark.matches('.line, .area') ? mark : [...mark.parentElement!.children].findLast(bar => !bar.matches('.line, .area')) ?? mark
});
