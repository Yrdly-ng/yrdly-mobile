const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const configured = {
  EXPO_PUBLIC_POSTHOG_API_KEY: 'phc_test',
  EXPO_PUBLIC_SENTRY_DSN: 'https://public@example.invalid/1',
};

// Run the actual modules, replacing only SDK boundaries and build-time env.
function loadTelemetry({ env = configured, dev = false, failures = {}, crashedLastRun = false } = {}) {
  const calls = [];
  const replayCalls = [];
  const eventProperties = [];
  const capturedEvents = [];
  const breadcrumbs = [];
  let sentryOptions;
  let posthogOptions;
  const call = (name, ...args) => {
    calls.push([name, ...args]);
    if (failures[name] === 'throw') throw new Error('SDK unavailable');
    if (failures[name] === 'reject') return Promise.reject(new Error('Offline'));
  };
  class PostHog {
    constructor(key, options) {
      call('posthog.init', key);
      posthogOptions = options;
    }
    startSessionRecording() { replayCalls.push('start'); }
    stopSessionRecording() { replayCalls.push('stop'); }
    captureException(error, properties) { return call('posthog.exception', error.message, properties); }
    identify(id, properties) {
      return call('identify', id, properties);
    }
    reset() {
      return call('reset');
    }
    screen(name, properties) {
      eventProperties.push(properties);
      return call('screen', name);
    }
    capture(event, properties) {
      capturedEvents.push({ event, properties });
      eventProperties.push(properties);
      return call('capture', event);
    }
    flush() {
      return call('posthog.flush');
    }
  }
  const sdk = {
    addBreadcrumb(crumb) {
      const safe = sentryOptions.beforeBreadcrumb(crumb);
      if (safe) breadcrumbs.push(safe);
      if (breadcrumbs.length > 20) breadcrumbs.shift();
    },
    getCurrentScope() { return { clearBreadcrumbs: () => { breadcrumbs.length = 0; } }; },
    crashedLastRun: async () => crashedLastRun,
    init(options) {
      call('sentry.init');
      sentryOptions = options;
    },
    mobileReplayIntegration(options) {
      return { name: 'MobileReplay', options };
    },
    setUser(user) {
      return call('user', user);
    },
    setTag(...args) {
      return call('tag', ...args);
    },
    captureException(...args) {
      return call('exception', ...args);
    },
    flush(...args) {
      return call('sentry.flush', ...args);
    },
  };
  const cache = new Map();
  function load(file) {
    if (cache.has(file)) return cache.get(file).exports;
    const module = { exports: {} };
    cache.set(file, module);
    if (file.endsWith('.json')) return require(file);
    const compiled = ts.transpileModule(readFileSync(file, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    }).outputText;
    new Function('require', 'module', 'exports', 'process', '__DEV__', compiled)(
      (id) => {
        if (id === '@sentry/react-native') return sdk;
        if (id === 'posthog-react-native') return PostHog;
        if (id === 'react-native') return { Platform: { OS: 'android' } };
        if (id === 'expo-device') return { modelName: 'Pixel 8', manufacturer: 'Google', deviceType: 1, DeviceType: { PHONE: 1, TABLET: 2, TV: 3, DESKTOP: 4 } };
        assert.ok(id.startsWith('.'), `Unexpected import: ${id}`);
        return load(path.resolve(path.dirname(file), id.endsWith('.json') ? id : `${id}.ts`));
      },
      module,
      module.exports,
      { env },
      dev
    );
    return module.exports;
  }
  return {
    api: load(path.resolve('src/lib/telemetry/index.ts')),
    calls,
    replayCalls,
    capturedEvents,
    breadcrumbs,
    eventProperties,
    get sentryOptions() {
      return sentryOptions;
    },
    get posthogOptions() {
      return posthogOptions;
    },
  };
}

test('missing configuration, development default, and kill switch do not initialize or transmit', async () => {
  for (const options of [
    { env: {} },
    { dev: true },
    { env: { ...configured, EXPO_PUBLIC_TELEMETRY_DISABLED: 'true' } },
  ]) {
    const { api, calls } = loadTelemetry(options);
    api.initializeTelemetry();
    api.setTelemetryUser(USER_A);
    api.trackScreen('chat/[id]');
    api.trackEvent('message_sent');
    api.captureAppError(new Error('private content'), 'chat.send');
    await api.flushTelemetry();
    assert.deepEqual(calls, []);
  }
});

test('signup telemetry identifies without email, deduplicates in-process, and keeps only a validated method', () => {
  const runtime = loadTelemetry();
  const attribution = {
    acquisition_first_source: 'instagram',
    acquisition_first_medium: 'paid_social',
    acquisition_first_campaign: 'december_launch',
    acquisition_last_source: 'google',
    acquisition_last_medium: 'cpc',
  };
  runtime.api.trackAccountCreated(USER_A, 'google', attribution);
  runtime.api.trackAccountCreated(USER_A, 'google', attribution);
  assert.equal(runtime.capturedEvents.filter(({ event }) => event === 'account_created').length, 1);
  const captured = runtime.capturedEvents.find(({ event }) => event === 'account_created');
  assert.equal(captured.properties.signup_method, 'google');
  assert.equal(captured.properties.acquisition_first_source, 'instagram');
  assert.equal(captured.properties.acquisition_last_medium, 'cpc');
  assert.equal(captured.properties.email, undefined);
  const sanitized = runtime.posthogOptions.before_send({
    event: 'account_created', uuid: 'event-id', timestamp: '2026-11-27T00:00:00.000Z',
    properties: {
      signup_method: 'google', app_platform: 'android', email: 'private@example.test',
      home_state: 'Lagos', $is_identified: true, ...attribution,
      acquisition_last_campaign: 'invalid campaign with spaces',
      raw_referrer: 'https://private.example/?gclid=secret', gclid: 'secret',
    },
  });
  assert.equal(sanitized.properties.signup_method, 'google');
  assert.equal(sanitized.properties.app_platform, 'android');
  assert.equal(sanitized.properties.home_state, 'Lagos');
  assert.equal(sanitized.properties.acquisition_first_source, 'instagram');
  assert.equal(sanitized.properties.acquisition_first_campaign, 'december_launch');
  assert.equal(sanitized.properties.acquisition_last_medium, 'cpc');
  assert.equal(sanitized.properties.acquisition_last_campaign, undefined);
  assert.equal(sanitized.properties.raw_referrer, undefined);
  assert.equal(sanitized.properties.gclid, undefined);
  assert.equal(sanitized.properties.email, undefined);
});

test('mobile onboarding events are deduplicated per user and meaningful-action type, with action type privacy-filtered', () => {
  const runtime = loadTelemetry();
  runtime.api.initializeTelemetry();
  runtime.api.setTelemetryUser(USER_A, null);
  runtime.api.trackOnboardingEvent('onboarding_profile_completed');
  runtime.api.trackOnboardingEvent('onboarding_profile_completed');
  runtime.api.trackOnboardingEvent('onboarding_home_reached');
  runtime.api.trackOnboardingMeaningfulAction('community_post');
  runtime.api.trackOnboardingMeaningfulAction('community_post');
  runtime.api.trackOnboardingMeaningfulAction('business_message');
  const captured = runtime.capturedEvents.filter(({ event }) => event.startsWith('onboarding_'));
  assert.deepEqual(captured.map(({ event }) => event), [
    'onboarding_profile_completed',
    'onboarding_home_reached',
    'onboarding_meaningful_action',
    'onboarding_meaningful_action',
  ]);
  assert.deepEqual(captured.slice(2).map(({ properties }) => properties.action_type), ['community_post', 'business_message']);
  const sanitized = runtime.posthogOptions.before_send({
    event: 'onboarding_meaningful_action', uuid: 'event-id', timestamp: '2026-11-27T00:00:00.000Z',
    properties: { action_type: 'community_post', text: 'private post text', email: 'private@example.test', app_platform: 'android' },
  });
  assert.equal(sanitized.properties.action_type, 'community_post');
  assert.equal(sanitized.properties.text, undefined);
  assert.equal(sanitized.properties.email, undefined);
  assert.equal(runtime.posthogOptions.before_send({
    event: 'onboarding_meaningful_action', properties: { action_type: 'unsupported', text: 'private' },
  }).properties.action_type, undefined);
});

test('initialization is once-only and services work independently with either PostHog key name', () => {
  for (const keyName of ['EXPO_PUBLIC_POSTHOG_API_KEY', 'EXPO_PUBLIC_POSTHOG_KEY']) {
    const { api, calls } = loadTelemetry({ env: { [keyName]: 'project-key' } });
    api.initializeTelemetry();
    api.initializeTelemetry();
    api.trackEvent('business_saved');
    assert.deepEqual(calls, [
      ['posthog.init', 'project-key'],
      ['capture', 'business_saved'],
    ]);
  }
  const { api, calls } = loadTelemetry({
    env: { EXPO_PUBLIC_SENTRY_DSN: configured.EXPO_PUBLIC_SENTRY_DSN },
  });
  api.initializeTelemetry();
  api.initializeTelemetry();
  api.captureAppError(new Error('error'), 'app.logger');
  assert.deepEqual(
    calls.map(([name]) => name),
    ['sentry.init', 'user', 'exception']
  );
});

test('debug requires an explicit opt-in and retains the same privacy protections', () => {
  const runtime = loadTelemetry({
    dev: true,
    env: { ...configured, EXPO_PUBLIC_TELEMETRY_DEBUG: 'true' },
  });
  runtime.api.initializeTelemetry();
  assert.equal(runtime.sentryOptions.environment, 'development');
  assert.equal(runtime.sentryOptions.sendDefaultPii, false);
  assert.equal(runtime.posthogOptions.enableSessionReplay, false);
});

test('Sentry records masked sessions and error replays without duplicate recorders or content breadcrumbs', () => {
  const runtime = loadTelemetry({ env: { EXPO_PUBLIC_SENTRY_DSN: configured.EXPO_PUBLIC_SENTRY_DSN } });
  runtime.api.initializeTelemetry();
  const options = runtime.sentryOptions;
  const integrations = options.integrations(
    ['ReactNativeErrorHandlers', 'Breadcrumbs', 'HttpContext', 'MobileReplay'].map((name) => ({
      name,
    }))
  );
  assert.equal(options.replaysSessionSampleRate, 0.1);
  assert.equal(options.replaysOnErrorSampleRate, 1);
  assert.deepEqual(
    integrations.map(({ name }) => name),
    ['ReactNativeErrorHandlers', 'MobileReplay']
  );
  const replay = integrations.find(({ name }) => name === 'MobileReplay').options;
  assert.equal(replay.maskAllText, true);
  assert.equal(replay.maskAllImages, true);
  assert.equal(replay.maskAllVectors, true);
  assert.equal(replay.networkCaptureBodies, false);
  assert.deepEqual(replay.networkDetailAllowUrls, []);
  for (const view of [
    'MKMapView',
    'GMSMapView',
    'com.google.android.gms.maps.MapView',
    'WKWebView',
    'android.webkit.WebView',
    'ExpoVideo.VideoView',
    'ExpoCamera.CameraView',
    'android.view.SurfaceView',
    'android.view.TextureView',
  ]) {
    assert.ok(replay.maskedViewClasses.includes(view), `${view} must stay masked`);
  }
  // Native unhandled rejections use handled:true; do not exclude these from capture.
  assert.equal(replay.beforeErrorSampling, undefined);
  assert.equal(options.beforeBreadcrumb({ message: 'private' }), null);
  assert.equal(options.attachScreenshot, false);
  assert.equal(options.attachViewHierarchy, false);

});

test('Sentry preserves only validated replay linkage alongside the existing privacy filter', () => {
  const runtime = loadTelemetry();
  runtime.api.initializeTelemetry();
  const replayId = '1db45415c0f04ce88e42c61b4ca3bb5b';
  for (const id of [replayId, 'private', '', null, 123, { token: 'private' }]) {
    const event = runtime.sentryOptions.beforeSend({
      contexts: {
        replay: { replay_id: id, url: 'private', payload: 'private' },
        location: { address: 'private' },
      },
      exception: {
        values: [
          {
            type: 'Error',
            value: 'private',
            mechanism: { type: 'onunhandledrejection', handled: true },
          },
        ],
      },
    });
    assert.deepEqual(
      event.contexts,
      id === replayId ? { replay: { replay_id: replayId } } : undefined
    );
    assert.equal(JSON.stringify(event).includes('private'), false);
    assert.deepEqual(event.exception.values[0].mechanism, {
      type: 'onunhandledrejection',
      handled: true,
    });
  }
});

test('Sentry reports known causes and uses safe mobile context when the cause is unknown', () => {
  const runtime = loadTelemetry();
  runtime.api.initializeTelemetry();
  const beforeSend = runtime.sentryOptions.beforeSend;
  for (const [tags, value, expected] of [
    [{ screen: '/transactions', operation: 'app.error_boundary' }, 'private', 'TypeError in app.error_boundary: cause unclassified'],
    [{ screen: '/transactions', operation: 'private' }, 'private', 'TypeError in /transactions: cause unclassified'],
    [{ screen: '/private', operation: 'private' }, 'private', 'TypeError: cause unclassified'],
    [{}, 'addViewAt: failed to insert view [1234] with private context', 'Native view insertion failed'],
    [{}, 'API key not found: private secret', 'Native Google Maps API key missing'],
  ]) {
    const safe = beforeSend({ tags, exception: { values: [{ type: 'TypeError', value }] } });
    assert.equal(safe.exception.values[0].value, expected);
    assert.equal(beforeSend(safe).exception.values[0].value, expected);
    assert.doesNotMatch(JSON.stringify(safe), /private|1234/);
  }
});

test('Sentry retains known native codes and stages without copying the rejection payload', () => {
  const runtime = loadTelemetry();
  runtime.api.initializeTelemetry();
  const send = runtime.sentryOptions.beforeSend;
  const event = {
    tags: { operation: 'catalog.location.position' },
    exception: { values: [{ type: 'CodedError', value: 'private payload' }] },
  };
  const result = send(event, { originalException: {
    code: 'ERR_CURRENT_LOCATION_IS_UNAVAILABLE',
    message: 'private coordinates',
  } });
  assert.equal(result.tags.error_code, 'ERR_CURRENT_LOCATION_IS_UNAVAILABLE');
  assert.equal(result.exception.values[0].value,
    'CodedError in catalog.location.position: ERR_CURRENT_LOCATION_IS_UNAVAILABLE');
  assert.doesNotMatch(JSON.stringify(result), /private/);
  const unknown = send(event, { originalException: { code: 'ERR_PRIVATE_CUSTOMER_ID' } });
  assert.equal(unknown.tags.error_code, undefined);
  assert.equal(unknown.exception.values[0].value, 'CodedError in catalog.location.position: operation failed');
});

test('installed Sentry replay hooks link and flush a sanitized native unhandled rejection', async () => {
  const runtime = loadTelemetry({ env: { EXPO_PUBLIC_SENTRY_DSN: configured.EXPO_PUBLIC_SENTRY_DSN } });
  runtime.api.initializeTelemetry();
  const replayId = '1db45415c0f04ce88e42c61b4ca3bb5b';
  let flushes = 0;
  const native = {
    getCurrentReplayId: () => replayId,
    captureReplay: async () => {
      flushes += 1;
      return replayId;
    },
  };
  // Execute the installed SDK's real replay setup/link/flush pipeline, replacing
  // native capture and platform boundaries; no recordings or network requests.
  const dependencies = {
    '@sentry/core': { debug: { log() {}, warn() {}, error() {} } },
    '../misc': { isHardCrash: () => false },
    '../scopeSync': {},
    '../utils/clientutils': { hasHooks: () => true },
    '../utils/environment': { isExpoGo: () => false, notMobileOs: () => false },
    '../utils/featureMarkers': {},
    '../wrapper': { NATIVE: native },
    './foregroundReplayGuard': {},
    './xhrUtils': { makeEnrichXhrBreadcrumbsForMobileReplay: () => () => {} },
  };
  const sdkDirectory = path.dirname(require.resolve('@sentry/react-native/package.json'));
  const compiled = ts.transpileModule(
    readFileSync(path.join(sdkDirectory, 'dist/js/replay/mobilereplay.js'), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }
  ).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', compiled)(
    (id) => {
      assert.ok(Object.hasOwn(dependencies, id), `Unexpected SDK dependency: ${id}`);
      return dependencies[id];
    },
    module,
    module.exports
  );
  const config = runtime.sentryOptions;
  const replayOptions = config.integrations([])[0].options;
  const hooks = {};
  module.exports.mobileReplayIntegration(replayOptions).setup({
    getOptions: () => config,
    on: (name, callback) => {
      hooks[name] = callback;
    },
  });
  const event = await config.beforeSend(
    {
      event_id: 'error-id',
      contexts: { location: { address: 'private' } },
      exception: {
        values: [
          {
            type: 'Error',
            value: 'private',
            mechanism: { type: 'onunhandledrejection', handled: true },
          },
        ],
      },
    },
    {}
  );
  assert.deepEqual(event.contexts, { replay: { replay_id: replayId } });
  assert.equal(JSON.stringify(event).includes('private'), false);
  assert.equal(flushes, 0, 'replay must wait until the error is sent');
  hooks.afterSendEvent(event);
  await new Promise(setImmediate);
  assert.equal(flushes, 1, 'handled:true native rejections still trigger replay');
});

test('identity changes reset before identification, dedupe refreshes, and clear logout identity', () => {
  const { api, calls } = loadTelemetry();
  api.initializeTelemetry();
  api.setTelemetryUser(null);
  api.setTelemetryUser(USER_A);
  api.setTelemetryUser(USER_A);
  api.setTelemetryUser(USER_B);
  api.setTelemetryUser(null);
  api.setTelemetryUser(null);
  assert.deepEqual(
    calls.filter(([name]) => ['identify', 'reset'].includes(name)),
    [['identify', USER_A, {}], ['reset'], ['identify', USER_B, {}], ['reset']]
  );
  assert.deepEqual(
    calls.filter(([name]) => name === 'user'),
    [
      ['user', null],
      ['user', { id: USER_A }],
      ['user', { id: USER_B }],
      ['user', null],
    ]
  );
});

test('resolved paths, email identities, queries and arbitrary event names never reach SDKs', () => {
  const { api, calls } = loadTelemetry();
  api.initializeTelemetry();
  api.setTelemetryUser('private@example.com');
  for (const screen of [
    'chat/private-id',
    'chat/[id]?message=private',
    '(tabs)/profile#token',
    'unknown',
  ])
    api.trackScreen(screen);
  api.trackEvent('private message content');
  assert.deepEqual(
    calls.map(([name]) => name),
    ['sentry.init', 'user', 'posthog.init']
  );
  api.trackScreen('chat/[id]');
  api.trackScreen('chat/[id]');
  api.trackScreen('(tabs)/messages');
  api.trackScreen('chat/[id]');
  assert.deepEqual(
    calls.filter(([name]) => name === 'screen'),
    [
      ['screen', '/chat/[id]'],
      ['screen', '/(tabs)/messages'],
      ['screen', '/chat/[id]'],
    ]
  );
});

test('SDK exceptions/rejections cannot break app actions; failed reset never links another account', async () => {
  const { api, calls } = loadTelemetry({
    failures: { reset: 'throw', screen: 'reject', 'sentry.flush': 'reject', exception: 'throw' },
  });
  api.initializeTelemetry();
  api.setTelemetryUser(USER_A);
  api.trackScreen('chat/[id]');
  api.setTelemetryUser(USER_B);
  api.trackEvent('message_sent');
  api.captureAppError(new Error('failed'), 'chat.send');
  await api.flushTelemetry();
  assert.deepEqual(
    calls.filter(([name]) => name === 'identify'),
    [['identify', USER_A, {}]]
  );
  assert.equal(
    calls.some(([name]) => name === 'capture'),
    false
  );
});

test('Sentry removes content and credentials while retaining stack and matching debug image', () => {
  const runtime = loadTelemetry();
  runtime.api.initializeTelemetry();
  const file = 'https://user:private@example.com/static/index.bundle?token=private';
  const event = runtime.sentryOptions.beforeSend({
    event_id: 'event',
    release: 'com.yrdly@1.0.0+1',
    request: { url: file, headers: { Authorization: 'Bearer private' }, data: 'private message' },
    user: { id: USER_A, email: 'private@example.com', ip_address: '1.2.3.4' },
    extra: { message: 'private' },
    contexts: { location: { latitude: 1, longitude: 2 } },
    breadcrumbs: [{ category: 'console', message: 'private' }],
    tags: {
      operation: 'chat.send',
      screen: '/chat/[id]',
      business_name: 'private',
      error_code: 'PGRST204',
    },
    debug_meta: { images: [{ type: 'sourcemap', code_file: file, debug_id: 'debug-id' }] },
    exception: {
      values: [
        {
          type: 'TypeError',
          value: 'private message',
          stacktrace: {
            frames: [
              {
                filename: file,
                function: 'handleSend',
                lineno: 12,
                colno: 3,
                vars: { token: 'private' },
              },
            ],
          },
          mechanism: { type: 'generic', handled: true, data: { token: 'private' } },
        },
      ],
    },
  });
  const { user: safeUser, ...diagnostics } = event;
  assert.deepEqual(safeUser, { id: USER_A, email: 'private@example.com' });
  assert.equal(JSON.stringify(diagnostics).includes('private'), false);
  assert.equal(event.exception.values[0].type, 'TypeError');
  assert.equal(event.exception.values[0].stacktrace.frames[0].lineno, 12);
  assert.equal(
    event.exception.values[0].stacktrace.frames[0].filename,
    event.debug_meta.images[0].code_file
  );
  assert.equal(event.debug_meta.images[0].debug_id, 'debug-id');
  assert.deepEqual(event.user, { id: USER_A, email: 'private@example.com' });
  assert.deepEqual(event.tags, {
    operation: 'chat.send',
    screen: '/chat/[id]',
    error_code: 'PGRST204',
  });
  assert.equal(runtime.sentryOptions.beforeBreadcrumb({ message: 'private' }), null);
});

test('authenticated identity uses UUID plus validated email and refreshes email without resetting UUID', () => {
  const { api, calls } = loadTelemetry();
  api.initializeTelemetry();
  api.setTelemetryUser(USER_A, 'person@example.com');
  api.setTelemetryUser(USER_A, 'updated@example.com');
  api.setTelemetryUser(USER_B, 'bad-email');
  api.setTelemetryUser(null);
  assert.deepEqual(calls.filter(([name]) => name === 'identify'), [
    ['identify', USER_A, { email: 'person@example.com' }],
    ['identify', USER_A, { email: 'updated@example.com' }],
    ['identify', USER_B, {}],
  ]);
  assert.deepEqual(calls.filter(([name]) => name === 'user'), [
    ['user', null],
    ['user', { id: USER_A, email: 'person@example.com' }],
    ['user', { id: USER_A, email: 'updated@example.com' }],
    ['user', { id: USER_B }],
    ['user', null],
  ]);
  assert.equal(calls.filter(([name]) => name === 'reset').length, 2);
});

test('PostHog filters autogenerated properties, arbitrary events, and person data before sending', () => {
  const runtime = loadTelemetry();
  runtime.api.initializeTelemetry();
  const filter = runtime.posthogOptions.before_send;
  const event = filter({
    event: '$screen',
    $set: { email: 'private' },
    properties: {
      token: 'public-key',
      distinct_id: USER_A,
      $screen_name: '/chat/[id]',
      $session_id: 'session-id',
      $geoip_disable: false,
      email: 'private',
      $current_url: 'private',
      $device_name: 'private',
      $set: { name: 'private' },
    },
  });
  assert.equal(JSON.stringify(event).includes('private'), false);
  assert.equal(event.properties.token, 'public-key');
  assert.equal(event.properties.distinct_id, USER_A);
  assert.equal(event.properties.$geoip_disable, true);
  assert.equal(filter({ event: '$screen', properties: { $screen_name: '/chat/private' } }), null);
  assert.equal(filter({ event: '$exception', properties: { message: 'private' } }), null);
  assert.equal(filter({ event: '$autocapture', properties: {} }), null);
  assert.equal(runtime.posthogOptions.captureAppLifecycleEvents, false);
  assert.equal(runtime.posthogOptions.capturePushNotificationSubscriptions, false);
  assert.equal(runtime.posthogOptions.capturePushNotificationOpened, false);
});

test('PostHog preserves safe operation context, known codes, and sanitized stack frames', () => {
  const runtime = loadTelemetry();
  runtime.api.initializeTelemetry();
  const filter = runtime.posthogOptions.before_send;
  const clean = filter({
    event: '$exception',
    properties: {
      $exception_list: [{
        type: 'TypeError',
        value: 'private provider payload',
        stacktrace: {
          frames: [{
            filename: 'https://private.example/src/business.tsx?token=secret',
            function: 'loadBusiness',
            lineno: 42,
            colno: 7,
            in_app: true,
            vars: { token: 'secret' },
            source: 'private user content',
          }],
        },
      }],
      operation: 'business.load',
      error_code: 'PGRST204',
      request_body: 'private',
    },
  });
  assert.equal(clean.properties.operation, 'business.load');
  assert.equal(clean.properties.error_code, 'PGRST204');
  assert.equal(clean.properties.$exception_list[0].type, 'TypeError');
  assert.equal(clean.properties.$exception_list[0].value, 'Application operation failed in business.load');
  assert.deepEqual(clean.properties.$exception_list[0].stacktrace.frames[0], {
    filename: 'business.tsx',
    function: 'loadBusiness',
    lineno: 42,
    colno: 7,
    in_app: true,
  });
  assert.equal(JSON.stringify(clean).includes('private'), false);
  assert.equal(JSON.stringify(clean).includes('secret'), false);
  assert.equal(filter({
    event: '$exception',
    properties: {
      $exception_list: [{ type: 'Error', value: 'private' }],
      operation: 'private.context',
      error_code: 'PRIVATE123',
    },
  }).properties.operation, undefined);
});

test('PostHog keeps a valid email only as an identified person property', () => {
  const runtime = loadTelemetry();
  runtime.api.initializeTelemetry();
  const filter = runtime.posthogOptions.before_send;
  assert.deepEqual(
    filter({ event: '$identify', properties: { distinct_id: USER_A, $set: { email: 'person@example.com', name: 'private' } } })
      .properties.$set,
    { email: 'person@example.com' }
  );
  for (const event of ['business_saved', '$screen']) {
    const clean = filter({ event, properties: { $screen_name: '/messages', email: 'person@example.com' } });
    assert.equal(JSON.stringify(clean).includes('person@example.com'), false);
  }
  const invalid = filter({ event: '$identify', properties: { email: 'not an email' } });
  assert.equal(invalid.properties.$set, undefined);
});

test('non-Error backend failures become stack-bearing errors with bounded operation and code', () => {
  const { api, calls } = loadTelemetry();
  api.initializeTelemetry();
  api.captureAppError(
    { code: 'PGRST204', message: 'private record', details: 'private payload' },
    'business.save'
  );
  api.captureAppError({ message: 'private' }, 'private arbitrary context');
  const errors = calls.filter(([name]) => name === 'exception');
  assert.ok(errors[0][1] instanceof Error);
  assert.ok(errors[0][1].stack);
  assert.deepEqual(errors[0][2].tags, { operation: 'business.save', error_code: 'PGRST204' });
  assert.deepEqual(errors[1][2].tags, {});
  assert.equal(JSON.stringify(errors).includes('private'), false);
});

test('preview analytics and errors are labeled separately from production', () => {
  const runtime = loadTelemetry({ env: { ...configured, EXPO_PUBLIC_APP_ENV: 'preview' } });
  runtime.api.initializeTelemetry();
  assert.equal(runtime.sentryOptions.environment, 'preview');
  const event = runtime.posthogOptions.before_send({ event: 'business_saved', properties: {} });
  assert.equal(event.properties.app_environment, 'preview');
});

test('PostHog recorder starts only on masked discovery screens and stops before private routes',()=>{
 const runtime=loadTelemetry();runtime.api.initializeTelemetry();
 assert.equal(runtime.sentryOptions.replaysSessionSampleRate,0);assert.equal(runtime.sentryOptions.replaysOnErrorSampleRate,0);
 assert.equal(runtime.sentryOptions.integrations([{name:'MobileReplay'}]).length,0);
 const replay=runtime.posthogOptions.sessionReplayConfig;assert.equal(replay.maskAllTextInputs,true);assert.equal(replay.maskAllImages,true);assert.equal(replay.captureLog,false);assert.equal(replay.captureNetworkTelemetry,false);
 runtime.api.trackScreen('(tabs)/catalog');assert.ok(runtime.replayCalls.includes('start'));
 runtime.api.trackScreen('chat/[id]');assert.equal(runtime.replayCalls.at(-1),'stop');
 runtime.api.trackScreen('(tabs)/catalog');assert.equal(runtime.replayCalls.at(-1),'start');
 runtime.api.trackScreen('unknown-private');assert.equal(runtime.replayCalls.at(-1),'stop');
 runtime.api.captureAppError(new Error('private@example.test bank details'),'chat.send');
 assert.deepEqual(runtime.calls.filter(([name])=>name==='posthog.exception'),[['posthog.exception','Application operation failed',{operation:'chat.send'}]]);
});


test('device metadata is bounded and selected home state clears across identities', () => {
  const r = loadTelemetry();
  r.api.initializeTelemetry();
  const props = r.posthogOptions.customAppProperties({ $app_build: '57', $os_name: 'Android' });
  r.api.setTelemetryUser(USER_A, null, 'Lagos');
  r.api.trackEvent('business_saved');
  assert.equal(r.eventProperties.at(-1).home_state, 'Lagos');
  const scrub = (extra = {}) => r.posthogOptions.before_send({ event: '$screen', properties: {
    ...props, ...r.eventProperties.at(-1), $screen_name: '/(tabs)', $is_identified: true, ...extra,
  } });
  assert.equal(scrub().properties.app_platform, 'android');
  assert.equal(scrub().properties.device_model, 'Pixel 8');
  assert.equal(scrub().properties.device_type, 'phone');
  assert.equal(scrub().properties.home_state, 'Lagos');
  assert.equal(scrub({ home_state: 'Nassarawa' }).properties.home_state, 'Nasarawa');
  assert.equal(scrub({ home_state: 'private address', device_model: 'private@example.com' }).properties.home_state, undefined);
  assert.equal(scrub({ device_model: 'private@example.com' }).properties.device_model, undefined);
  assert.equal(scrub({ $is_identified: false }).properties.home_state, undefined);
  r.api.setTelemetryUser(USER_B);
  r.api.trackEvent('business_saved');
  assert.equal(r.eventProperties.at(-1).home_state, null);
  r.api.setTelemetryUser(USER_B, null, 'Ogun');
  r.api.trackScreen('(tabs)');
  assert.equal(r.eventProperties.at(-1).home_state, 'Ogun');
  r.api.setTelemetryUser(null, null, 'Ogun');
  r.api.trackEvent('business_saved');
  assert.equal(r.eventProperties.at(-1).home_state, null);
});

test('bounded navigation/actions/lifecycle breadcrumbs survive sanitization and clear on account changes', () => {
  const r = loadTelemetry(); r.api.initializeTelemetry(); r.api.setTelemetryUser(USER_A);
  r.api.trackScreen('marketplace/[id]'); r.api.trackEvent('ticket_checkout_started');
  r.api.trackAppState('background'); r.api.reportRecoveryRequested();
  assert.deepEqual(r.breadcrumbs.map(b => b.category), ['app.navigation', 'app.action', 'app.lifecycle', 'app.recovery']);
  const safe = r.sentryOptions.beforeSend({ breadcrumbs: [...r.breadcrumbs, {category:'fetch',message:'private',data:{token:'private'}}],
    tags: {screen:'/marketplace/[id]',app_state:'background',private:'private'},
    exception:{values:[{type:'TypeError',value:"Cannot read properties of undefined (reading 'private')",mechanism:{handled:false,type:'generic'}}]} });
  assert.equal(safe.breadcrumbs.length,4);
  assert.equal(safe.tags.screen,'/marketplace/[id]');
  assert.ok(!JSON.stringify(safe).includes('private'));
  const metric = r.capturedEvents.find(e => e.event === 'app_error');
  assert.equal(metric.properties.error_category,'Undefined property access');
  assert.equal(metric.properties.handled,false);
  r.api.setTelemetryUser(USER_B); assert.equal(r.breadcrumbs.length,0);
  r.api.trackScreen('map'); r.api.trackScreen('chat/private');
  assert.deepEqual(r.calls.filter(c=>c[0]==='tag').at(-1), ['tag','screen','unknown']);
});

test('launch, confirmed previous native crash, and memory pressure are counted without duplicate startup or warning bursts', async () => {
  const r=loadTelemetry({crashedLastRun:true}); r.api.initializeTelemetry();
  r.api.startAppDiagnostics(); r.api.startAppDiagnostics();
  r.api.reportMemoryWarning(); r.api.reportMemoryWarning();
  await new Promise(resolve=>setImmediate(resolve));
  for (const event of ['app_started','app_previous_native_crash','app_memory_warning']) {
    assert.equal(r.capturedEvents.filter(e=>e.event===event).length,1);
  }
  const noCrash=loadTelemetry({crashedLastRun:null}); noCrash.api.initializeTelemetry();noCrash.api.startAppDiagnostics();
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(!noCrash.capturedEvents.some(e=>e.event==='app_previous_native_crash'));
});

test('native hardware/build facts remain diagnostic while names, IDs, addresses and extra data are dropped', () => {
  const r=loadTelemetry();r.api.initializeTelemetry();
  const safe=r.sentryOptions.beforeSend({contexts:{device:{model:'TECNO KG7h',arch:'arm64',memory_size:4000,free_memory:100,low_memory:true,name:'private',id:'private'},app:{app_version:'1.0.0',app_build:'42',in_foreground:true,app_name:'private'},location:{address:'private'}},tags:{screen:'/map',app_state:'active'}});
  assert.equal(safe.contexts.device.model,'TECNO KG7h');
  assert.equal(safe.contexts.device.low_memory,true);
  assert.equal(safe.contexts.app.app_build,'42');
  assert.ok(!JSON.stringify(safe).includes('private'));
  const payload=r.posthogOptions.before_send({event:'app_error',properties:{screen:'/map',handled:false,error_type:'TypeError',error_category:'Undefined property access',private:'private'}});
  assert.equal(payload.properties.screen,'/map');assert.equal(payload.properties.handled,false);
  assert.ok(!JSON.stringify(payload).includes('private'));
});

test('OAuth diagnostics allow only fixed provider stages and exclude arbitrary payloads', () => {
  const { api, breadcrumbs } = loadTelemetry();
  api.initializeTelemetry();
  api.recordAuthDiagnostic('google', 'callback_validation');
  assert.deepEqual(
    breadcrumbs.map(({ category, message }) => ({ category, message })),
    [{ category: 'app.auth', message: 'google.callback_validation' }]
  );
});
