import { Redirect, useLocalSearchParams } from 'expo-router';

/** Old community post links: the post is now an ordinary post with the same ID. */
export default function CommunityPostRedirect() {
  const { id, postId } = useLocalSearchParams<{ id: string; postId: string }>();
  return <Redirect href={(postId ? `/posts/${postId}` : id ? `/groups/${id}` : '/(tabs)/catalog?tab=Groups') as any} />;
}
