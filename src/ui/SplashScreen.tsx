import React from 'react';
import { ActivityIndicator, Image, StatusBar, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Same colour as `splash_background` in android/app/src/main/res/values/colors.xml. */
const BACKGROUND = '#0F172A';
const LOGO = 144; // same size and place as the logo in splash_logo.png, so nothing jumps

/** Continues the Android launch screen while the app checks who is signed in. */
const SplashScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.fill, { top: -insets.top, left: -insets.left, right: -insets.right }]} accessible accessibilityLabel="Bill Buddy is starting">
      <StatusBar barStyle="light-content" />
      <Image source={require('../assets/logo.png')} style={s.logo} fadeDuration={0} />
      <View style={s.below}>
        <Text style={s.name}>Bill Buddy</Text>
        <ActivityIndicator color="#FFFFFF" style={s.spinner} />
      </View>
    </View>
  );
};

const s = StyleSheet.create({
  fill: { position: 'absolute', bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: BACKGROUND },
  logo: { width: LOGO, height: LOGO },
  below: { position: 'absolute', top: '50%', marginTop: LOGO / 2 + 20, alignItems: 'center' },
  name: { color: '#FFFFFF', fontSize: 26, fontWeight: '700' },
  spinner: { marginTop: 20 },
});

export default SplashScreen;
