const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const read = (file) => fs.readFileSync(file, "utf8");

test("mobile My Connections exposes mutual, incoming and outgoing relationships", () => {
  const hook = read("src/hooks/people/use-community-connections.ts");
  const screen = read("src/components/people/DiscoverPeopleSection.tsx");
  assert.match(hook, /const \[sentRequests, setSentRequests\]/);
  assert.match(hook, /const outgoingRequests = followingList/);
  assert.match(hook, /!followerIds\.has\(f\.following_id\)/);
  assert.match(hook, /handleCancelSentRequest/);
  assert.match(hook, /following_id: targetUserId/);
  assert.match(screen, /sentRequests\.length > 0/);
  assert.match(screen, /SENT REQUESTS/);
  assert.match(screen, /handleCancelSentRequest\(request\.id\)/);
  assert.match(screen, /My Connections/);
  const directory = read('src/components/people/PeopleDirectory.tsx');
  assert.match(directory, /useState<PeopleFilter>\('recommended'\)/);
  assert.match(directory, /supabase\.rpc\('recommended_people'/);
});

test("mobile discovery labels distinguish Nearby scope from My Area and Mutual Connections", () => {
  const screen = read("src/components/people/DiscoverPeopleSection.tsx");
  assert.match(screen, /Everyone Nearby/);
  assert.match(screen, /My Area/);
  assert.match(screen, /Mutual Connections/);
  assert.doesNotMatch(screen, /label: 'Sellers'/);
});
