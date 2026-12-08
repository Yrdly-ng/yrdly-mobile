import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import React, { useEffect } from 'react';
import { useRecyclingState } from '@shopify/flash-list';
import { View, Text, TouchableOpacity, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { Post } from '../../types/index';
import { formatPrice } from '../../lib/shared/utils';
import { useAuth } from '../../hooks/use-supabase-auth';
import { StorageService } from '../../lib/media/storage-service';
import { supabase } from '../../lib/supabase/supabase';
import { AttendeeAvatars } from './AttendeeAvatars';
import { getEventDateInfo, getEventPriceLabel } from '../../lib/events/event-presentation';

interface EventCardProps {
  event: Post;
  onPress?: () => void;
  compact?: boolean;
}

/** Outside the component so the React Compiler can optimise EventCard (it skips try/finally). */
async function setEventBookmark(eventId: string, userId: string, saved: boolean) {
  const { error } = saved
    ? await supabase.from('event_bookmarks').insert({ event_id: eventId, user_id: userId })
    : await supabase.from('event_bookmarks').delete().match({ event_id: eventId, user_id: userId });
  return !error;
}

export function EventCardCompact(props: EventCardProps) {
  return <EventCard {...props} compact />;
}

/** One event, one clear destination. Saving remains independent of opening the event. */
export function EventCard({ event, onPress, compact = false }: EventCardProps) {
  const { theme } = useUnistyles();
  const { width } = useWindowDimensions();
  const { user } = useAuth();
  // Reset when a FlashList hands this card another event.
  const [saved, setSaved] = useRecyclingState(false, [event.id]);
  const [saving, setSaving] = useRecyclingState(false, [event.id]);
  const title = event.title || 'Untitled event';
  const image = event.image_urls?.[0] || event.image_url;
  const date = getEventDateInfo(event.event_date);
  const location =
    typeof event.event_location === 'string' ? event.event_location : event.event_location?.address;
  const price = getEventPriceLabel(event, formatPrice);
  const isOwner = user?.id === event.user_id;

  useEffect(() => {
    let active = true;
    if (user?.id && event.id) {
      supabase
        .from('event_bookmarks')
        .select('id')
        .eq('event_id', event.id)
        .eq('user_id', user.id)
        .maybeSingle()
        .then(({ data }) => {
          if (active) setSaved(!!data);
        });
    }
    return () => {
      active = false;
    };
  }, [user?.id, event.id, setSaved]);

  const toggleSave = () => {
    if (!user || saving) return;
    const next = !saved;
    setSaving(true);
    setSaved(next);
    setEventBookmark(event.id, user.id, next)
      .then((ok) => {
        if (!ok) setSaved(!next);
      })
      .catch(() => setSaved(!next))
      .finally(() => setSaving(false));
  };

  const saveButton = !!user && (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={saved ? `Unsave ${title}` : `Save ${title}`}
      accessibilityState={{ selected: saved, disabled: saving }}
      disabled={saving}
      onPress={toggleSave}
      style={styles.rowSave}
      activeOpacity={0.8}
    >
      <Ionicons
        name={saved ? 'bookmark' : 'bookmark-outline'}
        size={19}
        color={saved ? theme.colors.ACTION : theme.colors.LABEL}
      />
    </TouchableOpacity>
  );

  // Lists use a date-block row: when first, then what and where, then price.
  // It scans like a calendar; posters stay for the compact horizontal rails.
  if (!compact) {
    const start = event.event_date ? new Date(event.event_date) : null;
    const weekday = start && !Number.isNaN(start.getTime())
      ? start.toLocaleDateString('en-NG', { weekday: 'short' })
      : '';
    return (
      <View style={[styles.row]}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={`${title}. ${date ? `${date.full}, ${date.time}.` : 'Date to be announced.'} ${location || 'Location to be announced'}. ${price}`}
          activeOpacity={0.85}
          onPress={onPress}
          style={styles.rowPress}
        >
          <View style={styles.dateBlock}>
            {date ? (
              <>
                <Text style={styles.dateMonth}>{date.month}</Text>
                <Text style={styles.dateDay}>{date.day}</Text>
                {!!weekday && <Text style={styles.dateWeekday}>{weekday}</Text>}
              </>
            ) : (
              <Ionicons name="calendar-outline" size={24} color={theme.colors.ACTION} />
            )}
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.rowTitle} numberOfLines={2}>
              {title}
            </Text>
            <Text style={styles.rowMeta} numberOfLines={1}>
              {date ? date.time : 'Date to be announced'}
              {location ? ` · ${location}` : ''}
            </Text>
            <Text style={[styles.rowPrice, price === 'Free entry' && { color: theme.colors.ACTION }]}>
              {price}
            </Text>
          </View>
          {image ? (
            <Image
              source={{ uri: StorageService.getOptimizedImageUrl(image, 200) || image }}
              style={styles.rowThumb}
              contentFit="cover"
              transition={150}
              recyclingKey={image}
              cachePolicy="memory-disk"
            />
          ) : null}
        </TouchableOpacity>
        {saveButton}
      </View>
    );
  }

  return (
    <View style={[styles.card, compact && { width: Math.min(300, width * 0.76) }]}>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`${title}. ${date ? `${date.full}, ${date.time}.` : 'Date to be announced.'} ${location || 'Location to be announced'}. ${price}`}
        activeOpacity={0.88}
        onPress={onPress}
      >
        <View style={[styles.cover, compact && styles.compactCover]}>
          {image ? (
            <Image
              source={{ uri: StorageService.getOptimizedImageUrl(image, 800) || image }}
              style={styles.image}
              contentFit="cover"
              transition={150}
              recyclingKey={image}
              cachePolicy="memory-disk"
            />
          ) : (
            <View style={styles.placeholder}>
              <Ionicons name="calendar-outline" size={46} color={theme.colors.TEXT_SECONDARY} />
              <Text style={styles.placeholderText}>Something to look forward to</Text>
            </View>
          )}
          {date && (
            <View style={styles.dateStamp}>
              <Text style={styles.month}>{date.month}</Text>
              <Text style={styles.day}>{date.day}</Text>
            </View>
          )}
        </View>
        <View style={styles.body}>
          <Text style={[styles.title, compact && styles.compactTitle]} numberOfLines={2}>
            {title}
          </Text>
          <View style={styles.metaRow}>
            <Ionicons name="time-outline" size={15} color={theme.colors.TEXT_SECONDARY} />
            <Text style={styles.meta}>
              {date ? `${date.full} · ${date.time}` : 'Date to be announced'}
            </Text>
          </View>
          <View style={styles.metaRow}>
            <Ionicons name="location-outline" size={15} color={theme.colors.TEXT_SECONDARY} />
            <Text style={styles.meta} numberOfLines={2}>
              {location || 'Location to be announced'}
            </Text>
          </View>
          <View style={styles.footer}>
            <View style={{ flex: 1, gap: 8 }}>
              <Text style={styles.price}>{price}</Text>
              {!compact && (
                <AttendeeAvatars attendees={event.attendees as any} size={24} maxVisible={3} />
              )}
            </View>
            <View style={styles.viewButton}>
              <Text style={styles.viewText}>{isOwner ? 'View event' : 'Explore'}</Text>
              <Ionicons name="arrow-forward" size={16} color={theme.colors.TEXT_PRIMARY} />
            </View>
          </View>
        </View>
      </TouchableOpacity>
      {!!user && (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={saved ? `Unsave ${title}` : `Save ${title}`}
          accessibilityState={{ selected: saved, disabled: saving }}
          disabled={saving}
          onPress={toggleSave}
          style={styles.save}
          activeOpacity={0.8}
        >
          <Ionicons
            name={saved ? 'bookmark' : 'bookmark-outline'}
            size={20}
            color={saved ? theme.colors.G : '#fff'}
          />
        </TouchableOpacity>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    marginHorizontal: 16,
    marginBottom: 20,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: theme.colors.SURFACE,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
  },
  cover: { width: '100%', aspectRatio: 1.7, backgroundColor: theme.colors.SURFACE_ALT },
  compactCover: { aspectRatio: 1.45 },
  image: { width: '100%', height: '100%' },
  placeholder: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 20 },
  placeholderText: {
    fontFamily: 'Outfit-Medium',
    fontSize: 14,
    textAlign: 'center',
    color: theme.colors.TEXT_SECONDARY,
  },
  dateStamp: {
    position: 'absolute',
    top: 14,
    left: 14,
    minWidth: 55,
    padding: 10,
    borderRadius: 14,
    alignItems: 'center',
    backgroundColor: '#F6F5EB',
  },
  month: { fontFamily: 'Inter-Bold', fontSize: 10, letterSpacing: 1, color: '#263326' },
  day: { fontFamily: 'Outfit-Bold', fontSize: 27, lineHeight: 30, color: '#102110' },
  save: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.66)',
  },
  body: { padding: 18, gap: 10 },
  title: {
    fontFamily: 'Outfit-Bold',
    fontSize: 23,
    lineHeight: 28,
    color: theme.colors.TEXT_PRIMARY,
  },
  compactTitle: { fontSize: 20, lineHeight: 25 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  meta: {
    flex: 1,
    fontFamily: 'Inter-Regular',
    fontSize: 13,
    lineHeight: 19,
    color: theme.colors.TEXT_SECONDARY,
  },
  footer: {
    marginTop: 5,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: theme.colors.GLASS_BORDER,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  price: { fontFamily: 'Outfit-Bold', fontSize: 18, color: theme.colors.TEXT_PRIMARY },
  viewButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minHeight: 44,
    paddingLeft: 10,
  },
  viewText: { fontFamily: 'Inter-SemiBold', fontSize: 13, color: theme.colors.TEXT_PRIMARY },
  row: {
    marginHorizontal: 16,
    marginBottom: 12,
    borderRadius: 16,
    backgroundColor: theme.colors.SURFACE_ALT,
    borderWidth: 1,
    borderColor: theme.colors.LINE,
  },
  rowPress: { flexDirection: 'row', alignItems: 'stretch', gap: 12, padding: 12, paddingRight: 48 },
  dateBlock: {
    width: 56,
    borderRadius: 12,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.LIME_TINT,
  },
  dateMonth: { fontFamily: 'Inter-SemiBold', fontSize: 11, letterSpacing: 0.5, color: theme.colors.ACTION },
  dateDay: { fontFamily: 'Outfit-Bold', fontSize: 24, lineHeight: 27, color: theme.colors.TEXT_PRIMARY },
  dateWeekday: { fontFamily: 'Inter-Medium', fontSize: 11, color: theme.colors.ACTION },
  rowTitle: { fontFamily: 'Inter-SemiBold', fontSize: 15, lineHeight: 20, color: theme.colors.TEXT_PRIMARY },
  rowMeta: { fontFamily: 'Inter-Regular', fontSize: 13, marginTop: 3, color: theme.colors.LABEL },
  rowPrice: { fontFamily: 'Inter-SemiBold', fontSize: 13, marginTop: 3, color: theme.colors.TEXT_PRIMARY },
  rowThumb: { width: 64, height: 64, borderRadius: 12, alignSelf: 'center' },
  rowSave: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
