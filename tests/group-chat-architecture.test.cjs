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
