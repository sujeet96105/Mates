import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../theme/useTheme';
import type { TabId } from '../screens/nav';
import { Card, Row, Txt } from './kit';

const s = StyleSheet.create({
  fill: { flex: 1, overflow: 'hidden' },
  screen: { padding: 16, gap: 12, width: '100%', maxWidth: 720, alignSelf: 'center' },
  slow: { textAlign: 'center', paddingHorizontal: 16, paddingTop: 12 },
  line: { marginTop: 12 },
  text: { flex: 1, gap: 8 },
  between: { justifyContent: 'space-between' },
});

/** One grey placeholder block. */
const Bone: React.FC<{ w: DimensionValue; h: number; r?: number; style?: StyleProp<ViewStyle> }> = ({ w, h, r = 8, style }) => {
  const { colors } = useTheme();
  return <View style={[{ width: w, height: h, borderRadius: r, backgroundColor: `${colors.textSecondary}38` }, style]} />;
};

const Line: React.FC<{ round?: boolean }> = ({ round }) => (
  <Row style={s.line}>
    <Bone w={40} h={40} r={round ? 20 : 12} />
    <View style={s.text}><Bone w="60%" h={14} /><Bone w="40%" h={11} /></View>
    <Bone w={56} h={14} />
  </Row>
);

const lines = (n: number, round?: boolean) => Array.from({ length: n }, (_, i) => <Line key={i} round={round} />);

const SHAPES: Record<TabId, React.ReactNode> = {
  home: <>
    <Bone w="50%" h={22} />
    <Bone w="100%" h={104} r={20} />
    <Card><Bone w="45%" h={16} />{lines(3)}</Card>
    <Card>{lines(1)}</Card>
    <Card>{lines(1)}</Card>
  </>,
  expenses: <>
    <Bone w="100%" h={48} r={16} />
    <Bone w="100%" h={50} r={16} />
    <Row style={s.between}><Bone w={120} h={40} r={20} /><Bone w={80} h={18} /></Row>
    {[0, 1, 2, 3].map(i => <Card key={i}><Line /></Card>)}
  </>,
  pool: <>
    <Bone w="100%" h={150} r={20} />
    <Bone w="100%" h={50} r={16} />
    <Card><Bone w="45%" h={16} />{lines(4, true)}</Card>
  </>,
  balances: <>
    <Card><Bone w="40%" h={16} />{lines(3, true)}</Card>
    <Card><Bone w="35%" h={16} />{lines(4, true)}</Card>
  </>,
  borrow: <>
    <Bone w="100%" h={110} r={20} />
    <Bone w="100%" h={50} r={16} />
    <Card>{lines(3, true)}</Card>
  </>,
};

/** The outline of a screen, shown while its data loads. */
export const ScreenSkeleton: React.FC<{ tab: TabId }> = ({ tab }) => {
  const pulse = useRef(new Animated.Value(1)).current;
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 0.45, duration: 700, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
    ]));
    loop.start();
    const timer = setTimeout(() => setSlow(true), 8000);
    return () => { loop.stop(); clearTimeout(timer); };
  }, [pulse]);

  return (
    <View style={s.fill} accessible accessibilityLabel="Loading your data">
      {slow && <Txt tone="soft" size={14} style={s.slow}>This is taking longer than usual. Check your internet connection.</Txt>}
      <Animated.View style={[s.screen, { opacity: pulse }]}>{SHAPES[tab]}</Animated.View>
    </View>
  );
};
