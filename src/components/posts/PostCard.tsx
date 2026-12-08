import { mediaUrls } from '../../lib/media/media-urls';
import { StyleSheet as UnistylesStyleSheet, useUnistyles } from 'react-native-unistyles';
import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  FlatList,
  Share,
  Platform,
  ScrollView,
  NativeSyntheticEvent,
  NativeScrollEvent,
  Alert,
  ActionSheetIOS,
  DeviceEventEmitter,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Image } from 'expo-image';
import { useRecyclingState } from '@shopify/flash-list';
import { VideoView, useVideoPlayer } from 'expo-video';
import { useEventListener } from 'expo';
import { Ionicons, Entypo } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { VerifiedBadge } from '../VerifiedBadge';
import { Post } from '../../types/index';
import { DailyPromptQuote } from '../daily-prompts/DailyPromptQuote';
import { DailyChallengeQuote } from '../daily-challenges/DailyChallengeQuote';
import { timeAgo, formatPrice } from '../../lib/shared/utils';
import { useAuth } from '../../hooks/use-supabase-auth';
import { supportsPostEngagement } from '../../lib/posts/post-engagement';

import { supabase } from '../../lib/supabase/supabase';
import { StorageService } from '../../lib/media/storage-service';
import { localCache } from '@/lib/offline/local-cache';
import { Avatar } from '../Avatar';
import { useToast } from '../toast/index';

interface PostCardProps {
  post: Post;
  onPress?: () => void;
  onLike?: () => void;
  onComment?: () => void;
  onShare?: () => void;
  isVisible?: boolean;
  expanded?: boolean;
  onOpenImageViewer?: (images: { uri: string }[], index: number) => void;
  onDelete?: (postId: string) => void;
}
import { AppState } from 'react-native';
import { useIsFocused } from 'expo-router/react-navigation';

const ActivePostVideo = React.memo(function ActivePostVideo({
  post,
  videoUrl,
  isVisible,
  isVideoMuted,
  setIsVideoMuted,
  expanded = false,
  onOpen,
  onAspect,
}: {
  post: Post;
  videoUrl?: string;
  isVisible?: boolean;
  isVideoMuted: boolean;
  setIsVideoMuted: (muted: boolean) => void;
  expanded?: boolean;
  onOpen?: () => void;
  onAspect?: (aspect: number) => void;
}) {
  const { theme } = useUnistyles();
  const stylesheet = _stylesheet;
  const [isReady, setIsReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const isFocused = useIsFocused();

  const targetUrl = videoUrl || mediaUrls(post.video_urls)[0] || mediaUrls((post as any).video_url)[0] || '';

  const player = useVideoPlayer(targetUrl, (player) => {
    player.loop = true;
    player.muted = isVideoMuted;
    player.timeUpdateEventInterval = 0.25;
    if (isVisible !== false && isFocused && AppState.currentState === 'active') {
      player.play();
    }
  });

  useEffect(() => {
    const listener = DeviceEventEmitter.addListener('yrdly_audio_playing', (source: string) => {
      if (source !== targetUrl) player.pause();
    });
    return () => listener.remove();
  }, [player, targetUrl]);
  useEffect(() => {
    if (!isVideoMuted && isVisible !== false && isFocused)
      DeviceEventEmitter.emit('yrdly_audio_playing', targetUrl);
  }, [isVideoMuted, isVisible, isFocused, targetUrl]);

  useEventListener(player, 'sourceLoad', (event) => {
    const track = event.availableVideoTracks[0];
    if (track?.size?.width && track?.size?.height) onAspect?.(track.size.width / track.size.height);
  });
  useEventListener(player, 'timeUpdate', (payload) => {
    if (player.duration > 0) {
      setProgress(payload.currentTime / player.duration);
    }
  });
  useEventListener(player, 'playingChange', ({ isPlaying: nextIsPlaying }) => {
    setIsPlaying(nextIsPlaying);
  });

  useEffect(() => {
    setIsPlaying(player.playing);
  }, [player]);

  useEffect(() => {
    if (player) {
      player.muted = isVideoMuted;
    }
  }, [isVideoMuted, player]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (player) {
        if (nextAppState === 'active' && isVisible !== false && isFocused) {
          player.play();
        } else {
          player.pause();
        }
      }
    });

    return () => {
      subscription.remove();
    };
  }, [player, isVisible, isFocused]);

  useEffect(() => {
    if (player) {
      if (isVisible === false || !isFocused || AppState.currentState !== 'active') {
        player.pause();
      } else {
        player.play();
      }
    }
  }, [isVisible, isFocused, player]);

  return (
    <>
      <VideoView
        player={player}
        style={{ width: '100%', height: '100%' }}
        contentFit={expanded ? 'contain' : 'cover'}
        nativeControls={expanded}
        onFirstFrameRender={() => setIsReady(true)}
      />
      {!expanded && (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Open video post"
          onPress={onOpen}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
        />
      )}
      {!isReady && post.video_thumbnail_url && (
        <Image
          source={{ uri: post.video_thumbnail_url }}
          style={{ position: 'absolute', width: '100%', height: '100%', zIndex: 1 }}
          contentFit={expanded ? 'contain' : 'cover'}
          recyclingKey={post.video_thumbnail_url}
          cachePolicy="memory-disk"
        />
      )}
      <TouchableOpacity
        style={[stylesheet.muteButtonOverlay, { zIndex: 2 }]}
        onPress={(e) => {
          e.stopPropagation();
          setIsVideoMuted(!isVideoMuted);
        }}
        activeOpacity={0.8}
      >
        <Ionicons name={isVideoMuted ? 'volume-mute' : 'volume-medium'} size={20} color="#FFFFFF" />
      </TouchableOpacity>
      {!expanded && (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? 'Pause video' : 'Play video'}
          onPress={(event) => {
            event.stopPropagation();
            if (player.playing) {
              player.pause();
            } else {
              player.play();
            }
          }}
          style={{
            position: 'absolute',
            left: 12,
            bottom: 12,
            zIndex: 3,
            backgroundColor: 'rgba(0,0,0,0.75)',
            padding: 10,
            borderRadius: 24,
          }}
        >
          <Ionicons name={isPlaying ? 'pause' : 'play'} size={20} color="#FFFFFF" />
        </TouchableOpacity>
      )}

      <View
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          height: 3,
          backgroundColor: 'rgba(255, 255, 255, 0.3)',
          zIndex: 2,
        }}
      >
        <View
          style={{
            height: '100%',
            backgroundColor: theme.colors.TEXT_PRIMARY,
            width: `${Math.min(100, Math.max(0, progress * 100))}%`,
          }}
        />
      </View>
    </>
  );
});

const PostVideo = React.memo(function PostVideo(props: React.ComponentProps<typeof ActivePostVideo>) {
  const focused = useIsFocused();
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => setActive(state === 'active'));
    return () => subscription.remove();
  }, []);
  // Pausing alone leaves decoders and video surfaces allocated for every slide.
  if (props.isVisible === false || !focused || !active) {
    return props.post.video_thumbnail_url ? (
      <Image
        source={{ uri: props.post.video_thumbnail_url }}
        style={{ width: '100%', height: '100%' }}
        contentFit="cover"
        recyclingKey={props.post.video_thumbnail_url}
        cachePolicy="memory-disk"
      />
    ) : <View style={{ width: '100%', height: '100%', backgroundColor: '#101510' }} />;
  }
  return <ActivePostVideo {...props} />;
});


/**
 * A shoppable, adaptive image layout for existing For Sale posts.
 * It never represents multiple products: every tile belongs to the same listing.
 * Mixed photo/video posts keep the existing carousel to preserve playback.
 */
function MarketplaceFeedCollage({
  images,
  price,
  onOpen,
}: {
  images: string[];
  price?: number;
  onOpen: (index: number) => void;
}) {
  const { theme } = useUnistyles();
  const visible = images.slice(0, 3);
  const more = Math.max(0, images.length - visible.length);
  const tile = (url: string, index: number, height: number, showMore = false) => (
    <TouchableOpacity
      key={`${url}-${index}`}
      accessibilityRole="button"
      accessibilityLabel={`View listing photo ${index + 1} of ${images.length}`}
      activeOpacity={0.86}
      onPress={() => onOpen(index)}
      style={{ flex: 1, height, overflow: 'hidden', backgroundColor: theme.colors.SURFACE_ALT }}
    >
      <Image
        source={{ uri: StorageService.getOptimizedImageUrl(url, 720) || url }}
        style={{ width: '100%', height: '100%' }}
        contentFit="cover"
        recyclingKey={url}
        cachePolicy="memory-disk"
        transition={120}
      />
      {showMore && more > 0 && (
        <View
          style={{
            position: 'absolute', top: 0, bottom: 0, left: 0, right: 0,
            justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(0,0,0,0.55)',
          }}
        >
          <Text style={{ color: '#FFFFFF', fontFamily: 'Outfit-Bold', fontSize: 22 }}>
            +{more}
          </Text>
        </View>
      )}
    </TouchableOpacity>
  );

  return (
    <View style={{ marginHorizontal: 16, marginBottom: 12, borderRadius: 16, overflow: 'hidden' }}>
      <View style={{ height: 228, flexDirection: 'row', gap: 3 }}>
        <View style={{ flex: 1.7 }}>
          {tile(visible[0], 0, 228)}
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          {visible.length === 2
            ? tile(visible[1], 1, 228)
            : (
              <>
                {tile(visible[1], 1, 112)}
                {tile(visible[2], 2, 113, true)}
              </>
            )}
        </View>
      </View>
      {typeof price === 'number' && Number.isFinite(price) && (
        <View
          style={{
            position: 'absolute', bottom: 10, right: 10,
            backgroundColor: 'rgba(7,24,13,0.92)', borderRadius: 10,
            paddingHorizontal: 12, paddingVertical: 7,
          }}
        >
          <Text style={{ color: '#FFFFFF', fontFamily: 'Outfit-Bold', fontSize: 14 }}>
            {formatPrice(price)}
          </Text>
        </View>
      )}
    </View>
  );
}

type PostLikeResult = { liked_by?: string[] | null; is_liked: boolean; likes_count: number } | null;

// Network calls live outside the component so the React Compiler can optimise PostCard:
// it skips any component whose body has try/finally, a throw inside try, or import().
async function togglePostLikeRemote(postId: string, userId: string): Promise<PostLikeResult> {
  const { data, error } = await supabase.rpc('toggle_post_like', {
    p_post_id: postId,
    p_user_id: userId,
  });
  if (error) throw error;
  return data as PostLikeResult;
}

function notifyPostLike(postId: string, userId: string, liked: boolean) {
  void import('../../lib/notifications/notification-triggers')
    .then(({ NotificationTriggers }) =>
      liked
        ? NotificationTriggers.onPostLiked(postId, userId)
        : NotificationTriggers.onPostUnliked(postId, userId)
    )
    .catch(() => {});
}

async function setPostBookmarkRemote(postId: string, userId: string, saved: boolean) {
  const result = saved
    ? await supabase.from('post_bookmarks').insert({ post_id: postId, user_id: userId })
    : await supabase.from('post_bookmarks').delete().match({ post_id: postId, user_id: userId });
  // 23505: already saved, which is what the user asked for.
  if (result.error && !(saved && result.error.code === '23505')) throw result.error;
}

async function deletePostEverywhere(postId: string) {
  await Promise.allSettled([
    supabase.from('comments').delete().eq('post_id', postId),
    supabase.from('post_likes').delete().eq('post_id', postId),
    supabase.from('saved_posts').delete().eq('post_id', postId),
    supabase.from('notifications').delete().eq('post_id', postId),
    supabase.from('moderation_queue').delete().eq('content_id', postId).eq('table_name', 'posts'),
  ]);
  const { error } = await supabase.from('posts').delete().eq('id', postId);
  if (error) throw error;
}

/** Opens the share sheet; resolves true when the user actually shared. */
async function sharePostLink(post: Post) {
  const shareKind =
    post.category === 'For Sale' || post.category === 'Giveaway'
      ? 'marketplace'
      : post.category === 'Event'
        ? 'events'
        : 'posts';
  const shareUrl = `https://app.yrdly.ng/${shareKind}/${post.id}`;
  const title = post.title || (post.text ? post.text.substring(0, 60) : 'Check this post out');

  // Include URL in message body so WhatsApp and other apps render it
  // as a tappable deep link on both iOS and Android
  const result = await Share.share(
    {
      message: Platform.OS === 'android' ? `${title}\n${shareUrl}` : title,
      url: shareUrl, // iOS-only field, ignored on Android
      title: 'YRDLY Post',
    },
    { dialogTitle: 'Share post' }
  );
  return result.action === Share.sharedAction;
}

export const PostCard = React.memo(
  function PostCard({
    post,
    onPress,
    onLike,
    onComment,
    onShare,
    isVisible,
    onOpenImageViewer,
    onDelete,
    expanded = false,
  }: PostCardProps) {
    const { width, height: windowHeight } = useWindowDimensions();
    const router = useRouter();
    const { user: currentUser, profile, updateProfile } = useAuth();
    const allowSocial = supportsPostEngagement(post.category);
    const { showToast } = useToast();

    const [imageHeights, setImageHeights] = useState<Record<string, number>>({});
    const [mediaWidth, setMediaWidth] = useState(width);
    const imageDisplayWidth = mediaWidth;
    // FlashList reuses this card for other posts: these reset when the post changes, so a
    // recycled card never opens expanded or on another post's third photo.
    const [isExpanded, setIsExpanded] = useRecyclingState(false, [post.id]);

    const [likesCount, setLikesCount] = useState(post.liked_by?.length || 0);
    const [isLiked, setIsLiked] = useState(
      currentUser ? (post.liked_by || []).includes(currentUser.id) : false
    );
    const [shareCount, setShareCount] = useState(post.share_count || 0);
    const [isBookmarked, setIsBookmarked] = useState(false);
    const bookmarkPending = useRef(false),
      likePending = useRef(false);
    const bookmarkRevision = useRef(0);

    const { theme } = useUnistyles();
    const stylesheet = _stylesheet;

    // Sync state when post prop changes (crucial for FlashList cell recycling)
    useEffect(() => {
      setLikesCount(post.liked_by?.length || 0);
      setIsLiked(currentUser ? (post.liked_by || []).includes(currentUser.id) : false);
      setShareCount(post.share_count || 0);
    }, [post.liked_by, currentUser?.id, post.id]);
    useEffect(() => {
      let active = true;
      const revision = ++bookmarkRevision.current;
      setIsBookmarked(false);
      if (currentUser)
        void supabase
          .from('post_bookmarks')
          .select('id')
          .eq('post_id', post.id)
          .eq('user_id', currentUser.id)
          .maybeSingle()
          .then(({ data }) => {
            if (active && revision === bookmarkRevision.current) setIsBookmarked(!!data);
          });
      const listener = DeviceEventEmitter.addListener('post_bookmark_updated', (event) => {
        if (event.postId === post.id && event.userId === currentUser?.id) {
          bookmarkRevision.current++;
          setIsBookmarked(event.saved);
        }
      });
      return () => {
        active = false;
        listener.remove();
      };
    }, [post.id, currentUser?.id]);

    const [activeImageIndex, setActiveImageIndex] = useRecyclingState(0, [post.id]);
    const [isVideoMuted, setIsVideoMuted] = useState(true);
    const [videoAspectRatio, setVideoAspectRatio] = useState<number | null>(null);
    const [videoAspects, setVideoAspects] = useState<Record<string, number>>({});

    useEffect(() => {
      if (!post.video_urls?.[0]) return;

      if (post.image_width && post.image_height) {
        setVideoAspectRatio(post.image_width / post.image_height);
        return;
      }

      if (post.video_thumbnail_url) {
        void Image.loadAsync(post.video_thumbnail_url, { maxWidth: 1200, maxHeight: 1200 })
          .then((image) => {
            if (image.width > 0 && image.height > 0) {
              setVideoAspectRatio(image.width / image.height);
            }
          })
          .catch(() => {});
      }
    }, [post.video_urls, post.video_thumbnail_url, post.image_width, post.image_height]);

    const effectiveVideoAspect =
      videoAspectRatio &&
      !isNaN(videoAspectRatio) &&
      isFinite(videoAspectRatio) &&
      videoAspectRatio > 0
        ? expanded
          ? videoAspectRatio
          : Math.min(Math.max(videoAspectRatio, 0.5), 3)
        : 4 / 5;

    const lastTapRef = useRef(0);
    const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const heartScale = useSharedValue(0);
    const heartOpacity = useSharedValue(0);

    const parsedUrls = mediaUrls(post.image_urls);
    const urls = parsedUrls.length > 0 ? parsedUrls : mediaUrls(post.image_url);
    const legacyVideoUrl = (post as any).video_url;

    const showMarketplaceCollage =
      !expanded &&
      post.category === 'For Sale' &&
      urls.length >= 2 &&
      !mediaUrls(post.video_urls).length &&
      !mediaUrls(legacyVideoUrl).length;

    const mediaItems = React.useMemo(() => {
      const items: Array<{ type: 'video' | 'image'; url: string }> = [];

      const parsedVideoUrls = mediaUrls(post.video_urls);
      const videoUrls =
        parsedVideoUrls.length > 0
          ? parsedVideoUrls
          : mediaUrls(legacyVideoUrl);

      videoUrls.forEach((url: string) => {
        if (url) items.push({ type: 'video', url });
      });

      urls.forEach((url: string) => {
        if (url) items.push({ type: 'image', url });
      });

      return items;
    }, [post.video_urls, legacyVideoUrl, urls]);

    useEffect(() => {
      if (isVisible === false) {
        setIsVideoMuted(true);
      }
    }, [isVisible]);

    useEffect(() => {
      let active = true;
      urls.forEach((url: string) => {
        if (!url || imageHeights[url]) return;

        if (url === urls[0] && post.image_width && post.image_height) {
          const displayHeight = (post.image_height / post.image_width) * imageDisplayWidth;
          setImageHeights((prev) => ({ ...prev, [url]: displayHeight }));
          return;
        }

        void Image.loadAsync(url, { maxWidth: 1600, maxHeight: 1600 })
          .then((image) => {
            if (!active || !image.width || !image.height) return;
            const displayHeight = (image.height / image.width) * imageDisplayWidth;
            setImageHeights((prev) => ({ ...prev, [url]: displayHeight }));
          })
          .catch(() => {
            // Keep the existing aspect-ratio fallback when metadata cannot load.
          });
      });
      return () => { active = false; };
    }, [urls, post.image_width, post.image_height, imageDisplayWidth]);

    // Clamp rendered height: min 4:5 portrait, max 1.91:1 landscape
    const getImageHeight = (url: string): number => {
      const containerWidth = mediaWidth;

      // First prefer exact dimensions if available for this specific post
      if (url === urls[0] && post.image_width && post.image_height) {
        const aspect = post.image_width / post.image_height;
        if (!isNaN(aspect) && isFinite(aspect) && aspect > 0) {
          const clampedAspect = expanded ? aspect : Math.min(Math.max(aspect, 0.5), 3);
          return containerWidth / clampedAspect;
        }
      }

      // Fallback to loaded heights
      const rawHeight = imageHeights[url];
      if (rawHeight && rawHeight > 0) {
        const rawAspect = containerWidth / rawHeight;
        if (!isNaN(rawAspect) && isFinite(rawAspect) && rawAspect > 0) {
          const clampedAspect = expanded ? rawAspect : Math.min(Math.max(rawAspect, 0.5), 3);
          return containerWidth / clampedAspect;
        }
      }

      // Fallback square
      return containerWidth;
    };

    const triggerHeartAnimation = () => {
      heartScale.set(
        withSequence(
          withTiming(0, { duration: 0 }),
          withSpring(1.2, { damping: 10, stiffness: 100 }),
          withTiming(1, { duration: 100 }),
          withTiming(0, { duration: 200 })
        )
      );
      heartOpacity.set(
        withSequence(
          withTiming(0, { duration: 0 }),
          withTiming(1, { duration: 100 }),
          withTiming(1, { duration: 400 }),
          withTiming(0, { duration: 200 })
        )
      );
    };

    // The like button's own heart pops when you like, like Instagram's.
    const likePop = useSharedValue(1);
    const likePopStyle = useAnimatedStyle(() => ({ transform: [{ scale: likePop.value }] }));

    const heartAnimatedStyle = useAnimatedStyle(() => ({
      opacity: heartOpacity.value,
      transform: [{ scale: heartScale.value }],
    }));

    const handleImageTap = (index: number) => {
      const now = Date.now();
      const DOUBLE_PRESS_DELAY = 300;

      if (now - lastTapRef.current < DOUBLE_PRESS_DELAY) {
        if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
        lastTapRef.current = 0;

        if (allowSocial && !isLiked) {
          handleLike();
        }
        if (allowSocial) {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          triggerHeartAnimation();
        }
      } else {
        lastTapRef.current = now;
        singleTapTimerRef.current = setTimeout(() => {
          if ((post.category === 'For Sale' || post.category === 'Event') && onPress) {
            onPress();
          } else if (!expanded) {
            localCache.putPost(post);
            router.push(`/posts/${post.id}` as any);
          } else if (onOpenImageViewer) {
            onOpenImageViewer(
              urls.map((u: string) => ({ uri: u })),
              index
            );
          }
        }, DOUBLE_PRESS_DELAY);
      }
    };

    const handleLike = () => {
      if (!allowSocial || !currentUser || likePending.current) return;
      likePending.current = true;

      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const newIsLiked = !isLiked;
      if (newIsLiked) {
        likePop.set(
          withSequence(
            withTiming(1.35, { duration: 120 }),
            withSpring(1, { damping: 8, stiffness: 220 })
          )
        );
      }
      setIsLiked(newIsLiked);
      setLikesCount((prev) => (newIsLiked ? prev + 1 : prev - 1));
      if (onLike) onLike();

      togglePostLikeRemote(post.id, currentUser.id)
        .then((data) => {
          const newLikedBy = (data?.liked_by || []) as string[];
          if (data) {
            setIsLiked(data.is_liked);
            setLikesCount(data.likes_count);
          }

          localCache.updatePost(post.id, { liked_by: newLikedBy });
          DeviceEventEmitter.emit('post_updated', {
            postId: post.id,
            updates: { liked_by: newLikedBy },
          });
          notifyPostLike(post.id, currentUser.id, newIsLiked);
        })
        .catch((e) => {
          console.error('Error liking post:', e);
          // Revert optimistic update on failure
          setIsLiked(!newIsLiked);
          setLikesCount((prev) => (newIsLiked ? prev - 1 : prev + 1));
          DeviceEventEmitter.emit('post_updated', {
            postId: post.id,
            updates: { liked_by: post.liked_by || [] },
          });
        })
        .finally(() => {
          likePending.current = false;
        });
    };

    const handleBookmark = () => {
      if (!currentUser || bookmarkPending.current) return;
      bookmarkPending.current = true;
      bookmarkRevision.current++;
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const next = !isBookmarked;
      setIsBookmarked(next);
      setPostBookmarkRemote(post.id, currentUser.id, next)
        .then(() => {
          DeviceEventEmitter.emit('post_bookmark_updated', {
            postId: post.id,
            userId: currentUser.id,
            saved: next,
          });
          if (next) showToast({ message: 'Saved' });
        })
        .catch(() => {
          setIsBookmarked(!next);
          showToast({ message: 'Could not update saved post. Try again.' });
        })
        .finally(() => {
          bookmarkPending.current = false;
        });
    };

    const handleMoreOptions = () => {
      const isOwnPost = currentUser?.id === post.user_id;

      if (isOwnPost) {
        if (Platform.OS === 'ios') {
          ActionSheetIOS.showActionSheetWithOptions(
            { options: ['Cancel', 'Delete Post'], cancelButtonIndex: 0, destructiveButtonIndex: 1 },
            (buttonIndex) => {
              if (buttonIndex === 1) handleDeletePost();
            }
          );
        } else {
          Alert.alert('Post Options', '', [
            { text: 'Delete Post', onPress: handleDeletePost, style: 'destructive' },
            { text: 'Cancel', style: 'cancel' },
          ]);
        }
      } else {
        const options = ['Cancel', 'Report Post', 'Block User'];
        if (Platform.OS === 'ios') {
          ActionSheetIOS.showActionSheetWithOptions(
            { options, cancelButtonIndex: 0, destructiveButtonIndex: 2 },
            (buttonIndex) => {
              if (buttonIndex === 1) handleReport();
              if (buttonIndex === 2) handleBlock();
            }
          );
        } else {
          Alert.alert('Options', '', [
            { text: 'Report Post', onPress: handleReport },
            { text: 'Block User', onPress: handleBlock, style: 'destructive' },
            { text: 'Cancel', style: 'cancel' },
          ]);
        }
      }
    };

    const handleDeletePost = () => {
      Alert.alert('Delete Post', 'Are you sure you want to delete this post?', [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            if (!currentUser) return;
            if (onDelete) {
              onDelete(post.id);
              return;
            }
            await deletePostEverywhere(post.id).then(
              () => {
                DeviceEventEmitter.emit('post_deleted', post.id);
                Alert.alert('Success', 'Post deleted.');
              },
              (e: any) => Alert.alert('Error', e?.message || 'Failed to delete post.')
            );
          },
        },
      ]);
    };

    const handleReport = () => {
      Alert.alert('Report Post', 'Choose the type of report you want to submit.', [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Other issue',
          onPress: () => router.push({ pathname: '/settings/report', params: { reported_post_id: post.id } } as any),
        },
        {
          text: 'Child safety',
          style: 'destructive',
          onPress: () => router.push({ pathname: '/settings/report', params: { reported_post_id: post.id, category: 'Child safety' } } as any),
        },
      ]);
    };

    const handleBlock = () => {
      Alert.alert('Block User', 'You will no longer see content from this user.', [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Block',
          style: 'destructive',
          onPress: async () => {
            if (!currentUser) return;
            const currentBlocks = profile?.blocked_users || [];
            if (!currentBlocks.includes(post.user_id)) {
              await updateProfile({ blocked_users: [...currentBlocks, post.user_id] });
            }
            await supabase
              .from('user_blocks')
              .insert({ blocker_id: currentUser.id, blocked_id: post.user_id });
            Alert.alert('Success', 'User blocked.');
          },
        },
      ]);
    };

    const handleShare = () => {
      sharePostLink(post)
        .then((shared) => {
          // Increment share count locally and in db only if actually shared
          if (shared) {
            const newCount = (post.share_count || 0) + 1;
            setShareCount(newCount);
            supabase
              .from('posts')
              .update({ share_count: newCount })
              .eq('id', post.id)
              .then(
                () => {},
                (err) => console.error('Error updating share count:', err)
              );
          }
          if (onShare) onShare();
        })
        .catch((error) => console.error('Error sharing post:', error));
    };

    const getInitials = (name?: string) => {
      return name ? name.charAt(0).toUpperCase() : '?';
    };

    // Ward, then the widest area we know. Plain statements: the React Compiler cannot
    // handle this chain of || inside JSX.
    const postWard = post.ward || post.user?.location?.ward;
    let postArea = post.lga || post.user?.location?.lga;
    if (!postArea) postArea = post.state || post.user?.location?.state;
    const postPlace = [postWard, postArea].filter(Boolean).join(', ') || '@neighbour';

    return (
      <View
        style={{
          backgroundColor: theme.colors.SURFACE,
          marginBottom: 8,
          paddingTop: 16,
          paddingBottom: 4,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.SURFACE,
        }}
      >
        {/* Header Info */}
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => {
            if (post.category === 'For Sale' && onPress) onPress();
            else if (post.category === 'Event' && onPress) onPress();
            else if (onComment) onComment();
          }}
          style={{
            flexDirection: 'row',
            alignItems: 'flex-start',
            paddingHorizontal: 20,
            marginBottom: 14,
          }}
        >
          <TouchableOpacity
            style={{ flexDirection: 'row', alignItems: 'flex-start', flex: 1, marginRight: 10 }}
            onPress={(e) => {
              e.stopPropagation();
              router.push(`/profile/${post.user_id}` as any);
            }}
          >
            <Avatar
              url={post.user?.avatar_url || post.author_image}
              name={post.user?.name || post.author_name}
              size={150}
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                borderWidth: 1,
                borderColor: theme.colors.GLASS_BORDER,
                backgroundColor: theme.colors.SURFACE,
                overflow: 'hidden',
                flexShrink: 0,
              }}
            />
            <View style={{ flex: 1, marginLeft: 12 }}>
              {/* Two fixed lines, whatever the name's length: the name shrinks and ends
                  in "…" with the badge kept beside it, then time · place on one line. */}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Text
                  style={{
                    flexShrink: 1,
                    fontFamily: 'Outfit-Bold',
                    fontWeight: '700',
                    fontSize: 15,
                    color: theme.colors.TEXT_PRIMARY,
                  }}
                  numberOfLines={1}
                >
                  {post.user?.name || post.author_name || 'Anonymous'}
                </Text>
                {(post.user as any)?.phone_verified && (
                  <View style={{ flexShrink: 0 }}>
                    <VerifiedBadge size={15} />
                  </View>
                )}
              </View>
              <Text
                numberOfLines={1}
                style={{
                  marginTop: 2,
                  fontFamily: 'Inter-Regular',
                  fontSize: 12,
                  color: theme.colors.LABEL,
                }}
              >
                {[timeAgo(post.timestamp || post.created_at), postPlace].filter(Boolean).join(' · ')}
              </Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={(e) => {
              e.stopPropagation();
              handleMoreOptions();
            }}
            style={{ padding: 4, marginTop: 2 }}
          >
            <Ionicons name="ellipsis-horizontal" size={20} color={theme.colors.LABEL} />
          </TouchableOpacity>
        </TouchableOpacity>

        {/* Title & Body Text */}
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => {
            if (post.category === 'For Sale' && onPress) onPress();
            else if (post.category === 'Event' && onPress) onPress();
            else if (onComment) onComment();
          }}
          style={{
            paddingHorizontal: 20,
            marginBottom: urls.length > 0 || post.video_urls?.[0] ? 14 : 0,
          }}
        >
          <View
            style={{
              marginBottom: 8,
              alignSelf: 'flex-start',
              paddingHorizontal: 8,
              paddingVertical: 4,
              borderRadius: 6,
              backgroundColor:
                post.category === 'Event'
                  ? 'rgba(130,219,126,0.15)'
                  : post.category === 'For Sale' || post.category === 'Selling'
                    ? 'rgba(255, 171, 0, 0.15)'
                    : post.category === 'Wanted'
                      ? 'rgba(255, 82, 82, 0.15)'
                      : post.category === 'Request'
                        ? 'rgba(68, 138, 255, 0.15)'
                        : post.category === 'Recommendation'
                          ? 'rgba(179, 136, 255, 0.15)'
                          : post.category === 'Giveaway'
                            ? 'rgba(0, 230, 118, 0.15)'
                            : theme.colors.SURFACE_ALT,
            }}
          >
            <Text
              style={{
                fontFamily: 'Inter-SemiBold',
                fontSize: 10,
                color:
                  post.category === 'Event'
                    ? theme.colors.G
                    : post.category === 'For Sale' || post.category === 'Selling'
                      ? '#FFAB00'
                      : post.category === 'Wanted'
                        ? '#FF5252'
                        : post.category === 'Request'
                          ? '#448AFF'
                          : post.category === 'Recommendation'
                            ? '#B388FF'
                            : post.category === 'Giveaway'
                              ? '#00E676'
                              : theme.colors.MUTED,
                textTransform: 'uppercase',
              }}
            >
              {post.category === 'For Sale' ? 'Selling' : post.category || 'General Post'}
            </Text>
          </View>

          {!!post.title && (
            <Text
              style={{
                fontFamily: 'Outfit-Bold',
                fontWeight: '700',
                fontSize: 16,
                color: theme.colors.TEXT_PRIMARY,
                marginBottom: 6,
              }}
            >
              {post.title}
            </Text>
          )}
          <DailyPromptQuote promptId={post.daily_prompt_id} />
          <DailyChallengeQuote challengeId={post.daily_challenge_id} />
          {!!post.text &&
            (() => {
              const maxLength = 180;
              const shouldTruncate = post.text.length > maxLength;
              const displayText =
                isExpanded || !shouldTruncate ? post.text : post.text.slice(0, maxLength) + '…';
              return (
                <View>
                  <Text
                    style={{
                      fontFamily: 'Inter-Regular',
                      fontSize: 15,
                      color: theme.colors.TEXT_PRIMARY,
                      lineHeight: 24,
                    }}
                  >
                    {displayText}
                  </Text>
                  {shouldTruncate && (
                    <TouchableOpacity
                      onPress={(e) => {
                        e.stopPropagation();
                        setIsExpanded(!isExpanded);
                      }}
                      style={{ marginTop: 4 }}
                    >
                      <Text
                        style={{
                          fontFamily: 'Inter-SemiBold',
                          fontWeight: '600',
                          fontSize: 13,
                          color: theme.colors.MUTED,
                        }}
                      >
                        {isExpanded ? 'Show less' : 'Read more'}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
              );
            })()}
        </TouchableOpacity>

        {/* Marketplace collage for photo-only listings; other posts keep swipeable media. */}
        {showMarketplaceCollage && (
          <MarketplaceFeedCollage
            images={urls}
            price={post.price}
            onOpen={handleImageTap}
          />
        )}

        {/* Media Carousel (Unified Images & Videos) */}
        {!showMarketplaceCollage && mediaItems.length > 0 && (
          <View
            onLayout={(event) => setMediaWidth(event.nativeEvent.layout.width)}
            style={{ position: 'relative', marginBottom: 12 }}
          >
            <FlatList
              data={mediaItems}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              keyExtractor={(item, index) => `${item.type}-${index}-${item.url}`}
              onMomentumScrollEnd={(e) => {
                const slide = Math.round(e.nativeEvent.contentOffset.x / mediaWidth);
                if (slide !== activeImageIndex) setActiveImageIndex(slide);
              }}
              renderItem={({ item, index }) => {
                const aspect = videoAspects[item.url] || effectiveVideoAspect;
                const containerHeight =
                  item.type === 'video'
                    ? expanded
                      ? mediaWidth / aspect
                      : Math.min(
                          mediaWidth / Math.min(3, Math.max(0.5, aspect)),
                          mediaWidth * 1.25,
                          windowHeight * 0.55
                        )
                    : getImageHeight(item.url);

                if (item.type === 'video') {
                  return (
                    <View
                      style={{
                        width: mediaWidth,
                        height: containerHeight,
                        borderRadius: 0,
                        overflow: 'hidden',
                        backgroundColor: theme.colors.DARK,
                      }}
                    >
                      <PostVideo
                        post={post}
                        videoUrl={item.url}
                        onAspect={(aspect) =>
                          setVideoAspects((previous) =>
                            previous[item.url] === aspect
                              ? previous
                              : { ...previous, [item.url]: aspect }
                          )
                        }
                        expanded={expanded}
                        onOpen={() => {
                          if (
                            (post.category === 'For Sale' || post.category === 'Event') &&
                            onPress
                          ) {
                            onPress();
                            return;
                          }
                          localCache.putPost(post);
                          router.push(`/posts/${post.id}` as any);
                        }}
                        isVisible={isVisible !== false && activeImageIndex === index}
                        isVideoMuted={isVideoMuted}
                        setIsVideoMuted={setIsVideoMuted}
                      />
                    </View>
                  );
                }

                const imageIndex = mediaItems
                  .slice(0, index)
                  .filter((m) => m.type === 'image').length;

                return (
                  <TouchableOpacity
                    activeOpacity={0.95}
                    onPress={() => handleImageTap(imageIndex)}
                    style={{
                      width: mediaWidth,
                      height: containerHeight,
                      borderRadius: 0,
                      overflow: 'hidden',
                      backgroundColor: 'transparent',
                    }}
                  >
                    <Image
                      source={{
                        uri: StorageService.getOptimizedImageUrl(item.url, 800) || item.url,
                      }}
                      style={{ width: '100%', height: '100%' }}
                      contentFit="contain"
                      recyclingKey={item.url}
                      cachePolicy="memory-disk"
                      transition={120}
                      onLoad={(event) => {
                        if (event.source.width && event.source.height)
                          setImageHeights((previous) => ({
                            ...previous,
                            [item.url]: (mediaWidth * event.source.height) / event.source.width,
                          }));
                      }}
                    />

                    <Animated.View style={[stylesheet.heartOverlay, heartAnimatedStyle]}>
                      <Ionicons
                        name="heart"
                        size={100}
                        color={theme.colors.ACTION}
                        style={stylesheet.heartShadow}
                      />
                    </Animated.View>
                  </TouchableOpacity>
                );
              }}
            />
            {mediaItems.length > 1 && (
              <View style={stylesheet.paginationDots}>
                {mediaItems.map((_: any, i: number) => (
                  <View
                    key={i}
                    style={[
                      stylesheet.carouselDot,
                      activeImageIndex === i
                        ? [stylesheet.activeDot, { backgroundColor: theme.colors.G }]
                        : stylesheet.inactiveDot,
                    ]}
                  />
                ))}
              </View>
            )}
          </View>
        )}

        {/* Price / Category badge if applicable */}
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => {
            if (post.category === 'For Sale' && onPress) onPress();
            else if (post.category === 'Event' && onPress) onPress();
            else if (onComment) onComment();
          }}
        >
          {(post.category === 'For Sale' || post.category === 'Event') &&
            !showMarketplaceCollage &&
            post.price !== undefined && (
              <View style={{ paddingHorizontal: 20, marginBottom: 8 }}>
                <Text
                  style={{
                    fontFamily: 'Outfit-Bold',
                    fontWeight: '800',
                    fontSize: 16,
                    color: theme.colors.ACTION,
                  }}
                >
                  {post.category === 'Event' && (post.price === 0 || !post.price)
                    ? 'FREE'
                    : formatPrice(post.price)}
                </Text>
              </View>
            )}
        </TouchableOpacity>

        {/* Action Row */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingTop: 14,
            paddingBottom: 10,
            paddingHorizontal: 20,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 24 }}>
            {allowSocial && <TouchableOpacity
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingVertical: 6,
                paddingHorizontal: 4,
              }}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              activeOpacity={0.6}
              onPress={(e) => {
                e.stopPropagation();
                handleLike();
              }}
            >
              <Animated.View style={likePopStyle}>
                <Ionicons
                  name={isLiked ? 'heart' : 'heart-outline'}
                  size={20}
                  color={isLiked ? theme.colors.G : theme.colors.MUTED}
                />
              </Animated.View>
              {likesCount > 0 && (
                <Text
                  style={{
                    fontFamily: 'Inter-Regular',
                    fontSize: 13,
                    color: isLiked ? theme.colors.G : theme.colors.MUTED,
                    marginLeft: 6,
                  }}
                >
                  {likesCount}
                </Text>
              )}
            </TouchableOpacity>}

            {allowSocial ? (
              <TouchableOpacity
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingVertical: 6,
                  paddingHorizontal: 4,
                }}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                activeOpacity={0.6}
                onPress={(e) => {
                  e.stopPropagation();
                  if (onComment) onComment();
                }}
              >
                <Ionicons name="chatbubble-ellipses-outline" size={19} color={theme.colors.MUTED} />
                {post.comment_count > 0 && (
                  <Text
                    style={{
                      fontFamily: 'Inter-Regular',
                      fontSize: 13,
                      color: theme.colors.MUTED,
                      marginLeft: 6,
                    }}
                  >
                    {post.comment_count}
                  </Text>
                )}
              </TouchableOpacity>
            ) : ['For Sale', 'Selling', 'Giveaway'].includes(post.category || '') ? (
              <TouchableOpacity
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingVertical: 6,
                  paddingHorizontal: 4,
                }}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                activeOpacity={0.6}
                onPress={(e) => {
                  e.stopPropagation();
                  if (onPress) onPress();
                }}
              >
                <Ionicons name="chatbox-outline" size={19} color={theme.colors.MUTED} />
                <Text
                  style={{
                    fontFamily: 'Inter-Regular',
                    fontSize: 13,
                    color: theme.colors.MUTED,
                    marginLeft: 6,
                  }}
                >
                  Message
                </Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingVertical: 6,
                paddingHorizontal: 4,
              }}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              activeOpacity={0.6}
              onPress={(e) => {
                e.stopPropagation();
                handleShare();
              }}
            >
              <Entypo name="forward" size={19} color={theme.colors.MUTED} />
              {shareCount > 0 && (
                <Text
                  style={{
                    fontFamily: 'Inter-Regular',
                    fontSize: 13,
                    color: theme.colors.MUTED,
                    marginLeft: 6,
                  }}
                >
                  {shareCount}
                </Text>
              )}
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            onPress={(e) => {
              e.stopPropagation();
              handleBookmark();
            }}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            activeOpacity={0.6}
            style={{ padding: 6 }}
          >
            <Ionicons
              name={isBookmarked ? 'bookmark' : 'bookmark-outline'}
              size={19}
              color={isBookmarked ? theme.colors.G : theme.colors.MUTED}
            />
          </TouchableOpacity>
        </View>
      </View>
    );
  },
  (prevProps, nextProps) => {
    const prevLikes = prevProps.post.liked_by || [];
    const nextLikes = nextProps.post.liked_by || [];
    const likesEqual =
      prevLikes === nextLikes ||
      (prevLikes.length === nextLikes.length &&
        prevLikes.every((id, idx) => id === nextLikes[idx]));

    return (
      prevProps.post.id === nextProps.post.id &&
      likesEqual &&
      prevProps.post.comment_count === nextProps.post.comment_count &&
      prevProps.isVisible === nextProps.isVisible
    );
  }
);

const _stylesheet = UnistylesStyleSheet.create((theme) => ({
  container: {
    marginHorizontal: 16,
    marginVertical: 8,
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 3,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarText: {
    fontSize: 16,
    fontWeight: 'bold',
  },
  authorText: {
    marginLeft: 10,
    flex: 1,
  },
  authorName: {
    fontSize: 14,
    fontWeight: '600',
  },
  timeAgo: {
    fontSize: 12,
    marginTop: 1,
  },
  categoryBadge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 10,
  },
  categoryText: {
    fontSize: 11,
    fontWeight: '600',
  },
  actionText: {
    fontSize: 14,
    fontWeight: '500',
    marginLeft: 6,
  },
  dot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    marginHorizontal: 12,
  },
  paginationDots: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'absolute',
    bottom: 12,
    left: 0,
    right: 0,
  },
  carouselDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginHorizontal: 4,
  },
  activeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  inactiveDot: {
    backgroundColor: 'rgba(255, 255, 255, 0.6)',
  },
  content: {
    marginBottom: 10,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 6,
  },
  bodyText: {
    fontSize: 15,
    lineHeight: 22,
  },
  imageContainer: {
    width: '100%',
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 12,
    position: 'relative',
  },
  muteButtonOverlay: {
    position: 'absolute',
    bottom: 16,
    right: 16,
    backgroundColor: 'rgba(0,0,0,0.6)',
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
  postImage: {
    width: '100%',
  },
  heartOverlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10,
  },
  heartShadow: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
    elevation: 8,
  },
  imageOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  overlayText: {
    color: theme.colors.TEXT_PRIMARY,
    fontSize: 24,
    fontWeight: 'bold',
  },
  price: {
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 10,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    marginTop: 4,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    paddingRight: 8,
  },
}));
