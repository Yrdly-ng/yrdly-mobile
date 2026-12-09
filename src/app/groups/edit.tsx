import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useUnistyles } from 'react-native-unistyles';
import ImagePicker from 'react-native-image-crop-picker';
import { Image } from 'expo-image';
import { useAuth } from '@/hooks/use-supabase-auth';
import { GroupAvatar } from '@/components/groups/GroupAvatar';
import {
  GroupService,
  GROUP_DESCRIPTION_MAX,
  GROUP_NAME_MAX,
  validateGroupInput,
  type GroupPrivacy,
} from '@/lib/groups/group-service';
import type { MobileFile } from '@/lib/media/storage-service';

const PRIVACY_OPTIONS: { value: GroupPrivacy; label: string; hint: string; icon: 'globe-outline' | 'lock-closed-outline' }[] = [
  { value: 'public', label: 'Public', hint: 'Anyone can join and see posts.', icon: 'globe-outline' },
  { value: 'private', label: 'Private', hint: 'People ask to join. Only members see posts.', icon: 'lock-closed-outline' },
];

/** Start a group, or edit one you own (?id=). */
export default function GroupFormScreen() {
  const { theme } = useUnistyles();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { user } = useAuth();
  const [loading, setLoading] = useState(!!id);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [privacy, setPrivacy] = useState<GroupPrivacy>('public');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [photo, setPhoto] = useState<MobileFile | null>(null);

  useEffect(() => {
    if (!id) return;
    let active = true;
    GroupService.get(id)
      .then((group) => {
        if (!active || !group) return;
        setName(group.name);
        setDescription(group.description ?? '');
        setPrivacy(group.privacy);
        setAvatarUrl(group.avatar_url);
      })
      .catch(() => Alert.alert('Could not load the group', 'Please try again.'))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [id]);

  const pickPhoto = async () => {
    try {
      const image = await ImagePicker.openPicker({
        mediaType: 'photo',
        cropping: true,
        width: 800,
        height: 800,
        compressImageQuality: 0.85,
      });
      setPhoto({
        uri: image.path,
        name: image.filename || `group-${Date.now()}.jpg`,
        type: image.mime || 'image/jpeg',
        size: image.size,
        width: image.width,
        height: image.height,
      });
    } catch (e: any) {
      if (!String(e?.message ?? '').includes('cancel')) {
        Alert.alert('Could not open photos', 'Please try again.');
      }
    }
  };

  const save = async () => {
    if (!user?.id || saving) return;
    const input = { name: name.trim(), description: description.trim(), privacy };
    const problem = validateGroupInput(input);
    if (problem) {
      Alert.alert('Check the details', problem);
      return;
    }
    setSaving(true);
    try {
      const avatar_url = photo ? await GroupService.uploadPhoto(user.id, photo) : avatarUrl;
      if (id) {
        await GroupService.update(id, { ...input, avatar_url });
        router.back();
      } else {
        const group = await GroupService.create({ ...input, avatar_url });
        router.replace(`/groups/${group.id}` as any);
      }
    } catch (e: any) {
      Alert.alert(id ? 'Could not save' : 'Could not start the group', e?.message || 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const label = { color: theme.colors.TEXT_PRIMARY, fontFamily: 'Inter-SemiBold', fontSize: 14, marginBottom: 8 } as const;
  const input = {
    color: theme.colors.TEXT_PRIMARY,
    fontFamily: 'Inter',
    fontSize: 15,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    backgroundColor: theme.colors.SURFACE_ALT,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  } as const;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.DARK }}>
      <Stack.Screen options={{ headerShown: false }} />
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 16,
          paddingVertical: 10,
        }}
      >
        <TouchableOpacity onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10}>
          <Ionicons name="close" size={24} color={theme.colors.TEXT_PRIMARY} />
        </TouchableOpacity>
        <Text style={{ color: theme.colors.TEXT_PRIMARY, fontFamily: 'Outfit-Bold', fontSize: 18 }}>
          {id ? 'Edit group' : 'Start a group'}
        </Text>
        <TouchableOpacity
          onPress={() => void save()}
          disabled={saving || loading}
          accessibilityRole="button"
          style={{
            paddingHorizontal: 16,
            paddingVertical: 8,
            borderRadius: 999,
            backgroundColor: theme.colors.ACTION_FILL,
            opacity: saving || loading ? 0.6 : 1,
          }}
        >
          {saving ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={{ color: '#fff', fontFamily: 'Inter-SemiBold', fontSize: 14 }}>{id ? 'Save' : 'Start'}</Text>
          )}
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 60 }} color={theme.colors.ACTION} />
      ) : (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <ScrollView contentContainerStyle={{ padding: 20, gap: 22 }} keyboardShouldPersistTaps="handled">
            <TouchableOpacity
              onPress={() => void pickPhoto()}
              accessibilityRole="button"
              accessibilityLabel={photo || avatarUrl ? 'Change group photo' : 'Add group photo'}
              style={{ alignSelf: 'center', alignItems: 'center', gap: 8 }}
            >
              {photo ? (
                <Image source={{ uri: photo.uri }} style={{ width: 96, height: 96, borderRadius: 27 }} />
              ) : (
                <GroupAvatar name={name || 'G'} url={avatarUrl} size={96} />
              )}
              <Text style={{ color: theme.colors.ACTION, fontFamily: 'Inter-SemiBold', fontSize: 14 }}>
                {photo || avatarUrl ? 'Change photo' : 'Add a photo'}
              </Text>
            </TouchableOpacity>

            <View>
              <Text style={label}>Name</Text>
              <TextInput
                value={name}
                onChangeText={setName}
                maxLength={GROUP_NAME_MAX}
                placeholder="e.g. Ikota Estate Residents"
                placeholderTextColor={theme.colors.MUTED}
                style={input}
                accessibilityLabel="Group name"
              />
            </View>

            <View>
              <Text style={label}>
                What is it about? <Text style={{ fontFamily: 'Inter', color: theme.colors.LABEL }}>(optional)</Text>
              </Text>
              <TextInput
                value={description}
                onChangeText={setDescription}
                maxLength={GROUP_DESCRIPTION_MAX}
                placeholder="Who it's for and what you share"
                placeholderTextColor={theme.colors.MUTED}
                multiline
                style={[input, { minHeight: 96, textAlignVertical: 'top' }]}
                accessibilityLabel="Group description"
              />
            </View>

            <View style={{ gap: 10 }}>
              <Text style={[label, { marginBottom: 0 }]}>Who can join?</Text>
              {PRIVACY_OPTIONS.map((option) => {
                const selected = privacy === option.value;
                return (
                  <TouchableOpacity
                    key={option.value}
                    onPress={() => setPrivacy(option.value)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      padding: 14,
                      borderRadius: 14,
                      borderWidth: 1.5,
                      borderColor: selected ? theme.colors.ACTION : theme.colors.GLASS_BORDER,
                      backgroundColor: selected ? theme.colors.LIME_TINT : theme.colors.SURFACE_ALT,
                    }}
                  >
                    <Ionicons name={option.icon} size={20} color={selected ? theme.colors.ACTION : theme.colors.LABEL} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: theme.colors.TEXT_PRIMARY, fontFamily: 'Inter-SemiBold', fontSize: 14 }}>
                        {option.label}
                      </Text>
                      <Text style={{ color: theme.colors.LABEL, fontFamily: 'Inter', fontSize: 13, marginTop: 2 }}>
                        {option.hint}
                      </Text>
                    </View>
                    <Ionicons
                      name={selected ? 'radio-button-on' : 'radio-button-off'}
                      size={20}
                      color={selected ? theme.colors.ACTION : theme.colors.LABEL}
                    />
                  </TouchableOpacity>
                );
              })}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  );
}
