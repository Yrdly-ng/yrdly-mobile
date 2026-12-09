import React from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View, type ViewStyle } from 'react-native';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { Feather, Ionicons } from '@expo/vector-icons';

/**
 * Shared pieces for the create screens (post, listing, event, alert), so they
 * share one header, one progress style, one footer and one upload strip.
 */

export function CreateHeader({
  title,
  subtitle,
  onClose,
  closeIcon = 'x',
  right,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  closeIcon?: 'x' | 'chevron-left';
  right?: React.ReactNode;
}) {
  const { theme } = useUnistyles();
  return (
    <View style={styles.header}>
      <TouchableOpacity
        onPress={onClose}
        style={styles.iconBtn}
        accessibilityRole="button"
        accessibilityLabel={closeIcon === 'x' ? 'Close' : 'Back'}
      >
        <Feather name={closeIcon} size={20} color={theme.colors.TEXT_PRIMARY} />
      </TouchableOpacity>
      <View style={styles.headerCenter}>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {title}
        </Text>
        {!!subtitle && (
          <Text style={styles.headerSub} numberOfLines={1}>
            {subtitle}
          </Text>
        )}
      </View>
      {right ?? <View style={styles.iconSpacer} />}
    </View>
  );
}

/** Segmented step indicator with the step names underneath. */
export function StepProgress({ steps, current }: { steps: readonly string[]; current: number }) {
  return (
    <View
      style={styles.steps}
      accessibilityLabel={`Step ${current + 1} of ${steps.length}: ${steps[current]}`}
    >
      <View style={styles.stepBars}>
        {steps.map((s, i) => (
          <View key={s} style={[styles.stepBar, i <= current && styles.stepBarOn]} />
        ))}
      </View>
      <View style={styles.stepBars}>
        {steps.map((s, i) => (
          <Text
            key={s}
            numberOfLines={1}
            style={[
              styles.stepName,
              i === current && styles.stepNameOn,
              i < current && styles.stepNameDone,
            ]}
          >
            {s}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** Upload / publish status, docked under the header instead of in the content. */
export function PublishStrip({
  text,
  percent,
  onStop,
}: {
  text: string;
  percent?: number;
  onStop?: () => void;
}) {
  return (
    <View style={styles.strip} accessibilityLiveRegion="polite">
      <View style={[styles.stripFill, { width: `${Math.max(4, Math.min(100, percent ?? 4))}%` }]} />
      <ActivityIndicator size="small" />
      <Text style={styles.stripText} numberOfLines={1}>
        {text}
      </Text>
      {onStop && (
        <TouchableOpacity onPress={onStop} accessibilityRole="button" hitSlop={10}>
          <Text style={styles.stripAction}>Stop</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

export function CreateFooter({
  primary,
  onPrimary,
  disabled,
  loading,
  secondary,
  onSecondary,
  tint,
  bottomInset,
  note,
}: {
  primary: string;
  onPrimary: () => void;
  disabled?: boolean;
  loading?: boolean;
  secondary?: string;
  onSecondary?: () => void;
  tint?: string;
  bottomInset: number;
  note?: string;
}) {
  const { theme } = useUnistyles();
  const fill = tint ?? theme.colors.G;
  return (
    <View style={[styles.footer, { paddingBottom: Math.max(bottomInset, 14) }]}>
      {!!note && <Text style={styles.footerNote}>{note}</Text>}
      <View style={styles.footerRow}>
        {secondary && onSecondary && (
          <TouchableOpacity
            onPress={onSecondary}
            style={styles.secondaryBtn}
            accessibilityRole="button"
          >
            <Text style={styles.secondaryText}>{secondary}</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          onPress={onPrimary}
          disabled={disabled || loading}
          accessibilityRole="button"
          accessibilityState={{ disabled: !!(disabled || loading) }}
          style={[styles.primaryBtn, { backgroundColor: disabled ? theme.colors.SURFACE : fill }]}
        >
          {loading ? (
            <ActivityIndicator color="#06210F" />
          ) : (
            <Text style={[styles.primaryText, disabled && { color: theme.colors.LABEL }]}>
              {primary}
            </Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}

export function Section({
  title,
  hint,
  children,
  style,
  right,
}: {
  title?: string;
  hint?: string;
  children: React.ReactNode;
  style?: ViewStyle;
  right?: React.ReactNode;
}) {
  return (
    <View style={[styles.section, style]}>
      {(title || right) && (
        <View style={styles.sectionHead}>
          {!!title && <Text style={styles.sectionTitle}>{title}</Text>}
          {right}
        </View>
      )}
      {!!hint && <Text style={styles.sectionHint}>{hint}</Text>}
      {children}
    </View>
  );
}

/** Large selectable option with an icon, used for alert severity and type. */
export function ChoiceCard({
  label,
  desc,
  icon,
  tint,
  selected,
  onPress,
}: {
  label: string;
  desc?: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  tint: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { theme } = useUnistyles();
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      style={[
        styles.choice,
        selected && { borderColor: tint, borderWidth: 2, backgroundColor: tint + '1F' },
      ]}
    >
      {selected && (
        <View style={[styles.choiceCheck, { backgroundColor: tint }]}>
          <Feather name="check" size={11} color="#fff" />
        </View>
      )}
      <View style={[styles.choiceIcon, { backgroundColor: tint + '26' }]}>
        <Ionicons name={icon} size={18} color={tint} />
      </View>
      <Text style={[styles.choiceLabel, { color: theme.colors.TEXT_PRIMARY }]}>{label}</Text>
      {!!desc && <Text style={styles.choiceDesc}>{desc}</Text>}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create((theme) => ({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.SURFACE,
  },
  iconSpacer: { width: 38 },
  headerCenter: { flex: 1, alignItems: 'center' },
  headerTitle: { fontFamily: 'Outfit-Bold', fontSize: 17, color: theme.colors.TEXT_PRIMARY },
  headerSub: { fontFamily: 'Inter-Regular', fontSize: 12, color: theme.colors.MUTED, marginTop: 1 },
  steps: { paddingHorizontal: 20, paddingTop: 2, paddingBottom: 10, gap: 6 },
  stepBars: { flexDirection: 'row', gap: 6 },
  stepBar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: theme.colors.SURFACE },
  stepBarOn: { backgroundColor: theme.colors.G },
  stepName: { flex: 1, fontFamily: 'Inter-Medium', fontSize: 11, color: theme.colors.LABEL },
  stepNameOn: { color: theme.colors.TEXT_PRIMARY, fontFamily: 'Inter-SemiBold' },
  stepNameDone: { color: theme.colors.ACTION },
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 14,
    height: 40,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: theme.colors.SURFACE,
  },
  stripFill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: theme.colors.LIME_TINT,
  },
  stripText: {
    flex: 1,
    fontFamily: 'Inter-Medium',
    fontSize: 13,
    color: theme.colors.TEXT_PRIMARY,
  },
  stripAction: { fontFamily: 'Inter-SemiBold', fontSize: 13, color: theme.colors.ACTION },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: theme.colors.GLASS_BORDER,
    backgroundColor: theme.colors.DARK,
    gap: 8,
  },
  footerNote: {
    fontFamily: 'Inter-Regular',
    fontSize: 12,
    color: theme.colors.MUTED,
    textAlign: 'center',
  },
  footerRow: { flexDirection: 'row', gap: 10 },
  secondaryBtn: {
    height: 52,
    paddingHorizontal: 22,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.SURFACE,
  },
  secondaryText: { fontFamily: 'Outfit-Bold', fontSize: 15, color: theme.colors.TEXT_PRIMARY },
  primaryBtn: {
    flex: 1,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { fontFamily: 'Outfit-Bold', fontSize: 16, color: '#06210F' },
  section: {
    borderRadius: 22,
    padding: 16,
    backgroundColor: theme.colors.SURFACE,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    gap: 10,
  },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontFamily: 'Outfit-Bold', fontSize: 15, color: theme.colors.TEXT_PRIMARY },
  sectionHint: {
    fontFamily: 'Inter-Regular',
    fontSize: 12,
    color: theme.colors.MUTED,
    marginTop: -4,
  },
  choice: {
    flex: 1,
    padding: 12,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: theme.colors.GLASS_BORDER,
    gap: 6,
  },
  choiceCheck: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceLabel: { fontFamily: 'Outfit-Bold', fontSize: 14 },
  choiceDesc: {
    fontFamily: 'Inter-Regular',
    fontSize: 11,
    color: theme.colors.MUTED,
    lineHeight: 15,
  },
}));
