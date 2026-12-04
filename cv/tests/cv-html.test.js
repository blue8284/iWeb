const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const HTML_PATH = path.join(__dirname, '..', 'index.html');

test('cv/index.html includes required CV content, JD alignment, QR, and excludes family-finance', () => {
    assert.ok(fs.existsSync(HTML_PATH), 'cv/index.html must exist');
    const html = fs.readFileSync(HTML_PATH, 'utf8');

    // Privacy check
    assert.equal(/family-finance/i.test(html), false, 'Must not reference family-finance');

    // Core identity & contact
    for (const token of [
        'NGUYEN PHAM XUAN DAI',
        '037 608 8284',
        'xuandaial2@gmail.com',
        'linkedin.com/in/xuandai8284',
        'portfolio.xuandai.space',
        'assets/qr-portfolio.svg',
    ]) {
        assert.ok(html.includes(token), `Missing identity/contact token: ${token}`);
    }

    // Core experience, education, certification, achievements
    for (const token of [
        'Central Retail',
        'Bipbip',
        'DB Schenker',
        'Star of Quarter',
        'NIC International Logistics',
        'AA Transport and Logistics',
        'FTU2',
        'International Economic',
        'Microsoft DP-600',
        'Fabric Analytics Engineer Associate',
    ]) {
        assert.ok(html.includes(token), `Missing CV content token: ${token}`);
    }

    // Web-only projects & interactive controls
    for (const token of [
        'id="theme-toggle"',
        'id="copy-url-btn"',
        'id="print-pdf-btn"',
        'href="/bga/"',
        'href="/film_dash/"',
    ]) {
        assert.ok(html.includes(token), `Missing UI/project token: ${token}`);
    }

    // Ensure print hiding applies to toolbar & projects, NOT QR block
    assert.match(html, /class="utility-bar no-print"/);
    assert.match(html, /class="cv-section projects-section no-print"/);
    assert.doesNotMatch(html, /qr-card[^"]*no-print/);
});
