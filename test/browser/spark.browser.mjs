// A spark of series drawn as lines in Chromium and Firefox: npm run test:browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { browsers, launch, until, watch } from './driver.mjs';

const url = new URL('./spark.html', import.meta.url).href;
const near = (actual, expected, message, by = 1.5) => assert.ok(Math.abs(actual - expected) < by, `${message}: ${actual} is not ${expected}`);
const middle = box => ({ x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 });

// the spark's box and the plot's, each column's, by column each point's, and each stroke's
const BOXES = `(() => {
    const box = element => element.getBoundingClientRect().toJSON();
    const plot = lines.querySelector(':scope > div');
    const columns = [...plot.querySelectorAll(':scope > div')];
    return {
        spark: box(lines),
        plot: box(plot),
        columns: columns.map(box),
        points: columns.map(column => [...column.children].map(box)),
        strokes: [...plot.querySelectorAll('path')].map(box)
    };
})()`;
// by column, how much each point shows
const LIT = `[...lines.querySelectorAll(':scope > div > div')].map(column => [...column.children].map(point => getComputedStyle(point).opacity).join())`;
const SHOWN = `(() => {
    const tip = document.querySelector('[data-mtt-tip]:popover-open');
    return { text: tip ? tip.textContent : null, shown: [...document.querySelectorAll('[data-mtt-shown]')].map(mark => mark.dataset.label) };
})()`;

for (const name of ['chromium', 'firefox'])
    test(`spark of series in ${name}`, { skip: !browsers[name] && `no ${name} found` }, async t => {
        const page = await launch(name);
        t.after(() => page.close());
        await page.preload(watch);
        await page.open(url);
        await page.move(700, 20);

        // Sent is 50, 100, 25, 75 and Bounced 10, 20, on a scale that runs to 100; a stroke runs between the middles of its columns
        const measured = async rtl => {
            const { spark, plot, columns, points, strokes } = await page.eval(BOXES);
            const x = at => rtl ? plot.right - plot.width * (at + .5) / 4 : plot.left + plot.width * (at + .5) / 4;
            near(plot.width, spark.width + 2, 'the plot reaches half a gap past either end of the spark');
            near(plot.height, spark.height, 'the plot is as tall as the spark');
            [[50, 10], [100, 20], [25], [75]].forEach((values, at) => {
                near(middle(columns[at]).x, x(at), `column ${at}`);
                assert.equal(points[at].length, values.length);
                values.forEach((value, index) => {
                    near(middle(points[at][index]).x, x(at), `point ${index} of column ${at} is in its middle`);
                    near(middle(points[at][index]).y, plot.bottom - plot.height * value / 100, `point ${index} of column ${at}`);
                });
            });
            // Firefox counts the stroke's width in
            [[0, 3, 100], [0, 1, 20]].forEach(([from, to, highest], index) => {
                near(strokes[index].left, Math.min(x(from), x(to)), `stroke ${index} starts at its first point`, 3);
                near(strokes[index].right, Math.max(x(from), x(to)), `stroke ${index} ends at its last point`, 3);
                near(strokes[index].top, plot.bottom - plot.height * highest / 100, `stroke ${index} reaches its highest point`, 3);
            });
            return spark;
        };

        await t.test('strokes and points are placed by their values, at any width and in either direction', async () => {
            // as it comes, it is as wide as the bars of as many values, and its points stand in the middle of where they are
            const narrow = await measured();
            const bars = await page.eval(`[...document.querySelectorAll('#bars > i')].map(bar => bar.getBoundingClientRect().toJSON())`);
            assert.equal(narrow.width, 14);
            assert.equal(narrow.width, await page.eval(`bars.getBoundingClientRect().width`));
            (await page.eval(BOXES)).columns.forEach((column, at) => near(middle(column).x - narrow.left, middle(bars[at]).x - bars[0].left, `column ${at} is where bar ${at} would be`, .1));
            await page.eval(`lines.style.width = '200px'`);
            const wide = await measured();
            assert.equal(wide.width, 200);
            assert.equal(wide.height, narrow.height);
            await page.eval(`document.documentElement.dir = 'rtl'`);
            await measured(true);
            await page.eval(`document.documentElement.dir = 'ltr'`);
            // the series themselves take no room
            assert.deepEqual(await page.eval(`[...lines.querySelectorAll(':scope > i')].map(line => line.getBoundingClientRect().width)`), [0, 0]);
            assert.deepEqual(await page.eval('errors'), []);
        });

        await t.test('a point shows where its series ends, until the tip shows a column with all it holds', async () => {
            assert.deepEqual(await until(page, LIT, ['0,0', '0,1', '0', '1']), ['0,0', '0,1', '0', '1']);
            const { spark, columns } = await page.eval(BOXES);
            await page.move(middle(columns[1]).x, spark.top + 2);
            const feb = { text: 'FebSent 100 · Bounced 20', shown: ['Feb'] };
            assert.deepEqual(await until(page, SHOWN, feb), feb);
            assert.deepEqual(await until(page, LIT, ['0,0', '1,1', '0', '0']), ['0,0', '1,1', '0', '0']);
            // the tip sits over the whole spark, so it keeps still while scrubbing
            const over = () => page.eval(`document.querySelector('[data-mtt-tip]').getBoundingClientRect().toJSON()`);
            near(middle(await over()).x, middle(spark).x, 'the tip is over the middle of the spark', 2);
            await page.move(middle(columns[2]).x, spark.bottom - 2);
            const mar = { text: 'MarSent 25', shown: ['Mar'] };
            assert.deepEqual(await until(page, SHOWN, mar), mar);
            near(middle(await over()).x, middle(spark).x, 'the tip stays there', 2);

            // new values are said at once by the column that stays
            await page.eval(`lines.children[0].dataset.values = '1,2,3,4'; lines.children[1].dataset.values = '5,6,7'; mtt.refresh(lines); 0`);
            const now = { text: 'MarSent 3 · Bounced 7', shown: ['Mar'] };
            assert.deepEqual(await until(page, SHOWN, now), now);

            await page.move(700, 20);
            assert.deepEqual(await until(page, SHOWN, { text: null, shown: [] }), { text: null, shown: [] });
            assert.equal(await page.eval(`document.querySelectorAll('[data-mtt-showing]').length`), 0);
            assert.deepEqual(await until(page, LIT, ['0,0', '0,0', '0,1', '1']), ['0,0', '0,0', '0,1', '1']);
            assert.deepEqual(await page.eval('errors'), []);
        });

        await t.test('data-zero gives a zero a thin mark, lower than any value above it, and an empty entry nothing', async () => {
            for (const geometry of ['shell', 'candy']) {
                await page.eval(`new Promise(resolve => {
                    const old = document.querySelector('link[href*="geometry"]'), link = old.cloneNode();
                    link.onload = resolve;
                    link.href = '../../dist/geometry/${geometry}.css';
                    old.replaceWith(link);
                }).then(() => 0)`);
                const { tall, heights, seen } = await page.eval(`({
                    tall: zeros.clientHeight,
                    heights: [...zeros.children].map(bar => bar.getBoundingClientRect().height),
                    seen: [...zeros.children].map(bar => getComputedStyle(bar).visibility)
                })`);
                assert.ok(heights[0] >= 1 && heights[1] >= heights[0] * 2, `${geometry}: ${heights}`);
                near(heights[3], tall / 2, `${geometry}: data-max is the top of the scale`);
                assert.deepEqual(seen, ['visible', 'visible', 'hidden', 'visible']);
            }
        });
    });
