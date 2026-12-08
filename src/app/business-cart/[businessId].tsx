import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useUnistyles } from 'react-native-unistyles';
import { Image } from 'expo-image';
import { Feather } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, WEB_APP_URL } from '../../lib/network/api';
import { PaylukCheckout } from '../../components/payments/PaylukCheckout';
import { DeliveryOptions, type Fulfilment } from '../../components/checkout/DeliveryOptions';
import { formatKobo, totalWithDelivery } from '../../lib/marketplace/delivery-total';

const PAYLUK_PUBLIC_KEY = process.env.EXPO_PUBLIC_PAYLUK_PUBLIC_KEY ?? '';
const DELIVERY_ENABLED = process.env.EXPO_PUBLIC_SHIPBUBBLE_DELIVERY_ENABLED === 'true';
// Paying for delivery opens separately, once Payluk confirms how the fee settles.
const DELIVERY_PAYMENT_OPEN = process.env.EXPO_PUBLIC_SHIPBUBBLE_DELIVERY_PAYMENT_ENABLED === 'true';

type CartLine = {
  id: string;
  quantity: number;
  catalog_item_id: string;
  catalog_items: {
    id: string; title: string; price: number; images?: string[] | null;
    in_stock: boolean; quantity?: number | null; inventory_count?: number | null;
  } | null;
};

export default function BusinessCartScreen() {
  const { theme } = useUnistyles();
  const router = useRouter();
  const { businessId } = useLocalSearchParams<{ businessId: string }>();
  const [cartId, setCartId] = useState<string | null>(null);
  const [items, setItems] = useState<CartLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [checkout, setCheckout] = useState<{ transactionId: string; token: string; buyerPaylukId: string; total: number } | null>(null);
  const [fulfilment, setFulfilment] = useState<Fulfilment>({ method: 'meetup', quote: null });

  const load = useCallback(async () => {
    if (!businessId) return;
    setLoading(true);
    try {
      const result = await api.get<{ cart: { id: string } | null; items: CartLine[] }>(
        `/api/business-cart?businessId=${encodeURIComponent(businessId)}`
      );
      setCartId(result.cart?.id ?? null);
      setItems((result.items ?? []).filter((line) => line.catalog_items));
    } catch (error: any) {
      Alert.alert('Cart unavailable', error?.message || 'Could not load your cart.');
    } finally { setLoading(false); }
  }, [businessId]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const update = async (line: CartLine, quantity: number) => {
    setBusy(true);
    try {
      const result = await api.post<{ items: CartLine[]; cart: { id: string } }>(
        '/api/business-cart',
        { businessId, itemId: line.catalog_item_id, action: quantity < 1 ? 'remove' : 'set', quantity: Math.max(1, quantity) }
      );
      setItems((result.items ?? []).filter((item) => item.catalog_items));
      setCartId(result.cart?.id ?? cartId);
    } catch (error: any) {
      Alert.alert('Cart update failed', error?.message || 'Please try again.');
    } finally { setBusy(false); }
  };

  const subtotal = items.reduce((sum, line) => sum + Number(line.catalog_items?.price ?? 0) * line.quantity, 0);
  const count = items.reduce((sum, line) => sum + line.quantity, 0);
  const cartContents = items.map((line) => `${line.catalog_item_id}:${line.quantity}`).join(',');
  const deliverySelected = DELIVERY_ENABLED && fulfilment.method === 'delivery';
  const paymentBlocked = deliverySelected && (!DELIVERY_PAYMENT_OPEN || !fulfilment.quote);
  const deliveryFeeKobo = deliverySelected ? fulfilment.quote?.feeKobo ?? 0 : 0;
  const total = totalWithDelivery(subtotal, deliveryFeeKobo);

  const startCheckout = async () => {
    if (!cartId || !count || busy || paymentBlocked) return;
    if (!PAYLUK_PUBLIC_KEY) {
      Alert.alert('Payments unavailable', 'Secure checkout is temporarily unavailable.');
      return;
    }
    setBusy(true);
    try {
      const deliveryQuoteToken = deliverySelected ? fulfilment.quote?.token : undefined;
      const result = await api.post<any>('/api/business-cart/checkout', {
        cartId, ...(deliveryQuoteToken ? { deliveryQuoteToken } : {}),
      });
      if (result.alreadyPaid && result.transactionId) {
        router.replace(`/transactions/${result.transactionId}` as any);
        return;
      }
      if (!result.paylukPaymentToken || !result.buyerPaylukId || !result.transactionId) {
        throw new Error('Secure checkout could not be initialized.');
      }
      setCheckout({
        transactionId: result.transactionId,
        token: result.paylukPaymentToken,
        buyerPaylukId: result.buyerPaylukId,
        total: Number(result.totalAmount),
      });
      setCartId(null);
      setItems([]);
    } catch (error: any) {
      Alert.alert('Checkout could not start', error?.message || 'Check product availability and try again.');
      await load();
    } finally { setBusy(false); }
  };

  const verifyPayment = async () => {
    if (!checkout) return;
    try {
      const result = await api.post<{ success: boolean; amount: number }>('/api/payment/verify', {
        txRef: checkout.transactionId,
      });
      if (!result.success) throw new Error('Payment is still being confirmed.');
      const transactionId = checkout.transactionId;
      setCheckout(null);
      router.replace(`/transactions/${transactionId}` as any);
    } catch (error: any) {
      Alert.alert('Payment awaiting confirmation', error?.message || 'Check this order before attempting another payment.', [
        { text: 'View Order', onPress: () => router.replace(`/transactions/${checkout.transactionId}` as any) },
      ]);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.DARK }}>
      <View style={{ height: 54, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, borderBottomWidth: 1, borderBottomColor: theme.colors.GLASS_BORDER }}>
        <TouchableOpacity onPress={() => router.back()} style={{ padding: 8 }}>
          <Feather name="chevron-left" size={24} color={theme.colors.TEXT_PRIMARY} />
        </TouchableOpacity>
        <Text style={{ flex: 1, color: theme.colors.TEXT_PRIMARY, fontFamily: 'Outfit-Bold', fontSize: 18, marginLeft: 8 }}>Business Cart</Text>
        <Text style={{ color: theme.colors.LABEL }}>{count} items</Text>
      </View>
      {loading ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator size="large" color={theme.colors.ACTION} />
        </View>
      ) : items.length === 0 ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 }}>
          <Feather name="shopping-cart" size={44} color={theme.colors.MUTED} />
          <Text style={{ color: theme.colors.TEXT_PRIMARY, fontFamily: 'Outfit-Bold', fontSize: 18, marginTop: 14 }}>Your cart is empty</Text>
          <Text style={{ color: theme.colors.LABEL, textAlign: 'center', marginTop: 6 }}>Add products from this business to purchase them together.</Text>
          <TouchableOpacity onPress={() => router.back()} style={{ marginTop: 20, padding: 14, borderRadius: 14, backgroundColor: theme.colors.G }}>
            <Text style={{ color: '#101510', fontFamily: 'Inter-SemiBold' }}>Back to business</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 24, gap: 12 }}>
            {items.map((line) => {
              const product = line.catalog_items!;
              const image = product.images?.[0];
              return (
                <View key={line.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 18, backgroundColor: theme.colors.SURFACE }}>
                  {image ? <Image source={{ uri: image }} style={{ width: 72, height: 72, borderRadius: 12 }} contentFit="cover" /> : <View style={{ width: 72, height: 72, borderRadius: 12, backgroundColor: theme.colors.DARK, alignItems: 'center', justifyContent: 'center' }}><Feather name="image" color={theme.colors.MUTED} size={22} /></View>}
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={2} style={{ color: theme.colors.TEXT_PRIMARY, fontFamily: 'Inter-SemiBold' }}>{product.title}</Text>
                    <Text style={{ color: theme.colors.ACTION, fontFamily: 'Inter-SemiBold', marginTop: 4 }}>₦{Number(product.price).toLocaleString()}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 8 }}>
                      <TouchableOpacity disabled={busy} onPress={() => void update(line, line.quantity - 1)}><Feather name="minus-circle" size={21} color={theme.colors.LABEL} /></TouchableOpacity>
                      <Text style={{ color: theme.colors.TEXT_PRIMARY, fontFamily: 'Inter-SemiBold' }}>{line.quantity}</Text>
                      <TouchableOpacity disabled={busy} onPress={() => void update(line, line.quantity + 1)}><Feather name="plus-circle" size={21} color={theme.colors.ACTION} /></TouchableOpacity>
                      <TouchableOpacity disabled={busy} onPress={() => void update(line, 0)}><Text style={{ color: '#ef7777', fontSize: 12 }}>Remove</Text></TouchableOpacity>
                    </View>
                  </View>
                  <Text style={{ color: theme.colors.TEXT_PRIMARY, fontFamily: 'Inter-SemiBold' }}>₦{(Number(product.price) * line.quantity).toLocaleString()}</Text>
                </View>
              );
            })}
            {DELIVERY_ENABLED && cartId ? (
              <DeliveryOptions cartId={cartId} resetKey={cartContents} disabled={busy} onChange={setFulfilment} />
            ) : null}
          </ScrollView>
          <View style={{ padding: 18, borderTopWidth: 1, borderTopColor: theme.colors.GLASS_BORDER, gap: 10 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ color: theme.colors.LABEL }}>Subtotal</Text>
              <Text style={{ color: theme.colors.TEXT_PRIMARY, fontFamily: 'Inter-SemiBold' }}>₦{subtotal.toLocaleString()}</Text>
            </View>
            {deliverySelected && fulfilment.quote ? (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: theme.colors.LABEL }}>Delivery · {fulfilment.quote.courierName}</Text>
                <Text style={{ color: theme.colors.TEXT_PRIMARY, fontFamily: 'Inter-SemiBold' }}>{formatKobo(fulfilment.quote.feeKobo)}</Text>
              </View>
            ) : null}
            <Text style={{ color: theme.colors.LABEL, fontSize: 11 }}>
              {deliverySelected
                ? DELIVERY_PAYMENT_OPEN
                  ? 'One payment and one order from this business, delivered as one parcel.'
                  : 'Paying for delivery is not open yet. Choose meet-up to check out now.'
                : DELIVERY_ENABLED
                  ? 'One payment and one order from this business.'
                  : 'One payment and one order from this business. Delivery is arranged separately for now.'}
            </Text>
            <TouchableOpacity disabled={busy || paymentBlocked} onPress={() => void startCheckout()} style={{ padding: 16, borderRadius: 16, backgroundColor: theme.colors.G, alignItems: 'center', opacity: busy || paymentBlocked ? 0.6 : 1 }}>
              {busy ? <ActivityIndicator color="#101510" /> : <Text style={{ color: '#101510', fontFamily: 'Inter-SemiBold' }}>{paymentBlocked && DELIVERY_PAYMENT_OPEN ? 'Get a delivery quote to continue' : `Checkout · ${formatKobo(Math.round(total * 100))}`}</Text>}
            </TouchableOpacity>
          </View>
        </>
      )}
      {checkout && (
        <PaylukCheckout
          paymentToken={checkout.token}
          publicKey={PAYLUK_PUBLIC_KEY}
          reference={`yrdly-${checkout.transactionId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`}
          customerId={checkout.buyerPaylukId}
          redirectUrl={`${WEB_APP_URL}/payment/verify?tx_ref=${checkout.transactionId}`}
          onSuccess={() => void verifyPayment()}
          onCancel={() => setCheckout(null)}
          onError={(message) => Alert.alert('Secure payment error', message)}
        />
      )}
    </SafeAreaView>
  );
}
