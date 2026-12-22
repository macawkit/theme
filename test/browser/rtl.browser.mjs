// Right to left in Chromium and Firefox: npm run test:browser.
// What is drawn by an edge is measured in both directions, and one has to be the mirror of the other.
import test from 'node:test';
import assert from 'node:assert/strict';
import { browsers, launch, until } from './driver.mjs';

const demo = new URL('./page.html', import.meta.url).href;

// a phone's width, where the sidebar is a drawer
const markup = `<div class="app">
    <aside id="drawer" popover><nav><a href="#">Link</a></nav></aside>
    <main class="page" style="--page-width: 300px"><header class="sticky" id="sticky"><h1>Title</h1></header>
        <nav class="crumbs"><a href="#" id="crumb">One</a><a href="#" aria-current="page">Two</a></nav>
        <label>Pick <select id="select"><option>One</option></select></label>
        <label>File <input type="file" id="file"></label>
        <input type="range" id="range" value="25">
        <input type="checkbox" class="switch" id="on" checked>
        <input type="radio" id="radio" checked>
    </main>
</div>
<div style="width: 1000px"><div id="probe"></div></div>`;

// a position in px from the left, where it leaves 1000px free; a select's background also has layers at 0%, 50% and
// 100% (0, 500 and 1000px here), which are not the chevron's and are dropped
const px = value => `(probe.style.marginLeft = ${value}.replace('left ', ''), parseFloat(getComputedStyle(probe).marginLeft))`;
const MEASURED = `(() => {
    const of = (element, pseudo) => getComputedStyle(element, pseudo);
    const sticky_ = of(sticky), crumb_ = of(crumb, '::after'), knob = of(on, '::before'), dot = of(radio, '::before');
    probe.style.background = of(range).getPropertyValue('--range-track');
    return {
        sticky: [parseFloat(sticky_.paddingLeft), parseFloat(sticky_.paddingRight)],
        rule: ${px(`sticky_.backgroundPositionX.split(', ')[0]`)},
        separator: [parseFloat(crumb_.left), parseFloat(crumb_.right)],
        chevron: of(select).backgroundPositionX.split(/, (?![^(]*\\))/).map(layer => ${px('layer')}).filter(x => x % 500),
        button: [of(file, '::file-selector-button').marginLeft, of(file, '::file-selector-button').marginRight],
        fill: of(probe).backgroundImage.match(/^linear-gradient\\(([^,]+),/)[1],
        knob: [parseFloat(knob.left), parseFloat(knob.right), new DOMMatrix(knob.transform).e],
        dot: [parseFloat(dot.left), parseFloat(dot.right)]
    };
})()`;
const DRAWER = `(() => {
    const box = drawer.getBoundingClientRect();
    return [Math.round(box.left), Math.round(innerWidth - box.right), Math.sign(parseFloat(getComputedStyle(drawer).translate))];
})()`;

for (const name of ['chromium', 'firefox'])
    for (const geometry of ['shell', 'candy'])
        test(`${geometry} from right to left in ${name}`, { skip: !browsers[name] && `no ${name} found` }, async t => {
            const page = await launch(name, { width: 500 });
            t.after(() => page.close());
            await page.open(demo);
            // a new link, as Firefox fires no load for a file: stylesheet changed in place
            await page.eval(`new Promise(resolve => {
                const link = document.querySelector('link[href*="geometry/"]');
                const next = link.cloneNode();
                next.onload = () => { link.remove(); resolve(); };
                next.href = link.href.replace(/geometry\\/\\w+/, 'geometry/${geometry}');
                link.after(next);
            })`);
            await page.eval(`document.body.style.padding = 0; document.body.innerHTML = ${JSON.stringify(markup)}; mtt.refresh(); 0`);
            // the transitions a turn starts are ended, as a knob slides to its new side
            const turn = dir => page.eval(`document.documentElement.dir = '${dir}'; document.body.offsetWidth;
                document.getAnimations().forEach(animation => animation.finish()); 0`);

            await t.test('what sits by an edge sits by the other one', async () => {
                const ltr = await page.eval(MEASURED);
                await turn('rtl');
                const rtl = await page.eval(MEASURED);
                await turn('ltr');

                // Shell's sticky head has paddings that differ, and a rule that starts where its text does
                assert.deepEqual(rtl.sticky, ltr.sticky.toReversed());
                if (geometry === 'shell') {
                    assert.notEqual(ltr.sticky[0], ltr.sticky[1]);
                    assert.ok(ltr.rule > 0, `${ltr.rule}`);
                    assert.equal(rtl.rule, 1000 - ltr.rule);
                }

                // a separator hangs past the end of its crumb, toward the next one
                assert.ok(ltr.separator[1] < 0 && ltr.separator[0] > 0, `${ltr.separator}`);
                assert.ok(rtl.separator[0] === ltr.separator[1] && rtl.separator[1] > 0, `${rtl.separator}`);

                // a chevron's halves are measured from the end edge, the left one staying on the left
                assert.ok(ltr.chevron.length === 2 && 500 < ltr.chevron[0] && ltr.chevron[0] < ltr.chevron[1], `${ltr.chevron}`);
                assert.deepEqual(rtl.chevron, ltr.chevron.map(x => 1000 - x).toReversed());

                assert.deepEqual(ltr.button.map(parseFloat).map(Math.sign), [0, 1]);
                assert.deepEqual(rtl.button, ltr.button.toReversed());

                // a range grows from its start
                assert.match(ltr.fill, /^(to right|90deg)$/);
                assert.match(rtl.fill, /^(to left|-90deg|270deg)$/);

                // a switch that is on has its knob at the end
                assert.ok(ltr.knob[2] > 0 && ltr.knob[0] < ltr.knob[1], `${ltr.knob}`);
                assert.deepEqual(rtl.knob, [ltr.knob[1], ltr.knob[0], -ltr.knob[2]]);

                // a radio dot stays centered in both directions
                assert.ok(Math.abs(ltr.dot[0] - ltr.dot[1]) < 1 && Math.abs(rtl.dot[0] - rtl.dot[1]) < 1, `${ltr.dot} / ${rtl.dot}`);
            });

            for (const dir of ['ltr', 'rtl'])
                await t.test(`the drawer comes from the start edge and leaves by it, ${dir}`, async () => {
                    await turn(dir);
                    const out = dir === 'rtl' ? 1 : -1;
                    // as it opens it is still where it comes from
                    assert.equal(await page.eval(`drawer.showPopover(), ${DRAWER}[2]`), out);
                    const shown = await until(page, `${DRAWER}[2]`, 0);
                    assert.equal(shown, 0);
                    const [left, right] = await page.eval(DRAWER);
                    assert.equal(dir === 'rtl' ? right : left, 0);
                    assert.ok((dir === 'rtl' ? left : right) > 0);
                    if (geometry === 'shell')
                        assert.match(await page.eval('getComputedStyle(drawer).boxShadow'), dir === 'rtl' ? / -8px 0px 24px/ : / 8px 0px 24px/);
                    // held on its way, wherever a loaded machine would have it by now
                    assert.equal(await page.eval(`drawer.hidePopover(), drawer.getAnimations().forEach(animation => animation.currentTime = 50), ${DRAWER}[2]`), out);
                    assert.equal(await until(page, 'drawer.checkVisibility()', false), false);
                    await turn('ltr');
                });
        });
