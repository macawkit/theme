// The guard closes an open popover when its invoker goes, and dropdowns when the window loses focus.
import { isDisabled } from './core.ts';

type Closed = (popover: HTMLElement, invoker: Element) => void;
type Stop = (() => void) & { check: () => void };

const anchored: { selector: string, closed?: Closed }[] = [];
const guards = new Map<HTMLElement, Stop>();

export function anchors (selector: string, closed?: Closed) {
    anchored.push({ selector, closed });
}

// as with a native popover, a faded, invisible or click-through invoker still counts
function alive (element: Element) {
    return element.isConnected && !isDisabled(element) && !element.closest('[inert]') && element.checkVisibility();
}

// disabled and inert change no box, so the resize observer can't see them
const states = new MutationObserver(() => {
    for (const stop of [...guards.values()])
        stop.check();
});

// the resize observer sees a box gone, the intersection observer an invoker scrolled out of sight
export function guard (popover: HTMLElement, invoker: Element, { closed }: { closed?: Closed } = {}) {
    unguard(popover);
    let seen = false;
    const end = () => {
        if (guards.get(popover) !== stop)
            return;
        if (popover.matches(':popover-open'))
            popover.hidePopover();
        else
            unguard(popover);
    };
    // not :popover-open, as a popover is guarded before it opens; a closed one is unguarded by its toggle
    const check = () => {
        if (!popover.isConnected || !alive(invoker))
            end();
    };
    const sight = new IntersectionObserver(entries => {
        for (const { isIntersecting } of entries)
            if (isIntersecting)
                seen = true;
            else if (seen)
                end();
    });
    const boxes = new ResizeObserver(check);
    const stop = Object.assign(() => {
        sight.disconnect();
        boxes.disconnect();
        if (!guards.size)
            states.disconnect();
        closed?.(popover, invoker);
    }, { check });
    guards.set(popover, stop);
    sight.observe(invoker);
    boxes.observe(invoker);
    boxes.observe(popover);
    states.observe(document, { subtree: true, attributes: true, attributeFilter: ['disabled', 'aria-disabled', 'inert'] });
}

export function unguard (popover: HTMLElement) {
    const stop = guards.get(popover);
    guards.delete(popover);
    stop?.();
}

// an anchored kind is guarded from the invoker its opening names; with none named, it is not guarded
document.addEventListener('beforetoggle', event => {
    const popover = event.target;
    if (!(popover instanceof HTMLElement))
        return;
    const kinds = anchored.filter(kind => popover.matches(kind.selector));
    if (kinds.length && event.newState === 'open' && event.source)
        guard(popover, event.source, { closed: (popover, invoker) => kinds.forEach(kind => kind.closed?.(popover, invoker)) });
    else if (kinds.length)
        unguard(popover);
}, true);

// like a native <select>, a dropdown closes when the window or the tab loses focus
function blurred () {
    for (const popover of document.querySelectorAll<HTMLElement>(':is(menu, .swatches, [role=listbox])[popover]:popover-open'))
        popover.hidePopover();
}
addEventListener('blur', blurred);
document.addEventListener('visibilitychange', () => document.hidden && blurred());
