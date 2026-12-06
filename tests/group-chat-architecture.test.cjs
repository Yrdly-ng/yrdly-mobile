const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");

test("mobile Messages supports group creation and group-specific filtering", () => {
  const screen = read("src/app/(tabs)/messages.tsx");
  assert.match(screen, /create_group_conversation/);
  assert.match(screen, /type === 'group'/);
  assert.match(screen, /Group chat/);
});

test("mobile chat renders system events and applies server-side delete RPCs", () => {
  const chat = read("src/app/chat/[id].tsx");
  assert.match(chat, /message_type === 'system'/);
  assert.match(chat, /delete_message_for_me/);
  assert.match(chat, /delete_message_for_everyone/);
  assert.match(chat, /GroupChatDetailsSheet/);
});

test("mobile group details use server-authorized membership and invite operations", () => {
  const details = read("src/components/messages/GroupChatDetailsSheet.tsx");
  for (const rpc of [
    "update_group_conversation",
    "add_group_members",
    "set_group_chat_mute",
    "create_group_chat_invite",
    "join_group_chat_invite",
    "revoke_group_chat_invite",
    "leave_group_conversation",
    "transfer_group_ownership",
    "change_group_member_role",
    "remove_group_member",
  ]) {
    if (rpc === "join_group_chat_invite") continue; // joined by the dedicated invite route
    assert.ok(details.includes(rpc), `missing group operation: ${rpc}`);
  }
});

test("mobile invite links join through the hashed-token RPC", () => {
  const invite = read("src/app/group-invite/[token].tsx");
  assert.match(invite, /join_group_chat_invite/);
  assert.match(invite, /router\.replace\(\`\/chat\//);
});

test("mobile group messages trigger the server-validated notification route", () => {
  const chat = read("src/app/chat/[id].tsx");
  assert.match(chat, /onGroupMessageSent/);
});

test("mobile triggers persisted group event notifications after group actions", () => {
  const triggers = read("src/lib/notifications/notification-triggers.ts");
  const service = read("src/lib/notifications/notification-service.ts");
  const routing = read("src/lib/notifications/notification-routing.ts");
  assert.match(triggers, /onGroupEvent/);
  assert.match(triggers, /NotificationService\.createGroupEventNotifications/);
  assert.doesNotMatch(triggers, /group_chat_audit_log/);
  assert.match(service, /createGroupEventNotifications/);
  assert.match(routing, /group_update/);
  assert.match(routing, /group_mention/);
});

test("mobile notifications include a Messages filter for group events", () => {
  const screen = read("src/app/notifications.tsx");
  assert.match(screen, /'Messages'/);
  assert.match(screen, /'group_invite'/);
  assert.match(screen, /'group_update'/);
  assert.match(screen, /'group_mention'/);
});

test("mobile message edits use the author-checked server RPC", () => {
  const chat = read("src/app/chat/[id].tsx");
  assert.match(chat, /rpc\('edit_message'/);
  assert.doesNotMatch(chat, /from\('messages'\)[\s\S]{0,100}\.update\(\{ text:/);
});

test("mobile group event notifications identify the exact audit action", () => {
  const service = read("src/lib/notifications/notification-service.ts");
  const triggers = read("src/lib/notifications/notification-triggers.ts");
  const details = read("src/components/messages/GroupChatDetailsSheet.tsx");
  const messages = read("src/app/(tabs)/messages.tsx");
  assert.match(service, /createGroupEventNotifications\(conversationId: string, action: string\)/);
  assert.match(triggers, /onGroupEvent\(conversationId: string, action: string\)/);
  assert.match(details, /'member_left'/);
  assert.match(details, /rpc === 'remove_group_member'[\s\S]*'member_removed'/);
  assert.match(details, /rpc === 'change_group_member_role'[\s\S]*'member_role_changed'/);
  assert.match(details, /'ownership_transferred'/);
  assert.match(details, /onGroupEvent\(conversationId, 'group_updated'\)/);
  assert.match(details, /onGroupEvent\(conversationId, 'members_added'\)/);
  assert.match(messages, /'group_created'/);
  assert.match(read("src/app/group-invite/[token].tsx"), /'member_joined_by_invite'/);
});

test("mobile group notifications preflight conversation access", () => {
  const routing = read("src/lib/notifications/notification-routing.ts");
  for (const type of ["group_invite", "group_update", "group_mention"]) {
    assert.ok(routing.includes(type), "mobile routing must include " + type);
  }
  assert.match(routing, /table: 'conversations'/);
});


test("group messages route as group notifications and open their originating conversation", () => {
  const routing = read("src/lib/notifications/notification-routing.ts");
  const service = read("src/lib/notifications/notification-service.ts");
  const chat = read("src/app/chat/[id].tsx");
  assert.match(routing, /case 'group_message'/);
  assert.match(service, /'group_message'/);
  assert.match(chat, /'group_message'/);
});

test("group chat supports username autocomplete and server-backed mentions", () => {
  const chat = read("src/app/chat/[id].tsx");
  assert.match(chat, /select\('id,name,username,avatar_url'\)/);
  assert.match(chat, /mentionSuggestions/);
  assert.match(chat, /@' \+ member\.username/);
  assert.match(chat, /onGroupMessageSent/);
});

test("group replies are swipe-triggered, persisted and quoted in the message bubble", () => {
  const chat = read("src/app/chat/[id].tsx");
  assert.match(chat, /<Swipeable/);
  assert.match(chat, /onSwipeableOpen=\{\(\) => setReplyToMessage\(item\)\}/);
  assert.match(chat, /reply_to_message_id/);
  assert.match(chat, /item\.reply_to_message_id/);
});

test("group photo changes are restricted to group admins and appear in conversation avatars", () => {
  const details = read("src/components/messages/GroupChatDetailsSheet.tsx");
  const messages = read("src/app/(tabs)/messages.tsx");
  assert.match(details, /StorageService\.uploadFile\('group-avatars'/);
  assert.match(details, /rpc\('set_group_avatar'/);
  assert.match(details, /role !== 'owner' && role !== 'admin'/);
  assert.match(messages, /conversation\.avatar_url/);
  assert.match(details, /groupAvatarUrl/);
});

test("profile crashes are isolated by a profile-level error boundary", () => {
  const profile = read("src/app/profile/[id].tsx");
  assert.match(profile, /<ErrorBoundary screenName="Profile">/);
  assert.match(profile, /OtherUserProfileContent/);
});

test("Nearby defaults to five kilometres while preserving the explicit three radius choices", () => {
  const hook = read("src/hooks/people/use-community-connections.ts");
  const directory = read("src/components/people/DiscoverPeopleSection.tsx");
  assert.match(hook, /useState\(5000\)/);
  assert.match(directory, /\[5000, 10000, 25000\]/);
});

test("mobile group chat renders sender photos and real member avatars in settings", () => {
  const chat = read("src/app/chat/[id].tsx");
  const details = read("src/components/messages/GroupChatDetailsSheet.tsx");
  assert.match(chat, /select\('id,name,username,avatar_url'\)/);
  assert.match(chat, /const senderAvatar =/);
  assert.match(chat, /borderRadius: 16/);
  assert.match(details, /member\.avatar_url \?/);
  assert.match(details, /contentFit="cover"/);
});

test("mobile group details expose hide and leave actions without deleting for everyone", () => {
  const details = read("src/components/messages/GroupChatDetailsSheet.tsx");
  assert.match(details, /hide_group_conversation/);
  assert.match(details, /leave_group_conversation/);
  assert.match(details, /Hide group chat/);
  assert.match(details, /Leave group/);
  assert.match(details, /does not delete the group for other members/);
});

test("mobile group notification delivery retries once and reports final failures", () => {
  const triggers = read("src/lib/notifications/notification-triggers.ts");
  const chat = read("src/app/chat/[id].tsx");
  assert.match(triggers, /attempt < 2/);
  assert.match(triggers, /throw lastError/);
  assert.match(chat, /captureAppError\(error, 'chat\.group_notification_delivery'\)/);
});

test("mobile clears group mention notifications when the originating chat is opened", () => {
  const chat = read("src/app/chat/[id].tsx");
  assert.match(chat, /'group_mention'/);
});
