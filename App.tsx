
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { View, Text, Animated } from 'react-native';
import { GestureHandlerRootView, ScrollView as GHScrollView } from 'react-native-gesture-handler';
import {
  StatusBar,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Modal,
  ScrollView,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppStateProvider, useAppState } from './AppStateProvider';
import { AuthProvider, useAuth } from './AuthProvider';
import { useTheme } from './useTheme';
import { ModernButton, ModernCard, ModernHeader, ModernTab, Icons } from './ModernUI';
import mobileAds, { BannerAd, BannerAdSize } from 'react-native-google-mobile-ads';
import { ANDROID_BANNER_AD_UNIT_ID } from './adConfig';
import ExpensesTab from './ExpensesTab';
import RoommatesTab from './RoommatesTab';
import SummaryTab from './SummaryTab';
import FinancialInsightsTab from './FinancialInsightsTab';
import { AuthContainer } from './AuthScreens';
import UserProfile from './UserProfile';
import { shouldRequestStoragePermission, requestStoragePermissionInApp } from './pdfExport_clean';
import notifee, { EventType } from '@notifee/react-native';
import Share from 'react-native-share';
import { AppMessageProvider, useAppMessage } from './AppMessage';
import ErrorBoundary from './ErrorBoundary';
import { BubbleProvider } from './BubbleProvider';
import { ThemeProvider } from './ThemeProvider';
import { createAppStyles } from './App.styles';
import LogoutSvg from './components/icons/LogoutSvg';
// Custom Logout SVG icon using provided path data
const BANNER_AD_UNIT_ID = ANDROID_BANNER_AD_UNIT_ID;

const rootStyles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  container: {
    flex: 1,
  },
});

// Main App component
export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AppRoot />
      </ThemeProvider>
    </ErrorBoundary>
  );
}

function AppRoot() {
  // Follows the user's Appearance choice (Profile) as well as the system setting.
  const { isDarkMode: isDark, colors } = useTheme();
  const backgroundColor = colors.background;

  return (
    <ErrorBoundary>
      <GestureHandlerRootView style={rootStyles.flex}>
        <SafeAreaProvider>
          <StatusBar
            translucent
            backgroundColor="transparent"
            barStyle={isDark ? 'light-content' : 'dark-content'}
          />
          <SafeAreaView
            style={[rootStyles.container, { backgroundColor }]}
            edges={['top']}
          >
            <ErrorBoundary>
              <AppMessageProvider>
                <ErrorBoundary>
                  <AuthProvider>
                    <ErrorBoundary>
                      <AppStateProvider>
                        <BubbleProvider>
                          <ErrorBoundary>
                            <AppWithAuth />
                          </ErrorBoundary>
                        </BubbleProvider>
                      </AppStateProvider>
                    </ErrorBoundary>
                  </AuthProvider>
                </ErrorBoundary>
              </AppMessageProvider>
            </ErrorBoundary>
          </SafeAreaView>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </ErrorBoundary>
  );
}

// Wrapper component that handles auth state
function AppWithAuth() {
  const { user, isLoading: authLoading } = useAuth();
  const { colors } = useTheme();
  
  // Create styles for this component
  const authStyles = StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
      justifyContent: 'center',
      alignItems: 'center'
    },
    loadingText: {
      color: colors.text,
      marginTop: 16,
      fontSize: 16,
      fontWeight: '500'
    }
  });
  
  if (authLoading) {
    return (
      <View style={[authStyles.container, { backgroundColor: colors.primary }]}>
        <ActivityIndicator size="large" color={colors.textOnPrimary} />
        <Text style={[authStyles.loadingText, { color: colors.textOnPrimary }]}>Loading...</Text>
      </View>
    );
  }
  
  // If no user is logged in, show auth screens
  if (!user) {
    return <AuthContainer />;
  }
  
  // If user is logged in, show main app content
  return <MainAppContent />;
}

// Move the rest of your app logic into MainAppContent
function MainAppContent() {
  // Use our centralized theme hook
  const { isDarkMode, colors } = useTheme();
  const { user, logout } = useAuth();
  const { confirm, showMessage } = useAppMessage();
  const insets = useSafeAreaInsets();
  // State variables (from context)
  const {
    activeTab, setActiveTab, handleTabChange, showDatePicker, setShowDatePicker, expenses, setExpenses, newExpense, setNewExpense,
    roommates, setRoommates, newRoommate, setNewRoommate, summaryData, settlements, categories, setCategories,
    isLoading, categoryFilter, setCategoryFilter, dateRange, setDateRange, datePickerType, setDatePickerType,
    showCategoryModal, setShowCategoryModal, newCategoryName, setNewCategoryName, getFilteredExpenses,
    handleAddExpense, handleAddRoommate, handleRemoveExpense, handleRemoveRoommate, handleSplitWithChange,
    openDatePicker, updateDateRange, confirmAddCategory, generateExpenseStats,
    tabsScrollEnabled
  } = useAppState();

  // Local state for date input
  const [tempDateInput, setTempDateInput] = useState('');
  const [showProfileModal, setShowProfileModal] = useState(false);
  // Ref for simultaneous gesture handling in FilterExpander (must be gesture handler ref type)
  const scrollRef = useRef<GHScrollView>(null);
  const { width } = useWindowDimensions();
  const isTablet = width > 768;
  const deviceWidth = width;
  const tabOrder: Array<'expenses' | 'roommates' | 'summary' | 'financialInsights'> = ['expenses', 'roommates', 'summary', 'financialInsights'];

  // Sync scroll position when activeTab changes programmatically
  useEffect(() => {
    const index = tabOrder.indexOf(activeTab as any);
    if (index >= 0 && scrollRef.current) {
      scrollRef.current.scrollTo({ x: index * deviceWidth, animated: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  // Open exported PDF when user taps the notification (foreground and cold start)
  useEffect(() => {
    const unsubscribe = notifee.onForegroundEvent(async ({ type, detail }) => {
      try {
        if (type === EventType.PRESS && detail.pressAction?.id === 'open-pdf') {
          const fp = (detail.notification?.data as any)?.filePath as string | undefined;
          if (fp) {
            try { await Share.open({ url: `file://${fp}` , type: 'application/pdf', showAppsToView: true }); } catch {}
          }
        }
      } catch {}
    });

    (async () => {
      try {
        const initial = await notifee.getInitialNotification();
        if (initial?.pressAction?.id === 'open-pdf') {
          const fp = (initial.notification?.data as any)?.filePath as string | undefined;
          if (fp) {
            try { await Share.open({ url: `file://${fp}`, type: 'application/pdf', showAppsToView: true }); } catch {}
          }
        }
      } catch {}
    })();

    return () => { try { unsubscribe(); } catch {} };
  }, []);

  // Initialize AdMob once
  useEffect(() => {
    mobileAds().initialize().catch(() => {});
  }, []);

  // Check for storage permissions on app launch (like WhatsApp does)
  useEffect(() => {
    const checkStoragePermissionsOnLaunch = async () => {
      try {
        const needsPermission = await shouldRequestStoragePermission();
        if (needsPermission) {
          // Wait a bit for the app to fully load, then show permission request
          setTimeout(async () => {
            const granted = await requestStoragePermissionInApp();
            console.log('Storage permission granted on launch:', granted);
          }, 2000); // 2 second delay like WhatsApp
        }
      } catch (error) {
        console.log('Error checking permissions on launch:', error);
      }
    };

    checkStoragePermissionsOnLaunch();
  }, []);

  // Base background style
  const backgroundStyle = {
    backgroundColor: colors.background,
    flex: 1,
  };

  const styles = useMemo(() => createAppStyles(colors, isDarkMode, isTablet), [colors, isDarkMode, isTablet]);

  if (isLoading) {
    return (
      <View style={[styles.container, styles.loadingContainer]}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={{color: colors.text, marginTop: 16}}>
          Loading your data...
        </Text>
      </View>
    );
  }

  // Removed unused render functions since we now use separate tab components

  // Render the main app content
  const handleLogout = async () => {
    const shouldLogout = await confirm({
      title: 'Logout',
      message: 'Are you sure you want to logout?',
      confirmLabel: 'Logout',
      destructive: true,
    });

    if (shouldLogout) {
      await logout();
    }
  };

  return (
    <View style={backgroundStyle}>
      <View style={styles.header}>
        <View style={styles.headerContent}>
          <View>
            <Text
              style={styles.headerTitle}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
              ellipsizeMode="tail"
            >
              ₹ Bill Buddy
            </Text>
            <Text style={styles.headerSubtitle}>Split bills. Stay buddies.</Text>
            {user && (
              <Text style={styles.welcomeText}>Welcome back, {user.displayName?.split(' ')[0] || 'Friend'}! 👋</Text>
            )}
          </View>
          <View style={styles.headerRight}>
            <TouchableOpacity onPress={handleLogout} style={[styles.profileButton, { marginRight: 8 }]}> 
              <LogoutSvg size={18} color={colors.textOnPrimary} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setShowProfileModal(true)} style={styles.profileButton}>
              <Icons.User />
            </TouchableOpacity>
          </View>
        </View>
      </View>
      <View style={styles.tabBar}>
        {isTablet ? (
          <View style={styles.tabRow}>
            <ModernTab
              title="Expenses"
              isActive={activeTab === 'expenses'}
              onPress={() => handleTabChange('expenses')}
            />
            <ModernTab
              title="Friends"
              isActive={activeTab === 'roommates'}
              onPress={() => handleTabChange('roommates')}
            />
            <ModernTab
              title="Summary"
              isActive={activeTab === 'summary'}
              onPress={() => handleTabChange('summary')}
            />
            <ModernTab
              title="Insights"
              isActive={activeTab === 'financialInsights'}
              onPress={() => handleTabChange('financialInsights')}
            />
          </View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabScrollContent}
          >
            <ModernTab
              title="Expenses"
              isActive={activeTab === 'expenses'}
              onPress={() => handleTabChange('expenses')}
            />
            <ModernTab
              title="Friends"
              isActive={activeTab === 'roommates'}
              onPress={() => handleTabChange('roommates')}
            />
            <ModernTab
              title="Summary"
              isActive={activeTab === 'summary'}
              onPress={() => handleTabChange('summary')}
            />
            <ModernTab
              title="Insights"
              isActive={activeTab === 'financialInsights'}
              onPress={() => handleTabChange('financialInsights')}
            />
          </ScrollView>
        )}
      </View>
      <GHScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        scrollEnabled={tabsScrollEnabled}
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e: any) => {
          const x = e.nativeEvent.contentOffset.x;
          const index = Math.round(x / deviceWidth);
          const nextTab = tabOrder[index];
          if (nextTab && nextTab !== activeTab) {
            handleTabChange(nextTab);
          }
        }}
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1 }}
      >
        <View style={{ width: deviceWidth, flex: 1 }}>
          <ExpensesTab tabScrollSimultaneousRef={scrollRef} />
        </View>
        <View style={{ width: deviceWidth, flex: 1 }}>
          <RoommatesTab />
        </View>
        <View style={{ width: deviceWidth, flex: 1 }}>
          <SummaryTab />
        </View>
        <View style={{ width: deviceWidth, flex: 1 }}>
          <FinancialInsightsTab />
        </View>
      </GHScrollView>
      {/* AdMob banner below tabs */}
      <View
        style={{
          alignItems: 'center',
          backgroundColor: colors.surface,
          paddingBottom: insets.bottom > 0 ? insets.bottom : 0,
        }}
      >
        <BannerAd unitId={BANNER_AD_UNIT_ID} size={BannerAdSize.BANNER} />
      </View>
      <Modal
        animationType="slide"
        transparent={false}
        visible={showProfileModal}
        onRequestClose={() => setShowProfileModal(false)}>
        <SafeAreaView style={{flex:1, backgroundColor: colors.background}}>
          <View style={{flexDirection:'row', alignItems:'center', justifyContent:'space-between', padding: 16, borderBottomWidth:1, borderBottomColor: colors.border, backgroundColor: colors.surface}}>
            <Text style={{fontSize:18, fontWeight:'600', color: colors.text}}>Your Profile</Text>
            <TouchableOpacity onPress={() => setShowProfileModal(false)} style={[styles.logoutButton, {paddingHorizontal:12}]}> 
              <Text style={styles.logoutText}>Close</Text>
            </TouchableOpacity>
          </View>
          <View style={{flex:1}}>
            <UserProfile />
          </View>
        </SafeAreaView>
      </Modal>
      <Modal
        animationType="slide"
        transparent={true}
        visible={showDatePicker}
        onRequestClose={() => {
          setShowDatePicker(false);
          setTempDateInput('');
        }}>
        <View style={styles.modalBackground}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>
              Select {datePickerType === 'start' ? 'Start' : 'End'} Date
            </Text>
            <Text style={styles.label}>Enter date (YYYY-MM-DD):</Text>
            <TextInput
              style={styles.input}
              placeholder="2024-01-01"
              placeholderTextColor={colors.textPlaceholder}
              value={tempDateInput}
              onChangeText={setTempDateInput}
              onFocus={() => {
                const currentValue = datePickerType === 'start' ? dateRange.start : dateRange.end;
                setTempDateInput(currentValue);
              }}
            />
            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.modalButton, styles.cancelButton]}
                onPress={() => {
                  setShowDatePicker(false);
                  setTempDateInput('');
                }}>
                <Text style={[styles.buttonText, styles.cancelButtonText]}>
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, styles.confirmButton]}
                onPress={() => {
                  if (tempDateInput && tempDateInput.match(/^\d{4}-\d{2}-\d{2}$/)) {
                    // Validate that the date is a valid date (not just matching the pattern)
                    const dateObj = new Date(tempDateInput);
                    if (isNaN(dateObj.getTime())) {
                      showMessage({
                        title: 'Invalid date',
                        message: 'Please enter a valid date.',
                        variant: 'warning',
                      });
                      return;
                    }
                    
                    // Validate date range (start date should be before or equal to end date)
                    if (datePickerType === 'start' && new Date(tempDateInput) > new Date(dateRange.end)) {
                      showMessage({
                        title: 'Invalid date range',
                        message: 'Start date cannot be after the end date.',
                        variant: 'warning',
                      });
                      return;
                    } else if (datePickerType === 'end' && new Date(tempDateInput) < new Date(dateRange.start)) {
                      showMessage({
                        title: 'Invalid date range',
                        message: 'End date cannot be before the start date.',
                        variant: 'warning',
                      });
                      return;
                    }
                    
                    updateDateRange(tempDateInput);
                    setShowDatePicker(false);
                    setTempDateInput('');
                  } else {
                    showMessage({
                      title: 'Invalid date',
                      message: 'Please enter the date in YYYY-MM-DD format.',
                      variant: 'warning',
                    });
                  }
                }}>
                <Text style={[styles.buttonText, styles.confirmButtonText]}>
                  Set Date
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
      <Modal
        animationType="slide"
        transparent={true}
        visible={showCategoryModal}
        onRequestClose={() => setShowCategoryModal(false)}>
        <View style={styles.modalBackground}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Add New Category</Text>
            <TextInput
              style={styles.input}
              placeholder="Category Name"
              placeholderTextColor={colors.textPlaceholder}
              value={newCategoryName}
              onChangeText={(text: string) => setNewCategoryName(text)}
            />
            <View style={styles.modalButtons}>
              <TouchableOpacity
                style={[styles.modalButton, styles.cancelButton]}
                onPress={() => setShowCategoryModal(false)}>
                <Text style={[styles.buttonText, styles.cancelButtonText]}>
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, styles.confirmButton]}
                onPress={confirmAddCategory}>
                <Text style={[styles.buttonText, styles.confirmButtonText]}>
                  Add
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
