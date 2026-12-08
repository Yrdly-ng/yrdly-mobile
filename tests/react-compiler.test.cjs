const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Resolve the compiler the way the app build does: through babel-preset-expo.
const presetDir = fs.realpathSync(path.join(__dirname, '..', 'node_modules', 'babel-preset-expo'));
const fromPreset = (id) => require.resolve(id, { paths: [presetDir] });
const tsPresetPath = fromPreset('@babel/preset-typescript');
const babel = require(require.resolve('@babel/core', { paths: [fs.realpathSync(path.dirname(tsPresetPath))] }));
const reactCompiler = require(fromPreset('babel-plugin-react-compiler'));

function skippedFunctions(file) {
  const skipped = [];
  babel.transformSync(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), {
    filename: path.join(__dirname, '..', file),
    babelrc: false,
    configFile: false,
    presets: [[tsPresetPath, { isTSX: true, allExtensions: true }]],
    plugins: [
      [
        reactCompiler,
        {
          target: '19',
          panicThreshold: 'NONE',
          logger: {
            logEvent(_file, event) {
              if (event.kind === 'CompileError' || event.kind === 'PipelineError') {
                const detail = event.detail;
                skipped.push(`L${event.fnLoc?.start?.line}: ${detail?.reason || detail?.options?.reason || detail}`);
              }
            },
          },
        },
      ],
    ],
  });
  return [...new Set(skipped)];
}

test('the React Compiler is on for app builds', () => {
  const config = fs.readFileSync(path.join(__dirname, '..', 'app.config.js'), 'utf8');
  assert.match(config, /experiments:\s*\{[^}]*reactCompiler: true/);
});

// These render once per row while scrolling. The compiler skips any component that has
// try/finally, a throw inside try, import() or a direct shared-value write, so keep those
// in module-level helpers.
for (const file of [
  'src/components/marketplace/MarketplaceItemCard.tsx',
  'src/components/events/EventCard.tsx',
]) {
  test(`${path.basename(file)} is fully optimised by the React Compiler`, () => {
    assert.deepEqual(skippedFunctions(file), []);
  });
}

test('PostCard is optimised by the React Compiler (only the video player is skipped)', () => {
  const skipped = skippedFunctions('src/components/posts/PostCard.tsx');
  assert.equal(skipped.length, 1, skipped.join('\n'));
  // Setting player.muted mutates a hook result; that component mounts only for the visible video.
  assert.match(skipped[0], /cannot be modified/);
});
