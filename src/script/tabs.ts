import { upgrade, on, isDisabled } from './core.ts';

// scroll only the horizontal container, never the page
function reveal (row: HTMLElement, item: Element) {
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

    for (const candidate of tabsOf(list)) {
        const selected = candidate === tab;
        candidate.setAttribute('aria-selected', String(selected));
        candidate.tabIndex = selected ? 0 : -1;

        const id = candidate.getAttribute('aria-controls');
        const panel = id ? document.getElementById(id) : null;
        if (panel)
            panel.hidden = !selected;
    }

    placeChosen(list);
}

// expose active tab geometry on the tablist for sliding indicators (e.g. Candy)
const tabsResized = new ResizeObserver(entries => {
    for (const list of new Set(entries.map(entry => entry.target.closest('[role=tablist]'))))
        if (list instanceof HTMLElement)
            placeChosen(list);
});

function placeChosen (list: HTMLElement) {
    const tab = list.querySelector(':scope > [role=tab][aria-selected=true]');
    list.toggleAttribute('data-mtt-tab', tab instanceof HTMLElement);
    if (!(tab instanceof HTMLElement))
        return;

    list.style.setProperty('--mtt-tab-left', `${tab.offsetLeft}px`);
    list.style.setProperty('--mtt-tab-width', `${tab.offsetWidth}px`);
}

upgrade('[role=tablist]', HTMLElement, list => {
    const tabs = tabsOf(list);
    const active = tabs.find(tab => tab.getAttribute('aria-selected') === 'true')
        ?? tabs.find(tab => !isDisabled(tab));
    for (const tab of tabs)
        tab.tabIndex = tab === active ? 0 : -1;

    for (const element of [list, ...tabs])
        tabsResized.observe(element);

    placeChosen(list);
});

// wait for webfonts so tab widths are final before scrolling the active item into view
const chosenRows = '[role=tablist], nav.tabs, .app > aside > nav:not(.tabs, .crumbs, .pages, :has(> :is(ul, ol))), .app > aside > nav:not(.tabs, .crumbs, .pages) > :is(ul, ol)';
upgrade(chosenRows, HTMLElement, row => document.fonts.ready.then(() => {
    const chosen = row.querySelector(':scope > :is([aria-selected=true], [aria-current]:not([aria-current=false])), :scope > li > [aria-current]:not([aria-current=false])');
    if (chosen)
        reveal(row, chosen);
}));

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
