import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTabBarClearance } from '../navigation/FloatingTabBar';
import { ActivityIndicator, FlatList, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useUnistyles } from 'react-native-unistyles';
import { supabase } from '../../lib/supabase/supabase';
import { DiscoverUserCard } from './DiscoverUserCard';

type PeopleFilter = 'recommended' | 'all' | 'neighbors' | 'mutuals';

interface DiscoverablePerson {
  id: string;
  name: string;
  avatar_url?: string;
  username?: string | null;
  phone_verified?: boolean;
  distance_band?: string;
}

const PAGE_SIZE = 20;

export function PeopleDirectory({ searchQuery }: { searchQuery: string }) {
  const tabClearance = useTabBarClearance();
  const { theme } = useUnistyles();
  const router = useRouter();
  const [filter, setFilter] = useState<PeopleFilter>('recommended');
  const [people, setPeople] = useState<DiscoverablePerson[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const requestId = useRef(0);
  const query = searchQuery.trim();

  const fetchPage = useCallback(async (nextPage: number, append: boolean) => {
    if (query.length < 2 && filter !== 'recommended') return;
    const request = ++requestId.current;
    setLoading(true);
    setError('');
    try {
      const { data, error: searchError } = filter === 'recommended'
        ? await supabase.rpc('recommended_people', {
            p_search: query.length >= 2 ? query : null,
            p_limit: PAGE_SIZE,
            p_offset: nextPage * PAGE_SIZE,
          })
        : await supabase.rpc('search_discoverable_people', {
            p_search: query,
            p_filter: filter,
            p_limit: PAGE_SIZE,
            p_offset: nextPage * PAGE_SIZE,
          });
      if (request !== requestId.current) return;
      if (searchError) throw searchError;
      const rows = ((data || []) as Array<DiscoverablePerson & { avatar_url?: string | null }>).map((person) => ({
        ...person,
        avatar_url: person.avatar_url ?? undefined,
      }));
      setPeople((current) => append ? [...current, ...rows] : rows);
      setPage(nextPage);
      setHasMore(rows.length === PAGE_SIZE);
    } catch (caught: any) {
      if (request === requestId.current) {
        setError(caught?.message || 'People search is temporarily unavailable.');
        if (!append) setPeople([]);
      }
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, [query, filter]);

  useEffect(() => {
    requestId.current += 1;
    if (query.length < 2 && filter !== 'recommended') {
      setPeople([]);
      setHasMore(false);
      setLoading(false);
      setError('');
      return;
    }
    const timer = setTimeout(() => void fetchPage(0, false), 250);
    return () => {
      clearTimeout(timer);
      requestId.current += 1;
    };
  }, [query, filter, fetchPage]);

  const loadMore = useCallback(() => {
    if (!loading && hasMore) void fetchPage(page + 1, true);
  }, [fetchPage, hasMore, loading, page]);

  const filters: { key: PeopleFilter; label: string }[] = [
    { key: 'recommended', label: 'Recommended' },
    { key: 'all', label: 'All People' },
    { key: 'neighbors', label: 'My Area' },
    { key: 'mutuals', label: 'Mutual Connections' },
  ];

  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 10 }}>
        {filters.map((item) => {
          const active = filter === item.key;
          return (
            <TouchableOpacity
              key={item.key}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => setFilter(item.key)}
              style={{
                minHeight: 36,
                justifyContent: 'center',
                paddingHorizontal: 13,
                borderRadius: 18,
                backgroundColor: active ? theme.colors.G : theme.colors.SURFACE,
                borderWidth: active ? 0 : 1,
                borderColor: theme.colors.GLASS_BORDER,
              }}
            >
              <Text style={{ color: active ? '#000' : theme.colors.TEXT_SECONDARY, fontSize: 12, fontFamily: 'Inter-SemiBold' }}>
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {loading && people.length === 0 ? (
        <View style={{ padding: 32, alignItems: 'center' }}>
          <ActivityIndicator color={theme.colors.ACTION} size="large" />
        </View>
      ) : query.length < 2 && filter !== 'recommended' ? (
        <View style={{ paddingHorizontal: 24, paddingVertical: 42, alignItems: 'center' }}>
          <Text style={{ color: theme.colors.TEXT_PRIMARY, fontFamily: 'Inter-SemiBold', fontSize: 16 }}>
            Find people on YRDLY
          </Text>
          <Text style={{ color: theme.colors.LABEL, fontSize: 13, textAlign: 'center', marginTop: 8, lineHeight: 19 }}>
            Search by name or username. Results only include people who allow discovery.
          </Text>
        </View>
      ) : error && people.length === 0 ? (
        <View style={{ padding: 24, alignItems: 'center' }}>
          <Text accessibilityRole="alert" style={{ color: '#EF4444', textAlign: 'center' }}>{error}</Text>
          <TouchableOpacity onPress={() => void fetchPage(0, false)} style={{ padding: 12 }}>
            <Text style={{ color: theme.colors.ACTION, fontFamily: 'Inter-SemiBold' }}>Try again</Text>
          </TouchableOpacity>
        </View>
      ) : people.length === 0 ? (
        <View style={{ paddingHorizontal: 24, paddingVertical: 42, alignItems: 'center' }}>
          <Text style={{ color: theme.colors.TEXT_PRIMARY, fontFamily: 'Inter-SemiBold', fontSize: 16 }}>
            No people found
          </Text>
          <Text style={{ color: theme.colors.LABEL, fontSize: 13, textAlign: 'center', marginTop: 8 }}>
            {filter === 'neighbors' ? 'Set your home state, LGA and ward in your profile to find people in your area.' : 'Try another name or username.'}
          </Text>
        </View>
      ) : (
        <FlatList
          data={people}
          keyExtractor={(person) => person.id}
          renderItem={({ item }) => (
            <DiscoverUserCard
              user={item}
              context={filter === 'mutuals' ? 'mutual' : 'neighbor'}
              onPress={() => router.push(`/profile/${item.id}` as any)}
            />
          )}
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: tabClearance }}
          ListFooterComponent={
            loading ? <ActivityIndicator color={theme.colors.ACTION} style={{ marginVertical: 18 }} /> : null
          }
        />
      )}
    </View>
  );
}
