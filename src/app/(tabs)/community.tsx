import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { useRouter } from 'expo-router';
import { ArrowLeft, Storefront, UsersThree, Users, MagnifyingGlass } from 'phosphor-react-native';
import { DiscoverPeopleSection } from '@/components/people/DiscoverPeopleSection';
import { CommunitiesContent } from '@/components/communities/CommunitiesContent';
import { BusinessImage } from '@/components/businesses/BusinessImage';
import { supabase } from '@/lib/supabase/supabase';

type Section = 'people' | 'businesses' | 'groups';
type BusinessRow = {
  id: string;
  name: string;
  category?: string | null;
  description?: string | null;
  cover_image?: string | null;
  image_urls?: string[] | null;
  logo_url?: string | null;
  logo?: string | null;
  state?: string | null;
  lga?: string | null;
};

export default function CommunityTab() {
  const { theme } = useUnistyles();
  const router = useRouter();
  const [section, setSection] = useState<Section>('people');
  const [businesses, setBusinesses] = useState<BusinessRow[]>([]);
  const [businessSearch, setBusinessSearch] = useState('');
  const [peopleSearch, setPeopleSearch] = useState('');
  const [loadingBusinesses, setLoadingBusinesses] = useState(false);
  const [businessError, setBusinessError] = useState('');

  useEffect(() => {
    if (section !== 'businesses') return;
    let active = true;
    setLoadingBusinesses(true);
    setBusinessError('');
    void (async () => {
      try {
        const { data, error } = await supabase
          .from('businesses')
          .select('id,name,category,description,cover_image,image_urls,logo_url,logo,state,lga')
          .eq('is_active', true)
          .eq('moderation_status', 'approved')
          .order('created_at', { ascending: false })
          .limit(40);
        if (!active) return;
        if (error) setBusinessError('We could not load businesses. Please try again.');
        else setBusinesses((data || []) as BusinessRow[]);
      } catch {
        if (active) setBusinessError('We could not load businesses. Please try again.');
      } finally {
        if (active) setLoadingBusinesses(false);
      }
    })();
    return () => { active = false; };
  }, [section]);

  const visibleBusinesses = useMemo(() => {
    const query = businessSearch.trim().toLowerCase();
    if (!query) return businesses;
    return businesses.filter((item) =>
      [item.name, item.category, item.description, item.state, item.lga]
        .some((value) => value?.toLowerCase().includes(query))
    );
  }, [businesses, businessSearch]);

  const sections: { key: Section; label: string; icon: typeof Users }[] = [
    { key: 'people', label: 'People', icon: Users },
    { key: 'businesses', label: 'Businesses', icon: Storefront },
    { key: 'groups', label: 'Groups', icon: UsersThree },
  ];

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
          <Text style={[styles.eyebrow, { color: theme.colors.G }]}>YRDLY NETWORK</Text>
          <Text style={[styles.title, { color: theme.colors.TEXT_PRIMARY }]}>Community</Text>
          <Text style={[styles.subtitle, { color: theme.colors.TEXT_SECONDARY }]}>
            Discover people, businesses and communities across YRDLY.
          </Text>
        </View>
      </View>
      <View style={[styles.tabs, { backgroundColor: theme.colors.SURFACE, borderColor: theme.colors.GLASS_BORDER }]}>
        {sections.map(({ key, label, icon: Icon }) => {
          const active = section === key;
          return (
            <TouchableOpacity
              key={key}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => setSection(key)}
              style={[styles.tab, active && { backgroundColor: theme.colors.G }]}
            >
              <Icon size={17} color={active ? theme.colors.DARK : theme.colors.TEXT_SECONDARY} weight="bold" />
              <Text style={[styles.tabText, { color: active ? theme.colors.DARK : theme.colors.TEXT_SECONDARY }]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={{ flex: 1, display: section === 'people' ? 'flex' : 'none' }}>
        <View style={[styles.search, { backgroundColor: theme.colors.SURFACE, borderColor: theme.colors.GLASS_BORDER }]}>
          <MagnifyingGlass size={18} color={theme.colors.TEXT_SECONDARY} />
          <TextInput
            value={peopleSearch}
            onChangeText={setPeopleSearch}
            placeholder="Search names or usernames"
            placeholderTextColor={theme.colors.LABEL}
            style={[styles.searchInput, { color: theme.colors.TEXT_PRIMARY }]}
            accessibilityLabel="Search people"
          />
        </View>
        <DiscoverPeopleSection search={peopleSearch} initialMode="nearby" />
      </View>

      {section === 'groups' && <View style={{ flex: 1 }}><CommunitiesContent /></View>}

      {section === 'businesses' && (
        <View style={{ flex: 1 }}>
          <View style={[styles.search, { backgroundColor: theme.colors.SURFACE, borderColor: theme.colors.GLASS_BORDER }]}>
            <MagnifyingGlass size={18} color={theme.colors.TEXT_SECONDARY} />
            <TextInput
              value={businessSearch}
              onChangeText={setBusinessSearch}
              placeholder="Search businesses and owners"
              placeholderTextColor={theme.colors.LABEL}
              style={[styles.searchInput, { color: theme.colors.TEXT_PRIMARY }]}
              accessibilityLabel="Search businesses"
            />
          </View>
          {loadingBusinesses ? (
            <ActivityIndicator color={theme.colors.G} style={{ marginTop: 36 }} />
          ) : businessError ? (
            <Text style={[styles.empty, { color: theme.colors.TEXT_SECONDARY }]}>{businessError}</Text>
          ) : (
            <FlatList
              data={visibleBusinesses}
              keyExtractor={(item) => item.id}
              contentContainerStyle={{ paddingBottom: 120, gap: 12 }}
              ListEmptyComponent={<Text style={[styles.empty, { color: theme.colors.TEXT_SECONDARY }]}>No businesses found. Try another search.</Text>}
              renderItem={({ item }) => (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`View ${item.name}`}
                  onPress={() => router.push(`/businesses/${item.id}` as any)}
                  style={[styles.businessCard, { backgroundColor: theme.colors.SURFACE, borderColor: theme.colors.GLASS_BORDER }]}
                >
                  <BusinessImage
                    uri={item.cover_image || item.image_urls?.[0] || item.logo_url || item.logo}
                    style={styles.businessImage}
                    contentFit="cover"
                  />
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={[styles.category, { color: theme.colors.G }]}>{item.category || 'Local business'}</Text>
                    <Text style={[styles.businessName, { color: theme.colors.TEXT_PRIMARY }]} numberOfLines={2}>{item.name}</Text>
                    {!!item.description && <Text style={[styles.description, { color: theme.colors.TEXT_SECONDARY }]} numberOfLines={2}>{item.description}</Text>}
                    <Text style={[styles.description, { color: theme.colors.TEXT_SECONDARY }]}>{[item.lga, item.state].filter(Boolean).join(', ')}</Text>
                  </View>
                </TouchableOpacity>
              )}
            />
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  screen: { flex: 1, paddingHorizontal: 16, paddingTop: 16 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingBottom: 16 },
  backButton: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.SURFACE, borderWidth: 1, borderColor: theme.colors.GLASS_BORDER, marginTop: 2 },
  eyebrow: { fontSize: 10, fontFamily: 'Inter-Bold', letterSpacing: 1.6 },
  title: { fontSize: 28, fontFamily: 'Outfit-Bold' },
  subtitle: { fontSize: 13, lineHeight: 19, fontFamily: 'Inter-Regular' },
  tabs: { flexDirection: 'row', padding: 4, borderRadius: 16, borderWidth: 1, gap: 4, marginBottom: 14 },
  tab: { flex: 1, minHeight: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 5, paddingHorizontal: 4 },
  tabText: { fontSize: 11, fontFamily: 'Inter-SemiBold' },
  search: { minHeight: 46, borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  searchInput: { flex: 1, fontFamily: 'Inter-Regular', fontSize: 14 },
  businessCard: { borderRadius: 16, borderWidth: 1, padding: 10, flexDirection: 'row', gap: 12, alignItems: 'center' },
  businessImage: { width: 88, height: 88, borderRadius: 12, backgroundColor: theme.colors.SURFACE_ALT },
  category: { fontSize: 10, fontFamily: 'Inter-SemiBold', textTransform: 'uppercase' },
  businessName: { fontSize: 15, fontFamily: 'Outfit-SemiBold' },
  description: { fontSize: 11, fontFamily: 'Inter-Regular' },
  empty: { textAlign: 'center', padding: 24, fontSize: 13, fontFamily: 'Inter-Regular' },
}));
