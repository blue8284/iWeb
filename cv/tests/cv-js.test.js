const test = require('node:test');
const assert = require('node:assert/strict');
const ctrl = require('../js/main.js');

function makeMockDoc() {
    const attrs = {};
    const labelEl = { textContent: '' };
    const iconEl = { textContent: '' };
    const themeBtn = {
        attrs: {},
        setAttribute(k, v) { this.attrs[k] = v; },
        querySelector(sel) {
            if (sel === '.theme-label') return labelEl;
            if (sel === '.theme-icon') return iconEl;
            return null;
        },
        addEventListener() {},
    };
    const copyBtn = { textContent: 'Copy Link', addEventListener() {} };
    const printBtn = { addEventListener() {} };

    return {
        documentElement: {
            setAttribute(k, v) { attrs[k] = v; },
            getAttribute(k) { return attrs[k] || null; },
        },
        getElementById(id) {
            if (id === 'theme-toggle') return themeBtn;
            if (id === 'copy-url-btn') return copyBtn;
            if (id === 'print-pdf-btn') return printBtn;
            return null;
        },
        _themeBtn: themeBtn,
        _labelEl: labelEl,
    };
}

function makeMockStorage(initial = {}) {
    const map = { ...initial };
    return {
        getItem(k) { return Object.prototype.hasOwnProperty.call(map, k) ? map[k] : null; },
        setItem(k, v) { map[k] = String(v); },
    };
}

test('resolveInitialTheme defaults to light and respects valid saved cv_theme', () => {
    assert.equal(ctrl.resolveInitialTheme(makeMockStorage()), 'light');
    assert.equal(ctrl.resolveInitialTheme(makeMockStorage({ cv_theme: 'dark' })), 'dark');
    assert.equal(ctrl.resolveInitialTheme(makeMockStorage({ cv_theme: 'invalid' })), 'light');
});

test('toggleTheme switches light <-> dark and persists to storage', () => {
    const doc = makeMockDoc();
    const storage = makeMockStorage();
    ctrl.applyTheme(doc, 'light');
    assert.equal(doc.documentElement.getAttribute('data-theme'), 'light');
    assert.equal(doc._labelEl.textContent, 'Dark Mode');

    const next = ctrl.toggleTheme(doc, storage);
    assert.equal(next, 'dark');
    assert.equal(doc.documentElement.getAttribute('data-theme'), 'dark');
    assert.equal(storage.getItem('cv_theme'), 'dark');
    assert.equal(doc._themeBtn.attrs['aria-pressed'], 'true');
    assert.equal(doc._labelEl.textContent, 'Light Mode');
});

test('copyPortfolioUrl copies canonical URL via clipboard API', async () => {
    let copied = '';
    const nav = {
        clipboard: {
            async writeText(txt) { copied = txt; },
        },
    };
    const btn = { textContent: 'Copy Link' };
    const ok = await ctrl.copyPortfolioUrl(nav, btn);
    assert.equal(ok, true);
    assert.equal(copied, 'https://portfolio.xuandai.space/');
    assert.equal(btn.textContent, 'Copied!');
});
