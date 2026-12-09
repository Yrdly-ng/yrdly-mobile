const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");

test("profile video thumbnails never import the native toolkit without checking it exists", () => {
  const grid = readFileSync("src/components/profile/ProfilePostGridItem.tsx", "utf8");
  assert.doesNotMatch(grid, /import\(['"]react-native-media-toolkit['"]\)/);
  assert.match(grid, /loadMediaToolkitIfAvailable/);
});

test("the loader checks for the hybrid object before loading the toolkit module", () => {
  const loader = readFileSync("src/lib/media/media-toolkit.ts", "utf8");
  assert.ok(loader.indexOf("hasHybridObject('MediaToolkit')") < loader.indexOf("await import('react-native-media-toolkit')"));
  assert.match(loader, /catch \{\s*return null;/);
});

test("no other screen imports the toolkit directly", () => {
  const { execSync } = require("node:child_process");
  const hits = execSync("grep -rln \"import('react-native-media-toolkit')\" src || true").toString().trim().split("\n").filter(Boolean);
  assert.deepEqual(hits.sort(), ["src/lib/media/media-toolkit.ts", "src/lib/media/native-video-editor.ts"]);
});

test("release shrinking keeps the native media toolkit classes", () => {
  const cfg = readFileSync("app.config.js", "utf8");
  assert.match(cfg, /-keep class com\.mediatoolkit\.\*\* \{ \*; \}/);
  assert.match(cfg, /-keep class com\.margelo\.nitro\.\*\* \{ \*; \}/);
});
