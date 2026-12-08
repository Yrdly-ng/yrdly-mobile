import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { api } from '../../lib/network/api';
import { formatKobo } from '../../lib/marketplace/delivery-total';

export type BuyerDeliveryQuote = {
  feeKobo: number;
  courierName: string;
  eta: string | null;
  pickupEta: string | null;
  cheapest: boolean;
  fastest: boolean;
  token: string;
  expiresAt: number;
};
type QuoteResponse = { expiresAt: number; options: Omit<BuyerDeliveryQuote, 'expiresAt'>[] };
export type Fulfilment = { method: 'meetup' | 'delivery'; quote: BuyerDeliveryQuote | null };

const PHONE = /^(?:\+234|0)[789][01]\d{8}$/;

/**
 * Meet-up or YRDLY delivery. For delivery, collects a Lagos address and fetches a live quote,
 * for one catalog item (itemId) or a whole business cart sent as one parcel (cartId).
 */
export function DeliveryOptions({
  itemId,
  cartId,
  resetKey,
  area,
  disabled,
  onChange,
}: {
  itemId?: string;
  cartId?: string;
  /** Changes when the cart's contents change, so a quote for the old cart is dropped. */
  resetKey?: string;
  area?: string;
  disabled?: boolean;
  onChange: (value: Fulfilment) => void;
}) {
  const { theme } = useUnistyles();
  const [method, setMethod] = useState<Fulfilment['method']>('meetup');
  const [couriers, setCouriers] = useState<BuyerDeliveryQuote[]>([]);
  const [quote, setQuote] = useState<BuyerDeliveryQuote | null>(null);
  const [form, setForm] = useState({ name: '', phone: '', address: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    onChange({ method, quote });
  }, [method, quote, onChange]);

  // The cart changed: its old quote no longer matches what checkout will charge.
  const [quotedFor, setQuotedFor] = useState(resetKey);
  if (quotedFor !== resetKey) {
    setQuotedFor(resetKey);
    setQuote(null);
    setCouriers([]);
  }

  // A quote is only good for a few minutes, so never let an old one stay payable.
  useEffect(() => {
    if (!quote) return;
    const timer = setTimeout(
      () => {
        setQuote(null);
        setCouriers([]);
        setError('Your delivery quote expired. Get a new one.');
      },
      Math.max(0, quote.expiresAt - Date.now())
    );
    return () => clearTimeout(timer);
  }, [quote]);

  const edit = (key: keyof typeof form) => (text: string) => {
    setForm((current) => ({ ...current, [key]: text }));
    setQuote(null);
    setCouriers([]);
    setError('');
  };

  const complete =
    form.name.trim().length >= 3 &&
    form.address.trim().length >= 12 &&
    PHONE.test(form.phone.trim());

  const requestQuote = async () => {
    if (loading || disabled) return;
    if (!complete) {
      setError('Enter your name, a valid Nigerian mobile number and the full Lagos address.');
      return;
    }
    setQuote(null);
    setCouriers([]);
    setError('');
    setLoading(true);
    try {
      const recipient = { name: form.name.trim(), phone: form.phone.trim(), address: form.address.trim() };
      const result = cartId
        ? await api.post<QuoteResponse>('/api/business-cart/delivery-quote', { cartId, ...recipient })
        : await api.post<QuoteResponse>('/api/marketplace/delivery-quote', { itemId, ...recipient });
      const list = (Array.isArray(result?.options) ? result.options : []).map((option) => ({
        ...option,
        expiresAt: result.expiresAt,
      }));
      if (!list.length) throw new Error('No courier can collect from this seller to your address.');
      setCouriers(list);
      setQuote(list[0]); // cheapest first
    } catch (failure) {
      setError(
        failure instanceof Error && failure.message
          ? failure.message
          : 'Delivery quotes are temporarily unavailable.'
      );
    } finally {
      setLoading(false);
    }
  };

  const options = [
    {
      value: 'meetup' as const,
      title: `Meet-up · ${area ?? 'Local Area'}`,
      hint: 'Agree a safe public meeting point with the seller.',
    },
    {
      value: 'delivery' as const,
      title: 'YRDLY delivery (Lagos)',
      hint: 'A courier collects from the seller and brings it to you.',
    },
  ];

  return (
    <View style={styles.card}>
      <Text style={styles.sectionTitle}>HOW WILL YOU RECEIVE IT?</Text>
      {options.map((option) => (
        <TouchableOpacity
          key={option.value}
          activeOpacity={0.7}
          style={styles.optionRow}
          disabled={disabled}
          accessibilityRole="radio"
          accessibilityState={{ selected: method === option.value, disabled }}
          onPress={() => {
            setMethod(option.value);
            setError('');
          }}
        >
          <View
            style={[
              styles.radioOuter,
              { borderColor: method === option.value ? theme.colors.G : theme.colors.GLASS_BORDER },
            ]}
          >
            {method === option.value && <View style={styles.radioInner} />}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.optionTitle, { color: theme.colors.TEXT_PRIMARY }]}>
              {option.title}
            </Text>
            <Text style={styles.optionDesc}>{option.hint}</Text>
          </View>
        </TouchableOpacity>
      ))}

      {method === 'delivery' && (
        <View style={styles.form}>
          <Text style={styles.optionDesc}>
            We share these details with our delivery partner to get a quote and deliver your order.
          </Text>
          <TextInput
            style={styles.input}
            placeholder="Recipient name"
            placeholderTextColor={theme.colors.LABEL}
            value={form.name}
            onChangeText={edit('name')}
            editable={!loading && !disabled}
            maxLength={100}
            autoComplete="name"
            textContentType="name"
          />
          <TextInput
            style={styles.input}
            placeholder="Recipient phone, e.g. 0803 000 0000"
            placeholderTextColor={theme.colors.LABEL}
            value={form.phone}
            onChangeText={edit('phone')}
            editable={!loading && !disabled}
            maxLength={14}
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
          />
          <TextInput
            style={styles.input}
            placeholder="Full Lagos delivery address"
            placeholderTextColor={theme.colors.LABEL}
            value={form.address}
            onChangeText={edit('address')}
            editable={!loading && !disabled}
            maxLength={300}
            autoComplete="street-address"
            textContentType="fullStreetAddress"
          />
          <TouchableOpacity
            style={[styles.quoteBtn, (loading || disabled) && { opacity: 0.5 }]}
            onPress={requestQuote}
            disabled={loading || disabled}
            accessibilityRole="button"
          >
            {loading ? (
              <ActivityIndicator size="small" color={theme.colors.TEXT_PRIMARY} />
            ) : (
              <Text style={[styles.quoteBtnText, { color: theme.colors.TEXT_PRIMARY }]}>
                {couriers.length ? 'Refresh quotes' : 'Get delivery quotes'}
              </Text>
            )}
          </TouchableOpacity>
          {!!error && (
            <Text
              accessibilityRole="alert"
              style={[styles.message, { color: theme.colors.DANGER }]}
            >
              {error}
            </Text>
          )}
          {couriers.length > 0 && (
            <View
              accessibilityRole="radiogroup"
              accessibilityLabel="Choose a courier"
              style={styles.couriers}
            >
              {couriers.map((option) => {
                const selected = quote?.token === option.token;
                const details = [
                  option.eta && `Delivery ${option.eta.toLowerCase()}`,
                  option.cheapest && 'Cheapest',
                  option.fastest && 'Fastest',
                ]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <TouchableOpacity
                    key={option.token}
                    activeOpacity={0.7}
                    style={[styles.courierRow, selected && { borderColor: theme.colors.G }]}
                    disabled={disabled}
                    accessibilityRole="radio"
                    accessibilityState={{ selected, disabled }}
                    onPress={() => setQuote(option)}
                  >
                    <View
                      style={[
                        styles.radioOuter,
                        { borderColor: selected ? theme.colors.G : theme.colors.GLASS_BORDER },
                      ]}
                    >
                      {selected && <View style={styles.radioInner} />}
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={styles.courierHead}>
                        <Text
                          style={[
                            styles.optionTitle,
                            { color: theme.colors.TEXT_PRIMARY, flex: 1 },
                          ]}
                        >
                          {option.courierName}
                        </Text>
                        <Text style={[styles.optionTitle, { color: theme.colors.TEXT_PRIMARY }]}>
                          {formatKobo(option.feeKobo)}
                        </Text>
                      </View>
                      {!!details && <Text style={styles.optionDesc}>{details}</Text>}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    backgroundColor: theme.colors.SURFACE_ALT,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    borderRadius: 20,
    padding: 16,
  },
  sectionTitle: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 12,
    color: theme.colors.LABEL,
    marginBottom: 16,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  optionRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 16 },
  radioOuter: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  radioInner: { width: 6, height: 6, borderRadius: 3, backgroundColor: theme.colors.G },
  optionTitle: { fontFamily: 'Inter-SemiBold', fontSize: 14 },
  optionDesc: {
    fontFamily: 'Inter-Regular',
    fontSize: 12,
    color: theme.colors.LABEL,
    marginTop: 2,
  },
  form: { gap: 10, marginTop: 4 },
  input: {
    backgroundColor: theme.colors.SURFACE,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: 'Inter-Regular',
    fontSize: 14,
    color: theme.colors.TEXT_PRIMARY,
  },
  quoteBtn: {
    alignSelf: 'flex-start',
    minWidth: 150,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    paddingHorizontal: 14,
  },
  quoteBtnText: { fontFamily: 'Inter-SemiBold', fontSize: 13 },
  message: { fontFamily: 'Inter-Regular', fontSize: 13 },
  couriers: { gap: 8 },
  courierRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    borderRadius: 12,
    padding: 12,
  },
  courierHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
}));
