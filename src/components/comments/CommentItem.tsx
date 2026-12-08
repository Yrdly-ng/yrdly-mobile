import { StyleSheet,useUnistyles } from 'react-native-unistyles';
import React,{ useRef,useState } from 'react';
import { View,Text,TouchableOpacity,Pressable,Alert,Animated } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { Avatar } from '../Avatar';
import { VerifiedBadge } from '../VerifiedBadge';
import { ThreadComment,compactAge } from '../../lib/comments/comment-thread';

export type CommentType = ThreadComment;

interface CommentItemProps {
  item: ThreadComment;
  currentUserId?: string;
  postAuthorId?: string | null;
  /** Roots only: whether the thread under it is open. */
  expanded?: boolean;
  onToggleReplies?: (rootId: string) => void;
  onReply?: (item: ThreadComment) => void;
  onLike?: (item: ThreadComment) => void;
  onDelete?: (item: ThreadComment) => void;
  onEdit?: (item: ThreadComment) => void;
  onRetry?: (item: ThreadComment) => void;
  onPressProfile?: (userId: string) => void;
}

const DOUBLE_TAP_MS = 260;

export const CommentItem: React.FC<CommentItemProps> = ({
  item,
  currentUserId,
  postAuthorId,
  expanded = false,
  onToggleReplies,
  onReply,
  onLike,
  onDelete,
  onEdit,
  onRetry,
  onPressProfile,
}) => {
  const { theme } = useUnistyles();
  const styles = _stylesheet;
  const router = useRouter();
  const lastTap = useRef(0);
  const [pop] = useState(() => new Animated.Value(1));

  const isReply = !!item.parent_id;
  const isOwner = !!currentUserId && item.user_id === currentUserId;
  const isAuthor = !!postAuthorId && item.user_id === postAuthorId;
  const replies = item.replies || [];
  const name = item.user?.name || item.author_name;

  const animateHeart = () => {
    pop.setValue(0.6);
    Animated.spring(pop, { toValue: 1, friction: 3, tension: 160, useNativeDriver: true }).start();
  };

  const like = () => {
    if (item.status) return;
    if (!item.is_liked) animateHeart();
    onLike?.(item);
  };

  // Double-tap the comment to like it, as on Instagram.
  const handleBodyPress = () => {
    if (item.status === 'failed') return onRetry?.(item);
    const now = Date.now();
    if (now - lastTap.current < DOUBLE_TAP_MS) {
      lastTap.current = 0;
      if (!item.is_liked) like();
    } else lastTap.current = now;
  };

  const openActions = () => {
    if (item.status === 'pending') return;
    const copy = { text: 'Copy', onPress: () => void Clipboard.setStringAsync(item.text) };
    const cancel = { text: 'Cancel', style: 'cancel' as const };
    if (!isOwner) return Alert.alert('Comment', undefined, [copy, cancel]);
    const confirmDelete = () =>
      Alert.alert('Delete comment?', 'This cannot be undone.', [
        cancel,
        { text: 'Delete', style: 'destructive', onPress: () => onDelete?.(item) },
      ]);
    if (item.status === 'failed')
      return Alert.alert('Comment not posted', undefined, [
        { text: 'Try again', onPress: () => onRetry?.(item) },
        { text: 'Discard', style: 'destructive', onPress: () => onDelete?.(item) },
        cancel,
      ]);
    Alert.alert('Your comment', undefined, [
      { text: 'Edit', onPress: () => onEdit?.(item) },
      copy,
      { text: 'Delete', style: 'destructive', onPress: confirmDelete },
      cancel,
    ]);
  };

  const openProfile = () => {
    if (!item.user_id || item.status) return;
    if (onPressProfile) onPressProfile(item.user_id);
    else router.push(`/profile/${item.user_id}` as any);
  };

  return (
    <View style={isReply ? styles.replyContainer : styles.container}>
      <Pressable
        style={[styles.row, item.status === 'pending' && styles.pending]}
        onPress={handleBodyPress}
        onLongPress={openActions}
        delayLongPress={350}
        accessibilityHint="Double tap to like, long press for options"
      >
        <TouchableOpacity onPress={openProfile} hitSlop={6}>
          <Avatar
            url={item.user?.avatar_url || item.author_image || ''}
            name={name}
            size={100}
            style={isReply ? styles.avatarSmall : styles.avatar}
            fallbackTextStyle={isReply ? { fontSize: 11 } : undefined}
          />
        </TouchableOpacity>

        <View style={styles.body}>
          <View style={styles.metaRow}>
            <TouchableOpacity
              onPress={openProfile}
              hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
              style={styles.nameTap}
              accessibilityRole="link"
              accessibilityLabel={`View ${name}'s profile`}
            >
              <Text style={[styles.name, { color: theme.colors.TEXT_PRIMARY }]} numberOfLines={1}>
                {name}
              </Text>
            </TouchableOpacity>
            {(item.user?.phone_verified || item.phone_verified) && <VerifiedBadge size={11} />}
            {item.status !== 'pending' && (
              <Text style={[styles.meta, { color: theme.colors.LABEL }]}>{compactAge(item.timestamp)}</Text>
            )}
            {isAuthor && (
              <Text style={[styles.meta, { color: theme.colors.LABEL }]}>· Author</Text>
            )}
            {item.liked_by_author && !isAuthor && (
              <View style={styles.byAuthor}>
                <Text style={[styles.meta, { color: theme.colors.LABEL }]}>·</Text>
                <Ionicons name="heart" size={10} color={theme.colors.RED} />
                <Text style={[styles.meta, { color: theme.colors.LABEL, marginLeft: 0 }]}>by author</Text>
              </View>
            )}
          </View>

          <Text style={[styles.text, { color: theme.colors.TEXT_PRIMARY }]}>{item.text}</Text>

          {item.status === 'pending' ? (
            <Text style={[styles.action, { color: theme.colors.LABEL }]}>Posting…</Text>
          ) : item.status === 'failed' ? (
            <Text style={[styles.action, { color: theme.colors.DANGER }]} onPress={() => onRetry?.(item)}>
              Couldn’t post. Tap to retry
            </Text>
          ) : (
            <View style={styles.actions}>
              <Text style={[styles.action, { color: theme.colors.MUTED }]} onPress={() => onReply?.(item)}>
                Reply
              </Text>
              {isOwner && (
                <Text style={[styles.action, { color: theme.colors.MUTED }]} onPress={() => onEdit?.(item)}>
                  Edit
                </Text>
              )}
            </View>
          )}
        </View>

        {!item.status && (
          <TouchableOpacity
            style={styles.likeColumn}
            onPress={like}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={item.is_liked ? 'Unlike comment' : 'Like comment'}
          >
            <Animated.View style={{ transform: [{ scale: pop }] }}>
              <Ionicons
                name={item.is_liked ? 'heart' : 'heart-outline'}
                size={15}
                color={item.is_liked ? theme.colors.RED : theme.colors.LABEL}
              />
            </Animated.View>
            {item.like_count > 0 && (
              <Text style={[styles.likeCount, { color: theme.colors.LABEL }]}>{item.like_count}</Text>
            )}
          </TouchableOpacity>
        )}
      </Pressable>

      {replies.length > 0 && expanded && (
        <View>
          {replies.map((reply) => (
            <CommentItem
              key={reply.id}
              item={reply}
              currentUserId={currentUserId}
              postAuthorId={postAuthorId}
              onReply={onReply}
              onLike={onLike}
              onDelete={onDelete}
              onEdit={onEdit}
              onRetry={onRetry}
              onPressProfile={onPressProfile}
            />
          ))}
        </View>
      )}

      {replies.length > 0 && (
        <TouchableOpacity style={styles.threadToggle} onPress={() => onToggleReplies?.(item.id)} hitSlop={6}>
          <View style={[styles.threadLine, { backgroundColor: theme.colors.LABEL }]} />
          <Text style={[styles.threadText, { color: theme.colors.MUTED }]}>
            {expanded
              ? 'Hide replies'
              : `View ${replies.length} more ${replies.length === 1 ? 'reply' : 'replies'}`}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const _stylesheet = StyleSheet.create((theme) => ({
  container: { paddingTop: 10 },
  replyContainer: { paddingTop: 10, paddingLeft: 44 },
  row: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 16 },
  pending: { opacity: 0.6 },
  avatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: theme.colors.SURFACE },
  avatarSmall: { width: 26, height: 26, borderRadius: 13, backgroundColor: theme.colors.SURFACE },
  body: { flex: 1, marginLeft: 11, paddingRight: 8 },
  metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'nowrap', gap: 4 },
  name: { fontFamily: 'Inter-SemiBold', fontSize: 13, flexShrink: 1 },
  nameTap: { flexShrink: 1 },
  meta: { fontFamily: 'Inter-Regular', fontSize: 12, marginLeft: 2 },
  byAuthor: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  text: { fontFamily: 'Inter-Regular', fontSize: 14, lineHeight: 19, marginTop: 2 },
  actions: { flexDirection: 'row', gap: 16 },
  action: { fontFamily: 'Inter-SemiBold', fontSize: 12, marginTop: 6 },
  likeColumn: { width: 28, alignItems: 'center', paddingTop: 12 },
  likeCount: { fontFamily: 'Inter-Regular', fontSize: 11, marginTop: 2 },
  threadToggle: { flexDirection: 'row', alignItems: 'center', marginLeft: 61, marginTop: 10 },
  threadLine: { width: 22, height: 1, marginRight: 10 },
  threadText: { fontFamily: 'Inter-SemiBold', fontSize: 12 },
}));
