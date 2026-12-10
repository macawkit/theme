// The swatch picker's button.picker (README, Swatch picker), styled by picker.css. An extra: the minimal builds leave both out.
import { upgrade, on, isDisabled, emit } from './core.ts';
import { anchors } from './guard.ts';
import { clearable, syncClear } from './clear.ts';

const swatchRadios = '.swatches[popover] input[type=radio]';

function pickerTarget (button: Element) {
    const id = button.getAttribute('popovertarget');
    const target = id ? document.getElementById(id) : null;
    return target?.matches('.swatches[popover]') ? target : null;
}

function pickerTrigger (swatches: Element) {
    return swatches.id
        ? document.querySelector<HTMLButtonElement>(`button.picker[popovertarget="${CSS.escape(swatches.id)}"]`)
        : null;
}

function chosenSwatch (swatches: Element) {
    return swatches.querySelector<HTMLInputElement>('input[type=radio]:checked');
}

function livePicker (button: Element) {
    return isDisabled(button) ? null : pickerTarget(button);
}

// Safari doesn't focus a clicked button, so the focus goes back to the trigger by hand
function closeSwatches (swatches: HTMLElement) {
    if (swatches.matches(':popover-open')) {
        swatches.hidePopover();
        pickerTrigger(swatches)?.focus();
    }
}

function syncPicker (button: HTMLElement) {
    const swatches = pickerTarget(button);
    if (!swatches)
        return;

    if (button.dataset.mttPlaceholder === undefined)
        button.dataset.mttPlaceholder = button.dataset.placeholder ?? button.textContent.trim();

    const chosen = chosenSwatch(swatches);
    const label = chosen?.dataset.label ?? chosen?.getAttribute('aria-label') ?? '';
    const hasColor = Boolean(chosen && (chosen.style.getPropertyValue('--color') || (chosen.value !== '' && chosen.className)));

    const value = document.createElement('span');
    value.dataset.mttValue = '';
    if (chosen) {
        if (chosen.className)
            value.className = chosen.className;
        for (const prop of chosen.style)
            if (prop.startsWith('--'))
                value.style.setProperty(prop, chosen.style.getPropertyValue(prop));
    }

    if (hasColor) {
        const swatch = document.createElement('span');
        swatch.className = 'swatch';
        swatch.setAttribute('aria-hidden', 'true');
        value.append(swatch);
    }

    const name = document.createElement('span');
    name.dataset.mttName = '';
    const fallback = chosen ? label : button.dataset.mttPlaceholder;
    if (fallback)
        name.dataset.label = fallback;
    value.append(name);

    button.replaceChildren(value);
    button.toggleAttribute('data-mtt-empty', !chosen || !hasColor);
    if (!button.hasAttribute('aria-expanded'))
        button.setAttribute('aria-expanded', String(swatches.matches(':popover-open')));
    syncClear(button);
}

upgrade('button.picker[popovertarget]', HTMLButtonElement, syncPicker);
// a trigger outside the refreshed root is synced from its swatches
upgrade('.swatches[popover]', HTMLElement, (swatches, root) => {
    const button = pickerTrigger(swatches);
    if (button && !root.contains(button))
        syncPicker(button);
});

clearable('button.picker[popovertarget]', {
    can (button) {
        const swatches = livePicker(button);
        const chosen = swatches && chosenSwatch(swatches);
        return Boolean(chosen && chosen.value !== '' && !chosen.disabled);
    },
    clear (button) {
        const swatches = livePicker(button);
        if (!(swatches instanceof HTMLElement))
            return;

        const chosen = chosenSwatch(swatches);
        const reset = [...swatches.querySelectorAll<HTMLInputElement>('input[type=radio]:not(:disabled)')].find(radio => radio.value === '');
        if (reset && reset !== chosen) {
            reset.checked = true;
            emit(reset);
        } else if (chosen && chosen.value !== '' && !chosen.disabled) {
            chosen.checked = false;
            syncPicker(button);
            emit(chosen);
        }

        if (swatches.matches(':popover-open'))
            swatches.hidePopover();
        button.focus();
    }
});

on('change', swatchRadios, HTMLInputElement, radio => {
    const swatches = radio.closest('.swatches[popover]');
    const button = swatches && pickerTrigger(swatches);
    if (button)
        syncPicker(button);
});

// a click picks the swatch and closes; arrow keys only move the choice, as in any radio group
on('click', swatchRadios, HTMLInputElement, (swatch, event) => {
    const swatches = swatch.closest<HTMLElement>('.swatches[popover]');
    if (event.detail > 0 && !swatch.disabled && swatches)
        closeSwatches(swatches);
});

on('keydown', swatchRadios, HTMLInputElement, (swatch, event) => {
    if (event.key !== 'Enter')
        return;

    event.preventDefault();
    if (!swatch.checked && !swatch.disabled) {
        swatch.checked = true;
        emit(swatch);
    }
    const swatches = swatch.closest<HTMLElement>('.swatches[popover]');
    if (swatches)
        closeSwatches(swatches);
});

// the trigger's aria-expanded follows however they open or close, the guard included
document.addEventListener('beforetoggle', event => {
    if (event.target instanceof Element && event.target.matches('.swatches[popover]'))
        pickerTrigger(event.target)?.setAttribute('aria-expanded', String(event.newState === 'open'));
}, true);
anchors('.swatches[popover]', (_swatches, trigger) => {
    if (trigger.matches('button.picker'))
        trigger.setAttribute('aria-expanded', 'false');
});

document.addEventListener('toggle', event => {
    const swatches = event.target;
    if (event.newState === 'open' && swatches instanceof Element && swatches.matches('.swatches[popover]'))
        (swatches.querySelector<HTMLInputElement>('input[type=radio]:checked:not(:disabled)')
            ?? swatches.querySelector<HTMLInputElement>('input[type=radio]:not(:disabled)'))?.focus();
}, true);

// a required picker left empty opens its swatches to show the message
on('invalid', '.swatches[popover]:not(:popover-open) input[type=radio]', HTMLInputElement, (radio, event) => {
    event.preventDefault();
    const swatches = radio.closest<HTMLElement>('.swatches[popover]');
    swatches?.showPopover({ source: (swatches && pickerTrigger(swatches)) ?? undefined });
    requestAnimationFrame(() => radio.reportValidity());
}, true);
