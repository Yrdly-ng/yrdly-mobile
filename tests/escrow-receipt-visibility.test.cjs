const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('buyer receipt action is available for paid in-person orders where seller skipped handover marking', () => {
  const screen = fs.readFileSync('src/app/transactions/[id]/index.tsx', 'utf8');
  assert.match(screen, /const canConfirmReceipt = isBuyer && \['paid', 'shipped', 'delivered'\]\.includes\(tx\.status\);/);
  assert.match(screen, /Already received the item in person\? You can confirm here even if the seller has not marked it as handed over\./);
  assert.match(screen, /Only confirm after you have the item\./);
});

test('seller has a clear in-person handover action and 48-hour timing explanation', () => {
  const screen = fs.readFileSync('src/app/transactions/[id]/index.tsx', 'utf8');
  // Courier orders are handed over by the courier instead (see delivery-checkout tests).
  assert.match(screen, /const canMarkSent = !tx\.delivery && isSeller && tx\.status === 'paid';/);
  assert.match(screen, /Mark as Handed Over \/ Dispatched/);
  assert.match(screen, /starts the 48-hour buyer confirmation window/);
});
