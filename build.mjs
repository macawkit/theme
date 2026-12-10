import * as esbuild from 'esbuild';
import process from 'node:process';
import console from 'node:console';
import { readdirSync, readFileSync, writeFileSync, copyFileSync, mkdirSync, rmSync, watch } from 'node:fs';

// no argument: unminified; release: minified; watch: rebuilt as sources change
const mode = (process.argv[2] ?? '').toLocaleLowerCase();

// the script and the stylesheet, whole and minimal (without the extras), and each geometry and palette as its own stylesheet
const entryPoints = [
    { in: './src/script/index.ts', out: 'index' },
    { in: './src/script/minimal.ts', out: 'minimal' },
    { in: './src/index.css', out: 'index' },
    { in: './src/theme.css', out: 'minimal' },
    { in: './src/icon.css', out: 'icon' }
];

for (const entry of readdirSync('./src/geometry', { withFileTypes: true }))
    if (entry.isDirectory())
        entryPoints.push({ in: `./src/geometry/${entry.name}/index.css`, out: `geometry/${entry.name}` });

for (const entry of readdirSync('./src/palette'))
    if (entry.endsWith('.css'))
        entryPoints.push({ in: `./src/palette/${entry}`, out: `palette/${entry.slice(0, -4)}` });

const options = {
    entryPoints,
    bundle: true,
    outdir: './dist',
    platform: 'browser',
    format: 'iife',
    sourcemap: true,
    sourcesContent: false,
    minify: mode === 'release',
    loader: { '.woff2': 'file' },
    assetNames: 'font/[name]'
};

function licenses () {
    mkdirSync('./dist/font', { recursive: true });
    for (const entry of readdirSync('./src/font'))
        if (entry.endsWith('.OFL.txt'))
            copyFileSync(`./src/font/${entry}`, `./dist/font/${entry}`);
}

// a TypeScript project that imports a script finds what it declares beside it
function types () {
    for (const name of ['index', 'minimal'])
        copyFileSync('./src/script/mtt.d.ts', `./dist/${name}.d.ts`);
}

// The demo, beside what it links: src/demo/index.html is the page, taking a section in at each <!-- include … --> and
// the sidebar's links to them at <!-- include nav -->. Each section is also built on a page of its own, alone.html.
function demo () {
    const read = name => readFileSync(`./src/demo/${name}`, 'utf8');
    const page = (name, part) => {
        const html = read(name).replace(/<!-- include (\S+) -->/g, (_, what) => part(what));
        if (/<!--\s*include/.test(html))
            throw new Error(`${name}: an include the build cannot read`);
        return html;
    };
    const sections = [...read('index.html').matchAll(/<!-- include sections\/(\S+)\.html -->/g)].map(([, name]) => name);
    // a link takes its text from the section's heading, and a count from its data-count
    const nav = sections.map(name => {
        const html = read(`sections/${name}.html`);
        const count = html.match(/data-count="(\d+)"/)?.[1];
        return `<li><a href="#${name}">${html.match(/<h2>(.+?)<\/h2>/)[1]}${count ? `<small>${count}</small>` : ''}</a></li>`;
    });
    mkdirSync('./dist/demo', { recursive: true });
    writeFileSync('./dist/index.html', page('index.html', what => what === 'nav' ? nav.join('\n') : read(what)));
    // alone, a section keeps the number it has in the demo: before is how many come before it
    sections.forEach((name, before) => {
        const alone = { name, before, section: read(`sections/${name}.html`) };
        writeFileSync(`./dist/demo/${name}.html`, page('alone.html', what => alone[what]));
    });
    for (const file of ['demo.css', 'look.js'])
        copyFileSync(`./src/demo/${file}`, `./dist/demo/${file}`);
}

if (mode === 'watch') {
    rmSync('./dist', { recursive: true, force: true });
    licenses();
    types();
    demo();
    // a save can be caught half written: the next event builds it whole
    watch('./src/demo', { recursive: true }, () => {
        try {
            demo();
        } catch (error) {
            console.error(error.message);
        }
    });
    await (await esbuild.context({ ...options, logLevel: 'info' })).watch();
} else {
    const { metafile } = await esbuild.build({ ...options, metafile: true });
    licenses();
    types();
    demo();
    console.log(await esbuild.analyzeMetafile(metafile));
}
