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


test('transaction detail loads the escrow row independently of optional polymorphic joins', () => {
  const detail = fs.readFileSync('src/app/transactions/[id]/index.tsx', 'utf8');
  assert.match(detail, /from\('escrow_transactions'\)[\s\S]*?\.eq\('id', id\)[\s\S]*?\.maybeSingle\(\)/);
  assert.match(detail, /from\('disputes'\)/);
  assert.match(detail, /from\('public_profiles'\)/);
  assert.doesNotMatch(detail, /buyer:public_profiles!escrow_transactions_buyer_id_fkey|seller:public_profiles!escrow_transactions_seller_id_fkey|post_item:posts\(|catalog_item:catalog_items\(/);
});
