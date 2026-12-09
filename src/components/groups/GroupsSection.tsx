import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Alert,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useUnistyles } from 'react-native-unistyles';
import { useAuth } from '@/hooks/use-supabase-auth';
import { useTabBarClearance } from '@/components/navigation/FloatingTabBar';
import EmptyState from '@/components/EmptyState';
import { captureAppError } from '@/lib/telemetry';
import { GroupService, type Group, type MembershipStatus } from '@/lib/groups/group-service';
import { GroupAvatar } from './GroupAvatar';

/**
 * Explore → Groups: the groups you are in, then groups to discover
 * (those in your own area first). Anyone with a verified phone can start one.
 */
export function GroupsSection({ search }: { search: string }) {
  const { theme } = useUnistyles();
  const router = useRouter();
  const { user, profile } = useAuth();
  const userId = user?.id;
  const homeLga = profile?.home_lga;
  const tabClearance = useTabBarClearance();
  const [groups, setGroups] = useState<Group[]>([]);
  const [memberships, setMemberships] = useState<Record<string, MembershipStatus>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [list, mine] = await Promise.all([
        GroupService.list(search),
        userId ? GroupService.memberships(userId) : Promise.resolve({}),
      ]);
      setGroups(list);
      setMemberships(mine);
      setError('');
    } catch (e) {
      captureAppError(e, 'groups.directory.load');
      setError('Could not load groups. Pull down to try again.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [search, userId]);

  // Coming back from a group page may have changed membership.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const { yours, discover } = useMemo(() => {
    const nearFirst = (group: Group) =>
      homeLga && group.lga === homeLga ? 0 : 1;
    return {
      yours: groups.filter((group) => memberships[group.id] === 'active'),
      discover: groups
        .filter((group) => memberships[group.id] !== 'active')
        .sort((a, b) => nearFirst(a) - nearFirst(b)),
    };
  }, [groups, memberships, homeLga]);

  const startGroup = () => {
    if (!profile?.phone_verified) {
      Alert.alert('Verify your phone first', 'Groups can be started by neighbours with a verified phone number.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Verify phone', onPress: () => router.push('/verify-phone' as any) },
      ]);
      return;
    }
    router.push('/groups/edit' as any);
  };

  const join = async (group: Group) => {
    if (!user?.id || busyId) return;
    setBusyId(group.id);
    try {
      const status = await GroupService.join(group.id, user.id);
      setMemberships((current) => ({ ...current, [group.id]: status }));
      if (status === 'active') {
        setGroups((current) =>
          current.map((g) => (g.id === group.id ? { ...g, member_count: g.member_count + 1 } : g))
        );
      }
    } catch (e: any) {
      Alert.alert('Could not join', e?.message || 'Please try again.');
    } finally {
      setBusyId(null);
    }
  };

  const renderGroup = (group: Group) => {
    const status = memberships[group.id];
    return (
      <TouchableOpacity
        key={group.id}
        onPress={() => router.push(`/groups/${group.id}` as any)}
        accessibilityRole="button"
        accessibilityLabel={`Open ${group.name}`}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingVertical: 12,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.LINE,
        }}
      >
        <GroupAvatar name={group.name} url={group.avatar_url} size={52} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text
              numberOfLines={1}
              style={{ flexShrink: 1, color: theme.colors.TEXT_PRIMARY, fontFamily: 'Inter-SemiBold', fontSize: 15 }}
            >
              {group.name}
            </Text>
            {group.privacy === 'private' && (
              <Ionicons name="lock-closed" size={12} color={theme.colors.LABEL} accessibilityLabel="Private" />
            )}
          </View>
          <Text numberOfLines={1} style={{ color: theme.colors.LABEL, fontFamily: 'Inter', fontSize: 13, marginTop: 2 }}>
            {group.member_count} {group.member_count === 1 ? 'member' : 'members'}
            {group.lga ? ` · ${group.lga}` : ''}
          </Text>
          {!!group.description && (
            <Text numberOfLines={1} style={{ color: theme.colors.TEXT_SECONDARY, fontFamily: 'Inter', fontSize: 13, marginTop: 2 }}>
              {group.description}
            </Text>
          )}
        </View>
        {status === 'pending' ? (
          <View style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: theme.colors.SURFACE }}>
            <Text style={{ color: theme.colors.LABEL, fontFamily: 'Inter-SemiBold', fontSize: 12 }}>Requested</Text>
          </View>
        ) : status !== 'active' ? (
          <TouchableOpacity
            onPress={() => void join(group)}
            disabled={busyId === group.id}
            accessibilityRole="button"
            accessibilityLabel={`${group.privacy === 'private' ? 'Ask to join' : 'Join'} ${group.name}`}
            style={{ paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, backgroundColor: theme.colors.ACTION_FILL }}
          >
            {busyId === group.id ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text style={{ color: '#fff', fontFamily: 'Inter-SemiBold', fontSize: 12 }}>
                {group.privacy === 'private' ? 'Ask to join' : 'Join'}
              </Text>
            )}
          </TouchableOpacity>
        ) : null}
      </TouchableOpacity>
    );
  };

  const heading = (label: string) => (
    <Text
      style={{
        color: theme.colors.LABEL,
        fontFamily: 'Inter-SemiBold',
        fontSize: 12,
        letterSpacing: 0.6,
        textTransform: 'uppercase',
        marginTop: 20,
        marginBottom: 4,
      }}
    >
      {label}
    </Text>
  );

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: tabClearance }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            void load();
          }}
          tintColor={theme.colors.ACTION}
        />
      }
    >
      <TouchableOpacity
        onPress={startGroup}
        accessibilityRole="button"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          padding: 14,
          borderRadius: 18,
          backgroundColor: theme.colors.SURFACE_ALT,
          borderWidth: 1,
          borderColor: theme.colors.GLASS_BORDER,
        }}
      >
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: 12,
            backgroundColor: theme.colors.LIME_TINT,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name="add" size={22} color={theme.colors.ACTION} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: theme.colors.TEXT_PRIMARY, fontFamily: 'Inter-SemiBold', fontSize: 15 }}>
            Start a group
          </Text>
          <Text style={{ color: theme.colors.LABEL, fontFamily: 'Inter', fontSize: 13, marginTop: 2 }}>
            Your estate, street, church, club or hobby
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={theme.colors.LABEL} />
      </TouchableOpacity>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={theme.colors.ACTION} />
      ) : error ? (
        <Text style={{ color: theme.colors.LABEL, fontFamily: 'Inter', textAlign: 'center', marginTop: 40 }}>
          {error}
        </Text>
      ) : (
        <>
          {yours.length > 0 && (
            <>
              {heading('Your groups')}
              {yours.map(renderGroup)}
            </>
          )}
          {heading(search.trim() ? 'Results' : 'Discover')}
          {discover.length ? (
            discover.map(renderGroup)
          ) : (
            <EmptyState
              icon={<Ionicons name="people-outline" size={24} color={theme.colors.ACTION} />}
              title={search.trim() ? 'No groups match' : 'No groups yet'}
              body={
                search.trim()
                  ? 'Try another name, or start the group yourself.'
                  : 'Be the first to start one for your area.'
              }
              action={{ label: 'Start a group', onPress: startGroup }}
            />
          )}
        </>
      )}
    </ScrollView>
  );
}
