import { buildSync } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { runInThisContext } from 'node:vm';

// bundles a script as the build does, runs it against the fake DOM the test has set up, and returns the modules it holds
// in the order the metafile lists them, which is the order the bundle holds them in and their inits register in
export function load (entry = 'index') {
    const { outputFiles: [bundle], metafile } = buildSync({ absWorkingDir: fileURLToPath(new URL('..', import.meta.url)), entryPoints: [`src/script/${entry}.ts`], bundle: true, format: 'iife', write: false, metafile: true });
    runInThisContext(bundle.text, { filename: `dist/${entry}.js` });
    return Object.keys(Object.values(metafile.outputs)[0].inputs).filter(path => path.startsWith('src/script/') && path.endsWith('.ts')).map(path => path.split('/').pop());
}
