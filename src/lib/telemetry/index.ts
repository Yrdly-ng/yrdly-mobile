import { diagnosticMessage } from './diagnostics';
import * as Sentry from '@sentry/react-native';
import PostHog from 'posthog-react-native';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import { homeState } from './metadata';
import {
  appEvents,
  errorContexts,
  isErrorCode,
  isEmail,
  isUserId,
  sanitizePostHogEvent,
  sanitizeSentryEvent,
  telemetryEnvironment,
  type AppEvent,
} from './privacy';
import { configureDiagnostics, resetDiagnostics, recordDiagnostic, setDiagnosticScreen, setDiagnosticState, diagnosticContext, reliabilityProperties, sanitizeDiagnosticBreadcrumb } from './reliability';

let initialized = false;
let sentryEnabled = false;
let analytics: PostHog | undefined;
let currentUser: string | null = null;
let currentEmail: string | null = null;
let currentHomeState: string | null = null;
let lastScreen: string | null = null;
let diagnosticsStarted = false;
let lastMemoryWarning = 0;
const trackedSignupIds = new Set<string>();
const trackedOnboardingEventKeys = new Set<string>();
const trackedMeaningfulActionKeys = new Set<string>();

// Analytics/reporting must never make a successful app action fail.
function safely(action: () => unknown): void {
  try {
    void Promise.resolve(action()).catch(() => {});
  } catch {
    // Intentionally do not log telemetry failures back into telemetry.
  }
}

export function initializeTelemetry(): void {
  if (initialized) return;
  initialized = true;
  if (process.env.EXPO_PUBLIC_TELEMETRY_DISABLED === 'true') return;
  if (__DEV__ && process.env.EXPO_PUBLIC_TELEMETRY_DEBUG !== 'true') return;

  const posthogReplayEnabled = !!(process.env.EXPO_PUBLIC_POSTHOG_API_KEY?.trim() || process.env.EXPO_PUBLIC_POSTHOG_KEY?.trim());
  const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN?.trim();
  if (dsn) {
    safely(() => {
      Sentry.init({
        dsn,
        environment: telemetryEnvironment(),
        sendDefaultPii: false,
        enableLogs: false,
        enableCaptureFailedRequests: false,
        enableAutoPerformanceTracing: false,
        enableUserInteractionTracing: false,
        attachScreenshot: false,
        attachViewHierarchy: false,
        replaysSessionSampleRate: posthogReplayEnabled ? 0 : 0.1,
        replaysOnErrorSampleRate: posthogReplayEnabled ? 0 : 1.0,
        maxBreadcrumbs: 20,
        beforeBreadcrumb: sanitizeDiagnosticBreadcrumb,
        beforeSend: (event, hint) => {
          const safe = sanitizeSentryEvent(event, hint?.originalException);
          const values = safe.exception?.values;
          if (values?.length && (!safe.user?.id || safe.user.id === currentUser)) recordReliability('app_error', {
            ...safe.tags,
            error_category: values[0].value,
            error_type: values[0].type,
            handled: values.every(value => value.mechanism?.handled !== false),
          });
          return safe;
        },
        // Keep default error/unhandled rejection handlers and native crash support.
        // Use one masked recorder: PostHog where configured, otherwise Sentry.
        integrations: (defaults) => [
          ...defaults.filter(
            (integration) =>
              !['Breadcrumbs', 'HttpContext', 'MobileReplay'].includes(integration.name)
          ),
          ...(!posthogReplayEnabled ? [Sentry.mobileReplayIntegration({
            maskAllText: true,
            maskAllImages: true,
            maskAllVectors: true,
            networkCaptureBodies: false,
            networkDetailAllowUrls: [],
            // Native maps and media surfaces can contain locations or private content
            // outside React Native Text/Image views. Other-platform names are ignored.
            maskedViewClasses: [
              'MKMapView',
              'GMSMapView',
              'RNMapsMapView',
              'RNMapsGoogleMapView',
              'com.google.android.gms.maps.MapView',
              'WKWebView',
              'android.webkit.WebView',
              'ExpoImage.ImageView',
              'ExpoVideo.VideoView',
              'ExpoCamera.CameraView',
              'expo.modules.image.ExpoImageView',
              'expo.modules.video.VideoView',
              'expo.modules.camera.ExpoCameraView',
              'android.view.SurfaceView',
              'android.view.TextureView',
            ],
          })] : []),
        ],
      });
      sentryEnabled = true;
      configureDiagnostics(crumb => Sentry.addBreadcrumb(crumb), () => Sentry.getCurrentScope().clearBreadcrumbs());
      Sentry.setUser(null);
    });
  }

  const key =
    process.env.EXPO_PUBLIC_POSTHOG_API_KEY?.trim() || process.env.EXPO_PUBLIC_POSTHOG_KEY?.trim();
  if (key) {
    safely(() => {
      analytics = new PostHog(key, {
        host: process.env.EXPO_PUBLIC_POSTHOG_HOST?.trim() || 'https://us.i.posthog.com',
        persistence: 'memory',
        personProfiles: 'identified_only',
        captureAppLifecycleEvents: false,
        capturePushNotificationSubscriptions: false,
        capturePushNotificationOpened: false,
        enableSessionReplay: false,
        sessionReplayConfig: {
          maskAllTextInputs: true, maskAllImages: true, maskAllSandboxedViews: true,
          captureLog: false, captureNetworkTelemetry: false, throttleDelayMs: 2000,
        },
        enablePersistSessionIdAcrossRestart: false,
        errorTracking: { autocapture: false },
        disableGeoip: true,
        disableSurveys: true,
        preloadFeatureFlags: false,
        disableRemoteFeatureFlags: true,
        setDefaultPersonProperties: false,
        before_send: sanitizePostHogEvent,
        logs: { beforeSend: () => null },
        customAppProperties: (properties) => ({
          $app_version: properties.$app_version,
          $app_build: properties.$app_build,
          $os_name: properties.$os_name,
          $os_version: properties.$os_version,
          app_platform: Platform.OS,
          device_model: Device.modelName,
          device_manufacturer: Device.manufacturer,
          device_type: Device.deviceType === Device.DeviceType.PHONE ? 'phone'
            : Device.deviceType === Device.DeviceType.TABLET ? 'tablet'
            : Device.deviceType === Device.DeviceType.TV ? 'tv'
            : Device.deviceType === Device.DeviceType.DESKTOP ? 'desktop' : 'unknown',
        }),
      });
    });
  }
}

export function setTelemetryUser(id: string | null, email: string | null = null, selectedHomeState: unknown = null): void {
  const nextUser = isUserId(id) ? id : null;
  const nextEmail = nextUser && isEmail(email) ? email : null;
  const nextState = nextUser ? homeState(selectedHomeState) : null;
  currentHomeState = nextState;
  if (currentUser === nextUser && currentEmail === nextEmail) return;
  if (currentUser === nextUser) {
    currentEmail = nextEmail;
    if (sentryEnabled)
      safely(() =>
        Sentry.setUser(nextUser ? { id: nextUser, ...(nextEmail ? { email: nextEmail } : {}) } : null)
      );
    if (nextUser) safely(() => analytics?.identify(nextUser, nextEmail ? { email: nextEmail } : {}));
    return;
  }
  safely(() => analytics?.stopSessionRecording());
  const previousUser = currentUser;
  resetDiagnostics();
  currentUser = nextUser;
  currentEmail = nextEmail;
  lastScreen = null;
  if (sentryEnabled)
    safely(() =>
      Sentry.setUser(nextUser ? { id: nextUser, ...(nextEmail ? { email: nextEmail } : {}) } : null)
    );
  // reset() before identify() prevents joining two authenticated accounts.
  if (previousUser) {
    try {
      analytics?.reset();
    } catch {
      // If clearing identity fails, do not risk linking another account.
      analytics = undefined;
    }
  }
  if (nextUser) safely(() => analytics?.identify(nextUser, nextEmail ? { email: nextEmail } : {}));
}

export function trackScreen(template: string): void {
  const name = setDiagnosticScreen(template);
  const replayAllowed = !!name && ['(tabs)/catalog', 'events/team', 'my-events'].includes(template);
  safely(() => replayAllowed ? analytics?.startSessionRecording() : analytics?.stopSessionRecording());
  if (!name) {
    if (lastScreen && sentryEnabled) safely(() => Sentry.setTag('screen', 'unknown'));
    lastScreen = null;
    return;
  }
  if (name === lastScreen) return;
  lastScreen = name;
  if (sentryEnabled) safely(() => Sentry.setTag('screen', name));
  safely(() => analytics?.screen(name, { home_state: currentHomeState }));
}

export function trackEvent(event: AppEvent): void {
  if (!appEvents.has(event)) return;
  recordDiagnostic('app.action', event);
  safely(() => analytics?.capture(event, { home_state: currentHomeState }));
}

export function trackOnboardingEvent(event: 'onboarding_profile_completed' | 'onboarding_home_reached'): void {
  if (!currentUser || !appEvents.has(event)) return;
  const key = currentUser + ':' + event;
  if (trackedOnboardingEventKeys.has(key)) return;
  trackedOnboardingEventKeys.add(key);
  trackEvent(event);
}

export function trackOnboardingMeaningfulAction(actionType: 'community_post' | 'business_message'): void {
  if (!currentUser || !appEvents.has('onboarding_meaningful_action')) return;
  const key = currentUser + ':' + actionType;
  if (trackedMeaningfulActionKeys.has(key)) return;
  trackedMeaningfulActionKeys.add(key);
  recordDiagnostic('app.action', 'onboarding_meaningful_action');
  safely(() => analytics?.capture('onboarding_meaningful_action', {
    action_type: actionType,
    home_state: currentHomeState,
  }));
}

/** Record one account creation per user per app process, without PII. */
export function trackAccountCreated(
  userId: string,
  signupMethod: 'email' | 'google' | 'apple',
  attribution: Partial<Record<
    | 'acquisition_first_source' | 'acquisition_first_medium' | 'acquisition_first_campaign'
    | 'acquisition_last_source' | 'acquisition_last_medium' | 'acquisition_last_campaign',
    string
  >> = {},
): void {
  if (!isUserId(userId) || !['email', 'google', 'apple'].includes(signupMethod) || trackedSignupIds.has(userId)) return;
  initializeTelemetry();
  if (!analytics) return;
  setTelemetryUser(userId);
  trackedSignupIds.add(userId);
  safely(() => analytics?.capture('account_created', {
    signup_method: signupMethod,
    ...attribution,
    home_state: currentHomeState,
  }));
}

/** Record a fixed, privacy-safe OAuth breadcrumb. Never pass provider payloads or callback URLs. */
export function recordAuthDiagnostic(
  provider: 'google' | 'apple',
  stage: 'started' | 'oauth_request' | 'browser_session' | 'callback_validation' |
    'session_exchange' | 'session_validation' | 'completed' | 'cancelled' |
    'oauth_request_failed' | 'browser_session_failed' | 'callback_validation_failed' |
    'session_exchange_failed' | 'session_validation_failed',
): void {
  recordDiagnostic('app.auth', `${provider}.${stage}`);
}

export function captureAppError(error: unknown, context?: string): void {
  const safeOperation = context && errorContexts.has(context) ? context : undefined;
  const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
  const safeCode = isErrorCode(code) ? code : undefined;
  safely(() => analytics?.captureException(
    new Error(diagnosticMessage(error)),
    safeOperation || safeCode
      ? {
          ...(safeOperation ? { operation: safeOperation } : {}),
          ...(safeCode ? { error_code: safeCode } : {}),
        }
      : undefined,
  ));
  if (!sentryEnabled) return;
  safely(() => {
    const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
    Sentry.captureException(
      error instanceof Error ? error : new Error(diagnosticMessage(error)),
      {
        tags: {
          ...(context && errorContexts.has(context) ? { operation: context } : {}),
          ...(isErrorCode(code) ? { error_code: code } : {}),
        },
      }
    );
  });
}

function recordReliability(event: string, properties: Record<string, unknown> = {}): void {
  safely(() => analytics?.capture(event, reliabilityProperties({ ...diagnosticContext(), ...properties })));
}

export function startAppDiagnostics(): void {
  if (diagnosticsStarted || (!analytics && !sentryEnabled)) return;
  diagnosticsStarted = true;
  recordReliability('app_started');
  if (sentryEnabled) safely(async () => {
    if (await Sentry.crashedLastRun() === true) recordReliability('app_previous_native_crash');
  });
}

export function trackAppState(state: string): void {
  const safeState = setDiagnosticState(state);
  if (sentryEnabled) safely(() => Sentry.setTag('app_state', safeState));
}

export function reportMemoryWarning(): void {
  if (Date.now() - lastMemoryWarning < 30_000) return;
  lastMemoryWarning = Date.now();
  recordDiagnostic('app.memory', 'memory_warning');
  recordReliability('app_memory_warning');
}

export function reportRecoveryRequested(): void {
  recordDiagnostic('app.recovery', 'retry_requested');
  recordReliability('app_recovery_requested');
}

export async function flushTelemetry(): Promise<void> {
  await Promise.allSettled([
    Promise.resolve().then(() => analytics?.flush()),
    Promise.resolve().then(() => (sentryEnabled ? Sentry.flush() : undefined)),
  ]);
}
