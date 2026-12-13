// What the other modules share: refresh() and what it initializes, delegated events, and small helpers.

export type Root = Document | Element;
// a kind of element, checked at run time: HTMLElement, HTMLInputElement, …
export type Type<E extends Element> = abstract new () => E;

const upgrades: ((root: Root) => void)[] = [];

// init runs on each match in and under root, in registration order; root lets it skip what a later init covers
export function upgrade<E extends Element> (selector: string, type: Type<E>, init: (element: E, root: Root) => void) {
    upgrades.push(root => {
        for (const element of [...root instanceof Element && root.matches(selector) ? [root] : [], ...root.querySelectorAll(selector)])
            if (element instanceof type)
                init(element, root);
    });
}

export function refresh (root: Root = document) {
    for (const init of upgrades)
        init(root);
}

// the first refresh(), once the page is read: an entry calls it after all it holds has registered
export function boot () {
    if (document.readyState === 'loading')
        document.addEventListener('DOMContentLoaded', () => refresh(), { once: true });
    else
        refresh();
}

// kinds claimed by selectors: of() gives the last one an element matches, selector joins them all
export function kinds<Kind extends object> () {
    const list: (Kind & { selector: string })[] = [];
    const found = {
        selector: ':not(*)',
        add (selector: string, kind: Kind) {
            list.push({ ...kind, selector });
            found.selector = list.map(each => each.selector).join();
        },
        of: (element: Element) => list.findLast(kind => element.matches(kind.selector))
    };
    return found;
}

export function on<K extends keyof DocumentEventMap, E extends Element> (type: K, selector: string, kind: Type<E>,
    handler: (match: E, event: DocumentEventMap[K]) => void, options?: boolean) {
    document.addEventListener(type, event => {
        const match = event.target instanceof Element ? event.target.closest(selector) : null;
        if (match instanceof kind)
            handler(match, event);
    }, options);
}

export function make<Tag extends keyof HTMLElementTagNameMap> (tag: Tag, className = '', ...children: (Node | string)[]) {
    const element = document.createElement(tag);
    if (className)
        element.className = className;
    element.append(...children);
    return element;
}

// an attribute written only when it changes: a mutation observer hears every write, the same value or not
export function writeAttr (element: Element, name: string, value: string) {
    if (element.getAttribute(name) !== value)
        element.setAttribute(name, value);
}

export function isDisabled (element: Element) {
    return element.matches(':disabled, [aria-disabled=true]');
}

export function number (raw: string | null | undefined, fallback = 0) {
    const parsed = raw != null && raw.trim() !== '' ? Number(raw) : NaN;
    return Number.isFinite(parsed) ? parsed : fallback;
}

export function numberAttr (element: Element, name: string, fallback?: number) {
    return number(element.getAttribute(name), fallback);
}

export function fraction (value: number, min: number, max: number) {
    return max > min ? Math.min(Math.max((value - min) / (max - min), 0), 1) : 0;
}

// a scripted change reports itself as a user's would
export function emit (target: EventTarget, type = 'change') {
    target.dispatchEvent(new Event(type, { bubbles: true }));
}

// a reset form restores values without events, so its controls are refreshed once it has: those in it, and those a
// form attribute ties to it from outside
document.addEventListener('reset', event => {
    if (event.target instanceof HTMLFormElement) {
        const form = event.target;
        requestAnimationFrame(() => {
            refresh(form);
            for (const control of form.elements)
                if (!form.contains(control))
                    refresh(control);
        });
    }
});
