import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Alert,
  Linking,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons, Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { supabase } from '../../lib/supabase/supabase';
import { Avatar } from '../../components/Avatar';

type DeletionRequest = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  avatar_url: string | null;
  created_at: string;
  delete_requested_at: string | null;
  deletion_status: 'pending' | 'blocked' | 'processing' | 'failed';
  retention_reason: string | null;
};

function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function RequestCard({ item, onFinalize, processing }: { item: DeletionRequest; onFinalize: (id: string) => void; processing: boolean }) {
  const { theme } = useUnistyles();
  const stylesheet = _stylesheet;

  const initials = item.name ? item.name.charAt(0).toUpperCase() : '?';

  const handleEraseAccount = () => {
    Alert.alert(
      'Permanently erase account?',
      'This removes authentication access, account-owned media and personal profile/content data. Financial, safety and legally required records may remain pseudonymised. Any active business or payment obligations will block erasure.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Permanently erase', style: 'destructive', onPress: () => onFinalize(item.id) },
      ]
    );
  };

  const handleContactUser = () => {
    if (item.email) {
      Linking.openURL(
        `mailto:${item.email}?subject=Account Deletion Request - YRDLY&body=Hi ${item.name},%0A%0AWe have received your account deletion request.`
      );
    } else if (item.phone) {
      Linking.openURL(`tel:${item.phone}`);
    } else {
      Alert.alert('No contact info', 'This user has no email or phone on file.');
    }
  };

  return (
    <View style={stylesheet.card}>
      {/* Header */}
      <View style={stylesheet.cardHeader}>
        <View style={stylesheet.avatarWrap}>
          <Avatar
            url={item.avatar_url}
            name={item.name}
            size={48}
            style={stylesheet.avatar as any}
            fallbackStyle={stylesheet.avatarFallback as any}
            fallbackTextStyle={stylesheet.avatarInitials}
          />
          {/* Red dot indicator */}
          <View style={stylesheet.urgentDot} />
        </View>
        <View style={stylesheet.cardMeta}>
          <Text style={stylesheet.userName}>{item.name || 'Unknown User'}</Text>
          <Text style={stylesheet.userEmail} numberOfLines={1}>
            {item.email || item.phone || 'No contact'}
          </Text>
        </View>
        <View style={stylesheet.timeBadge}>
          <Text style={stylesheet.timeText}>
            {item.delete_requested_at
              ? timeAgo(item.delete_requested_at)
              : timeAgo(item.created_at)}
          </Text>
        </View>
      </View>

      {/* Info row */}
      <View style={stylesheet.infoRow}>
        <View style={stylesheet.infoChip}>
          <Ionicons name="warning-outline" size={12} color="#F59E0B" />
          <Text style={stylesheet.infoChipTxt}>{item.deletion_status === 'blocked' ? 'Retention hold' : item.deletion_status === 'failed' ? 'Retry required' : item.deletion_status === 'processing' ? 'Processing' : 'Deletion requested'}</Text>
        </View>
        {item.phone ? (
          <View style={stylesheet.infoChip}>
            <Ionicons name="call-outline" size={12} color={theme.colors.MUTED} />
            <Text style={[stylesheet.infoChipTxt, { color: theme.colors.MUTED }]}>
              {item.phone}
            </Text>
          </View>
        ) : null}
      </View>

      {item.retention_reason ? <Text style={{ color: '#F87171', fontFamily: 'Inter-Regular', fontSize: 12 }}>{item.retention_reason}</Text> : null}

      {/* Actions */}
      <View style={stylesheet.cardActions}>
        <TouchableOpacity style={stylesheet.actionBtn} onPress={handleContactUser}>
          <Feather name="mail" size={15} color={theme.colors.ACTION} />
          <Text style={[stylesheet.actionTxt, { color: theme.colors.ACTION }]}>Contact</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[stylesheet.actionBtn, stylesheet.eraseBtn]} onPress={handleEraseAccount} disabled={processing}>
          {processing ? <ActivityIndicator color="#EF4444" size="small" /> : <Feather name="trash-2" size={15} color="#EF4444" />}
          <Text style={[stylesheet.actionTxt, { color: '#EF4444' }]}>Erase account</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export default function DeletionRequestsScreen() {
  const { theme } = useUnistyles();
  const stylesheet = _stylesheet;

  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [requests, setRequests] = useState<DeletionRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const fetchRequests = useCallback(async () => {
    const { data, error } = await supabase.functions.invoke('process-account-deletion', {
      body: { action: 'list' },
    });

    if (error) {
      Alert.alert('Unable to load requests', 'Please refresh and try again. The request queue has not been changed.');
    } else {
      setRequests((data?.requests || []) as DeletionRequest[]);
    }
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    fetchRequests();
  }, [fetchRequests]);

  const handleRefresh = () => {
    setRefreshing(true);
    fetchRequests();
  };

  const handleFinalize = async (requestId: string) => {
    setProcessingId(requestId);
    try {
      const { error } = await supabase.functions.invoke('process-account-deletion', {
        body: { action: 'finalize', user_id: requestId },
      });
      if (error) {
        let message = error.message || 'Account erasure failed.';
        try {
          const payload = await (error as any).context?.json?.();
          if (payload?.error) message = payload.error;
        } catch {}
        throw new Error(message);
      }
      Alert.alert('Account erased', 'Authentication access was removed and non-retained personal data was erased or anonymised.');
      await fetchRequests();
    } catch (error: any) {
      Alert.alert('Deletion could not be completed', error.message || 'The request remains queued for review.');
      await fetchRequests();
    } finally {
      setProcessingId(null);
    }
  };


  return (
    <View style={[stylesheet.container, { paddingTop: insets.top }]}>
      {/* Header */}
      <View style={stylesheet.header}>
        <TouchableOpacity onPress={() => router.back()} style={stylesheet.backBtn}>
          <Ionicons name="chevron-back" size={22} color={theme.colors.TEXT_PRIMARY} />
        </TouchableOpacity>
        <View style={stylesheet.headerCenter}>
          <Text style={stylesheet.headerTitle}>Deletion Requests</Text>
          {requests.length > 0 && (
            <View style={stylesheet.countBadge}>
              <Text style={stylesheet.countTxt}>{requests.length}</Text>
            </View>
          )}
        </View>
      </View>

      {/* Content */}
      {loading ? (
        <View style={stylesheet.centered}>
          <ActivityIndicator color={theme.colors.ACTION} size="large" />
          <Text style={stylesheet.loadingTxt}>Loading requests...</Text>
        </View>
      ) : requests.length === 0 ? (
        <View style={stylesheet.centered}>
          <Ionicons
            name="checkmark-circle"
            size={64}
            color={theme.colors.ACTION}
            style={{ opacity: 0.6 }}
          />
          <Text style={stylesheet.emptyTitle}>All Clear</Text>
          <Text style={stylesheet.emptySubtitle}>No pending account deletion requests.</Text>
        </View>
      ) : (
        <FlatList
          data={requests}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => <RequestCard item={item} onFinalize={handleFinalize} processing={processingId === item.id} />}
          contentContainerStyle={stylesheet.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={theme.colors.G}
            />
          }
          ListHeaderComponent={
            <View style={stylesheet.listHeader}>
              <Ionicons name="warning" size={14} color="#F59E0B" />
              <Text style={stylesheet.listHeaderTxt}>
                {requests.length} user{requests.length !== 1 ? 's' : ''} waiting for data deletion.
                Requests stay pending until the account is deleted through the verified deletion
                process. Refresh after completion; contacting a user does not complete deletion.
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const _stylesheet = StyleSheet.create((theme) => ({
  container: { flex: 1, backgroundColor: theme.colors.DARK },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.GLASS_BORDER,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.colors.GLASS_BG,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
  },
  headerCenter: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginLeft: 12,
  },
  headerTitle: {
    fontFamily: 'Outfit-Bold',
    fontSize: 20,
    color: theme.colors.TEXT_PRIMARY,
  },
  countBadge: {
    backgroundColor: '#EF4444',
    borderRadius: 10,
    paddingHorizontal: 7,
    paddingVertical: 2,
    minWidth: 22,
    alignItems: 'center',
  },
  countTxt: { color: theme.colors.TEXT_PRIMARY, fontFamily: 'Outfit-Bold', fontSize: 12 },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
    gap: 12,
  },
  loadingTxt: { color: theme.colors.LABEL, fontFamily: 'Inter-Regular', marginTop: 8 },
  emptyTitle: {
    fontFamily: 'Outfit-Bold',
    fontSize: 22,
    color: theme.colors.TEXT_PRIMARY,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontFamily: 'Inter-Regular',
    fontSize: 14,
    color: theme.colors.MUTED,
    textAlign: 'center',
  },
  list: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 32, gap: 12 },
  listHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: 'rgba(245,158,11,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.25)',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 8,
  },
  listHeaderTxt: {
    flex: 1,
    fontFamily: 'Inter-Regular',
    fontSize: 12,
    color: '#F59E0B',
    lineHeight: 18,
  },
  card: {
    backgroundColor: theme.colors.GLASS_BG,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    borderRadius: 18,
    padding: 16,
    gap: 12,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatarWrap: { position: 'relative' },
  avatar: { width: 48, height: 48, borderRadius: 24 },
  avatarFallback: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: theme.colors.SURFACE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: { fontFamily: 'Outfit-Bold', fontSize: 18, color: theme.colors.ACTION },
  urgentDot: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#EF4444',
    borderWidth: 2,
    borderColor: theme.colors.DARK,
  },
  cardMeta: { flex: 1 },
  userName: { fontFamily: 'Outfit-Bold', fontSize: 16, color: theme.colors.TEXT_PRIMARY },
  userEmail: { fontFamily: 'Inter-Regular', fontSize: 12, color: theme.colors.LABEL, marginTop: 2 },
  timeBadge: {
    backgroundColor: theme.colors.SURFACE,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  timeText: { fontFamily: 'Inter-Regular', fontSize: 11, color: theme.colors.MUTED },
  infoRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  infoChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(245,158,11,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.2)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  infoChipTxt: { fontFamily: 'Inter-Regular', fontSize: 11, color: '#F59E0B' },
  cardActions: { flexDirection: 'row', gap: 10 },
  eraseBtn: { backgroundColor: 'rgba(239,68,68,0.08)', borderColor: 'rgba(239,68,68,0.25)' },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: 'rgba(130,219,126,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(130,219,126,0.25)',
  },
  actionTxt: { fontFamily: 'Outfit-Bold', fontSize: 13 },
}));
