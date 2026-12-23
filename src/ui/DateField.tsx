import React, { useState } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme/useTheme';
import { daysAgoKey, todayKey } from '../domain/dates';
import { monthLabel, shiftMonth } from '../domain/pool';
import { Btn, IconBtn, Row, Txt } from './kit';

const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const dateLabel = (key: string): string => {
  if (key === todayKey()) return 'Today';
  if (key === daysAgoKey(1)) return 'Yesterday';
  const [y, m, d] = key.split('-').map(Number);
  return m ? `${d} ${SHORT[m - 1]} ${y}` : key;
};

/** Shows the chosen date; tapping it opens a month calendar right below. Future days are disabled. */
export const DateField: React.FC<{ value: string; onChange: (date: string) => void }> = ({ value, onChange }) => {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(value.slice(0, 7));
  const today = todayKey();
  const [y, m] = month.split('-').map(Number);
  const blanks = (new Date(y, m - 1, 1).getDay() + 6) % 7; // week starts on Monday
  const days = new Date(y, m, 0).getDate();

  return (
    <View>
      <Btn small kind="outline" icon="calendar" title={dateLabel(value)} style={s.button}
        onPress={() => { setMonth(value.slice(0, 7)); setOpen(o => !o); }} />
      {open && (
        <View style={[s.box, { borderColor: colors.border }]}>
          <Row>
            <IconBtn icon="left" label="Previous month" onPress={() => setMonth(shiftMonth(month, -1))} />
            <Txt bold style={s.title}>{monthLabel(month)}</Txt>
            <IconBtn icon="right" label="Next month" disabled={month >= today.slice(0, 7)} onPress={() => setMonth(shiftMonth(month, 1))} />
          </Row>
          <View style={s.grid}>
            {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <View key={`h${i}`} style={s.cell}><Txt size={12} tone="soft">{d}</Txt></View>)}
            {Array.from({ length: blanks }, (_, i) => <View key={`b${i}`} style={s.cell} />)}
            {Array.from({ length: days }, (_, i) => {
              const key = `${month}-${String(i + 1).padStart(2, '0')}`;
              const on = key === value;
              return (
                <TouchableOpacity key={key} style={[s.cell, on && { backgroundColor: colors.primaryDark, borderRadius: 12 }, key > today && s.off]}
                  disabled={key > today} onPress={() => { onChange(key); setOpen(false); }}
                  accessibilityRole="button" accessibilityLabel={dateLabel(key)} accessibilityState={{ selected: on }}>
                  <Txt bold={on} style={on ? s.onText : undefined}>{i + 1}</Txt>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}
    </View>
  );
};

const s = StyleSheet.create({
  button: { alignSelf: 'flex-start' },
  box: { borderWidth: 1, borderRadius: 16, padding: 8, marginTop: 8 },
  title: { flex: 1, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: '14.28%', height: 42, alignItems: 'center', justifyContent: 'center' },
  off: { opacity: 0.3 },
  onText: { color: '#FFFFFF' },
});
