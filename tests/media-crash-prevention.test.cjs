const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { create, act } = require('react-test-renderer');
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function load(file, mocks = {}) {
  const mod = { exports: {} };
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
    },
    fileName: file,
  }).outputText;
  new Function('require', 'module', 'exports', js)(
    (id) => {
      if (id in mocks) return mocks[id];
      if (id.startsWith('.')) return load(path.resolve(path.dirname(file), id + '.ts'), mocks);
      return require(id);
    },
    mod,
    mod.exports
  );
  return mod.exports;
}
const { mediaUrls } = load('src/lib/media/media-urls.ts');

test('malformed, mixed and oversized stored media cannot escape as native image/video sources', () => {
  for (const value of [
    null,
    undefined,
    0,
    {},
    '{"private":"payload"}',
    '[broken',
    'null',
    '[1,{},null]',
    'x'.repeat(100001),
  ])
    assert.deepEqual(mediaUrls(value), []);
  assert.deepEqual(mediaUrls('["https://fixture.invalid/a.jpg",null,123,"javascript:alert(1)"]'), [
    'https://fixture.invalid/a.jpg',
  ]);
  assert.deepEqual(
    mediaUrls([
      ' https://fixture.invalid/a.jpg ',
      'https://fixture.invalid/a.jpg',
      'file:///image.jpg',
    ]),
    ['https://fixture.invalid/a.jpg', 'file:///image.jpg']
  );
  assert.equal(
    mediaUrls(Array.from({ length: 1000 }, (_, i) => `https://fixture.invalid/${i}.jpg`)).length,
    50
  );
  assert.deepEqual(mediaUrls('https://fixture.invalid/legacy.jpg'), [
    'https://fixture.invalid/legacy.jpg',
  ]);
});

test('profile grids extract still-frame thumbnails without mounting video players', () => {
  const source = fs.readFileSync('src/components/profile/ProfilePostGridItem.tsx', 'utf8');
  assert.match(source, /MediaToolkit\.getThumbnail/);
  assert.match(source, /video_thumbnail_url/);
  assert.doesNotMatch(source, /from ['"]expo-video['"]|useVideoPlayer|<VideoView/);
});

test('feed players are unmounted for offscreen slides, blurred screens and background state', async () => {
  const file = 'src/components/posts/PostCard.tsx';
  const source = ts.createSourceFile(
    file,
    fs.readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
  let expression;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'PostVideo')
      expression = node.initializer.getText(source);
    ts.forEachChild(node, visit);
  }
  visit(source);
  assert.ok(expression);
  let focused = true,
    allocated = 0;
  const listeners = new Set();
  const AppState = {
    currentState: 'active',
    addEventListener: (_, cb) => {
      listeners.add(cb);
      return { remove: () => listeners.delete(cb) };
    },
  };
  function ActivePostVideo() {
    React.useEffect(() => {
      allocated++;
      return () => allocated--;
    }, []);
    return null;
  }
  const globals = {
    React,
    AppState,
    ActivePostVideo,
    Image: 'Image',
    View: 'View',
    useState: React.useState,
    useEffect: React.useEffect,
    useIsFocused: () => focused,
  };
  const js = ts.transpileModule(`const Preview=${expression};`, {
    fileName: 'fixture.tsx',
    compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
  }).outputText;
  const Preview = new Function(...Object.keys(globals), `${js};return Preview;`)(
    ...Object.values(globals)
  );
  const props = { post: { video_thumbnail_url: 'https://fixture.invalid/poster.jpg' } };
  let tree;
  await act(async () => {
    tree = create(React.createElement(Preview, { ...props, isVisible: false }));
  });
  assert.equal(allocated, 0);
  await act(async () => {
    tree.update(React.createElement(Preview, { ...props, isVisible: true }));
  });
  assert.equal(allocated, 1);
  await act(async () => {
    AppState.currentState = 'background';
    for (const cb of listeners) cb('background');
  });
  assert.equal(allocated, 0);
  await act(async () => {
    AppState.currentState = 'active';
    for (const cb of listeners) cb('active');
  });
  assert.equal(allocated, 1);
  await act(async () => {
    focused = false;
    tree.update(
      React.createElement(Preview, { ...props, post: { ...props.post }, isVisible: true })
    );
  });
  assert.equal(allocated, 0);
  await act(async () => {
    tree.unmount();
  });
  assert.equal(listeners.size, 0);
});
