import React, { useCallback, useEffect, useState } from 'react';
import { Modal, View, Text, TouchableOpacity, ScrollView, ActivityIndicator, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useUnistyles } from 'react-native-unistyles';
import { Avatar } from '@/components/Avatar';
import { GroupService, type Group, type GroupMember } from '@/lib/groups/group-service';

/** Members of a group, and for the owner, requests to approve. */
export function GroupPeopleSheet({
  group,
  isOwner,
  currentUserId,
  onClose,
  onChanged,
}: {
  group: Group;
  isOwner: boolean;
  currentUserId?: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { theme } = useUnistyles();
  const router = useRouter();
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [requests, setRequests] = useState<GroupMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [active, pending] = await Promise.all([
        GroupService.members(group.id, 'active'),
        isOwner ? GroupService.members(group.id, 'pending') : Promise.resolve([]),
      ]);
      setMembers(active);
      setRequests(pending);
    } catch {
      Alert.alert('Could not load people', 'Please try again.');
    } finally {
      setLoading(false);
    }
  }, [group.id, isOwner]);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (userId: string, action: 'approve' | 'decline' | 'remove') => {
    setBusyId(userId);
    try {
      if (action === 'approve') await GroupService.approve(group.id, userId);
      else await GroupService.remove(group.id, userId);
      await load();
      onChanged();
    } catch (e: any) {
      Alert.alert('Could not update', e?.message || 'Please try again.');
    } finally {
      setBusyId(null);
    }
  };

  const confirmRemove = (member: GroupMember) =>
    Alert.alert(`Remove ${member.profile?.name || 'this member'}?`, 'They can ask to join again later.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => void act(member.user_id, 'remove') },
    ]);

  const pill = (label: string, onPress: () => void, filled = false, danger = false) => (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="button"
      style={{
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 999,
        backgroundColor: filled ? theme.colors.ACTION_FILL : theme.colors.SURFACE,
      }}
    >
      <Text
        style={{
          color: filled ? '#fff' : danger ? theme.colors.DANGER : theme.colors.TEXT_PRIMARY,
          fontFamily: 'Inter-SemiBold',
          fontSize: 12,
        }}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );

  const row = (member: GroupMember, actions: React.ReactNode) => (
    <View
      key={member.user_id}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 10,
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.LINE,
      }}
    >
      <TouchableOpacity
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}
        onPress={() => {
          onClose();
          router.push(`/profile/${member.user_id}` as any);
        }}
        accessibilityRole="button"
      >
        <Avatar url={member.profile?.avatar_url} name={member.profile?.name} size={40} style={{ width: 40, height: 40, borderRadius: 20 }} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ color: theme.colors.TEXT_PRIMARY, fontFamily: 'Inter-SemiBold', fontSize: 14 }}>
            {member.profile?.name || 'Neighbour'}
          </Text>
          {member.user_id === group.owner_id && (
            <Text style={{ color: theme.colors.ACTION, fontFamily: 'Inter', fontSize: 12 }}>Owner</Text>
          )}
        </View>
      </TouchableOpacity>
      {busyId === member.user_id ? <ActivityIndicator size="small" color={theme.colors.ACTION} /> : actions}
    </View>
  );

  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#0009', justifyContent: 'flex-end' }}>
        <TouchableOpacity style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close people" />
        <SafeAreaView
          edges={['bottom']}
          style={{
            backgroundColor: theme.colors.DARK,
            paddingHorizontal: 20,
            paddingTop: 20,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            maxHeight: '85%',
          }}
        >
          <Text style={{ color: theme.colors.TEXT_PRIMARY, fontSize: 20, fontFamily: 'Outfit-Bold' }}>
            People in {group.name}
          </Text>
          <Text style={{ color: theme.colors.LABEL, fontFamily: 'Inter', fontSize: 13, marginTop: 2, marginBottom: 8 }}>
            {group.member_count} {group.member_count === 1 ? 'member' : 'members'}
          </Text>
          {loading ? (
            <ActivityIndicator style={{ marginVertical: 40 }} color={theme.colors.ACTION} />
          ) : (
            <ScrollView>
              {requests.length > 0 && (
                <>
                  <Text style={{ color: theme.colors.LABEL, fontFamily: 'Inter-SemiBold', fontSize: 12, marginTop: 12, textTransform: 'uppercase' }}>
                    Requests
                  </Text>
                  {requests.map((member) =>
                    row(
                      member,
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        {pill('Decline', () => void act(member.user_id, 'decline'))}
                        {pill('Approve', () => void act(member.user_id, 'approve'), true)}
                      </View>
                    )
                  )}
                </>
              )}
              <Text style={{ color: theme.colors.LABEL, fontFamily: 'Inter-SemiBold', fontSize: 12, marginTop: 12, textTransform: 'uppercase' }}>
                Members
              </Text>
              {members.map((member) =>
                row(
                  member,
                  isOwner && member.user_id !== currentUserId
                    ? pill('Remove', () => confirmRemove(member), false, true)
                    : null
                )
              )}
            </ScrollView>
          )}
          <TouchableOpacity onPress={onClose} style={{ paddingVertical: 18 }}>
            <Text style={{ color: theme.colors.ACTION, textAlign: 'center', fontFamily: 'Inter-SemiBold' }}>Done</Text>
          </TouchableOpacity>
        </SafeAreaView>
      </View>
    </Modal>
  );
}
