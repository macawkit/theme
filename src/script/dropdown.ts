// What a data-dropdown control of any kind shares: a select's dropdown (combobox.ts) and a date or time field (field.ts).
// An extra: the minimal builds leave it out.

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

// The field takes its control's class, its form, whether it is disabled and the attributes that name it, describe it and
// mark it invalid: at each refresh, as the page may change them on the control, which is the one it knows.
export function mirror (field: HTMLInputElement, control: HTMLSelectElement | HTMLInputElement) {
    field.className = control.className;
    for (const name of ['aria-label', 'aria-labelledby', 'aria-describedby', 'aria-invalid', 'aria-errormessage', 'data-clear', 'placeholder', 'form']) {
        const value = control.getAttribute(name);
        if (value === null)
            field.removeAttribute(name);
        else
            field.setAttribute(name, value);
    }
    field.disabled = control.disabled;
}

// its field speaks for a hidden carrier, which the browser can't report on: it could only log that it can't focus it
document.addEventListener('invalid', event => {
    if (event.target instanceof Element && event.target.matches(':is(select, input)[data-dropdown][hidden]'))
        event.preventDefault();
}, true);
