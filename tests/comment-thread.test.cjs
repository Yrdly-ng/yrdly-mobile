const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const flush = () => new Promise((resolve) => setImmediate(resolve));

function load(file, mocks) {
  const output = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', output)(
    (name) => {
      if (name in mocks) return mocks[name];
      throw new Error(`Unexpected dependency: ${name}`);
    },
    mod,
    mod.exports
  );
  return mod.exports;
}

const helpers = load('src/lib/comments/comment-thread.ts', {});

// A tiny hook runner: real state, memo and effect semantics, re-rendered on demand.
function createReact() {
  const slots = [];
  const effects = [];
  let cursor = 0;
  let effectCursor = 0;
  let queue = [];
  const same = (a, b) => a && b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const React = {
    useState(init) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = typeof init === 'function' ? init() : init;
      return [slots[i], (v) => (slots[i] = typeof v === 'function' ? v(slots[i]) : v)];
    },
    useRef(init) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = { current: init };
      return slots[i];
    },
    useMemo(fn, deps) {
      const i = cursor++;
      if (slots[i] && same(slots[i].deps, deps)) return slots[i].value;
      slots[i] = { deps, value: fn() };
      return slots[i].value;
    },
    useCallback(fn, deps) {
      return React.useMemo(() => fn, deps);
    },
    useEffect(fn, deps) {
      const i = effectCursor++;
      const prev = effects[i];
      if (prev && same(prev.deps, deps)) return;
      queue.push(() => {
        if (prev && typeof prev.cleanup === 'function') prev.cleanup();
        effects[i] = { deps, cleanup: fn() };
      });
    },
  };
  const render = (hook, props) => {
    cursor = 0;
    effectCursor = 0;
    queue = [];
    const result = hook(props);
    queue.forEach((run) => run());
    return result;
  };
  return { React, render };
}

function mount({ rows = [], insert, likeError = null, moderation } = {}) {
  const { React, render } = createReact();
  const calls = [];
  const events = [];
  const alerts = [];
  const query = (table) => {
    const op = { table, kind: 'select', filters: [] };
    calls.push(op);
    const builder = {
      select: () => builder,
      eq: (k, v) => (op.filters.push([k, v]), builder),
      in: (k, v) => (op.filters.push([k, v]), builder),
      order: () => builder,
      match: (v) => (op.filters.push(v), builder),
      single: () => builder,
      insert: (v) => ((op.kind = 'insert'), (op.value = v), builder),
      delete: () => ((op.kind = 'delete'), builder),
      update: (v) => ((op.kind = 'update'), (op.value = v), builder),
      then(resolve, reject) {
        let result = { data: null, error: null };
        if (table === 'comments' && op.kind === 'select') result = { data: rows, error: null };
        if (table === 'comment_likes' && op.kind === 'select') result = { data: [], error: null };
        if (table === 'comment_likes' && op.kind !== 'select') result = { error: likeError };
        if (table === 'comments' && op.kind === 'insert') return insert(op.value).then(resolve, reject);
        return Promise.resolve(result).then(resolve, reject);
      },
    };
    return builder;
  };
  const channel = { on: () => channel, subscribe: () => channel };
  const mocks = {
    react: React,
    'react-native': {
      Alert: { alert: (...a) => alerts.push(a) },
      DeviceEventEmitter: { emit: (name, payload) => events.push([name, payload]) },
    },
    'expo-haptics': {
      impactAsync: async () => {},
      notificationAsync: async () => {},
      ImpactFeedbackStyle: { Light: 'light' },
      NotificationFeedbackType: { Success: 'success' },
    },
    '../../lib/supabase/supabase': {
      supabase: { from: query, channel: () => channel, removeChannel: () => {} },
    },
    '../../lib/moderation/moderation-service': {
      ModerationService: { checkText: moderation || (async () => ({ isSafe: true })) },
    },
    '../../lib/comments/comment-thread': helpers,
    '../../lib/notifications/notification-triggers': {
      NotificationTriggers: { onPostCommented: async () => {} },
    },
  };
  const { useCommentThread } = load(path.resolve('src/hooks/comments/use-comment-thread.ts'), mocks);
  const props = {
    postId: 'post-1',
    enabled: true,
    postAuthorId: 'author',
    commentCount: rows.length,
    viewer: { id: 'me', name: 'Test User', avatar: null },
  };
  const view = () => render(useCommentThread, props);
  return { view, calls, events, alerts };
}

const row = (id, extra = {}) => ({
  id,
  user_id: 'someone',
  author_name: 'Neighbour',
  author_image: null,
  text: `comment ${id}`,
  timestamp: new Date(Date.UTC(2026, 0, 1, 0, 0, Number(id.replace(/\D/g, '')) || 0)).toISOString(),
  like_count: 0,
  parent_id: null,
  ...extra,
});

test('a new comment shows instantly, pinned on top, before the save returns', async () => {
  let finish;
  const t = mount({
    rows: [row('c1'), row('c2')],
    insert: (value) => new Promise((resolve) => (finish = () => resolve({ data: { ...value, id: 'real-1' }, error: null }))),
  });
  t.view();
  await flush();
  t.view().send('  Fresh boy  ');
  const pending = t.view().tree;
  assert.equal(pending[0].text, 'Fresh boy');
  assert.equal(pending[0].status, 'pending');
  assert.deepEqual(t.events.at(-1), ['post_updated', { postId: 'post-1', updates: { comment_count: 3 } }]);
  await flush();
  finish();
  await flush();
  await flush();
  const saved = t.view().tree;
  assert.equal(saved[0].id, 'real-1');
  assert.equal(saved[0].status, undefined);
  assert.equal(saved.length, 3);
});

test('a failed save stays in the list with a retry, and retry saves it', async () => {
  let attempts = 0;
  const t = mount({
    insert: async (value) =>
      ++attempts === 1 ? { data: null, error: new Error('offline') } : { data: { ...value, id: 'real-2' }, error: null },
  });
  t.view();
  await flush();
  t.view().send('hello');
  await flush();
  await flush();
  const failed = t.view().tree[0];
  assert.equal(failed.status, 'failed');
  t.view().retry(failed);
  assert.equal(t.view().tree[0].status, 'pending');
  await flush();
  await flush();
  assert.equal(t.view().tree[0].id, 'real-2');
  assert.equal(attempts, 2);
});

test('flagged text is withdrawn with an explanation and the count restored', async () => {
  const t = mount({ insert: async () => assert.fail('must not save'), moderation: async () => ({ isSafe: false }) });
  t.view();
  await flush();
  t.view().send('bad words');
  assert.equal(t.view().tree.length, 1);
  await flush();
  await flush();
  assert.equal(t.view().tree.length, 0);
  assert.equal(t.alerts[0][0], 'Content Flagged');
  assert.equal(t.events.at(-1)[1].updates.comment_count, 0);
});

test('an unreachable moderation check is retryable, not called inappropriate', async () => {
  const t = mount({
    insert: async () => assert.fail('must not save'),
    moderation: async () => ({ isSafe: false, reason: 'moderation_error' }),
  });
  t.view();
  await flush();
  t.view().send('hello');
  await flush();
  await flush();
  assert.equal(t.view().tree[0].status, 'failed');
  assert.deepEqual(t.alerts, []);
});

test('replying opens that thread; likes are optimistic and left to the database counter', async () => {
  const t = mount({ rows: [row('c1')], insert: async (v) => ({ data: { ...v, id: 'r1' }, error: null }) });
  t.view();
  await flush();
  t.view().send('agreed', 'c1');
  assert.ok(t.view().expanded.has('c1'));
  assert.equal(t.view().tree[0].replies[0].text, 'agreed');
  await t.view().like(t.view().tree[0]);
  assert.equal(t.view().tree[0].is_liked, true);
  assert.equal(t.view().tree[0].like_count, 1);
  assert.ok(!t.calls.some((c) => c.table === 'comments' && c.kind === 'update'));
});

test('a rejected like is rolled back', async () => {
  const t = mount({ rows: [row('c1')], likeError: new Error('denied') });
  t.view();
  await flush();
  await t.view().like(t.view().tree[0]);
  assert.equal(t.view().tree[0].is_liked, false);
  assert.equal(t.view().tree[0].like_count, 0);
});

test('thread helpers: pinned order, compact ages, reply roots and cascade deletes', () => {
  const tree = helpers.buildCommentTree(
    [row('c1'), row('c2'), row('c3'), row('r1', { parent_id: 'c1' })],
    ['c3']
  );
  assert.deepEqual(tree.map((c) => c.id), ['c3', 'c1', 'c2']);
  assert.deepEqual(tree[1].replies.map((c) => c.id), ['r1']);
  const now = Date.UTC(2026, 0, 22);
  assert.equal(helpers.compactAge(new Date(now - 2000).toISOString(), now), 'now');
  assert.equal(helpers.compactAge(new Date(now - 30_000).toISOString(), now), '30s');
  assert.equal(helpers.compactAge(new Date(now - 21 * 86_400_000).toISOString(), now), '3w');
  assert.equal(helpers.threadRootId({ id: 'r1', parent_id: 'c1' }), 'c1');
  assert.deepEqual([...helpers.removedByDelete([row('c1'), row('r1', { parent_id: 'c1' })], 'c1')], ['c1', 'r1']);
});

test('tapping a commenter opens their profile, with a tap area bigger than the name', () => {
  const item = readFileSync('src/components/comments/CommentItem.tsx', 'utf8');
  assert.match(item, /<TouchableOpacity\s+onPress=\{openProfile\}\s+hitSlop=\{\{ top: 10, bottom: 10, left: 6, right: 6 \}\}/);
  assert.match(item, /accessibilityLabel=\{`View \$\{name\}'s profile`\}/);
  assert.match(item, /else router\.push\(`\/profile\/\$\{item\.user_id\}` as any\)/);
  const sheet = readFileSync('src/components/comments/CommentsBottomSheet.tsx', 'utf8');
  assert.match(sheet, /sheetRef\.current\?\.dismiss\(\);\s*router\.push\(`\/profile\/\$\{userId\}` as any\)/);
});

test('share actions use the YRDLY share icon', () => {
  assert.match(readFileSync('src/components/SvgIcons.tsx', 'utf8'), /export function ShareIcon/);
  for (const file of ['src/components/posts/PostCard.tsx', 'src/app/events/[id]/index.tsx', 'src/app/profile/[id].tsx', 'src/app/(tabs)/profile.tsx', 'src/app/businesses/[id].tsx', 'src/app/settings/invite.tsx', 'src/app/invite/index.tsx']) {
    const source = readFileSync(file, 'utf8');
    assert.match(source, /<ShareIcon /, file);
    assert.doesNotMatch(source, /name="share|name='share|'share-outline'|name="forward"/, file);
  }
});
