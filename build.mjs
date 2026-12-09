import * as esbuild from 'esbuild';
import process from 'node:process';
import console from 'node:console';
import { readdirSync, copyFileSync, mkdirSync, rmSync } from 'node:fs';

// no argument: unminified; release: minified; watch: rebuilt as sources change
const mode = (process.argv[2] ?? '').toLocaleLowerCase();

// the script, each geometry and palette as its own stylesheet, and the demo copied beside them
const entryPoints = [
    { in: './src/script/index.ts', out: 'index' },
    { in: './src/demo.html', out: 'index' },
    { in: './src/theme.css', out: 'theme' },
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
    loader: { '.woff2': 'file', '.html': 'copy' },
    assetNames: 'font/[name]'
};

function licenses () {
    mkdirSync('./dist/font', { recursive: true });
    for (const entry of readdirSync('./src/font'))
        if (entry.endsWith('.OFL.txt'))
            copyFileSync(`./src/font/${entry}`, `./dist/font/${entry}`);
}

if (mode === 'watch') {
    rmSync('./dist', { recursive: true, force: true });
    licenses();
    await (await esbuild.context({ ...options, logLevel: 'info' })).watch();
} else {
    const { metafile } = await esbuild.build({ ...options, metafile: true });
    licenses();
    console.log(await esbuild.analyzeMetafile(metafile));
}
