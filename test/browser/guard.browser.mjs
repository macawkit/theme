// Guarded popovers under trusted input in Chromium and Firefox: npm run test:browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { atPaint, browsers, launch, until, wait, watch } from './driver.mjs';

const page = new URL('./page.html', import.meta.url).href;
const demo = new URL('../../dist/index.html', import.meta.url).href;

// a combobox in a scrolling pane, its list outside it, as the README shows it
const combobox = `<style>#hide:checked ~ #scroller #host { display: none }</style><input type="checkbox" id="hide">
<div id="scroller" style="height: 120px; overflow: auto; width: 300px"><div id="host">
<label id="label">Pick <input id="field" role="combobox" aria-controls="list" aria-expanded="false" autocomplete="off"></label>
</div><div style="height: 600px"></div></div>
<div role="listbox" id="list" popover><div role="option" id="one">Alpha</div><div role="option" id="two">Beta</div></div>`;

// Firefox fires no focusout for a focused field removed or hidden, so there the guard alone closes the list
const goneFields = {
    'the field removed': 'field.remove()',
    'the field hidden': 'field.hidden = true',
    'an ancestor not displayed': 'host.style.display = "none"',
    'a stylesheet rule hiding an ancestor': 'hide.checked = true',
    'the field disabled': 'field.disabled = true',
    'an ancestor made inert': 'host.inert = true',
    'the field scrolled out of its pane': 'scroller.scrollTop = 400'
};

const triggers = {
    menu: `<menu popover id="pop"><li><button>One</button></li></menu>`,
    picker: `<div class="swatches" id="pop" role="radiogroup" aria-label="Color" popover><input type="radio" name="c" value="1" style="--color: var(--color-category-1)"></div>`
};
const trigger = (kind, other = '') => `${other}<div id="host" style="margin: 20px">
    <button type="button" id="button"${kind === 'picker' ? ' class="picker"' : ''} popovertarget="pop">Open</button></div>${triggers[kind]}`;
const goneTriggers = [
    ['menu', 'removed', 'button.remove()'],
    ['menu', 'with an ancestor not displayed', 'host.style.display = "none"'],
    ['menu', 'made inert', 'button.inert = true'],
    ['picker', 'disabled', 'button.disabled = true']
];

for (const name of ['chromium', 'firefox'])
    test(`guarded popovers in ${name}`, { skip: !browsers[name] && `no ${name} found` }, async t => {
        const page_ = await launch(name);
        t.after(() => page_.close());
        await page_.preload(watch);
        const run = expression => page_.eval(`(() => { ${expression}; return 0; })()`);
        const rect = selector => page_.eval(`document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect().toJSON()`);
        const click = async selector => {
            const box = await rect(selector);
            await page_.click(box.left + 10, box.top + box.height / 2);
        };
        const open = (selector, wanted = true) => until(page_, `document.querySelector(${JSON.stringify(selector)}).matches(':popover-open')`, wanted);
        const still = async selector => {
            await wait(300);
            return page_.eval(`document.querySelector(${JSON.stringify(selector)}).matches(':popover-open')`);
        };
        const clean = async (label = 'clean') => {
            assert.equal(await page_.eval('idle()'), true, label);
            assert.deepEqual(await page_.eval('errors'), [], label);
        };
        // the page loads once; each case clears it and waits for the guards it left to end
        let loaded = false;
        const fresh = async markup => {
            if (loaded) {
                // kept window properties would shadow the next case's ids
                await run('document.body.replaceChildren(); scrollTo(0, 0); delete window.button; delete window.kept');
                await until(page_, 'idle()', true);
                await run('errors.length = 0');
            } else {
                await page_.open(page);
                loaded = true;
            }
            await run(`document.body.insertAdjacentHTML('afterbegin', ${JSON.stringify(markup)}); mtt.refresh()`);
        };
        // where the headless window has no focus, a click doesn't open a list but the keyboard does
        const expand = async selector => {
            await click(selector);
            if (!await until(page_, `document.querySelector('[role=listbox]:popover-open') !== null`, true, 200))
                await page_.key('ArrowDown');
            await until(page_, `document.querySelector('[role=listbox]:popover-open') !== null`, true);
        };
        // an invoker counts as scrolled out only once the intersection observer saw it in sight, a frame later
        const frames = () => page_.eval('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
        const collapsed = (expression = 'kept.field') => until(page_, `${expression}.getAttribute('aria-expanded')`, 'false');

        for (const [way, hide] of Object.entries(goneFields))
            await t.test(`a combobox list closes, and its field collapses, with ${way}`, async () => {
                await fresh(combobox);
                // the focus is elsewhere, so the field's focusout can't be what closes the list
                await run(`field.setAttribute('aria-expanded', 'true'); list.popover = 'manual'; list.showPopover({ source: field })`);
                assert.equal(await open('#list'), true);
                await frames();
                await run(`window.kept = { field, list }; ${hide}`);
                assert.equal(await until(page_, 'kept.list.matches(":popover-open")', false), false);
                assert.equal(await collapsed(), 'false');
                await clean(way);
            });

        await t.test('a dropdown built from a select, removed with its list, collapses and leaves no error', async () => {
            await fresh(`<div id="wrap"><label>Plan <select data-dropdown><option>Free</option><option>Team</option></select></label></div>`);
            await expand('[role=combobox]');
            await run('window.kept = wrap; wrap.remove()');
            assert.equal(await collapsed(`kept.querySelector('[role=combobox]')`), 'false');
            await clean();
        });

        await t.test('a list removed while open collapses its field', async () => {
            await fresh(combobox);
            await run(`field.setAttribute('aria-expanded', 'true'); list.showPopover({ source: field })`);
            assert.equal(await open('#list'), true);
            // after the observers first reported
            await frames();
            await run('list.remove()');
            assert.equal(await collapsed('field'), 'false');
            await clean();
        });

        for (const [kind, way, hide] of goneTriggers)
            await t.test(`a ${kind} closes with its trigger ${way}, unpainted`, async () => {
                await fresh(trigger(kind));
                await click('#button');
                assert.equal(await open('#pop'), true);
                const painted = await page_.eval(`(() => {
                    window.button = button;
                    const painted = ${atPaint('pop.matches(":popover-open")')};
                    ${hide};
                    return painted;
                })()`);
                assert.equal(painted, false);
                if (kind === 'picker')
                    assert.equal(await collapsed('button'), 'false');
                await clean(way);
            });

        await t.test('mtt.anchors() adds its closed to a built-in kind\'s: both run', async () => {
            await fresh(combobox);
            await run(`window.closings = []; mtt.anchors('[popover]', (popover, invoker) => closings.push([popover.id, invoker.id]))`);
            await run(`field.setAttribute('aria-expanded', 'true'); list.showPopover({ source: field })`);
            assert.equal(await open('#list'), true);
            await run('window.kept = { field, list }; field.remove()');
            assert.equal(await collapsed(), 'false');
            assert.deepEqual(await page_.eval('closings'), [['list', 'field']]);
            await clean();
        });

        // as with a native popover, a trigger that only fades, hides or turns click-through keeps its menu
        for (const rule of ['opacity: 0', 'visibility: hidden'])
            await t.test(`a hover-revealed trigger (${rule}) keeps its menu while the pointer picks an item`, async () => {
                await fresh(`<style>.row .act { ${rule} } .row:hover .act { opacity: 1; visibility: visible }</style>
                    <div class="row" style="display: flex; gap: 20px; padding: 10px; width: 400px"><span>Invoice</span><button type="button" class="act" id="button" popovertarget="pop">Actions</button></div>
                    <menu popover id="pop" style="position: fixed; inset: auto; left: 20px; top: 200px; margin: 0"><li><button id="item" onclick="window.picked = true">Delete</button></li></menu>`);
                const box = await rect('#button');
                await page_.move(box.left + 10, box.top + box.height / 2);
                await click('#button');
                assert.equal(await open('#pop'), true);
                const item = await rect('#item');
                await page_.move(item.left + 10, item.top + item.height / 2);
                assert.equal(await still('#pop'), true);
                await click('#item');
                assert.equal(await page_.eval('window.picked === true'), true);
                await clean(rule);
            });

        await t.test('a trigger gone busy keeps its menu open', async () => {
            await fresh(trigger('menu'));
            await click('#button');
            assert.equal(await open('#pop'), true);
            await run('button.setAttribute("aria-busy", "true")');
            assert.equal(await still('#pop'), true);
            assert.equal(await page_.eval('getComputedStyle(button).pointerEvents'), 'none');
        });

        await t.test('a drawer closes with the button that opened it', async () => {
            await fresh(`<button type="button" id="button" popovertarget="nav">Menu</button>
                <div class="app"><aside popover id="nav"><nav><a href="#x">Link</a></nav><button type="button" popovertarget="nav" popovertargetaction="hide">Close</button></aside></div>`);
            await click('#button');
            assert.equal(await open('#nav'), true);
            await run('button.hidden = true');
            assert.equal(await open('#nav', false), false);
            await clean();
        });

        await t.test('a state change elsewhere while a menu opens keeps it guarded', async () => {
            await fresh(trigger('menu', '<input id="other">'));
            await run(`pop.addEventListener('beforetoggle', () => other.disabled = !other.disabled)`);
            await click('#button');
            assert.equal(await open('#pop'), true);
            await run('button.remove()');
            assert.equal(await open('#pop', false), false);
            await clean();
        });

        await t.test('a popover shown by script without a source is not guarded', async () => {
            await fresh(trigger('menu'));
            await run('button.hidden = true; pop.showPopover()');
            assert.equal(await open('#pop'), true);
            assert.equal(await still('#pop'), true);
        });

        // an inline link has no box to resize-observe, so the intersection observer sees it go
        for (const [invoker, markup] of [['button', '<button type="button" id="button" interestfor="tip">Hover</button>'], ['inline link', '<a href="#x" id="button" interestfor="tip">Hover</a>']])
            await t.test(`an author hint closes with its [interestfor] ${invoker}, removed later or at once`, async () => {
                for (const when of ['later', 'at once']) {
                    await fresh(`<p>${markup}</p><div popover="hint" id="tip">Hint</div>`);
                    if (when === 'later') {
                        await run('tip.showPopover({ source: button })');
                        assert.equal(await open('#tip'), true);
                        await run('button.remove()');
                    } else
                        await run('tip.showPopover({ source: button }); button.remove()');
                    assert.equal(await open('#tip', false), false, when);
                    await clean(when);
                }
            });

        await t.test('a menu shared by two triggers follows the one that opened it', async () => {
            await fresh(trigger('menu', '<button type="button" id="other" popovertarget="pop">Also</button>'));
            await click('#other');
            assert.equal(await open('#pop'), true);
            await run('host.style.display = "none"');
            assert.equal(await still('#pop'), true);
            await run('pop.hidePopover(); host.style.display = ""');
            await click('#button');
            assert.equal(await open('#pop'), true);
            await run('host.style.display = "none"');
            assert.equal(await open('#pop', false), false);
            await clean();
        });

        await t.test('a picker opened off-screen to show its message stays open', async () => {
            await fresh(`<form><div style="height: 2000px"></div><label>Color <button type="button" class="picker" id="button" popovertarget="pop">Pick</button></label>
                <div class="swatches" id="pop" role="radiogroup" aria-label="Color" popover><input type="radio" name="c" value="1" required style="--color: var(--color-category-1)"></div></form>`);
            await run('document.querySelector("form").requestSubmit()');
            assert.equal(await open('#pop'), true);
            assert.equal(await still('#pop'), true);
        });

        await t.test('the window or tab leaving closes an open menu, picker or list', async t => {
            for (const [markup, opener] of [[trigger('menu'), '#button'], [trigger('picker'), '#button'], [combobox, '#field']]) {
                await fresh(markup);
                await (opener === '#field' ? expand(opener) : click(opener));
                await page_.away();
                const hidden = await until(page_, `document.querySelector('[popover]:popover-open') === null`, true, 300);
                if (!hidden && name === 'firefox') {
                    t.skip('headless Firefox never has the window focus to lose, and keeps a background tab visible');
                    return;
                }
                assert.equal(hidden, true, markup);
                // a headless window never loses the focus to another one, so that is only told
                await (opener === '#field' ? expand(opener) : click(opener));
                await run('dispatchEvent(new FocusEvent("blur"))');
                assert.equal(await until(page_, `document.querySelector('[popover]:popover-open') === null`, true), true, markup);
            }
        });

        for (const geometry of ['shell', 'candy'])
            await t.test(`in ${geometry}, a list, menu and swatches sit below their own trigger, a list at least as wide as its field`, async () => {
                await page_.open(page);
                // a new link, as Firefox fires no load for a file: stylesheet changed in place
                await page_.eval(`new Promise(resolve => {
                    const link = document.querySelector('link[href*="geometry/"]');
                    const next = link.cloneNode();
                    next.onload = () => { link.remove(); resolve(); };
                    next.href = link.href.replace(/geometry\\/\\w+/, 'geometry/${geometry}');
                    link.after(next);
                })`);
                await run(`document.body.insertAdjacentHTML('afterbegin', \`<div style="display: flex; gap: 40px; align-items: start">
                    <label style="width: 200px">Color <input id="field" role="combobox" aria-controls="list" aria-expanded="false" inputmode="none" data-clear value="Berry"><input type="hidden" value="b"></label>
                    <ul role="listbox" id="list" popover><li role="option" id="a" data-value="a"><span class="swatch" style="--color: var(--color-category-1)"></span>Apricot</li><li role="option" id="b" data-value="b"><span class="swatch" style="--color: var(--color-category-3)"></span>Berry</li></ul>
                    <label style="width: 160px">Plan <select data-dropdown><option>Free</option><option>A much longer plan name</option></select></label>
                    <button type="button" id="button" popovertarget="pop">Menu</button><menu popover id="pop"><li><button>One</button></li></menu></div>\`); mtt.refresh()`);
                // the chosen option's swatch is mirrored into the field
                assert.equal(await page_.eval('field.previousElementSibling?.matches("[data-mtt-lead]")'), true);
                for (const [opener, popover] of [['#field', '#list'], ['label:has(select) > [role=combobox]', 'label:has(select) + [role=listbox]'], ['#button', '#pop']]) {
                    await (opener === '#button' ? click(opener) : expand(opener));
                    assert.equal(await open(popover), true);
                    const [from, to] = [await rect(opener), await rect(popover)];
                    assert.ok(Math.abs(to.left - from.left) < 1, `${popover} left ${to.left} vs ${from.left}`);
                    assert.ok(to.top >= from.bottom && to.top - from.bottom < 12, `${popover} top ${to.top} vs ${from.bottom}`);
                    if (opener !== '#button')
                        assert.ok(to.width >= from.width - 0.5, `${popover} width ${to.width} vs ${from.width}`);
                    await page_.key('Escape');
                    await run('document.activeElement.blur()');
                    assert.equal(await open(popover, false), false);
                }
            });

        await t.test('closing the demo\'s mobile drawer closes the palette list open in it', async () => {
            const phone = await launch(name, { width: 480, height: 800 });
            try {
                await phone.preload(watch);
                await phone.open(demo);
                const press = async selector => {
                    const box = await phone.eval(`document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect().toJSON()`);
                    await phone.click(box.left + 10, box.top + box.height / 2);
                };
                await press('header.mobile button[popovertarget=nav]');
                assert.equal(await until(phone, 'nav.matches(":popover-open")', true), true);
                // wait for the drawer to slide in
                await phone.eval('Promise.all(nav.getAnimations({ subtree: true }).map(animation => animation.finished))');
                // the palette select's dropdown
                await phone.eval(`window.field = document.querySelector('select[name=palette]').previousElementSibling;
                    window.palettes = document.getElementById(field.getAttribute('aria-controls')); 0`);
                await press('[role=combobox]:has(+ select[name=palette])');
                if (!await until(phone, 'palettes.matches(":popover-open")', true, 200))
                    await phone.key('ArrowDown');
                assert.equal(await until(phone, 'palettes.matches(":popover-open")', true), true);
                await phone.eval('nav.hidePopover()');
                assert.equal(await until(phone, 'palettes.matches(":popover-open")', false), false);
                assert.equal(await until(phone, 'field.getAttribute("aria-expanded")', 'false'), 'false');
                assert.deepEqual(await phone.eval('errors'), []);
            } finally {
                await phone.close();
            }
        });
    });
