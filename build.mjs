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

const options = {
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
// The icons' tiles and their number come from icon.css (<!-- include icons -->, <!-- include icon-count -->).
function demo () {
    const { version } = JSON.parse(readFileSync('./package.json', 'utf8'));
    const icons = [...readFileSync('./src/icon.css', 'utf8').matchAll(/^\.i-([\w-]+)\s*\{/gm)].map(([, name]) => name);
    const fenced = { full: 'minimal', minimal: 'full' };
    const read = (name, build = 'full') => readFileSync(`./src/demo/${name}`, 'utf8')
        .replace(new RegExp(`<!-- ${fenced[build]} -->[^]*?<!-- /${fenced[build]} -->|<!-- /?${build} -->`, 'g'), '')
        // a tile a line, each at the indent of the include
        .replace(/^([ \t]*)<!-- include icons -->$/gm, (_, indent) => icons
            .map(name => `${indent}<span class="row"><span class="box"><i class="icon i-${name}"></i></span><code class="small">i-${name}</code></span>`).join('\n'))
        .replace(/<!-- include (version|icon-count) -->/g, (_, what) => what === 'version' ? version : icons.length);
    const page = (name, part, build) => assemble(read(name, build), part, name);
    const sectionsOf = build => [...read('index.html', build).matchAll(/<!-- include sections\/(\S+)\.html -->/g)].map(([, name]) => name);
    // a link takes its text from the section's heading, and a count from its data-count
    const nav = build => sectionsOf(build).map(name => {
        const html = read(`sections/${name}.html`, build);
        const count = html.match(/data-count="(\d+)"/)?.[1];
        return `<li><a href="#${name}">${html.match(/<h2>(.+?)<\/h2>/)[1]}${count ? `<small>${count}</small>` : ''}</a></li>`;
    }).join('\n');
    mkdirSync('./dist/demo', { recursive: true });
    for (const [build, file] of [['full', 'index.html'], ['minimal', 'minimal.html']])
        writeFileSync(`./dist/${file}`, page('index.html', what => what === 'nav' ? nav(build) : read(what, build), build));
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
    const jobs = new Map([['demo', demo], ['types', types], ['font', licenses], ['icon.css', demo]]);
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
