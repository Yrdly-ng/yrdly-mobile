const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const chat = fs.readFileSync('src/app/chat/[id].tsx', 'utf8');
const profile = fs.readFileSync('src/app/profile/[id].tsx', 'utf8');
const errorBoundary = fs.readFileSync('src/components/ErrorBoundary.tsx', 'utf8');
const nearby = fs.readFileSync('src/hooks/people/use-community-connections.ts', 'utf8');
const routing = fs.readFileSync('src/lib/notifications/notification-routing.ts', 'utf8');

test('group chat supports member username suggestions and inserts a mention token', () => {
  assert.match(chat, /select\('id,name,username'\)/);
  assert.match(chat, /mentionSuggestions/);
  assert.match(chat, /'@' \+ member\.username/);
});

test('messages can be replied to with swipe actions and persist the reply reference', () => {
  assert.match(chat, /renderLeftActions/);
  assert.match(chat, /setReplyToMessage\(item\)/);
  assert.match(chat, /reply_to_message_id: replyToMessage\.id/);
  assert.match(chat, /reply_to_message_id: message\.reply_to_message_id/);
});

test('profile route is protected by a screen-level error boundary', () => {
  assert.match(profile, /<ErrorBoundary screenName="Profile">/);
  assert.match(profile, /<OtherUserProfileContent \/>/);
  assert.match(errorBoundary, /app\.error_boundary\.\$\{screenTag\}/);
});

test('Nearby keeps explicit foreground permission and defaults to five kilometres', () => {
  assert.match(nearby, /requestForegroundPermissionsAsync/);
  assert.match(nearby, /nearby_enabled/);
  assert.match(nearby, /useState\(5000\)/);
  assert.match(nearby, /p_radius_meters: radiusMeters/);
});

test('group message notifications route to the matching conversation', () => {
  assert.match(routing, /case 'group_message':/);
  assert.match(routing, /'group_message'/);
});

test('own and public profile media grids remain three columns', () => {
  const ownProfile = fs.readFileSync('src/app/(tabs)/profile.tsx', 'utf8');
  assert.match(ownProfile, /const numColumns = 3/);
  assert.match(profile, /const numColumns = 3/);
});
