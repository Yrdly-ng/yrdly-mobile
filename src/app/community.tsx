import { Redirect } from 'expo-router';

/** Old /community links: communities became groups in Explore. */
export default function CommunityRedirect() {
  return <Redirect href={'/(tabs)/catalog?tab=Groups' as any} />;
}
