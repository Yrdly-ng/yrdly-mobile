const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const source = fs.readFileSync('src/theme/unistyles.ts', 'utf8');
const section = (name) => {
  const start = source.indexOf(`export const ${name}`);
  assert.ok(start >= 0, `${name} theme`);
  return source.slice(start, source.indexOf('};', source.indexOf('colors:', start)));
};
const read = (block, key) => block.match(new RegExp(`\\b${key}:\\s*'([^']+)'`))[1];

function parse(value) {
  if (value.startsWith('#')) {
    const n = parseInt(value.slice(1), 16);
    return { rgb: [n >> 16, (n >> 8) & 255, n & 255], alpha: 1 };
  }
  const [r, g, b, a = '1'] = value.match(/[\d.]+/g);
  return { rgb: [+r, +g, +b], alpha: +a };
}
const channel = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
function contrast(foreground, background) {
  const bg = parse(background).rgb;
  const { rgb, alpha } = parse(foreground);
  const mixed = rgb.map((c, i) => Math.round(c * alpha + bg[i] * (1 - alpha)));
  const [hi, lo] = [luminance(mixed), luminance(bg)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

for (const [name, grounds] of [['darkTheme', ['DARK', 'SURFACE_ALT']], ['lightTheme', ['DARK', 'SURFACE_ALT']]]) {
  test(`${name}: LABEL and MUTED text meet 4.5:1 on its backgrounds`, () => {
    const block = section(name);
    for (const ground of grounds) {
      for (const text of ['LABEL', 'MUTED']) {
        const ratio = contrast(read(block, text), read(block, ground));
        assert.ok(ratio >= 4.5, `${name} ${text} on ${ground} is ${ratio.toFixed(2)}:1`);
      }
    }
  });
}
