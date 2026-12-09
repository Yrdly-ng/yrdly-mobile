import React from 'react';
import {
  Alert,
  Pressable,
  StyleSheet as RNStyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { StyleSheet, useUnistyles, UnistylesRuntime } from 'react-native-unistyles';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  SlideInDown,
  SlideOutDown,
} from 'react-native-reanimated';
import {
  CalendarBlank,
  Camera,
  Image as ImageIcon,
  PencilSimple,
  Storefront,
  VideoCamera,
  WarningCircle,
  X,
} from 'phosphor-react-native';
import { useAuth } from '@/hooks/use-supabase-auth';

export type CreateRoute = string;

interface Props {
  visible: boolean;
  onClose: () => void;
  onSelect: (route: CreateRoute) => void;
}

const NEEDS_PHONE = new Set(['/create-for-sale', '/create-event']);

/**
 * The sheet behind the Post button. Posting is the everyday action, so it gets
 * the wide card with one-tap Photo / Video / Camera; listing, event and alert
 * sit underneath as colour-coded tiles.
 */
export function CreateSheet({ visible, onClose, onSelect }: Props) {
  const { theme } = useUnistyles();
  const insets = useSafeAreaInsets();
  const { profile } = useAuth();
  if (!visible) return null;

  const go = (route: CreateRoute) => {
    const path = route.split('?')[0];
    if (!profile?.phone_verified && NEEDS_PHONE.has(path)) {
      Alert.alert('Verify your phone first', 'Listings and events need a verified phone number.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Verify now', onPress: () => onSelect('/verify-phone') },
      ]);
      return;
    }
    onSelect(route);
  };

  const tiles = [
    {
      id: 'listing',
      title: 'Listing',
      desc: 'Sell or give away',
      icon: Storefront,
      tint: theme.colors.GOLD,
      route: '/create-for-sale',
    },
    {
      id: 'event',
      title: 'Event',
      desc: 'Host a gathering',
      icon: CalendarBlank,
      tint: theme.colors.BLUE,
      route: '/create-event',
    },
    {
      id: 'alert',
      title: 'Alert',
      desc: 'Warn neighbours',
      icon: WarningCircle,
      tint: theme.colors.RED,
      route: '/create-alert',
    },
  ];

  const quick = [
    { id: 'photo', label: 'Photo', icon: ImageIcon },
    { id: 'video', label: 'Video', icon: VideoCamera },
    { id: 'camera', label: 'Camera', icon: Camera },
  ];

  return (
    <Animated.View
      entering={FadeIn.duration(180)}
      exiting={FadeOut.duration(180)}
      style={RNStyleSheet.absoluteFill}
      accessibilityViewIsModal
    >
      <BlurView
        intensity={40}
        tint={UnistylesRuntime.themeName === 'dark' ? 'dark' : 'light'}
        style={RNStyleSheet.absoluteFill}
      >
        <Pressable
          style={[RNStyleSheet.absoluteFill, styles.scrim]}
          onPress={onClose}
          accessibilityLabel="Close create menu"
        />
      </BlurView>

      <Animated.View
        // A plain ease-out slide: a spring overshoots and the sheet visibly bounces.
        entering={SlideInDown.duration(280).easing(Easing.out(Easing.cubic))}
        exiting={SlideOutDown.duration(180)}
        style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 12 }]}
      >
        <View style={styles.grabber} />
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Create</Text>
            <Text style={styles.subtitle}>Share something with your neighbourhood</Text>
          </View>
          <TouchableOpacity
            onPress={onClose}
            style={styles.close}
            accessibilityRole="button"
            accessibilityLabel="Close"
          >
            <X size={18} color={theme.colors.TEXT_PRIMARY} weight="bold" />
          </TouchableOpacity>
        </View>

        <Animated.View entering={FadeInDown.delay(60).duration(240)}>
          <View style={styles.postCard}>
            <Pressable
              onPress={() => go('/create-post')}
              style={({ pressed }) => [styles.postTop, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Create a post"
            >
              <View style={styles.postIcon}>
                <PencilSimple size={22} color="#06210F" weight="bold" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.postTitle}>Post</Text>
                <Text style={styles.postDesc}>News, photos, questions or recommendations</Text>
              </View>
            </Pressable>
            <View style={styles.quickRow}>
              {quick.map((q) => (
                <TouchableOpacity
                  key={q.id}
                  onPress={() => go(`/create-post?attach=${q.id}`)}
                  style={styles.quickBtn}
                  accessibilityRole="button"
                  accessibilityLabel={`Post with ${q.label.toLowerCase()}`}
                >
                  <q.icon size={18} color={theme.colors.ACTION} weight="bold" />
                  <Text style={styles.quickText}>{q.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </Animated.View>

        <View style={styles.grid}>
          {tiles.map((t, i) => (
            <Animated.View
              key={t.id}
              entering={FadeInDown.delay(110 + i * 50).duration(240)}
              style={{ flex: 1 }}
            >
              <Pressable
                onPress={() => go(t.route)}
                style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={`Create ${t.title.toLowerCase()}`}
              >
                <View style={[styles.tileIcon, { backgroundColor: t.tint + '22' }]}>
                  <t.icon size={22} color={t.tint} weight="fill" />
                </View>
                <Text style={styles.tileTitle}>{t.title}</Text>
                <Text style={styles.tileDesc} numberOfLines={2}>
                  {t.desc}
                </Text>
              </Pressable>
            </Animated.View>
          ))}
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create((theme) => ({
  scrim: { backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 18,
    paddingTop: 10,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: theme.colors.SURFACE_ALT,
    borderTopWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    gap: 14,
  },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.colors.LABEL,
    opacity: 0.6,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 2 },
  title: { fontFamily: 'Outfit-Bold', fontSize: 24, color: theme.colors.TEXT_PRIMARY },
  subtitle: { fontFamily: 'Inter-Regular', fontSize: 13, color: theme.colors.MUTED, marginTop: 2 },
  close: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.SURFACE,
  },
  postCard: {
    borderRadius: 22,
    padding: 16,
    gap: 14,
    backgroundColor: theme.colors.LIME_TINT,
    borderWidth: 1,
    borderColor: 'rgba(130,219,126,0.28)',
  },
  postTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  postIcon: {
    width: 46,
    height: 46,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.G,
  },
  postTitle: { fontFamily: 'Outfit-Bold', fontSize: 18, color: theme.colors.TEXT_PRIMARY },
  postDesc: { fontFamily: 'Inter-Regular', fontSize: 13, color: theme.colors.MUTED, marginTop: 2 },
  quickRow: { flexDirection: 'row', gap: 8 },
  quickBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: theme.colors.DARK,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
  },
  quickText: { fontFamily: 'Inter-SemiBold', fontSize: 13, color: theme.colors.TEXT_PRIMARY },
  grid: { flexDirection: 'row', gap: 10 },
  tile: {
    borderRadius: 20,
    padding: 14,
    minHeight: 128,
    backgroundColor: theme.colors.SURFACE,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
  },
  tileIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  tileTitle: { fontFamily: 'Outfit-Bold', fontSize: 15, color: theme.colors.TEXT_PRIMARY },
  tileDesc: {
    fontFamily: 'Inter-Regular',
    fontSize: 12,
    color: theme.colors.MUTED,
    marginTop: 3,
    lineHeight: 16,
  },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
}));
