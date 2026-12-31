import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, TouchableOpacity, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useThemeSettings } from '../theme/ThemeProvider';
import { useTheme } from '../theme/useTheme';
import { formatMoney } from '../domain/money';
import { Icon } from '../ui/Icon';
import { Txt } from '../ui/kit';

const FRIEND = { fill: '#8CCBFF', ink: '#062A4D' };
const ME = { fill: '#3EE0BF', ink: '#053B31' };

const Face: React.FC<{ size: number; fill: string; ink: string }> = ({ size, fill, ink }) => (
  <Svg width={size} height={size} viewBox="0 0 40 40">
    <Circle cx={20} cy={20} r={19} fill={fill} stroke="#FFFFFF" strokeWidth={2} />
    <Circle cx={13.5} cy={16.5} r={2.2} fill={ink} />
    <Circle cx={26.5} cy={16.5} r={2.2} fill={ink} />
    <Path d="M12 23.5q8 9 16 0" fill="none" stroke={ink} strokeWidth={2.6} strokeLinecap="round" />
  </Svg>
);

/** One smiley for "just me", two together for a group. `joined` (0 to 1) moves the friend in from the right. */
const Buddies: React.FC<{ solo: boolean; size: number; joined?: Animated.Value }> = ({ solo, size, joined }) => (
  <View style={s.buddies} accessible={false} importantForAccessibility="no-hide-descendants">
    <View style={s.me}><Face size={size} {...ME} /></View>
    {!solo && (
      <Animated.View style={[{ marginLeft: -size * 0.3 }, joined && {
        opacity: joined, transform: [{ translateX: joined.interpolate({ inputRange: [0, 1], outputRange: [size * 1.2, 0] }) }],
      }]}>
        <Face size={size} {...FRIEND} />
      </Animated.View>
    )}
  </View>
);

export interface WalletCardsProps {
  solo: boolean;
  groupName: string;
  /** Spent this month; null while unknown. */
  soloSpent: number | null;
  groupSpent: number | null;
  /** Above and in place of the amount on the open card. */
  label: string;
  amount: number;
  children?: React.ReactNode;
  onSwitch: () => void;
  onOpenGroup: () => void;
}

/** The user's own expenses and the group's as two cards. Tapping the one behind brings it to the front. */
export const WalletCards: React.FC<WalletCardsProps> = ({ solo, groupName, soloSpent, groupSpent, label, amount, children, onSwitch, onOpenGroup }) => {
  const { colors } = useTheme();
  const { presetId } = useThemeSettings();
  const move = useRef(new Animated.Value(1)).current;
  const joined = useRef(new Animated.Value(1)).current;
  const shown = useRef(solo);
  const still = useRef(false);

  useEffect(() => { AccessibilityInfo.isReduceMotionEnabled?.()?.then(v => { still.current = v; }).catch(() => {}); }, []);

  // Before painting, so the new front card is never seen in its final place first.
  useLayoutEffect(() => {
    if (shown.current === solo) return;
    shown.current = solo;
    if (still.current) return;
    move.setValue(0);
    // Two separate animations: in a group, one stopping early must not stop the other. Alone there is no friend to
    // move, and removing that smiley would end a shared animation with the cards still at the start.
    Animated.timing(move, { toValue: 1, duration: 300, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    if (!solo) {
      joined.setValue(0);
      Animated.spring(joined, { toValue: 1, delay: 160, speed: 14, bounciness: 9, useNativeDriver: true }).start();
    }
    return () => { move.setValue(1); joined.setValue(1); };
  }, [joined, move, solo]);

  const soloColor = presetId === 'teal' ? '#4338CA' : '#0F766E'; // must differ from the group's card
  const front = solo ? soloColor : colors.primaryDark;
  const back = solo ? colors.primaryDark : soloColor;
  const backName = solo ? groupName : 'My expenses';
  const backSpent = solo ? groupSpent : soloSpent;
  const spentText = backSpent === null ? 'Switch' : `Last seen ${formatMoney(backSpent)}`;
  const slide = (from: number, scale: number) => ({
    transform: [
      { translateY: move.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) },
      { scale: move.interpolate({ inputRange: [0, 1], outputRange: [scale, 1] }) },
    ],
  });

  return (
    <View>
      <Animated.View style={[s.back, { backgroundColor: back }, slide(44, 1.05)]}>
        <TouchableOpacity style={s.backRow} onPress={onSwitch} activeOpacity={0.7} accessibilityRole="button"
          accessibilityLabel={`Switch to ${backName}${backSpent !== null ? `, ${spentText} this month` : ''}`}>
          <Buddies solo={!solo} size={26} />
          <Txt bold size={15} lines={1} style={[s.white, s.flex]}>{backName}</Txt>
          <Txt bold size={15} lines={1} style={s.white}>{spentText}</Txt>
        </TouchableOpacity>
      </Animated.View>

      <Animated.View style={[s.front, { backgroundColor: front, shadowColor: colors.shadow }, slide(-44, 0.94)]}>
        <View style={s.top}>
          {solo ? (
            <View style={[s.name, s.flex]}><Txt bold size={18} lines={1} style={s.white}>My expenses</Txt></View>
          ) : (
            <TouchableOpacity style={[s.name, s.flex]} onPress={onOpenGroup} accessibilityRole="button" accessibilityLabel={`Group ${groupName}. Change group or friends`}>
              <Txt bold size={18} lines={1} style={[s.white, s.shrink]}>{groupName}</Txt>
              <Icon name="down" size={16} color="#FFFFFF" strokeWidth={2.4} />
            </TouchableOpacity>
          )}
          <Buddies solo={solo} size={40} joined={joined} />
        </View>
        <View>
          <Txt bold size={34} style={s.white} lines={1}>{formatMoney(amount)}</Txt>
          <Txt size={14} style={s.white}>{label}</Txt>
          {children}
        </View>
      </Animated.View>
    </View>
  );
};

const s = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  white: { color: '#FFFFFF' },
  back: { marginHorizontal: 12, height: 66, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  backRow: { height: 50, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 },
  front: { marginTop: -16, borderRadius: 22, paddingHorizontal: 18, paddingTop: 10, paddingBottom: 16, elevation: 8, shadowOpacity: 0.3, shadowRadius: 8, shadowOffset: { width: 0, height: -2 } },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48 },
  buddies: { flexDirection: 'row', alignItems: 'center' },
  me: { zIndex: 1 },
});
