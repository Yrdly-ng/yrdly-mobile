import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';
import { useFocusEffect, useRouter } from 'expo-router';
import { Feather, Ionicons } from '@expo/vector-icons';
import { api } from '../../lib/network/api';

type Reward = { reward_type: string; network?: string | null; data_size_mb?: number | null; value_kobo?: number | null; winner_count: number };
type Challenge = { id: string; slug?: string | null; title: string; prompt: string; starts_at: string; ends_at: string; status: string; participant_count: number; reward?: Reward | null };

function countdown(startsAt: string, endsAt: string, now: number) {
  const start = Date.parse(startsAt);
  const end = Date.parse(endsAt);
  const target = now < start ? start : end;
  const remaining = Math.max(0, target - now);
  if (!remaining) return now < start ? 'Starting soon' : 'Challenge ended';
  const totalMinutes = Math.floor(remaining / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  const value = days > 0 ? `${days}d ${hours}h ${minutes}m` : hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
  return now < start ? `Starts in ${value}` : `${value} left`;
}

function rewardCopy(reward?: Reward | null) {
  if (!reward) return { amount: 'No reward announced', detail: 'Join the community challenge' };
  const winners = Math.max(1, Number(reward.winner_count) || 1);
  if (reward.reward_type === 'data') return { amount: `${Number(reward.data_size_mb || 0).toLocaleString('en-NG')} MB`, detail: `Data for ${winners} winner${winners === 1 ? '' : 's'} each` };
  const amount = `₦${(Number(reward.value_kobo || 0) / 100).toLocaleString('en-NG')}`;
  const label = reward.reward_type === 'cash' ? 'cash' : 'airtime';
  return { amount, detail: `${label[0].toUpperCase() + label.slice(1)} for ${winners} winner${winners === 1 ? '' : 's'} each` };
}

function challengeHashtag(challenge: Challenge) {
  const source = (challenge.slug || challenge.title).replace(/[^a-zA-Z0-9 -]/g, '').trim();
  return '#' + source.split(/[-\s]+/).filter(Boolean).map(word => word[0].toUpperCase() + word.slice(1)).join('');
}

export default function DailyChallengesCard() {
  const { theme } = useUnistyles();
  const router = useRouter();
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useFocusEffect(useCallback(() => {
    let active = true;
    const load = async () => {
      try {
        const list = await api.get<{ challenges: Array<{ id: string }> }>('/api/daily-challenges');
        const first = list.challenges?.[0];
        if (!first) { if (active) setChallenge(null); return; }
        const detail = await api.get<{ challenge: Challenge }>('/api/daily-challenges?id=' + encodeURIComponent(first.id));
        if (active) setChallenge({ ...detail.challenge, participant_count: Number(detail.challenge?.participant_count || 0) });
      } catch {
        if (active) setChallenge(null);
      }
    };
    void load();
    return () => { active = false; };
  }, []));

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const openChallenges = () => router.push('/daily-challenges' as any);
  if (!challenge) {
    return <TouchableOpacity onPress={openChallenges} style={{ marginHorizontal: 20, marginTop: 4, marginBottom: 16, minHeight: 48, paddingHorizontal: 16, borderRadius: 18, borderWidth: 1, borderColor: theme.colors.GLASS_BORDER, backgroundColor: theme.colors.SURFACE, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Text style={{ fontFamily: 'Inter-SemiBold', fontSize: 13, color: theme.colors.TEXT_PRIMARY }}>Explore Daily Challenges</Text>
      <Feather name="chevron-right" size={17} color={theme.colors.MUTED} />
    </TouchableOpacity>;
  }

  const reward = rewardCopy(challenge.reward);
  const upcoming = Date.parse(challenge.starts_at) > now;
  const open = challenge.status === 'active' && !upcoming && Date.parse(challenge.ends_at) > now;

  return (
    <View accessibilityLabel="YRDLY Daily Challenge" style={{ marginHorizontal: 14, marginTop: 5, marginBottom: 16, borderRadius: 26, borderWidth: 2, borderColor: '#9bd7bd', overflow: 'hidden', backgroundColor: '#1d1d1d' }}>
      <View style={{ minHeight: 190, backgroundColor: '#07583f', paddingHorizontal: 20, paddingVertical: 21, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 22 }}>
            <Ionicons name="flame-outline" size={27} color="#f7cf70" />
            <Text numberOfLines={1} style={{ fontFamily: 'Inter-Bold', fontSize: 15, letterSpacing: 0.4, color: '#fff', flexShrink: 1 }}>YRDLY DAILY CHALLENGE</Text>
          </View>
          <Text style={{ color: '#c5e3d7', fontFamily: 'Inter', fontSize: 15 }}>Today's reward</Text>
          <Text adjustsFontSizeToFit numberOfLines={1} style={{ color: '#fff', fontFamily: 'Outfit-Bold', fontSize: 39, lineHeight: 47, marginTop: 2 }}>{reward.amount}</Text>
          <Text style={{ color: '#c5e3d7', fontFamily: 'Inter', fontSize: 13, marginTop: 4 }}>{reward.detail}</Text>
        </View>
        <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: '#176b51', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 47 }}>🎁</Text>
        </View>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="More Daily Challenges" onPress={openChallenges} style={{ position: 'absolute', top: 13, right: 13, padding: 5 }}>
          <Feather name="more-horizontal" size={23} color="#fff" />
        </TouchableOpacity>
      </View>

      <View style={{ paddingHorizontal: 19, paddingVertical: 21, gap: 17 }}>
        <Text style={{ fontFamily: 'Outfit-Bold', fontSize: 21, lineHeight: 27, color: '#fff' }}>{challenge.title}</Text>
        <Text style={{ fontFamily: 'Inter', fontSize: 15, lineHeight: 23, color: 'rgba(255,255,255,0.92)' }}>{challenge.prompt}</Text>
        <Text style={{ fontFamily: 'Inter-SemiBold', fontSize: 15, color: '#27a77e' }}>{challengeHashtag(challenge)}</Text>

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 9 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
            <Feather name="users" size={18} color="rgba(255,255,255,0.65)" />
            <Text style={{ color: 'rgba(255,255,255,0.65)', fontFamily: 'Inter-SemiBold', fontSize: 13 }}>{challenge.participant_count.toLocaleString('en-NG')} {challenge.participant_count === 1 ? 'participant' : 'participants'}</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
            <Feather name="clock" size={17} color="#f07835" />
            <Text style={{ color: '#f07835', fontFamily: 'Inter-SemiBold', fontSize: 13 }}>{countdown(challenge.starts_at, challenge.ends_at, now)}</Text>
          </View>
        </View>

        <TouchableOpacity accessibilityRole="button" onPress={() => router.push({ pathname: '/daily-challenge-detail', params: { id: challenge.id } } as any)} style={{ minHeight: 55, borderRadius: 30, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 15 }}>
          <Text style={{ color: '#171717', fontFamily: 'Outfit-Bold', fontSize: 16 }}>{open ? "Join today's challenge" : upcoming ? 'View upcoming challenge' : 'View challenge'}</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" onPress={() => router.push({ pathname: '/daily-challenge-detail', params: { id: challenge.id, section: 'entries' } } as any)} style={{ minHeight: 34, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#fff', fontFamily: 'Inter-SemiBold', fontSize: 15 }}>View challenge entries</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}
