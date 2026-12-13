// Dialog openers, and what closes menus and the drawer besides the guard.
import { upgrade, on } from './core.ts';
import { anchors } from './guard.ts';

anchors('menu[popover]', undefined, { blur: true });
anchors('.app > aside[popover], [popover=hint]:not([data-mtt-tip])');

const dialogOpeners = new WeakMap<HTMLDialogElement, Element>();
// held weakly, so a pressed control taken from the page can go
let lastPressed: WeakRef<Element> | null = null;

upgrade('dialog[data-open]', HTMLDialogElement, dialog => {
    dialog.removeAttribute('data-open');
    if (dialog.open)
        return;

    // Safari doesn't focus a clicked button or link, so the focus is on body; take the control pressed last
    const focused = document.activeElement;
    const opener = focused && focused !== document.body ? focused : lastPressed?.deref();
    if (opener?.isConnected && !dialog.contains(opener))
        dialogOpeners.set(dialog, opener);
    dialog.showModal();
});

document.addEventListener('click', event => {
    const pressed = event.target instanceof Element ? event.target.closest('a[href], button, input, select, summary, [tabindex]') : null;
    lastPressed = pressed && new WeakRef(pressed);
}, true);

// dialogs opened via data-open have no native opener; return focus to the pre-open element, else an external commandfor trigger
document.addEventListener('close', event => {
    const dialog = event.target;
    if (!(dialog instanceof HTMLDialogElement))
        return;

    const opener = dialogOpeners.get(dialog);
    dialogOpeners.delete(dialog);

    const focused = document.activeElement;
    if (focused && focused !== document.body && !dialog.contains(focused))
        return;

    if (opener instanceof HTMLElement && opener.isConnected) {
        opener.focus();
        return;
    }

    if (!dialog.id)
        return;

    const openers = document.querySelectorAll<HTMLButtonElement>(`button[commandfor="${CSS.escape(dialog.id)}"]`);
    [...openers].find(button => !dialog.contains(button))?.focus();
}, true);

// polyfill commandfor="id" command="show-modal|close" where unsupported
if (!('commandForElement' in HTMLButtonElement.prototype))
    on('click', 'button[commandfor]', HTMLButtonElement, (button, event) => {
        const dialog = document.getElementById(button.getAttribute('commandfor') ?? '');
        if (!(dialog instanceof HTMLDialogElement))
            return;

        const command = button.getAttribute('command');
        if (command === 'show-modal' && !dialog.open) {
            event.preventDefault();
            dialog.showModal();
        } else if (command === 'close' && dialog.open) {
            event.preventDefault();
            dialog.close();
        }
    });

// a link or action closes its dropdown; toggles, submenu triggers, and disabled items keep it open
on('click', 'menu[popover]:popover-open li:not(:has(menu)) > :is(button, a):not([popovertarget], [aria-pressed], :disabled, [aria-disabled=true])',
    HTMLElement, item => item.closest<HTMLMenuElement>('menu[popover]')?.hidePopover());

// a link in the drawer closes it, and with it any dropdown open inside it
on('click', '.app > aside[popover]:popover-open nav a', HTMLAnchorElement, link => link.closest<HTMLElement>('aside[popover]')?.hidePopover());

// the drawer is a popover only on narrow screens
matchMedia('(width >= 600px)').addEventListener('change', event => {
    if (event.matches)
        for (const aside of document.querySelectorAll<HTMLElement>('.app > aside[popover]:popover-open'))
            aside.hidePopover();
});
