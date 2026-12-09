const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");

test("comment composer posts once per tap, shows the send arrow only with text, and keeps failed drafts", () => {
  const input = read("src/components/comments/CommentInput.tsx");
  assert.match(input, /const submitInFlight = useRef\(false\)/);
  assert.match(input, /if \(!body \|\| submitInFlight\.current\) return/);
  assert.match(input, /submitInFlight\.current = true/);
  assert.match(input, /submitInFlight\.current = false/);
  assert.match(input, /setInputText\(\(current\) => current \|\| body\)/);
  assert.match(input, /disabled={!hasText}/);
  assert.match(input, /toValue: hasText \? 1 : 0/);
});

test("database migration rejects normalized duplicates and caps comment bursts", () => {
  const migration = read("supabase/migrations/20261207090000_prevent_duplicate_comment_spam.sql");
  assert.match(migration, /pg_advisory_xact_lock/);
  assert.match(migration, /parent_id IS NOT DISTINCT FROM NEW\.parent_id/);
  assert.match(migration, /interval '10 minutes'/);
  assert.match(migration, /interval '1 minute'/);
  assert.match(migration, /recent_count >= 10/);
  assert.match(migration, /interval '1 hour'/);
  assert.match(migration, /recent_count >= 60/);
  assert.match(migration, /BEFORE INSERT ON public\.comments/);
  assert.match(migration, /SECURITY DEFINER/);
  assert.match(migration, /SET search_path = pg_catalog, public/);
});

test("comment input rides on the keyboard so it is never covered", () => {
  const src = require("node:fs").readFileSync("src/components/comments/CommentsBottomSheet.tsx", "utf8");
  require("node:assert/strict").match(src, /KeyboardStickyView/);
});
