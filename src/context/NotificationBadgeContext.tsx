import React, { createContext, useContext, useState, useEffect, useMemo } from 'react';
import { AppState } from 'react-native';
import { supabase } from '@/lib/supabase/supabase';
import { useAuth } from '@/hooks/use-supabase-auth';
import { NotificationService } from '@/lib/notifications/notification-service';

interface NotificationBadgeContextType {
  unreadCount: number;
  refreshUnreadCount: () => Promise<void>;
}

let notificationBadgeChannelGeneration = 0;

const NotificationBadgeContext = createContext<NotificationBadgeContextType>({
  unreadCount: 0,
  refreshUnreadCount: async () => {},
});

export const useNotificationBadge = () => useContext(NotificationBadgeContext);

export function NotificationBadgeProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);

  const refreshUnreadCount = async () => {
    if (!user) return;
    try {
      const count = await NotificationService.getUnreadCount(user.id);
      setUnreadCount(count);
    } catch (e) {
      console.error('Error fetching unread count:', e);
    }
  };

  useEffect(() => {
    if (!user) {
      setUnreadCount(0);
      return;
    }

    // Initial fetch
    refreshUnreadCount();

    // Subscribe to realtime updates on the notifications table
    const channel = supabase
      .channel(`global_notifications_badge-${++notificationBadgeChannelGeneration}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` },
        () => {
          // Whenever a notification is inserted, updated, or deleted, refresh the count
          refreshUnreadCount();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active' && user) {
        refreshUnreadCount();
      }
    });
    return () => {
      subscription.remove();
    };
  }, [user]);

  // refreshUnreadCount only reads `user`, so the value is rebuilt when the count or user changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const value = useMemo(() => ({ unreadCount, refreshUnreadCount }), [unreadCount, user]);

  return (
    <NotificationBadgeContext.Provider value={value}>
      {children}
    </NotificationBadgeContext.Provider>
  );
}
