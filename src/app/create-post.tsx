import { captureAppError,trackOnboardingMeaningfulAction } from '@/lib/telemetry';
import { useImageEditor,discardEditedImage } from '@/hooks/media/use-image-editor';
import { StyleSheet,useUnistyles } from 'react-native-unistyles';
import React,{ useEffect,useRef,useState } from 'react';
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
import { useRouter,useLocalSearchParams } from 'expo-router';
import { GroupService } from '@/lib/groups/group-service';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons,Feather } from '@expo/vector-icons';
import { Image } from 'expo-image';
import ImagePicker from 'react-native-image-crop-picker';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../hooks/use-supabase-auth';
import { api } from '../lib/network/api';
import { usePosts } from '../hooks/posts/use-posts';
import { MobileFile } from '../lib/media/storage-service';
import * as FileSystem from 'expo-file-system/legacy';
import { Avatar } from '../components/Avatar';
import { useVideoEditor,discardEditedVideo } from '../hooks/media/use-video-editor';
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
  const params = useLocalSearchParams<{ dailyPrompt?: string; dailyChallenge?: string; group?: string }>();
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
  const draftCacheKey = params.dailyPrompt ? `post_daily_prompt_${params.dailyPrompt}` : params.dailyChallenge ? `post_daily_challenge_${params.dailyChallenge}` : params.group ? `post_group_${params.group}` : 'post';
  const [activePrompt,setActivePrompt] = useState<{id:string;question:string}|null>(null);
  const [promptLoaded,setPromptLoaded] = useState(false);
  const [activeChallenge,setActiveChallenge] = useState<{id:string;title:string;prompt:string}|null>(null);
  const [challengeLoaded,setChallengeLoaded] = useState(false);
  const [challengeAlreadySubmitted,setChallengeAlreadySubmitted] = useState(false);
  useEffect(()=>{
    const id = params.dailyPrompt;
    if (!id) {setActivePrompt(null);setPromptLoaded(true);return;}
    let active=true;setActivePrompt(null);setPromptLoaded(false);
    void api.get<{prompt:{id:string;question:string}|null}>('/api/daily-prompts')
      .then(data=>{
        if(!active)return;
        setActivePrompt(data.prompt?.id === id ? data.prompt : null);
      })
      .catch(()=>{if(active)setActivePrompt(null)})
      .finally(()=>{if(active)setPromptLoaded(true)});
    return ()=>{active=false};
  },[params.dailyPrompt]);
  useEffect(()=>{
    const id=params.dailyChallenge;
    if(!id){setActiveChallenge(null);setChallengeAlreadySubmitted(false);setChallengeLoaded(true);return;}
    let active=true;setActiveChallenge(null);setChallengeAlreadySubmitted(false);setChallengeLoaded(false);
    void api.get<{challenge:{id:string;title:string;prompt:string;status:string}|null;own_submission?:{id:string}|null}>('/api/daily-challenges?id='+encodeURIComponent(id))
      .then(data=>{if(active){if(data.own_submission){setChallengeAlreadySubmitted(true);setActiveChallenge(null);return;}setChallengeAlreadySubmitted(false);const challenge=data.challenge;if(challenge?.id===id&&challenge.status==='active'){setActiveChallenge({id,title:challenge.title,prompt:challenge.prompt});setVisibility('public');setCategory('General')}else setActiveChallenge(null)}})
      .catch(()=>{if(active)setActiveChallenge(null)})
      .finally(()=>{if(active)setChallengeLoaded(true)});
    return()=>{active=false};
  },[params.dailyChallenge]);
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
  const [showCategoryMenu, setShowCategoryMenu] = useState(false);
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
  }, [user?.id,draftCacheKey]);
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

  const categories = ['General'];

  const pickMedia = async (type: 'photo' | 'video') => {
    if (pickingMedia.current || isEditingVideo || isEditingImage || posting) return;
    pickingMedia.current = true;
    setPicking(true);
    try {
      const isPhoto = type === 'photo';
      const options: any = { mediaType: type };

      if (isPhoto) {
        options.multiple = true;
        options.maxFiles = 10;
        // Bound picker output to keep media selection responsive. 4096px / quality 1
        // made the picker re-encode and the previews decode ten oversized images on
        // return, freezing the screen. 2048px / 0.85 stays high quality for the feed.
        options.compressImageQuality = 0.85;
        options.compressImageMaxWidth = 2048;
        options.compressImageMaxHeight = 2048;
      } else {
        options.multiple = true;
        options.maxFiles = 3;
      }

      const image = await ImagePicker.openPicker(options);

      if (image) {
        let validFiles: MobileFile[] = [];
        let videoCount = attachedFiles.filter((f) => f.type?.startsWith('video/')).length;

        const assets = Array.isArray(image) ? image : [image];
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
      }
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : null;
      const message = error instanceof Error ? error.message : '';
      if (code === 'E_NO_LIBRARY_PERMISSION') {
        // Expected user choice: guide them instead of reporting an error.
        Alert.alert('Photo access needed', 'Allow photo library access in your device settings to attach media.');
      } else if (code !== 'E_PICKER_CANCELLED' && message !== 'User cancelled image selection' && message !== 'User cancelled') {
        captureAppError(error, 'media.picker');
        Alert.alert('Media unavailable', 'Could not open the selected media. Please try again.');
      }
    } finally {
      pickingMedia.current = false;
      setPicking(false);
    }
  };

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

  const pickImages = () => {
    Alert.alert('Attach Media', 'Choose the type of media to upload', [
      { text: 'Photo', onPress: () => pickMedia('photo') },
      { text: 'Video', onPress: () => pickMedia('video') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const doPost = async () => {
    if (postLock.current || pickingMedia.current || isEditingVideo || isEditingImage) return;
    if (params.dailyPrompt && (!promptLoaded || !activePrompt)) {
      Alert.alert('Question unavailable', 'This question has expired. Return Home to see the current question.');
      return;
    }
    if (params.dailyChallenge && challengeAlreadySubmitted) {
      Alert.alert('Already joined', 'You have already submitted an entry for this challenge. Your first entry is locked and cannot be submitted again.');
      router.replace({pathname:'/daily-challenge-detail',params:{id:params.dailyChallenge}} as any);
      return;
    }
    if (params.dailyChallenge && (!challengeLoaded || !activeChallenge)) {
      Alert.alert('Challenge unavailable', 'This challenge is not accepting entries. Return to the challenge page.');
      return;
    }
    if ((activePrompt || activeChallenge) && visibility !== 'public') {
      Alert.alert('Public response required', 'Challenge and daily question entries must be public posts.');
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
          ...(activePrompt ? { daily_prompt_id:activePrompt.id } : {}),
          ...(activeChallenge ? { daily_challenge_id:activeChallenge.id } : {}),
          ...(groupId ? { group_id: groupId, category: 'General' as any, visibility: 'public' as const } : {}),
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

      if(activeChallenge) void api.post('/api/daily-challenges/events',{challengeId:activeChallenge.id,eventType:'challenge_submission_created',postId:requestPostId,source:'post_composer'}).catch(()=>{});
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
      showToast({ message: result?.moderationStatus === 'pending' ? 'Sent for review. It appears once approved.' : 'Posted' });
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
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.DARK }}>
        <ActivityIndicator color={theme.colors.ACTION} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={[stylesheet.container, { backgroundColor: theme.colors.DARK, paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      {videoEditor}
      {imageEditor}
      <View style={stylesheet.header}>
        <TouchableOpacity onPress={() => router.back()} style={stylesheet.headerBtn}>
          <Text style={stylesheet.cancelText}>Cancel</Text>
        </TouchableOpacity>
        <Text style={stylesheet.headerTitle} numberOfLines={1}>{groupId ? 'Group post' : 'New Post'}</Text>
        <TouchableOpacity
          onPress={doPost}
          disabled={!hasContent || posting || picking || isEditingVideo || isEditingImage}
          style={[
            stylesheet.postButton,
            { backgroundColor: hasContent ? theme.colors.G : 'rgba(130,219,126,0.25)' },
          ]}
        >
          {posting ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <ActivityIndicator size="small" color="#000" />
              {uploadStage === 'uploading' && uploadProgress > 0 && (
                <Text style={[stylesheet.postButtonText, { color: '#000', fontSize: 12 }]}>
                  {Math.round(uploadProgress * 100)}%
                </Text>
              )}
            </View>
          ) : (
            <Text
              style={[
                stylesheet.postButtonText,
                { color: hasContent ? '#000' : 'rgba(130,219,126,0.5)' },
              ]}
            >
              {publishError ? 'Retry' : 'Post'}
            </Text>
          )}
        </TouchableOpacity>
      </View>
      {posting && uploadStage === 'uploading' && uploadProgress > 0 && (
        <View style={{ height: 3, backgroundColor: 'rgba(130,219,126,0.2)' }}>
          <View
            style={{
              height: 3,
              backgroundColor: theme.colors.G,
              width: `${Math.round(uploadProgress * 100)}%`,
            }}
          />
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
          <View
            style={{
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              flexWrap: 'wrap',
            }}
          >
            <Text style={stylesheet.authorName}>{profile?.name || 'Neighbour'}</Text>
            <View style={stylesheet.areaPill}>
              <Ionicons name="pricetag-outline" size={12} color={theme.colors.ACTION} />
              <Text style={stylesheet.areaText}>{category}</Text>
            </View>

            {groupId ? (
              <View style={stylesheet.areaPill}>
                <Ionicons name="people" size={12} color={theme.colors.ACTION} />
                <Text style={stylesheet.areaText} numberOfLines={1}>
                  {groupName ? `In ${groupName}` : 'Group'}
                </Text>
              </View>
            ) : (
            <TouchableOpacity
              style={[
                stylesheet.areaPill,
                {
                  backgroundColor:
                    visibility === 'private' ? 'rgba(255, 165, 0, 0.15)' : 'rgba(130,219,126,0.15)',
                },
              ]}
              disabled={posting || publishUncertain}
              onPress={() => setVisibility((v) => (v === 'public' ? 'private' : 'public'))}
            >
              <Ionicons
                name={visibility === 'public' ? 'earth' : 'people'}
                size={12}
                color={visibility === 'public' ? theme.colors.G : '#FFA500'}
              />
              <Text
                style={[
                  stylesheet.areaText,
                  { color: visibility === 'public' ? theme.colors.G : '#FFA500' },
                ]}
              >
                {visibility === 'public' ? 'Public' : 'Friends Only'}
              </Text>
            </TouchableOpacity>
            )}
          </View>
        </View>

        {params.dailyPrompt && !activePrompt && (
          <Text style={{color:'#eab308',paddingVertical:10,fontSize:12}}>
            {promptLoaded ? 'This question is no longer active. Return Home for today’s question.' : 'Checking today’s question…'}
          </Text>
        )}
        {params.dailyChallenge && !activeChallenge && (
          <Text style={{color:'#eab308',paddingVertical:10,fontSize:12}}>
            {challengeLoaded ? 'This challenge is not accepting entries.' : 'Checking challenge…'}
          </Text>
        )}
        {challengeAlreadySubmitted && (
          <View style={{borderRadius:16,borderWidth:1,borderColor:'rgba(130,219,126,0.35)',backgroundColor:'rgba(130,219,126,0.06)',padding:14,marginBottom:12}}>
            <Text style={{fontFamily:'Inter-SemiBold',fontSize:13,color:theme.colors.G}}>You’ve already joined this challenge</Text>
            <Text style={{fontSize:12,color:theme.colors.MUTED,marginTop:5}}>Your first entry is locked. You cannot submit another answer.</Text>
          </View>
        )}
        {activeChallenge && (
          <View style={{borderRadius:16,borderWidth:1,borderColor:'rgba(130,219,126,0.35)',backgroundColor:'rgba(130,219,126,0.06)',padding:14,marginBottom:12}}>
            <Text style={{fontFamily:'Inter-SemiBold',fontSize:11,color:theme.colors.G}}>YRDLY CHALLENGE ENTRY</Text>
            <Text style={{fontFamily:'Outfit-Bold',fontSize:15,color:theme.colors.TEXT_PRIMARY,marginTop:5}}>{activeChallenge.title}</Text>
            <Text style={{fontSize:12,color:theme.colors.MUTED,marginTop:5}}>{activeChallenge.prompt}</Text>
            <Text style={{fontSize:12,color:theme.colors.MUTED,marginTop:5}}>Your entry will be public.</Text>
          </View>
        )}
        {activePrompt && (
          <View style={{borderRadius:16,borderWidth:1,borderColor:'rgba(130,219,126,0.35)',
            backgroundColor:'rgba(130,219,126,0.06)',padding:14,marginBottom:12}}>
            <Text style={{fontFamily:'Inter-SemiBold',fontSize:11,color:theme.colors.G}}>
              ANSWERING TODAY'S QUESTION
            </Text>
            <Text style={{fontFamily:'Outfit-Bold',fontSize:15,color:theme.colors.TEXT_PRIMARY,marginTop:5}}>
              {activePrompt.question}
            </Text>
            <Text style={{fontSize:12,color:theme.colors.MUTED,marginTop:5}}>
              Your answer is posted publicly to your neighbourhood.
            </Text>
          </View>
        )}
        <TextInput
          style={stylesheet.input}
          placeholder={groupId ? `Share something with ${groupName ?? 'the group'}` : "What's happening in your neighbourhood?"}
          placeholderTextColor={theme.colors.MUTED}
          value={text}
          onChangeText={setText}
          editable={!posting && !publishUncertain && !challengeAlreadySubmitted}
          multiline
          textAlignVertical="top"
          selectionColor={theme.colors.G}
        />

        {posting && (
          <View
            style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 12 }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
              {!(uploadStage === 'uploading' && uploadProgress > 0) && (
                <ActivityIndicator size="small" color={theme.colors.ACTION} />
              )}
              <Text style={{ color: theme.colors.TEXT_PRIMARY, flexShrink: 1 }}>
                {uploadStage === 'preparing' && 'Preparing your post…'}
                {uploadStage === 'uploading' &&
                  (uploadProgress > 0
                    ? `Uploading media · ${Math.round(uploadProgress * 100)}%`
                    : 'Uploading media…')}
                {uploadStage === 'publishing' && 'Publishing post…'}
                {uploadStage === 'checking' && 'Checking whether your post was published…'}
              </Text>
            </View>
            {uploadStage !== 'checking' && (
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() =>
                  Alert.alert(
                    'Cancel publishing?',
                    uploadStage === 'publishing'
                      ? 'Your post may already have been saved. We will check its status before allowing a retry. Your draft will be kept.'
                      : 'The upload will stop and your draft will be kept.',
                    [
                      { text: 'Keep publishing', style: 'cancel' },
                      {
                        text: 'Cancel upload',
                        style: 'destructive',
                        onPress: () => uploadController.current?.abort(),
                      },
                    ]
                  )
                }
              >
                <Text style={{ color: theme.colors.ACTION }}>Cancel</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
        {publishError && !posting && (
          <View
            style={{
              marginHorizontal: 20,
              marginBottom: 14,
              padding: 14,
              borderRadius: 12,
              backgroundColor: theme.colors.SURFACE,
              borderWidth: 1,
              borderColor: theme.colors.GLASS_BORDER,
            }}
          >
            <Text
              accessibilityRole="alert"
              style={{ color: theme.colors.TEXT_PRIMARY, marginBottom: 10 }}
            >
              {publishError}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
              <TouchableOpacity accessibilityRole="button" onPress={() => void doPost()}>
                <Text style={{ color: theme.colors.ACTION, fontFamily: 'Inter-Medium' }}>
                  Retry safely
                </Text>
              </TouchableOpacity>
              <Text style={{ color: theme.colors.MUTED, fontSize: 12 }}>Your draft is saved</Text>
            </View>
          </View>
        )}
        {attachedFiles.length > 0 && (
          <View style={stylesheet.photosGrid}>
            {attachedFiles.map((file, i) => {
              return (
                <View key={i} style={stylesheet.photoWrapper}>
                  <Image
                    source={{ uri: file.uri }}
                    style={stylesheet.attachedImage}
                    contentFit="cover"
                    recyclingKey={file.uri}
                  />
                  {file.type?.startsWith('video/') && !posting && !publishUncertain && (
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel="Edit video"
                      onPress={() => void editAttachedVideo(file)}
                      style={{
                        position: 'absolute',
                        top: 0,
                        bottom: 0,
                        left: 0,
                        right: 0,
                        justifyContent: 'center',
                        alignItems: 'center',
                        backgroundColor: 'rgba(0,0,0,0.3)',
                      }}
                    >
                      <Ionicons name="play-circle" size={32} color={theme.colors.TEXT_PRIMARY} />
                    </TouchableOpacity>
                  )}
                  {posting && (
                    <View
                      style={{
                        position: 'absolute',
                        top: 0,
                        bottom: 0,
                        left: 0,
                        right: 0,
                        justifyContent: 'center',
                        alignItems: 'center',
                        backgroundColor: 'rgba(0,0,0,0.5)',
                        borderRadius: 8,
                      }}
                    >
                      <ActivityIndicator size="small" color={theme.colors.TEXT_PRIMARY} />
                    </View>
                  )}
                  {!posting && !publishUncertain && (
                    <TouchableOpacity
                      style={stylesheet.removePhotoBtn}
                      onPress={() => {
                        setAttachedFiles((p) => p.filter((_, j) => j !== i));
                        void discardEditedVideo(file);
                      }}
                    >
                      <Feather name="x" size={14} color={theme.colors.TEXT_PRIMARY} />
                    </TouchableOpacity>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      <View style={[stylesheet.toolbar, { paddingBottom: Math.max(insets.bottom, 20) }]}>
        <TouchableOpacity
          disabled={picking || isEditingVideo || isEditingImage || posting || publishUncertain}
          style={stylesheet.addPhotoBtn}
          onPress={pickImages}
        >
          <Ionicons name="image-outline" size={22} color={theme.colors.ACTION} />
          <Text
            style={{
              color: theme.colors.TEXT_PRIMARY,
              fontFamily: 'Inter-Medium',
              fontSize: 13,
              marginLeft: 8,
            }}
          >
            Add Media
          </Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const _stylesheet = StyleSheet.create((theme) => ({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 10,
  },
  headerBtn: { paddingVertical: 8, paddingRight: 16 },
  cancelText: { fontFamily: 'Inter-Medium', fontSize: 15, color: theme.colors.MUTED },
  headerTitle: { fontFamily: 'Outfit-Bold', fontSize: 17, color: theme.colors.TEXT_PRIMARY },
  postButton: {
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 12,
    minWidth: 64,
    alignItems: 'center',
    justifyContent: 'center',
  },
  postButtonText: { fontFamily: 'Outfit-Bold', fontSize: 14 },
  scrollContent: { flexGrow: 1, paddingBottom: 20 },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.colors.G,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarImage: {
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  avatarText: { fontFamily: 'Outfit-Bold', fontSize: 16, color: '#000' },
  authorName: {
    fontFamily: 'Outfit-Bold',
    fontSize: 15,
    color: theme.colors.TEXT_PRIMARY,
    marginBottom: 2,
  },
  areaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: theme.colors.SURFACE,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    alignSelf: 'flex-start',
  },
  areaText: { fontFamily: 'Inter-Medium', fontSize: 12, color: theme.colors.TEXT_PRIMARY },
  categoryMenu: {
    marginHorizontal: 20,
    marginBottom: 12,
    backgroundColor: theme.colors.SURFACE,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    overflow: 'hidden',
  },
  categoryOption: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.GLASS_BORDER,
  },
  categoryOptionText: {
    fontFamily: 'Inter-Regular',
    fontSize: 14,
    color: theme.colors.TEXT_PRIMARY,
  },
  input: {
    paddingHorizontal: 20,
    fontFamily: 'Inter-Regular',
    fontSize: 16,
    color: theme.colors.TEXT_PRIMARY,
    lineHeight: 24,
    minHeight: 150,
  },
  photosGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  photoWrapper: {
    width: 100,
    height: 100,
    borderRadius: 14,
    overflow: 'hidden',
    position: 'relative',
  },
  attachedImage: { width: '100%', height: '100%' },
  removePhotoBtn: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: theme.colors.GLASS_BORDER,
    backgroundColor: theme.colors.DARK,
  },
  addPhotoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: theme.colors.SURFACE,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
  },
  successContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
    gap: 16,
  },
  successIcon: {
    width: 72,
    height: 72,
    borderRadius: 24,
    backgroundColor: 'rgba(130,219,126,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(130,219,126,0.25)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  successTitle: {
    fontFamily: 'Outfit-Bold',
    fontSize: 24,
    color: theme.colors.TEXT_PRIMARY,
    textAlign: 'center',
  },
  successDesc: {
    fontFamily: 'Inter-Regular',
    fontSize: 14,
    color: theme.colors.MUTED,
    textAlign: 'center',
    lineHeight: 22,
  },
  backButton: {
    marginTop: 8,
    paddingHorizontal: 40,
    paddingVertical: 14,
    borderRadius: 16,
    backgroundColor: theme.colors.G,
  },
  backButtonText: { fontFamily: 'Outfit-Bold', fontSize: 15, color: '#000' },
}));
