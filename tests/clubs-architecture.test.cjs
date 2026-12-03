const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const read = (file) => fs.readFileSync(file, "utf8");

test("mobile Community hub uses Clubs as the canonical section and keeps legacy group links working", () => {
  const hub = read("src/components/communities/CommunityHub.tsx");
  assert.match(hub, /key: 'clubs', label: 'Clubs'/);
  assert.match(hub, /requestedSection === 'groups' \? 'clubs'/);
  assert.match(hub, /section === 'clubs'/);
});

test("mobile interest directory is presented as Clubs with discovery filters", () => {
  const directory = read("src/components/communities/CommunitiesContent.tsx");
  assert.match(directory, /'Your Clubs'/);
  assert.match(directory, /'Clubs'/);
  assert.match(directory, /'My Clubs'/);
  assert.match(directory, /'Discover Clubs'/);
  assert.match(directory, /'Create a Club'/);
  assert.match(directory, /'Club name'/);
  assert.match(directory, /'Discover clubs or start one of your own.'/);
  assert.match(directory, /tab === 'discover'/);
});

test("mobile Club submissions retain moderator approval and interest type", () => {
  const service = read("src/lib/communities/community-service.ts");
  assert.match(service, /type: 'interest'/);
  assert.match(service, /approval_status: 'pending'/);
  assert.match(service, /This club is already awaiting approval/);
  const policy = read('supabase/migrations/20261202004645_community_policy_consolidation.sql');
  assert.match(policy, /CREATE POLICY communities_insert_authenticated/);
  assert.match(policy, /type = 'interest'/);
  assert.match(policy, /approval_status = 'pending'/);
  assert.match(policy, /u.phone_verified = true/);
  const directory = read('src/components/communities/CommunitiesContent.tsx');
  assert.match(directory, /Your club will appear after a moderator approves it/);
  assert.match(service, /static async submitCommunity/);
});

test("mobile Club workspace and management use Club-specific labels", () => {
  const workspace = read("src/app/communities/[id].tsx");
  const management = read("src/components/communities/CommunityManagement.tsx");
  assert.match(workspace, /communityLabel = community\?\.type === 'interest' \? 'club'/);
  assert.match(workspace, /communityTitle = community\?\.type === 'interest' \? 'Club'/);
  assert.match(workspace, /\{communityTitle\} rules/);
  assert.match(management, /communityLabel = community\.type === 'interest' \? 'club'/);
  assert.match(management, /communityTitle = community\.type === 'interest' \? 'Club'/);
  assert.match(management, /\$\{communityTitle\} settings/);
});
