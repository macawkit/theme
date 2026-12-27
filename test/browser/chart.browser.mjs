// A chart drawn from its table in Chromium and Firefox: npm run test:browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { atPaint, browsers, launch, until, watch } from './driver.mjs';

const url = new URL('./chart.html', import.meta.url).href;
const near = (actual, expected, message, by = 1.5) => assert.ok(Math.abs(actual - expected) < by, `${message}: ${actual} is not ${expected}`);

// the plot's box, and by column each bar's and each point's
const BOXES = `(() => {
    const box = element => element.getBoundingClientRect().toJSON();
    const [, plot] = chart.querySelector('[data-mtt-chart]').children;
    const columns = [...plot.children].filter(child => child.matches('div'));
    return {
        plot: box(plot),
        bars: columns.map(column => box(column.querySelector('i:not(.line)'))),
        points: columns.map(column => box(column.querySelector('i.line'))),
        stroke: box(plot.querySelector('path'))
    };
})()`;
const SHOWN = `(() => {
    const tip = document.querySelector('[data-mtt-tip]:popover-open');
    return { text: tip ? tip.textContent : null, shown: [...document.querySelectorAll('[data-mtt-shown]')].map(mark => mark.dataset.label) };
})()`;

for (const name of ['chromium', 'firefox'])
    test(`chart in ${name}`, { skip: !browsers[name] && `no ${name} found` }, async t => {
        const page = await launch(name);
        t.after(() => page.close());
        await page.preload(watch);
        await page.open(url);
        await page.move(700, 20);

        // the scale runs to 200: a bar of 100 is half the plot, and the point of 150 three quarters up
        const measured = async () => {
            const { plot, bars, points, stroke } = await page.eval(BOXES);
            [100, 20, 160, 80].forEach((value, index) => {
                near(bars[index].height, plot.height * value / 200, `bar ${index}`);
                near(bars[index].bottom, plot.bottom, `bar ${index} stands on the axis`);
                near((bars[index].left + bars[index].right) / 2, plot.left + plot.width * (index + .5) / 4, `bar ${index} is centered in its column`);
            });
            [40, 120, 60, 150].forEach((value, index) => {
                near((points[index].top + points[index].bottom) / 2, plot.bottom - plot.height * value / 200, `point ${index}`);
                near((points[index].left + points[index].right) / 2, plot.left + plot.width * (index + .5) / 4, `point ${index} is over its column`);
            });
            // the stroke runs from the first point to the last and up to the highest; Firefox counts its width in
            near(stroke.left, plot.left + plot.width / 8, 'the stroke starts at the first point', 3);
            near(stroke.right, plot.right - plot.width / 8, 'the stroke ends at the last point', 3);
            near(stroke.top, plot.bottom - plot.height * 150 / 200, 'the stroke reaches the highest point', 3);
            return plot;
        };

        await t.test('bars, points and the stroke are placed by their values, at any width', async () => {
            const wide = await measured();
            await page.eval(`chart.style.width = '260px'`);
            const narrow = await measured();
            assert.ok(narrow.width < wide.width - 200);
            assert.equal(narrow.height, wide.height);
            assert.deepEqual(await page.eval('errors'), []);
        });

        await t.test('a narrow chart keeps to its box, with the x labels that fit', async () => {
            // four labels have no room here: one names the first three rows from their middle, and the fourth has none
            const fitted = `(() => {
                const [ticks, plot, labels] = chart.querySelector('[data-mtt-chart]').children;
                const shown = [...labels.children].filter(label => getComputedStyle(label).visibility !== 'hidden');
                const box = shown[0].getBoundingClientRect(), over = plot.getBoundingClientRect();
                return {
                    kept: chart.scrollWidth <= chart.clientWidth && document.documentElement.scrollWidth <= innerWidth,
                    ticks: ticks.getBoundingClientRect().width > 12,
                    shown: shown.map(label => label.textContent),
                    centered: Math.abs((box.left + box.right) / 2 - (over.left + over.width * 1.5 / 4)) < 1.5,
                    inside: box.left >= over.left && box.right <= over.right
                };
            })()`;
            const wanted = { kept: true, ticks: true, shown: ['Tue'], centered: true, inside: true };
            await page.eval(`chart.style.width = '110px'`);
            assert.deepEqual(await until(page, fitted, wanted), wanted);
            await page.eval(`chart.style.width = '260px'`);
            assert.deepEqual((await until(page, fitted, { ...wanted, shown: ['Mon', 'Tue', 'Wed', 'Thu'], centered: false })).shown, ['Mon', 'Tue', 'Wed', 'Thu']);
        });

        await t.test('the table stays for a screen reader and takes no room', async () => {
            const table = await page.eval(`(() => {
                const table = chart.querySelector('table');
                const { width, height } = table.getBoundingClientRect();
                return { seen: table.checkVisibility(), width, height, hidden: chart.querySelector('[data-mtt-chart]').getAttribute('aria-hidden') };
            })()`);
            assert.deepEqual(table, { seen: true, width: 1, height: 1, hidden: 'true' });
        });

        await t.test('the tip shows the nearest mark of the column pointed at', async () => {
            const { plot, bars } = await page.eval(BOXES);
            // over the short bar of Tue, though the tall bar of Wed is nearer than Tue's point
            await page.move(bars[1].left + 2, bars[1].top + 2);
            assert.deepEqual(await until(page, SHOWN, { text: 'Tue · Sent20', shown: ['Tue · Sent'] }), { text: 'Tue · Sent20', shown: ['Tue · Sent'] });
            // above everything in Tue's column, its point: the tip says it with the nodes it had, as a node added restyles a page
            await page.eval(`window.said = [...document.querySelector('[data-mtt-tip]').childNodes]`);
            await page.move(bars[1].right, plot.top + 1);
            assert.deepEqual(await until(page, SHOWN, { text: 'Tue · Queue120', shown: ['Tue · Queue'] }), { text: 'Tue · Queue120', shown: ['Tue · Queue'] });
            assert.equal(await page.eval(`said.length === 2 && said.every((node, at) => node === document.querySelector('[data-mtt-tip]').childNodes[at])`), true);
            // the whole column is lit with it
            assert.equal(await until(page, `getComputedStyle(chart.querySelectorAll('i.line')[1]).opacity`, '1'), '1');
            assert.equal(await page.eval(`getComputedStyle(chart.querySelectorAll('i.line')[0]).opacity`), '0');
            await page.move(700, 20);
            assert.deepEqual(await until(page, SHOWN, { text: null, shown: [] }), { text: null, shown: [] });
            assert.equal(await page.eval(`document.querySelectorAll('[data-mtt-showing]').length`), 0);
        });

        await t.test('data-scale="fit" starts the axis under the lowest value, and the ticks still stand by the values', async () => {
            await page.eval(`chart.dataset.scale = 'fit';
                [...chart.querySelectorAll('td')].forEach((cell, at) => cell.dataset.value = [110, 118, 114, 125, 120, 112, 125, 130][at]);
                mtt.refresh(chart); 0`);
            const { plot, bars, points } = await page.eval(BOXES);
            const ticks = await page.eval(`[...chart.querySelector('[data-mtt-chart]').children[0].children].map(tick => {
                const { top, bottom } = tick.getBoundingClientRect();
                return [Number(tick.textContent), (top + bottom) / 2];
            })`);
            const [[from, bottom], [to, top]] = [ticks[0], ticks.at(-1)];
            assert.ok(from > 0 && from < 110 && to >= 130, `${from} to ${to}`);
            near(bottom, plot.bottom, 'the first tick is on the axis');
            const y = value => bottom - (value - from) / (to - from) * (bottom - top);
            [110, 114, 120, 125].forEach((value, index) => {
                near(bars[index].top, y(value), `bar ${index} reaches its value`);
                near(bars[index].bottom, plot.bottom, `bar ${index} stands on the axis`);
            });
            [118, 125, 112, 130].forEach((value, index) => near((points[index].top + points[index].bottom) / 2, y(value), `point ${index}`));
            await page.eval(`delete chart.dataset.scale; chart.querySelectorAll('td').forEach(cell => delete cell.dataset.value); mtt.refresh(chart); 0`);
        });

        await t.test('a refresh redraws from the table', async () => {
            await page.eval(`chart.querySelector('td').textContent = '200'; mtt.refresh(chart); 0`);
            const { plot, bars } = await page.eval(BOXES);
            near(bars[0].height, plot.height, 'the bar of 200 fills the plot');
            // redrawn at the size it had, its new labels are fitted by the frame they are painted in
            const shown = `[...chart.querySelector('[data-mtt-chart]').children[2].children].filter(label => getComputedStyle(label).visibility !== 'hidden').map(label => label.textContent)`;
            await page.eval(`chart.style.width = '110px'`);
            assert.deepEqual(await until(page, shown, ['Tue']), ['Tue']);
            assert.deepEqual(await page.eval(`(chart.querySelector('td').textContent = '150', mtt.refresh(chart), ${atPaint(shown)})`), ['Tue']);
        });
    });
