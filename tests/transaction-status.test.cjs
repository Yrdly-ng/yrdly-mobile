const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function expression(file, name) {
  const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let found;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === name) found = node.initializer?.getText(source);
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert.ok(found, `${file}: ${name}`);
  return found;
}

function evaluate(source, globals = {}) {
  const js = ts.transpileModule(`const result = ${source};`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
    fileName: 'fixture.tsx',
  }).outputText;
  return new Function(...Object.keys(globals), `${js}\nreturn result;`)(...Object.values(globals));
}

const listFile = 'src/app/transactions/index.tsx';
const detailFile = 'src/app/transactions/[id]/index.tsx';
const listSource = fs.readFileSync(listFile, 'utf8');
const detailSource = fs.readFileSync(detailFile, 'utf8');
const theme = { colors: { G: '#00D26A', MUTED: '#757575', WARNING: '#FFB648', SURFACE: '#FFFFFF' } };
const STATUS_META = evaluate(expression(listFile, 'STATUS_META'));
const getStatusMeta = evaluate(expression(detailFile, 'getStatusMeta'), {
  formatPrice: (value) => `₦${value.toLocaleString()}`,
});

const statuses = {
  pending: 'Awaiting Payment',
  creating_escrow: 'Preparing Payment',
  processing: 'Processing Payment',
  reconciling: 'Confirming Payment',
  reconciliation_required: 'Payment Under Review',
  paid: 'In Escrow',
  funds_held: 'In Escrow',
  shipped: 'Shipped',
  delivered: 'Delivered',
  completed: 'Completed',
  disputed: 'Disputed',
  cancelled: 'Cancelled',
  failed: 'Failed',
  refunded: 'Refunded',
};

for (const [status, label] of Object.entries(statuses)) {
  test(`transaction list and detail support backend status ${status}`, () => {
    assert.equal(STATUS_META[status].label, label);
    assert.match(listSource, /Object\.prototype\.hasOwnProperty\.call\(STATUS_META, status\)/);
    const meta = getStatusMeta(status, false, theme.colors);
    assert.equal(typeof meta.label, 'string');
    assert.equal(typeof meta.color, 'string');
    assert.equal(typeof meta.icon, 'string');
  });
}

test('unknown, absent and prototype-named statuses render a neutral fallback', () => {
  const fallback = { label: 'Status Unavailable', color: '#757575', icon: '❔' };
  for (const status of ['future_status', null, undefined, '', 'toString', '__proto__', 'constructor']) {
    const getListStatusMeta = evaluate(expression(listFile, 'getStatusMeta'), {
      STATUS_META,
      FALLBACK_STATUS_META: fallback,
    });
    const meta = getListStatusMeta(status);
    assert.deepEqual(meta, fallback);
    const detailMeta = getStatusMeta(status, false, theme.colors);
    assert.equal(detailMeta.label, 'Status Unavailable');
  }
  assert.match(detailSource, /Object\.prototype\.hasOwnProperty\.call\(meta, status\)/);
});

test('list filters retain in-flight payments and refunded transactions', () => {
  const source = expression(listFile, 'filteredData');
  const transactions = Object.keys(statuses).map(status => ({ status }));
  const ACTIVE_STATUSES = evaluate(expression(listFile, 'ACTIVE_STATUSES'));
  const filtered = (filter) => evaluate(source, {
    roleTransactions: transactions,
    filter,
    ACTIVE_STATUSES,
    useMemo: (factory) => factory(),
  });
  assert.deepEqual(filtered('active').map(tx => tx.status), [
    'pending', 'creating_escrow', 'processing', 'reconciling',
    'reconciliation_required', 'paid', 'funds_held', 'shipped',
  ]);
  assert.deepEqual(filtered('completed').map(tx => tx.status), ['delivered', 'completed']);
  assert.deepEqual(filtered('disputed').map(tx => tx.status), ['disputed']);
  assert.deepEqual(filtered('cancelled').map(tx => tx.status), ['cancelled', 'failed', 'refunded']);
  assert.equal(filtered('all').length, transactions.length);
});

test('cancelled transaction still shows its confirmed refund amount', () => {
  assert.equal(getStatusMeta('cancelled', false, theme.colors, 2300).label, 'Cancelled — Refunded (₦2,300)');
});
