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
import { LocationPicker } from '@/components/location/LocationPicker';
import { resolveCoords } from '@/lib/location/geocoding-service';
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

  const handleCompleteSetup = async () => {
    setFormError('');
    if (!postState || !postLga) {
      setFormError('Please select your state and Local Government Area.');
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
          postLat !== null && postLng !== null ? `POINT(${postLng} ${postLat})` : null,
        profile_completed: true,
      });
      trackOnboardingEvent('onboarding_profile_completed');
      if (profile?.id === user.id && profile.profile_completed !== true) {
        void googleMeasurement.conversion('sign_up', user.id);
      }
    } catch (e) {
      console.error('Error saving profile step 2 location:', e);
      setFormError('We could not save your location. Please try again.');
      return;
    } finally {
      setIsSaving(false);
    }
    router.replace('/(tabs)' as any);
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

              {/* Location Input */}
              <View style={{ position: "relative", zIndex: 100, elevation: 100, marginBottom: 12 }}>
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
                            'Location is outside our supported neighbourhoods. Please try a different area.'
                          );
                          setPostState('');
                          setPostLga('');
                          setPostWard('');
                        }
                      } catch (error) {
                        setFormError('Failed to verify location. Please try again.');
                      } finally {
                        setIsResolving(false);
                      }
                    } else {
                      setFormError('Could not get location details. Please try another address.');
                    }
                  }}
                  onFail={(error) => {
                    console.error('[GooglePlaces] onFail:', error);
                    setFormError('Location search is temporarily unavailable. Please check your connection and try again.');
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

              <View style={{ marginTop: 20, marginBottom: 8 }}>
                <Text style={styles.cardSubtitle}>
                  Or choose your area manually if address search is unavailable.
                </Text>
                <LocationPicker
                  value={{
                    state: postState,
                    lga: postLga,
                    lat: postLat ?? undefined,
                    lng: postLng ?? undefined,
                  }}
                  onChange={(selected) => {
                    setFormError('');
                    setLocation(selected.displayAddress || '');
                    setPostState(selected.state);
                    setPostLga(selected.lga);
                    setPostWard('');
                    setPostLat(selected.lat ?? null);
                    setPostLng(selected.lng ?? null);
                  }}
                />
              </View>

              <GoogleMeasurementPreference owner={user?.id} color={colors.TEXT_PRIMARY} muted={colors.LABEL} accent="#82DB7E" />
              <View style={{ marginTop: 12, zIndex: 1 }}>
                <PrimaryBtn
                  label={`Complete Setup & Join`}
                  onClick={handleCompleteSetup}
                  loading={isSaving || isResolving}
                  disabled={isResolving}
                />
              </View>
            </GlassCard>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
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
}));
