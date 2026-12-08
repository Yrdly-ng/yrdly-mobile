import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { SafeAreaView } from 'react-native-safe-area-context';
import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, ScrollView, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  withDelay,
  Easing,
} from 'react-native-reanimated';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Feather, Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { supabase } from '../../../lib/supabase/supabase';
import { useAuth } from '../../../hooks/use-supabase-auth';
import { useNotificationRouteAcknowledgement } from '../../../hooks/notifications/use-notification-route-ack';
import { formatPrice } from '../../../lib/shared/utils';
import { useAppTheme } from '../../../context/ThemeContext';
import { MARKETPLACE_CONSTANTS } from '../../../lib/shared/constants';

import { api } from '../../../lib/network/api';
import { CourierDeliveryCard } from '../../../components/transactions/CourierDeliveryCard';
import { COURIER_DETAIL_COLUMNS, courierDeliveryView, type CourierDeliveryView } from '../../../lib/marketplace/delivery-view';

type EscrowStatus =
  'pending' | 'creating_escrow' | 'processing' | 'reconciling' | 'reconciliation_required' |
  'paid' | 'funds_held' | 'shipped' | 'delivered' | 'completed' | 'disputed' | 'cancelled' | 'failed' | 'refunded';

type TxItem = {
  id: string;
  title: string;
  images: string[] | null;
  price: number;
  order_items?: Array<{
    id: string;
    product_title: string;
    quantity: number;
    unit_price: number;
    line_total: number;
  }>;
};

interface TxDetail {
  id: string;
  amount: number;
  commission: number;
  seller_amount: number;
  status: EscrowStatus;
  payment_provider: string | null;
  payluk_tx_ref: string | null;
  created_at: string;
  paid_at: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  completed_at: string | null;
  buyer_id: string;
  seller_id: string;
  delivery: CourierDeliveryView | null;
  refund_amount?: number | null;
  disputes?: { id: string; status: string; created_at?: string }[];
  item: TxItem | null;
  buyer: { id: string; name: string; avatar_url: string | null } | null;
  seller: { id: string; name: string; avatar_url: string | null } | null;
}

const getStatusMeta = (
  status: EscrowStatus,
  isDarkMode: boolean,
  colors: any,
  refundAmount?: number | null
) => {
  if (status === 'cancelled' && refundAmount && refundAmount > 0) {
    return {
      label: `Cancelled — Refunded (${formatPrice(refundAmount)})`,
      color: isDarkMode ? '#81D4FA' : '#0288D1',
      bg: isDarkMode ? '#01579B22' : '#E1F5FE',
      icon: 'rotate-ccw',
    };
  }

  const meta: Record<EscrowStatus, { label: string; color: string; bg: string; icon: string }> = {
    creating_escrow: { label: 'Preparing Payment', color: colors.WARNING, bg: colors.SURFACE, icon: 'clock' },
    processing: { label: 'Processing Payment', color: colors.WARNING, bg: colors.SURFACE, icon: 'clock' },
    reconciling: { label: 'Confirming Payment', color: colors.WARNING, bg: colors.SURFACE, icon: 'clock' },
    reconciliation_required: { label: 'Payment Under Review', color: colors.WARNING, bg: colors.SURFACE, icon: 'alert-circle' },
    funds_held: { label: 'In Escrow', color: colors.G, bg: colors.SURFACE, icon: 'lock' },
    failed: { label: 'Failed', color: isDarkMode ? '#E57373' : '#B71C1C', bg: colors.SURFACE, icon: 'x-circle' },
    refunded: { label: 'Refunded', color: isDarkMode ? '#81D4FA' : '#0288D1', bg: colors.SURFACE, icon: 'rotate-ccw' },
    pending: {
      label: 'Awaiting Payment',
      color: colors.WARNING,
      bg: colors.SURFACE,
      icon: 'clock',
    },
    paid: {
      label: 'Paid — Awaiting Handover',
      color: colors.G,
      bg: isDarkMode ? colors.SURFACE : '#E3F2FD',
      icon: 'box',
    },
    shipped: {
      label: 'Item Sent / Handed Over',
      color: isDarkMode ? '#CE93D8' : '#6A1B9A',
      bg: isDarkMode ? '#311B92' : '#F3E5F5',
      icon: 'truck',
    },
    delivered: {
      label: 'Delivered',
      color: isDarkMode ? '#81C784' : '#2E7D32',
      bg: isDarkMode ? '#1B5E20' : '#E8F5E9',
      icon: 'check-circle',
    },
    completed: {
      label: 'Completed',
      color: isDarkMode ? '#81C784' : '#2E7D32',
      bg: isDarkMode ? '#1B5E20' : '#E8F5E9',
      icon: 'check-circle',
    },
    disputed: {
      label: 'Disputed',
      color: isDarkMode ? '#E57373' : '#B71C1C',
      bg: isDarkMode ? '#3E2723' : '#FFEBEE',
      icon: 'alert-circle',
    },
    cancelled: {
      label: 'Cancelled',
      color: isDarkMode ? '#E0E0E0' : '#757575',
      bg: isDarkMode ? '#424242' : '#F5F5F5',
      icon: 'x-circle',
    },
  };
  return Object.prototype.hasOwnProperty.call(meta, status)
    ? meta[status]
    : { label: 'Status Unavailable', color: isDarkMode ? '#E0E0E0' : '#757575', bg: colors.SURFACE, icon: 'help-circle' };
};

const TIMELINE_STEPS: { status: EscrowStatus; label: string; tsKey: keyof TxDetail }[] = [
  { status: 'pending', label: 'Order created', tsKey: 'created_at' },
  { status: 'paid', label: 'Payment confirmed', tsKey: 'paid_at' },
  { status: 'shipped', label: 'Item sent / handed over', tsKey: 'shipped_at' },
  { status: 'completed', label: 'Receipt confirmed', tsKey: 'completed_at' },
];

const STATUS_ORDER: EscrowStatus[] = ['pending', 'paid', 'shipped', 'delivered', 'completed'];

function parseImageUrls(val: any): string[] {
  if (!val) return [];
  if (Array.isArray(val)) {
    return val.map((v) => (typeof v === 'string' ? v.trim() : '')).filter((v) => v.length > 0);
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed
            .map((v) => (typeof v === 'string' ? v.trim() : ''))
            .filter((v) => v.length > 0);
        }
      } catch {
        // ignore
      }
    }
    if (trimmed.startsWith('http') || trimmed.startsWith('file:') || trimmed.startsWith('data:')) {
      return [trimmed];
    }
  }
  return [];
}

function fmt(iso: string | null): string {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('en-NG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function TransactionDetailScreen() {
  const { theme } = useUnistyles();
  const stylesheet = _stylesheet;

  const { isDarkMode } = useAppTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();

  const [tx, setTx] = useState<TxDetail | null>(null);
  const [loading, setLoading] = useState(true);
  useNotificationRouteAcknowledgement(!loading && !!tx);
  const [actionLoading, setActionLoading] = useState(false);

  // ── Animation values ──────────────────────────────────────────
  const bannerX = useSharedValue(-60);
  const bannerOp = useSharedValue(0);
  const card1Op = useSharedValue(0);
  const card1Y = useSharedValue(16);
  const card2Op = useSharedValue(0);
  const card2Y = useSharedValue(16);
  const card3Op = useSharedValue(0);
  const card3Y = useSharedValue(16);

  const bannerStyle = useAnimatedStyle(() => ({
    opacity: bannerOp.value,
    transform: [{ translateX: bannerX.value }],
  }));
  const card1Style = useAnimatedStyle(() => ({
    opacity: card1Op.value,
    transform: [{ translateY: card1Y.value }],
  }));
  const card2Style = useAnimatedStyle(() => ({
    opacity: card2Op.value,
    transform: [{ translateY: card2Y.value }],
  }));
  const card3Style = useAnimatedStyle(() => ({
    opacity: card3Op.value,
    transform: [{ translateY: card3Y.value }],
  }));

  function runEntranceAnimation() {
    const ease = Easing.out(Easing.cubic);
    // Banner slides in from left
    bannerOp.value = withTiming(1, { duration: 350, easing: ease });
    bannerX.value = withSpring(0, { damping: 20, stiffness: 160 });
    // Cards stagger up
    card1Op.value = withDelay(120, withTiming(1, { duration: 350, easing: ease }));
    card1Y.value = withDelay(120, withSpring(0, { damping: 20, stiffness: 140 }));
    card2Op.value = withDelay(220, withTiming(1, { duration: 350, easing: ease }));
    card2Y.value = withDelay(220, withSpring(0, { damping: 20, stiffness: 140 }));
    card3Op.value = withDelay(320, withTiming(1, { duration: 350, easing: ease }));
    card3Y.value = withDelay(320, withSpring(0, { damping: 20, stiffness: 140 }));
  }

  const fetchTx = useCallback(async () => {
    if (!id) return;
    try {
      // Read the escrow row independently. The legacy embedded joins below used
      // FK names that point to public_profile_data (not public_profiles), and
      // item_id is polymorphic rather than a declared FK. PostgREST therefore
      // rejected the entire row and the UI incorrectly reported "not found".
      const { data: escrowRow, error } = await supabase
        .from('escrow_transactions')
        .select(
          'id, item_id, item_type, amount, commission, seller_amount, status, payment_provider, payluk_tx_ref, created_at, paid_at, shipped_at, delivered_at, completed_at, buyer_id, seller_id, ' + COURIER_DETAIL_COLUMNS
        )
        .eq('id', id)
        .maybeSingle();
      if (error) throw error;
      // The select list is built from a constant, so give the row its shape here.
      const data = escrowRow as unknown as Record<string, any> | null;
      if (!data) throw new Error('Transaction not found');

      // Resolve related records separately so a missing optional item/profile
      // never makes a real escrow transaction disappear from its detail page.
      const [disputesResult, profilesResult] = await Promise.all([
        supabase
          .from('disputes')
          .select('id, refund_amount, seller_amount, status, resolved_at, created_at')
          .eq('transaction_id', data.id),
        supabase
          .from('public_profiles')
          .select('id, name, avatar_url')
          .in('id', [data.buyer_id, data.seller_id]),
      ]);
      const disputesList = disputesResult.error ? [] : (disputesResult.data ?? []);
      const profileMap = new Map<string, any>();
      for (const profile of (profilesResult.error ? [] : (profilesResult.data ?? []))) {
        profileMap.set(profile.id, profile);
      }

      // item_id is polymorphic, so resolve it directly against the correct
      // source table below instead of relying on a PostgREST relationship.
      let itemObj: TxItem | null =
        null;

      // Fetch the item independently using item_id
      if (!itemObj && data.item_id && data.item_type !== 'business_order') {
        const isCatalog = data.item_type === 'catalog';

        if (isCatalog) {
          // Try catalog_items first
          const { data: catData } = await supabase
            .from('catalog_items')
            .select('id, title, images, price')
            .eq('id', data.item_id)
            .maybeSingle();

          if (catData) {
            const imgs = parseImageUrls(catData.images);
            itemObj = {
              id: catData.id,
              title: catData.title || 'Item',
              images: imgs.length > 0 ? imgs : null,
              price: catData.price,
            };
          } else {
            // Fallback to posts
            const { data: pData } = await supabase
              .from('posts')
              .select('id, title, text, image_urls, image_url, price')
              .eq('id', data.item_id)
              .maybeSingle();

            if (pData) {
              const imgs = [
                ...parseImageUrls(pData.image_urls),
                ...parseImageUrls(pData.image_url),
              ];
              itemObj = {
                id: pData.id,
                title: pData.title || pData.text || 'Item',
                images: imgs.length > 0 ? imgs : null,
                price: pData.price,
              };
            }
          }
        } else {
          // Try posts first
          const { data: pData } = await supabase
            .from('posts')
            .select('id, title, text, image_urls, image_url, price')
            .eq('id', data.item_id)
            .maybeSingle();

          if (pData) {
            const imgs = [...parseImageUrls(pData.image_urls), ...parseImageUrls(pData.image_url)];
            itemObj = {
              id: pData.id,
              title: pData.title || pData.text || 'Item',
              images: imgs.length > 0 ? imgs : null,
              price: pData.price,
            };
          } else {
            // Fallback to catalog_items
            const { data: catData } = await supabase
              .from('catalog_items')
              .select('id, title, images, price')
              .eq('id', data.item_id)
              .maybeSingle();

            if (catData) {
              const imgs = parseImageUrls(catData.images);
              itemObj = {
                id: catData.id,
                title: catData.title || 'Item',
                images: imgs.length > 0 ? imgs : null,
                price: catData.price,
              };
            }
          }
        }
      }

      if (data.item_type === 'business_order') {
        const { data: orderLines, error: orderLinesError } = await (supabase as any)
          .from('business_order_items')
          .select('id,product_title,product_image,quantity,unit_price,line_total')
          .eq('order_id', data.item_id)
          .order('created_at', { ascending: true });
        if (orderLinesError) throw orderLinesError;
        const { data: order } = await (supabase as any)
          .from('business_orders')
          .select('business_id')
          .eq('id', data.item_id)
          .maybeSingle();
        const { data: business } = order
          ? await supabase.from('businesses').select('name').eq('id', order.business_id).maybeSingle()
          : { data: null };
        const lines = orderLines || [];
        itemObj = {
          id: data.item_id,
          title: business?.name ? `Order from ${business.name}` : 'Business order',
          images: lines.map((line: any) => line.product_image).filter(Boolean),
          price: data.amount,
          order_items: lines,
        };
      }

      // disputesList was loaded independently above; failures here are non-fatal.
      const resolvedDispute = disputesList
        .filter((d: any) => d.status === 'resolved' || (d.refund_amount && d.refund_amount > 0))
        .sort(
          (a: any, b: any) =>
            new Date(b.resolved_at || b.created_at || 0).getTime() -
            new Date(a.resolved_at || a.created_at || 0).getTime()
        )[0];
      const refundAmount = resolvedDispute?.refund_amount ?? null;

      // Ask for the courier fields only: the stored row also holds the sealed courier quote.
      const { d_option, d_status, d_courier, d_fee, d_tracking, d_shipment, ...row } = data;
      const deliveryDetails = {
        option: d_option,
        delivery_status: d_status,
        courier_name: d_courier,
        fee_kobo: d_fee,
        tracking_url: d_tracking,
        shipment_id: d_shipment,
      };
      const normalised = {
        ...row,
        delivery: courierDeliveryView(deliveryDetails),
        item: itemObj,
        disputes: disputesList,
        refund_amount: refundAmount,
        buyer: profileMap.get(data.buyer_id) ?? null,
        seller: profileMap.get(data.seller_id) ?? null,
      } as unknown as TxDetail;
      setTx(normalised);
      // Run entrance after data is ready
      setTimeout(runEntranceAnimation, 80);
    } catch {
      Alert.alert('Error', 'Transaction not found.');
      router.back();
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchTx();
  }, [fetchTx]);

  const isBuyer = tx?.buyer_id === user?.id;
  const isSeller = tx?.seller_id === user?.id;
  const counterparty = isBuyer ? tx?.seller : tx?.buyer;

  // ── Seller: mark item as sent ───────────────────────────────
  const handleMarkSent = async () => {
    if (!tx || !user) return;
    Alert.alert(
      'Mark as Sent?',
      "Confirm that you've handed over or dispatched the item to the buyer.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Mark as Sent',
          style: 'default',
          onPress: async () => {
            setActionLoading(true);
            try {
              await api.post(`/api/transactions/${tx.id}/status`, { action: 'shipped' });
              await fetchTx();
              Alert.alert('Done!', 'Status updated to Item Sent.');
            } catch (e: any) {
              Alert.alert('Error', e.message || 'Could not update status.');
            } finally {
              setActionLoading(false);
            }
          },
        },
      ]
    );
  };

  // ── Buyer: confirm receipt → releases funds ─────────────────
  const handleConfirmReceipt = async () => {
    if (!tx || !user) return;
    Alert.alert(
      'Confirm Receipt?',
      `This will release ${formatPrice(tx.seller_amount)} to the seller. Only confirm if you have received the item.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm Receipt',
          style: 'default',
          onPress: async () => {
            setActionLoading(true);
            try {
              if (tx.payment_provider === 'payluk') {
                // Payluk path: call backend which will call Payluk's confirm-payment API
                await api.post('/api/payluk/confirm-delivery', { transactionId: tx.id });
              } else {
                throw new Error('This historical payment needs support reconciliation.');
              }
              await fetchTx();
              Alert.alert('🎉 Done!', 'Funds have been released to the seller. Thank you!');
            } catch (e: any) {
              const msg: string = e?.message ?? '';
              if (msg === 'DELIVERY_RECORDED_FAILED') {
                Alert.alert('Action Completed', 'payment processed, please contact support');
              } else {
                Alert.alert('Error', msg || 'Could not confirm receipt. Please try again.');
              }
            } finally {
              setActionLoading(false);
            }
          },
        },
      ]
    );
  };

  // ── Seller: claim funds after delivery window ───────────────
  const handleClaimFunds = async () => {
    if (!tx || !user) return;
    Alert.alert(
      'Claim Funds?',
      "Request release of your funds. This is only allowed after the buyer's confirmation window has elapsed.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Claim Funds',
          style: 'default',
          onPress: async () => {
            setActionLoading(true);
            try {
              const result = tx.payment_provider === 'payluk'
                ? await api.post<{ pending?: boolean; message?: string }>('/api/payluk/claim-funds', { transactionId: tx.id })
                : await api.post<{ pending?: boolean; message?: string }>(`/api/transactions/${tx.id}/claim`, {});
              await fetchTx();
              if (result?.pending) {
                Alert.alert('Claim Requested', result.message || 'Payluk is processing your claim. Funds will be marked released after the provider closes its 24-hour dispute window.');
              } else {
                Alert.alert('✅ Funds Released', 'The payment provider has confirmed that your funds are available in your wallet.');
              }
            } catch (e: any) {
              const msg: string = e?.message ?? '';
              if (msg === 'CLAIM_RECORDED_FAILED') {
                Alert.alert('Action Completed', 'payment processed, please contact support');
              } else if (msg.includes('Action not allowed')) {
                await fetchTx();
                Alert.alert('✅ Claimed!', 'Your funds have been released to your wallet.');
              } else {
                Alert.alert(
                  'Cannot Claim Yet',
                  msg ||
                    "Funds cannot be claimed yet. The buyer's confirmation window may not have elapsed."
                );
              }
            } finally {
              setActionLoading(false);
            }
          },
        },
      ]
    );
  };

  if (loading || !tx) {
    return (
      <SafeAreaView style={stylesheet.center}>
        <ActivityIndicator size="large" color={theme.colors.ACTION} />
      </SafeAreaView>
    );
  }

  const meta = getStatusMeta(tx.status, isDarkMode, theme.colors, tx.refund_amount);
  const currentStepIndex = STATUS_ORDER.indexOf(tx.status);
  const rawThumb = tx.item?.images;
  const thumb =
    Array.isArray(rawThumb) && rawThumb.length > 0 && typeof rawThumb[0] === 'string'
      ? rawThumb[0]
      : typeof rawThumb === 'string' && (rawThumb as string).startsWith('http')
        ? rawThumb
        : null;

  // Courier orders are handed over by the courier; the order updates when it delivers.
  const canMarkSent = !tx.delivery && isSeller && tx.status === 'paid';
  const canConfirmReceipt = isBuyer && ['paid', 'shipped', 'delivered'].includes(tx.status);

  // Claim funds: seller-only, after item is shipped and 48 hours have passed
  const shippedTime = tx.shipped_at ? new Date(tx.shipped_at).getTime() : 0;
  const hoursSinceShipped = (Date.now() - shippedTime) / (1000 * 60 * 60);
  const canClaimFunds =
    isSeller &&
    (tx.status === 'shipped' || tx.status === 'delivered') &&
    hoursSinceShipped >= MARKETPLACE_CONSTANTS.AUTO_RELEASE_HOURS;
  const canDispute = (isBuyer || isSeller) && ['paid', 'shipped', 'delivered'].includes(tx.status);
  const canReview = isBuyer && tx.status === 'completed';

  const handleMessageCounterparty = async () => {
    if (!user || !counterparty?.id) return;
    try {
      const { data: convs } = await supabase
        .from('conversations')
        .select('id, type, participant_ids')
        .contains('participant_ids', [user.id, counterparty.id]);

      const existing = convs?.find(
        (c) => c.participant_ids?.includes(user.id) && c.participant_ids?.includes(counterparty.id)
      );
      if (existing?.id) {
        router.push(`/chat/${existing.id}` as any);
        return;
      }

      const { data: newConv } = await supabase
        .from('conversations')
        .insert({
          type: 'marketplace',
          participant_ids: [user.id, counterparty.id],
        })
        .select('id')
        .single();

      if (newConv?.id) {
        router.push(`/chat/${newConv.id}` as any);
      }
    } catch (e) {
      console.error('Message counterparty error:', e);
      router.push(`/profile/${counterparty.id}` as any);
    }
  };

  return (
    <SafeAreaView style={[stylesheet.container, { backgroundColor: theme.colors.DARK }]}>
      {/* Header */}
      <View
        style={[
          stylesheet.header,
          { backgroundColor: theme.colors.SURFACE, borderBottomColor: theme.colors.GLASS_BORDER },
        ]}
      >
        <TouchableOpacity onPress={() => router.back()} style={stylesheet.backBtn}>
          <Ionicons name="chevron-back" size={28} color={theme.colors.TEXT_PRIMARY} />
        </TouchableOpacity>
        <Text style={[stylesheet.headerTitle, { color: theme.colors.TEXT_PRIMARY }]}>
          Transaction
        </Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={stylesheet.scroll} showsVerticalScrollIndicator={false}>
        {/* Status banner */}
        <Animated.View
          style={[
            stylesheet.statusBanner,
            { backgroundColor: 'transparent', borderColor: meta.color + '50' },
            bannerStyle,
          ]}
        >
          <View
            style={[
              stylesheet.statusIconCircle,
              { backgroundColor: isDarkMode ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.03)' },
            ]}
          >
            <Feather name={meta.icon as any} size={20} color={meta.color} />
          </View>
          <View style={stylesheet.statusTextGroup}>
            <Text style={[stylesheet.statusLabel, { color: meta.color }]}>{meta.label}</Text>
            <Text style={[stylesheet.statusSub, { color: theme.colors.MUTED }]}>
              Transaction #{tx.id.slice(0, 8).toUpperCase()}
            </Text>
          </View>
        </Animated.View>

        {/* Item card */}
        <Animated.View
          style={[
            stylesheet.card,
            { backgroundColor: theme.colors.SURFACE, borderColor: theme.colors.GLASS_BORDER },
            card1Style,
          ]}
        >
          <View style={stylesheet.itemRow}>
            {thumb ? (
              <Image source={{ uri: thumb }} style={stylesheet.thumb} contentFit="cover" />
            ) : (
              <View
                style={[
                  stylesheet.thumb,
                  stylesheet.thumbPlaceholder,
                  { backgroundColor: theme.colors.SURFACE },
                ]}
              >
                <Feather name="box" size={24} color={theme.colors.MUTED} />
              </View>
            )}
            <View style={stylesheet.itemInfo}>
              <Text
                style={[stylesheet.itemTitle, { color: theme.colors.TEXT_PRIMARY }]}
                numberOfLines={2}
              >
                {tx.item?.title ?? 'Item'}
              </Text>
              <Text style={[stylesheet.txId, { color: theme.colors.MUTED }]} numberOfLines={1}>
                ID: {tx.id.slice(0, 8)}…
              </Text>
            </View>
          </View>

          <View style={[stylesheet.divider, { backgroundColor: theme.colors.GLASS_BORDER }]} />

          <View style={stylesheet.priceRow}>
            <Text style={[stylesheet.priceLabel, { color: theme.colors.LABEL }]}>Item price</Text>
            <Text style={[stylesheet.priceValue, { color: theme.colors.TEXT_PRIMARY }]}>
              {formatPrice(tx.amount)}
            </Text>
          </View>
          {isSeller && (
            <View style={stylesheet.priceRow}>
              <Text style={[stylesheet.priceLabel, { color: theme.colors.LABEL }]}>
                You'll receive
              </Text>
              <Text style={[stylesheet.priceValue, { color: theme.colors.ACTION }]}>
                {formatPrice(tx.seller_amount)}
              </Text>
            </View>
          )}

          {tx.item?.order_items && tx.item.order_items.length > 0 && (
            <View style={{ marginTop: 14, marginBottom: 4, padding: 12, borderRadius: 12, backgroundColor: theme.colors.DARK, gap: 8 }}>
              <Text style={{ color: theme.colors.LABEL, fontFamily: 'Inter-SemiBold', fontSize: 11 }}>PRODUCTS IN THIS ORDER</Text>
              {tx.item.order_items.map((line) => (
                <View key={line.id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: theme.colors.TEXT_PRIMARY, fontSize: 13 }}>{line.product_title}</Text>
                    <Text style={{ color: theme.colors.MUTED, fontSize: 11 }}>{line.quantity} × {formatPrice(Number(line.unit_price))}</Text>
                  </View>
                  <Text style={{ color: theme.colors.TEXT_PRIMARY, fontFamily: 'Inter-SemiBold', fontSize: 13 }}>{formatPrice(Number(line.line_total))}</Text>
                </View>
              ))}
            </View>
          )}

        </Animated.View>

        {/* Counterparty */}
        <Animated.View
          style={[
            stylesheet.card,
            { backgroundColor: theme.colors.SURFACE, borderColor: theme.colors.GLASS_BORDER },
            card2Style,
          ]}
        >
          <Text style={[stylesheet.sectionTitle, { color: theme.colors.LABEL }]}>
            {isBuyer ? 'Seller' : 'Buyer'}
          </Text>
          <View style={stylesheet.personRow}>
            {counterparty?.avatar_url ? (
              <Image
                source={{ uri: counterparty.avatar_url }}
                style={stylesheet.avatar}
                contentFit="cover"
              />
            ) : (
              <View
                style={[
                  stylesheet.avatar,
                  stylesheet.avatarFallback,
                  { backgroundColor: theme.colors.SURFACE },
                ]}
              >
                <Text style={[stylesheet.avatarInitial, { color: theme.colors.ACTION }]}>
                  {counterparty?.name?.[0]?.toUpperCase() ?? '?'}
                </Text>
              </View>
            )}
            <Text style={[stylesheet.personName, { color: theme.colors.TEXT_PRIMARY }]}>
              {counterparty?.name ?? 'User'}
            </Text>
            <TouchableOpacity
              style={[stylesheet.messageBtn, { borderColor: theme.colors.G }]}
              onPress={handleMessageCounterparty}
            >
              <Feather name="message-circle" size={16} color={theme.colors.ACTION} />
              <Text style={[stylesheet.messageBtnText, { color: theme.colors.ACTION }]}>Message</Text>
            </TouchableOpacity>
          </View>
        </Animated.View>

        {/* Timeline */}
        <Animated.View
          style={[
            stylesheet.card,
            { backgroundColor: theme.colors.SURFACE, borderColor: theme.colors.GLASS_BORDER },
            card3Style,
          ]}
        >
          <Text style={[stylesheet.sectionTitle, { color: theme.colors.LABEL }]}>Timeline</Text>
          {TIMELINE_STEPS.map((step, i) => {
            const done =
              STATUS_ORDER.indexOf(step.status) <= currentStepIndex && tx.status !== 'cancelled';
            const ts = tx[step.tsKey] as string | null;
            return (
              <View key={step.status} style={stylesheet.timelineRow}>
                <View style={stylesheet.timelineLeft}>
                  <View
                    style={[
                      stylesheet.timelineDot,
                      {
                        borderColor: theme.colors.GLASS_BORDER,
                        backgroundColor: theme.colors.SURFACE,
                      },
                      done && [
                        stylesheet.timelineDotDone,
                        { backgroundColor: theme.colors.G, borderColor: theme.colors.G },
                      ],
                    ]}
                  >
                    {done && <Feather name="check" size={12} color="#000" />}
                  </View>
                  {i < TIMELINE_STEPS.length - 1 && (
                    <View
                      style={[
                        stylesheet.timelineLine,
                        { backgroundColor: theme.colors.GLASS_BORDER },
                        done && [stylesheet.timelineLineDone, { backgroundColor: theme.colors.G }],
                      ]}
                    />
                  )}
                </View>
                <View style={stylesheet.timelineContent}>
                  <Text
                    style={[
                      stylesheet.timelineLabel,
                      { color: theme.colors.MUTED },
                      done && [stylesheet.timelineLabelDone, { color: theme.colors.TEXT_PRIMARY }],
                    ]}
                  >
                    {step.label}
                  </Text>
                  {ts ? (
                    <Text style={[stylesheet.timelineTs, { color: theme.colors.MUTED }]}>
                      {fmt(ts)}
                    </Text>
                  ) : (
                    <Text style={[stylesheet.timelinePending, { color: theme.colors.MUTED }]}>
                      Pending
                    </Text>
                  )}
                </View>
              </View>
            );
          })}
        </Animated.View>

        {/* Disputed state */}
        {tx.status === 'disputed' && (
          <View style={[stylesheet.card, stylesheet.disputeCard]}>
            <Feather name="alert-triangle" size={20} color="#B71C1C" />
            <View style={{ flex: 1 }}>
              <Text style={stylesheet.disputeText}>
                A dispute has been raised on this transaction. Our team will review and contact both
                parties.
              </Text>
              {!!tx.disputes?.[0]?.id && (
                <TouchableOpacity
                  onPress={() => router.push(`/disputes/${tx.disputes![0].id}` as any)}
                  style={{ paddingTop: 10 }}
                >
                  <Text style={{ color: '#B71C1C', fontWeight: '700' }}>
                    View dispute details and history
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}
        {!!tx.disputes?.[0]?.id && tx.status !== 'disputed' && (
          <TouchableOpacity
            style={[stylesheet.card, { padding: 16 }]}
            onPress={() => router.push(`/disputes/${tx.disputes![0].id}` as any)}
          >
            <Text style={{ color: theme.colors.ACTION, fontWeight: '700' }}>View dispute history</Text>
          </TouchableOpacity>
        )}

        {tx.delivery && (isBuyer || isSeller) && (
          <CourierDeliveryCard
            transactionId={tx.id}
            delivery={tx.delivery}
            role={isSeller ? 'seller' : 'buyer'}
            paid={tx.status === 'paid'}
            onChanged={fetchTx}
          />
        )}

        {/* Action buttons */}
        {canMarkSent && (
          <TouchableOpacity
            style={[
              stylesheet.primaryAction,
              { backgroundColor: theme.colors.G, shadowColor: theme.colors.G },
            ]}
            onPress={handleMarkSent}
            disabled={actionLoading}
            activeOpacity={0.85}
          >
            {actionLoading ? (
              <ActivityIndicator color="#000" />
            ) : (
              <>
                <Feather name="box" size={20} color="#000" style={{ marginRight: 8 }} />
                <Text style={[stylesheet.primaryActionText, { color: '#000' }]}>
                  Mark as Handed Over / Dispatched
                </Text>
              </>
            )}
          </TouchableOpacity>
        )}
        {canMarkSent && (
          <Text style={{ color: theme.colors.MUTED, fontSize: 12, textAlign: 'center', marginBottom: 12 }}>
            For in-person orders, tap this after the buyer has the item. This starts the 48-hour buyer confirmation window.
          </Text>
        )}

        {canConfirmReceipt && (
          <TouchableOpacity
            style={[
              stylesheet.primaryAction,
              { backgroundColor: theme.colors.G, shadowColor: theme.colors.G },
            ]}
            onPress={handleConfirmReceipt}
            disabled={actionLoading}
            activeOpacity={0.85}
          >
            {actionLoading ? (
              <ActivityIndicator color="#000" />
            ) : (
              <>
                <Feather name="check-circle" size={20} color="#000" style={{ marginRight: 8 }} />
                <Text style={[stylesheet.primaryActionText, { color: '#000' }]}>
                  Confirm I Received the Item
                </Text>
              </>
            )}
          </TouchableOpacity>
        )}
        {canConfirmReceipt && tx.status === 'paid' && (
          <Text style={{ color: theme.colors.MUTED, fontSize: 12, textAlign: 'center', marginBottom: 12 }}>
            Already received the item in person? You can confirm here even if the seller has not marked it as handed over. Only confirm after you have the item.
          </Text>
        )}

        {canClaimFunds && (
          <TouchableOpacity
            style={[
              stylesheet.primaryAction,
              { backgroundColor: '#1565C0', shadowColor: '#1565C0' },
            ]}
            onPress={handleClaimFunds}
            disabled={actionLoading}
            activeOpacity={0.85}
          >
            {actionLoading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Feather name="download" size={20} color="#fff" style={{ marginRight: 8 }} />
                <Text style={[stylesheet.primaryActionText, { color: '#fff' }]}>
                  Claim My Funds
                </Text>
              </>
            )}
          </TouchableOpacity>
        )}

        {canDispute && (
          <TouchableOpacity
            style={[
              stylesheet.disputeAction,
              {
                backgroundColor: isDarkMode
                  ? 'rgba(229, 115, 115, 0.1)'
                  : 'rgba(211, 47, 47, 0.08)',
                borderColor: 'transparent',
              },
            ]}
            onPress={() => router.push(`/transactions/${tx.id}/dispute` as any)}
            activeOpacity={0.8}
          >
            <Feather
              name="alert-triangle"
              size={18}
              color={isDarkMode ? '#E57373' : '#D32F2F'}
              style={{ marginRight: 8 }}
            />
            <Text
              style={[stylesheet.disputeActionText, { color: isDarkMode ? '#E57373' : '#D32F2F' }]}
            >
              Report an Issue / Dispute
            </Text>
          </TouchableOpacity>
        )}

        {canReview && (
          <TouchableOpacity
            style={[
              stylesheet.reviewAction,
              { borderColor: theme.colors.G, backgroundColor: theme.colors.SURFACE },
            ]}
            onPress={() => router.push(`/transactions/${tx.id}/review` as any)}
          >
            <Feather name="star" size={18} color={theme.colors.ACTION} style={{ marginRight: 8 }} />
            <Text style={[stylesheet.reviewActionText, { color: theme.colors.ACTION }]}>
              Leave a Review
            </Text>
          </TouchableOpacity>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const _stylesheet = StyleSheet.create((theme) => ({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  backBtn: { width: 40 },
  headerTitle: { fontSize: 18, fontWeight: '800', flex: 1, textAlign: 'center' },
  scroll: { padding: 16, paddingBottom: 40 },

  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    gap: 14,
  },
  statusIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  statusTextGroup: { flex: 1 },
  statusLabel: { fontSize: 16, fontWeight: '800', marginBottom: 2 },
  statusSub: { fontSize: 11, fontWeight: '500', letterSpacing: 0.3 },

  card: {
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    elevation: 0,
    shadowOpacity: 0,
  },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginBottom: 14 },

  itemRow: { flexDirection: 'row', alignItems: 'center' },
  thumb: { width: 64, height: 64, borderRadius: 12, marginRight: 14 },
  thumbPlaceholder: { justifyContent: 'center', alignItems: 'center' },
  itemInfo: { flex: 1 },
  itemTitle: { fontSize: 16, fontWeight: '700', marginBottom: 4 },
  txId: { fontSize: 11 },
  divider: { height: 1, marginVertical: 14 },
  priceRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  priceLabel: { fontSize: 14 },
  priceValue: { fontSize: 15, fontWeight: '700' },

  personRow: { flexDirection: 'row', alignItems: 'center' },
  avatar: { width: 40, height: 40, borderRadius: 20, marginRight: 12 },
  avatarFallback: { justifyContent: 'center', alignItems: 'center' },
  avatarInitial: { fontSize: 16, fontWeight: '700' },
  personName: { fontSize: 15, fontWeight: '600', flex: 1 },
  messageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1.5,
  },
  messageBtnText: { fontSize: 13, fontWeight: '700' },

  // Timeline
  timelineRow: { flexDirection: 'row', marginBottom: 0 },
  timelineLeft: { alignItems: 'center', width: 28, marginRight: 12 },
  timelineDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
  },
  timelineDotDone: {},
  timelineLine: { width: 2, flex: 1, marginVertical: 2, minHeight: 24 },
  timelineLineDone: {},
  timelineContent: { flex: 1, paddingBottom: 20 },
  timelineLabel: { fontSize: 14, fontWeight: '500' },
  timelineLabelDone: { fontWeight: '700' },
  timelineTs: { fontSize: 12, marginTop: 2 },
  timelinePending: { fontSize: 12, marginTop: 2 },

  // Disputed
  disputeCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: '#FFEBEE',
    borderWidth: 0,
  },
  disputeText: { flex: 1, fontSize: 13, color: '#B71C1C', lineHeight: 20 },

  // Actions
  primaryAction: {
    flexDirection: 'row',
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  primaryActionText: { fontSize: 16, fontWeight: '800' },
  disputeAction: {
    flexDirection: 'row',
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.5,
    marginBottom: 12,
  },
  disputeActionText: { fontSize: 15, fontWeight: '700' },
  reviewAction: {
    flexDirection: 'row',
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.5,
    marginBottom: 12,
  },
  reviewActionText: { fontSize: 15, fontWeight: '700' },
}));
