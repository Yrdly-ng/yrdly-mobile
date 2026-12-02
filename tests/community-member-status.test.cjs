const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const service = fs.readFileSync(path.join(root, 'src/lib/communities/community-service.ts'), 'utf8');
const management = fs.readFileSync(path.join(root, 'src/components/communities/CommunityManagement.tsx'), 'utf8');
const directory = fs.readFileSync(path.join(root, 'src/components/communities/CommunitiesContent.tsx'), 'utf8');
const communityDetail = fs.readFileSync(path.join(root, 'src/app/communities/[id].tsx'), 'utf8');

test('community member queries default to active memberships and support a banned-only view', () => {
  assert.match(service, /members\(id: string, query = '', page = 0, status: 'active' \| 'banned' = 'active'\)/);
  assert.match(service, /\.eq\('status', status\)/);
  assert.match(management, /tab === 'banned'.*CommunityService\.members\(community\.id, query, 0, 'banned'\)/s);
  assert.match(management, /label: 'Banned members'/);
  assert.match(management, /community\.owner_id \? 'Recover ownership' : 'Assign owner'/);
  assert.match(management, /\['members', 'banned'\]\.includes\(tab\)/);
  assert.match(service, /sort\?: 'popular' \| 'active' \| 'newest'/);
  assert.match(service, /last_activity_at/);
  assert.match(service, /nullsFirst: false/);
  assert.match(service, /community:communities\(id,name,description,avatar_url,type\)/);
  assert.match(directory, /value === 'active'/);
  assert.match(directory, /activityLabel/);
  assert.match(directory, /'QUIET'/);
  assert.match(communityDetail, /Kick off your group/);
  assert.match(directory, /discoverSort/);
  assert.match(directory, /'Popular'/);
});
