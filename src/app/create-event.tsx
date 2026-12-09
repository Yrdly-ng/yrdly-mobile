import { getEventSchedule, getTicketValidationError } from '@/lib/events/create-event-validation';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Platform,
  ActivityIndicator,
  Alert,
  Switch,
  Dimensions,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useToast } from '@/components/toast';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons, Feather } from '@expo/vector-icons';
import { Image } from 'expo-image';
import ImagePicker from 'react-native-image-crop-picker';
import * as Haptics from 'expo-haptics';
import { useAuth } from '../hooks/use-supabase-auth';
import { StorageService, MobileFile } from '../lib/media/storage-service';
import { DateTimePickerModal } from '../components/DateTimePickerModal';
import { GooglePlacesAutocomplete } from '@/components/location/PlacesAutocomplete';
import { AreaFallback } from '@/components/location/AreaFallback';
import { useVideoEditor, discardEditedVideo } from '@/hooks/media/use-video-editor';
import { resolveCoords } from '../lib/location/geocoding-service';
import * as FileSystem from 'expo-file-system/legacy';
import { formatPrice } from '../lib/shared/utils';
import { logError } from '../lib/shared/error-logger';
import { ImageCarousel } from '../components/ImageCarousel';
import { useCategories } from '../hooks/categories/use-categories';
import { api } from '../lib/network/api';
import { CreateHeader, PublishStrip, Section } from '@/components/create/CreateKit';

const STEPS = ['Basics', 'When', 'Where', 'Tickets', 'Media', 'Review'];

export default function CreateEventScreen() {
  const { theme } = useUnistyles();
  const stylesheet = _stylesheet;

  const router = useRouter();
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();
  const { user, profile } = useAuth();

  const { categories, loading: categoriesLoading } = useCategories('event');
  const [step, setStep] = useState(0);
  const formScroll = React.useRef<ScrollView>(null);
  React.useEffect(() => {
    formScroll.current?.scrollTo({ y: 0, animated: false });
  }, [step]);

  // Form State
  const [eventName, setEventName] = useState('');
  const [eventCategory, setEventCategory] = useState('');
  const [desc, setDesc] = useState('');

  const [eventDate, setEventDate] = useState<Date>(new Date());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [startTime, setStartTime] = useState<Date>(new Date());
  const [showStartTimePicker, setShowStartTimePicker] = useState(false);
  const [endTime, setEndTime] = useState<Date>(new Date());
  const [showEndTimePicker, setShowEndTimePicker] = useState(false);

  const [venue, setVenue] = useState('');
  const [isOnline, setIsOnline] = useState(false);
  const [onlineLink, setOnlineLink] = useState('');

  const [postState, setPostState] = useState('');
  const [postLga, setPostLga] = useState('');
  const [postWard, setPostWard] = useState('');
  const [postLat, setPostLat] = useState<number | null>(null);
  const [postLng, setPostLng] = useState<number | null>(null);

  const [attachedFiles, setAttachedFiles] = useState<MobileFile[]>([]);
  const { editVideo, videoEditor, isEditingVideo } = useVideoEditor();
  const pickingMedia = React.useRef(false);
  const [picking, setPicking] = useState(false);
  const [coverIndex, setCoverIndex] = useState(0);
  const [posting, setPosting] = useState(false);
  const [imageDimsMap, setImageDimsMap] = useState<{ [uri: string]: { w: number; h: number } }>({});

  const [tiers, setTiers] = useState<
    Array<{ id: string; name: string; price: string; isFree: boolean; capacity: string }>
  >([{ id: '1', name: 'Standard Ticket', price: '0', isFree: true, capacity: '100' }]);

  const [publishing, setPublishing] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [published, setPublished] = useState(false);
  const [moderationStatus, setModerationStatus] = useState<'approved' | 'pending'>('approved');
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');

  React.useEffect(() => {
    const state = profile?.home_state || profile?.location?.state;
    const lga = profile?.home_lga || profile?.location?.lga;
    const ward = profile?.home_ward || profile?.location?.ward;
    if (state && lga) {
      setPostState(state);
      setPostLga(lga);
    }
  }, [profile]);

  const pickMedia = async (type: 'photo' | 'video') => {
    if (pickingMedia.current || isEditingVideo || publishing) return;
    pickingMedia.current = true;
    setPicking(true);
    try {
      const isPhoto = type === 'photo';
      const options: any = { mediaType: type };

      if (isPhoto) {
        options.multiple = true;
        options.maxFiles = 10;
        options.compressImageQuality = 1;
        options.compressImageMaxWidth = 4096;
        options.compressImageMaxHeight = 4096;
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
          validFiles.push(file);

          if (type.startsWith('image/') && asset.width && asset.height) {
            setImageDimsMap((prev) => ({
              ...prev,
              [asset.path]: { w: asset.width, h: asset.height },
            }));
          }
        }
        setAttachedFiles((prev) => {
          const next = [...prev, ...validFiles];

          return next;
        });
      }
    } catch (e: any) {
      if (e.message !== 'User cancelled image selection' && e.message !== 'User cancelled') {
        Alert.alert('Error', e.message || 'Failed to pick media');
      }
    } finally {
      pickingMedia.current = false;
      setPicking(false);
    }
  };

  const editAttachedVideo = async (file: MobileFile) => {
    if (publishing || pickingMedia.current || isEditingVideo) return;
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

  const addTier = () => {
    if (tiers.length >= 30) return;
    setTiers((prev) => [
      ...prev,
      {
        id: Date.now().toString(),
        name: 'VIP Ticket',
        price: '1200',
        isFree: false,
        capacity: '50',
      },
    ]);
  };

  const removeTier = (id: string) => {
    if (tiers.length <= 1) return;
    setTiers((prev) => prev.filter((t) => t.id !== id));
  };

  const updateTier = (id: string, field: string, value: any) => {
    setTiers((prev) =>
      prev.map((t) => {
        if (t.id !== id) return t;
        if (field === 'isFree')
          return {
            ...t,
            isFree: value,
            price: value ? '0' : Number(t.price) >= 1200 ? t.price : '1200',
          };
        return { ...t, [field]: value };
      })
    );
  };

  const schedule = getEventSchedule(eventDate, startTime, endTime);
  const stepErrors = [
    !eventName.trim() || !eventCategory
      ? 'Enter an event title and choose a category.'
      : eventName.trim().length > 200
        ? 'Keep the event title to 200 characters or fewer.'
        : null,
    schedule.error,
    !isOnline && !venue.trim() ? 'Enter an event venue.' : null,
    getTicketValidationError(tiers),
    attachedFiles.some((f) => f.type?.startsWith('image/'))
      ? null
      : 'Add at least one event photo.',
  ];
  const currentError = stepErrors[step] ?? null;
  const canNext = !currentError;

  const [hasPayoutAccount, setHasPayoutAccount] = useState<boolean | null>(null);

  React.useEffect(() => {
    if (!user) return;
    api
      .get('/api/seller/setup-account')
      .then((res: any) => {
        setHasPayoutAccount(!!res?.account);
      })
      .catch(() => {
        setHasPayoutAccount(false);
      });
  }, [user]);

  const handleNext = async () => {
    if (pickingMedia.current || isEditingVideo) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    const invalidStep =
      step === STEPS.length - 1 ? stepErrors.findIndex(Boolean) : currentError ? step : -1;
    if (invalidStep !== -1) {
      setStep(invalidStep);
      Alert.alert('Check event details', stepErrors[invalidStep]!);
      return;
    }
    // Enforce payout account check at step 3 (Tickets step) before moving forward
    if (step === 3) {
      const hasPaidTicket = tiers.some((t) => !t.isFree && (parseFloat(t.price) || 0) > 0);
      if (hasPaidTicket && hasPayoutAccount === false) {
        Alert.alert(
          'Payout Account Required',
          'To sell paid tickets, please link your bank account in Settings → Payout Settings.',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Go to Settings',
              onPress: () => router.push('/settings/payout-settings' as any),
            },
          ]
        );
        return;
      }
    }

    if (step < STEPS.length - 1) {
      setStep((s) => s + 1);
    } else {
      if (!user || !profile) {
        Alert.alert('Authentication required', 'Please sign in to create an event.');
        return;
      }

      setPublishing(true);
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
            // Upload sequentially to avoid rate-limit issues with multiple images
            for (let index = 0; index < filesToUpload.length; index++) {
              const file = filesToUpload[index];
              const res = await StorageService.uploadEventImage(user.id, file, (p) => {
                const perFile = 1 / filesToUpload.length;
                imageProgress = index * perFile + p * perFile;
                updateOverallProgress();
              });
              if (res.error) throw new Error('Failed to upload one or more images.');
              if (res.url) imageUrls.push(res.url);
            }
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

        const coverUrl = imageUrls.length > 0 ? imageUrls[0] : '';

        // Call backend API to create event, validate payout account for paid tiers, and cross-post to community feed
        const formattedTicketTiers = tiers.map((t) => ({
          name: t.name.trim(),
          description: null,
          price: t.isFree ? 0 : Number(t.price),
          capacity: Number(t.capacity),
        }));

        const res = await api.post<any>('/api/events/create', {
          title: eventName.trim(),
          description: desc.trim(),
          category: eventCategory,
          coverImageUrl: coverUrl,
          imageUrls,
          videoUrls,
          locationAddress: venue.trim() || (isOnline ? 'Online Event' : 'TBA'),
          locationOnline: isOnline,
          onlineLink: isOnline ? onlineLink.trim() : null,
          lat: isOnline ? null : postLat,
          lng: isOnline ? null : postLng,
          ward: isOnline ? null : postWard || null,
          lga: isOnline ? null : postLga || null,
          state: isOnline ? null : postState || null,
          startTime: schedule.startTime,
          endTime: schedule.endTime,
          visibility: visibility || 'PUBLIC',
          publish: true,
          ticketTiers: formattedTicketTiers,
        });

        if (!res?.success) {
          throw new Error(res?.error || res?.message || 'Failed to create event.');
        }

        setPublishing(false);
        setUploadProgress(0);
        setModerationStatus(res.moderationStatus === 'approved' ? 'approved' : 'pending');
        setPublished(true);
        for (const file of attachedFiles) void discardEditedVideo(file);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        // Open the new event so the host can check it and share the link.
        if (res.moderationStatus !== 'approved') {
          showToast({ message: 'Sent for review. It is published once approved.' });
          router.replace('/my-events' as any);
        } else {
          showToast({ message: 'Event published' });
          router.replace((res.eventId ? `/events/${res.eventId}` : '/my-events') as any);
        }
      } catch (err: any) {
        setPublishing(false);
        setUploadProgress(0);
        const errMsg = err?.response?.data?.error || err?.response?.data?.message || err?.message;
        if (err?.code === 'PAYOUT_ACCOUNT_REQUIRED' || errMsg === 'PAYOUT_ACCOUNT_REQUIRED') {
          Alert.alert(
            'Payout Account Required',
            'To sell paid tickets, please link your bank account in Settings → Payout Settings.',
            [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Go to Settings',
                onPress: () => router.push('/settings/payout-settings' as any),
              },
            ]
          );
        } else {
          const userMsg = logError(err, { context: 'create_event_db_insert' });
          Alert.alert('Event Creation Failed', userMsg);
        }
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

  if (published) {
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
      <CreateHeader
        title="Host an event"
        subtitle={`Step ${step + 1} of ${STEPS.length} · ${STEPS[step]}`}
        onClose={handleBack}
        closeIcon={step > 0 ? 'chevron-left' : 'x'}
      />
      <View style={stylesheet.stepTrack}>
        {STEPS.map((label, index) => (
          <TouchableOpacity
            key={label}
            accessibilityRole="button"
            accessibilityLabel={`Go to ${label}`}
            accessibilityState={{ selected: index === step, disabled: index > step || publishing }}
            disabled={index > step || publishing}
            onPress={() => setStep(index)}
            hitSlop={{ top: 10, bottom: 6 }}
            style={stylesheet.stepSeg}
          >
            <View
              style={[stylesheet.stepBar, index <= step && { backgroundColor: theme.colors.G }]}
            />
            <Text
              numberOfLines={1}
              style={[
                stylesheet.stepPillText,
                index === step && {
                  color: theme.colors.TEXT_PRIMARY,
                  fontFamily: 'Inter-SemiBold',
                },
                index < step && { color: theme.colors.ACTION },
              ]}
            >
              {label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      {publishing && (
        <PublishStrip
          text={
            uploadProgress > 0 && uploadProgress < 1
              ? `Uploading media · ${Math.round(uploadProgress * 100)}%`
              : 'Publishing your event…'
          }
          percent={uploadProgress > 0 ? uploadProgress * 100 : 8}
        />
      )}

      <ScrollView
        ref={formScroll}
        contentContainerStyle={stylesheet.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {step === 0 && (
          <View style={stylesheet.formGroup}>
            <Text style={stylesheet.stepTitle}>What are you hosting?</Text>
            <Text style={stylesheet.stepDesc}>
              A clear name and category help neighbours find it.
            </Text>

            <Section title="Event name">
              <TextInput
                style={stylesheet.input}
                placeholder="e.g. Block Party & BBQ"
                placeholderTextColor={theme.colors.MUTED}
                maxLength={200}
                value={eventName}
                onChangeText={setEventName}
              />
            </Section>

            <Section title="Category">
              {categoriesLoading ? (
                <ActivityIndicator
                  color={theme.colors.GOLD}
                  style={{ marginTop: 10, alignSelf: 'flex-start' }}
                />
              ) : (
                <View style={stylesheet.chipRow}>
                  {categories.map((cat) => (
                    <TouchableOpacity
                      key={cat.id}
                      style={[stylesheet.chip, eventCategory === cat.name && stylesheet.chipActive]}
                      onPress={() => setEventCategory(cat.name)}
                    >
                      <Text
                        style={[
                          stylesheet.chipText,
                          eventCategory === cat.name && stylesheet.chipTextActive,
                        ]}
                      >
                        {cat.name}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </Section>

            <Section title="Description" hint="What to expect, who it's for, anything to bring.">
              <TextInput
                style={[stylesheet.input, stylesheet.textArea]}
                placeholder="Tell guests what to expect..."
                placeholderTextColor={theme.colors.MUTED}
                multiline
                numberOfLines={4}
                value={desc}
                onChangeText={setDesc}
              />
            </Section>
          </View>
        )}

        {step === 1 && (
          <View style={stylesheet.formGroup}>
            <Text style={stylesheet.stepTitle}>When is it?</Text>
            <Text style={stylesheet.stepDesc}>Pick the day, then when it starts and ends.</Text>

            <Section title="Day">
              <TouchableOpacity
                style={stylesheet.pickField}
                onPress={() => setShowDatePicker(true)}
              >
                <View style={stylesheet.pickIcon}>
                  <Feather name="calendar" size={18} color={theme.colors.BLUE} />
                </View>
                <Text style={stylesheet.pickValue}>
                  {eventDate.toLocaleDateString(undefined, {
                    weekday: 'long',
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                  })}
                </Text>
              </TouchableOpacity>
              <DateTimePickerModal
                visible={showDatePicker}
                mode="date"
                value={eventDate}
                onConfirm={(d) => {
                  setEventDate(d);
                  setShowDatePicker(false);
                }}
                onCancel={() => setShowDatePicker(false)}
              />
            </Section>

            <Section title="Time">
              <View style={stylesheet.timeRow}>
                <TouchableOpacity
                  style={stylesheet.timeField}
                  onPress={() => setShowStartTimePicker(true)}
                >
                  <Text style={stylesheet.timeLabel}>Starts</Text>
                  <Text style={stylesheet.timeValue}>
                    {startTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </Text>
                </TouchableOpacity>
                <Feather name="arrow-right" size={16} color={theme.colors.LABEL} />
                <TouchableOpacity
                  style={stylesheet.timeField}
                  onPress={() => setShowEndTimePicker(true)}
                >
                  <Text style={stylesheet.timeLabel}>Ends</Text>
                  <Text style={stylesheet.timeValue}>
                    {endTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </Text>
                </TouchableOpacity>
              </View>
              <DateTimePickerModal
                visible={showStartTimePicker}
                mode="time"
                value={startTime}
                onConfirm={(d) => {
                  setStartTime(d);
                  setShowStartTimePicker(false);
                }}
                onCancel={() => setShowStartTimePicker(false)}
              />

              <DateTimePickerModal
                visible={showEndTimePicker}
                mode="time"
                value={endTime}
                onConfirm={(d) => {
                  setEndTime(d);
                  setShowEndTimePicker(false);
                }}
                onCancel={() => setShowEndTimePicker(false)}
              />
            </Section>
          </View>
        )}

        {step === 2 && (
          <View style={stylesheet.formGroup}>
            <Text style={stylesheet.stepTitle}>Where is it?</Text>
            <Text style={stylesheet.stepDesc}>Search for the venue, or host it online.</Text>

            <Section>
              <View style={stylesheet.switchRow}>
                <View style={stylesheet.pickIcon}>
                  <Feather name="video" size={18} color={theme.colors.BLUE} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={stylesheet.pickValue}>Online event</Text>
                  <Text style={stylesheet.timeLabel}>Guests join with a link</Text>
                </View>
                <Switch
                  value={isOnline}
                  onValueChange={setIsOnline}
                  trackColor={{ false: theme.colors.SURFACE_ALT, true: theme.colors.G }}
                />
              </View>
            </Section>

            {isOnline ? (
              <Section title="Meeting link">
                <TextInput
                  style={stylesheet.input}
                  placeholder="https://zoom.us/j/..."
                  placeholderTextColor={theme.colors.MUTED}
                  value={onlineLink}
                  onChangeText={setOnlineLink}
                />
              </Section>
            ) : (
              <Section title="Venue" hint="Search for a place, or pick the state and area.">
                <View style={{ zIndex: 10 }}>
                  <GooglePlacesAutocomplete
                    placeholder="Search for a venue or location"
                    fetchDetails={true}
                    onPress={(data, details = null) => {
                      setVenue(data.description);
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
                      components: 'country:ng', // Limit to Nigeria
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
                      onChangeText: (text) => setVenue(text),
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
                    }}
                  />
                </View>
              </Section>
            )}
          </View>
        )}

        {step === 3 && (
          <View style={stylesheet.formGroup}>
            <Text style={stylesheet.stepTitle}>Tickets</Text>
            <Text style={stylesheet.stepDesc}>Free or paid. Add tiers like Early Bird or VIP.</Text>

            {tiers.map((t, idx) => (
              <View key={t.id} style={stylesheet.tierCard}>
                <View
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <Text
                    style={{
                      fontFamily: 'Outfit-Bold',
                      color: theme.colors.TEXT_PRIMARY,
                      fontSize: 16,
                    }}
                  >
                    Ticket {idx + 1}
                  </Text>
                  {tiers.length > 1 && (
                    <TouchableOpacity onPress={() => removeTier(t.id)} style={{ padding: 4 }}>
                      <Feather name="trash-2" size={18} color="#ef4444" />
                    </TouchableOpacity>
                  )}
                </View>

                <Text style={stylesheet.tierLabel}>Ticket Name (e.g. Early Bird, VIP)</Text>
                <TextInput
                  style={stylesheet.input}
                  placeholder="e.g. VIP Access"
                  placeholderTextColor={theme.colors.LABEL}
                  value={t.name}
                  onChangeText={(val) => updateTier(t.id, 'name', val)}
                />

                <View style={stylesheet.switchRow}>
                  <Text
                    style={{ fontFamily: 'Inter-Medium', color: theme.colors.LABEL, fontSize: 14 }}
                  >
                    Is this a Free Ticket?
                  </Text>
                  <Switch
                    value={t.isFree}
                    onValueChange={(val) => updateTier(t.id, 'isFree', val)}
                    trackColor={{ false: theme.colors.SURFACE, true: theme.colors.G }}
                  />
                </View>

                {!t.isFree && (
                  <>
                    <Text style={stylesheet.tierLabel}>Ticket Price (₦)</Text>
                    <TextInput
                      style={stylesheet.input}
                      placeholder="e.g. 5000"
                      placeholderTextColor={theme.colors.LABEL}
                      keyboardType="numeric"
                      value={t.price ? Number(t.price).toLocaleString('en-US') : ''}
                      onChangeText={(val) => updateTier(t.id, 'price', val.replace(/[^0-9]/g, ''))}
                    />
                  </>
                )}

                <Text style={stylesheet.tierLabel}>Total Number of Tickets Available</Text>
                <TextInput
                  style={stylesheet.input}
                  placeholder="e.g. 100"
                  placeholderTextColor={theme.colors.LABEL}
                  keyboardType="numeric"
                  value={t.capacity}
                  onChangeText={(val) => updateTier(t.id, 'capacity', val)}
                />
              </View>
            ))}

            <TouchableOpacity
              style={stylesheet.addTierBtn}
              onPress={addTier}
              disabled={tiers.length >= 30}
            >
              <Ionicons name="add" size={20} color={theme.colors.ACTION} />
              <Text style={{ fontFamily: 'Outfit-Bold', color: theme.colors.ACTION, fontSize: 14 }}>
                Add another ticket type
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {step === 4 && (
          <View style={stylesheet.formGroup}>
            <Text style={stylesheet.stepTitle}>Set the scene</Text>
            <Text style={stylesheet.stepDesc}>
              Add at least one photo. Tap a photo to make it the cover.
            </Text>

            {attachedFiles.length === 0 ? (
              <View style={stylesheet.hero}>
                <View style={stylesheet.heroIcon}>
                  <Feather name="image" size={26} color={theme.colors.BLUE} />
                </View>
                <Text style={stylesheet.heroTitle}>Add a cover photo</Text>
                <Text style={stylesheet.heroDesc}>
                  Events with a good photo get more people saying they'll come.
                </Text>
                <View style={stylesheet.heroRow}>
                  <TouchableOpacity
                    accessibilityRole="button"
                    disabled={picking || isEditingVideo || publishing}
                    style={stylesheet.heroPrimary}
                    onPress={() => pickMedia('photo')}
                  >
                    <Feather name="image" size={16} color="#fff" />
                    <Text style={stylesheet.heroPrimaryText}>Add photos</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    accessibilityRole="button"
                    disabled={picking || isEditingVideo || publishing}
                    style={stylesheet.heroSecondary}
                    onPress={() => pickMedia('video')}
                  >
                    <Feather name="video" size={16} color={theme.colors.TEXT_PRIMARY} />
                    <Text style={stylesheet.heroSecondaryText}>Video</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <View style={stylesheet.photosGrid}>
                {attachedFiles.map((f, i) => (
                  <TouchableOpacity
                    key={i}
                    onPress={() => setCoverIndex(i)}
                    style={[
                      stylesheet.photoBox,
                      i === coverIndex && { borderWidth: 2, borderColor: theme.colors.G },
                    ]}
                  >
                    <Image source={{ uri: f.uri }} style={stylesheet.photoImg} />
                    {f.type?.startsWith('video/') && !posting && (
                      <TouchableOpacity
                        accessibilityRole="button"
                        accessibilityLabel="Edit video"
                        onPress={() => void editAttachedVideo(f)}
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
                    {!posting && (
                      <TouchableOpacity
                        style={stylesheet.removePhoto}
                        onPress={() => {
                          setAttachedFiles((f) => f.filter((_, idx) => idx !== i));
                          void discardEditedVideo(f);
                          if (coverIndex === i) setCoverIndex(0);
                          else if (coverIndex > i) setCoverIndex((c) => c - 1);
                        }}
                      >
                        <View
                          style={{
                            backgroundColor: 'rgba(0,0,0,0.6)',
                            borderRadius: 12,
                            padding: 4,
                          }}
                        >
                          <Feather name="x" size={14} color={theme.colors.TEXT_PRIMARY} />
                        </View>
                      </TouchableOpacity>
                    )}
                  </TouchableOpacity>
                ))}
                {attachedFiles.length < 5 && (
                  <TouchableOpacity
                    disabled={picking || isEditingVideo || publishing}
                    style={stylesheet.addPhotoBox}
                    onPress={pickImages}
                  >
                    <Feather name="plus" size={24} color={theme.colors.LABEL} />
                    <Text
                      style={{
                        color: theme.colors.LABEL,
                        fontSize: 12,
                        marginTop: 4,
                        fontFamily: 'Inter-Medium',
                      }}
                    >
                      Add
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
          </View>
        )}

        {step === 5 && (
          <View style={stylesheet.formGroup}>
            <Text style={stylesheet.stepTitle}>Looks good?</Text>
            <Text style={stylesheet.stepDesc}>This is how neighbours will see your event.</Text>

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
                  height={250}
                  autoPlay={false}
                />
              ) : (
                <View
                  style={{
                    backgroundColor: 'rgba(0,0,0,0.2)',
                    height: 250,
                    justifyContent: 'center',
                    alignItems: 'center',
                  }}
                >
                  <Ionicons name="calendar-outline" size={64} color={theme.colors.LABEL} />
                </View>
              )}

              <View style={{ padding: 16 }}>
                <View
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 12,
                  }}
                >
                  <Text
                    style={{
                      fontFamily: 'Outfit-Bold',
                      fontSize: 22,
                      color: theme.colors.TEXT_PRIMARY,
                      flex: 1,
                    }}
                  >
                    {eventName.trim() || 'Untitled Event'}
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

                <View style={{ gap: 12 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <View
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 12,
                        backgroundColor: 'rgba(130,219,126,0.15)',
                        justifyContent: 'center',
                        alignItems: 'center',
                      }}
                    >
                      <Feather name="calendar" size={18} color={theme.colors.ACTION} />
                    </View>
                    <View>
                      <Text
                        style={{
                          fontFamily: 'Inter-Medium',
                          color: theme.colors.LABEL,
                          fontSize: 12,
                        }}
                      >
                        Date
                      </Text>
                      <Text
                        style={{
                          fontFamily: 'Inter-Medium',
                          color: theme.colors.TEXT_PRIMARY,
                          fontSize: 14,
                        }}
                      >
                        {eventDate.toLocaleDateString('en-US', {
                          weekday: 'long',
                          year: 'numeric',
                          month: 'long',
                          day: 'numeric',
                        })}
                      </Text>
                    </View>
                  </View>

                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <View
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 12,
                        backgroundColor: 'rgba(130,219,126,0.15)',
                        justifyContent: 'center',
                        alignItems: 'center',
                      }}
                    >
                      <Feather name="clock" size={18} color={theme.colors.ACTION} />
                    </View>
                    <View>
                      <Text
                        style={{
                          fontFamily: 'Inter-Medium',
                          color: theme.colors.LABEL,
                          fontSize: 12,
                        }}
                      >
                        Time
                      </Text>
                      <Text
                        style={{
                          fontFamily: 'Inter-Medium',
                          color: theme.colors.TEXT_PRIMARY,
                          fontSize: 14,
                        }}
                      >
                        {startTime.toLocaleTimeString('en-US', {
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </Text>
                    </View>
                  </View>

                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <View
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 12,
                        backgroundColor: 'rgba(130,219,126,0.15)',
                        justifyContent: 'center',
                        alignItems: 'center',
                      }}
                    >
                      <Feather
                        name={isOnline ? 'video' : 'map-pin'}
                        size={18}
                        color={theme.colors.ACTION}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text
                        style={{
                          fontFamily: 'Inter-Medium',
                          color: theme.colors.LABEL,
                          fontSize: 12,
                        }}
                      >
                        {isOnline ? 'Platform' : 'Location'}
                      </Text>
                      <Text
                        style={{
                          fontFamily: 'Inter-Medium',
                          color: theme.colors.TEXT_PRIMARY,
                          fontSize: 14,
                        }}
                        numberOfLines={2}
                      >
                        {isOnline
                          ? 'Online Event'
                          : venue.trim()
                            ? `${venue.trim()}\n${postLga || 'TBA'}, ${postState || 'TBA'}`
                            : 'Location TBA'}
                      </Text>
                    </View>
                  </View>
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
                      About this event
                    </Text>
                    <Text
                      style={{
                        fontFamily: 'Inter-Regular',
                        fontSize: 14,
                        color: theme.colors.LABEL,
                        lineHeight: 22,
                      }}
                    >
                      {desc.trim()}
                    </Text>
                  </View>
                )}

                {tiers.length > 0 && (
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
                      Tickets
                    </Text>
                    {tiers.map((t, idx) => (
                      <View
                        key={idx}
                        style={{
                          flexDirection: 'row',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          backgroundColor: theme.colors.SURFACE,
                          padding: 12,
                          borderRadius: 12,
                          marginBottom: 8,
                          borderWidth: 1,
                          borderColor: t.isFree ? theme.colors.G : theme.colors.GLASS_BORDER,
                        }}
                      >
                        <View>
                          <Text
                            style={{
                              fontFamily: 'Inter-SemiBold',
                              color: theme.colors.TEXT_PRIMARY,
                              fontSize: 14,
                            }}
                          >
                            {t.name || `Tier ${idx + 1}`}
                          </Text>
                          <Text
                            style={{
                              fontFamily: 'Inter-Regular',
                              color: theme.colors.LABEL,
                              fontSize: 12,
                              marginTop: 2,
                            }}
                          >
                            {t.capacity || 0} Available
                          </Text>
                        </View>
                        <Text
                          style={{
                            fontFamily: 'Outfit-Bold',
                            color: t.isFree ? theme.colors.G : theme.colors.TEXT_PRIMARY,
                            fontSize: 16,
                          }}
                        >
                          {t.isFree ? 'FREE' : formatPrice(Number(t.price))}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            </View>
          </View>
        )}
      </ScrollView>

      <View style={[stylesheet.footer, { paddingBottom: Math.max(insets.bottom, 14) }]}>
        {currentError && (
          <Text accessibilityLiveRegion="polite" style={stylesheet.validationMessage}>
            {currentError}
          </Text>
        )}
        <View style={stylesheet.footerRow}>
          {step > 0 && (
            <TouchableOpacity
              accessibilityRole="button"
              style={stylesheet.btnSecondary}
              disabled={publishing}
              onPress={handleBack}
            >
              <Text style={stylesheet.btnSecondaryText}>Back</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            accessibilityRole="button"
            style={[stylesheet.btnPrimary, !canNext && stylesheet.btnDisabled]}
            disabled={!canNext || publishing || picking || isEditingVideo}
            onPress={handleNext}
          >
            {publishing ? (
              <ActivityIndicator size="small" color="#06210F" />
            ) : (
              <Text style={[stylesheet.btnPrimaryText, !canNext && { color: theme.colors.LABEL }]}>
                {step === STEPS.length - 1 ? 'Publish event' : 'Continue'}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const _stylesheet = StyleSheet.create((theme) => ({
  container: { flex: 1 },
  validationMessage: {
    color: theme.colors.TEXT_PRIMARY,
    fontFamily: 'Inter-Medium',
    fontSize: 13,
    marginBottom: 12,
  },
  stepTrack: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 20,
    paddingTop: 2,
    paddingBottom: 12,
  },
  stepSeg: { flex: 1, gap: 6 },
  stepBar: { height: 4, borderRadius: 2, backgroundColor: theme.colors.SURFACE_ALT },
  stepPillText: { fontFamily: 'Inter-Medium', fontSize: 11, color: theme.colors.LABEL },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 40,
  },
  stepTitle: {
    fontFamily: 'Outfit-Bold',
    fontSize: 24,
    lineHeight: 30,
    color: theme.colors.TEXT_PRIMARY,
    paddingHorizontal: 4,
  },
  stepDesc: {
    fontFamily: 'Inter-Regular',
    fontSize: 14,
    color: theme.colors.MUTED,
    marginTop: -8,
    marginBottom: 4,
    paddingHorizontal: 4,
  },
  formGroup: { gap: 14 },
  label: { fontFamily: 'Inter-Medium', fontSize: 13, color: theme.colors.LABEL, marginTop: 8 },
  input: {
    backgroundColor: theme.colors.DARK,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    borderRadius: 16,
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontFamily: 'Inter-Regular',
    fontSize: 15,
    color: theme.colors.TEXT_PRIMARY,
  },
  textArea: {
    height: 100,
    textAlignVertical: 'top',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 14,
    minHeight: 38,
    justifyContent: 'center',
    borderRadius: 19,
    backgroundColor: theme.colors.DARK,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
  },
  chipActive: {
    backgroundColor: theme.colors.G + '20',
    borderColor: theme.colors.G,
  },
  chipText: { fontFamily: 'Inter-Medium', fontSize: 13, color: theme.colors.MUTED },
  chipTextActive: { color: theme.colors.ACTION },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 4,
  },
  pickField: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: theme.colors.DARK,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    borderRadius: 16,
    minHeight: 56,
    paddingHorizontal: 12,
  },
  pickIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: theme.colors.BLUE + '1F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickValue: {
    flex: 1,
    fontFamily: 'Inter-SemiBold',
    fontSize: 15,
    color: theme.colors.TEXT_PRIMARY,
  },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  timeField: {
    flex: 1,
    backgroundColor: theme.colors.DARK,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  timeLabel: { fontFamily: 'Inter-Regular', fontSize: 12, color: theme.colors.MUTED },
  timeValue: {
    fontFamily: 'Outfit-Bold',
    fontSize: 20,
    color: theme.colors.TEXT_PRIMARY,
    marginTop: 2,
  },
  hero: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 32,
    paddingHorizontal: 20,
    borderRadius: 24,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: theme.colors.BLUE + '66',
    backgroundColor: theme.colors.BLUE + '0D',
  },
  heroIcon: {
    width: 60,
    height: 60,
    borderRadius: 20,
    backgroundColor: theme.colors.BLUE + '24',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  heroTitle: { fontFamily: 'Outfit-Bold', fontSize: 18, color: theme.colors.TEXT_PRIMARY },
  heroDesc: {
    fontFamily: 'Inter-Regular',
    fontSize: 13,
    color: theme.colors.MUTED,
    textAlign: 'center',
    lineHeight: 19,
  },
  heroRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
  heroPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 46,
    paddingHorizontal: 20,
    borderRadius: 23,
    backgroundColor: theme.colors.BLUE,
  },
  heroPrimaryText: { fontFamily: 'Outfit-Bold', fontSize: 15, color: '#fff' },
  heroSecondary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 46,
    paddingHorizontal: 18,
    borderRadius: 23,
    backgroundColor: theme.colors.SURFACE,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
  },
  heroSecondaryText: { fontFamily: 'Outfit-Bold', fontSize: 15, color: theme.colors.TEXT_PRIMARY },
  tierCard: {
    backgroundColor: theme.colors.SURFACE,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    borderRadius: 16,
    padding: 16,
    gap: 10,
    marginBottom: 8,
  },
  tierLabel: {
    fontFamily: 'Inter-Medium',
    fontSize: 13,
    color: theme.colors.LABEL,
    marginTop: 12,
    marginBottom: 8,
  },
  addTierBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: theme.colors.SURFACE,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    gap: 8,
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
  reviewCard: {
    backgroundColor: theme.colors.SURFACE,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    borderRadius: 20,
    overflow: 'hidden',
    marginBottom: 20,
  },
  reviewImageScroll: {
    width: '100%',
    height: 200,
  },
  reviewImage: {
    width: Dimensions.get('window').width - 40,
    height: 200,
  },
  reviewContent: {
    padding: 16,
    gap: 8,
  },
  reviewTitle: { fontFamily: 'Outfit-Bold', fontSize: 20, color: theme.colors.TEXT_PRIMARY },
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
    color: theme.colors.LABEL,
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
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: theme.colors.GLASS_BORDER,
    backgroundColor: theme.colors.DARK,
  },
  footerRow: { flexDirection: 'row', gap: 10 },
  btnPrimary: {
    flex: 1,
    backgroundColor: theme.colors.G,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnSecondary: {
    height: 52,
    paddingHorizontal: 22,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.SURFACE,
  },
  btnSecondaryText: { fontFamily: 'Outfit-Bold', fontSize: 15, color: theme.colors.TEXT_PRIMARY },
  btnDisabled: { backgroundColor: theme.colors.SURFACE },
  btnPrimaryText: { fontFamily: 'Outfit-Bold', fontSize: 16, color: '#06210F' },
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
