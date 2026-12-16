// the demo's pages as build.mjs assembles them; imported, build.mjs builds nothing
import test from 'node:test';
import assert from 'node:assert/strict';
import { assemble, keyed } from '../build.mjs';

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

test('A rule whose last compound hides its keys in a list gets a rule of them for its declarations', () => {
    assert.equal(keyed(':is(button, .button):hover { color: red; }'),
        ':is(button, .button):hover { :where(button)&, :where(.button)& { color: red; } }');
    // the rarer key of a compound, one key where two members share it, and a list in a list
    assert.equal(keyed(':is(button.picker, a.picker) { color: red }'), ':is(button.picker, a.picker) { :where(.picker)& { color: red } }');
    assert.equal(keyed(':is(.a, :is(b, i)) { color: red; }'), ':is(.a, :is(b, i)) { :where(.a)&, :where(b)&, :where(i)& { color: red; } }');
    // each run of declarations, around the nested rules and in an at-rule, and the same in a nested rule
    assert.equal(keyed(':where(b, i) {\n    color: red;\n    top: 0;\n    &:hover { top: 1px; }\n    @media print { left: 0; }\n    > u { top: 0; }\n}'),
        ':where(b, i) {\n    :where(b)&, :where(i)& { color: red;\n    top: 0;\n    } &:hover { :where(b)&, :where(i)& { top: 1px; } }\n    @media print { :where(b)&, :where(i)& { left: 0; } }\n    > u { top: 0; }\n}');
});

test('In a list of selectors each is written once for each of its keys, and the lines stay where they were', () => {
    assert.equal(keyed('nav :where(a, label > input[type=radio]),\n.b { color: red; }'),
        'nav :where(a):where(a, label > input[type=radio]), nav :where([type=radio]):where(a, label > input[type=radio]),\n.b { color: red; }');
    assert.equal(keyed('nav a,\n.button {\n    &:hover,\n    > b { color: red; }\n}'),
        'nav a,\n.button {\n    :where(a)&:hover, :where(.button)&:hover,\n    > b { color: red; }\n}');
    // & stands for no pseudo-element
    assert.equal(keyed(':is(b, i) { &::after { top: 0; } }'), ':is(b, i) { :where(b)&::after, :where(i)&::after { top: 0; } }');
    assert.equal(keyed('.a, :is(b, i) { label:has(> &) { color: red; } }'), '.a, :where(b):is(b, i), :where(i):is(b, i) { label:has(> &) { color: red; } }');
});

test('A selector with a key of its own, or with none to name, is left as written', () => {
    for (const css of [
        'a:is(.hover, :hover) { color: red; }',
        ':is(.a, .b) > * { color: red; }',
        ':is(.a, :hover) { color: red; }',
        '.a { @media print { &:hover { color: red; } } }',
        '/* a, b */ :where(button.picker)::before { content: ", {"; }',
        '@keyframes pulse { 0%, 50% { opacity: 1; } }',
        '.a { background: url(a;b.png); --shape: polygon(0 0, 1px 1px); }'
    ])
        assert.equal(keyed(css), css);
});
