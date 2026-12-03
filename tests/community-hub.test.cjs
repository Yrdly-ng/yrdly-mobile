const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const read = (file) => fs.readFileSync(file, 'utf8');

test('Community directory no longer duplicates the People destination', () => {
  const hub = read('src/components/communities/CommunityHub.tsx');
  assert.match(hub, /type CommunitySection = 'businesses' \| 'groups'/);
  assert.match(hub, /router\.push\('\/\(tabs\)\/catalog\?mode=discover'/);
  assert.match(hub, /label: 'Businesses'/);
  assert.match(hub, /label: 'Groups'/);
  assert.doesNotMatch(hub, /PeopleDirectory/);
});

test('People destination consolidates discovery and My Connections', () => {
  const people = read('src/components/people/DiscoverPeopleSection.tsx');
  for (const expected of [
    "type PeopleMode = 'discover' | 'connections'",
    "label: 'Recommended'",
    "label: 'Nearby'",
    "label: 'My Area'",
    "label: 'Mutual Connections'",
    "label: 'All People'",
    'My Connections',
    "connectionTab === 'sent'",
    'handleCancelSentRequest',
  ]) assert.ok(people.includes(expected), `People hub should include ${expected}`);
  assert.doesNotMatch(people, /CommunityHub|My circle|Sellers/);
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
