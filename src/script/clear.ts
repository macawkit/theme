// A data-clear control gets a clear button; each control kind calls syncClear() when it may have changed.
import { kinds, on } from './core.ts';

type Clearable = { can: (control: HTMLElement) => boolean, clear: (control: HTMLElement) => void, after: (control: HTMLElement) => Element };

const controls = kinds<Clearable>();

export function clearable (selector: string, { can, clear, after = control => control }: Omit<Clearable, 'after'> & Partial<Clearable>) {
    controls.add(selector, { can, clear, after });
}

export function syncClear (control: HTMLElement) {
    const label = control.parentElement;
    if (!(label instanceof HTMLLabelElement))
        return;

    let clear = label.querySelector<HTMLButtonElement>(':scope > button[data-mtt-clear]');
    const kind = controls.of(control);
    if (!control.hasAttribute('data-clear') || (control instanceof HTMLInputElement && control.type === 'search') || !kind) {
        clear?.remove();
        return;
    }

    if (!clear) {
        clear = document.createElement('button');
        clear.type = 'button';
        clear.dataset.mttClear = '';
        clear.setAttribute('aria-label', control.dataset.clear || 'Clear');
        kind.after(control).after(clear);
    }

    clear.hidden = !kind.can(control);
}

// keep the focus in the control
on('mousedown', 'button[data-mtt-clear]', HTMLButtonElement, (_clear, event) => event.preventDefault());

on('click', 'button[data-mtt-clear]', HTMLButtonElement, (clear, event) => {
    event.preventDefault();
    const control = clear.parentElement?.querySelector(`:scope > :is(${controls.selector})`);
    if (control instanceof HTMLElement)
        controls.of(control)?.clear(control);
});
