// The series of a spark drawn as lines (README, Sparkline), styled by lines.css. An extra: the minimal builds leave both out.
import { upgrade } from './core.ts';
import { keep, read, caption, scaled } from './marks.ts';

const svg = 'http://www.w3.org/2000/svg';

// a stroke over the columns of a plot, kept even as the plot stretches: a chart's lines are drawn with it too
export function makeStroke () {
    const stroke = document.createElementNS(svg, 'svg');
    stroke.setAttribute('preserveAspectRatio', 'none');
    stroke.append(document.createElementNS(svg, 'path'));
    return stroke;
}

// through the middle of each column at its height in percent, where null is a gap: a value after one starts the stroke
// anew, and one between gaps is a dot
export function drawStroke (stroke: Element, heights: (number | null)[]) {
    stroke.setAttribute('viewBox', `0 0 ${heights.length} 100`);
    stroke.children[0].setAttribute('d', heights.map((height, at) => {
        const first = heights[at - 1] == null, last = heights[at + 1] == null;
        return height === null ? '' : `${first ? 'M' : 'L'}${at + .5},${+(100 - height).toFixed(2)}${first && last ? 'h0' : ''}`;
    }).join(''));
}

// The series are lines on one scale, drawn in the one [data-mtt-plot] beside them: a stroke each, kept even as the spark
// stretches, over a column per value. A column holds the point of each series that has a value there and says them all.
function drawLines (spark: HTMLElement) {
    // its own values are bars (marks.ts), and then its series are not drawn
    const lines = spark.dataset.values === undefined ? [...spark.querySelectorAll<HTMLElement>(':scope > i[data-values]')] : [];
    // the bars it had from values of its own go
    if (lines.length)
        spark.querySelectorAll(':scope > i:not([data-values])').forEach(bar => bar.remove());
    const series = lines.map(line => {
        // an empty entry is a gap
        return { tone: line.className, color: line.style.getPropertyValue('--color'), name: line.dataset.label?.trim(), ...read(line.dataset.values) };
    });
    const count = Math.max(0, ...series.map(line => line.texts.length));
    const [plot] = keep(spark, '[data-mtt-plot]', Math.min(count, 1), () => {
        const plot = document.createElement('div');
        plot.dataset.mttPlot = '';
        return plot;
    });
    if (!plot)
        return;

    const place = scaled(spark, series.flatMap(line => line.values));
    const labels = spark.dataset.labels?.split(',') ?? [];
    // a mark is beside its series, not in it: it is given the classes and the --color that color the series
    const tint = (mark: HTMLElement | SVGElement, { tone, color }: typeof series[number]) => {
        mark.setAttribute('class', tone);
        mark.style.setProperty('--color', color);
    };

    keep(plot, 'svg', series.length, makeStroke).forEach((stroke, index) => {
        tint(stroke, series[index]);
        // a shorter series ends before the last column
        drawStroke(stroke, Array.from({ length: count }, (_, at) => {
            const value = series[index].values[at] ?? null;
            return value === null ? null : place(value);
        }));
    });

    keep(plot, 'div', count, () => document.createElement('div')).forEach((column, at) => {
        // a shorter series ends before this column
        const marks = series.filter(line => line.values[at] != null);
        keep(column, 'i', marks.length, () => document.createElement('i')).forEach((point, index) => {
            const { values } = marks[index];
            tint(point, marks[index]);
            point.style.setProperty('bottom', `${+place(values[at]!).toFixed(2)}%`);
            point.toggleAttribute('data-mtt-end', at === values.findLastIndex(value => value !== null));
        });
        column.dataset.value = marks.map(({ name, texts }) => name ? `${name} ${texts[at]}` : texts[at]).join(' · ');
        caption(column, marks.length ? labels[at] : '');
    });
}

upgrade('.spark', HTMLElement, drawLines);
