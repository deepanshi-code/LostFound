import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import { API_URL } from '../config';
import { BrandGradient } from '../decor';
import { font, tint, useStyles, useTheme } from '../theme';
import { SectionHead } from '../hero';
import { Avatar, ErrorText, ScreenHeader, Toggle, useUi } from '../ui';

const STEPS = [
  ['add-circle-outline', 'Report it', 'Post what you lost or found, with a photo if you can.'],
  ['sparkles-outline', 'Get matched', 'Similar reports are suggested automatically.'],
  ['chatbubble-ellipses-outline', 'Prove it', 'Owners describe a detail that isn\'t shown in the post.'],
  ['shield-checkmark-outline', 'Stay private', 'Email and phone are shared only after approval.'],
  ['checkmark-circle-outline', 'Hand it over', 'Meet somewhere public on campus, then mark it returned.'],
];

export default function ProfileScreen({ navigation }) {
  const { user, setUser, signOut } = useAuth();
  const { mode, setMode, colors: c, isDark } = useTheme();
  const s = useStyles(makeStyles);
  const ui = useUi();
  const [stats, setStats] = useState(null);
  const [error, setError] = useState('');

  // Flip the switch straight away, and put it back if the server says no
  const toggleEmails = async (on) => {
    setError('');
    setUser({ ...user, notify_email: on });
    try {
      const data = await api('/auth/me', { method: 'PATCH', body: { notify_email: on } });
      setUser(data.user);
    } catch (e) {
      setUser({ ...user, notify_email: !on });
      setError(e.message);
    }
  };

  useFocusEffect(useCallback(() => {
    Promise.all([api('/items/mine'), api('/claims/mine')])
      .then(([mine, sent]) => setStats({
        posts: mine.items.length,
        returned: mine.items.filter((i) => i.status === 'resolved').length,
        responses: sent.claims.length,
        // Items this person helped get back: approved responses they sent, plus found posts they returned
        helped: sent.claims.filter((cl) => cl.status === 'approved').length
          + mine.items.filter((i) => i.type === 'found' && i.status === 'resolved').length,
      }))
      .catch(() => {});
  }, []));

  return (
    <ScrollView style={[ui.screen, { backgroundColor: c.bg }]} contentContainerStyle={[ui.content, { paddingBottom: 120 }]}>
      <ScreenHeader title="Profile" />

      {/* Colourful account card */}
      <BrandGradient style={s.account}>
        <View style={s.avatarRing}><Avatar name={user.name} size={56} /></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.name} numberOfLines={1}>{user.name}</Text>
          <Text style={s.email} numberOfLines={1}>{user.email}{user.phone ? `  ·  ${user.phone}` : ''}</Text>
          <View style={s.badges}>
            <View style={s.badge}><Ionicons name="checkmark-circle" size={13} color="#fff" /><Text style={s.badgeText}>Verified student</Text></View>
            {user.is_admin ? <View style={s.badge}><Ionicons name="shield-checkmark" size={13} color="#fff" /><Text style={s.badgeText}>Moderator</Text></View> : null}
          </View>
        </View>
      </BrandGradient>

      <View style={s.stats}>
        <Stat value={stats?.posts} label="Posts" color={c.primary} bg={tint(c.primary, isDark)} s={s} />
        <Stat value={stats?.returned} label="Returned" color={c.found} bg={tint(c.found, isDark)} s={s} />
        <Stat value={stats?.responses} label="Responses" color={c.primaryEnd} bg={tint(c.primaryEnd, isDark)} s={s} />
      </View>

      {/* Impact */}
      {stats ? (
        <View style={[s.impact, { backgroundColor: tint(c.warn, isDark) }]}>
          <View style={[s.impactIcon, { backgroundColor: c.warn }]}><Ionicons name={stats.helped ? 'trophy' : 'heart'} size={18} color="#fff" /></View>
          <Text style={s.impactText}>
            {stats.helped
              ? `You've helped return ${stats.helped} ${stats.helped === 1 ? 'item' : 'items'} on campus. Thank you!`
              : 'Found something? Posting it is the fastest way to get it back to its owner.'}
          </Text>
        </View>
      ) : null}

      <SectionHead eyebrow="Preferences" title="Settings" />
      <View style={ui.panel}>
        <View style={[ui.panelRow, ui.panelBorder, s.wrapRow]}>
          <Ionicons name="contrast-outline" size={18} color={c.muted} />
          <Text style={s.rowTitle}>Appearance</Text>
          <Toggle
            value={mode} onChange={setMode}
            options={[{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }, { value: 'system', label: 'System' }]}
          />
        </View>
        <View style={[ui.panelRow, { paddingVertical: 12 }]}>
          <Ionicons name="mail-unread-outline" size={18} color={c.muted} />
          <View style={{ flex: 1 }}>
            <Text style={s.rowTitle}>Email notifications</Text>
            <Text style={s.rowSub}>Responses, approvals and possible matches</Text>
          </View>
          <Switch
            value={user.notify_email !== false}
            onValueChange={toggleEmails}
            trackColor={{ false: c.border, true: c.primary }}
            thumbColor="#fff"
            activeThumbColor="#fff"
            accessibilityLabel="Email notifications"
          />
        </View>
      </View>
      <ErrorText>{error}</ErrorText>

      <SectionHead eyebrow="Guide" title="How it works" />
      <View style={ui.panel}>
        {STEPS.map(([, title, text], i) => (
          <View key={title} style={[ui.panelRow, s.step, i < STEPS.length - 1 && ui.panelBorder]}>
            <View style={s.stepNum}><Text style={s.stepNumText}>{i + 1}</Text></View>
            <View style={{ flex: 1 }}>
              <Text style={s.rowTitle}>{title}</Text>
              <Text style={s.rowSub}>{text}</Text>
            </View>
          </View>
        ))}
      </View>

      {user.is_admin ? (
        <View style={[ui.panel, { marginTop: 30 }]}>
          <Pressable onPress={() => navigation.navigate('Moderation')} style={({ hovered }) => [ui.panelRow, hovered && { backgroundColor: c.surface }]} accessibilityRole="button">
            <Ionicons name="shield-checkmark-outline" size={18} color={c.muted} />
            <Text style={s.rowTitle}>Moderation</Text>
            <Ionicons name="chevron-forward" size={15} color={c.faint} />
          </Pressable>
        </View>
      ) : null}

      <View style={[ui.panel, { marginTop: user.is_admin ? 12 : 30 }]}>
        <Pressable onPress={signOut} style={({ hovered }) => [ui.panelRow, hovered && { backgroundColor: c.surface }]} accessibilityRole="button">
          <Ionicons name="log-out-outline" size={18} color={c.danger} />
          <Text style={[s.rowTitle, { color: c.danger }]}>Log out</Text>
        </Pressable>
      </View>
      <Text style={[ui.hint, { marginTop: 20, color: c.faint }]}>Connected to {API_URL}</Text>
    </ScrollView>
  );
}

function Stat({ value, label, color, bg, s }) {
  return (
    <View style={[s.stat, { backgroundColor: bg }]}>
      <Text style={[s.statValue, { color }]}>{value ?? '–'}</Text>
      <Text style={s.statLabel}>{label}</Text>
    </View>
  );
}

const makeStyles = (c) => ({
  account: { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 22, padding: 18, overflow: 'hidden' },
  avatarRing: { padding: 3, borderRadius: 40, backgroundColor: 'rgba(255,255,255,0.35)' },
  name: { fontFamily: font.serif, fontSize: 22, color: '#fff' },
  email: { fontFamily: font.regular, fontSize: 13, color: 'rgba(255,255,255,0.85)', marginTop: 2 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(255,255,255,0.22)', borderRadius: 999, paddingHorizontal: 9, height: 24 },
  badgeText: { fontFamily: font.semibold, fontSize: 11.5, color: '#fff' },
  stats: { flexDirection: 'row', gap: 10, marginTop: 12 },
  stat: { flex: 1, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 12 },
  statValue: { fontFamily: font.extrabold, fontSize: 24, letterSpacing: -0.6 },
  statLabel: { fontFamily: font.medium, fontSize: 12, color: c.muted, marginTop: 1 },
  impact: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, marginTop: 12 },
  impactIcon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  impactText: { flex: 1, fontFamily: font.medium, fontSize: 13.5, color: c.text, lineHeight: 19 },
  wrapRow: { flexWrap: 'wrap', paddingVertical: 10 },
  rowTitle: { flex: 1, fontFamily: font.semibold, fontSize: 14, color: c.text },
  rowSub: { fontFamily: font.regular, fontSize: 13, color: c.faint, marginTop: 2, lineHeight: 18 },
  step: { alignItems: 'flex-start', paddingVertical: 12 },
  stepNum: { width: 22, height: 22, borderRadius: 6, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  stepNumText: { fontFamily: font.bold, fontSize: 11, color: c.muted },
});
