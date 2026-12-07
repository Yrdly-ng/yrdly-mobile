import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  RefreshControl,
  Modal,
} from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { Feather, Ionicons } from '@expo/vector-icons';
import { useRouter, useFocusEffect } from 'expo-router';
import { supabase } from '../../lib/supabase/supabase';
import { NotificationTriggers } from '../../lib/notifications/notification-triggers';
import { useAuth } from '../../hooks/use-supabase-auth';
import { useNotificationRouteAcknowledgement } from '../../hooks/notifications/use-notification-route-ack';
import { VerifiedBadge } from '../../components/VerifiedBadge';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Swipeable } from 'react-native-gesture-handler';
import { getUserActivityStatus, isUserOnline } from '../../lib/activity/online-status';
import { createMessagesChannel } from '../../lib/messages/realtime';
import { ReplayLabel } from '../../components/telemetry/ReplayLabel';
type ConvType = 'friend' | 'marketplace' | 'briefcase' | 'group';
type FilterTab = 'all' | 'friends' | 'groups' | 'marketplace' | 'business';

interface Conversation {
  id: string;
  type: ConvType;
  participantId: string;
  participantName: string;
  participantAvatar: string | null;
  participantVerified: boolean;
  isOnline: boolean;
  isAway: boolean;
  lastSeen: string | null;
  lastMessage: string;
  timestamp: string;
  unreadCount: number;
  context?: {
    itemId?: string;
    itemTitle?: string;
    itemImage?: string;
    itemPrice?: number;
  };
  deleted_by?: string[];
  isGroup?: boolean;
  groupMemberCount?: number;
}

function timeLabel(ts: string) {
  try {
    const d = new Date(ts);
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffHrs = diffMs / (1000 * 60 * 60);
    if (diffHrs < 24) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  } catch {
    return '';
  }
}

export default function MessagesTab() {
  const { theme } = useUnistyles();
  const stylesheet = _stylesheet;

  const router = useRouter();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  useNotificationRouteAcknowledgement(!loading);
  const [searching, setSearching] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<FilterTab>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [showNewMessage, setShowNewMessage] = useState(false);
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [groupTitle, setGroupTitle] = useState('');
  const [groupDescription, setGroupDescription] = useState('');
  const [selectedGroupMemberIds, setSelectedGroupMemberIds] = useState<string[]>([]);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [messageableUsers, setMessageableUsers] = useState<
    { id: string; name: string; username?: string | null; avatar_url: string | null; phone_verified?: boolean }[]
  >([]);
  const [loadingMessageableUsers, setLoadingMessageableUsers] = useState(false);

  const FILTERS: { key: FilterTab; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'friends', label: 'Friends' },
    { key: 'groups', label: 'Group chats' },
    { key: 'marketplace', label: 'Marketplace' },
    { key: 'business', label: 'Business' },
  ];

  const fetchConversations = async (isRefresh = false) => {
    if (!user) return;
    if (isRefresh) setRefreshing(true);

    try {
      const { data, error } = await supabase
        .from('conversations')
        .select('*')
        .contains('participant_ids', [user.id])
        .order('updated_at', { ascending: false });

      if (error || !data) return;
      const conversationIds = data.map((conversation: any) => conversation.id);
      const groupIds = data.filter((conversation: any) => conversation.type === 'group').map((conversation: any) => conversation.id);

      const [{ data: unreadData }, { data: groupMemberRows }] = await Promise.all([
        conversationIds.length
          ? supabase.from('messages')
              .select('conversation_id, read_by, sender_id, message_type, deleted_for_everyone_at')
              .neq('sender_id', user.id)
              .in('conversation_id', conversationIds)
          : Promise.resolve({ data: [] as any[] }),
        groupIds.length
          ? supabase.from('conversation_members')
              .select('conversation_id, user_id')
              .eq('status', 'active')
              .in('conversation_id', groupIds)
          : Promise.resolve({ data: [] as any[] }),
      ]);

      const unreadCounts = (unreadData || [])
        .filter((message: any) => message.message_type !== 'system' && !message.deleted_for_everyone_at && !message.read_by?.includes(user.id))
        .reduce((acc: Record<string, number>, message: any) => {
          acc[message.conversation_id] = (acc[message.conversation_id] || 0) + 1;
          return acc;
        }, {});

      const otherUserIds = Array.from(new Set(
        data.filter((conversation: any) => conversation.type !== 'group')
          .map((conversation: any) => conversation.participant_ids?.find((id: string) => id !== user.id))
          .filter(Boolean)
      )) as string[];
      const groupMemberUserIds = Array.from(new Set((groupMemberRows || []).map((row: any) => row.user_id))) as string[];
      const profileIds = Array.from(new Set([...otherUserIds, ...groupMemberUserIds]));

      let usersMap = new Map<string, any>();
      if (profileIds.length > 0) {
        const { data: usersData } = await supabase
          .from('public_profiles')
          .select('id, name, username, avatar_url, is_online, last_seen, phone_verified')
          .in('id', profileIds);
        if (usersData) usersMap = new Map(usersData.map((profile: any) => [profile.id, profile]));
      }

      const groupMembersByConversation = new Map<string, any[]>();
      (groupMemberRows || []).forEach((row: any) => {
        const current = groupMembersByConversation.get(row.conversation_id) || [];
        current.push(row);
        groupMembersByConversation.set(row.conversation_id, current);
      });

      const formatted: Conversation[] = data
        .filter((conversation: any) => conversation.type === 'group'
          ? !conversation.deleted_by?.includes(user.id)
          : !conversation.deleted_by?.includes(user.id) || (unreadCounts[conversation.id] || 0) > 0)
        .map((conversation: any) => {
          const isGroup = conversation.type === 'group';
          const otherId = isGroup ? null : conversation.participant_ids?.find((id: string) => id !== user.id);
          const otherUser = otherId ? usersMap.get(otherId) : null;
          let convType: ConvType = isGroup ? 'group' : 'friend';
          if (!isGroup && (conversation.type === 'marketplace' || (conversation.item_id && conversation.type !== 'briefcase' && conversation.type !== 'business')))
            convType = 'marketplace';
          else if (!isGroup && (conversation.type === 'briefcase' || conversation.type === 'business' || conversation.business_id))
            convType = 'briefcase';

          const groupMembers = groupMembersByConversation.get(conversation.id) || [];
          const groupNames = groupMembers.map((member: any) => usersMap.get(member.user_id)?.name).filter(Boolean);
          const isBiz = !isGroup && (convType === 'briefcase' || !!conversation.business_id);
          const participantName = isGroup
            ? conversation.title || groupNames.slice(0, 3).join(', ') || 'Group chat'
            : isBiz
              ? conversation.business_name || conversation.item_title || otherUser?.name || 'Business'
              : otherUser?.name || conversation.item_title || 'Neighbour';
          const participantAvatar = isGroup
            ? conversation.avatar_url || null
            : isBiz && (conversation.business_image || conversation.item_image)
              ? conversation.business_image || conversation.item_image
              : otherUser?.avatar_url && !otherUser.avatar_url.startsWith('file://')
                ? otherUser.avatar_url
                : null;

          return {
            id: conversation.id,
            type: convType,
            isGroup,
            groupMemberCount: isGroup ? groupMembers.length : undefined,
            participantId: otherId || '',
            participantName,
            participantAvatar,
            participantVerified: !isGroup && !!otherUser?.phone_verified,
            isOnline: !isGroup && isUserOnline(otherUser?.is_online, otherUser?.last_seen),
            isAway: !isGroup && getUserActivityStatus(otherUser?.is_online, otherUser?.last_seen) === 'away',
            lastSeen: !isGroup ? otherUser?.last_seen || null : null,
            lastMessage: conversation.last_message_text || conversation.last_message || (isGroup ? 'Group chat started' : 'Tap to chat'),
            timestamp: conversation.last_message_timestamp || conversation.updated_at || conversation.created_at,
            unreadCount: unreadCounts[conversation.id] || 0,
            context: !isGroup && (conversation.item_title || conversation.item_id || conversation.business_name)
              ? {
                  itemId: conversation.item_id,
                  itemTitle: conversation.item_title || conversation.business_name,
                  itemImage: conversation.item_image || conversation.business_image,
                  itemPrice: conversation.item_price,
                }
              : undefined,
          };
        });

      setConversations(formatted);
    } catch (e) {
      console.error('Fetch conversations error:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      fetchConversations();

      if (!user) return;
      const channel = createMessagesChannel(supabase, 'conversations_realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations' }, () =>
          fetchConversations()
        )
        .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () =>
          fetchConversations()
        )
        .subscribe();

      return () => {
        supabase.removeChannel(channel);
      };
    }, [user])
  );

  const presenceIdsKey = useMemo(
    () =>
      [...new Set(conversations.map((conversation) => conversation.participantId).filter(Boolean))]
        .sort()
        .join(','),
    [conversations]
  );

  useEffect(() => {
    if (!user?.id || !presenceIdsKey) return;
    const participantIds = presenceIdsKey.split(',');
    const channels: ReturnType<typeof supabase.channel>[] = [];

    for (let index = 0; index < participantIds.length; index += 100) {
      const chunk = participantIds.slice(index, index + 100);
      const channel = createMessagesChannel(supabase, `messages-user-status-${user.id}-${index}`)
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'users',
            filter: `id=in.(${chunk.join(',')})`,
          },
          (payload) => {
            const updated = payload.new as {
              id: string;
              is_online: boolean | null;
              last_seen: string | null;
            };
            setConversations((previous) =>
              previous.map((conversation) =>
                conversation.participantId === updated.id
                  ? {
                      ...conversation,
                      isOnline: isUserOnline(updated.is_online, updated.last_seen),
                      isAway:
                        getUserActivityStatus(updated.is_online, updated.last_seen) === 'away',
                      lastSeen: updated.last_seen,
                    }
                  : conversation
              )
            );
          }
        )
        .subscribe();
      channels.push(channel);
    }

    return () => {
      channels.forEach((channel) => void supabase.removeChannel(channel));
    };
  }, [user?.id, presenceIdsKey]);

  useEffect(() => {
    const expiryCheck = setInterval(() => {
      setConversations((previous) => {
        let changed = false;
        const next = previous.map((conversation) => {
          const status = getUserActivityStatus(conversation.isOnline, conversation.lastSeen);
          const isOnline = status === 'active';
          const isAway = status === 'away';
          if (isOnline === conversation.isOnline && isAway === conversation.isAway)
            return conversation;
          changed = true;
          return { ...conversation, isOnline, isAway };
        });
        return changed ? next : previous;
      });
    }, 15_000);

    return () => clearInterval(expiryCheck);
  }, []);

  useEffect(() => {
    if ((!showNewMessage && !showCreateGroup) || !user) return;
    let active = true;
    const loadMessageableUsers = async () => {
      setLoadingMessageableUsers(true);
      setMessageableUsers([]);
      try {
        const [
          { data: following, error: followingError },
          { data: followers, error: followersError },
        ] = await Promise.all([
          supabase.from('followers').select('following_id').eq('follower_id', user.id),
          supabase.from('followers').select('follower_id').eq('following_id', user.id),
        ]);
        if (followingError) throw followingError;
        if (followersError) throw followersError;

        const followerIds = new Set((followers || []).map((row) => row.follower_id));
        const userIds = (following || [])
          .map((row) => row.following_id)
          .filter((id) => id && followerIds.has(id));
        if (!userIds.length) {
          if (active) setMessageableUsers([]);
          return;
        }

        const { data: people, error: peopleError } = await supabase
          .from('public_profiles')
          .select('id, name, username, avatar_url, phone_verified')
          .in('id', userIds)
          .order('name');
        if (peopleError) throw peopleError;
        if (active) setMessageableUsers(people || []);
      } catch (error) {
        if (active)
          Alert.alert(
            'Could not load people',
            error instanceof Error ? error.message : 'Please try again.'
          );
      } finally {
        if (active) setLoadingMessageableUsers(false);
      }
    };
    void loadMessageableUsers();
    return () => {
      active = false;
    };
  }, [showNewMessage, showCreateGroup, user]);

  const startDirectMessage = (participantId: string) => {
    setShowNewMessage(false);
    router.push(`/chat/new?participant_id=${participantId}&type=friend` as any);
  };

  const createGroupChat = async () => {
    if (groupTitle.trim().length < 2 || selectedGroupMemberIds.length < 1 || creatingGroup) return;
    setCreatingGroup(true);
    try {
      const { data, error } = await supabase.rpc('create_group_conversation', {
        p_title: groupTitle.trim(),
        p_description: groupDescription.trim() || null,
        p_member_ids: selectedGroupMemberIds,
      });
      if (error) throw error;
      const conversationId = typeof data === 'string' ? data : (data as any)?.id;
      if (!conversationId) throw new Error('The group could not be created.');
      if (user?.id) {
        await NotificationTriggers.onGroupEvent(conversationId, 'group_created');
      }
      setShowCreateGroup(false);
      setGroupTitle('');
      setGroupDescription('');
      setSelectedGroupMemberIds([]);
      await fetchConversations();
      router.push(`/chat/${conversationId}` as any);
    } catch (error: any) {
      Alert.alert('Could not create group', error?.message || 'Please try again.');
    } finally {
      setCreatingGroup(false);
    }
  };

  const filteredConversations = useMemo(() => {
    return conversations.filter((c) => {
      if (activeFilter === 'friends' && c.type !== 'friend') return false;
      if (activeFilter === 'groups' && c.type !== 'group') return false;
      if (activeFilter === 'marketplace' && c.type !== 'marketplace') return false;
      if (activeFilter === 'business' && c.type !== 'briefcase') return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          c.participantName.toLowerCase().includes(q) || c.lastMessage.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [conversations, activeFilter, searchQuery]);

  const totalUnread = useMemo(() => {
    return conversations.reduce((sum, c) => sum + c.unreadCount, 0);
  }, [conversations]);

  const handleDeleteConversation = useCallback(
    (conversationId: string) => {
      if (!user) return;
      const target = conversations.find((conversation) => conversation.id === conversationId);
      const isGroup = !!target?.isGroup;
      Alert.alert(
        isGroup ? 'Hide group chat' : 'Delete conversation',
        isGroup ? 'Hide this group from your Messages list? You will remain a member.' : 'Remove this conversation from your Messages list?',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: isGroup ? 'Hide' : 'Delete',
            style: 'destructive',
            onPress: async () => {
              try {
                if (isGroup) {
                  const { error } = await supabase.rpc('hide_group_conversation', { p_conversation_id: conversationId });
                  if (error) throw error;
                } else {
                  const { data, error } = await supabase.from('conversations').select('deleted_by').eq('id', conversationId).single();
                  if (error) throw error;
                  const currentDeletedBy = data.deleted_by || [];
                  if (!currentDeletedBy.includes(user.id)) {
                    const { error: updateError } = await supabase.from('conversations')
                      .update({ deleted_by: [...currentDeletedBy, user.id] }).eq('id', conversationId);
                    if (updateError) throw updateError;
                  }
                }
                setConversations((previous) => previous.filter((conversation) => conversation.id !== conversationId));
              } catch (error: any) {
                console.error('Failed to hide conversation', error);
                Alert.alert('Error', error?.message || 'Failed to hide conversation.');
              }
            },
          },
        ]
      );
    },
    [user, conversations]
  );

  const renderRightActions = useCallback(
    (conversationId: string) => {
      return (
        <TouchableOpacity
          style={stylesheet.deleteAction}
          onPress={() => handleDeleteConversation(conversationId)}
        >
          <Ionicons name="trash-outline" size={24} color={theme.colors.TEXT_PRIMARY} />
        </TouchableOpacity>
      );
    },
    [handleDeleteConversation, stylesheet]
  );

  return (
    <View
      style={[stylesheet.container, { backgroundColor: theme.colors.DARK, paddingTop: insets.top }]}
    >
      {/* ── Header (Figma 1:1 Matching) ── */}
      <View style={stylesheet.header}>
        {searching ? (
          <View style={stylesheet.searchContainer}>
            <View style={stylesheet.searchInputWrap}>
              <Ionicons
                name="search-outline"
                size={16}
                color={theme.colors.LABEL}
                style={{ marginRight: 8 }}
              />
              <TextInput
                autoFocus
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search messages..."
                placeholderTextColor={theme.colors.MUTED}
                style={stylesheet.searchInput}
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity onPress={() => setSearchQuery('')}>
                  <Ionicons name="close-circle" size={16} color={theme.colors.LABEL} />
                </TouchableOpacity>
              )}
            </View>
            <TouchableOpacity
              onPress={() => {
                setSearching(false);
                setSearchQuery('');
              }}
            >
              <Text style={stylesheet.cancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <ReplayLabel style={stylesheet.headerTitle}>Messages</ReplayLabel>
              {totalUnread > 0 && (
                <View style={stylesheet.totalBadge}>
                  <Text style={stylesheet.totalBadgeText}>{totalUnread}</Text>
                </View>
              )}
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <TouchableOpacity style={stylesheet.headerIconBtn} onPress={() => setSearching(true)}>
                <Ionicons name="search-outline" size={18} color={theme.colors.TEXT_PRIMARY} />
              </TouchableOpacity>
              <TouchableOpacity
                style={stylesheet.headerIconBtn}
                onPress={() => setShowNewMessage(true)}
              >
                <Ionicons name="person-add-outline" size={18} color={theme.colors.ACTION} />
              </TouchableOpacity>
              <TouchableOpacity
                style={stylesheet.headerIconBtn}
                onPress={() => setShowCreateGroup(true)}
                accessibilityLabel="Create group chat"
              >
                <Ionicons name="people-outline" size={18} color={theme.colors.TEXT_PRIMARY} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  stylesheet.headerIconBtn,
                  { backgroundColor: theme.colors.G, borderWidth: 0 },
                ]}
                onPress={() => router.push('/catalog?tab=Discover&circleMode=circle' as any)}
              >
                <Ionicons name="create-outline" size={18} color="#000" />
              </TouchableOpacity>
            </View>
          </>
        )}
      </View>

      {/* ── Filter Pills (Figma 1:1 Matching) ── */}
      {!searching && (
        <View style={{ paddingHorizontal: 20, marginBottom: 12 }}>
          <FlatList
            horizontal
            showsHorizontalScrollIndicator={false}
            data={FILTERS}
            keyExtractor={(item) => item.key}
            contentContainerStyle={{ gap: 8 }}
            renderItem={({ item }) => {
              const active = activeFilter === item.key;
              return (
                <TouchableOpacity
                  style={[stylesheet.filterPill, active && stylesheet.filterPillActive]}
                  onPress={() => setActiveFilter(item.key)}
                >
                  <Text
                    style={[stylesheet.filterPillText, active && stylesheet.filterPillTextActive]}
                  >
                    {item.label}
                  </Text>
                </TouchableOpacity>
              );
            }}
          />
        </View>
      )}

      {/* ── Conversations List ── */}
      {loading ? (
        <View style={stylesheet.loadingContainer}>
          <ActivityIndicator size="large" color={theme.colors.ACTION} />
        </View>
      ) : filteredConversations.length === 0 ? (
        <View style={stylesheet.emptyContainer}>
          <View style={stylesheet.emptyIconCircle}>
            <Ionicons name="chatbubbles-outline" size={32} color={theme.colors.LABEL} />
          </View>
          <Text style={stylesheet.emptyTitle}>No messages yet</Text>
          <Text style={stylesheet.emptySubtitle}>Say hello to someone in your neighbourhood.</Text>
          <TouchableOpacity style={stylesheet.startBtn} onPress={() => setShowNewMessage(true)}>
            <Text style={stylesheet.startBtnText}>Start a Conversation</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlashList
          data={filteredConversations}
          keyExtractor={(item) => item.id}
          contentContainerStyle={stylesheet.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchConversations(true)}
              tintColor={theme.colors.G}
            />
          }
          renderItem={({ item }) => {
            return (
              <Swipeable
                renderRightActions={() => renderRightActions(item.id)}
                overshootRight={false}
              >
                <TouchableOpacity
                  style={[
                    stylesheet.convoRow,
                    
                  ]}
                  onPress={() => router.push(`/chat/${item.id}`)}
                  activeOpacity={0.7}
                >
                  {/* Avatar */}
                  <View style={stylesheet.avatarWrapper}>
                    {item.participantAvatar && !item.participantAvatar.startsWith('file://') ? (
                      <Image
                        source={{ uri: item.participantAvatar }}
                        style={stylesheet.avatarImg}
                        contentFit="cover"
                      />
                    ) : (
                      <View style={stylesheet.messageableAvatarPlaceholder}>
                        <Text style={stylesheet.avatarInitial}>
                          {item.participantName.charAt(0).toUpperCase()}
                        </Text>
                      </View>
                    )}
                    {(item.isOnline || item.isAway) && (
                      <View style={[stylesheet.onlineDot, item.isAway && stylesheet.awayDot]} />
                    )}
                  </View>

                  {/* Convo Details */}
                  <View style={stylesheet.convoInfo}>
                    <View style={stylesheet.convoTopRow}>
                      <View style={stylesheet.convoNameRow}>
                        <Text
                          style={[
                            stylesheet.name,
                            item.unreadCount > 0 && { fontFamily: 'Outfit-Bold' },
                          ]}
                          numberOfLines={1}
                        >
                          {item.participantName}
                        </Text>
                        {item.participantVerified && <VerifiedBadge size={14} />}
                        {item.isGroup && <Text style={{ color: theme.colors.LABEL, fontSize: 10 }}>{item.groupMemberCount || 0} members</Text>}
                      </View>
                      <Text
                        style={[
                          stylesheet.time,
                          item.unreadCount > 0 && {
                            color: theme.colors.ACTION,
                            fontFamily: 'Inter-Medium',
                          },
                        ]}
                      >
                        {timeLabel(item.timestamp)}
                      </Text>
                    </View>

                    <View style={stylesheet.convoBottomRow}>
                      <Text
                        style={[
                          stylesheet.lastMsg,
                          item.unreadCount > 0 && {
                            color: theme.colors.TEXT_PRIMARY,
                            fontFamily: 'Inter-Medium',
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {item.lastMessage}
                      </Text>
                      {item.unreadCount > 0 && (
                        <View style={stylesheet.unreadBadge}>
                          <Text style={stylesheet.unreadBadgeText}>{item.unreadCount}</Text>
                        </View>
                      )}
                    </View>

                    {item.context?.itemTitle && (
                      <View style={stylesheet.listingContextPill}>
                        <Ionicons name="bag-handle-outline" size={10} color={theme.colors.LABEL} />
                        <Text style={stylesheet.listingContextText} numberOfLines={1}>
                          {item.context.itemTitle}
                        </Text>
                      </View>
                    )}
                  </View>
                  {/* What the chat is about, at a glance */}
                  {item.context?.itemTitle &&
                    item.context.itemImage &&
                    item.context.itemImage !== item.participantAvatar && (
                      <Image
                        source={{ uri: item.context.itemImage }}
                        style={{ width: 44, height: 44, borderRadius: 10, marginLeft: 10 }}
                        contentFit="cover"
                      />
                    )}
                </TouchableOpacity>
              </Swipeable>
            );
          }}
        />
      )}

      <Modal
        visible={showNewMessage}
        transparent
        animationType="slide"
        onRequestClose={() => setShowNewMessage(false)}
      >
        <View style={stylesheet.modalBackdrop}>
          <View
            style={[
              stylesheet.newMessageSheet,
              {
                backgroundColor: theme.colors.DARK,
                borderColor: theme.colors.GLASS_BORDER,
                paddingBottom: Math.max(insets.bottom, 18),
              },
            ]}
          >
            <View style={stylesheet.newMessageHeader}>
              <ReplayLabel style={stylesheet.newMessageTitle}>New message</ReplayLabel>
              <TouchableOpacity onPress={() => setShowNewMessage(false)} accessibilityLabel="Close">
                <Ionicons name="close" size={24} color={theme.colors.TEXT_PRIMARY} />
              </TouchableOpacity>
            </View>
            {loadingMessageableUsers ? (
              <ActivityIndicator style={{ marginVertical: 28 }} color={theme.colors.ACTION} />
            ) : messageableUsers.length === 0 ? (
              <Text style={stylesheet.emptySubtitle}>
                You don’t have any mutual friends you can message yet.
              </Text>
            ) : (
              <FlatList
                style={stylesheet.messageableList}
                data={messageableUsers}
                keyExtractor={(item) => item.id}
                keyboardShouldPersistTaps="handled"
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={stylesheet.messageableUser}
                    onPress={() => startDirectMessage(item.id)}
                  >
                    {item.avatar_url ? (
                      <Image
                        source={{ uri: item.avatar_url }}
                        style={stylesheet.messageableAvatar}
                        contentFit="cover"
                      />
                    ) : (
                      <View style={stylesheet.messageableAvatarPlaceholder}>
                        <Text style={stylesheet.avatarInitial}>
                          {item.name?.charAt(0).toUpperCase() || '?'}
                        </Text>
                      </View>
                    )}
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                      <Text style={stylesheet.name} numberOfLines={1}>
                        {item.name || 'YRDLY member'}
                      </Text>
                      {item.phone_verified && <VerifiedBadge size={14} />}
                    </View>
                    <Feather name="chevron-right" size={18} color={theme.colors.LABEL} />
                  </TouchableOpacity>
                )}
              />
            )}
          </View>
        </View>
      </Modal>
      <Modal
        visible={showCreateGroup}
        transparent
        animationType="slide"
        onRequestClose={() => setShowCreateGroup(false)}
      >
        <View style={stylesheet.modalBackdrop}>
          <View
            style={[
              stylesheet.newMessageSheet,
              {
                backgroundColor: theme.colors.DARK,
                borderColor: theme.colors.GLASS_BORDER,
                paddingBottom: Math.max(insets.bottom, 18),
              },
            ]}
          >
            <View style={stylesheet.newMessageHeader}>
              <ReplayLabel style={stylesheet.newMessageTitle}>Create group chat</ReplayLabel>
              <TouchableOpacity onPress={() => setShowCreateGroup(false)} accessibilityLabel="Close">
                <Ionicons name="close" size={24} color={theme.colors.TEXT_PRIMARY} />
              </TouchableOpacity>
            </View>
            <TextInput
              value={groupTitle}
              onChangeText={setGroupTitle}
              placeholder="Group name"
              placeholderTextColor={theme.colors.MUTED}
              maxLength={60}
              style={[stylesheet.searchInput, { height: 46, borderWidth: 1, borderColor: theme.colors.GLASS_BORDER, borderRadius: 12, paddingHorizontal: 12, marginBottom: 10, color: theme.colors.TEXT_PRIMARY }]}
            />
            <TextInput
              value={groupDescription}
              onChangeText={setGroupDescription}
              placeholder="Description (optional)"
              placeholderTextColor={theme.colors.MUTED}
              maxLength={300}
              multiline
              style={[stylesheet.searchInput, { minHeight: 64, borderWidth: 1, borderColor: theme.colors.GLASS_BORDER, borderRadius: 12, paddingHorizontal: 12, paddingTop: 10, marginBottom: 10, color: theme.colors.TEXT_PRIMARY }]}
            />
            <Text style={stylesheet.emptySubtitle}>Select mutual friends ({selectedGroupMemberIds.length} selected)</Text>
            {loadingMessageableUsers ? (
              <ActivityIndicator style={{ marginVertical: 20 }} color={theme.colors.ACTION} />
            ) : messageableUsers.length === 0 ? (
              <Text style={stylesheet.emptySubtitle}>You need mutual friends to start a group chat.</Text>
            ) : (
              <FlatList
                style={stylesheet.messageableList}
                data={messageableUsers}
                keyExtractor={(item) => item.id}
                keyboardShouldPersistTaps="handled"
                renderItem={({ item }) => {
                  const selected = selectedGroupMemberIds.includes(item.id);
                  return (
                    <TouchableOpacity
                      style={stylesheet.messageableUser}
                      onPress={() => setSelectedGroupMemberIds((current) => selected ? current.filter((id) => id !== item.id) : [...current, item.id])}
                    >
                      {item.avatar_url ? (
                        <Image source={{ uri: item.avatar_url }} style={stylesheet.messageableAvatar} contentFit="cover" />
                      ) : (
                        <View style={stylesheet.messageableAvatarPlaceholder}>
                          <Text style={stylesheet.avatarInitial}>{item.name?.charAt(0).toUpperCase() || '?'}</Text>
                        </View>
                      )}
                      <View style={{ flex: 1 }}>
                        <Text style={stylesheet.name} numberOfLines={1}>{item.name || 'YRDLY member'}</Text>
                        {item.username ? <Text style={stylesheet.emptySubtitle}>@{item.username}</Text> : null}
                      </View>
                      <Ionicons name={selected ? "checkmark-circle" : "ellipse-outline"} size={22} color={selected ? theme.colors.G : theme.colors.LABEL} />
                    </TouchableOpacity>
                  );
                }}
              />
            )}
            <TouchableOpacity
              style={[stylesheet.headerIconBtn, { width: '100%', height: 46, borderRadius: 12, backgroundColor: theme.colors.G, borderWidth: 0, marginTop: 12, opacity: groupTitle.trim().length < 2 || selectedGroupMemberIds.length < 1 || creatingGroup ? 0.5 : 1 }]}
              disabled={groupTitle.trim().length < 2 || selectedGroupMemberIds.length < 1 || creatingGroup}
              onPress={createGroupChat}
            >
              {creatingGroup ? <ActivityIndicator color="#000" /> : <Text style={{ color: '#000', fontFamily: 'Inter-SemiBold' }}>Create group</Text>}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const _stylesheet = StyleSheet.create((theme) => ({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 14,
  },
  headerTitle: { fontFamily: 'Outfit-ExtraBold', fontSize: 22, color: theme.colors.TEXT_PRIMARY },
  totalBadge: {
    backgroundColor: theme.colors.G,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
  },
  totalBadgeText: { fontFamily: 'Outfit-Bold', fontSize: 11, color: '#000' },
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.colors.SURFACE_ALT,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    justifyContent: 'center',
    alignItems: 'center',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  searchInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.SURFACE_ALT,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    borderRadius: 21,
    paddingHorizontal: 14,
    height: 42,
  },
  searchInput: {
    flex: 1,
    fontFamily: 'Inter-Regular',
    fontSize: 14,
    color: theme.colors.TEXT_PRIMARY,
  },
  cancelText: { fontFamily: 'Inter-SemiBold', fontSize: 14, color: theme.colors.ACTION },
  filterPill: {
    height: 32,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterPillActive: {
    backgroundColor: 'rgba(130,219,126,0.1)',
    borderColor: 'rgba(130,219,126,0.25)',
  },
  filterPillText: { fontFamily: 'Inter-Regular', fontSize: 13, color: theme.colors.LABEL },
  filterPillTextActive: { fontFamily: 'Inter-SemiBold', color: theme.colors.ACTION },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  listContent: { paddingBottom: 90 },
  convoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.SURFACE,
    gap: 14,
  },
  avatarWrapper: {
    width: 48,
    height: 48,
    borderRadius: 24,
    position: 'relative',
  },
  avatarImg: { width: '100%', height: '100%', borderRadius: 24 },
  messageableAvatar: { width: 48, height: 48, borderRadius: 24, flexShrink: 0 },
  messageableAvatarPlaceholder: {
    width: 48,
    height: 48,
    flexShrink: 0,
    borderRadius: 24,
    backgroundColor: 'rgba(130,219,126,0.08)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarPlaceholder: {
    width: '100%',
    height: '100%',
    borderRadius: 24,
    backgroundColor: 'rgba(130,219,126,0.08)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarInitial: { fontFamily: 'Outfit-Bold', fontSize: 18, color: theme.colors.ACTION },
  onlineDot: {
    position: 'absolute',
    bottom: 1,
    right: 1,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: theme.colors.G,
    borderWidth: 2,
    borderColor: theme.colors.DARK,
  },
  awayDot: { backgroundColor: '#F4C542' },
  convoInfo: { flex: 1 },
  convoTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 3,
  },
  convoNameRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginRight: 8,
  },
  name: {
    fontFamily: 'Outfit-SemiBold',
    fontSize: 15,
    color: theme.colors.TEXT_PRIMARY,
    flexShrink: 1,
  },
  time: { fontFamily: 'Inter-Regular', fontSize: 13, color: theme.colors.LABEL, flexShrink: 0 },
  convoBottomRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  lastMsg: {
    fontFamily: 'Inter-Regular',
    fontSize: 13,
    color: theme.colors.LABEL,
    flex: 1,
    marginRight: 8,
  },
  unreadBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: theme.colors.ACTION_FILL,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 5,
  },
  unreadBadgeText: { fontFamily: 'Outfit-Bold', fontSize: 11, color: '#FFFFFF' },
  listingContextPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  listingContextText: { fontFamily: 'Inter-Regular', fontSize: 13, color: theme.colors.LABEL },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
    paddingTop: 80,
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 20,
    backgroundColor: theme.colors.SURFACE,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontFamily: 'Outfit-Bold',
    fontSize: 18,
    color: theme.colors.TEXT_PRIMARY,
    marginBottom: 6,
  },
  emptySubtitle: {
    fontFamily: 'Inter-Regular',
    fontSize: 14,
    color: theme.colors.LABEL,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  startBtn: {
    backgroundColor: theme.colors.G,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 22,
  },
  startBtnText: { fontFamily: 'Outfit-Bold', fontSize: 14, color: '#000' },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.55)' },
  newMessageSheet: {
    maxHeight: '75%',
    padding: 18,
    paddingBottom: 28,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
  },
  newMessageHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  newMessageTitle: { fontFamily: 'Outfit-Bold', fontSize: 19, color: theme.colors.TEXT_PRIMARY },
  messageableList: { flexShrink: 1, minHeight: 0 },
  messageableUser: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.GLASS_BORDER,
  },
  deleteAction: {
    backgroundColor: '#ef4444',
    justifyContent: 'center',
    alignItems: 'center',
    width: 80,
    height: '100%',
  },
}));
