const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const root = path.join(__dirname, '..');
const chat = fs.readFileSync(path.join(root, 'src/app/chat/[id].tsx'), 'utf8');
const composerSource = fs.readFileSync(path.join(root, 'src/components/chat/ChatComposer.tsx'), 'utf8');

function loadComposer() {
  const { outputText } = ts.transpileModule(composerSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 },
  });
  const loaded = new Module('ChatComposer.js');
  loaded.paths = Module._nodeModulePaths(root);
  const stubs = {
    react: { useSyncExternalStore: () => '' },
    'react/jsx-runtime': { jsx: () => null, jsxs: () => null },
    'react-native': {},
    '@expo/vector-icons': {},
    'react-native-unistyles': { useUnistyles: () => ({ theme: { colors: {} } }) },
  };
  loaded.require = (id) => stubs[id];
  loaded._compile(outputText, 'ChatComposer.js');
  return loaded.exports;
}

test('the composer rides the keyboard on the UI thread, with no relayout per frame', () => {
  assert.doesNotMatch(chat, /KeyboardAvoidingView/);
  assert.doesNotMatch(chat, /keyboardVisible|Keyboard\.addListener/);
  assert.match(chat, /<KeyboardStickyView offset=\{\{ closed: 0, opened: composerLift \}\}>/);
  assert.match(chat, /renderScrollComponent=\{renderChatScroll\}/);
  assert.match(chat, /<KeyboardChatScrollView[\s\S]*?inverted[\s\S]*?offset=\{composerLift\}/);
  // Closed: room for the home indicator. Open: 10pt above the keyboard.
  assert.match(chat, /const composerBottom = Math\.max\(insets\.bottom, 24\);\s*const composerLift = composerBottom - 10;/);
});

test('jumping to the newest message accounts for the iOS keyboard inset', () => {
  assert.doesNotMatch(chat, /scrollToOffset\(\{ offset: 0/);
  assert.match(chat, /offset: Platform\.OS === 'ios' \? -listInsetTop\.current : 0/);
});

test('typing does not re-render the chat screen', () => {
  assert.doesNotMatch(chat, /inputText/);
  assert.match(chat, /<ChatDraftField draft=\{draft\} onSubmit=\{sendMessage\} \/>/);
  assert.match(chat, /<ChatSendButton draft=\{draft\} sending=\{sending\} onPress=\{sendMessage\} \/>/);
});

test('the draft store notifies only on real changes', () => {
  const { createChatDraft } = loadComposer();
  const draft = createChatDraft();
  let calls = 0;
  const stop = draft.subscribe(() => calls++);
  draft.set('hi');
  draft.set('hi');
  assert.equal(draft.get(), 'hi');
  assert.equal(calls, 1);
  stop();
  draft.set('');
  assert.equal(calls, 1);
  assert.equal(draft.get(), '');
});
