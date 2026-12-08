const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

function load(flag) {
  const file = path.resolve('react-native.config.js');
  const before = process.env.EXPO_PUBLIC_YRDLY_GOOGLE_ANALYTICS;
  if (flag === undefined) delete process.env.EXPO_PUBLIC_YRDLY_GOOGLE_ANALYTICS;
  else process.env.EXPO_PUBLIC_YRDLY_GOOGLE_ANALYTICS = flag;
  delete require.cache[file];
  try {
    return require(file);
  } finally {
    if (before === undefined) delete process.env.EXPO_PUBLIC_YRDLY_GOOGLE_ANALYTICS;
    else process.env.EXPO_PUBLIC_YRDLY_GOOGLE_ANALYTICS = before;
    delete require.cache[file];
  }
}

test('iOS builds without analytics leave the Firebase pods out, so pod install passes', () => {
  for (const flag of [undefined, 'false', '']) {
    const { dependencies } = load(flag);
    for (const name of ['@react-native-firebase/app', '@react-native-firebase/analytics']) {
      assert.deepEqual(dependencies[name], { platforms: { ios: null } }, `${name} with flag ${JSON.stringify(flag)}`);
      // Only iOS is switched off; Android keeps Firebase.
      assert.equal('android' in dependencies[name].platforms, false);
    }
  }
});

test('an approved analytics build keeps Firebase linked', () => {
  assert.deepEqual(load('true').dependencies, {});
});
