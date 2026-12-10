// What the script leaves on the page (README, Script), for a TypeScript project that loads it: built beside each script.
type Say = (mark: Element, chart: Element) => string | number | null | undefined;

declare global {
    var mtt: {
        /** Draws what needs the script, in the document or under `root`: call it after adding or changing such elements. */
        refresh: (root?: Document | Element) => void,
        /** Gives the charts matching `selector` value tips. Without `marks` the chart is its one mark. */
        tips: (selector: string, how?: { marks?: (chart: Element) => Iterable<Element>, label?: Say, value?: Say }) => void,
        /** Closes the open popovers matching `selector` when their trigger goes, then calls `closed`. */
        anchors: (selector: string, closed?: (popover: HTMLElement, trigger: Element) => void) => void
    };
}

export {};
