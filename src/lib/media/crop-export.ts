import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { VideoCrop } from './video-editing';

/** Longest edge of an exported crop. Uploads shrink further to 1920. */
export const CROP_MAX_EDGE = 2048;

/**
 * Turns a crop chosen on screen (fractions of the photo, 0 to 1) into a pixel
 * rectangle on the real photo.
 */
export function cropRectFor(crop: VideoCrop, size: { width: number; height: number }) {
  const originX = Math.min(size.width - 1, Math.max(0, Math.round(crop.x * size.width)));
  const originY = Math.min(size.height - 1, Math.max(0, Math.round(crop.y * size.height)));
  return {
    originX,
    originY,
    width: Math.max(1, Math.min(size.width - originX, Math.round(crop.width * size.width))),
    height: Math.max(1, Math.min(size.height - originY, Math.round(crop.height * size.height))),
  };
}

/**
 * Crops a photo exactly where the user framed it.
 *
 * The preview's reported size cannot be trusted for this: on Android it is the size
 * of the image as decoded for the screen, often a quarter of the real photo. Using
 * it cropped a small top-left corner of the original. So the photo is loaded here
 * first, at full size and upright, and the crop is measured on that same image.
 */
export async function exportImageCrop(
  uri: string,
  crop: VideoCrop,
  options: { png: boolean; compress?: number }
) {
  const loading = ImageManipulator.manipulate(uri);
  const original = await loading.renderAsync();
  const rect = cropRectFor(crop, original);
  const editing = ImageManipulator.manipulate(original);
  try {
    editing.crop(rect);
    if (Math.max(rect.width, rect.height) > CROP_MAX_EDGE)
      editing.resize(rect.width >= rect.height ? { width: CROP_MAX_EDGE } : { height: CROP_MAX_EDGE });
    const image = await editing.renderAsync();
    try {
      return await image.saveAsync({
        compress: options.compress ?? 0.88,
        format: options.png ? SaveFormat.PNG : SaveFormat.JPEG,
      });
    } finally {
      image.release();
    }
  } finally {
    editing.release();
    original.release();
    loading.release();
  }
}
