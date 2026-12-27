import test from 'node:test';
import assert from 'node:assert/strict';
import { load } from './scripts.mjs';
import { transformSync } from 'esbuild';
import { readFileSync } from 'node:fs';

// a calendar's today is the local day: the same wherever the tests run
process.env.TZ = 'UTC';

// Minimal zero-dependency DOM implementation sufficient to exercise all of src/script/.
class StyleMap {
    constructor () {
        this._map = new Map();
    }
    setProperty (name, value) {
        if (value === '' || value == null)
            this._map.delete(name);
        else
            this._map.set(name, String(value));
    }
    getPropertyValue (name) {
        return this._map.get(name) ?? '';
    }
    get height () { return this._map.get('height') ?? ''; }
    set height (v) { this.setProperty('height', v); }
    [Symbol.iterator] () {
        return this._map.keys();
    }
}

class TextNode {
    constructor (data) {
        this.nodeType = 3;
        this.data = String(data);
        this.parentNode = null;
    }
    get textContent () { return this.data; }
    get nodeValue () { return this.data; }
    set nodeValue (v) { this.data = String(v); }
    before (...nodes) {
        const parent = this.parentNode;
        const idx = parent.childNodes.indexOf(this);
        for (const n of nodes) {
            if (n.parentNode) n.parentNode.removeChild(n);
            n.parentNode = parent;
        }
        parent.childNodes.splice(idx, 0, ...nodes);
    }
    splitText (offset) {
        const rest = new TextNode(this.data.slice(offset));
        this.data = this.data.slice(0, offset);
        const parent = this.parentNode;
        const idx = parent.childNodes.indexOf(this);
        rest.parentNode = parent;
        parent.childNodes.splice(idx + 1, 0, rest);
        return rest;
    }
    cloneNode () {
        return new TextNode(this.data);
    }
    isEqualNode (other) {
        return other instanceof TextNode && other.data === this.data;
    }
}

function camelToDash (k) {
    return k.replace(/[A-Z]/g, m => `-${m.toLowerCase()}`);
}
function dashToCamel (k) {
    return k.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
}

class FakeEvent {
    constructor (type, init = {}) {
        this.type = type;
        this.bubbles = Boolean(init.bubbles);
        this.isTrusted = Boolean(init.isTrusted);
        this.detail = init.detail ?? 0;
        this.key = init.key ?? '';
        this.shiftKey = Boolean(init.shiftKey);
        this.cancelable = Boolean(init.cancelable);
        this.deltaY = init.deltaY ?? 0;
        this.newState = init.newState ?? '';
        this.clientX = init.clientX ?? 0;
        this.clientY = init.clientY ?? 0;
        this.pointerType = init.pointerType ?? '';
        this.pointerId = init.pointerId ?? 0;
        this.isPrimary = init.isPrimary ?? true;
        this.submitter = init.submitter ?? null;
        this.source = init.source ?? null;
        this.defaultPrevented = false;
        this._stoppedImmediate = false;
        this.target = null;
    }
    preventDefault () { this.defaultPrevented = true; }
    stopImmediatePropagation () { this._stoppedImmediate = true; }
}

function matchSingleSelector (el, raw, scope = null) {
    const sel = raw.trim();
    if (!sel) return false;

    // Handle combinators outside parens/brackets
    const parts = splitCombinators(sel);
    if (parts.length > 1) {
        const last = parts[parts.length - 1];
        if (!matchCompound(el, last.sel, scope)) return false;
        let cur = el;
        for (let i = parts.length - 2; i >= 0; i--) {
            const { sel: partSel, comb } = parts[i];
            if (comb === '+') {
                cur = cur.previousElementSibling;
                if (!(cur instanceof FakeElement) || !matchCompound(cur, partSel, scope))
                    return false;
            } else if (comb === '>') {
                cur = cur.parentNode;
                if (!(cur instanceof FakeElement) || !matchCompound(cur, partSel, scope))
                    return false;
            } else {
                let p = cur.parentNode;
                let ok = false;
                while (p instanceof FakeElement) {
                    if (matchCompound(p, partSel, scope)) {
                        cur = p;
                        ok = true;
                        break;
                    }
                    p = p.parentNode;
                }
                if (!ok) return false;
            }
        }
        return true;
    }

    return matchCompound(el, sel, scope);
}

function splitTopLevel (str, sep) {
    const out = [];
    let depthP = 0, depthB = 0, quote = '', buf = '';
    for (let i = 0; i < str.length; i++) {
        const ch = str[i];
        if (quote) {
            buf += ch;
            if (ch === quote && str[i - 1] !== '\\') quote = '';
            continue;
        }
        if (ch === '"' || ch === "'") { quote = ch; buf += ch; continue; }
        if (ch === '(') depthP++;
        else if (ch === ')') depthP--;
        else if (ch === '[') depthB++;
        else if (ch === ']') depthB--;
        if (depthP === 0 && depthB === 0 && ch === sep) {
            out.push(buf.trim());
            buf = '';
            continue;
        }
        buf += ch;
    }
    if (buf.trim()) out.push(buf.trim());
    return out;
}

function splitCombinators (sel) {
    const tokens = [];
    let depthP = 0, depthB = 0, quote = '', buf = '';
    for (let i = 0; i < sel.length; i++) {
        const ch = sel[i];
        if (quote) {
            buf += ch;
            if (ch === quote && sel[i - 1] !== '\\') quote = '';
            continue;
        }
        if (ch === '"' || ch === "'") { quote = ch; buf += ch; continue; }
        if (ch === '(') depthP++;
        else if (ch === ')') depthP--;
        else if (ch === '[') depthB++;
        else if (ch === ']') depthB--;
        if (depthP === 0 && depthB === 0) {
            if (ch === '>' || ch === '+') {
                if (buf.trim()) tokens.push({ sel: buf.trim(), comb: ch });
                else if (tokens.length) tokens[tokens.length - 1].comb = ch;
                buf = '';
                continue;
            }
            if (ch === ' ') {
                if (buf.trim()) tokens.push({ sel: buf.trim(), comb: ' ' });
                buf = '';
                continue;
            }
        }
        buf += ch;
    }
    if (buf.trim()) tokens.push({ sel: buf.trim(), comb: null });
    return tokens;
}

function matchCompound (el, compound, scope) {
    let i = 0;
    while (i < compound.length) {
        const ch = compound[i];
        if (ch === '.') {
            i++;
            let name = '';
            while (i < compound.length && /[\w-]/.test(compound[i])) name += compound[i++];
            if (!el.classList.contains(name)) return false;
        } else if (ch === '#') {
            i++;
            let name = '';
            while (i < compound.length && /[\w-]/.test(compound[i])) name += compound[i++];
            if (el.id !== name) return false;
        } else if (ch === '[') {
            i++;
            let inner = '', quote = '';
            while (i < compound.length) {
                const c = compound[i++];
                if (quote) {
                    if (c === quote && compound[i - 2] !== '\\') quote = '';
                    inner += c;
                } else if (c === '"' || c === "'") {
                    quote = c;
                    inner += c;
                } else if (c === ']') break;
                else inner += c;
            }
            const eq = inner.indexOf('=');
            if (eq === -1) {
                if (!el.hasAttribute(inner.trim())) return false;
            } else {
                const attr = inner.slice(0, eq).trim();
                let val = inner.slice(eq + 1).trim();
                if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'")))
                    val = val.slice(1, -1).replace(/\\(.)/g, '$1');
                if (el.getAttribute(attr) !== val) return false;
            }
        } else if (ch === ':') {
            i++;
            let name = '';
            while (i < compound.length && /[\w-]/.test(compound[i])) name += compound[i++];
            let arg = null;
            if (compound[i] === '(') {
                i++;
                let depth = 1, buf = '';
                while (i < compound.length && depth > 0) {
                    const c = compound[i++];
                    if (c === '(') depth++;
                    else if (c === ')') { depth--; if (depth === 0) break; }
                    buf += c;
                }
                arg = buf;
            }
            if (name === 'scope') {
                if (el !== scope) return false;
            } else if (name === 'disabled') {
                if (!el.disabled) return false;
            } else if (name === 'checked') {
                if (!el.checked) return false;
            } else if (name === 'popover-open') {
                if (!el._popoverOpen) return false;
            } else if (name === 'first-child') {
                const parent = el.parentNode;
                if (!parent || parent.children[0] !== el) return false;
            } else if (name === 'not') {
                if (matchSelector(el, arg, scope)) return false;
            } else if (name === 'is') {
                if (!matchSelector(el, arg, scope)) return false;
            } else if (name === 'has') {
                // :has(+ next) or :has(descendant)
                const next = arg.trim().startsWith('+') && el.nextElementSibling;
                if (arg.trim().startsWith('+') ? !next || !matchSelector(next, arg.trim().slice(1)) : queryAll(el, arg).length === 0) return false;
            } else {
                return false;
            }
        } else if (ch === '*') {
            i++;
        } else {
            let tag = '';
            while (i < compound.length && /[\w-]/.test(compound[i])) tag += compound[i++];
            if (el.tagName !== tag.toUpperCase()) return false;
        }
    }
    return true;
}

function matchSelector (el, selector, scope = null) {
    return splitTopLevel(selector, ',').some(part => matchSingleSelector(el, part, scope));
}

function queryAll (root, selector) {
    const results = [];
    const visit = node => {
        for (const child of node.childNodes) {
            if (child instanceof FakeElement) {
                if (matchSelector(child, selector, root))
                    results.push(child);
                visit(child);
            }
        }
    };
    visit(root);
    return results;
}

class FakeElement {
    constructor (tagName) {
        this.nodeType = 1;
        this.tagName = tagName.toUpperCase();
        this.parentNode = null;
        this.childNodes = [];
        this._attrs = new Map();
        this.style = new StyleMap();
        this.hidden = false;
        this.disabled = false;
        this.readOnly = false;
        this.tabIndex = 0;
        this.scrollLeft = 0;
        this.scrollTop = 0;
        this.clientLeft = 0;
        this.clientTop = 0;
        this.clientWidth = 200;
        this.clientHeight = 120;
        this.offsetLeft = 0;
        this.offsetWidth = 80;
        this.offsetHeight = 40;
        this._rect = { left: 0, right: 100, top: 0, bottom: 40 };
        this._popoverOpen = false;
        this.scrolledIntoView = null;
        this.dataset = new Proxy({}, {
            get: (_, prop) => {
                const attr = `data-${camelToDash(String(prop))}`;
                return this._attrs.has(attr) ? this._attrs.get(attr) : undefined;
            },
            set: (_, prop, val) => {
                this._attrs.set(`data-${camelToDash(String(prop))}`, String(val));
                return true;
            },
            has: (_, prop) => this._attrs.has(`data-${camelToDash(String(prop))}`),
            deleteProperty: (_, prop) => {
                this._attrs.delete(`data-${camelToDash(String(prop))}`);
                return true;
            }
        });
        this.classList = {
            contains: name => this.className.split(/\s+/).filter(Boolean).includes(name),
            add: name => {
                const set = new Set(this.className.split(/\s+/).filter(Boolean));
                set.add(name);
                this.className = [...set].join(' ');
            },
            remove: name => {
                this.className = this.className.split(/\s+/).filter(c => c && c !== name).join(' ');
            },
            toggle: (name, on) => this.classList[on ? 'add' : 'remove'](name)
        };
    }

    get parentElement () { return this.parentNode instanceof FakeElement ? this.parentNode : null; }
    get children () { return this.childNodes.filter(c => c instanceof FakeElement); }
    get nextElementSibling () {
        if (!this.parentNode) return null;
        const sibs = this.parentNode.children;
        const i = sibs.indexOf(this);
        return i >= 0 && i + 1 < sibs.length ? sibs[i + 1] : null;
    }
    get id () { return this.getAttribute('id') ?? ''; }
    set id (v) { this.setAttribute('id', v); }
    get className () { return this.getAttribute('class') ?? ''; }
    set className (v) { this.setAttribute('class', v); }
    get previousElementSibling () {
        const sibs = this.parentNode?.children ?? [];
        return sibs[sibs.indexOf(this) - 1] ?? null;
    }
    get firstElementChild () { return this.children[0] ?? null; }
    get popover () { return this.getAttribute('popover'); }
    set popover (v) { this.setAttribute('popover', v); }
    // as a browser reflects it
    get popoverTargetElement () { return this._popoverTarget ?? null; }
    set popoverTargetElement (v) { this._popoverTarget = v; this.setAttribute('popovertarget', ''); }
    get dateTime () { return this.getAttribute('datetime') ?? ''; }
    set dateTime (v) { this.setAttribute('datetime', v); }
    // of a control: the label around it and those that name it
    get labels () {
        const wrap = this.closest('label');
        const named = this.id ? document.querySelectorAll(`label[for="${this.id}"]`) : [];
        return [...new Set([...named, ...(wrap ? [wrap] : [])])];
    }

    get textContent () {
        return this.childNodes.map(c => c.textContent).join('');
    }
    set textContent (v) {
        this.replaceChildren(v === '' ? undefined : new TextNode(v));
    }

    getAttribute (name) {
        if (name === 'hidden') return this.hidden ? '' : null;
        if (name === 'disabled') return this.disabled ? '' : null;
        return this._attrs.has(name) ? this._attrs.get(name) : null;
    }
    setAttribute (name, value) {
        if (name === 'hidden') { this.hidden = true; return; }
        if (name === 'disabled') { this.disabled = true; return; }
        if (name === 'style') {
            this.style = new StyleMap();
            for (const decl of String(value).split(';')) {
                const idx = decl.indexOf(':');
                if (idx !== -1)
                    this.style.setProperty(decl.slice(0, idx).trim(), decl.slice(idx + 1).trim());
            }
            return;
        }
        this._attrs.set(name, String(value));
    }
    removeAttribute (name) {
        if (name === 'hidden') { this.hidden = false; return; }
        if (name === 'disabled') { this.disabled = false; return; }
        this._attrs.delete(name);
    }
    hasAttribute (name) {
        if (name === 'hidden') return this.hidden;
        if (name === 'disabled') return this.disabled;
        return this._attrs.has(name);
    }
    toggleAttribute (name, force) {
        const on = force === undefined ? !this.hasAttribute(name) : Boolean(force);
        if (on) this.setAttribute(name, '');
        else this.removeAttribute(name);
        return on;
    }

    append (...nodes) {
        for (const n of nodes) {
            if (n === undefined || n === null) continue;
            const node = typeof n === 'string' ? new TextNode(n) : n;
            if (node.parentNode) node.parentNode.removeChild(node);
            node.parentNode = this;
            this.childNodes.push(node);
        }
    }
    prepend (...nodes) {
        const list = [];
        for (const n of nodes) {
            if (n === undefined || n === null) continue;
            const node = typeof n === 'string' ? new TextNode(n) : n;
            if (node.parentNode) node.parentNode.removeChild(node);
            node.parentNode = this;
            list.push(node);
        }
        this.childNodes.unshift(...list);
    }
    removeChild (node) {
        const i = this.childNodes.indexOf(node);
        if (i !== -1) {
            this.childNodes.splice(i, 1);
            node.parentNode = null;
        }
    }
    remove () {
        this.parentNode?.removeChild(this);
    }
    replaceChildren (...nodes) {
        for (const c of this.childNodes) c.parentNode = null;
        this.childNodes = [];
        this.append(...nodes);
    }
    before (...nodes) {
        const parent = this.parentNode;
        const idx = parent.childNodes.indexOf(this);
        const list = nodes.map(n => typeof n === 'string' ? new TextNode(n) : n);
        for (const n of list) {
            if (n.parentNode) n.parentNode.removeChild(n);
            n.parentNode = parent;
        }
        parent.childNodes.splice(idx, 0, ...list);
    }
    after (...nodes) {
        const parent = this.parentNode;
        const idx = parent.childNodes.indexOf(this);
        const list = nodes.map(n => typeof n === 'string' ? new TextNode(n) : n);
        for (const n of list) {
            if (n.parentNode) n.parentNode.removeChild(n);
            n.parentNode = parent;
        }
        parent.childNodes.splice(idx + 1, 0, ...list);
    }
    replaceWith (...nodes) {
        const parent = this.parentNode;
        const idx = parent.childNodes.indexOf(this);
        const list = nodes.map(n => typeof n === 'string' ? new TextNode(n) : n);
        for (const n of list) {
            if (n.parentNode) n.parentNode.removeChild(n);
            n.parentNode = parent;
        }
        parent.childNodes.splice(idx, 1, ...list);
        this.parentNode = null;
    }
    normalize () {
        const out = [];
        for (const c of this.childNodes) {
            if (c instanceof TextNode) {
                if (c.data === '') { c.parentNode = null; continue; }
                const prev = out[out.length - 1];
                if (prev instanceof TextNode) {
                    prev.data += c.data;
                    c.parentNode = null;
                    continue;
                }
            } else
                c.normalize();
            out.push(c);
        }
        this.childNodes = out;
    }
    cloneNode (deep = false) {
        const copy = document.createElement(this.tagName.toLowerCase());
        for (const [k, v] of this._attrs) copy._attrs.set(k, v);
        for (const k of this.style) copy.style.setProperty(k, this.style.getPropertyValue(k));
        if (deep)
            for (const c of this.childNodes) copy.append(c.cloneNode(true));
        return copy;
    }
    get firstChild () {
        return this.childNodes[0] ?? null;
    }
    get lastChild () {
        return this.childNodes.at(-1) ?? null;
    }
    isEqualNode (other) {
        const same = (a, b) => a.size === b.size && [...a].every(([k, v]) => b.get(k) === v);
        return other instanceof FakeElement && other.tagName === this.tagName && other.hidden === this.hidden && same(this._attrs, other._attrs)
            && same(this.style._map, other.style._map) && other.childNodes.length === this.childNodes.length
            && this.childNodes.every((child, index) => child.isEqualNode(other.childNodes[index]));
    }
    get isConnected () {
        return document.body.contains(this);
    }
    contains (node) {
        let cur = node;
        while (cur) {
            if (cur === this) return true;
            cur = cur.parentNode;
        }
        return false;
    }
    matches (selector) { return matchSelector(this, selector); }
    closest (selector) {
        let cur = this;
        while (cur instanceof FakeElement) {
            if (cur.matches(selector)) return cur;
            cur = cur.parentNode;
        }
        return null;
    }
    querySelectorAll (selector) { return queryAll(this, selector); }
    querySelector (selector) { return queryAll(this, selector)[0] ?? null; }
    // stacked rows, as a wheel's options are
    get offsetTop () { return this.parentNode ? this.parentNode.children.indexOf(this) * 40 : 0; }
    scrollBy ({ top }) { this.scrollTop += top; }
    getBoundingClientRect () {
        const { left = 0, right = 0, top = 0, bottom = 0 } = this._rect;
        return { left, right, top, bottom, width: right - left, height: bottom - top };
    }
    // on the page and displayed: no layout, so no boxes
    checkVisibility () {
        if (!this.isConnected) return false;
        for (let el = this; el instanceof FakeElement; el = el.parentNode)
            if (el.hidden || el.style.getPropertyValue('display') === 'none') return false;
        return true;
    }
    scrollIntoView (opts) { this.scrolledIntoView = opts; }
    scrollTo ({ top, behavior }) { this.scrollTop = top; this.scrolledTo = behavior; }
    focus () { document.activeElement = this; }

    showPopover (options) {
        this._source = options?.source;
        if (!this._popoverOpen) {
            document.dispatchOn(this, new FakeEvent('beforetoggle', { newState: 'open', source: this._source }));
            this._popoverOpen = true;
            document.dispatchOn(this, new FakeEvent('toggle', { newState: 'open' }));
        }
    }
    hidePopover () {
        if (this._popoverOpen) {
            document.dispatchOn(this, new FakeEvent('beforetoggle', { newState: 'closed' }));
            this._popoverOpen = false;
            document.dispatchOn(this, new FakeEvent('toggle', { newState: 'closed' }));
        }
    }
    dispatchEvent (event) {
        return document.dispatchOn(this, event);
    }
    addEventListener (type, fn) {
        this._own ??= new Map();
        this._own.set(type, [...this._own.get(type) ?? [], fn]);
    }
}

class FakeInputElement extends FakeElement {
    constructor () {
        super('input');
        this.value = '';
        this.defaultValue = '';
        this.checked = false;
        this.inputMode = '';
        this.selected = false;
        this.valid = true;
        this.validationMessage = '';
        this.validity = {};
        this.reportedValidity = 0;
    }
    get type () { return this.getAttribute('type') ?? 'text'; }
    set type (v) { this.setAttribute('type', v); }
    select () { this.selected = true; }
    setCustomValidity (message) { this.validationMessage = message; this.valid = message === ''; }
    checkValidity () { return this.valid; }
    reportValidity () { this.reportedValidity++; return this.valid; }
}

// they reflect their attributes
for (const name of ['min', 'max', 'step'])
    Object.defineProperty(FakeInputElement.prototype, name, {
        get () { return this.getAttribute(name) ?? ''; },
        set (v) { this.setAttribute(name, v); }
    });

class FakeButtonElement extends FakeElement {
    constructor () { super('button'); }
}

class FakeDialogElement extends FakeElement {
    constructor () {
        super('dialog');
        this.open = false;
    }
    showModal () { this.open = true; }
    close () {
        this.open = false;
        document.dispatchOn(this, new FakeEvent('close'));
    }
}

class FakeFormElement extends FakeElement {
    constructor () {
        super('form');
        this.noValidate = false;
    }
    get elements () {
        return this.querySelectorAll('input, button, select, textarea');
    }
}

class FakeOptionElement extends FakeElement {
    constructor (tag) {
        super(tag);
        this.selected = false;
    }
    get value () { return this._value ?? this.textContent.trim(); }
    set value (v) { this._value = v; }
    get label () { return this.getAttribute('label') ?? this.textContent.trim(); }
}

class FakeOptGroupElement extends FakeElement {
    get label () { return this.getAttribute('label') ?? ''; }
}

class FakeSelectElement extends FakeElement {
    constructor () {
        super('select');
        this.multiple = false;
        this.size = 0;
    }
    get options () { return this.querySelectorAll('option'); }
    get value () {
        const options = this.options;
        return (options.find(o => o.selected) ?? options[0])?.value ?? '';
    }
    set value (v) {
        for (const o of this.options) o.selected = o.value === v;
    }
    get validationMessage () {
        return this.hasAttribute('required') && this.value === '' ? 'Select an item' : '';
    }
}

class FakeLabelElement extends FakeElement {
    constructor () { super('label'); }
    get htmlFor () { return this.getAttribute('for') ?? ''; }
    set htmlFor (v) { this.setAttribute('for', v); }
}

class FakeDocument extends FakeElement {
    constructor () {
        super('#document');
        this.readyState = 'loading';
        this.body = new FakeElement('body');
        this.append(this.body);
        this.activeElement = this.body;
        this._listeners = new Map();
        this.fonts = { ready: Promise.resolve() };
    }
    createElementNS (_, tag) {
        return new FakeElement(tag);
    }
    createElement (tag) {
        const t = tag.toLowerCase();
        if (t === 'input') return new FakeInputElement();
        if (t === 'button') return new FakeButtonElement();
        if (t === 'dialog') return new FakeDialogElement();
        if (t === 'form') return new FakeFormElement();
        if (t === 'select') return new FakeSelectElement();
        if (t === 'option') return new FakeOptionElement(t);
        if (t === 'optgroup') return new FakeOptGroupElement(t);
        if (t === 'label') return new FakeLabelElement();
        return new FakeElement(t);
    }
    getElementById (id) {
        if (!id) return null;
        return queryAll(this, `[id="${id}"]`)[0] ?? null;
    }
    createTreeWalker (root) {
        const texts = [];
        const walk = node => {
            for (const c of node.childNodes) {
                if (c instanceof TextNode) texts.push(c);
                else if (c instanceof FakeElement) walk(c);
            }
        };
        walk(root);
        let idx = -1;
        return {
            currentNode: null,
            nextNode () {
                idx++;
                if (idx >= texts.length) return false;
                this.currentNode = texts[idx];
                return true;
            }
        };
    }
    addEventListener (type, fn, opts) {
        const capture = typeof opts === 'boolean' ? opts : Boolean(opts?.capture);
        const once = typeof opts === 'object' && Boolean(opts?.once);
        if (!this._listeners.has(type)) this._listeners.set(type, []);
        this._listeners.get(type).push({ fn, capture, once });
    }
    dispatchOn (target, event) {
        event.target = target;
        const list = [...(this._listeners.get(event.type) ?? [])];
        for (const phase of [true, false]) {
            if (!phase)
                for (const fn of target._own?.get(event.type) ?? []) fn(event);
            for (const entry of list) {
                if (entry.capture !== phase) continue;
                if (entry.once) {
                    const arr = this._listeners.get(event.type);
                    const i = arr.indexOf(entry);
                    if (i !== -1) arr.splice(i, 1);
                }
                entry.fn(event);
                if (event._stoppedImmediate) return !event.defaultPrevented;
            }
        }
        return !event.defaultPrevented;
    }
    dispatchEvent (event) {
        return this.dispatchOn(this, event);
    }
}

const mediaListeners = new Map();
// by observed element, the callback of its ResizeObserver
const resizers = new Map();
const rafQueue = [];

globalThis.Element = FakeElement;
globalThis.HTMLElement = FakeElement;
globalThis.HTMLInputElement = FakeInputElement;
globalThis.HTMLButtonElement = FakeButtonElement;
globalThis.HTMLDialogElement = FakeDialogElement;
globalThis.HTMLFormElement = FakeFormElement;
globalThis.HTMLSelectElement = FakeSelectElement;
globalThis.HTMLOptionElement = FakeOptionElement;
globalThis.HTMLLabelElement = FakeLabelElement;
globalThis.HTMLAnchorElement = FakeElement;
// a table that folds is left to real browsers, in test/browser/
globalThis.HTMLTableElement = class {};
globalThis.Text = TextNode;
globalThis.Event = FakeEvent;
globalThis.NodeFilter = { SHOW_TEXT: 4 };
// only anchor positioning is supported, so the value tip runs and meters are filled from script
globalThis.CSS = {
    supports: property => property === 'position-anchor',
    escape: s => String(s).replace(/([^\w-])/g, '\\$1')
};
// a test calls the observer of an element itself: there is no layout here to resize
globalThis.ResizeObserver = class {
    constructor (cb) { this.cb = cb; }
    observe (el) { resizers.set(el, this.cb); }
    unobserve (el) { resizers.delete(el); }
    disconnect () {}
};
globalThis.matchMedia = query => ({
    media: query,
    matches: false,
    addEventListener (type, fn) {
        if (!mediaListeners.has(query)) mediaListeners.set(query, []);
        mediaListeners.get(query).push({ type, fn });
    }
});
globalThis.getComputedStyle = el => ({
    paddingLeft: el._paddingLeft ?? '0px',
    paddingRight: el._paddingRight ?? '0px',
    direction: el._direction ?? 'ltr'
});
globalThis.requestAnimationFrame = fn => { rafQueue.push(fn); return rafQueue.length; };
// scrolling and the window are left to real browsers, in test/browser/
globalThis.IntersectionObserver = globalThis.MutationObserver = class {
    observe () {}
    unobserve () {}
    disconnect () {}
    takeRecords () { return []; }
};
// the window's own listeners, as the guard's blur; a test fires them itself
const windowListeners = new Map();
globalThis.addEventListener = (type, fn) => windowListeners.set(type, [...windowListeners.get(type) ?? [], fn]);
const windowEvent = type => {
    for (const fn of windowListeners.get(type) ?? [])
        fn(new FakeEvent(type));
};

globalThis.document = new FakeDocument();

// one frame: what it requests runs in the next
function flushRaf () {
    for (const fn of rafQueue.splice(0)) fn();
}

function el (tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (k === 'value') node.value = v;
        else if (k === 'checked') node.checked = v;
        else if (k === 'disabled') node.disabled = v;
        else if (k === 'readOnly') node.readOnly = v;
        else if (k === 'inputMode') node.inputMode = v;
        else if (k === 'min') node.min = v;
        else if (k === 'max') node.max = v;
        else if (k === 'hidden') node.hidden = v;
        else node.setAttribute(k, v);
    }
    for (const child of children) node.append(child);
    return node;
}

const whole = load();

// a second script gets a document, and the media queries it listens to, of its own; the page is read by the time it loads
function alone (entry, body, run) {
    const page = document, script = mtt, queries = [...mediaListeners], windowed = [...windowListeners];
    mediaListeners.clear();
    windowListeners.clear();
    globalThis.document = new FakeDocument();
    try {
        document.readyState = 'complete';
        document.body.append(...body);
        run(load(entry));
    } finally {
        globalThis.document = page;
        globalThis.mtt = script;
        mediaListeners.clear();
        for (const [query, listeners] of queries)
            mediaListeners.set(query, listeners);
        windowListeners.clear();
        for (const [type, listeners] of windowed)
            windowListeners.set(type, listeners);
    }
}

test('minimal.ts holds the script without its extras, and draws a page that is already read', () => {
    const click = node => node.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    const panel = el('div', { id: 'min-panel', hidden: true });
    const first = el('button', { role: 'tab', 'aria-selected': 'true' });
    const second = el('button', { role: 'tab', 'aria-selected': 'false', 'aria-controls': 'min-panel' });
    second.offsetLeft = 70; second.offsetWidth = 60;
    const tablist = el('div', { role: 'tablist' }, [first, second]);
    const range = el('input', { type: 'range', min: '0', max: '10', value: '5' });
    const spark = el('div', { class: 'spark', 'data-values': '1, 2, 4' });
    const meter = el('div', { role: 'meter', 'aria-valuenow': '40', 'aria-valuemax': '80', 'data-danger': '10' });
    const part = el('i', { 'data-value': '23' });
    const opened = el('dialog', { 'data-open': '' });
    const close = el('button', { commandfor: 'min-dialog', command: 'close' });
    const dialog = el('dialog', { id: 'min-dialog' }, [close]);
    const show = el('button', { commandfor: 'min-dialog', command: 'show-modal' });
    const action = el('button', { type: 'button' });
    const menu = el('menu', { popover: '' }, [el('li', {}, [action])]);
    const link = el('a', { href: '#one' });
    const drawer = el('aside', { popover: '' }, [el('nav', {}, [link])]);
    // what the extras would draw
    const series = el('div', { class: 'spark' }, [el('i', { 'data-values': '1, 2' })]);
    const select = el('select', { 'data-dropdown': '' }, [el('option', {}, ['One'])]);
    const date = el('input', { type: 'date', 'data-dropdown': '' });
    const chart = el('div', { class: 'chart' }, [el('table', {}, [
        el('thead', {}, [el('tr', {}, [el('th'), el('th', {}, ['Sent'])])]),
        el('tbody', {}, [el('tr', {}, [el('th', {}, ['Jan']), el('td', {}, ['4'])])])
    ])]);
    const calendar = el('div', { class: 'calendar', 'data-month': '2026-12' });
    const picker = el('button', { class: 'picker', popovertarget: 'min-swatches' });
    const swatches = el('div', { class: 'swatches', id: 'min-swatches', popover: '' }, [el('input', { type: 'radio', value: '1', checked: true })]);
    const extras = [series, select, date, chart, calendar, picker, swatches];
    const before = extras.map(extra => [extra.children.length, extra.hidden]);

    alone('minimal', [tablist, panel, range, spark, meter, el('div', { class: 'share' }, [part]), opened, dialog, show, menu,
        el('div', { class: 'app' }, [drawer]), ...extras], modules => {
        assert.deepEqual(modules.sort(), ['base.ts', 'core.ts', 'guard.ts', 'marks.ts', 'minimal.ts', 'overlays.ts', 'range.ts', 'tabs.ts']);
        assert.deepEqual(Object.keys(mtt), ['refresh', 'anchors']);

        // drawn as it loads: the page was read already
        assert.deepEqual([first.tabIndex, second.tabIndex, tablist.hasAttribute('data-mtt-tab')], [0, -1, true]);
        assert.equal(range.style.getPropertyValue('--value'), '50%');
        assert.deepEqual(spark.children.map(bar => bar.style.height), ['25%', '50%', '100%']);
        assert.equal(meter.style.getPropertyValue('--value'), '50%');
        assert.equal(part.style.getPropertyValue('--value'), '23');
        assert.deepEqual([opened.open, opened.hasAttribute('data-open')], [true, false]);

        click(second);
        assert.deepEqual([second.getAttribute('aria-selected'), panel.hidden, tablist.style.getPropertyValue('--mtt-tab-left')], ['true', false, '70px']);
        range.value = '8';
        range.dispatchEvent(new FakeEvent('input', { bubbles: true }));
        assert.equal(range.style.getPropertyValue('--value'), '80%');
        click(show);
        assert.equal(dialog.open, true);
        click(close);
        assert.equal(dialog.open, false);
        menu.showPopover();
        click(action);
        assert.equal(menu._popoverOpen, false);
        drawer.showPopover();
        click(link);
        assert.equal(drawer._popoverOpen, false);
        drawer.showPopover();
        mediaListeners.get('(width >= 600px)')[0].fn({ matches: true });
        assert.equal(drawer._popoverOpen, false);
        // a blurred window closes the menus it knows, and leaves the swatches to the full script, which owns them
        menu.showPopover();
        swatches.showPopover();
        windowEvent('blur');
        assert.deepEqual([menu._popoverOpen, swatches._popoverOpen], [false, true]);
        swatches.hidePopover();

        // a refresh draws what was added, and still none of the extras
        const added = el('input', { type: 'range', value: '25' });
        document.body.append(added);
        mtt.refresh();
        assert.equal(added.style.getPropertyValue('--value'), '25%');
        assert.equal(meter.style.getPropertyValue('--tone-color'), '');
        assert.deepEqual(extras.map(extra => [extra.children.length, extra.hidden]), before);
        assert.equal(document.querySelectorAll('[role=combobox], [data-mtt-plot], [data-mtt-chart], [data-mtt-tip]').length, 0);
    });

    // the whole script is the same and the extras, which run after it (index.ts), so the inits every build has come first
    assert.deepEqual(whole.slice(0, 7).sort(), ['base.ts', 'core.ts', 'guard.ts', 'marks.ts', 'overlays.ts', 'range.ts', 'tabs.ts']);
    assert.deepEqual(Object.keys(mtt), ['refresh', 'anchors', 'tips']);
});

test('DOMContentLoaded boot and readyState != loading', async () => {
    document.body.replaceChildren();
    const dlg = el('dialog', { 'data-open': '' });
    document.body.append(dlg);
    document.dispatchEvent(new FakeEvent('DOMContentLoaded'));
    assert.equal(dlg.open, true);
    assert.equal(dlg.hasAttribute('data-open'), false);
    // Already-open dialog stays open
    dlg.setAttribute('data-open', '');
    globalThis.mtt.refresh(dlg);
    assert.equal(dlg.open, true);
});

test('Dropdowns: preselection hydration, swatch-only survival, settle, and form reset', () => {
    document.body.replaceChildren();
    const form = el('form');

    // preselected single-choice dropdown without a value attribute on the visible input
    const ddl = el('input', { role: 'combobox', 'aria-controls': 'mc', inputMode: 'none' });
    const hidden = el('input', { type: 'hidden', name: 'marker', value: '3' });
    const label = el('label', {}, ['Marker', ddl, hidden]);
    const optNone = el('li', { role: 'option', id: 'mc-none', 'data-value': '' }, ['None']);
    const opt1 = el('li', { role: 'option', id: 'mc-1', 'data-value': '1' }, [
        el('span', { class: 'swatch', style: '--color: var(--color-category-1)' }),
        'Personal'
    ]);
    const opt3 = el('li', { role: 'option', id: 'mc-3', 'data-value': '3' }, [
        el('span', { class: 'swatch', style: '--color: var(--color-category-3)' }),
        'Alerts'
    ]);
    const list = el('ul', { role: 'listbox', id: 'mc', popover: 'manual' }, [optNone, opt1, opt3]);

    // a swatch-only dropdown option without text content
    const ddlEmpty = el('input', { role: 'combobox', 'aria-controls': 'so', inputMode: 'none' });
    const hiddenEmpty = el('input', { type: 'hidden', name: 'so', value: '5' });
    const labelEmpty = el('label', {}, ['Swatch only', ddlEmpty, hiddenEmpty]);
    const opt5 = el('li', { role: 'option', id: 'so-5', 'data-value': '5' }, [
        el('span', { class: 'swatch', style: '--color: var(--color-category-5)' })
    ]);
    const listEmpty = el('ul', { role: 'listbox', id: 'so', popover: 'manual' }, [opt5]);

    // single-choice dropdown with an empty value and no empty option
    const ddlNoNothing = el('input', { role: 'combobox', 'aria-controls': 'nn', inputMode: 'none' });
    const hiddenNoNothing = el('input', { type: 'hidden', name: 'nn', value: '' });
    const listNoNothing = el('ul', { role: 'listbox', id: 'nn', popover: 'manual' }, [
        el('li', { role: 'option', id: 'nn-1', 'data-value': '1' }, ['One'])
    ]);

    form.append(label, list, labelEmpty, listEmpty, ddlNoNothing, hiddenNoNothing, listNoNothing);
    document.body.append(form);

    globalThis.mtt.refresh(form);

    // preselection hydrated visible input, aria-current, AND mirrored swatch
    assert.equal(ddl.value, 'Alerts');
    assert.equal(opt3.getAttribute('aria-current'), 'true');
    assert.equal(label.querySelector(':scope > [data-mtt-lead]')?.className, 'swatch');
    assert.equal(ddlNoNothing.value, '');

    // a swatch-only dropdown keeps its value on focusout and submit
    assert.equal(ddlEmpty.value, '');
    assert.equal(opt5.getAttribute('aria-current'), 'true');
    assert.equal(labelEmpty.querySelector(':scope > [data-mtt-lead]')?.className, 'swatch');

    ddlEmpty.dispatchEvent(new FakeEvent('focusout', { bubbles: true }));
    assert.equal(hiddenEmpty.value, '5');
    assert.equal(labelEmpty.querySelector(':scope > [data-mtt-lead]')?.className, 'swatch');

    form.dispatchEvent(new FakeEvent('submit', { bubbles: true }));
    assert.equal(hiddenEmpty.value, '5');

    // selecting empty reset option works on dropdown and keeps label "None"
    optNone.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.equal(hidden.value, '');
    assert.equal(ddl.value, 'None');
    assert.equal(label.querySelector(':scope > [data-mtt-lead]'), null);

    // focusout on dropdown with no current option sets empty value
    ddlNoNothing.dispatchEvent(new FakeEvent('focusout', { bubbles: true }));
    assert.equal(ddlNoNothing.value, '');

    // form reset rehydrates the single-choice dropdown via refresh()
    hidden.value = '1';
    ddl.value = '';
    form.dispatchEvent(new FakeEvent('reset', { bubbles: true }));
    flushRaf();
    assert.equal(ddl.value, 'Personal');
    assert.equal(opt1.getAttribute('aria-current'), 'true');
});

test('Swatch picker (popover reusing .swatches) without CSS resolution in JS', () => {
    document.body.replaceChildren();
    const form = el('form');

    const btn = el('button', { type: 'button', class: 'picker', popovertarget: 'pal' }, ['Choose…']);
    const label = el('label', {}, ['Color', btn]);

    const rNone = el('input', { type: 'radio', name: 'c', value: '', 'aria-label': 'None' });
    const r3 = el('input', {
        type: 'radio', name: 'c', value: '3', checked: true,
        style: '--color: var(--color-category-3); --name: var(--color-category-3-name); margin: 4px'
    });
    const rClass = el('input', { type: 'radio', name: 'c', value: '4', class: 'cat-4', 'data-label': 'Coral' });
    const rBare = el('input', { type: 'radio', name: 'c', value: '5', style: '--color: var(--color-category-5)' });
    const rDisabled = el('input', { type: 'radio', name: 'c', value: '6', disabled: true, style: '--color: var(--color-category-6)' });
    const swatches = el('div', { class: 'swatches', id: 'pal', role: 'radiogroup', popover: '' }, [
        rNone, r3, rClass, rBare, rDisabled
    ]);

    // Button pointing to missing or non-swatches popover
    const badBtn1 = el('button', { type: 'button', class: 'picker', popovertarget: 'missing' });
    const badBtn2 = el('button', { type: 'button', class: 'picker', popovertarget: '' });
    const otherPop = el('div', { id: 'not-swatches', popover: '' });
    const badBtn3 = el('button', { type: 'button', class: 'picker', popovertarget: 'not-swatches' });
    // Swatches without id
    const noIdSwatches = el('div', { class: 'swatches', popover: '' }, [
        el('input', { type: 'radio', name: 'x', value: '1' })
    ]);
    // Swatches with id but no trigger button
    const orphanSwatches = el('div', { class: 'swatches', id: 'orphan', popover: '' }, [
        el('input', { type: 'radio', name: 'o', value: '1' })
    ]);

    form.append(label, swatches, badBtn1, badBtn2, otherPop, badBtn3, noIdSwatches, orphanSwatches);
    document.body.append(form);

    // Sync on refresh
    globalThis.mtt.refresh(form);
    assert.equal(btn.getAttribute('aria-expanded'), 'false');
    assert.equal(btn.hasAttribute('data-mtt-empty'), false);
    const valSpan = btn.querySelector('[data-mtt-value]');
    assert.equal(valSpan.style.getPropertyValue('--color'), 'var(--color-category-3)');
    assert.equal(valSpan.style.getPropertyValue('--name'), 'var(--color-category-3-name)');
    assert.equal(valSpan.style.getPropertyValue('margin'), ''); // non-custom prop NOT copied
    assert.equal(valSpan.querySelector('.swatch')?.getAttribute('aria-hidden'), 'true');
    assert.equal(valSpan.querySelector('[data-mtt-name]')?.hasAttribute('data-label'), false);

    // Scoped refresh directly on .swatches[popover]
    r3.checked = false;
    rClass.checked = true;
    globalThis.mtt.refresh(swatches);
    assert.equal(btn.querySelector('[data-mtt-value]')?.className, 'cat-4');
    assert.equal(btn.querySelector('[data-mtt-name]')?.dataset.label, 'Coral');
    assert.ok(btn.querySelector('.swatch'));

    // Swatch-only radio (no --name, no label)
    rClass.checked = false;
    rBare.checked = true;
    rBare.dispatchEvent(new FakeEvent('change', { bubbles: true }));
    assert.ok(btn.querySelector('.swatch'));
    assert.equal(btn.querySelector('[data-mtt-name]')?.dataset.label, undefined);
    assert.equal(btn.hasAttribute('data-mtt-empty'), false);

    // "None" radio (value="", no --color, aria-label="None")
    rBare.checked = false;
    rNone.checked = true;
    rNone.dispatchEvent(new FakeEvent('change', { bubbles: true }));
    assert.equal(btn.querySelector('.swatch'), null);
    assert.equal(btn.querySelector('[data-mtt-name]')?.dataset.label, 'None');
    assert.equal(btn.hasAttribute('data-mtt-empty'), true);

    // Nothing checked -> uses original placeholder text
    rNone.checked = false;
    globalThis.mtt.refresh(btn);
    assert.equal(btn.querySelector('.swatch'), null);
    assert.equal(btn.querySelector('[data-mtt-name]')?.dataset.label, 'Choose…');
    assert.equal(btn.hasAttribute('data-mtt-empty'), true);

    // Placeholder via data-placeholder attribute
    const btn2 = el('button', { type: 'button', class: 'picker', popovertarget: 'pal', 'data-placeholder': 'Pick' });
    document.body.append(btn2);
    globalThis.mtt.refresh(btn2);
    assert.equal(btn2.querySelector('[data-mtt-name]')?.dataset.label, 'Pick');
    btn2.remove();

    // Non-radio change and radio outside .swatches[popover] are ignored
    const plainRadio = el('input', { type: 'radio', name: 'plain', value: 'a' });
    document.body.append(plainRadio);
    plainRadio.dispatchEvent(new FakeEvent('change', { bubbles: true }));
    el('input', { type: 'text' }).dispatchEvent(new FakeEvent('change', { bubbles: true }));
    orphanSwatches.querySelector('input').dispatchEvent(new FakeEvent('change', { bubbles: true }));

    // beforetoggle + toggle focus management (none checked -> focuses first enabled radio)
    swatches.showPopover();
    assert.equal(btn.getAttribute('aria-expanded'), 'true');
    assert.equal(document.activeElement, rNone);

    // Toggle when a radio IS checked -> focuses checked radio
    swatches.hidePopover();
    assert.equal(btn.getAttribute('aria-expanded'), 'false');
    r3.checked = true;
    swatches.showPopover();
    assert.equal(document.activeElement, r3);

    // swatches opened by a trigger in a <label> are marked as the field's, so they keep to its width; a standalone
    // trigger's are not, nor are swatches without a trigger, and a trigger moved out of its label unmarks them
    assert.equal(swatches.hasAttribute('data-mtt-field'), true);
    const aloneBtn = el('button', { type: 'button', class: 'picker', popovertarget: 'alone' });
    const alone = el('div', { class: 'swatches', id: 'alone', popover: '' }, [el('input', { type: 'radio', name: 'a', value: '1' })]);
    document.body.append(aloneBtn, alone);
    globalThis.mtt.refresh(aloneBtn);
    alone.showPopover();
    orphanSwatches.showPopover();
    assert.deepEqual([alone.hasAttribute('data-mtt-field'), orphanSwatches.hasAttribute('data-mtt-field')], [false, false]);
    swatches.hidePopover();
    form.append(btn);
    swatches.showPopover();
    assert.equal(swatches.hasAttribute('data-mtt-field'), false);
    swatches.hidePopover();
    label.append(btn);
    swatches.showPopover();
    assert.equal(swatches.hasAttribute('data-mtt-field'), true);
    alone.hidePopover();
    orphanSwatches.hidePopover();
    aloneBtn.remove();
    alone.remove();

    // when a second trigger opens the same swatches, aria-expanded, data-mtt-field and focus return follow that opener
    swatches.hidePopover();
    const secondTrigger = el('button', { type: 'button', class: 'picker', popovertarget: 'pal' });
    document.body.append(secondTrigger);
    globalThis.mtt.refresh(secondTrigger);
    swatches.showPopover({ source: secondTrigger });
    assert.deepEqual([btn.getAttribute('aria-expanded'), secondTrigger.getAttribute('aria-expanded'), swatches.hasAttribute('data-mtt-field')], ['false', 'true', false]);
    r3.dispatchEvent(new FakeEvent('click', { bubbles: true, detail: 1 }));
    assert.deepEqual([swatches._popoverOpen, secondTrigger.getAttribute('aria-expanded'), document.activeElement === secondTrigger], [false, 'false', true]);
    secondTrigger.remove();
    swatches.showPopover();

    // Non-swatches toggle/beforetoggle ignored
    otherPop.showPopover();
    document.dispatchOn(new TextNode('x'), new FakeEvent('beforetoggle', { newState: 'open' }));
    document.dispatchOn(new TextNode('x'), new FakeEvent('toggle', { newState: 'open' }));

    // Clicking a swatch with mouse (detail > 0) closes popover & focuses trigger
    rBare.dispatchEvent(new FakeEvent('click', { bubbles: true, detail: 1 }));
    assert.equal(swatches._popoverOpen, false);
    assert.equal(document.activeElement, btn);

    // Clicking when already closed, or detail === 0, or disabled does not break/close
    rBare.dispatchEvent(new FakeEvent('click', { bubbles: true, detail: 1 }));
    swatches.showPopover();
    rBare.dispatchEvent(new FakeEvent('click', { bubbles: true, detail: 0 }));
    assert.equal(swatches._popoverOpen, true);
    rDisabled.dispatchEvent(new FakeEvent('click', { bubbles: true, detail: 1 }));
    assert.equal(swatches._popoverOpen, true);

    // Keyboard Enter checks unchecked radio, dispatches change, closes popover & focuses trigger
    r3.checked = false;
    rBare.checked = false;
    const enterEvt = new FakeEvent('keydown', { bubbles: true, key: 'Enter' });
    rBare.dispatchEvent(enterEvt);
    assert.equal(enterEvt.defaultPrevented, true);
    assert.equal(rBare.checked, true);
    assert.equal(swatches._popoverOpen, false);
    assert.equal(document.activeElement, btn);

    // Keyboard Enter on already-checked, disabled, closed popover, or non-Enter key
    rBare.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: 'Enter' })); // already closed
    swatches.showPopover();
    rBare.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: 'ArrowRight' }));
    assert.equal(swatches._popoverOpen, true);
    rDisabled.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: 'Enter' }));
    assert.equal(rDisabled.checked, false);
    assert.equal(swatches._popoverOpen, false);

    // Invalid event on required radio inside closed .swatches[popover] opens it and reports validity
    const invEvt = new FakeEvent('invalid');
    r3.dispatchEvent(invEvt);
    assert.equal(invEvt.defaultPrevented, true);
    assert.equal(swatches._popoverOpen, true);
    flushRaf();
    assert.equal(r3.reportedValidity, 1);

    // Invalid event when already open or on non-radio is ignored
    const invOpen = new FakeEvent('invalid');
    r3.dispatchEvent(invOpen);
    assert.equal(invOpen.defaultPrevented, false);
    plainRadio.dispatchEvent(new FakeEvent('invalid'));
    el('input', { type: 'text' }).dispatchEvent(new FakeEvent('invalid'));
});

test('Tabs, ResizeObserver, revealChosen, sparks, meters, ranges, dialogs', async () => {
    document.body.replaceChildren();

    // Tabs + panels + disabled tab + horizontal scroll reveal
    const panel1 = el('div', { id: 'p1' });
    const panel2 = el('div', { id: 'p2', hidden: true });
    const t1 = el('button', { role: 'tab', 'aria-controls': 'p1', 'aria-selected': 'true' });
    const t2 = el('button', { role: 'tab', 'aria-controls': 'p2', 'aria-selected': 'false' });
    const t3 = el('button', { role: 'tab', 'aria-selected': 'false' });
    const tDis = el('button', { role: 'tab', disabled: true });
    t1._rect = { left: -20, right: 40 };
    t2._rect = { left: 120, right: 180 };
    t3._rect = { left: 20, right: 80 };
    t1.offsetLeft = 10; t1.offsetWidth = 50;
    t2.offsetLeft = 70; t2.offsetWidth = 60;
    const tablist = el('div', { role: 'tablist' }, [t1, t2, t3, tDis]);
    tablist._rect = { left: 0, right: 100 };

    // Empty tablist (no selected, no enabled)
    const emptyTablist = el('div', { role: 'tablist' }, [el('button', { role: 'tab', disabled: true })]);
    // Tablist with no aria-selected (falls back to first enabled)
    const fallbackTablist = el('div', { role: 'tablist' }, [el('button', { role: 'tab' })]);

    // Sparks
    const sLabeled = el('div', { class: 'spark', 'aria-label': 'Trend', 'data-values': '10, 20, -5, foo', 'data-labels': 'Jan, ,Mar' });
    const sRole = el('div', { class: 'spark', 'aria-labelledby': 'x', role: 'img', 'data-values': '0, 0' });
    const sUnlabeled = el('div', { class: 'spark', 'data-values': '   ' });
    const sHidden = el('div', { class: 'spark', 'aria-hidden': 'true' });
    const sLines = el('div', { class: 'spark', 'aria-label': 'Sent and bounced', 'data-labels': 'Jan, Feb' }, [
        el('i', { class: 'info', 'data-label': 'Sent', 'data-values': '10, 20, 40' }),
        el('i', { class: 'danger', 'data-values': '5, foo' })
    ]);
    const sGaps = el('div', { class: 'spark' }, [
        el('i', { style: '--color: var(--color-category-3)', 'data-label': 'Sent', 'data-values': ', 40, , 60, 20,' }),
        el('i', { 'data-values': '80' }),
        el('div', { class: 'placeholder' })
    ]);
    const sOwn = el('div', { class: 'spark' }, [el('div'), el('i', { style: 'height: 40%' })]);

    // Meters
    const m1 = el('div', { role: 'meter', 'aria-valuenow': '40', 'aria-valuemin': '0', 'aria-valuemax': '80' });
    const m2 = el('div', { role: 'meter', 'aria-valuenow': '', 'aria-valuemin': '10', 'aria-valuemax': '10' });
    // tone stops: the highest stop reached wins, equal stops go to the graver tone, data-plain returns to the meter's own
    const mStop = el('div', { role: 'meter', 'aria-valuenow': '80', 'data-info': '50', 'data-warning': '75', 'data-danger': '90' });
    const mTie = el('div', { role: 'meter', 'aria-valuenow': '50', 'data-warning': '50', 'data-danger': '50' });
    const mPlain = el('div', { role: 'meter', 'aria-valuenow': '30', 'data-danger': '0', 'data-warning': '10', 'data-plain': '25' });
    const mBelow = el('div', { role: 'meter', 'aria-valuenow': '10', 'data-warning': 'x', 'data-danger': '90' });
    // zones as in <meter>: adjacent to the optimum's zone is a warning, two away is danger, a boundary belongs to the optimum's side
    const mNear = el('div', { role: 'meter', 'aria-valuenow': '70', 'data-low': '30', 'data-high': '70', 'data-optimum': '10' });
    const mFar = el('div', { role: 'meter', 'aria-valuenow': '71', 'data-low': '30', 'data-high': '70', 'data-optimum': '10' });
    const mEdge = el('div', { role: 'meter', 'aria-valuenow': '30', 'data-low': '30', 'data-high': '70', 'data-optimum': '10' });
    const mHigh = el('div', { role: 'meter', 'aria-valuenow': '29', 'data-low': '30', 'data-high': '70', 'data-optimum': '90' });
    const mMid = el('div', { role: 'meter', 'aria-valuenow': '85', 'data-high': '80' });
    // a reached stop outranks zones
    const mBoth = el('div', { role: 'meter', 'aria-valuenow': '80', 'data-low': '30', 'data-high': '70', 'data-optimum': '10', 'data-info': '50' });
    const share1 = el('i', { 'data-value': '23' });
    const share2 = el('i', { 'data-value': 'x' });
    const share = el('div', { class: 'share' }, [share1, share2]);

    // Ranges
    const r1 = el('input', { type: 'range', min: '0', max: '10', value: '5' });
    const r2 = el('input', { type: 'range', value: '50' });
    const r3 = el('input', { type: 'range', min: '5', max: '5', value: '5' });

    // Dialog + commandfor polyfill + close focus return
    const opener = el('button', { commandfor: 'dlg1', command: 'show-modal' });
    const closer = el('button', { commandfor: 'dlg1', command: 'close' });
    const noopBtn = el('button', { commandfor: 'dlg1', command: 'other' });
    const badCmd = el('button', { commandfor: 'p1', command: 'show-modal' });
    const dlg = el('dialog', { id: 'dlg1' }, [closer]);

    document.body.append(
        tablist, panel1, panel2, emptyTablist, fallbackTablist,
        sLabeled, sRole, sUnlabeled, sHidden, sLines, sGaps, sOwn,
        m1, m2, mStop, mTie, mPlain, mBelow, mNear, mFar, mEdge, mHigh, mMid, mBoth, share, r1, r2, r3,
        opener, noopBtn, badCmd, dlg
    );

    globalThis.mtt.refresh();
    await document.fonts.ready;

    assert.equal(tablist.style.getPropertyValue('--mtt-tab-left'), '10px');
    assert.equal(sLabeled.getAttribute('role'), 'img');
    assert.equal(sLabeled.children.length, 4);
    // each bar keeps its value as written and its label, if any, for the value tip
    assert.deepEqual(sLabeled.children.map(bar => bar.dataset.value), ['10', '20', '-5', 'foo']);
    assert.deepEqual(sLabeled.children.map(bar => bar.dataset.label), ['Jan', undefined, 'Mar', undefined]);
    // new values keep the bars that stay, so a tip over one follows it
    const [first] = sLabeled.children;
    sLabeled.dataset.values = '5, 10';
    sLabeled.dataset.labels = 'A';
    globalThis.mtt.refresh(sLabeled);
    assert.equal(sLabeled.children[0], first);
    assert.deepEqual(sLabeled.children.map(bar => [bar.dataset.value, bar.dataset.label, bar.style.height]), [['5', 'A', '50%'], ['10', undefined, '100%']]);
    assert.equal(sRole.children[0].style.height, '0%');
    assert.equal(sUnlabeled.getAttribute('aria-hidden'), 'true');
    // series are lines on one scale, drawn in a div beside them: a stroke each, then a column per value
    const [sent, bounced, plot] = sLines.children;
    assert.equal(sLines.getAttribute('role'), 'img');
    assert.equal(sLines.children.length, 3);
    assert.deepEqual(plot.children.map(child => child.tagName), ['SVG', 'SVG', 'DIV', 'DIV', 'DIV']);
    assert.deepEqual(plot.children.slice(0, 2).map(stroke => [stroke.getAttribute('class'), stroke.getAttribute('viewBox'), stroke.getAttribute('preserveAspectRatio'), stroke.children[0].getAttribute('d')]),
        [['info', '0 0 3 100', 'none', 'M0.5,75L1.5,50L2.5,0'], ['danger', '0 0 3 100', 'none', 'M0.5,87.5L1.5,100']]);
    // a column holds a point per series that reaches it, and says them all with its label for the value tip
    const columns = plot.children.slice(2);
    assert.deepEqual(columns.map(column => column.children.map(point => [point.className, point.style.getPropertyValue('bottom')])),
        [[['info', '25%'], ['danger', '12.5%']], [['info', '50%'], ['danger', '0%']], [['info', '100%']]]);
    assert.deepEqual(columns.map(column => [column.dataset.label, column.dataset.value]), [['Jan', 'Sent 10 · 5'], ['Feb', 'Sent 20 · foo'], [undefined, 'Sent 40']]);
    // a point is marked where its series ends
    const ends = plot => plot.children.filter(child => child.tagName === 'DIV').map(column => column.children.map(point => point.hasAttribute('data-mtt-end')));
    assert.deepEqual(ends(plot), [[false, false], [false, true], [true]]);
    // new values keep the columns and the points that stay; a series added gets its stroke
    const [point] = columns[0].children;
    sent.dataset.values = '10, 20';
    bounced.dataset.values = '80';
    sLines.dataset.labels = 'A';
    sLines.append(el('i', { 'data-label': 'Held', 'data-values': '40, 60' }));
    globalThis.mtt.refresh(sLines);
    assert.equal(sLines.children[2], plot);
    assert.deepEqual(plot.children.map(child => child.tagName), ['SVG', 'SVG', 'DIV', 'DIV', 'SVG']);
    assert.deepEqual(plot.children.slice(2, 4), columns.slice(0, 2));
    assert.equal(columns[0].children[0], point);
    assert.deepEqual(plot.children.slice(2, 4).map(column => [column.dataset.label, column.dataset.value, ...column.children.map(point => point.style.getPropertyValue('bottom'))]),
        [['A', 'Sent 10 · 80 · Held 40', '12.5%', '100%', '50%'], [undefined, 'Sent 20 · Held 60', '25%', '75%']]);
    assert.deepEqual(plot.children.filter(child => child.tagName === 'SVG').map(stroke => stroke.children[0].getAttribute('d')), ['M0.5,87.5L1.5,75', 'M0.5,0h0', 'M0.5,50L1.5,25']);
    assert.deepEqual(ends(plot), [[false, true, false], [true, true]]);
    // left without values, the series have nothing drawn
    for (const line of [sent, bounced, sLines.children[3]])
        line.dataset.values = ' ';
    globalThis.mtt.refresh(sLines);
    assert.deepEqual(sLines.children.map(child => child.tagName), ['I', 'I', 'I']);
    // an empty entry is a gap: the stroke starts anew after it, a value between gaps is a dot, and neither a point nor the tip has it;
    // the marks take the series' own --color, and a div that is not the script's is left alone
    const [gapped, single, placeholder, gaps] = sGaps.children;
    assert.equal(sGaps.children.length, 4);
    assert.equal(placeholder.children.length, 0);
    assert.equal(gaps.dataset.mttPlot, '');
    assert.deepEqual(gaps.children.slice(0, 2).map(stroke => [stroke.style.getPropertyValue('--color'), stroke.children[0].getAttribute('d')]),
        [['var(--color-category-3)', 'M1.5,50h0M3.5,25L4.5,75'], ['', 'M0.5,0h0']]);
    assert.deepEqual(gaps.children.slice(2).map(column => [column.dataset.value, ...column.children.map(point => [point.style.getPropertyValue('--color'), point.style.getPropertyValue('bottom')])]),
        [['80', ['', '100%']], ['Sent 40', ['var(--color-category-3)', '50%']], [''], ['Sent 60', ['var(--color-category-3)', '75%']], ['Sent 20', ['var(--color-category-3)', '25%']], ['']]);
    assert.deepEqual(ends(gaps), [[true], [false], [], [false], [true], []]);
    // given values of its own, a spark draws bars in place of its series, and lines again without them
    const bars = () => sGaps.children.slice(3).map(child => [child.tagName, child.dataset.value, child.style.height]);
    sGaps.dataset.values = '1, 2';
    globalThis.mtt.refresh(sGaps);
    assert.deepEqual(sGaps.children.slice(0, 3), [gapped, single, placeholder]);
    assert.deepEqual(bars(), [['I', '1', '50%'], ['I', '2', '100%']]);
    delete sGaps.dataset.values;
    globalThis.mtt.refresh(sGaps);
    assert.deepEqual(sGaps.children.slice(0, 3), [gapped, single, placeholder]);
    assert.deepEqual(sGaps.children.slice(3).map(child => child.dataset.mttPlot), ['']);
    // empty values of its own take the bars and the lines, not the series
    sGaps.dataset.values = '';
    globalThis.mtt.refresh(sGaps);
    assert.deepEqual(sGaps.children, [gapped, single, placeholder]);
    // data-max ends the scale of bars and of lines elsewhere than at their highest value, which it cuts if it is lower
    const drawnSpark = (attrs, ...lines) => {
        const spark = el('div', { class: 'spark', ...attrs }, lines.map(values => el('i', { 'data-values': values })));
        document.body.append(spark);
        globalThis.mtt.refresh(spark);
        return lines.length
            ? spark.children.at(-1).children.filter(child => child.tagName === 'DIV').map(column => column.children[0]?.style.getPropertyValue('bottom'))
            : spark.children.map(bar => bar.style.height);
    };
    assert.deepEqual(drawnSpark({ 'data-values': '1,4,0', 'data-max': '8' }), ['12.5%', '50%', '0%']);
    assert.deepEqual(drawnSpark({ 'data-values': '1,4', 'data-max': '2' }), ['50%', '100%']);
    assert.deepEqual(drawnSpark({ 'data-values': '1,4', 'data-max': 'x' }), ['25%', '100%']);
    assert.deepEqual(drawnSpark({ 'data-max': '8' }, '1,4', '2'), ['12.5%', '50%']);
    // data-scale="fit" has it run around the values, an empty entry not among them, with a tenth of their range to spare
    assert.deepEqual(drawnSpark({ 'data-scale': 'fit' }, '20,,30'), ['8.33%', undefined, '91.67%']);
    assert.deepEqual(drawnSpark({ 'data-scale': 'fit', 'data-values': '20,,30' }).map(height => Math.round(parseFloat(height))), [8, 0, 92]);
    // no lower than zero, up to data-max if there is one, and around values all the same
    assert.deepEqual(drawnSpark({ 'data-scale': 'fit' }, '0,10'), ['0%', '90.91%']);
    assert.deepEqual(drawnSpark({ 'data-scale': 'fit', 'data-max': '40' }, '20,30'), ['9.09%', '54.55%']);
    assert.deepEqual(drawnSpark({ 'data-scale': 'fit' }, '5,5'), ['50%', '50%']);
    assert.deepEqual(drawnSpark({ 'data-scale': 'fit' }, '0,0'), ['0%', '0%']);
    // a zero is told from an empty entry
    const zeros = el('div', { class: 'spark', 'data-zero': '', 'data-labels': 'Jan,Feb,Mar', 'data-values': '0,,1' });
    document.body.append(zeros);
    globalThis.mtt.refresh(zeros);
    assert.deepEqual(zeros.children.map(bar => [bar.dataset.value, bar.hasAttribute('data-mtt-zero')]), [['0', true], ['', false], ['1', false]]);
    // and it has no label, or a tip would show that alone; nor has a column no line has a value in
    assert.deepEqual(zeros.children.map(bar => bar.dataset.label), ['Jan', undefined, 'Mar']);
    const hollow = el('div', { class: 'spark', 'data-labels': 'Jan,Feb,Mar' }, [el('i', { 'data-values': '1,,2' })]);
    document.body.append(hollow);
    globalThis.mtt.refresh(hollow);
    assert.deepEqual(hollow.children[1].children.slice(1).map(column => column.dataset.label), ['Jan', undefined, 'Mar']);
    zeros.dataset.values = '2,0,1';
    globalThis.mtt.refresh(zeros);
    assert.deepEqual(zeros.children.map(bar => bar.hasAttribute('data-mtt-zero')), [false, true, false]);

    // with neither values nor series, a spark keeps what it holds
    assert.deepEqual(sOwn.children.map(child => [child.tagName, child.style.height]), [['DIV', ''], ['I', '40%']]);
    assert.equal(m1.style.getPropertyValue('--value'), '50%');
    assert.equal(share1.style.getPropertyValue('--value'), '23');
    assert.equal(share2.style.getPropertyValue('--value'), '0');
    assert.equal(m2.style.getPropertyValue('--value'), '0%');

    const tone = meter => [meter.style.getPropertyValue('--tone-color'), meter.style.getPropertyValue('--tone-background')];
    const toned = name => [`var(--color-${name}-highlight)`, `var(--color-${name})`];
    assert.deepEqual(tone(m1), ['', '']);
    assert.deepEqual(tone(mStop), toned('warning'));
    assert.deepEqual(tone(mTie), toned('danger'));
    assert.deepEqual(tone(mPlain), ['', '']);
    assert.deepEqual(tone(mBelow), ['', '']);
    assert.deepEqual(tone(mNear), toned('warning'));
    assert.deepEqual(tone(mFar), toned('danger'));
    assert.deepEqual(tone(mEdge), ['', '']);
    assert.deepEqual(tone(mHigh), toned('danger'));
    assert.deepEqual(tone(mMid), toned('warning'));
    assert.deepEqual(tone(mBoth), toned('info'));

    // a meter that drops back below its stops loses the tone on refresh
    mStop.setAttribute('aria-valuenow', '20');
    globalThis.mtt.refresh();
    assert.deepEqual(tone(mStop), ['', '']);
    assert.equal(r1.style.getPropertyValue('--value'), '50%');
    assert.equal(r2.style.getPropertyValue('--value'), '50%');
    assert.equal(r3.style.getPropertyValue('--value'), '0%');

    // ResizeObserver callback
    resizers.get(t1)([{ target: t1 }, { target: document.body }]);

    // Tab clicks + keyboard navigation
    tDis.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.equal(t1.getAttribute('aria-selected'), 'true');
    t2.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.equal(t2.getAttribute('aria-selected'), 'true');
    assert.equal(panel1.hidden, true);
    assert.equal(panel2.hidden, false);

    t2.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: 'ArrowRight' }));
    assert.equal(t3.getAttribute('aria-selected'), 'true');
    t3.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: 'ArrowLeft' }));
    assert.equal(t2.getAttribute('aria-selected'), 'true');
    t2.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: 'Home' }));
    assert.equal(t1.getAttribute('aria-selected'), 'true');
    t1.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: 'End' }));
    assert.equal(t3.getAttribute('aria-selected'), 'true');
    // right to left, the left arrow is the one that goes on
    tablist._direction = 'rtl';
    t3.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: 'ArrowRight' }));
    assert.equal(t2.getAttribute('aria-selected'), 'true');
    t2.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: 'ArrowLeft' }));
    assert.equal(t3.getAttribute('aria-selected'), 'true');
    delete tablist._direction;
    t3.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: 'a' }));
    tDis.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: 'ArrowRight' }));

    // Range input event
    r1.value = '8';
    r1.dispatchEvent(new FakeEvent('input', { bubbles: true }));
    assert.equal(r1.style.getPropertyValue('--value'), '80%');

    // Dialog commandfor polyfill + close focus restoration
    opener.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.equal(dlg.open, true);
    closer.focus();
    closer.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.equal(dlg.open, false);
    assert.equal(document.activeElement, opener);

    // Close when focus is outside dialog or non-dialog target does not steal focus
    noopBtn.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    badCmd.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    document.body.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    document.dispatchOn(new TextNode('x'), new FakeEvent('click'));
    document.dispatchOn(new TextNode('x'), new FakeEvent('keydown'));
    document.dispatchOn(new TextNode('x'), new FakeEvent('mousedown'));
    panel1.dispatchEvent(new FakeEvent('close'));
    t1.focus();
    dlg.dispatchEvent(new FakeEvent('close'));
    assert.equal(document.activeElement, t1);

    // Dynamically inserted data-open dialog (no id, no commandfor) restores focus to pre-open activeElement
    const trigger = el('button', { type: 'button' });
    const dynDlg = el('dialog', { 'data-open': '' });
    document.body.append(trigger, dynDlg);
    trigger.focus();
    globalThis.mtt.refresh(dynDlg);
    assert.equal(dynDlg.open, true);
    document.activeElement = document.body;
    dynDlg.close();
    assert.equal(document.activeElement, trigger);

    // Closing a dialog with no id and no recorded opener is a safe no-op
    dynDlg.showModal();
    document.activeElement = document.body;
    dynDlg.close();
    assert.equal(document.activeElement, document.body);

    // If pre-open trigger was removed before close, fall back to external commandfor opener
    const ephemeral = el('button', { type: 'button' });
    const fallbackTrigger = el('button', { commandfor: 'dlg-fb', command: 'show-modal' });
    const fbDlg = el('dialog', { id: 'dlg-fb', 'data-open': '' });
    document.body.append(ephemeral, fallbackTrigger, fbDlg);
    ephemeral.focus();
    globalThis.mtt.refresh(fbDlg);
    ephemeral.remove();
    document.activeElement = document.body;
    fbDlg.close();
    assert.equal(document.activeElement, fallbackTrigger);

    // Safari leaves the focus on body after a click: the control pressed last is the opener
    const pressedIcon = el('i');
    const pressed = el('button', { type: 'button' }, [pressedIcon]);
    const pressedDlg = el('dialog', { 'data-open': '' });
    document.body.append(pressed, pressedDlg);
    document.activeElement = document.body;
    pressedIcon.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    globalThis.mtt.refresh(pressedDlg);
    pressedDlg.close();
    assert.equal(document.activeElement, pressed);

    // A press on nothing forgets it
    document.body.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    pressedDlg.setAttribute('data-open', '');
    document.activeElement = document.body;
    globalThis.mtt.refresh(pressedDlg);
    pressedDlg.close();
    assert.equal(document.activeElement, document.body);

    // A control pressed inside the dialog is not its opener
    const ownBtn = el('button', { type: 'button' });
    pressedDlg.append(ownBtn);
    ownBtn.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    pressedDlg.setAttribute('data-open', '');
    document.activeElement = document.body;
    globalThis.mtt.refresh(pressedDlg);
    pressedDlg.close();
    assert.equal(document.activeElement, document.body);

    // Opening a data-open dialog when focus is already inside it does not record an internal opener
    const innerBtn = el('button', { type: 'button' });
    const innerDlg = el('dialog', { 'data-open': '' }, [innerBtn]);
    document.body.append(innerDlg);
    innerBtn.focus();
    globalThis.mtt.refresh(innerDlg);
    document.activeElement = document.body;
    innerDlg.close();
    assert.equal(document.activeElement, document.body);
});

test('Tabs: what is measured is read before anything is written, and a row is revealed once when fonts are ready', async () => {
    document.body.replaceChildren();
    // what the tabs, the lists and the panels are asked, in order
    const log = [];
    const tablist = name => {
        const tabs = [0, 1].map(at => {
            const tab = el('button', { role: 'tab', 'aria-controls': `${name}${at}`, 'aria-selected': String(!at) });
            Object.defineProperty(tab, 'offsetLeft', { get: () => (log.push(`read ${name}`), 10 + at * 60) });
            return tab;
        });
        const panels = [0, 1].map(at => {
            const panel = el('div', { id: `${name}${at}` });
            Object.defineProperty(panel, 'hidden', { get: () => false, set: () => log.push(`hide ${name}`) });
            return panel;
        });
        const list = el('div', { role: 'tablist' }, tabs);
        const { setProperty } = list.style;
        list.style.setProperty = (...args) => (log.push(`write ${name}`), setProperty.apply(list.style, args));
        document.body.append(list, ...panels);
        return { list, tabs };
    };
    const a = tablist('a'), b = tablist('b');
    globalThis.mtt.refresh();
    await document.fonts.ready;
    const readFirst = () => {
        const firstWrite = log.findIndex(entry => !entry.startsWith('read'));
        return log.length > 0 && log.slice(firstWrite).every(entry => !entry.startsWith('read'));
    };

    // a click reads where the tab is before the panels change
    log.length = 0;
    a.tabs[1].dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.deepEqual([readFirst(), a.list.style.getPropertyValue('--mtt-tab-left')], [true, '70px']);
    // lists resized together are all read before any is written
    log.length = 0;
    resizers.get(a.list)([{ target: a.list }, { target: b.tabs[0] }, { target: a.tabs[1] }]);
    assert.deepEqual([readFirst(), log.filter(entry => entry.startsWith('read'))], [true, ['read a', 'read b']]);
    assert.deepEqual([a.list, b.list].map(list => list.style.getPropertyValue('--mtt-tab-left')), ['70px', '10px']);

    // a row that overflows scrolls its chosen item into view, and one that does not is left as it is
    a.list.scrollWidth = 300;
    a.tabs[0]._rect = { left: -30, right: 30 };
    a.tabs[0].dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.equal(a.list.scrollLeft, -30);
    b.list.scrollWidth = b.list.clientWidth;
    b.tabs[1]._rect = { left: 150, right: 210 };
    b.tabs[1].dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.equal(b.list.scrollLeft, 0);

    // refreshed while fonts load, the rows wait for them once, then are revealed together
    const { fonts } = document;
    const waiting = [];
    document.fonts = { ready: { then: fn => waiting.push(fn) } };
    try {
        b.list.scrollWidth = 300;
        globalThis.mtt.refresh();
        globalThis.mtt.refresh();
        assert.equal(waiting.length, 1);
        waiting[0]();
        assert.equal(b.list.scrollLeft, 110);
        globalThis.mtt.refresh();
        assert.equal(waiting.length, 2);
    } finally {
        document.fonts = fonts;
    }
});

test('Comboboxes: typed choice, free text, multiselect, filtering, marking, keyboard, submit, mousedown', () => {
    document.body.replaceChildren();
    const form = el('form');

    // Typed single-choice combobox with group presentation, duplicate value, and data-empty
    const cb = el('input', { role: 'combobox', 'aria-controls': 'tz' });
    const cbVal = el('input', { type: 'hidden', name: 'tz', value: 'EU/B' });
    const cbLabel = el('label', {}, ['Zone', cb, cbVal]);
    const grp = el('li', { role: 'presentation' }, ['Europe']);
    const o1 = el('li', { role: 'option', id: 'o1', 'data-value': 'EU/B', 'data-label': 'Berlin', 'data-find': 'cet' }, [
        el('span', {}, ['Berlin'])
    ]);
    const o2 = el('li', { role: 'option', id: 'o2', 'data-value': 'EU/B', 'aria-current': 'true' }, ['Berlin 2']);
    const o3 = el('li', { role: 'option', id: 'o3', 'data-value': 'EU/P' }, ['Paris']);
    const o4 = el('li', { role: 'option', id: 'o4' }, ['Rome']);
    const tzList = el('ul', { role: 'listbox', id: 'tz', popover: '', 'data-empty': 'None' }, [grp, o1, o2, o3, o4]);

    // Free-text combobox (no hidden input) + search type (syncLead skips search)
    const free = el('input', { role: 'combobox', 'aria-controls': 'flist' });
    const freeSearch = el('input', { role: 'combobox', type: 'search', 'aria-controls': 'flist' });
    const fLabel = el('label', {}, [freeSearch]);
    const f1 = el('li', { role: 'option', id: 'f1' }, ['Alpha']);
    const f2 = el('li', { role: 'option' }, ['Beta']);
    const fList = el('ul', { role: 'listbox', id: 'flist', popover: 'manual' }, [f1, f2]);

    // Multi-select combobox
    const multi = el('input', { role: 'combobox', 'aria-controls': 'mlist' });
    const c1 = el('input', { type: 'checkbox', checked: true });
    const c2 = el('input', { type: 'checkbox' });
    const c3 = el('input', { type: 'checkbox', disabled: true });
    const m1 = el('li', { role: 'option', id: 'm1' }, [c1, 'One']);
    const m2 = el('li', { role: 'option', id: 'm2' }, [c2, 'Two']);
    const m3 = el('li', { role: 'option', id: 'm3' }, [c3, 'Three']);
    const m4 = el('li', { role: 'option', id: 'm4' }, ['NoBox']);
    const mList = el('ul', { role: 'listbox', id: 'mlist', 'aria-multiselectable': 'true', popover: 'manual' }, [m1, m2, m3, m4]);

    // Non-combobox input[role=combobox] (no popover on list) + plain input
    const fakeCb = el('input', { role: 'combobox', 'aria-controls': 'nopop' });
    const noPop = el('ul', { id: 'nopop' });
    const plain = el('input', { type: 'text' });

    form.append(cbLabel, tzList, free, fLabel, fList, multi, mList, fakeCb, noPop, plain);
    document.body.append(form);
    globalThis.mtt.refresh(form);

    // Marked duplicate preferred
    assert.equal(cb.value, 'Berlin 2');
    assert.equal(multi.value, 'One');

    // Suppress trusted change on choice combobox
    const trusted = new FakeEvent('change', { isTrusted: true });
    cb.dispatchEvent(trusted);
    assert.equal(trusted._stoppedImmediate, true);

    // beforeinput blocked on dropdown only
    const dd = el('input', { role: 'combobox', 'aria-controls': 'flist', inputMode: 'none' });
    document.body.append(dd);
    const bi = new FakeEvent('beforeinput');
    dd.dispatchEvent(bi);
    assert.equal(bi.defaultPrevented, true);
    const bi2 = new FakeEvent('beforeinput');
    cb.dispatchEvent(bi2);
    assert.equal(bi2.defaultPrevented, false);

    // Click combobox opens and selects text; dropdown click toggles closed
    cb.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.equal(cb.getAttribute('aria-expanded'), 'true');
    assert.equal(cb.selected, true);
    assert.equal(tzList.popover, 'manual');
    cb.dispatchEvent(new FakeEvent('click', { bubbles: true })); // non-dropdown stays open
    dd.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.equal(dd.getAttribute('aria-expanded'), 'true');
    dd.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.equal(dd.getAttribute('aria-expanded'), 'false');

    // Filter + mark (both wrapped span text and direct text node)
    cb.value = 'par';
    cb.dispatchEvent(new FakeEvent('input', { bubbles: true }));
    assert.equal(o3.hidden, false);
    assert.equal(o1.hidden, true);
    assert.equal(grp.hidden, false);
    assert.ok(o3.querySelector('mark'));

    cb.value = 'ber';
    cb.dispatchEvent(new FakeEvent('input', { bubbles: true }));
    assert.ok(o1.querySelector('mark'));

    // Settle via unique match, exact match, clear on empty, and revert on no match
    cb.value = 'par';
    cb.dispatchEvent(new FakeEvent('focusout', { bubbles: true }));
    assert.equal(cbVal.value, 'EU/P');
    assert.equal(cb.value, 'Paris');

    cb.value = 'zzz-nomatch';
    cb.dispatchEvent(new FakeEvent('focusout', { bubbles: true }));
    assert.equal(cb.value, 'Paris');

    cb.value = '';
    cb.dispatchEvent(new FakeEvent('focusout', { bubbles: true }));
    assert.equal(cbVal.value, '');
    assert.equal(cb.value, '');

    // Choosing option without data-value uses labelOf
    o4.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.equal(cbVal.value, 'Rome');

    // Free-text choice + search input
    f2.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.equal(free.value, 'Beta');
    free.dispatchEvent(new FakeEvent('focusout', { bubbles: true }));
    freeSearch.value = 'Alpha';
    globalThis.mtt.refresh(fLabel);

    // Multi-select toggling (normal, searched, disabled, no-box, focusout settle)
    m2.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.equal(c2.checked, true);
    assert.equal(multi.value, 'One, Two');
    multi.value = 'custom-search';
    m1.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.equal(multi.value, 'custom-search');
    m3.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    m4.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    multi.dispatchEvent(new FakeEvent('focusout', { bubbles: true }));
    assert.equal(multi.value, 'Two');

    // Multi-select with none checked
    c2.checked = false;
    multi.dispatchEvent(new FakeEvent('click', { bubbles: true }));

    // Keyboard nav on combobox and dropdown: ArrowDown/Up, PageDown/Up, Home/End, Escape, Enter, Space
    cb.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: 'ArrowDown' }));
    assert.equal(cb.getAttribute('aria-expanded'), 'true');
    cb.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: 'ArrowDown' }));
    cb.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: 'ArrowUp' }));
    cb.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: 'PageDown' }));
    cb.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: 'PageUp' }));
    cb.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: 'Escape' }));
    assert.equal(cb.getAttribute('aria-expanded'), 'false');

    // ArrowDown when active is null
    o1.offsetHeight = 0; // hit || 1 fallback
    cb.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: 'ArrowDown' }));
    cb.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: 'PageDown' }));
    cb.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: 'Enter' }));

    // Dropdown Home/End/Space/Enter
    dd.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: ' ' }));
    assert.equal(dd.getAttribute('aria-expanded'), 'true');
    dd.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: 'Home' }));
    dd.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: 'End' }));
    dd.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: 'Escape' }));
    dd.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: 'Enter' }));
    assert.equal(dd.getAttribute('aria-expanded'), 'true');
    // Space when open with no active closes dropdown
    fList.querySelectorAll('[role=option]').forEach(o => o.setAttribute('aria-selected', 'false'));
    dd.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: ' ' }));
    assert.equal(dd.getAttribute('aria-expanded'), 'false');

    // Mousedown inside listbox (prevents default) vs scrollbar drag (allows default) vs outside
    const md1 = new FakeEvent('mousedown', { bubbles: true, clientX: 10, clientY: 10 });
    o1.dispatchEvent(md1);
    assert.equal(md1.defaultPrevented, true);
    tzList._rect = { left: 0, top: 0, right: 220, bottom: 140 };
    tzList.clientWidth = 200;
    tzList.clientHeight = 120;
    const mdScrollX = new FakeEvent('mousedown', { bubbles: true, clientX: 210, clientY: 10 });
    tzList.dispatchEvent(mdScrollX);
    assert.equal(mdScrollX.defaultPrevented, false);
    const mdScrollY = new FakeEvent('mousedown', { bubbles: true, clientX: 10, clientY: 130 });
    tzList.dispatchEvent(mdScrollY);
    assert.equal(mdScrollY.defaultPrevented, false);
    const mdBody = new FakeEvent('mousedown', { bubbles: true, clientX: 10, clientY: 10 });
    tzList.dispatchEvent(mdBody);
    assert.equal(mdBody.defaultPrevented, true);
    // outside the client box (including a left-side RTL scrollbar or top border) lets mousedown through
    tzList.clientLeft = 20;
    tzList.clientTop = 5;
    const mdScrollRtl = new FakeEvent('mousedown', { bubbles: true, clientX: 10, clientY: 10 });
    tzList.dispatchEvent(mdScrollRtl);
    assert.equal(mdScrollRtl.defaultPrevented, false);
    const mdTopBorder = new FakeEvent('mousedown', { bubbles: true, clientX: 30, clientY: 2 });
    tzList.dispatchEvent(mdTopBorder);
    assert.equal(mdTopBorder.defaultPrevented, false);
    const mdBodyRtl = new FakeEvent('mousedown', { bubbles: true, clientX: 210, clientY: 10 });
    tzList.dispatchEvent(mdBodyRtl);
    assert.equal(mdBodyRtl.defaultPrevented, true);
    tzList.clientLeft = 0;
    tzList.clientTop = 0;
    plain.dispatchEvent(new FakeEvent('mousedown', { bubbles: true }));

    // Non-combobox events ignored
    plain.dispatchEvent(new FakeEvent('input', { bubbles: true }));
    plain.dispatchEvent(new FakeEvent('focusout', { bubbles: true }));
    plain.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: 'ArrowDown' }));
    document.body.dispatchEvent(new FakeEvent('reset', { bubbles: true }));

    // Submit with invalid combobox prevents default & calls reportValidity
    cb.valid = false;
    free.valid = false;
    const subEvt = new FakeEvent('submit', { bubbles: true });
    form.dispatchEvent(subEvt);
    assert.equal(subEvt.defaultPrevented, true);
    assert.equal(cb.reportedValidity, 1);

    // Submit with noValidate or submitter.formNoValidate skips validity check
    form.noValidate = true;
    const subNoVal = new FakeEvent('submit', { bubbles: true });
    form.dispatchEvent(subNoVal);
    assert.equal(subNoVal.defaultPrevented, false);
    form.noValidate = false;
    const subBtnNoVal = new FakeEvent('submit', { bubbles: true, submitter: Object.assign(document.createElement('button'), { formNoValidate: true }) });
    form.dispatchEvent(subBtnNoVal);
    assert.equal(subBtnNoVal.defaultPrevented, false);

    // Unmatched hidden value -> currentOf returns null; settle with gibberish resets to '' while closing open list
    cbVal.value = 'NONEXISTENT';
    cb.setAttribute('aria-expanded', 'true');
    cb.value = 'gibberish';
    cb.dispatchEvent(new FakeEvent('focusout', { bubbles: true }));
    assert.equal(cb.value, '');
    assert.equal(cb.getAttribute('aria-expanded'), 'false');

    // Filtering to 0 matches: with data-empty stays open; without data-empty closes
    cb.value = 'zzzz-no-match';
    cb.dispatchEvent(new FakeEvent('input', { bubbles: true }));
    assert.equal(cb.getAttribute('aria-expanded'), 'true');
    free.value = 'zzzz-no-match';
    free.dispatchEvent(new FakeEvent('input', { bubbles: true }));
    assert.equal(free.getAttribute('aria-expanded'), 'false');

    // ArrowDown and PageDown when open with NO active option
    cb.value = '';
    cb.dispatchEvent(new FakeEvent('input', { bubbles: true }));
    tzList.querySelectorAll('[role=option]').forEach(o => o.setAttribute('aria-selected', 'false'));
    cb.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: 'ArrowDown' }));
    tzList.querySelectorAll('[role=option]').forEach(o => o.setAttribute('aria-selected', 'false'));
    cb.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: 'PageDown' }));

    // Typed combobox with empty-label current option does NOT wipe on empty focusout
    const emptyOpt = el('li', { role: 'option', id: 'e1', 'data-value': '7' });
    const emptyList = el('ul', { role: 'listbox', id: 'elist', popover: 'manual' }, [emptyOpt]);
    const eCb = el('input', { role: 'combobox', 'aria-controls': 'elist' });
    const eHid = el('input', { type: 'hidden', value: '7' });
    document.body.append(eCb, eHid, emptyList);
    eCb.dispatchEvent(new FakeEvent('focusout', { bubbles: true }));
    assert.equal(eHid.value, '7');

    // Empty-value duplicate options prefer aria-current=true in nothingOf
    const n1 = el('li', { role: 'option', id: 'n1', 'data-value': '' }, ['A']);
    const n2 = el('li', { role: 'option', id: 'n2', 'data-value': '', 'aria-current': 'true' }, ['B']);
    const nList = el('ul', { role: 'listbox', id: 'nlist', popover: 'manual' }, [n1, n2]);
    const nCb = el('input', { role: 'combobox', 'aria-controls': 'nlist' });
    const nHid = el('input', { type: 'hidden', value: '' });
    document.body.append(nCb, nHid, nList);
    globalThis.mtt.refresh(nCb);
    assert.equal(nCb.value, 'B');
});

test('Combobox search: the best match is the active one, a whole word before the start of one before the inside of one', () => {
    const option = (name, code, attrs = {}) => el('li', { role: 'option', id: `cur-${code}`, 'data-value': code, ...attrs }, [name, el('small', {}, [code])]);
    const aruba = option('Aruban Florin', 'AWG'), bulgaria = option('Bulgarian Lev', 'BGN');
    const rublik = option('Rublik', 'RBK'), rouble = option('Russian Rouble', 'RUB'), dead = option('Rub', 'RUR', { 'aria-disabled': 'true' });
    const iran = option('Iranian Rial', 'IRR', { 'data-find': 'toman' }), york = option('New York Dollar', 'NYD');
    const list = el('ul', { role: 'listbox', id: 'currencies', popover: '' }, [aruba, bulgaria, dead, rublik, rouble, iran, york]);
    const field = el('input', { role: 'combobox', 'aria-controls': 'currencies' });
    const value = el('input', { type: 'hidden', value: '' });
    document.body.append(field, value, list);
    globalThis.mtt.refresh();

    const best = typed => {
        field.value = typed;
        field.dispatchEvent(new FakeEvent('input', { bubbles: true }));
        return list.querySelector('[aria-selected=true]')?.id;
    };
    assert.equal(best('rub'), 'cur-RUB');
    // the rows keep their order, and what matches only inside a word is still there
    assert.deepEqual(list.children.filter(row => !row.hidden), [aruba, dead, rublik, rouble]);
    // the marks of one search don't split the words of the next
    assert.equal(best('ru'), 'cur-RBK');
    assert.equal(best('rub'), 'cur-RUB');
    assert.equal(best('uba'), 'cur-AWG');
    assert.equal(best('toman'), 'cur-IRR');
    assert.equal(best('york'), 'cur-NYD');
    assert.equal(best('new y'), 'cur-NYD');
    assert.equal(best(''), undefined);

    best('RUB');
    field.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: 'Enter' }));
    assert.deepEqual([value.value, field.value], ['RUB', 'Russian RoubleRUB']);
    field.remove(); value.remove(); list.remove();
});

test('Clear button (data-clear) for pickers, dropdowns, comboboxes, and multiselect', () => {
    document.body.replaceChildren();

    // 1. Swatch popover picker WITHOUT a "None" radio (pure 2x8 palette)
    const pBtn = el('button', { type: 'button', class: 'picker', popovertarget: 'p16', 'data-clear': 'Clear color' }, ['None']);
    const pLabel = el('label', {}, ['Palette', pBtn]);
    const pr1 = el('input', { type: 'radio', name: 'p16', value: '1', style: '--color: var(--color-category-1)' });
    const pr3 = el('input', { type: 'radio', name: 'p16', value: '3', checked: true, style: '--color: var(--color-category-3); --name: var(--color-category-3-name)' });
    const pSwatches = el('div', { class: 'swatches', id: 'p16', popover: '' }, [pr1, pr3]);

    // 2. Swatch popover picker WITH a value="" reset radio
    const pBtn2 = el('button', { type: 'button', class: 'picker', popovertarget: 'pReset', 'data-clear': '' }, ['None']);
    const pLabel2 = el('label', {}, ['Palette 2', pBtn2]);
    const prNone = el('input', { type: 'radio', name: 'pReset', value: '', 'aria-label': 'None' });
    const pr2 = el('input', { type: 'radio', name: 'pReset', value: '2', checked: true, style: '--color: var(--color-category-2)' });
    const pSwatches2 = el('div', { class: 'swatches', id: 'pReset', popover: '' }, [prNone, pr2]);

    // 3. single-choice dropdown with data-clear (no empty option)
    const ddl = el('input', { role: 'combobox', inputMode: 'none', 'aria-controls': 'cdl', 'data-clear': '' });
    const ddlHid = el('input', { type: 'hidden', name: 'cdl', value: '3' });
    const ddlLabel = el('label', {}, ['Marker', ddl, ddlHid]);
    const ddlList = el('ul', { role: 'listbox', id: 'cdl', popover: 'manual' }, [
        el('li', { role: 'option', id: 'cdl-3', 'data-value': '3' }, [
            el('span', { class: 'swatch', style: '--color: var(--color-category-3)' }),
            'Alerts'
        ])
    ]);

    // 4. Typed single-choice combobox with data-clear (clearable while typing too)
    const typed = el('input', { role: 'combobox', 'aria-controls': 'cty', 'data-clear': '' });
    const typedHid = el('input', { type: 'hidden', name: 'cty', value: '' });
    const typedLabel = el('label', {}, ['Typed', typed, typedHid]);
    const typedList = el('ul', { role: 'listbox', id: 'cty', popover: 'manual' }, [
        el('li', { role: 'option', id: 'cty-1', 'data-value': '1' }, ['Alpha'])
    ]);

    // 5. Free-text combobox with data-clear
    const free = el('input', { role: 'combobox', 'aria-controls': 'cfr', value: 'Custom', 'data-clear': '' });
    const freeLabel = el('label', {}, ['Free', free]);
    const freeList = el('ul', { role: 'listbox', id: 'cfr', popover: 'manual' }, [
        el('li', { role: 'option', id: 'cfr-1' }, ['One'])
    ]);

    // 6. Multi-select combobox with data-clear (mix of enabled + disabled checkboxes)
    const multi = el('input', { role: 'combobox', inputMode: 'none', 'aria-controls': 'cmu', 'data-clear': '' });
    const multiLabel = el('label', {}, ['Multi', multi]);
    const mc1 = el('input', { type: 'checkbox', checked: true });
    const mc2 = el('input', { type: 'checkbox', checked: true, disabled: true });
    const multiList = el('ul', { role: 'listbox', id: 'cmu', 'aria-multiselectable': 'true', popover: 'manual' }, [
        el('li', { role: 'option', id: 'cmu-1' }, [mc1, 'Enabled']),
        el('li', { role: 'option', id: 'cmu-2' }, [mc2, 'Locked']),
        el('li', { role: 'option', id: 'cmu-3' }, ['NoBox'])
    ]);

    // 7. Search combobox with data-clear (skipped) & standalone picker (no label)
    const search = el('input', { role: 'combobox', type: 'search', 'aria-controls': 'cfr', value: 'q', 'data-clear': '' });
    const searchLabel = el('label', {}, ['Search', search]);
    const standalone = el('button', { type: 'button', class: 'picker', popovertarget: 'p16', 'data-clear': '' });

    // 8. Orphan clear button inside label with no matching control
    const orphanClear = el('button', { type: 'button', 'data-mtt-clear': '' });
    const orphanLabel = el('label', {}, [orphanClear]);

    document.body.append(
        pLabel, pSwatches, pLabel2, pSwatches2,
        ddlLabel, ddlList, typedLabel, typedList,
        freeLabel, freeList, multiLabel, multiList,
        searchLabel, standalone, orphanLabel
    );
    globalThis.mtt.refresh();

    // Picker 1: clear button exists with custom aria-label, visible while pr3 is checked
    const pClear = pLabel.querySelector('button[data-mtt-clear]');
    assert.equal(pClear.getAttribute('aria-label'), 'Clear color');
    assert.equal(pClear.hidden, false);

    // Mousedown on clear button prevents default focus loss
    const mdClear = new FakeEvent('mousedown', { bubbles: true });
    pClear.dispatchEvent(mdClear);
    assert.equal(mdClear.defaultPrevented, true);

    // Clicking clear button while popover open unchecks pr3, closes popover, focuses pBtn, hides clear button
    pSwatches.showPopover();
    let p16Changed = 0;
    document.addEventListener('change', e => { if (e.target === pr3) p16Changed++; });
    const pClick = new FakeEvent('click', { bubbles: true });
    pClear.dispatchEvent(pClick);
    assert.equal(pClick.defaultPrevented, true);
    assert.equal(pr3.checked, false);
    assert.equal(pSwatches._popoverOpen, false);
    assert.equal(pBtn.hasAttribute('data-mtt-empty'), true);
    assert.equal(pClear.hidden, true);
    assert.equal(document.activeElement, pBtn);
    assert.equal(p16Changed, 1);

    // Clicking clear button again when nothing checked is a safe no-op
    pClear.dispatchEvent(new FakeEvent('click', { bubbles: true }));

    // Disabled picker hides clear button and ignores clear
    pr1.checked = true;
    pBtn.disabled = true;
    globalThis.mtt.refresh(pLabel);
    assert.equal(pClear.hidden, true);
    pClear.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.equal(pr1.checked, true);
    pBtn.disabled = false;

    // Removing data-clear removes the clear button on refresh
    pBtn.removeAttribute('data-clear');
    globalThis.mtt.refresh(pLabel);
    assert.equal(pLabel.querySelector('button[data-mtt-clear]'), null);

    // Picker 2: clicking clear selects value="" reset radio
    const pClear2 = pLabel2.querySelector('button[data-mtt-clear]');
    assert.equal(pClear2.getAttribute('aria-label'), 'Clear');
    assert.equal(pClear2.hidden, false);
    pClear2.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.equal(prNone.checked, true);
    assert.equal(pClear2.hidden, true);

    // single-choice dropdown: clear button sits AFTER hidden input (preserving valueOf) and clears both hidden + visible + swatch
    const ddlClear = ddlLabel.querySelector('button[data-mtt-clear]');
    assert.equal(ddl.nextElementSibling, ddlHid);
    assert.equal(ddlClear.hidden, false);
    ddlClear.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.equal(ddlHid.value, '');
    assert.equal(ddl.value, '');
    assert.equal(ddlLabel.querySelector('[data-mtt-lead]'), null);
    assert.equal(ddlClear.hidden, true);

    // Typed single-choice combobox: hidden while empty, visible while typing, cleared by clicking
    const typedClear = typedLabel.querySelector('button[data-mtt-clear]');
    assert.equal(typedClear.hidden, true);
    typed.value = 'Alp';
    typed.dispatchEvent(new FakeEvent('input', { bubbles: true }));
    assert.equal(typedClear.hidden, false);
    typedClear.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.equal(typed.value, '');
    assert.equal(typedClear.hidden, true);

    // Free-text combobox: clears value and dispatches change; second clear does not dispatch change
    const freeClear = freeLabel.querySelector('button[data-mtt-clear]');
    assert.equal(freeClear.hidden, false);
    let freeChanges = 0;
    document.addEventListener('change', e => { if (e.target === free) freeChanges++; });
    freeClear.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.equal(free.value, '');
    assert.equal(freeClear.hidden, true);
    assert.equal(freeChanges, 1);
    freeClear.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.equal(freeChanges, 1);

    // Disabled combobox hides clear button and ignores clear
    free.value = 'Locked';
    free.disabled = true;
    globalThis.mtt.refresh(freeLabel);
    assert.equal(freeClear.hidden, true);
    freeClear.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.equal(free.value, 'Locked');

    // Multi-select: clears enabled checked boxes, preserves disabled checked box, hides clear when only disabled remain
    const multiClear = multiLabel.querySelector('button[data-mtt-clear]');
    assert.equal(multiClear.hidden, false);
    multiClear.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.equal(mc1.checked, false);
    assert.equal(mc2.checked, true);
    assert.equal(multi.value, 'Locked');
    assert.equal(multiClear.hidden, true);

    // Search combobox gets no injected clear button; orphan clear button click is a no-op
    assert.equal(searchLabel.querySelector('button[data-mtt-clear]'), null);
    orphanClear.dispatchEvent(new FakeEvent('click', { bubbles: true }));
});

test('Native popover mobile drawer: nav link auto-close and desktop breakpoint dismiss', () => {
    document.body.replaceChildren();

    const navLink = el('a', { href: '#one' }, ['One']);
    const aside = el('aside', { id: 'nav', popover: '' }, [
        el('nav', {}, [el('ul', {}, [el('li', {}, [navLink])])])
    ]);
    const app = el('div', { class: 'app' }, [aside, el('main')]);
    document.body.append(app);

    // Clicking a nav link while the drawer popover is open hides it
    aside.showPopover();
    assert.equal(aside._popoverOpen, true);
    navLink.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.equal(aside._popoverOpen, false);

    // Clicking a nav link while closed is a no-op
    navLink.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.equal(aside._popoverOpen, false);

    // Crossing the desktop breakpoint closes any open drawer popover; non-matching change leaves it open
    const listeners = mediaListeners.get('(width >= 600px)') ?? [];
    assert.equal(listeners.length, 1);

    aside.showPopover();
    listeners[0].fn({ matches: false });
    assert.equal(aside._popoverOpen, true);

    listeners[0].fn({ matches: true });
    assert.equal(aside._popoverOpen, false);
});

test('Menu popovers: links and actions close the dropdown; toggles, submenu triggers, and disabled items keep it open', () => {
    document.body.replaceChildren();

    const action = el('button', { type: 'button' }, ['Send']);
    const link = el('a', { href: '#inbox' }, ['Inbox']);
    const pressed = el('button', { type: 'button', 'aria-pressed': 'false' }, ['Bold']);
    const disabled = el('button', { type: 'button' }, ['Hold']);
    disabled.disabled = true;
    const subTrigger = el('button', { type: 'button' }, ['Move to']);
    const deepTrigger = el('button', { type: 'button' }, ['Archive']);
    const subAction = el('button', { type: 'button' }, ['Spam']);
    const deepAction = el('a', { href: '#2026' }, ['2026']);
    const menu = el('menu', { id: 'top', popover: '' }, [
        el('li', {}, [action]),
        el('li', {}, [link]),
        el('li', {}, [pressed]),
        el('li', {}, [disabled]),
        el('li', {}, [subTrigger, el('menu', {}, [
            el('li', {}, [subAction]),
            el('li', {}, [deepTrigger, el('menu', {}, [el('li', {}, [deepAction])])])
        ])])
    ]);
    document.body.append(menu);
    const click = node => node.dispatchEvent(new FakeEvent('click', { bubbles: true }));

    menu.showPopover();
    for (const keep of [pressed, disabled, subTrigger, deepTrigger]) {
        click(keep);
        assert.equal(menu._popoverOpen, true);
    }

    for (const close of [action, link, subAction, deepAction]) {
        menu.showPopover();
        click(close);
        assert.equal(menu._popoverOpen, false);
    }

    // a closed menu is left alone
    click(action);
    assert.equal(menu._popoverOpen, false);
});

test('Drawer nav dropdown: a link inside it closes the drawer', () => {
    document.body.replaceChildren();

    const link = el('a', { href: '#one' }, ['One']);
    const drop = el('menu', { id: 'drop', popover: '' }, [el('li', {}, [link])]);
    const aside = el('aside', { id: 'nav', popover: '' }, [
        el('nav', {}, [el('menu', {}, [el('li', {}, [el('button', { type: 'button', popovertarget: 'drop' }, ['More']), drop])])])
    ]);
    document.body.append(el('div', { class: 'app' }, [aside, el('main')]));

    aside.showPopover();
    drop.showPopover();
    click(link);
    assert.equal(aside._popoverOpen, false);

    function click (node) {
        node.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    }
});

test('Dropdown type-ahead and disabled options', () => {
    document.body.replaceChildren();

    const dd = el('input', { role: 'combobox', 'aria-controls': 'fruit', inputMode: 'none' });
    const value = el('input', { type: 'hidden', name: 'fruit', value: '' });
    const apple = el('li', { role: 'option', id: 'f-apple', 'data-value': 'apple' }, ['Apple']);
    const apricot = el('li', { role: 'option', id: 'f-apricot', 'data-value': 'apricot', 'aria-disabled': 'true' }, ['Apricot']);
    const avocado = el('li', { role: 'option', id: 'f-avocado', 'data-value': 'avocado' }, ['Avocado']);
    const banana = el('li', { role: 'option', id: 'f-banana', 'data-value': 'banana' }, ['Banana']);
    const blueberry = el('li', { role: 'option', id: 'f-blueberry', 'data-value': 'blueberry' }, ['Blueberry']);
    const list = el('ul', { role: 'listbox', id: 'fruit', popover: 'manual' }, [apple, apricot, avocado, banana, blueberry]);
    document.body.append(el('label', {}, ['Fruit', dd, value]), list);
    globalThis.mtt.refresh();

    let now = 1000;
    const realNow = performance.now;
    performance.now = () => now;
    const key = (k, init = {}) => {
        const event = new FakeEvent('keydown', { bubbles: true, key: k });
        Object.assign(event, init);
        dd.dispatchEvent(event);
        return event;
    };
    const active = () => dd.getAttribute('aria-activedescendant');

    try {
        // typing on a closed dropdown opens it on the first match
        assert.equal(key('b').defaultPrevented, true);
        assert.equal(dd.getAttribute('aria-expanded'), 'true');
        assert.equal(active(), 'f-banana');

        // letters typed together match a prefix
        now += 100;
        key('l');
        assert.equal(active(), 'f-blueberry');

        // after a pause a repeated letter steps through its options, skipping the disabled one
        now += 1000;
        key('a');
        assert.equal(active(), 'f-apple');
        now += 100;
        key('a');
        assert.equal(active(), 'f-avocado');
        now += 100;
        key('a');
        assert.equal(active(), 'f-apple');

        // space joins a word in progress but opens and closes when nothing is being typed
        now += 100;
        assert.equal(key(' ').defaultPrevented, true);
        assert.equal(dd.getAttribute('aria-expanded'), 'true');

        // closing the list drops what was typed, so the next letter starts afresh
        now += 1000;
        key('b');
        assert.equal(active(), 'f-banana');
        key('Escape');
        now += 100;
        key('a');
        assert.equal(active(), 'f-apple');

        // keys composing a character are left to the input method
        now += 1000;
        assert.equal(key('b', { isComposing: true }).defaultPrevented, false);
        assert.equal(active(), 'f-apple');

        // no match keeps the cursor; modified keys are left alone
        now += 1000;
        key('z');
        assert.equal(active(), 'f-apple');
        assert.equal(key('b', { ctrlKey: true }).defaultPrevented, false);
        assert.equal(active(), 'f-apple');

        // arrows skip a disabled option
        key('ArrowDown');
        assert.equal(active(), 'f-avocado');
        key('ArrowUp');
        assert.equal(active(), 'f-apple');

        // a disabled option can't be clicked
        apricot.dispatchEvent(new FakeEvent('click', { bubbles: true }));
        assert.equal(value.value, '');

        key('Enter');
        assert.equal(value.value, 'apple');
        assert.equal(dd.value, 'Apple');
    } finally {
        performance.now = realNow;
    }

    // a typed choice combobox doesn't settle on a disabled option's exact label
    const typed = el('input', { role: 'combobox', 'aria-controls': 'tone' });
    const tone = el('input', { type: 'hidden', name: 'tone', value: '' });
    const toneList = el('ul', { role: 'listbox', id: 'tone', popover: 'manual' }, [
        el('li', { role: 'option', id: 't-loud', 'data-value': 'loud', 'aria-disabled': 'true' }, ['Loud']),
        el('li', { role: 'option', id: 't-quiet', 'data-value': 'quiet' }, ['Quiet'])
    ]);
    document.body.append(el('label', {}, ['Tone', typed, tone]), toneList);
    globalThis.mtt.refresh();

    typed.value = 'Loud';
    typed.dispatchEvent(new FakeEvent('input', { bubbles: true }));
    assert.equal(typed.getAttribute('aria-activedescendant'), null);
    typed.dispatchEvent(new FakeEvent('focusout', { bubbles: true }));
    assert.equal(tone.value, '');
    assert.equal(typed.value, '');

    // type-ahead belongs to dropdowns; a typed combobox keeps its letters
    typed.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key: 'q' }));
    assert.equal(typed.getAttribute('aria-expanded'), 'false');
});

test('refresh() syncs each dropdown field and picker once, scoped or not', () => {
    document.body.replaceChildren();
    const select = el('select', { 'data-dropdown': '' }, [el('option', { value: 'a' }, ['A']), el('option', { value: 'b' }, ['B'])]);
    const swatches = el('div', { class: 'swatches', popover: '', id: 'once' }, [el('input', { type: 'radio', value: 'x', 'data-label': 'X', checked: true })]);
    const button = el('button', { class: 'picker', popovertarget: 'once' });
    document.body.append(el('label', {}, [select]), button, swatches);
    globalThis.mtt.refresh();

    const field = select.parentElement.querySelector('input');
    const list = document.getElementById(field.getAttribute('aria-controls'));
    // a sync is counted by what it always does; what nothing changed leaves alone is counted apart
    const counts = { field: 0, button: 0, list: 0, value: 0 };
    const count = (node, method, key, only = () => true) => {
        const was = node[method].bind(node);
        node[method] = (...args) => (only(...args) && counts[key]++, was(...args));
    };
    field.setCustomValidity = () => counts.field++;
    count(button, 'toggleAttribute', 'button', name => name === 'data-mtt-empty');
    count(button, 'replaceChildren', 'value');
    count(list, 'replaceChildren', 'list');
    const value = button.firstChild;
    for (const root of [document, select, swatches]) {
        Object.keys(counts).forEach(key => counts[key] = 0);
        globalThis.mtt.refresh(root);
        assert.deepEqual(counts, { field: Number(root !== swatches), button: Number(root !== select), list: 0, value: 0 }, root.tagName);
    }
    assert.equal(button.firstChild, value);

    // what changed is built anew
    select.children[1].textContent = 'Bee';
    swatches.append(el('input', { type: 'radio', value: 'y', 'data-label': 'Y', class: 'y', checked: true }));
    swatches.children[0].checked = false;
    Object.keys(counts).forEach(key => counts[key] = 0);
    globalThis.mtt.refresh();
    assert.deepEqual(counts, { field: 1, button: 1, list: 1, value: 1 });
    assert.deepEqual([list.children[1].textContent, button.firstChild.className], ['Bee', 'y']);
    select.children[1].disabled = true;
    globalThis.mtt.refresh(select);
    assert.deepEqual([counts.list, list.children[1].getAttribute('aria-disabled')], [2, 'true']);
});

test('A combobox writes only what changes: its lead stays, a list not filtered is left alone, and its rows keep their state', () => {
    document.body.replaceChildren();
    const field = el('input', { role: 'combobox', 'aria-controls': 'churn' });
    const carrier = el('input', { type: 'hidden', value: 'b' });
    const label = el('label', {}, [field, carrier]);
    const rows = ['a', 'b', 'c'].map(value => el('li', { role: 'option', id: `churn-${value}`, 'data-value': value },
        [el('span', { class: 'swatch', style: '' }), value.toUpperCase()]));
    const list = el('ul', { role: 'listbox', id: 'churn', popover: '' }, rows);
    document.body.append(label, list);
    globalThis.mtt.refresh();
    const lead = label.querySelector(':scope > [data-mtt-lead]');
    assert.equal(lead?.className, 'swatch');

    // the same marker keeps its lead, at a refresh as at a focusout
    globalThis.mtt.refresh();
    field.dispatchEvent(new FakeEvent('focusout', { bubbles: true }));
    assert.equal(label.querySelector(':scope > [data-mtt-lead]'), lead);
    rows[1].firstChild.classList.add('i-dot');
    globalThis.mtt.refresh();
    const changed = label.querySelector(':scope > [data-mtt-lead]');
    assert.notEqual(changed, lead);
    assert.deepEqual([changed.className, label.querySelectorAll(':scope > [data-mtt-lead]').length], ['swatch i-dot', 1]);

    // a row's attribute is written only as it changes, and a list not filtered isn't walked again on closing
    const writes = [];
    let walked = 0;
    for (const row of rows) {
        const set = row.setAttribute.bind(row);
        row.setAttribute = (name, value) => (writes.push(`${row.id} ${name}=${value}`), set(name, value));
        const normalize = row.normalize.bind(row);
        row.normalize = () => (walked++, normalize());
    }
    field.dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.deepEqual([field.getAttribute('aria-expanded'), field.getAttribute('aria-activedescendant')], ['true', 'churn-b']);
    assert.deepEqual(writes, ['churn-b aria-selected=true']);
    writes.length = 0;
    rows[2].dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.deepEqual([carrier.value, field.value, field.getAttribute('aria-expanded'), field.hasAttribute('aria-activedescendant')], ['c', 'C', 'false', false]);
    assert.deepEqual([writes.sort(), walked], [['churn-b aria-selected=false', 'churn-c aria-current=true'], 0]);
    assert.equal(label.querySelector(':scope > [data-mtt-lead]').className, 'swatch');

    // filtered, it is shown whole again as it closes
    field.value = 'a';
    field.dispatchEvent(new FakeEvent('input', { bubbles: true }));
    assert.deepEqual(rows.map(row => row.hidden), [false, true, true]);
    assert.ok(rows[0].querySelector('mark'));
    walked = 0;
    rows[0].dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.deepEqual([rows.map(row => row.hidden), rows[0].querySelector('mark'), field.value, walked], [[false, false, false], null, 'A', 3]);
});

test('select[data-dropdown] upgrades to a dropdown with the select as value carrier', () => {
    document.body.replaceChildren();

    const placeholder = el('option', { value: '' }, ['Choose…']);
    const red = el('option', { value: 'r' }, ['Red']);
    const green = el('option', { value: 'g', disabled: true }, ['Green']);
    const blue = el('option', { value: 'b', label: 'Blue' }, ['B']);
    const group = el('optgroup', { label: 'Cool' }, [green, blue]);
    const select = el('select', { id: 'color', name: 'color', class: 'small', 'data-dropdown': '', 'data-clear': 'Clear color', required: '' }, [placeholder, red, group]);
    const label = el('label', { for: 'color' }, ['Color']);
    const form = el('form', {}, [label, el('label', {}, [select])]);
    document.body.append(form);

    const seen = [];
    const realDispatch = document.dispatchOn.bind(document);
    document.dispatchOn = (target, event) => {
        if (target === select)
            seen.push(event.type);
        return realDispatch(target, event);
    };

    // a multiple or listbox-sized select stays native
    const many = el('select', { 'data-dropdown': '' });
    many.multiple = true;
    document.body.append(many);

    globalThis.mtt.refresh();
    const field = select.parentElement.querySelector(':scope > input[role=combobox]');
    const list = document.getElementById(field.getAttribute('aria-controls'));
    assert.ok(field);
    assert.equal(document.body.querySelectorAll('input[role=combobox]').length, 1);

    // the field sits right before the select, the list after its label, and the label points at the field
    assert.equal(field.nextElementSibling, select);
    assert.equal(select.hidden, true);
    assert.equal(list.parentElement, form);
    assert.equal(label.htmlFor, field.id);
    assert.equal(field.inputMode, 'none');
    assert.equal(field.className, 'small');
    assert.equal(field.getAttribute('data-clear'), 'Clear color');

    // options and groups become rows; a disabled option stays unpickable
    const rows = list.children;
    assert.deepEqual(rows.map(row => row.getAttribute('role')), ['option', 'option', 'presentation', 'option', 'option']);
    assert.deepEqual(rows.map(row => row.textContent), ['Choose…', 'Red', 'Cool', 'Green', 'Blue']);
    assert.equal(rows[3].getAttribute('aria-disabled'), 'true');
    assert.equal(field.value, 'Choose…');

    // required and empty: the field carries the message
    assert.equal(field.validationMessage, 'Select an item');

    // choosing sets the select's value, fires input and change on it, and clears the message
    rows[4].dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.equal(select.value, 'b');
    assert.equal(field.value, 'Blue');
    assert.deepEqual(seen, ['input', 'change']);
    assert.equal(field.validationMessage, '');

    // a script setting the value is reflected on refresh
    select.value = 'r';
    globalThis.mtt.refresh();
    assert.equal(field.value, 'Red');
    assert.equal(list.querySelector('[aria-current=true]').textContent, 'Red');

    // a disabled option can't be picked, and picking doesn't rebuild the rows
    const built = list.children;
    built[3].dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.equal(select.value, 'r');
    built[4].dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.equal(select.value, 'b');
    assert.deepEqual(list.children, built);

    // refresh picks up new options and skips hidden ones
    select.append(el('option', { value: 'y' }, ['Yellow']), el('option', { value: 'x', hidden: true }, ['Hidden']));
    globalThis.mtt.refresh(select);
    assert.equal(list.children.at(-1).textContent, 'Yellow');

    // disabling the select disables the field
    select.disabled = true;
    globalThis.mtt.refresh(select);
    assert.equal(field.disabled, true);
    select.disabled = false;
    globalThis.mtt.refresh(select);
    assert.equal(field.disabled, false);

    // refreshing again doesn't upgrade twice; clear resets to the placeholder
    globalThis.mtt.refresh();
    assert.equal(document.body.querySelectorAll('input[role=combobox]').length, 1);
    field.parentElement.querySelector(':scope > button[data-mtt-clear]').dispatchEvent(new FakeEvent('click', { bubbles: true }));
    assert.equal(select.value, '');
    assert.equal(field.value, 'Choose…');
    assert.equal(field.validationMessage, 'Select an item');

    document.dispatchOn = realDispatch;
});

test('a field made for a native control takes its class and what names, describes and marks it, anew at each refresh', () => {
    document.body.replaceChildren();
    const select = el('select', { 'data-dropdown': '', 'aria-invalid': 'true', 'aria-describedby': 'error', 'aria-errormessage': 'error' }, [el('option', { value: 'a' }, ['A'])]);
    const date = el('input', { type: 'date', 'data-dropdown': '', class: 'small', 'aria-label': 'Due', 'data-clear': '' });
    const time = el('input', { type: 'time', 'data-dropdown': '', placeholder: 'When' });
    document.body.append(el('form', { lang: 'en' }, [select, date, time].map(control => el('label', {}, [control]))));
    globalThis.mtt.refresh();

    const fieldOf = control => control.parentElement.querySelector(':scope > input[role=combobox]');
    const names = ['aria-label', 'aria-describedby', 'aria-invalid', 'aria-errormessage', 'data-clear'];
    const taken = control => [fieldOf(control).className, ...names.map(name => fieldOf(control).getAttribute(name))];
    const cleared = control => Boolean(control.parentElement.querySelector(':scope > button[data-mtt-clear]'));

    // what the server wrote is there from the start
    assert.deepEqual(taken(select), ['', null, 'error', 'true', 'error', null]);
    assert.deepEqual(taken(date), ['small', 'Due', null, null, null, '']);
    assert.deepEqual([fieldOf(time).getAttribute('placeholder'), cleared(date), cleared(select)], ['When', true, false]);

    // what is set on a control reaches its field, and what is taken from it leaves the field
    select.removeAttribute('aria-invalid');
    select.removeAttribute('aria-errormessage');
    select.setAttribute('aria-describedby', 'hint');
    select.setAttribute('data-clear', '');
    date.className = 'small error';
    date.setAttribute('aria-invalid', 'true');
    date.setAttribute('aria-describedby', 'error');
    date.removeAttribute('aria-label');
    date.removeAttribute('data-clear');
    time.removeAttribute('placeholder');
    globalThis.mtt.refresh();
    assert.deepEqual(taken(select), ['', null, 'hint', null, null, '']);
    assert.deepEqual(taken(date), ['small error', null, 'error', 'true', null, null]);
    // a placeholder taken away gives way to the one made from the locale
    assert.deepEqual([fieldOf(time).placeholder, cleared(date), cleared(select)], ['hour:minute AM/PM', false, true]);
    assert.equal(document.body.querySelectorAll('input[role=combobox]').length, 3);
});

test('Charts: the table in a .chart is drawn as bars, lines and areas', () => {
    document.body.replaceChildren();
    const table = (heads, rows) => el('table', {}, [
        // the corner is a td: a series is the column under its head, whatever the cells before it are
        el('thead', {}, [
            el('tr', {}, [el('th', {}, ['Mail'])]),
            el('tr', {}, [el('td', {}, ['Day']), ...heads.map(([name, tone]) => el('th', tone ? { class: tone } : {}, [name]))])
        ]),
        el('tbody', {}, rows.map(([label, ...cells]) => el('tr', {}, [el('th', {}, [label]), ...cells.map(cell => el('td', cell.value ? { 'data-value': cell.value } : {}, [cell.text ?? String(cell)]))])))
    ]);
    // in the lang of the page, unless drawn into another
    const draw = (heads, rows, lang = 'en', locale, attrs = {}) => {
        const chart = el('div', { class: 'chart', ...attrs }, [table(heads, rows)]);
        document.body.append(el('div', { lang, ...locale && { 'data-locale': locale } }, [chart]));
        globalThis.mtt.refresh(chart);
        const [ticks, plot, labels, legend] = chart.querySelector(':scope > [data-mtt-chart]')?.children ?? [];
        return { chart, ticks, plot, labels, legend, columns: plot?.children.filter(child => child.tagName === 'DIV') };
    };
    const texts = parent => parent.children.map(child => child.textContent);

    // bars stand on the bars before them; the scale ends on a round number above the tallest stack
    const stacked = draw([['Sent', 'info'], ['Bounced', 'danger']], [['Mon', 120, 30], ['Tue', { value: '1204', text: '1,204' }, ''], ['Wed', -5, 'x']]);
    assert.equal(stacked.chart.querySelector(':scope > [data-mtt-chart]').getAttribute('aria-hidden'), 'true');
    assert.deepEqual(texts(stacked.ticks), ['0', '500', '1K', '1.5K']);
    assert.equal(stacked.plot.style.getPropertyValue('background-size'), `100% ${100 / 3}%`);
    // an empty bar is left out: nothing of it could be pointed at
    assert.deepEqual(stacked.columns.map(column => column.children.map(bar => bar.style.height)), [['8%', '2%'], ['80.27%'], []]);
    const [sent, bounced] = stacked.columns[0].children;
    assert.deepEqual([sent.className, sent.dataset.label, sent.dataset.value], ['info', 'Mon · Sent', '120']);
    assert.deepEqual([bounced.className, bounced.dataset.label, bounced.dataset.value], ['danger', 'Mon · Bounced', '30']);
    assert.equal(stacked.columns[1].children[0].dataset.value, '1,204');
    assert.deepEqual(texts(stacked.labels), ['Mon', 'Tue', 'Wed']);
    assert.deepEqual(stacked.legend.children.map(item => [item.className, item.children[0].className, item.textContent]),
        [['row tight info', 'swatch small', 'Sent'], ['row tight danger', 'swatch small', 'Bounced']]);

    // a line is a stroke over the columns with a point in each; alone, it has no legend and its label is the row's
    const line = draw([['Queue', 'line warning']], [['Mon', 1], ['Tue', 3], ['Wed', 2]]);
    assert.deepEqual(texts(line.ticks), ['0', '1', '2', '3']);
    assert.equal(line.legend, undefined);
    const [stroke] = line.plot.children.filter(child => child.tagName === 'SVG');
    assert.deepEqual([stroke.className, stroke.getAttribute('viewBox'), stroke.getAttribute('preserveAspectRatio')], ['line warning', '0 0 3 100', 'none']);
    assert.equal(stroke.children[0].getAttribute('d'), 'M0.5,66.67L1.5,0L2.5,33.33');
    assert.deepEqual(line.columns.map(column => [column.children[0].style.getPropertyValue('bottom'), column.children[0].dataset.label]),
        [['33.33%', 'Mon'], ['100%', 'Tue'], ['66.67%', 'Wed']]);

    // areas stand on the areas before them, each filled down to the one below; a line beside them starts from zero
    const areas = draw([['Inbox', 'area'], ['Spam', 'area danger'], ['Limit', 'line']], [['Jan', 1, 1], ['Feb', 2, 2]]);
    assert.deepEqual(texts(areas.ticks), ['0', '1', '2', '3', '4']);
    const fills = areas.plot.children.filter(child => child.tagName === 'I');
    assert.deepEqual(fills.map(fill => [fill.className, fill.style.getPropertyValue('clip-path')]), [
        ['area', 'polygon(25% 75%,75% 50%,75% 100%,25% 100%)'],
        ['area danger', 'polygon(25% 50%,75% 0%,75% 50%,25% 75%)']
    ]);
    assert.equal(areas.plot.children.filter(child => child.tagName === 'SVG').length, 3);
    assert.deepEqual(areas.columns[1].children.map(point => point.style.getPropertyValue('bottom')), ['50%', '100%', '0%']);
    // fills lie under the columns and strokes over them
    assert.deepEqual(areas.plot.children.map(child => child.tagName), ['I', 'I', 'DIV', 'DIV', 'SVG', 'SVG', 'SVG']);

    // every row has a label, and those with no room are hidden: each shown is centered under an odd run, all of it there
    const long = draw([['Count', '']], Array.from({ length: 26 }, (_, index) => [`d${index + 1}`, index % 2 ? .5 : .25]));
    assert.equal(long.labels.children.length, 26);
    const shown = labels => labels.children.filter(label => label.style.getPropertyValue('visibility') !== 'hidden').map(label => label.textContent);
    // they are fitted by the observer once laid out, not laid out as they are drawn
    assert.equal(shown(long.labels).length, 26);
    const thinned = (room, width) => {
        long.labels.clientWidth = room;
        long.labels.children.forEach(label => { label.offsetWidth = width; });
        resizers.get(long.chart.querySelector(':scope > [data-mtt-chart]'))([{ target: long.chart.querySelector(':scope > [data-mtt-chart]') }]);
        return shown(long.labels);
    };
    assert.equal(thinned(520, 20).length, 26);
    assert.deepEqual(thinned(520, 21), ['d2', 'd5', 'd8', 'd11', 'd14', 'd17', 'd20', 'd23']);
    assert.deepEqual(thinned(260, 45), ['d3', 'd8', 'd13', 'd18', 'd23']);
    assert.deepEqual(thinned(0, 45).length, 26);
    // fractions keep fractional steps, and whole values whole ones
    assert.deepEqual(texts(long.ticks), ['0', '0.2', '0.4', '0.6']);
    assert.deepEqual(texts(draw([['Count', '']], [['Mon', 9]]).ticks), ['0', '5', '10']);
    // the ticks are in the chart's lang, and a lang Intl does not take leaves the page's other scripts running
    assert.deepEqual(texts(draw([['Count', '']], [['Mon', 1204]], 'fr').ticks), [0, 500, 1000, 1500].map(new Intl.NumberFormat('fr', { notation: 'compact' }).format));
    assert.equal(draw([['Count', '']], [['Mon', 2]], 'en_US').ticks.children.length, 3);
    // and written as the region of data-locale writes a number in that lang
    assert.deepEqual(['en-US', 'en-GB', 'de-DE'].map(locale => texts(draw([['Count', '']], [['Mon', 1204]], 'en', locale).ticks).at(-1)), ['1.5K', '1.5k', '1,5K']);

    // data-scale="fit" starts the axis on a round number under the lowest value, and its ticks have the digits that tell them apart
    const fitted = (heads, rows) => draw(heads, rows, 'en', undefined, { 'data-scale': 'fit' });
    const rate = fitted([['Rate', 'line']], [['Mon', 1.09], ['Tue', ''], ['Wed', 1.17], ['Thu', '—'], ['Fri', 1.1], ['Sat', 1.125]]);
    assert.deepEqual(texts(rate.ticks), ['1.075', '1.1', '1.125', '1.15', '1.175']);
    // a cell without a number is a gap in a line, not a zero the scale would run down to
    assert.equal(rate.plot.children.at(-1).children[0].getAttribute('d'), 'M0.5,85h0M2.5,5h0M4.5,75L5.5,50');
    assert.deepEqual(rate.columns.map(column => column.children.map(point => point.style.getPropertyValue('bottom'))), [['15%'], [], ['95%'], [], ['25%'], ['50%']]);
    assert.deepEqual(texts(fitted([['Count', 'line']], [['Mon', 1130], ['Tue', 1190]]).ticks), ['1.12K', '1.14K', '1.16K', '1.18K', '1.2K']);
    // bars stand on the axis where it starts, the lowest a little above it; of a stack the first is cut
    const cut = fitted([['Sent', ''], ['Bounced', 'danger']], [['Mon', 100, 10], ['Tue', 105, ''], ['Wed', '', '']]);
    assert.deepEqual(texts(cut.ticks), ['95', '100', '105', '110', '115']);
    assert.deepEqual(cut.columns.map(column => column.children.map(bar => bar.style.height)), [['25%', '50%'], ['50%'], []]);
    // an area is filled down to the axis
    const filled = fitted([['Used', 'area']], [['Mon', 100], ['Tue', 110]]);
    assert.deepEqual(texts(filled.ticks), ['95', '100', '105', '110', '115']);
    assert.equal(filled.plot.children[0].style.getPropertyValue('clip-path'), 'polygon(25% 75%,75% 25%,75% 100%,25% 100%)');
    // it never starts under zero, and has room around values all the same, or none
    assert.deepEqual(texts(fitted([['Count', 'line']], [['Mon', 0], ['Tue', 9]]).ticks), ['0', '5', '10']);
    assert.deepEqual(texts(fitted([['Count', 'line']], [['Mon', 5], ['Tue', 5]]).ticks), ['4', '5', '6']);
    assert.deepEqual(texts(fitted([['Count', 'line']], [['Mon', '']]).ticks), ['0', '1']);
    // the scale is not fitted down to a bar that stands on a cell without a number: it ends under the axis and is left
    // out, while one that reaches over the axis, or a taller stack, is drawn
    const torn = fitted([['Sent', ''], ['Held', ''], ['Bounced', 'danger']], [['Mon', 1000, 10, ''], ['Tue', 1010, '', 12], ['Wed', '', 11, '']]);
    assert.deepEqual(texts(torn.ticks), ['990', '1K', '1.01K', '1.02K', '1.03K']);
    assert.deepEqual(torn.columns.map(column => column.children.map(bar => [bar.dataset.value, bar.style.height])), [[['1000', '25%'], ['10', '25%']], [['1010', '50%'], ['12', '30%']], []]);
    // an area has a gap there, as the areas on it do: a fill for each run, a broken stroke and no point
    const holed = fitted([['Used', 'area'], ['Spam', 'area danger']], [['Mon', 100, 10], ['Tue', 110, 10], ['Wed', '', 10], ['Thu', 110, ''], ['Fri', 100, 10]]);
    assert.deepEqual(texts(holed.ticks), ['90', '100', '110', '120', '130']);
    assert.deepEqual(holed.columns.map(column => column.children.map(point => point.dataset.value)), [['100', '10'], ['110', '10'], [], ['110'], ['100', '10']]);
    const runs = holed.plot.children.filter(child => child.tagName === 'I').map(fill => [fill.className, fill.style.getPropertyValue('clip-path').match(/[\d.]+% [\d.]+%/g).map(point => parseFloat(point)).join()]);
    assert.deepEqual(runs, [['area', '10,30,30,10'], ['area', '70,90,90,70'], ['area danger', '10,30,30,10'], ['area danger', '90,90']]);
    assert.deepEqual(holed.plot.children.filter(child => child.tagName === 'SVG').map(stroke => stroke.children[0].getAttribute('d').replace(/,[\d.]+/g, '')), ['M0.5L1.5M3.5L4.5', 'M0.5L1.5M4.5h0']);

    // in other words, a chart with the same table is drawn again
    const told = draw([['Count', '']], [['Mon', 1204]], 'en', 'en-US');
    told.chart.parentNode.setAttribute('data-locale', 'de-DE');
    globalThis.mtt.refresh(told.chart);
    assert.equal(told.chart.querySelector(':scope > [data-mtt-chart]').children[0].children.at(-1).textContent, '1,5K');

    // set on a chart already drawn, it is drawn again
    line.chart.dataset.scale = 'fit';
    globalThis.mtt.refresh(line.chart);
    assert.deepEqual(texts(line.chart.querySelector(':scope > [data-mtt-chart]').children[0]), ['0', '1', '2', '3', '4']);

    // charts resized together are all read before any is written
    const log = [];
    const charts = [long, draw([['Count', '']], [['Mon', 2], ['Tue', 3]])].map(({ chart, labels }, at) => {
        Object.defineProperty(labels, 'clientWidth', { get: () => (log.push('read'), 0) });
        labels.children.forEach(label => {
            const { setProperty } = label.style;
            label.style.setProperty = (...args) => (log.push(`write ${at}`), setProperty.apply(label.style, args));
        });
        return chart.querySelector(':scope > [data-mtt-chart]');
    });
    resizers.get(charts[0])(charts.map(target => ({ target })));
    assert.deepEqual([...new Set(log)], ['read', 'write 0', 'write 1']);
    assert.equal(log.length, 2 + 26 + 2);

    // a refresh leaves a chart whose table is the same, redraws in place one whose table changed, and shows a table left without rows as it is
    const drawn = stacked.chart.querySelector(':scope > [data-mtt-chart]');
    const [, plot] = drawn.children;
    globalThis.mtt.refresh();
    assert.equal(drawn.children[1], plot);
    stacked.chart.querySelector('tbody').children[0].children[1].textContent = '600';
    resizers.delete(drawn);
    stacked.labels.children[0].style.setProperty('visibility', 'hidden');
    globalThis.mtt.refresh();
    assert.equal(stacked.chart.querySelector(':scope > [data-mtt-chart]'), drawn);
    assert.notEqual(drawn.children[1], plot);
    // redrawn in place at the same size, it is observed anew, so that its new labels are fitted once laid out
    assert.deepEqual([resizers.has(drawn), shown(drawn.children[2])], [true, ['Mon', 'Tue', 'Wed']]);
    assert.equal(drawn.children[1].querySelector('div > i').style.height, '40%');
    stacked.chart.querySelector('tbody').replaceChildren();
    globalThis.mtt.refresh(stacked.chart);
    assert.equal(stacked.chart.querySelector(':scope > [data-mtt-chart]'), null);
    assert.equal(draw([], [['Mon']]).plot, undefined);
});

test('Calendar: a .calendar is drawn as a month of whole weeks, with its dated items on their days', t => {
    t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-11T12:00Z') });
    document.body.replaceChildren();
    const item = (datetime, name) => el('a', { class: 'card compact tinted' }, [...datetime ? [el('time', { datetime }, [datetime])] : [], el('b', {}, [name])]);
    const calendar = el('div', { class: 'calendar', 'data-month': '2026-12', 'data-locale': 'en-GB', lang: 'en' },
        [item('2026-12-09', 'Release'), item('2026-12-09T14:00', 'Retro'), item('2026-11-30', 'Kickoff'), item('2027-02-01', 'Later'), item('', 'Undated')]);
    document.body.append(calendar);
    globalThis.mtt.refresh();

    // what a cell or the calendar holds, by name
    const held = parent => parent.children.map(child => child.tagName === 'A' ? child.textContent.replace(/^[\d-T:]+/, '') : child.tagName.toLowerCase());
    const month = () => {
        const table = calendar.querySelector(':scope > table');
        const [head, body] = table.children;
        const cells = body.querySelectorAll('td');
        return { table, heads: head.children[0].children, rows: body.children, cells, days: cells.map(cell => cell.children[0].dateTime), cell: day => cells.find(cell => cell.children[0].dateTime === day) };
    };

    // seven heads from the locale's first weekday, in the page's words, and only the weeks the month needs
    let drawn = month();
    assert.equal(drawn.table.className, 'grid');
    assert.equal(drawn.table.getAttribute('aria-label'), 'December 2026');
    assert.deepEqual(drawn.heads.map(head => [head.textContent, head.abbr, head.scope])[0], ['Mon', 'Monday', 'col']);
    assert.deepEqual(drawn.heads.map(head => head.textContent), ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    assert.equal(drawn.rows.length, 5);
    assert.deepEqual([drawn.days[0], drawn.days.at(-1)], ['2026-11-30', '2027-01-03']);

    // a day is its number, after the weekday an agenda shows; days of the neighboring months and today are marked
    assert.deepEqual(drawn.cell('2026-12-09').children[0].childNodes.map(node => node.textContent), ['Wed', '9']);
    assert.deepEqual(drawn.cells.filter(cell => cell.hasAttribute('data-mtt-other')).map(cell => cell.children[0].dateTime),
        ['2026-11-30', '2027-01-01', '2027-01-02', '2027-01-03']);
    assert.deepEqual(drawn.cells.filter(cell => cell.getAttribute('aria-current') === 'date').map(cell => cell.children[0].dateTime), ['2026-12-11']);

    // an item goes on the day of its first time[datetime], in the order written; one with no day shown stays where it was
    assert.deepEqual(held(drawn.cell('2026-12-09')), ['time', 'Release', 'Retro']);
    assert.deepEqual(held(drawn.cell('2026-11-30')), ['time', 'Kickoff']);
    assert.deepEqual(held(calendar), ['table', 'Later', 'Undated']);

    // a refresh leaves a month that is the same as it is, and puts a new item on its day
    calendar.append(item('2026-12-11', 'Review'));
    globalThis.mtt.refresh(calendar);
    assert.equal(month().cell('2026-12-09'), drawn.cell('2026-12-09'));
    assert.deepEqual(held(drawn.cell('2026-12-11')), ['time', 'Review']);

    // today is the day in the nearest data-time-zone, else in the device's; a name Intl does not take counts as none
    const current = () => month().cells.filter(cell => cell.getAttribute('aria-current') === 'date').map(cell => cell.children[0].dateTime);
    document.body.setAttribute('data-time-zone', 'Pacific/Kiritimati');
    globalThis.mtt.refresh(calendar);
    assert.deepEqual(current(), ['2026-12-12']);
    document.body.setAttribute('data-time-zone', 'Mars/Olympus');
    globalThis.mtt.refresh(calendar);
    assert.deepEqual(current(), ['2026-12-11']);
    document.body.removeAttribute('data-time-zone');

    // today, and only today, says the calendar's data-empty in its <time>, for an agenda that keeps it when it is free
    const saying = () => month().cells.map(cell => cell.children[0]).filter(time => time.hasAttribute('data-empty')).map(time => [time.dateTime, time.getAttribute('data-empty')]);
    globalThis.mtt.refresh(calendar);
    assert.deepEqual(saying(), []);
    calendar.setAttribute('data-empty', 'Nothing planned');
    globalThis.mtt.refresh(calendar);
    assert.deepEqual(saying(), [['2026-12-11', 'Nothing planned']]);
    calendar.removeAttribute('data-empty');
    globalThis.mtt.refresh(calendar);
    assert.deepEqual(saying(), []);

    // the week starts where data-locale starts it, and the words are lang's
    const starts = (locale, lang = 'en') => {
        calendar.setAttribute('data-locale', locale);
        calendar.setAttribute('lang', lang);
        globalThis.mtt.refresh();
        return [month().heads[0].textContent, month().days[0]];
    };
    assert.deepEqual(starts('en-US'), ['Sun', '2026-11-29']);
    assert.deepEqual(starts('en-US-u-fw-mon'), ['Mon', '2026-11-30']);
    assert.deepEqual(starts('en-US', 'de'), ['So', '2026-11-29']);
    // a redrawn month keeps its items
    assert.deepEqual(held(month().cell('2026-12-09')), ['time', 'Release', 'Retro']);
    // where the browser has no getWeekInfo(), the weekInfo getter tells, and an fw in the tag is read without either
    const own = Object.getOwnPropertyDescriptor(Intl.Locale.prototype, 'getWeekInfo');
    delete Intl.Locale.prototype.getWeekInfo;
    try {
        Object.defineProperty(Intl.Locale.prototype, 'weekInfo', { configurable: true, get: () => ({ firstDay: 3 }) });
        assert.deepEqual(starts('en-GB'), ['Wed', '2026-11-25']);
        assert.deepEqual(starts('en-US-u-fw-mon'), ['Mon', '2026-11-30']);
        delete Intl.Locale.prototype.weekInfo;
        assert.deepEqual(starts('en-US'), ['Mon', '2026-11-30']);
        assert.deepEqual(starts('en-GB-u-ca-gregory-fw-sun'), ['Sun', '2026-11-29']);
        assert.deepEqual(starts('en-GB-u-fw-wed'), ['Wed', '2026-11-25']);
        // fw in private use is no week's start
        assert.deepEqual(starts('en-GB-x-fw-sun'), ['Mon', '2026-11-30']);
    } finally {
        delete Intl.Locale.prototype.weekInfo;
        Object.defineProperty(Intl.Locale.prototype, 'getWeekInfo', own);
    }
    // a tag Intl does not take counts as none: the browser's own
    assert.equal(starts('en_GB', 'no such')[1].length, 10);

    // another month: its items come in and the others go out; February 2027 is four whole weeks from a Monday
    calendar.dataset.month = '2027-02';
    assert.deepEqual(starts('en-GB'), ['Mon', '2027-02-01']);
    drawn = month();
    assert.equal(drawn.rows.length, 4);
    assert.equal(drawn.table.getAttribute('aria-label'), 'February 2027');
    assert.deepEqual(held(drawn.cell('2027-02-01')), ['time', 'Later']);
    assert.deepEqual(held(calendar), ['table', 'Undated', 'Kickoff', 'Release', 'Retro', 'Review']);

    // a header of the page's stays over the month
    const titled = el('div', { class: 'calendar', 'data-month': '2026-12' }, [el('header', {}, ['December']), item('2026-12-09', 'Release')]);
    document.body.append(titled);
    globalThis.mtt.refresh(titled);
    assert.deepEqual(held(titled), ['header', 'table']);
    titled.remove();

    // without a month, or with one that is none, it is this month
    for (const none of ['2026-13', 'soon', null]) {
        if (none === null)
            calendar.removeAttribute('data-month');
        else
            calendar.dataset.month = none;
        globalThis.mtt.refresh();
        assert.equal(month().table.getAttribute('aria-label'), 'December 2026');
    }
});

test('Calendar: a day is a link with data-day-href, and holds data-items items before a popover of the rest', t => {
    t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-11T12:00Z') });
    document.body.replaceChildren();
    const item = (datetime, name) => el('a', { class: 'card compact tinted' }, [el('time', { datetime }, [datetime]), el('b', {}, [name])]);
    const names = ['One', 'Two', 'Three', 'Four', 'Five'];
    const calendar = el('div', { class: 'calendar', 'data-month': '2026-12', 'data-locale': 'en-GB', lang: 'en' },
        [...names.map(name => item('2026-12-09', name)), ...names.slice(0, 3).map(name => item('2026-12-10', name))]);
    document.body.append(calendar);
    globalThis.mtt.refresh();

    const cell = day => calendar.querySelectorAll('td').find(cell => cell.children[0].dateTime === day);
    const name = child => child.tagName === 'A' ? child.children[1].textContent : child.tagName.toLowerCase();
    // what a day shows, and what its popover holds
    const held = day => [cell(day).children.map(name), cell(day).children.find(child => child.popover)?.children.map(name)];

    // no day is a link without data-day-href; a day of three shows them, and a fuller one two, a button and the rest
    assert.equal(calendar.querySelector('td a:not(.card)'), null);
    assert.deepEqual(held('2026-12-10'), [['time', 'One', 'Two', 'Three'], undefined]);
    assert.deepEqual(held('2026-12-09'), [['time', 'One', 'Two', 'button', 'div'], ['header', 'Three', 'Four', 'Five']]);
    const [more, rest] = cell('2026-12-09').children.slice(-2);
    assert.deepEqual([more.className, more.type, more.textContent, more.getAttribute('aria-description'), more.popoverTargetElement === rest, rest.popover, rest.children[0].textContent],
        ['alt small', 'button', '+3', 'Wednesday, 9 December 2026', true, 'auto', 'Wednesday, 9 December 2026']);

    // a refresh moves nothing, and a new item joins the rest
    const before = cell('2026-12-09').children.slice();
    globalThis.mtt.refresh();
    assert.deepEqual(cell('2026-12-09').children, before);
    calendar.append(item('2026-12-09', 'Six'));
    calendar.dataset.more = 'Ещё {n}';
    globalThis.mtt.refresh(calendar);
    assert.deepEqual(held('2026-12-09'), [['time', 'One', 'Two', 'button', 'div'], ['header', 'Three', 'Four', 'Five', 'Six']]);
    assert.deepEqual([cell('2026-12-09').children.at(-1), more.textContent], [rest, 'Ещё 4']);

    // data-items sets how many, either way, and "all" lifts the limit
    const shows = items => {
        calendar.dataset.items = items;
        globalThis.mtt.refresh();
        return ['2026-12-09', '2026-12-10'].map(day => held(day).map(list => list?.slice(1).join(' ')).join(' | '));
    };
    assert.deepEqual(shows('2'), ['One button div | Two Three Four Five Six', 'One button div | Two Three']);
    assert.deepEqual(shows('6'), ['One Two Three Four Five Six | ', 'One Two Three | ']);
    assert.deepEqual(shows('4'), ['One Two Three button div | Four Five Six', 'One Two Three | ']);
    assert.deepEqual(shows('all'), ['One Two Three Four Five Six | ', 'One Two Three | ']);
    assert.deepEqual(shows('2.5'), ['One button div | Two Three Four Five Six', 'One button div | Two Three']);
    assert.deepEqual(shows('none'), ['One Two button div | Three Four Five Six', 'One Two Three | ']);

    // with data-day-href each day is a link in its <time>, named in full; a redrawn month keeps every item on its day
    calendar.dataset.dayHref = '/week?date={date}&to={date}';
    globalThis.mtt.refresh();
    const time = cell('2026-12-09').children[0];
    const link = time.children[0];
    assert.deepEqual([time.dateTime, time.children.length, link.tagName, link.href, link.getAttribute('aria-description'), link.childNodes.map(node => node.textContent)],
        ['2026-12-09', 1, 'A', '/week?date=2026-12-09&to=2026-12-09', 'Wednesday, 9 December 2026', ['Wed', '9']]);
    assert.equal(cell('2026-11-30').children[0].children[0].href, '/week?date=2026-11-30&to=2026-11-30');
    assert.deepEqual(held('2026-12-09'), [['time', 'One', 'Two', 'button', 'div'], ['header', 'Three', 'Four', 'Five', 'Six']]);
    const head = cell('2026-12-09').children.at(-1).children[0].children[0];
    assert.deepEqual([head.tagName, head.children[0].href, head.textContent], ['STRONG', '/week?date=2026-12-09&to=2026-12-09', 'Wednesday, 9 December 2026']);

    // a day in full is in lang's words, in the order of data-locale's region; a language keeps its own where the region has none for it
    const full = (locale, lang) => {
        calendar.setAttribute('data-locale', locale);
        calendar.setAttribute('lang', lang);
        globalThis.mtt.refresh();
        return cell('2026-12-09').children.at(-1).children[0].textContent;
    };
    assert.deepEqual([full('en-US', 'en'), full('en-GB-u-fw-mon-hc-h23', 'en-US'), full('en-GB', 'de'), full('en-GB', 'en')],
        ['Wednesday, December 9, 2026', 'Wednesday, 9 December 2026', 'Mittwoch, 9. Dezember 2026', 'Wednesday, 9 December 2026']);

    // an item taken away leaves the rest in their order, and the button goes with the last of them
    calendar.querySelectorAll('a.card').find(card => name(card) === 'One').remove();
    assert.deepEqual(shows('5'), ['Two Three Four Five Six | ', 'One Two Three | ']);
    assert.equal(calendar.querySelectorAll('[popover], [popovertarget]').length, 0);

    // an item that is a page's own popover button is an item like any other, counted and kept
    const own = el('button', { class: 'card', popovertarget: 'details' }, [el('time', { datetime: '2026-12-10' }, ['10 Dec']), el('b', {}, ['Own'])]);
    calendar.append(own);
    // (the test names any element but a link by its tag: the page's button is last in the popover)
    assert.deepEqual(shows('3').at(-1), 'One Two button div | Three button');

    // another month takes them all out, in the order they were written
    calendar.dataset.month = '2027-03';
    globalThis.mtt.refresh();
    assert.deepEqual(calendar.children.map(name), ['table', 'Two', 'Three', 'Four', 'Five', 'Six', 'One', 'Two', 'Three', 'button']);
});

test('Date field: input[type=date][data-dropdown] gets a text field and a picker, and stays as the value carrier', t => {
    t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-11T12:00Z') });
    document.body.replaceChildren();
    const native = el('input', { type: 'date', id: 'due', name: 'due', class: 'small', 'data-dropdown': '', 'data-clear': 'Clear date', 'aria-describedby': 'hint', value: '2026-12-25', min: '2026-12-03', max: '2027-01-08' });
    // as a browser does for a required date left empty
    let said = '';
    Object.defineProperty(native, 'validationMessage', { get: () => native.value === '' ? 'Fill in this field' : said });
    const named = el('label', { for: 'due' }, ['Due']);
    const wrap = el('label', {}, [native]);
    const form = el('form', { 'data-locale': 'en-GB', lang: 'en' }, [named, wrap]);
    const bare = el('input', { type: 'date', 'data-dropdown': '', placeholder: 'When', form: 'elsewhere' });
    document.body.append(form, el('div', { 'data-locale': 'en-US', lang: 'de' }, [bare]));

    const seen = [];
    const realDispatch = document.dispatchOn.bind(document);
    document.dispatchOn = (target, event) => {
        if (target === native)
            seen.push(event.type);
        return realDispatch(target, event);
    };
    const fire = (target, type, init) => {
        const event = new FakeEvent(type, { bubbles: true, ...init });
        target.dispatchEvent(event);
        return event;
    };
    const key = (key, init) => fire(field, 'keydown', { key, ...init }).defaultPrevented;
    const type = text => {
        field.value = text;
        fire(field, 'input');
    };

    globalThis.mtt.refresh();
    globalThis.mtt.refresh();
    assert.equal(document.body.querySelectorAll('input[role=combobox]').length, 2);
    const [lead, field] = wrap.children;
    const table = document.getElementById(field.getAttribute('aria-controls'));
    const calendar = table.parentElement;
    const [prev, title, next] = calendar.children[0].children;
    const cell = day => table.querySelectorAll('td').find(cell => cell.children[0].dateTime === day);
    const cursor = () => field.getAttribute('aria-activedescendant')?.slice(-10);
    const open = () => calendar.matches(':popover-open');

    // the field sits before the date input, behind a calendar icon; the picker goes after the label, and the labels name the field
    assert.equal(field.nextElementSibling, native);
    assert.equal(native.hidden, true);
    assert.deepEqual([lead.className, lead.getAttribute('aria-hidden'), lead.hasAttribute('data-mtt-lead')], ['icon i-calendar', 'true', true]);
    assert.deepEqual([calendar.parentElement, calendar.className, calendar.popover], [form, 'calendar', 'manual']);
    assert.equal(named.htmlFor, field.id);
    assert.deepEqual(['role', 'aria-haspopup', 'aria-expanded', 'aria-describedby', 'data-clear', 'class'].map(name => field.getAttribute(name)),
        ['combobox', 'grid', 'false', 'hint', 'Clear date', 'small']);
    assert.deepEqual([field.inputMode, field.autocomplete], ['numeric', 'off']);
    assert.deepEqual([table.getAttribute('role'), table.getAttribute('aria-labelledby')], ['grid', title.id]);

    // it writes the date as data-locale does, and its placeholder says so in lang's words unless the date input has its own
    assert.equal(field.value, '25/12/2026');
    assert.equal(field.placeholder, 'day/month/year');
    const other = bare.parentElement.children[0];
    assert.deepEqual([other.getAttribute('placeholder'), other.getAttribute('form'), other.value, other.parentElement.children.length], ['When', 'elsewhere', '', 3]);
    bare.removeAttribute('placeholder');
    bare.value = '2026-12-25';
    globalThis.mtt.refresh(bare);
    assert.deepEqual([other.placeholder, other.value], ['Monat/Tag/Jahr', '12/25/2026']);

    // a click opens the picker on the value's month: six weeks, the chosen day, and the days min and max leave out
    fire(field, 'click');
    assert.deepEqual([open(), field.getAttribute('aria-expanded'), calendar.dataset.month, cursor()], [true, 'true', '2026-12', undefined]);
    assert.deepEqual([title.textContent, prev.getAttribute('aria-label'), next.getAttribute('aria-label')], ['December 2026', 'November 2026', 'January 2027']);
    // a step min or max rules out is aria-disabled, so that a press on it leaves the focus in the field
    const stepped = () => [prev, next].map(button => [button.disabled, button.getAttribute('aria-disabled')].join());
    assert.deepEqual(stepped(), ['false,true', 'false,false']);
    assert.deepEqual([calendar.lang, calendar.dir], ['en', 'ltr']);
    assert.deepEqual(table.children[0].children[0].children.map(head => head.textContent), ['M', 'T', 'W', 'T', 'F', 'S', 'S']);
    assert.equal(table.querySelectorAll('td').length, 42);
    assert.deepEqual(table.querySelectorAll('td[aria-selected=true]').map(cell => cell.children[0].dateTime), ['2026-12-25']);
    assert.deepEqual(['role', 'aria-label', 'id'].map(name => cell('2026-12-25').getAttribute(name)), ['gridcell', 'Friday, 25 December 2026', `${table.id}-2026-12-25`]);
    assert.deepEqual(['2026-12-02', '2026-12-03', '2027-01-08', '2027-01-09'].map(day => cell(day).getAttribute('aria-disabled')), ['true', 'false', 'false', 'true']);
    assert.equal(cell('2026-12-11').getAttribute('aria-current'), 'date');

    // a day outside is not picked; one inside becomes the value, which the date input reports as its own
    fire(cell('2026-12-02').children[0], 'click');
    assert.deepEqual([native.value, open(), seen], ['2026-12-25', true, []]);
    fire(cell('2026-12-18').children[0], 'click');
    assert.deepEqual([native.value, field.value, open(), field.getAttribute('aria-expanded'), seen], ['2026-12-18', '18/12/2026', false, 'false', ['input', 'change']]);
    // and the same day again reports nothing
    fire(field, 'click');
    fire(cell('2026-12-18'), 'click');
    assert.deepEqual([open(), seen.length], [false, 2]);

    // the buttons step by months, as far as min and max go
    fire(field, 'click');
    fire(next.children[0], 'click');
    assert.deepEqual([title.textContent, stepped(), cell('2027-01-08').id], ['January 2027', ['false,false', 'false,true'], `${table.id}-2027-01-08`]);
    fire(next, 'click');
    assert.equal(calendar.dataset.month, '2027-01');
    fire(prev, 'click');
    assert.equal(calendar.dataset.month, '2026-12');
    assert.equal(fire(calendar, 'mousedown').defaultPrevented, true);

    // typing: the month shown follows a date typed, and the value follows as the field is left
    type('3/1/27');
    assert.deepEqual([calendar.dataset.month, native.value, field.validationMessage], ['2027-01', '2026-12-18', '']);
    fire(field, 'focusout');
    assert.deepEqual([native.value, field.value, open(), seen.length], ['2027-01-03', '03/01/2027', false, 4]);
    // text that names no date gives way to the value; nothing typed clears it, and the field then speaks for the date input
    for (const none of ['soon', '31/02/2027', '1/2', '1/13/2027', '1/2/3/4'])
        type(none), fire(field, 'focusout'), assert.equal(field.value, '03/01/2027', none);
    type(' ');
    fire(field, 'focusout');
    assert.deepEqual([native.value, field.value, field.validationMessage, seen.length], ['', '', 'Fill in this field', 6]);

    // what a field reads: runs of digits in the locale's order, a year first in any, two digits as the nearest such year
    const reads = (locale, text) => {
        form.setAttribute('data-locale', locale);
        type(text);
        fire(field, 'focusout');
        return native.value;
    };
    assert.equal(reads('en-GB', '5.1.2027'), '2027-01-05');
    assert.equal(reads('en-US', '1/5/2027'), '2027-01-05');
    assert.equal(reads('en-US', '2027-01-06'), '2027-01-06');
    assert.equal(reads('de', '7 1 2027'), '2027-01-07');
    assert.equal(reads('en-GB', '08012027'), '2027-01-08');
    assert.equal(reads('en-US', '010727'), '2027-01-07');
    assert.equal(reads('ja', '27/1/6'), '2027-01-06');
    assert.equal(reads('en-GB', '25/12/85'), '1985-12-25');
    assert.equal(reads('en-GB', '25/12/75'), '2075-12-25');
    // a year is written in full, so an early one is read back as itself; the year 0, which a date input refuses, names no date
    native.value = '0099-12-25';
    globalThis.mtt.refresh(native);
    assert.equal(field.value, '25/12/0099');
    fire(field, 'focusout');
    assert.equal(reads('en-GB', '01/01/0000'), '0099-12-25');
    assert.equal(reads('en-GB', '25/12/75'), '2075-12-25');
    // out of min and max it is still the value, as it is natively; the browser's message then names the bound the field's way
    assert.equal(field.value, '25/12/2075');
    native.validity = { rangeOverflow: true };
    said = 'Value must be 01/08/2027 or earlier.';
    globalThis.mtt.refresh(native);
    assert.equal(field.validationMessage, 'Value must be 08/01/2027 or earlier.');
    native.validity = {};
    said = '';
    // which the field alone reports: the browser is kept from trying the hidden date input
    assert.equal(fire(native, 'invalid').defaultPrevented, true);
    assert.equal(fire(field, 'invalid').defaultPrevented, false);
    assert.equal(reads('en-GB', '20/12/2026'), '2026-12-20');

    // the arrows are the caret's until ↓ or ↑ takes them into the days, where the cursor starts on the value
    assert.equal(key('ArrowLeft'), false);
    assert.equal(key('ArrowDown'), true);
    assert.deepEqual([open(), cursor(), cell('2026-12-20').children[0].className], [true, '2026-12-20', 'focus']);
    const walk = (...keys) => keys.map(name => (key(...[].concat(name)), cursor()));
    assert.deepEqual(walk('ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'), ['2026-12-21', '2026-12-28', '2026-12-27', '2026-12-20']);
    assert.deepEqual(walk('Home', 'End'), ['2026-12-14', '2026-12-20']);
    assert.deepEqual(table.querySelectorAll('.focus').map(time => time.dateTime), ['2026-12-20']);
    // across months, held to min and max
    assert.deepEqual(walk('PageDown', 'PageUp', 'PageUp', ['PageDown', { shiftKey: true }]), ['2027-01-08', '2026-12-08', '2026-12-03', '2027-01-08']);
    assert.equal(calendar.dataset.month, '2027-01');
    // typing takes them back, and so does a click
    type('2');
    assert.deepEqual([cursor(), open()], [undefined, true]);
    key('ArrowUp');
    assert.equal(cursor(), '2026-12-20');
    fire(field, 'click');
    assert.deepEqual([cursor(), open()], [undefined, true]);

    // Enter chooses the cursor's day instead of submitting; without a cursor it settles what is typed and lets the form go
    key('ArrowDown');
    key('ArrowRight');
    assert.equal(key('Enter'), true);
    assert.deepEqual([native.value, open(), cursor()], ['2026-12-21', false, undefined]);
    type('22/12/2026');
    assert.equal(key('Enter'), false);
    assert.equal(native.value, '2026-12-22');
    // Escape closes and keeps what is typed
    fire(field, 'click');
    type('23/12');
    assert.equal(key('Escape'), true);
    assert.deepEqual([open(), field.value, native.value], [false, '23/12', '2026-12-22']);
    assert.equal(key('Escape'), false);
    // and so does a refresh
    globalThis.mtt.refresh();
    assert.equal(field.value, '23/12');
    fire(field, 'focusout');

    // what is typed is the field's own business: only the date input reports a change
    const changes = [];
    document.addEventListener('change', event => changes.push(event.target));
    fire(field, 'change', { isTrusted: true });
    assert.deepEqual(changes, []);

    // the clear button empties the value and goes
    const clear = wrap.querySelector(':scope > button[data-mtt-clear]');
    assert.deepEqual([clear.getAttribute('aria-label'), clear.hidden, wrap.children.indexOf(clear) - wrap.children.indexOf(native)], ['Clear date', false, 1]);
    fire(clear, 'click');
    assert.deepEqual([native.value, field.value, clear.hidden, changes], ['', '', true, [native]]);

    // a script's value shows on refresh, as a reset's does; a disabled or read-only date input makes the field so
    native.value = '2026-12-24';
    native.disabled = true;
    globalThis.mtt.refresh(native);
    assert.deepEqual([field.value, field.disabled, clear.hidden], ['24/12/2026', true, true]);
    fire(field, 'click');
    assert.equal(open(), false);
    native.disabled = false;
    native.readOnly = true;
    globalThis.mtt.refresh(form);
    assert.deepEqual([field.disabled, field.readOnly], [false, true]);
    assert.equal(key('ArrowDown'), false);
    assert.equal(open(), false);

    // the picker of an empty field opens on today's month; one closed by other means leaves its field collapsed
    fire(other, 'click');
    const picker = bare.parentElement.children[2];
    assert.deepEqual([picker.dataset.month, picker.querySelector('th').textContent], ['2026-12', 'S']);
    picker.hidePopover();
    assert.equal(other.getAttribute('aria-expanded'), 'false');

    document.dispatchOn = realDispatch;
});

test('Date field: the days a step leaves out cannot be picked, counted from min, else from the value written', () => {
    document.body.replaceChildren();
    const native = el('input', { type: 'date', 'data-dropdown': '' });
    const wrap = el('label', { 'data-locale': 'en-GB', lang: 'en' }, [native]);
    document.body.append(wrap);
    // before 1970 as after it, and from its first day
    for (const [min, written, step, value, free] of [
        ['2026-12-07', '', '7', '2026-12-14', '07 14 21 28'], ['1960-01-04', '', '7', '1960-01-11', '04 11 18 25'], ['', '1960-01-13', '10', '1960-01-13', '03 13 23'],
        ['1970-01-01', '2026-12-25', '10', '1970-01-11', '01 11 21 31'], ['2026-12-28', '', 'any', '2026-12-28', '28 29 30 31']
    ]) {
        for (const [name, set] of Object.entries({ min, step }))
            native.setAttribute(name, set);
        native.defaultValue = written;
        native.value = value;
        globalThis.mtt.refresh(native);
        const field = native.previousElementSibling;
        field.dispatchEvent(new FakeEvent('click', { bubbles: true }));
        assert.equal(wrap.nextElementSibling.querySelectorAll('td').filter(cell => cell.getAttribute('aria-disabled') === 'false').map(cell => cell.children[0].dateTime)
            .filter(day => day.startsWith(value.slice(0, 7))).map(day => day.slice(-2)).join(' '), free, `${min} ${written} ${step}`);
        field.dispatchEvent(new FakeEvent('focusout', { bubbles: true }));
    }
});

test('Time field: input[type=time][data-dropdown] gets a text field and a picker of wheels', t => {
    t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-11T13:20Z') });
    document.body.replaceChildren();
    const native = el('input', { type: 'time', name: 'at', 'data-dropdown': '', 'data-clear': '', value: '14:30' });
    const wrap = el('label', { 'data-locale': 'en-US', lang: 'en' }, [native]);
    document.body.append(wrap);

    const seen = [];
    const realDispatch = document.dispatchOn.bind(document);
    document.dispatchOn = (target, event) => {
        if (target === native)
            seen.push(event.type);
        return realDispatch(target, event);
    };
    const fire = (target, type, init) => {
        const event = new FakeEvent(type, { bubbles: true, ...init });
        target.dispatchEvent(event);
        return event;
    };
    const key = (key, init) => fire(field, 'keydown', { key, ...init }).defaultPrevented;
    const type = text => {
        field.value = text;
        fire(field, 'input');
    };
    // a locale and the input's attributes, then what the field and its picker make of them
    const set = (locale, attributes = {}, lang = 'en') => {
        wrap.setAttribute('data-locale', locale);
        wrap.setAttribute('lang', lang);
        for (const name of ['min', 'max', 'step'])
            if (name in attributes)
                native.setAttribute(name, attributes[name]);
            else
                native.removeAttribute(name);
        if ('value' in attributes)
            native.value = attributes.value;
        globalThis.mtt.refresh(native);
    };

    globalThis.mtt.refresh();
    const [lead, field] = wrap.children;
    const calendar = wrap.nextElementSibling;
    const id = field.id.replace('-field', '');
    const open = () => calendar.matches(':popover-open');
    const wheels = () => calendar.children[0].children;
    // a wheel by the name of its part, and its options
    const wheel = name => wheels().find(list => list.id === `${id}-${name}`);
    const texts = name => wheel(name).children.map(option => option.textContent).join(' ');
    const option = (name, text) => wheel(name).children.find(option => option.textContent === text);
    const off = name => wheel(name).children.filter(option => option.getAttribute('aria-disabled') === 'true').map(option => option.textContent).join(' ');
    const chosen = () => calendar.querySelectorAll('[aria-selected=true]').map(option => option.textContent).join(' ');
    // where each wheel stands, by the height of an option
    const stands = () => wheels().map(list => list.children[list.scrollTop / 40]?.textContent).join(' ');
    const cursor = () => document.getElementById(field.getAttribute('aria-activedescendant'))?.textContent;
    const reads = text => {
        type(text);
        fire(field, 'focusout');
        return native.value;
    };
    // a wheel turned by hand comes to rest on an option
    const turn = (name, text) => {
        fire(wheel(name), 'wheel');
        wheel(name).scrollTop = wheel(name).children.indexOf(option(name, text)) * 40;
        fire(wheel(name), 'scrollend');
    };

    // the same field as a date's, behind a clock; the box of its wheels is empty until it opens
    assert.deepEqual([lead.className, field.getAttribute('role'), field.getAttribute('aria-haspopup'), native.hidden, calendar.className, calendar.popover, calendar.children[0].children.length],
        ['icon i-clock', 'combobox', 'listbox', true, 'calendar', 'manual', 0]);
    // it writes the time on the locale's clock, and says how in lang's words; letters are typed only where there is AM and PM
    assert.deepEqual([field.value, field.placeholder, field.inputMode], ['2:30 PM', 'hour:minute AM/PM', 'text']);
    set('en-GB');
    assert.deepEqual([field.value, field.placeholder, field.inputMode], ['14:30', 'hour:minute', 'numeric']);
    // AM and PM are written as the locale's region writes them in that lang
    set('en-GB-u-hc-h12');
    assert.deepEqual([field.value, field.placeholder, field.inputMode], ['2:30 pm', 'hour:minute am/pm', 'text']);
    set('en-US-u-hc-h23');
    assert.equal(field.value, '14:30');
    set('fi', {}, 'de');
    assert.deepEqual([field.value, field.placeholder], ['14.30', 'Stunde.Minute']);
    // AM and PM are lang's, in the locale's place
    set('ko');
    assert.equal(field.value, 'PM 2:30');
    set('ko', {}, 'ko');
    assert.equal(field.value, '오후 2:30');
    // seconds show where the value has them or the step asks for them
    set('en-GB', { value: '14:30:15' });
    assert.equal(field.value, '14:30:15');
    set('en-GB', { value: '14:30', step: '1' });
    assert.deepEqual([field.value, field.placeholder], ['14:30:00', 'hour:minute:second']);

    // a wheel for the hours and one for the minutes, each a listbox named in lang's words and standing on the value's part
    set('en-GB');
    fire(field, 'click');
    assert.deepEqual([open(), field.getAttribute('aria-expanded'), calendar.lang], [true, 'true', 'en']);
    assert.deepEqual(wheels().map(list => [list.id, list.getAttribute('role'), list.getAttribute('aria-label'), list.children.length]),
        [[`${id}-hour`, 'listbox', 'hour', 24], [`${id}-minute`, 'listbox', 'minute', 60]]);
    assert.equal(field.getAttribute('aria-controls'), `${id}-hour ${id}-minute`);
    assert.equal(texts('hour'), '00 01 02 03 04 05 06 07 08 09 10 11 12 13 14 15 16 17 18 19 20 21 22 23');
    assert.deepEqual([chosen(), stands(), wheels().map(list => list.scrolledTo)], ['14 30', '14 30', ['instant', 'instant']]);
    // an option is a <time> of the time it gives: an hour keeps the minutes, and a minute the hour
    const nine = option('hour', '09');
    assert.deepEqual([nine.tagName, nine.getAttribute('role'), nine.id, nine.dateTime, option('minute', '05').dateTime], ['TIME', 'option', `${id}-hour-9`, '09:30', '14:05']);

    // an option picked is the value at once, and the picker stays open for the other wheel, which turns to its place
    fire(nine, 'click');
    assert.deepEqual([native.value, field.value, open(), chosen(), stands(), seen], ['09:30', '09:30', true, '09 30', '09 30', ['input', 'change']]);
    // (a wheel is always put on its place at once)
    assert.deepEqual([option('hour', '09'), wheel('hour').scrolledTo], [nine, 'instant']);
    fire(option('minute', '15'), 'click');
    assert.deepEqual([native.value, open(), seen.length], ['09:15', true, 4]);
    // a wheel turned by hand gives the value it comes to rest on; one that rests where it stood gives nothing
    turn('minute', '40');
    assert.deepEqual([native.value, chosen(), seen.length], ['09:40', '09 40', 6]);
    turn('minute', '40');
    assert.equal(seen.length, 6);
    // nor does one no hand is turning, wherever that is heard to end: a turn that lands late goes back to the wheel's place
    wheel('minute').scrollTop = 80;
    fire(wheel('minute'), 'scrollend');
    assert.deepEqual([native.value, seen.length, stands()], ['09:40', 6, '09 40']);
    assert.equal(fire(calendar, 'mousedown').defaultPrevented, true);

    // a 12-hour clock has twelve hours and a wheel for AM and PM, in the order the locale writes a time
    set('en-US');
    fire(field, 'click');
    assert.deepEqual(wheels().map(list => list.getAttribute('aria-label')), ['hour', 'minute', 'AM/PM']);
    assert.deepEqual([texts('hour'), texts('dayPeriod'), chosen()], ['12 1 2 3 4 5 6 7 8 9 10 11', 'AM PM', '9 40 AM']);
    fire(option('dayPeriod', 'PM'), 'click');
    assert.deepEqual([native.value, field.value, option('hour', '12').dateTime], ['21:40', '9:40 PM', '12:40']);
    set('ko', {}, 'ko');
    fire(field, 'click');
    assert.deepEqual([wheels().map(list => list.id.slice(id.length + 1)), texts('dayPeriod')], [['dayPeriod', 'hour', 'minute'], '오전 오후']);

    // min, max and step: a wheel lists only what the input takes at some time, and what it doesn't take at this one can't be picked
    set('en-GB', { min: '09:30', max: '17:00', step: '900', value: '10:15' });
    fire(field, 'click');
    assert.deepEqual([texts('hour'), texts('minute'), off('hour'), off('minute')], ['09 10 11 12 13 14 15 16 17', '00 15 30 45', '', '']);
    // an hour moves the minutes where it must, to the nearest it takes; a minute never moves the hour
    assert.deepEqual([option('hour', '09').dateTime, option('hour', '17').dateTime], ['09:30', '17:00']);
    fire(option('hour', '09'), 'click');
    assert.deepEqual([native.value, stands(), off('minute')], ['09:30', '09 30', '00 15']);
    fire(option('minute', '15'), 'click');
    assert.equal(native.value, '09:30');
    // a wheel that comes to rest on such a value goes on to the nearest that can be picked, or back
    turn('minute', '00');
    assert.deepEqual([native.value, stands()], ['09:30', '09 30']);
    turn('hour', '17');
    assert.deepEqual([native.value, off('minute')], ['17:00', '15 30 45']);
    turn('minute', '45');
    assert.deepEqual([native.value, stands()], ['17:00', '17 00']);
    // the steps count from min
    set('en-GB', { min: '09:10', step: '1200' });
    fire(field, 'click');
    assert.equal(texts('minute'), '10 30 50');
    // min later than max runs over midnight
    set('en-GB', { min: '22:00', max: '02:00' });
    fire(field, 'click');
    assert.equal(texts('hour'), '00 01 02 22 23');
    // a step of an hour leaves one minute, a step of a second adds a wheel, and any step leaves every minute
    set('en-GB', { step: '3600', value: '10:00' });
    fire(field, 'click');
    assert.equal(texts('minute'), '00');
    set('en-GB', { step: '1' });
    fire(field, 'click');
    assert.deepEqual(wheels().map(list => [list.getAttribute('aria-label'), list.children.length]), [['hour', 24], ['minute', 60], ['second', 60]]);
    fire(option('second', '07'), 'click');
    assert.deepEqual([native.value, field.value], ['10:00:07', '10:00:07']);
    set('en-GB', { step: 'any', value: '10:00' });
    fire(field, 'click');
    assert.equal(wheels().map(list => list.children.length).join(), '24,60');
    fire(field, 'focusout');
    assert.deepEqual([open(), field.getAttribute('aria-expanded')], [false, 'false']);

    // what a field reads: runs of digits, hours first, one run cut in pairs from the end, and letters that begin AM or PM
    const cases = {
        '9': '09:00', '930': '09:30', '0930': '09:30', '1430': '14:30', '14.30': '14:30', '14h30': '14:30', '7:5': '07:05', '143015': '14:30:15', '9:30:00': '09:30',
        '9p': '21:00', '9:30 PM': '21:30', '9.30 p.m.': '21:30', '12a': '00:00', '12 pm': '12:00', '0 pm': '12:00', '2:30': '02:30', '14:30 pm': '14:30'
    };
    set('en-US');
    for (const [text, time] of Object.entries(cases))
        assert.equal(reads(text), time, text);
    // in lang's words or the locale's as well as English ones
    set('el', {}, 'de');
    assert.deepEqual([reads('9 μμ'), reads('8 πμ'), reads('7 pm'), reads('오후 6')], ['21:00', '08:00', '19:00', '06:00']);
    set('ko', {}, 'de');
    assert.equal(reads('오후 6'), '18:00');
    // text that names no time gives way to the value; out of min and max it is still the value, as it is natively
    set('en-GB', { min: '09:00', value: '10:00' });
    for (const none of ['soon', '24:00', '9:60', '1:2:3:4', '1234567', 'pm'])
        assert.equal(reads(none), '10:00', none);
    assert.equal(reads('8'), '08:00');

    // ↓ takes the arrows to the hours: ↑ and ↓ turn the wheel, and the time follows; Home and End turn it to its ends
    set('en-GB', { min: '09:00', max: '17:30', step: '900', value: '10:15' });
    assert.equal(key('ArrowLeft'), false);
    assert.equal(key('ArrowDown'), true);
    assert.deepEqual([open(), cursor(), field.getAttribute('aria-activedescendant'), calendar.querySelectorAll('.focus').map(marked => marked.id)],
        [true, '10', `${id}-hour-10`, [`${id}-hour`, `${id}-hour-10`]]);
    const walk = (...keys) => keys.map(name => (key(name), `${cursor()}=${native.value}`)).join(' ');
    assert.equal(walk('ArrowDown', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'End'), '11=11:15 10=10:15 09=09:15 09=09:15 17=17:15');
    // ← and → change wheel; a minute max rules out in this hour is passed over
    assert.equal(walk('ArrowRight', 'ArrowDown', 'ArrowDown', 'ArrowUp', 'Home', 'ArrowRight', 'ArrowLeft'), '15=17:15 30=17:30 30=17:30 15=17:15 00=17:00 00=17:00 17=17:00');
    assert.deepEqual(calendar.querySelectorAll('.focus').map(marked => marked.id), [`${id}-hour`, `${id}-hour-17`]);
    // typing takes them back, and the wheels follow the time typed
    type('16');
    assert.deepEqual([cursor(), open(), stands(), chosen(), native.value], [undefined, true, '16 00', '17 00', '17:00']);
    // Enter closes the picker instead of submitting; without a cursor it settles what is typed and lets the form go
    key('ArrowDown');
    assert.equal(key('Enter'), true);
    assert.deepEqual([native.value, open(), field.getAttribute('aria-activedescendant')], ['16:00', false, null]);
    type('1630');
    assert.equal(key('Enter'), false);
    assert.equal(native.value, '16:30');
    fire(field, 'click');
    assert.equal(key('Escape'), true);
    assert.equal(open(), false);

    // the wheels of an empty field stand on the time nearest now with nothing chosen, and Enter picks it
    const clear = wrap.querySelector(':scope > button[data-mtt-clear]');
    fire(clear, 'click');
    assert.deepEqual([native.value, field.value, clear.hidden], ['', '', true]);
    key('ArrowDown');
    assert.deepEqual([cursor(), stands(), chosen(), native.value], ['13', '13 15', '', '']);
    key('Enter');
    assert.equal(native.value, '13:15');
    // a wheel turned while its picker is closing gives nothing
    turn('hour', '09');
    assert.equal(native.value, '13:15');
    // now is the time in the nearest data-time-zone, with its daylight saving: Berlin keeps winter time in December
    fire(clear, 'click');
    wrap.setAttribute('data-time-zone', 'Europe/Berlin');
    key('ArrowDown');
    assert.deepEqual([cursor(), stands()], ['14', '14 15']);
    key('Escape');
    wrap.removeAttribute('data-time-zone');
    native.value = '13:15';
    globalThis.mtt.refresh(wrap);

    // text the field wrote itself is not read back: a value that says more than its text is kept, and nothing is reported
    set('en-GB', { value: '14:30:00' });
    seen.length = 0;
    fire(field, 'focusout');
    assert.equal(key('Enter'), false);
    assert.deepEqual([field.value, native.value, seen], ['14:30', '14:30:00', []]);
    // letters the locale writes between the digits name no half of the day
    const spaced = () => field.value.replace(/\s/g, ' ');
    set('fr-CA-u-hc-h12', { value: '14:30' }, 'fr-CA');
    assert.deepEqual([spaced(), reads('2 h 30 p.m.'), reads('2 h 30 min 15 s a.m.')], ['2 h 30 p.m.', '14:30', '02:30:15']);
    set('bg-u-hc-h12', {}, 'bg');
    assert.deepEqual([reads('2:30 ч. pm'), reads('2:30 ч.')], ['14:30', '02:30']);
    // a clock that writes midnight as 24 reads it so
    set('en-US-u-hc-h24', { value: '00:30' });
    assert.deepEqual([field.value, reads('24:15'), reads('0:20')], ['24:30', '00:15', '00:20']);

    // with the cursor on a value that can't be picked, Enter closes the picker and picks nothing
    set('en-US', { min: '09:00', max: '17:30', step: '900', value: '20:00' });
    key('ArrowDown');
    assert.deepEqual([cursor(), off('hour'), key('Enter'), open(), native.value], ['9', '9 10 11', true, false, '20:00']);
    // min, max and step that leave no time leave nothing to pick from, and the picker stays closed
    native.defaultValue = '18:00';
    set('en-GB', { max: '05:00', step: '43200', value: '18:00' });
    fire(field, 'click');
    key('ArrowDown');
    assert.deepEqual([open(), field.getAttribute('aria-expanded'), field.value], [false, 'false', '18:00']);
    native.defaultValue = '';
    // the parts of a second that min has are in every time picked
    set('en-GB', { min: '09:00:00.500', step: '1', value: '09:00:00.500' });
    fire(field, 'click');
    assert.deepEqual([field.value, option('second', '05').dateTime, option('minute', '30').dateTime], ['09:00:00', '09:00:05.500', '09:30:00.500']);
    fire(option('second', '05'), 'click');
    assert.deepEqual([native.value, option('minute', '30').dateTime], ['09:00:05.500', '09:30:05.500']);
    fire(field, 'focusout');

    // the browser's message about min or max names the bound the field's way, whichever clock the browser wrote it on
    native.validity = { rangeUnderflow: true };
    for (const [locale, bound] of [['en-GB', '09:00'], ['en-US', '9:00 AM']])
        for (const said of ['Value must be 9:00 AM or later.', 'Please select a value that is no earlier than 09:00.']) {
            native.validationMessage = said;
            set(locale, { min: '09:00', value: '08:00' });
            assert.equal(field.validationMessage.replace(/\s/g, ' '), said.replace(/9:00 AM|09:00/, bound));
        }
    native.validity = {};
    native.validationMessage = '';

    document.dispatchOn = realDispatch;
});

// Intl's own kinds stand in for themselves while `run` runs, to tell how many times each was made
function made (run, ...names) {
    const real = names.map(name => Intl[name]);
    let count = 0;
    for (const [at, name] of names.entries())
        Intl[name] = { [name]: class extends real[at] { constructor (...args) { super(...args); count++; } } }[name];
    try {
        run();
    } finally {
        for (const [at, name] of names.entries())
            Intl[name] = real[at];
    }
    return count;
}

// Every attribute written while `run` runs, as [tag, name, value before, value after]: text alone, as a failed
// assertion prints what it compared, and an element would print the whole document.
function writes (run) {
    const { setAttribute } = FakeElement.prototype;
    const log = [];
    FakeElement.prototype.setAttribute = function (name, value) {
        log.push([this.tagName, name, this.getAttribute(name), String(value)]);
        return setAttribute.call(this, name, value);
    };
    try {
        run();
    } finally {
        FakeElement.prototype.setAttribute = setAttribute;
    }
    return log;
}

test('Intl objects are kept for each kind, locale and options, and a page that goes through many starts over', async () => {
    const { code } = transformSync(readFileSync(new URL('../src/script/locale.ts', import.meta.url), 'utf8'), { loader: 'ts', format: 'esm' });
    const { intl } = await import(`data:text/javascript,${encodeURIComponent(code)}`);
    const format = digits => intl(Intl.NumberFormat, 'en', { maximumFractionDigits: digits });
    const first = format(0);
    assert.equal(made(() => {
        for (let digits = 1; digits < 64; digits++)
            format(digits);
    }, 'NumberFormat'), 63);
    // 64 kept: the first is still the one made
    assert.equal(format(0), first);
    // the 65th starts over, and the first is made anew
    assert.equal(made(() => format(64), 'NumberFormat'), 1);
    assert.notEqual(format(0), first);
});

test('Date field: the cursor moves by writing only what changes, and the days are told anew when what they say does', t => {
    t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-11T12:00Z') });
    document.body.replaceChildren();
    const native = el('input', { type: 'date', 'data-dropdown': '', value: '2026-12-15', min: '2026-12-03', max: '2027-01-20' });
    const form = el('form', { 'data-locale': 'en-GB', lang: 'en' }, [el('label', {}, [native])]);
    document.body.append(form);
    globalThis.mtt.refresh();
    const field = native.previousElementSibling;
    const table = document.getElementById(field.getAttribute('aria-controls'));
    const calendar = table.parentElement;
    const [prev, title, next] = calendar.children[0].children;
    const key = (key, init) => field.dispatchEvent(new FakeEvent('keydown', { bubbles: true, key, ...init }));
    const cells = () => table.querySelectorAll('td');
    const cell = day => cells().find(cell => cell.children[0].dateTime === day);
    const cursor = () => field.getAttribute('aria-activedescendant')?.slice(-10);
    const walk = (...keys) => keys.map(name => (key(...[].concat(name)), cursor()));
    const marked = () => calendar.querySelectorAll('.focus').map(time => time.dateTime);
    const days = (name, value = 'true') => cells().filter(cell => cell.getAttribute(name) === value).map(cell => cell.children[0].dateTime);
    // what the whole month says, which a move within it must leave as it is
    const told = () => cells().map(cell => ['id', 'role', 'aria-label', 'aria-selected', 'aria-disabled', 'aria-current'].map(name => cell.getAttribute(name)).join());

    key('ArrowDown');
    assert.deepEqual([cursor(), marked(), days('aria-selected')], ['2026-12-15', ['2026-12-15'], ['2026-12-15']]);
    assert.deepEqual(cells().map(cell => cell.id), cells().map(cell => `${table.id}-${cell.children[0].dateTime}`));
    const before = told();

    // within the month, the cursor's mark leaves one day for another and the field points at it: nothing else is written
    // and calendar.ts does not scan the picker for dated items
    let itemQueries = 0;
    const realQSA = calendar.querySelectorAll.bind(calendar);
    calendar.querySelectorAll = selector => (itemQueries++, realQSA(selector));
    let moved;
    try {
        moved = writes(() => key('ArrowRight'));
    } finally {
        calendar.querySelectorAll = realQSA;
    }
    assert.equal(itemQueries, 0);
    assert.deepEqual([cursor(), marked()], ['2026-12-16', ['2026-12-16']]);
    assert.deepEqual(moved, [['TIME', 'class', 'focus', ''], ['TIME', 'class', null, 'focus'], ['INPUT', 'aria-activedescendant', `${table.id}-2026-12-15`, `${table.id}-2026-12-16`]]);
    for (const step of ['ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'])
        assert.deepEqual(writes(() => key(step)).map(([, name]) => name), ['class', 'class', 'aria-activedescendant'], step);
    assert.deepEqual([cursor(), marked(), told()], ['2026-12-20', ['2026-12-20'], before]);
    // a cursor held where it is by min writes nothing at all
    assert.deepEqual(walk('PageUp', 'ArrowLeft'), ['2026-12-03', '2026-12-03']);
    assert.deepEqual(writes(() => key('ArrowUp')), []);
    assert.deepEqual([cursor(), marked(), told()], ['2026-12-03', ['2026-12-03'], before]);

    // no formatter is made on the way: each is kept for its locale and options
    assert.equal(made(() => walk('ArrowRight', 'ArrowDown', 'End', 'Home', 'ArrowUp', 'PageDown', 'PageUp'), 'DateTimeFormat', 'Locale', 'NumberFormat'), 0);
    assert.equal(cursor(), '2026-12-03');

    // over the end of a month the next one is drawn, and told in full: its days, the one chosen, those min and max leave out
    assert.deepEqual(walk('End', 'PageDown', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown'),
        ['2026-12-06', '2027-01-06', '2026-12-30', '2027-01-06', '2027-01-13', '2027-01-20', '2027-01-20']);
    assert.deepEqual([calendar.dataset.month, title.textContent, prev.getAttribute('aria-disabled'), next.getAttribute('aria-disabled')], ['2027-01', 'January 2027', 'false', 'true']);
    assert.deepEqual([marked(), days('aria-selected'), cells().length, days('aria-disabled', 'false').length], [['2027-01-20'], [], 42, 24]);
    assert.deepEqual(['id', 'role', 'aria-label', 'aria-disabled'].map(name => cell('2027-01-21').getAttribute(name)), [`${table.id}-2027-01-21`, 'gridcell', 'Thursday, 21 January 2027', 'true']);
    // and back over it, day by day: 31 December is the last cell of its week, 1 January the first of the next month's
    key('PageUp');
    assert.deepEqual(walk('End', 'ArrowDown', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight'),
        ['2026-12-20', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01']);
    assert.deepEqual([calendar.dataset.month, marked(), cell('2026-12-31').getAttribute('aria-label')], ['2027-01', ['2027-01-01'], 'Thursday, 31 December 2026']);
    assert.deepEqual(walk('ArrowLeft'), ['2026-12-31']);
    assert.deepEqual([calendar.dataset.month, title.textContent, marked(), days('aria-selected'), told()], ['2026-12', 'December 2026', ['2026-12-31'], ['2026-12-15'], before]);

    // min, max and the value may change under an open picker: the next move tells the days anew
    native.min = '2026-12-10';
    assert.deepEqual([walk('ArrowUp'), days('aria-disabled', 'false').length, cell('2026-12-09').getAttribute('aria-disabled'), prev.getAttribute('aria-disabled')],
        [['2026-12-24'], 32, 'true', 'true']);
    native.max = '2026-12-28';
    assert.deepEqual([walk('ArrowDown', 'ArrowLeft'), days('aria-disabled', 'false').length, next.getAttribute('aria-disabled')], [['2026-12-28', '2026-12-27'], 19, 'true']);
    native.removeAttribute('min');
    native.removeAttribute('max');
    native.value = '2026-12-24';
    assert.deepEqual([walk('ArrowLeft'), days('aria-selected'), days('aria-disabled')], [['2026-12-26'], ['2026-12-24'], []]);
    // what a change leaves as it was is not written again: a new value writes the day it leaves and the one it takes
    native.value = '2026-12-23';
    assert.deepEqual(writes(() => key('ArrowLeft')).filter(([, name]) => name !== 'class' && name !== 'aria-activedescendant'),
        [['TD', 'aria-selected', 'false', 'true'], ['TD', 'aria-selected', 'true', 'false']]);
    native.value = '2026-12-24';
    key('ArrowRight');
    // so may the words and the conventions: lang names the days, data-locale starts the week
    form.setAttribute('lang', 'de');
    assert.deepEqual([walk('ArrowLeft'), title.textContent, cell('2026-12-25').getAttribute('aria-label'), next.getAttribute('aria-label')],
        [['2026-12-25'], 'Dezember 2026', 'Freitag, 25. Dezember 2026', 'Januar 2027']);
    assert.deepEqual([cells()[0].children[0].dateTime, walk('Home')], ['2026-11-30', ['2026-12-21']]);
    form.setAttribute('data-locale', 'en-US');
    assert.deepEqual([walk('Home'), cells()[0].children[0].dateTime, marked(), cell('2026-12-20').id], [['2026-12-20'], '2026-11-29', ['2026-12-20'], `${table.id}-2026-12-20`]);
    form.setAttribute('data-locale', 'en-GB-u-fw-sat');
    assert.deepEqual([walk('Home', 'End'), cells()[0].children[0].dateTime], [['2026-12-19', '2026-12-25'], '2026-11-28']);
    form.setAttribute('lang', 'en');
    form.setAttribute('data-locale', 'en-GB');

    // a month is held to the end of a shorter one, a leap year's February included
    native.value = '2027-12-31';
    globalThis.mtt.refresh(native);
    key('Escape');
    key('ArrowDown');
    assert.deepEqual(walk('PageDown', 'PageDown', 'PageDown', ['PageDown', { shiftKey: true }], 'PageUp', 'ArrowRight', 'ArrowRight'),
        ['2028-01-31', '2028-02-29', '2028-03-29', '2029-03-29', '2029-02-28', '2029-03-01', '2029-03-02']);
    assert.deepEqual([calendar.dataset.month, marked(), days('aria-selected')], ['2029-03', ['2029-03-02'], []]);

    // today moves on at midnight, and the days are then told anew with it
    native.value = '2026-12-15';
    globalThis.mtt.refresh(native);
    key('Escape');
    key('ArrowDown');
    assert.deepEqual([days('aria-current', 'date'), days('aria-selected')], [['2026-12-11'], ['2026-12-15']]);
    t.mock.timers.setTime(Date.parse('2026-12-12T00:01Z'));
    assert.deepEqual([walk('ArrowRight'), days('aria-current', 'date'), days('aria-selected'), marked(), cell('2026-12-16').getAttribute('aria-label')],
        [['2026-12-16'], ['2026-12-12'], ['2026-12-15'], ['2026-12-16'], 'Wednesday, 16 December 2026']);
    // in the nearest data-time-zone, whichever was asked last; one Intl does not know counts as none
    const today = zone => {
        form.setAttribute('data-time-zone', zone);
        key('ArrowLeft');
        return days('aria-current', 'date').join();
    };
    t.mock.timers.setTime(Date.parse('2026-12-12T15:30Z'));
    assert.deepEqual(['Asia/Tokyo', 'America/Los_Angeles', 'Pacific/Kiritimati', 'Asia/Tokyo', 'Mars/Phobos', ''].map(today),
        ['2026-12-13', '2026-12-12', '2026-12-13', '2026-12-13', '2026-12-12', '2026-12-12']);
    form.removeAttribute('data-time-zone');
    key('Escape');
});

test('Time field: the wheels list what min, max and step leave, on any clock, and a move writes only what changes', t => {
    t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-11T13:20Z') });
    document.body.replaceChildren();
    const native = el('input', { type: 'time', 'data-dropdown': '', value: '14:30' });
    const wrap = el('label', { 'data-locale': 'en-GB', lang: 'en' }, [native]);
    document.body.append(wrap);
    globalThis.mtt.refresh();
    const field = native.previousElementSibling;
    const calendar = wrap.nextElementSibling;
    const id = field.id.replace('-field', '');
    const fire = (target, type, init) => target.dispatchEvent(new FakeEvent(type, { bubbles: true, ...init }));
    const key = name => fire(field, 'keydown', { key: name });
    const set = (locale, attributes = {}) => {
        wrap.setAttribute('data-locale', locale);
        for (const name of ['min', 'max', 'step'])
            if (name in attributes)
                native.setAttribute(name, attributes[name]);
            else
                native.removeAttribute(name);
        native.defaultValue = attributes.written ?? '';
        native.value = attributes.value ?? '';
        globalThis.mtt.refresh(native);
        fire(field, 'focusout');
        fire(field, 'click');
    };
    const wheel = name => calendar.children[0].children.find(list => list.id === `${id}-${name}`);
    const texts = name => wheel(name)?.children.map(option => option.textContent).join(' ');
    // the values a wheel lists, by number: its options' ids end with them
    const listed = name => wheel(name)?.children.map(option => Number(option.id.split('-').pop())) ?? null;
    const off = name => wheel(name).children.filter(option => option.getAttribute('aria-disabled') === 'true').map(option => option.textContent).join(' ');
    const chosen = () => calendar.querySelectorAll('[aria-selected=true]').map(option => option.textContent).join(' ');
    const stands = () => calendar.children[0].children.map(list => list.children[list.scrollTop / 40]?.textContent).join(' ');
    const cursor = () => document.getElementById(field.getAttribute('aria-activedescendant'))?.textContent;
    const walk = (...keys) => keys.map(name => (key(name), `${cursor()}=${native.value}`)).join(' ');

    // What an input takes, reckoned the long way: each time, in seconds, a whole number of steps from min, else from
    // the value it was written with, that is within min and max, over midnight when min is the later. Any step is
    // reckoned by the minute, which is as far as its wheels go. The cases are few times each, a day of minutes at most.
    const seconds = time => time ? time.split(':').reduce((sum, part) => sum * 60 + Number(part), 0) * (time.length < 6 ? 60 : 1) : NaN;
    const expected = ({ min, max, step = '60', written }, halves) => {
        const [low, high, from] = [min, max, written].map(seconds);
        const by = step === 'any' ? 60 : Number(step);
        const base = isNaN(low) ? from || 0 : low;
        const found = { dayPeriod: new Set(), hour: new Set(), minute: new Set(), second: new Set() };
        for (const [start, end] of low > high ? [[0, high], [low, 86399]] : [[low || 0, isNaN(high) ? 86399 : high]]) {
            assert.ok((end - start) / by <= 1440, 'a case of few times');
            for (let at = base + Math.ceil((start - base) / by) * by; at <= end; at += by) {
                found.dayPeriod.add(Math.floor(at / 43200));
                found.hour.add(Math.floor(at / 3600) % (halves ? 12 : 24));
                found.minute.add(Math.floor(at / 60) % 60);
                found.second.add(at % 60);
            }
        }
        return Object.fromEntries(Object.entries(found).map(([name, parts]) => [name, [...parts].sort((a, b) => a - b)]));
    };
    const cases = [
        // steps that divide neither a minute nor an hour, from midnight, from min and from the value written
        { step: '7', max: '02:00' }, { step: '7', min: '09:00:03', max: '09:02:00' }, { step: '13', min: '23:59:00' }, { step: '2', min: '10:00', max: '10:30' }, { step: '90' },
        { step: '420' }, { step: '420', min: '09:10', max: '17:00' }, { step: '5400' }, { step: '5400', written: '10:07' }, { step: '2520', min: '00:07' },
        { step: '600', written: '10:07' }, { step: '61' }, { step: '3601', max: '06:00' }, { step: '43200', min: '05:30' }, { step: '86400', min: '13:13:13' },
        // min and max: a stretch within a minute, one over midnight, a single time, and none at all on the step
        { min: '09:30', max: '09:30' }, { min: '22:00', max: '02:00', step: '1800' }, { min: '23:59:50', max: '00:00:10', step: '1' },
        { min: '13:05', max: '13:50', step: '900' }, { min: '11:59:58', max: '12:00:01', step: '1' }, { min: '18:00', max: '05:00', step: '43200' },
        { max: '11:59' }, { min: '12:00' }, { step: 'any', min: '10:10', max: '10:20' }, { step: 'any' }, {}
    ];
    for (const [locale, halves] of [['en-GB', false], ['en-US', true], ['en-US-u-hc-h23', false], ['ja-JP-u-hc-h11', true]])
        for (const attributes of cases) {
            set(locale, attributes);
            const wants = expected(attributes, halves);
            const said = JSON.stringify([locale, attributes]);
            // nothing to pick from leaves the picker closed
            assert.equal(calendar.matches(':popover-open'), wants.hour.length > 0, said);
            if (!wants.hour.length)
                continue;
            assert.deepEqual([listed('hour'), listed('minute')], [wants.hour, wants.minute], said);
            assert.deepEqual(listed('dayPeriod'), halves ? wants.dayPeriod : null, said);
            // seconds have a wheel where the step asks for them
            assert.deepEqual(listed('second'), Number(attributes.step) % 60 || seconds(attributes.min) % 60 ? wants.second : null, said);
            // an empty field's wheels stand on a time the input takes, each on a value it lists, with none chosen
            assert.equal(chosen(), '', said);
            assert.ok(calendar.children[0].children.every(list => list.scrollTop / 40 < list.children.length), said);
        }

    // the hours of each clock: 12 leads a clock that has it, midnight is 24 on one that writes it so, and 0 where it is 0
    const hours = locale => (set(locale, { value: '00:30' }), [texts('hour'), chosen(), field.value.replace(/\s/g, ' ')]);
    assert.deepEqual(hours('en-US'), ['12 1 2 3 4 5 6 7 8 9 10 11', '12 30 AM', '12:30 AM']);
    assert.deepEqual(hours('en-US-u-hc-h11'), ['0 1 2 3 4 5 6 7 8 9 10 11', '0 30 AM', '0:30 AM']);
    assert.deepEqual(hours('en-US-u-hc-h23'), ['00 01 02 03 04 05 06 07 08 09 10 11 12 13 14 15 16 17 18 19 20 21 22 23', '00 30', '00:30']);
    assert.deepEqual(hours('en-US-u-hc-h24'), ['24 01 02 03 04 05 06 07 08 09 10 11 12 13 14 15 16 17 18 19 20 21 22 23', '24 30', '24:30']);
    assert.deepEqual(hours('de'), ['00 01 02 03 04 05 06 07 08 09 10 11 12 13 14 15 16 17 18 19 20 21 22 23', '00 30', '00:30']);
    // only the half of the day that min and max leave
    set('en-US', { min: '13:00', max: '15:30', step: '1800', value: '14:00' });
    assert.deepEqual([texts('hour'), texts('minute'), texts('dayPeriod'), chosen()], ['1 2 3', '00 30', 'PM', '2 00 PM']);

    // over midnight by the keyboard: the wheel runs in the order of its values, and an hour moves the minutes max rules out
    set('en-GB', { min: '22:00', max: '02:00', step: '1800', value: '23:30' });
    key('ArrowDown');
    assert.deepEqual([texts('hour'), cursor(), off('minute')], ['00 01 02 22 23', '23', '']);
    assert.equal(walk('ArrowDown', 'ArrowUp', 'Home', 'ArrowDown', 'ArrowDown', 'ArrowRight', 'ArrowDown', 'End', 'ArrowLeft', 'ArrowUp'),
        '23=23:30 22=22:30 00=00:30 01=01:30 02=02:00 00=02:00 00=02:00 00=02:00 02=02:00 01=01:00');
    assert.deepEqual([off('minute'), stands(), chosen()], ['', '01 00', '01 00']);
    // a step that divides no minute: the seconds an hour and a minute leave, and those they don't, which the arrows pass over
    set('en-GB', { step: '7', min: '09:00:03', max: '09:02:00', value: '09:00:10' });
    assert.deepEqual([texts('hour'), texts('minute'), texts('second'), off('second')], ['09', '00 01', '03 06 10 13 17 20 24 27 31 34 38 41 45 48 52 55 59', '06 13 20 27 34 41 48 55']);
    key('ArrowDown');
    assert.equal(walk('ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'End', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Home'),
        '00=09:00:10 10=09:00:10 17=09:00:17 10=09:00:10 03=09:00:03 03=09:00:03 59=09:00:59 00=09:00:59 01=09:01:55 55=09:01:55 06=09:01:06');
    key('Escape');

    // the wheels of a step of a second are listed without trying every second of the day, each time of them (counted
    // as the times time.ts's reach() rounds up to a step)
    const { ceil } = Math;
    let rounded = 0;
    Math.ceil = value => (rounded++, ceil(value));
    try {
        for (const attributes of [{ step: '1', value: '14:30:15' }, { step: '2', value: '14:30:16' }, { step: 'any', value: '14:30:15' }, { step: '7', min: '00:00:01', value: '14:30:15' }]) {
            set('en-US', attributes);
            key('ArrowDown');
            key('ArrowDown');
        }
    } finally {
        Math.ceil = ceil;
    }
    assert.ok(rounded < 4000, `${rounded} times rounded`);
    set('en-US', { step: '1', value: '14:30:15' });
    assert.deepEqual([calendar.children[0].children.map(list => list.children.length), chosen()], [[12, 60, 60, 2], '2 30 15 PM']);
    set('en-GB', { step: '2', value: '14:30:16' });
    assert.deepEqual([calendar.children[0].children.map(list => list.children.length), texts('second').slice(0, 11), chosen()], [[24, 60, 30], '00 02 04 06', '14 30 16']);

    // A move from wheel to wheel marks the cursor and nothing else; a turn writes the times that follow from it, and no
    // attribute with the value it had. No formatter is made on the way, and wheel labels are not reformatted when the
    // wheels themselves stay.
    set('en-US', { step: '1', value: '14:30:15', min: '09:00', max: '17:30' });
    key('ArrowDown');
    let aside, turned, formatted = 0;
    const { formatToParts } = Intl.DateTimeFormat.prototype;
    Intl.DateTimeFormat.prototype.formatToParts = function (...args) {
        formatted++;
        return formatToParts.apply(this, args);
    };
    let formats;
    try {
        formats = made(() => {
            aside = writes(() => walk('ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft'));
            turned = writes(() => assert.equal(walk('ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowDown', 'ArrowLeft', 'ArrowDown', 'End'), '14=14:30:14 15=14:30:15 30=14:30:15 31=14:31:15 2=14:31:15 3=15:31:15 5=17:30'));
        }, 'DateTimeFormat', 'DisplayNames');
    } finally {
        Intl.DateTimeFormat.prototype.formatToParts = formatToParts;
    }
    assert.ok(formatted < 80, `${formatted} formatToParts calls across 11 keys (not 134 per key)`);
    assert.deepEqual([...new Set(aside.map(([, name]) => name))], ['class', 'aria-activedescendant']);
    // (the fake DOM writes a class it takes away, there or not)
    assert.deepEqual(turned.filter(([, name, was, value]) => was === value && name !== 'class'), []);
    assert.deepEqual([...new Set(turned.map(([, name]) => name))].sort(), ['aria-activedescendant', 'aria-disabled', 'aria-selected', 'class', 'datetime']);
    assert.deepEqual([formats, chosen(), stands(), off('minute')], [0, '5 30 00 PM', '5 30 00 PM', '31 32 33 34 35 36 37 38 39 40 41 42 43 44 45 46 47 48 49 50 51 52 53 54 55 56 57 58 59']);

    // every wheel is written before any is measured, and measured before any is turned: one layout a draw
    const order = [];
    const { scrollTo, setAttribute } = FakeElement.prototype;
    for (const option of calendar.querySelectorAll('[role=option]'))
        Object.defineProperty(option, 'offsetTop', { configurable: true, get: () => (order.push('measure'), option.parentNode.children.indexOf(option) * 40) });
    FakeElement.prototype.scrollTo = function (to) { order.push('turn'); return scrollTo.call(this, to); };
    FakeElement.prototype.setAttribute = function (name, value) {
        if (calendar.contains(this) && name !== 'class' && name !== 'id')
            order.push('write');
        return setAttribute.call(this, name, value);
    };
    try {
        key('ArrowUp');
    } finally {
        Object.assign(FakeElement.prototype, { scrollTo, setAttribute });
    }
    assert.equal(native.value, '16:30');
    assert.match(order.join(' '), /^(write )+(measure ){8}turn turn turn turn$/);

    // the clock and the words may change under an open picker: the next draw makes the wheels anew, from the same value
    const drawn = () => (fire(field, 'click'), [calendar.children[0].children.map(list => list.getAttribute('aria-label')).join(' '), chosen(), stands()]);
    key('Escape');
    assert.deepEqual(drawn(), ['hour minute second AM/PM', '4 30 00 PM', '4 30 00 PM']);
    wrap.setAttribute('data-locale', 'en-GB');
    assert.deepEqual(drawn(), ['hour minute second', '16 30 00', '16 30 00']);
    wrap.setAttribute('lang', 'de');
    assert.deepEqual([drawn(), calendar.lang], [['Stunde Minute Sekunde', '16 30 00', '16 30 00'], 'de']);
    wrap.setAttribute('data-locale', 'ko');
    assert.deepEqual([drawn(), calendar.children[0].children.map(list => list.id.slice(id.length + 1))], [['Tageshälfte Stunde Minute Sekunde', 'PM 4 30 00', 'PM 4 30 00'], ['dayPeriod', 'hour', 'minute', 'second']]);
    // so may min, max and step: the value they leave out is chosen on no wheel that has no place for it
    native.setAttribute('step', '1800');
    native.setAttribute('max', '15:30');
    assert.deepEqual([drawn(), texts('hour'), texts('minute')], [['Tageshälfte Stunde Minute', 'PM 30', 'PM 3 30'], '12 1 2 3 9 10 11', '00 30']);
    key('Escape');
});

test('Date and time field: input[type=datetime-local][data-dropdown] picks a day from a month and its time on wheels', t => {
    t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-11T13:20Z') });
    document.body.replaceChildren();
    const native = el('input', { type: 'datetime-local', 'data-dropdown': '', 'data-clear': '', value: '2026-12-25T14:30' });
    const wrap = el('label', { 'data-locale': 'en-GB', 'data-time-zone': 'UTC', lang: 'en' }, [native]);
    document.body.append(wrap);
    globalThis.mtt.refresh();
    const [lead, field] = wrap.children;
    const calendar = wrap.nextElementSibling;
    const [header, table, box] = calendar.children;
    const id = table.id;
    const seen = [];
    const realDispatch = document.dispatchOn.bind(document);
    document.dispatchOn = (target, event) => {
        if (target === native)
            seen.push(event.type);
        return realDispatch(target, event);
    };
    const fire = (target, type, init) => {
        const event = new FakeEvent(type, { bubbles: true, ...init });
        target.dispatchEvent(event);
        return event;
    };
    const key = name => fire(field, 'keydown', { key: name }).defaultPrevented;
    const set = (attributes = {}, locale = 'en-GB') => {
        fire(field, 'focusout');
        wrap.setAttribute('data-locale', locale);
        for (const name of ['min', 'max', 'step'])
            if (name in attributes)
                native.setAttribute(name, attributes[name]);
            else
                native.removeAttribute(name);
        native.defaultValue = attributes.written ?? '';
        native.value = attributes.value ?? '';
        globalThis.mtt.refresh(native);
    };
    const enter = text => {
        field.value = text;
        fire(field, 'focusout');
        return native.value;
    };
    const open = () => calendar.matches(':popover-open');
    const cell = day => document.getElementById(`${id}-${day}`);
    const gives = day => cell(day).getAttribute('aria-disabled') === 'true' ? null : cell(day).children[0].dateTime;
    const wheel = name => box.children.find(list => list.id === `${id}-${name}`);
    const listed = name => wheel(name)?.children.map(option => Number(option.id.split('-').pop())) ?? null;
    const stands = () => box.children.map(list => list.children[list.scrollTop / 40]?.textContent).join(' ');
    const chosen = () => calendar.querySelectorAll('[aria-selected=true]').map(option => option.textContent).join(' ');
    const cursor = () => field.getAttribute('aria-activedescendant')?.slice(id.length + 1);

    // one field for both, written as their own fields write them; the month stands before the wheels
    assert.deepEqual([lead.className, field.value, field.placeholder, field.inputMode, field.getAttribute('aria-haspopup')],
        ['icon i-calendar', '25/12/2026 14:30', 'day/mo/yr hr:min', 'numeric', 'grid']);
    assert.deepEqual([header.tagName, table.tagName, box.tagName, box.children.length], ['HEADER', 'TABLE', 'DIV', 0]);
    set({ value: '2026-12-25T14:30' }, 'en-US');
    assert.deepEqual([field.value, field.placeholder, field.inputMode], ['12/25/2026 2:30 PM', 'mo/day/yr hr:min AM/PM', 'text']);

    // typed: a date and then a time, in one run of digits too; a date alone keeps the time
    set({ value: '2026-12-25T14:30' });
    for (const [text, value] of [
        ['24/12/2026 09:15', '2026-12-24T09:15'], ['1.2.27, 9p', '2027-02-01T21:00'], ['2026-12-31T23:59', '2026-12-31T23:59'], ['2026-12-31 8:05:07', '2026-12-31T08:05:07'],
        ['251220261430', '2026-12-25T14:30'], ['2612261545', '2026-12-26T15:45'], ['27122026 930', '2026-12-27T09:30'], ['28/12/2026', '2026-12-28T09:30'], ['29122026', '2026-12-29T09:30'],
        // what names no date and time gives way to the value: no year, a time out of the day, a day out of the month
        ['25/12 14:30', '2026-12-29T09:30'], ['25/12 14.05', '2026-12-29T09:30'], ['25/12/2026 25:00', '2026-12-29T09:30'], ['31/02/2026 10:00', '2026-12-29T09:30'], ['14:30', '2026-12-29T09:30'], ['soon', '2026-12-29T09:30'],
        ['', '']
    ])
        assert.equal(enter(text), value, text);
    // with no value a date takes the time nearest now, as far as min lets it
    assert.equal(enter('28/12/2026'), '2026-12-28T13:20');
    set({ min: '2026-12-28T15:00', step: '900' });
    assert.equal(enter('28/12/2026'), '2026-12-28T15:00');
    // what the locale writes after a date is no part of the time
    set({ value: '2026-12-25T14:30' }, 'ko-KR');
    assert.deepEqual([enter(`${field.value} `), field.value], ['2026-12-25T14:30', '2026. 12. 25. PM 2:30']);

    // an empty field shows today and now, and chooses neither
    set();
    fire(field, 'click');
    assert.deepEqual([open(), calendar.dataset.month, stands(), chosen(), cursor()], [true, '2026-12', '13 20', '', undefined]);
    assert.equal(field.getAttribute('aria-controls'), [id, `${id}-hour`, `${id}-minute`].join(' '));
    // a day takes that time, and the calendar stays open for another, on the month it shows
    seen.length = 0;
    fire(cell('2027-01-02'), 'click');
    assert.deepEqual([native.value, open(), calendar.dataset.month, chosen(), seen.splice(0)], ['2027-01-02T13:20', true, '2026-12', '2 13 20', ['input', 'change']]);
    // a wheel turned first takes today, and brings its month back
    set();
    fire(field, 'click');
    fire(header.children[2], 'click');
    fire(header.children[2], 'click');
    assert.deepEqual([calendar.dataset.month, stands()], ['2027-02', '13 20']);
    fire(document.getElementById(`${id}-hour-9`), 'click');
    assert.deepEqual([native.value, calendar.dataset.month, chosen()], ['2026-12-11T09:20', '2026-12', '11 09 20']);
    // the calendar follows what is typed
    field.value = '05/03/2027 7:45';
    fire(field, 'input');
    assert.deepEqual([native.value, calendar.dataset.month, stands(), gives('2027-03-08')], ['2026-12-11T09:20', '2027-03', '07 45', '2027-03-08T07:45']);

    // by the keyboard: the days, Enter to the hours, the wheels, and back to the day by the arrow that leads there
    set({ value: '2026-12-25T14:30' });
    seen.length = 0;
    const walk = (...keys) => keys.map(name => (assert.ok(key(name), name), cursor()));
    assert.deepEqual(walk('ArrowDown', 'ArrowRight', 'ArrowDown', 'Enter'), ['2026-12-25', '2026-12-26', '2027-01-02', 'hour-14']);
    assert.deepEqual([native.value, open(), seen], ['2027-01-02T14:30', true, ['input', 'change']]);
    assert.deepEqual(walk('ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft'), ['hour-15', 'minute-30', 'minute-29', 'hour-15', '2027-01-02', '2027-01-01']);
    assert.deepEqual([native.value, open()], ['2027-01-02T15:29', true]);
    assert.deepEqual(walk('ArrowRight', 'Enter', 'Enter'), ['2027-01-02', 'hour-15', undefined]);
    assert.deepEqual([native.value, open()], ['2027-01-02T15:29', false]);

    // the first and the last day have a part of their times: a day picked moves the time into it
    set({ value: '2026-12-10T20:30', min: '2026-12-09T09:00', max: '2026-12-11T17:30', step: '1800' });
    fire(field, 'click');
    assert.deepEqual(['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12'].map(gives), [null, '2026-12-09T20:30', '2026-12-10T20:30', '2026-12-11T17:30', null]);
    assert.equal(listed('hour').length, 24);
    fire(cell('2026-12-11'), 'click');
    assert.deepEqual([native.value, listed('hour').at(-1), stands()], ['2026-12-11T17:30', 17, '17 30']);
    fire(cell('2026-12-09'), 'click');
    assert.deepEqual([native.value, listed('hour')[0]], ['2026-12-09T17:30', 9]);
    // an empty field opens on the day nearest today, and one with nothing to take stays closed
    set({ min: '2027-03-05T10:00' });
    fire(field, 'click');
    assert.deepEqual([calendar.dataset.month, stands()], ['2027-03', '10 00']);
    set({ min: '2027-03-05T10:00', max: '2027-03-04T10:00' });
    fire(field, 'click');
    assert.equal(open(), false);

    // A step is reckoned from min, else from the value written, else from 1970, over any number of days and before 1970
    // too: what each day and its wheels give is what a count of the steps one by one gives
    for (const { from, to, ...attributes } of [
        { from: '2026-12-01', to: '2026-12-31', step: '25200', min: '2026-12-02T05:10' }, { from: '2026-12-01', to: '2026-12-31', step: '172800', min: '2026-12-02T05:10', max: '2026-12-20T00:00' },
        { from: '1969-12-01', to: '1969-12-31', step: '25200', written: '1970-01-03T01:30' }, { from: '1955-03-01', to: '1955-03-31', step: '5400' }, { from: '2026-12-01', to: '2026-12-31', step: '604800' }
    ]) {
        const [low, high, written] = [attributes.min, attributes.max, attributes.written].map(value => value ? Date.parse(`${value}Z`) : NaN);
        const by = Number(attributes.step) * 1000;
        const base = isNaN(low) ? written || 0 : low;
        const times = {};
        const [start, end] = [Date.parse(`${from}T00:00Z`), Date.parse(`${to}T23:59Z`)];
        for (let at = base + Math.ceil((start - base) / by) * by; at <= end; at += by)
            if (!(at < low || at > high))
                (times[new Date(at).toISOString().slice(0, 10)] ??= []).push(new Date(at).toISOString().slice(0, 16));
        set({ ...attributes, value: Object.values(times)[1][0] });
        fire(field, 'click');
        for (let day = start; day <= end; day += 864e5) {
            const name = new Date(day).toISOString().slice(0, 10);
            const said = JSON.stringify([attributes, name]);
            assert.equal(times[name]?.includes(gives(name)) ?? gives(name) === null, true, said);
        }
        for (const [day, taken] of Object.entries(times)) {
            fire(cell(day), 'click');
            assert.deepEqual(listed('hour'), [...new Set(taken.map(time => Number(time.slice(11, 13))))], `${JSON.stringify(attributes)} ${day}`);
        }
    }

    // a move of the cursor writes no cell anew
    set({ value: '2026-12-15T14:30' });
    key('ArrowDown');
    const writes = [];
    const realSet = FakeElement.prototype.setAttribute;
    FakeElement.prototype.setAttribute = function (name, value) {
        if (calendar.contains(this) && name !== 'class')
            writes.push(name);
        return realSet.call(this, name, value);
    };
    try {
        key('ArrowRight');
    } finally {
        FakeElement.prototype.setAttribute = realSet;
    }
    assert.deepEqual([cursor(), writes], ['2026-12-16', []]);

    // a wheel by ten values, and by one for a notch of a mouse's wheel, however far that would scroll it
    set({ value: '2026-12-25T14:30' });
    assert.deepEqual(walk('ArrowDown', 'Enter', 'ArrowRight', 'PageDown', 'PageDown', 'PageDown', 'PageUp', 'Home', 'PageUp'),
        ['2026-12-25', 'hour-14', 'minute-30', 'minute-40', 'minute-50', 'minute-59', 'minute-49', 'minute-0', 'minute-0']);
    const hours = wheel('hour');
    for (const [deltaY, by, prevented] of [[120, 40, true], [-53, -40, true], [20, 0, false]]) {
        const before = hours.scrollTop;
        const event = fire(hours, 'wheel', { deltaY, cancelable: true });
        assert.deepEqual([hours.scrollTop - before, event.defaultPrevented], [by, prevented], `${deltaY}`);
    }
    key('Escape');

    // a refresh brings an open calendar up to date, and closes it where nothing can be picked
    set({ value: '2026-12-25T14:30' });
    fire(field, 'click');
    native.setAttribute('min', '2026-12-20T10:00');
    native.value = '2026-12-22T11:15';
    globalThis.mtt.refresh();
    assert.deepEqual([gives('2026-12-10'), chosen(), stands(), field.value], [null, '22 11 15', '11 15', '22/12/2026 11:15']);
    native.disabled = true;
    globalThis.mtt.refresh();
    assert.equal(open(), false);
    native.disabled = false;

    // cleared, it closes
    globalThis.mtt.refresh();
    fire(wrap.querySelector('button[data-mtt-clear]'), 'click');
    assert.deepEqual([native.value, field.value, open()], ['', '', false]);
    document.dispatchOn = realDispatch;
});

test('A blurred window or a hidden tab closes the dropdowns of every kind, and leaves the drawer and hints open', () => {
    document.body.replaceChildren();
    const date = el('input', { type: 'date', 'data-dropdown': '', value: '2026-12-25' });
    const time = el('input', { type: 'time', 'data-dropdown': '', value: '14:30' });
    const select = el('select', { 'data-dropdown': '' }, [el('option', { value: 'a' }, ['A']), el('option', { value: 'b' }, ['B'])]);
    const picker = el('button', { class: 'picker', popovertarget: 'blur-swatches' });
    const swatches = el('div', { class: 'swatches', id: 'blur-swatches', popover: '' }, [el('input', { type: 'radio', value: '1', checked: true })]);
    const opener = el('button', { popovertarget: 'blur-menu' });
    const menu = el('menu', { id: 'blur-menu', popover: '' }, [el('li', {}, [el('button')])]);
    const toggle = el('button');
    const drawer = el('aside', { popover: '' });
    const asker = el('button');
    const hint = el('div', { popover: 'hint' });
    document.body.append(el('label', {}, [date]), el('label', {}, [time]), el('label', {}, [select]), el('label', {}, [picker]), swatches,
        opener, menu, el('div', { class: 'app' }, [toggle, drawer]), asker, hint);
    globalThis.mtt.refresh();
    const fields = document.body.querySelectorAll('input[role=combobox]');
    assert.equal(fields.length, 3);
    // each field's popup goes after its label
    const popups = fields.map(field => field.parentElement.nextElementSibling);
    assert.deepEqual(popups.map(popup => popup.matches('.calendar[popover], [role=listbox][popover]')), [true, true, true]);

    for (const hide of [() => windowEvent('blur'), () => { document.hidden = true; document.dispatchOn(document, new FakeEvent('visibilitychange')); }]) {
        for (const [index, field] of fields.entries())
            popups[index].showPopover({ source: field });
        swatches.showPopover({ source: picker });
        menu.showPopover({ source: opener });
        drawer.showPopover({ source: toggle });
        hint.showPopover({ source: asker });
        assert.deepEqual(popups.map(popup => popup._popoverOpen), [true, true, true]);
        hide();
        document.hidden = false;
        assert.deepEqual([...popups, swatches, menu, drawer, hint].map(popover => popover._popoverOpen), [false, false, false, false, false, true, true]);
        assert.deepEqual([...fields, picker].map(trigger => trigger.getAttribute('aria-expanded')), ['false', 'false', 'false', 'false']);
        drawer.hidePopover();
        hint.hidePopover();
    }
});

test('Guards share one observer of each kind, watch states from the first, and a box seen gone closes only its own popover', () => {
    document.body.replaceChildren();
    // the popovers earlier tests left guarded are seen gone, so that none is guarded
    for (const [element, seen] of [...resizers])
        seen([{ target: element }]);
    const made = { IntersectionObserver: 0, ResizeObserver: 0 };
    const kept = { ...globalThis };
    for (const name of Object.keys(made))
        globalThis[name] = class extends kept[name] {
            constructor (callback) {
                super(callback);
                made[name]++;
            }
        };
    // states are watched by a MutationObserver: the stub shared with IntersectionObserver
    const { observe, disconnect } = kept.MutationObserver.prototype;
    let states = 0, stopped = 0, watcher;
    kept.MutationObserver.prototype.observe = function (target, ...rest) {
        if (target === document)
            (states++, watcher = this);
        return observe.call(this, target, ...rest);
    };
    kept.MutationObserver.prototype.disconnect = function () {
        if (this === watcher)
            stopped++;
        return disconnect.call(this);
    };
    try {
        const pairs = [1, 2, 3].map(n => {
            const opener = el('button', { popovertarget: `shared-${n}` });
            const menu = el('menu', { id: `shared-${n}`, popover: '' }, [el('li', {}, [el('button')])]);
            document.body.append(opener, menu);
            return [opener, menu];
        });
        for (const [opener, menu] of pairs)
            menu.showPopover({ source: opener });
        assert.deepEqual(made, { IntersectionObserver: 0, ResizeObserver: 0 });
        // no guard was left from before: the first of the three starts watching states, the others share it
        assert.equal(states, 1);

        // one callback for every element; an invoker seen disabled closes its own menu alone
        const [[first, firstMenu], [second, secondMenu]] = pairs;
        assert.equal(resizers.get(first), resizers.get(secondMenu));
        first.disabled = true;
        resizers.get(first)([{ target: first }, { target: secondMenu }]);
        assert.deepEqual(pairs.map(([, menu]) => menu._popoverOpen), [false, true, true]);
        assert.equal(resizers.has(first), false);
        assert.equal(resizers.has(second), true);
        for (const [, menu] of pairs)
            menu.hidePopover();
        assert.deepEqual([first, firstMenu, second, secondMenu].map(element => resizers.has(element)), [false, false, false, false]);
        // the last gone stops watching, and the next first starts again
        assert.equal(stopped, 1);
        pairs[2][1].showPopover({ source: pairs[2][0] });
        assert.equal(states, 2);
        pairs[2][1].hidePopover();
        assert.equal(stopped, 2);
    } finally {
        globalThis.IntersectionObserver = kept.IntersectionObserver;
        globalThis.ResizeObserver = kept.ResizeObserver;
        Object.assign(kept.MutationObserver.prototype, { observe, disconnect });
    }
});

test('The value tip watches a chart once while its marks are pointed at in turn', () => {
    document.body.replaceChildren();
    // anchored to the chart, as a spark's tip is, so the tip stays open from mark to mark: here a toggle event comes at once
    globalThis.mtt.tips('.turns', { marks: chart => chart.children, anchor: (_mark, chart) => chart });
    const marks = ['A', 'B', 'C'].map((label, index) => el('i', { 'data-label': label, 'data-value': String(index) }));
    const chart = el('div', { class: 'turns' }, marks);
    const other = el('div', { class: 'turns' }, [el('i', { 'data-label': 'D', 'data-value': '3' })]);
    document.body.append(chart, other);
    const { observe, takeRecords } = MutationObserver.prototype;
    const watched = [];
    MutationObserver.prototype.observe = function (target, ...rest) {
        if (target === chart || target === other)
            watched.push(target);
        return observe.call(this, target, ...rest);
    };
    // what lighting the next mark of a watched chart changed is dropped, not taken for a change of the chart
    MutationObserver.prototype.takeRecords = function () {
        watched.push('dropped');
        return takeRecords.call(this);
    };
    try {
        for (const mark of [...marks, other.firstChild])
            mark.dispatchEvent(new FakeEvent('pointermove', { bubbles: true }));
        const tip = document.body.querySelector('[data-mtt-tip]');
        assert.equal(tip.textContent, 'D3');
        assert.deepEqual(watched.map(target => target === chart ? 'chart' : target === other ? 'other' : target), ['chart', 'dropped', 'dropped', 'other']);
        assert.deepEqual([...marks, other.firstChild].map(mark => mark.hasAttribute('data-mtt-shown')), [false, false, false, true]);
        document.body.dispatchEvent(new FakeEvent('pointerdown', { bubbles: true }));
        assert.equal(tip._popoverOpen, false);
    } finally {
        Object.assign(MutationObserver.prototype, { observe, takeRecords });
    }
});

test('The value tip answers a tap as each browser reports it, and no scroll, drag or pinch', () => {
    document.body.replaceChildren();
    const marks = ['A', 'B'].map((label, index) => el('i', { 'data-label': label, 'data-value': String(index) }));
    document.body.append(el('div', { class: 'share' }, marks));
    const tip = document.body.querySelector('[data-mtt-tip]') ?? (marks[0].dispatchEvent(new FakeEvent('pointermove', { bubbles: true })), document.body.querySelector('[data-mtt-tip]'));
    const shown = () => tip._popoverOpen ? tip.textContent : null;
    const fire = (mark, type, init) => mark.dispatchEvent(new FakeEvent(type, { bubbles: true, pointerType: 'touch', pointerId: 7, ...init }));
    const tap = (mark, ...then) => {
        fire(mark, 'pointerdown');
        fire(mark, 'pointerup');
        then.forEach(step => step());
        return shown();
    };
    document.body.dispatchEvent(new FakeEvent('pointerdown', { bubbles: true }));
    assert.equal(shown(), null);
    // WebKit: no click, or one of a mouse
    assert.deepEqual([tap(marks[0]), tap(marks[0]), tap(marks[0]), tap(marks[1]), tap(document.body)], ['A0', null, 'A0', 'B1', null]);
    const mouse = () => fire(marks[0], 'click', { pointerType: 'mouse' });
    assert.deepEqual([tap(marks[0], mouse), tap(marks[0], mouse)], ['A0', null]);
    // Chromium closes an open hint before the click
    const click = [() => tip._popoverOpen && tip.hidePopover(), () => fire(marks[0], 'click')];
    assert.deepEqual([tap(marks[0], ...click), tap(marks[0], ...click), tap(marks[0], ...click)], ['A0', null, 'A0']);
    tap(document.body);

    // a scroll cancels the touch, a drag ends elsewhere, and a second finger is no tap; nor is an end with no start
    fire(marks[0], 'pointerdown');
    fire(marks[0], 'pointercancel');
    fire(marks[0], 'pointerup');
    assert.equal(shown(), null);
    fire(marks[0], 'pointerdown');
    fire(marks[0], 'pointerup', { clientX: 30 });
    assert.equal(shown(), null);
    fire(marks[0], 'pointerdown');
    fire(marks[0], 'pointerdown', { pointerId: 8, isPrimary: false });
    fire(marks[0], 'pointerup');
    fire(marks[0], 'pointerup', { pointerId: 8, isPrimary: false });
    assert.equal(shown(), null);
    // the end of another pointer does not end it
    fire(marks[0], 'pointerdown');
    fire(marks[1], 'pointerup', { pointerId: 1, pointerType: 'mouse' });
    fire(marks[1], 'pointercancel', { pointerId: 1, pointerType: 'mouse' });
    fire(marks[0], 'pointerup');
    assert.equal(shown(), 'A0');
});

// gc() is there as npm test runs node with --expose-gc
test('The control pressed last is held weakly: taken from the page, it can be collected', { skip: !globalThis.gc && 'run with --expose-gc' }, async () => {
    document.body.replaceChildren();
    const collected = (() => {
        const pressed = el('button', { type: 'button' });
        document.body.append(pressed);
        pressed.dispatchEvent(new FakeEvent('click', { bubbles: true }));
        pressed.remove();
        return new WeakRef(pressed);
    })();
    for (let round = 0; round < 3 && collected.deref(); round++) {
        await new Promise(resolve => setImmediate(resolve));
        gc();
    }
    assert.equal(collected.deref(), undefined);
});
