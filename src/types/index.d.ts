/// <reference path="minimal.d.ts" />
// What index.js leaves on the page besides that: built beside it.
type Say = (mark: Element, chart: Element) => string | number | null | undefined;

declare global {
    interface Mtt {
        /** Gives the charts matching `selector` value tips. Without `marks` the chart is its one mark. */
        tips: (selector: string, how?: { marks?: (chart: Element) => Iterable<Element>, label?: Say, value?: Say }) => void
    }
}

export {};
