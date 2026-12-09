const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');

const card = readFileSync('src/components/posts/PostCard.tsx', 'utf8');
const header = card.slice(card.indexOf('Two fixed lines'), card.indexOf('ellipsis-horizontal'));

test('long names shrink to one line and keep the badge beside them', () => {
  assert.match(header, /flexShrink: 1,\s*fontFamily: 'Outfit-Bold'/);
  assert.match(header, /numberOfLines=\{1\}\s*>\s*\{post\.user\?\.name/);
  assert.match(header, /<View style=\{\{ flexShrink: 0 \}\}>\s*<VerifiedBadge/);
  assert.doesNotMatch(header, /flexWrap: 'wrap'/);
});

test('time comes first and time · place stay on one line', () => {
  const meta = header.slice(header.indexOf('marginTop: 2'));
  assert.ok(meta.indexOf('timeAgo(') < meta.indexOf('postPlace'), 'time is never the part that gets cut');
  assert.match(meta, /\{' · '\}/);
  // Group posts name their group instead of the place, linking to it.
  assert.match(meta, /post\.group && !hideGroupLabel \?[\s\S]*in \{post\.group\.name\}[\s\S]*: \(\s*postPlace\s*\)/);
  assert.match(header, /<Text\s+numberOfLines=\{1\}\s+style=\{\{\s*marginTop: 2/);
  assert.match(card, /const postPlace = \[postWard, postArea\]\.filter\(Boolean\)\.join\(', '\) \|\| '@neighbour'/);
});
