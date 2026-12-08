const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const React = require('react');
const { act, create } = require('react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;

function setup({ platform = 'ios', supported = true, dark = false } = {}) {
  const listeners = new Map();
  let resolveTransparency;
  const source = ts.transpileModule(fs.readFileSync('src/components/navigation/NavigationSurface.tsx', 'utf8'), { compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', source)(name => {
    if (name === 'react') return React;
    if (name === 'react-native') return {
      View: 'View', Platform: { OS: platform }, StyleSheet: { create: value => value },
      AccessibilityInfo: {
        addEventListener: (event, handler) => { listeners.set(event, handler); return { remove: () => listeners.delete(event) }; },
        isReduceTransparencyEnabled: () => new Promise(resolve => { resolveTransparency = resolve; }),
        isReduceMotionEnabled: async () => false,
      },
    };
    if (name === '@callstack/liquid-glass') return { LiquidGlassView: 'LiquidGlass', isLiquidGlassSupported: supported };
    if (name === '../../context/ThemeContext') return { useAppTheme: () => ({ isDarkMode: dark }) };
    throw Error(name);
  }, module, module.exports);
  return { Component: module.exports.NavigationSurface, listeners, resolve: value => resolveTransparency(value) };
}

test('iOS starts opaque, enables supported glass, follows accessibility and removes listeners', async () => {
  const state = setup({ dark: true });
  let root;
  await act(async () => { root = create(React.createElement(state.Component, null, 'content')); });
  assert.equal(root.toJSON().type, 'View');
  await act(async () => state.resolve(false));
  assert.equal(root.toJSON().type, 'LiquidGlass');
  assert.equal(root.toJSON().props.colorScheme, 'dark');
  await act(async () => state.listeners.get('reduceMotionChanged')(true));
  assert.equal(root.toJSON().props.animated, false);
  await act(async () => state.listeners.get('reduceTransparencyChanged')(true));
  assert.equal(root.toJSON().type, 'View');
  await act(async () => root.unmount());
  assert.equal(state.listeners.size, 0);
});

test('Android and unsupported iOS keep a visible opaque surface and children', async () => {
  for (const options of [{ platform: 'android' }, { supported: false }]) {
    const state = setup(options);
    let root;
    await act(async () => { root = create(React.createElement(state.Component, null, 'content')); });
    if (options.platform !== 'android') await act(async () => state.resolve(false));
    assert.equal(root.toJSON().type, 'View');
    assert.deepEqual(root.toJSON().children, ['content']);
    assert.equal(root.toJSON().props.style[1].backgroundColor, '#FFFFFF');
    await act(async () => root.unmount());
  }
});

test('explicit tab theme override updates Android surface in both directions', async () => {
  const state = setup({ platform: 'android', dark: false });
  let root;
  await act(async () => { root = create(React.createElement(state.Component, { isDarkMode: false })); });
  assert.equal(root.toJSON().props.style[1].backgroundColor, '#FFFFFF');
  await act(async () => root.update(React.createElement(state.Component, { isDarkMode: true })));
  assert.equal(root.toJSON().props.style[1].backgroundColor, '#151A17');
  await act(async () => root.update(React.createElement(state.Component, { isDarkMode: false })));
  assert.equal(root.toJSON().props.style[1].backgroundColor, '#FFFFFF');
  await act(async () => root.unmount());
});

test('late preference lookup cannot override a newer accessibility event', async () => {
  const state = setup();
  let root;
  await act(async () => { root = create(React.createElement(state.Component)); });
  await act(async () => state.listeners.get('reduceTransparencyChanged')(true));
  await act(async () => state.resolve(false));
  assert.equal(root.toJSON().type, 'View');
  await act(async () => root.unmount());
});


test('the bottom navigation exposes five destinations and keeps Community as a hidden legacy route', () => {
  const layout = fs.readFileSync('src/app/(tabs)/_layout.tsx', 'utf8');
  const visibleTabs = [...layout.matchAll(/<Tabs\.Screen\s+name="([^"]+)"/g)]
    .filter((match) => !layout.slice(match.index, layout.indexOf('/>', match.index)).includes('href: null'))
    .map((match) => match[1]);
  assert.deepEqual(visibleTabs, ['index', 'catalog', 'create', 'messages', 'profile']);
  assert.match(layout, /name="community" options=\{\{ href: null \}\}/);
});

test('Explore Discover has one Communities destination and no duplicate directory banner', () => {
  const catalog = fs.readFileSync('src/app/(tabs)/catalog.tsx', 'utf8');
  const discover = fs.readFileSync('src/components/people/DiscoverPeopleSection.tsx', 'utf8');
  assert.match(catalog, /return <DiscoverPeopleSection search=\{search\} initialMode=\{initialMode\} \/>/);
  assert.doesNotMatch(catalog, /YRDLY COMMUNITY|People, businesses & groups/);
  assert.match(discover, /<CommunityHub searchQuery=\{search\} visible=\{mode === 'communities'\} \/>/);
  assert.doesNotMatch(discover, /CommunitiesContent/);
  assert.match(discover, /mode === 'communities'/);
  assert.match(discover, /Nearby/);
  assert.match(discover, /My Connections/);
  const hub = fs.readFileSync('src/components/communities/CommunityHub.tsx', 'utf8');
  for (const label of ['People', 'Businesses', 'Clubs']) assert.ok(hub.includes(label));
});


test('Community directory has a back path to Explore when opened from a deep link', () => {
  const community = fs.readFileSync('src/app/(tabs)/community.tsx', 'utf8');
  assert.match(community, /accessibilityLabel="Back to Explore"/);
  assert.match(community, /router\.canGoBack\(\)/);
  assert.match(community, /router\.replace\('\/\(tabs\)\/catalog'/);
});


test('Explore Marketplace keeps its title, category controls and listings in one vertical scroll surface', () => {
  const catalog = fs.readFileSync('src/app/(tabs)/catalog.tsx', 'utf8');
  const marketplace = catalog.slice(catalog.indexOf('function MarketplaceSection'), catalog.indexOf('// ─── EVENTS SECTION'));
  assert.match(marketplace, /<FlashList/);
  assert.match(marketplace, /ListHeaderComponent=/);
  assert.match(marketplace, /Buy & sell nearby/);
  assert.match(marketplace, /DiscoveryCategoryChips values=\{CATS\}/);
  assert.match(marketplace, /renderItem=\{\(\{ item, index \}\)/);
  // The primary listing surface is the FlashList; nested ScrollViews are allowed inside filter sheets/modals.
  assert.match(marketplace, /<FlashList[\s\S]*ListHeaderComponent=[\s\S]*renderItem=/);
});

test('Businesses directories scroll as one list and the Explore Businesses tab omits the redundant slideshow', () => {
  const catalog = fs.readFileSync('src/app/(tabs)/catalog.tsx', 'utf8');
  const businessHub = fs.readFileSync('src/components/businesses/BusinessHub.tsx', 'utf8');
  const places = catalog.slice(catalog.indexOf('function PlacesSection'), catalog.indexOf('// ─── MAIN EXPLORE TAB'));
  assert.doesNotMatch(catalog, /ParticipatingBusinessesShowcase/);
  assert.match(catalog, /activeTab === 'Businesses'[\s\S]*?<PlacesSection/);
  assert.match(places, /<FlashList/);
  assert.match(places, /ListHeaderComponent=/);
  assert.match(businessHub, /const directoryHeader =/);
  assert.match(businessHub, /<FlatList[\s\S]*ListHeaderComponent=\{directoryHeader\}/);
  assert.doesNotMatch(businessHub, /<ScrollView/);
});
