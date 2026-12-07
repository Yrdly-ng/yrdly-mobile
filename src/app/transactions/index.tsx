import { StyleSheet as UnistylesStyleSheet, useUnistyles } from 'react-native-unistyles';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../../hooks/use-supabase-auth';
import { useNotificationRouteAcknowledgement } from '../../hooks/notifications/use-notification-route-ack';
import { api } from '../../lib/network/api';

type Tab = 'purchases' | 'sales';
type Filter = 'all' | 'active' | 'completed' | 'disputed' | 'cancelled';
type TransactionStatus = string;

interface Transaction {
  id: string;
  amount: number;
  status: TransactionStatus;
  created_at: string;
  buyer_id: string;
  seller_id: string;
  item_title?: string | null;
  item?: { id?: string; title?: string; images?: string[] | null; image_urls?: string[] | null } | null;
  buyer?: { id?: string; name?: string; avatar_url?: string | null } | null;
  seller?: { id?: string; name?: string; avatar_url?: string | null } | null;
}

const STATUS_META: Record<string, { label: string; color: string; icon: string }> = {
  pending: { label: 'Awaiting Payment', color: '#FFB648', icon: '🔒' },
  creating_escrow: { label: 'Preparing Payment', color: '#FFB648', icon: '⏳' },
  processing: { label: 'Processing Payment', color: '#FFB648', icon: '⏳' },
  reconciling: { label: 'Confirming Payment', color: '#FFB648', icon: '⏳' },
  reconciliation_required: { label: 'Payment Under Review', color: '#f59e0b', icon: '⚠️' },
  paid: { label: 'In Escrow', color: '#FFB648', icon: '🔒' },
  funds_held: { label: 'In Escrow', color: '#FFB648', icon: '🔒' },
  shipped: { label: 'Shipped', color: '#64B5F6', icon: '📦' },
  delivered: { label: 'Delivered', color: '#2E7D32', icon: '✅' },
  completed: { label: 'Completed', color: '#2E7D32', icon: '✅' },
  disputed: { label: 'Disputed', color: '#f59e0b', icon: '⚠️' },
  cancelled: { label: 'Cancelled', color: '#ef4444', icon: '✖️' },
  failed: { label: 'Failed', color: '#ef4444', icon: '✖️' },
  refunded: { label: 'Refunded', color: '#64B5F6', icon: '↩️' },
};

const FALLBACK_STATUS_META = { label: 'Status Unavailable', color: '#757575', icon: '❔' };

const getStatusMeta = (status: string) =>
  Object.prototype.hasOwnProperty.call(STATUS_META, status) ? STATUS_META[status] : FALLBACK_STATUS_META;

const ACTIVE_STATUSES = [
  'pending', 'creating_escrow', 'processing', 'reconciling',
  'reconciliation_required', 'paid', 'funds_held', 'shipped',
];

export default function TransactionsScreen() {
  const { theme } = useUnistyles();
  const s = sStylesheet;
  const router = useRouter();
  const { user } = useAuth();

  const [tab, setTab] = useState<Tab>('purchases');
  const [filter, setFilter] = useState<Filter>('all');
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  useNotificationRouteAcknowledgement(!loading);

  const fetchTransactions = useCallback(async (isRefresh = false) => {
    if (!user) {
      setTransactions([]);
      setLoading(false);
      setRefreshing(false);
      return;
    }

    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setLoadError(null);

    try {
      // The web API deliberately fetches escrow rows first, then resolves the
      // polymorphic item_id against posts/catalog_items and enriches both users.
      // Do not use PostgREST embeds for item_id: it has no single FK target.
      const data = await api.get<Transaction[]>('/api/transactions?limit=100');
      if (!Array.isArray(data)) throw new Error('Unexpected transaction history response.');

      const unique = new Map<string, Transaction>();
      for (const tx of data) {
        if (tx?.id && (tx.buyer_id === user.id || tx.seller_id === user.id)) {
          unique.set(tx.id, tx);
        }
      }
      setTransactions(Array.from(unique.values()));
    } catch (error: any) {
      console.error('[Transactions] Failed to load history:', error);
      setLoadError(error?.message || 'We could not load your transaction history. Please try again.');
      setTransactions([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user]);

  useEffect(() => {
    fetchTransactions();
  }, [fetchTransactions]);

  const roleTransactions = useMemo(
    () => transactions.filter((tx) => tab === 'purchases' ? tx.buyer_id === user?.id : tx.seller_id === user?.id),
    [transactions, tab, user?.id]
  );

  const filteredData = useMemo(() => roleTransactions.filter((tx) => {
    if (filter === 'all') return true;
    if (filter === 'active') return ACTIVE_STATUSES.includes(tx.status);
    if (filter === 'completed') return tx.status === 'completed' || tx.status === 'delivered';
    if (filter === 'disputed') return tx.status === 'disputed';
    if (filter === 'cancelled') return ['cancelled', 'failed', 'refunded'].includes(tx.status);
    return true;
  }), [roleTransactions, filter]);

  const renderItem = ({ item: tx }: { item: Transaction }) => {
    const meta = getStatusMeta(tx.status);
    const counterparty = tab === 'purchases' ? tx.seller : tx.buyer;
    const images = tx.item?.images ?? tx.item?.image_urls ?? [];
    const thumb = Array.isArray(images) ? images[0] : undefined;
    const dateStr = tx.created_at
      ? new Date(tx.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
      : '';

    return (
      <TouchableOpacity
        style={s.rowCard}
        onPress={() => router.push(`/transactions/${tx.id}` as any)}
        activeOpacity={0.85}
      >
        <View style={s.rowThumbBox}>
          {thumb ? <Image source={{ uri: thumb }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
        </View>
        <View style={s.rowMid}>
          <Text style={s.rowTitle} numberOfLines={1}>{tx.item?.title || tx.item_title || 'Item'}</Text>
          <Text style={s.rowParty} numberOfLines={1}>{counterparty?.name || 'User'}</Text>
          <Text style={s.rowDate}>{dateStr}</Text>
        </View>
        <View style={s.rowRight}>
          <Text style={s.rowAmount}>₦{Number(tx.amount || 0).toLocaleString()}</Text>
          <View style={[s.statusBadge, { backgroundColor: `${meta.color}18`, borderColor: `${meta.color}30` }]}>
            <Text style={{ fontSize: 9, marginRight: 4 }}>{meta.icon}</Text>
            <Text style={[s.statusBadgeText, { color: meta.color }]}>{meta.label.toUpperCase()}</Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const FILTERS: { key: Filter; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'active', label: 'Active' },
    { key: 'completed', label: 'Completed' },
    { key: 'disputed', label: 'Disputed' },
    { key: 'cancelled', label: 'Cancelled' },
  ];

  return (
    <SafeAreaView style={s.root} edges={['top', 'bottom']}>
      <View style={s.header}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <TouchableOpacity onPress={() => router.back()} style={s.backBtn}>
            <Ionicons name="chevron-back" size={20} color={theme.colors.TEXT_PRIMARY} />
          </TouchableOpacity>
          <Text style={s.headerTitle}>Transactions</Text>
        </View>
      </View>

      <View style={s.roleTabsWrap}>
        <View style={s.roleTabsInner}>
          {(['purchases', 'sales'] as Tab[]).map((t) => {
            const active = tab === t;
            return (
              <TouchableOpacity key={t} style={[s.roleTab, active && s.roleTabActive]} onPress={() => setTab(t)}>
                <Text style={[s.roleTabTxt, { color: active ? theme.colors.DARK : theme.colors.MUTED }]}>{t}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <View style={s.filtersWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filtersPad}>
          {FILTERS.map((f) => {
            const active = filter === f.key;
            return (
              <TouchableOpacity
                key={f.key}
                onPress={() => setFilter(f.key)}
                style={[s.filterPill, {
                  backgroundColor: active ? theme.colors.G : theme.colors.SURFACE,
                  borderColor: active ? theme.colors.G : theme.colors.GLASS_BORDER,
                }]}
              >
                <Text style={[s.filterPillTxt, {
                  color: active ? '#000' : theme.colors.MUTED,
                  fontWeight: active ? '700' : '500',
                }]}>{f.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {loading ? (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <ActivityIndicator size="large" color={theme.colors.ACTION} />
        </View>
      ) : (
        <FlatList
          data={filteredData}
          keyExtractor={(tx) => tx.id}
          renderItem={renderItem}
          contentContainerStyle={s.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => fetchTransactions(true)} tintColor={theme.colors.G} />}
          ListEmptyComponent={
            <View style={s.empty}>
              {loadError ? (
                <>
                  <Text style={s.emptyTitle}>Couldn't load transactions</Text>
                  <Text style={s.emptyBody}>{loadError}</Text>
                  <TouchableOpacity style={s.retryButton} onPress={() => fetchTransactions()}>
                    <Text style={s.retryText}>Try again</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  <Text style={s.emptyTitle}>No transactions</Text>
                  <Text style={s.emptyBody}>Nothing here yet.</Text>
                </>
              )}
            </View>
          }
          ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        />
      )}
    </SafeAreaView>
  );
}

const sStylesheet = UnistylesStyleSheet.create((theme) => ({
  root: { flex: 1, backgroundColor: theme.colors.DARK },
  header: { paddingHorizontal: 20, paddingBottom: 12 },
  backBtn: {
    width: 34, height: 34, borderRadius: 11, backgroundColor: theme.colors.SURFACE,
    borderWidth: 1, borderColor: theme.colors.GLASS_BORDER, alignItems: 'center', justifyContent: 'center',
  },
  headerTitle: { fontFamily: 'Outfit-Bold', fontSize: 18, color: theme.colors.TEXT_PRIMARY },
  roleTabsWrap: { paddingHorizontal: 20, marginBottom: 12 },
  roleTabsInner: { flexDirection: 'row', backgroundColor: theme.colors.SURFACE, borderRadius: 14, padding: 4, gap: 4 },
  roleTab: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 11, backgroundColor: 'transparent' },
  roleTabActive: { backgroundColor: theme.colors.TEXT_PRIMARY },
  roleTabTxt: { fontFamily: 'Outfit-Bold', fontSize: 13, textTransform: 'capitalize' },
  filtersWrap: { marginBottom: 16 },
  filtersPad: { paddingHorizontal: 20, gap: 8 },
  filterPill: { height: 32, paddingHorizontal: 14, borderRadius: 16, borderWidth: 1, justifyContent: 'center', alignItems: 'center' },
  filterPillTxt: { fontFamily: 'Inter', fontSize: 13 },
  listContent: { paddingHorizontal: 20, paddingBottom: 40 },
  rowCard: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.SURFACE_ALT,
    borderWidth: 1, borderColor: theme.colors.GLASS_BORDER, borderRadius: 20, padding: 16, gap: 16,
  },
  rowThumbBox: { width: 52, height: 52, borderRadius: 14, backgroundColor: theme.colors.SURFACE_ALT, overflow: 'hidden' },
  rowMid: { flex: 1 },
  rowTitle: { fontFamily: 'Outfit-Bold', fontSize: 14, color: theme.colors.TEXT_PRIMARY, marginBottom: 2 },
  rowParty: { fontFamily: 'Inter', fontSize: 12, color: theme.colors.LABEL, marginBottom: 1 },
  rowDate: { fontFamily: 'Inter', fontSize: 11, color: theme.colors.LABEL },
  rowRight: { alignItems: 'flex-end', gap: 6 },
  rowAmount: { fontFamily: 'Outfit-Bold', fontSize: 15, color: theme.colors.TEXT_PRIMARY },
  statusBadge: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, borderWidth: 1 },
  statusBadgeText: { fontFamily: 'Inter-Bold', fontSize: 10 },
  empty: { alignItems: 'center', paddingTop: 56, paddingHorizontal: 24, gap: 8 },
  emptyTitle: { fontFamily: 'Outfit-Bold', fontSize: 16, color: theme.colors.TEXT_PRIMARY, textAlign: 'center' },
  emptyBody: { fontFamily: 'Inter', fontSize: 13, color: theme.colors.LABEL, textAlign: 'center' },
  retryButton: { marginTop: 8, backgroundColor: theme.colors.G, borderRadius: 18, paddingHorizontal: 20, paddingVertical: 10 },
  retryText: { fontFamily: 'Outfit-Bold', fontSize: 13, color: '#000' },
}));
