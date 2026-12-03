import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, SafeAreaView, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase/supabase';
import { useUnistyles } from 'react-native-unistyles';

export default function GroupInviteRoute() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const router = useRouter();
  const { theme } = useUnistyles();
  const started = useRef(false);
  const [message, setMessage] = useState('Joining the group…');

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    void (async () => {
      const { data, error } = await supabase.rpc('join_group_chat_invite', { p_token: token });
      if (error) {
        setMessage(error.message || 'This group invite is invalid or expired.');
        return;
      }
      if (!data) {
        setMessage('The group invite could not be completed.');
        return;
      }
      router.replace(`/chat/${data}` as any);
    })();
  }, [token, router]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.DARK, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      {message === 'Joining the group…' && <ActivityIndicator color={theme.colors.G} />}
      <Text style={{ color: theme.colors.TEXT_PRIMARY, fontSize: 18, fontWeight: '700', marginTop: 14 }}>Group invitation</Text>
      <Text style={{ color: theme.colors.LABEL, textAlign: 'center', marginTop: 8 }}>{message}</Text>
    </SafeAreaView>
  );
}
