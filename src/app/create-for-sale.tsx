import { captureAppError } from '@/lib/telemetry';
import { useImageEditor, discardEditedImage } from '@/hooks/media/use-image-editor';
import { isPaidPrice, MINIMUM_PRICE_MESSAGE } from '@/lib/marketplace/price-policy';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Platform,
  Dimensions,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useToast } from '@/components/toast';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons, Feather } from '@expo/vector-icons';
import { resolveCoords } from '../lib/location/geocoding-service';
import { Image } from 'expo-image';
import ImagePicker from 'react-native-image-crop-picker';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../hooks/use-supabase-auth';
import {
  ChoiceCard,
  CreateFooter,
  CreateHeader,
  PublishStrip,
  Section,
  StepProgress,
} from '@/components/create/CreateKit';
import { StorageService, MobileFile } from '../lib/media/storage-service';
import { ImageCarousel } from '../components/ImageCarousel';
import { GooglePlacesAutocomplete } from '@/components/location/PlacesAutocomplete';
import { AreaFallback } from '@/components/location/AreaFallback';
import { useVideoEditor, discardEditedVideo } from '@/hooks/media/use-video-editor';
import { logError } from '../lib/shared/error-logger';
import * as FileSystem from 'expo-file-system/legacy';
import { formatPrice } from '../lib/shared/utils';
import { useCategories } from '../hooks/categories/use-categories';
import { api } from '../lib/network/api';

const STEPS = ['Photos', 'Details', 'Description', 'Review'];
const CONDITIONS = ['New', 'Used – Like New', 'Used – Good', 'Fair'];

export default function CreateForSaleScreen() {
  const { theme } = useUnistyles();
  const stylesheet = _stylesheet;

  const router = useRouter();
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();
  const { user, profile } = useAuth();

  const { categories, loading: categoriesLoading } = useCategories('marketplace');
  const [step, setStep] = useState(0);

  const [listingType, setListingType] = useState('For Sale');
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [category, setCategory] = useState('');
  const [condition, setCondition] = useState('');
  const [location, setLocation] = useState('');
  const [desc, setDesc] = useState('');

  const [attachedFiles, setAttachedFiles] = useState<MobileFile[]>([]);
  const { editVideo, videoEditor, isEditingVideo } = useVideoEditor();
  const { editImage, imageEditor, isEditingImage } = useImageEditor();
  const pickingMedia = React.useRef(false);
  const [picking, setPicking] = useState(false);
  const [coverIndex, setCoverIndex] = useState(0);
  // Keyed by URI so dims remain correct if the user changes cover or removes images
  const [imageDimsMap, setImageDimsMap] = useState<Record<string, { w: number; h: number }>>({});
  const [listing, setListing] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [listed, setListed] = useState(false);
  const [moderationStatus, setModerationStatus] = useState<'approved' | 'pending'>('approved');
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');

  const [postState, setPostState] = useState('');
  const [postLga, setPostLga] = useState('');
  const [postWard, setPostWard] = useState('');
  const [postLat, setPostLat] = useState<number | null>(null);
  const [postLng, setPostLng] = useState<number | null>(null);

  // Set default location from user profile (home_* fields first, legacy fallback)
  React.useEffect(() => {
    const state = profile?.home_state || profile?.location?.state;
    const lga = profile?.home_lga || profile?.location?.lga;
    const ward = profile?.home_ward || profile?.location?.ward;
    if (state && lga) {
      setLocation([ward, lga, state].filter(Boolean).join(', '));
      setPostState(state);
      setPostLga(lga);
      setPostWard(ward || '');
    }
  }, [profile]);

  const pickMedia = async (type: 'photo' | 'video') => {
    if (pickingMedia.current || isEditingVideo || isEditingImage || listing) return;
    pickingMedia.current = true;
    setPicking(true);
    try {
      const isPhoto = type === 'photo';
      const options: any = { mediaType: type };

      if (isPhoto) {
        options.multiple = true;
        options.maxFiles = 10;
        options.compressImageQuality = 0.88;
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

          if (type.startsWith('image/')) {
            const w = file.width ?? asset.width;
            const h = file.height ?? asset.height;
            if (w > 0 && h > 0) {
              setImageDimsMap((prev) => ({ ...prev, [file.uri]: { w, h } }));
            }
          }
        }
        setAttachedFiles((prev) => {
          const next = [...prev, ...validFiles];

          return next;
        });
      }
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : null;
      const message = error instanceof Error ? error.message : '';
      if (code === 'E_NO_LIBRARY_PERMISSION') {
        // Expected user choice: guide them instead of reporting an error.
        Alert.alert(
          'Photo access needed',
          'Allow photo library access in your device settings to attach media.'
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

  const editAttachedVideo = async (file: MobileFile) => {
    if (listing || pickingMedia.current || isEditingVideo || isEditingImage) return;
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

  const canNext = [
    attachedFiles.some((f) => f.type?.startsWith('image/')),
    title.trim() &&
      (listingType === 'Giveaway' || isPaidPrice(Number(price))) &&
      category &&
      condition,
    desc.trim(),
    true,
  ][step];

  const handleNext = async () => {
    if (pickingMedia.current || isEditingVideo || isEditingImage) return;
    if (
      listingType !== 'Giveaway' &&
      (step === 1 || step === STEPS.length - 1) &&
      !isPaidPrice(Number(price))
    ) {
      Alert.alert('Invalid price', MINIMUM_PRICE_MESSAGE);
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (step < STEPS.length - 1) {
      setStep((s) => s + 1);
    } else {
      if (!user || !profile) {
        Alert.alert('Authentication required', 'Please sign in to list an item.');
        return;
      }

      setListing(true);
      try {
        let imageUrls: string[] = [];
        let videoUrls: string[] = [];

        if (attachedFiles.length > 0) {
          const images = attachedFiles.filter((f) => f.type?.startsWith('image/'));
          const videos = attachedFiles.filter((f) => f.type?.startsWith('video/'));

          const hasImages = images.length > 0;
          const hasVideos = videos.length > 0;

          const imageProgressWeight = hasImages && hasVideos ? 0.5 : 1;
          const videoProgressWeight = hasImages && hasVideos ? 0.5 : 1;

          let imageProgress = 0;
          let videoProgress = 0;

          const updateOverallProgress = () => {
            setUploadProgress(
              imageProgress * imageProgressWeight + videoProgress * videoProgressWeight
            );
          };

          if (hasImages) {
            const filesToUpload = [...images];
            if (coverIndex > 0 && coverIndex < filesToUpload.length) {
              const cover = filesToUpload.splice(coverIndex, 1)[0];
              filesToUpload.unshift(cover);
            }
            const progressMap = new Map<number, number>();
            const uploadedImages = await Promise.all(
              filesToUpload.map((file, index) =>
                StorageService.uploadPostImage(user.id, file, (p) => {
                  progressMap.set(index, p);
                  let totalProgress = 0;
                  progressMap.forEach((v) => (totalProgress += v));
                  imageProgress = totalProgress / filesToUpload.length;
                  updateOverallProgress();
                })
              )
            );
            const failedImage = uploadedImages.find((res) => res.error);
            if (failedImage) throw new Error('Failed to upload one or more images.');
            imageUrls = uploadedImages.map((res) => res.url).filter(Boolean) as string[];
          }

          if (hasVideos) {
            const progressMap = new Map<number, number>();
            const uploadedVideos = await Promise.all(
              videos.map((file, index) =>
                StorageService.uploadPostVideo(user.id, file, (p) => {
                  progressMap.set(index, p);
                  let totalProgress = 0;
                  progressMap.forEach((v) => (totalProgress += v));
                  videoProgress = totalProgress / videos.length;
                  updateOverallProgress();
                })
              )
            );
            const failedVideo = uploadedVideos.find((res) => res.error);
            if (failedVideo) throw new Error('Failed to upload one or more videos.');
            videoUrls = uploadedVideos.map((res) => res.url).filter(Boolean) as string[];
          }
        }

        // Resolve dims for the cover image — that's what ends up as image_urls[0]
        const coverFile = attachedFiles.find((f) => !f.type?.startsWith('video/'))
          ? (() => {
              const imgFiles = attachedFiles.filter((f) => !f.type?.startsWith('video/'));
              return imgFiles[coverIndex] ?? imgFiles[0];
            })()
          : null;
        const coverDims = coverFile ? (imageDimsMap[coverFile.uri] ?? null) : null;

        const { data: newPost } = await api.post('/api/posts', {
          post: {
            user_id: user.id,
            author_name: profile.name || 'Seller',
            author_image: profile.avatar_url || '',
            category: listingType === 'Giveaway' ? 'Giveaway' : 'For Sale',
            sub_category: category,
            title: title.trim(),
            text: desc.trim(),
            price: listingType === 'Giveaway' ? 0 : parseFloat(price) || 0,
            condition: condition,
            image_urls: imageUrls,
            video_urls: videoUrls,
            image_width: coverDims?.w ?? null,
            image_height: coverDims?.h ?? null,
            is_sold: false,
            visibility: visibility,
            state: postState || null,
            lga: postLga || null,
            ward: postWard || null,
            lat: postLat,
            lng: postLng,
            timestamp: new Date().toISOString(),
            liked_by: [],
            comment_count: 0,
          },
        });

        setListing(false);
        setUploadProgress(0);
        setModerationStatus(newPost?.moderation_status === 'approved' ? 'approved' : 'pending');
        setListed(true);
        for (const file of attachedFiles) {
          void discardEditedVideo(file);
          void discardEditedImage(file);
        }
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        // Open the new listing so the seller can check and share it.
        if (newPost?.moderation_status === 'approved') {
          showToast({ message: 'Listing published' });
          if (newPost.id) router.replace(`/marketplace/${newPost.id}` as any);
          else router.replace({ pathname: '/(tabs)/catalog', params: { tab: 'Marketplace' } });
        } else {
          showToast({ message: 'Sent for review. It appears once approved.' });
          router.replace({ pathname: '/(tabs)/catalog', params: { tab: 'Marketplace' } });
        }
      } catch (err: any) {
        setListing(false);
        setUploadProgress(0);
        const userMsg = logError(err, { context: 'create_for_sale_submit' });
        Alert.alert('Upload Failed', userMsg);
      }
    }
  };

  const handleBack = () => {
    if (step > 0) {
      setStep((s) => s - 1);
    } else {
      router.back();
    }
  };

  if (listed) {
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

  return (
    <KeyboardAvoidingView
      style={[stylesheet.container, { backgroundColor: theme.colors.DARK, paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      {videoEditor}
      {imageEditor}
      <CreateHeader
        title={listingType === 'Giveaway' ? 'Give something away' : 'Sell an item'}
        subtitle={`Step ${step + 1} of ${STEPS.length}`}
        closeIcon={step === 0 ? 'x' : 'chevron-left'}
        onClose={handleBack}
      />
      <StepProgress steps={STEPS} current={step} />
      {listing && (
        <PublishStrip
          text={
            uploadProgress > 0 && uploadProgress < 1
              ? `Uploading photos · ${Math.round(uploadProgress * 100)}%`
              : 'Publishing your listing…'
          }
          percent={uploadProgress > 0 ? Math.round(uploadProgress * 100) : 4}
        />
      )}

      <ScrollView
        contentContainerStyle={stylesheet.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {step === 0 && (
          <View>
            <Text style={stylesheet.stepTitle}>Show it off</Text>
            <Text style={stylesheet.stepDesc}>
              Add at least one photo. Tap a photo to make it the cover.
            </Text>
            {attachedFiles.length === 0 ? (
              <View style={stylesheet.hero}>
                <View style={stylesheet.heroIcon}>
                  <Feather name="camera" size={28} color={theme.colors.GOLD} />
                </View>
                <Text style={stylesheet.heroTitle}>Add photos of your item</Text>
                <Text style={stylesheet.heroText}>
                  Bright, clear photos from a few angles get more replies.
                </Text>
                <View style={stylesheet.heroBtns}>
                  <TouchableOpacity
                    style={stylesheet.heroBtnPrimary}
                    disabled={picking || isEditingVideo || isEditingImage}
                    onPress={() => void pickMedia('photo')}
                    accessibilityRole="button"
                  >
                    <Ionicons name="images" size={18} color="#1A1200" />
                    <Text style={stylesheet.heroBtnPrimaryText}>Add photos</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={stylesheet.heroBtn}
                    disabled={picking || isEditingVideo || isEditingImage}
                    onPress={() => void pickMedia('video')}
                    accessibilityRole="button"
                  >
                    <Ionicons name="videocam" size={18} color={theme.colors.TEXT_PRIMARY} />
                    <Text style={stylesheet.heroBtnText}>Video</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <View style={stylesheet.photosGrid}>
                {attachedFiles.map((file, i) => (
                  <TouchableOpacity
                    key={i}
                    onPress={() => setCoverIndex(i)}
                    style={[
                      stylesheet.photoBox,
                      i === coverIndex && { borderWidth: 2, borderColor: theme.colors.G },
                    ]}
                  >
                    <Image source={{ uri: file.uri }} style={stylesheet.photoImg} />
                    {file.type?.startsWith('video/') && !listing && (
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
                    {listing && (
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
                          borderRadius: 12,
                        }}
                      >
                        <ActivityIndicator size="small" color={theme.colors.TEXT_PRIMARY} />
                      </View>
                    )}
                    {i === coverIndex && (
                      <View style={stylesheet.coverBadge}>
                        <Text style={stylesheet.coverBadgeText}>COVER</Text>
                      </View>
                    )}
                    {!listing && (
                      <TouchableOpacity
                        style={stylesheet.removePhoto}
                        onPress={() => {
                          setAttachedFiles((f) => f.filter((_, idx) => idx !== i));
                          void discardEditedVideo(file);
                          if (coverIndex === i) setCoverIndex(0);
                          else if (coverIndex > i) setCoverIndex((c) => c - 1);
                        }}
                      >
                        <Ionicons name="close-circle" size={18} color={theme.colors.TEXT_PRIMARY} />
                      </TouchableOpacity>
                    )}
                  </TouchableOpacity>
                ))}
                <TouchableOpacity
                  disabled={picking || isEditingVideo || isEditingImage || listing}
                  style={stylesheet.addPhotoBox}
                  onPress={pickImages}
                >
                  <Feather name="plus" size={24} color={theme.colors.LABEL} />
                  <Text style={stylesheet.addPhotoText}>Add</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        )}

        {step === 1 && (
          <View style={{ gap: 14 }}>
            <Section title="Selling or giving away?">
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <ChoiceCard
                  label="Selling"
                  desc="Set a price"
                  icon="pricetag"
                  tint={theme.colors.GOLD}
                  selected={listingType === 'For Sale'}
                  onPress={() => setListingType('For Sale')}
                />
                <ChoiceCard
                  label="Giveaway"
                  desc="Free to a neighbour"
                  icon="gift"
                  tint={theme.colors.ACTION}
                  selected={listingType === 'Giveaway'}
                  onPress={() => {
                    setListingType('Giveaway');
                    setPrice('');
                  }}
                />
              </View>
            </Section>
            <Section title="The basics">
              <Text style={stylesheet.label}>Title</Text>
              <TextInput
                style={stylesheet.input}
                placeholder="e.g. Nike Air Max 90, Blue"
                placeholderTextColor={theme.colors.MUTED}
                value={title}
                onChangeText={setTitle}
              />

              {listingType === 'For Sale' && (
                <>
                  <Text style={stylesheet.label}>Price (₦)</Text>
                  <TextInput
                    style={[stylesheet.input, { fontFamily: 'Outfit-Bold', fontSize: 18 }]}
                    placeholder="Minimum ₦1,200"
                    placeholderTextColor={theme.colors.MUTED}
                    keyboardType="numeric"
                    value={price ? Number(price).toLocaleString('en-US') : ''}
                    onChangeText={(t) => setPrice(t.replace(/[^0-9]/g, ''))}
                  />
                </>
              )}
            </Section>
            <Section title="Category">
              {categoriesLoading ? (
                <ActivityIndicator
                  color={theme.colors.GOLD}
                  style={{ marginTop: 10, alignSelf: 'flex-start' }}
                />
              ) : (
                <View style={stylesheet.chipGrid}>
                  {categories.map((cat) => (
                    <TouchableOpacity
                      key={cat.id}
                      style={[stylesheet.chip, category === cat.name && stylesheet.chipActive]}
                      onPress={() => setCategory(cat.name)}
                    >
                      <Text
                        style={[
                          stylesheet.chipText,
                          category === cat.name && stylesheet.chipTextActive,
                        ]}
                      >
                        {cat.name}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </Section>
            <Section title="Condition">
              <View style={stylesheet.conditionList}>
                {CONDITIONS.map((cond) => (
                  <TouchableOpacity
                    key={cond}
                    style={[
                      stylesheet.conditionRow,
                      condition === cond && stylesheet.conditionRowActive,
                    ]}
                    onPress={() => setCondition(cond)}
                  >
                    <View
                      style={[
                        stylesheet.radioCircle,
                        condition === cond && stylesheet.radioCircleActive,
                      ]}
                    >
                      {condition === cond && <View style={stylesheet.radioDot} />}
                    </View>
                    <Text
                      style={[
                        stylesheet.conditionText,
                        condition === cond && stylesheet.conditionTextActive,
                      ]}
                    >
                      {cond}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </Section>
            <Section
              title="Pickup area"
              hint="Neighbours nearby see your listing first."
              style={{ zIndex: 10 }}
            >
              <View style={{ zIndex: 10 }}>
                <GooglePlacesAutocomplete
                  placeholder="Search for a location"
                  fetchDetails={true}
                  onPress={(data, details = null) => {
                    setLocation(data.description);
                    if (details?.geometry?.location) {
                      const lat = details.geometry.location.lat;
                      const lng = details.geometry.location.lng;
                      setPostLat(lat);
                      setPostLng(lng);
                      resolveCoords(lat, lng).then((match) => {
                        if (match) {
                          setPostState(match.state);
                          setPostLga(match.lga);
                          setPostWard(match.ward);
                        }
                      });
                    }
                  }}
                  query={{
                    language: 'en',
                    components: 'country:ng',
                  }}
                  styles={{
                    textInput: stylesheet.input,
                    listView: {
                      backgroundColor: theme.colors.SURFACE,
                      borderRadius: 12,
                      marginTop: 8,
                      borderWidth: 1,
                      borderColor: theme.colors.GLASS_BORDER,
                    },
                    row: {
                      backgroundColor: theme.colors.SURFACE,
                      padding: 13,
                      height: 44,
                      flexDirection: 'row',
                    },
                    description: {
                      color: theme.colors.TEXT_PRIMARY,
                    },
                  }}
                  textInputProps={{
                    placeholderTextColor: theme.colors.MUTED,
                    value: location,
                    onChangeText: (text) => setLocation(text),
                  }}
                />
                <AreaFallback
                  state={postState}
                  lga={postLga}
                  onChange={(a) => {
                    setPostState(a.state);
                    setPostLga(a.lga);
                    setPostWard('');
                    setPostLat(null);
                    setPostLng(null);
                    setLocation([a.lga, a.state].filter(Boolean).join(', '));
                  }}
                />
              </View>
            </Section>
          </View>
        )}

        {step === 2 && (
          <View style={stylesheet.formGroup}>
            <Text style={stylesheet.stepTitle}>Tell buyers about it</Text>
            <Text style={stylesheet.stepDesc}>
              A good description answers questions before they're asked.
            </Text>

            <TextInput
              style={[stylesheet.input, stylesheet.textArea]}
              placeholder="Write a clear description..."
              placeholderTextColor={theme.colors.MUTED}
              multiline
              numberOfLines={6}
              textAlignVertical="top"
              value={desc}
              onChangeText={setDesc}
            />
            <Section title="Worth mentioning">
              {[
                ['resize-outline', 'Size, brand, model or age'],
                ['bandage-outline', 'Any marks, faults or missing parts'],
                ['time-outline', 'When and where it can be picked up'],
                ['swap-horizontal-outline', 'Whether the price is negotiable'],
              ].map(([icon, tip]) => (
                <View key={tip} style={stylesheet.tipRow}>
                  <Ionicons name={icon as any} size={18} color={theme.colors.GOLD} />
                  <Text style={stylesheet.tipText}>{tip}</Text>
                </View>
              ))}
            </Section>
          </View>
        )}

        {step === 3 && (
          <View style={stylesheet.formGroup}>
            <Text style={stylesheet.stepTitle}>Review & Publish</Text>
            <Text style={stylesheet.stepDesc}>
              Make sure everything looks accurate before posting.
            </Text>

            <View
              style={{
                marginTop: 10,
                borderRadius: 20,
                overflow: 'hidden',
                backgroundColor: theme.colors.SURFACE,
                borderWidth: 1,
                borderColor: theme.colors.GLASS_BORDER,
              }}
            >
              {attachedFiles.length > 0 ? (
                <ImageCarousel
                  imageUrls={attachedFiles.map((f) => f.uri)}
                  height={300}
                  autoPlay={false}
                />
              ) : (
                <View
                  style={{
                    backgroundColor: 'rgba(0,0,0,0.2)',
                    height: 300,
                    justifyContent: 'center',
                    alignItems: 'center',
                  }}
                >
                  <Feather name="image" size={64} color={theme.colors.LABEL} />
                </View>
              )}

              <View style={{ padding: 16 }}>
                <View
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    marginBottom: 12,
                  }}
                >
                  <Text
                    style={{
                      fontFamily: 'Outfit-Bold',
                      fontSize: 24,
                      color: theme.colors.TEXT_PRIMARY,
                      flex: 1,
                      paddingRight: 12,
                    }}
                  >
                    {title.trim() || 'Untitled Item'}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <TouchableOpacity
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 6,
                        borderRadius: 12,
                        flexDirection: 'row',
                        alignItems: 'center',
                        backgroundColor:
                          visibility === 'private'
                            ? 'rgba(255, 165, 0, 0.15)'
                            : 'rgba(130,219,126,0.15)',
                      }}
                      onPress={() => setVisibility((v) => (v === 'public' ? 'private' : 'public'))}
                    >
                      <Ionicons
                        name={visibility === 'public' ? 'earth' : 'people'}
                        size={12}
                        color={visibility === 'public' ? theme.colors.G : '#FFA500'}
                        style={{ marginRight: 6 }}
                      />
                      <Text
                        style={{
                          color: visibility === 'public' ? theme.colors.G : '#FFA500',
                          fontSize: 12,
                          fontFamily: 'Inter-Medium',
                        }}
                      >
                        {visibility === 'public' ? 'Public' : 'Friends Only'}
                      </Text>
                    </TouchableOpacity>
                    <View
                      style={{
                        backgroundColor: 'rgba(245, 158, 11, 0.2)',
                        paddingHorizontal: 8,
                        paddingVertical: 4,
                        borderRadius: 8,
                      }}
                    >
                      <Text
                        style={{
                          color: '#F59E0B',
                          fontSize: 10,
                          fontFamily: 'Inter-Bold',
                          textTransform: 'uppercase',
                        }}
                      >
                        Preview
                      </Text>
                    </View>
                  </View>
                </View>

                <Text
                  style={{
                    fontFamily: 'Outfit-ExtraBold',
                    fontSize: 28,
                    color: theme.colors.ACTION,
                    marginBottom: 16,
                  }}
                >
                  {price ? formatPrice(Number(price)) : '₦0'}
                </Text>

                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
                  <View
                    style={{
                      backgroundColor: 'rgba(255,255,255,0.06)',
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: 8,
                      borderWidth: 1,
                      borderColor: theme.colors.GLASS_BORDER,
                    }}
                  >
                    <Text style={{ fontFamily: 'Inter-Medium', color: '#ccc', fontSize: 13 }}>
                      {condition || 'Used'}
                    </Text>
                  </View>
                  <View
                    style={{
                      backgroundColor: 'rgba(255,255,255,0.06)',
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: 8,
                      borderWidth: 1,
                      borderColor: theme.colors.GLASS_BORDER,
                    }}
                  >
                    <Text style={{ fontFamily: 'Inter-Medium', color: '#ccc', fontSize: 13 }}>
                      {category || 'Other'}
                    </Text>
                  </View>
                </View>

                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    backgroundColor: 'rgba(0,0,0,0.2)',
                    padding: 12,
                    borderRadius: 12,
                  }}
                >
                  <Feather name="map-pin" size={16} color={theme.colors.LABEL} />
                  <Text
                    style={{ fontFamily: 'Inter-Regular', color: theme.colors.LABEL, fontSize: 14 }}
                  >
                    {postLga || 'TBA'}, {postState || 'TBA'}
                  </Text>
                </View>

                {desc.trim().length > 0 && (
                  <View
                    style={{
                      marginTop: 16,
                      paddingTop: 16,
                      borderTopWidth: 1,
                      borderTopColor: theme.colors.SURFACE,
                    }}
                  >
                    <Text
                      style={{
                        fontFamily: 'Outfit-SemiBold',
                        fontSize: 16,
                        color: theme.colors.TEXT_PRIMARY,
                        marginBottom: 8,
                      }}
                    >
                      Description
                    </Text>
                    <Text
                      style={{
                        fontFamily: 'Inter-Regular',
                        fontSize: 14,
                        color: '#aaa',
                        lineHeight: 22,
                      }}
                    >
                      {desc.trim()}
                    </Text>
                  </View>
                )}
              </View>
            </View>
          </View>
        )}
      </ScrollView>

      <CreateFooter
        primary={
          step === STEPS.length - 1
            ? listingType === 'Giveaway'
              ? 'Publish giveaway'
              : 'Publish listing'
            : 'Continue'
        }
        onPrimary={handleNext}
        disabled={!canNext || picking || isEditingVideo || isEditingImage}
        loading={listing}
        secondary={step > 0 && !listing ? 'Back' : undefined}
        onSecondary={handleBack}
        bottomInset={insets.bottom}
      />
    </KeyboardAvoidingView>
  );
}

const _stylesheet = StyleSheet.create((theme) => ({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: theme.colors.SURFACE,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTextContainer: { flex: 1 },
  headerTitle: { fontFamily: 'Outfit-Bold', fontSize: 18, color: theme.colors.TEXT_PRIMARY },
  headerSubtitle: { fontFamily: 'Inter-Regular', fontSize: 12, color: theme.colors.LABEL },
  progressBarBg: {
    height: 3,
    backgroundColor: theme.colors.GLASS_BORDER,
    marginHorizontal: 20,
    marginTop: 14,
    borderRadius: 2,
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: theme.colors.G,
    borderRadius: 2,
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 40,
  },
  stepTitle: {
    fontFamily: 'Outfit-Bold',
    fontSize: 17,
    color: theme.colors.TEXT_PRIMARY,
    marginBottom: 4,
  },
  stepDesc: {
    fontFamily: 'Inter-Regular',
    fontSize: 13,
    color: theme.colors.LABEL,
    marginBottom: 20,
  },
  photosGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  photoBox: {
    width: (Dimensions.get('window').width - 40 - 16) / 3,
    aspectRatio: 1,
    borderRadius: 16,
    overflow: 'hidden',
    position: 'relative',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  photoImg: { width: '100%', height: '100%' },
  coverBadge: {
    position: 'absolute',
    bottom: 5,
    alignSelf: 'center',
    paddingVertical: 2,
    paddingHorizontal: 8,
    borderRadius: 6,
    backgroundColor: theme.colors.G,
  },
  coverBadgeText: { fontFamily: 'Outfit-Bold', fontSize: 9, color: '#000' },
  removePhoto: {
    position: 'absolute',
    top: 6,
    right: 6,
  },
  addPhotoBox: {
    width: (Dimensions.get('window').width - 40 - 16) / 3,
    aspectRatio: 1,
    borderRadius: 16,
    backgroundColor: theme.colors.SURFACE,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    borderStyle: 'dashed',
    justifyContent: 'center',
    alignItems: 'center',
  },
  formGroup: { gap: 12 },
  hero: {
    alignItems: 'center',
    paddingVertical: 36,
    paddingHorizontal: 24,
    borderRadius: 24,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(245,158,11,0.4)',
    backgroundColor: 'rgba(245,158,11,0.06)',
    gap: 8,
  },
  heroIcon: {
    width: 64,
    height: 64,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(245,158,11,0.16)',
    marginBottom: 6,
  },
  heroTitle: { fontFamily: 'Outfit-Bold', fontSize: 18, color: theme.colors.TEXT_PRIMARY },
  heroText: {
    fontFamily: 'Inter-Regular',
    fontSize: 13,
    color: theme.colors.MUTED,
    textAlign: 'center',
  },
  heroBtns: { flexDirection: 'row', gap: 10, marginTop: 12 },
  heroBtnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    height: 46,
    borderRadius: 23,
    backgroundColor: theme.colors.GOLD,
  },
  heroBtnPrimaryText: { fontFamily: 'Outfit-Bold', fontSize: 15, color: '#1A1200' },
  heroBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    height: 46,
    borderRadius: 23,
    backgroundColor: theme.colors.SURFACE,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
  },
  heroBtnText: { fontFamily: 'Outfit-Bold', fontSize: 15, color: theme.colors.TEXT_PRIMARY },
  addPhotoText: {
    fontFamily: 'Inter-Medium',
    fontSize: 12,
    color: theme.colors.LABEL,
    marginTop: 4,
  },
  tipRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tipText: { flex: 1, fontFamily: 'Inter-Regular', fontSize: 13, color: theme.colors.MUTED },
  label: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 12,
    color: theme.colors.LABEL,
    marginBottom: 8,
    marginTop: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.96,
  },
  input: {
    backgroundColor: theme.colors.SURFACE,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontFamily: 'Inter-Regular',
    fontSize: 15,
    color: theme.colors.TEXT_PRIMARY,
  },
  textArea: {
    height: 120,
    textAlignVertical: 'top',
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: theme.colors.SURFACE,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
  },
  chipActive: {
    backgroundColor: 'rgba(130,219,126,0.15)',
    borderColor: 'rgba(130,219,126,0.35)',
  },
  chipText: { fontFamily: 'Inter-Regular', fontSize: 13, color: theme.colors.MUTED },
  chipTextActive: { color: theme.colors.ACTION },
  conditionList: {
    gap: 8,
  },
  conditionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: theme.colors.SURFACE,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
  },
  conditionRowActive: {
    backgroundColor: 'rgba(130,219,126,0.08)',
    borderColor: 'rgba(130,219,126,0.25)',
  },
  radioCircle: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: theme.colors.GLASS_BORDER,
    justifyContent: 'center',
    alignItems: 'center',
  },
  radioCircleActive: {
    borderColor: theme.colors.G,
  },
  radioDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.colors.G,
  },
  conditionText: { fontFamily: 'Inter-Regular', fontSize: 14, color: theme.colors.MUTED },
  conditionTextActive: { color: theme.colors.TEXT_PRIMARY },
  reviewCard: {
    backgroundColor: theme.colors.SURFACE,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    borderRadius: 20,
    overflow: 'hidden',
    marginBottom: 20,
  },
  reviewImage: {
    width: '100%',
    height: 200,
  },
  reviewContent: {
    padding: 16,
    gap: 8,
  },
  reviewTitle: { fontFamily: 'Outfit-Bold', fontSize: 20, color: theme.colors.TEXT_PRIMARY },
  reviewPrice: { fontFamily: 'Outfit-ExtraBold', fontSize: 22, color: theme.colors.ACTION },
  reviewMetaRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  reviewBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: theme.colors.SURFACE,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
  },
  reviewBadgeText: {
    fontFamily: 'Inter-Medium',
    fontSize: 12,
    color: '#ccc',
  },
  reviewLocationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  reviewLocationText: {
    fontFamily: 'Inter-Regular',
    fontSize: 14,
    color: theme.colors.MUTED,
  },
  reviewDescBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.2)',
  },
  reviewDescText: {
    fontFamily: 'Inter-Regular',
    fontSize: 14,
    color: '#aaa',
    lineHeight: 20,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: theme.colors.GLASS_BORDER,
    backgroundColor: theme.colors.DARK,
  },
  btnPrimary: {
    backgroundColor: theme.colors.G,
    paddingVertical: 14,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnDisabled: { opacity: 0.4 },
  btnPrimaryText: { fontFamily: 'Outfit-Bold', fontSize: 16, color: '#000' },
  btnText: {
    fontFamily: 'Inter-Medium',
    fontSize: 14,
    color: theme.colors.LABEL,
    textAlign: 'center',
    marginTop: 12,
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
}));
