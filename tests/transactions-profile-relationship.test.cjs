const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const source = fs.readFileSync('src/app/transactions/index.tsx', 'utf8');

test('transaction history uses the authenticated API that resolves polymorphic item references', () => {
  assert.match(source, /api\.get<Transaction\[]>\('\/api\/transactions\?limit=100'\)/);
  assert.doesNotMatch(source, /post_item:posts\(/);
  assert.doesNotMatch(source, /catalog_item:catalog_items\(/);
});

test('transaction history separates purchases and sales using the signed-in user', () => {
  assert.match(source, /tx\.buyer_id === user\?\.id/);
  assert.match(source, /tx\.seller_id === user\?\.id/);
});

test('transaction fetch failures are shown as errors and can be retried', () => {
  assert.match(source, /Couldn't load transactions/);
  assert.match(source, /Try again/);
  assert.match(source, /setLoadError\(/);
});
