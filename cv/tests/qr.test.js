const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SVG_PATH = path.join(__dirname, '..', 'assets', 'qr-portfolio.svg');
const EXPECTED_URL = 'https://portfolio.xuandai.space/';

function parseSvgMatrix(svgText) {
    const viewBoxMatch = svgText.match(/viewBox="0 0 (\d+) (\d+)"/);
    assert.ok(viewBoxMatch, 'SVG must define integer viewBox');
    const total = Number(viewBoxMatch[1]);
    assert.equal(total, Number(viewBoxMatch[2]), 'SVG viewBox must be square');
    assert.equal(total, 37, 'Version 3 (29) + 2*4 quiet zone must equal 37');

    const bgMatch = svgText.match(/<rect width="37" height="37" fill="#ffffff"\s*\/>/);
    assert.ok(bgMatch, 'SVG must include explicit #ffffff quiet-zone background');

    const matrix = Array.from({ length: 29 }, () => Array(29).fill(0));
    const rectRe = /<rect x="(\d+)" y="(\d+)" width="1" height="1" fill="#111827"\s*\/>/g;
    let m;
    while ((m = rectRe.exec(svgText)) !== null) {
        const x = Number(m[1]) - 4;
        const y = Number(m[2]) - 4;
        assert.ok(x >= 0 && x < 29 && y >= 0 && y < 29, `Module (${x},${y}) out of 29x29 bounds`);
        matrix[y][x] = 1;
    }
    return matrix;
}

function isFunctionModule(r, c) {
    if (r <= 8 && c <= 8) return true;
    if (r <= 8 && c >= 21) return true;
    if (r >= 21 && c <= 8) return true;
    if (r === 6 || c === 6) return true;
    if (r >= 20 && r <= 24 && c >= 20 && c <= 24) return true;
    if (r === 21 && c === 8) return true;
    return false;
}

function maskBit(maskId, r, c) {
    switch (maskId) {
        case 0: return (r + c) % 2 === 0;
        case 1: return r % 2 === 0;
        case 2: return c % 3 === 0;
        case 3: return (r + c) % 3 === 0;
        case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
        case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
        case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
        case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
        default: throw new Error(`Invalid maskId ${maskId}`);
    }
}

function decodeFormatInfo(matrix) {
    const coords = [
        [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
        [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
    ];
    let raw = 0;
    for (const [r, c] of coords) {
        raw = (raw << 1) | matrix[r][c];
    }
    const unmasked = raw ^ 0x5412;
    const eccLevel = (unmasked >> 13) & 0x3;
    const maskId = (unmasked >> 10) & 0x7;
    return { eccLevel, maskId };
}

function decodeDataBytes(matrix, maskId) {
    const bits = [];
    let col = 28;
    let upward = true;
    while (col > 0) {
        if (col === 6) col -= 1;
        for (let i = 0; i < 29; i += 1) {
            const r = upward ? 28 - i : i;
            for (const c of [col, col - 1]) {
                if (!isFunctionModule(r, c)) {
                    const bit = matrix[r][c] ^ (maskBit(maskId, r, c) ? 1 : 0);
                    bits.push(bit);
                }
            }
        }
        col -= 2;
        upward = !upward;
    }

    const bytes = [];
    for (let i = 0; i + 8 <= bits.length; i += 8) {
        let val = 0;
        for (let b = 0; b < 8; b += 1) val = (val << 1) | bits[i + b];
        bytes.push(val);
    }
    return bytes;
}

test('qr-portfolio.svg encodes https://portfolio.xuandai.space/ in valid V3-M QR format', () => {
    assert.ok(fs.existsSync(SVG_PATH), 'qr-portfolio.svg must exist');
    const svgText = fs.readFileSync(SVG_PATH, 'utf8');
    const matrix = parseSvgMatrix(svgText);

    // Dark module at (21, 8)
    assert.equal(matrix[21][8], 1, 'Dark module (21,8) must be set');
    // Timing pattern sample
    assert.equal(matrix[6][8], 1);
    assert.equal(matrix[6][9], 0);
    // Alignment pattern center at (22, 22)
    assert.equal(matrix[22][22], 1);
    assert.equal(matrix[21][21], 0);
    assert.equal(matrix[20][20], 1);

    const { eccLevel, maskId } = decodeFormatInfo(matrix);
    assert.equal(eccLevel, 0, 'ECC level bits must be 00 (Level M)');

    const bytes = decodeDataBytes(matrix, maskId);
    const bitStream = bytes.slice(0, 44).map((b) => b.toString(2).padStart(8, '0')).join('');
    const mode = parseInt(bitStream.slice(0, 4), 2);
    const charCount = parseInt(bitStream.slice(4, 12), 2);
    assert.equal(mode, 4, 'Mode indicator must be Byte mode (0100)');
    assert.equal(charCount, EXPECTED_URL.length);

    let decoded = '';
    for (let i = 0; i < charCount; i += 1) {
        const start = 12 + i * 8;
        decoded += String.fromCharCode(parseInt(bitStream.slice(start, start + 8), 2));
    }
    assert.equal(decoded, EXPECTED_URL);
});
