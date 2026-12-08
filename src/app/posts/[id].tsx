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
  DeviceEventEmitter,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather, Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useIsFocused } from 'expo-router/react-navigation';
import { supabase } from '../../lib/supabase/supabase';
import { useAuth } from '../../hooks/use-supabase-auth';
import { useNotificationRouteAcknowledgement } from '../../hooks/notifications/use-notification-route-ack';
import { PostCard } from '../../components/posts/PostCard';
import { Post } from '../../types';
import { localCache } from '@/lib/offline/local-cache';
import { supportsPostEngagement } from '../../lib/posts/post-engagement';

import { StorageService } from '../../lib/media/storage-service';
import { CommentItem, CommentType } from '../../components/comments/CommentItem';
import { CommentInput, CommentInputRef } from '../../components/comments/CommentInput';
import { CommentSkeleton } from '../../components/comments/CommentSkeleton';
import { useCommentThread } from '../../hooks/comments/use-comment-thread';
import { ErrorBoundary } from '../../components/ErrorBoundary';

function PostDetailContent() {
  const { theme } = useUnistyles();
  const stylesheet = _stylesheet;

  const router = useRouter();
  const { id, focusComments } = useLocalSearchParams<{ id: string; focusComments?: string }>();
  const isFocused = useIsFocused();
  const [hasAutoScrolled, setHasAutoScrolled] = useState(false);
  const { user, profile } = useAuth();
  const insets = useSafeAreaInsets();

  const [post, setPost] = useState<Post | null>(() => localCache.getPost(id));
  const allowSocial = supportsPostEngagement(post?.category);
  const [postLoading, setPostLoading] = useState(true);
  const [postMissing, setPostMissing] = useState(false);
  const [postLoadFailed, setPostLoadFailed] = useState(false);
  const [replyingTo, setReplyingTo] = useState<{ id: string; name: string } | null>(null);
  const [editing, setEditing] = useState<CommentType | null>(null);

  const flatListRef = useRef<FlatList>(null);
  const inputRef = useRef<CommentInputRef>(null);

  const viewer = React.useMemo(
    () =>
      user
        ? {
            id: user.id,
            name: profile?.name || user.user_metadata?.name || user.email || 'Anonymous',
            avatar: profile?.avatar_url || user.user_metadata?.avatar_url || null,
            verified: !!profile?.phone_verified,
          }
        : null,
    [user, profile?.name, profile?.avatar_url, profile?.phone_verified]
  );

  const thread = useCommentThread({
    postId: post && !postLoading ? id : null,
    enabled: !!post && allowSocial,
    postAuthorId: post?.user_id,
    commentCount: post?.comment_count,
    viewer,
  });
  useNotificationRouteAcknowledgement(!postLoading && !!post);

  const userAvatarSource = React.useMemo(() => {
    const raw = profile?.avatar_url || user?.user_metadata?.avatar_url;
    return raw ? StorageService.getOptimizedImageUrl(raw, 100) || raw : '';
  }, [profile?.avatar_url, user?.user_metadata?.avatar_url]);

  const handleReply = useCallback(
    (item: CommentType) => {
      setEditing(null);
      setReplyingTo({ id: thread.rootIdOf(item), name: item.user?.name || item.author_name });
      setTimeout(() => inputRef.current?.focus(), 100);
    },
    [thread]
  );

  const handleEdit = useCallback((item: CommentType) => {
    setReplyingTo(null);
    setEditing(item);
  }, []);

  const handleSubmit = useCallback(
    async (text: string, parentId?: string) => {
      if (editing) return thread.edit(editing, text);
      thread.send(text, parentId);
      // New comments are pinned right under the post.
      if (!parentId) flatListRef.current?.scrollToOffset({ offset: 0, animated: true });
    },
    [editing, thread]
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
    void fetchPost();
  }, [fetchPost]);

  useEffect(() => {
    if (focusComments === 'true' && !thread.loading && post && allowSocial && !hasAutoScrolled) {
      setHasAutoScrolled(true);
      setTimeout(() => {
        if (thread.tree.length > 0) {
          try {
            flatListRef.current?.scrollToIndex({ index: 0, animated: true, viewPosition: 0 });
          } catch {
            flatListRef.current?.scrollToEnd({ animated: true });
          }
        }
        inputRef.current?.focus();
      }, 500);
    }
  }, [focusComments, thread.loading, thread.tree.length, post, allowSocial, hasAutoScrolled]);

  const renderComment = useCallback(
    ({ item }: { item: CommentType }) => (
      <CommentItem
        item={item}
        currentUserId={user?.id}
        postAuthorId={post?.user_id}
        expanded={thread.expanded.has(item.id)}
        onToggleReplies={thread.toggleReplies}
        onReply={handleReply}
        onLike={thread.like}
        onDelete={thread.remove}
        onEdit={handleEdit}
        onRetry={thread.retry}
      />
    ),
    [user?.id, post?.user_id, thread, handleReply, handleEdit]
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
            data={thread.loading ? [] : thread.tree}
            keyExtractor={(item) => item.id}
            renderItem={renderComment}
            extraData={thread.expanded}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={
              <View style={stylesheet.listHeader}>
                {post ? (
                  <PostCard
                    post={post}
                    expanded
                    isVisible={isFocused}
                    onComment={() => inputRef.current?.focus()}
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
              thread.loading ? (
                <CommentSkeleton rows={4} />
              ) : (
              <View style={stylesheet.emptyContainer}>
                <Feather name="message-square" size={40} color={theme.colors.LABEL} />
                <Text
                  style={[stylesheet.emptyText, { color: theme.colors.MUTED, fontFamily: 'Inter' }]}
                >
                  No comments yet. Start the conversation.
                </Text>
              </View>
              )
            }
          />
        )}
        {/* Input */}
        {post && allowSocial ? (
          <CommentInput
            ref={inputRef}
            userAvatarSource={userAvatarSource}
            userInitial={(viewer?.name || '?').charAt(0).toUpperCase()}
            replyingTo={replyingTo}
            onClearReply={() => setReplyingTo(null)}
            editing={editing ? { id: editing.id, text: editing.text } : null}
            onClearEdit={() => setEditing(null)}
            onSubmit={handleSubmit}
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
  return (
    <ErrorBoundary screenName="PostDetail">
      <PostDetailContent />
    </ErrorBoundary>
  );
}
