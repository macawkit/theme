// The value tip: one shared hint popover that shows what a chart mark says (README, Value tip), styled by tip.css.
// An extra: the minimal builds leave both out.
import { kinds, numberAttr } from './core.ts';
import { guard, unguard } from './guard.ts';

type Say = (mark: Element, chart: Element) => string | number | null | undefined;
type Kind = {
    marks?: (chart: Element, at: Element) => Iterable<Element>,
    label: Say,
    value: Say,
    anchor: (mark: Element, chart: Element) => Element | null,
    axis: 'x' | 'xy'
};
type Found = { chart: Element, kind: Kind, mark: Element };
type How = 'hover' | 'tap' | 'focus';

const charts = kinds<Kind>();

// a later kind wins; without marks, the matched element is the one mark
export function tips (selector: string, {
    marks,
    label = mark => mark.getAttribute('data-label'),
    value = mark => mark.getAttribute('data-value'),
    anchor = mark => mark,
    axis = 'xy'
}: Partial<Kind> = {}) {
    charts.add(selector, { marks, label, value, anchor, axis });
}

const tip = document.createElement('div');
const caption = document.createElement('span');
// the caption and the value are two texts changed in place: for a node added or taken, a browser checks every :has() over it
caption.append('');
tip.append(caption, '');
let shown: (Found & { how: How, over: HTMLElement }) | null = null;
let dismissed: Element | null = null;

// the mark at an element, else, given a point, the nearest one: only then are marks measured
function find (element: EventTarget | null, x?: number, y?: number): Found | null {
    if (!(element instanceof Element))
        return null;
    const chart = element.closest(charts.selector);
    const kind = chart && charts.of(chart);
    if (!chart || !kind || chart.closest('[data-no-tip]'))
        return null;
    if (!kind.marks)
        return { chart, kind, mark: chart };

    const marks = [...kind.marks(chart, element)];
    const hit = marks.find(mark => mark.contains(element));
    if (hit || x === undefined || y === undefined)
        return hit ? { chart, kind, mark: hit } : null;

    let nearest = null, least = Infinity;
    for (const mark of marks) {
        const box = mark.getBoundingClientRect();
        const dx = Math.max(box.left - x, x - box.right, 0);
        const dy = kind.axis === 'x' ? 0 : Math.max(box.top - y, y - box.bottom, 0);
        // a mark with no size can't be pointed at
        if (box.width && (kind.axis === 'x' || box.height) && dx * dx + dy * dy < least)
            [nearest, least] = [mark, dx * dx + dy * dy];
    }
    return nearest && { chart, kind, mark: nearest };
}

const changes = new MutationObserver(() => shown && show(shown, shown.how));

// the mark is marked shown, and what holds it, up to its chart, showing: were a style to ask which chart :has() a shown
// mark, a browser would restyle far more than the chart at every mark pointed at
function light ({ mark, chart }: Found, on: boolean) {
    mark.toggleAttribute('data-mtt-shown', on);
    for (let holder = mark.parentElement; holder && chart.contains(holder); holder = holder.parentElement)
        holder.toggleAttribute('data-mtt-showing', on);
}

function forget () {
    changes.disconnect();
    unguard(tip);
    if (shown)
        light(shown, false);
    shown = null;
}

function hide () {
    forget();
    if (tip.matches(':popover-open'))
        tip.hidePopover();
}

function dismiss () {
    if (shown) {
        dismissed = shown.mark;
        hide();
    }
}

function show (found: Found | null, how: How) {
    if (found && found.mark === dismissed)
        return;
    dismissed = null;
    if (!found)
        return hide();

    const { chart, kind, mark } = found;
    const label = String(kind.label(mark, chart) ?? '').trim();
    const value = String(kind.value(mark, chart) ?? '');
    // only an HTML element can be a popover's source: over an SVG mark the tip stands over what holds the drawing
    let over: Element | null = kind.anchor(mark, chart);
    while (over && !(over instanceof HTMLElement))
        over = over.parentElement;
    if (!over || (!label && !value))
        return hide();

    for (const [text, said] of [[caption.firstChild!, label], [tip.lastChild!, value]] as const)
        if (text.nodeValue !== said)
            text.nodeValue = said;
    // a new source needs the tip shown again; in the same task, so no frame renders it closed
    if (over !== shown?.over || !tip.matches(':popover-open')) {
        if (!tip.isConnected)
            document.body.append(tip);
        if (tip.matches(':popover-open'))
            tip.hidePopover();
        tip.showPopover({ source: over });
    }
    if (mark !== shown?.mark) {
        if (shown)
            light(shown, false);
        light(found, true);
        guard(tip, mark);
        // a mark of the same chart is watched already: only what lighting it changed is dropped
        if (chart !== shown?.chart) {
            changes.disconnect();
            changes.observe(chart, { subtree: true, childList: true, attributes: true, characterData: true });
        } else
            changes.takeRecords();
    }
    shown = { ...found, how, over };
}

// with showPopover({ source }), the mark is the tip's implicit anchor
let sourced = false;
try {
    document.createElement('div').showPopover({ get source () { sourced = true; return undefined; } });
} catch {}

if (CSS.supports('position-anchor', 'auto') && sourced) {
    tip.popover = 'hint';
    tip.dataset.mttTip = '';
    tip.setAttribute('aria-hidden', 'true');
    // closed from outside, as by light dismiss or the guard; reopened for a new source, it is open again by now
    tip.addEventListener('toggle', () => tip.matches(':popover-open') || forget());

    const pointed = (event: PointerEvent, over: EventTarget | null) => {
        if (event.pointerType === 'touch')
            return;
        const found = find(over, event.clientX, event.clientY);
        if (found || dismissed || shown?.how === 'hover')
            show(found, 'hover');
    };
    document.addEventListener('pointermove', event => pointed(event, event.target), true);
    document.addEventListener('pointerout', event => pointed(event, event.relatedTarget), true);
    // A press of a mouse closes the tip. A tap on the shown mark hides it, any other tap shows what it hit. It is told from the touch itself, down and up at
    // one place: WebKit gives a plain element no click, and a button one that says it is a mouse's. A scroll cancels the
    // touch, and a second finger makes it no tap.
    let touch: { id: number, x: number, y: number, mark?: Element } | null = null;
    let answer: (() => void) | null = null;
    document.addEventListener('pointerdown', event => {
        answer = null;
        if (event.pointerType !== 'touch')
            return dismiss();
        touch = event.isPrimary ? { id: event.pointerId, x: event.clientX, y: event.clientY, mark: shown?.mark } : null;
    }, true);
    document.addEventListener('pointercancel', event => {
        if (event.pointerId === touch?.id)
            touch = null;
    }, true);
    document.addEventListener('pointerup', event => {
        const from = touch;
        if (!from || event.pointerId !== from.id)
            return;
        touch = null;
        if (Math.hypot(event.clientX - from.x, event.clientY - from.y) > 10)
            return;
        const found = find(event.target, event.clientX, event.clientY);
        dismissed = null;
        answer = () => found && found.mark === from.mark ? hide() : show(found, 'tap');
        answer();
    }, true);
    // between the two Chromium closes an open hint, as for a press of a mouse, so where a click follows it is answered again
    document.addEventListener('click', event => {
        if (event.pointerType === 'touch')
            answer?.();
        answer = null;
    }, true);
    document.addEventListener('focusin', event => {
        const found = event.target instanceof Element && event.target.matches(':focus-visible') ? find(event.target) : null;
        if (found) {
            dismissed = null;
            show(found, 'focus');
        }
    });
    document.addEventListener('focusout', () => shown?.how === 'focus' && hide());
    // the chart moved from under the pointer; focus may have scrolled its mark in, and the guard closes it once out of sight
    document.addEventListener('scroll', ({ target }) => {
        if (shown && shown.how !== 'focus' && target instanceof Node && target.contains(shown.chart))
            hide();
    }, { capture: true, passive: true });
    // the tip is the topmost layer, so an Escape closes it alone
    addEventListener('keydown', event => {
        if (event.key === 'Escape' && shown) {
            event.preventDefault();
            dismiss();
        }
    }, true);
}

// the tip sits over the whole spark, so it keeps still while scrubbing; a spark of series is pointed at by the column
tips('.spark', { marks: spark => spark.querySelectorAll(':scope > i, :scope > [data-mtt-plot] > div'), anchor: (_bar, spark) => spark, axis: 'x' });
tips('.share', { marks: share => share.children });
tips('[role=meter]', {
    value: meter => meter.getAttribute('aria-valuetext')
        ?? `${numberAttr(meter, 'aria-valuenow', 0)} / ${numberAttr(meter, 'aria-valuemax', 100)}`
});
