// Comboboxes and dropdowns (README, Combobox), styled by picker.css. An extra: the minimal builds leave both out.
import { upgrade, on, isDisabled, emit } from './core.ts';
import { anchors } from './guard.ts';
import { clearable, syncClear } from './clear.ts';

declare global {
    // scrolling only the nearest scroller, which TypeScript's DOM types don't know yet
    interface ScrollIntoViewOptions {
        container?: 'all' | 'nearest';
    }
}

const dropdowns = new WeakMap<HTMLSelectElement, HTMLInputElement>();
let dropdownCount = 0;
// letters typed into a dropdown, held until a pause or the list closes
const typing = new WeakMap<HTMLInputElement, { text: string, at: number }>();

function listOf (field: Element) {
    return document.getElementById(field.getAttribute('aria-controls') ?? '');
}

function optionsOf (field: Element) {
    return [...listOf(field)?.querySelectorAll('[role=option]') ?? []].filter(option => option instanceof HTMLElement);
}

function isExpanded (field: Element) {
    return field.getAttribute('aria-expanded') === 'true';
}

function isCombobox (target: EventTarget | null): target is HTMLInputElement {
    return target instanceof HTMLInputElement
        && target.matches('[role=combobox][aria-controls]')
        && Boolean(listOf(target)?.hasAttribute('popover'));
}

function isInteractiveCombobox (target: EventTarget | null): target is HTMLInputElement {
    return isCombobox(target) && !isDisabled(target) && !target.readOnly;
}

function isDropdown (field: HTMLInputElement) {
    return field.inputMode === 'none';
}

function carrierOf (field: Element) {
    const next = field.nextElementSibling;
    return (next instanceof HTMLInputElement || next instanceof HTMLSelectElement) && next.matches('input[type=hidden], select[data-dropdown]') ? next : null;
}

function isMultiple (field: Element) {
    return listOf(field)?.getAttribute('aria-multiselectable') === 'true';
}

function isChoice (field: Element) {
    return Boolean(carrierOf(field)) || isMultiple(field);
}

function boxOf (option: Element) {
    return option.querySelector<HTMLInputElement>(':scope > input[type=checkbox]');
}

function checkedOf (field: Element, sync = true) {
    const checked: HTMLElement[] = [];
    for (const option of optionsOf(field)) {
        const ticked = Boolean(boxOf(option)?.checked);
        if (sync)
            option.setAttribute('aria-checked', String(ticked));
        if (ticked)
            checked.push(option);
    }

    return checked;
}

function summaryOf (field: Element, sync = true) {
    return checkedOf(field, sync).map(labelOf).join(', ');
}

function labelOf (option: HTMLElement) {
    return option.dataset.label ?? option.textContent.trim();
}

function matchesOption (option: HTMLElement, needle: string) {
    return `${option.textContent} ${option.dataset.label ?? ''} ${option.dataset.find ?? ''}`.toLowerCase().includes(needle);
}

function shownOptions (list: Element) {
    return [...list.querySelectorAll('[role=option]:not([hidden])')].filter(option => option instanceof HTMLElement);
}

function valueOfOption (option: HTMLElement) {
    return option.dataset.value ?? labelOf(option);
}

function textOfOption (option: HTMLElement) {
    return option.dataset.value ?? option.textContent.trim();
}

// A native control gets a combobox before it and stays, hidden, as its value carrier: the field takes its labels and
// opens the popup, which goes after the control's label; id is the popup's.
export function fieldFor (control: HTMLSelectElement | HTMLInputElement, id: string, popup: HTMLElement) {
    const field = document.createElement('input');
    field.id = `${id}-field`;
    field.autocomplete = 'off';
    for (const [name, value] of [['role', 'combobox'], ['aria-controls', id], ['aria-expanded', 'false']])
        field.setAttribute(name, value);

    for (const label of control.labels ?? [])
        if (label.htmlFor)
            label.htmlFor = field.id;

    popup.popover = 'manual';
    control.before(field);
    (control.closest('label') ?? control).after(popup);
    control.hidden = true;
    return field;
}

// The field takes its control's class, its form and the attributes that name it, describe it and mark it invalid: at
// each refresh, as the page may change them on the control, which is the one it knows.
export function mirror (field: HTMLInputElement, control: HTMLSelectElement | HTMLInputElement) {
    field.className = control.className;
    for (const name of ['aria-label', 'aria-labelledby', 'aria-describedby', 'aria-invalid', 'aria-errormessage', 'data-clear', 'placeholder', 'form']) {
        const value = control.getAttribute(name);
        if (value === null)
            field.removeAttribute(name);
        else
            field.setAttribute(name, value);
    }
}

// its field speaks for a hidden carrier, which the browser can't report on: it could only log that it can't focus it
document.addEventListener('invalid', event => {
    if (event.target instanceof Element && event.target.matches(':is(select, input)[data-dropdown][hidden]'))
        event.preventDefault();
}, true);

// <select data-dropdown> gets a dropdown before it
function dropdownOf (select: HTMLSelectElement) {
    if (select.multiple || select.size > 1)
        return null;

    let field = dropdowns.get(select);
    if (!field) {
        const list = document.createElement('ul');
        list.id = `mtt-dropdown-${++dropdownCount}`;
        list.setAttribute('role', 'listbox');
        field = fieldFor(select, list.id, list);
        field.inputMode = 'none';
        dropdowns.set(select, field);
    }

    const list = listOf(field);
    const items = select.querySelectorAll<HTMLOptGroupElement | HTMLOptionElement>(':is(optgroup, option):not([hidden], optgroup[hidden] > *)');
    list?.replaceChildren(...[...items].map((item, index) => {
        const row = document.createElement('li');
        row.textContent = item.label;
        if (!(item instanceof HTMLOptionElement)) {
            row.setAttribute('role', 'presentation');
            return row;
        }

        row.setAttribute('role', 'option');
        row.id = `${list.id}-${index}`;
        row.dataset.value = item.value;
        if (item.matches(':disabled'))
            row.setAttribute('aria-disabled', 'true');
        return row;
    }));

    mirror(field, select);
    field.disabled = select.disabled;
    return field;
}

// a hidden select can't show its own message, so its field does
function syncValidity (field: HTMLInputElement) {
    const value = carrierOf(field);
    if (value instanceof HTMLSelectElement)
        field.setCustomValidity(value.validationMessage);
}

function syncField (field: HTMLInputElement) {
    if (isMultiple(field))
        field.value = summaryOf(field);
    else {
        const current = currentOf(field);
        if (carrierOf(field))
            field.value = current ? labelOf(current) : '';
        markCurrent(field, current);
        syncLead(field, current);
    }
    syncClear(field);
    syncValidity(field);
}

// prefer the already-marked option when multiple options share the same value
function currentOf (field: HTMLInputElement) {
    if (isMultiple(field))
        return checkedOf(field)[0] ?? null;

    const options = optionsOf(field);
    const marked = options.find(option => option.getAttribute('aria-current') === 'true');
    const hidden = carrierOf(field);
    const held = hidden ? hidden.value : field.value.trim();
    const of = hidden ? valueOfOption : textOfOption;
    if (held === '')
        return hidden ? nothingOf(field) : null;

    if (marked && of(marked) === held)
        return marked;

    return options.find(option => of(option) === held) ?? null;
}

function nothingOf (field: Element) {
    const options = optionsOf(field).filter(option => option.dataset.value === '');
    return options.find(option => option.getAttribute('aria-current') === 'true') ?? options[0] ?? null;
}

function markCurrent (field: Element, option: Element | null) {
    for (const row of optionsOf(field))
        if (row === option)
            row.setAttribute('aria-current', 'true');
        else
            row.removeAttribute('aria-current');
}

function activate (field: Element, option: HTMLElement | null | undefined) {
    for (const row of optionsOf(field))
        row.setAttribute('aria-selected', String(row === option));

    option?.scrollIntoView({ block: 'nearest', container: 'nearest' });
    if (option?.id)
        field.setAttribute('aria-activedescendant', option.id);
    else
        field.removeAttribute('aria-activedescendant');
}

// mirror a leading marker (.swatch, icon, svg, img) from the chosen option into the combobox field
function syncLead (field: HTMLInputElement, option: Element | null) {
    const label = field.parentElement;
    if (field.type === 'search' || !(label instanceof HTMLLabelElement))
        return;

    label.querySelector(':scope > [data-mtt-lead]')?.remove();
    const marker = option?.querySelector(':scope > :is(.swatch, i.icon, svg, img):first-child');
    if (!marker)
        return;

    const lead = marker.cloneNode(true);
    if (!(lead instanceof HTMLElement || lead instanceof SVGElement))
        return;
    lead.dataset.mttLead = '';
    lead.setAttribute('aria-hidden', 'true');
    field.before(lead);
}

// a list closed by any means, the guard included, leaves its field collapsed
function collapsed (field: HTMLInputElement) {
    field.setAttribute('aria-expanded', 'false');
    activate(field, null);
    typing.delete(field);
}

anchors('[role=listbox][popover]', (list, field) => {
    if (field instanceof HTMLInputElement && field.getAttribute('aria-controls') === list.id)
        collapsed(field);
});

// a manual popover, so a click on the field doesn't light-dismiss the list
function expand (field: HTMLInputElement, open: boolean) {
    const list = listOf(field);
    if (!list || !open || !(shownOptions(list).length > 0 || list.hasAttribute('data-empty'))) {
        if (list?.matches(':popover-open'))
            list.hidePopover();
        collapsed(field);
        return;
    }

    if (list.popover !== 'manual' && !list.matches(':popover-open'))
        list.popover = 'manual';
    field.setAttribute('aria-expanded', 'true');
    if (!list.matches(':popover-open'))
        list.showPopover({ source: field });
    if (!isMultiple(field))
        markCurrent(field, currentOf(field));
}

function showList (field: HTMLInputElement) {
    expand(field, true);
    const current = currentOf(field);
    if (current && !current.hidden && !isDisabled(current))
        activate(field, current);
}

function collapse (field: HTMLInputElement, option: HTMLElement | null = null) {
    if (!isMultiple(field)) {
        markCurrent(field, option);
        syncLead(field, option);
    }
    filterOptions(field, '');
    expand(field, false);
    syncClear(field);
}

// wrap direct text nodes before splitting so <mark> doesn't become a separate flex item
function markHits (row: HTMLElement, needle: string) {
    for (const old of row.querySelectorAll('mark, span[data-mtt-mark]'))
        old.replaceWith(...old.childNodes);

    row.normalize();
    if (needle === '')
        return;

    const hits: [Text, number][] = [];
    const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
        const node = walker.currentNode;
        const at = node instanceof Text ? node.data.toLowerCase().indexOf(needle) : -1;
        if (node instanceof Text && at !== -1)
            hits.push([node, at]);
    }

    for (const [node, at] of hits) {
        if (node.parentNode === row) {
            const wrapper = document.createElement('span');
            wrapper.dataset.mttMark = '';
            node.before(wrapper);
            wrapper.append(node);
        }

        const hit = node.splitText(at);
        hit.splitText(needle.length);
        const highlight = document.createElement('mark');
        hit.before(highlight);
        highlight.append(hit);
    }
}

function filterOptions (field: HTMLInputElement, query: string) {
    const needle = query.trim().toLowerCase();
    const list = listOf(field);
    let caption: HTMLElement | null = null;
    let firstShown: HTMLElement | null = null;
    for (const row of list?.children ?? []) {
        if (!(row instanceof HTMLElement))
            continue;
        if (row.getAttribute('role') === 'presentation') {
            caption = row;
            caption.hidden = true;
            continue;
        }

        row.hidden = !matchesOption(row, needle);
        if (!row.hidden) {
            if (caption)
                caption.hidden = false;
            if (!firstShown && !isDisabled(row))
                firstShown = row;

            markHits(row, needle);
        }
    }

    activate(field, isChoice(field) && needle !== '' ? firstShown : null);
}

function toggleOption (field: HTMLInputElement, option: HTMLElement | null) {
    const box = option && boxOf(option);
    if (!option || !box || box.disabled)
        return;

    const searched = field.value !== summaryOf(field, false);
    box.checked = !box.checked;
    option.setAttribute('aria-checked', String(box.checked));
    if (!searched)
        field.value = summaryOf(field, false);

    syncClear(field);
    emit(box);
}

// fire change only when the value actually changes, matching <select>; a disabled option, like a disabled <option>, can't be picked
function choose (field: HTMLInputElement, option: HTMLElement | null) {
    if (option && isDisabled(option))
        return;

    if (isMultiple(field)) {
        toggleOption(field, option);
        return;
    }

    const value = carrierOf(field);
    const before = value ? value.value : field.value;
    if (value) {
        option ??= nothingOf(field);
        value.value = option ? valueOfOption(option) : '';
        field.value = option ? labelOf(option) : '';
    } else
        field.value = option ? textOfOption(option) : '';

    collapse(field, option);
    syncValidity(field);
    if ((value ? value.value : field.value) !== before) {
        // an upgraded select reports the choice itself, as if picked natively
        const select = value instanceof HTMLSelectElement ? value : null;
        if (select)
            emit(select, 'input');
        emit(select ?? field);
    }
}

function settle (field: HTMLInputElement) {
    let chose = false;
    if (isMultiple(field))
        field.value = summaryOf(field);
    else if (carrierOf(field)) {
        const current = currentOf(field);
        if (isDropdown(field)) {
            field.value = current ? labelOf(current) : '';
        } else {
            const typed = field.value.trim().toLowerCase();
            const options = optionsOf(field).filter(option => !isDisabled(option));
            const isNamed = (option: HTMLElement) => [labelOf(option), option.dataset.value].some(name => name?.toLowerCase() === typed);
            const named = current && isNamed(current) ? current : options.find(isNamed);
            const found = typed === '' ? [] : options.filter(option => matchesOption(option, typed));
            const option = named ?? (found.length === 1 ? found[0] : undefined);

            if (typed === '' && current && labelOf(current) !== '') {
                choose(field, null);
                chose = true;
            } else if (option && option !== current) {
                choose(field, option);
                chose = true;
            } else
                field.value = current ? labelOf(current) : '';
        }
    }

    if (!chose) {
        filterOptions(field, '');
        if (!isMultiple(field))
            syncLead(field, currentOf(field));
        syncClear(field);
    }
}

// a dropdown jumps to the option whose label starts with what was just typed, as a native <select> does
function typeAhead (field: HTMLInputElement, event: KeyboardEvent, options: HTMLElement[], active: HTMLElement | undefined) {
    const held = typing.get(field);
    const now = performance.now();
    const fresh = !held || now - held.at > 500;
    if ([...event.key].length !== 1 || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || (event.key === ' ' && fresh))
        return false;

    event.preventDefault();
    const text = (fresh ? '' : held.text) + event.key.toLowerCase();
    typing.set(field, { text, at: now });

    // a repeated letter steps through the options starting with it
    const needle = [...text].every(letter => letter === text[0]) ? text[0] : text;
    const at = active ? options.indexOf(active) : -1;
    const from = at === -1 ? 0 : at + (needle.length === 1 ? 1 : 0);
    const hit = [...options.slice(from), ...options.slice(0, from)]
        .find(option => labelOf(option).toLowerCase().startsWith(needle));
    if (hit) {
        if (!isExpanded(field))
            showList(field);
        activate(field, hit);
    }

    return true;
}

// a select rebuilds its field's options before any field syncs; a refresh scoped to the select syncs its field here
upgrade('select[data-dropdown]', HTMLSelectElement, (select, root) => {
    const field = dropdownOf(select);
    if (field && !root.contains(field))
        syncField(field);
});

upgrade('input[role=combobox]', HTMLInputElement, field => {
    if (isCombobox(field))
        syncField(field);
});

clearable('input[role=combobox]', {
    can (field) {
        if (!isInteractiveCombobox(field))
            return false;

        if (isMultiple(field))
            return checkedOf(field, false).some(option => !boxOf(option)?.disabled);

        const hidden = carrierOf(field);
        return hidden ? hidden.value !== '' || (!isDropdown(field) && field.value !== '') : field.value !== '';
    },
    clear (field) {
        if (!isInteractiveCombobox(field))
            return;

        if (isMultiple(field)) {
            for (const option of checkedOf(field, false)) {
                const box = boxOf(option);
                if (!box || box.disabled)
                    continue;

                box.checked = false;
                option.setAttribute('aria-checked', 'false');
                emit(box);
            }
            field.value = summaryOf(field, false);
            collapse(field);
        } else if (carrierOf(field)) {
            choose(field, null);
        } else {
            const changed = field.value !== '';
            field.value = '';
            collapse(field, null);
            if (changed)
                emit(field);
        }

        field.focus();
    },
    // after the hidden value carrier, which must stay next to the field
    after: field => carrierOf(field) ?? field
});

// suppress native change from search typing in choice comboboxes; choose() dispatches the real one
document.addEventListener('change', event => {
    if (event.isTrusted && isCombobox(event.target) && isChoice(event.target))
        event.stopImmediatePropagation();
}, true);

// dropdowns stay real inputs (so required works) while blocking typed input
document.addEventListener('beforeinput', event => {
    if (isInteractiveCombobox(event.target) && isDropdown(event.target))
        event.preventDefault();
});

document.addEventListener('input', event => {
    const field = event.target;
    if (!isInteractiveCombobox(field))
        return;

    filterOptions(field, field.value);
    expand(field, true);
    const list = listOf(field);
    if (list)
        list.scrollTop = 0;
    syncClear(field);
});

// keep focus in the combobox when clicking the list, while still allowing scrollbar drags
on('mousedown', '[role=listbox][popover]', HTMLElement, (list, event) => {
    if (event.target === list) {
        const box = list.getBoundingClientRect();
        if (event.clientX >= box.left + list.clientLeft + list.clientWidth
            || event.clientY >= box.top + list.clientTop + list.clientHeight)
            return;
    }

    event.preventDefault();
});

on('click', '[role=listbox][popover] [role=option]', HTMLElement, option => {
    const id = CSS.escape(option.closest('[role=listbox]')?.id ?? '');
    const field = document.querySelector(`[role=combobox][aria-controls="${id}"]`);
    if (field && isInteractiveCombobox(field))
        choose(field, option);
});

document.addEventListener('click', event => {
    const field = event.target;
    if (!isInteractiveCombobox(field))
        return;

    if (!isExpanded(field)) {
        showList(field);
        if (isChoice(field) && !isDropdown(field))
            field.select();
    } else if (isDropdown(field))
        expand(field, false);
});

// reset horizontal scroll on blur so truncated values read from the start
document.addEventListener('focusout', event => {
    const field = event.target;
    if (!isCombobox(field))
        return;

    settle(field);
    if (isExpanded(field))
        expand(field, false);
    field.scrollLeft = 0;
});

// Enter submits without focusout, so settle pending searches and re-check validity first
document.addEventListener('submit', event => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement))
        return;
    const { submitter } = event;
    const validate = !form.noValidate && !((submitter instanceof HTMLButtonElement || submitter instanceof HTMLInputElement) && submitter.formNoValidate);
    let invalid: HTMLInputElement | null = null;
    for (const field of form.elements) {
        if (!isCombobox(field))
            continue;

        settle(field);
        if (validate && !invalid && !field.checkValidity())
            invalid = field;
    }

    if (invalid) {
        event.preventDefault();
        event.stopImmediatePropagation();
        invalid.reportValidity();
    }
}, true);

document.addEventListener('keydown', event => {
    const field = event.target;
    if (!isInteractiveCombobox(field))
        return;

    const open = isExpanded(field);
    const list = listOf(field);
    if (!list)
        return;
    // a disabled option is shown but never reached
    const options = shownOptions(list).filter(option => !isDisabled(option));
    const active = options.find(option => option.getAttribute('aria-selected') === 'true');
    const index = active ? options.indexOf(active) : -1;

    if (isDropdown(field) && typeAhead(field, event, options, active))
        return;

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (!open) {
            showList(field);
            return;
        }

        const step = event.key === 'ArrowDown' ? 1 : -1;
        activate(field, options.at(active ? (index + step) % options.length : Math.min(step, 0)));
    } else if ((event.key === 'PageDown' || event.key === 'PageUp') && open && options.length > 0) {
        event.preventDefault();
        const page = Math.max(1, Math.floor(list.clientHeight / (options[0].offsetHeight || 1)));
        const to = (active ? index : -1) + (event.key === 'PageDown' ? page : -page);
        activate(field, options[Math.min(Math.max(to, 0), options.length - 1)]);
    } else if ((event.key === 'Home' || event.key === 'End') && open && isDropdown(field)) {
        // leave Home/End to caret navigation in typed comboboxes
        event.preventDefault();
        activate(field, options.at(event.key === 'Home' ? 0 : -1));
    } else if (event.key === 'Escape' && open) {
        event.preventDefault();
        expand(field, false);
    } else if (event.key === 'Enter' || (isDropdown(field) && event.key === ' ')) {
        if (open && active) {
            event.preventDefault();
            choose(field, active);
        } else if (isDropdown(field)) {
            event.preventDefault();
            if (open)
                expand(field, false);
            else
                showList(field);
        }
    }
});
