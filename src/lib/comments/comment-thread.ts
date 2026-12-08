// Pure helpers for the comment thread, kept free of React and Supabase so they can be tested.

export type CommentStatus = 'pending' | 'failed';

export interface ThreadComment {
  id: string;
  user_id: string;
  author_name: string;
  author_image: string | null;
  text: string;
  timestamp: string;
  like_count: number;
  parent_id?: string | null;
  user?: { name: string; avatar_url: string; phone_verified?: boolean } | null;
  phone_verified?: boolean;
  is_liked?: boolean;
  liked_by_author?: boolean;
  status?: CommentStatus;
  replies?: ThreadComment[];
}

const byTime = (a: ThreadComment, b: ThreadComment) =>
  new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime();

/**
 * Roots in conversation order, except comments the viewer just wrote, which sit
 * on top (newest first) the way Instagram pins your own fresh comment.
 * Replies always read oldest to newest under their root.
 */
export function buildCommentTree(comments: ThreadComment[], pinnedIds: string[]) {
  const pinned = new Map(pinnedIds.map((id, index) => [id, index]));
  const roots = comments.filter((c) => !c.parent_id);
  const top = roots
    .filter((c) => pinned.has(c.id))
    .sort((a, b) => (pinned.get(a.id) ?? 0) - (pinned.get(b.id) ?? 0));
  const rest = roots.filter((c) => !pinned.has(c.id)).sort(byTime);
  return [...top, ...rest].map((root) => ({
    ...root,
    replies: comments.filter((c) => c.parent_id === root.id).sort(byTime),
  }));
}

/** Instagram-style compact age: now, 12s, 5m, 3h, 2d, 3w, 1y. */
export function compactAge(timestamp: string, now: number = Date.now()): string {
  const seconds = Math.max(0, Math.floor((now - new Date(timestamp).getTime()) / 1000));
  if (seconds < 5) return 'now';
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  if (days < 365) return `${Math.floor(days / 7)}w`;
  return `${Math.floor(days / 365)}y`;
}

/** Replies point at their root, so replying to a reply stays in the same thread. */
export function threadRootId(comment: Pick<ThreadComment, 'id' | 'parent_id'>): string {
  return comment.parent_id || comment.id;
}

/** Comments removed by deleting one: itself plus, for a root, its replies (FK cascades). */
export function removedByDelete(comments: ThreadComment[], id: string): Set<string> {
  const removed = new Set([id]);
  for (const c of comments) if (c.parent_id === id) removed.add(c.id);
  return removed;
}
