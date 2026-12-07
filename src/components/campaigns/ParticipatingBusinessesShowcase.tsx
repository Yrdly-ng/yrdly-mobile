import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useUnistyles } from 'react-native-unistyles';
import { WEB_APP_URL } from '@/lib/network/api';
import type { CampaignData, CampaignEntry } from '@/lib/campaigns/types';

export function ParticipatingBusinessesShowcase() {
  const router = useRouter();
  const { theme } = useUnistyles();
  const [entries, setEntries] = useState<CampaignEntry[]>([]);
  const [active, setActive] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetch(`${WEB_APP_URL}/api/campaigns/small-businesses`)
      .then((response) => response.ok ? response.json() : null)
      .then((data: CampaignData | null) => {
        if (!cancelled && Array.isArray(data?.snapshot?.entries)) setEntries(data.snapshot.entries);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (entries.length < 2) return;
    const timer = setInterval(() => setActive((value) => (value + 1) % entries.length), 6000);
    return () => clearInterval(timer);
  }, [entries.length]);

  if (!entries.length) return null;
  const entry = entries[active];
  const move = (delta: number) => setActive((value) => (value + delta + entries.length) % entries.length);
  const openBusiness = () => router.push(`/businesses/${entry.businessId}` as never);

  return (
    <View style={{ marginHorizontal: 16, marginTop: 12, marginBottom: 8, padding: 16, borderRadius: 20, backgroundColor: theme.colors.SURFACE, borderWidth: 1, borderColor: theme.colors.GLASS_BORDER }}>
      <Text style={{ color: theme.colors.ACTION, fontSize: 10, fontWeight: '800', letterSpacing: 1.4 }}>MEET THE BUSINESSES</Text>
      <Text style={{ color: theme.colors.TEXT_PRIMARY, fontSize: 18, fontWeight: '800', marginTop: 5, marginBottom: 12 }}>Local businesses worth discovering</Text>
      <TouchableOpacity onPress={openBusiness} accessibilityRole="link" accessibilityLabel={`Visit ${entry.name} business profile`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 66, height: 66, borderRadius: 14, overflow: 'hidden', backgroundColor: theme.colors.SURFACE_ALT, alignItems: 'center', justifyContent: 'center' }}>
          {entry.logoUrl ? <Image source={{ uri: entry.logoUrl }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <Text style={{ color: theme.colors.ACTION, fontSize: 25, fontWeight: '800' }}>{entry.name.slice(0,1)}</Text>}
        </View>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ color: theme.colors.TEXT_PRIMARY, fontSize: 16, fontWeight: '800' }}>{entry.name}</Text>
          <Text style={{ color: theme.colors.LABEL, fontSize: 12, marginTop: 4 }}>Explore products and shop this business</Text>
          <Text style={{ color: theme.colors.ACTION, fontSize: 12, fontWeight: '700', marginTop: 7 }}>Visit business ↗</Text>
        </View>
      </TouchableOpacity>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 }}>
        <Text style={{ color: theme.colors.MUTED, fontSize: 11 }}>{active + 1} / {entries.length} · Participating businesses</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Previous business" onPress={() => move(-1)} style={{ width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: theme.colors.GLASS_BORDER, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: theme.colors.TEXT_PRIMARY }}>‹</Text></TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Next business" onPress={() => move(1)} style={{ width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: theme.colors.GLASS_BORDER, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: theme.colors.TEXT_PRIMARY }}>›</Text></TouchableOpacity>
        </View>
      </View>
    </View>
  );
}
