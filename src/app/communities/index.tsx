import { Redirect } from 'expo-router';

export default function CommunitiesIndexScreen() {
  // Preserve legacy notification and deep-link URLs while routing everyone
  // into the same People / Businesses / Clubs hub used from Explore.
  return <Redirect href="/(tabs)/community" />;
}
