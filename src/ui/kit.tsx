// Small shared building blocks so every screen looks and behaves the same.
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Dimensions, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, TouchableOpacity, View,
  type StyleProp, type TextInput as TextInputRef, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { Text, TextInput } from './Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/useTheme';
import { Icon, type IconName } from './Icon';
import { isShort, useLayout } from './layout';

type Tone = 'normal' | 'soft' | 'success' | 'error' | 'primary';

export const Txt: React.FC<{
  size?: number; bold?: boolean; tone?: Tone; style?: StyleProp<TextStyle>; lines?: number; children: React.ReactNode;
}> = ({ size = 15, bold, tone = 'normal', style, lines, children }) => {
  const { colors, isDarkMode } = useTheme();
  const color = {
    normal: colors.text,
    soft: colors.textSecondary,
    success: isDarkMode ? colors.success : '#047857',
    error: isDarkMode ? colors.error : '#DC2626',
    primary: isDarkMode ? colors.primaryLight : colors.primaryDark,
  }[tone];
  return (
    <Text numberOfLines={lines} style={[{ color, fontSize: size, lineHeight: Math.round(size * 1.4), fontWeight: bold ? '700' : '400' }, style]}>
      {children}
    </Text>
  );
};

export const Screen: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <ScrollView style={s.flex} contentContainerStyle={s.screen} keyboardShouldPersistTaps="handled">{children}</ScrollView>
);

export const Card: React.FC<{ children: React.ReactNode; onPress?: () => void; style?: StyleProp<ViewStyle>; label?: string }> = ({ children, onPress, style, label }) => {
  const { colors, isDarkMode } = useTheme();
  const box = [s.card, { backgroundColor: colors.card, borderColor: isDarkMode ? colors.borderLight : colors.border }, style];
  return onPress
    ? <TouchableOpacity style={box} onPress={onPress} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={label}>{children}</TouchableOpacity>
    : <View style={box}>{children}</View>;
};

export const Row: React.FC<{ children: React.ReactNode; style?: StyleProp<ViewStyle>; divider?: boolean }> = ({ children, style, divider }) => {
  const { colors } = useTheme();
  return <View style={[s.row, divider && [s.divider, { borderTopColor: colors.border }], style]}>{children}</View>;
};

export const Btn: React.FC<{
  title: string; onPress: () => void; kind?: 'primary' | 'outline' | 'danger'; icon?: IconName;
  busy?: boolean; disabled?: boolean; small?: boolean; style?: StyleProp<ViewStyle>;
}> = ({ title, onPress, kind = 'primary', icon, busy, disabled, small, style }) => {
  const { colors, isDarkMode } = useTheme();
  const danger = isDarkMode ? colors.error : '#DC2626';
  const fg = kind === 'primary' ? '#FFFFFF' : kind === 'danger' ? danger : isDarkMode ? colors.primaryLight : colors.primaryDark;
  return (
    <TouchableOpacity
      style={[
        s.btn, small && s.btnSmall,
        kind === 'primary' ? { backgroundColor: colors.primaryDark, borderColor: colors.primaryDark } : { borderColor: `${fg}66`, backgroundColor: `${fg}12` },
          busy ? s.busy : disabled && s.disabled, style,
      ]}
        onPress={onPress} disabled={busy || disabled} accessibilityState={{ disabled: !!(busy || disabled), busy: !!busy }}
        activeOpacity={0.75} accessibilityRole="button" accessibilityLabel={title}
    >
      {busy ? <ActivityIndicator color={fg} size="small" /> : icon ? <Icon name={icon} size={small ? 16 : 20} color={fg} strokeWidth={2.2} /> : null}
      <Text style={[s.btnText, small && s.btnTextSmall, { color: fg }]} numberOfLines={1}>{title}</Text>
    </TouchableOpacity>
  );
};

export const IconBtn: React.FC<{ icon: IconName; label: string; onPress: () => void; color?: string; disabled?: boolean }> = ({ icon, label, onPress, color, disabled }) => {
  const { colors } = useTheme();
  return (
    <TouchableOpacity style={[s.iconBtn, disabled && s.faded]} onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label}>
      <Icon name={icon} color={color ?? colors.text} />
    </TouchableOpacity>
  );
};

export const Chip: React.FC<{ label: string; selected?: boolean; onPress: () => void; locked?: boolean }> = ({ label, selected, onPress, locked }) => {
  const { colors } = useTheme();
  return (
    <TouchableOpacity
      style={[s.chip, { borderColor: selected ? colors.primaryDark : colors.border, backgroundColor: selected ? colors.primaryDark : colors.surface }]}
      onPress={onPress} disabled={locked} activeOpacity={0.7}
      accessibilityRole="button" accessibilityState={{ selected: !!selected, disabled: !!locked }} accessibilityLabel={label}
    >
      {selected && <Icon name="check" size={14} color="#FFFFFF" strokeWidth={3} />}
      <Text style={[s.chipText, { color: selected ? '#FFFFFF' : colors.text }]} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );
};

export const Chips: React.FC<{ children: React.ReactNode }> = ({ children }) => <View style={s.chips}>{children}</View>;

export const Segments: React.FC<{ items: { id: string; label: string; icon?: IconName }[]; value: string; onChange: (id: string) => void }> = ({ items, value, onChange }) => {
  const { colors } = useTheme();
  return (
    <View style={[s.segments, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      {items.map(i => {
        const on = i.id === value;
        return (
          <TouchableOpacity key={i.id} style={[s.segment, on && { backgroundColor: colors.primaryDark }]} onPress={() => onChange(i.id)}
            accessibilityRole="tab" accessibilityState={{ selected: on }}>
            {i.icon && <Icon name={i.icon} size={17} color={on ? '#FFFFFF' : colors.textSecondary} />}
            <Text numberOfLines={1} style={[s.segmentText, { color: on ? '#FFFFFF' : colors.text }]}>{i.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

export const Avatar: React.FC<{ name: string; size?: number }> = ({ name, size = 38 }) => {
  const { colors, isDarkMode } = useTheme();
  return (
    <View style={[s.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: `${colors.primary}${isDarkMode ? '40' : '22'}` }]}>
      <Txt bold tone="primary" size={Math.round(size * 0.42)}>{name.trim().charAt(0).toUpperCase() || '?'}</Txt>
    </View>
  );
};

/**
 * Focuses the input once the sheet has slid in; Android ignores `autoFocus` while a Modal opens.
 * Not when the phone is held sideways: the keyboard would cover the form before it was seen.
 */
function useDelayedFocus(enabled?: boolean) {
  const ref = useRef<TextInputRef>(null);
  useEffect(() => {
    if (!enabled) return;
    const timer = setTimeout(() => { if (!isShort(Dimensions.get('window').height)) ref.current?.focus(); }, 350);
    return () => clearTimeout(timer);
  }, [enabled]);
  return ref;
}

export const Field: React.FC<TextInputProps & { label?: string; inputRef?: React.RefObject<TextInputRef | null>; right?: React.ReactNode }> = ({ label, style, autoFocus, inputRef, right, ...props }) => {
  const ownRef = useDelayedFocus(autoFocus);
  const { colors } = useTheme();
  return (
    <View>
      {label ? <Label>{label}</Label> : null}
      <View>
        <TextInput
          disableFullscreenUI
          ref={inputRef ?? ownRef}
          placeholderTextColor={colors.textTertiary}
          accessibilityLabel={label ?? props.placeholder}
          {...props}
          style={[s.input, right ? s.inputWithRight : null, { borderColor: colors.border, backgroundColor: colors.backgroundSecondary, color: colors.text }, style]}
        />
        {right ? <View style={s.inputRight}>{right}</View> : null}
      </View>
    </View>
  );
};

export const PasswordField: React.FC<Omit<React.ComponentProps<typeof Field>, 'right' | 'secureTextEntry'>> = props => {
  const [shown, setShown] = useState(false);
  return (
    <Field autoCapitalize="none" autoCorrect={false} autoComplete="current-password" {...props} secureTextEntry={!shown}
      right={<IconBtn icon={shown ? 'eyeOff' : 'eye'} label={shown ? 'Hide password' : 'Show password'} onPress={() => setShown(v => !v)} />} />
  );
};

export const AmountField: React.FC<Omit<TextInputProps, 'style'>> = ({ autoFocus, ...props }) => {
  const ref = useDelayedFocus(autoFocus);
  const { colors } = useTheme();
  return (
    <View style={[s.amount, { backgroundColor: `${colors.primary}18`, borderColor: `${colors.primary}55` }]}>
      <Txt bold tone="primary" size={28}>₹</Txt>
      <TextInput ref={ref} disableFullscreenUI placeholder="0" placeholderTextColor={colors.textTertiary} keyboardType="decimal-pad" accessibilityLabel="Amount in rupees"
        {...props} style={[s.amountInput, { color: colors.text }]} />
    </View>
  );
};

export const Label: React.FC<{ children: React.ReactNode }> = ({ children }) => <Txt bold size={14} tone="soft" style={s.label}>{children}</Txt>;

export const ErrorText: React.FC<{ text: string | null }> = ({ text }) =>
  text ? <Txt tone="error" size={14} bold style={s.error}>{text}</Txt> : null;

export const Empty: React.FC<{ icon: IconName; title: string; text: string; action?: string; onAction?: () => void }> = ({ icon, title, text, action, onAction }) => {
  const { colors } = useTheme();
  return (
    <Card style={s.empty}>
      <Icon name={icon} size={36} color={colors.primary} />
      <Txt bold size={17} style={s.center}>{title}</Txt>
      <Txt tone="soft" style={s.center}>{text}</Txt>
      {action && onAction ? <Btn title={action} onPress={onAction} style={s.emptyBtn} /> : null}
    </Card>
  );
};

/** Bottom sheet for forms. The footer (main button) stays visible above the keyboard, or scrolls along when there is little height. */
export const Sheet: React.FC<{ visible: boolean; title: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode }> = ({ visible, title, onClose, children, footer }) => {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { short } = useLayout();
  const foot = footer ? <View style={short ? s.shortFoot : s.sheetFoot}>{footer}</View> : null;
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={s.flex}>
        <Pressable style={[s.scrim, { backgroundColor: colors.overlay }]} onPress={onClose} accessibilityLabel="Close" />
        <View style={[s.sheetHolder, { paddingLeft: insets.left, paddingRight: insets.right }]} pointerEvents="box-none">
          <View style={[s.sheet, { backgroundColor: colors.card, paddingBottom: Math.max(insets.bottom, 12) }]}>
            <Row style={s.sheetHead}>
              <Txt bold size={19} style={s.flex} lines={1}>{title}</Txt>
              <IconBtn icon="close" label="Close" onPress={onClose} />
            </Row>
            <ScrollView style={s.shrink} contentContainerStyle={s.sheetBody} keyboardShouldPersistTaps="handled">
              {children}
              {short && foot}
            </ScrollView>
            {!short && foot}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

/** Full-screen page opened over the tabs (group, profile, guide). */
export const FullPage: React.FC<{ visible: boolean; title: string; onClose: () => void; right?: React.ReactNode; children: React.ReactNode }> = ({ visible, title, onClose, right, children }) => {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={[s.flex, { backgroundColor: colors.background, paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
        <Row style={[s.pageHead, { borderBottomColor: colors.border }]}>
          <IconBtn icon="left" label="Back" onPress={onClose} />
          <Txt bold size={19} style={s.flex} lines={1}>{title}</Txt>
          {right}
        </Row>
        <View style={[s.flex, { paddingBottom: insets.bottom }]}>{children}</View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const s = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  screen: { padding: 16, paddingBottom: 96, gap: 12, width: '100%', maxWidth: 720, alignSelf: 'center' },
  card: { borderWidth: 1, borderRadius: 18, padding: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12, marginTop: 12 },
  btn: { minHeight: 52, borderRadius: 14, borderWidth: 1, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  btnSmall: { minHeight: 42, borderRadius: 21, paddingHorizontal: 14 },
  btnText: { fontSize: 16, fontWeight: '700', includeFontPadding: false, flexShrink: 1 },
  btnTextSmall: { fontSize: 14 },
  busy: { opacity: 0.7 },
  disabled: { opacity: 0.45 },
  faded: { opacity: 0.3 },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 42, borderRadius: 21, borderWidth: 1, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%' },
  chipText: { fontSize: 14, fontWeight: '600', includeFontPadding: false, flexShrink: 1 },
  segments: { flexDirection: 'row', borderWidth: 1, borderRadius: 14, padding: 4 },
  segment: { flex: 1, flexDirection: 'row', gap: 6, minHeight: 42, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  segmentText: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
  avatar: { alignItems: 'center', justifyContent: 'center' },
  input: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, minHeight: 50, fontSize: 16 },
  inputWithRight: { paddingRight: 52 },
  inputRight: { position: 'absolute', right: 4, top: 0, bottom: 0, justifyContent: 'center' },
  amount: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 18, paddingHorizontal: 18, gap: 8 },
  amountInput: { flex: 1, fontSize: 32, fontWeight: '700', paddingVertical: 10 },
  label: { marginTop: 16, marginBottom: 8 },
  error: { marginBottom: 8, textAlign: 'center' },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 32 },
  emptyBtn: { marginTop: 8, alignSelf: 'stretch' },
  center: { textAlign: 'center' },
  scrim: { ...StyleSheet.absoluteFillObject },
  sheetHolder: { flex: 1, justifyContent: 'flex-end' },
  sheet: { maxHeight: '92%', width: '100%', maxWidth: 600, alignSelf: 'center', borderTopLeftRadius: 26, borderTopRightRadius: 26 },
  sheetHead: { paddingLeft: 20, paddingRight: 8, paddingTop: 10 },
  sheetBody: { paddingHorizontal: 20, paddingBottom: 16, paddingTop: 4 },
  shortFoot: { paddingTop: 16, gap: 10 },
  sheetFoot: { paddingHorizontal: 20, paddingTop: 10, gap: 10 },
  pageHead: { paddingHorizontal: 6, paddingTop: 14, paddingBottom: 8, borderBottomWidth: StyleSheet.hairlineWidth, gap: 4 },
});
