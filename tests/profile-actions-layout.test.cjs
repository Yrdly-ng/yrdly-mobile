const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');

const screen = readFileSync('src/app/profile/[id].tsx', 'utf8');
const style = name => screen.match(new RegExp(name + ': \\{([^}]*)\\}'))?.[1] ?? '';

test('the profile action buttons share one row and shrink instead of running past the screen edge', () => {
  const row = style('actionRow');
  assert.match(row, /flexDirection: 'row'/);
  assert.doesNotMatch(row, /flexWrap/);
  const button = style('btnAction');
  assert.match(button, /flex: 1/);
  assert.match(button, /minWidth: 0/);
  assert.doesNotMatch(button, /flexBasis|flexGrow/);
  assert.match(style('btnActionTxt'), /flexShrink: 1/);
});

test('each action label stays on one line and shrinks a little on narrow screens', () => {
  const labels = screen.split('stylesheet.btnActionTxt').length - 1;
  assert.equal(labels, 3);
  const row = screen.slice(screen.indexOf('<View style={stylesheet.actionRow}>'), screen.indexOf('{/* Tabs */}'));
  assert.equal((row.match(/numberOfLines=\{1\}/g) || []).length, 3);
  assert.equal((row.match(/adjustsFontSizeToFit/g) || []).length, 3);
});
