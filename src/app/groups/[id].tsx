import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Alert,
  Share,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useUnistyles } from 'react-native-unistyles';
import { useAuth } from '@/hooks/use-supabase-auth';
import { useNotificationRouteAcknowledgement } from '@/hooks/notifications/use-notification-route-ack';
import { PostCard } from '@/components/posts/PostCard';
import EmptyState from '@/components/EmptyState';
import { GroupAvatar } from '@/components/groups/GroupAvatar';
import { GroupActions, type GroupActionOption } from '@/components/groups/GroupActions';
import { GroupPeopleSheet } from '@/components/groups/GroupPeopleSheet';
import { captureAppError } from '@/lib/telemetry';
import { GroupService, type Group, type MembershipStatus } from '@/lib/groups/group-service';
import type { Post } from '@/types';

const PAGE = 15;
const WEB_APP_URL = (process.env.EXPO_PUBLIC_WEB_APP_URL ?? 'https://app.yrdly.ng').replace(/\/+$/, '');

export default function GroupScreen() {
  const { theme } = useUnistyles();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, profile } = useAuth();
  const userId = user?.id;
  const [group, setGroup] = useState<Group | null>(null);
  const [status, setStatus] = useState<MembershipStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [posts, setPosts] = useState<Post[]>([]);
  const [postsLoading, setPostsLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  useNotificationRouteAcknowledgement(!loading && !!group);

  const isOwner = !!user && group?.owner_id === user.id;
  const isAdmin = profile?.is_admin === true;
  const isMember = status === 'active';
  const canSeePosts = !!group && (group.privacy === 'public' || isMember || isAdmin);

  const loadGroup = useCallback(async () => {
    if (!id) return;
    try {
      const [found, membership] = await Promise.all([
        GroupService.get(id),
        userId ? GroupService.membership(id, userId) : Promise.resolve(null),
      ]);
      setGroup(found);
      setStatus(membership);
      if (found && userId && found.owner_id === userId) {
        setPendingCount(await GroupService.pendingCount(found.id));
      }
    } catch (e) {
      captureAppError(e, 'groups.screen.load');
      setGroup(null);
    } finally {
      setLoading(false);
    }
  }, [id, userId]);

  const loadPosts = useCallback(
    async (before: string | null) => {
      if (!id) return;
      setPostsLoading(true);
      try {
        const page = await GroupService.posts(id, before, PAGE);
        setPosts((current) =>
          before ? [...current, ...page.filter((p) => !current.some((c) => c.id === p.id))] : page
        );
        setHasMore(page.length === PAGE);
      } catch (e) {
        captureAppError(e, 'groups.screen.posts');
        if (!before) setPosts([]);
      } finally {
        setPostsLoading(false);
        setRefreshing(false);
      }
    },
    [id]
  );

  // Reload on focus so a new post or an edit shows when coming back.
  useFocusEffect(
    useCallback(() => {
      void loadGroup();
    }, [loadGroup])
  );

  useEffect(() => {
    if (canSeePosts) void loadPosts(null);
  }, [canSeePosts, loadPosts]);

  const refresh = () => {
    setRefreshing(true);
    void loadGroup();
    if (canSeePosts) void loadPosts(null);
    else setRefreshing(false);
  };

  const join = async () => {
    if (!user?.id || !group) return;
    setBusy(true);
    try {
      const next = await GroupService.join(group.id, user.id);
      setStatus(next);
      if (next === 'active') {
        setGroup({ ...group, member_count: group.member_count + 1 });
      } else {
        Alert.alert('Request sent', "You'll get a notification when you're in.");
      }
    } catch (e: any) {
      Alert.alert('Could not join', e?.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const leave = async () => {
    if (!user?.id || !group) return;
    setBusy(true);
    try {
      await GroupService.leave(group.id, user.id);
      setStatus(null);
      await loadGroup();
    } catch (e: any) {
      Alert.alert('Could not leave', e?.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const confirmLeave = () => {
    if (!group) return;
    Alert.alert(
      `Leave ${group.name}?`,
      isOwner
        ? 'The longest-standing member will take over the group.'
        : group.privacy === 'private'
          ? "You'll need to ask again to rejoin."
          : 'You can join again at any time.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Leave', style: 'destructive', onPress: () => void leave() },
      ]
    );
  };

  const confirmDelete = () => {
    if (!group) return;
    Alert.alert(`Delete ${group.name}?`, "The group and all its posts will be removed for everyone. This can't be undone.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await GroupService.delete(group.id);
            router.replace('/(tabs)/catalog?tab=Groups' as any);
          } catch (e: any) {
            Alert.alert('Could not delete', e?.message || 'Please try again.');
          }
        },
      },
    ]);
  };

  const share = () => {
    if (!group) return;
    const url = `${WEB_APP_URL}/groups/${group.id}`;
    void Share.share({ message: `Join ${group.name} on Yrdly: ${url}`, url, title: group.name }).catch(() => {});
  };

  const report = async () => {
    if (!user?.id || !group) return;
    try {
      await GroupService.report(group, user.id);
      Alert.alert('Thanks', 'Our team will take a look.');
    } catch {
      Alert.alert('Could not send the report', 'Please try again.');
    }
  };

  const menuOptions: GroupActionOption[] = [
    { label: 'Share group', run: share },
    ...(isOwner ? [{ label: 'Edit group', run: () => router.push(`/groups/edit?id=${group?.id}` as any) }] : []),
    ...(isMember ? [{ label: 'Leave group', run: confirmLeave }] : []),
    ...(!isOwner && user ? [{ label: 'Report group', run: () => void report() }] : []),
    ...(isOwner || isAdmin ? [{ label: 'Delete group', destructive: true, run: confirmDelete }] : []),
  ];

  const header = () => (
    <View
      style={{
        backgroundColor: theme.colors.SURFACE_ALT,
        borderRadius: 24,
        padding: 18,
        marginBottom: 16,
        borderWidth: 1,
        borderColor: theme.colors.GLASS_BORDER,
      }}
    >
      {group && (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <GroupAvatar name={group.name} url={group.avatar_url} size={64} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.colors.TEXT_PRIMARY, fontFamily: 'Outfit-Bold', fontSize: 22, lineHeight: 28 }}>
                {group.name}
              </Text>
              <TouchableOpacity
                onPress={() => (canSeePosts || isOwner) && setPeopleOpen(true)}
                accessibilityRole="button"
                accessibilityLabel="See people in this group"
                style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 }}
              >
                <Ionicons
                  name={group.privacy === 'private' ? 'lock-closed' : 'people'}
                  size={13}
                  color={theme.colors.LABEL}
                />
                <Text style={{ color: theme.colors.LABEL, fontFamily: 'Inter', fontSize: 13 }}>
                  {group.privacy === 'private' ? 'Private' : 'Public'} · {group.member_count}{' '}
                  {group.member_count === 1 ? 'member' : 'members'}
                  {group.lga ? ` · ${group.lga}` : ''}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
          {!!group.description && (
            <Text style={{ color: theme.colors.TEXT_SECONDARY, fontFamily: 'Inter', fontSize: 14, lineHeight: 21, marginTop: 14 }}>
              {group.description}
            </Text>
          )}
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
            {isMember ? (
              <TouchableOpacity
                onPress={() => router.push(`/create-post?group=${group.id}` as any)}
                accessibilityRole="button"
                style={[primaryButton, { backgroundColor: theme.colors.ACTION_FILL }]}
              >
                <Text style={primaryText}>Write a post</Text>
              </TouchableOpacity>
            ) : status === 'pending' ? (
              <TouchableOpacity
                onPress={() => void leave()}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel="Cancel your request to join"
                style={[primaryButton, { backgroundColor: theme.colors.SURFACE }]}
              >
                <Text style={[primaryText, { color: theme.colors.TEXT_PRIMARY }]}>Requested · Cancel</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                onPress={() => void join()}
                disabled={busy}
                accessibilityRole="button"
                style={[primaryButton, { backgroundColor: theme.colors.ACTION_FILL }]}
              >
                {busy ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={primaryText}>{group.privacy === 'private' ? 'Ask to join' : 'Join group'}</Text>
                )}
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={share}
              accessibilityRole="button"
              accessibilityLabel="Invite neighbours"
              style={[primaryButton, { flex: 0, paddingHorizontal: 16, backgroundColor: theme.colors.SURFACE, flexDirection: 'row', gap: 6 }]}
            >
              <Ionicons name="person-add-outline" size={16} color={theme.colors.TEXT_PRIMARY} />
              <Text style={[primaryText, { color: theme.colors.TEXT_PRIMARY }]}>Invite</Text>
            </TouchableOpacity>
          </View>
          {isOwner && pendingCount > 0 && (
            <TouchableOpacity
              onPress={() => setPeopleOpen(true)}
              accessibilityRole="button"
              style={{ marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 6 }}
            >
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.ACTION }} />
              <Text style={{ color: theme.colors.ACTION, fontFamily: 'Inter-SemiBold', fontSize: 14 }}>
                {pendingCount} {pendingCount === 1 ? 'request' : 'requests'} to join
              </Text>
            </TouchableOpacity>
          )}
        </>
      )}
    </View>
  );

  const empty = () => {
    if (!group) return null;
    if (!canSeePosts) {
      return (
        <EmptyState
          icon={<Ionicons name="lock-closed-outline" size={24} color={theme.colors.ACTION} />}
          title="This group is private"
          body={status === 'pending' ? "You'll see posts once the owner lets you in." : 'Ask to join to see what members share.'}
        />
      );
    }
    if (postsLoading) return <ActivityIndicator style={{ marginTop: 30 }} color={theme.colors.ACTION} />;
    return (
      <EmptyState
        icon={<Ionicons name="chatbubbles-outline" size={24} color={theme.colors.ACTION} />}
        title="No posts yet"
        body={isMember ? 'Say hello and get the conversation going.' : 'Join to start the conversation.'}
        action={isMember ? { label: 'Write a post', onPress: () => router.push(`/create-post?group=${group.id}` as any) } : undefined}
      />
    );
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.DARK }}>
      <Stack.Screen options={{ headerShown: false }} />
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 16,
          paddingVertical: 10,
        }}
      >
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/catalog?tab=Groups' as any))}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={10}
        >
          <Ionicons name="arrow-back" size={24} color={theme.colors.TEXT_PRIMARY} />
        </TouchableOpacity>
        <Text style={{ color: theme.colors.TEXT_PRIMARY, fontFamily: 'Inter-SemiBold', fontSize: 16 }}>Group</Text>
        <TouchableOpacity
          onPress={() => group && setMenuOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Group options"
          hitSlop={10}
        >
          <Ionicons name="ellipsis-horizontal" size={22} color={theme.colors.TEXT_PRIMARY} />
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 60 }} color={theme.colors.ACTION} />
      ) : !group ? (
        <EmptyState
          icon={<Ionicons name="people-outline" size={24} color={theme.colors.ACTION} />}
          title="Group not found"
          body="It may have been deleted, or the link is wrong."
          action={{ label: 'Browse groups', onPress: () => router.replace('/(tabs)/catalog?tab=Groups' as any) }}
        />
      ) : (
        <FlatList
          data={canSeePosts ? posts : []}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 60 }}
          ListHeaderComponent={header}
          ListEmptyComponent={empty}
          renderItem={({ item }) => (
            <PostCard post={item} hideGroupLabel onPress={() => router.push(`/posts/${item.id}` as any)} />
          )}
          onEndReachedThreshold={0.4}
          onEndReached={() => {
            if (hasMore && !postsLoading && posts.length) void loadPosts(posts[posts.length - 1].timestamp ?? null);
          }}
          ListFooterComponent={
            postsLoading && posts.length ? <ActivityIndicator style={{ marginVertical: 20 }} color={theme.colors.ACTION} /> : null
          }
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.colors.ACTION} />}
        />
      )}

      {menuOpen && group && (
        <GroupActions title={group.name} options={menuOptions} onClose={() => setMenuOpen(false)} />
      )}
      {peopleOpen && group && (
        <GroupPeopleSheet
          group={group}
          isOwner={isOwner}
          currentUserId={user?.id}
          onClose={() => setPeopleOpen(false)}
          onChanged={() => void loadGroup()}
        />
      )}
    </SafeAreaView>
  );
}

const primaryButton = {
  flex: 1,
  height: 44,
  borderRadius: 999,
  alignItems: 'center',
  justifyContent: 'center',
} as const;

const primaryText = { color: '#fff', fontFamily: 'Inter-SemiBold', fontSize: 14 } as const;
