import {
  PRIVATE_MEDIA_BUCKETS,
  privateMediaReference,
  type PrivateMediaBucket,
} from './private-media';
/**
 * Mobile Storage Service
 *
 * Replaces the web File/Blob/canvas APIs with React Native compatible equivalents.
 * On mobile, images come from expo-image-picker as URI strings (e.g. file:///...).
 * We upload via fetch + FormData so Supabase Storage receives the correct binary.
 */

import { supabase, supabaseUrl, supabaseAnonKey } from '../supabase/supabase';
import * as FileSystem from 'expo-file-system/legacy';
import { decode } from 'base64-arraybuffer';
import { prepareImageForUpload } from './upload-image-prep';
export interface MobileFile {
  uri: string;
  name: string;
  type: string; // MIME type, e.g. 'image/jpeg'
  size?: number;
  width?: number;
  height?: number;
}

let activeUploads = 0;
const uploadWaiters: Array<() => void> = [];
async function acquireUploadSlot() {
  if (activeUploads >= 3) await new Promise<void>((resolve) => uploadWaiters.push(resolve));
  else activeUploads++;
  return () => {
    const next = uploadWaiters.shift();
    if (next) next();
    else activeUploads--;
  };
}
export class StorageService {
  // Infer MIME type from file extension
  private static getMimeType(fileName: string, fallbackType?: string): string {
    if (fallbackType && fallbackType !== 'application/octet-stream') {
      return fallbackType;
    }

    const extension = fileName.toLowerCase().split('.').pop();
    switch (extension) {
      case 'jpg':
      case 'jpeg':
        return 'image/jpeg';
      case 'png':
        return 'image/png';
      case 'gif':
        return 'image/gif';
      case 'webp':
        return 'image/webp';
      case 'heic':
      case 'heif':
        return 'image/jpeg'; // Expo image picker converts HEIC → JPEG automatically
      case 'mp4':
        return 'video/mp4';
      case 'mov':
        return 'video/quicktime';
      case 'webm':
        return 'video/webm';
      case 'avif':
        return 'image/avif';
      default:
        return 'image/jpeg';
    }
  }

  /**
   * Upload a file to Supabase Storage from a local URI (React Native).
   * Works with uris returned by expo-image-picker or expo-document-picker.
   */
  static async uploadFile(
    bucket: string,
    path: string,
    file: MobileFile,
    options?: { cacheControl?: string; contentType?: string; signal?: AbortSignal },
    onProgress?: (progress: number) => void
  ): Promise<{ data: any; error: any }> {
    const release = await acquireUploadSlot();
    try {
      if (!file?.uri) {
        return { data: null, error: new Error('No file URI provided') };
      }

      if (options?.signal?.aborted) throw new Error('Upload cancelled');
      const prepared = await prepareImageForUpload(
        bucket,
        file,
        options?.contentType || this.getMimeType(file.name, file.type)
      );
      file = prepared.file;
      const mimeType = prepared.mime;
      if (options?.signal?.aborted) throw new Error('Upload cancelled');

      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token || supabaseAnonKey;

      const url = `${supabaseUrl}/storage/v1/object/${bucket}/${path}`;

      const uploadTask = FileSystem.createUploadTask(
        url,
        file.uri,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            apikey: supabaseAnonKey,
            'Content-Type': mimeType,
            'x-upsert': 'false',
            'cache-control': options?.cacheControl || '3600',
          },
          httpMethod: 'POST',
          uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
        },
        (progressData) => {
          if (onProgress && progressData.totalBytesExpectedToSend > 0) {
            const progress = progressData.totalBytesSent / progressData.totalBytesExpectedToSend;
            onProgress(progress);
          }
        }
      );

      const cancel = () => {
        void uploadTask.cancelAsync().catch(() => {});
      };
      options?.signal?.addEventListener('abort', cancel, { once: true });
      // Give large files time on mobile data, but never leave an upload hanging indefinitely.
      const timeout = setTimeout(cancel, 15 * 60 * 1000);
      let response;
      try {
        if (options?.signal?.aborted) throw new Error('Upload cancelled');
        response = await uploadTask.uploadAsync();
        if (options?.signal?.aborted) throw new Error('Upload cancelled');
      } finally {
        clearTimeout(timeout);
        options?.signal?.removeEventListener('abort', cancel);
      }

      if (!response) {
        return { data: null, error: new Error('No response from upload task') };
      }

      if (response.status < 200 || response.status >= 300) {
        let errorMsg = 'Upload failed';
        try {
          const parsed = JSON.parse(response.body);
          errorMsg = parsed.message || parsed.error || errorMsg;
        } catch (e) {}
        console.warn('[StorageService] Upload rejected', { status: response.status });
        return { data: null, error: new Error(errorMsg) };
      }

      let data = null;
      try {
        data = JSON.parse(response.body);
      } catch (e) {
        data = response.body;
      }

      return { data, error: null };
    } catch (error) {
      return { data: null, error };
    } finally {
      release();
    }
  }

  /** Get the public URL for a stored file */
  static getPublicUrl(bucket: string, path: string): string {
    if (PRIVATE_MEDIA_BUCKETS.includes(bucket as PrivateMediaBucket))
      return privateMediaReference(bucket as PrivateMediaBucket, path);
    const { data } = supabase.storage.from(bucket).getPublicUrl(path);
    return data.publicUrl;
  }

  /**
   * Transforms a raw Supabase storage URL into an optimized edge-cached URL.
   * This drastically reduces cached egress bandwidth by serving resized WebP images.
   */
  static getOptimizedImageUrl(
    url: string | null,
    width: number = 800,
    height?: number
  ): string | null {
    // We are temporarily bypassing the /render/image/ transformation
    // because it causes HTTP 400 errors if the project does not have
    // Image Transformations enabled (or if limits are exceeded on the free tier).
    return url;
  }

  /** Get a time-limited signed URL for a private file */
  static async getSignedUrl(
    bucket: string,
    path: string,
    expiresIn = 3600
  ): Promise<{ data: any; error: any }> {
    try {
      const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, expiresIn);

      if (error) return { data: null, error };
      return { data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  }

  /** Delete a stored file */
  static async deleteFile(bucket: string, path: string): Promise<{ data: any; error: any }> {
    try {
      const { data, error } = await supabase.storage.from(bucket).remove([path]);
      if (error) return { data: null, error };
      return { data, error: null };
    } catch (error) {
      return { data: null, error };
    }
  }

  /** Upload a marketplace post image */
  static async uploadPostImage(
    postId: string,
    file: MobileFile,
    onProgress?: (progress: number) => void,
    signal?: AbortSignal
  ): Promise<{ url: string | null; error: any }> {
    const ext = file.name.split('.').pop() ?? 'jpg';
    const path = `posts/${postId}/${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;

    const { data, error } = await this.uploadFile(
      'post-images',
      path,
      file,
      {
        cacheControl: '604800',
        signal,
      },
      onProgress
    );
    if (error || !data) return { url: null, error };

    return { url: this.getPublicUrl('post-images', path), error: null };
  }

  /** Upload an event image. Uses the post-images bucket under an events/ prefix. */
  static async uploadEventImage(
    userId: string,
    file: MobileFile,
    onProgress?: (progress: number) => void
  ): Promise<{ url: string | null; error: any }> {
    const ext = file.name.split('.').pop() ?? 'jpg';
    const path = `events/${userId}/${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;

    const { data, error } = await this.uploadFile(
      'post-images',
      path,
      file,
      { cacheControl: '604800' },
      onProgress
    );
    if (error || !data) return { url: null, error };

    return { url: this.getPublicUrl('post-images', path), error: null };
  }

  /** Upload a chat image */
  static async uploadChatImage(
    conversationId: string,
    file: MobileFile
  ): Promise<{ url: string | null; error: any }> {
    const ext = file.name.split('.').pop() ?? 'jpg';
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { url: null, error: new Error('Sign in required') };
    const path = `chat/${conversationId}/${user.id}-${Date.now()}.${ext}`;

    const { data, error } = await this.uploadFile('chat-images', path, file, {
      cacheControl: '86400',
    });
    if (error || !data) return { url: null, error };

    return { url: this.getPublicUrl('chat-images', path), error: null };
  }

  /** Upload user avatar */
  static async uploadUserAvatar(
    userId: string,
    file: MobileFile
  ): Promise<{ url: string | null; error: any }> {
    const ext = file.name.split('.').pop() ?? 'jpg';
    const path = `avatars/${userId}/${Date.now()}.${ext}`;
    const mimeType = this.getMimeType(file.name, file.type);

    const { data, error } = await this.uploadFile('user-avatars', path, file, {
      contentType: mimeType,
    });

    if (error) {
      // Retry with upsert
      const base64Retry = await FileSystem.readAsStringAsync(file.uri, { encoding: 'base64' });
      const arrayBufferRetry = decode(base64Retry);

      const { data: d2, error: e2 } = await supabase.storage
        .from('user-avatars')
        .upload(path, arrayBufferRetry, {
          cacheControl: '3600',
          upsert: true,
          contentType: mimeType,
        });

      if (e2) return { url: null, error: e2 };
      return { url: this.getPublicUrl('user-avatars', d2?.path ?? path), error: null };
    }

    return { url: this.getPublicUrl('user-avatars', path), error: null };
  }

  /** Upload dispute evidence */
  static async uploadDisputeEvidence(
    transactionId: string,
    userId: string,
    file: MobileFile
  ): Promise<{ path: string | null; error: any }> {
    const safeName = file.name.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9._-]/g, '');
    const path = `${transactionId}/${userId}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${safeName}`;

    const { data, error } = await this.uploadFile('dispute-evidence', path, file, {
      cacheControl: '3600',
    });
    if (error || !data)
      return { path: null, error: error || new Error('Upload returned no object') };

    return { path: data.path || path, error: null };
  }

  /** Upload a post video */
  static async uploadPostVideo(
    userId: string,
    file: MobileFile,
    onProgress?: (progress: number) => void,
    signal?: AbortSignal
  ): Promise<{ url: string | null; error: any }> {
    const ext = file.name.split('.').pop() ?? 'mp4';
    const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 12)}.${ext}`;
    const mimeType = this.getMimeType(file.name, file.type);

    const { data, error } = await this.uploadFile(
      'post-videos',
      path,
      file,
      {
        contentType: mimeType,
        cacheControl: '604800',
        signal,
      },
      onProgress
    );

    if (error || !data) return { url: null, error };
    return { url: this.getPublicUrl('post-videos', path), error: null };
  }

  /** Upload a chat video */
  static async uploadChatVideo(
    conversationId: string,
    file: MobileFile
  ): Promise<{ url: string | null; error: any }> {
    const ext = file.name.split('.').pop() ?? 'mp4';
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { url: null, error: new Error('Sign in required') };
    const path = `chat/${conversationId}/${user.id}-${Date.now()}.${ext}`;
    const mimeType = this.getMimeType(file.name, file.type);

    const { data, error } = await this.uploadFile('chat-videos', path, file, {
      contentType: mimeType,
      cacheControl: '604800',
    });

    if (error || !data) return { url: null, error };
    return { url: this.getPublicUrl('chat-videos', path), error: null };
  }
  /** Upload a business image */
  static async uploadBusinessImage(
    businessId: string,
    file: MobileFile
  ): Promise<{ url: string | null; error: any }> {
    const ext = file.name.split('.').pop() ?? 'jpg';
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = `businesses/${businessId}/${Date.now()}_${Math.random().toString(36).substring(2, 8)}_${safeName}`;
    const mimeType = this.getMimeType(file.name, file.type);

    const { data, error } = await this.uploadFile('post-images', path, file, {
      contentType: mimeType,
      cacheControl: '604800',
    });

    if (error) {
      console.error('[StorageService] uploadBusinessImage failed:', error);
      // Retry with upsert
      try {
        const base64 = await FileSystem.readAsStringAsync(file.uri, { encoding: 'base64' });
        const arrayBuffer = decode(base64);
        const { data: d2, error: e2 } = await supabase.storage
          .from('post-images')
          .upload(path, arrayBuffer, {
            cacheControl: '604800',
            upsert: true,
            contentType: mimeType,
          });
        if (e2) return { url: null, error: e2 };
        return { url: this.getPublicUrl('post-images', d2?.path ?? path), error: null };
      } catch (err) {
        return { url: null, error: err };
      }
    }

    return { url: this.getPublicUrl('post-images', path), error: null };
  }

  /** Upload a report image */
  static async uploadReportImage(
    userId: string,
    file: MobileFile
  ): Promise<{ url: string | null; error: any }> {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = `${userId}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${safeName}`;
    const { error } = await this.uploadFile('reports', path, file, {
      contentType: this.getMimeType(file.name, file.type),
      cacheControl: '600',
    });
    return error
      ? { url: null, error }
      : { url: privateMediaReference('reports', path), error: null };
  }
}
