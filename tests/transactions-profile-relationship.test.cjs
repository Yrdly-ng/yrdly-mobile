const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('transaction list embeds buyer and seller through the real profile foreign keys', () => {
  const source = fs.readFileSync('src/app/transactions/index.tsx', 'utf8');
  assert.match(source, /buyer:public_profile_data!escrow_transactions_buyer_id_fkey\(name, avatar_url\)/);
  assert.match(source, /seller:public_profile_data!escrow_transactions_seller_id_fkey\(name, avatar_url\)/);
  assert.doesNotMatch(source, /(?:buyer|seller):public_profiles!escrow_transactions_/);
});
