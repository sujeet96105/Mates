import React, { useEffect, useState, useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import { Text } from './Text';
import { NativeAd, NativeAdView, NativeAsset, NativeAssetType, NativeMediaView, NativeAdEventType } from 'react-native-google-mobile-ads';
import { useTheme } from '../theme/useTheme';

// Props: { adUnitId: string, visible?: boolean }
export default function NativeAdCard({ adUnitId, visible = true }) {
  const { colors } = useTheme();
  const [nativeAd, setNativeAd] = useState(null);
  const [loaded, setLoaded] = useState(false);

  const styles = useMemo(() => StyleSheet.create({
    card: {
      backgroundColor: colors.card,
      borderRadius: 18,
      padding: 16,
      borderWidth: 1,
      borderColor: colors.border,
    },
    sponsored: {
      alignSelf: 'flex-start',
      color: colors.textSecondary,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 6,
      paddingHorizontal: 6,
      marginBottom: 10,
      fontSize: 11,
      fontWeight: '700',
    },
    media: {
      width: '100%',
      maxWidth: 440, // on wide screens it would be taller than a phone held sideways
      alignSelf: 'center',
      borderRadius: 12,
      overflow: 'hidden',
      backgroundColor: colors.surface,
      aspectRatio: 16 / 9,
      marginBottom: 12,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
    },
    textBlock: { flex: 1 },
    headline: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.text,
      marginBottom: 4,
    },
    advertiser: {
      fontSize: 12,
      color: colors.textSecondary,
      fontWeight: '500',
    },
    cta: {
      paddingVertical: 10,
      paddingHorizontal: 16,
      backgroundColor: colors.primaryDark,
      borderRadius: 14,
      overflow: 'hidden',
      color: '#FFFFFF',
      fontWeight: '700',
      fontSize: 14,
    },
  }), [colors]);

  useEffect(() => {
    let isMounted = true;
    let adInstance = null;

    const load = async () => {
      try {
        if (!visible) return;
        setLoaded(false);
        adInstance = await NativeAd.createForAdRequest(adUnitId, {
          requestNonPersonalizedAdsOnly: false,
          mediaAspectRatio: 0, // FLEXIBLE
        });
        if (!isMounted) return;

        // Optional events (paid) - not used for UI, but can be logged
        try { adInstance.addAdEventListener(NativeAdEventType.PAID, () => {}); } catch {}

        setNativeAd(adInstance);
        setLoaded(true);
      } catch (e) {
        setLoaded(false);
      }
    };

    load();
    return () => {
      isMounted = false;
      try { adInstance?.destroy(); } catch {}
      setNativeAd(null);
      setLoaded(false);
    };
  }, [adUnitId, visible]);

  if (!visible || !loaded || !nativeAd) return null;

  // The SDK handles taps on the registered assets, so the button must not be a touchable.
  return (
    <NativeAdView nativeAd={nativeAd}>
      <View style={styles.card}>
        <Text style={styles.sponsored}>Ad</Text>

        {nativeAd.mediaContent ? <NativeMediaView style={styles.media} /> : null}

        <View style={styles.row}>
          <View style={styles.textBlock}>
            <NativeAsset assetType={NativeAssetType.HEADLINE}>
              <Text numberOfLines={2} style={styles.headline}>{nativeAd.headline}</Text>
            </NativeAsset>
            {nativeAd.advertiser ? (
              <NativeAsset assetType={NativeAssetType.ADVERTISER}>
                <Text numberOfLines={1} style={styles.advertiser}>{nativeAd.advertiser}</Text>
              </NativeAsset>
            ) : null}
          </View>
          {nativeAd.callToAction ? (
            <NativeAsset assetType={NativeAssetType.CALL_TO_ACTION}>
              <Text numberOfLines={1} style={styles.cta}>{nativeAd.callToAction}</Text>
            </NativeAsset>
          ) : null}
        </View>
      </View>
    </NativeAdView>
  );
}
