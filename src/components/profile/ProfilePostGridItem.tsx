import { mediaUrls } from '../../lib/media/media-urls';
import { loadMediaToolkitIfAvailable } from '../../lib/media/media-toolkit';
import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { Feather, MaterialIcons } from '@expo/vector-icons';
import { Post } from '../../types/index';
import { StorageService } from '../../lib/media/storage-service';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useUnistyles, StyleSheet as UnistylesStyleSheet } from 'react-native-unistyles';

interface ProfilePostGridItemProps {
  post: Post;
  onPress: () => void;
  width: number;
}

const AnimatedTouchable = Animated.createAnimatedComponent(TouchableOpacity);

export function ProfilePostGridItem({ post, onPress, width }: ProfilePostGridItemProps) {
  const { theme } = useUnistyles();
  const styles = sStylesheet;

  const parsedUrls = mediaUrls(post.image_urls);
  const hasImages = parsedUrls.length > 0;
  const videoUrl = mediaUrls(post.video_urls)[0] || (post as any).video_url || null;
  const hasVideo = Boolean(videoUrl);
  const imageUrl = hasImages ? parsedUrls[0] : post.image_url || post.video_thumbnail_url;
  const [generatedThumbnail, setGeneratedThumbnail] = useState<string | null>(null);

  // Older mobile uploads did not save video_thumbnail_url. Extract one still
  // frame on demand (not a player/decoder session) so legacy profile posts also
  // have a real image preview. The native toolkit is already part of this app.
  useEffect(() => {
    if (!hasVideo || imageUrl || !videoUrl) return;
    let active = true;
    void (async () => {
      try {
        const MediaToolkit = await loadMediaToolkitIfAvailable();
        if (!MediaToolkit) return;
        const thumbnail = await MediaToolkit.getThumbnail(videoUrl, {
          timeMs: 500,
          quality: 78,
          maxWidth: 640,
        });
        if (active && thumbnail?.uri) setGeneratedThumbnail(thumbnail.uri);
      } catch {
        // Keep the lightweight play placeholder if extraction is unsupported.
      }
    })();
    return () => {
      active = false;
    };
  }, [hasVideo, imageUrl, videoUrl]);

  const displayImageUrl = imageUrl || generatedThumbnail;

  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => {
    return {
      transform: [{ scale: scale.value }],
    };
  });

  const handlePressIn = () => {
    scale.value = withSpring(0.95);
  };
  const handlePressOut = () => {
    scale.value = withSpring(1);
  };

  const PADDING = 2;
  const itemSize = width - PADDING * 2;

  return (
    <AnimatedTouchable
      activeOpacity={0.9}
      style={[
        { width: itemSize, height: itemSize, margin: PADDING },
        styles.container,
        animatedStyle,
      ]}
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
    >
      {displayImageUrl ? (
        <>
          <Image
            source={{ uri: StorageService.getOptimizedImageUrl(displayImageUrl, 300) || displayImageUrl }}
            style={styles.image}
            contentFit="cover"
            recyclingKey={displayImageUrl}
            cachePolicy="memory-disk"
          />
          {hasImages && parsedUrls.length > 1 && !hasVideo && (
            <View style={styles.iconOverlay}>
              <Feather name="layers" size={14} color="#FFF" />
            </View>
          )}
        </>
      ) : hasVideo ? (
        <View style={[styles.placeholder, { backgroundColor: theme.colors.SURFACE_ALT }]}><Feather name="play" size={28} color={theme.colors.TEXT_PRIMARY} /></View>
      ) : (
        <View style={[styles.placeholder, { backgroundColor: theme.colors.SURFACE_ALT }]}>
          <Text style={styles.textSnippet} numberOfLines={3}>
            {post.title || post.text || 'Post'}
          </Text>
        </View>
      )}

      <View style={styles.badgeContainer}>
        {post.category === 'For Sale' && (
          <View style={styles.badge}>
            <MaterialIcons name="storefront" size={12} color="#FFF" />
          </View>
        )}
        {post.category === 'Event' && (
          <View style={[styles.badge, { backgroundColor: '#82DB7E' }]}>
            <Feather name="calendar" size={12} color="#050505" />
          </View>
        )}
      </View>

      {hasVideo && displayImageUrl && (
        <View style={styles.iconOverlay}>
          <Feather name="play" size={16} color="#FFF" />
        </View>
      )}
    </AnimatedTouchable>
  );
}

const sStylesheet = UnistylesStyleSheet.create((theme) => ({
  container: {
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: theme.colors.SURFACE_ALT,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  placeholder: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
  },
  textSnippet: {
    fontSize: 12,
    textAlign: 'center',
    color: theme.colors.TEXT_PRIMARY,
  },
  iconOverlay: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 12,
    padding: 4,
  },
  badgeContainer: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    flexDirection: 'row',
    gap: 4,
  },
  badge: {
    backgroundColor: 'rgba(0,0,0,0.6)',
    padding: 4,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
