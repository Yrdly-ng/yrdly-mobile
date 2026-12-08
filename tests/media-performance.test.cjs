const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(file, mocks) {
  const output = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  const req = (name) => (name in mocks ? mocks[name] : require(name));
  new Function('module', 'exports', 'require', output)(mod, mod.exports, req);
  return mod.exports;
}

const calls = [];
const prep = load('src/lib/media/upload-image-prep.ts', {
  'react-native': { Image: { getSize: (_uri, ok) => ok(4032, 3024) } },
  'expo-image-manipulator': {
    SaveFormat: { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' },
    manipulateAsync: async (uri, actions, options) => {
      calls.push({ uri, actions, options });
      return { uri: 'file:///cache/small.jpg', width: 1920, height: 1440 };
    },
  },
});

const MB = 1024 * 1024;

test('large photos are shrunk by their long edge', () => {
  assert.deepEqual(
    prep.planImageUpload({ bucket: 'post-images', mime: 'image/jpeg', width: 4032, height: 3024 }),
    { action: 'encode', width: 1920, format: 'jpeg' },
  );
  assert.deepEqual(
    prep.planImageUpload({ bucket: 'post-images', mime: 'image/jpeg', width: 3024, height: 4032 }),
    { action: 'encode', height: 1920, format: 'jpeg' },
  );
});

test('avatars are kept small because they appear on every list', () => {
  assert.deepEqual(
    prep.planImageUpload({ bucket: 'user-avatars', mime: 'image/jpeg', width: 2000, height: 2000 }),
    { action: 'encode', width: 640, format: 'jpeg' },
  );
});

test('a photo saved as a huge PNG becomes JPEG, a small logo keeps PNG', () => {
  assert.equal(
    prep.planImageUpload({ bucket: 'catalog-items', mime: 'image/png', width: 2048, height: 2048, size: 10 * MB }).format,
    'jpeg',
  );
  assert.deepEqual(
    prep.planImageUpload({ bucket: 'post-images', mime: 'image/png', width: 512, height: 512, size: 80 * 1024 }),
    { action: 'keep' },
  );
});

test('right-sized but heavy photos are re-encoded, light ones are left alone', () => {
  assert.deepEqual(
    prep.planImageUpload({ bucket: 'post-images', mime: 'image/jpeg', width: 1200, height: 900, size: 3 * MB }),
    { action: 'encode', format: 'jpeg' },
  );
  assert.deepEqual(
    prep.planImageUpload({ bucket: 'post-images', mime: 'image/jpeg', width: 1200, height: 900, size: 300 * 1024 }),
    { action: 'keep' },
  );
});

test('evidence, GIFs and videos are never touched', () => {
  for (const input of [
    { bucket: 'dispute-evidence', mime: 'image/jpeg', width: 4000, height: 3000 },
    { bucket: 'reports', mime: 'image/jpeg', width: 4000, height: 3000 },
    { bucket: 'post-images', mime: 'image/gif', width: 4000, height: 3000 },
    { bucket: 'post-videos', mime: 'video/mp4', width: 4000, height: 3000 },
  ]) assert.deepEqual(prep.planImageUpload(input), { action: 'keep' }, input.bucket + ' ' + input.mime);
});

test('upload prep measures the photo, shrinks it and labels it as JPEG', async () => {
  calls.length = 0;
  const out = await prep.prepareImageForUpload(
    'post-images',
    { uri: 'file:///picked.heic', name: 'a.heic', type: 'image/heic' },
    'image/heic',
  );
  assert.equal(out.file.uri, 'file:///cache/small.jpg');
  assert.equal(out.mime, 'image/jpeg');
  assert.deepEqual(calls[0].actions, [{ resize: { width: 1920 } }]);
  assert.equal(calls[0].options.compress, prep.PHOTO_QUALITY);
});

test('upload prep falls back to the original file when shrinking fails', async () => {
  const failing = load('src/lib/media/upload-image-prep.ts', {
    'react-native': { Image: { getSize: (_uri, ok) => ok(4000, 3000) } },
    'expo-image-manipulator': { SaveFormat: {}, manipulateAsync: async () => { throw new Error('decode'); } },
  });
  const file = { uri: 'file:///picked.jpg', name: 'a.jpg', type: 'image/jpeg' };
  assert.deepEqual(await failing.prepareImageForUpload('post-images', file, 'image/jpeg'), { file, mime: 'image/jpeg' });
});

test('every upload goes through the shrink step', () => {
  const storage = readFileSync('src/lib/media/storage-service.ts', 'utf8');
  const upload = storage.slice(storage.indexOf('static async uploadFile('), storage.indexOf('createUploadTask('));
  assert.match(upload, /prepareImageForUpload\(/);
  assert.match(upload, /'Content-Type': mimeType|const mimeType = prepared\.mime/);
});

test('feed and grid images clear when a cell is recycled and stay in memory', () => {
  const files = [
    'src/components/posts/PostCard.tsx',
    'src/components/profile/ProfilePostGridItem.tsx',
    'src/components/marketplace/MarketplaceItemCard.tsx',
    'src/components/events/EventCard.tsx',
    'src/components/Avatar.tsx',
  ];
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    const images = source.match(/<Image\b[\s\S]*?\/>/g) || [];
    assert.ok(images.length, file);
    for (const image of images) {
      assert.match(image, /recyclingKey=/, `${file}: ${image.slice(0, 80)}`);
      assert.match(image, /cachePolicy="memory-disk"/, `${file}: ${image.slice(0, 80)}`);
    }
  }
});

test('hidden tabs are frozen', () => {
  const layout = readFileSync('src/app/(tabs)/_layout.tsx', 'utf8');
  assert.match(layout, /freezeOnBlur: true/);
});

test('production bundles drop console noise but keep errors', () => {
  const config = require(path.resolve('babel.config.js'))({ cache: () => {} });
  assert.deepEqual(config.env.production.plugins, ['./babel/strip-console']);
  const babel = require(require.resolve('@babel/core', { paths: [require.resolve('babel-preset-expo')] }));
  const code = babel.transformSync(
    "console.log('a'); const y = ok && console.warn('w'); console.error('keep');",
    { babelrc: false, configFile: false, plugins: [path.resolve('babel/strip-console.js')] },
  ).code;
  assert.doesNotMatch(code, /console\.(log|warn)/);
  assert.match(code, /console\.error\('keep'\)/);
});
