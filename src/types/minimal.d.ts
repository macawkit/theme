// What minimal.js leaves on the page (README, Script), for a TypeScript project that loads it: built beside it.
declare global {
    interface Mtt {
        /** Draws what needs the script, in the document or under `root`: call it after adding or changing such elements. */
        refresh: (root?: Document | Element) => void,
        /** Closes the open popovers matching `selector` when their trigger goes, and with `blur` when the window loses focus, then calls `closed`. */
        anchors: (selector: string, closed?: (popover: HTMLElement, trigger: Element) => void, options?: { blur?: boolean }) => void
    }
    var mtt: Mtt;
}

export {};
