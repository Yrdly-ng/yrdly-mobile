import React, { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { LocationPicker } from '@/components/location/LocationPicker';

interface AreaFallbackProps {
  state: string;
  lga: string;
  /** Called with the chosen area only. Never carries coordinates. */
  onChange: (area: { state: string; lga: string }) => void;
}

/**
 * State / LGA selector used when address search is unavailable or the place
 * cannot be found. It only records the area; precise coordinates stay empty.
 */
export function AreaFallback({ state, lga, onChange }: AreaFallbackProps) {
  const { theme } = useUnistyles();
  const [open, setOpen] = useState(false);
  const summary = [lga, state].filter(Boolean).join(', ');

  return (
    <View style={styles.wrap}>
      <TouchableOpacity
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityLabel={open ? 'Hide area picker' : 'Choose area by State and LGA'}
      >
        <Text style={[styles.link, { color: theme.colors.ACTION }]}>
          {summary
            ? `Area: ${summary} · Change`
            : "Can't find the address? Choose State and LGA instead"}
        </Text>
      </TouchableOpacity>
      {open && (
        <LocationPicker
          value={{ state, lga }}
          onChange={(loc) => onChange({ state: loc.state, lga: loc.lga })}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 8, gap: 8 },
  link: { fontSize: 13, fontWeight: '600' },
});
