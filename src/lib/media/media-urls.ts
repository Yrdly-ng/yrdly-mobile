/** Normalize legacy JSON/array media fields before rendering native views. */
export function mediaUrls(value: unknown): string[] {
  let items: unknown = value;
  if (typeof items === 'string') {
    const text = items.trim();
    if (!text || text.length > 100_000) return [];
    if (text.startsWith('[')) {
      try {
        items = JSON.parse(text);
      } catch {
        return [];
      }
    } else {
      items = [text];
    }
  }
  if (!Array.isArray(items)) return [];
  return Array.from(
    new Set(
      items
        .slice(0, 50)
        .filter(
          (item): item is string =>
            typeof item === 'string' &&
            item.trim().length <= 8192 &&
            /^(?:https?:\/\/|file:\/\/|content:\/\/|blob:|\/)/i.test(item.trim())
        )
        .map((item) => item.trim())
    )
  );
}

/**
 * Whether a post has a photo or video the grid can actually show. Uses the same parsing as
 * the grid tile, so a post whose media fields are empty strings, "[]" or invalid entries is
 * treated as text instead of showing up as a text tile under the photos and videos tab.
 */
export function hasPostMedia(post: {
  image_url?: unknown;
  image_urls?: unknown;
  video_urls?: unknown;
  video_url?: unknown;
} | null | undefined): boolean {
  if (!post) return false;
  return (
    mediaUrls(post.image_urls).length > 0 ||
    mediaUrls(post.video_urls).length > 0 ||
    (typeof post.image_url === 'string' && post.image_url.trim() !== '') ||
    (typeof post.video_url === 'string' && post.video_url.trim() !== '')
  );
}
