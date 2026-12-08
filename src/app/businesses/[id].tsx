import { directionsHref } from '../../lib/location/directions';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  Linking,
  Alert,
  Modal,
  Pressable,
  Share,
  Platform,
} from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { Image } from 'expo-image';
import { BusinessImage } from '@/components/businesses/BusinessImage';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Avatar } from '../../components/Avatar';
import { VerifiedBadge, BusinessBadge } from '../../components/VerifiedBadge';
import { supabase } from '../../lib/supabase/supabase';
import { useAuth } from '../../hooks/use-supabase-auth';
import { useNotificationRouteAcknowledgement } from '../../hooks/notifications/use-notification-route-ack';
import { LinearGradient } from 'expo-linear-gradient';
import type { Business, CatalogItem } from '../../types';
import { businessScreenStyles as businessUI } from '../../components/businesses/business-screen-styles';
import {
  getBusinessModeLabel,
  getBusinessLocation,
  getBusinessRating,
  getBusinessLogo,
  isCatalogItemAvailable,
  shouldShowBusinessCatalog,
} from '../../lib/businesses/presentation';
import { useServiceOfferings } from '../../hooks/bookings/use-bookings';
import { captureAppError } from '../../lib/telemetry';
import { api } from '../../lib/network/api';
import { FlashList } from '@shopify/flash-list';

/** Placeholder row for the owner's "Add Item" tile at the end of the product grid. */
const ADD_ITEM_ROW = '__add_item__';

type Tab = 'catalog' | 'services' | 'reviews' | 'analytics';
let businessDetailGeneration = 0;

// duplicate stylesheet removed

const stylesheet = StyleSheet.create((theme) => ({
  root: { flex: 1, backgroundColor: theme.colors.DARK },
  coverContainer: { height: 270, width: '100%', position: 'relative' },
  backBtn: {
    position: 'absolute',
    left: 16,
    width: 44,
    height: 44,
    borderRadius: 16,
    backgroundColor: 'rgba(10,14,12,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  customerToggleWrap: {
    position: 'absolute',
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  customerToggleTxt: { fontFamily: 'Inter-SemiBold', fontSize: 12, color: '#FFFFFF' },
  toggleTrack: {
    width: 52,
    height: 44,
    borderRadius: 16,
    paddingHorizontal: 4,
    justifyContent: 'center',
  },
  toggleKnob: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#FFFFFF' },

  infoPad: { paddingHorizontal: 20 },
  avatarOverlapWrap: { marginTop: -36, marginBottom: 18 },
  avatarImage: {
    width: 78,
    height: 78,
    borderRadius: 24,
    borderWidth: 3,
    borderColor: theme.colors.DARK,
  },

  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 },
  nameTxt: {
    flexShrink: 1,
    fontFamily: 'Outfit-Bold',
    fontSize: 32,
    lineHeight: 38,
    color: theme.colors.TEXT_PRIMARY,
  },
  catLocationTxt: {
    fontFamily: 'Inter',
    fontSize: 14,
    color: theme.colors.LABEL,
    marginBottom: 16,
  },

  statsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 24,
    marginVertical: 20,
    paddingVertical: 18,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
  },
  statItem: { alignItems: 'flex-start' },
  statVal: {
    fontFamily: 'Outfit-Bold',
    fontSize: 16,
    color: theme.colors.TEXT_PRIMARY,
    marginBottom: 2,
  },
  statLabel: { fontFamily: 'Inter', fontSize: 13, color: theme.colors.LABEL },

  quickActionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 24 },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  actionBtnPrimary: { backgroundColor: theme.colors.ACTION_FILL },
  actionBtnPrimaryTxt: { fontFamily: 'Outfit-Bold', fontSize: 15, color: '#FFFFFF' },
  actionBtnSecondary: { backgroundColor: theme.colors.SURFACE },
  actionBtnSecondaryTxt: { fontFamily: 'Inter', fontSize: 14, color: theme.colors.TEXT_PRIMARY },

  tabsWrap: {
    flexDirection: 'row',
    gap: 22,
    flexWrap: 'wrap',
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.GLASS_BORDER,
  },
  tabBtn: { minHeight: 48, justifyContent: 'center', paddingVertical: 12, position: 'relative' },
  tabTxt: { fontSize: 14, textTransform: 'capitalize' },
  tabIndicator: {
    position: 'absolute',
    bottom: -1,
    left: 0,
    right: 0,
    height: 2,
    borderRadius: 2,
    backgroundColor: theme.colors.G,
  },

  tabContentPad: { paddingHorizontal: 20, paddingBottom: 32, marginTop: 22 },

  customerWarningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: 'rgba(130,219,126,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(130,219,126,0.2)',
    borderRadius: 12,
    marginBottom: 16,
  },
  customerWarningTxt: { fontFamily: 'Inter', fontSize: 12, color: theme.colors.ACTION },

  catalogGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 },
  catalogCard: {
    width: '48%',
    backgroundColor: theme.colors.SURFACE_ALT,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    borderRadius: 18,
    overflow: 'hidden',
    marginBottom: 10,
  },
  catalogImgBox: { position: 'relative', aspectRatio: 1, width: '100%' },
  catalogImg: { width: '100%', height: '100%' },
  outOfStockOverlay: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  outOfStockOverlayTxt: { fontFamily: 'Outfit-Bold', fontSize: 12, color: '#ef4444' },
  stockBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
    backgroundColor: 'rgba(0,0,0,0.65)',
  },
  stockBadgeTxt: { fontFamily: 'Outfit-Bold', fontSize: 10 },
  catalogInfo: { paddingHorizontal: 12, paddingVertical: 10 },
  catalogTitle: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 13,
    color: theme.colors.TEXT_PRIMARY,
    marginBottom: 2,
    lineHeight: 17,
  },
  catalogPrice: { fontFamily: 'Outfit-Bold', fontSize: 14, color: theme.colors.ACTION },

  addItemCard: {
    width: '48%',
    height: 160,
    borderRadius: 18,
    backgroundColor: 'rgba(130,219,126,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(130,219,126,0.2)',
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 10,
  },
  addItemIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(130,219,126,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addItemTxt: { fontFamily: 'Inter', fontSize: 12, color: theme.colors.ACTION },

  sheetOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheetContent: {
    backgroundColor: theme.colors.DARK,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    paddingHorizontal: 20,
    paddingBottom: 40,
    paddingTop: 14,
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.colors.GLASS_BORDER,
    alignSelf: 'center',
    marginBottom: 16,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingBottom: 20,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.GLASS_BORDER,
    marginBottom: 20,
  },
  sheetImg: { width: 52, height: 52, borderRadius: 14 },
  sheetTitle: {
    fontFamily: 'Outfit-Bold',
    fontSize: 15,
    color: theme.colors.TEXT_PRIMARY,
    marginBottom: 2,
  },
  sheetPrice: { fontFamily: 'Outfit-Bold', fontSize: 14, color: theme.colors.ACTION },
  sheetOutOfStock: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: 'rgba(239,68,68,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.2)',
  },
  sheetOutOfStockTxt: { fontFamily: 'Inter-Bold', fontSize: 10, color: '#ef4444' },
  sheetActionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.GLASS_BORDER,
  },
  sheetActionIconBox: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetActionTxt: { fontFamily: 'Inter', fontSize: 15 },

  ratingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    padding: 16,
    backgroundColor: theme.colors.SURFACE_ALT,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    borderRadius: 20,
    marginBottom: 16,
  },
  ratingBigNum: {
    fontFamily: 'Outfit-Bold',
    fontSize: 48,
    color: theme.colors.TEXT_PRIMARY,
    lineHeight: 56,
  },
  ratingStars: { flexDirection: 'row', gap: 4, marginBottom: 4 },
  ratingBasedOn: { fontFamily: 'Inter', fontSize: 13, color: theme.colors.LABEL },

  reviewItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 16,
    backgroundColor: theme.colors.SURFACE_ALT,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    borderRadius: 18,
    marginBottom: 12,
  },
  reviewAvatar: { width: 36, height: 36, borderRadius: 18 },
  reviewBody: { flex: 1 },
  reviewNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  reviewName: { fontFamily: 'Inter-SemiBold', fontSize: 13, color: theme.colors.TEXT_PRIMARY },
  reviewDate: { fontFamily: 'Inter', fontSize: 11, color: theme.colors.LABEL },
  reviewStarsRow: { flexDirection: 'row', gap: 2, marginBottom: 6 },
  reviewText: { fontFamily: 'Inter', fontSize: 13, color: theme.colors.MUTED, lineHeight: 20 },

  analyticsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    padding: 16,
    backgroundColor: theme.colors.SURFACE_ALT,
    borderWidth: 1,
    borderColor: theme.colors.GLASS_BORDER,
    borderRadius: 18,
  },
  analyticsIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: theme.colors.SURFACE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  analyticsLabel: { fontFamily: 'Inter', fontSize: 13, color: theme.colors.LABEL },
  analyticsValue: { fontFamily: 'Outfit-Bold', fontSize: 20, color: theme.colors.TEXT_PRIMARY },
}));

export default function BusinessProfileScreen() {
  const { theme } = useUnistyles();
  const sStylesheet = stylesheet;

  const { id, tab } = useLocalSearchParams<{ id: string; tab?: string }>();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();

  const [business, setBusiness] = useState<Business | null>(null);
  const [catalogItems, setCatalogItems] = useState<CatalogItem[]>([]);
  const [catalogError, setCatalogError] = useState(false);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [businessError, setBusinessError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [reviews, setReviews] = useState<any[]>([]);
  const [inquiriesCount, setInquiriesCount] = useState(0);
  const [loading, setLoading] = useState(true);
  useNotificationRouteAcknowledgement(!loading && !!business);

  const [activeTab, setActiveTab] = useState<Tab>(tab === 'reviews' ? 'reviews' : 'catalog');
  useEffect(() => {
    if (tab === 'reviews') {
      setActiveTab('reviews');
    } else if (business?.mode === 'service' || business?.mode === 'both') {
      setActiveTab('services');
    } else if (shouldShowBusinessCatalog(business?.mode, catalogItems.length, catalogError)) {
      setActiveTab('catalog');
    }
  }, [business?.mode, tab, catalogItems.length, catalogError]);
  const [isCustomerView, setIsCustomerView] = useState(false);
  const catalogMutationInFlight = useRef(false);
  const [catalogSheet, setCatalogSheet] = useState<CatalogItem | null>(null);

  const {
    offerings,
    loading: servicesLoading,
    error: servicesError,
    refresh: refreshServices,
  } = useServiceOfferings(business?.id);
  const isOwner = user?.id === business?.owner_id;
  const viewAsCustomer = !isOwner || isCustomerView;

  const handleAddCatalogItemToCart = useCallback(async (item: CatalogItem) => {
    if (!user) {
      Alert.alert('Sign in required', 'Log in to add products to your cart.');
      return;
    }
    try {
      await api.post('/api/business-cart', { businessId: id, itemId: item.id, action: 'add', quantity: 1 });
      Alert.alert('Added to cart', item.title, [
        { text: 'Continue shopping', style: 'cancel' },
        { text: 'View cart', onPress: () => router.push({ pathname: '/business-cart/[businessId]', params: { businessId: id } } as any) },
      ]);
    } catch (error: any) {
      Alert.alert('Could not add item', error?.message || 'Please try again.');
    }
  }, [id, router, user?.id]);

  const fetchCatalog = useCallback(async () => {
    if (!id) return;
    const { data, error } = await supabase
      .from('catalog_items')
      .select('id, business_id, title, description, price, images, category, in_stock, quantity, inventory_count, created_at, updated_at')
      .eq('business_id', id)
      .order('created_at', { ascending: false });
    if (data)
      setCatalogItems(
        data.map((item) => ({
          ...item,
          quantity: item.quantity ?? item.inventory_count ?? (item.in_stock ? 1 : 0),
        }))
      );
    setCatalogError(!!error);
    setCatalogLoading(false);
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      fetchCatalog();
    }, [fetchCatalog])
  );

  useEffect(() => {
    if (!id) return;
    const fetchBusiness = async () => {
      setBusinessError(false);
      try {
        const { data: bData, error: bError } = await supabase
          .from('businesses')
          .select('*')
          .or(`id.eq.${id},owner_id.eq.${id}`)
          .limit(1)
          .maybeSingle();
        if (bError) throw bError;
        if (bData) {
          let oData = null;
          if (bData.owner_id) {
            const { data: uData } = await supabase
              .from('public_profiles')
              .select('name, avatar_url')
              .eq('id', bData.owner_id)
              .single();
            if (uData) oData = uData;
          }
          setBusiness({
            ...bData,
            owner_name: oData?.name || bData.owner_name || 'Unknown Owner',
            owner_avatar: oData?.avatar_url || bData.owner_avatar,
            cover_image: bData.cover_image || bData.image_urls?.[0],
            logo: getBusinessLogo(bData),
          });
        }
      } catch (e) {
        setBusinessError(true);
        captureAppError(e, 'business.load');
        console.error(e);
      } finally {
        setLoading(false);
      }
    };
    const fetchReviews = async () => {
      const { data } = await supabase
        .from('business_reviews')
        .select(`*, users:public_profiles!business_reviews_user_id_fkey(name, avatar_url)`)
        .eq('business_id', id)
        .order('created_at', { ascending: false });
      if (data) setReviews(data);
    };
    const fetchInquiries = async () => {
      const { count } = await supabase
        .from('conversations')
        .select('*', { count: 'exact', head: true })
        .eq('item_id', id);
      if (count !== null) setInquiriesCount(count);
    };
    fetchBusiness();
    fetchCatalog();
    fetchReviews();
    fetchInquiries();
  }, [id, fetchCatalog, reloadKey]);

  useEffect(() => {
    if (!id) return;
    const channel = supabase
      .channel(`business-detail-${id}-${++businessDetailGeneration}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'businesses', filter: `id=eq.${id}` },
        (payload) => {
          if (payload.new)
            setBusiness((prev) =>
              prev ? { ...prev, ...(payload.new as Partial<Business>) } : prev
            );
        }
      )
      .subscribe();

    // Increment view count if not owner
    if (business && user && business.owner_id !== user.id) {
      supabase.rpc('increment_business_view', { business_id: id }).then();
    }

    return () => {
      supabase.removeChannel(channel);
    };
  }, [id, business?.owner_id, user?.id]);

  const handleDeactivate = useCallback(() => {
    Alert.alert(
      'Deactivate Business',
      'Your business will be hidden from all listings. You can contact support to reactivate it.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Deactivate',
          style: 'destructive',
          onPress: async () => {
            const { error } = await supabase
              .from('businesses')
              .update({ is_active: false })
              .eq('id', id);
            if (!error)
              setBusiness((prev) => (prev ? ({ ...prev, is_active: false } as any) : null));
          },
        },
      ]
    );
  }, [id]);

  const handleMessage = useCallback(
    async (item?: CatalogItem) => {
      if (!business || !user || user.id === business.owner_id) return;
      if (!business.owner_id) {
        Alert.alert('Cannot Message', 'This business does not have an owner associated with it.');
        return;
      }

      try {
        const { data: convs } = await supabase
          .from('conversations')
          .select('id, type, participant_ids, item_id, business_id, business_name')
          .contains('participant_ids', [user.id])
          .order('created_at', { ascending: true });

        const existing = convs?.find(
          (c) =>
            (c.type === 'briefcase' || c.type === 'business') &&
            c.participant_ids?.includes(business.owner_id) &&
            (!c.business_id || c.business_id === business.id)
        );

        const bizImg = getBusinessLogo(business) || '';

        if (existing) {
          router.push({
            pathname: '/chat/[id]',
            params: {
              id: existing.id,
              business_id: business.id,
              business_name: business.name,
              business_image: bizImg,
            },
          } as any);
        } else {
          const itemTitle = item ? `${item.title} (${business.name})` : business.name;
          const itemImg = item?.images?.[0] || bizImg;
          router.push({
            pathname: '/chat/[id]',
            params: {
              id: 'new',
              type: 'business',
              participant_id: business.owner_id,
              item_title: itemTitle,
              item_image: itemImg,
              item_id: item ? item.id : undefined,
              business_id: business.id,
              business_name: business.name,
              business_image: bizImg,
            },
          } as any);
        }
      } catch (err) {
        console.error('Error finding existing conversation:', err);
      }
    },
    [business, user, router]
  );

  const handleShareProfile = async () => {
    if (!business) return;
    const url = `https://app.yrdly.ng/businesses/${business.id}`;
    const message = `Check out ${business.name} on YRDLY!`;
    try {
      await Share.share(
        Platform.OS === 'ios'
          ? { message, url, title: `Share ${business.name}` }
          : { message: `${message} ${url}`, title: `Share ${business.name}` }
      );
    } catch (error: any) {
      Alert.alert('Error', error.message);
    }
  };

  const handleShareItem = async (item: CatalogItem) => {
    const url = `https://app.yrdly.ng/businesses/${item.business_id || business?.id}/catalog/${item.id}`;
    const message = `Check out "${item.title}" for ₦${item.price.toLocaleString()} at ${business?.name || 'this business'} on YRDLY!`;
    try {
      await Share.share(
        Platform.OS === 'ios'
          ? { message, url, title: `Share ${item.title}` }
          : { message: `${message} ${url}`, title: `Share ${item.title}` }
      );
    } catch (error: any) {
      Alert.alert('Error', error.message);
    }
  };

  const handleToggleCatalogStock = async () => {
    if (!catalogSheet || !isOwner || catalogMutationInFlight.current) return;
    const selected = catalogSheet;
    const inStock = !isCatalogItemAvailable(selected);
    const quantity = selected.quantity ?? selected.inventory_count ?? 1;
    if (inStock && quantity <= 0) {
      setCatalogSheet(null);
      router.push(
        `/businesses/create-catalog-item?id=${selected.id}&business_id=${selected.business_id}&focus=quantity` as any
      );
      return;
    }
    catalogMutationInFlight.current = true;
    try {
      const { data, error } = await supabase
        .from('catalog_items')
        .update({ in_stock: inStock })
        .eq('id', selected.id)
        .eq('business_id', selected.business_id)
        .select('id')
        .single();
      if (error || !data) throw error || new Error('The stock update was not saved.');
      setCatalogItems((items) =>
        items.map((item) => (item.id === selected.id ? { ...item, in_stock: inStock } : item))
      );
      setCatalogSheet(null);
    } catch (error: any) {
      Alert.alert('Could not update stock', error.message || 'Please try again.');
    } finally {
      catalogMutationInFlight.current = false;
    }
  };

  const handleDeleteCatalogItem = () => {
    if (!catalogSheet || !isOwner || catalogMutationInFlight.current) return;
    const selected = catalogSheet;
    Alert.alert('Delete item', `Permanently delete "${selected.title}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          if (catalogMutationInFlight.current) return;
          catalogMutationInFlight.current = true;
          try {
            const { data: pending, error: pendingError } = await supabase
              .from('escrow_transactions')
              .select('id')
              .eq('item_id', selected.id)
              .eq('item_type', 'catalog_item')
              .in('status', ['pending', 'processing', 'funded'])
              .limit(1);
            if (pendingError) throw pendingError;
            if (pending?.length)
              throw new Error(
                'This item has an active order. Resolve the order before deleting it.'
              );
            const { data, error } = await supabase
              .from('catalog_items')
              .delete()
              .eq('id', selected.id)
              .eq('business_id', selected.business_id)
              .select('id')
              .single();
            if (error || !data) throw error || new Error('The item was not deleted.');
            setCatalogItems((items) => items.filter((item) => item.id !== selected.id));
            setCatalogSheet(null);
          } catch (error: any) {
            Alert.alert('Could not delete item', error.message || 'Please try again.');
          } finally {
            catalogMutationInFlight.current = false;
          }
        },
      },
    ]);
  };

  const getLocStr = () =>
    getBusinessLocation(business?.location, business?.lga, business?.state) ||
    'Location not provided';

  if (loading)
    return (
      <View style={[sStylesheet.root, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color={theme.colors.ACTION} />
      </View>
    );
  if (!business)
    return (
      <View
        style={[
          sStylesheet.root,
          businessUI.empty,
          { justifyContent: 'center', paddingTop: insets.top + 24 },
        ]}
      >
        <Ionicons name="storefront-outline" size={40} color={theme.colors.TEXT_SECONDARY} />
        <Text style={businessUI.emptyTitle}>
          {businessError ? 'Couldn’t load this business' : 'Business unavailable'}
        </Text>
        <Text style={businessUI.emptyText}>
          {businessError
            ? 'Check your connection and try again.'
            : 'This business may have moved or is no longer listed.'}
        </Text>
        <TouchableOpacity
          accessibilityRole="button"
          style={businessUI.secondaryButton}
          onPress={() => (businessError ? setReloadKey((key) => key + 1) : router.back())}
        >
          <Text style={businessUI.secondaryButtonText}>
            {businessError ? 'Try again' : 'Go back'}
          </Text>
        </TouchableOpacity>
      </View>
    );

  const isArchived =
    (business as any).is_active === false ||
    (business as any).is_archived === true ||
    (business as any).status === 'archived';
  if (isArchived && !isOwner) {
    return (
      <View
        style={[
          sStylesheet.root,
          { justifyContent: 'center', alignItems: 'center', paddingHorizontal: 32 },
        ]}
      >
        <Ionicons
          name="storefront-outline"
          size={64}
          color={theme.colors.MUTED}
          style={{ marginBottom: 16, opacity: 0.4 }}
        />
        <Text
          style={{
            color: theme.colors.TEXT_PRIMARY,
            fontSize: 20,
            fontWeight: '700',
            marginBottom: 8,
            textAlign: 'center',
          }}
        >
          Business No Longer Active
        </Text>
        <Text
          style={{ color: theme.colors.MUTED, fontSize: 15, textAlign: 'center', lineHeight: 22 }}
        >
          This business has been deactivated by the owner and is no longer available.
        </Text>
        <TouchableOpacity
          style={{
            marginTop: 28,
            paddingHorizontal: 24,
            paddingVertical: 12,
            borderRadius: 24,
            backgroundColor: theme.colors.G,
          }}
          onPress={() => router.back()}
        >
          <Text style={{ color: '#000', fontWeight: '700', fontSize: 15 }}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const coverImg = business.cover_image || business.image_urls?.[0] || null;
  const logoImg = getBusinessLogo(business as typeof business & { logo_url?: string | null });

  // The catalog is the only long list on this page, so its products are the list rows and
  // everything else is header or footer. Owners get an "Add Item" tile after the products.
  const catalogRows: CatalogItem[] =
    activeTab !== 'catalog'
      ? []
      : viewAsCustomer
        ? catalogItems
        : [...catalogItems, { id: ADD_ITEM_ROW } as CatalogItem];

  return (
    <View style={sStylesheet.root}>
      {/* Catalog Item Sheet */}
      <Modal
        visible={!!catalogSheet}
        transparent
        animationType="slide"
        onRequestClose={() => setCatalogSheet(null)}
      >
        <TouchableOpacity
          style={sStylesheet.sheetOverlay}
          activeOpacity={1}
          onPress={() => setCatalogSheet(null)}
        >
          <Pressable style={sStylesheet.sheetContent} onPress={(e) => e.stopPropagation()}>
            <View style={sStylesheet.sheetHandle} />
            {catalogSheet && (
              <>
                <TouchableOpacity
                  style={sStylesheet.sheetHeader}
                  onPress={() => {
                    const itemId = catalogSheet.id;
                    setCatalogSheet(null);
                    setTimeout(() => router.push(`/businesses/catalog/${itemId}` as any), 300);
                  }}
                  activeOpacity={0.8}
                >
                  <Image
                    source={
                      catalogSheet.images?.[0]
                        ? { uri: catalogSheet.images[0] }
                        : require('../../../assets/images/logo.png')
                    }
                    style={sStylesheet.sheetImg}
                    contentFit="cover"
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={sStylesheet.sheetTitle}>{catalogSheet.title}</Text>
                    <Text style={sStylesheet.sheetPrice}>
                      ₦{catalogSheet.price.toLocaleString()}
                    </Text>
                    <Text
                      style={{
                        fontFamily: 'Inter',
                        fontSize: 12,
                        color: theme.colors.ACTION,
                        marginTop: 2,
                      }}
                    >
                      View details & photos →
                    </Text>
                  </View>
                  {!isCatalogItemAvailable(catalogSheet) && (
                    <View style={sStylesheet.sheetOutOfStock}>
                      <Text style={sStylesheet.sheetOutOfStockTxt}>OUT OF STOCK</Text>
                    </View>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={sStylesheet.sheetActionItem}
                  onPress={() => {
                    const itemId = catalogSheet.id;
                    setCatalogSheet(null);
                    setTimeout(() => router.push(`/businesses/catalog/${itemId}` as any), 300);
                  }}
                >
                  <View
                    style={[
                      sStylesheet.sheetActionIconBox,
                      { backgroundColor: theme.colors.SURFACE },
                    ]}
                  >
                    <Ionicons name="eye-outline" size={16} color={theme.colors.MUTED} />
                  </View>
                  <Text style={[sStylesheet.sheetActionTxt, { color: theme.colors.TEXT_PRIMARY }]}>
                    View Item Details
                  </Text>
                </TouchableOpacity>

                {viewAsCustomer ? (
                  <>
                    {isCatalogItemAvailable(catalogSheet) && (
                    <TouchableOpacity
                      style={sStylesheet.sheetActionItem}
                      onPress={() => void handleAddCatalogItemToCart(catalogSheet)}
                    >
                      <View style={[sStylesheet.sheetActionIconBox, { backgroundColor: 'rgba(130,219,126,0.1)' }]}>
                        <Ionicons name="cart-outline" size={16} color={theme.colors.ACTION} />
                      </View>
                      <Text style={[sStylesheet.sheetActionTxt, { color: theme.colors.ACTION }]}>Add to Cart</Text>
                    </TouchableOpacity>
                    )}
                    <TouchableOpacity
                      style={sStylesheet.sheetActionItem}
                      onPress={() => router.push({ pathname: '/business-cart/[businessId]', params: { businessId: id } } as any)}
                    >
                      <View style={[sStylesheet.sheetActionIconBox, { backgroundColor: theme.colors.SURFACE }]}>
                        <Ionicons name="cart" size={16} color={theme.colors.TEXT_PRIMARY} />
                      </View>
                      <Text style={[sStylesheet.sheetActionTxt, { color: theme.colors.TEXT_PRIMARY }]}>View Business Cart</Text>
                    </TouchableOpacity>
                    {isCatalogItemAvailable(catalogSheet) && (
                      <TouchableOpacity
                        style={sStylesheet.sheetActionItem}
                        onPress={() => {
                          setCatalogSheet(null);
                          router.push(`/checkout/${catalogSheet.id}?type=catalog_item` as any);
                        }}
                      >
                        <View
                          style={[
                            sStylesheet.sheetActionIconBox,
                            { backgroundColor: 'rgba(130,219,126,0.15)' },
                          ]}
                        >
                          <Ionicons name="bag-handle-outline" size={16} color={theme.colors.ACTION} />
                        </View>
                        <Text
                          style={[
                            sStylesheet.sheetActionTxt,
                            { color: theme.colors.ACTION, fontFamily: 'Inter-SemiBold' },
                          ]}
                        >
                          Order / Buy Now
                        </Text>
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity
                      style={sStylesheet.sheetActionItem}
                      onPress={() => {
                        setCatalogSheet(null);
                        handleMessage(catalogSheet);
                      }}
                    >
                      <View
                        style={[
                          sStylesheet.sheetActionIconBox,
                          { backgroundColor: 'rgba(130,219,126,0.1)' },
                        ]}
                      >
                        <Ionicons name="chatbubbles-outline" size={16} color={theme.colors.ACTION} />
                      </View>
                      <Text style={[sStylesheet.sheetActionTxt, { color: theme.colors.ACTION }]}>
                        Inquire via Chat
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[sStylesheet.sheetActionItem, { borderBottomWidth: 0 }]}
                      onPress={() => {
                        const itemToShare = catalogSheet;
                        setCatalogSheet(null);
                        if (itemToShare) {
                          setTimeout(() => handleShareItem(itemToShare), 300);
                        }
                      }}
                    >
                      <View
                        style={[
                          sStylesheet.sheetActionIconBox,
                          { backgroundColor: theme.colors.SURFACE },
                        ]}
                      >
                        <Ionicons
                          name="share-social-outline"
                          size={16}
                          color={theme.colors.MUTED}
                        />
                      </View>
                      <Text
                        style={[sStylesheet.sheetActionTxt, { color: theme.colors.TEXT_PRIMARY }]}
                      >
                        Share Listing
                      </Text>
                    </TouchableOpacity>
                  </>
                ) : (
                  <>
                    <TouchableOpacity
                      style={sStylesheet.sheetActionItem}
                      onPress={() => {
                        setCatalogSheet(null);
                        router.push(
                          `/businesses/create-catalog-item?business_id=${business.id}&id=${catalogSheet.id}` as any
                        );
                      }}
                    >
                      <View
                        style={[
                          sStylesheet.sheetActionIconBox,
                          { backgroundColor: theme.colors.SURFACE },
                        ]}
                      >
                        <Ionicons name="pencil-outline" size={16} color={theme.colors.MUTED} />
                      </View>
                      <Text
                        style={[sStylesheet.sheetActionTxt, { color: theme.colors.TEXT_PRIMARY }]}
                      >
                        Edit Item
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={sStylesheet.sheetActionItem}
                      onPress={handleToggleCatalogStock}
                    >
                      <View
                        style={[
                          sStylesheet.sheetActionIconBox,
                          { backgroundColor: theme.colors.SURFACE },
                        ]}
                      >
                        <Ionicons name="cube-outline" size={16} color={theme.colors.MUTED} />
                      </View>
                      <Text
                        style={[sStylesheet.sheetActionTxt, { color: theme.colors.TEXT_PRIMARY }]}
                      >
                        {isCatalogItemAvailable(catalogSheet)
                          ? 'Mark Out of Stock'
                          : 'Mark In Stock'}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[sStylesheet.sheetActionItem, { borderBottomWidth: 0 }]}
                      onPress={handleDeleteCatalogItem}
                    >
                      <View
                        style={[
                          sStylesheet.sheetActionIconBox,
                          { backgroundColor: 'rgba(239,68,68,0.08)' },
                        ]}
                      >
                        <Ionicons name="trash-outline" size={16} color="#ef4444" />
                      </View>
                      <Text style={[sStylesheet.sheetActionTxt, { color: '#ef4444' }]}>
                        Delete Item
                      </Text>
                    </TouchableOpacity>
                  </>
                )}
              </>
            )}
          </Pressable>
        </TouchableOpacity>
      </Modal>

      <FlashList
        data={catalogRows}
        numColumns={2}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20) + 40 }}
        ListHeaderComponent={
          <>
            {/* Cover banner */}
            <View style={sStylesheet.coverContainer}>
              {coverImg ? (
                <BusinessImage
                  uri={coverImg}
                  style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }}
                  contentFit="cover"
                />
              ) : (
                // Designed fallback instead of a grey placeholder photo
                <LinearGradient
                  colors={['#EAF7E6', '#B6E3AC']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }}
                />
              )}
              <LinearGradient
                colors={coverImg ? ['rgba(5,5,5,0.1)', 'rgba(5,5,5,0.72)'] : ['rgba(5,5,5,0)', 'rgba(5,5,5,0.35)']}
                style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }}
              />

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Go back"
                style={[sStylesheet.backBtn, { top: insets.top + 10 }]}
                onPress={() => router.back()}
              >
                <Ionicons name="chevron-back" size={24} color="#FFFFFF" />
              </TouchableOpacity>

              {isOwner && (
                <View style={[sStylesheet.customerToggleWrap, { top: insets.top + 10 }]}>
                  <Text style={sStylesheet.customerToggleTxt}>Customer view</Text>
                  <TouchableOpacity
                    style={[
                      sStylesheet.toggleTrack,
                      { backgroundColor: isCustomerView ? theme.colors.G : 'rgba(255,255,255,0.18)' },
                    ]}
                    accessibilityRole="switch"
                    accessibilityLabel="Preview storefront as a customer"
                    accessibilityState={{ checked: isCustomerView }}
                    activeOpacity={0.8}
                    onPress={() => {
                      setIsCustomerView(!isCustomerView);
                      if (activeTab === 'analytics')
                        setActiveTab(business.mode === 'service' ? 'services' : 'catalog');
                    }}
                  >
                    <View
                      style={[
                        sStylesheet.toggleKnob,
                        { transform: [{ translateX: isCustomerView ? 16 : 0 }] },
                      ]}
                    />
                  </TouchableOpacity>
                </View>
              )}
            </View>

            <View style={sStylesheet.infoPad}>
              {/* Avatar overlapping banner */}
              <View style={sStylesheet.avatarOverlapWrap}>
                <BusinessImage uri={logoImg} style={sStylesheet.avatarImage} contentFit="contain" />
              </View>

              <Text style={[businessUI.eyebrow, { marginBottom: 8 }]}>
                {getBusinessModeLabel(business.mode)} · {business.category || 'Independent business'}
              </Text>
              {/* Name + verified */}
              <View style={sStylesheet.nameRow}>
                <Text style={sStylesheet.nameTxt}>{business.name}</Text>
                {(business as any).phone_verified && (
                  <View style={{ marginLeft: 4 }}>
                    <VerifiedBadge size={18} />
                  </View>
                )}
                <View style={{ marginLeft: 4 }}>
                  <BusinessBadge size={18} />
                </View>
              </View>

              <Text style={sStylesheet.catLocationTxt}>{getLocStr()}</Text>

              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Get directions"
                onPress={() =>
                  router.push(directionsHref({ type: 'business', id: business.id }) as any)
                }
                style={{
                  minHeight: 44,
                  paddingVertical: 12,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <Ionicons name="navigate-outline" size={18} color={theme.colors.ACTION} />
                <Text style={{ color: theme.colors.ACTION, fontWeight: '600' }}>Get directions</Text>
              </TouchableOpacity>

              {!!business.description && <Text style={businessUI.body}>{business.description}</Text>}
              {!!business.hours?.trim() && (
                <View style={[businessUI.row, { marginTop: 16 }]}>
                  <Ionicons name="time-outline" size={18} color={theme.colors.TEXT_SECONDARY} />
                  <Text style={[businessUI.muted, { flex: 1 }]}>{business.hours}</Text>
                </View>
              )}
              {!!business.phone && (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={`Call ${business.name}`}
                  onPress={() => {
                    void Linking.openURL(`tel:${business.phone}`).catch(() =>
                      Alert.alert(
                        'Couldn’t open phone',
                        'Please try calling this business from your phone app.'
                      )
                    );
                  }}
                  style={[businessUI.row, { minHeight: 44, marginTop: 8 }]}
                >
                  <Ionicons name="call-outline" size={18} color={theme.colors.TEXT_PRIMARY} />
                  <Text style={businessUI.label}>{business.phone}</Text>
                  <Ionicons name="open-outline" size={16} color={theme.colors.TEXT_SECONDARY} />
                </TouchableOpacity>
              )}
              <View style={sStylesheet.statsRow}>
                <View style={sStylesheet.statItem}>
                  <Text style={sStylesheet.statVal}>{catalogItems.length}</Text>
                  <Text style={sStylesheet.statLabel}>Products</Text>
                </View>
                {(business.mode === 'service' || business.mode === 'both') && (
                  <View style={sStylesheet.statItem}>
                    <Text style={sStylesheet.statVal}>{offerings.length}</Text>
                    <Text style={sStylesheet.statLabel}>Services</Text>
                  </View>
                )}
                {getBusinessRating(business.rating, business.review_count) && (
                  <View style={sStylesheet.statItem}>
                    <Text style={sStylesheet.statVal}>{business.rating?.toFixed(1)} ★</Text>
                    <Text style={sStylesheet.statLabel}>{business.review_count} reviews</Text>
                  </View>
                )}
              </View>
              {/* Quick actions */}
              <View style={sStylesheet.quickActionsRow}>
                {isOwner && !isCustomerView ? (
                  <>
                    <TouchableOpacity
                      onPress={() =>
                        router.push(
                          (business.mode === 'service'
                            ? `/businesses/${business.id}/manage-services`
                            : `/businesses/create-catalog-item?business_id=${business.id}`) as any
                        )
                      }
                      style={[sStylesheet.actionBtn, sStylesheet.actionBtnPrimary]}
                    >
                      <Ionicons name="add" size={18} color="#FFFFFF" style={{ marginRight: 4 }} />
                      <Text style={sStylesheet.actionBtnPrimaryTxt}>
                        {business.mode === 'service' ? 'Add service' : 'Add product'}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => router.push(`/businesses/create?id=${business.id}` as any)}
                      style={[sStylesheet.actionBtn, sStylesheet.actionBtnSecondary]}
                    >
                      <Ionicons
                        name="pencil"
                        size={16}
                        color={theme.colors.MUTED}
                        style={{ marginRight: 4 }}
                      />
                      <Text style={sStylesheet.actionBtnSecondaryTxt}>Edit Info</Text>
                    </TouchableOpacity>
                  </>
                ) : (
                  <TouchableOpacity
                    onPress={() => handleMessage()}
                    style={[sStylesheet.actionBtn, sStylesheet.actionBtnPrimary, { flex: 1 }]}
                  >
                    <Ionicons name="chatbubbles" size={18} color="#FFFFFF" style={{ marginRight: 4 }} />
                    <Text style={sStylesheet.actionBtnPrimaryTxt}>Message</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={[
                    sStylesheet.actionBtn,
                    sStylesheet.actionBtnSecondary,
                    isOwner && !isCustomerView ? undefined : { flex: 1 },
                  ]}
                  onPress={handleShareProfile}
                >
                  <Ionicons
                    name="share-social"
                    size={16}
                    color={theme.colors.MUTED}
                    style={{ marginRight: 4 }}
                  />
                  <Text style={sStylesheet.actionBtnSecondaryTxt}>Share</Text>
                </TouchableOpacity>
              </View>

              {isOwner &&
                !isCustomerView &&
                (business.mode === 'service' || business.mode === 'both') && (
                  <View style={[businessUI.notice, { marginBottom: 22 }]}>
                    <Text style={businessUI.eyebrow}>YOUR BUSINESS TOOLS</Text>
                    <TouchableOpacity accessibilityRole="button" style={businessUI.secondaryButton}
                      onPress={() => router.push(`/businesses/${business.id}/bookings` as any)}>
                      <Ionicons name="calendar-outline" size={17} color={theme.colors.TEXT_PRIMARY} />
                      <Text style={businessUI.secondaryButtonText}>Booking Requests</Text>
                    </TouchableOpacity>
                    <Text style={businessUI.noticeText}>
                      Keep your services, hours and storefront ready for your next customer.
                    </Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      {(business.mode === 'service' || business.mode === 'both') && (
                        <TouchableOpacity
                          accessibilityRole="button"
                          style={businessUI.secondaryButton}
                          onPress={() =>
                            router.push(`/businesses/${business.id}/manage-services` as any)
                          }
                        >
                          <Ionicons name="list-outline" size={17} color={theme.colors.TEXT_PRIMARY} />
                          <Text style={businessUI.secondaryButtonText}>Services</Text>
                        </TouchableOpacity>
                      )}
                      {(business.mode === 'service' || business.mode === 'both') && (
                        <TouchableOpacity
                          accessibilityRole="button"
                          style={businessUI.secondaryButton}
                          onPress={() =>
                            router.push(`/businesses/${business.id}/manage-availability` as any)
                          }
                        >
                          <Ionicons name="time-outline" size={17} color={theme.colors.TEXT_PRIMARY} />
                          <Text style={businessUI.secondaryButtonText}>Availability</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                )}
              {isOwner && !isCustomerView && (
                <TouchableOpacity
                  accessibilityRole="button"
                  style={[businessUI.secondaryButton, { marginTop: 10, alignSelf: 'flex-start' }]}
                  onPress={() => router.push({ pathname: '/business-orders/[businessId]', params: { businessId: business.id } } as any)}
                >
                  <Ionicons name="receipt-outline" size={17} color={theme.colors.TEXT_PRIMARY} />
                  <Text style={businessUI.secondaryButtonText}>Business Orders</Text>
                </TouchableOpacity>
              )}
              <View style={sStylesheet.tabsWrap}>
                {(
                  [
                    ...(shouldShowBusinessCatalog(business.mode, catalogItems.length, catalogError)
                      ? ['catalog']
                      : []),
                    ...(business.mode === 'service' || business.mode === 'both' ? ['services'] : []),
                    'reviews',
                    ...(isOwner && !isCustomerView ? ['analytics'] : []),
                  ] as Tab[]
                ).map((t) => (
                  <TouchableOpacity
                    key={t}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: activeTab === t }}
                    onPress={() => setActiveTab(t)}
                    style={sStylesheet.tabBtn}
                  >
                    <Text
                      style={[
                        sStylesheet.tabTxt,
                        {
                          color:
                            activeTab === t ? theme.colors.TEXT_PRIMARY : theme.colors.TEXT_SECONDARY,
                          fontFamily: activeTab === t ? 'Outfit-Bold' : 'Outfit-Medium',
                        },
                      ]}
                    >
                      {t === 'catalog' ? 'Products' : t === 'analytics' ? 'Insights' : t}
                    </Text>
                    {activeTab === t && <View style={sStylesheet.tabIndicator} />}
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* Tab Content */}
            {activeTab === 'catalog' && (
              <View style={[sStylesheet.tabContentPad, { paddingBottom: 0 }]}>
                {isOwner && viewAsCustomer && (
                  <View style={sStylesheet.customerWarningBox}>
                    <Ionicons name="cube" size={14} color={theme.colors.ACTION} />
                    <Text style={sStylesheet.customerWarningTxt}>
                      Viewing as customer — this is how your storefront appears
                    </Text>
                  </View>
                )}
                <View style={[businessUI.sectionHeader, { marginBottom: 16 }]}>
                  <Text style={businessUI.sectionTitle}>The collection</Text>
                  <Text style={businessUI.sectionHint}>{catalogItems.length} products</Text>
                </View>
                {catalogLoading && (
                  <ActivityIndicator accessibilityLabel="Loading products" color={theme.colors.ACTION} />
                )}
                {catalogError && (
                  <View style={[businessUI.notice, { marginBottom: 16 }]}>
                    <Text style={businessUI.noticeText}>
                      Products couldn’t refresh. Please try again.
                    </Text>
                    <TouchableOpacity
                      accessibilityRole="button"
                      style={businessUI.secondaryButton}
                      onPress={() => void fetchCatalog()}
                    >
                      <Text style={businessUI.secondaryButtonText}>Try again</Text>
                    </TouchableOpacity>
                  </View>
                )}
                {catalogItems.length === 0 && viewAsCustomer && !catalogLoading && !catalogError && (
                  <View style={businessUI.empty}>
                    <Ionicons name="bag-outline" size={34} color={theme.colors.TEXT_SECONDARY} />
                    <Text style={businessUI.emptyTitle}>A little more to discover soon</Text>
                    <Text style={businessUI.emptyText}>
                      No products have been listed yet. Message this business to ask what’s available.
                    </Text>
                  </View>
                )}
              </View>
            )}
          </>
        }
        renderItem={({ item, index }) => (
          // Two equal cells per row: 20pt page margin outside, 14pt gutter between.
          <View
            style={
              index % 2 === 0 ? { paddingLeft: 20, paddingRight: 7 } : { paddingLeft: 7, paddingRight: 20 }
            }
          >
            {item.id === ADD_ITEM_ROW ? (
              <TouchableOpacity
                onPress={() =>
                  router.push(
                    `/businesses/create-catalog-item?business_id=${business.id}` as any
                  )
                }
                style={[sStylesheet.addItemCard, { width: '100%' }]}
              >
                <View style={sStylesheet.addItemIconBox}>
                  <Ionicons name="add" size={18} color={theme.colors.ACTION} />
                </View>
                <Text style={sStylesheet.addItemTxt}>Add Item</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                onPress={() => setCatalogSheet(item)}
                style={[sStylesheet.catalogCard, { width: '100%' }]}
                activeOpacity={0.8}
              >
                <View style={sStylesheet.catalogImgBox}>
                  <BusinessImage
                    uri={item.images?.[0]}
                    style={sStylesheet.catalogImg}
                    contentFit="cover"
                  />
                  {!isCatalogItemAvailable(item) && (
                    <View style={sStylesheet.outOfStockOverlay}>
                      <Text style={sStylesheet.outOfStockOverlayTxt}>OUT OF STOCK</Text>
                    </View>
                  )}
                  {!viewAsCustomer && (
                    <View style={sStylesheet.stockBadge}>
                      <Text
                        style={[
                          sStylesheet.stockBadgeTxt,
                          {
                            color: isCatalogItemAvailable(item) ? theme.colors.G : '#ef4444',
                          },
                        ]}
                      >
                        {isCatalogItemAvailable(item) ? 'In Stock' : 'Sold Out'}
                      </Text>
                    </View>
                  )}
                </View>
                <View style={sStylesheet.catalogInfo}>
                  <Text style={sStylesheet.catalogTitle} numberOfLines={2}>
                    {item.title}
                  </Text>
                  <Text style={sStylesheet.catalogPrice}>₦{item.price.toLocaleString()}</Text>
                </View>
              </TouchableOpacity>
            )}
          </View>
        )}
        ListFooterComponent={
          activeTab === 'catalog' ? (
            <View style={{ height: 22 }} />
          ) : (
            <View style={sStylesheet.tabContentPad}>
              {activeTab === 'services' && (
                <View style={businessUI.section}>
                  <Text style={businessUI.sectionTitle}>Make time for what you need</Text>
                  <Text style={businessUI.subtitle}>
                    Choose a service to see available times and request a booking.
                  </Text>
                  {servicesLoading ? (
                    <ActivityIndicator color={theme.colors.ACTION} accessibilityLabel="Loading services" />
                  ) : servicesError ? (
                    <View style={businessUI.notice}>
                      <Text style={businessUI.noticeText}>
                        Services couldn’t load. Please try again.
                      </Text>
                      <TouchableOpacity
                        accessibilityRole="button"
                        style={businessUI.secondaryButton}
                        onPress={() => void refreshServices()}
                      >
                        <Text style={businessUI.secondaryButtonText}>Try again</Text>
                      </TouchableOpacity>
                    </View>
                  ) : offerings.length === 0 ? (
                    <View style={businessUI.empty}>
                      <Ionicons name="calendar-outline" size={32} color={theme.colors.TEXT_SECONDARY} />
                      <Text style={businessUI.emptyTitle}>Services coming soon</Text>
                      <Text style={businessUI.emptyText}>
                        This business hasn’t listed any services yet. Message them to ask what’s
                        available.
                      </Text>
                    </View>
                  ) : (
                    offerings.map((offering) => (
                      <View key={offering.id} style={businessUI.card}>
                        <View style={businessUI.sectionHeader}>
                          <Text style={[businessUI.sectionTitle, { flex: 1 }]}>{offering.name}</Text>
                          <Ionicons
                            name="calendar-outline"
                            size={22}
                            color={theme.colors.TEXT_SECONDARY}
                          />
                        </View>
                        {!!offering.description && (
                          <Text style={businessUI.muted}>{offering.description}</Text>
                        )}
                        <View style={businessUI.row}>
                          <Text style={businessUI.label}>{offering.duration_minutes} min</Text>
                          <Text style={businessUI.muted}>
                            {offering.price === undefined || offering.price === null
                              ? 'Ask for pricing'
                              : `${offering.price_is_from ? 'From ' : ''}₦${offering.price.toLocaleString()}`}
                          </Text>
                        </View>
                        {viewAsCustomer && (
                          <TouchableOpacity
                            accessibilityRole="button"
                            accessibilityLabel={`Book ${offering.name}`}
                            style={businessUI.primaryButton}
                            onPress={() =>
                              router.push(
                                `/bookings/create?businessId=${business.id}&serviceId=${offering.id}` as any
                              )
                            }
                          >
                            <Text style={businessUI.primaryButtonText}>Choose a time</Text>
                            <Ionicons name="arrow-forward" size={18} color="#102110" />
                          </TouchableOpacity>
                        )}
                      </View>
                    ))
                  )}
                </View>
              )}
              {activeTab === 'reviews' && (
                <View>
                  {reviews.length === 0 && (
                    <View style={businessUI.empty}>
                      <Ionicons
                        name="chatbox-ellipses-outline"
                        size={34}
                        color={theme.colors.TEXT_SECONDARY}
                      />
                      <Text style={businessUI.emptyTitle}>Every business starts somewhere</Text>
                      <Text style={businessUI.emptyText}>No reviews have been shared yet.</Text>
                    </View>
                  )}
                  <View style={sStylesheet.ratingHeader}>
                    <Text style={sStylesheet.ratingBigNum}>
                      {getBusinessRating(business.rating, business.review_count)
                        ? business.rating?.toFixed(1)
                        : '—'}
                    </Text>
                    <View>
                      <View style={sStylesheet.ratingStars}>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Ionicons
                            key={n}
                            name={n <= (business.rating || 0) ? 'star' : 'star-outline'}
                            size={16}
                            color="#FFB648"
                          />
                        ))}
                      </View>
                      <Text style={sStylesheet.ratingBasedOn}>
                        Based on {business.review_count || 0} reviews
                      </Text>
                    </View>
                  </View>

                  {reviews.map((r) => {
                    return (
                      <View key={r.id} style={sStylesheet.reviewItem}>
                        <Avatar
                          url={r.users?.avatar_url}
                          name={r.users?.name}
                          style={sStylesheet.reviewAvatar}
                        />
                        <View style={sStylesheet.reviewBody}>
                          <View style={sStylesheet.reviewNameRow}>
                            <Text style={sStylesheet.reviewName}>{r.users?.name || 'Anonymous'}</Text>
                            <Text style={sStylesheet.reviewDate}>
                              {r.created_at && !Number.isNaN(Date.parse(r.created_at))
                                ? new Date(r.created_at).toLocaleDateString(undefined, {
                                    day: 'numeric',
                                    month: 'short',
                                  })
                                : ''}
                            </Text>
                          </View>
                          <View style={sStylesheet.reviewStarsRow}>
                            {[1, 2, 3, 4, 5].map((n) => (
                              <Ionicons
                                key={n}
                                name={n <= r.rating ? 'star' : 'star-outline'}
                                size={11}
                                color="#FFB648"
                              />
                            ))}
                          </View>
                          <Text style={sStylesheet.reviewText}>{r.comment}</Text>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}

              {activeTab === 'analytics' && isOwner && !isCustomerView && (
                <View style={{ gap: 12 }}>
                  {[
                    { l: 'Total Catalog Items', v: catalogItems.length.toString(), icon: '📦' },
                    {
                      l: 'Total Units in Stock',
                      v: catalogItems.reduce((acc, item) => acc + (item.quantity || 0), 0).toString(),
                      icon: '🛒',
                    },
                    {
                      l: 'Profile Views',
                      v: ((business as any).view_count || 0).toLocaleString(),
                      icon: '👁️',
                    },
                    { l: 'Inquiries Received', v: inquiriesCount.toString(), icon: '💬' },
                    { l: 'Average Rating', v: `${business.rating?.toFixed(1) || '0'} ★`, icon: '⭐' },
                  ].map((sItem) => {
                    return (
                      <View key={sItem.l} style={sStylesheet.analyticsCard}>
                        <View style={sStylesheet.analyticsIconBox}>
                          <Text style={{ fontSize: 20 }}>{sItem.icon}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={sStylesheet.analyticsLabel}>{sItem.l}</Text>
                          <Text style={sStylesheet.analyticsValue}>{sItem.v}</Text>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          )
        }
      />
    </View>
  );
}
