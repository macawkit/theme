// The value tip under trusted input in Chromium and Firefox: npm run test:browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { atPaint, browsers, launch, until, wait, watch } from './driver.mjs';

const url = new URL('./page.html', import.meta.url).href;
const blank = { x: 700, y: 30 };
const closed = { text: null, hover: [] };

// the tip's text, null while closed, and the marks marked shown
const STATE = `(() => {
    const tip = document.querySelector('[data-mtt-tip]:popover-open');
    const hover = [...document.querySelectorAll('[data-mtt-shown]')].map(mark => mark.id || mark.dataset.label);
    return { text: tip ? tip.textContent : null, hover };
})()`;

for (const name of ['chromium', 'firefox'])
    test(`value tip in ${name}`, { skip: !browsers[name] && `no ${name} found` }, async t => {
        const page = await launch(name);
        t.after(() => page.close());
        await page.preload(watch);

        const run = expression => page.eval(`(() => { ${expression}; return 0; })()`);
        const at = async (selector, fx = .5, fy = .5) => {
            const box = await page.eval(`document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect().toJSON()`);
            return { x: box.left + box.width * fx, y: box.top + box.height * fy };
        };
        const over = async (selector, fx, fy) => {
            const { x, y } = await at(selector, fx, fy);
            await page.move(x, y);
        };
        const expect = async (wanted, message) => assert.deepEqual(await until(page, STATE, wanted), wanted, message);
        const stays = async (wanted, message) => {
            await wait(250);
            assert.deepEqual(await page.eval(STATE), wanted, message);
        };
        const fresh = async () => {
            await page.open(url);
            await page.move(blank.x, blank.y);
        };

        await t.test('the pointer shows the mark under it, or the nearest one, and leaving closes it', async () => {
            await fresh();
            assert.deepEqual(await page.eval('Object.keys(mtt)'), ['refresh', 'anchors', 'tips']);

            await over('#share > i:nth-child(2)');
            await expect({ text: 'Retrying37', hover: ['Retrying'] });
            // over its mark, centered
            const [tip, mark] = await page.eval(`[document.querySelector('[data-mtt-tip]'), share.children[1]].map(e => e.getBoundingClientRect().toJSON())`);
            assert.ok(Math.abs(tip.left + tip.width / 2 - (mark.left + mark.width / 2)) < 2);
            assert.ok(tip.bottom <= mark.top);

            // between spark bars and above a short one, the nearest bar; the tip sits over the whole spark
            await run(`spark.style.gap = '6px'`);
            const [apr, may] = await page.eval(`[...spark.children].slice(3, 5).map(bar => bar.getBoundingClientRect().toJSON())`);
            await page.move(apr.right + 1, apr.bottom - 1);
            await expect({ text: 'Apr59', hover: ['Apr'] });
            await page.move(may.left - 1, (await at('#spark', 0, 0)).y + 1);
            await expect({ text: 'May69', hover: ['May'] });
            const [spark, sparkTip] = await page.eval(`[spark, document.querySelector('[data-mtt-tip]')].map(e => e.getBoundingClientRect().toJSON())`);
            assert.ok(Math.abs(sparkTip.left + sparkTip.width / 2 - (spark.left + spark.width / 2)) < 2);

            // a meter says its value of its maximum
            await over('#live');
            await expect({ text: 'CPU10 / 100', hover: ['live'] });
            await page.move(blank.x, blank.y);
            await expect(closed);
            // closed, it watches nothing
            assert.equal(await page.eval('idle()'), true);

            // into a frame leaves the page
            await over('#beside');
            await expect({ text: '37 / 100', hover: ['beside'] });
            await over('#frame');
            await expect(closed);
        });

        await t.test('mtt.tips() takes a kind added after load, and a later kind wins over an earlier one', async () => {
            await fresh();
            await run(`mtt.tips('.custom-row', { label: row => row.cells[0].textContent, value: row => row.cells[1].textContent });
                document.body.insertAdjacentHTML('beforeend', '<table style="position: fixed; left: 600px; top: 120px"><tr id="q4" class="custom-row"><th>Q4</th><td>99</td></tr></table>')`);
            await over('.custom-row');
            await expect({ text: 'Q499', hover: ['q4'] });

            await run(`mtt.tips('.share', { marks: share => share.children, value: () => 'mine' })`);
            await over('#share > i:nth-child(2)');
            await expect({ text: 'Retryingmine', hover: ['Retrying'] });
        });

        await t.test('over an SVG mark the tip stands over the HTML element that holds the drawing, or over the anchor given', async () => {
            await fresh();
            await run(`document.body.insertAdjacentHTML('beforeend', '<div id="drawing" style="position: fixed; left: 600px; top: 120px; width: 100px; height: 60px"><svg class="drawn" width="100" height="60"><circle class="mark" cx="20" cy="40" r="5" data-label="Jan" data-value="1.09" /><circle class="mark" cx="80" cy="20" r="5" data-label="Feb" data-value="1.17" /></svg></div>');
                mtt.tips('svg.drawn', { marks: chart => chart.querySelectorAll('.mark'), axis: 'x' })`);
            const middle = async () => page.eval(`(({ left, right }) => (left + right) / 2)(document.querySelector('[data-mtt-tip]').getBoundingClientRect())`);
            // by its column alone, though the other mark is nearer
            await page.move(622, 122);
            await expect({ text: 'Jan1.09', hover: ['Jan'] });
            assert.ok(Math.abs(await middle() - 650) < 2);
            await run(`mtt.tips('svg.drawn', { marks: chart => chart.querySelectorAll('.mark'), anchor: () => beside })`);
            await page.move(678, 170);
            await expect({ text: 'Feb1.17', hover: ['Feb'] });
            const beside = await at('#beside');
            assert.ok(Math.abs(await middle() - beside.x) < 2);
        });

        await t.test('[data-no-tip] on a chart or around it turns its tips off', async () => {
            await fresh();
            await run('share.dataset.noTip = ""');
            await over('#share > i:nth-child(2)');
            await stays(closed);
            await over('#live');
            await expect({ text: 'CPU10 / 100', hover: ['live'] });
            await run('panel.dataset.noTip = ""');
            await page.move(blank.x, blank.y);
            await over('#live');
            await stays(closed);
        });

        await t.test('the pointer on a mark measures no mark; in a gap it measures them', async () => {
            await fresh();
            // a share bar of 2,000 marks, each counting how often it is measured
            await run(`window.measured = 0;
                const measure = Element.prototype.getBoundingClientRect;
                share.replaceChildren(...Array.from({ length: 2000 }, (_, i) => Object.assign(document.createElement('i'), {
                    className: 'info', getBoundingClientRect () { measured++; return measure.call(this); }
                })));
                for (const [i, mark] of [...share.children].entries()) {
                    mark.dataset.value = mark.dataset.label = i;
                    mark.style.flex = '1 1 0';
                }
                // two wide marks with a gap between them
                share.style.gap = '0';
                share.children[1000].style.flex = share.children[1001].style.flex = '0 0 40px';
                share.children[1001].style.marginLeft = '20px'`);
            const mark = await at('#share > i:nth-child(1001)');
            await run('measured = 0');
            await page.move(mark.x, mark.y);
            await expect({ text: '10001000', hover: ['1000'] });
            assert.equal(await page.eval('measured'), 0);
            // in the gap, nearer the next mark
            await page.move(mark.x + 35, mark.y);
            await expect({ text: '10011001', hover: ['1001'] });
            assert.ok(await page.eval('measured') >= 2000);
        });

        await t.test('Escape and a press close it, and it stays off that mark until the pointer is on another', async () => {
            await fresh();
            await over('#share > i:nth-child(2)');
            await expect({ text: 'Retrying37', hover: ['Retrying'] });
            await page.key('Escape');
            await expect(closed);
            await over('#share > i:nth-child(2)', .4);
            await stays(closed, 'the dismissed mark stays dismissed');
            await over('#share > i:nth-child(1)');
            await expect({ text: 'Queued23', hover: ['Queued'] });

            const { x, y } = await at('#share > i:nth-child(1)');
            await page.click(x, y);
            await expect(closed);
            await page.move(x + 1, y);
            await stays(closed);

            // an Escape closes the tip before the dialog under it
            await run('dialog.showModal()');
            await over('#indialog');
            await expect({ text: '88 / 100', hover: ['indialog'] });
            await page.key('Escape');
            await expect(closed);
            assert.equal(await page.eval('dialog.open'), true);
            await page.key('Escape');
            assert.equal(await until(page, 'dialog.open', false), false);
        });

        await t.test('a scroll closes it, though the pointer is still on its mark', async () => {
            await fresh();
            await over('#upper');
            await expect({ text: '55 / 100', hover: ['upper'] });
            await run('pane.scrollTop = 5');
            await expect(closed);
            await stays(closed);

            // a scroll elsewhere leaves it
            await over('#live');
            await expect({ text: 'CPU10 / 100', hover: ['live'] });
            await run('pane.scrollTop = 20');
            await stays({ text: 'CPU10 / 100', hover: ['live'] });
        });

        await t.test('it closes as its mark or chart is removed or hidden, and keeps its text up to date', async () => {
            await fresh();
            await over('#live');
            await expect({ text: 'CPU10 / 100', hover: ['live'] });
            await run(`live.setAttribute('aria-valuenow', '20')`);
            await expect({ text: 'CPU20 / 100', hover: ['live'] });
            await over('#spark > i:nth-child(4)');
            await expect({ text: 'Apr59', hover: ['Apr'] });
            await run(`spark.dataset.values = '1,2,3,4,5'; mtt.refresh(spark)`);
            await expect({ text: 'Apr4', hover: ['Apr'] });

            const ways = {
                'the mark removed': ['#share > i:nth-child(2)', 'share.children[1].remove()'],
                'the chart not displayed': ['#share > i:nth-child(2)', 'share.style.display = "none"'],
                'an ancestor hidden': ['#live', 'panel.hidden = true'],
                'an ancestor made inert': ['#live', 'panel.inert = true'],
                'its spark bar dropped': ['#spark > i:nth-child(4)', 'spark.dataset.values = "1,2,3"; mtt.refresh(spark)'],
                // no attribute changes: only the guard's resize observer sees it
                'a :has() rule hiding the chart': ['#live', `document.head.insertAdjacentHTML('beforeend', '<style>body:has(.flag) #panel { display: none }</style>'); text.classList.add('flag')`]
            };
            for (const [way, [mark, hide]] of Object.entries(ways)) {
                await fresh();
                await over(mark);
                assert.equal(await until(page, `${STATE}.text !== null`, true), true, way);
                await run(hide);
                await expect(closed, way);
            }

            // it never paints unanchored
            await fresh();
            await over('#share > i:nth-child(2)');
            await expect({ text: 'Retrying37', hover: ['Retrying'] });
            assert.equal(await page.eval(`(() => {
                const painted = ${atPaint(`document.querySelector('[data-mtt-tip]').matches(':popover-open')`)};
                share.remove();
                return painted;
            })()`), false);
        });

        await t.test('taps on a mark toggle its tip, and a tap elsewhere closes it', async () => {
            await fresh();
            const shows = { text: 'Retrying37', hover: ['Retrying'] };
            const mark = await at('#share > i:nth-child(2)');
            await page.tap(mark.x, mark.y);
            await expect(shows);
            await page.tap(blank.x, blank.y);
            await expect(closed);
            for (const wanted of [shows, closed, shows, closed, shows]) {
                await page.tap(mark.x, mark.y);
                await expect(wanted);
            }
        });

        await t.test('keyboard focus shows a focusable mark', async t => {
            await fresh();
            if (!await page.eval('document.hasFocus()'))
                return t.skip('the headless window never has the focus, so nothing matches :focus-visible');
            await run('trigger.focus()');
            await page.key('Tab');
            await expect({ text: '12 / 100', hover: ['focusable'] });
            await page.key('Tab');
            await expect(closed);

            // dismissed with Escape, it shows again once the focus comes back
            await run('trigger.focus()');
            await page.key('Tab');
            await expect({ text: '12 / 100', hover: ['focusable'] });
            await page.key('Escape');
            await expect(closed);
            await run('trigger.focus()');
            await page.key('Tab');
            await expect({ text: '12 / 100', hover: ['focusable'] });
        });
    });
