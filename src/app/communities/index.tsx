import { Redirect } from 'expo-router';

/** Old /communities links: communities became groups in Explore. */
export default function CommunitiesIndexScreen() {
  return <Redirect href={'/(tabs)/catalog?tab=Groups' as any} />;
}
