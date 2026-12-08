const { withPodfile } = require('expo/config-plugins');

// react-native-firebase 26 resolves Firebase through Swift Package Manager by default, which
// cannot be combined with the static frameworks that Firebase analytics needs here
// (`pod install` stops with "SPM + static linkage is not supported"). Its own error names the
// fix: opt out of SPM and take Firebase from CocoaPods. This is only added to builds that have
// Firebase linked on iOS (the analytics flag on); other iOS builds leave Firebase out entirely.
const LINE = '$RNFirebaseDisableSPM = true';

module.exports = function withFirebaseCocoaPods(config) {
  return withPodfile(config, (config) => {
    const podfile = config.modResults;
    if (!podfile.contents.includes(LINE)) {
      // Must come before any target block.
      podfile.contents = podfile.contents.replace(/^(target\s+')/m, `${LINE}\n\n$1`);
      if (!podfile.contents.includes(LINE)) throw new Error('Could not place $RNFirebaseDisableSPM in the Podfile.');
    }
    return config;
  });
};
