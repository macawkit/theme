// The guard closes an open popover when its invoker goes, and dropdowns when the window loses focus.
import { isDisabled } from './core.ts';

type Closed = (popover: HTMLElement, invoker: Element) => void;
type Stop = (() => void) & { check: () => void };

const anchored: { selector: string, closed?: Closed, blur?: boolean }[] = [];
const guards = new Map<HTMLElement, Stop>();

// each module names its own kinds, and which of them are dropdowns that a blurred window closes
export function anchors (selector: string, closed?: Closed, { blur = false }: { blur?: boolean } = {}) {
    anchored.push({ selector, closed, blur });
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

// one observer of each kind serves every guard: by element, what each guard watching it does with what it sees
type Watchers<Entry> = Map<Element, Set<(entry: Entry) => void>>;

function dispatch<Entry extends { target: Element }> (watchers: Watchers<Entry>) {
    return (entries: Entry[]) => {
        for (const entry of entries)
            for (const seen of [...watchers.get(entry.target) ?? []])
                seen(entry);
    };
}

const sights: Watchers<IntersectionObserverEntry> = new Map();
const sight = new IntersectionObserver(dispatch(sights));
const sizes: Watchers<ResizeObserverEntry> = new Map();
const boxes = new ResizeObserver(dispatch(sizes));

// an element watched already is observed anew, as only a new observation reports first what it sees
function watch<Entry> (observer: IntersectionObserver | ResizeObserver, watchers: Watchers<Entry>, target: Element, seen: (entry: Entry) => void) {
    const watching = watchers.get(target);
    if (watching)
        observer.unobserve(target);
    watchers.set(target, (watching ?? new Set()).add(seen));
    observer.observe(target);
}

function unwatch<Entry> (observer: IntersectionObserver | ResizeObserver, watchers: Watchers<Entry>, target: Element, seen: (entry: Entry) => void) {
    const watching = watchers.get(target);
    if (watching?.delete(seen) && !watching.size) {
        watchers.delete(target);
        observer.unobserve(target);
    }
}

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
    const sighted = ({ isIntersecting }: IntersectionObserverEntry) => {
        if (isIntersecting)
            seen = true;
        else if (seen)
            end();
    };
    const stop = Object.assign(() => {
        unwatch(sight, sights, invoker, sighted);
        unwatch(boxes, sizes, invoker, check);
        unwatch(boxes, sizes, popover, check);
        if (!guards.size)
            states.disconnect();
        closed?.(popover, invoker);
    }, { check });
    guards.set(popover, stop);
    watch(sight, sights, invoker, sighted);
    watch(boxes, sizes, invoker, check);
    watch(boxes, sizes, popover, check);
    // the first guard starts watching states, the last one gone stops
    if (guards.size === 1)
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
    const dropdowns = anchored.filter(kind => kind.blur).map(kind => kind.selector).join();
    if (dropdowns)
        for (const popover of document.querySelectorAll<HTMLElement>(`:is(${dropdowns}):popover-open`))
            popover.hidePopover();
}
addEventListener('blur', blurred);
document.addEventListener('visibilitychange', () => document.hidden && blurred());
