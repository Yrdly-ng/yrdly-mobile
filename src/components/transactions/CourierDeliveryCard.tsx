import React, { useState } from 'react';
import { ActivityIndicator, Linking, Text, TouchableOpacity, View } from 'react-native';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { Feather } from '@expo/vector-icons';
import { api } from '../../lib/network/api';
import { formatKobo } from '../../lib/marketplace/delivery-total';
import type { CourierDeliveryView } from '../../lib/marketplace/delivery-view';

const LABELS: Record<string, { buyer: string; seller: string }> = {
  awaiting_seller: {
    buyer: 'Waiting for the seller to request pickup',
    seller: 'Ready for pickup. Request the courier when the parcel is packed.',
  },
  booking: { buyer: 'Booking the courier…', seller: 'Booking the courier…' },
  pending: {
    buyer: 'Courier booked, awaiting pickup',
    seller: 'Courier booked. Keep the parcel ready for collection.',
  },
  confirmed: {
    buyer: 'Courier confirmed, awaiting pickup',
    seller: 'Courier confirmed. Keep the parcel ready for collection.',
  },
  picked_up: { buyer: 'Collected by the courier', seller: 'Collected by the courier' },
  in_transit: { buyer: 'On the way to you', seller: 'On the way to the buyer' },
  completed: {
    buyer: 'Delivered. Check the item, then confirm receipt.',
    seller: 'Delivered to the buyer',
  },
  cancelled: {
    buyer: 'The courier cancelled. YRDLY support will arrange delivery.',
    seller: 'The courier cancelled. YRDLY support will arrange pickup.',
  },
  needs_review: {
    buyer: 'YRDLY support is arranging this delivery.',
    seller: 'YRDLY support is arranging this pickup.',
  },
};

/** Courier delivery status for a Ship Bubble order, with the seller's pickup request. */
export function CourierDeliveryCard({
  transactionId,
  delivery,
  role,
  paid,
  onChanged,
}: {
  transactionId: string;
  delivery: CourierDeliveryView;
  role: 'buyer' | 'seller';
  paid: boolean;
  onChanged: () => void | Promise<void>;
}) {
  const { theme } = useUnistyles();
  const [busy, setBusy] = useState<'pickup' | 'refresh' | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const status = delivery.delivery_status;
  const label = LABELS[status]?.[role] ?? 'Delivery in progress';
  const canRequestPickup = role === 'seller' && paid && status === 'awaiting_seller';
  const canRefresh = delivery.booked && !['cancelled', 'needs_review'].includes(status);

  const run = async (kind: 'pickup' | 'refresh') => {
    if (busy) return;
    setBusy(kind);
    setError('');
    setMessage('');
    try {
      if (kind === 'pickup') {
        await api.post(`/api/transactions/${transactionId}/delivery/pickup`, {});
        setMessage(
          'Courier booked. Keep the parcel ready; pickups requested after 6 pm are collected the next day.'
        );
      } else {
        const result = await api.post<{ pin?: string | null }>(
          `/api/transactions/${transactionId}/delivery`,
          {}
        );
        if (result?.pin) {
          setMessage(
            role === 'buyer'
              ? `Your delivery PIN is ${result.pin}. Give it to the courier only once you have the parcel.`
              : `Your pickup PIN is ${result.pin}. Give it to the courier at collection.`
          );
        }
      }
    } catch (failure) {
      setError(
        failure instanceof Error && failure.message
          ? failure.message
          : 'Something went wrong. Try again shortly.'
      );
    } finally {
      setBusy(null);
      await onChanged();
    }
  };

  return (
    <View style={styles.card} accessibilityLabel="Courier delivery">
      <View style={styles.header}>
        <Feather name="truck" size={18} color={theme.colors.G} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: theme.colors.TEXT_PRIMARY }]}>
            Courier delivery{delivery.courier_name ? ` · ${delivery.courier_name}` : ''}
          </Text>
          <Text
            accessibilityRole="text"
            style={[styles.body, { color: theme.colors.TEXT_PRIMARY }]}
          >
            {label}
          </Text>
          {delivery.fee_kobo !== null && (
            <Text style={styles.muted}>Delivery paid: {formatKobo(delivery.fee_kobo)}</Text>
          )}
        </View>
      </View>

      {delivery.tracking_url && (
        <TouchableOpacity
          accessibilityRole="link"
          onPress={() => Linking.openURL(delivery.tracking_url as string)}
        >
          <Text style={[styles.link, { color: theme.colors.ACTION }]}>Track with the courier</Text>
        </TouchableOpacity>
      )}

      {canRequestPickup && (
        <>
          <TouchableOpacity
            style={[styles.primary, { backgroundColor: theme.colors.G }, busy && { opacity: 0.6 }]}
            onPress={() => run('pickup')}
            disabled={busy !== null}
            accessibilityRole="button"
          >
            {busy === 'pickup' ? (
              <ActivityIndicator color="#000" />
            ) : (
              <Text style={styles.primaryText}>Request courier pickup</Text>
            )}
          </TouchableOpacity>
          <Text style={styles.muted}>
            Pack the item first. Pickups requested after 6 pm are collected the next day.
          </Text>
        </>
      )}

      {canRefresh && (
        <TouchableOpacity
          style={[styles.secondary, busy && { opacity: 0.5 }]}
          onPress={() => run('refresh')}
          disabled={busy !== null}
          accessibilityRole="button"
        >
          {busy === 'refresh' ? (
            <ActivityIndicator size="small" color={theme.colors.TEXT_PRIMARY} />
          ) : (
            <Text style={[styles.secondaryText, { color: theme.colors.TEXT_PRIMARY }]}>
              Refresh tracking and PIN
            </Text>
          )}
        </TouchableOpacity>
      )}

      {!!message && (
        <Text accessibilityRole="text" style={[styles.body, { color: theme.colors.TEXT_PRIMARY }]}>
          {message}
        </Text>
      )}
      {!!error && (
        <Text accessibilityRole="alert" style={[styles.body, { color: theme.colors.DANGER }]}>
          {error}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    backgroundColor: theme.colors.SURFACE_ALT,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    borderRadius: 20,
    padding: 16,
    gap: 12,
    marginBottom: 16,
  },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  title: { fontFamily: 'Inter-SemiBold', fontSize: 14 },
  body: { fontFamily: 'Inter-Regular', fontSize: 13, marginTop: 2 },
  muted: { fontFamily: 'Inter-Regular', fontSize: 12, color: theme.colors.LABEL, marginTop: 2 },
  link: { fontFamily: 'Inter-SemiBold', fontSize: 13 },
  primary: {
    minHeight: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { fontFamily: 'Inter-SemiBold', fontSize: 15, color: '#000' },
  secondary: {
    alignSelf: 'flex-start',
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { fontFamily: 'Inter-SemiBold', fontSize: 13 },
}));
