const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');

const screen = readFileSync('src/app/checkout/[id].tsx', 'utf8');

test('the checkout total matches what the server charges: the platform fee is the seller\'s', () => {
  // New marketplace checkouts use Payluk native commission: the buyer pays the item price.
  assert.match(screen, /const totalAmount = paylukTotalAmount > 0 \? paylukTotalAmount : \(item\?\.price \?\? 0\);/);
  assert.doesNotMatch(screen, /\(item\?\.price \?\? 0\) \+ commission/);
  assert.match(screen, /\{formatPrice\(commission\)\} \(seller pays\)/);
});
