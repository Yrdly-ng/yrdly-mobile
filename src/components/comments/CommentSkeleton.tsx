import React, { useEffect, useState } from 'react';
import { Animated, View } from 'react-native';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';

const WIDTHS = [
  ['38%', '82%'],
  ['30%', '64%'],
  ['44%', '90%'],
  ['26%', '55%'],
  ['34%', '74%'],
] as const;

/** Placeholder rows shaped like comments, shown while a thread loads. */
export function CommentSkeleton({ rows = 5 }: { rows?: number }) {
  const { theme } = useUnistyles();
  const [pulse] = useState(() => new Animated.Value(0.45));

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 650, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.45, duration: 650, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const fill = { backgroundColor: theme.colors.SKELETON };
  return (
    <Animated.View style={{ opacity: pulse, paddingTop: 8 }} accessibilityLabel="Loading comments">
      {WIDTHS.slice(0, rows).map(([name, text], index) => (
        <View key={index} style={styles.row}>
          <View style={[styles.avatar, fill]} />
          <View style={styles.lines}>
            <View style={[styles.line, fill, { width: name }]} />
            <View style={[styles.line, styles.text, fill, { width: text }]} />
          </View>
        </View>
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create(() => ({
  row: { flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 12 },
  avatar: { width: 34, height: 34, borderRadius: 17 },
  lines: { flex: 1, marginLeft: 11, justifyContent: 'center' },
  line: { height: 10, borderRadius: 5 },
  text: { height: 12, marginTop: 8 },
}));
