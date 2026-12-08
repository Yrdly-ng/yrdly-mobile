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

test('buyers cannot pay while delivery is selected, because the server does not accept a delivery fee yet', () => {
  const screen = read('src/app/checkout/[id].tsx');
  assert.match(screen, /const paymentBlocked = deliverySelected/);
  assert.match(screen, /if \(paymentBlocked\) return;/);
  assert.match(screen, /disabled=\{paymentBlocked\}/);
  const initialise = screen.slice(screen.indexOf("api.post<InitializeResponse>"), screen.indexOf("api.post<InitializeResponse>") + 400);
  assert.doesNotMatch(initialise, /quote|delivery|fulfilment/i);
});

test('the delivery form refreshes expired or edited quotes and sends only what the buyer typed', () => {
  const options = read('src/components/checkout/DeliveryOptions.tsx');
  assert.match(options, /quote\.expiresAt - Date\.now\(\)/);
  assert.match(options, /setQuote\(null\);\s*\n\s*setError\(''\);\s*\n\s*\};/);
  assert.match(options, /'\/api\/marketplace\/delivery-quote', \{\s*itemId,\s*name: form\.name\.trim\(\),\s*phone: form\.phone\.trim\(\),\s*address: form\.address\.trim\(\),\s*\}/);
  assert.doesNotMatch(options, /feeKobo\s*[:=]\s*\d/);
});

test('the mobile app holds no courier secrets', () => {
  const options = read('src/components/checkout/DeliveryOptions.tsx');
  assert.doesNotMatch(options + read('src/app/checkout/[id].tsx'), /SHIPBUBBLE_API_KEY|api\.shipbubble\.com/i);
});
