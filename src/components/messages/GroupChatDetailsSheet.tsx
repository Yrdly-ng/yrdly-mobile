import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, Modal, SafeAreaView, ScrollView, Share,
  Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { Image } from 'expo-image';
import ImagePicker from 'react-native-image-crop-picker';
import { StorageService } from '@/lib/media/storage-service';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase/supabase';
import { NotificationTriggers } from '@/lib/notifications/notification-triggers';

type Member = {
  user_id: string;
  role: 'owner' | 'admin' | 'member';
  name: string;
  username?: string | null;
  avatar_url?: string | null;
  muted_until?: string | null;
};
type Invite = {
  id: string;
  created_at: string;
  expires_at: string;
  max_uses: number | null;
  use_count: number;
  revoked_at: string | null;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  conversationId: string;
  currentUserId: string;
  theme: any;
  onUpdated?: () => void;
  onLeave?: () => void;
};

export function GroupChatDetailsSheet({ visible, onClose, conversationId, currentUserId, theme, onUpdated, onLeave }: Props) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [groupAvatarUrl, setGroupAvatarUrl] = useState<string | null>(null);
  const [membersCanInvite, setMembersCanInvite] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [friends, setFriends] = useState<Member[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [role, setRole] = useState<Member['role'] | null>(null);
  const [mutedUntil, setMutedUntil] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!visible || !currentUserId) return;
    setLoading(true);
    try {
      const [
        { data: conversation, error: conversationError },
        { data: memberRows, error: memberError },
        { data: following, error: followingError },
        { data: followers, error: followersError },
      ] = await Promise.all([
        supabase.from('conversations').select('title,description,members_can_invite,avatar_url').eq('id', conversationId).single(),
        supabase.from('conversation_members').select('user_id,role,status,muted_until').eq('conversation_id', conversationId).eq('status', 'active'),
        supabase.from('followers').select('following_id').eq('follower_id', currentUserId),
        supabase.from('followers').select('follower_id').eq('following_id', currentUserId),
      ]);
      if (conversationError) throw conversationError;
      if (memberError) throw memberError;
      if (followingError) throw followingError;
      if (followersError) throw followersError;
      setTitle(conversation?.title || '');
      setDescription(conversation?.description || '');
      setGroupAvatarUrl(conversation?.avatar_url || null);
      setMembersCanInvite(!!conversation?.members_can_invite);

      const ids = (memberRows || []).map((row: any) => row.user_id);
      const { data: profiles } = ids.length
        ? await supabase.from('public_profiles').select('id,name,username,avatar_url').in('id', ids)
        : { data: [] as any[] };
      const profileMap = new Map((profiles || []).map((item: any) => [item.id, item]));
      const nextMembers: Member[] = (memberRows || []).map((row: any) => ({
        ...row,
        name: profileMap.get(row.user_id)?.name || 'YRDLY member',
        username: profileMap.get(row.user_id)?.username,
        avatar_url: profileMap.get(row.user_id)?.avatar_url,
      }));
      setMembers(nextMembers);
      const me = nextMembers.find((member) => member.user_id === currentUserId);
      setRole(me?.role || null);
      setMutedUntil(me?.muted_until || null);

      const followerIds = new Set((followers || []).map((row: any) => row.follower_id));
      const friendIds = (following || []).map((row: any) => row.following_id).filter((id: string) => followerIds.has(id) && !ids.includes(id));
      const { data: friendProfiles } = friendIds.length
        ? await supabase.from('public_profiles').select('id,name,username,avatar_url').in('id', friendIds)
        : { data: [] as any[] };
      setFriends((friendProfiles || []).map((item: any) => ({
        user_id: item.id, role: 'member', name: item.name || 'YRDLY member',
        username: item.username, avatar_url: item.avatar_url,
      })));

      if (me?.role === 'owner' || me?.role === 'admin' || conversation?.members_can_invite) {
        const { data: inviteRows } = await supabase.from('group_chat_invites')
          .select('id,created_at,expires_at,max_uses,use_count,revoked_at')
          .eq('conversation_id', conversationId).order('created_at', { ascending: false });
        setInvites((inviteRows || []) as Invite[]);
      } else setInvites([]);
    } catch (error: any) {
      Alert.alert('Group details', error?.message || 'Could not load group details.');
    } finally { setLoading(false); }
  }, [visible, currentUserId, conversationId]);

  useEffect(() => { void load(); }, [load]);

  const runAction = async (rpc: string, args: Record<string, unknown>, success: string) => {
    setSaving(true);
    try {
      const { error } = await supabase.rpc(rpc, args);
      if (error) throw error;
      if (['remove_group_member', 'change_group_member_role', 'transfer_group_ownership'].includes(rpc)) {
        await NotificationTriggers.onGroupEvent(
          conversationId,
          rpc === 'remove_group_member'
            ? 'member_removed'
            : rpc === 'change_group_member_role'
              ? 'member_role_changed'
              : 'ownership_transferred',
        );
      }
      Alert.alert('Group updated', success);
      await load();
      onUpdated?.();
    } catch (error: any) {
      Alert.alert('Could not complete action', error?.message || 'Please try again.');
    } finally { setSaving(false); }
  };

  const saveDetails = async () => {
    setSaving(true);
    try {
      const { error } = await supabase.rpc('update_group_conversation', {
        p_conversation_id: conversationId,
        p_title: title.trim(),
        p_description: description.trim(),
        p_members_can_invite: role === 'owner' ? membersCanInvite : null,
      });
      if (error) throw error;
      await NotificationTriggers.onGroupEvent(conversationId, 'group_updated');
      Alert.alert('Saved', 'Group details updated.');
      onUpdated?.();
      await load();
    } catch (error: any) { Alert.alert('Could not save', error?.message || 'Please try again.'); }
    finally { setSaving(false); }
  };

  const changeGroupPhoto = async () => {
    if (role !== 'owner' && role !== 'admin') return;
    try {
      const selected = await ImagePicker.openPicker({
        mediaType: 'photo', cropping: true, cropperCircleOverlay: true,
        compressImageQuality: 0.88, compressImageMaxWidth: 1024, compressImageMaxHeight: 1024,
      });
      if (!selected?.path) return;
      setSaving(true);
      const extension = selected.mime?.includes('png') ? 'png' : 'jpg';
      const path = conversationId + '/' + currentUserId + '-' + Date.now() + '.' + extension;
      const upload = await StorageService.uploadFile('group-avatars', path, {
        uri: selected.path, name: 'group-avatar.' + extension, type: selected.mime || 'image/jpeg',
      });
      if (upload.error) throw upload.error;
      const publicUrl = StorageService.getPublicUrl('group-avatars', path);
      const { error } = await supabase.rpc('set_group_avatar', { p_conversation_id: conversationId, p_avatar_url: publicUrl });
      if (error) { await StorageService.deleteFile('group-avatars', path); throw error; }
      setGroupAvatarUrl(publicUrl);
      onUpdated?.();
      Alert.alert('Group photo updated', 'The new group photo is now visible to members.');
    } catch (error: any) {
      if (error?.code !== 'E_PICKER_CANCELLED') Alert.alert('Could not update group photo', error?.message || 'Please try again.');
    } finally { setSaving(false); }
  };

  const removeGroupPhoto = () => {
    if (role !== 'owner' && role !== 'admin') return;
    Alert.alert('Remove group photo?', 'The group will return to its default icon.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: async () => {
        setSaving(true);
        try {
          const { error } = await supabase.rpc('set_group_avatar', { p_conversation_id: conversationId, p_avatar_url: null });
          if (error) throw error;
          setGroupAvatarUrl(null); onUpdated?.();
        } catch (error: any) { Alert.alert('Could not remove group photo', error?.message || 'Please try again.'); }
        finally { setSaving(false); }
      } },
    ]);
  };
  const setMute = async (hours: number | null) => {
    const muted = hours === null ? null : new Date(Date.now() + hours * 3600000).toISOString();
    await runAction('set_group_chat_mute', { p_conversation_id: conversationId, p_muted_until: muted }, muted ? 'Group notifications muted.' : 'Group notifications unmuted.');
    setMutedUntil(muted);
  };

  const addMembers = async () => {
    if (!selected.length) return;
    setSaving(true);
    try {
      const { error } = await supabase.rpc('add_group_members', { p_conversation_id: conversationId, p_member_ids: selected });
      if (error) throw error;
      await NotificationTriggers.onGroupEvent(conversationId, 'members_added');
      setSelected([]);
      Alert.alert('Members added', 'Your selected friends have been added.');
      await load();
      onUpdated?.();
    } catch (error: any) { Alert.alert('Could not add members', error?.message || 'Please try again.'); }
    finally { setSaving(false); }
  };

  const createInvite = async () => {
    try {
      const { data, error } = await supabase.rpc('create_group_chat_invite', {
        p_conversation_id: conversationId,
        p_expires_at: new Date(Date.now() + 7 * 86400000).toISOString(),
        p_max_uses: 50,
      });
      if (error) throw error;
      await Share.share({ message: `Join ${title || 'our YRDLY group'}: https://app.yrdly.ng/group-invite/${data}` });
      await load();
    } catch (error: any) { Alert.alert('Invite link', error?.message || 'Could not create an invite link.'); }
  };

  const revokeInvite = (inviteId: string) => Alert.alert('Revoke invite link?', 'Anyone with this link will no longer be able to join.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Revoke', style: 'destructive', onPress: () => void runAction('revoke_group_chat_invite', {
      p_conversation_id: conversationId, p_invite_id: inviteId,
    }, 'Invite link revoked.') },
  ]);

  const canInvite = role === 'owner' || role === 'admin' || (role === 'member' && membersCanInvite);
  const isOwner = role === 'owner';
  const textColor = theme?.colors?.TEXT_PRIMARY || '#fff';
  const mutedColor = theme?.colors?.LABEL || '#aaa';
  const surface = theme?.colors?.SURFACE_ALT || '#222';
  const border = theme?.colors?.GLASS_BORDER || '#444';
  const accent = theme?.colors?.G || '#b6f34a';

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: theme?.colors?.DARK || '#111' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 18, borderBottomWidth: 1, borderBottomColor: border }}>
          <Text style={{ color: textColor, fontSize: 19, fontWeight: '700' }}>Group details</Text>
          <TouchableOpacity onPress={onClose}><Ionicons name="close" size={26} color={textColor} /></TouchableOpacity>
        </View>
        {loading ? <ActivityIndicator color={accent} style={{ marginTop: 32 }} /> : (
          <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 36, gap: 18 }}>
            <View style={{ alignItems: 'center', gap: 10, paddingVertical: 8 }}>
              <View style={{ width: 104, height: 104, borderRadius: 52, overflow: 'hidden', backgroundColor: surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: border }}>
                {groupAvatarUrl ? <Image source={{ uri: groupAvatarUrl }} style={{ width: 104, height: 104 }} contentFit="cover" /> : <Ionicons name="people" size={42} color={mutedColor} />}
              </View>
              {(role === 'owner' || role === 'admin') && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                  <TouchableOpacity disabled={saving} onPress={() => void changeGroupPhoto()}>
                    <Text style={{ color: accent, fontWeight: '700' }}>{groupAvatarUrl ? 'Change group photo' : 'Add group photo'}</Text>
                  </TouchableOpacity>
                  {groupAvatarUrl && <TouchableOpacity disabled={saving} onPress={removeGroupPhoto}><Text style={{ color: '#e87979', fontWeight: '600' }}>Remove</Text></TouchableOpacity>}
                </View>
              )}
              {role !== 'owner' && role !== 'admin' && <Text style={{ color: mutedColor, fontSize: 12 }}>Only group admins can change the group photo</Text>}
            </View>
            <View style={{ gap: 10 }}>
              <Text style={{ color: textColor, fontWeight: '600' }}>Group name</Text>
              <TextInput value={title} onChangeText={setTitle} maxLength={60} editable={role === 'owner' || role === 'admin'} placeholder="Group name" placeholderTextColor={mutedColor} style={{ color: textColor, borderWidth: 1, borderColor: border, borderRadius: 12, padding: 12 }} />
              <Text style={{ color: textColor, fontWeight: '600' }}>Description</Text>
              <TextInput value={description} onChangeText={setDescription} maxLength={300} multiline editable={role === 'owner' || role === 'admin'} placeholder="What is this group about?" placeholderTextColor={mutedColor} style={{ color: textColor, borderWidth: 1, borderColor: border, borderRadius: 12, padding: 12, minHeight: 68, textAlignVertical: 'top' }} />
              {isOwner && (
                <TouchableOpacity onPress={() => setMembersCanInvite((value) => !value)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Ionicons name={membersCanInvite ? 'checkbox' : 'square-outline'} size={21} color={accent} />
                  <Text style={{ color: textColor, flex: 1 }}>Allow all members to add their mutual connections</Text>
                </TouchableOpacity>
              )}
              {(role === 'owner' || role === 'admin') && (
                <TouchableOpacity disabled={saving} onPress={saveDetails} style={{ backgroundColor: accent, borderRadius: 12, padding: 13, alignItems: 'center' }}>
                  {saving ? <ActivityIndicator color="#000" /> : <Text style={{ color: '#000', fontWeight: '700' }}>Save group details</Text>}
                </TouchableOpacity>
              )}
            </View>

            <View style={{ borderTopWidth: 1, borderTopColor: border, paddingTop: 16, gap: 10 }}>
              <Text style={{ color: textColor, fontWeight: '700', fontSize: 16 }}>Members ({members.length})</Text>
              {members.map((member) => (
                <View key={member.user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}>
                  <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: surface, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                    {member.avatar_url ? (
                      <Image source={{ uri: member.avatar_url }} style={{ width: 38, height: 38, borderRadius: 19 }} contentFit="cover" />
                    ) : (
                      <Text style={{ color: textColor, fontWeight: '700' }}>{member.name.slice(0, 1).toUpperCase()}</Text>
                    )}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: textColor, fontWeight: '600' }}>{member.name}</Text>
                    <Text style={{ color: mutedColor, fontSize: 12 }}>{member.role}</Text>
                  </View>
                  {isOwner && member.role !== 'owner' && (
                    <TouchableOpacity onPress={() => Alert.alert('Member role', 'Choose a role for this member.', [
                      { text: 'Cancel', style: 'cancel' },
                      { text: member.role === 'admin' ? 'Make member' : 'Make admin', onPress: () => void runAction('change_group_member_role', {
                        p_conversation_id: conversationId, p_member_id: member.user_id, p_role: member.role === 'admin' ? 'member' : 'admin',
                      }, 'Member role updated.') },
                      { text: 'Transfer ownership', onPress: () => void runAction('transfer_group_ownership', {
                        p_conversation_id: conversationId, p_new_owner_id: member.user_id,
                      }, 'Group ownership transferred.') },
                    ])}>
                      <Ionicons name="ellipsis-horizontal" size={20} color={mutedColor} />
                    </TouchableOpacity>
                  )}
                  {(role === 'owner' || (role === 'admin' && member.role === 'member')) && member.role !== 'owner' && member.user_id !== currentUserId && (
                    <TouchableOpacity onPress={() => Alert.alert('Remove member?', `Remove ${member.name} from this group?`, [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Remove', style: 'destructive', onPress: () => void runAction('remove_group_member', {
                        p_conversation_id: conversationId, p_member_id: member.user_id,
                      }, 'Member removed.') },
                    ])}>
                      <Ionicons name="person-remove-outline" size={19} color="#e87979" />
                    </TouchableOpacity>
                  )}
                </View>
              ))}
            </View>

            {canInvite && friends.length > 0 && (
              <View style={{ borderTopWidth: 1, borderTopColor: border, paddingTop: 16, gap: 10 }}>
                <Text style={{ color: textColor, fontWeight: '700', fontSize: 16 }}>Add members</Text>
                {friends.map((friend) => {
                  const checked = selected.includes(friend.user_id);
                  return (
                    <TouchableOpacity key={friend.user_id} onPress={() => setSelected((current) => checked ? current.filter((id) => id !== friend.user_id) : [...current, friend.user_id])} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 5 }}>
                      <Ionicons name={checked ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={checked ? accent : mutedColor} />
                      <Text style={{ color: textColor, flex: 1 }}>{friend.name}</Text>
                    </TouchableOpacity>
                  );
                })}
                <TouchableOpacity disabled={saving || !selected.length} onPress={addMembers} style={{ backgroundColor: accent, borderRadius: 12, padding: 13, alignItems: 'center', opacity: selected.length ? 1 : 0.5 }}>
                  <Text style={{ color: '#000', fontWeight: '700' }}>Add selected members</Text>
                </TouchableOpacity>
              </View>
            )}

            {canInvite && (
              <View style={{ borderTopWidth: 1, borderTopColor: border, paddingTop: 16, gap: 10 }}>
                <Text style={{ color: textColor, fontWeight: '700', fontSize: 16 }}>Invite link</Text>
                <Text style={{ color: mutedColor, fontSize: 12 }}>Expires in 7 days · up to 50 uses</Text>
                <TouchableOpacity onPress={createInvite} style={{ backgroundColor: surface, borderWidth: 1, borderColor: border, borderRadius: 12, padding: 13, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Ionicons name="link-outline" size={18} color={accent} />
                  <Text style={{ color: textColor, fontWeight: '600' }}>Create and share invite link</Text>
                </TouchableOpacity>
                {(role === 'owner' || role === 'admin') && invites.map((invite) => (
                  <View key={invite.id} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 }}>
                    <Text style={{ color: mutedColor, fontSize: 12 }}>{invite.revoked_at ? 'Revoked' : new Date(invite.expires_at).getTime() < Date.now() ? 'Expired' : `${invite.use_count}/${invite.max_uses ?? '∞'} uses`}</Text>
                    {!invite.revoked_at && <TouchableOpacity onPress={() => revokeInvite(invite.id)}><Text style={{ color: '#e87979', fontSize: 12 }}>Revoke</Text></TouchableOpacity>}
                  </View>
                ))}
              </View>
            )}

            <View style={{ borderTopWidth: 1, borderTopColor: border, paddingTop: 16, gap: 10 }}>
              <Text style={{ color: textColor, fontWeight: '700', fontSize: 16 }}>Notifications</Text>
              <Text style={{ color: mutedColor, fontSize: 12 }}>{mutedUntil && new Date(mutedUntil).getTime() > Date.now() ? 'Muted' : 'Notifications are on'}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <TouchableOpacity onPress={() => void setMute(1)} style={{ backgroundColor: surface, borderRadius: 10, padding: 10 }}><Text style={{ color: textColor }}>1 hour</Text></TouchableOpacity>
                <TouchableOpacity onPress={() => void setMute(8)} style={{ backgroundColor: surface, borderRadius: 10, padding: 10 }}><Text style={{ color: textColor }}>8 hours</Text></TouchableOpacity>
                <TouchableOpacity onPress={() => void setMute(24 * 7)} style={{ backgroundColor: surface, borderRadius: 10, padding: 10 }}><Text style={{ color: textColor }}>1 week</Text></TouchableOpacity>
                <TouchableOpacity onPress={() => void setMute(24 * 365)} style={{ backgroundColor: surface, borderRadius: 10, padding: 10 }}><Text style={{ color: textColor }}>Forever</Text></TouchableOpacity>
                <TouchableOpacity onPress={() => void setMute(null)} style={{ backgroundColor: surface, borderRadius: 10, padding: 10 }}><Text style={{ color: textColor }}>Unmute</Text></TouchableOpacity>
              </View>
            </View>

            <View style={{ borderTopWidth: 1, borderTopColor: border, paddingTop: 16, gap: 10 }}>
              <Text style={{ color: textColor, fontSize: 15, fontWeight: '700' }}>Group chat controls</Text>
              <Text style={{ color: mutedColor, fontSize: 12 }}>Hide this chat from your inbox, or leave the group to stop receiving its messages.</Text>
              <TouchableOpacity onPress={() => Alert.alert('Hide group chat?', 'This removes the group from your inbox only. You can return if you open the group again.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Hide chat', style: 'destructive', onPress: async () => {
                  const { error } = await supabase.rpc('hide_group_conversation', { p_conversation_id: conversationId });
                  if (error) Alert.alert('Could not hide group chat', error.message);
                  else {
                    onClose();
                    onLeave?.();
                  }
                } },
              ])} style={{ backgroundColor: surface, borderWidth: 1, borderColor: border, borderRadius: 12, padding: 13, alignItems: 'center' }}>
                <Text style={{ color: textColor, fontWeight: '700' }}>Hide group chat</Text>
              </TouchableOpacity>
              {isOwner ? (
                <Text style={{ color: mutedColor, fontSize: 12 }}>Transfer ownership before leaving this group.</Text>
              ) : (
                <TouchableOpacity onPress={() => Alert.alert('Leave group?', 'You will no longer receive group messages. This does not delete the group for other members.', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Leave group', style: 'destructive', onPress: async () => {
                    const { error } = await supabase.rpc('leave_group_conversation', { p_conversation_id: conversationId });
                    if (error) Alert.alert('Could not leave group', error.message);
                    else {
                      await NotificationTriggers.onGroupEvent(conversationId, 'member_left');
                      onClose();
                      onLeave?.();
                    }
                  } },
                ])} style={{ backgroundColor: '#7f1d1d', borderRadius: 12, padding: 13, alignItems: 'center' }}>
                  <Text style={{ color: '#fff', fontWeight: '700' }}>Leave group</Text>
                </TouchableOpacity>
              )}
            </View>
          </ScrollView>
        )}
      </SafeAreaView>
    </Modal>
  );
}
