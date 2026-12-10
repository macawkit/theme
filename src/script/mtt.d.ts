// What the script leaves on the page (README, Script), for a TypeScript project that loads it: built beside minimal.js,
// and with full.d.ts, which adds what the extras leave, beside index.js.
declare global {
    interface Mtt {
        /** Draws what needs the script, in the document or under `root`: call it after adding or changing such elements. */
        refresh: (root?: Document | Element) => void,
        /** Closes the open popovers matching `selector` when their trigger goes, then calls `closed`. */
        anchors: (selector: string, closed?: (popover: HTMLElement, trigger: Element) => void) => void
    }
    var mtt: Mtt;
}

export {};
