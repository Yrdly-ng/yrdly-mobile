const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
function loadAuth(overrides = {}) {
  const calls = [];
  const auth = {
    signInWithOAuth: async (options) => {
      calls.push(['oauth', options]);
      return { data: { url: 'https://auth.example/authorize' }, error: null };
    },
    exchangeCodeForSession: async (code) => {
      calls.push(['exchange', code]);
      return { data: { session: { user: { id: 'user' } } }, error: null };
    },
    setSession: async (tokens) => {
      calls.push(['session', tokens]);
      return { data: { session: { user: { id: 'user' } } }, error: null };
    },
    ...overrides.auth,
  };
  const module = { exports: {} };
  const source = ts.transpileModule(fs.readFileSync('src/lib/auth/auth-service.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function('require', 'module', 'exports', source)(
    (id) => {
      if (id.includes('session-policy')) return {};
      if (id === '../telemetry') return { trackAccountCreated: (uid, method) => calls.push(['signup', uid, method]), recordAuthDiagnostic: (provider, stage) => calls.push(['auth-diagnostic', provider, stage]), captureAppError: (error, context) => calls.push(['auth-error', error?.message, context]) };
      if (id === '../telemetry/acquisition') return { readNativeSignupAttribution: async () => ({}) };
      if (id.includes('supabase/supabase')) return { supabase: { auth } };
      if (id === 'expo-auth-session')
        return { makeRedirectUri: () => 'yrdlymobile://auth/callback' };
      if (id === 'expo-web-browser')
        return {
          maybeCompleteAuthSession() {},
          openAuthSessionAsync: async (...args) => {
            calls.push(['browser', ...args]);
            if (overrides.browserError) throw overrides.browserError;
            return (
              overrides.result || {
                type: 'success',
                url: 'yrdlymobile://auth/callback?code=valid-code',
              }
            );
          },
        };
      if (id === 'react-native') return {Platform:{OS:overrides.platform || 'android'}};
      if (id === 'expo-crypto') return {randomUUID:()=> 'raw-nonce',CryptoDigestAlgorithm:{SHA256:'sha256'},digestStringAsync:async()=> 'hashed-nonce'};
      if (id === 'expo-apple-authentication') return {
        isAvailableAsync:async()=>true,AppleAuthenticationScope:{FULL_NAME:0,EMAIL:1},
        signInAsync:async options=>{calls.push(['apple',options]);if(overrides.appleError)throw overrides.appleError;return overrides.credential || {identityToken:'fixture-token'};}
      };
      if (id === 'expo-linking') return {};
      throw new Error(id);
    },
    module,
    module.exports
  );
  return { service: module.exports.AuthService, calls };
}
test('Apple starts native OAuth browser and completes PKCE session', async () => {
  const { service, calls } = loadAuth();
  const result = await service.signInWithApple();
  assert.equal(result.error, null);
  assert.equal(calls.find(([name]) => name === 'oauth')[1].options.skipBrowserRedirect, true);
  assert.ok(calls.some(([name]) => name === 'browser'));
  assert.ok(calls.some(([name, code]) => name === 'exchange' && code === 'valid-code'));
});
test('Apple session errors do not report login success', async () => {
  const { service } = loadAuth({
    auth: {
      exchangeCodeForSession: async () => ({
        data: { session: null },
        error: new Error('Expired code'),
      }),
    },
  });
  assert.match((await service.signInWithApple()).error?.message || '', /Expired code/);
});

test('OAuth cancellation never exchanges or creates a session', async () => {
  const { service, calls } = loadAuth({ result: { type: 'cancel' } });
  assert.deepEqual(await service.signInWithApple(), { data: null, error: null });
  assert.equal(
    calls.some(([name]) => name === 'exchange' || name === 'session'),
    false
  );
});
test('OAuth accepts implicit tokens and rejects malformed or foreign callbacks', async () => {
  const implicit = loadAuth({
    result: { type: 'success', url: 'yrdlymobile://auth/callback#access_token=a&refresh_token=b' },
  });
  assert.equal((await implicit.service.signInWithApple()).error, null);
  assert.deepEqual(implicit.calls.find(([name]) => name === 'session')[1], {
    access_token: 'a',
    refresh_token: 'b',
  });
  for (const url of [
    'yrdlymobile://auth/callback',
    'https://other.example/auth/callback?code=x',
    'yrdlymobile://auth/callback#error=access_denied',
  ]) {
    const attempt = loadAuth({ result: { type: 'success', url } });
    assert.ok((await attempt.service.signInWithApple()).error);
    assert.equal(
      attempt.calls.some(([name]) => name === 'exchange' || name === 'session'),
      false
    );
  }
});
test('Google OAuth records privacy-safe stage diagnostics on success', async () => {
  const { service, calls } = loadAuth();
  const result = await service.signInWithGoogle();
  assert.equal(result.error, null);
  assert.deepEqual(
    calls.filter(([name]) => name === 'auth-diagnostic').map(([, provider, stage]) => [provider, stage]),
    [
      ['google', 'started'],
      ['google', 'oauth_request'],
      ['google', 'browser_session'],
      ['google', 'callback_validation'],
      ['google', 'session_exchange'],
      ['google', 'session_validation'],
      ['google', 'completed'],
    ]
  );
  assert.equal(calls.some(([name]) => name === 'auth-error'), false);
});

test('Google OAuth records failure stage without logging callback secrets', async () => {
  const secret = 'do-not-log-this-token';
  const { service, calls } = loadAuth({
    result: { type: 'success', url: `yrdlymobile://auth/callback?error=access_denied&error_description=${secret}` },
  });
  const result = await service.signInWithGoogle();
  assert.ok(result.error);
  assert.ok(calls.some(([name, provider, stage]) => name === 'auth-diagnostic' && provider === 'google' && stage === 'callback_validation_failed'));
  const failure = calls.find(([name]) => name === 'auth-error');
  assert.equal(failure[2], 'auth.google.oauth');
  assert.equal(JSON.stringify(calls).includes(secret), false);
});

test('Google retains browser flow and propagates failed token persistence', async () => {
  const { service, calls } = loadAuth({
    result: { type: 'success', url: 'yrdlymobile://auth/callback#access_token=a&refresh_token=b' },
    auth: {
      setSession: async () => ({
        data: { session: null },
        error: new Error('Cannot save session'),
      }),
    },
  });
  assert.match((await service.signInWithGoogle()).error.message, /Cannot save session/);
  assert.equal(calls.find(([name]) => name === 'oauth')[1].provider, 'google');
});

test('native iOS Apple sign-in binds the hashed challenge to the raw Supabase nonce', async()=>{
 let tokenArgs;const r=loadAuth({platform:'ios',auth:{signInWithIdToken:async args=>{tokenArgs=args;return {data:{session:{user:{id:'u'}}},error:null}}}});
 assert.equal((await r.service.signInWithApple()).error,null);assert.equal(r.calls.find(x=>x[0]==='apple')[1].nonce,'hashed-nonce');
 assert.deepEqual(tokenArgs,{provider:'apple',token:'fixture-token',nonce:'raw-nonce'});assert.equal(r.calls.some(x=>x[0]==='browser'),false);
});
test('native Apple cancellation, missing identity token and server rejection are handled',async()=>{
 const cancelled=loadAuth({platform:'ios',appleError:{code:'ERR_REQUEST_CANCELED'}});assert.deepEqual(await cancelled.service.signInWithApple(),{data:null,error:null});
 const missing=loadAuth({platform:'ios',credential:{}});assert.match((await missing.service.signInWithApple()).error.message,/identity token/);
 const rejected=loadAuth({platform:'ios',auth:{signInWithIdToken:async()=>({data:{session:null},error:new Error('Rejected')})}});assert.match((await rejected.service.signInWithApple()).error.message,/Rejected/);
});


test('email signup emits account_created only for a new identity', async () => {
  const user = { id: '11111111-1111-4111-8111-111111111111', identities: [{ id: 'email' }] };
  const { service, calls } = loadAuth({ auth: { signUp: async () => ({ data: { user, session: null }, error: null }) } });
  const result = await service.signUp('new@example.test', 'secret', 'New User');
  assert.equal(result.error, null);
  assert.deepEqual(calls.filter(([name]) => name === 'signup'), [['signup', user.id, 'email']]);
});

test('email signup does not emit account_created for the existing-user identities-empty response', async () => {
  const user = { id: '11111111-1111-4111-8111-111111111111', identities: [] };
  const { service, calls } = loadAuth({ auth: { signUp: async () => ({ data: { user, session: null }, error: null }) } });
  const result = await service.signUp('existing@example.test', 'secret', 'Existing User');
  assert.match(result.error?.message || '', /already exists/i);
  assert.equal(calls.some(([name]) => name === 'signup'), false);
});

test('recent Google OAuth account creation emits signup telemetry, existing accounts do not', async () => {
  const user = { id: '11111111-1111-4111-8111-111111111111', created_at: new Date(Date.now() - 30_000).toISOString(), app_metadata: { provider: 'google' } };
  const { service, calls } = loadAuth({ auth: { exchangeCodeForSession: async () => ({ data: { session: { user } }, error: null }) } });
  await service.signInWithGoogle();
  assert.deepEqual(calls.filter(([name]) => name === 'signup'), [['signup', user.id, 'google']]);
  const oldUser = { ...user, created_at: new Date(Date.now() - 60 * 60_000).toISOString() };
  const existing = loadAuth({ auth: { exchangeCodeForSession: async () => ({ data: { session: { user: oldUser } }, error: null }) } });
  await existing.service.signInWithGoogle();
  assert.equal(existing.calls.some(([name]) => name === 'signup'), false);
});


test('Google OAuth lets Android select an available browser and diagnoses launch failures', async () => {
  const successful = loadAuth();
  assert.equal((await successful.service.signInWithGoogle()).error, null);
  const browserCall = successful.calls.find(([name]) => name === 'browser');
  assert.ok(browserCall);
  assert.equal(browserCall.length, 3, 'do not force Chrome; use the device default browser');

  const failed = loadAuth({ browserError: new Error('No compatible browser available') });
  const result = await failed.service.signInWithGoogle();
  assert.match(result.error?.message || '', /No compatible browser/);
  assert.ok(failed.calls.some(([name, provider, stage]) =>
    name === 'auth-diagnostic' && provider === 'google' && stage === 'browser_session_failed'));
  assert.ok(failed.calls.some(([name]) => name === 'auth-error'));
});
