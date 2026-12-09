const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

test("mobile creation forms offer a State/LGA fallback with no coordinates", () => {
  const picker = fs.readFileSync("src/components/location/AreaFallback.tsx", "utf8");
  assert.doesNotMatch(picker, /lat|lng/);
  for (const f of [
    "src/app/businesses/create.tsx",
    "src/app/create-event.tsx",
    "src/app/create-for-sale.tsx",
  ]) {
    const src = fs.readFileSync(f, "utf8");
    assert.match(src, /<AreaFallback/, f);
  }
});
