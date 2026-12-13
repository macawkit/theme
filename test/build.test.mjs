// the demo's pages as build.mjs assembles them; imported, build.mjs builds nothing
import test from 'node:test';
import assert from 'node:assert/strict';
import { assemble } from '../build.mjs';

test('A page takes its includes in, and an include with nothing to fill it is an error', () => {
    const parts = { name: 'icons' };
    assert.equal(assemble('<h2><!-- include name --></h2>', what => parts[what], 'alone.html'), '<h2>icons</h2>');
    assert.throws(() => assemble('<h2><!-- include nmae --></h2>', what => parts[what], 'alone.html'), /alone\.html: nothing to include as nmae/);
    assert.throws(() => assemble('<!-- full --><p>', () => '', 'index.html'), /index\.html: an include or a fence/);
});

test('A page drops the sources\' comments, but not what reads as one in raw text', () => {
    const html = [
        '<main>',
        '    <!-- a comment on a line of its own -->',
        '    <p>kept<!-- inline --></p>',
        '    <script>const open = \'<!--\', close = \'-->\';</script>',
        '    <style>/* <!-- */ p { color: red; } /* --> */</style>',
        '    <textarea><!-- typed --></textarea>',
        '    <pre><!-- a comment in pre is one --></pre>',
        '</main>'
    ].join('\n');
    assert.equal(assemble(html, () => '', 'page.html'), [
        '<main>',
        '    <p>kept</p>',
        '    <script>const open = \'<!--\', close = \'-->\';</script>',
        '    <style>/* <!-- */ p { color: red; } /* --> */</style>',
        '    <textarea><!-- typed --></textarea>',
        '    <pre></pre>',
        '</main>'
    ].join('\n'));
});
