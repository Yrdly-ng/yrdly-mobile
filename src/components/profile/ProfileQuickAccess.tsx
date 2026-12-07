import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialCommunityIcons, Ionicons, Feather } from '@expo/vector-icons';
import { useUnistyles, StyleSheet } from 'react-native-unistyles';

export interface ProfileQuickAccessProps {
  /**
   * Callback invoked when "My Business" is tapped.
   * Handles business existence checks, phone verification, and routing.
   */
  onManageStore: () => void;
}

/**
 * ProfileQuickAccess (Option A — Circle Icons)
 * Renders a horizontal row of 5 Quick Access circular action buttons:
 * Tickets, My Events, My Business, My Listings, My Bookings.
 */
export default function ProfileQuickAccess({ onManageStore }: ProfileQuickAccessProps) {
  const { theme } = useUnistyles();
  const styles = _stylesheet;
  const router = useRouter();

  const items = [
    {
      key: 'bookings',
      label: 'Bookings',
      sub: 'Appointments with local businesses',
      icon: (color: string) => <Ionicons name="calendar-outline" size={18} color={color} />,
      onPress: () => router.push('/bookings' as any),
    },
    {
      key: 'tickets',
      label: 'Tickets',
      sub: "Events you're going to",
      icon: (color: string) => (
        <MaterialCommunityIcons name="ticket-outline" size={18} color={color} />
      ),
      onPress: () => router.push('/tickets'),
    },
    {
      key: 'events',
      label: 'Hosting',
      sub: 'Events you organise',
      icon: (color: string) => <Ionicons name="calendar-outline" size={18} color={color} />,
      onPress: () => router.push('/my-events' as any),
    },
    {
      key: 'business',
      label: 'Business',
      sub: 'Profile, catalogue and bookings',
      icon: (color: string) => <Ionicons name="storefront-outline" size={18} color={color} />,
      onPress: onManageStore,
    },
    {
      key: 'listings',
      label: 'Listings',
      sub: "Things you're selling or giving away",
      icon: (color: string) => <Feather name="shopping-bag" size={18} color={color} />,
      onPress: () => router.push('/my-listings' as any),
    },
    {
      key: 'orders',
      label: 'Orders & payments',
      sub: 'Purchases, sales and payouts',
      icon: (color: string) => <Feather name="file-text" size={18} color={color} />,
      onPress: () => router.push('/transactions' as any),
    },
  ];

  // "Your activity": one labelled list instead of a row of tiny circles whose
  // meaning only appeared in a press-and-hold tooltip.
  return (
    <View style={styles.container}>
      <Text style={styles.heading}>Your activity</Text>
      <View style={styles.list}>
        {items.map((item, index) => (
          <TouchableOpacity
            key={item.key}
            accessibilityRole="button"
            accessibilityLabel={item.label}
            accessibilityHint={item.sub}
            style={[styles.row, index > 0 && styles.rowDivider]}
            activeOpacity={0.7}
            onPress={item.onPress}
          >
            <View style={styles.iconChip}>{item.icon(theme.colors.ACTION)}</View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.label} numberOfLines={1}>{item.label}</Text>
              <Text style={styles.sub} numberOfLines={1}>{item.sub}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.colors.LABEL} />
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

const _stylesheet = StyleSheet.create((theme) => ({
  container: { paddingHorizontal: 16, paddingVertical: 8 },
  heading: {
    fontFamily: 'Outfit-SemiBold',
    fontSize: 16,
    color: theme.colors.TEXT_PRIMARY,
    marginBottom: 8,
    marginLeft: 4,
  },
  list: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.colors.LINE,
    backgroundColor: theme.colors.SURFACE_ALT,
    overflow: 'hidden',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, minHeight: 60 },
  rowDivider: { borderTopWidth: 1, borderTopColor: theme.colors.LINE },
  iconChip: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: theme.colors.LIME_TINT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontFamily: 'Inter-SemiBold', fontSize: 15, color: theme.colors.TEXT_PRIMARY },
  sub: { fontFamily: 'Inter-Regular', fontSize: 13, color: theme.colors.LABEL, marginTop: 1 },
}));
