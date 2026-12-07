import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useUnistyles } from 'react-native-unistyles';
import { Feather } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api } from '../../lib/network/api';

type Order = {
  id: string; status: string; total_amount: number; escrow_transaction_id: string | null;
  buyer_name?: string; delivery_details?: { option?: string };
  created_at: string;
  business_order_items: Array<{ id: string; product_title: string; quantity: number; line_total: number }>;
};

export default function BusinessOrdersScreen() {
  const { theme } = useUnistyles();
  const router = useRouter();
  const { businessId } = useLocalSearchParams<{ businessId: string }>();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!businessId) return;
    setLoading(true);
    try {
      const result = await api.get<{ orders: Order[] }>(`/api/business-orders?businessId=${encodeURIComponent(businessId)}`);
      setOrders(result.orders || []);
    } catch (error: any) {
      Alert.alert('Orders unavailable', error?.message || 'Could not load orders.');
    } finally { setLoading(false); }
  }, [businessId]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const markShipped = async (order: Order) => {
    if (!order.escrow_transaction_id || busyId) return;
    setBusyId(order.id);
    try {
      await api.post(`/api/transactions/${order.escrow_transaction_id}/status`, { action: 'shipped' });
      Alert.alert('Order updated', 'Marked as sent / handed over.');
      await load();
    } catch (error: any) {
      Alert.alert('Could not update order', error?.message || 'Please try again.');
    } finally { setBusyId(null); }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.DARK }}>
      <View style={{ height: 54, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, borderBottomWidth: 1, borderBottomColor: theme.colors.GLASS_BORDER }}>
        <TouchableOpacity onPress={() => router.back()} style={{ padding: 8 }}><Feather name="chevron-left" size={24} color={theme.colors.TEXT_PRIMARY} /></TouchableOpacity>
        <Text style={{ color: theme.colors.TEXT_PRIMARY, fontFamily: 'Outfit-Bold', fontSize: 18, marginLeft: 8 }}>Business Orders</Text>
      </View>
      {loading ? <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}><ActivityIndicator size="large" color={theme.colors.ACTION} /></View> :
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
          {orders.length === 0 ? <Text style={{ color: theme.colors.LABEL, textAlign: 'center', marginTop: 40 }}>No multi-item orders yet.</Text> :
            orders.map((order) => (
              <View key={order.id} style={{ padding: 16, borderRadius: 18, backgroundColor: theme.colors.SURFACE, gap: 8 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ color: theme.colors.TEXT_PRIMARY, fontFamily: 'Inter-SemiBold' }}>#{order.id.slice(0, 8).toUpperCase()}</Text>
                  <Text style={{ color: theme.colors.ACTION, fontFamily: 'Inter-SemiBold' }}>₦{Number(order.total_amount).toLocaleString()}</Text>
                </View>
                <Text style={{ color: theme.colors.LABEL, fontSize: 12 }}>{order.status} · {new Date(order.created_at).toLocaleString()}</Text>
                <Text style={{ color: theme.colors.LABEL, fontSize: 12 }}>Buyer: {order.buyer_name || 'YRDLY buyer'} · {order.delivery_details?.option === 'face_to_face' ? 'In-person handover' : 'Handover to arrange'}</Text>
                {order.business_order_items?.map((line) => (
                  <Text key={line.id} style={{ color: theme.colors.TEXT_PRIMARY, fontSize: 13 }}>{line.product_title} × {line.quantity}</Text>
                ))}
                {order.status === 'paid' && (
                  <TouchableOpacity disabled={busyId === order.id} onPress={() => void markShipped(order)} style={{ marginTop: 6, padding: 13, borderRadius: 12, backgroundColor: theme.colors.G, alignItems: 'center' }}>
                    <Text style={{ color: '#101510', fontFamily: 'Inter-SemiBold' }}>{busyId === order.id ? 'Updating…' : 'Mark sent / handed over'}</Text>
                  </TouchableOpacity>
                )}
              </View>
            ))
          }
        </ScrollView>
      }
    </SafeAreaView>
  );
}
