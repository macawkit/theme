import { buildSync } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { runInThisContext } from 'node:vm';

// bundles the script as the build does, and runs it against the fake DOM the test has set up
export function load () {
    const [bundle] = buildSync({ entryPoints: [fileURLToPath(new URL('../src/script/index.ts', import.meta.url))], bundle: true, format: 'iife', write: false }).outputFiles;
    runInThisContext(bundle.text, { filename: 'dist/index.js' });
}
