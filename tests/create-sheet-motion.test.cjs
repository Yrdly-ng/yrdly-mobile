const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('create sheet slides in without a bouncy spring', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'src/components/create/CreateSheet.tsx'), 'utf8');
  assert.doesNotMatch(src, /springify|withSpring/);
  assert.match(src, /SlideInDown\.duration\(\d+\)\.easing\(Easing\.out/);
});
