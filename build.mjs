import * as esbuild from 'esbuild';
import process from 'node:process';
import console from 'node:console';
import { readdirSync, readFileSync, writeFileSync, copyFileSync, mkdirSync, rmSync, watch } from 'node:fs';
import { setTimeout, clearTimeout } from 'node:timers';

// no argument: unminified; release: minified; watch: rebuilt as sources change. Imported, it only lends the demo's
// assemble() to the tests
const main = import.meta.main;
const mode = (process.argv[2] ?? '').toLocaleLowerCase();
if (main)
    process.chdir(import.meta.dirname);

// the script and the stylesheet, whole and minimal (without the extras), and each geometry and palette as its own stylesheet
const entryPoints = [
    { in: './src/script/index.ts', out: 'index' },
    { in: './src/script/minimal.ts', out: 'minimal' },
    { in: './src/index.css', out: 'index' },
    { in: './src/minimal.css', out: 'minimal' },
    { in: './src/icon.css', out: 'icon' }
];

if (main) {
    for (const entry of readdirSync('./src/geometry', { withFileTypes: true }))
        if (entry.isDirectory())
            entryPoints.push({ in: `./src/geometry/${entry.name}/index.css`, out: `geometry/${entry.name}` });

    for (const entry of readdirSync('./src/palette'))
        if (entry.endsWith('.css'))
            entryPoints.push({ in: `./src/palette/${entry}`, out: `palette/${entry.slice(0, -4)}` });
}

// A browser files a rule under an id, a class, an attribute or a tag of its last compound and tries it only on the
// elements that have one; a rule with none is tried on every element at each style pass. A list hides them: :is(a, b),
// :where(a, b), or an & under a selector list. So in the builds a selector whose last compound has only such lists is
// written once for each key of one of them, :where(key) before the compound: together they match the same elements with
// the same specificity. Lines stay where they are, for the source maps. A parent that is a list is itself tried
// everywhere, even empty, so the builds flatten the nesting too (supported, in the options).
const pieces = (text, separators) => {
    const found = [{ text: '', at: 0 }];
    let depth = 0;
    [...text].forEach((char, at) => {
        depth += '(['.includes(char) - ')]'.includes(char);
        if (!depth && separators.includes(char))
            found.push({ text: '', at: at + 1 });
        else
            found.at(-1).text += char;
    });
    return found;
};
// the last compound of a selector, and where it starts
const subject = complex => pieces(complex, ' >+~').findLast(piece => piece.text);
function simples (compound) {
    const found = [];
    for (let at = 0; at < compound.length;) {
        const name = compound.slice(at).match(/^(::?[\w-]+|\[[^\]]*\]|[.#]?[\w-]+|[*&])/)?.[0];
        if (!name)
            throw new Error(`a selector the build cannot read: ${compound}`);
        at += name.length;
        let list;
        if (compound[at] === '(') {
            let depth = 0, end = at;
            do
                depth += (compound[end] === '(') - (compound[end] === ')');
            while (depth && ++end < compound.length);
            list = compound.slice(at + 1, end);
            at = end + 1;
        }
        found.push({ name, list });
    }
    return found;
}
// the rarer kinds first; -1 is no key
const rank = name => ['#', '.', '['].indexOf(name[0]) + 1
    || (/^:(link|any-link|visited|focus|focus-visible|root)$/.test(name) ? 4 : /^[a-z]/i.test(name) ? 5 : -1);
// what several selectors are filed under together: all their keys, or nothing if one of them has none
const union = sets => sets.every(Boolean)
    ? { keys: [...new Set(sets.flatMap(set => set.keys))], direct: sets.length === 1 && sets[0].direct }
    : undefined;
// the keys of a selector, parent being those of the rule it is nested in: direct if a browser finds one itself
function keys (complex, parent) {
    const sets = simples(subject(complex).text).map(({ name, list }) => name === '&' ? parent
        : /^:(is|where)$/.test(name) ? union(pieces(list, ',').map(member => keys(member.text.trim(), parent)))
        : list === undefined && rank(name) > 0 ? { keys: [name], direct: true } : undefined).filter(Boolean);
    const direct = sets.filter(set => set.direct).map(set => set.keys[0]).sort((a, b) => rank(a) - rank(b));
    return direct.length ? { keys: [direct[0]], direct: true } : sets.sort((a, b) => a.keys.length - b.keys.length)[0];
}
export function keyed (css) {
    const open = [];
    let out = '', written = 0, start = -1, depth = 0;
    const write = (upTo, text) => {
        out += css.slice(written, upTo) + text;
        written = upTo;
    };
    // a rule that is one selector keeps it, as its nested rules repeat it, and its declarations go into a rule of the keys
    const declaration = () => {
        const inner = open.at(-1);
        const rule = open.findLast(block => block.rule);
        if (rule?.wrap && !inner.wrapping && open.slice(open.indexOf(rule) + 1).every(block => !block.inert)) {
            write(start, `${rule.wrap.map(key => `:where(${key})&`).join(', ')} { `);
            inner.wrapping = true;
        }
    };
    const close = (before, text) => {
        if (open.at(-1)?.wrapping) {
            write(before, text);
            open.at(-1).wrapping = false;
        }
    };
    for (let at = 0; at < css.length; at++) {
        const char = css[at];
        if (css.startsWith('/*', at))
            at = css.indexOf('*/', at) + 1;
        else if (char === '"' || char === '\'')
            at = css.indexOf(char, at + 1);
        else if (char === '(' || char === ')')
            depth += char === '(' ? 1 : -1;
        else if (!depth && (char === ';' || char === '}')) {
            if (start >= 0 && css[start] !== '@')
                declaration();
            if (char === '}') {
                close(at, '} ');
                open.pop();
            }
            start = -1;
        } else if (!depth && char === '{') {
            close(start, '} ');
            const prelude = css.slice(start, at);
            const inert = open.at(-1)?.inert || /^@(keyframes|font-face|property|position-try)/.test(prelude);
            const parent = open.findLast(block => block.rule)?.set;
            if (inert || prelude.startsWith('@'))
                open.push({ inert });
            else {
                const members = pieces(prelude, ',');
                // & stands for no pseudo-element, so a rule of one is written out as a list is
                const inPlace = members.length > 1 || prelude.includes('::');
                const sets = members.map(piece => {
                    // a comment before a selector stays before it
                    const lead = piece.text.match(/^(\s|\/\*[^]*?\*\/)*/)[0].length;
                    const complex = piece.text.slice(lead).trimEnd();
                    const set = keys(complex, parent);
                    if (set && !set.direct && inPlace) {
                        const last = subject(complex).at;
                        write(start + piece.at + lead, set.keys.map(key => `${complex.slice(0, last)}:where(${key})${complex.slice(last)}`).join(', '));
                        written += complex.length;
                    }
                    return set;
                });
                open.push({ rule: true, set: union(sets), wrap: !inPlace && sets[0] && !sets[0].direct && sets[0].keys });
            }
            start = -1;
        } else if (start < 0 && /\S/.test(char))
            start = at;
    }
    return out + css.slice(written);
}

const options = {
    plugins: [{
        name: 'keys',
        setup: build => build.onLoad({ filter: /\.css$/ }, ({ path }) => ({ contents: keyed(readFileSync(path, 'utf8')), loader: 'css' }))
    }],
    // nesting is written flat
    supported: { nesting: false },
    entryPoints,
    bundle: true,
    absWorkingDir: import.meta.dirname,
    outdir: './dist',
    platform: 'browser',
    format: 'iife',
    sourcemap: true,
    sourcesContent: false,
    minify: mode === 'release',
    // the syntax tsconfig.json checks against, so an esbuild upgrade doesn't change what the builds take
    target: 'es2024',
    loader: { '.woff2': 'file' },
    assetNames: 'font/[name]'
};

// what a run of watch has written to a folder and the sources no longer have goes
function prune (folder, kind, kept) {
    for (const entry of readdirSync(folder))
        if (entry.endsWith(kind) && !kept.includes(entry))
            rmSync(`${folder}/${entry}`);
}

function licenses () {
    mkdirSync('./dist/font', { recursive: true });
    const files = readdirSync('./src/font').filter(entry => entry.endsWith('.OFL.txt'));
    for (const entry of files)
        copyFileSync(`./src/font/${entry}`, `./dist/font/${entry}`);
    prune('./dist/font', '.OFL.txt', files);
}

// a TypeScript project that imports a script finds what it declares beside it; the whole script declares the extras too
function types () {
    for (const name of ['minimal', 'index'])
        copyFileSync(`./src/types/${name}.d.ts`, `./dist/${name}.d.ts`);
}

// a page of the demo, its includes filled by part: an include part has nothing for, or a fence left over, is an error.
// The sources' own comments stay out, except in raw text (script, style, textarea, title), where <!-- is not one;
// a comment on a line of its own goes with its line
export function assemble (html, part, name) {
    html = html.replace(/<!-- include (\S+) -->/g, (_, what) => {
        const filled = part(what);
        if (filled === undefined)
            throw new Error(`${name}: nothing to include as ${what}`);
        return filled;
    });
    if (/<!--\s*\/?(include|full|minimal)\b/i.test(html))
        throw new Error(`${name}: an include or a fence the build cannot read`);
    return html.replace(/(<(script|style|textarea|title)\b[^]*?<\/\2\s*>)|^[ \t]*<!--(?:(?!-->)[^])*-->[ \t]*\n|<!--[^]*?-->/gim,
        (comment, raw) => raw ?? '');
}

// The demo, beside what it links: src/demo/index.html is the page, taking a section in at each <!-- include … -->,
// the sidebar's links to them at <!-- include nav --> and the package's version at <!-- include version -->. It is
// built twice: as index.html on the whole build, and as minimal.html on the minimal one, each leaving out what is fenced off for the other (<!-- full -->…<!-- /full -->,
// <!-- minimal -->…<!-- /minimal -->). Each section is also built on a page of its own, alone.html, on the whole build.
// The icons' tiles and their number come from style/icon.css and, on the whole build, icon.css (<!-- include icons -->, <!-- include icon-count -->).
function demo () {
    const { version } = JSON.parse(readFileSync('./package.json', 'utf8'));
    const [own, library] = ['style/icon.css', 'icon.css'].map(file => readFileSync(`./src/${file}`, 'utf8'));
    const named = css => [...css.matchAll(/^\.i-([\w-]+)\s*\{/gm)].map(([, name]) => name);
    const icons = { full: named(own + library), minimal: named(own) };
    const fenced = { full: 'minimal', minimal: 'full' };
    const read = (name, build = 'full') => readFileSync(`./src/demo/${name}`, 'utf8')
        .replace(new RegExp(`<!-- ${fenced[build]} -->[^]*?<!-- /${fenced[build]} -->|<!-- /?${build} -->`, 'g'), '')
        // a tile a line, each at the indent of the include
        .replace(/^([ \t]*)<!-- include icons -->$/gm, (_, indent) => icons[build]
            .map(name => `${indent}<span class="row"><span class="box"><i class="icon i-${name}"></i></span><code class="small">i-${name}</code></span>`).join('\n'))
        .replace(/<!-- include (version|icon-count) -->/g, (_, what) => what === 'version' ? version : icons[build].length);
    const page = (name, part, build) => assemble(read(name, build), part, name);
    const sectionsOf = build => [...read('index.html', build).matchAll(/<!-- include sections\/(\S+)\.html -->/g)].map(([, name]) => name);
    // the minimal page has no icon.css: those of the library that it uses are icons of its own
    const ownIcons = () => {
        const used = new Set(['index.html', ...sectionsOf('minimal').map(name => `sections/${name}.html`)]
            .flatMap(name => [...read(name, 'minimal').matchAll(/icon i-([\w-]+)/g)].map(([, icon]) => icon)));
        return named(library).filter(name => used.has(name))
            .map(name => `        .i-${name} { --svg: ${library.match(new RegExp(`--mtt-icon-${name}: (.+);`))[1]}; }`).join('\n');
    };
    // a link takes its text from the section's heading, and a count from its data-count
    const nav = build => sectionsOf(build).map(name => {
        const html = read(`sections/${name}.html`, build);
        const count = html.match(/data-count="(\d+)"/)?.[1];
        return `<li><a href="#${name}">${html.match(/<h2>(.+?)<\/h2>/)[1]}${count ? `<small>${count}</small>` : ''}</a></li>`;
    }).join('\n');
    mkdirSync('./dist/demo', { recursive: true });
    for (const [build, file] of [['full', 'index.html'], ['minimal', 'minimal.html']])
        writeFileSync(`./dist/${file}`, page('index.html', what => what === 'nav' ? nav(build) : what === 'own-icons' ? ownIcons() : read(what, build), build));
    // alone, a section keeps the number it has in the demo: before is how many come before it
    const alone = sectionsOf('full');
    alone.forEach((name, before) => {
        const parts = { name, before, section: read(`sections/${name}.html`) };
        writeFileSync(`./dist/demo/${name}.html`, page('alone.html', what => Object.hasOwn(parts, what) ? parts[what] : undefined));
    });
    prune('./dist/demo', '.html', alone.map(name => `${name}.html`));
    for (const file of ['demo.css', 'look.js'])
        copyFileSync(`./src/demo/${file}`, `./dist/demo/${file}`);
}

if (main) {
    rmSync('./dist', { recursive: true, force: true });
    licenses();
    types();
}
if (main && mode === 'watch') {
    // a save comes as a burst of events, and can be caught half written: what it touched is rebuilt once, a moment
    // after the last of them
    const due = new Set();
    let timer;
    const rebuild = job => {
        due.add(job);
        clearTimeout(timer);
        timer = setTimeout(() => {
            for (const each of due)
                try {
                    each();
                } catch (error) {
                    console.error(error.message);
                }
            due.clear();
        }, 50);
    };
    // the first demo fails as a later one does: printed, and the watch goes on
    rebuild(demo);
    // esbuild watches the script, the stylesheets and the fonts; the rest is watched here
    const jobs = new Map([['demo', demo], ['types', types], ['font', licenses], ['icon.css', demo], ['style', demo]]);
    // where an event doesn't say which file changed, everything is rebuilt
    watch('./src', { recursive: true }, (_, file) => {
        for (const job of file ? [jobs.get(file.split(/[\\/]/)[0])] : jobs.values())
            if (job)
                rebuild(job);
    });
    watch('.', (_, file) => file === 'package.json' && rebuild(demo));
    await (await esbuild.context({ ...options, logLevel: 'info' })).watch();
} else if (main) {
    demo();
    const { metafile } = await esbuild.build({ ...options, metafile: true });
    console.log(await esbuild.analyzeMetafile(metafile));
}
