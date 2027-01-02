import React, { useEffect, useRef, useState } from 'react';
import { BackHandler, Image, KeyboardAvoidingView, ScrollView, StyleSheet, TextInput, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isValidEmail, normalizeEmail } from '../data/sharing';
import { googleAvailable } from '../native/GoogleLogin';
import Svg, { Path } from 'react-native-svg';
import { useAuth } from '../state/AuthProvider';
import { useTheme } from '../theme/useTheme';
import { Icon } from '../ui/Icon';
import { useLayout } from '../ui/layout';
import { UpdateNotice } from '../ui/UpdateNotice';
import { Btn, Card, ErrorText, Field, PasswordField, Segments, Txt } from '../ui/kit';

type Mode = 'login' | 'register' | 'forgot' | 'verifySent' | 'resetSent';

const TITLES: Record<Mode, [string, string]> = {
  login: ['Welcome back', 'Log in to see your groups and expenses.'],
  register: ['Create your account', 'Split bills with friends, for free.'],
  forgot: ['Reset password', 'We will email you a link to set a new password.'],
  verifySent: ['Check your email', 'One last step before you can log in.'],
  resetSent: ['Check your email', 'Set a new password, then log in.'],
};

/** Log in, sign up and reset password in one form, so a typed email is kept when switching. */
export const AuthContainer: React.FC = () => {
  const { login, register, googleLogin, resetUserPassword } = useAuth();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { wide } = useLayout();
  const [mode, setMode] = useState<Mode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);

  const go = (next: Mode) => { setError(null); setMode(next); };
  const typed = (set: (v: string) => void) => (v: string) => { set(v); setError(null); };

  useEffect(() => {
    if (mode === 'login') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { go('login'); return true; });
    return () => sub.remove();
  }, [mode]);

  const [choosing, setChoosing] = useState(false);
  const chooseGoogle = async () => {
    if (busy) return;
    setBusy(true);
    setChoosing(true);
    setError(null);
    try {
      setError(await googleLogin());
    } finally {
      setChoosing(false);
      setBusy(false);
    }
  };

  const submit = async () => {
    if (busy) return;
    const mail = normalizeEmail(email);
    if (mode === 'register' && !name.trim()) return setError('Enter your name.');
    if (!isValidEmail(mail)) return setError('Enter a valid email address.');
    if (mode !== 'forgot' && !password) return setError('Enter your password.');
    if (mode === 'register' && password.length < 8) return setError('Use at least 8 characters for the password.');
    setBusy(true);
    setError(null);
    const problem = mode === 'login' ? await login(mail, password)
      : mode === 'register' ? await register(mail, password, name.trim())
      : await resetUserPassword(mail);
    setBusy(false);
    if (problem) return setError(problem);
    if (mode === 'register') go('verifySent');
    if (mode === 'forgot') go('resetSent');
  };

  const [title, subtitle] = TITLES[mode];
  const sent = mode === 'verifySent' || mode === 'resetSent';

  return (
    <KeyboardAvoidingView behavior="padding" style={[s.flex, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={[s.page, wide && s.centred, { paddingBottom: insets.bottom + 24 }]} keyboardShouldPersistTaps="handled">
        {mode === 'login' && <UpdateNotice />}
        <View style={[s.hero, { backgroundColor: colors.primaryDark }]}>
          <View style={[s.bubble, s.bubbleTop]} />
          <View style={[s.bubble, s.bubbleBottom]} />
          <View style={s.brand}>
            <Image source={require('../assets/logo.png')} style={s.logo} fadeDuration={0} />
            <Txt bold size={18} style={s.white}>Bill Buddy</Txt>
          </View>
          <Txt bold size={27} style={s.white}>{title}</Txt>
          <Txt size={15} style={s.white}>{subtitle}</Txt>
        </View>

        {(mode === 'login' || mode === 'register') && (
          <Segments items={[{ id: 'login', label: 'Log in' }, { id: 'register', label: 'Sign up' }]} value={mode} onChange={id => !busy && go(id as Mode)} />
        )}

        <Card>
          {sent ? (
            <View style={s.sent}>
              <View style={[s.mail, { backgroundColor: `${colors.primary}1F` }]}><Icon name="mail" size={34} color={colors.primary} /></View>
              <Txt style={s.center}>
                {mode === 'verifySent' ? 'Open the link we sent to' : 'If this email has an account, we sent a link to'}
              </Txt>
              <Txt bold style={s.center}>{normalizeEmail(email)}</Txt>
              <Txt tone="soft" size={14} style={s.center}>Not there? Look in Spam or Junk.</Txt>
              <Btn title="Go to log in" onPress={() => go('login')} style={s.wide} />
            </View>
          ) : (
            <View style={s.form}>
              {mode === 'register' && (
                <Field label="Your name" placeholder="Your name" value={name} onChangeText={typed(setName)} maxLength={40} autoCapitalize="words"
                  autoComplete="name" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => emailRef.current?.focus()} />
              )}
              <Field label="Email" placeholder="name@gmail.com" inputRef={emailRef} value={email} onChangeText={typed(setEmail)}
                keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email"
                returnKeyType={mode === 'forgot' ? 'send' : 'next'} submitBehavior={mode === 'forgot' ? 'blurAndSubmit' : 'submit'}
                onSubmitEditing={mode === 'forgot' ? submit : () => passwordRef.current?.focus()} />
              {mode !== 'forgot' && (
                <PasswordField label="Password" placeholder={mode === 'register' ? 'At least 8 characters' : 'Your password'} inputRef={passwordRef}
                  value={password} onChangeText={typed(setPassword)} autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  returnKeyType="done" onSubmitEditing={submit} />
              )}
              {mode === 'login' && (
                <TouchableOpacity style={s.forgot} onPress={() => go('forgot')} disabled={busy} accessibilityRole="button">
                  <Txt bold tone="primary" size={14}>Forgot password?</Txt>
                </TouchableOpacity>
              )}
              <View style={s.submit}>
                <ErrorText text={error} />
                <Btn title={mode === 'login' ? 'Log in' : mode === 'register' ? 'Create account' : 'Send reset link'} busy={busy && !choosing} disabled={choosing} onPress={submit} />
                {googleAvailable && mode !== 'forgot' && (
                  <TouchableOpacity style={s.google} disabled={busy} onPress={chooseGoogle} accessibilityRole="button" accessibilityLabel="Continue with Google">
                    <Svg width={20} height={20} viewBox="0 0 18 18">
                      <Path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.49h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.91c1.7-1.57 2.69-3.88 2.69-6.63Z" />
                      <Path fill="#34A853" d="M9 18c2.43 0 4.47-.81 5.96-2.17l-2.91-2.26c-.81.54-1.84.86-3.05.86a5.4 5.4 0 0 1-5.07-3.74H.92v2.33A9 9 0 0 0 9 18Z" />
                      <Path fill="#FBBC05" d="M3.93 10.69a5.4 5.4 0 0 1 0-3.38V4.98H.92a9 9 0 0 0 0 8.04Z" />
                      <Path fill="#EA4335" d="M9 3.57c1.32 0 2.51.45 3.44 1.34l2.58-2.58A8.64 8.64 0 0 0 9 0 9 9 0 0 0 .92 4.98l3.01 2.33A5.4 5.4 0 0 1 9 3.57Z" />
                    </Svg>
                    <Txt bold style={s.googleText}>{choosing ? 'Connecting…' : 'Continue with Google'}</Txt>
                  </TouchableOpacity>
                )}
                {mode === 'forgot' && <Btn kind="outline" title="Back to log in" disabled={busy} onPress={() => go('login')} />}
              </View>
            </View>
          )}
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const s = StyleSheet.create({
  flex: { flex: 1 },
  page: { flexGrow: 1, padding: 16, gap: 16, width: '100%', maxWidth: 520, alignSelf: 'center' },
  centred: { justifyContent: 'center' },
  hero: { borderRadius: 28, padding: 24, paddingTop: 22, gap: 4, overflow: 'hidden' },
  bubble: { position: 'absolute', backgroundColor: 'rgba(255,255,255,0.09)' },
  bubbleTop: { width: 220, height: 220, borderRadius: 110, top: -90, right: -60 },
  bubbleBottom: { width: 140, height: 140, borderRadius: 70, bottom: -80, right: 90 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 22 },
  logo: { width: 52, height: 52 },
  white: { color: '#FFFFFF' },
  form: { marginTop: -16 }, // the first label brings its own space
  forgot: { alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center' },
  google: { minHeight: 50, padding: 12, flexDirection: 'row', gap: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#747775' },
  googleText: { color: '#1F1F1F', flexShrink: 1 },
  submit: { marginTop: 14, gap: 10 },
  sent: { alignItems: 'center', gap: 8, paddingVertical: 8 },
  mail: { width: 72, height: 72, borderRadius: 24, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  center: { textAlign: 'center' },
  wide: { alignSelf: 'stretch', marginTop: 14 },
});
