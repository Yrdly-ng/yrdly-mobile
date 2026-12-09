import { captureAppError, trackOnboardingMeaningfulAction } from '@/lib/telemetry';
import { useImageEditor, discardEditedImage } from '@/hooks/media/use-image-editor';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import React, { useEffect, useRef, useState } from 'react';
import { localCache } from '@/lib/offline/local-cache';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Platform,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useToast } from '@/components/toast';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { GroupService } from '@/lib/groups/group-service';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons, Feather } from '@expo/vector-icons';
import { Image } from 'expo-image';
import ImagePicker from 'react-native-image-crop-picker';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../hooks/use-supabase-auth';
import { api } from '../lib/network/api';
import { usePosts } from '../hooks/posts/use-posts';
import { MobileFile } from '../lib/media/storage-service';
import * as FileSystem from 'expo-file-system/legacy';
import { Avatar } from '../components/Avatar';
import { PublishStrip } from '@/components/create/CreateKit';
import { useVideoEditor, discardEditedVideo } from '../hooks/media/use-video-editor';
import * as Crypto from 'expo-crypto';
import {
  getPublishingErrorMessage,
  logPublishingFailure,
  PublishingOutcomeUncertainError,
  type PublishingStage,
} from '@/lib/posts/publishing-errors';

export default function CreatePostScreen() {
  const { theme } = useUnistyles();
  const stylesheet = _stylesheet;

  const router = useRouter();
  const { showToast } = useToast();
  const params = useLocalSearchParams<{
    dailyPrompt?: string;
    dailyChallenge?: string;
    group?: string;
    attach?: string;
  }>();
  // Posting from a group's page: the post belongs to that group.
  const groupId = typeof params.group === 'string' && params.group ? params.group : null;
  const [groupName, setGroupName] = useState<string | null>(null);
  useEffect(() => {
    if (!groupId) return;
    let active = true;
    GroupService.get(groupId)
      .then((group) => active && setGroupName(group?.name ?? null))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [groupId]);
  // A prompt answer must never overwrite an unrelated ordinary post draft.
  const draftCacheKey = params.dailyPrompt
    ? `post_daily_prompt_${params.dailyPrompt}`
    : params.dailyChallenge
      ? `post_daily_challenge_${params.dailyChallenge}`
      : params.group
        ? `post_group_${params.group}`
        : 'post';
  const [activePrompt, setActivePrompt] = useState<{ id: string; question: string } | null>(null);
  const [promptLoaded, setPromptLoaded] = useState(false);
  const [activeChallenge, setActiveChallenge] = useState<{
    id: string;
    title: string;
    prompt: string;
  } | null>(null);
  const [challengeLoaded, setChallengeLoaded] = useState(false);
  const [challengeAlreadySubmitted, setChallengeAlreadySubmitted] = useState(false);
  useEffect(() => {
    const id = params.dailyPrompt;
    if (!id) {
      setActivePrompt(null);
      setPromptLoaded(true);
      return;
    }
    let active = true;
    setActivePrompt(null);
    setPromptLoaded(false);
    void api
      .get<{ prompt: { id: string; question: string } | null }>('/api/daily-prompts')
      .then((data) => {
        if (!active) return;
        setActivePrompt(data.prompt?.id === id ? data.prompt : null);
      })
      .catch(() => {
        if (active) setActivePrompt(null);
      })
      .finally(() => {
        if (active) setPromptLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [params.dailyPrompt]);
  useEffect(() => {
    const id = params.dailyChallenge;
    if (!id) {
      setActiveChallenge(null);
      setChallengeAlreadySubmitted(false);
      setChallengeLoaded(true);
      return;
    }
    let active = true;
    setActiveChallenge(null);
    setChallengeAlreadySubmitted(false);
    setChallengeLoaded(false);
    void api
      .get<{
        challenge: { id: string; title: string; prompt: string; status: string } | null;
        own_submission?: { id: string } | null;
      }>('/api/daily-challenges?id=' + encodeURIComponent(id))
      .then((data) => {
        if (active) {
          if (data.own_submission) {
            setChallengeAlreadySubmitted(true);
            setActiveChallenge(null);
            return;
          }
          setChallengeAlreadySubmitted(false);
          const challenge = data.challenge;
          if (challenge?.id === id && challenge.status === 'active') {
            setActiveChallenge({ id, title: challenge.title, prompt: challenge.prompt });
            setVisibility('public');
            setCategory('General');
          } else setActiveChallenge(null);
        }
      })
      .catch(() => {
        if (active) setActiveChallenge(null);
      })
      .finally(() => {
        if (active) setChallengeLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [params.dailyChallenge]);
  const insets = useSafeAreaInsets();
  const { user, profile } = useAuth();
  const { createPost } = usePosts(undefined, false);

  const [text, setText] = useState('');
  const [posting, setPosting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStage, setUploadStage] = useState<PublishingStage>('preparing');
  const [publishError, setPublishError] = useState<string | null>(null);
  const [publishUncertain, setPublishUncertain] = useState(false);
  const clientPostId = useRef<string | null>(null);
  const uploadController = useRef<AbortController | null>(null);
  useEffect(() => () => uploadController.current?.abort(), []);
  const [posted, setPosted] = useState(false);
  const [moderationStatus, setModerationStatus] = useState<'approved' | 'pending'>('approved');
  const [attachedFiles, setAttachedFiles] = useState<MobileFile[]>([]);
  const { editVideo, videoEditor, isEditingVideo } = useVideoEditor();
  const { editImage, imageEditor, isEditingImage } = useImageEditor();
  const pickingMedia = React.useRef(false);
  const [picking, setPicking] = useState(false);
  // Keyed by URI so dims stay correct if the user removes images before posting
  const [imageDimsMap, setImageDimsMap] = useState<Record<string, { w: number; h: number }>>({});
  const [category, setCategory] = useState('General');
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const draftReady = useRef(false);
  const draftOwner = useRef<string | null>(null);
  const postLock = useRef(false);
  useEffect(() => {
    draftReady.current = false;
    draftOwner.current = user?.id ?? null;
    clientPostId.current = null;
    setText('');
    setCategory('General');
    setAttachedFiles([]);
    setVisibility('public');
    setImageDimsMap({});
    if (!user?.id) return;
    let active = true;
    void localCache
      .read<{
        text: string;
        category: string;
        visibility: 'public' | 'private';
        files: MobileFile[];
        clientPostId?: string;
      }>(user.id, 'drafts', draftCacheKey, 7 * 86400000)
      .then(async (entry) => {
        if (!active || draftOwner.current !== user.id) return;
        if (entry) {
          setText(entry.value.text);
          setCategory(entry.value.category);
          setVisibility(entry.value.visibility);
          clientPostId.current = entry.value.clientPostId ?? null;
          const files = await Promise.all(
            (entry.value.files || []).map(async (file) =>
              (await FileSystem.getInfoAsync(file.uri)).exists ? file : null
            )
          );
          if (active) setAttachedFiles(files.filter((file): file is MobileFile => !!file));
        }
        if (active) draftReady.current = true;
      });
    return () => {
      active = false;
    };
  }, [user?.id, draftCacheKey]);
  useEffect(() => {
    if (!user?.id || draftOwner.current !== user.id || !draftReady.current || posted) return;
    const timeout = setTimeout(() => {
      void localCache.write(user.id, 'drafts', draftCacheKey, {
        text,
        category,
        visibility,
        files: attachedFiles,
        ...(clientPostId.current ? { clientPostId: clientPostId.current } : {}),
      });
    }, 500);
    return () => clearTimeout(timeout);
  }, [user?.id, draftCacheKey, text, category, visibility, attachedFiles, posted]);

  // Shared by the library picker and the camera: checks limits, opens the editor and attaches.
  const ingestAssets = async (assets: any[]) => {
    const validFiles: MobileFile[] = [];
    let videoCount = attachedFiles.filter((f) => f.type?.startsWith('video/')).length;
    for (const asset of assets) {
      const type = asset.mime || (asset.path.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg');

      if (type.startsWith('video/')) {
        videoCount++;
        if (videoCount > 3) {
          Alert.alert('Limit Reached', 'You can only upload up to 3 videos.');
          continue;
        }
        if (asset.path) {
          const fileInfo = await FileSystem.getInfoAsync(asset.path);
          if (fileInfo.exists && fileInfo.size && fileInfo.size > 40 * 1024 * 1024) {
            Alert.alert('File too large', 'Each video must be under 40MB.');
            continue;
          }
        }
      }

      let file: MobileFile = {
        uri: asset.path,
        name: asset.filename || `media_${Date.now()}`,
        type,
      };
      if (type.startsWith('video/')) {
        const edited = await editVideo(file, 40 * 1024 * 1024).catch((error) => {
          Alert.alert(
            'Video unavailable',
            error instanceof Error ? error.message : 'Please choose another video.'
          );
          return null;
        });
        if (!edited) {
          videoCount--;
          continue;
        }
        file = edited;
      }
      if (type.startsWith('image/')) {
        const edited = await editImage(file);
        if (!edited) continue;
        file = edited;
      }
      validFiles.push(file);

      // Capture dimensions for images
      if (type.startsWith('image/')) {
        const w = file.width ?? asset.width;
        const h = file.height ?? asset.height;
        if (w > 0 && h > 0) {
          setImageDimsMap((prev) => ({ ...prev, [file.uri]: { w, h } }));
        }
      }
    }
    setAttachedFiles((prev) => [...prev, ...validFiles]);
  };

  const pickMedia = async (type: 'photo' | 'video' | 'camera') => {
    if (pickingMedia.current || isEditingVideo || isEditingImage || posting) return;
    if (type !== 'video' && attachedFiles.length >= 10) {
      Alert.alert('Limit Reached', 'You can attach up to 10 items.');
      return;
    }
    pickingMedia.current = true;
    setPicking(true);
    try {
      // 2048px / 0.85 keeps photos sharp in the feed without freezing the picker.
      const photoOptions = {
        compressImageQuality: 0.85,
        compressImageMaxWidth: 2048,
        compressImageMaxHeight: 2048,
      };
      const result =
        type === 'camera'
          ? await ImagePicker.openCamera({ mediaType: 'photo', ...photoOptions } as any)
          : await ImagePicker.openPicker(
              type === 'photo'
                ? ({ mediaType: 'photo', multiple: true, maxFiles: 10, ...photoOptions } as any)
                : ({ mediaType: 'video', multiple: true, maxFiles: 3 } as any)
            );
      if (result) await ingestAssets(Array.isArray(result) ? result : [result]);
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : null;
      const message = error instanceof Error ? error.message : '';
      if (code === 'E_NO_LIBRARY_PERMISSION' || code === 'E_NO_CAMERA_PERMISSION') {
        // Expected user choice: guide them instead of reporting an error.
        Alert.alert(
          type === 'camera' ? 'Camera access needed' : 'Photo access needed',
          type === 'camera'
            ? 'Allow camera access in your device settings to take a photo.'
            : 'Allow photo library access in your device settings to attach media.'
        );
      } else if (
        code !== 'E_PICKER_CANCELLED' &&
        message !== 'User cancelled image selection' &&
        message !== 'User cancelled'
      ) {
        captureAppError(error, 'media.picker');
        Alert.alert('Media unavailable', 'Could not open the selected media. Please try again.');
      }
    } finally {
      pickingMedia.current = false;
      setPicking(false);
    }
  };

  // Opened from the create sheet's Photo / Video / Camera shortcuts.
  const attachRequested = useRef(false);
  const inputRef = useRef<TextInput>(null);
  useEffect(() => {
    const attach = params.attach;
    if (attachRequested.current || !user?.id) return;
    if (attach !== 'photo' && attach !== 'video' && attach !== 'camera') return;
    attachRequested.current = true;
    const timer = setTimeout(() => void pickMedia(attach), 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.attach, user?.id]);

  const editAttachedVideo = async (file: MobileFile) => {
    if (posting || pickingMedia.current || isEditingVideo || isEditingImage) return;
    try {
      const edited = await editVideo(file, 40 * 1024 * 1024);
      if (edited) {
        setAttachedFiles((previous) =>
          previous.map((current) => (current.uri === file.uri ? edited : current))
        );
        if (edited.uri !== file.uri) void discardEditedVideo(file);
      }
    } catch (error) {
      Alert.alert(
        'Video unavailable',
        error instanceof Error ? error.message : 'Please try again.'
      );
    }
  };

  const doPost = async () => {
    if (postLock.current || pickingMedia.current || isEditingVideo || isEditingImage) return;
    if (params.dailyPrompt && (!promptLoaded || !activePrompt)) {
      Alert.alert(
        'Question unavailable',
        'This question has expired. Return Home to see the current question.'
      );
      return;
    }
    if (params.dailyChallenge && challengeAlreadySubmitted) {
      Alert.alert(
        'Already joined',
        'You have already submitted an entry for this challenge. Your first entry is locked and cannot be submitted again.'
      );
      router.replace({
        pathname: '/daily-challenge-detail',
        params: { id: params.dailyChallenge },
      } as any);
      return;
    }
    if (params.dailyChallenge && (!challengeLoaded || !activeChallenge)) {
      Alert.alert(
        'Challenge unavailable',
        'This challenge is not accepting entries. Return to the challenge page.'
      );
      return;
    }
    if ((activePrompt || activeChallenge) && visibility !== 'public') {
      Alert.alert(
        'Public response required',
        'Challenge and daily question entries must be public posts.'
      );
      return;
    }
    if (!text.trim() && attachedFiles.length === 0) return;
    if (!user || !profile) {
      Alert.alert('Authentication required', 'Please sign in to post.');
      return;
    }

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const requestPostId = clientPostId.current ?? Crypto.randomUUID();
    clientPostId.current = requestPostId;
    setPublishError(null);
    uploadController.current = new AbortController();
    setUploadStage('preparing');
    setUploadProgress(0);
    postLock.current = true;
    setPosting(true);
    const startedAt = Date.now();
    let failureStage: PublishingStage = 'preparing';

    try {
      // Save the post ID and full composition before the first network request.
      // The same ID reconciles a response lost after the server committed.
      await localCache.write(user.id, 'drafts', draftCacheKey, {
        text,
        category,
        visibility,
        files: attachedFiles,
        clientPostId: requestPostId,
      });
      const images = attachedFiles.filter((f) => f.type?.startsWith('image/'));
      const videos = attachedFiles.filter((f) => f.type?.startsWith('video/'));

      // Resolve dims for whichever image will become image_urls[0]
      const firstImageDims = images.length > 0 ? (imageDimsMap[images[0].uri] ?? null) : null;

      const result = await createPost(
        {
          text: text.trim(),
          category: category as any,
          visibility: visibility,
          ...(activePrompt ? { daily_prompt_id: activePrompt.id } : {}),
          ...(activeChallenge ? { daily_challenge_id: activeChallenge.id } : {}),
          ...(groupId
            ? { group_id: groupId, category: 'General' as any, visibility: 'public' as const }
            : {}),
          image_width: firstImageDims?.w ?? undefined,
          image_height: firstImageDims?.h ?? undefined,
        },
        undefined,
        images.length > 0 ? images : undefined,
        videos.length > 0 ? videos : undefined,
        (progress) => setUploadProgress(progress),
        {
          signal: uploadController.current.signal,
          clientPostId: requestPostId,
          onStage: (stage) => {
            failureStage = stage;
            setUploadStage(stage);
          },
        }
      );

      if (activeChallenge)
        void api
          .post('/api/daily-challenges/events', {
            challengeId: activeChallenge.id,
            eventType: 'challenge_submission_created',
            postId: requestPostId,
            source: 'post_composer',
          })
          .catch(() => {});
      trackOnboardingMeaningfulAction('community_post');
      setPosting(false);
      setUploadProgress(0);
      setPosted(true);
      void localCache.remove(user.id, 'drafts', draftCacheKey);
      for (const video of videos) void discardEditedVideo(video);
      for (const image of images) void discardEditedImage(image);
      setModerationStatus((result?.moderationStatus as any) || 'approved');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      // Back to the feed, where the new post sits on top.
      showToast({
        message:
          result?.moderationStatus === 'pending'
            ? 'Sent for review. It appears once approved.'
            : 'Posted',
      });
      if (groupId) router.replace(`/groups/${groupId}` as any);
      else router.replace('/(tabs)');
    } catch (error: any) {
      setPosting(false);
      setUploadProgress(0);
      const uncertain = error instanceof PublishingOutcomeUncertainError;
      setPublishUncertain(uncertain);
      setPublishError(getPublishingErrorMessage(error, failureStage));
      logPublishingFailure(error, failureStage, startedAt);
    } finally {
      postLock.current = false;
      uploadController.current = null;
    }
  };

  const hasContent = text.trim().length > 0 || attachedFiles.length > 0;

  if (posted) {
    // The screen hands over to the new item straight away.
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.colors.DARK,
        }}
      >
        <ActivityIndicator color={theme.colors.ACTION} />
      </View>
    );
  }

  const busy = picking || isEditingVideo || isEditingImage || posting || publishUncertain;
  const locked = posting || publishUncertain || challengeAlreadySubmitted;
  const imageCount = attachedFiles.filter((f) => f.type?.startsWith('image/')).length;
  const videoCount = attachedFiles.filter((f) => f.type?.startsWith('video/')).length;
  const mediaLabel = [
    imageCount ? `${imageCount} photo${imageCount > 1 ? 's' : ''}` : '',
    videoCount ? `${videoCount} video${videoCount > 1 ? 's' : ''}` : '',
  ]
    .filter(Boolean)
    .join(' and ');
  const percent = Math.round(uploadProgress * 100);
  const statusText =
    uploadStage === 'preparing'
      ? 'Getting your post ready…'
      : uploadStage === 'uploading'
        ? `Uploading ${mediaLabel || 'media'}${percent > 0 ? ` · ${percent}%` : '…'}`
        : uploadStage === 'publishing'
          ? 'Publishing…'
          : 'Checking your post went through…';
  // Short text-only posts read like a status update, so the type is larger.
  const bigType = attachedFiles.length === 0 && text.length < 90;
  const single = attachedFiles.length === 1 ? attachedFiles[0] : null;
  const singleDims = single ? imageDimsMap[single.uri] : undefined;
  const singleRatio = singleDims ? Math.min(Math.max(singleDims.w / singleDims.h, 0.8), 1.6) : 0.8;
  const subtitle = groupId
    ? `in ${groupName ?? 'your group'}`
    : visibility === 'public'
      ? 'Everyone in your neighbourhood'
      : 'Friends only';
  const ideas = [
    { label: 'Recommend a spot', starter: 'Can anyone recommend a good ', icon: 'star-outline' },
    { label: 'Lost & found', starter: 'Lost: ', icon: 'search-outline' },
    {
      label: 'Ask neighbours',
      starter: 'Quick question for neighbours: ',
      icon: 'chatbubble-ellipses-outline',
    },
    { label: 'Good news', starter: 'Some good news from around here: ', icon: 'sunny-outline' },
  ] as const;
  const startIdea = (starter: string) => {
    setText(starter);
    // Put the cursor straight after the starter so people can keep typing.
    setTimeout(() => inputRef.current?.focus(), 50);
  };
  const MAX_TEXT = 10000;
  const canAddMedia = !locked && !challengeAlreadySubmitted && attachedFiles.length < 10;

  const confirmStop = () =>
    Alert.alert(
      'Stop posting?',
      uploadStage === 'publishing'
        ? 'Your post may already be saved. We will check before letting you retry. Your draft is kept.'
        : 'The upload stops and your draft is kept.',
      [
        { text: 'Keep posting', style: 'cancel' },
        { text: 'Stop', style: 'destructive', onPress: () => uploadController.current?.abort() },
      ]
    );

  const removeFile = (index: number, file: MobileFile) => {
    setAttachedFiles((p) => p.filter((_, j) => j !== index));
    void discardEditedVideo(file);
  };

  const renderMedia = (file: MobileFile, i: number, style: any) => {
    const isVideo = file.type?.startsWith('video/');
    return (
      <View key={file.uri + i} style={[stylesheet.mediaCard, style]}>
        <Image
          source={{ uri: file.uri }}
          style={stylesheet.mediaImage}
          contentFit="cover"
          recyclingKey={file.uri}
        />
        {isVideo && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Edit video"
            disabled={busy}
            onPress={() => void editAttachedVideo(file)}
            style={stylesheet.videoChip}
          >
            <Ionicons name="play" size={12} color="#fff" />
            <Text style={stylesheet.videoChipText}>{busy ? 'Video' : 'Video · Edit'}</Text>
          </TouchableOpacity>
        )}
        {posting && <View style={stylesheet.mediaDim} />}
        {!busy && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Remove"
            style={stylesheet.removeBtn}
            onPress={() => removeFile(i, file)}
          >
            <Feather name="x" size={14} color="#fff" />
          </TouchableOpacity>
        )}
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      style={[stylesheet.container, { backgroundColor: theme.colors.DARK, paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      {videoEditor}
      {imageEditor}
      <View style={stylesheet.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={stylesheet.closeBtn}
          accessibilityRole="button"
          accessibilityLabel="Close"
        >
          <Feather name="x" size={20} color={theme.colors.TEXT_PRIMARY} />
        </TouchableOpacity>
        <View style={stylesheet.headerCenter}>
          <Text style={stylesheet.headerTitle} numberOfLines={1}>
            {groupId ? 'Group post' : 'New post'}
          </Text>
          <Text style={stylesheet.headerSub} numberOfLines={1}>
            {subtitle}
          </Text>
        </View>
        <TouchableOpacity
          onPress={doPost}
          disabled={!hasContent || busy || challengeAlreadySubmitted}
          accessibilityRole="button"
          accessibilityLabel={publishError ? 'Retry post' : 'Post'}
          accessibilityHint={hasContent ? undefined : 'Write something or add a photo first'}
          style={[
            stylesheet.postButton,
            { backgroundColor: hasContent ? theme.colors.G : theme.colors.SURFACE },
          ]}
        >
          {posting ? (
            <ActivityIndicator size="small" color="#06210F" />
          ) : (
            <Text
              style={[
                stylesheet.postButtonText,
                { color: hasContent ? '#06210F' : theme.colors.LABEL },
              ]}
            >
              {publishError ? 'Retry' : 'Post'}
            </Text>
          )}
        </TouchableOpacity>
      </View>

      {/* Upload status lives with the header, never in the middle of the post. */}
      {posting && (
        <PublishStrip
          text={statusText}
          percent={uploadStage === 'uploading' ? percent : uploadStage === 'preparing' ? 4 : 100}
          onStop={uploadStage !== 'checking' ? confirmStop : undefined}
        />
      )}
      {publishError && !posting && (
        <View style={stylesheet.errorBar}>
          <Ionicons name="alert-circle" size={18} color={theme.colors.DANGER} />
          <Text accessibilityRole="alert" style={stylesheet.errorText}>
            {publishError} Your draft is saved.
          </Text>
          <TouchableOpacity onPress={() => void doPost()} accessibilityRole="button" hitSlop={10}>
            <Text style={stylesheet.statusStop}>Retry</Text>
          </TouchableOpacity>
        </View>
      )}

      <ScrollView
        contentContainerStyle={stylesheet.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={stylesheet.authorRow}>
          <Avatar
            url={profile?.avatar_url}
            name={profile?.name}
            size={100}
            style={stylesheet.avatarImage as any}
            fallbackStyle={stylesheet.avatar as any}
            fallbackTextStyle={stylesheet.avatarText}
          />
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={stylesheet.authorName} numberOfLines={1}>
              {profile?.name || 'Neighbour'}
            </Text>
            {groupId ? (
              <View style={stylesheet.chip}>
                <Ionicons name="people" size={12} color={theme.colors.ACTION} />
                <Text style={stylesheet.chipText} numberOfLines={1}>
                  {groupName ?? 'Group'}
                </Text>
              </View>
            ) : (
              <TouchableOpacity
                style={stylesheet.chip}
                disabled={locked || !!activePrompt || !!activeChallenge}
                onPress={() => setVisibility((v) => (v === 'public' ? 'private' : 'public'))}
                accessibilityRole="button"
                accessibilityLabel="Change who can see this post"
              >
                <Ionicons
                  name={visibility === 'public' ? 'earth' : 'people'}
                  size={12}
                  color={visibility === 'public' ? theme.colors.ACTION : theme.colors.WARNING}
                />
                <Text style={stylesheet.chipText}>
                  {visibility === 'public' ? 'Public' : 'Friends only'}
                </Text>
                <Ionicons name="chevron-down" size={12} color={theme.colors.MUTED} />
              </TouchableOpacity>
            )}
          </View>
        </View>

        {params.dailyPrompt && !activePrompt && (
          <Text style={stylesheet.notice}>
            {promptLoaded
              ? 'This question is no longer active. Return Home for today’s question.'
              : 'Checking today’s question…'}
          </Text>
        )}
        {params.dailyChallenge && !activeChallenge && (
          <Text style={stylesheet.notice}>
            {challengeLoaded ? 'This challenge is not accepting entries.' : 'Checking challenge…'}
          </Text>
        )}
        {challengeAlreadySubmitted && (
          <View style={stylesheet.contextCard}>
            <Text style={stylesheet.contextEyebrow}>You’ve already joined this challenge</Text>
            <Text style={stylesheet.contextBody}>
              Your first entry is locked. You cannot submit another answer.
            </Text>
          </View>
        )}
        {activeChallenge && (
          <View style={stylesheet.contextCard}>
            <Text style={stylesheet.contextEyebrow}>YRDLY CHALLENGE ENTRY</Text>
            <Text style={stylesheet.contextTitle}>{activeChallenge.title}</Text>
            <Text style={stylesheet.contextBody}>{activeChallenge.prompt}</Text>
            <Text style={stylesheet.contextBody}>Your entry will be public.</Text>
          </View>
        )}
        {activePrompt && (
          <View style={stylesheet.contextCard}>
            <Text style={stylesheet.contextEyebrow}>ANSWERING TODAY'S QUESTION</Text>
            <Text style={stylesheet.contextTitle}>{activePrompt.question}</Text>
            <Text style={stylesheet.contextBody}>
              Your answer is posted publicly to your neighbourhood.
            </Text>
          </View>
        )}

        <TouchableOpacity
          activeOpacity={1}
          accessible={false}
          onPress={() => inputRef.current?.focus()}
          style={stylesheet.composer}
        >
          <TextInput
            ref={inputRef}
            style={[stylesheet.input, bigType ? stylesheet.inputBig : null]}
            placeholder={
              groupId
                ? `Share something with ${groupName ?? 'the group'}…`
                : "What's happening around you?"
            }
            placeholderTextColor={theme.colors.LABEL}
            accessibilityLabel="Post text"
            value={text}
            onChangeText={setText}
            editable={!locked}
            maxLength={MAX_TEXT}
            multiline
            scrollEnabled={false}
            textAlignVertical="top"
            selectionColor={theme.colors.G}
          />
          <View style={stylesheet.composerFoot}>
            {hasContent ? (
              <View style={stylesheet.savedPill}>
                <Ionicons name="checkmark-circle" size={14} color={theme.colors.ACTION} />
                <Text style={stylesheet.toolMeta}>{posting ? 'Posting…' : 'Draft saved'}</Text>
              </View>
            ) : (
              <Text style={stylesheet.toolMeta}>
                {locked ? '' : 'Write something or add a photo to post'}
              </Text>
            )}
            {text.length > 500 && (
              <Text
                style={[
                  stylesheet.toolMeta,
                  text.length > MAX_TEXT - 200 && { color: theme.colors.WARNING },
                ]}
              >
                {text.length.toLocaleString()} / {MAX_TEXT.toLocaleString()}
              </Text>
            )}
          </View>
        </TouchableOpacity>

        {single &&
          renderMedia(single, 0, { width: '100%', aspectRatio: singleRatio, maxHeight: 460 })}
        {attachedFiles.length > 1 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={stylesheet.carousel}
            style={stylesheet.carouselWrap}
          >
            {attachedFiles.map((file, i) => renderMedia(file, i, stylesheet.carouselCard))}
            {attachedFiles.length < 10 && !busy && (
              <TouchableOpacity
                style={[stylesheet.carouselCard, stylesheet.addMore]}
                onPress={() => void pickMedia('photo')}
                accessibilityRole="button"
                accessibilityLabel="Add more photos"
              >
                <Feather name="plus" size={26} color={theme.colors.ACTION} />
                <Text style={stylesheet.addMoreText}>Add more</Text>
              </TouchableOpacity>
            )}
          </ScrollView>
        )}

        {!locked && !challengeAlreadySubmitted && (
          <View style={stylesheet.emptyArea}>
            <View style={stylesheet.sectionHead}>
              <Text style={stylesheet.sectionLabel}>Add to your post</Text>
              {attachedFiles.length > 0 && (
                <Text style={stylesheet.sectionCount}>{attachedFiles.length} of 10</Text>
              )}
            </View>
            <View style={stylesheet.addRow}>
              {(
                [
                  { id: 'photo', label: 'Photos', icon: 'image-outline' },
                  { id: 'video', label: 'Video', icon: 'videocam-outline' },
                  { id: 'camera', label: 'Camera', icon: 'camera-outline' },
                ] as const
              ).map((item) => (
                <TouchableOpacity
                  key={item.id}
                  style={[stylesheet.addTile, (!canAddMedia || busy) && { opacity: 0.5 }]}
                  disabled={busy || !canAddMedia}
                  onPress={() => void pickMedia(item.id)}
                  accessibilityRole="button"
                  accessibilityLabel={`Add ${item.label.toLowerCase()}`}
                >
                  <View style={stylesheet.addTileIcon}>
                    <Ionicons name={item.icon} size={22} color={theme.colors.ACTION} />
                  </View>
                  <Text style={stylesheet.addTileText}>{item.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {!text.trim() && attachedFiles.length === 0 && !activePrompt && !activeChallenge && (
              <>
                <Text style={[stylesheet.sectionLabel, { marginTop: 24, marginBottom: 2 }]}>
                  Need an idea?
                </Text>
                <Text style={stylesheet.ideaHint}>
                  Tap one to start your post. You can change the words.
                </Text>
                <View style={stylesheet.ideas}>
                  {ideas.map((idea) => (
                    <TouchableOpacity
                      key={idea.label}
                      style={stylesheet.idea}
                      onPress={() => startIdea(idea.starter)}
                      accessibilityRole="button"
                      accessibilityHint="Starts your post with this"
                    >
                      <Ionicons name={idea.icon} size={15} color={theme.colors.ACTION} />
                      <Text style={stylesheet.ideaText}>{idea.label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            )}
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const _stylesheet = StyleSheet.create((theme) => ({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.SURFACE,
  },
  headerCenter: { flex: 1, alignItems: 'center' },
  headerTitle: { fontFamily: 'Outfit-Bold', fontSize: 17, color: theme.colors.TEXT_PRIMARY },
  headerSub: { fontFamily: 'Inter-Regular', fontSize: 12, color: theme.colors.MUTED, marginTop: 1 },
  postButton: {
    paddingHorizontal: 20,
    height: 38,
    borderRadius: 19,
    minWidth: 76,
    alignItems: 'center',
    justifyContent: 'center',
  },
  postButtonText: { fontFamily: 'Outfit-Bold', fontSize: 15 },
  statusStop: { fontFamily: 'Inter-SemiBold', fontSize: 13, color: theme.colors.ACTION },
  errorBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 16,
    marginBottom: 6,
    padding: 12,
    borderRadius: 14,
    backgroundColor: 'rgba(255,92,92,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,92,92,0.3)',
  },
  errorText: {
    flex: 1,
    fontFamily: 'Inter-Regular',
    fontSize: 13,
    color: theme.colors.TEXT_PRIMARY,
  },
  scrollContent: { flexGrow: 1, paddingHorizontal: 20, paddingBottom: 24 },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: theme.colors.G,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarImage: { width: 46, height: 46, borderRadius: 23 },
  avatarText: { fontFamily: 'Outfit-Bold', fontSize: 16, color: '#000' },
  authorName: { fontFamily: 'Outfit-Bold', fontSize: 16, color: theme.colors.TEXT_PRIMARY },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: theme.colors.SURFACE,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    alignSelf: 'flex-start',
  },
  chipText: { fontFamily: 'Inter-Medium', fontSize: 12, color: theme.colors.TEXT_PRIMARY },
  notice: { color: theme.colors.WARNING, paddingVertical: 8, fontSize: 12 },
  contextCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(130,219,126,0.35)',
    backgroundColor: 'rgba(130,219,126,0.06)',
    padding: 14,
    marginBottom: 12,
  },
  contextEyebrow: { fontFamily: 'Inter-SemiBold', fontSize: 11, color: theme.colors.ACTION },
  contextTitle: {
    fontFamily: 'Outfit-Bold',
    fontSize: 15,
    color: theme.colors.TEXT_PRIMARY,
    marginTop: 5,
  },
  contextBody: { fontSize: 12, color: theme.colors.MUTED, marginTop: 5 },
  composer: {
    backgroundColor: theme.colors.SURFACE,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
    marginBottom: 16,
  },
  composerFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 10,
    marginTop: 6,
    borderTopWidth: 1,
    borderTopColor: theme.colors.GLASS_BORDER,
    minHeight: 30,
  },
  input: {
    fontFamily: 'Inter-Regular',
    fontSize: 17,
    lineHeight: 25,
    color: theme.colors.TEXT_PRIMARY,
    minHeight: 170,
    paddingVertical: 0,
  },
  inputBig: { fontFamily: 'Outfit-Medium', fontSize: 21, lineHeight: 29 },
  mediaCard: {
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: theme.colors.SURFACE,
  },
  mediaImage: { width: '100%', height: '100%' },
  mediaDim: {
    ...{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  videoChip: {
    position: 'absolute',
    left: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  videoChipText: { fontFamily: 'Inter-SemiBold', fontSize: 12, color: '#fff' },
  removeBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  carouselWrap: { marginHorizontal: -20 },
  carousel: { paddingHorizontal: 20, gap: 10 },
  carouselCard: { width: 220, height: 280 },
  addMore: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: theme.colors.GLASS_BORDER,
    backgroundColor: 'transparent',
  },
  addMoreText: { fontFamily: 'Inter-Medium', fontSize: 13, color: theme.colors.MUTED },
  emptyArea: { marginTop: 18 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionCount: {
    fontFamily: 'Inter-Medium',
    fontSize: 12,
    color: theme.colors.MUTED,
    marginBottom: 10,
  },
  ideaHint: {
    fontFamily: 'Inter-Regular',
    fontSize: 13,
    color: theme.colors.MUTED,
    marginBottom: 12,
  },
  sectionLabel: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 12,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    color: theme.colors.LABEL,
    marginBottom: 10,
  },
  addRow: { flexDirection: 'row', gap: 10 },
  addTile: {
    flex: 1,
    alignItems: 'center',
    gap: 10,
    paddingVertical: 18,
    borderRadius: 20,
    backgroundColor: theme.colors.SURFACE,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
  },
  addTileIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.LIME_TINT,
  },
  addTileText: { fontFamily: 'Inter-SemiBold', fontSize: 13, color: theme.colors.TEXT_PRIMARY },
  ideas: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  idea: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    minHeight: 40,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    backgroundColor: theme.colors.SURFACE,
  },
  ideaText: { fontFamily: 'Inter-Medium', fontSize: 13, color: theme.colors.TEXT_PRIMARY },
  toolMeta: { fontFamily: 'Inter-Medium', fontSize: 12, color: theme.colors.MUTED },
  savedPill: { flexDirection: 'row', alignItems: 'center', gap: 5 },
}));
