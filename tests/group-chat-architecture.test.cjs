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
