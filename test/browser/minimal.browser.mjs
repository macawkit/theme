// The minimal builds on their demo page, dist/minimal.html, in Chromium and Firefox: npm run test:browser.
// What they hold works, and what they leave out is out of both the stylesheet and the script.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { browsers, launch, until, wait, watch } from './driver.mjs';

const demo = new URL('../../dist/minimal.html', import.meta.url).href;

// the extras' own hooks and rules; the field and button rules a picker or combobox shares with other controls stay, as do
// the lists that name an extra's popover among the others (a calendar, the rest of its full day, a combobox's list, a
// picker's swatches): there it is followed by a comma, as the kit's own popover ends each list, or it is the key the
// build names after such a list
test('minimal.css holds none of the extras\' own rules', () => {
    const css = readFileSync(new URL('../../dist/minimal.css', import.meta.url), 'utf8');
    assert.deepEqual(css.match(/data-mtt-(chart|tip|lead|value|name|empty|plot|end|other|more|shown|showing|field)|\.calendar(?!\)?\[popover\][,)]| td\)? ?> ?\[popover\][,)]|\) ?[,{])|data-optimum|anchor-scope|button\.picker\s*[{>&[]|inputmode=|\[data-mtt-clear\][^,)]*\{|\[role=listbox\]\[popover\](?!,)|\[role=option\] ?> ?input|data-empty|\.swatches\[popover\](?!,)|swatch-(columns|grid)|li ?> ?menu/g), null);
});

// icon.css is optional: what a main stylesheet draws, and the icons the script makes, are in it
test('the main stylesheets hold the icons the kit draws itself', () => {
    for (const file of ['index.css', 'minimal.css']) {
        const css = readFileSync(new URL(`../../dist/${file}`, import.meta.url), 'utf8');
        const used = new Set([...css.matchAll(/var\((--mtt-icon-[\w-]+)/g)].map(([, name]) => name));
        assert.ok(used.size > 0, file);
        assert.deepEqual([...used].filter(name => !css.includes(`${name}:`)), [], file);
        for (const name of ['calendar', 'clock', 'chevron-left', 'chevron-right'])
            assert.match(css, new RegExp(`\\.i-${name}\\b`), file);
    }
});

// the guard closes on a blurred window only the dropdowns each module registers: minimal.js names none of the extras'
test('minimal.js names none of the extras\' popovers', () => {
    const js = readFileSync(new URL('../../dist/minimal.js', import.meta.url), 'utf8');
    assert.deepEqual(js.match(/swatches|listbox|calendar|picker|combobox/g), null);
});

for (const name of ['chromium', 'firefox'])
    test(`the minimal builds in ${name}`, { skip: !browsers[name] && `no ${name} found` }, async t => {
        const page = await launch(name, { width: 1400 });
        t.after(() => page.close());
        await page.preload(watch);
        await page.open(demo);
        const run = expression => page.eval(`(() => { ${expression}; return 0; })()`);

        await t.test('the page loads the minimal builds and shows nothing they leave out', async () => {
            assert.deepEqual(await page.eval(`[...document.querySelectorAll('link[rel=stylesheet], script[src]')]
                .map(e => e.getAttribute('href') ?? e.getAttribute('src')).filter(url => /^(index|minimal)\\./.test(url))`), ['minimal.css', 'minimal.js']);
            // icon.css is left out, and every icon the page shows is still one it has
            assert.equal(await page.eval(`document.querySelector('link[href*="icon.css"]')`), null);
            assert.deepEqual(await page.eval(`[...document.querySelectorAll('i.icon')].filter(icon => !getComputedStyle(icon).getPropertyValue('--svg')).map(icon => icon.className)`), []);
            assert.deepEqual(await page.eval('Object.keys(mtt)'), ['refresh', 'anchors']);
            assert.equal(await page.eval(`document.querySelectorAll('.chart, .calendar, [role=combobox], button.picker, [popover=hint], .spark > i[data-values], [role=meter][data-warning], [role=meter][data-low], menu[popover] menu').length`), 0);
        });

        await t.test('a dropdown select stays native and still dresses the page', async () => {
            assert.equal(await page.eval(`document.querySelector('select[name=geometry]').checkVisibility()`), true);
            await run(`const select = document.querySelector('select[name=geometry]'); select.value = 'candy'; select.dispatchEvent(new Event('change', { bubbles: true }))`);
            assert.equal(await page.eval(`document.querySelector('link[href*="geometry/"]').getAttribute('href')`), 'geometry/candy.css');
            assert.match(await page.eval('location.search'), /geometry=candy/);
        });

        await t.test('the marks are drawn, and point at nothing', async () => {
            assert.equal(await page.eval(`[...document.querySelectorAll('.spark[data-values]')]
                .every(spark => spark.children.length === spark.dataset.values.split(',').length)`), true);
            // a meter's fill is its share of the range, read by CSS or by the script where CSS can't
            const fills = await page.eval(`[...document.querySelectorAll('main [role=meter]')].map(meter => {
                const now = +meter.getAttribute('aria-valuenow'), min = +(meter.getAttribute('aria-valuemin') ?? 0), max = +(meter.getAttribute('aria-valuemax') ?? 100);
                return [parseFloat(getComputedStyle(meter, '::before').width) / meter.clientWidth, (now - min) / (max - min)];
            })`);
            assert.ok(fills.length > 0);
            for (const [shown, wanted] of fills)
                // a value just above the minimum shows a sliver
                assert.ok(wanted < .02 ? shown > 0 === wanted > 0 : Math.abs(shown - wanted) < .02, `a meter at ${wanted} is filled to ${shown}`);
            const box = await page.eval(`(() => { const part = document.querySelector('main .share > i'); part.scrollIntoView({ block: 'center' }); return part.getBoundingClientRect().toJSON(); })()`);
            await page.move(box.left + box.width / 2, box.top + box.height / 2);
            await wait(200);
            assert.equal(await page.eval(`document.querySelectorAll('[data-mtt-tip], [data-mtt-shown], [data-mtt-showing]').length`), 0);
        });

        await t.test('tabs switch, ranges fill and dialogs open', async () => {
            await run(`window.picked = document.querySelector('main [role=tablist] > [role=tab][aria-selected=false]:not(:disabled, [aria-disabled=true])'); picked.click()`);
            assert.deepEqual(await page.eval(`[...picked.parentElement.querySelectorAll(':scope > [role=tab][aria-selected=true]')].map(tab => tab === picked)`), [true]);
            assert.equal(await page.eval(`[...document.querySelectorAll('main input[type=range]')].every(range => range.style.getPropertyValue('--value') !== '')`), true);
            await run(`document.querySelector('main button[commandfor][command=show-modal]').click()`);
            assert.equal(await until(page, `document.querySelector('dialog:modal') !== null`, true), true);
            await run(`document.querySelector('dialog:modal').close()`);
        });

        await t.test('a listbox, inline swatches and a dropdown keep the rules the extras build on', async () => {
            assert.deepEqual(await page.eval(`['main [role=listbox] > [role=option]:not(tr)', 'main .swatches'].map(selector => getComputedStyle(document.querySelector(selector)).display)`), ['flex', 'flex']);
            await run(`document.querySelector('[popovertarget=bar-one]').click()`);
            assert.deepEqual(await page.eval(`(() => {
                const menu = document.querySelector('#bar-one'), box = menu.getBoundingClientRect(), by = document.querySelector('[popovertarget=bar-one]').getBoundingClientRect();
                return [menu.matches(':popover-open'), getComputedStyle(menu).display, !CSS.supports('position-anchor: auto') || Math.abs(box.top - by.bottom) < 8 && box.width >= by.width];
            })()`), [true, 'flex', true]);
            await run(`document.querySelector('#bar-one').hidePopover()`);
        });

        assert.deepEqual(await page.eval('errors'), []);
    });
