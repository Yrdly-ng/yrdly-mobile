const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const ts = require('typescript');

const read = path => readFileSync(path, 'utf8');
const { outputText } = ts.transpileModule(read('src/lib/marketplace/delivery-total.ts'), { compilerOptions: { module: ts.ModuleKind.CommonJS } });
const totals = {};
new Function('exports', outputText)(totals);

test('adds the delivery fee to the item price without float drift', () => {
  assert.equal(totals.totalWithDelivery(100000, 400000), 104000);
  assert.equal(totals.totalWithDelivery(100000), 100000);
  assert.equal(totals.totalWithDelivery(0.1 + 0.2, 1), 0.31);
  assert.equal(totals.totalWithDelivery(2500, 152035), 4020.35);
});

test('ignores a fee that is not a positive whole number of kobo', () => {
  for (const fee of [-1, 0, 1.5, NaN, Infinity, undefined]) assert.equal(totals.totalWithDelivery(2500, fee), 2500);
});

test('formats kobo as naira with separators and no Intl dependency', () => {
  assert.equal(totals.formatKobo(400000), '₦4,000');
  assert.equal(totals.formatKobo(152035), '₦1,520.35');
  assert.equal(totals.formatKobo(100000000), '₦1,000,000');
  assert.equal(totals.formatKobo(5), '₦0.05');
  assert.doesNotMatch(read('src/lib/marketplace/delivery-total.ts'), /Intl|toLocaleString/);
});

test('delivery is offered only when enabled, for catalog items, to a signed-in buyer who is not the seller', () => {
  const screen = read('src/app/checkout/[id].tsx');
  assert.match(screen, /EXPO_PUBLIC_SHIPBUBBLE_DELIVERY_ENABLED === 'true'/);
  assert.match(screen, /type === 'catalog_item'/);
  assert.match(screen, /item\.user_id !== user\.id/);
});

test('buyers cannot pay for delivery until delivery payment is switched on and a courier is chosen', () => {
  const screen = read('src/app/checkout/[id].tsx');
  assert.match(screen, /EXPO_PUBLIC_SHIPBUBBLE_DELIVERY_PAYMENT_ENABLED === 'true'/);
  assert.match(screen, /const paymentBlocked = deliverySelected && \(!DELIVERY_PAYMENT_OPEN \|\| !fulfilment\.quote\);/);
  assert.match(screen, /if \(paymentBlocked\) return;/);
  assert.match(screen, /disabled=\{paymentBlocked\}/);
  // The chosen courier's sealed token is the only delivery detail sent to payment initialisation.
  const at = screen.indexOf('api.post<InitializeResponse>');
  const initialise = screen.slice(at, screen.indexOf('});', at));
  assert.deepEqual(initialise.match(/delivery\w*|fulfilment\.\w+/gi), ['deliverySelected', 'fulfilment.quote', 'deliveryQuoteToken', 'fulfilment.quote']);
});

test('the delivery form refreshes expired or edited quotes and sends only what the buyer typed', () => {
  const options = read('src/components/checkout/DeliveryOptions.tsx');
  assert.match(options, /quote\.expiresAt - Date\.now\(\)/);
  assert.match(options, /setQuote\(null\);\s*\n\s*setCouriers\(\[\]\);\s*\n\s*setError\(''\);\s*\n\s*\};/);
  assert.match(options, /'\/api\/marketplace\/delivery-quote', \{\s*itemId,\s*name: form\.name\.trim\(\),\s*phone: form\.phone\.trim\(\),\s*address: form\.address\.trim\(\),\s*\}/);
  assert.doesNotMatch(options, /feeKobo\s*[:=]\s*\d/);
});

test('the buyer picks one of the quoted couriers, cheapest selected first', () => {
  const options = read('src/components/checkout/DeliveryOptions.tsx');
  assert.match(options, /api\.post<QuoteResponse>/);
  assert.match(options, /setCouriers\(list\);\s*\n\s*setQuote\(list\[0\]\);/);
  assert.match(options, /expiresAt: result\.expiresAt/);
  assert.match(options, /accessibilityRole="radio"[\s\S]*onPress=\{\(\) => setQuote\(option\)\}/);
  assert.match(options, /option\.cheapest && 'Cheapest'/);
  assert.match(options, /option\.fastest && 'Fastest'/);
  assert.doesNotMatch(options, /kwik/i);
});

test('the mobile app holds no courier secrets', () => {
  const options = read('src/components/checkout/DeliveryOptions.tsx');
  assert.doesNotMatch(options + read('src/app/checkout/[id].tsx'), /SHIPBUBBLE_API_KEY|api\.shipbubble\.com/i);
});

const sizesSource = read('src/lib/marketplace/package-sizes.ts');
function sizes(env = {}) {
  const exports = {};
  new Function('exports', 'process', ts.transpileModule(sizesSource, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(exports, { env });
  return exports;
}

test('package sizes match the web app and database constraint', () => {
  assert.deepEqual(sizes().PACKAGE_SIZE_KEYS, ['small', 'medium', 'large', 'extra_large']);
  for (const bad of ['', 'tiny', 'toString', null, undefined]) assert.equal(sizes().isPackageSize(bad), false);
});

test('the app reads the size column only when delivery is on, so catalog screens work before the migration', () => {
  assert.doesNotMatch(sizes().CATALOG_ITEM_COLUMNS, /delivery_package_size/);
  assert.match(sizes({ EXPO_PUBLIC_SHIPBUBBLE_DELIVERY_ENABLED: 'true' }).CATALOG_ITEM_COLUMNS, /, delivery_package_size$/);
  const editor = read('src/app/businesses/create-catalog-item.tsx');
  assert.match(editor, /\.select\(CATALOG_ITEM_COLUMNS\)/);
  assert.match(editor, /\.\.\.\(DELIVERY_ENABLED \? \{ delivery_package_size: packageSize \|\| null \} : \{\}\)/);
  assert.match(editor, /\{DELIVERY_ENABLED && \(/);
  const screen = read('src/app/checkout/[id].tsx');
  assert.match(screen, /const CATALOG_CHECKOUT_COLUMNS = DELIVERY_ENABLED\s*\n\s*\? '[^']*delivery_package_size[^']*'\s*\n\s*: '(?![^']*delivery_package_size)[^']*';/);
});

test('buyers are offered delivery only for items with a package size', () => {
  assert.match(read('src/app/checkout/[id].tsx'), /type === 'catalog_item' &&\s*\n\s*!!item\?\.deliveryPackageSize &&/);
});

test('the checkout total matches what the server charges: the platform fee is the seller\'s', () => {
  const screen = read('src/app/checkout/[id].tsx');
  assert.match(screen, /paylukTotalAmount > 0 \? paylukTotalAmount : totalWithDelivery\(item\?\.price \?\? 0, deliveryFeeKobo\)/);
  assert.doesNotMatch(screen, /\(item\?\.price \?\? 0\) \+ commission/);
  assert.match(screen, /\{formatPrice\(commission\)\} \(seller pays\)/);
});
