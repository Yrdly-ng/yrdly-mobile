const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const hook = fs.readFileSync('src/hooks/people/use-community-connections.ts', 'utf8');
const directory = fs.readFileSync('src/components/people/DiscoverPeopleSection.tsx', 'utf8');
const communityScreen = fs.readFileSync('src/app/(tabs)/community.tsx', 'utf8');
const privacy = fs.readFileSync('src/app/settings/privacy.tsx', 'utf8');

test('Nearby obtains foreground coordinates only after opt-in and queries the radius RPC', () => {
  assert.match(hook, /requestForegroundPermissionsAsync/);
  assert.match(hook, /getCurrentPositionAsync/);
  assert.match(hook, /nearby_enabled/);
  assert.match(hook, /rpc\('nearby_people'/);
  assert.match(hook, /p_radius_meters: radiusMeters/);
  assert.doesNotMatch(hook, /resolveNearbyLocation/);
});

test('Nearby offers user-selected radii and a clear opt-in action', () => {
  assert.match(directory, /\[5000, 10000, 25000\]/);
  assert.match(directory, /Enable Nearby/);
});

test('turning off Nearby clears the short-lived presence', () => {
  assert.match(privacy, /clear_nearby_presence/);
  assert.match(privacy, /nearby_enabled/);
});


test('People discovery supports all five destinations without requiring GPS outside Nearby', () => {
  assert.match(hook, /CommunityFilterTab = 'recommended' \| 'nearby' \| 'my_area' \| 'mutuals' \| 'all'/);
  assert.match(hook, /rpc\('search_discoverable_people'/);
  assert.match(hook, /p_filter: activeFilterTab/);
  assert.match(hook, /p_search: searchTrim\.length >= 2 \? searchTrim : null/);
  assert.match(hook, /if \(activeFilterTab === 'nearby'\)/);
  assert.match(directory, /Recommended/);
  assert.match(directory, /Nearby/);
  assert.match(directory, /My Area/);
  assert.match(directory, /Mutual Connections/);
  assert.match(directory, /All People/);
  assert.doesNotMatch(directory, /Sellers|Neighbors|My circle/);
});

test('My Connections exposes incoming, outgoing and accepted relationships', () => {
  assert.match(hook, /setRequests\(incomingRequests\)/);
  assert.match(hook, /setSentRequests\(outgoingRequests\)/);
  assert.match(hook, /handleCancelSentRequest/);
  assert.match(directory, /connectionTab === 'requests'/);
  assert.match(directory, /connectionTab === 'sent'/);
  assert.match(directory, /handleCancelSentRequest/);
});

test('People discovery RPC implements My Area and legacy Neighbors filters using profile-level area only', () => {
  const migration = fs.readFileSync('supabase/migrations/20261203110000_people_discovery_consolidation.sql', 'utf8');
  assert.match(migration, /v_filter NOT IN \('all', 'neighbors', 'mutuals', 'sellers', 'recommended', 'my_area'\)/);
  assert.match(migration, /u\.home_lga/);
  assert.match(migration, /u\.home_state/);
  assert.match(migration, /v_filter NOT IN \('my_area', 'neighbors'\)/);
  assert.match(migration, /p_filter <> 'neighbors'/);
  assert.match(migration, /CREATE OR REPLACE FUNCTION public\.search_discoverable_people\([\s\S]*p_search text DEFAULT NULL/);
});

test('Nearby does not enable the account preference until foreground location permission is granted', () => {
  const permissionCheck = hook.indexOf('requestForegroundPermissionsAsync');
  const enablePreference = hook.indexOf('updateProfile({ nearby_enabled: true })');
  assert.ok(permissionCheck >= 0 && enablePreference > permissionCheck);
  assert.match(hook, /getForegroundPermissionsAsync/);
  assert.match(hook, /AppState\.addEventListener/);
});

test('discovery errors are visible and provide a retry path', () => {
  assert.match(hook, /setDiscoverError/);
  assert.match(directory, /discoverError/);
  assert.match(directory, /Try again/);
  assert.match(directory, /fetchDiscover\(0, true\)/);
});
