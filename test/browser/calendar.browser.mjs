// A month view and a date field under trusted input in Chromium and Firefox: npm run test:browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { browsers, launch, until, watch } from './driver.mjs';

const url = new URL('./calendar.html', import.meta.url).href;
const near = (actual, expected, message, by = 1) => assert.ok(Math.abs(actual - expected) <= by, `${message}: ${actual} is not ${expected}`);

// the boxes of the month view's days, of those shown, and of what else tells a grid from an agenda
const MONTH = `(() => {
    const box = element => element.getBoundingClientRect().toJSON();
    const cells = [...month.querySelectorAll('td')];
    return {
        month: box(month),
        head: month.querySelector('thead').checkVisibility(),
        cells: cells.map(box),
        shown: cells.filter(cell => cell.checkVisibility()).map(cell => cell.querySelector('time').dateTime),
        weekday: month.querySelector('td:has(#release) > time > small').checkVisibility(),
        date: month.querySelector('#release time').checkVisibility(),
        title: box(title),
        item: box(release),
        day: box(release.parentElement),
        overflows: month.scrollWidth > month.clientWidth
    };
})()`;
const PICKER = `(() => {
    const box = element => element.getBoundingClientRect().toJSON();
    const picker = document.querySelector('.calendar[popover]');
    return {
        open: picker.matches(':popover-open'),
        picker: box(picker),
        field: box(field),
        days: [...picker.querySelectorAll('td > time')].map(box),
        title: picker.querySelector('strong').textContent,
        focused: document.activeElement === field,
        cursor: field.getAttribute('aria-activedescendant')?.slice(-10) ?? null
    };
})()`;

for (const name of ['chromium', 'firefox'])
    test(`calendar in ${name}`, { skip: !browsers[name] && `no ${name} found` }, async t => {
        const page = await launch(name);
        t.after(() => page.close());
        await page.preload(watch);
        await page.open(url);
        const run = expression => page.eval(`(() => { ${expression}; return 0; })()`);
        await run(`window.field = due.previousElementSibling; window.seen = []; for (const type of ['input', 'change']) due.addEventListener(type, () => seen.push(type))`);
        const open = (wanted = true) => until(page, `document.querySelector('.calendar[popover]').matches(':popover-open')`, wanted);
        const click = async selector => {
            const box = await page.eval(`document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect().toJSON()`);
            await page.click(box.left + box.width / 2, box.top + box.height / 2);
        };
        // where the headless window has no focus, a click doesn't open the picker but the script does
        const expand = async () => {
            await click('#due-field, input[role=combobox]');
            if (!await open(true))
                await run('field.focus(); field.click()');
            assert.equal(await open(), true);
        };

        await t.test('a month has seven even columns, and its items keep to their days', async () => {
            const { month, head, cells, shown, weekday, date, title, item, day, overflows } = await page.eval(MONTH);
            assert.deepEqual([head, shown.length, shown[0], weekday, date, overflows], [true, 35, '2026-11-30', false, false, false]);
            assert.ok(title.height > 0 && title.bottom <= cells[0].top, 'a header of the page\'s stays over the month');
            for (const cell of cells)
                near(cell.width, month.width / 7, 'a day is a seventh of the month');
            assert.ok(item.left >= day.left && item.right <= day.right, 'a long item keeps to its day');
        });

        await t.test('with no room for seven columns, the days that hold items stack as an agenda', async () => {
            await run(`month.style.width = '400px'`);
            const { month, head, cells, shown, weekday, item, overflows } = await page.eval(MONTH);
            // the day of a neighbouring month goes with the empty ones
            assert.deepEqual([head, shown, weekday, overflows], [false, ['2026-12-09', '2026-12-19'], true, false]);
            for (const cell of cells.filter(cell => cell.width))
                near(cell.width, month.width, 'a day takes the whole width');
            assert.ok(item.right <= month.right && item.width > 250, 'an item takes the room beside its day');
            await run(`month.style.width = '700px'`);
            assert.equal((await page.eval(MONTH)).shown.length, 35);
        });

        await t.test('the picker opens under its field, with even square days, and keeps its size from month to month', async () => {
            await expand();
            const first = await page.eval(PICKER);
            near(first.picker.left, first.field.left, 'the picker starts where the field does');
            assert.ok(first.picker.top >= first.field.bottom, 'the picker is under the field');
            assert.equal(first.days.length, 42);
            for (const day of first.days) {
                near(day.width, first.days[0].width, 'days are as wide as each other', .5);
                near(day.height, day.width, 'a day is square', 2);
            }
            assert.ok(first.days[0].width > 20, 'in a narrow container the picker is still a month');
            assert.equal(first.title, 'December 2026');
            assert.deepEqual(await page.eval(`['2026-12-02', '2026-12-03'].map(day => getComputedStyle(document.querySelector('.calendar[popover] td:has(time[datetime="' + day + '"])')).cursor)`), ['not-allowed', 'pointer']);

            // February 2027 fills four weeks, and is still drawn as six
            await click('.calendar[popover] > header > button:last-of-type');
            await click('.calendar[popover] > header > button:last-of-type');
            const later = await page.eval(PICKER);
            assert.deepEqual([later.open, later.title, later.picker.height, later.picker.width], [true, 'February 2027', first.picker.height, first.picker.width]);
            await click('.calendar[popover] > header > button:first-of-type');
            await click('.calendar[popover] > header > button:first-of-type');

            // min rules out November: a press on that step changes nothing, and leaves the focus where it was
            const before = (await page.eval(PICKER)).focused;
            await click('.calendar[popover] > header > button:first-of-type');
            const still = await page.eval(PICKER);
            assert.deepEqual([still.open, still.title, still.focused], [true, 'December 2026', before]);
        });

        await t.test('a click on a day makes it the value, which the date input reports, and closes the picker', async () => {
            await click('.calendar[popover] td:has(time[datetime="2026-12-02"])');
            assert.deepEqual([await open(), await page.eval('due.value')], [true, '2026-12-25']);
            await click('.calendar[popover] td:has(time[datetime="2026-12-18"])');
            assert.equal(await open(false), false);
            assert.deepEqual(await page.eval('[due.value, field.value, field.getAttribute("aria-expanded"), seen]'), ['2026-12-18', '18/12/2026', 'false', ['input', 'change']]);
        });

        // headless Firefox has no focus, so no keys reach the field
        await t.test('typed and picked by the keyboard', { skip: name === 'firefox' && 'needs the focus' }, async () => {
            await run('field.focus(); field.select(); seen.length = 0');
            for (const digit of '05012027')
                await page.key(digit);
            await page.key('Tab');
            assert.deepEqual(await page.eval('[due.value, field.value, seen, document.activeElement !== field]'), ['2027-01-05', '05/01/2027', ['input', 'change'], true]);
            // the year 0 names no date: the value stays
            await run('field.focus(); field.select()');
            for (const digit of '01010000')
                await page.key(digit);
            await page.key('Tab');
            assert.deepEqual(await page.eval('[due.value, field.value, seen.length]'), ['2027-01-05', '05/01/2027', 2]);

            await run('field.focus()');
            await page.key('ArrowDown');
            assert.deepEqual([await open(), (await page.eval(PICKER)).cursor], [true, '2027-01-05']);
            await page.key('ArrowRight');
            await page.key('ArrowDown');
            const moved = await page.eval(PICKER);
            assert.deepEqual([moved.cursor, moved.focused], ['2027-01-13', true]);
            // the mark is the kit's own, on the day: Shell's brackets
            assert.notEqual(await page.eval(`getComputedStyle(document.querySelector('.calendar[popover] time.focus')).borderImageSource`), 'none');
            await page.key('Enter');
            assert.equal(await open(false), false);
            assert.deepEqual(await page.eval('[due.value, field.value]'), ['2027-01-13', '13/01/2027']);
            await page.key('ArrowDown');
            await page.key('Escape');
            assert.deepEqual([await open(false), await page.eval('due.value')], [false, '2027-01-13']);
        });

        await t.test('a fieldset disables its field, and a form takes one tied to it from outside', async () => {
            assert.deepEqual(await page.eval(`[off.previousElementSibling.matches(':disabled'), off.parentElement.querySelector('button[data-mtt-clear]').hidden]`), [true, true]);
            assert.deepEqual(await page.eval('[apart.previousElementSibling.form === host, host.checkValidity()]'), [true, true]);
            // the field speaks for its date input, and a reset reaches it
            await run(`apart.value = ''; mtt.refresh(apart)`);
            assert.deepEqual(await page.eval('[host.checkValidity(), apart.previousElementSibling.validationMessage !== ""]'), [false, true]);
            await run('host.reset()');
            assert.equal(await until(page, 'apart.previousElementSibling.value', '20/12/2026'), '20/12/2026');
        });

        await t.test('the picker closes as its field goes, and nothing is left watching', async () => {
            await expand();
            await run('host.hidden = true');
            assert.equal(await open(false), false);
            assert.equal(await page.eval('field.getAttribute("aria-expanded")'), 'false');
            assert.equal(await until(page, 'idle()', true), true);
        });

        assert.deepEqual(await page.eval('errors'), []);
    });
