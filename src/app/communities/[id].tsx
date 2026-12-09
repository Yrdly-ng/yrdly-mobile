import { Redirect, useLocalSearchParams } from 'expo-router';

/** Old community links: the community is now a group with the same ID. */
export default function CommunityRedirect() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Redirect href={(id ? `/groups/${id}` : '/(tabs)/catalog?tab=Groups') as any} />;
}
