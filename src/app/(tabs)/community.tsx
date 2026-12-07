import React, { useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { useRouter } from 'expo-router';
import { ArrowLeft, MagnifyingGlass } from 'phosphor-react-native';
import { CommunityHub } from '@/components/communities/CommunityHub';

export default function CommunityTab() {
  const { theme } = useUnistyles();
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');

  return (
    <View style={[styles.screen, { backgroundColor: theme.colors.DARK }]}>
      <View style={styles.header}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Back to Explore"
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/(tabs)/catalog' as any);
          }}
          style={styles.backButton}
        >
          <ArrowLeft size={20} color={theme.colors.TEXT_PRIMARY} weight="bold" />
        </TouchableOpacity>
        <View style={{ flex: 1, gap: 5 }}>
          <Text style={[styles.eyebrow, { color: theme.colors.ACTION }]}>YRDLY NETWORK</Text>
          <Text style={[styles.title, { color: theme.colors.TEXT_PRIMARY }]}>Community</Text>
          <Text style={[styles.subtitle, { color: theme.colors.TEXT_SECONDARY }]}>
            Discover people, businesses and clubs across YRDLY.
          </Text>
        </View>
      </View>

      <View style={[styles.search, { backgroundColor: theme.colors.SURFACE, borderColor: theme.colors.GLASS_BORDER }]}>
        <MagnifyingGlass size={18} color={theme.colors.TEXT_SECONDARY} />
        <TextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Search people, businesses or clubs"
          placeholderTextColor={theme.colors.LABEL}
          style={[styles.searchInput, { color: theme.colors.TEXT_PRIMARY }]}
          accessibilityLabel="Search community"
          returnKeyType="search"
        />
      </View>

      <CommunityHub searchQuery={searchQuery} />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  screen: { flex: 1, paddingHorizontal: 16, paddingTop: 16 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingBottom: 12 },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.SURFACE,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
  },
  eyebrow: { fontFamily: 'Inter-SemiBold', fontSize: 10, letterSpacing: 1.5 },
  title: { fontFamily: 'Outfit-Bold', fontSize: 26 },
  subtitle: { fontFamily: 'Inter-Regular', fontSize: 12, lineHeight: 18 },
  search: {
    minHeight: 46,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginBottom: 4,
  },
  searchInput: { flex: 1, minHeight: 44, fontFamily: 'Inter-Regular', fontSize: 14 },
}));
