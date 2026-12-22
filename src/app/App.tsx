import React from 'react';
import { StatusBar, StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AppStateProvider } from '../state/AppStateProvider';
import { AuthProvider, useAuth } from '../state/AuthProvider';
import { useTheme } from '../theme/useTheme';
import { AuthContainer } from '../screens/AuthScreens';
import { AppMessageProvider } from '../ui/AppMessage';
import ErrorBoundary from '../ui/ErrorBoundary';
import { BubbleProvider } from '../state/BubbleProvider';
import { ThemeProvider } from '../theme/ThemeProvider';
import { SharingProvider } from '../state/SharingProvider';
import { GroupMoneyProvider } from '../state/GroupMoneyProvider';
import SplashScreen from '../ui/SplashScreen';
import MainApp from './MainApp';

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
            edges={['top', 'left', 'right']}
          >
            <ErrorBoundary>
              <AppMessageProvider>
                <ErrorBoundary>
                  <AuthProvider>
                    <ErrorBoundary>
                      <AppStateProvider>
                        <GroupMoneyProvider>
                          <SharingProvider>
                            <BubbleProvider>
                              <ErrorBoundary>
                                <AppWithAuth />
                              </ErrorBoundary>
                            </BubbleProvider>
                          </SharingProvider>
                        </GroupMoneyProvider>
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
  const { user, isLoading } = useAuth();
  if (isLoading) return <SplashScreen />;
  return user ? <MainApp /> : <AuthContainer />;
}
