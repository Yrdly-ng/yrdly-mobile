import { Image } from 'react-native';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';

/**
 * Shrinks photos before they are uploaded.
 *
 * Image transformations are not available on the storage project, so whatever we upload
 * is what every phone downloads and decodes. Some stored photos were 10MB, which makes
 * feeds stutter and burns data. Every image upload goes through here, so the screen that
 * picked the photo does not matter.
 */

/** Avatars show at 40 to 120 points; 640px stays sharp at 3x. */
export const AVATAR_MAX_EDGE = 640;
/** Wider than any phone screen in pixels, and sharp on a laptop. */
export const PHOTO_MAX_EDGE = 1920;
export const PHOTO_QUALITY = 0.82;
/** Small, already-sized files are uploaded untouched. */
const SMALL_ENOUGH_BYTES = 900 * 1024;
const PNG_PHOTO_BYTES = 2 * 1024 * 1024;

/** Evidence must keep its original detail, and GIFs would lose their animation. */
const KEEP_ORIGINAL_BUCKETS = new Set(['dispute-evidence', 'reports']);

export type ImagePlan =
  | { action: 'keep' }
  | { action: 'encode'; width?: number; height?: number; format: 'jpeg' | 'png' | 'webp' };

export function planImageUpload(input: {
  bucket: string;
  mime: string;
  width?: number;
  height?: number;
  size?: number;
}): ImagePlan {
  const mime = input.mime.toLowerCase();
  if (KEEP_ORIGINAL_BUCKETS.has(input.bucket)) return { action: 'keep' };
  const format =
    mime === 'image/jpeg' || mime === 'image/jpg' || mime === 'image/heic' || mime === 'image/heif'
      ? 'jpeg'
      : mime === 'image/png'
        ? 'png'
        : mime === 'image/webp'
          ? 'webp'
          : null;
  if (!format) return { action: 'keep' };
  // A multi-megabyte PNG is a photo saved as PNG (some were 10MB). JPEG is a tenth of
  // the size. Small PNGs such as logos keep their format and transparency.
  const target = format === 'png' && (input.size ?? 0) > PNG_PHOTO_BYTES ? 'jpeg' : format;

  const maxEdge = input.bucket === 'user-avatars' ? AVATAR_MAX_EDGE : PHOTO_MAX_EDGE;
  const { width, height } = input;
  if (!width || !height) return { action: 'keep' };

  const longEdge = Math.max(width, height);
  if (longEdge > maxEdge) {
    // Resize by the long edge only; the other edge follows the aspect ratio.
    return width >= height
      ? { action: 'encode', width: maxEdge, format: target }
      : { action: 'encode', height: maxEdge, format: target };
  }
  // Right size but heavy (pickers set to quality 1): re-encode, except a small PNG,
  // where re-encoding would not save anything.
  if (target !== 'png' && input.size != null && input.size > SMALL_ENOUGH_BYTES) {
    return { action: 'encode', format: target };
  }
  return { action: 'keep' };
}

function imageSize(uri: string): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    Image.getSize(
      uri,
      (width, height) => resolve({ width, height }),
      () => resolve(null)
    );
  });
}

/**
 * Returns a smaller copy of the image to upload, or the original when it is already
 * small, is not a photo, or anything goes wrong. Never blocks an upload.
 */
export async function prepareImageForUpload<
  F extends { uri: string; type: string; size?: number; width?: number; height?: number },
>(bucket: string, file: F, mime: string): Promise<{ file: F; mime: string }> {
  const original = { file, mime };
  try {
    if (!mime.toLowerCase().startsWith('image/')) return original;
    let { width, height } = file;
    if (!width || !height) {
      const measured = await imageSize(file.uri);
      width = measured?.width;
      height = measured?.height;
    }
    const plan = planImageUpload({ bucket, mime, width, height, size: file.size });
    if (plan.action === 'keep') return original;

    const resize =
      plan.width != null
        ? [{ resize: { width: plan.width } }]
        : plan.height != null
          ? [{ resize: { height: plan.height } }]
          : [];
    const output = await manipulateAsync(file.uri, resize, {
      compress: PHOTO_QUALITY,
      format:
        plan.format === 'png' ? SaveFormat.PNG : plan.format === 'webp' ? SaveFormat.WEBP : SaveFormat.JPEG,
    });
    return {
      file: { ...file, uri: output.uri, width: output.width, height: output.height, size: undefined },
      mime: `image/${plan.format}`,
    };
  } catch {
    return original;
  }
}
