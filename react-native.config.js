// Firebase is used only by the opt-in, consent-gated Google measurement in an approved
// production build (EXPO_PUBLIC_YRDLY_GOOGLE_ANALYTICS=true). Everywhere else the JS side
// loads it lazily and falls back to "no analytics", so the iOS app does not need it.
//
// Leaving the Firebase pods linked breaks `pod install`: react-native-firebase 26.4's
// "SPM + static linkage" check fails for any iOS install that includes them, which is
// why the iOS IPA build has failed since Firebase was added on Nov 26. Android is not
// affected and keeps both packages.
const googleAnalyticsEnabled = process.env.EXPO_PUBLIC_YRDLY_GOOGLE_ANALYTICS === 'true';

module.exports = {
  dependencies: googleAnalyticsEnabled
    ? {}
    : {
        '@react-native-firebase/app': { platforms: { ios: null } },
        '@react-native-firebase/analytics': { platforms: { ios: null } },
      },
};
