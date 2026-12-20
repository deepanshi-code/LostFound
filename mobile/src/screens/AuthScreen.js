import { useEffect, useState } from 'react';
import {
  Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import { BrandMark } from '../decor';
import { font, useStyles, useTheme } from '../theme';
import { Banner, Button, ErrorText, Field, Segmented, useUi } from '../ui';

const RESEND_SECONDS = 60;
// Login background. Replace this file with your own campus photo (same name) to use it.
const CAMPUS = require('../../assets/campus.jpg');



const COPY = {
  login: ['Welcome back', 'Log in to report and find items on campus.'],
  register: ['Create your account', 'Use your college email so only students and staff can join.'],
  verify: ['Check your email', 'Enter the 6-digit code we sent you.'],
  forgot: ['Reset your password', "Enter your email and we'll send you a code."],
  reset: ['Choose a new password', 'Enter the code from your email and a new password.'],
};

// step: 'login' | 'register' | 'verify' | 'forgot' | 'reset'
export default function AuthScreen() {
  const { signIn, authMessage } = useAuth();
  const { colors: c } = useTheme();
  const s = useStyles(makeStyles);
  const ui = useUi();
  const [step, setStep] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', code: '' });
  // Starts with the reason the user was logged out, if any (e.g. a suspended account)
  const [error, setError] = useState(authMessage || '');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [domains, setDomains] = useState([]); // e.g. ['geu.ac.in'], empty = any email allowed

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  useEffect(() => {
    api('/auth/config').then((cfg) => setDomains(cfg.allowedDomains || [])).catch(() => {});
  }, []);
  const domainText = domains.map((d) => '@' + d).join(' or ');

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const go = (next, message = '') => {
    setStep(next);
    setError('');
    setNotice(message);
    setForm((f) => ({ ...f, code: '', password: next === 'reset' ? '' : f.password }));
  };

  // Runs a request with spinner + error handling
  const attempt = (fn) => async () => {
    setError('');
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      if (e.data?.needsVerification) {
        // Logged in with the right password but the email isn't verified yet
        set('email')(e.data.email);
        go('verify', e.data.warning || e.message);
        setResendIn(RESEND_SECONDS);
      } else {
        if (e.data?.retryAfter) setResendIn(e.data.retryAfter);
        setError(e.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const login = attempt(() => signIn('login', { email: form.email, password: form.password }));

  const register = attempt(async () => {
    const res = await signIn('register', form);
    set('email')(res.email);
    go('verify', res.warning || `We sent a 6-digit code to ${res.email}.`);
    setResendIn(RESEND_SECONDS);
  });

  const verify = attempt(() => signIn('verify', { email: form.email, code: form.code }));

  const forgot = attempt(async () => {
    if (!form.email.trim()) throw new Error('Enter the email you signed up with');
    await api('/auth/forgot', { method: 'POST', body: { email: form.email } });
    go('reset', `If ${form.email.trim()} has an account, a reset code is on its way.`);
    setResendIn(RESEND_SECONDS);
  });

  const reset = attempt(() => signIn('reset', { email: form.email, code: form.code, password: form.password }));

  const resend = attempt(async () => {
    const purpose = step === 'reset' ? 'reset' : 'verify';
    await api('/auth/resend', { method: 'POST', body: { email: form.email, purpose } });
    setNotice('A new code is on its way. Check your spam folder too.');
    setResendIn(RESEND_SECONDS);
  });

  const isCodeStep = step === 'verify' || step === 'reset';
  const [title, subtitle] = COPY[step];

  const { width } = useWindowDimensions();
  const wide = width >= 960;

  return (
    // Campus photo, lightly blurred, behind a frosted glass login card (assets/campus.jpg: replace it with your own photo).
    // The photo is stretched to cover the whole screen; ImageBackground drew it at its own pixel size on the web.
    <View style={{ flex: 1, backgroundColor: '#0E2347', overflow: 'hidden' }}>
      <Image source={CAMPUS} resizeMode="cover" blurRadius={wide ? 3 : 2} style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]} />
      <LinearGradient
        colors={['rgba(8,24,58,0.50)', 'rgba(8,24,58,0.15)', 'rgba(8,24,58,0.55)']}
        start={{ x: 0, y: 0 }} end={{ x: wide ? 1 : 0, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <SafeAreaView style={{ flex: 1 }}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={[s.page, wide && s.pageWide]} keyboardShouldPersistTaps="handled">
            {/* Glass brand chip, top left */}
            <View style={[s.brandChip, wide && s.brandChipWide]}>
              <BrandMark size={30} />
              <Text style={s.brandChipText}>Campus Lost & Found</Text>
            </View>

            {wide ? (
              <View style={s.hero}>
                <Text style={s.heroEyebrow}>For students, by students</Text>
                <Text style={s.heroTitle}>Lost something on campus?{'\n'}Let's bring it back.</Text>
                <Text style={s.heroText}>Report lost and found items, get matched automatically, and hand things back safely.</Text>
                <View style={s.features}>
                  {[['shield-checkmark-outline', 'Verified college accounts'], ['lock-closed-outline', 'Contact shared only after approval'], ['sparkles-outline', 'Automatic matching']].map(([icon, text]) => (
                    <View key={text} style={s.feature}>
                      <Ionicons name={icon} size={16} color="#FFFFFF" />
                      <Text style={s.featureText}>{text}</Text>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}

            <View style={[s.formCol, wide && { width: 440 }]}>
              <View style={[s.card, wide && s.cardWide]}>
                <View style={s.cardHead}>
                  <View style={s.accountLabel}>
                    <Ionicons name="lock-closed-outline" size={13} color={c.gold} />
                    <Text style={s.accountLabelText}>Your campus account</Text>
                  </View>
                  <Text style={s.title}>{title}</Text>
                  <Text style={s.subtitle}>{subtitle}</Text>
                </View>

                {step !== 'login' && step !== 'register' ? (
                  <Pressable onPress={() => go('login')} style={s.back} hitSlop={8}>
                    <Ionicons name="arrow-back" size={16} color={c.muted} />
                    <Text style={s.backText}>Back to log in</Text>
                  </Pressable>
                ) : null}

                {step === 'login' || step === 'register' ? (
                  <View style={{ marginBottom: 22 }}>
                    <Segmented
                      options={[{ value: 'login', label: 'Log in' }, { value: 'register', label: 'Sign up' }]}
                      value={step}
                      onChange={(m) => go(m)}
                    />
                  </View>
                ) : null}

                {notice ? <Banner tone="info" icon="mail-unread-outline">{notice}</Banner> : null}
      
                {step === 'register' ? (
                  <>
                    <Field label="Full name" icon="person-outline" value={form.name} onChangeText={set('name')} placeholder="Your name" autoComplete="name" />
                    <Field
                      label="Phone (optional)" icon="call-outline" value={form.phone} onChangeText={set('phone')}
                      placeholder="Shared only when you approve a match" keyboardType="phone-pad"
                    />
                  </>
                ) : null}
      
                {step === 'login' || step === 'register' || step === 'forgot' ? (
                  <Field
                    label={step === 'register' ? 'College email' : 'Email'} icon="mail-outline"
                    value={form.email} onChangeText={set('email')}
                    placeholder={domains.length ? `you@${domains[0]}` : 'you@college.edu'}
                    hint={step === 'register' && domains.length ? `Only ${domainText} addresses can sign up. We'll send a code to verify it.` : null}
                    autoCapitalize="none" keyboardType="email-address" autoComplete="email"
                    onSubmitEditing={step === 'forgot' ? forgot : undefined}
                  />
                ) : (
                  <Text style={s.sentTo}>Code sent to <Text style={s.sentEmail}>{form.email}</Text></Text>
                )}
      
                {isCodeStep ? (
                  <View style={{ marginBottom: 16 }}>
                    <Text style={ui.label}>Verification code</Text>
                    <TextInput
                      value={form.code}
                      onChangeText={(v) => set('code')(v.replace(/\D/g, '').slice(0, 6))}
                      placeholder="000000"
                      placeholderTextColor={c.border}
                      keyboardType="number-pad"
                      autoComplete="one-time-code"
                      textContentType="oneTimeCode"
                      maxLength={6}
                      style={s.codeInput}
                      onSubmitEditing={step === 'verify' ? verify : undefined}
                    />
                  </View>
                ) : null}
      
                {step === 'login' || step === 'register' || step === 'reset' ? (
                  <Field
                    label={step === 'reset' ? 'New password' : 'Password'} icon="lock-closed-outline" secure
                    value={form.password} onChangeText={set('password')}
                    placeholder={step === 'login' ? 'Your password' : 'At least 8 characters'}
                    hint={step === 'login' ? null : 'Use 8 or more characters with a letter and a number.'}
                    onSubmitEditing={step === 'login' ? login : step === 'reset' ? reset : register}
                  />
                ) : null}
      
                {step === 'login' ? (
                  <Pressable onPress={() => go('forgot')} style={s.forgot} hitSlop={8}>
                    <Text style={s.link}>Forgot password?</Text>
                  </Pressable>
                ) : null}
      
                <ErrorText>{error}</ErrorText>
      
                {step === 'login' ? <Button title="Log in" onPress={login} loading={busy} /> : null}
                {step === 'register' ? <Button title="Create account" onPress={register} loading={busy} /> : null}
                {step === 'verify' ? <Button title="Verify email" onPress={verify} loading={busy} disabled={form.code.length !== 6} /> : null}
                {step === 'forgot' ? <Button title="Send code" onPress={forgot} loading={busy} /> : null}
                {step === 'reset' ? <Button title="Update password" onPress={reset} loading={busy} disabled={form.code.length !== 6} /> : null}
      
                {isCodeStep ? (
                  <View style={s.resendRow}>
                    <Text style={ui.muted}>Didn't get it? </Text>
                    <Pressable onPress={resendIn > 0 || busy ? null : resend} disabled={resendIn > 0} hitSlop={8}>
                      <Text style={[s.link, resendIn > 0 && { color: c.faint }]}>
                        {resendIn > 0 ? `Resend in ${resendIn}s` : 'Resend code'}
                      </Text>
                    </Pressable>
                  </View>
                ) : null}
                {isCodeStep ? <Text style={[ui.hint, { textAlign: 'center' }]}>Check your spam or promotions folder too.</Text> : null}
              </View>

              <Text style={s.footer}>Built for campus communities · Your contact details stay private until you approve a match</Text>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const makeStyles = (c) => ({
  page: { flexGrow: 1, padding: 20, paddingTop: 72, paddingBottom: 40, alignItems: 'center', justifyContent: 'center' },
  pageWide: { flexDirection: 'row', gap: 72, paddingHorizontal: 56, paddingTop: 96, paddingBottom: 56, maxWidth: 1240, width: '100%', alignSelf: 'center' },

  // Frosted "glass" pieces over the photo
  brandChip: {
    position: 'absolute', top: 18, left: 20, flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingVertical: 7, paddingLeft: 7, paddingRight: 14, borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)',
    ...(Platform.OS === 'web' && { backdropFilter: 'blur(12px)' }),
  },
  brandChipWide: { top: 28, left: 56 },
  brandChipText: { fontFamily: font.serifSemi, fontSize: 16, color: '#FFFFFF' },

  hero: { flex: 1, maxWidth: 560 },
  heroEyebrow: { fontFamily: font.bold, fontSize: 12, color: '#F2C14E', textTransform: 'uppercase', letterSpacing: 1.6 },
  heroTitle: { fontFamily: font.serif, fontSize: 50, lineHeight: 58, color: '#FFFFFF', marginTop: 12, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 18 },
  heroText: { fontFamily: font.regular, fontSize: 17, lineHeight: 27, color: 'rgba(255,255,255,0.88)', marginTop: 18, maxWidth: 480 },
  features: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 28 },
  feature: {
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, height: 38, borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.14)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)',
  },
  featureText: { fontFamily: font.semibold, fontSize: 13, color: '#FFFFFF' },

  formCol: { width: '100%', maxWidth: 460, gap: 16 },
  // Glass card with a layered shadow and a light top edge, so it looks lifted off the photo
  card: {
    backgroundColor: c.card + 'EB', borderRadius: 26, padding: 22, paddingTop: 26,
    borderWidth: 1, borderColor: c.bg === '#FFFFFF' ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.14)',
    boxShadow: '0 40px 80px -24px rgba(0,0,0,0.6), 0 14px 30px rgba(0,0,0,0.28), inset 0 1px 0 rgba(255,255,255,0.55)',
    ...(Platform.OS === 'web' && { backdropFilter: 'blur(18px)' }),
  },
  cardWide: { padding: 32, paddingTop: 34 },
  cardHead: { alignItems: 'flex-start', marginBottom: 22 },
  accountLabel: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  accountLabelText: { fontFamily: font.bold, fontSize: 11, color: c.gold, textTransform: 'uppercase', letterSpacing: 1.4 },
  title: { fontFamily: font.serif, fontSize: 30, color: c.text, marginTop: 8 },
  subtitle: { fontFamily: font.regular, fontSize: 14, color: c.muted, marginTop: 4, lineHeight: 21 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 18, alignSelf: 'flex-start' },
  backText: { fontFamily: font.semibold, fontSize: 14, color: c.muted },
  sentTo: { fontFamily: font.regular, fontSize: 14, color: c.muted, marginBottom: 16, textAlign: 'center' },
  sentEmail: { fontFamily: font.bold, color: c.text },
  codeInput: {
    backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 14, height: 64,
    fontFamily: font.bold, fontSize: 28, letterSpacing: 14, textAlign: 'center', color: c.text,
    ...(Platform.OS === 'web' && { outlineStyle: 'none' }),
  },
  forgot: { alignSelf: 'flex-end', marginTop: -6, marginBottom: 20 },
  link: { fontFamily: font.bold, fontSize: 14, color: c.primary },
  resendRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 20, marginBottom: 8 },
  footer: { fontFamily: font.regular, fontSize: 12, color: 'rgba(255,255,255,0.8)', textAlign: 'center', lineHeight: 18, paddingHorizontal: 12 },
});
