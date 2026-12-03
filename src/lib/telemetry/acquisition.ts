import * as Application from 'expo-application';
import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

type Touch = { source: string; medium: string; campaign?: string };
type SignupDimensions = {
  acquisition_first_source: string;
  acquisition_first_medium: string;
  acquisition_first_campaign?: string;
  acquisition_last_source: string;
  acquisition_last_medium: string;
  acquisition_last_campaign?: string;
};

const SAFE = /^[a-z0-9][a-z0-9._-]{0,63}$/;

function dimension(value: string | null): string | undefined {
  const cleaned = value?.trim().toLowerCase();
  return cleaned && SAFE.test(cleaned) ? cleaned : undefined;
}

function touchFromUrl(value: string, allowRelative = false): Touch | null {
  try {
    const normalized = allowRelative && !/^[a-z][a-z0-9+.-]*:\/\//i.test(value)
      ? `https://install.yrdly.ng/?${value.replace(/^\?/, '')}`
      : value;
    const url = new URL(normalized);
    const query = url.searchParams;
    let source = dimension(query.get('utm_source'));
    let medium = dimension(query.get('utm_medium'));
    if (!source && ['gclid', 'gbraid', 'wbraid', 'gad_source'].some(key => query.has(key))) {
      source = 'google';
      medium = 'cpc';
    }
    if (!source && query.has('msclkid')) {
      source = 'bing';
      medium = 'cpc';
    }
    if (!source || !medium) return null;
    const campaign = dimension(query.get('utm_campaign'));
    return { source, medium, ...(campaign ? { campaign } : {}) };
  } catch {
    return null;
  }
}

/**
 * Reads only allowlisted campaign dimensions from Android's Play Install Referrer
 * and the app's launch deep link. Never persists or transmits click IDs, URLs,
 * device identifiers, or arbitrary query parameters.
 */
export async function readNativeSignupAttribution(): Promise<SignupDimensions> {
  let installTouch: Touch | null = null;
  let deepLinkTouch: Touch | null = null;

  if (Platform.OS === 'android') {
    try {
      const referrer = await Application.getInstallReferrerAsync();
      if (referrer) installTouch = touchFromUrl(referrer, true);
    } catch {
      // Install Referrer is unavailable on sideloaded builds and some devices.
    }
  }

  try {
    const initialUrl = await Linking.getInitialURL();
    if (initialUrl) deepLinkTouch = touchFromUrl(initialUrl);
  } catch {
    // Attribution is optional and must never interrupt signup.
  }

  const first = installTouch ?? deepLinkTouch ?? { source: 'unknown', medium: 'unknown' };
  const last = deepLinkTouch ?? first;
  return {
    acquisition_first_source: first.source,
    acquisition_first_medium: first.medium,
    ...(first.campaign ? { acquisition_first_campaign: first.campaign } : {}),
    acquisition_last_source: last.source,
    acquisition_last_medium: last.medium,
    ...(last.campaign ? { acquisition_last_campaign: last.campaign } : {}),
  };
}
