// A month view, a date field, a time field and a date and time field under trusted input in Chromium and Firefox: npm run test:browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { browsers, launch, until, wait, watch } from './driver.mjs';

const url = new URL('./calendar.html', import.meta.url).href;
const near = (actual, expected, message, by = 1) => assert.ok(Math.abs(actual - expected) <= by, `${message}: ${actual} is not ${expected}`);

// the boxes of the month view's days, of those shown, and of what else tells a grid from an agenda
const MONTH = `(() => {
    const box = element => element.getBoundingClientRect().toJSON();
    const cells = [...month.querySelectorAll('td')];
    return {
        month: box(month),
        head: month.querySelector('th').checkVisibility(),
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
// the busy month: what each of two days shows and what waits in its popover, the button to it, and the rows' heights
const BUSY = `(() => {
    const box = element => element.getBoundingClientRect().toJSON();
    const name = item => item.querySelector('b').textContent;
    const day = date => {
        const cell = busy.querySelector('td:has(> time[datetime="' + date + '"])');
        return {
            shown: [...cell.querySelectorAll('a.card')].filter(item => item.checkVisibility()).map(name).join(' '),
            cell: [...cell.querySelectorAll(':scope > a.card')].map(name).join(' '),
            rest: [...cell.querySelectorAll(':scope > [popover] > a.card')].map(name).join(' ')
        };
    };
    const more = busy.querySelector('td > button');
    const rest = busy.querySelector('td > [popover]');
    return {
        full: day('2026-12-09'),
        even: day('2026-12-10'),
        made: [busy.querySelectorAll('table').length, busy.querySelectorAll('td > button').length, busy.querySelectorAll('td > [popover]').length],
        more: more && { text: more.textContent, class: more.className, seen: more.checkVisibility(), box: box(more), day: box(more.parentElement), focused: document.activeElement === more },
        rest: rest && { open: rest.matches(':popover-open'), box: box(rest), head: rest.querySelector('header').textContent, href: rest.querySelector('header a')?.getAttribute('href') ?? null },
        rows: [...busy.querySelectorAll('tbody tr')].map(row => Math.round(box(row.cells[0]).height)),
        links: [...busy.querySelectorAll('td > time > a')].map(link => [link.getAttribute('href'), link.getAttribute('aria-description'), link.parentElement.dateTime])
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

// the time field's picker: the same popover, of wheels; a wheel stands on the option in its middle
const CLOCK = `(() => {
    const box = element => element.getBoundingClientRect().toJSON();
    const field = at.previousElementSibling;
    const picker = at.parentElement.nextElementSibling;
    return {
        open: picker.matches(':popover-open'),
        picker: box(picker),
        field: box(field),
        wheels: [...picker.querySelectorAll("[role=listbox]")].map(list => {
            const { top, height } = box(list);
            const options = [...list.children].map(option => ({ text: option.textContent, ...box(option) }));
            return {
                label: list.getAttribute('aria-label'),
                box: box(list),
                row: options[0].height,
                texts: options.map(option => option.text).join(' '),
                stands: options.find(option => Math.abs(option.top + option.height / 2 - top - height / 2) < 1)?.text ?? null
            };
        }),
        chosen: [...picker.querySelectorAll('[aria-selected=true]')].map(option => option.textContent),
        cursor: document.getElementById(field.getAttribute('aria-activedescendant'))?.textContent ?? null,
        value: at.value,
        text: field.value,
        focused: document.activeElement === field
    };
})()`;

for (const name of ['chromium', 'firefox'])
    test(`calendar in ${name}`, { skip: !browsers[name] && `no ${name} found` }, async t => {
        const page = await launch(name);
        t.after(() => page.close());
        await page.preload(watch);
        // today is the 11th of the month shown, whenever and wherever the tests run (data-time-zone)
        await page.preload(`Date.now = () => Date.parse('2026-12-11T12:00Z')`);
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
            // the day of a neighboring month goes with the empty ones, but today stays though it is free
            assert.deepEqual([head, shown, weekday, overflows], [false, ['2026-12-09', '2026-12-11', '2026-12-19'], true, false]);
            for (const cell of cells.filter(cell => cell.width))
                near(cell.width, month.width, 'a day takes the whole width');
            assert.ok(item.right <= month.right && item.width > 250, 'an item takes the room beside its day');

            // a free today says nothing, or data-empty in muted text where an item would stand
            const FREE = `(() => {
                const cell = month.querySelector('td[aria-current=date]');
                const time = cell.querySelector('time');
                const after = getComputedStyle(time, '::after');
                const box = element => element.getBoundingClientRect().toJSON();
                return { content: after.content, color: after.color, bar: getComputedStyle(cell, '::after').content, tile: getComputedStyle(cell, '::before').content,
                    cell: box(cell) };
            })()`;
            const bare = await page.eval(FREE);
            assert.equal(bare.content, 'none');
            await run(`month.dataset.empty = 'Nothing planned'; mtt.refresh(month)`);
            const free = await page.eval(FREE);
            // the geometry's mark of today is the cell's own still
            assert.deepEqual([free.content, free.bar, free.tile], ['"Nothing planned"', bare.bar, bare.tile]);
            assert.notEqual(free.color, await page.eval(`getComputedStyle(month).color`), 'the line is muted');
            near(free.cell.height, bare.cell.height, 'the line takes no room of its own');
            // the month says it no more while today stands in it, but says it once where no day stands
            const NONE = `getComputedStyle(month, '::after').content`;
            assert.equal(await page.eval(NONE), 'none');
            await run(`month.dataset.month = '2027-03'; mtt.refresh(month)`);
            assert.deepEqual([await page.eval(`[...month.querySelectorAll('td')].filter(cell => cell.checkVisibility()).length`), await page.eval(NONE)], [0, '"Nothing planned"']);
            // nor where a day holds items though today is not in the month
            await run(`month.dataset.month = '2026-11'; mtt.refresh(month)`);
            assert.deepEqual([await page.eval(`[...month.querySelectorAll('td')].filter(cell => cell.checkVisibility()).map(cell => cell.querySelector('time').dateTime)`), await page.eval(NONE)],
                [['2026-11-30'], 'none']);
            await run(`month.dataset.month = '2026-12'; mtt.refresh(month)`);
            // but neither in a grid of seven columns
            await run(`month.style.width = '700px'`);
            assert.deepEqual([(await page.eval(FREE)).content, await page.eval(NONE)], ['none', 'none']);
            await run(`delete month.dataset.empty; mtt.refresh(month)`);
            assert.equal((await page.eval(MONTH)).shown.length, 35);
        });

        await t.test('a day is plain without data-day-href, and with it a link named in full', async () => {
            assert.equal(await page.eval(`month.querySelectorAll('td > time a, td > button, td > [popover]').length`), 0);
            const { links } = await page.eval(BUSY);
            assert.equal(links.length, 35);
            // a day of a neighboring month is one too
            assert.deepEqual([links[0], links[9]], [['/week?date=2026-11-30', 'Monday, 30 November 2026', '2026-11-30'], ['/week?date=2026-12-09', 'Wednesday, 9 December 2026', '2026-12-09']]);
            assert.deepEqual(await page.eval(`[...busy.querySelectorAll('td > time')].map(time => time.textContent).slice(0, 3)`), ['Mon30', 'Tue1', 'Wed2']);
            // the picker's days never are
            assert.equal(await page.eval(`document.querySelectorAll('.calendar[popover] a').length`), 0);
        });

        await t.test('a day holds three items, or two and a button to the rest, and every week is as tall', async () => {
            const { full, even, made, more, rows } = await page.eval(BUSY);
            assert.deepEqual([full, even, made], [{ shown: 'One Two', cell: 'One Two', rest: 'Three Four Five' }, { shown: 'Six Seven Eight', cell: 'Six Seven Eight', rest: '' }, [1, 1, 1]]);
            assert.deepEqual([more.text, more.class, more.seen], ['+3', 'alt small', true]);
            near(more.box.width, more.day.width - 20, 'the button takes a line of its day', 2);
            assert.deepEqual(rows, Array(5).fill(rows[0]));

            // data-more words the button, data-items sets how many a day holds, and "all" lets the weeks grow
            await run(`busy.dataset.more = 'Ещё {n}'; busy.dataset.items = '4'; mtt.refresh(busy)`);
            const four = await page.eval(BUSY);
            assert.deepEqual([four.full, four.more.text, four.made, four.rows], [{ shown: 'One Two Three', cell: 'One Two Three', rest: 'Four Five' }, 'Ещё 2', [1, 1, 1], Array(5).fill(four.rows[0])]);
            await run(`delete busy.dataset.more; busy.dataset.items = 'all'; mtt.refresh(busy)`);
            const all = await page.eval(BUSY);
            assert.deepEqual([all.full, all.made], [{ shown: 'One Two Three Four Five', cell: 'One Two Three Four Five', rest: '' }, [1, 0, 0]]);
            assert.ok(all.rows[1] > all.rows[0] + 50 && all.rows[0] === all.rows[4], `only the full week grows: ${all.rows}`);
            await run(`delete busy.dataset.items; mtt.refresh(busy)`);
            assert.deepEqual(await page.eval(BUSY), { ...await page.eval(BUSY), full, even, made, rows });
        });

        await t.test('the button opens the rest of the day in a popover by it, headed by the day', async () => {
            // the busy month is under the fold
            await run('busy.scrollIntoView()');
            await click('#busy td > button');
            assert.equal(await until(page, `${BUSY}.rest.open`, true), true);
            const { full, more, rest } = await page.eval(BUSY);
            assert.deepEqual([full.shown, rest.head, rest.href], ['One Two Three Four Five', 'Wednesday, 9 December 2026', '/week?date=2026-12-09']);
            if (await page.eval(`CSS.supports('position-anchor: auto')`)) {
                near(rest.box.left, more.box.left, 'the popover starts where its button does');
                assert.ok(rest.box.top >= more.box.bottom, 'the popover is under its button');
            }
            // its text is its own, in a day of a neighboring month too, and an item is whole in it
            assert.equal(await page.eval(`getComputedStyle(busy.querySelector('td > [popover] a.card')).overflow`), 'visible');
            // a click elsewhere closes it
            await page.click(900, 20);
            assert.equal(await until(page, `${BUSY}.rest.open`, false), false);
        });

        // headless Firefox has no focus, so no keys reach the page
        await t.test('Escape closes the popover of a day, and the focus is back on its button', { skip: name === 'firefox' && 'needs the focus' }, async () => {
            await run(`busy.querySelector('td > button').focus()`);
            await page.key('Enter');
            assert.equal(await until(page, `${BUSY}.rest.open`, true), true);
            await page.key('Tab');
            assert.equal(await page.eval(`document.activeElement === busy.querySelector('td > [popover] > header a')`), true);
            await page.key('Escape');
            const { more, rest } = await page.eval(BUSY);
            assert.deepEqual([rest.open, more.focused], [false, true]);
        });

        await t.test('an agenda shows the whole of a day, and no button', async () => {
            await run(`busy.style.width = '400px'`);
            const { full, more, rest, links } = await page.eval(BUSY);
            assert.deepEqual([full.shown, more.seen, rest.open], ['One Two Three Four Five', false, false]);
            assert.equal(await page.eval(`busy.querySelector('td > [popover] > header').checkVisibility()`), false);
            // the items of the rest stand under the others, beside the day, whose number and weekday are the link
            const lefts = await page.eval(`[...busy.querySelectorAll('td:has(> [popover]) a.card')].map(item => Math.round(item.getBoundingClientRect().left))`);
            assert.deepEqual(lefts, Array(5).fill(lefts[0]));
            assert.deepEqual(await page.eval(`[...busy.querySelector('time[datetime="2026-12-09"] > a').childNodes].map(node => node.textContent)`), ['Wed', '9']);
            assert.equal(links.length, 35);
            // an open popover closes as its button goes
            await run(`busy.style.width = '700px'`);
            await click('#busy td > button');
            assert.equal(await until(page, `${BUSY}.rest.open`, true), true);
            await run(`busy.style.width = '400px'`);
            assert.equal(await until(page, `${BUSY}.rest.open`, false), false);
            await run(`busy.style.width = '700px'`);
        });

        await t.test('a month drawn again keeps one button and one popover, and each item on its day in its place', async () => {
            const first = await page.eval(BUSY);
            await run(`window.kept = [...busy.querySelectorAll('td > *')]; mtt.refresh(); mtt.refresh(busy)`);
            assert.deepEqual([await page.eval(BUSY), await page.eval(`kept.every((child, at) => child === busy.querySelectorAll('td > *')[at])`)], [first, true]);
            // another month and back, then other links, then none: the table is drawn anew each time
            await run(`busy.dataset.month = '2027-01'; mtt.refresh(busy)`);
            assert.deepEqual(await page.eval(`[busy.querySelectorAll('td a.card, td > button, td > [popover]').length, [...busy.querySelectorAll(':scope > a.card b')].map(name => name.textContent).join(' ')]`),
                [0, 'One Two Three Four Five Six Seven Eight']);
            await run(`busy.dataset.month = '2026-12'; mtt.refresh(busy)`);
            assert.deepEqual(await page.eval(BUSY), first);
            await run(`busy.dataset.dayHref = '/day/{date}'; mtt.refresh(busy)`);
            const other = await page.eval(BUSY);
            assert.deepEqual([other.links[9][0], other.rest.href, other.full, other.made], ['/day/2026-12-09', '/day/2026-12-09', first.full, [1, 1, 1]]);
            await run(`delete busy.dataset.dayHref; mtt.refresh(busy)`);
            const plain = await page.eval(BUSY);
            assert.deepEqual([plain.links, plain.rest.href, plain.rest.head, plain.full, plain.made], [[], null, 'Wednesday, 9 December 2026', first.full, [1, 1, 1]]);
            // an item added or taken away moves only what it must
            await run(`busy.querySelector('td > a.card').remove(); mtt.refresh(busy)`);
            const fewer = await page.eval(BUSY);
            assert.deepEqual([fewer.full, fewer.more.text], [{ shown: 'Two Three', cell: 'Two Three', rest: 'Four Five' }, '+2']);
            await run(`busy.querySelector('td > [popover] > a.card').remove(); mtt.refresh(busy)`);
            const three = await page.eval(BUSY);
            assert.deepEqual([three.full, three.made], [{ shown: 'Two Three Five', cell: 'Two Three Five', rest: '' }, [1, 0, 0]]);
            await run('scrollTo(0, 0)');
        });

        await t.test('the picker opens under its field, with even square days, and keeps its size from month to month', async () => {
            // the icon of the field lies over it, though icon.css comes later and positions an icon too
            if (await page.eval(`CSS.supports('anchor-scope: --mtt-field-control')`))
                assert.equal(await page.eval(`getComputedStyle(document.querySelector('label > i.icon[data-mtt-lead]')).position`), 'absolute');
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

        // a wheel a hand turns comes to rest in its own time, so where the wheels stand is waited for
        const stands = wanted => until(page, `${CLOCK}.wheels.map(wheel => wheel.stands)`, wanted, 3000);
        const option = (wheel, time) => click(`.calendar:popover-open > div > [aria-label="${wheel}"] > time[datetime="${time}"]`);
        // A wheel the script has just turned, at a click, owes a scrollend of its own, a frame later: it stands still once
        // that is heard, where it stands
        const still = label => until(page, `(list => list.scrollTop === (rested.get(list) ?? 0))(document.querySelector('.calendar:popover-open > div > [aria-label="${label}"]'))`, true);
        const turn = async (label, rows, rest = true) => {
            const { box, row } = (await page.eval(CLOCK)).wheels.find(wheel => wheel.label === label);
            // the scrollend a click before has left owing is not this turn's
            await still(label);
            // a turn is over once its wheel has come to rest: what follows it would else be at a wheel still turning
            await run(`window.over = false; document.querySelector('.calendar:popover-open > div > [aria-label="${label}"]').addEventListener('scrollend', () => over = true, { once: true })`);
            await page.wheel(box.left + box.width / 2, box.top + box.height / 2, rows * row);
            if (rest)
                await until(page, 'over', true);
        };

        await t.test('a time is picked from the wheels of its picker, by a click or by a turn', async () => {
            await run(`window.heard = []; for (const type of ['input', 'change']) at.addEventListener(type, () => heard.push(type))`);
            // where each wheel last came to rest, heard at the window: before the kit, which may turn it again there
            await run(`window.rested = new WeakMap(); addEventListener('scrollend', ({ target }) => rested.set(target, target.scrollTop), true)`);
            assert.equal(await page.eval('at.previousElementSibling.value'), '2:30 PM');
            await click('input[role=combobox]:has(+ #at)');
            if (!(await page.eval(CLOCK)).open)
                await run('at.previousElementSibling.focus(); at.previousElementSibling.click()');
            const first = await page.eval(CLOCK);
            // what min, max and step leave of the hours and the minutes, standing on the value from the start
            assert.deepEqual([first.open, first.chosen, first.wheels.map(({ label, texts, stands }) => [label, texts, stands])],
                [true, ['2', '30', 'PM'], [['hour', '12 1 2 3 4 5 9 10 11', '2'], ['minute', '00 15 30 45', '30'], ['AM/PM', 'AM PM', 'PM']]]);
            near(first.picker.left, first.field.left, 'the picker starts where the field does');
            assert.ok(first.picker.top >= first.field.bottom, 'the picker is under the field');
            // wheels side by side, each five values tall
            for (const [at, { box, row }] of first.wheels.entries()) {
                near(box.height, 5 * row, 'a wheel shows five values');
                near(box.top, first.wheels[0].box.top, 'wheels start level');
                assert.ok(box.left >= (first.wheels[at - 1]?.box.right ?? first.picker.left) && box.right <= first.picker.right, 'one beside the other, in the picker');
            }
            assert.deepEqual(await page.eval(`[...document.querySelectorAll('.calendar:popover-open > div > [aria-label=hour] > time')].filter(option => getComputedStyle(option).cursor === 'not-allowed').map(option => option.textContent)`), ['9', '10', '11']);

            // an option is picked by a click, and its wheel turns to it; the picker stays
            await option('hour', '15:30');
            assert.deepEqual(await stands(['3', '30', 'PM']), ['3', '30', 'PM']);
            const hour = await page.eval(CLOCK);
            assert.deepEqual([hour.open, hour.value, hour.text, hour.chosen, hour.picker, await page.eval('heard')], [true, '15:30', '3:30 PM', ['3', '30', 'PM'], first.picker, ['input', 'change']]);
            // a wheel turned by a value comes to rest on the next, which is the time's
            await turn('minute', 1);
            assert.deepEqual(await stands(['3', '45', 'PM']), ['3', '45', 'PM']);
            assert.deepEqual(await until(page, '[at.value, heard.length]', ['15:45', 4]), ['15:45', 4]);
            // the last hour max leaves moves the minutes back, and a wheel turned to what it rules out goes back as well
            await option('hour', '17:30');
            assert.deepEqual(await stands(['5', '30', 'PM']), ['5', '30', 'PM']);
            await turn('minute', 1);
            assert.deepEqual(await stands(['5', '30', 'PM']), ['5', '30', 'PM']);
            // no afternoon hour is a morning one here: AM takes the nearest time it has
            await option('AM/PM', '09:00');
            assert.deepEqual(await stands(['9', '00', 'AM']), ['9', '00', 'AM']);
            const turned = await page.eval(CLOCK);
            assert.deepEqual([turned.open, turned.value, turned.text, await page.eval('heard.length')], [true, '09:00', '9:00 AM', 8]);
            // A click at a wheel still turning: the turn may land only after the click has put the wheels on their places,
            // and its wheel then goes back to its own, whether or not the minutes it was turned to could be picked
            await option('AM/PM', '17:30');
            assert.deepEqual(await stands(['5', '30', 'PM']), ['5', '30', 'PM']);
            await turn('minute', 1, false);
            await option('AM/PM', '09:00');
            await still('minute');
            // nothing is left turning
            await wait(400);
            await run('window.turns = 0; document.addEventListener("scrollend", () => turns++, true)');
            assert.equal(await until(page, 'turns', 1, 300), 0);
            assert.deepEqual([await stands(['9', '00', 'AM']), await page.eval('[at.value, heard.length]')], [['9', '00', 'AM'], ['09:00', 12]]);

            // it closes as its field is left; where the headless window has no focus, the script leaves it
            await page.click(900, 700);
            if (await until(page, `${CLOCK}.open`, false))
                await run('at.previousElementSibling.dispatchEvent(new FocusEvent("focusout", { bubbles: true }))');
            const done = await page.eval(CLOCK);
            assert.deepEqual([done.open, done.value, await page.eval('at.previousElementSibling.getAttribute("aria-expanded")')], [false, '09:00', 'false']);
        });

        await t.test('a wheel turns by one value a notch, two turn at once, and each stands on its row, whatever its height', async () => {
            await run(`at.step = 60; at.value = '14:45'; mtt.refresh(at); at.previousElementSibling.focus(); at.previousElementSibling.click()`);
            const centers = (await page.eval(CLOCK)).wheels.map(({ box }) => [box.left + box.width / 2, box.top + box.height / 2]);
            await page.wheel(...centers[0], 120);
            assert.deepEqual(await until(page, `[at.value, ${CLOCK}.wheels.map(wheel => wheel.stands)]`, ['15:45', ['3', '45', 'PM']], 3000), ['15:45', ['3', '45', 'PM']]);
            await page.wheel(...centers[0], -120);
            await page.wheel(...centers[1], 120);
            assert.deepEqual(await until(page, `[at.value, ${CLOCK}.wheels.map(wheel => wheel.stands)]`, ['14:46', ['2', '46', 'PM']], 3000), ['14:46', ['2', '46', 'PM']]);
            // a value picked on a wheel still turning is where that wheel stops
            await page.wheel(...centers[1], 25);
            await run(`document.querySelector('.calendar:popover-open [aria-label=minute]').children[50].click()`);
            assert.deepEqual(await until(page, `[at.value, ${CLOCK}.wheels.map(wheel => wheel.stands)]`, ['14:50', ['2', '50', 'PM']], 3000), ['14:50', ['2', '50', 'PM']]);
            await wait(400);
            assert.deepEqual(await stands(['2', '50', 'PM']), ['2', '50', 'PM']);
            await run(`at.previousElementSibling.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))`);

            // rows of 31.5px
            await run(`document.documentElement.style.fontSize = '21px'; at.previousElementSibling.click()`);
            const { wheels: [, { row }] } = await page.eval(CLOCK);
            assert.notEqual(row, Math.round(row));
            assert.deepEqual(await stands(['2', '50', 'PM']), ['2', '50', 'PM']);
            await run(`at.previousElementSibling.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); document.documentElement.style.fontSize = ''; at.step = 900; at.value = '09:00'; mtt.refresh(at)`);
        });

        await t.test('a picker taller than its window scrolls in it', async () => {
            await page.resize(320, 256);
            await run('starts.previousElementSibling.scrollIntoView(); starts.previousElementSibling.click()');
            const [box, scrolls] = await page.eval(`(picker => [picker.getBoundingClientRect().toJSON(), picker.scrollHeight > picker.clientHeight])(starts.parentElement.nextElementSibling)`);
            assert.ok(box.top >= 0 && box.bottom <= 256 && scrolls, `${box.top} to ${box.bottom}`);
            await run(`starts.previousElementSibling.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); scrollTo(0, 0)`);
            await page.resize(1000, 800);
        });

        await t.test('a time field reports min and max on its own clock, and leaves alone the text it wrote', async () => {
            // Chromium writes the bound on its interface's clock and Firefox as the attribute has it: the field, its own way
            const says = async (locale, value) => {
                await run(`at.parentElement.dataset.locale = '${locale}'; at.value = '${value}'; mtt.refresh(at)`);
                return (await page.eval('at.previousElementSibling.validationMessage')).replace(/\s/g, ' ');
            };
            assert.match(await says('en-GB', '08:00'), /\D 09:00[ .]/);
            assert.match(await says('en-GB', '18:00'), /\D 17:30[ .]/);
            assert.match(await says('en-US', '08:00'), /\D 9:00 AM[ .]/);
            // a value with its seconds is written without them, and is still the value once the field has been left
            assert.equal(await says('en-US', '09:00:00'), '');
            await run(`heard.length = 0; at.previousElementSibling.focus(); at.previousElementSibling.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))`);
            assert.deepEqual(await page.eval('[at.previousElementSibling.value.replace(/\\s/g, " "), at.value, heard]'), ['9:00 AM', '09:00:00', []]);
        });

        // headless Firefox has no focus, so no keys reach the field
        await t.test('a time typed and picked by the keyboard', { skip: name === 'firefox' && 'needs the focus' }, async () => {
            await run('at.previousElementSibling.focus(); at.previousElementSibling.select()');
            for (const letter of '930a')
                await page.key(letter);
            await page.key('Tab');
            assert.deepEqual(await page.eval('[at.value, at.previousElementSibling.value]'), ['09:30', '9:30 AM']);
            // typed with the picker open, the wheels follow the text and leave it alone
            await run('at.previousElementSibling.focus(); at.previousElementSibling.click(); at.previousElementSibling.select()');
            for (const letter of '415p')
                await page.key(letter);
            assert.deepEqual(await stands(['4', '15', 'PM']), ['4', '15', 'PM']);
            assert.deepEqual(await page.eval('[at.value, at.previousElementSibling.value]'), ['09:30', '415p']);
            await run('at.previousElementSibling.select()');
            for (const letter of '930a')
                await page.key(letter);
            await page.key('Escape');
            await page.key('ArrowDown');
            assert.deepEqual((({ open, cursor }) => [open, cursor])(await page.eval(CLOCK)), [true, '9']);
            // ← has nowhere to go; ↓ turns the hours, and the time follows; → goes on to the minutes
            await page.key('ArrowLeft');
            await page.key('ArrowDown');
            await page.key('ArrowRight');
            await page.key('ArrowDown');
            const moved = await page.eval(CLOCK);
            assert.deepEqual([moved.open, moved.cursor, moved.value, moved.text, moved.focused], [true, '45', '10:45', '10:45 AM', true]);
            assert.deepEqual(await stands(['10', '45', 'AM']), ['10', '45', 'AM']);
            // the mark is the kit's own, on the value: Shell's brackets, which a flush option paints as backgrounds
            const [marked, plain] = await page.eval(`['time.focus', 'time:not(.focus, [aria-selected=true])'].map(option => getComputedStyle(document.querySelector('.calendar:popover-open ' + option)).backgroundImage)`);
            assert.ok(marked.includes('gradient') && marked !== plain, 'the cursor value is bracketed');
            await page.key('Enter');
            const done = await page.eval(CLOCK);
            assert.deepEqual([done.open, done.value, done.text, done.cursor], [false, '10:45', '10:45 AM', null]);
            // Tab leaves the field for what follows it: a wheel is no stop on the way
            await page.key('ArrowDown');
            await page.key('Tab');
            assert.deepEqual(await page.eval(`[document.activeElement.matches('#month a'), ${CLOCK}.open]`), [true, false]);
        });

        // by scripted keys, which need no focus
        await t.test('a move of the cursor writes only what changes, and wheels with seconds stand in their places', async () => {
            await run(`window.press = (field, key) => field.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
                window.written = run => {
                    const seen = new MutationObserver(() => {});
                    seen.observe(document, { subtree: true, attributes: true, childList: true });
                    run();
                    const records = seen.takeRecords().map(record => record.target.localName + ' ' + record.attributeName);
                    seen.disconnect();
                    return records;
                }`);
            await run(`due.value = '2026-12-15'; mtt.refresh(due); press(field, 'ArrowDown')`);
            assert.equal(await open(), true);
            // within a month: the mark leaves one day for the next, and the field points at it
            assert.deepEqual(await page.eval(`written(() => press(field, 'ArrowRight'))`), ['time class', 'time class', 'input aria-activedescendant']);
            assert.deepEqual((({ cursor, title }) => [cursor, title])(await page.eval(PICKER)), ['2026-12-16', 'December 2026']);
            // in a page written from the right, ← is the day after
            await run(`document.documentElement.dir = 'rtl'; press(field, 'ArrowLeft')`);
            assert.deepEqual(await page.eval(`[${PICKER}.cursor, document.querySelector('.calendar[popover]').dir]`), ['2026-12-17', 'rtl']);
            await run(`document.documentElement.dir = 'ltr'; press(field, 'ArrowLeft'); press(field, 'Escape')`);
            assert.deepEqual(await page.eval(`[${PICKER}.cursor, ${PICKER}.open, document.querySelector('.calendar[popover]').dir]`), [null, false, 'ltr']);
            await run(`document.documentElement.removeAttribute('dir')`);

            // a step of a second: four wheels, each standing on its part of the value, measured after all were written
            await run(`at.parentElement.dataset.locale = 'en-US'; at.step = 1; at.value = '09:30:15'; mtt.refresh(at); press(at.previousElementSibling, 'ArrowDown')`);
            assert.deepEqual(await stands(['9', '30', '15', 'AM']), ['9', '30', '15', 'AM']);
            const clock = await page.eval(CLOCK);
            assert.deepEqual([clock.open, clock.cursor, clock.chosen, clock.wheels.map(({ label, texts }) => [label, texts.split(' ').length])],
                [true, '9', ['9', '30', '15', 'AM'], [['hour', 9], ['minute', 60], ['second', 60], ['AM/PM', 2]]]);
            // from wheel to wheel nothing but the marks is written; a turn of the seconds moves no other wheel
            assert.deepEqual(await page.eval(`[...new Set(written(() => { press(at.previousElementSibling, 'ArrowRight'); press(at.previousElementSibling, 'ArrowRight'); }))].sort()`),
                ['div class', 'input aria-activedescendant', 'time class']);
            await run(`press(at.previousElementSibling, 'ArrowDown')`);
            assert.deepEqual(await stands(['9', '30', '16', 'AM']), ['9', '30', '16', 'AM']);
            assert.deepEqual(await page.eval('[at.value, at.previousElementSibling.value]'), ['09:30:16', '9:30:16 AM']);
            await run(`press(at.previousElementSibling, 'Escape'); at.step = 900; at.value = '09:30'; mtt.refresh(at)`);
            assert.deepEqual(await page.eval(`[${CLOCK}.open, at.previousElementSibling.value]`), [false, '9:30 AM']);
        });

        await t.test('a date and time field has the month and the wheels side by side, on a phone one under the other', async () => {
            const BOTH = `(() => {
                const box = element => element.getBoundingClientRect().toJSON();
                const picker = starts.parentElement.nextElementSibling;
                const wheels = [...picker.querySelectorAll('[role=listbox]')];
                return {
                    open: picker.matches(':popover-open'),
                    picker: box(picker),
                    month: box(picker.querySelector('table')),
                    weeks: [...picker.querySelectorAll('tbody tr')].map(box),
                    wheels: wheels.map(box),
                    on: wheels.map(list => box(list.querySelector('[aria-selected=true]'))),
                    stands: wheels.map(list => [...list.children].find(option => Math.abs(box(option).top + box(option).height / 2 - box(list).top - box(list).height / 2) < 1)?.textContent),
                    clear: picker.scrollWidth <= picker.clientWidth && picker.scrollHeight <= picker.clientHeight,
                    value: starts.value,
                    text: starts.previousElementSibling.value
                };
            })()`;
            await run(`starts.previousElementSibling.focus(); starts.previousElementSibling.click()`);
            const wide = await page.eval(BOTH);
            assert.deepEqual([wide.open, wide.clear, wide.stands, wide.text], [true, true, ['14', '30'], '25/12/2026 14:30']);
            assert.ok(wide.wheels[0].left > wide.month.right && wide.wheels[1].left >= wide.wheels[0].right, 'the wheels are beside the month');
            near(wide.on[0].top, wide.weeks[2].top, 'the values chosen are level with a week');
            near(wide.wheels[0].bottom, wide.month.bottom, 'the wheels end with the month');

            // a day keeps the time, a wheel the day, and the picker stays through both, as large as it was
            await click('.calendar:popover-open td:has(time[datetime^="2026-12-18"])');
            assert.deepEqual(await page.eval(`[starts.value, ${BOTH}.open]`), ['2026-12-18T14:30', true]);
            await click('.calendar:popover-open [aria-label=hour] > time[datetime="2026-12-18T15:30"]');
            assert.deepEqual(await until(page, `[starts.value, ${BOTH}.stands]`, ['2026-12-18T15:30', ['15', '30']], 3000), ['2026-12-18T15:30', ['15', '30']]);
            const { left, top } = (await page.eval(BOTH)).wheels[1];
            await page.wheel(left + 10, top + 100, wide.on[0].height);
            assert.equal(await until(page, 'starts.value', '2026-12-18T15:31', 3000), '2026-12-18T15:31');
            // the first day that min leaves has fewer hours, in the same room
            await click('.calendar:popover-open td:has(time[datetime^="2026-12-09"])');
            const first = await page.eval(BOTH);
            assert.deepEqual([first.value, first.stands, first.picker, await page.eval(`document.querySelectorAll('.calendar:popover-open [aria-label=hour] > time').length`)], ['2026-12-09T15:31', ['15', '31'], wide.picker, 15]);

            // from right to left the month is on the right, and the wheels keep their order; ArrowRight off the last leads to it
            await run(`document.documentElement.dir = 'rtl'; press(starts.previousElementSibling, 'ArrowDown'); press(starts.previousElementSibling, 'Enter')`);
            const back = await page.eval(BOTH);
            assert.ok(back.wheels[0].right <= back.wheels[1].left && back.wheels[1].right < back.month.left, 'the wheels are left of the month');
            const at = `starts.previousElementSibling.getAttribute('aria-activedescendant').replace(/^mtt-calendar-\\d+-/, '')`;
            const steps = [];
            for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowRight']) {
                await run(`press(starts.previousElementSibling, '${key}')`);
                steps.push(await page.eval(at));
            }
            assert.deepEqual(steps, ['hour-15', 'minute-31', '2026-12-09']);
            await run(`press(starts.previousElementSibling, 'Escape'); document.documentElement.removeAttribute('dir')`);

            await page.resize(360, 800);
            await run(`starts.previousElementSibling.click()`);
            const phone = await page.eval(BOTH);
            assert.deepEqual([phone.open, phone.clear, phone.stands], [true, true, ['15', '31']]);
            assert.ok(phone.wheels[0].top > phone.month.bottom && phone.picker.left >= 0 && phone.picker.right <= 360, 'the wheels are under the month, in the page');
            near(phone.wheels[1].right, phone.month.right, 'the wheels are as wide as the month');
            await run(`press(starts.previousElementSibling, 'Escape')`);
            await page.resize(1000, 800);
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
