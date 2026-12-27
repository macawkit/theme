// The column names and roles a table.fold (README, Markers) needs once fold.css lays its rows out as blocks. An extra: the
// minimal builds leave both out.
import { upgrade, writeAttr } from './core.ts';

// visits each cell with the column it starts in, counting colspans and the rowspans of rows before
function place (rows: Iterable<HTMLTableRowElement>, visit: (cell: HTMLTableCellElement, column: number) => void) {
    // by column, the first row that is free in it
    const free: number[] = [];
    [...rows].forEach((row, at) => {
        let column = 0;
        for (const cell of row.cells) {
            while (free[column] > at)
                column++;
            visit(cell, column);
            // a rowspan of 0 runs to the end of its group
            for (let span = 0; span < cell.colSpan; span++)
                free[column++] = at + (cell.rowSpan || Infinity);
        }
    });
}

// the words a head shows: not those for screen readers alone, nor what a control in it opens or holds
function nameOf (head: HTMLTableCellElement) {
    const shown = head.cloneNode(true) as HTMLTableCellElement;
    for (const other of shown.querySelectorAll('.unseen, [hidden], [popover], select, textarea'))
        other.remove();
    return shown.textContent.trim();
}

function giveRoles (table: HTMLTableElement) {
    const give = (element: Element | null, role: string) => {
        if (element && !element.hasAttribute('role'))
            element.setAttribute('role', role);
    };
    give(table, 'table');
    // a table with another role, as a listbox, has parts of its own
    if (table.getAttribute('role') !== 'table')
        return;

    give(table.caption, 'caption');
    for (const row of table.rows) {
        give(row.parentElement, 'rowgroup');
        give(row, 'row');
        for (const cell of row.cells)
            give(cell, cell.tagName === 'TD' ? 'cell' : row.parentElement === table.tHead ? 'columnheader' : 'rowheader');
    }
}

upgrade('table.fold:not(.grid)', HTMLTableElement, table => {
    // of several rows of heads, the lowest one with a name over a column gives it
    const names: string[] = [];
    if (table.tHead)
        place(table.tHead.rows, (head, column) => {
            const name = nameOf(head);
            for (let span = 0; name && span < head.colSpan; span++)
                names[column + span] = name;
        });

    for (const part of [...table.tBodies, ...table.tFoot ? [table.tFoot] : []])
        place(part.rows, (cell, column) => {
            // the first column is the title of its row
            if (column > 0 && names[column])
                writeAttr(cell, 'data-mtt-column', names[column]);
            else
                cell.removeAttribute('data-mtt-column');
        });

    giveRoles(table);
});
