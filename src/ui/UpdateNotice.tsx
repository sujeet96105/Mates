import React, { useEffect, useState } from 'react';
import { Alert, AppState, Linking, NativeModules, Platform, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTheme } from '../theme/useTheme';
import { Btn, Card, Row, Txt } from './kit';
import { Icon } from './Icon';

const HOUR = 3600000;
const LATER = 'billbuddy:play-update:later';
const listing = 'https://play.google.com/store/apps/details?id=com.billbuddy.app';
let cached: { version: number; checked: number; ttl: number } | undefined;
let checking: Promise<number> | undefined;
let dismissed: string | undefined;

// Share a check between login and Home. A Play outage must never block startup.
async function checkPlay() {
  const age = cached && Date.now() - cached.checked;
  if (cached && age !== undefined && age >= 0 && age < cached.ttl) return cached.version;
  if (!checking) {
    checking = Promise.resolve().then(async () => {
      try {
        const version: number = await NativeModules.BillBuddyUpdates.availableVersion();
        cached = { version, checked: Date.now(), ttl: 6 * HOUR };
        return version;
      } catch {
        cached = { version: 0, checked: Date.now(), ttl: HOUR / 4 };
        return 0;
      } finally {
        checking = undefined;
      }
    });
  }
  return checking;
}

export async function openPlayListing() {
  try {
    await Linking.openURL(listing);
  } catch {
    Alert.alert('Could not open Google Play', 'Search for Bill Buddy in the Play Store.');
  }
}

export function UpdateNotice() {
  const { colors } = useTheme();
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'android' || !NativeModules.BillBuddyUpdates) return;
    let generation = 0;
    const refresh = async (state: string | null) => {
      const current = ++generation;
      if (state !== 'active') return;
      const code = await checkPlay();
      const saved = code ? await AsyncStorage.getItem(LATER).catch(() => null) : null;
      if (current !== generation) return;
      const [previous, at] = (dismissed ?? saved ?? '').split(':').map(Number);
      const age = Date.now() - at;
      const snoozed = previous === code && age >= 0 && age < 24 * HOUR;
      setVersion(!snoozed && Number.isInteger(code) && code > 0 ? code : 0);
    };
    const subscription = AppState.addEventListener('change', refresh);
    refresh(AppState.currentState);
    return () => { generation++; subscription.remove(); };
  }, []);

  if (!version) return null;
  const later = () => {
    dismissed = version + ':' + Date.now();
    setVersion(0);
    AsyncStorage.setItem(LATER, dismissed).catch(() => {});
  };
  return (
    <Card style={{ borderColor: colors.primary }}>
      <Row>
        <Icon name="download" color={colors.primary} />
        <Txt bold size={17} style={styles.flex}>Update available</Txt>
      </Row>
      <Txt tone="soft" size={14}>A new version of Bill Buddy is ready on Google Play. You can keep using this version.</Txt>
      <Row>
        <Btn small style={styles.flex} kind="outline" title="Later" onPress={later} />
        <Btn small style={styles.flex} title="Update" onPress={openPlayListing} />
      </Row>
    </Card>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 } });
