const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function loadAttribution({ platform = 'android', referrer = '', initialUrl = null } = {}) {
  const file = path.resolve('src/lib/telemetry/acquisition.ts');
  const compiled = ts.transpileModule(readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', compiled)(
    (id) => {
      if (id === 'expo-application') return { getInstallReferrerAsync: async () => referrer };
      if (id === 'expo-linking') return { getInitialURL: async () => initialUrl };
      if (id === 'react-native') return { Platform: { OS: platform } };
      throw new Error('Unexpected import: ' + id);
    },
    module,
    module.exports
  );
  return module.exports;
}

test('Android signup attribution combines Play install referrer and launch campaign safely', async () => {
  const api = loadAttribution({
    referrer: 'utm_source=google&utm_medium=cpc&utm_campaign=search_brand&gclid=private-click-id',
    initialUrl: 'https://app.yrdly.ng/?utm_source=instagram&utm_medium=paid_social&utm_campaign=december_launch&token=private',
  });
  const result = await api.readNativeSignupAttribution();
  assert.deepEqual(result, {
    acquisition_first_source: 'google',
    acquisition_first_medium: 'cpc',
    acquisition_first_campaign: 'search_brand',
    acquisition_last_source: 'instagram',
    acquisition_last_medium: 'paid_social',
    acquisition_last_campaign: 'december_launch',
  });
  assert.equal(JSON.stringify(result).includes('private'), false);
});

test('Android install referrer can be relative query data and safely defaults to unknown', async () => {
  const fromPlay = await loadAttribution({
    referrer: 'utm_source=google-play&utm_medium=organic',
  }).readNativeSignupAttribution();
  assert.equal(fromPlay.acquisition_first_source, 'google-play');
  assert.equal(fromPlay.acquisition_first_medium, 'organic');
  const unknown = await loadAttribution({ platform: 'ios' }).readNativeSignupAttribution();
  assert.equal(unknown.acquisition_first_source, 'unknown');
  assert.equal(unknown.acquisition_last_medium, 'unknown');
});

test('invalid campaign values and click identifiers are never forwarded', async () => {
  const result = await loadAttribution({
    platform: 'ios',
    initialUrl: 'https://app.yrdly.ng/?utm_source=TikTok&utm_medium=Paid-Social&utm_campaign=bad%20campaign&gclid=private',
  }).readNativeSignupAttribution();
  assert.deepEqual(result, {
    acquisition_first_source: 'tiktok',
    acquisition_first_medium: 'paid-social',
    acquisition_last_source: 'tiktok',
    acquisition_last_medium: 'paid-social',
  });
  assert.equal(Object.values(result).some(value => String(value).includes('private')), false);
});
