// What a page lays out by its room in Chromium and Firefox: npm run test:browser.
// A table that folds on a phone, buttons wider than what holds them, and packed tiles.
import test from 'node:test';
import assert from 'node:assert/strict';
import { browsers, launch, until } from './driver.mjs';

const url = new URL('./layout.html', import.meta.url).href;

for (const name of ['chromium', 'firefox'])
    test(`layout in ${name}`, { skip: !browsers[name] && `no ${name} found` }, async t => {
        const page = await launch(name);
        t.after(() => page.close());
        await page.open(url);
        const run = expression => page.eval(`(() => { ${expression}; return 0; })()`);
        const box = expression => page.eval(`${expression}.getBoundingClientRect().toJSON()`);
        // by cell of a row, the name shown over it
        const names = row => page.eval(`[...${row}.cells].map(cell => getComputedStyle(cell, '::before').content.match(/^"(.+?)"/)?.[1] ?? null)`);

        // the rows of heads are 0 and 1, and the records follow
        await t.test('a table.fold is a plain table where it has the room', async () => {
            assert.deepEqual(await page.eval(`[records, records.rows[2], records.rows[2].cells[0]].map(part => getComputedStyle(part).display)`), ['table', 'table-row', 'table-cell']);
            assert.deepEqual(await names('records.rows[2]'), [null, null, null, null, null, null]);
        });

        await page.resize(360, 800);

        await t.test('on a phone its rows are blocks, each value under its column\'s name', async () => {
            // the lowest head with words gives the name: not a control's own, nor what only a screen reader reads
            assert.deepEqual(await names('records.rows[2]'), [null, 'Size', 'Number of views', 'State', 'Day', null]);
            const [title, size, views, row] = await Promise.all(['cells[0]', 'cells[1]', 'cells[2]', 'cells[0].parentElement'].map(part => box(`records.rows[2].${part}`)));
            assert.ok(title.width > row.width * .9 && title.bottom <= size.top, 'the first cell is a title over the others');
            assert.ok(size.top === views.top && size.right <= views.left, 'the others stand side by side');
            assert.equal(await page.eval(`getComputedStyle(records.rows[2].cells[1]).textAlign`), 'start');
        });

        await t.test('nothing in it is wider than its place', async () => {
            assert.equal(await page.eval(`pane.scrollWidth <= pane.clientWidth`), true);
            assert.deepEqual(await page.eval(`[...records.rows].slice(2, 5).flatMap(row => [...row.cells]).filter(cell => cell.offsetWidth > 1 && cell.scrollWidth > cell.clientWidth).map(cell => cell.textContent)`), []);
        });

        await t.test('an empty cell takes no room, but is still there', async () => {
            const [, empty, views, state] = await page.eval(`[...records.rows[3].cells].map(cell => cell.getBoundingClientRect().toJSON())`);
            assert.equal(empty.width, 1);
            assert.equal(views.top, state.top);
            assert.notEqual(await page.eval(`getComputedStyle(records.rows[3].cells[1]).display`), 'none');
            // and shows by itself once it holds something
            await run(`records.rows[3].cells[1].append('7')`);
            assert.ok((await box('records.rows[3].cells[1]')).width > 50);
        });

        await t.test('a row under a cell of the row before has no title, and its values keep their names', async () => {
            assert.deepEqual((await names('records.rows[5]')).slice(0, 2), ['Size', 'Number of views']);
            const [size, views] = await Promise.all([0, 1].map(at => box(`records.rows[5].cells[${at}]`)));
            assert.equal(size.top, views.top);
        });

        await t.test('the heads that sort or hold a control stay in one row over the list, and the others are only read', async () => {
            const widths = await page.eval(`[...records.rows].slice(0, 2).map(row => [...row.cells].map(head => head.getBoundingClientRect().width > 20))`);
            assert.deepEqual(widths, [[true, false, false, false, false], [true, false, true, false]]);
            const [name, size] = await Promise.all(['rows[0].cells[0]', 'rows[1].cells[0]'].map(head => box(`records.${head}`)));
            assert.ok(size.left > name.right && Math.abs(size.top - name.top) < 1, 'heads of two rows stand side by side');
        });

        await t.test('a table in a cell is laid out as its own: a plain one, and a date field\'s calendar', async () => {
            assert.deepEqual(await page.eval(`[nested, nested.rows[0], nested.rows[0].cells[0]].map(part => getComputedStyle(part).display)`), ['table', 'table-row', 'table-cell']);
            assert.equal(await page.eval(`nested.querySelector('[data-mtt-column], [role]')`), null);
            await run(`const field = day.previousElementSibling; field.focus(); field.click()`);
            const DAYS = `document.querySelector('.calendar[popover]:popover-open tbody tr')`;
            assert.equal(await until(page, `${DAYS} !== null`, true), true);
            assert.deepEqual(await page.eval(`(row => [getComputedStyle(row).display, new Set([...row.cells].map(cell => cell.getBoundingClientRect().top)).size])(${DAYS})`), ['table-row', 1]);
            await run(`document.querySelector('.calendar[popover]').hidePopover()`);
        });

        await t.test('it is a table to a screen reader still', async () => {
            assert.deepEqual(await page.eval(`[records, records.tHead, records.rows[2], records.rows[0].cells[0], records.rows[2].cells[1]].map(part => part.getAttribute('role'))`),
                ['table', 'rowgroup', 'row', 'columnheader', 'cell']);
        });

        await t.test('rows added later take their names as the table is refreshed', async () => {
            await run(`records.tBodies[0].insertAdjacentHTML('beforeend', '<tr><td>new</td><td>1</td><td>2</td><td>3</td><td>4</td><td>5</td></tr>'); mtt.refresh(records)`);
            assert.deepEqual(await names('records.rows[6]'), [null, 'Size', 'Number of views', 'State', 'Day', null]);
        });

        await page.resize(1000, 800);

        await t.test('a button is no wider than its toolbar, and only its label is cut', async () => {
            const inner = await box(`card.querySelector('menu')`);
            const buttons = await page.eval(`[...card.querySelectorAll('.button, button')].map(button => {
                const [label, badge] = button.querySelectorAll('span');
                return [button.getBoundingClientRect().right, label.scrollWidth > label.clientWidth, badge ? badge.scrollWidth <= badge.clientWidth : true];
            })`);
            for (const [right] of buttons)
                assert.ok(right <= inner.right + .5, `${right} is past ${inner.right}`);
            assert.deepEqual(buttons.map(([, cut, whole]) => [cut, whole]), [[true, true], [true, true], [false, true]]);
        });

        await t.test('so it is in a row, and an item in its top bar', async () => {
            for (const [part, holder] of [['button', 'row'], ['a', 'bar']]) {
                const [inner, outer, cut] = await page.eval(`(part => [part.getBoundingClientRect().width, ${holder}.clientWidth, part.lastElementChild.scrollWidth > part.lastElementChild.clientWidth])(${holder}.querySelector('${part}'))`);
                assert.ok(inner <= outer && cut, `${holder}: ${inner} in ${outer}`);
            }
        });

        await t.test('packed tiles leave no hole under a short one', async () => {
            const [wide, one, two, three] = await page.eval(`[...packed.children].map(tile => tile.getBoundingClientRect().toJSON())`);
            assert.equal(wide.width, 640);
            assert.equal(one.top, two.top);
            assert.equal(two.left, three.left);
            assert.equal(three.top - two.bottom, one.top - wide.bottom);
        });
    });
