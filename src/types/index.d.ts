/// <reference path="minimal.d.ts" />
// What index.js leaves on the page besides that: built beside it.
type Say = (mark: Element, chart: Element) => string | number | null | undefined;

declare global {
    interface Mtt {
        /** Gives the charts matching `selector` value tips. Without `marks` the chart is its one mark. */
        tips: (selector: string, how?: {
            marks?: (chart: Element) => Iterable<Element>,
            label?: Say,
            value?: Say,
            /** What the tip stands over: the mark, unless given. For an SVG element it is the closest HTML element around it. */
            anchor?: (mark: Element, chart: Element) => Element | null,
            /** With `x` the mark nearest the pointer is found by its column alone, at any height; `xy` unless given. */
            axis?: 'x' | 'xy'
        }) => void
    }
}

export {};
