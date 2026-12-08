import React, { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import * as Haptics from 'expo-haptics';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Feather, Ionicons } from '@expo/vector-icons';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { api } from '../../lib/network/api';
import {
  pendingTotal,
  toolsFor,
  type AdminCounts,
  type AdminTab,
  type AdminTool,
} from '../../lib/admin/admin-sections';

const ADMIN_WEB_URL = 'https://app.yrdly.ng';

/**
 * The one Admin home: every queue and tool behind two tabs, with live counts so staff
 * see what is waiting before they open anything.
 */
export default function AdminDashboardScreen() {
  const router = useRouter();
  const { theme } = useUnistyles();
  const [tab, setTab] = useState<AdminTab>('queues');
  const [counts, setCounts] = useState<AdminCounts>({});
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api.get<{ counts: AdminCounts }>('/api/admin/overview');
      setCounts(data?.counts || {});
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoaded(true);
      setRefreshing(false);
    }
  }, []);

  // Recount on every return, so a queue you just cleared drops its number.
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const total = pendingTotal(counts);
  const headline = !loaded
    ? 'Checking the queues…'
    : failed && !Object.keys(counts).length
      ? 'Admin dashboard'
      : total === 0
        ? 'All clear'
        : `${total} ${total === 1 ? 'item needs' : 'items need'} a look`;

  const open = async (tool: AdminTool) => {
    void Haptics.selectionAsync().catch(() => {});
    if (tool.route) {
      router.push(tool.route as any);
      return;
    }
    try {
      await WebBrowser.openBrowserAsync(ADMIN_WEB_URL + tool.webPath);
    } catch {
      Alert.alert('Unable to open admin tool', 'Please try again or open app.yrdly.ng in your browser.');
    }
  };

  const switchTab = (next: AdminTab) => {
    if (next === tab) return;
    void Haptics.selectionAsync().catch(() => {});
    setTab(next);
  };

  const tools = toolsFor(tab, counts);

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconButton} accessibilityRole="button" accessibilityLabel="Go back">
          <Ionicons name="chevron-back" size={20} color={theme.colors.TEXT_PRIMARY} />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Feather name="shield" size={16} color={theme.colors.ACTION} />
          <Text style={styles.headerTitle}>Admin</Text>
        </View>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} tintColor={theme.colors.ACTION} />}
      >
        <Text style={styles.title}>{headline}</Text>
        <Text style={styles.subtitle}>
          {failed
            ? 'Live counts could not load. Open a queue to see its items.'
            : 'Busiest queues first. Pull down to recount.'}
        </Text>

        <View style={styles.segment} accessibilityRole="tablist">
          {(['queues', 'content'] as AdminTab[]).map((key) => {
            const active = key === tab;
            return (
              <TouchableOpacity
                key={key}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => switchTab(key)}
                style={active ? [styles.segmentItem, styles.segmentActive] : styles.segmentItem}
              >
                <Text style={active ? [styles.segmentText, styles.segmentTextActive] : styles.segmentText}>
                  {key === 'queues' ? 'Queues' : 'Content'}
                </Text>
                {key === 'queues' && total > 0 && (
                  <View style={active ? [styles.segmentBadge, styles.segmentBadgeActive] : styles.segmentBadge}>
                    <Text style={active ? [styles.segmentBadgeText, { color: theme.colors.ACTION_FILL }] : styles.segmentBadgeText}>{total > 99 ? '99+' : total}</Text>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </View>

        {tab === 'queues' ? (
          <View style={styles.grid}>
            {tools.map((tool) => {
              const n = tool.countKey ? counts[tool.countKey] : undefined;
              const busy = typeof n === 'number' && n > 0;
              return (
                <TouchableOpacity
                  key={tool.key}
                  style={busy ? [styles.card, styles.cardBusy] : styles.card}
                  activeOpacity={0.8}
                  onPress={() => void open(tool)}
                  accessibilityRole="button"
                  accessibilityLabel={busy ? `${tool.title}, ${n} waiting` : tool.title}
                >
                  <View style={styles.cardTop}>
                    <Feather name={tool.icon as any} size={18} color={busy ? theme.colors.ACTION : theme.colors.MUTED} />
                    <Feather name={tool.webPath ? 'external-link' : 'arrow-up-right'} size={14} color={theme.colors.LABEL} />
                  </View>
                  {busy ? (
                    <Text style={styles.cardCount}>{n}</Text>
                  ) : n === 0 ? (
                    <View style={styles.clearRow}>
                      <Feather name="check-circle" size={13} color={theme.colors.MUTED} />
                      <Text style={styles.clearText}>Clear</Text>
                    </View>
                  ) : (
                    <Text style={styles.clearText}>{loaded ? 'Open queue' : ' '}</Text>
                  )}
                  <Text style={styles.cardTitle}>{tool.title}</Text>
                  <Text style={styles.cardDescription} numberOfLines={2}>{tool.description}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : (
          <View style={styles.list}>
            {tools.map((tool, index) => (
              <React.Fragment key={tool.key}>
                {index > 0 && <View style={styles.divider} />}
                <TouchableOpacity style={styles.row} onPress={() => void open(tool)} accessibilityRole="button" accessibilityLabel={tool.title}>
                  <View style={styles.rowIcon}>
                    <Feather name={tool.icon as any} size={18} color={theme.colors.ACTION} />
                  </View>
                  <View style={styles.rowCopy}>
                    <Text style={styles.rowTitle}>{tool.title}</Text>
                    <Text style={styles.rowDescription}>{tool.description}</Text>
                  </View>
                  <Feather name={tool.webPath ? 'external-link' : 'chevron-right'} size={17} color={theme.colors.LABEL} />
                </TouchableOpacity>
              </React.Fragment>
            ))}
          </View>
        )}

        <View style={styles.notice}>
          <Text style={styles.noticeTitle}>Every action is checked and logged</Text>
          <Text style={styles.noticeText}>
            These tools use your YRDLY session. The server verifies admin access for every operation, and
            cash giveaway transfers need a second administrator to confirm.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, backgroundColor: theme.colors.DARK },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 10 },
  headerCenter: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  iconButton: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.SURFACE },
  headerTitle: { fontFamily: 'Outfit-Bold', fontSize: 18, color: theme.colors.TEXT_PRIMARY },
  content: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 44 },
  title: { fontFamily: 'Outfit-Bold', fontSize: 26, color: theme.colors.TEXT_PRIMARY },
  subtitle: { fontFamily: 'Inter', fontSize: 13, lineHeight: 19, color: theme.colors.MUTED, marginTop: 4 },
  segment: { flexDirection: 'row', marginTop: 18, marginBottom: 14, padding: 4, borderRadius: 14, backgroundColor: theme.colors.SURFACE },
  segmentItem: { flex: 1, height: 38, borderRadius: 11, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  segmentActive: { backgroundColor: theme.colors.ACTION_FILL },
  segmentText: { fontFamily: 'Inter-SemiBold', fontSize: 14, color: theme.colors.LABEL },
  segmentTextActive: { color: '#FFFFFF' },
  segmentBadge: { minWidth: 20, paddingHorizontal: 6, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.ACTION_FILL },
  segmentBadgeActive: { backgroundColor: '#FFFFFF' },
  segmentBadgeText: { fontFamily: 'Inter-SemiBold', fontSize: 11, color: '#FFFFFF' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  card: { width: '48.4%', minHeight: 148, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: theme.colors.LINE, backgroundColor: theme.colors.SURFACE_ALT, justifyContent: 'space-between' },
  cardBusy: { borderColor: 'rgba(130,219,126,0.45)', backgroundColor: 'rgba(130,219,126,0.08)' },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  cardCount: { fontFamily: 'Outfit-Bold', fontSize: 30, lineHeight: 34, color: theme.colors.TEXT_PRIMARY },
  clearRow: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 34 },
  clearText: { fontFamily: 'Inter-SemiBold', fontSize: 13, lineHeight: 34, color: theme.colors.MUTED },
  cardTitle: { fontFamily: 'Inter-SemiBold', fontSize: 14, color: theme.colors.TEXT_PRIMARY },
  cardDescription: { fontFamily: 'Inter', fontSize: 11.5, lineHeight: 16, color: theme.colors.MUTED, marginTop: 2 },
  list: { backgroundColor: theme.colors.SURFACE_ALT, borderWidth: 1, borderColor: theme.colors.LINE, borderRadius: 20, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 15 },
  rowIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.LIME_TINT },
  rowCopy: { flex: 1, paddingHorizontal: 12 },
  rowTitle: { fontFamily: 'Inter-SemiBold', fontSize: 14, color: theme.colors.TEXT_PRIMARY },
  rowDescription: { fontFamily: 'Inter', fontSize: 12, lineHeight: 17, color: theme.colors.MUTED, marginTop: 2 },
  divider: { height: 1, backgroundColor: theme.colors.LINE, marginLeft: 66 },
  notice: { marginTop: 18, padding: 15, borderRadius: 17, borderWidth: 1, borderColor: theme.colors.LINE },
  noticeTitle: { fontFamily: 'Inter-SemiBold', fontSize: 13, color: theme.colors.TEXT_PRIMARY },
  noticeText: { fontFamily: 'Inter', fontSize: 12, lineHeight: 18, color: theme.colors.MUTED, marginTop: 4 },
}));
