import React, { useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, Switch, TouchableOpacity, View } from 'react-native';
import { googleAvailable, googleOnly } from '../native/GoogleLogin';
import { useAuth } from '../state/AuthProvider';
import { useBubbleSettings } from '../state/BubbleProvider';
import { useTheme } from '../theme/useTheme';
import { Icon, type IconName } from '../ui/Icon';
import { Btn, Card, ErrorText, Field, PasswordField, Row, Screen, Sheet, Txt } from '../ui/kit';
import AppearanceSettings from './AppearanceSettings';
import { openPlayListing } from '../ui/UpdateNotice';

const Heading: React.FC<{ children: string }> = ({ children }) => <Txt bold size={17} style={s.heading}>{children}</Txt>;

/** One setting: icon tile, title, short text, and a control or arrow on the right. */
const Setting: React.FC<{
  icon: IconName; title: string; text: string; divider?: boolean; danger?: boolean; right?: React.ReactNode; onPress?: () => void;
}> = ({ icon, title, text, divider, danger, right, onPress }) => {
  const { colors, isDarkMode } = useTheme();
  const tint = danger ? (isDarkMode ? colors.error : '#DC2626') : colors.primary;
  const row = (
    <Row divider={divider}>
      <View style={[s.tile, { backgroundColor: `${tint}1F` }]}><Icon name={icon} color={tint} /></View>
      <View style={s.flex}>
        <Txt bold size={16} tone={danger ? 'error' : 'normal'}>{title}</Txt>
        <Txt tone="soft" size={13}>{text}</Txt>
      </View>
      {right ?? <Icon name="right" size={18} color={colors.textTertiary} />}
    </Row>
  );
  return onPress
    ? <TouchableOpacity onPress={onPress} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={title}>{row}</TouchableOpacity>
    : row;
};

const UserProfile: React.FC<{ onOpenGuide: () => void; onLogout: () => void }> = ({ onOpenGuide, onLogout }) => {
  const { user, updateProfile, deleteAccount, linkGoogle } = useAuth();
  const { colors } = useTheme();
  const bubble = useBubbleSettings();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const [linking, setLinking] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  if (!user) return null;
  const verifyGoogle = googleOnly(user);
  const linked = user.providerData?.some(p => p.providerId === 'google.com');
  const connect = async () => {
    if (linking) return;
    setLinking(true);
    setLinkError(await linkGoogle());
    setLinking(false);
  };
  const shownName = user.displayName?.trim() || 'Add your name';

  const openEdit = () => {
    setName(user.displayName ?? '');
    setNameError(null);
    setEditing(true);
  };

  const save = async () => {
    if (!name.trim()) return setNameError('Enter your name.');
    setSaving(true);
    const error = await updateProfile(name.trim());
    setSaving(false);
    setNameError(error);
    if (!error) setEditing(false);
  };

  const openDelete = () => { setPassword(''); setDeleteError(null); setDeleting(true); };

  const remove = async () => {
    if (!verifyGoogle && !password) return setDeleteError('Enter your password.');
    setChecking(true);
    const error = await deleteAccount(password);
    setChecking(false);
    setDeleteError(error);
  };

  return (
    <>
      <Screen>
        <View style={[s.hero, { backgroundColor: colors.primaryDark }]}>
          <View style={[s.bubble, s.bubbleTop]} />
          <View style={[s.bubble, s.bubbleBottom]} />
          <View style={s.avatar}>
            <Txt bold size={28} style={s.white}>{(user.displayName?.trim() || user.email || '?').charAt(0).toUpperCase()}</Txt>
          </View>
          <View style={s.flex}>
            <Txt bold size={21} lines={1} style={s.white}>{shownName}</Txt>
            <Txt size={14} lines={1} style={s.white}>{user.email}</Txt>
          </View>
          <TouchableOpacity style={s.edit} onPress={openEdit} accessibilityRole="button" accessibilityLabel="Edit name">
            <Icon name="edit" size={20} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        <Heading>Appearance</Heading>
        <AppearanceSettings />

        <Heading>Tools and help</Heading>
        <Card>
          {bubble.isSupported && <>
            <Setting icon="bubble" title="Floating bubble" text="Add an expense from any screen. Drag it to the bottom to hide it."
              right={bubble.isLoading ? <ActivityIndicator size="small" color={colors.primary} /> : (
                <Switch
                  value={bubble.bubbleEnabled}
                  onValueChange={bubble.onToggle}
                  trackColor={{ false: colors.border, true: `${colors.primary}80` }}
                  thumbColor={bubble.bubbleEnabled ? colors.primary : '#F8FAFC'}
                  accessibilityLabel="Floating bubble"
                />
              )} />
            {bubble.bubbleEnabled && bubble.batteryRestricted && (
              <View style={[s.tip, { backgroundColor: `${colors.warning}1F` }]}>
                <Row style={s.tipRow}>
                  <Icon name="bolt" size={20} color={colors.warning} />
                  <Txt size={13} style={s.flex}>Your phone may close the bubble. In App settings, open Battery and choose Unrestricted.</Txt>
                </Row>
                <Btn small kind="outline" title="Open App settings" onPress={bubble.openBatterySettings} />
              </View>
            )}
          </>}
          <Setting divider={bubble.isSupported} icon="help" title="Guide" text="How each part of the app works" onPress={onOpenGuide} />
          <Setting divider icon="download" title="Check for updates" text="Open Bill Buddy on Google Play" onPress={openPlayListing} />
        </Card>


        <Heading>Account</Heading>
        <Card>
          {googleAvailable && <>
            <Setting icon="mail" title={linked ? 'Google linked' : 'Link Google'}
              text={linked ? user.email ?? '' : 'Use the same email to keep all your expenses.'}
              onPress={linked ? undefined : connect}
              right={linking ? <ActivityIndicator /> : linked ? <Icon name="check" color={colors.primary} /> : undefined} />
            <ErrorText text={linkError} />
          </>}
          <Setting divider={googleAvailable} icon="logout" title="Log out" text="Your data stays saved in your account" onPress={onLogout} />
          <Setting divider danger icon="trash" title="Delete my account" text="Deletes your account and all its data" onPress={openDelete} />
        </Card>
      </Screen>

      <Sheet visible={editing} title="Edit name" onClose={() => setEditing(false)}
        footer={<><ErrorText text={nameError} /><Btn title="Save" busy={saving} onPress={save} /></>}>
        <Field label="Your name" placeholder="Your name" value={name} autoFocus maxLength={40} autoCapitalize="words"
          onChangeText={t => { setName(t); setNameError(null); }} onSubmitEditing={save} />
      </Sheet>

      <Sheet visible={deleting} title="Delete your account?" onClose={() => !checking && setDeleting(false)}
        footer={<><ErrorText text={deleteError} /><Btn kind="danger" icon="trash" title="Delete forever" busy={checking} onPress={remove} /></>}>
        <Txt tone="soft">Your sign-in will be deleted first. After verification, your groups, expenses, pool and loans will be permanently removed. Friends will lose access to those groups. Records in groups owned by others stay there. You cannot undo this.</Txt>
        <Btn small kind="outline" title="Request deletion by email" onPress={() =>
          Linking.openURL('mailto:billbuddy87@gmail.com?subject=Account%20and%20Data%20Deletion')
            .catch(() => setDeleteError('Email billbuddy87@gmail.com from your registered address.'))} />
        {verifyGoogle ? <Txt bold>After tapping Delete forever, choose {user.email} to confirm deletion with Google.</Txt> :
          <PasswordField label="Enter your password to confirm" placeholder="Password" value={password}
          onChangeText={t => { setPassword(t); setDeleteError(null); }} />}
      </Sheet>
    </>
  );
};

const s = StyleSheet.create({
  flex: { flex: 1 },
  white: { color: '#FFFFFF' },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 24, padding: 20, minHeight: 116, overflow: 'hidden' },
  bubble: { position: 'absolute', backgroundColor: 'rgba(255,255,255,0.09)' },
  bubbleTop: { width: 170, height: 170, borderRadius: 85, top: -80, right: -40 },
  bubbleBottom: { width: 130, height: 130, borderRadius: 65, bottom: -80, right: 80 },
  avatar: { width: 64, height: 64, borderRadius: 32, borderWidth: 2, borderColor: 'rgba(255,255,255,0.65)', backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  edit: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' },
  heading: { marginTop: 10 },
  tile: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  tip: { marginTop: 12, borderRadius: 14, padding: 12, gap: 10 },
  tipRow: { alignItems: 'flex-start' },
});

export default UserProfile;
