const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const read = (file) => fs.readFileSync(file, 'utf8');

test('mobile Communities destination contains People, Businesses and Groups', () => {
  const hub = read('src/components/communities/CommunityHub.tsx');
  for (const expected of [
    "label: 'People'",
    "label: 'Businesses'",
    "label: 'Groups'",
    '<PeopleDirectory searchQuery={searchQuery} />',
    '<BusinessHub searchQuery={searchQuery} />',
    '<CommunitiesContent embedded visible={visible} communityType="interest" searchQuery={searchQuery} hideSearch />',
  ]) {
    assert.ok(hub.includes(expected), `Community hub should include ${expected}`);
  }
});

test('Explore Communities mode opens the unified hub, not the old directory alone', () => {
  const discover = read('src/components/people/DiscoverPeopleSection.tsx');
  assert.match(discover, /import \{ CommunityHub \}/);
  assert.match(discover, /<CommunityHub searchQuery=\{search\} visible=\{mode === 'communities'\} \/>/);
});

test('People directory uses the privacy-safe discoverable-people RPC', () => {
  const people = read('src/components/people/PeopleDirectory.tsx');
  for (const expected of [
    "supabase.rpc('search_discoverable_people'",
    'p_search: query',
    'p_filter: filter',
    'p_limit: PAGE_SIZE',
    'p_offset: nextPage * PAGE_SIZE',
    "type PeopleFilter = 'recommended' | 'all' | 'neighbors' | 'mutuals'",
    'query.length < 2',
  ]) {
    assert.ok(people.includes(expected), `People directory should include ${expected}`);
  }
});

test('mobile Groups search remains constrained to interest communities and invitation data carries its type', () => {
  const service = read('src/lib/communities/community-service.ts');
  assert.match(service, /if \(opts\.type\) \{\s*q = q\.eq\('type', opts\.type\);/s);
  assert.match(service, /community:communities\(id,name,description,avatar_url,type\)/);
});

test('Groups directory filters joined groups, search results, invitations and submissions to interest communities', () => {
  const groups = read('src/components/communities/CommunitiesContent.tsx');
  assert.match(groups, /communityType\?: CommunityType/);
  assert.match(groups, /type: communityType/);
  assert.match(groups, /community\.type === communityType/);
  assert.match(groups, /invite\.community\?\.type === communityType/);
  assert.match(groups, /item\.type === communityType/);
});


test('legacy Community route reuses the exact same unified hub as Explore', () => {
  const route = read('src/app/(tabs)/community.tsx');
  assert.match(route, /import \{ CommunityHub \} from '@\/components\/communities\/CommunityHub'/);
  assert.match(route, /<CommunityHub searchQuery=\{searchQuery\} \/>/);
  assert.match(route, /accessibilityLabel="Back to Explore"/);
  assert.doesNotMatch(route, /type Section = 'people' \| 'businesses' \| 'groups'/);
  assert.doesNotMatch(route, /from '.*CommunitiesContent'/);
  assert.doesNotMatch(route, /from '.*BusinessImage'/);
});


test('mobile Community section selection is reflected in route params for web parity', () => {
  const hub = read('src/components/communities/CommunityHub.tsx');
  assert.match(hub, /useLocalSearchParams/);
  assert.match(hub, /router\.setParams\(\{ section: nextSection \}\)/);
  assert.match(hub, /accessibilityRole="tablist"/);
  assert.match(hub, /accessibilityState=\{\{ selected: active \}\}/);
});
