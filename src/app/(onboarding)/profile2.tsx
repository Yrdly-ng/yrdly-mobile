import { GoogleMeasurementPreference } from '@/components/telemetry/GoogleMeasurementPreference';
import { googleMeasurement } from '@/lib/telemetry/google-measurement';
import { StyleSheet as UnistylesStyleSheet } from 'react-native-unistyles';
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Platform,
  LogBox,
  useWindowDimensions,
  Modal,
  FlatList,
  TextInput,
  TouchableOpacity,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';

LogBox.ignoreLogs(['VirtualizedLists should never be nested inside plain ScrollViews']);
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SceneBg, GlassCard, StepBar, PrimaryBtn, BackBtn } from '@/components/onboarding/primitives';
import { ONBOARDING_THEME } from '@/constants/onboarding-theme';
import { AuthService } from '@/lib/auth/auth-service';
import { useAuth } from '@/hooks/use-supabase-auth';
import { GooglePlacesAutocomplete } from '@/components/location/PlacesAutocomplete';
import {
  getAllStates,
  getLgasForState,
  resolveCoords,
} from '@/lib/location/geocoding-service';
import { trackOnboardingEvent } from '@/lib/telemetry';

const { colors, radii } = ONBOARDING_THEME;

export default function Profile2Screen() {
  const styles = stylesheet;
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { user, profile, updateProfile } = useAuth();

  const [location, setLocation] = useState('');
  const [postState, setPostState] = useState('');
  const [postLga, setPostLga] = useState('');
  const [postWard, setPostWard] = useState('');
  const [postLat, setPostLat] = useState<number | null>(null);
  const [postLng, setPostLng] = useState<number | null>(null);

  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isResolving, setIsResolving] = useState(false);
  const [pickerLevel, setPickerLevel] = useState<'state' | 'lga' | null>(null);
  const [pickerSearch, setPickerSearch] = useState('');

  const pickerOptions = (
    pickerLevel === 'state'
      ? getAllStates()
      : pickerLevel === 'lga' && postState
        ? getLgasForState(postState)
        : []
  ).filter((item) => item.toLowerCase().includes(pickerSearch.trim().toLowerCase()));

  const selectManualLocation = (value: string) => {
    if (pickerLevel === 'state') {
      setPostState(value);
      setPostLga('');
      setPostWard('');
      setPostLat(null);
      setPostLng(null);
      setLocation('');
      setPickerSearch('');
      setPickerLevel('lga');
      setFormError('');
      return;
    }

    if (pickerLevel === 'lga') {
      setPostLga(value);
      setPostWard('');
      // Administrative-area selection is valid without pretending it is a
      // rooftop/address coordinate. Keep exact coordinates null.
      setPostLat(null);
      setPostLng(null);
      setLocation(`${value}, ${postState}`);
      setPickerSearch('');
      setPickerLevel(null);
      setFormError('');
    }
  };

  const handleCompleteSetup = async () => {
    setFormError('');
    if (!postState || !postLga) {
      setFormError('Please select your State and LGA using search or the manual selector.');
      return;
    }
    if (!user?.id) {
      setFormError('Your account session could not be verified. Please sign in again.');
      return;
    }

    setIsSaving(true);
    try {
      await updateProfile({
        location: { state: postState, lga: postLga, ward: postWard || undefined },
        home_state: postState,
        home_lga: postLga,
        home_ward: postWard || null,
        home_lat: postLat,
        home_lng: postLng,
        home_location_geom:
          postLat !== null && postLng !== null
            ? `POINT(${postLng} ${postLat})`
            : null,
        profile_completed: true,
      });
      trackOnboardingEvent('onboarding_profile_completed');
      if (profile?.id === user.id && profile.profile_completed !== true) {
        void googleMeasurement.conversion('sign_up', user.id);
      }
      router.replace('/(tabs)' as any);
    } catch (e) {
      console.error('Error saving profile step 2 location:', e);
      setFormError('We could not save your location. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <SceneBg photoId="1594538756542-8c88bda491c5" pos="center 50%" gradientStart="30%" />

      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={{ flex: 1 }}
        >
          <View style={styles.topBar}>
            <BackBtn onClick={() => router.back()} light />
            <StepBar step={2} total={2} label="Your Neighbourhood" />
          </View>

          <ScrollView
            removeClippedSubviews={false}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={{ flex: 1, minHeight: 40 }} />

            <GlassCard style={{ marginHorizontal: 0, paddingHorizontal: width < 360 ? 16 : 24 }}>
              <View style={styles.titleBox}>
                <Text style={styles.cardTitle}>Where do you live?</Text>
                <Text style={styles.cardSubtitle}>
                  Enter your address or estate to join your local neighbourhood group.
                </Text>
              </View>

              {formError ? <Text style={styles.errorText}>{formError}</Text> : null}

              <View style={{ position: 'relative', zIndex: 100, elevation: 100, marginBottom: 12 }}>
                <GooglePlacesAutocomplete
                  keyboardShouldPersistTaps="handled"
                  listViewDisplayed="auto"
                  minLength={2}
                  placeholder="Search your neighbourhood…"
                  fetchDetails={true}
                  onPress={async (data, details = null) => {
                    setFormError('');
                    setLocation(data.description);
                    if (details?.geometry?.location) {
                      const lat = details.geometry.location.lat;
                      const lng = details.geometry.location.lng;
                      setPostLat(lat);
                      setPostLng(lng);

                      let gState = '';
                      let gLga = '';

                      if (details.address_components) {
                        details.address_components.forEach((c) => {
                          if (c.types.includes('administrative_area_level_1')) {
                            gState = c.long_name.replace(' State', '').replace(' state', '').trim();
                          }
                          if (c.types.includes('administrative_area_level_2')) {
                            gLga = c.long_name.replace(' Local Government Area', '').trim();
                          }
                          if (c.types.includes('locality') && !gLga) {
                            gLga = c.long_name;
                          }
                        });
                      }

                      setIsResolving(true);
                      try {
                        const match = await resolveCoords(lat, lng);
                        if (gState && gLga) {
                          setPostState(gState);
                          setPostLga(gLga);
                          setPostWard(match?.ward || '');
                        } else if (match) {
                          setPostState(match.state);
                          setPostLga(match.lga);
                          setPostWard(match.ward);
                        } else {
                          setFormError(
                            'We could not match this address to a Nigerian neighbourhood. Choose your State and LGA manually below.'
                          );
                          setPostState('');
                          setPostLga('');
                          setPostWard('');
                          setPostLat(null);
                          setPostLng(null);
                        }
                      } catch (error) {
                        console.warn('Could not resolve selected place to a local area:', error);
                        setFormError(
                          'We could not verify this address automatically. Choose your State and LGA manually below.'
                        );
                        setPostState('');
                        setPostLga('');
                        setPostWard('');
                        setPostLat(null);
                        setPostLng(null);
                      } finally {
                        setIsResolving(false);
                      }
                    } else {
                      setPostState('');
                      setPostLga('');
                      setPostWard('');
                      setPostLat(null);
                      setPostLng(null);
                      setFormError(
                        'Place details are unavailable. Choose your State and LGA manually below.'
                      );
                    }
                  }}
                  onFail={(error) => {
                    console.error('[GooglePlaces] onFail:', error);
                    setFormError(
                      'Location search is temporarily unavailable. You can choose your State and LGA manually below.'
                    );
                  }}
                  onNotFound={() => console.warn('[GooglePlaces] onNotFound')}
                  debounce={400}
                  query={{
                    language: 'en',
                    components: 'country:ng',
                  }}
                  styles={{
                    container: { flex: 0, width: '100%' },
                    textInputContainer: { width: '100%' },
                    textInput: [styles.input, { fontSize: width < 360 ? 14 : 16 }],
                    listView: styles.listView,
                    row: styles.row,
                    description: styles.description,
                  }}
                  textInputProps={{
                    placeholderTextColor: colors.LABEL,
                  }}
                />
              </View>

              <View style={styles.manualLocationSection}>
                <Text style={styles.manualLocationLabel}>CAN'T USE LOCATION SEARCH?</Text>
                <Text style={styles.manualLocationHint}>
                  Choose your area directly. Google Maps is not required.
                </Text>
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={() => {
                    setPickerSearch('');
                    setPickerLevel('state');
                  }}
                  style={styles.manualLocationButton}
                >
                  <Text style={styles.manualLocationButtonText}>
                    {postState || 'Choose State'}
                  </Text>
                  <Text style={styles.manualLocationChevron}>›</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  disabled={!postState}
                  onPress={() => {
                    setPickerSearch('');
                    setPickerLevel('lga');
                  }}
                  style={[
                    styles.manualLocationButton,
                    !postState && styles.manualLocationButtonDisabled,
                  ]}
                >
                  <Text style={styles.manualLocationButtonText}>
                    {postLga || 'Choose Local Government Area'}
                  </Text>
                  <Text style={styles.manualLocationChevron}>›</Text>
                </TouchableOpacity>
                {postState && postLga ? (
                  <Text style={styles.manualLocationSelected}>
                    Selected area: {postLga}, {postState}
                    {postWard ? ` · ${postWard}` : ''}
                  </Text>
                ) : null}
                <Text style={styles.manualLocationFootnote}>
                  Manual selection saves your neighbourhood without inventing an exact street coordinate.
                </Text>
              </View>

              <GoogleMeasurementPreference owner={user?.id} color={colors.TEXT_PRIMARY} muted={colors.LABEL} accent="#82DB7E" />
              <View style={{ marginTop: 12, zIndex: 1 }}>
                <PrimaryBtn
                  label="Complete Setup & Join"
                  onClick={handleCompleteSetup}
                  loading={isSaving || isResolving}
                  disabled={isSaving || isResolving}
                />
              </View>
            </GlassCard>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>

      <Modal
        visible={pickerLevel !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setPickerLevel(null)}
      >
        <View style={styles.pickerBackdrop}>
          <View style={styles.pickerSheet}>
            <View style={styles.pickerHeader}>
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => {
                  if (pickerLevel === 'lga') {
                    setPickerLevel('state');
                    setPickerSearch('');
                  } else {
                    setPickerLevel(null);
                  }
                }}
                style={styles.pickerBackButton}
              >
                <Text style={styles.pickerBackText}>
                  {pickerLevel === 'lga' ? '‹ State' : 'Close'}
                </Text>
              </TouchableOpacity>
              <Text style={styles.pickerTitle}>
                {pickerLevel === 'state' ? 'Choose your State' : 'Choose your LGA'}
              </Text>
              <View style={{ width: 56 }} />
            </View>
            <TextInput
              accessibilityLabel={pickerLevel === 'state' ? 'Search states' : 'Search LGAs'}
              value={pickerSearch}
              onChangeText={setPickerSearch}
              placeholder={pickerLevel === 'state' ? 'Search states' : 'Search LGAs'}
              placeholderTextColor={colors.LABEL}
              style={styles.pickerSearch}
              autoCorrect={false}
            />
            <FlatList
              data={pickerOptions}
              keyExtractor={(item) => item}
              keyboardShouldPersistTaps="handled"
              renderItem={({ item }) => (
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={() => selectManualLocation(item)}
                  style={styles.pickerOption}
                >
                  <Text style={styles.pickerOptionText}>{item}</Text>
                </TouchableOpacity>
              )}
              ListEmptyComponent={
                <Text style={styles.pickerEmpty}>No matching locations found.</Text>
              }
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const stylesheet = UnistylesStyleSheet.create(() => ({
  container: {
    flex: 1,
    backgroundColor: '#0e0e0e',
  },
  safeArea: {
    flex: 1,
  },
  topBar: {
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 14,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 16,
    paddingBottom: 40,
  },
  titleBox: {
    marginBottom: 16,
  },
  cardTitle: {
    fontFamily: 'Outfit-ExtraBold',
    fontSize: 22,
    color: colors.TEXT_PRIMARY,
    marginBottom: 4,
  },
  cardSubtitle: {
    fontFamily: 'Inter-Regular',
    fontSize: 14,
    color: colors.LABEL,
    lineHeight: 22,
  },
  errorText: {
    color: '#FF4C4C',
    fontFamily: 'Inter-Medium',
    fontSize: 13,
    marginBottom: 12,
  },
  input: {
    backgroundColor: 'rgba(15,15,15,0.7)',
    color: colors.TEXT_PRIMARY,
    fontFamily: 'Inter-Regular',
    fontSize: 16,
    borderWidth: 1,
    borderColor: colors.GLASS_BORDER,
    borderRadius: radii.input,
    paddingHorizontal: 16,
    minHeight: 52,
    height: 52,
    paddingVertical: 12,
    marginBottom: 0,
    flex: 1,
    minWidth: 0,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  listView: {
    backgroundColor: 'rgba(15,15,15,0.96)',
    zIndex: 100,
    elevation: 100,
    borderRadius: radii.card,
    marginTop: 8,
    borderWidth: 1,
    borderColor: colors.GLASS_BORDER,
  },
  row: {
    backgroundColor: 'transparent',
    padding: 13,
    borderBottomWidth: 1,
    borderBottomColor: colors.GLASS_BORDER,
  },
  description: {
    color: colors.TEXT_PRIMARY,
    fontFamily: 'Inter-Regular',
    fontSize: 14,
  },
  manualLocationSection: {
    marginTop: 10,
    padding: 14,
    borderRadius: radii.card,
    backgroundColor: 'rgba(255,255,255,0.045)',
    borderWidth: 1,
    borderColor: colors.GLASS_BORDER,
    gap: 8,
  },
  manualLocationLabel: {
    color: colors.LABEL,
    fontFamily: 'Inter-SemiBold',
    fontSize: 10,
    letterSpacing: 0.8,
  },
  manualLocationHint: {
    color: colors.TEXT_PRIMARY,
    fontFamily: 'Inter-Regular',
    fontSize: 13,
    lineHeight: 19,
  },
  manualLocationButton: {
    minHeight: 48,
    borderRadius: radii.input,
    borderWidth: 1,
    borderColor: colors.GLASS_BORDER,
    backgroundColor: 'rgba(15,15,15,0.7)',
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  manualLocationButtonDisabled: {
    opacity: 0.45,
  },
  manualLocationButtonText: {
    color: colors.TEXT_PRIMARY,
    fontFamily: 'Inter-Medium',
    fontSize: 14,
  },
  manualLocationChevron: {
    color: colors.LABEL,
    fontSize: 24,
  },
  manualLocationSelected: {
    color: '#82DB7E',
    fontFamily: 'Inter-Medium',
    fontSize: 12,
  },
  manualLocationFootnote: {
    color: colors.LABEL,
    fontFamily: 'Inter-Regular',
    fontSize: 11,
    lineHeight: 16,
  },
  pickerBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.68)',
  },
  pickerSheet: {
    maxHeight: '82%',
    minHeight: '55%',
    backgroundColor: '#171A18',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 28,
    borderWidth: 1,
    borderColor: colors.GLASS_BORDER,
  },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  pickerBackButton: {
    minWidth: 56,
    minHeight: 40,
    justifyContent: 'center',
  },
  pickerBackText: {
    color: '#82DB7E',
    fontFamily: 'Inter-SemiBold',
    fontSize: 12,
  },
  pickerTitle: {
    flex: 1,
    textAlign: 'center',
    color: colors.TEXT_PRIMARY,
    fontFamily: 'Outfit-Bold',
    fontSize: 18,
  },
  pickerSearch: {
    minHeight: 48,
    borderRadius: radii.input,
    borderWidth: 1,
    borderColor: colors.GLASS_BORDER,
    backgroundColor: 'rgba(15,15,15,0.7)',
    paddingHorizontal: 14,
    color: colors.TEXT_PRIMARY,
    fontFamily: 'Inter-Regular',
    fontSize: 14,
    marginBottom: 10,
  },
  pickerOption: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  pickerOptionText: {
    color: colors.TEXT_PRIMARY,
    fontFamily: 'Inter-Regular',
    fontSize: 14,
  },
  pickerEmpty: {
    padding: 18,
    color: colors.LABEL,
    textAlign: 'center',
    fontFamily: 'Inter-Regular',
  },
}));
