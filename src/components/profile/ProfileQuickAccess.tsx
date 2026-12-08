import React from 'react';
import { ScrollView, Text, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialCommunityIcons, Ionicons, Feather } from '@expo/vector-icons';
import { useUnistyles, StyleSheet } from 'react-native-unistyles';
import * as Haptics from 'expo-haptics';

export interface ProfileQuickAccessProps {
  /**
   * Callback invoked when "Business" is tapped.
   * Handles business existence checks, phone verification, and routing.
   */
  onManageStore: () => void;
}

/**
 * "Your activity" as one swipeable row of labelled chips, so the profile reaches
 * your posts straight away (like Instagram's highlights row) instead of a long list.
 */
export default function ProfileQuickAccess({ onManageStore }: ProfileQuickAccessProps) {
  const { theme } = useUnistyles();
  const styles = _stylesheet;
  const router = useRouter();

  const items = [
    {
      key: 'tickets',
      label: 'Tickets',
      hint: "Events you're going to",
      icon: (color: string) => <MaterialCommunityIcons name="ticket-outline" size={16} color={color} />,
      onPress: () => router.push('/tickets'),
    },
    {
      key: 'bookings',
      label: 'Bookings',
      hint: 'Appointments with local businesses',
      icon: (color: string) => <Ionicons name="calendar-outline" size={16} color={color} />,
      onPress: () => router.push('/bookings' as any),
    },
    {
      key: 'listings',
      label: 'Listings',
      hint: "Things you're selling or giving away",
      icon: (color: string) => <Feather name="shopping-bag" size={15} color={color} />,
      onPress: () => router.push('/my-listings' as any),
    },
    {
      key: 'orders',
      label: 'Orders',
      hint: 'Purchases, sales and payouts',
      icon: (color: string) => <Feather name="file-text" size={15} color={color} />,
      onPress: () => router.push('/transactions' as any),
    },
    {
      key: 'events',
      label: 'Hosting',
      hint: 'Events you organise',
      icon: (color: string) => <Ionicons name="megaphone-outline" size={16} color={color} />,
      onPress: () => router.push('/my-events' as any),
    },
    {
      key: 'business',
      label: 'Business',
      hint: 'Profile, catalogue and bookings',
      icon: (color: string) => <Ionicons name="storefront-outline" size={16} color={color} />,
      onPress: onManageStore,
    },
  ];

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      accessibilityLabel="Your activity"
    >
      {items.map((item) => (
        <TouchableOpacity
          key={item.key}
          accessibilityRole="button"
          accessibilityLabel={item.label}
          accessibilityHint={item.hint}
          style={styles.chip}
          activeOpacity={0.75}
          onPress={() => {
            void Haptics.selectionAsync().catch(() => {});
            item.onPress();
          }}
        >
          {item.icon(theme.colors.ACTION)}
          <Text style={styles.label}>{item.label}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

const _stylesheet = StyleSheet.create((theme) => ({
  row: { paddingHorizontal: 20, gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: theme.colors.LINE,
    backgroundColor: theme.colors.SURFACE_ALT,
  },
  label: { fontFamily: 'Inter-SemiBold', fontSize: 13, color: theme.colors.TEXT_PRIMARY },
}));
