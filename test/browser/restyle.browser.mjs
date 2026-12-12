// What a small change costs in Chromium: npm run test:browser.
// A :has() before the last compound of a selector makes each change restyle whatever that selector could style, so it ends
// in something rare or the :has() moves to the last compound: li > :first-child:has(~ menu), not li:has(> menu) > :first-child.
// A combobox opening also restyles the anchored marker and clear button of every other field in the page (picker.css),
// two elements or so each. The demo's fields bring that near a twentieth of it, so the bound is a sixteenth.
import test from 'node:test';
import assert from 'node:assert/strict';
import { browsers, launch } from './driver.mjs';

// the geometry named in the address arrives after the first paint, and the transitions it starts are restyles of their own
const settled = `Promise.all(document.getAnimations()
    .filter(animation => Number.isFinite(animation.effect.getComputedTiming().endTime))
    .map(animation => animation.finished.catch(() => {}))).then(() => true)`;

const demo = new URL('../../dist/index.html', import.meta.url).href;
const changes = {
    'an element added': `document.querySelector('main section').append(document.createElement('div'))`,
    'a field disabled': `document.querySelector('main label > input:not([type])').disabled = true`,
    'a field made invalid': `document.querySelector('main label > input:not([type])').setAttribute('aria-invalid', 'true')`,
    'a combobox opened': `document.querySelector('main label > input[role=combobox]').setAttribute('aria-expanded', 'true')`,
    'a class added': `document.querySelector('main section').classList.add('error')`,
    'a paragraph hidden': `document.querySelector('main section p').hidden = true`
};

for (const geometry of ['shell', 'candy'])
    for (const width of [1400, 500])
        test(`a small change restyles a small part of the demo, ${geometry} at ${width}px`, { skip: !browsers.chromium && 'no chromium found' }, async t => {
            const page = await launch('chromium', { width });
            t.after(() => page.close());
            await page.open(`${demo}?geometry=${geometry}`);
            await page.eval(settled);
            const all = await page.eval('document.querySelectorAll("*").length');
            for (const [name, change] of Object.entries(changes)) {
                const restyled = await page.restyled(change);
                assert.ok(restyled < all / 16, `${name} restyled ${restyled} of ${all} elements`);
            }
        });
