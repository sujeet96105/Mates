import React, { useEffect, useState } from 'react';
import { Modal, StyleSheet, View, ScrollView } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/useTheme';
import { GUIDE, TOUR, type GuideLang, type GuideTopic } from '../guide/content';
import { useAppState } from '../state/AppStateProvider';
import { useLayout } from '../ui/layout';
import { Icon } from '../ui/Icon';
import { Btn, Card, FullPage, Row, Screen, Segments, Txt } from '../ui/kit';

const LANG_KEY = 'billbuddy:guideLang';
const TOUR_KEY = 'billbuddy:tourSeen:v1';
const LANGS = [{ id: 'en', label: 'English' }, { id: 'hi', label: 'हिन्दी' }];

function useGuideLang(): [GuideLang, (l: string) => void] {
  const [lang, setLang] = useState<GuideLang>('en');
  useEffect(() => { AsyncStorage.getItem(LANG_KEY).then(v => { if (v === 'hi') setLang('hi'); }).catch(() => {}); }, []);
  return [lang, l => { setLang(l as GuideLang); AsyncStorage.setItem(LANG_KEY, l).catch(() => {}); }];
}

export const GuidePage: React.FC<{
  /** null = closed, '' = open with nothing expanded, otherwise the topic to expand. */
  topic: string | null;
  onClose: () => void;
  onOpen: (target: NonNullable<GuideTopic['open']>) => void;
}> = ({ topic, onClose, onOpen }) => {
  const { colors } = useTheme();
  const [lang, setLang] = useGuideLang();
  const [expanded, setExpanded] = useState('');
  useEffect(() => { if (topic !== null) setExpanded(topic); }, [topic]);

  const { solo } = useAppState();
  const guide = solo ? GUIDE.filter(t => !t.shared) : GUIDE;

  // The topic the user asked about comes first, so it is visible without scrolling.
  const topics = topic ? [...guide].sort((a, b) => Number(b.id === topic) - Number(a.id === topic)) : guide;

  return (
    <FullPage visible={topic !== null} title={lang === 'hi' ? 'गाइड' : 'Guide'} onClose={onClose}>
      <Screen>
        <Segments items={LANGS} value={lang} onChange={setLang} />
        {topics.map(t => {
          const text = t[lang];
          const open = expanded === t.id;
          return (
            <Card key={t.id} onPress={() => setExpanded(open ? '' : t.id)}>
              <Row>
                <Icon name={t.icon} color={colors.primary} />
                <Txt bold size={16} style={s.flex}>{text.title}</Txt>
                <Icon name={open ? 'down' : 'right'} size={18} color={colors.textTertiary} />
              </Row>
              <Txt tone="soft" size={14} style={s.top}>{text.what}</Txt>
              {open && <>
                {text.steps.map((step, i) => (
                  <Row key={step} style={s.step}>
                    <View style={[s.number, { backgroundColor: `${colors.primary}22` }]}><Txt bold tone="primary" size={13}>{i + 1}</Txt></View>
                    <Txt style={s.flex}>{step}</Txt>
                  </Row>
                ))}
                {text.note && <View style={[s.note, { backgroundColor: `${colors.primary}14` }]}><Txt size={14}>{text.note}</Txt></View>}
                {t.open && <Btn small title={lang === 'hi' ? 'खोलें' : 'Open'} style={s.open} onPress={() => onOpen(t.open!)} />}
              </>}
            </Card>
          );
        })}
      </Screen>
    </FullPage>
  );
};

/** A few short slides shown once after the first start; can be skipped. */
export const Tour: React.FC = () => {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { short } = useLayout(); // little height: no picture and the buttons side by side, so the text fits
  const [lang, setLang] = useGuideLang();
  const [visible, setVisible] = useState(false);
  const [index, setIndex] = useState(0);

  useEffect(() => { AsyncStorage.getItem(TOUR_KEY).then(v => { if (!v) setVisible(true); }).catch(() => {}); }, []);

  const finish = () => { setVisible(false); AsyncStorage.setItem(TOUR_KEY, '1').catch(() => {}); };
  const slide = TOUR[index];
  const last = index === TOUR.length - 1;
  const hi = lang === 'hi';

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={finish} statusBarTranslucent navigationBarTranslucent>
      <View style={[s.tour, { backgroundColor: colors.background, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16, paddingLeft: insets.left + 24, paddingRight: insets.right + 24 }]}>
        <View style={s.tourBody}>
          <Segments items={LANGS} value={lang} onChange={setLang} />
          <ScrollView style={s.flex} contentContainerStyle={s.slide}>
            {!short && <View style={[s.big, { backgroundColor: `${colors.primary}22` }]}><Icon name={slide.icon} size={64} color={colors.primary} /></View>}
            <Txt bold size={25} style={s.center}>{hi ? slide.hi : slide.en}</Txt>
            <Txt tone="soft" size={17} style={s.center}>{hi ? slide.hiText : slide.enText}</Txt>
            <Row style={s.dots}>
              {TOUR.map((t, i) => <View key={t.en} style={[s.dot, { backgroundColor: i === index ? colors.primary : colors.border }]} />)}
            </Row>
          </ScrollView>
          <View style={[s.buttons, short && s.sideBySide]}>
            <Btn title={last ? (hi ? 'शुरू करें' : 'Get started') : (hi ? 'आगे' : 'Next')} onPress={last ? finish : () => setIndex(index + 1)} style={short && s.flex} />
            {!last && <Btn kind="outline" title={hi ? 'छोड़ें' : 'Skip'} onPress={finish} style={short && s.flex} />}
          </View>
        </View>
      </View>
    </Modal>
  );
};

const s = StyleSheet.create({
  flex: { flex: 1 },
  top: { marginTop: 4 },
  step: { alignItems: 'flex-start', marginTop: 12 },
  number: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  note: { borderRadius: 12, padding: 12, marginTop: 14 },
  open: { marginTop: 14, alignSelf: 'flex-start' },
  tour: { flex: 1 },
  tourBody: { flex: 1, width: '100%', maxWidth: 520, alignSelf: 'center' },
  slide: { flexGrow: 1, paddingVertical: 16, alignItems: 'center', justifyContent: 'center', gap: 16 },
  big: { width: 128, height: 128, borderRadius: 64, alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
  dots: { marginTop: 12 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  buttons: { gap: 10 },
  sideBySide: { flexDirection: 'row-reverse' },
});
