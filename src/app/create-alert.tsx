import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  Alert,
  ActivityIndicator,
  TouchableOpacity,
} from 'react-native';
import { KeyboardAwareScrollView, KeyboardStickyView } from 'react-native-keyboard-controller';
import { useToast } from '@/components/toast';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Feather, Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { GooglePlacesAutocomplete } from '@/components/location/PlacesAutocomplete';
import { api } from '../lib/network/api';
import { useAuth } from '../hooks/use-supabase-auth';
import { ChoiceCard, CreateFooter, CreateHeader, Section } from '@/components/create/CreateKit';

const SEVERITY_COLORS = {
  information: {
    bg: 'rgba(59,130,246,0.08)',
    border: 'rgba(59,130,246,0.2)',
    text: '#3b82f6',
    icon: '#3b82f6',
  },
  caution: {
    bg: 'rgba(245,158,11,0.08)',
    border: 'rgba(245,158,11,0.2)',
    text: '#f59e0b',
    icon: '#f59e0b',
  },
  urgent: {
    bg: 'rgba(239,68,68,0.08)',
    border: 'rgba(239,68,68,0.2)',
    text: '#ef4444',
    icon: '#ef4444',
  },
};

const TYPE_LABELS = { safety: 'SAFETY ALERT', amber: 'AMBER ALERT', info: 'COMMUNITY INFO' };

export default function CreateAlertScreen() {
  const { theme } = useUnistyles();
  const stylesheet = _stylesheet;

  const router = useRouter();
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();
  const { user, profile } = useAuth();

  const [step, setStep] = useState<'form' | 'preview'>('form');
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [severity, setSeverity] = useState<'information' | 'caution' | 'urgent'>('caution');
  const [type, setType] = useState<'safety' | 'amber' | 'info'>('safety');
  const [area, setArea] = useState('');
  const [areaLookupFailed, setAreaLookupFailed] = useState(false);
  const [alertState, setAlertState] = useState('');
  const [alertLga, setAlertLga] = useState('');
  const [action, setAction] = useState('');
  const [showAction, setShowAction] = useState(false);

  // Start from the person's home area so most alerts need no typing at all.
  const home = {
    state: profile?.home_state || profile?.location?.state || '',
    lga: profile?.home_lga || profile?.location?.lga || '',
    ward: profile?.home_ward || profile?.location?.ward || '',
  };
  const hasHome = !!(home.state && home.lga);
  const homeLabel = [home.ward, home.lga, home.state].filter(Boolean).join(', ');
  const [useHome, setUseHome] = useState(hasHome);
  const atHome = useHome && hasHome;
  const areaName = atHome ? homeLabel : area.trim();

  const [published, setPublished] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const missing = [
    !title.trim() && 'a headline',
    !desc.trim() && 'what happened',
    !areaName && 'where',
  ].filter(Boolean) as string[];
  const canPreview = missing.length === 0;

  const handlePublish = async () => {
    if (submittingRef.current) return;
    if (!user) {
      Alert.alert('Sign in required', 'Please sign in again to submit your alert.');
      return;
    }
    if (!canPreview) return;
    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);

      await api.post('/api/safety-alerts', {
        title: title.trim(),
        description: desc.trim(),
        severity,
        type,
        area_name: areaName,
        ...(atHome
          ? { state: home.state, lga: home.lga, ...(home.ward ? { ward: home.ward } : {}) }
          : {
              ...(alertState ? { state: alertState } : {}),
              ...(alertLga ? { lga: alertLga } : {}),
            }),
        ...(action ? { action } : {}),
      });

      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => undefined
      );
      setPublished(true);
      showToast({ message: 'Alert sent for review. It goes live once approved.' });
      router.replace('/alerts' as any);
    } catch (err: any) {
      if (err?.status === 429) {
        Alert.alert('Already sent', err.message || 'You sent this alert a moment ago.');
        return;
      }
      Alert.alert(
        'Could not submit alert',
        err instanceof Error ? err.message : 'Please check your connection and try again.'
      );
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  if (published) {
    // Hand over to the alerts list straight away.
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

  const c = SEVERITY_COLORS[severity];
  const SEVERITIES = [
    {
      key: 'information',
      label: 'Info',
      desc: 'Good to know',
      icon: 'information-circle',
      tint: theme.colors.BLUE,
    },
    {
      key: 'caution',
      label: 'Caution',
      desc: 'Take care',
      icon: 'warning',
      tint: theme.colors.GOLD,
    },
    {
      key: 'urgent',
      label: 'Urgent',
      desc: 'Danger now',
      icon: 'alert-circle',
      tint: theme.colors.RED,
    },
  ] as const;
  const TYPES = [
    {
      key: 'safety',
      label: 'Safety',
      desc: 'Crime, fire, accidents and road hazards',
      icon: 'shield-checkmark',
    },
    { key: 'amber', label: 'Missing', desc: 'Missing people, pets and property', icon: 'search' },
    {
      key: 'info',
      label: 'Community',
      desc: 'Power, water and neighbourhood notices',
      icon: 'megaphone',
    },
  ] as const;

  const banner = (
    <View style={[stylesheet.bannerPreview, { backgroundColor: c.bg, borderColor: c.border }]}>
      <Feather name="alert-triangle" size={18} color={c.icon} style={{ marginTop: 2 }} />
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <Text style={[stylesheet.bannerType, { color: c.text }]}>{TYPE_LABELS[type]}</Text>
          <Text style={stylesheet.bannerMeta} numberOfLines={1}>
            · {areaName || 'Your area'} · Now
          </Text>
        </View>
        <Text style={stylesheet.bannerTitle} numberOfLines={1}>
          {title || 'Your alert title'}
        </Text>
        <Text style={stylesheet.bannerDesc} numberOfLines={2}>
          {desc || 'What happened, in a sentence or two.'}
        </Text>
      </View>
    </View>
  );

  if (step === 'preview') {
    return (
      <View
        style={[
          stylesheet.container,
          { backgroundColor: theme.colors.DARK, paddingTop: insets.top },
        ]}
      >
        <CreateHeader
          title="Check your alert"
          subtitle="This is how neighbours will see it"
          closeIcon="chevron-left"
          onClose={() => setStep('form')}
        />
        <ScrollView contentContainerStyle={stylesheet.scrollContent}>
          <Text style={stylesheet.sectionLabel}>In the home feed</Text>
          {banner}

          <Text style={[stylesheet.sectionLabel, { marginTop: 24 }]}>When opened</Text>
          <View style={[stylesheet.heroPreview, { backgroundColor: c.bg, borderColor: c.border }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}>
              <View style={[stylesheet.heroTypePill, { backgroundColor: `${c.icon}22` }]}>
                <Text style={[stylesheet.heroType, { color: c.text }]}>{TYPE_LABELS[type]}</Text>
              </View>
              <Text style={stylesheet.heroTime}>Now</Text>
            </View>
            <Text style={stylesheet.heroTitle}>{title}</Text>
            <Text style={stylesheet.heroArea}>📍 {areaName}</Text>
            <Text style={stylesheet.heroBody}>{desc}</Text>
            {!!action && (
              <View style={stylesheet.actionBox}>
                <Text style={stylesheet.actionLabel}>What to do</Text>
                <Text style={stylesheet.heroBody}>{action}</Text>
              </View>
            )}
          </View>
          {severity === 'urgent' ? (
            <View style={stylesheet.urgentBox}>
              <Ionicons name="alert-circle" size={20} color="#ef4444" />
              <Text style={stylesheet.urgentText}>
                Urgent alerts go to everyone nearby at once. Only use this for real danger happening
                now. False alerts can get an account restricted.
              </Text>
            </View>
          ) : null}
        </ScrollView>
        <CreateFooter
          primary={
            isSubmitting
              ? 'Sending…'
              : severity === 'urgent'
                ? 'Send urgent alert'
                : 'Publish alert'
          }
          onPrimary={handlePublish}
          loading={isSubmitting}
          tint={c.icon}
          secondary="Edit"
          onSecondary={() => setStep('form')}
          note="Alerts are checked by Yrdly before they go live."
          bottomInset={insets.bottom}
        />
      </View>
    );
  }

  return (
    <View
      style={[stylesheet.container, { backgroundColor: theme.colors.DARK, paddingTop: insets.top }]}
    >
      <CreateHeader
        title="Report something nearby"
        subtitle="Neighbours around you are alerted"
        onClose={() => router.back()}
      />

      <KeyboardAwareScrollView
        contentContainerStyle={stylesheet.scrollContent}
        keyboardShouldPersistTaps="handled"
        bottomOffset={110}
      >
        <View style={{ gap: 14 }}>
          <Section title="1 · How serious is it?">
            <View style={stylesheet.choiceRow}>
              {SEVERITIES.map((sv) => (
                <ChoiceCard
                  key={sv.key}
                  label={sv.label}
                  desc={sv.desc}
                  icon={sv.icon}
                  tint={sv.tint}
                  selected={severity === sv.key}
                  onPress={() => setSeverity(sv.key)}
                />
              ))}
            </View>
          </Section>

          <Section title="2 · What's happening?">
            <View style={{ gap: 8 }} accessibilityRole="radiogroup">
              {TYPES.map((t) => {
                const on = type === t.key;
                return (
                  <TouchableOpacity
                    key={t.key}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`${t.label}: ${t.desc}`}
                    onPress={() => setType(t.key)}
                    style={[
                      stylesheet.typeRow,
                      on && {
                        borderColor: theme.colors.G,
                        backgroundColor: theme.colors.LIME_TINT,
                      },
                    ]}
                  >
                    <View style={stylesheet.typeIcon}>
                      <Ionicons name={t.icon} size={18} color={theme.colors.ACTION} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={stylesheet.typeLabel}>{t.label}</Text>
                      <Text style={stylesheet.typeDesc}>{t.desc}</Text>
                    </View>
                    <View style={[stylesheet.radio, on && { borderColor: theme.colors.G }]}>
                      {on && <View style={stylesheet.radioDot} />}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
            <TextInput
              style={stylesheet.input}
              value={title}
              onChangeText={setTitle}
              maxLength={200}
              placeholder="Headline, e.g. Road closed on Admiralty Way"
              placeholderTextColor={theme.colors.LABEL}
              accessibilityLabel="Alert headline"
            />
            <TextInput
              style={[stylesheet.input, stylesheet.textArea]}
              value={desc}
              onChangeText={setDesc}
              maxLength={5000}
              placeholder="What happened, when, and exactly where."
              placeholderTextColor={theme.colors.LABEL}
              accessibilityLabel="What happened"
              multiline
              textAlignVertical="top"
            />
            {showAction ? (
              <TextInput
                style={stylesheet.input}
                value={action}
                onChangeText={setAction}
                placeholder="Advice, e.g. Avoid Admiralty Way, use Chevron Drive"
                placeholderTextColor={theme.colors.LABEL}
                accessibilityLabel="Advice for neighbours"
                autoFocus
              />
            ) : (
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => setShowAction(true)}
                style={stylesheet.addLink}
              >
                <Feather name="plus" size={16} color={theme.colors.ACTION} />
                <Text style={stylesheet.addLinkText}>Add advice for neighbours (optional)</Text>
              </TouchableOpacity>
            )}
          </Section>

          <Section title="3 · Where?" style={{ zIndex: 10 }}>
            {atHome ? (
              <View style={stylesheet.placeCard}>
                <View style={stylesheet.typeIcon}>
                  <Ionicons name="location" size={18} color={theme.colors.ACTION} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={stylesheet.typeDesc}>Your neighbourhood</Text>
                  <Text style={stylesheet.typeLabel} numberOfLines={2}>
                    {homeLabel}
                  </Text>
                </View>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Change alert location"
                  onPress={() => setUseHome(false)}
                  style={stylesheet.editBtn}
                  hitSlop={8}
                >
                  <Text style={stylesheet.addLinkText}>Change</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <>
                <GooglePlacesAutocomplete
                  placeholder="Street, estate or area, e.g. Lekki Phase 1"
                  onFail={() => setAreaLookupFailed(true)}
                  onTimeout={() => setAreaLookupFailed(true)}
                  onPress={(data) => {
                    setAreaLookupFailed(false);
                    setArea(data.description);
                    const d = data as any;
                    if (d.terms && d.terms.length > 0) {
                      const terms = d.terms;
                      const countryIdx = terms.findIndex((t: any) => t.value === 'Nigeria');
                      if (countryIdx > 0) {
                        const st = terms[countryIdx - 1]?.value || '';
                        setAlertState(st);
                        if (countryIdx > 1) {
                          const l = terms[countryIdx - 2]?.value || '';
                          setAlertLga(l);
                          setArea(`${l}, ${st}`);
                        }
                      } else {
                        const st = terms[terms.length - 1]?.value || '';
                        setAlertState(st);
                        if (terms.length > 1) {
                          const l = terms[terms.length - 2]?.value || '';
                          setAlertLga(l);
                          setArea(`${l}, ${st}`);
                        }
                      }
                    }
                  }}
                  query={{ language: 'en', components: 'country:ng' }}
                  styles={{
                    textInput: stylesheet.input,
                    listView: {
                      backgroundColor: theme.colors.SURFACE_ALT,
                      borderRadius: 14,
                      marginTop: 8,
                      borderWidth: 1,
                      borderColor: theme.colors.GLASS_BORDER,
                    },
                    row: {
                      backgroundColor: 'transparent',
                      padding: 13,
                      height: 44,
                      flexDirection: 'row',
                    },
                    separator: { height: 1, backgroundColor: theme.colors.GLASS_BORDER },
                    description: { color: theme.colors.TEXT_PRIMARY },
                  }}
                  fetchDetails={false}
                  enablePoweredByContainer={false}
                  textInputProps={{
                    placeholderTextColor: theme.colors.LABEL,
                    onChangeText: (text) => {
                      setArea(text);
                      setAlertState('');
                      setAlertLga('');
                    },
                  }}
                />
                {areaLookupFailed && (
                  <Text style={stylesheet.typeDesc}>
                    Suggestions are unavailable right now. Type the area and continue.
                  </Text>
                )}
                {hasHome && (
                  <TouchableOpacity
                    accessibilityRole="button"
                    onPress={() => setUseHome(true)}
                    style={stylesheet.addLink}
                  >
                    <Ionicons name="home-outline" size={15} color={theme.colors.ACTION} />
                    <Text style={stylesheet.addLinkText}>Use my neighbourhood ({home.lga})</Text>
                  </TouchableOpacity>
                )}
              </>
            )}
            <View style={stylesheet.reachRow}>
              <Ionicons name="radio-outline" size={15} color={theme.colors.MUTED} />
              <Text style={stylesheet.reachText}>
                {atHome
                  ? `Neighbours in ${home.lga} will see this alert.`
                  : alertLga
                    ? `Neighbours in ${alertLga} will see this alert.`
                    : 'Neighbours near this place will see this alert.'}
              </Text>
            </View>
          </Section>
        </View>
      </KeyboardAwareScrollView>

      <KeyboardStickyView offset={{ closed: 0, opened: insets.bottom }}>
        <CreateFooter
          primary="Preview alert"
          disabled={!canPreview}
          tint={c.icon}
          onPrimary={() => {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
            setStep('preview');
          }}
          note={canPreview ? undefined : `Still needed: ${missing.join(', ')}.`}
          bottomInset={insets.bottom}
        />
      </KeyboardStickyView>
    </View>
  );
}

const _stylesheet = StyleSheet.create((theme) => ({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.GLASS_BORDER,
  },
  previewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.GLASS_BORDER,
  },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: theme.colors.SURFACE,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: { fontFamily: 'Outfit-Bold', fontSize: 18, color: theme.colors.TEXT_PRIMARY },
  publishBtn: {
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: '#ef4444',
  },
  publishBtnText: { fontFamily: 'Outfit-Bold', fontSize: 13, color: theme.colors.TEXT_PRIMARY },

  scrollContent: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 32 },

  fieldLabel: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 12,
    color: theme.colors.LABEL,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  severityBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  severityBtnText: { fontFamily: 'Outfit-Bold', fontSize: 12 },

  typeBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeBtnText: { fontFamily: 'Inter-Regular', fontSize: 11 },

  input: {
    width: '100%',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 16,
    backgroundColor: theme.colors.DARK,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    color: theme.colors.TEXT_PRIMARY,
    fontFamily: 'Inter-Regular',
    fontSize: 15,
  },
  textArea: { minHeight: 110 },
  typeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 60,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: theme.colors.GLASS_BORDER,
    backgroundColor: theme.colors.DARK,
  },
  typeIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: theme.colors.LIME_TINT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeLabel: { fontFamily: 'Outfit-Bold', fontSize: 15, color: theme.colors.TEXT_PRIMARY },
  typeDesc: { fontFamily: 'Inter-Regular', fontSize: 12, color: theme.colors.MUTED, marginTop: 1 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: theme.colors.LABEL,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: theme.colors.G },
  addLink: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40 },
  addLinkText: { fontFamily: 'Inter-SemiBold', fontSize: 14, color: theme.colors.ACTION },
  placeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    backgroundColor: theme.colors.DARK,
  },
  editBtn: {
    paddingHorizontal: 14,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    backgroundColor: theme.colors.SURFACE_ALT,
  },
  reachRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  reachText: { flex: 1, fontFamily: 'Inter-Regular', fontSize: 12, color: theme.colors.MUTED },
  urgentBox: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 20,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.35)',
    backgroundColor: 'rgba(239,68,68,0.08)',
  },
  urgentText: {
    flex: 1,
    fontFamily: 'Inter-Medium',
    fontSize: 13,
    lineHeight: 19,
    color: theme.colors.TEXT_PRIMARY,
  },

  bottomBar: {
    paddingHorizontal: 20,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: theme.colors.GLASS_BORDER,
  },
  continueBtn: {
    width: '100%',
    paddingVertical: 16,
    borderRadius: 18,
    backgroundColor: theme.colors.G,
    justifyContent: 'center',
    alignItems: 'center',
  },
  continueBtnDisabled: { backgroundColor: 'rgba(130,219,126,0.2)' },
  continueBtnText: { fontFamily: 'Outfit-Bold', fontSize: 16, color: '#000' },
  continueBtnTextDisabled: { color: 'rgba(130,219,126,0.4)' },

  successContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
    gap: 14,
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
    fontSize: 22,
    color: theme.colors.TEXT_PRIMARY,
    textAlign: 'center',
  },
  successDesc: {
    fontFamily: 'Inter-Regular',
    fontSize: 14,
    color: theme.colors.MUTED,
    textAlign: 'center',
  },
  btnPrimary: {
    marginTop: 8,
    paddingHorizontal: 32,
    paddingVertical: 13,
    borderRadius: 14,
    backgroundColor: theme.colors.G,
  },
  btnPrimaryText: { fontFamily: 'Outfit-Bold', fontSize: 14, color: '#000' },
  btnText: { fontFamily: 'Inter-Regular', fontSize: 14, color: theme.colors.LABEL },

  sectionLabel: {
    fontFamily: 'Inter-Bold',
    fontSize: 12,
    color: theme.colors.LABEL,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 8,
  },
  bannerPreview: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: 1,
    borderRadius: 18,
  },
  bannerType: { fontFamily: 'Outfit-Bold', fontSize: 11 },
  bannerMeta: { fontFamily: 'Inter-Regular', fontSize: 10, color: theme.colors.LABEL },
  bannerTitle: {
    fontFamily: 'Outfit-Bold',
    fontSize: 14,
    color: theme.colors.TEXT_PRIMARY,
    marginBottom: 2,
  },
  choiceRow: { flexDirection: 'row', gap: 8 },
  heroBody: {
    fontFamily: 'Inter-Regular',
    fontSize: 14,
    lineHeight: 20,
    color: theme.colors.TEXT_PRIMARY,
    marginTop: 12,
  },
  actionBox: {
    marginTop: 16,
    padding: 12,
    borderRadius: 14,
    backgroundColor: theme.colors.SURFACE,
  },
  actionLabel: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 11,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: theme.colors.LABEL,
  },
  bannerDesc: {
    fontFamily: 'Inter-Regular',
    fontSize: 13,
    color: theme.colors.TEXT_PRIMARY,
    lineHeight: 18,
  },

  heroPreview: {
    paddingHorizontal: 16,
    paddingVertical: 20,
    borderWidth: 1,
    borderRadius: 24,
  },
  heroTypePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  heroType: { fontFamily: 'Outfit-Bold', fontSize: 11 },
  heroTime: { fontFamily: 'Inter-Regular', fontSize: 11, color: theme.colors.LABEL },
  heroTitle: {
    fontFamily: 'Outfit-Bold',
    fontSize: 20,
    color: theme.colors.TEXT_PRIMARY,
    marginBottom: 8,
  },
  heroArea: { fontFamily: 'Inter-Regular', fontSize: 12, color: theme.colors.LABEL },
}));
