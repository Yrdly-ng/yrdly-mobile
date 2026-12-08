import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, DeviceEventEmitter } from 'react-native';
import * as Haptics from 'expo-haptics';
import { supabase } from '../../lib/supabase/supabase';
import { ModerationService } from '../../lib/moderation/moderation-service';
import {
  ThreadComment,
  buildCommentTree,
  removedByDelete,
  threadRootId,
} from '../../lib/comments/comment-thread';

type Viewer = { id: string; name: string; avatar: string | null; verified?: boolean } | null;

interface Options {
  postId: string | null | undefined;
  /** False for posts that do not take comments (events, listings). */
  enabled: boolean;
  postAuthorId?: string | null;
  /** The post's stored count, so local changes can be broadcast as absolute numbers. */
  commentCount?: number | null;
  viewer: Viewer;
  onCommentAdded?: () => void;
}

const SELECT = '*, user:public_profiles!comments_user_id_fkey(name, avatar_url, phone_verified)';

/**
 * One comment thread with Instagram-style behaviour: comments appear instantly with
 * "Posting…", failed ones stay put with a retry, likes are optimistic, and the
 * thread you reply in opens itself.
 */
export function useCommentThread({
  postId,
  enabled,
  postAuthorId,
  commentCount,
  viewer,
  onCommentAdded,
}: Options) {
  const [comments, setComments] = useState<ThreadComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [pinned, setPinned] = useState<string[]>([]);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  // Live copies for async callbacks, so they never act on a stale render.
  const commentsRef = useRef(comments);
  const delta = useRef(0);
  const baseCount = useRef(commentCount ?? 0);
  useEffect(() => {
    commentsRef.current = comments;
  }, [comments]);
  useEffect(() => {
    // Until we change the count ourselves, follow the post's stored number.
    if (delta.current === 0 && commentCount != null) baseCount.current = commentCount;
  }, [commentCount]);

  const broadcastCount = useCallback(
    (change: number) => {
      if (!postId) return;
      delta.current += change;
      DeviceEventEmitter.emit('post_updated', {
        postId,
        updates: { comment_count: Math.max(0, baseCount.current + delta.current) },
      });
    },
    [postId]
  );

  const load = useCallback(async () => {
    if (!postId || !enabled) {
      setComments([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const { data, error } = await supabase
      .from('comments')
      .select(SELECT)
      .eq('post_id', postId)
      .order('timestamp', { ascending: true });
    if (error || !data) {
      setLoading(false);
      return;
    }
    const ids = data.map((c: ThreadComment) => c.id);
    const likers = [viewer?.id, postAuthorId].filter(Boolean) as string[];
    let mine = new Set<string>();
    let byAuthor = new Set<string>();
    if (ids.length && likers.length) {
      const { data: likes } = await supabase
        .from('comment_likes')
        .select('comment_id, user_id')
        .in('user_id', likers)
        .in('comment_id', ids);
      for (const like of likes || []) {
        if (like.user_id === viewer?.id) mine.add(like.comment_id);
        if (like.user_id === postAuthorId) byAuthor.add(like.comment_id);
      }
    }
    setComments(
      data.map((c: ThreadComment) => ({
        ...c,
        is_liked: mine.has(c.id),
        liked_by_author: byAuthor.has(c.id),
      }))
    );
    setLoading(false);
  }, [postId, enabled, viewer?.id, postAuthorId]);

  useEffect(() => {
    setPinned([]);
    setExpanded(new Set());
    delta.current = 0;
    if (!postId || !enabled) {
      setComments([]);
      setLoading(false);
      return;
    }
    void load();
    const channel = supabase
      .channel(`comments-${postId}-${Date.now()}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'comments', filter: `post_id=eq.${postId}` },
        (payload) => {
          const row = payload.new as ThreadComment;
          setComments((prev) => {
            if (prev.some((c) => c.id === row.id)) return prev;
            // Our own insert lands here before the request returns: the optimistic copy covers it.
            if (
              row.user_id === viewer?.id &&
              prev.some((c) => c.status && c.text === row.text && (c.parent_id || null) === (row.parent_id || null))
            )
              return prev;
            return [...prev, { ...row, is_liked: false, liked_by_author: false }];
          });
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'comments', filter: `post_id=eq.${postId}` },
        (payload) => {
          const row = payload.new as ThreadComment;
          setComments((prev) =>
            prev.map((c) =>
              c.id === row.id ? { ...c, text: row.text, like_count: row.like_count ?? c.like_count } : c
            )
          );
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [postId, enabled, load, viewer?.id]);

  const persist = useCallback(
    async (tempId: string, text: string, parentId: string | null) => {
      if (!viewer || !postId) return;
      try {
        const moderation = await ModerationService.checkText(text);
        if (!moderation.isSafe) {
          if (moderation.reason === 'moderation_error') throw new Error('Moderation unavailable');
          setComments((prev) => prev.filter((c) => c.id !== tempId));
          setPinned((prev) => prev.filter((id) => id !== tempId));
          broadcastCount(-1);
          Alert.alert('Content Flagged', 'Your comment contains inappropriate language.');
          return;
        }
        const { data, error } = await supabase
          .from('comments')
          .insert({
            post_id: postId,
            user_id: viewer.id,
            author_name: viewer.name,
            author_image: viewer.avatar,
            text,
            timestamp: new Date().toISOString(),
            like_count: 0,
            parent_id: parentId,
          })
          .select(SELECT)
          .single();
        if (error || !data) throw error || new Error('No comment returned');
        setComments((prev) =>
          prev
            // Drop a realtime copy that beat the response here.
            .filter((c) => c.id !== data.id)
            .map((c) =>
              c.id === tempId ? { ...data, is_liked: false, liked_by_author: false } : c
            )
        );
        setPinned((prev) => prev.map((id) => (id === tempId ? data.id : id)));
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        onCommentAdded?.();
        const { NotificationTriggers } = await import('../../lib/notifications/notification-triggers');
        void NotificationTriggers.onPostCommented(postId, viewer.id).catch(() => {});
      } catch (e) {
        console.error('Post comment error:', e);
        setComments((prev) => prev.map((c) => (c.id === tempId ? { ...c, status: 'failed' } : c)));
      }
    },
    [postId, viewer, onCommentAdded, broadcastCount]
  );

  /** Shows the comment at once; moderation and saving happen in the background. */
  const send = useCallback(
    (rawText: string, replyTo?: string | null) => {
      const text = rawText.trim();
      if (!text || !viewer || !postId || !enabled) return;
      const parentId = replyTo || null;
      const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setComments((prev) => [
        ...prev,
        {
          id: tempId,
          user_id: viewer.id,
          author_name: viewer.name,
          author_image: viewer.avatar,
          text,
          timestamp: new Date().toISOString(),
          like_count: 0,
          parent_id: parentId,
          user: { name: viewer.name, avatar_url: viewer.avatar || '', phone_verified: viewer.verified },
          status: 'pending',
        },
      ]);
      if (parentId) setExpanded((prev) => new Set(prev).add(parentId));
      else setPinned((prev) => [tempId, ...prev]);
      broadcastCount(1);
      void persist(tempId, text, parentId);
    },
    [viewer, postId, enabled, broadcastCount, persist]
  );

  const retry = useCallback(
    (comment: ThreadComment) => {
      if (comment.status !== 'failed') return;
      setComments((prev) => prev.map((c) => (c.id === comment.id ? { ...c, status: 'pending' } : c)));
      void persist(comment.id, comment.text, comment.parent_id || null);
    },
    [persist]
  );

  const like = useCallback(
    async (comment: ThreadComment) => {
      if (!viewer || comment.status) return;
      const liked = !comment.is_liked;
      const apply = (on: boolean) =>
        setComments((prev) =>
          prev.map((c) =>
            c.id === comment.id
              ? {
                  ...c,
                  is_liked: on,
                  like_count: Math.max(0, (c.like_count || 0) + (on ? 1 : -1)),
                  liked_by_author: viewer.id === postAuthorId ? on : c.liked_by_author,
                }
              : c
          )
        );
      apply(liked);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      // The database trigger keeps comments.like_count in step with comment_likes.
      const { error } = liked
        ? await supabase.from('comment_likes').insert({ comment_id: comment.id, user_id: viewer.id })
        : await supabase
            .from('comment_likes')
            .delete()
            .match({ comment_id: comment.id, user_id: viewer.id });
      if (error) apply(!liked);
    },
    [viewer, postAuthorId]
  );

  const remove = useCallback(
    async (comment: ThreadComment) => {
      if (comment.status === 'failed') {
        setComments((prev) => prev.filter((c) => c.id !== comment.id));
        broadcastCount(-1);
        return;
      }
      const snapshot = commentsRef.current;
      const gone = removedByDelete(snapshot, comment.id);
      setComments((prev) => prev.filter((c) => !gone.has(c.id)));
      broadcastCount(-gone.size);
      const { error } = await supabase.from('comments').delete().eq('id', comment.id);
      if (error) {
        setComments(snapshot);
        broadcastCount(gone.size);
        Alert.alert('Could not delete', 'Check your connection and try again.');
      }
    },
    [broadcastCount]
  );

  const edit = useCallback(async (comment: ThreadComment, rawText: string) => {
    const text = rawText.trim();
    if (!text || text === comment.text) return;
    const moderation = await ModerationService.checkText(text);
    if (!moderation.isSafe) {
      Alert.alert(
        moderation.reason === 'moderation_error' ? 'Could not save' : 'Content Flagged',
        moderation.reason === 'moderation_error'
          ? 'Check your connection and try again.'
          : 'Your comment contains inappropriate language.'
      );
      throw new Error('Edit not saved');
    }
    setComments((prev) => prev.map((c) => (c.id === comment.id ? { ...c, text } : c)));
    const { error } = await supabase.from('comments').update({ text }).eq('id', comment.id);
    if (error) {
      setComments((prev) => prev.map((c) => (c.id === comment.id ? { ...c, text: comment.text } : c)));
      Alert.alert('Could not save', 'Your edit was not saved. Try again.');
    }
  }, []);

  const toggleReplies = useCallback((rootId: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(rootId)) next.delete(rootId);
      else next.add(rootId);
      return next;
    });
  }, []);

  const tree = useMemo(() => buildCommentTree(comments, pinned), [comments, pinned]);

  return {
    tree,
    loading,
    expanded,
    toggleReplies,
    send,
    retry,
    like,
    remove,
    edit,
    reload: load,
    rootIdOf: threadRootId,
  };
}
