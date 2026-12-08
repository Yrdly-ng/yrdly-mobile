const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');

const chat = readFileSync('src/app/chat/[id].tsx', 'utf8');
const styleBlock = (name) => {
  const match = chat.match(new RegExp(`\\n  ${name}: \\{([\\s\\S]*?)\\n?  \\},?\\n`));
  return match ? match[1] : chat.match(new RegExp(`\\n  ${name}: \\{([^\\n]*)\\},`))?.[1] ?? '';
};

test('bubble width is capped against the full-width row, never against its own text', () => {
  // A percentage cap on the bubble inside a shrink-to-fit wrapper made "Yeah" wrap to
  // "Yea / h" and clipped the reflowed line under the time.
  assert.match(chat, /bubbleWrap: \{ maxWidth: '80%' \}/);
  assert.match(chat, /msgRow: \{ marginVertical: 2, width: '100%' \}/);
  assert.doesNotMatch(styleBlock('bubble'), /maxWidth/);
  assert.match(chat, /<View style=\{stylesheet\.bubbleWrap\}>/);
});

test('the time sits inside the last line and its slot never splits across lines', () => {
  assert.match(chat, /<Text style=\{stylesheet\.bubbleTimeSpacer\}>\{spacer\}<\/Text>/);
  assert.match(chat, /\.replace\(\s*\/\\s\/g,\s*'\\u00A0'\s*\)/);
  assert.match(chat, /bubbleTimeSpacer: \{[^}]*color: 'transparent'/);
  assert.match(chat, /bubbleMeta: \{ position: 'absolute'/);
});

test('own bubbles keep dark text on lime in light and dark themes', () => {
  assert.match(chat, /const MINE_TEXT = '#0B140C';/);
  assert.match(chat, /const textColor = isMine \? MINE_TEXT/);
  assert.doesNotMatch(chat, /color: isMine \? theme\.colors\.DARK/);
});

test('the conversation renders memoised rows in an inverted list with no scroll-to-end jumps', () => {
  assert.match(chat, /const MessageRow = React\.memo\(function MessageRow/);
  assert.match(chat, /data=\{listData\}\n\s+inverted/);
  assert.doesNotMatch(chat, /scrollToEnd/);
  assert.match(chat, /const renderMessage = useCallback\(/);
  assert.match(chat, /messagesById\.get\(item\.reply_to_message_id\)/);
  assert.match(chat, /const onViewableItemsChanged = useCallback\(/);
  assert.match(chat, /onEndReached=\{\(\) => \{/);
  assert.match(chat, /reachedStart\.current = true/);
});

test('a failed message can be retried by tapping the bubble', () => {
  assert.match(chat, /onPress=\{failed \? \(\) => actions\.current\.retry\(item\) : undefined\}/);
  assert.match(chat, /'Not sent · Tap to retry'/);
});
