import { upgrade, on, isDisabled } from './core.ts';

// scroll only the horizontal container, never the page; one that does not overflow has nothing to scroll
function reveal (row: HTMLElement, item: Element) {
    if (row.scrollWidth <= row.clientWidth)
        return;
    const style = getComputedStyle(row);
    const shown = row.getBoundingClientRect();
    const box = item.getBoundingClientRect();
    const start = shown.left + parseFloat(style.paddingLeft);
    const end = shown.right - parseFloat(style.paddingRight);

    if (box.left < start)
        row.scrollLeft -= start - box.left;
    else if (box.right > end)
        row.scrollLeft += box.right - end;
}

function tabsOf (list: HTMLElement) {
    return [...list.querySelectorAll(':scope > [role=tab]')].filter(tab => tab instanceof HTMLElement);
}

function selectTab (list: HTMLElement, tab: HTMLElement) {
    if (isDisabled(tab))
        return;

    reveal(list, tab);
    // read before the panels change, so the page is laid out once; a tab is as wide chosen or not
    const place = placement(list, tab);

    for (const candidate of tabsOf(list)) {
        const selected = candidate === tab;
        candidate.setAttribute('aria-selected', String(selected));
        candidate.tabIndex = selected ? 0 : -1;

        const id = candidate.getAttribute('aria-controls');
        const panel = id ? document.getElementById(id) : null;
        if (panel)
            panel.hidden = !selected;
    }

    place();
}

// expose active tab geometry on the tablist for sliding indicators (e.g. Candy): the chosen tab is measured here and
// put on the list by what this returns, so that lists placed together are all read before any is written
function placement (list: HTMLElement, tab = list.querySelector(':scope > [role=tab][aria-selected=true]')) {
    const box = tab instanceof HTMLElement ? [tab.offsetLeft, tab.offsetWidth] : null;
    return () => {
        list.toggleAttribute('data-mtt-tab', !!box);
        if (!box)
            return;
        list.style.setProperty('--mtt-tab-left', `${box[0]}px`);
        list.style.setProperty('--mtt-tab-width', `${box[1]}px`);
    };
}

const tabsResized = new ResizeObserver(entries => {
    const lists = new Set(entries.map(entry => entry.target.closest('[role=tablist]')));
    [...lists].filter(list => list instanceof HTMLElement).map(list => placement(list)).forEach(place => place());
});

upgrade('[role=tablist]', HTMLElement, list => {
    const tabs = tabsOf(list);
    const active = tabs.find(tab => tab.getAttribute('aria-selected') === 'true')
        ?? tabs.find(tab => !isDisabled(tab));
    for (const tab of tabs)
        tab.tabIndex = tab === active ? 0 : -1;

    for (const element of [list, ...tabs])
        tabsResized.observe(element);

    placement(list)();
});

// wait for webfonts so tab widths are final before scrolling the active item into view: the rows met meanwhile wait
// together, each once however often the page is refreshed
const chosenRows = '[role=tablist], nav.tabs, .app > aside > nav:not(.tabs, .crumbs, .pages, :has(> :is(ul, ol))), .app > aside > nav:not(.tabs, .crumbs, .pages) > :is(ul, ol)';
const unrevealed = new Set<HTMLElement>();
upgrade(chosenRows, HTMLElement, row => {
    if (!unrevealed.size)
        document.fonts.ready.then(() => {
            for (const waiting of unrevealed) {
                const chosen = waiting.querySelector(':scope > :is([aria-selected=true], [aria-current]:not([aria-current=false])), :scope > li > [aria-current]:not([aria-current=false])');
                if (chosen)
                    reveal(waiting, chosen);
            }
            unrevealed.clear();
        });
    unrevealed.add(row);
});

on('click', '[role=tablist] > [role=tab]', HTMLElement, tab => {
    const list = tab.parentElement;
    if (list)
        selectTab(list, tab);
});

on('keydown', '[role=tablist] > [role=tab]', HTMLElement, (current, event) => {
    const list = current.parentElement;
    if (!list)
        return;
    const tabs = tabsOf(list).filter(tab => !isDisabled(tab));
    const index = tabs.indexOf(current);
    if (index === -1)
        return;

    // the arrow that points at the next tab: the left one where the tabs run right to left
    const forward = getComputedStyle(list).direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    let next;
    if (event.key === forward)
        next = tabs[(index + 1) % tabs.length];
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight')
        next = tabs[(index - 1 + tabs.length) % tabs.length];
    else if (event.key === 'Home')
        next = tabs[0];
    else if (event.key === 'End')
        next = tabs[tabs.length - 1];
    else
        return;

    event.preventDefault();
    selectTab(list, next);
    next.focus();
});
