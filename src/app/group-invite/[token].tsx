import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, SafeAreaView, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase/supabase';
import { NotificationTriggers } from '@/lib/notifications/notification-triggers';
import { useAuth } from '@/hooks/use-supabase-auth';
import { useUnistyles } from 'react-native-unistyles';

export default function GroupInviteRoute() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const router = useRouter();
  const { theme } = useUnistyles();
  const { user, loading: authLoading } = useAuth();
  const started = useRef(false);
  const [message, setMessage] = useState('Joining the group…');

  useEffect(() => {
    if (authLoading || !token || started.current) return;
    if (!user) {
      setMessage('Sign in to YRDLY, then open this invite link again.');
      return;
    }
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
      if (user?.id) await NotificationTriggers.onGroupEvent(data, 'member_joined_by_invite');
      router.replace(`/chat/${data}` as any);
    })();
  }, [token, router, user, authLoading]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.DARK, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      {message === 'Joining the group…' && <ActivityIndicator color={theme.colors.ACTION} />}
      <Text style={{ color: theme.colors.TEXT_PRIMARY, fontSize: 18, fontWeight: '700', marginTop: 14 }}>Group invitation</Text>
      <Text style={{ color: theme.colors.LABEL, textAlign: 'center', marginTop: 8 }}>{message}</Text>
    </SafeAreaView>
  );
}
