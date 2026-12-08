import { mediaUrls } from '../../lib/media/media-urls';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import React, { useState } from 'react';
import { View, Text, TouchableOpacity, Animated, Dimensions, Pressable } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons, Feather } from '@expo/vector-icons';
import { Post } from '../../types/index';
import { formatPrice } from '../../lib/shared/utils';
import { useAuth } from '../../hooks/use-supabase-auth';
import { useRouter } from 'expo-router';
import { StorageService } from '../../lib/media/storage-service';
import { MarketplaceFavorite } from './MarketplaceFavorite';

const { width } = Dimensions.get('window');
const CARD_WIDTH = (width - 48) / 2;

interface Props {
  item: Post;
  onPress?: () => void;
  onMessageSeller?: (item: Post) => void;
  onBuyNow?: (item: Post) => void;
}

type BadgeType = 'Just Listed' | 'Popular' | 'Price Reduced' | 'Free';

function getBadge(item: Post): BadgeType | null {
  if (item.price === 0) return 'Free';
  const ageHours =
    (Date.now() - new Date(item.timestamp || item.created_at || '').getTime()) / 3600000;
  if (ageHours < 6) return 'Just Listed';
  if ((item as any).view_count > 50) return 'Popular';
  if ((item as any).price_reduced) return 'Price Reduced';
  return null;
}


export function MarketplaceItemCard({ item, onPress }: Props) {
  const { theme } = useUnistyles();
  const stylesheet = sStylesheet;

  const { user } = useAuth();
  const router = useRouter();
  const isOwner = user?.id === item.user_id;
  const [pressScale] = useState(() => new Animated.Value(1));

  const parsedUrls = mediaUrls(item.image_urls);
  const imageUrl =
    parsedUrls.length > 0 ? parsedUrls[0] : item.image_url || item.video_thumbnail_url;
  const badge = getBadge(item);

  const onPressIn = () =>
    Animated.spring(pressScale, { toValue: 0.97, useNativeDriver: true, speed: 50 }).start();
  const onPressOut = () =>
    Animated.spring(pressScale, { toValue: 1, useNativeDriver: true, speed: 50 }).start();

  // Cards only browse: photo, price first, then what it is and where.
  // Chat and Buy live on the listing page, where the buyer sees the whole item.
  const area = [item.lga, item.state].filter(Boolean).join(', ');
  const priceLabel = item.price === 0 ? 'Free' : formatPrice(item.price || 0);
  const tag = item.is_sold ? 'Sold' : item.condition || (badge === 'Just Listed' ? 'New today' : null);

  return (
    <Animated.View style={[{ transform: [{ scale: pressScale }] }]}>
      <Pressable
        onPress={onPress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        accessibilityRole="button"
        accessibilityLabel={`${priceLabel}, ${item.title || item.text || 'listing'}${area ? `, ${area}` : ''}`}
        style={stylesheet.card}
      >
        <View style={[stylesheet.imgWrap, { backgroundColor: theme.colors.SURFACE }]}>
          {imageUrl ? (
            <Image
              source={{ uri: StorageService.getOptimizedImageUrl(imageUrl, 400) || imageUrl }}
              style={[stylesheet.img, item.is_sold && { opacity: 0.6 }]}
              contentFit="cover"
              transition={200}
              recyclingKey={imageUrl}
              cachePolicy="memory-disk"
            />
          ) : (
            <View style={[stylesheet.imgPlaceholder, { backgroundColor: theme.colors.LIME_TINT }]}>
              <Ionicons
                name={item.video_urls && item.video_urls.length > 0 ? 'play-circle-outline' : 'bag-outline'}
                size={30}
                color={theme.colors.ACTION}
              />
            </View>
          )}

          {tag && (
            <View style={[stylesheet.badge, item.is_sold ? { backgroundColor: '#111511' } : { backgroundColor: 'rgba(255,255,255,0.95)' }]}>
              <Text style={[stylesheet.badgeTxt, { color: item.is_sold ? '#FFFFFF' : '#111511' }]} numberOfLines={1}>
                {tag}
              </Text>
            </View>
          )}

          {!isOwner && <MarketplaceFavorite item={item} />}
        </View>

        <View style={stylesheet.info}>
          <Text style={[stylesheet.price, { color: theme.colors.TEXT_PRIMARY }]}>{priceLabel}</Text>
          <Text style={[stylesheet.title, { color: theme.colors.TEXT_PRIMARY }]} numberOfLines={2}>
            {item.title || item.text || 'Untitled'}
          </Text>
          {!!area && (
            <View style={stylesheet.locRow}>
              <Ionicons name="location-outline" size={13} color={theme.colors.LABEL} />
              <Text style={[stylesheet.locTxt, { color: theme.colors.LABEL }]} numberOfLines={1}>
                {area}
              </Text>
            </View>
          )}
          {isOwner && (
            <TouchableOpacity
              style={[stylesheet.editBtn, { borderColor: theme.colors.LINE }]}
              onPress={() => router.push(`/marketplace/edit/${item.id}` as any)}
              accessibilityRole="button"
            >
              <Feather name="edit-2" size={13} color={theme.colors.TEXT_PRIMARY} />
              <Text style={[stylesheet.editTxt, { color: theme.colors.TEXT_PRIMARY }]}>Edit</Text>
            </TouchableOpacity>
          )}
        </View>
      </Pressable>
    </Animated.View>
  );
}

const sStylesheet = StyleSheet.create((theme) => ({
  card: {
    width: CARD_WIDTH,
    marginBottom: 20,
  },
  imgWrap: { width: '100%', aspectRatio: 1, position: 'relative', borderRadius: 12, overflow: 'hidden' },
  img: { width: '100%', height: '100%' },
  imgPlaceholder: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  badge: {
    position: 'absolute',
    top: 8,
    left: 8,
    maxWidth: CARD_WIDTH - 64,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeTxt: { fontSize: 12, fontFamily: 'Inter-SemiBold' },
  info: { paddingTop: 8 },
  price: { fontSize: 17, fontFamily: 'Outfit-Bold', marginBottom: 2 },
  title: { fontSize: 14, fontFamily: 'Inter-Regular', lineHeight: 19 },
  locRow: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 4 },
  locTxt: { fontSize: 13, fontFamily: 'Inter-Regular', flex: 1 },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    gap: 6,
    marginTop: 8,
  },
  editTxt: { fontSize: 13, fontFamily: 'Inter-SemiBold' },
}));
