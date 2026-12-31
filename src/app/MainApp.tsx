import React, { useEffect, useMemo, useState } from 'react';
import { BackHandler, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import mobileAds, { BannerAd, BannerAdSize } from 'react-native-google-mobile-ads';
import notifee, { EventType } from '@notifee/react-native';
import { useAppState } from '../state/AppStateProvider';
import { useAuth } from '../state/AuthProvider';
import { useTheme } from '../theme/useTheme';
import { ANDROID_BANNER_AD_UNIT_ID } from '../config/ads';
import { openPdfFromNotification } from '../services/openPdf';
import UserProfile from '../screens/UserProfile';
import { useAppMessage } from '../ui/AppMessage';
import { NavContext, type Nav, type TabId } from '../screens/nav';
import HomeScreen from '../screens/HomeScreen';
import ExpensesScreen from '../screens/ExpensesScreen';
import PoolScreen from '../screens/PoolScreen';
import BalancesScreen from '../screens/BalancesScreen';
import BorrowScreen from '../screens/BorrowScreen';
import { AddExpenseSheet } from '../screens/AddExpenseSheet';
import { GroupPage } from '../screens/GroupPage';
import { GuidePage, Tour } from '../screens/GuidePage';
import type { GuideTopic } from '../guide/content';
import { Icon, type IconName } from '../ui/Icon';
import { Btn, FullPage, IconBtn, Txt } from '../ui/kit';
import { useLayout } from '../ui/layout';
import { ScreenSkeleton } from '../ui/Skeleton';

const TABS: { id: TabId; label: string; icon: IconName; Screen: React.ComponentType }[] = [
  { id: 'home', label: 'Home', icon: 'home', Screen: HomeScreen },
  { id: 'expenses', label: 'Expenses', icon: 'receipt', Screen: ExpensesScreen },
  { id: 'pool', label: 'Pool', icon: 'wallet', Screen: PoolScreen },
  { id: 'balances', label: 'Balances', icon: 'scale', Screen: BalancesScreen },
  { id: 'borrow', label: 'Borrow', icon: 'handshake', Screen: BorrowScreen },
];

const AD_HEIGHT = 56;

/** Signed-in app: group header, the active screen, ad banner and the tabs (at the bottom, or on the left on wide screens). */
export default function MainApp() {
  const { colors } = useTheme();
  const { user, logout } = useAuth();
  const { confirm } = useAppMessage();
  const insets = useSafeAreaInsets();
  const { wide, short } = useLayout();
  const { activeTab, handleTabChange, isLoading, sessions, activeSessionId, solo } = useAppState();
  const [adding, setAdding] = useState(false);
  const [groupOpen, setGroupOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [guideTopic, setGuideTopic] = useState<string | null>(null);

  const nav = useMemo<Nav>(() => ({
    goTo: handleTabChange,
    openAddExpense: () => setAdding(true),
    openGroup: () => setGroupOpen(true),
    openProfile: () => setProfileOpen(true),
    openGuide: (topic = '') => setGuideTopic(topic),
  }), [handleTabChange]);

  // For example after joining a friend's group, or deleting the last group.
  useEffect(() => { if (solo) setGroupOpen(false); }, [solo]);

  // Open the exported PDF when its notification is tapped, also when that starts the app.
  useEffect(() => {
    notifee.getInitialNotification().then(n => n && openPdfFromNotification(n)).catch(() => {});
    return notifee.onForegroundEvent(({ type, detail }) => {
      if (type === EventType.PRESS) openPdfFromNotification(detail);
    });
  }, []);

  // Initialize AdMob once
  useEffect(() => {
    mobileAds().initialize().catch(() => {});
  }, []);

  // Android back button returns to Home before leaving the app.
  useEffect(() => {
    if (activeTab === 'home') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleTabChange('home');
      return true;
    });
    return () => sub.remove();
  }, [activeTab, handleTabChange]);

  const handleLogout = async () => {
    if (await confirm({ title: 'Log out?', message: 'Your data stays saved in your account.', confirmLabel: 'Log out', destructive: true })) {
      setProfileOpen(false);
      await logout();
    }
  };

  const openFromGuide = (target: NonNullable<GuideTopic['open']>) => {
    setGuideTopic(null);
    setProfileOpen(false);
    if (target === 'group') setGroupOpen(true);
    else if (target === 'add') setAdding(true);
    else if (target === 'profile') setProfileOpen(true);
    else handleTabChange(target);
  };

  const shownTabs = solo ? TABS.filter(t => t.id !== 'pool' && t.id !== 'balances') : TABS;
  const tab = shownTabs.find(t => t.id === activeTab) ?? TABS[0];
  const firstName = user?.displayName?.trim().split(' ')[0];
  const groupName = sessions.find(x => x.sessionId === activeSessionId)?.sessionName ?? (isLoading ? 'Loading' : 'Your group');

  const tabs = shownTabs.map(t => {
    const on = t.id === tab.id;
    return (
      <TouchableOpacity key={t.id} style={wide ? styles.railTab : styles.tab} onPress={() => handleTabChange(t.id)}
        accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.label}>
        <View style={[styles.tabIcon, { backgroundColor: on ? `${colors.primary}26` : 'transparent' }]}>
          <Icon name={t.icon} color={on ? colors.primary : colors.textSecondary} strokeWidth={on ? 2.3 : 1.8} />
        </View>
        <Txt size={12} bold={on} tone={on ? 'primary' : 'soft'} lines={1}>{t.label}</Txt>
      </TouchableOpacity>
    );
  });

  return (
    <NavContext.Provider value={nav}>
      <View style={[styles.flex, { backgroundColor: colors.background }]}>
        <View style={wide ? styles.row : styles.flex}>
          {wide && (
            <View style={[styles.rail, { backgroundColor: colors.surface, borderRightColor: colors.border }]}>
              <ScrollView contentContainerStyle={[styles.railItems, { paddingBottom: insets.bottom + 8 }]}>{tabs}</ScrollView>
            </View>
          )}
          <View style={styles.flex}>
            <View style={[styles.header, short && styles.shortHeader]}>
              {tab.id === 'home' ? (
                <View style={styles.group}><Txt bold size={21} lines={1}>Hello{firstName ? `, ${firstName}` : ''} 👋</Txt></View>
              ) : solo ? (
                <View style={styles.group}>
                  <Txt size={12} tone="soft">Only you can see this</Txt>
                  <Txt bold size={19} lines={1}>My expenses</Txt>
                </View>
              ) : <TouchableOpacity style={styles.group} onPress={nav.openGroup} accessibilityRole="button" accessibilityLabel={`Group ${groupName}. Change group or friends`}>
                <Txt size={12} tone="soft">Group</Txt>
                <View style={styles.groupRow}>
                  <Txt bold size={19} lines={1} style={styles.groupName}>{groupName}</Txt>
                  <Icon name="down" size={16} color={colors.text} strokeWidth={2.4} />
                </View>
              </TouchableOpacity>}
              <IconBtn icon="help" label="Help for this screen" onPress={() => nav.openGuide(tab.id)} />
              <IconBtn icon="user" label="Profile and settings" onPress={nav.openProfile} />
            </View>

            <View style={[styles.flex, { backgroundColor: colors.background }]}>
              {/* Home stays on screen while its two cards change places. */}
              {tab.id === 'home' ? <HomeScreen />
                : isLoading ? <ScreenSkeleton key={tab.id} tab={tab.id} /> : <tab.Screen key={`${tab.id}-${activeSessionId}`} />}
              {!isLoading && (tab.id === 'home' || tab.id === 'expenses') && (
                <Btn title="Add expense" icon="plus" onPress={nav.openAddExpense} style={[styles.fab, { shadowColor: colors.shadow }]} />
              )}
            </View>

            {/* Kept apart from the tabs so nobody taps the ad by mistake. */}
            {tab.id !== 'balances' && !adding && !profileOpen && <View style={[styles.ad, { backgroundColor: colors.background }, wide && { height: AD_HEIGHT + insets.bottom }]}>
              <BannerAd unitId={ANDROID_BANNER_AD_UNIT_ID} size={BannerAdSize.BANNER} />
            </View>}
          </View>
          {!wide && (
            <View style={[styles.tabs, { backgroundColor: colors.surface, borderTopColor: colors.border, paddingBottom: insets.bottom + 4 }]}>{tabs}</View>
          )}
        </View>

        <AddExpenseSheet visible={adding} onClose={() => setAdding(false)} />
        <GroupPage visible={groupOpen} onClose={() => setGroupOpen(false)} />
        <FullPage visible={profileOpen} title="Profile and settings" onClose={() => setProfileOpen(false)}>
          <UserProfile onOpenGuide={() => { setProfileOpen(false); nav.openGuide(); }} onLogout={handleLogout} />
        </FullPage>
        <GuidePage topic={guideTopic} onClose={() => setGuideTopic(null)} onOpen={openFromGuide} />
        <Tour />
      </View>
    </NavContext.Provider>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flex: 1, flexDirection: 'row' },
  rail: { width: 88, borderRightWidth: StyleSheet.hairlineWidth },
  railItems: { flexGrow: 1, justifyContent: 'center', gap: 4, paddingTop: 8 },
  railTab: { alignItems: 'center', justifyContent: 'center', minHeight: 58 },
  shortHeader: { paddingTop: 2, paddingBottom: 2 },
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 8, paddingTop: 12, paddingBottom: 6 },
  group: { flex: 1, minHeight: 44, justifyContent: 'center' },
  groupRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  groupName: { flexShrink: 1 },
  fab: { position: 'absolute', right: 16, bottom: 16, borderRadius: 26, elevation: 6, shadowOpacity: 0.2, shadowRadius: 6, shadowOffset: { width: 0, height: 3 } },
  // 320x50 is AdMob's smallest banner, so only the space around it can shrink. The height is fixed:
  // if it grew when an ad loads, buttons would move and people would tap the ad by mistake.
  ad: { alignItems: 'center', height: AD_HEIGHT, paddingTop: 2 },
  tabs: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6 },
  tab: { flex: 1, alignItems: 'center', minHeight: 52, justifyContent: 'center' },
  tabIcon: { paddingHorizontal: 16, paddingVertical: 3, borderRadius: 14, overflow: 'hidden' },
});
