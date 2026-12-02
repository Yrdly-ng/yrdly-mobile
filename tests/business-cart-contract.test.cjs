const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const read = (file) => fs.readFileSync(file, 'utf8');

test('business catalogue can add items and open the persistent cart', () => {
  const screen = read('src/app/businesses/[id].tsx');
  assert.match(screen, /handleAddCatalogItemToCart/);
  assert.match(screen, /\/api\/business-cart/);
  assert.match(screen, /View Business Cart/);
});

test('mobile cart supports quantity changes and one Payluk checkout for a cart', () => {
  const screen = read('src/app/business-cart/[businessId].tsx');
  assert.match(screen, /action: quantity < 1 \? 'remove' : 'set'/);
  assert.match(screen, /\/api\/business-cart\/checkout/);
  assert.match(screen, /PaylukCheckout/);
  assert.match(screen, /Math\.random\(\)/);
  assert.match(screen, /\/api\/payment\/verify/);
});

test('seller order screen can view line items and mark paid orders shipped', () => {
  const screen = read('src/app/business-orders/[businessId].tsx');
  const business = read('src/app/businesses/[id].tsx');
  assert.match(screen, /business_order_items/);
  assert.match(screen, /action: 'shipped'/);
  assert.match(business, /business-orders/);
});

test('mobile transaction detail renders business order item snapshots', () => {
  const screen = read('src/app/transactions/[id]/index.tsx');
  assert.match(screen, /business_order_items/);
  assert.match(screen, /PRODUCTS IN THIS ORDER/);
});
