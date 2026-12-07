import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  Platform,
  ActivityIndicator,
  Keyboard,
  DeviceEventEmitter,
  Alert,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets, SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { ModerationService } from '../../lib/moderation/moderation-service';
import { Feather, Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useIsFocused } from 'expo-router/react-navigation';
import { supabase } from '../../lib/supabase/supabase';
import { useAuth } from '../../hooks/use-supabase-auth';
import { useNotificationRouteAcknowledgement } from '../../hooks/notifications/use-notification-route-ack';
import { PostCard } from '../../components/posts/PostCard';
import { Post } from '../../types';
import { localCache } from '@/lib/offline/local-cache';
import { timeAgo } from '../../lib/shared/utils';
import { supportsPostEngagement } from '../../lib/posts/post-engagement';

import { StorageService } from '../../lib/media/storage-service';
import { CommentItem, CommentType } from '../../components/comments/CommentItem';
import { CommentInput, CommentInputRef } from '../../components/comments/CommentInput';
import { ErrorBoundary } from '../../components/ErrorBoundary';

function PostDetailContent() {
  const { theme } = useUnistyles();
  const stylesheet = _stylesheet;

  const router = useRouter();
  const { id, focusComments } = useLocalSearchParams<{ id: string; focusComments?: string }>();
  const isFocused = useIsFocused();
  const [hasAutoScrolled, setHasAutoScrolled] = useState(false);
  const { user } = useAuth();
  const insets = useSafeAreaInsets();

  const [post, setPost] = useState<Post | null>(() => localCache.getPost(id));
  const allowSocial = supportsPostEngagement(post?.category);
  const [comments, setComments] = useState<CommentType[]>([]);
  const [loading, setLoading] = useState(true);
  const [postLoading, setPostLoading] = useState(true);
  const [postMissing, setPostMissing] = useState(false);
  const [postLoadFailed, setPostLoadFailed] = useState(false);
  useNotificationRouteAcknowledgement(!loading && !!post);
  const [replyingTo, setReplyingTo] = useState<{ id: string; name: string } | null>(null);

  const flatListRef = useRef<FlatList>(null);
  const inputRef = useRef<CommentInputRef>(null);

  // iOS Keyboard Gap Fix
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      () => setKeyboardVisible(true)
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setKeyboardVisible(false)
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const userAvatarSource = React.useMemo(() => {
    if (user?.user_metadata?.avatar_url) {
      return StorageService.getOptimizedImageUrl(user.user_metadata.avatar_url, 100) || '';
    }
    return '';
  }, [user?.user_metadata?.avatar_url]);

  const handleReply = useCallback((item: CommentType) => {
    const username = item.user?.name || item.author_name;
    const parentId = item.parent_id || item.id;
    if (username) {
      setReplyingTo({ id: parentId, name: username });
      setTimeout(() => {
        inputRef.current?.focus();
      }, 100);
    }
  }, []);

  const handleDeleteComment = useCallback(
    async (item: CommentType) => {
      if (!id) return;
      try {
        const { error } = await supabase.from('comments').delete().eq('id', item.id);
        if (error) throw error;
        setComments((prev) => prev.filter((c) => c.id !== item.id));
        if (post) {
          const newCount = Math.max((post.comment_count || 1) - 1, 0);
          setPost((prev) => (prev ? { ...prev, comment_count: newCount } : null));
          DeviceEventEmitter.emit('post_updated', {
            postId: id,
            updates: { comment_count: newCount },
          });
        }
      } catch (e) {
        console.error('Delete comment error:', e);
      }
    },
    [post, id]
  );

  const fetchPost = useCallback(async () => {
    if (!id) {
      setPostLoading(false);
      return null;
    }
    const snapshot = localCache.getPost(id);
    if (snapshot) setPost(snapshot);
    setPostLoading(true);
    setPostMissing(false);
    setPostLoadFailed(false);
    try {
      const { data, error } = await supabase
        .from('posts')
        .select(
          '*, user:public_profiles!posts_user_id_fkey(id, name, avatar_url, location, created_at, phone_verified)'
        )
        .eq('id', id)
        .maybeSingle();

      if (error) throw error;
      if (data) {
        setPost(data);
        localCache.putPost(data);
        return data as Post;
      } else {
        setPost(null);
        localCache.removePost(id);
        setPostMissing(true);
        return null;
      }
    } catch {
      if (!snapshot) {
        setPost(null);
        setPostLoadFailed(true);
      }
      return snapshot;
    } finally {
      setPostLoading(false);
    }
  }, [id]);

  const fetchComments = useCallback(async (allowEngagement: boolean) => {
    if (!id) return;
    if (!allowEngagement) {
      setComments([]);
      setLoading(false);
      return;
    }
    const { data, error } = await supabase
      .from('comments')
      .select('*, user:public_profiles!comments_user_id_fkey(name, avatar_url, phone_verified)')
      .eq('post_id', id)
      .order('timestamp', { ascending: true });

    if (!error && data) {
      if (user?.id) {
        const commentIds = data.map((c) => c.id);
        const { data: likesData } = await supabase
          .from('comment_likes')
          .select('comment_id')
          .eq('user_id', user.id)
          .in('comment_id', commentIds);
        const likedSet = new Set(likesData?.map((l) => l.comment_id) || []);
        setComments(data.map((c) => ({ ...c, is_liked: likedSet.has(c.id) })));
      } else {
        setComments(data);
      }
    }
    setLoading(false);
  }, [id, user?.id]);

  useEffect(() => {
    if (post && !supportsPostEngagement(post.category)) {
      setComments([]);
      setLoading(false);
    }
  }, [post?.category]);

  useEffect(() => {
    const subscription = DeviceEventEmitter.addListener('post_updated', ({ postId, updates }) => {
      if (postId === id) {
        localCache.updatePost(id, updates);
        setPost((previous) => (previous ? { ...previous, ...updates } : previous));
      }
    });
    return () => subscription.remove();
  }, [id]);

  useEffect(() => {
    let active = true;
    let ch: ReturnType<typeof supabase.channel> | null = null;
    void (async () => {
      const loadedPost = await fetchPost();
      const allowEngagement = supportsPostEngagement(loadedPost?.category);
      if (!active) return;
      await fetchComments(allowEngagement);
      if (!active || !allowEngagement) return;

      // Realtime comments
      ch = supabase
      .channel(`comments-${id}-${Date.now()}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'comments',
          filter: `post_id=eq.${id}`,
        },
        (payload) => {
          setComments((prev) =>
            prev.some((comment) => comment.id === payload.new.id)
              ? prev
              : [...prev, payload.new as CommentType]
          );
          setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);
        }
      )
      .subscribe();
    })();

    return () => {
      active = false;
      if (ch) supabase.removeChannel(ch);
    };
  }, [id, fetchPost, fetchComments]);

  useEffect(() => {
    if (focusComments === 'true' && !loading && post && allowSocial && !hasAutoScrolled) {
      setHasAutoScrolled(true);
      setTimeout(() => {
        if (comments.length > 0) {
          try {
            flatListRef.current?.scrollToIndex({ index: 0, animated: true, viewPosition: 0 });
          } catch (e) {
            // fallback if layout isn't fully ready
            flatListRef.current?.scrollToEnd({ animated: true });
          }
        } else {
          flatListRef.current?.scrollToEnd({ animated: true });
        }
        inputRef.current?.focus();
      }, 500);
    }
  }, [focusComments, loading, post, allowSocial, hasAutoScrolled, comments]);

  const handleSendComment = async (text: string, parentId?: string) => {
    if (!allowSocial || !text.trim() || !user || !id) return;
    Keyboard.dismiss();

    try {
      const textMod = await ModerationService.checkText(text.trim());
      if (!textMod.isSafe) {
        Alert.alert('Content Flagged', 'Your comment contains inappropriate language.');
        return;
      }

      const payload = {
        post_id: id,
        user_id: user.id,
        author_name: user.user_metadata?.name || user.email || 'Anonymous',
        author_image: user.user_metadata?.avatar_url || null,
        text: text.trim(),
        timestamp: new Date().toISOString(),
        like_count: 0,
        parent_id: parentId || null,
      };

      const { error } = await supabase.from('comments').insert(payload);
      if (error) throw error;

      // Update post comment count
      if (post) {
        const newCount = (post.comment_count || 0) + 1;
        setPost({ ...post, comment_count: newCount });
        DeviceEventEmitter.emit('post_updated', {
          postId: id,
          updates: { comment_count: newCount },
        });
      }

      // Trigger notification
      const { NotificationTriggers } =
        await import('../../lib/notifications/notification-triggers');
      void NotificationTriggers.onPostCommented(id, user.id).catch(() => {});

      setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);
    } catch (e) {
      console.error('Post comment error:', e);
      throw e;
    }
  };

  const handleLikeComment = useCallback(
    async (item: CommentType) => {
      if (!allowSocial || !user) return;
      const isLiked = item.is_liked;
      const newCount = Math.max(0, (item.like_count || 0) + (isLiked ? -1 : 1));
      setComments((prev) =>
        prev.map((c) => (c.id === item.id ? { ...c, is_liked: !isLiked, like_count: newCount } : c))
      );
      try {
        if (isLiked) {
          await supabase
            .from('comment_likes')
            .delete()
            .match({ comment_id: item.id, user_id: user.id });
        } else {
          await supabase.from('comment_likes').insert({ comment_id: item.id, user_id: user.id });
        }
        await supabase.from('comments').update({ like_count: newCount }).eq('id', item.id);
      } catch (e) {
        console.error('Like comment error:', e);
      }
    },
    [allowSocial, user]
  );

  const commentTree = React.useMemo(() => {
    const rootComments = comments.filter((c) => !c.parent_id);
    return rootComments.map((root) => ({
      ...root,
      replies: comments.filter((c) => c.parent_id === root.id),
    }));
  }, [comments]);

  const renderComment = useCallback(
    ({ item }: { item: CommentType }) => {
      return (
        <CommentItem
          item={item}
          currentUserId={user?.id}
          onReply={handleReply}
          onLike={handleLikeComment}
          onDelete={handleDeleteComment}
        />
      );
    },
    [handleReply, handleLikeComment, handleDeleteComment, user?.id]
  );

  return (
    <KeyboardAvoidingView
      style={[stylesheet.container, { backgroundColor: theme.colors.DARK, paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top + 60 : 0}
    >
      {/* Header */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 20,
          paddingTop: 10,
          paddingBottom: 12,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.GLASS_BORDER,
          backgroundColor: theme.colors.DARK,
        }}
      >
        <TouchableOpacity
          onPress={() => router.back()}
          style={{
            width: 38,
            height: 38,
            borderRadius: 19,
            backgroundColor: theme.colors.SURFACE_ALT,
            borderWidth: 1,
            borderColor: theme.colors.GLASS_BORDER,
            justifyContent: 'center',
            alignItems: 'center',
          }}
        >
          <Ionicons name="chevron-back" size={20} color={theme.colors.TEXT_PRIMARY} />
        </TouchableOpacity>

        <Text
          style={{
            fontFamily: 'Outfit-Bold',
            fontWeight: '700',
            fontSize: 16,
            color: theme.colors.TEXT_PRIMARY,
          }}
        >
          Post
        </Text>

        <View style={{ width: 38 }} />
      </View>

      <View style={{ flex: 1 }}>
        {' '}
        {postLoading && !post ? (
          <View style={stylesheet.center}>
            <ActivityIndicator size="large" color={theme.colors.ACTION} />
          </View>
        ) : !post && (postMissing || postLoadFailed) ? (
          <View style={[stylesheet.center, { paddingHorizontal: 28 }]}>
            <Text
              style={{
                color: theme.colors.TEXT_PRIMARY,
                fontFamily: 'Outfit',
                fontSize: 18,
                textAlign: 'center',
                marginBottom: 8,
              }}
            >
              {postMissing ? 'This post is no longer available' : 'Could not load this post'}
            </Text>
            <Text
              style={{
                color: theme.colors.MUTED,
                fontFamily: 'Inter',
                textAlign: 'center',
                marginBottom: 18,
              }}
            >
              {postMissing
                ? 'It may have been deleted or is no longer visible.'
                : 'Check your connection and try again.'}
            </Text>
            {postLoadFailed ? (
              <TouchableOpacity onPress={fetchPost}>
                <Text style={{ color: theme.colors.ACTION, fontFamily: 'Outfit', fontSize: 16 }}>
                  Try again
                </Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity onPress={() => router.back()}>
                <Text style={{ color: theme.colors.ACTION, fontFamily: 'Outfit', fontSize: 16 }}>
                  Go back
                </Text>
              </TouchableOpacity>
            )}
          </View>
        ) : post && !allowSocial ? (
          <View style={{ flex: 1, padding: 20, gap: 20 }}>
            <PostCard post={post} expanded isVisible={isFocused} />
            <Text style={{ color: theme.colors.MUTED, textAlign: 'center' }}>
              Comments are unavailable for events and marketplace listings.
            </Text>
          </View>
        ) : (
          <FlatList
            ref={flatListRef}
            data={commentTree}
            keyExtractor={(item) => item.id}
            renderItem={renderComment}
            ListHeaderComponent={
              <View style={stylesheet.listHeader}>
                {post ? (
                  <PostCard
                    post={post}
                    expanded
                    isVisible={isFocused}
                    onComment={() => {
                      inputRef.current?.focus();
                      flatListRef.current?.scrollToEnd({ animated: true });
                    }}
                  />
                ) : (
                  <ActivityIndicator size="small" color={theme.colors.ACTION} style={{ padding: 20 }} />
                )}
                <Text
                  style={[
                    stylesheet.commentsTitle,
                    { color: theme.colors.TEXT_PRIMARY, fontFamily: 'Outfit' },
                  ]}
                >
                  Comments ({post?.comment_count || 0})
                </Text>
              </View>
            }
            contentContainerStyle={stylesheet.listContent}
            showsVerticalScrollIndicator={false}
            ListEmptyComponent={
              <View style={stylesheet.emptyContainer}>
                <Feather name="message-square" size={40} color={theme.colors.LABEL} />
                <Text
                  style={[stylesheet.emptyText, { color: theme.colors.MUTED, fontFamily: 'Inter' }]}
                >
                  No comments yet. Be the first!
                </Text>
              </View>
            }
          />
        )}
        {/* Input */}
        {post && allowSocial ? (
          <CommentInput
            ref={inputRef}
            userAvatarSource={userAvatarSource}
            userInitial={(user?.user_metadata?.name || user?.email || '?').charAt(0).toUpperCase()}
            replyingTo={replyingTo}
            onClearReply={() => setReplyingTo(null)}
            onSubmit={handleSendComment}
            InputComponent={TextInput}
          />
        ) : null}
      </View>
    </KeyboardAvoidingView>
  );
}

const _stylesheet = StyleSheet.create((theme) => ({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  backBtn: { width: 40, justifyContent: 'center', alignItems: 'flex-start' },
  headerTitle: { fontSize: 18, fontWeight: 'bold', flex: 1, textAlign: 'center' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  listContent: { paddingBottom: 20 },
  listHeader: { paddingBottom: 10 },
  divider: { height: 8, marginVertical: 10 },
  commentsTitle: { fontSize: 16, fontWeight: 'bold', paddingHorizontal: 16, marginBottom: 10 },
  emptyContainer: { alignItems: 'center', marginTop: 40 },
  emptyText: { fontSize: 14, marginTop: 12 },
}));

export default function PostDetailScreen() {
  const { theme } = useUnistyles();
  const stylesheet = _stylesheet;

  return (
    <ErrorBoundary screenName="PostDetail">
      <PostDetailContent />
    </ErrorBoundary>
  );
}
