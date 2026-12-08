const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');

const screen = readFileSync('src/app/checkout/[id].tsx', 'utf8');

test('the checkout total matches what the server charges: the platform fee is the seller\'s', () => {
  // New marketplace checkouts use Payluk native commission: the buyer pays the item price
  // (plus any courier delivery fee).
  assert.match(screen, /paylukTotalAmount > 0 \? paylukTotalAmount : totalWithDelivery\(item\?\.price \?\? 0, deliveryFeeKobo\)/);
  assert.doesNotMatch(screen, /\(item\?\.price \?\? 0\) \+ commission/);
  assert.match(screen, /\{formatPrice\(commission\)\} \(seller pays\)/);
});
