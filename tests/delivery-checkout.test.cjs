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
  assert.match(options, /const recipient = \{ name: form\.name\.trim\(\), phone: form\.phone\.trim\(\), address: form\.address\.trim\(\) \};/);
  assert.match(options, /'\/api\/marketplace\/delivery-quote', \{ itemId, \.\.\.recipient \}/);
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

test('the order screen shows only the courier view and hides manual hand-over for courier orders', () => {
  const view = {};
  new Function('exports', ts.transpileModule(read('src/lib/marketplace/delivery-view.ts'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(view);
  const shown = view.courierDeliveryView({
    option: 'shipbubble', quote: 'sealed', delivery_status: 'in_transit', courier_name: 'Bubble Express', fee_kobo: 93100,
    shipment_id: 'SB-1', tracking_url: 'https://trackshipment.shipbubble.com/shipment/SB-1', review_note: 'x',
  });
  assert.deepEqual(shown, { option: 'shipbubble', delivery_status: 'in_transit', courier_name: 'Bubble Express', fee_kobo: 93100, tracking_url: 'https://trackshipment.shipbubble.com/shipment/SB-1', booked: true });
  assert.equal(view.courierDeliveryView({ option: 'face_to_face' }), null);
  assert.equal(view.courierDeliveryView({ option: 'shipbubble', tracking_url: 'http://x' }).tracking_url, null);

  const screen = read('src/app/transactions/[id]/index.tsx');
  assert.match(screen, /const \{ d_option, d_status, d_courier, d_fee, d_tracking, d_shipment, \.\.\.row \} = data;/);
  assert.match(screen, /delivery: courierDeliveryView\(deliveryDetails\)/);
  assert.match(screen, /const canMarkSent = !tx\.delivery && isSeller && tx\.status === 'paid';/);
  const card = read('src/components/transactions/CourierDeliveryCard.tsx');
  assert.match(card, /const canRequestPickup = role === 'seller' && paid && status === 'awaiting_seller';/);
  assert.match(card, /\/api\/transactions\/\$\{transactionId\}\/delivery\/pickup/);
  assert.doesNotMatch(card, /AsyncStorage|SecureStore|console\./, 'PINs are shown, never kept or logged');
});

test('the business cart offers delivery as one parcel and pays with the sealed cart quote', () => {
  const options = read('src/components/checkout/DeliveryOptions.tsx');
  assert.match(options, /'\/api\/business-cart\/delivery-quote', \{ cartId, \.\.\.recipient \}/);
  assert.match(options, /if \(quotedFor !== resetKey\) \{\s*setQuotedFor\(resetKey\);\s*setQuote\(null\);\s*setCouriers\(\[\]\);/);
  const cart = read('src/app/business-cart/[businessId].tsx');
  assert.match(cart, /<DeliveryOptions cartId=\{cartId\} resetKey=\{cartContents\}/);
  assert.match(cart, /const paymentBlocked = deliverySelected && \(!DELIVERY_PAYMENT_OPEN \|\| !fulfilment\.quote\);/);
  assert.match(cart, /if \(!cartId \|\| !count \|\| busy \|\| paymentBlocked\) return;/);
  assert.match(cart, /cartId, \.\.\.\(deliveryQuoteToken \? \{ deliveryQuoteToken \} : \{\}\)/);
  assert.match(cart, /totalWithDelivery\(subtotal, deliveryFeeKobo\)/);
});

test('the seller books a courier for a cart order on the order screen instead of marking it sent', () => {
  const orders = read('src/app/business-orders/[businessId].tsx');
  assert.match(orders, /order\.status === 'paid' && order\.delivery_details\?\.option !== 'shipbubble' && \(/);
  assert.match(orders, /router\.push\(`\/transactions\/\$\{order\.escrow_transaction_id\}`/);
});

test('the transaction screen never downloads the sealed courier quote', () => {
  const screen = readFileSync('src/app/transactions/[id]/index.tsx', 'utf8');
  const view = readFileSync('src/lib/marketplace/delivery-view.ts', 'utf8');
  assert.match(screen, /COURIER_DETAIL_COLUMNS/);
  assert.doesNotMatch(screen, /seller_id,\s*delivery_details/);
  assert.doesNotMatch(view.split('COURIER_DETAIL_COLUMNS')[1], /->>quote|->quote|->>recipient|->recipient/);
  for (const key of ['option', 'delivery_status', 'courier_name', 'fee_kobo', 'tracking_url', 'shipment_id']) {
    assert.match(view, new RegExp('delivery_details->>' + key));
  }
});
