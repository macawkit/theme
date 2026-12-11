// The series of a spark drawn as lines (README, Sparkline), styled by lines.css. An extra: the minimal builds leave both out.
import { upgrade, number } from './core.ts';
import { keep, entries, caption } from './marks.ts';

const svg = 'http://www.w3.org/2000/svg';

// The series are lines on one scale, drawn in the one [data-mtt-plot] beside them: a stroke each, kept even as the spark
// stretches, over a column per value. A column holds the point of each series that has a value there and says them all.
function drawLines (spark: HTMLElement) {
    // its own values are bars (marks.ts), and then its series are not drawn
    const lines = spark.dataset.values === undefined ? [...spark.querySelectorAll<HTMLElement>(':scope > i[data-values]')] : [];
    // the bars it had from values of its own go
    if (lines.length)
        spark.querySelectorAll(':scope > i:not([data-values])').forEach(bar => bar.remove());
    const series = lines.map(line => {
        const texts = entries(line.dataset.values);
        // an empty entry is a gap
        const values = texts.map(text => text ? Math.max(number(text), 0) : null);
        return { tone: line.className, color: line.style.getPropertyValue('--color'), name: line.dataset.label?.trim(), texts, values };
    });
    const count = Math.max(0, ...series.map(line => line.texts.length));
    const [plot] = keep(spark, '[data-mtt-plot]', Math.min(count, 1), () => {
        const plot = document.createElement('div');
        plot.dataset.mttPlot = '';
        return plot;
    });
    if (!plot)
        return;

    const top = Math.max(...series.flatMap(line => line.values.map(value => value ?? 0)));
    const part = (value: number) => top > 0 ? +(value / top * 100).toFixed(2) : 0;
    const labels = spark.dataset.labels?.split(',') ?? [];
    // a mark is beside its series, not in it: it is given the classes and the --color that color the series
    const tint = (mark: HTMLElement | SVGElement, { tone, color }: typeof series[number]) => {
        mark.setAttribute('class', tone);
        mark.style.setProperty('--color', color);
    };

    keep(plot, 'svg', series.length, () => {
        const stroke = document.createElementNS(svg, 'svg');
        stroke.setAttribute('preserveAspectRatio', 'none');
        stroke.append(document.createElementNS(svg, 'path'));
        return stroke;
    }).forEach((stroke, index) => {
        const { values } = series[index];
        tint(stroke, series[index]);
        stroke.setAttribute('viewBox', `0 0 ${count} 100`);
        // a value after a gap starts the stroke anew, and one between gaps is a dot
        stroke.children[0].setAttribute('d', values.map((value, at) => {
            const first = values[at - 1] == null, last = values[at + 1] == null;
            return value === null ? '' : `${first ? 'M' : 'L'}${at + .5},${100 - part(value)}${first && last ? 'h0' : ''}`;
        }).join(''));
    });

    keep(plot, 'div', count, () => document.createElement('div')).forEach((column, at) => {
        // a shorter series ends before this column
        const marks = series.filter(line => line.values[at] != null);
        keep(column, 'i', marks.length, () => document.createElement('i')).forEach((point, index) => {
            const { values } = marks[index];
            tint(point, marks[index]);
            point.style.setProperty('bottom', `${part(values[at]!)}%`);
            point.toggleAttribute('data-mtt-end', at === values.findLastIndex(value => value !== null));
        });
        column.dataset.value = marks.map(({ name, texts }) => name ? `${name} ${texts[at]}` : texts[at]).join(' · ');
        caption(column, labels[at]);
    });
}

upgrade('.spark', HTMLElement, drawLines);
