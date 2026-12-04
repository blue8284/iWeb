const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const STYLE_PATH = path.join(__dirname, '..', 'css', 'style.css');
const PRINT_PATH = path.join(__dirname, '..', 'css', 'print.css');

test('style.css defines Light/Dark tokens and responsive layout rules', () => {
    assert.ok(fs.existsSync(STYLE_PATH), 'style.css must exist');
    const css = fs.readFileSync(STYLE_PATH, 'utf8');
    assert.ok(css.includes(':root'), 'Must define :root light theme tokens');
    assert.ok(css.includes('[data-theme="dark"]'), 'Must define [data-theme="dark"] overrides');
    assert.ok(css.includes('.page-sheet'), 'Must style .page-sheet');
    assert.ok(css.includes('.skills-grid'), 'Must style .skills-grid');
    assert.ok(css.includes('.projects-grid'), 'Must style .projects-grid');
    assert.ok(css.includes('.btn:focus-visible'), 'Must style .btn:focus-visible');
    assert.ok(!css.includes('--font-serif'), 'Must not define unused --font-serif token');
    assert.match(
        css,
        /@media\s+screen\s+and\s+\(max-width:\s*760px\)/,
        'Must scope mobile media query to screen'
    );
    assert.doesNotMatch(
        css,
        /@media\s*\(\s*max-width:\s*760px\s*\)/,
        'Must not use unscoped @media (max-width: 760px)'
    );
});

test('print.css configures A4 page, forced light ink colors, and hides .no-print', () => {
    assert.ok(fs.existsSync(PRINT_PATH), 'print.css must exist');
    const css = fs.readFileSync(PRINT_PATH, 'utf8');
    assert.match(css, /@page\s*\{[^}]*size:\s*A4/s, 'Must define @page size: A4');
    assert.match(css, /\.no-print\s*\{[^}]*display:\s*none\s*!important/s, 'Must hide .no-print');
    assert.ok(css.includes('break-inside: avoid'), 'Must prevent awkward item splits across pages');
    assert.ok(css.includes('#ffffff'), 'Must enforce white background in print mode');
    assert.match(
        css,
        /\.cv-header[^{]*\{[^}]*flex-direction:\s*row/,
        'Must enforce flex-direction: row on .cv-header in print'
    );
    assert.match(
        css,
        /\.exp-header[^{]*\{[^}]*flex-direction:\s*row/,
        'Must enforce flex-direction: row on .exp-header in print'
    );
    assert.match(
        css,
        /\.exp-subrole[^{]*\{[^}]*flex-direction:\s*row/,
        'Must enforce flex-direction: row on .exp-subrole in print'
    );
});
