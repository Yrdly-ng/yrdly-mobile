const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function load(path, requireModule) {
  const module = { exports: {} };
  vm.runInNewContext(
    ts.transpileModule(readFileSync(path, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    { module, exports: module.exports, require: requireModule }
  );
  return module.exports;
}

test('mobile onboarding has a local State and LGA fallback independent of Google Places', () => {
  const lgas = require('../src/data/lgas.json');
  const location = load('src/lib/location/geocoding-service.ts', (id) => {
    if (id === 'expo-location') return {};
    if (id === '../supabase/supabase') return { supabase: {} };
    if (id === '../../data/lgas.json') return lgas;
    throw new Error(`Unexpected import: ${id}`);
  });

  const states = location.getAllStates();
  assert.ok(states.length >= 36, 'Expected Nigerian states in the local dataset');
  assert.ok(states.includes('Lagos'));
  assert.ok(location.getLgasForState('Lagos').includes('Ikeja'));
});

test('onboarding allows an administrative area without fabricating exact coordinates', () => {
  const screen = readFileSync('src/app/(onboarding)/profile2.tsx', 'utf8');
  assert.match(screen, /Choose State/);
  assert.match(screen, /Choose Local Government Area/);
  assert.match(screen, /Google Maps is not required/);
  assert.match(screen, /if \(!postState \|\| !postLga\)/);
  assert.doesNotMatch(screen, /if \(!postState \|\| !postLga \|\| postLat === null \|\| postLng === null\)/);
  assert.match(screen, /home_lat: postLat/);
  assert.match(screen, /home_lng: postLng/);
  assert.match(screen, /postLat !== null && postLng !== null/);
  assert.match(screen, /: null,/);
});

test('onboarding does not navigate away when the profile location save fails', () => {
  const screen = readFileSync('src/app/(onboarding)/profile2.tsx', 'utf8');
  const save = screen.indexOf('await updateProfile({');
  const navigation = screen.indexOf("router.replace('/(tabs)' as any)");
  const catchBlock = screen.indexOf('} catch (e) {', save);
  assert.ok(save >= 0 && catchBlock > save && navigation > save);
  assert.ok(navigation < catchBlock, 'Navigation must stay inside the successful save path');
  assert.match(screen, /We could not save your location\. Please try again\./);
});
