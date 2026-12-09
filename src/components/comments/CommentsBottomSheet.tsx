import { StyleSheet as UnistylesStyleSheet, useUnistyles } from 'react-native-unistyles';
import React, {
  useState,
  useEffect,
  useCallback,
  forwardRef,
  useImperativeHandle,
  useRef,
  useMemo,
  useLayoutEffect,
  useSyncExternalStore,
} from 'react';
import { StyleSheet, View, Text } from 'react-native';
import {
  BottomSheetModal,
  BottomSheetFlatList,
  BottomSheetTextInput,
  BottomSheetBackdrop,
  BottomSheetFooter,
} from '@gorhom/bottom-sheet';
import { KeyboardStickyView } from 'react-native-keyboard-controller';
import { useRouter } from 'expo-router';
import { supabase } from '../../lib/supabase/supabase';
import { useAuth } from '../../hooks/use-supabase-auth';
import { Post } from '../../types/index';
import { StorageService } from '../../lib/media/storage-service';
import { NavigationSurface } from '../navigation/NavigationSurface';
import { supportsPostEngagement } from '../../lib/posts/post-engagement';
import { useCommentThread } from '../../hooks/comments/use-comment-thread';
import { CommentItem, CommentType } from './CommentItem';
import { CommentInput, CommentInputRef } from './CommentInput';
import { CommentSkeleton } from './CommentSkeleton';

export interface CommentsBottomSheetProps {
  postId: string | null;
  onCommentAdded?: () => void;
}

export type CommentsBottomSheetRef = {
  present: () => void;
  dismiss: () => void;
};

export const CommentsBottomSheet = forwardRef<CommentsBottomSheetRef, CommentsBottomSheetProps>(
  ({ postId, onCommentAdded }, ref) => {
    const { theme } = useUnistyles();
    const stylesheet = _stylesheet;
    const router = useRouter();
    const { user, profile } = useAuth();

    const sheetRef = useRef<BottomSheetModal>(null);
    const listRef = useRef<any>(null);
    const inputRef = useRef<CommentInputRef>(null);
    const snapPoints = useMemo(() => ['65%', '100%'], []);

    const [post, setPost] = useState<Post | null>(null);
    const [replyingTo, setReplyingTo] = useState<{ id: string; name: string } | null>(null);
    const [editing, setEditing] = useState<CommentType | null>(null);

    useImperativeHandle(ref, () => ({
      present: () => sheetRef.current?.present(),
      dismiss: () => sheetRef.current?.dismiss(),
    }));

    useEffect(() => {
      setPost(null);
      setReplyingTo(null);
      setEditing(null);
      if (!postId) return;
      let active = true;
      void supabase
        .from('posts')
        .select('id, user_id, category, comment_count')
        .eq('id', postId)
        .single()
        .then(({ data }) => {
          if (active && data) setPost(data as Post);
        });
      return () => {
        active = false;
      };
    }, [postId]);

    const viewer = useMemo(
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
      postId: post ? postId : null,
      enabled: !!post && supportsPostEngagement(post.category),
      postAuthorId: post?.user_id,
      commentCount: post?.comment_count,
      viewer,
      onCommentAdded,
    });

    const userAvatarSource = useMemo(() => {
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
        // Your new comment is pinned on top, so bring it into view.
        if (!parentId) listRef.current?.scrollToOffset?.({ offset: 0, animated: true });
      },
      [editing, thread]
    );

    const handlePressProfile = useCallback(
      (userId: string) => {
        sheetRef.current?.dismiss();
        router.push(`/profile/${userId}` as any);
      },
      [router]
    );

    const renderBackdrop = useCallback(
      (props: any) => (
        <BottomSheetBackdrop {...props} disappearsOnIndex={-1} appearsOnIndex={0} opacity={0.55} />
      ),
      []
    );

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
          onPressProfile={handlePressProfile}
        />
      ),
      [user?.id, post?.user_id, thread, handleReply, handleEdit, handlePressProfile]
    );

    // Gorhom renders footerComponent as <FooterComponent />, so a new function is a new
    // component type: React unmounts the composer, the keyboard closes and the draft is lost.
    // `thread` changes on every update (new comments, likes, loading), so the footer must keep
    // one identity and read its changing props from a small store instead.
    const [footerStore] = useState(() => createFooterStore());
    const footerProps: ComposerProps = {
      inputRef,
      userAvatarSource,
      userInitial: (viewer?.name || '?').charAt(0).toUpperCase(),
      replyingTo,
      onClearReply: () => setReplyingTo(null),
      editing: editing ? { id: editing.id, text: editing.text } : null,
      onClearEdit: () => setEditing(null),
      onSubmit: handleSubmit,
    };
    useLayoutEffect(() => {
      footerStore.set(footerProps);
    });

    const renderFooter = useCallback(
      (props: any) => (
        <BottomSheetFooter {...props} bottomInset={0}>
          {/* The sheet ends at the screen bottom, which the keyboard covers on edge-to-edge Android
              (adjustResize no longer shrinks the window). The footer rides on the keyboard instead. */}
          <KeyboardStickyView offset={{ closed: 0, opened: 0 }}>
            <View style={{ overflow: 'hidden' }}>
              <NavigationSurface style={StyleSheet.absoluteFill} />
              <CommentComposer store={footerStore} />
            </View>
          </KeyboardStickyView>
        </BottomSheetFooter>
      ),
      [footerStore]
    );

    const showSkeleton = !post || (thread.loading && thread.tree.length === 0);

    return (
      <BottomSheetModal
        ref={sheetRef}
        index={0}
        snapPoints={snapPoints}
        enableDynamicSizing={false}
        backdropComponent={renderBackdrop}
        footerComponent={renderFooter}
        backgroundStyle={{ backgroundColor: theme.colors.DARK, borderRadius: 22 }}
        handleIndicatorStyle={{ backgroundColor: theme.colors.LABEL, width: 38 }}
        keyboardBehavior="extend"
        keyboardBlurBehavior="none"
        android_keyboardInputMode="adjustResize"
      >
        <View style={stylesheet.header}>
          <Text style={[stylesheet.headerTitle, { color: theme.colors.TEXT_PRIMARY }]}>
            Comments
          </Text>
        </View>

        {showSkeleton ? (
          <CommentSkeleton />
        ) : (
          <BottomSheetFlatList
            ref={listRef}
            data={thread.tree}
            keyExtractor={(item: CommentType) => item.id}
            renderItem={renderComment}
            extraData={thread.expanded}
            contentContainerStyle={stylesheet.listContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              <View style={stylesheet.emptyContainer}>
                <Text style={[stylesheet.emptyTitle, { color: theme.colors.TEXT_PRIMARY }]}>
                  No comments yet
                </Text>
                <Text style={[stylesheet.emptyText, { color: theme.colors.MUTED }]}>
                  Start the conversation.
                </Text>
              </View>
            }
          />
        )}
      </BottomSheetModal>
    );
  }
);
CommentsBottomSheet.displayName = 'CommentsBottomSheet';

type ComposerProps = {
  inputRef: React.RefObject<CommentInputRef | null>;
  userAvatarSource: string;
  userInitial: string;
  replyingTo: { id: string; name: string } | null;
  onClearReply: () => void;
  editing: { id: string; text: string } | null;
  onClearEdit: () => void;
  onSubmit: (text: string, parentId?: string) => Promise<void> | void;
};

function createFooterStore() {
  let current: ComposerProps | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    set: (next: ComposerProps) => {
      current = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** Stays mounted while the sheet re-renders, so typing and the keyboard are never interrupted. */
function CommentComposer({ store }: { store: ReturnType<typeof createFooterStore> }) {
  const props = useSyncExternalStore(store.subscribe, store.get, store.get);
  if (!props) return null;
  const { inputRef, ...rest } = props;
  return <CommentInput ref={inputRef} {...rest} InputComponent={BottomSheetTextInput} />;
}

const _stylesheet = UnistylesStyleSheet.create((theme) => ({
  header: {
    alignItems: 'center',
    paddingTop: 4,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.GLASS_BORDER,
  },
  headerTitle: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 15,
  },
  listContent: {
    paddingTop: 4,
    paddingBottom: 150,
  },
  emptyContainer: {
    alignItems: 'center',
    marginTop: 56,
  },
  emptyTitle: {
    fontSize: 20,
    fontFamily: 'Outfit-Bold',
    marginBottom: 4,
  },
  emptyText: {
    fontSize: 14,
    fontFamily: 'Inter-Regular',
  },
}));
