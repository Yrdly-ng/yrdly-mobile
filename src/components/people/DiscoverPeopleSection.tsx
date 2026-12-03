import React, { useEffect, useMemo, useState } from 'react';
import {
  View, Text, TouchableOpacity, FlatList, ScrollView, ActivityIndicator, TextInput,
} from 'react-native';
import { Image } from 'expo-image';
import { Feather, Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import {
  useCommunityConnections, CommunityFilterTab,
} from '../../hooks/people/use-community-connections';
import { DiscoverUserCard } from './DiscoverUserCard';
import { useNotificationRouteAcknowledgement } from '../../hooks/notifications/use-notification-route-ack';

type PeopleMode = 'discover' | 'connections';
type ConnectionTab = 'friends' | 'requests' | 'sent';

export interface DiscoverPeopleSectionProps {
  search?: string;
  initialMode?: PeopleMode;
}

export function DiscoverPeopleSection({ search = '', initialMode = 'discover' }: DiscoverPeopleSectionProps) {
  const { theme } = useUnistyles();
  const stylesheet = _stylesheet;
  const router = useRouter();

  const [mode, setMode] = useState<PeopleMode>(initialMode);
  const [activeFilterTab, setActiveFilterTab] = useState<CommunityFilterTab>('recommended');
  const [connectionTab, setConnectionTab] = useState<ConnectionTab>('friends');
  const [discoverSearch, setDiscoverSearch] = useState(search);
  const [connectionSearch, setConnectionSearch] = useState('');

  useEffect(() => setMode(initialMode), [initialMode]);
  useEffect(() => setDiscoverSearch(search), [search]);

  const {
    friends, requests, sentRequests, discoverUsers, hasNearbyLocation, enableNearby,
    locationBusy, locationError, radiusMeters, setRadiusMeters, loading,
    isFetchingMore, loadMoreDiscover, fetchDiscover, discoverError,
    handleRequestAction, handleCancelSentRequest, handleFriendOptions, handleInvite,
  } = useCommunityConnections(activeFilterTab, discoverSearch, mode === 'discover' && activeFilterTab === 'nearby');

  useNotificationRouteAcknowledgement(!loading);

  const normalizedConnectionSearch = connectionSearch.trim().toLowerCase();
  const filteredFriends = useMemo(() => friends.filter((friend) =>
    !normalizedConnectionSearch || [friend.user?.name, friend.user?.username].some((value) => String(value || '').toLowerCase().includes(normalizedConnectionSearch))
  ), [friends, normalizedConnectionSearch]);
  const filteredRequests = useMemo(() => requests.filter((request) =>
    !normalizedConnectionSearch || [request.from_user?.name, request.from_user?.username].some((value) => String(value || '').toLowerCase().includes(normalizedConnectionSearch))
  ), [requests, normalizedConnectionSearch]);
  const filteredSentRequests = useMemo(() => sentRequests.filter((request) =>
    !normalizedConnectionSearch || [request.to_user?.name, request.to_user?.username].some((value) => String(value || '').toLowerCase().includes(normalizedConnectionSearch))
  ), [sentRequests, normalizedConnectionSearch]);

  const filterChips: { key: CommunityFilterTab; label: string }[] = [
    { key: 'recommended', label: 'Recommended' },
    { key: 'nearby', label: 'Nearby' },
    { key: 'my_area', label: 'My Area' },
    { key: 'mutuals', label: 'Mutual Connections' },
    { key: 'all', label: 'All People' },
  ];

  const context = activeFilterTab === 'nearby' ? 'nearby'
    : activeFilterTab === 'my_area' ? 'area'
      : activeFilterTab === 'mutuals' ? 'mutual'
        : 'recommended';

  const renderSearch = (value: string, onChangeText: (value: string) => void, placeholder: string) => (
    <View style={stylesheet.searchBox}>
      <Ionicons name="search-outline" size={17} color={theme.colors.MUTED} />
      <TextInput
        style={stylesheet.searchInput}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.colors.MUTED}
        autoCapitalize="none"
        returnKeyType="search"
      />
      {value.length > 0 && (
        <TouchableOpacity onPress={() => onChangeText('')} accessibilityLabel="Clear search">
          <Ionicons name="close-circle" size={17} color={theme.colors.MUTED} />
        </TouchableOpacity>
      )}
    </View>
  );

  return (
    <View style={stylesheet.container}>
      <View style={stylesheet.toggleContainer}>
        <TouchableOpacity
          style={[stylesheet.toggleButton, mode === 'discover' && stylesheet.toggleButtonActive]}
          onPress={() => setMode('discover')}
          activeOpacity={0.8}
        >
          <Text style={[stylesheet.toggleText, mode === 'discover' && stylesheet.toggleTextActive]}>Discover</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[stylesheet.toggleButton, mode === 'connections' && stylesheet.toggleButtonActive]}
          onPress={() => setMode('connections')}
          activeOpacity={0.8}
        >
          <View style={stylesheet.tabLabelRow}>
            <Text style={[stylesheet.toggleText, mode === 'connections' && stylesheet.toggleTextActive]}>My Connections</Text>
            {(requests.length + sentRequests.length) > 0 && <View style={stylesheet.badgeDot} />}
          </View>
        </TouchableOpacity>
      </View>

      {mode === 'discover' && (
        <View style={stylesheet.modeContent}>
          <View style={{ paddingHorizontal: 16 }}>
            {renderSearch(discoverSearch, setDiscoverSearch, 'Search people by name or username')}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={stylesheet.chipsContainer}>
            {filterChips.map((chip) => {
              const active = activeFilterTab === chip.key;
              return (
                <TouchableOpacity key={chip.key} style={[stylesheet.chip, active && stylesheet.chipActive]} onPress={() => setActiveFilterTab(chip.key)} activeOpacity={0.7}>
                  <Text style={[stylesheet.chipText, active && stylesheet.chipTextActive]}>{chip.label}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {activeFilterTab === 'nearby' && (
            <View style={stylesheet.radiusRow}>
              <Text style={stylesheet.radiusLabel}>Within</Text>
              {[5000, 10000, 25000].map((radius) => (
                <TouchableOpacity key={radius} onPress={() => setRadiusMeters(radius)} accessibilityRole="button" accessibilityState={{ selected: radiusMeters === radius }} style={[stylesheet.radiusChip, radiusMeters === radius && stylesheet.radiusChipActive]}>
                  <Text style={[stylesheet.radiusText, radiusMeters === radius && stylesheet.radiusTextActive]}>{radius / 1000} km</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {loading ? (
            <View style={stylesheet.loadingContainer}><ActivityIndicator color={theme.colors.G} size="large" /></View>
          ) : discoverUsers.length === 0 ? (
            <View style={stylesheet.emptyContainer}>
              <Ionicons name={activeFilterTab === 'nearby' ? 'location-outline' : 'people-outline'} size={40} color={theme.colors.MUTED} />
              <Text style={stylesheet.emptyTitle}>No people found</Text>
              <Text style={stylesheet.emptySub}>
                {discoverError
                  ? discoverError
                  : activeFilterTab === 'nearby' && !hasNearbyLocation
                    ? 'Nearby is optional. Enable it to discover people who have also opted in.'
                    : activeFilterTab === 'my_area' && !discoverSearch.trim()
                      ? 'Add your home LGA and state to your profile to discover people in your area.'
                      : discoverSearch.trim().length === 1
                        ? 'Enter at least 2 characters to search.'
                        : discoverSearch.trim().length >= 2
                          ? `No matches for "${discoverSearch.trim()}".`
                          : activeFilterTab === 'nearby'
                            ? locationError || 'No opted-in people within this radius yet.'
                            : 'Try another filter or search for a name.'}
              </Text>
              {discoverError ? (
                <TouchableOpacity onPress={() => void fetchDiscover(0, true)} style={stylesheet.enableNearbyButton}>
                  <Text style={stylesheet.enableNearbyButtonText}>Try again</Text>
                </TouchableOpacity>
              ) : activeFilterTab === 'nearby' && (!hasNearbyLocation || !!locationError) ? (
                <TouchableOpacity onPress={() => void enableNearby()} disabled={locationBusy} style={stylesheet.enableNearbyButton}>
                  <Text style={stylesheet.enableNearbyButtonText}>{locationBusy ? 'Getting location…' : locationError ? 'Retry Nearby' : 'Enable Nearby'}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : (
            <FlatList
              data={discoverUsers}
              keyExtractor={(item) => item.id}
              showsVerticalScrollIndicator={false}
              onEndReached={loadMoreDiscover}
              onEndReachedThreshold={0.4}
              contentContainerStyle={stylesheet.listPadding}
              ListFooterComponent={
                discoverError ? (
                  <View style={stylesheet.emptyContainer}>
                    <Text style={stylesheet.emptySub}>{discoverError}</Text>
                    <TouchableOpacity onPress={() => void fetchDiscover(0, true)} style={stylesheet.enableNearbyButton}>
                      <Text style={stylesheet.enableNearbyButtonText}>Refresh people</Text>
                    </TouchableOpacity>
                  </View>
                ) : isFetchingMore ? <ActivityIndicator color={theme.colors.G} style={{ marginVertical: 16 }} /> : null
              }
              renderItem={({ item }) => (
                <DiscoverUserCard user={item} context={context} onPress={() => router.push(`/profile/${item.id}` as any)} />
              )}
            />
          )}
        </View>
      )}

      {mode === 'connections' && (
        <ScrollView style={stylesheet.modeContent} contentContainerStyle={{ paddingBottom: 110 }} showsVerticalScrollIndicator={false}>
          <View style={{ paddingHorizontal: 16 }}>
            {renderSearch(connectionSearch, setConnectionSearch, 'Search your connections')}
          </View>
          <View style={stylesheet.connectionTabs}>
            {([
              { key: 'friends', label: `Friends ${friends.length}` },
              { key: 'requests', label: `Requests ${requests.length}` },
              { key: 'sent', label: `Sent ${sentRequests.length}` },
            ] as { key: ConnectionTab; label: string }[]).map((tab) => {
              const active = connectionTab === tab.key;
              return (
                <TouchableOpacity key={tab.key} onPress={() => setConnectionTab(tab.key)} style={[stylesheet.connectionTab, active && stylesheet.connectionTabActive]}>
                  <Text style={[stylesheet.connectionTabText, active && stylesheet.connectionTabTextActive]}>{tab.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {connectionTab === 'friends' && (
            <View style={stylesheet.sectionBlock}>
              {filteredFriends.length === 0 ? (
                <View style={stylesheet.emptyCircleBlock}>
                  <Text style={stylesheet.emptyCircleText}>{connectionSearch ? 'No matching connections found.' : 'No connections yet. Discover people to build your circle.'}</Text>
                  {!connectionSearch && <TouchableOpacity onPress={() => setMode('discover')} style={stylesheet.enableNearbyButton}><Text style={stylesheet.enableNearbyButtonText}>Discover people</Text></TouchableOpacity>}
                </View>
              ) : filteredFriends.map((friend) => (
                <TouchableOpacity key={friend.reqId} style={stylesheet.friendRow} onPress={() => handleFriendOptions(friend)} activeOpacity={0.7}>
                  <Image source={friend.user?.avatar_url ? { uri: friend.user.avatar_url } : undefined} style={stylesheet.friendAvatar} contentFit="cover" />
                  <View style={stylesheet.friendInfo}>
                    <Text style={stylesheet.friendName}>{friend.user?.name || 'YRDLY member'}</Text>
                    <Text style={stylesheet.friendHandle}>@{friend.user?.username || 'user'}</Text>
                  </View>
                  <Ionicons name="ellipsis-horizontal" size={18} color={theme.colors.MUTED} />
                </TouchableOpacity>
              ))}
            </View>
          )}

          {connectionTab === 'requests' && (
            <View style={stylesheet.sectionBlock}>
              {filteredRequests.length === 0 ? (
                <View style={stylesheet.emptyCircleBlock}><Text style={stylesheet.emptyCircleText}>No incoming connection requests.</Text></View>
              ) : filteredRequests.map((request) => (
                <View key={request.id} style={stylesheet.requestRow}>
                  <TouchableOpacity onPress={() => router.push(`/profile/${request.from_user?.id}` as any)}>
                    <Image source={request.from_user?.avatar_url ? { uri: request.from_user.avatar_url } : undefined} style={stylesheet.friendAvatar} contentFit="cover" />
                  </TouchableOpacity>
                  <View style={stylesheet.friendInfo}>
                    <Text style={stylesheet.friendName}>{request.from_user?.name || 'YRDLY member'}</Text>
                    <Text style={stylesheet.friendHandle}>@{request.from_user?.username || 'user'}</Text>
                  </View>
                  <TouchableOpacity style={stylesheet.acceptBtn} onPress={() => handleRequestAction(request.id, 'accepted')}><Text style={stylesheet.acceptBtnText}>Accept</Text></TouchableOpacity>
                  <TouchableOpacity style={stylesheet.declineBtn} onPress={() => handleRequestAction(request.id, 'declined')}><Text style={stylesheet.declineBtnText}>Decline</Text></TouchableOpacity>
                </View>
              ))}
            </View>
          )}

          {connectionTab === 'sent' && (
            <View style={stylesheet.sectionBlock}>
              {filteredSentRequests.length === 0 ? (
                <View style={stylesheet.emptyCircleBlock}><Text style={stylesheet.emptyCircleText}>You have no pending sent requests.</Text></View>
              ) : filteredSentRequests.map((request) => (
                <View key={request.id} style={stylesheet.requestRow}>
                  <TouchableOpacity onPress={() => router.push(`/profile/${request.to_user?.id}` as any)}>
                    <Image source={request.to_user?.avatar_url ? { uri: request.to_user.avatar_url } : undefined} style={stylesheet.friendAvatar} contentFit="cover" />
                  </TouchableOpacity>
                  <View style={stylesheet.friendInfo}>
                    <Text style={stylesheet.friendName}>{request.to_user?.name || 'YRDLY member'}</Text>
                    <Text style={stylesheet.friendHandle}>@{request.to_user?.username || 'user'}</Text>
                  </View>
                  <TouchableOpacity style={stylesheet.declineBtn} onPress={() => void handleCancelSentRequest(request.id)}><Text style={stylesheet.declineBtnText}>Cancel</Text></TouchableOpacity>
                </View>
              ))}
            </View>
          )}

          <View style={stylesheet.inviteCard}>
            <View style={stylesheet.inviteIconCircle}><Feather name="user-plus" size={20} color={theme.colors.G} /></View>
            <View style={stylesheet.inviteContent}>
              <Text style={stylesheet.inviteTitle}>Invite people to YRDLY</Text>
              <Text style={stylesheet.inviteSub}>Bring your neighbours and friends into your local network.</Text>
            </View>
            <TouchableOpacity style={stylesheet.inviteBtn} onPress={handleInvite}><Text style={stylesheet.inviteBtnText}>Invite</Text></TouchableOpacity>
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const _stylesheet = StyleSheet.create((theme) => ({
  container: { flex: 1 },
  toggleContainer: {
    flexDirection: 'row', marginHorizontal: 16, marginVertical: 12,
    backgroundColor: theme.colors.SURFACE_ALT, borderRadius: 24, padding: 3,
    borderWidth: 1, borderColor: theme.colors.GLASS_BORDER,
  },
  toggleButton: { flex: 1, paddingVertical: 9, alignItems: 'center', justifyContent: 'center', borderRadius: 20 },
  toggleButtonActive: { backgroundColor: theme.colors.G },
  toggleText: { fontSize: 13, fontFamily: 'Inter-Medium', color: theme.colors.MUTED },
  toggleTextActive: { color: '#000', fontFamily: 'Outfit-Bold' },
  tabLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  badgeDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: theme.colors.G },
  modeContent: { flex: 1 },
  chipsContainer: { flexDirection: 'row', paddingHorizontal: 16, paddingBottom: 12, gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 16, backgroundColor: theme.colors.SURFACE, borderWidth: 1, borderColor: theme.colors.GLASS_BORDER },
  chipActive: { backgroundColor: theme.colors.G + '20', borderColor: theme.colors.G },
  chipText: { fontSize: 12, fontFamily: 'Inter-Medium', color: theme.colors.LABEL },
  chipTextActive: { color: theme.colors.G, fontFamily: 'Outfit-Bold' },
  radiusRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, marginBottom: 12, gap: 8 },
  radiusLabel: { fontSize: 12, fontFamily: 'Inter-Medium', color: theme.colors.MUTED },
  radiusChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: theme.colors.SURFACE, borderWidth: 1, borderColor: theme.colors.GLASS_BORDER },
  radiusChipActive: { borderColor: theme.colors.G, backgroundColor: theme.colors.G + '20' },
  radiusText: { fontSize: 12, fontFamily: 'Inter-Medium', color: theme.colors.LABEL },
  radiusTextActive: { color: theme.colors.G, fontFamily: 'Outfit-Bold' },
  searchBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.SURFACE, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 12, borderWidth: 1, borderColor: theme.colors.GLASS_BORDER, gap: 8 },
  searchInput: { flex: 1, fontSize: 13, fontFamily: 'Inter-Regular', color: theme.colors.TEXT_PRIMARY, minHeight: 24 },
  connectionTabs: { flexDirection: 'row', paddingHorizontal: 16, gap: 8, marginBottom: 12 },
  connectionTab: { flex: 1, paddingVertical: 9, alignItems: 'center', borderRadius: 12, borderWidth: 1, borderColor: theme.colors.GLASS_BORDER, backgroundColor: theme.colors.SURFACE },
  connectionTabActive: { borderColor: theme.colors.G, backgroundColor: theme.colors.G + '18' },
  connectionTabText: { color: theme.colors.MUTED, fontSize: 11, fontFamily: 'Inter-Medium' },
  connectionTabTextActive: { color: theme.colors.G, fontFamily: 'Outfit-Bold' },
  enableNearbyButton: { marginTop: 16, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 24, backgroundColor: theme.colors.G },
  enableNearbyButtonText: { color: '#000', fontSize: 14, fontFamily: 'Outfit-Bold' },
  loadingContainer: { paddingVertical: 40, alignItems: 'center' },
  emptyContainer: { alignItems: 'center', justifyContent: 'center', paddingVertical: 40, paddingHorizontal: 20 },
  emptyTitle: { fontSize: 16, fontFamily: 'Outfit-Bold', color: theme.colors.TEXT_PRIMARY, marginTop: 12 },
  emptySub: { fontSize: 13, fontFamily: 'Inter-Regular', color: theme.colors.MUTED, marginTop: 4, textAlign: 'center' },
  listPadding: { paddingBottom: 110 },
  sectionBlock: { paddingHorizontal: 16, marginBottom: 20 },
  requestRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: theme.colors.GLASS_BORDER },
  friendRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, backgroundColor: theme.colors.SURFACE_ALT, marginBottom: 8, borderWidth: 1, borderColor: theme.colors.GLASS_BORDER },
  friendAvatar: { width: 44, height: 44, borderRadius: 22, marginRight: 12 },
  friendInfo: { flex: 1 },
  friendName: { fontSize: 14, fontFamily: 'Outfit-Bold', color: theme.colors.TEXT_PRIMARY },
  friendHandle: { fontSize: 12, fontFamily: 'Inter-Regular', color: theme.colors.MUTED },
  emptyCircleBlock: { paddingVertical: 20, alignItems: 'center' },
  emptyCircleText: { fontSize: 13, fontFamily: 'Inter-Regular', color: theme.colors.MUTED, textAlign: 'center' },
  acceptBtn: { backgroundColor: theme.colors.G, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, alignItems: 'center' },
  acceptBtnText: { fontSize: 11, fontFamily: 'Outfit-Bold', color: '#000' },
  declineBtn: { backgroundColor: theme.colors.SURFACE, borderWidth: 1, borderColor: theme.colors.GLASS_BORDER, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, alignItems: 'center' },
  declineBtnText: { fontSize: 11, fontFamily: 'Inter-Medium', color: theme.colors.MUTED },
  inviteCard: { marginHorizontal: 16, marginBottom: 40, padding: 16, borderRadius: 16, backgroundColor: theme.colors.SURFACE_ALT, borderWidth: 1, borderColor: theme.colors.GLASS_BORDER, flexDirection: 'row', alignItems: 'center', gap: 12 },
  inviteIconCircle: { width: 40, height: 40, borderRadius: 20, backgroundColor: theme.colors.G + '15', alignItems: 'center', justifyContent: 'center' },
  inviteContent: { flex: 1 },
  inviteTitle: { fontSize: 13, fontFamily: 'Outfit-Bold', color: theme.colors.TEXT_PRIMARY, marginBottom: 2 },
  inviteSub: { fontSize: 11, fontFamily: 'Inter-Regular', color: theme.colors.MUTED, lineHeight: 15 },
  inviteBtn: { backgroundColor: theme.colors.G, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 14 },
  inviteBtnText: { fontSize: 12, fontFamily: 'Outfit-Bold', color: '#000' },
}));
