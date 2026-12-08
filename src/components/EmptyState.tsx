import React, { useEffect } from 'react';
import { Text, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { StyleSheet } from 'react-native-unistyles';
import * as Haptics from 'expo-haptics';

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  body?: string;
  action?: { label: string; onPress: () => void };
  style?: StyleProp<ViewStyle>;
}

/**
 * One empty state for every list. The icon floats inside two slow rings with a
 * few drifting dots, so an empty screen still feels alive. It has one sentence
 * that says what would be here and at most one action that fills it.
 */
export default function EmptyState({ icon, title, body, action, style }: EmptyStateProps) {
  const reduceMotion = useReducedMotion();
  const spin = useSharedValue(0);
  const float = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) return;
    spin.value = withRepeat(withTiming(1, { duration: 14000, easing: Easing.linear }), -1, false);
    float.value = withRepeat(withTiming(1, { duration: 2250, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [reduceMotion, spin, float]);

  const orbitStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value * 360}deg` }] }));
  const floatStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -5 * float.value }] }));

  return (
    <View style={style ? [styles.root, style] : styles.root}>
      {icon ? (
        <View style={styles.art} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View style={styles.ringOuter} />
          <View style={styles.ringInner} />
          <Animated.View style={[styles.orbit, orbitStyle]}>
            <View style={styles.dotBig} />
            <View style={styles.dotSmall} />
          </Animated.View>
          <Animated.View style={[styles.tile, floatStyle]}>{icon}</Animated.View>
        </View>
      ) : null}
      <Text style={styles.title}>{title}</Text>
      {body ? <Text style={styles.body}>{body}</Text> : null}
      {action ? (
        <TouchableOpacity
          style={styles.action}
          activeOpacity={0.85}
          accessibilityRole="button"
          onPress={() => {
            void Haptics.selectionAsync().catch(() => {});
            action.onPress();
          }}
        >
          <Text style={styles.actionText}>{action.label}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const ART = 112;

const styles = StyleSheet.create((theme) => ({
  root: { alignItems: 'center', paddingHorizontal: 28, paddingVertical: 48 },
  art: { width: ART, height: ART, alignItems: 'center', justifyContent: 'center', marginBottom: 22 },
  ringOuter: { position: 'absolute', width: ART, height: ART, borderRadius: ART / 2, borderWidth: 1, borderColor: theme.colors.ACTION, opacity: 0.14 },
  ringInner: { position: 'absolute', width: ART - 28, height: ART - 28, borderRadius: (ART - 28) / 2, borderWidth: 1, borderColor: theme.colors.ACTION, opacity: 0.22 },
  orbit: { position: 'absolute', width: ART, height: ART },
  dotBig: { position: 'absolute', top: -4, left: ART / 2 - 4, width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.ACTION, opacity: 0.75 },
  dotSmall: { position: 'absolute', bottom: ART * 0.18, left: ART * 0.04, width: 6, height: 6, borderRadius: 3, backgroundColor: theme.colors.ACTION, opacity: 0.45 },
  tile: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.LIME_TINT },
  title: { fontFamily: 'Outfit-Bold', fontSize: 18, color: theme.colors.TEXT_PRIMARY, textAlign: 'center' },
  body: { fontFamily: 'Inter', fontSize: 14, lineHeight: 21, color: theme.colors.MUTED, textAlign: 'center', marginTop: 6, maxWidth: 290 },
  action: { marginTop: 20, height: 44, paddingHorizontal: 22, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.ACTION_FILL },
  actionText: { fontFamily: 'Inter-SemiBold', fontSize: 14, color: '#FFFFFF' },
}));
