const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync, existsSync } = require("node:fs");

test("the chime is bundled and its Android channel uses it", () => {
  assert.ok(existsSync("assets/sounds/yrdly.wav"));
  assert.match(readFileSync("app.config.js", "utf8"), /sounds: \["\.\/assets\/sounds\/yrdly\.wav"\]/);
  const hook = readFileSync("src/hooks/notifications/use-push-notifications.ts", "utf8");
  assert.match(hook, /setNotificationChannelAsync\('yrdly-alerts'[\s\S]*sound: 'yrdly\.wav'/);
});
