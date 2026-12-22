// The demo as build.mjs writes it into dist/, and its own script, in Chromium and Firefox: npm run test:browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { browsers, launch, until } from './driver.mjs';

const dist = new URL('../../dist/', import.meta.url);
const pages = ['index.html', 'minimal.html', ...readdirSync(new URL('demo/', dist)).filter(file => file.endsWith('.html')).map(file => `demo/${file}`)];
const read = file => readFileSync(new URL(file, dist), 'utf8');

test('the built pages keep none of the sources\' comments', () => {
    for (const file of pages)
        assert.equal(read(file).match(/<!--[^]*?-->/)?.[0], undefined, file);
});

test('the icons section shows each icon its page has, and counts them', () => {
    const [own, library] = ['style/icon.css', 'icon.css'].map(file => [...readFileSync(new URL(`../../src/${file}`, import.meta.url), 'utf8').matchAll(/^\.i-([\w-]+)\s*\{/gm)].map(([, name]) => name));
    assert.ok(own.length > 0 && library.length > 0);
    // the minimal page leaves the library out
    for (const [file, icons] of [['index.html', [...own, ...library]], ['minimal.html', own], ['demo/icons.html', [...own, ...library]]]) {
        const section = read(file).match(/<section class="panel" id="icons"[^]*?<\/section>/)[0];
        assert.deepEqual([...section.matchAll(/<span class="box"><i class="icon i-([\w-]+)"><\/i><\/span><code class="small">i-\1<\/code>/g)].map(([, name]) => name), icons, file);
        assert.equal(section.match(/data-count="(\d+)"/)?.[1], String(icons.length), file);
        if (!file.startsWith('demo/'))
            assert.match(read(file), new RegExp(`<a href="#icons">Icons<small>${icons.length}</small></a>`));
    }
});

test('a section is built alone for each one the demo includes, and nothing else', () => {
    const nav = read('index.html').match(/<nav aria-label="Sections">[^]*?<\/nav>/)[0];
    const sections = [...nav.matchAll(/<a href="#([\w-]+)">/g)].map(([, name]) => `demo/${name}.html`);
    assert.deepEqual(pages.slice(2).sort(), sections.sort());
});

for (const name of ['chromium', 'firefox'])
    test(`the demo's script in ${name}`, { skip: !browsers[name] && `no ${name} found` }, async t => {
        const page = await launch(name, { width: 1400 });
        t.after(() => page.close());

        await t.test('a section alone names the palette ?palette=… dresses it in', async () => {
            const shown = `[document.getElementById('palette-name').textContent, document.querySelector('link[href*="palette/"]').getAttribute('href')]`;
            await page.open(new URL('demo/palette.html?palette=cream', dist).href);
            assert.deepEqual(await page.eval(shown), ['Cream', '../palette/cream.css']);
            await page.open(new URL('demo/palette.html', dist).href);
            assert.deepEqual(await page.eval(shown), ['Hyacinth', '../palette/hyacinth.css']);
            // a name the look can't take leaves the page as it was built
            await page.open(new URL('demo/palette.html?palette=..%2Fx', dist).href);
            assert.deepEqual(await page.eval(shown), ['Hyacinth', '../palette/hyacinth.css']);
        });

        await t.test('the sidebar marks the section that shows the most of itself', async () => {
            await page.open(new URL('index.html', dist).href);
            // its visible height, inside the window and whatever scrolls it
            const most = `(() => {
                let best = null, most = 0;
                for (const link of document.querySelectorAll('.app > aside nav a')) {
                    const section = document.getElementById(link.hash.slice(1));
                    let { top, bottom } = section.getBoundingClientRect();
                    top = Math.max(top, 0);
                    bottom = Math.min(bottom, innerHeight);
                    for (let box = section.parentElement; box; box = box.parentElement)
                        if (getComputedStyle(box).overflowY !== 'visible') {
                            const rect = box.getBoundingClientRect();
                            top = Math.max(top, rect.top);
                            bottom = Math.min(bottom, rect.bottom);
                        }
                    if (bottom - top > most)
                        [best, most] = [link.hash, bottom - top];
                }
                return best;
            })()`;
            const current = `document.querySelector('.app > aside nav a[aria-current=true]')?.hash ?? null`;
            for (const id of ['icons', 'table', 'dialog']) {
                await page.eval(`document.getElementById('${id}').scrollIntoView({ block: 'start', behavior: 'instant' })`);
                const wanted = await until(page, most, `#${id}`, 1000);
                assert.ok(wanted, id);
                assert.equal(await until(page, current, wanted, 1000), wanted, id);
            }
        });
    });

// a picker's swatches open as rows of --swatch-columns, as many as fit: [columns, rows] of each of the demo's
const GRID = `(async () => {
    const grids = {};
    for (const swatches of document.querySelectorAll('.swatches[popover]')) {
        swatches.showPopover({ source: document.querySelector(\`[popovertarget="\${swatches.id}"]\`) });
        const boxes = [...swatches.children].map(swatch => swatch.getBoundingClientRect());
        grids[swatches.id] = [new Set(boxes.map(box => Math.round(box.left))).size, new Set(boxes.map(box => Math.round(box.top))).size];
        swatches.hidePopover();
    }
    return grids;
})()`;

for (const name of ['chromium', 'firefox'])
    for (const geometry of ['shell', 'candy'])
        for (const width of [1400, 500])
            test(`a picker's swatches open in rows, ${geometry} at ${width}px in ${name}`, { skip: !browsers[name] && `no ${name} found` }, async t => {
                const page = await launch(name, { width });
                t.after(() => page.close());
                await page.open(new URL(`index.html?geometry=${geometry}`, dist).href);
                // in a label and alone, 16 in 8 columns; a small one sets 4
                assert.deepEqual(await until(page, GRID, { 'picker-colors': [8, 2], 'picker-alone': [8, 2], 'picker-alone-small': [4, 2] }, 2000),
                    { 'picker-colors': [8, 2], 'picker-alone': [8, 2], 'picker-alone-small': [4, 2] });
            });
