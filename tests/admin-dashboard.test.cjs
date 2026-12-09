const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const ts = require('typescript');

function load(file) {
  const output = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', output)(mod, mod.exports, require);
  return mod.exports;
}

const admin = load('src/lib/admin/admin-sections.ts');

test('every native admin tool points at a screen that exists', () => {
  for (const tool of admin.ADMIN_TOOLS.filter((t) => t.route)) {
    const base = 'src/app/' + tool.route.replace(/^\//, '');
    assert.ok(
      existsSync(base + '.tsx') || existsSync(base + '/index.tsx'),
      `${tool.title} points at a missing screen: ${tool.route}`,
    );
  }
  for (const tool of admin.ADMIN_TOOLS) assert.ok(tool.route || tool.webPath, tool.title);
});

test('the busiest queues come first and uncounted ones keep their order after them', () => {
  const order = admin.toolsFor('queues', { reports: 1, disputes: 5, safetyAlerts: 0 }).map((t) => t.key);
  assert.deepEqual(order.slice(0, 3), ['disputes', 'reports', 'safety']);
  assert.ok(order.indexOf('review') > order.indexOf('safety'));
  assert.ok(!order.includes('clubs'), 'groups need no approval queue');
  assert.ok(admin.toolsFor('content', {}).every((t) => t.tab === 'content'));
});

test('pending totals only add counts we actually have', () => {
  assert.equal(admin.pendingTotal({ reports: 2, disputes: null, appeals: 3 }), 5);
});

test('settings keeps a single way into admin', () => {
  const settings = readFileSync('src/app/settings/index.tsx', 'utf8');
  assert.equal((settings.match(/router\.push\('\/\(admin\)/g) || []).length, 1);
  assert.doesNotMatch(settings, /Admin Tools/);
  assert.doesNotMatch(settings, /router\.push\('\/settings\/safety'/);
  const screen = readFileSync('src/app/(admin)/index.tsx', 'utf8');
  assert.match(screen, /api\.get<\{ counts: AdminCounts \}>\('\/api\/admin\/overview'\)/);
  assert.match(screen, /useFocusEffect/);
  assert.match(screen, /accessibilityRole="tab"/);
});
