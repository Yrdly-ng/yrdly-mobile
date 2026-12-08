import React from 'react';
import { Pressable, Text, View } from 'react-native';
import type { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { PencilSimple } from 'phosphor-react-native';
import * as Haptics from 'expo-haptics';
import { NavigationSurface } from './NavigationSurface';
import { useAppTheme } from '../../context/ThemeContext';

type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];

/** Height of the pill and the Post circle. */
export const FLOATING_TAB_BAR_HEIGHT = 64;
/** Space between the pill and the bottom edge (or the home indicator). */
const MIN_BOTTOM_GAP = 12;
/** Space left between the last item of a list and the top of the pill. */
const CONTENT_GAP = 16;

/** Tabs in the pill, in order. Post is its own button; other routes are not tabs. */
const PILL_TABS = ['index', 'catalog', 'messages', 'profile'] as const;

function useBottomGap() {
  const insets = useSafeAreaInsets();
  return Math.max(insets.bottom, MIN_BOTTOM_GAP);
}

/**
 * Bottom padding for anything that scrolls on a tab screen, so its last item stops above
 * the floating bar instead of under it.
 */
export function useTabBarClearance() {
  return useBottomGap() + FLOATING_TAB_BAR_HEIGHT + CONTENT_GAP;
}

/**
 * The floating bar: a pill with Home, Explore, Messages and Profile, and a separate Post
 * button, which is the main thing we want neighbours to do. The pill is glass only on
 * iPhones that support it; elsewhere it is solid, so labels stay readable over photos and
 * Android does not pay for a live blur on every scroll frame.
 */
export function FloatingTabBar({ state, descriptors, navigation, onPost }: TabBarProps & { onPost: () => void }) {
  const { theme } = useUnistyles();
  const bottomGap = useBottomGap();

  const routes = PILL_TABS.map((name) => state.routes.find((route) => route.name === name)).filter(
    (route): route is (typeof state.routes)[number] => !!route
  );

  return (
    <View pointerEvents="box-none" style={[styles.row, { paddingBottom: bottomGap }]}>
      <NavigationSurface style={styles.pill}>
        <View accessibilityRole="tablist" style={styles.tabs}>
          {routes.map((route) => {
            const { options } = descriptors[route.key];
            const focused = state.routes[state.index]?.key === route.key;
            const label = typeof options.title === 'string' ? options.title : route.name;
            const color = focused ? theme.colors.ACTION : theme.colors.MUTED;
            const badge = options.tabBarBadge;

            const onPress = () => {
              const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
            };

            return (
              <Pressable
                key={route.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                accessibilityLabel={badge ? `${label}, ${badge} unread` : label}
                onPress={onPress}
                onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
                style={styles.tab}
              >
                {options.tabBarIcon?.({ focused, color, size: 24 })}
                <Text
                  numberOfLines={1}
                  style={[
                    styles.label,
                    {
                      color: focused ? theme.colors.ACTION : theme.colors.MUTED,
                      fontFamily: focused ? 'Inter-SemiBold' : 'Inter-Medium',
                    },
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </NavigationSurface>
      <PostButton onPress={onPost} />
    </View>
  );
}

function PostButton({ onPress }: { onPress: () => void }) {
  const { theme } = useUnistyles();
  const { isDarkMode } = useAppTheme();
  const scale = useSharedValue(1);
  const pressStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  // Dark mode: light green with dark text. Light mode: deep green with white text.
  // White on the dark-mode green is too faint for an 11pt label.
  const fill = isDarkMode ? theme.colors.ACTION : theme.colors.ACTION_FILL;
  const ink = isDarkMode ? '#062B12' : '#FFFFFF';

  return (
    // Same fill on the shadow layer: iOS then draws the shadow from a solid circle instead
    // of measuring the button's contents every frame.
    <Animated.View style={[styles.postShadow, { backgroundColor: fill }, pressStyle]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Post"
        accessibilityHint="Create a post, listing, event or alert"
        onPress={() => {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          onPress();
        }}
        onPressIn={() => scale.set(withSpring(0.92, { damping: 15, stiffness: 300 }))}
        onPressOut={() => scale.set(withSpring(1, { damping: 15, stiffness: 300 }))}
        style={[styles.post, { backgroundColor: fill }]}
      >
        <PencilSimple size={22} color={ink} weight="bold" />
        <Text style={[styles.postLabel, { color: ink }]}>Post</Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
  },
  pill: {
    flex: 1,
    height: FLOATING_TAB_BAR_HEIGHT,
    borderRadius: FLOATING_TAB_BAR_HEIGHT / 2,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    // Android draws this from the pill's outline; iOS glass carries its own depth.
    elevation: 8,
  },
  tabs: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  tab: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  label: {
    fontSize: 11,
  },
  postShadow: {
    borderRadius: FLOATING_TAB_BAR_HEIGHT / 2,
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  post: {
    width: FLOATING_TAB_BAR_HEIGHT,
    height: FLOATING_TAB_BAR_HEIGHT,
    borderRadius: FLOATING_TAB_BAR_HEIGHT / 2,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  postLabel: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 11,
  },
}));
