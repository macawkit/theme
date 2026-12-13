// What a geometry draws on its own, and what changes with media a page can't set itself (motion, forced colors),
// read from computed styles in Chromium and Firefox: npm run test:browser. Only Chromium can emulate media features.
import test from 'node:test';
import assert from 'node:assert/strict';
import { browsers, launch, until } from './driver.mjs';

const url = new URL('./calendar.html', import.meta.url).href;

// a new link, as Firefox fires no load for a file: stylesheet changed in place
const geometry = name => `new Promise(resolve => {
    const link = document.querySelector('link[href*="geometry/"]');
    const next = link.cloneNode();
    next.onload = () => { link.remove(); resolve(0); };
    next.href = link.href.replace(/geometry\\/\\w+/, 'geometry/${name}');
    link.after(next);
})`;

const marks = `<div id="marks">
    <div class="share"><i data-value="1" style="--color: rgb(200, 30, 30)"></i></div>
    <div role="meter" aria-valuenow="50" style="--color: rgb(200, 30, 30)"></div>
    <span class="swatch" style="--color: rgb(200, 30, 30)"></span>
    <div class="spark" data-values="1, 2" style="--color: rgb(200, 30, 30)"></div>
    <div class="spark"><i data-values="1, 2" style="--color: rgb(200, 30, 30)"></i></div>
    <p style="background-color: rgb(200, 30, 30)">plain</p>
</div>`;
// the colors of the marks, and of a plain paragraph that forced colors do repaint
const MARKS = `(() => {
    const of = (selector, pseudo) => getComputedStyle(marks.querySelector(selector), pseudo);
    return {
        share: of('.share > i').backgroundColor,
        meter: of('[role=meter]', '::before').backgroundColor,
        swatch: of('.swatch').backgroundColor,
        bar: of('.spark > i:not([data-values])').backgroundColor,
        point: of('.spark > [data-mtt-plot] > div > i').backgroundColor,
        stroke: of('.spark svg').stroke,
        plain: of('p').backgroundColor,
        print: ['.share > i', '.swatch', '.spark > i:not([data-values])', '.spark svg'].map(selector => of(selector).printColorAdjust)
            .concat(of('[role=meter]', '::before').printColorAdjust)
    };
})()`;

for (const name of ['chromium', 'firefox'])
    test(`computed looks in ${name}`, { skip: !browsers[name] && `no ${name} found` }, async t => {
        const page = await launch(name);
        t.after(() => page.close());
        // today is the 11th of the month shown, whenever and wherever the tests run (data-time-zone)
        await page.preload(`Date.now = () => Date.parse('2026-12-11T12:00Z')`);
        await page.open(url);
        const run = expression => page.eval(`(() => { ${expression}; return 0; })()`);
        const emulated = name !== 'chromium' && 'only Chromium emulates media features';

        await t.test('Candy: a date field\'s calendar fills today\'s day with its tile, which gives way to the chosen fill', async () => {
            await page.eval(geometry('candy'));
            const TODAY = `(() => {
                const day = document.querySelector('.calendar[popover]:popover-open td[aria-current]');
                const tile = getComputedStyle(day, '::before');
                return [day.getAttribute('aria-selected'), tile.content, tile.top, tile.left];
            })()`;
            const open = async value => {
                await run(`due.value = '${value}'; const field = due.previousElementSibling; field.focus(); field.click()`);
                assert.equal(await until(page, `document.querySelector('.calendar[popover]:popover-open') !== null`, true), true);
            };
            await open('2026-12-25');
            assert.deepEqual(await page.eval(TODAY), ['false', '""', '0px', '0px']);
            await run(`document.querySelector('.calendar[popover]').hidePopover()`);
            await open('2026-12-11');
            assert.deepEqual((await page.eval(TODAY)).slice(0, 2), ['true', 'none']);
            await run(`document.querySelector('.calendar[popover]').hidePopover(); due.value = '2026-12-25'`);
            // a month view's today keeps the tile inset, as every grid's does
            const [content, top] = await page.eval(`(() => {
                const tile = getComputedStyle(month.querySelector('td[aria-current]'), '::before');
                return [tile.content, parseFloat(tile.top)];
            })()`);
            assert.equal(content, '""');
            assert.ok(top > 0, `the month view's tile is inset: ${top}`);
        });

        // pre-promoted so the text doesn't snap as the bounce settles; a trigger keeps its layer like its neighbors
        await t.test('Candy: a button that bounces is on a layer of its own', async () => {
            await run(`document.body.insertAdjacentHTML('beforeend', '<p id="buttons"><button>Plain</button><button class="ghost">Ghost</button>'
                + '<button popovertarget="nowhere">Trigger</button><button disabled>Off</button><button role="tab">Tab</button></p>')`);
            const LAYERS = `[...buttons.children].map(button => getComputedStyle(button).willChange)`;
            assert.deepEqual(await page.eval(LAYERS), ['translate, scale', 'translate, scale', 'translate, scale', 'auto', 'auto']);
        });

        await t.test('Candy: without motion nothing bounces, and no button takes a layer', { skip: emulated }, async () => {
            await page.emulate({ 'prefers-reduced-motion': 'reduce' });
            try {
                assert.deepEqual(await page.eval(`[...buttons.children].map(button => getComputedStyle(button).willChange)`), ['auto', 'auto', 'auto', 'auto', 'auto']);
            } finally {
                await page.emulate({ 'prefers-reduced-motion': 'no-preference' });
            }
        });

        // Shell's list is style/base.css's, which Candy keeps, and the rule's background-size (shell/panel.css)
        await t.test('Shell: a summary\'s rule folds with its panel', async () => {
            await run(`document.body.insertAdjacentHTML('beforeend', '<details id="fold"><summary>More</summary><p>Text</p></details>')`);
            const FOLDS = `getComputedStyle(fold.firstElementChild).transitionProperty`;
            const base = await page.eval(FOLDS);
            await page.eval(geometry('shell'));
            const property = await page.eval(FOLDS);
            // a panel folds only with interpolate-size, and where it snaps its summary does too
            if (await page.eval(`CSS.supports('interpolate-size: allow-keywords')`))
                assert.deepEqual([base, property], ['padding-bottom, margin-bottom, min-height', `${base}, background-size`]);
            else
                assert.ok(!/padding|background/.test(property), property);
        });

        await t.test('Shell: without motion a summary stands still', { skip: emulated }, async () => {
            await page.emulate({ 'prefers-reduced-motion': 'reduce' });
            try {
                assert.equal(await page.eval(`getComputedStyle(fold.firstElementChild).transitionProperty`), 'none');
            } finally {
                await page.emulate({ 'prefers-reduced-motion': 'no-preference' });
            }
        });

        await t.test('the marks are the data: they keep their colors on paper', async () => {
            await run(`document.body.insertAdjacentHTML('beforeend', ${JSON.stringify(marks)}); mtt.refresh()`);
            assert.deepEqual((await page.eval(MARKS)).print, ['exact', 'exact', 'exact', 'exact', 'exact']);
        });

        await t.test('the marks are the data: they keep their colors in forced colors', { skip: emulated }, async () => {
            const before = await page.eval(MARKS);
            await page.emulate({ 'forced-colors': 'active' });
            try {
                const forced = await page.eval(MARKS);
                assert.notEqual(forced.plain, before.plain, 'forced colors repaint what is not a mark');
                assert.deepEqual({ ...forced, plain: before.plain }, before);
            } finally {
                await page.emulate({ 'forced-colors': 'none' });
            }
        });
    });
