const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('theme context re-renders on a theme switch by reading themeName through the hook', () => {
  const src = read('src/context/ThemeContext.tsx');
  assert.match(src, /const \{ rt \} = useUnistyles\(\)/);
  assert.match(src, /rt\.themeName === 'light'/);
  assert.doesNotMatch(src, /UnistylesRuntime\.themeName ===/);
});

test('profile photo grid uses the same media parsing as the grid tile', () => {
  for (const file of ['src/app/(tabs)/profile.tsx', 'src/app/profile/[id].tsx']) {
    const src = read(file);
    assert.match(src, /hasPostMedia\(/, file);
    assert.doesNotMatch(src, /image_urls\?\.length/, file);
  }
});

test('hasPostMedia treats empty or unparseable media fields as text', () => {
  const src = read('src/lib/media/media-urls.ts');
  assert.match(src, /export function hasPostMedia/);
  assert.match(src, /mediaUrls\(post\.image_urls\)\.length > 0/);
});

test('comments sheet footer keeps one identity so the composer is never remounted', () => {
  const src = read('src/components/comments/CommentsBottomSheet.tsx');
  const footer = src.slice(src.indexOf('const renderFooter = useCallback('));
  const body = footer.slice(0, footer.indexOf('const showSkeleton'));
  assert.match(body, /\[footerStore\]\s*\);/);
  assert.doesNotMatch(body, /handleSubmit|replyingTo|editing\b/);
  assert.match(src, /useSyncExternalStore\(store\.subscribe/);
});
