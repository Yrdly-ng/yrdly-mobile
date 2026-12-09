const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');

const read = (file) => readFileSync(file, 'utf8');
const service = read('src/lib/groups/group-service.ts');
const screen = read('src/app/groups/[id].tsx');
const form = read('src/app/groups/edit.tsx');
const section = read('src/components/groups/GroupsSection.tsx');
const composer = read('src/app/create-post.tsx');
const feed = read('src/hooks/posts/use-posts.tsx');

test('the old community code is gone; only redirects for old links remain', () => {
  for (const gone of [
    'src/components/communities',
    'src/lib/communities',
    'src/app/community-review.tsx',
    'src/app/(tabs)/community.tsx',
  ]) {
    assert.equal(existsSync(gone), false, gone);
  }
  for (const file of ['src/app/communities/[id].tsx', 'src/app/communities/[id]/posts/[postId].tsx']) {
    assert.match(read(file), /<Redirect/, file);
  }
});

test('joining goes through group_members so the database decides active or pending', () => {
  assert.match(service, /from\('group_members'\)\.insert\(\{ group_id: groupId, user_id: userId \}\)/);
  assert.match(service, /error\.code !== '23505'/);
  // Creating, editing and deleting are checked on the server (phone, limits, content).
  assert.match(service, /api\.post<\{ group: Group \}>\('\/api\/groups'/);
  assert.match(service, /api\.patch<\{ group: Group \}>\('\/api\/groups'/);
  assert.match(service, /api\.delete\('\/api\/groups'/);
  assert.doesNotMatch(service, /from\('groups'\)\.(insert|update|delete)/);
});

test('group photos stay in the person’s own folder', () => {
  assert.match(service, /`\$\{userId\}\/groups\/\$\{unique\}\.\$\{extension\}`/);
  assert.match(service, /'community-images'/);
});

test('private groups hide posts from people who are not members', () => {
  assert.match(screen, /const canSeePosts = !!group && \(group\.privacy === 'public' \|\| isMember \|\| isAdmin\)/);
  assert.match(screen, /data=\{canSeePosts \? posts : \[\]\}/);
  assert.match(screen, /This group is private/);
  assert.match(screen, /Requested · Cancel/);
});

test('owners see join requests; leaving explains the handover', () => {
  assert.match(screen, /isOwner && pendingCount > 0/);
  assert.match(screen, /The longest-standing member will take over the group\./);
  assert.match(read('src/components/groups/GroupPeopleSheet.tsx'), /GroupService\.approve\(group\.id, userId\)/);
});

test('starting a group needs a verified phone', () => {
  assert.match(section, /if \(!profile\?\.phone_verified\)/);
  assert.match(section, /router\.push\('\/verify-phone'/);
  assert.match(form, /validateGroupInput\(input\)/);
  assert.match(form, /router\.replace\(`\/groups\/\$\{group\.id\}`/);
});

test('posting from a group sends group_id, keeps the draft separate and returns to the group', () => {
  assert.match(composer, /group\?: string/);
  assert.match(composer, /`post_group_\$\{params\.group\}`/);
  assert.match(composer, /group_id: groupId, category: 'General'/);
  assert.match(composer, /if \(groupId\) router\.replace\(`\/groups\/\$\{groupId\}`/);
});

test('the home feed adds posts from your groups and never shows other groups', () => {
  assert.match(feed, /GroupService\.myGroupIds\(/);
  assert.match(feed, /group_id\.in\./);
  assert.match(feed, /group_id\.is\.null/);
  assert.match(feed, /group:groups\(id, name\)/);
});
