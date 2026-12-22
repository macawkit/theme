// Drives the system Chromium (CDP) or Firefox (WebDriver BiDi) through puppeteer-core, with trusted input.
import { existsSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import process from 'node:process';
import puppeteer from 'puppeteer-core';

export const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// waits up to ms for an expression to give the wanted value, and returns its last value, so a failure shows what it was
export async function until (page, expression, wanted, ms = 1000) {
    const end = Date.now() + ms;
    for (;;) {
        const value = await page.eval(expression);
        if (JSON.stringify(value) === JSON.stringify(wanted) || Date.now() > end)
            return value;
        await wait(10);
    }
}

// an expression's value as the next frame paints: after layout, once the kit's resize observers ran
export const atPaint = expression => `new Promise(resolve => requestAnimationFrame(() => {
    const probe = new ResizeObserver(() => { probe.disconnect(); resolve(${expression}); });
    probe.observe(document.documentElement);
}))`;

// preloaded: keeps uncaught errors in errors, and idle() tells that nothing is observed and no frame was requested,
// which is how the kit rests with nothing open
export const watch = `
    window.errors = [];
    addEventListener('error', event => errors.push(event.message));
    const watched = new Map();
    for (const Type of [MutationObserver, ResizeObserver, IntersectionObserver]) {
        const { observe, unobserve, disconnect } = Type.prototype;
        const targets = observer => watched.get(observer) ?? watched.set(observer, new Set()).get(observer);
        Type.prototype.observe = function (target, ...rest) { targets(this).add(target); return observe.call(this, target, ...rest); };
        if (unobserve)
            Type.prototype.unobserve = function (target) { targets(this).delete(target); return unobserve.call(this, target); };
        Type.prototype.disconnect = function () { targets(this).clear(); return disconnect.call(this); };
    }
    let requested = 0;
    const request = requestAnimationFrame;
    window.requestAnimationFrame = callback => (requested++, request.call(window, callback));
    window.idle = () => new Promise(resolve => {
        const before = requested;
        setTimeout(() => resolve(requested === before && [...watched.values()].every(targets => !targets.size)), 100);
    });
`;

const onPath = name => (process.env.PATH ?? '').split(delimiter).map(dir => join(dir, name)).find(existsSync);
// a set variable is used even if nothing is found, so the launch fails rather than skips
const pick = (variable, names) => process.env[variable]
    ? onPath(process.env[variable]) ?? process.env[variable]
    : names.map(onPath).find(Boolean);

// CHROMIUM or FIREFOX names or points at a binary; CI sets both
export const browsers = {
    chromium: pick('CHROMIUM', ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable']),
    firefox: pick('FIREFOX', ['firefox'])
};

// runs as global code; the value comes back as JSON, the same from either protocol
const json = script => `(async () => JSON.stringify(await (0, eval)(${JSON.stringify(script)})))()`;

export async function launch (name, { width = 1000, height = 800 } = {}) {
    const browser = await puppeteer.launch({
        browser: name === 'firefox' ? 'firefox' : 'chrome',
        executablePath: browsers[name],
        headless: true
    });
    const [tab] = await browser.pages();
    await tab.setViewport({ width, height });
    const page = {
        open: url => tab.goto(url, { waitUntil: 'load' }),
        async eval (expression) {
            const text = await tab.evaluate(json(expression));
            return text === undefined ? undefined : JSON.parse(text);
        },
        // runs before the page's own scripts on every load
        preload: source => tab.evaluateOnNewDocument(source),
        // media features the page can't set itself, as { 'prefers-reduced-motion': 'reduce' }; Chromium only (CDP)
        emulate: features => tab.emulateMediaFeatures(Object.entries(features).map(([name, value]) => ({ name, value }))),
        resize: (width, height) => tab.setViewport({ width, height }),
        move: (x, y) => tab.mouse.move(x, y),
        click: (x, y) => tab.mouse.click(x, y),
        key: key => tab.keyboard.press(key),
        // the wheel turned over a point of the page
        wheel: (x, y, by) => tab.mouse.move(x, y).then(() => tab.mouse.wheel({ deltaY: by })),
        tap: (x, y) => tab.touchscreen.tap(x, y),
        // another tab takes the focus and the visibility, then gives them back
        async away () {
            const other = await browser.newPage();
            await until(page, 'document.hidden || !document.hasFocus()', true);
            await other.close();
            await tab.bringToFront();
            await until(page, 'document.hidden', false);
        },
        // how many elements a script has restyled, which only Chromium's trace tells
        async restyled (script) {
            const settle = 'document.body.offsetWidth';
            await tab.evaluate(settle);
            await tab.tracing.start({ categories: ['devtools.timeline'] });
            await tab.evaluate(`${script}; ${settle}`);
            const { traceEvents } = JSON.parse(new TextDecoder().decode(await tab.tracing.stop()));
            return traceEvents.reduce((sum, event) => sum + (event.name === 'UpdateLayoutTree' ? event.args?.elementCount ?? 0 : 0), 0);
        },
        close: () => browser.close()
    };
    return page;
}
