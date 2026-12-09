import { StyleSheet,useUnistyles } from 'react-native-unistyles';
import { Tabs,useRouter } from 'expo-router';
import { View,Text,AppState } from 'react-native';
import { useAppTheme } from '../../context/ThemeContext';
import { HomeIcon,ExploreIcon,MessagesIcon,ProfileIcon } from '../../components/SvgIcons';
import { useEffect,useRef,useState } from 'react';
import { FloatingTabBar } from '../../components/navigation/FloatingTabBar';
import { CreateSheet } from '../../components/create/CreateSheet';
import Animated,{ useSharedValue,useAnimatedStyle,withSpring } from 'react-native-reanimated';
import { supabase } from '../../lib/supabase/supabase';
import { useAuth } from '../../hooks/use-supabase-auth';
import { useToast } from '../../components/toast';
import { getActiveConversationId } from '../../lib/offline/active-chat-tracker';

/** Wraps any tab icon with a spring scale animation on focus */
function TabIconWrapper({ focused, children }: { focused: boolean; children: React.ReactNode }) {
  const { theme } = useUnistyles();
  const styles = sStylesheet;

  const scale = useSharedValue(1);

  useEffect(() => {
    scale.value = focused
      ? withSpring(1.06, { damping: 14, stiffness: 260 })
      : withSpring(1, { damping: 14, stiffness: 200 });
  }, [focused]);

  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return <Animated.View style={style}>{children}</Animated.View>;
}

export default function TabLayout() {
  const { theme } = useUnistyles();
  const styles = sStylesheet;

  const router = useRouter();
  const { isDarkMode } = useAppTheme();
  const { user, profile } = useAuth();
  const { showToast } = useToast();
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [showCreateMenu, setShowCreateMenu] = useState(false);

  // Stable ref so the realtime callback always calls the latest fetcher
  // without needing to re-subscribe whenever profile changes.
  const fetchUnreadRef = useRef<() => Promise<void>>(async () => {});
  const blockedUsersKey = JSON.stringify(profile?.blocked_users ?? []);

  useEffect(() => {
    if (!user) return;

    const fetchUnread = async () => {
      let unreadTotal = 0;

      const { data: convs } = await supabase
        .from('conversations')
        .select('id, type, deleted_by, participant_ids')
        .contains('participant_ids', [user.id]);

      if (convs) {
        const blockedUsers: string[] = profile?.blocked_users ?? [];
        const activeConvs = convs.filter((c) => {
          if (c.deleted_by && c.deleted_by.includes(user.id)) return false;
          const otherId = c.participant_ids?.find((id: string) => id !== user.id);
          if (otherId && blockedUsers.includes(otherId)) return false;
          return true;
        });

        const activeConvIds = activeConvs.map((c) => c.id);

        if (activeConvIds.length > 0) {
          const { data: unreadData } = await supabase
            .from('messages')
            .select('conversation_id')
            .eq('is_read', false)
            .neq('sender_id', user.id)
            .not('deleted_by', 'cs', `{${user.id}}`)
            .in('conversation_id', activeConvIds);

          if (unreadData) {
            unreadTotal += unreadData.length;
          }
        }
      }

      setUnreadMessages(unreadTotal);
    };

    fetchUnreadRef.current = fetchUnread;
    fetchUnread();
  }, [user, blockedUsersKey]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') {
        fetchUnreadRef.current();
      }
    });
    return () => {
      subscription.remove();
    };
  }, []);

  // Separate effect: subscribe once per user, call via ref to avoid re-subscribing
  useEffect(() => {
    if (!user) return;

    const channel = supabase
      .channel(`messages_badge_${user.id}_${Math.random().toString(36).substring(7)}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages' },
        async (payload: any) => {
          fetchUnreadRef.current();

          if (payload.eventType === 'INSERT' && payload.new) {
            const msg = payload.new;
            if (msg.sender_id === user.id) return;
            if (msg.conversation_id === getActiveConversationId()) return;

            let senderName = 'Someone';
            if (msg.sender_id) {
              const { data: senderData } = await supabase
                .from('public_profiles')
                .select('name')
                .eq('id', msg.sender_id)
                .maybeSingle();
              if (senderData?.name) {
                senderName = senderData.name;
              }
            }

            showToast({
              message: `New message from ${senderName}`,
              actionText: 'View',
              onActionPress: () => {
                router.push(`/chat/${msg.conversation_id}` as any);
              },
            });
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user]);

  // Escrow status realtime notifications
  const notifiedEscrowStatusRef = useRef(new Map<string, string>());

  useEffect(() => {
    if (!user) return;

    const escrowChannel = supabase
      .channel(`escrow_status_${user.id}_${Math.random().toString(36).substring(7)}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'escrow_transactions' },
        (payload: any) => {
          const newTx = payload.new;

          if (!newTx?.id || !newTx?.status) return;

          if (notifiedEscrowStatusRef.current.get(newTx.id) === newTx.status) return;
          notifiedEscrowStatusRef.current.set(newTx.id, newTx.status);

          let toastMessage: string | null = null;

          if (newTx.status === 'paid' && user.id === newTx.seller_id) {
            toastMessage = 'Payment received — you can now ship the item';
          } else if (newTx.status === 'shipped' && user.id === newTx.buyer_id) {
            toastMessage = 'Your item is on its way';
          } else if (newTx.status === 'delivered' && user.id === newTx.seller_id) {
            toastMessage = 'Buyer confirmed delivery';
          } else if (newTx.status === 'completed' && user.id === newTx.seller_id) {
            toastMessage = 'Funds released to your account';
          }

          if (toastMessage) {
            showToast({
              message: toastMessage,
              actionText: 'View',
              onActionPress: () => {
                router.push(`/transactions/${newTx.id}` as any);
              },
            });
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(escrowChannel);
    };
  }, [user]);

  return (
    <View style={{ flex: 1 }}>
      <Tabs
        screenOptions={{
          headerShown: false,
          // A tab you are not looking at stops re-rendering until you come back to it,
          // so a new message or like does not redraw the feed, catalog and profile at once.
          freezeOnBlur: true,
        }}
        // A floating pill (Home, Explore, Messages, Profile) and a separate Post button.
        tabBar={(props) => <FloatingTabBar {...props} onPost={() => setShowCreateMenu(true)} />}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: 'Home',
            tabBarIcon: ({ color, focused }) => {
              return (
                <TabIconWrapper focused={focused}>
                  <HomeIcon color={focused ? theme.colors.ACTION : color} size={24} filled={focused} />
                </TabIconWrapper>
              );
            },
          }}
        />
        <Tabs.Screen
          name="catalog"
          options={{
            title: 'Explore',
            tabBarIcon: ({ color, focused }) => {
              return (
                <TabIconWrapper focused={focused}>
                  <ExploreIcon
                    color={focused ? theme.colors.ACTION : color}
                    size={24}
                    filled={focused}
                  />
                </TabIconWrapper>
              );
            },
          }}
        />
        {/* Keep the legacy route available for links and notifications, but not as a tab. */}
        {/* Post is the round button beside the pill; it opens the create menu, not a screen. */}
        <Tabs.Screen name="create" options={{ href: null }} />
        <Tabs.Screen
          name="messages"
          options={{
            title: 'Messages',
            // Read by screen readers; the visible badge is drawn on the icon.
            tabBarBadge: unreadMessages > 0 ? (unreadMessages > 99 ? '99+' : unreadMessages) : undefined,
            tabBarIcon: ({ color, focused }) => {
              return (
                <TabIconWrapper focused={focused}>
                  <View>
                    <MessagesIcon
                      color={focused ? theme.colors.ACTION : color}
                      size={24}
                      filled={focused}
                    />
                    {unreadMessages > 0 && (
                      <View style={styles.badge}>
                        <Text style={styles.badgeText}>
                          {unreadMessages > 99 ? '99+' : unreadMessages}
                        </Text>
                      </View>
                    )}
                  </View>
                </TabIconWrapper>
              );
            },
          }}
        />
        <Tabs.Screen
          name="profile"
          options={{
            title: 'Profile',
            tabBarIcon: ({ color, focused }) => {
              return (
                <TabIconWrapper focused={focused}>
                  <ProfileIcon
                    color={focused ? theme.colors.ACTION : color}
                    size={24}
                    filled={focused}
                  />
                </TabIconWrapper>
              );
            },
          }}
        />
      </Tabs>

      <CreateSheet
        visible={showCreateMenu}
        onClose={() => setShowCreateMenu(false)}
        onSelect={(route) => {
          setShowCreateMenu(false);
          router.push(route as any);
        }}
      />
    </View>
  );
}

const sStylesheet = StyleSheet.create((theme) => ({
  badge: {
    position: 'absolute',
    top: -4,
    right: -8,
    backgroundColor: theme.colors.ACTION_FILL,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: theme.colors.SURFACE_ALT,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontFamily: 'Outfit-ExtraBold',
  },

}));
