const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const screen = fs.readFileSync('src/app/transactions/[id]/index.tsx', 'utf8');

test('mobile seller claim distinguishes provider-pending from released funds', () => {
  assert.match(screen, /result\?\.pending/);
  assert.match(screen, /Claim Requested/);
  assert.match(screen, /Funds Released/);
  assert.match(screen, /24-hour dispute window/);
  assert.doesNotMatch(screen, /Claimed!', 'Your funds have been released/);
});
