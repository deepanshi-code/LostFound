// Desktop side menu (portal style): brand, a small profile card, a module search and the main menu.
// Used as the tab bar on wide screens; phones keep the bottom tab bar.
import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuth } from './AuthContext';
import { BrandMark } from './decor';
import { font, tint, useStyles, useTheme } from './theme';
import { Avatar } from './ui';

const MENU = {
  Browse: ['Dashboard', 'speedometer'],
  Explore: ['Explore categories', 'compass'],
  Report: ['Report an item', 'add-circle'],
  Activity: ['My activity', 'albums'],
  Profile: ['Profile & settings', 'person'],
};

export default function Sidebar({ state, descriptors, navigation }) {
  const { user, signOut } = useAuth();
  const { colors: c, isDark } = useTheme();
  const s = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const [search, setSearch] = useState('');
  // Collapsed = icons only. Remembered on this device.
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => { AsyncStorage.getItem('lf_sidebar').then((v) => setCollapsed(v === 'collapsed')).catch(() => {}); }, []);
  const toggle = () => {
    setCollapsed((was) => {
      AsyncStorage.setItem('lf_sidebar', was ? 'open' : 'collapsed').catch(() => {});
      return !was;
    });
  };

  const items = state.routes
    .map((route, index) => ({ route, index, label: MENU[route.name]?.[0] || route.name, icon: MENU[route.name]?.[1] || 'ellipse' }))
    .concat(user.is_admin ? [{ route: { key: 'moderation', name: 'Moderation' }, index: -1, label: 'Moderation', icon: 'shield-checkmark', stack: true }] : [])
    .filter((it) => it.label.toLowerCase().includes(search.trim().toLowerCase()));

  const open = (it) => {
    if (it.stack) { navigation.navigate('Moderation'); return; }
    const event = navigation.emit({ type: 'tabPress', target: it.route.key, canPreventDefault: true });
    if (state.index !== it.index && !event.defaultPrevented) navigation.navigate(it.route.name, it.route.params);
  };

  return (
    <View style={[s.side, collapsed && s.sideCollapsed, { paddingTop: insets.top + 22 }]}>
      <View style={[s.brand, collapsed && { flexDirection: 'column', paddingHorizontal: 0 }]}>
        <BrandMark size={40} />
        {!collapsed ? (
          <View style={{ flex: 1 }}>
            <Text style={s.brandName}>Campus Lost & Found</Text>
            <Text style={s.brandSub}>Student portal</Text>
          </View>
        ) : null}
        <Pressable onPress={toggle} accessibilityLabel={collapsed ? 'Expand menu' : 'Collapse menu'} style={({ hovered }) => [s.toggle, hovered && { borderColor: c.primary }]}>
          <Ionicons name={collapsed ? 'chevron-forward' : 'chevron-back'} size={16} color={c.muted} />
        </Pressable>
      </View>

      {collapsed ? (
        <View style={{ alignItems: 'center', marginTop: 18 }}><Avatar name={user.name} size={40} /></View>
      ) : (
      <>
      <View style={s.profile}>
        <Avatar name={user.name} size={42} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.profileName} numberOfLines={1}>{user.name.toUpperCase()}</Text>
          <Text style={s.profileSub} numberOfLines={1}>{user.is_admin ? 'Student · Moderator' : 'Student'}</Text>
        </View>
      </View>
      <View style={s.idBox}>
        <Ionicons name="mail-outline" size={14} color={c.muted} />
        <Text style={s.idBoxLabel}>Email</Text>
        <Text style={s.idBoxValue} numberOfLines={1}>{user.email}</Text>
      </View>
      <View style={s.roleRow}>
        <View style={[s.role, { backgroundColor: tint(c.found, isDark) }]}>
          <Ionicons name="checkmark-circle" size={12} color={c.found} />
          <Text style={[s.roleText, { color: c.found }]}>Verified student</Text>
        </View>
        {user.is_admin ? (
          <View style={[s.role, { backgroundColor: tint(c.gold, isDark) }]}>
            <Ionicons name="shield-checkmark" size={12} color={c.gold} />
            <Text style={[s.roleText, { color: c.gold }]}>Moderator</Text>
          </View>
        ) : null}
      </View>

      <View style={s.search}>
        <Ionicons name="search" size={15} color={c.faint} />
        <TextInput value={search} onChangeText={setSearch} placeholder="Search menu…" placeholderTextColor={c.faint} style={s.searchInput} />
      </View>

      </>
      )}

      {!collapsed ? <Text style={s.menuLabel}>Main menu</Text> : <View style={{ height: 22 }} />}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 4 }}>
        {items.map((it) => {
          const active = !it.stack && state.index === it.index;
          const badge = !it.stack ? descriptors[it.route.key]?.options.tabBarBadge : null;
          return (
            <Pressable
              key={it.route.key}
              onPress={() => open(it)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={it.label}
              style={({ hovered }) => [s.item, collapsed && s.itemCollapsed, active && s.itemActive, hovered && !active && { backgroundColor: c.surface }]}
            >
              <View style={[s.itemIcon, { backgroundColor: active ? c.primary : c.surface }]}>
                <Ionicons name={active ? it.icon : `${it.icon}-outline`} size={17} color={active ? '#FFFFFF' : c.muted} />
              </View>
              {!collapsed ? <Text style={[s.itemText, active && { color: c.text }]}>{it.label}</Text> : null}
              {collapsed
                ? (badge ? <View style={[s.badge, s.badgeDot]}><Text style={s.badgeText}>{badge}</Text></View> : null)
                : badge ? <View style={s.badge}><Text style={s.badgeText}>{badge}</Text></View> : <Ionicons name="chevron-forward" size={14} color={c.faint} />}
            </Pressable>
          );
        })}
      </ScrollView>

      <Pressable onPress={() => signOut()} accessibilityLabel="Log out" style={({ hovered }) => [s.item, collapsed && s.itemCollapsed, s.logout, hovered && { backgroundColor: tint(c.danger, isDark) }]} accessibilityRole="button">
        <View style={[s.itemIcon, { backgroundColor: tint(c.danger, isDark) }]}><Ionicons name="log-out-outline" size={17} color={c.danger} /></View>
        {!collapsed ? <Text style={[s.itemText, { color: c.danger }]}>Log out</Text> : null}
      </Pressable>
    </View>
  );
}

const makeStyles = (c) => ({
  side: { width: 272, backgroundColor: c.card, borderRightWidth: 1, borderRightColor: c.divider, paddingHorizontal: 16, paddingBottom: 18 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4, paddingBottom: 18, borderBottomWidth: 1, borderBottomColor: c.divider },
  brandName: { fontFamily: font.serifSemi, fontSize: 14.5, color: c.text },
  sideCollapsed: { width: 80, paddingHorizontal: 12 },
  toggle: { width: 32, height: 32, borderRadius: 10, borderWidth: 1, borderColor: c.divider, alignItems: 'center', justifyContent: 'center' },
  itemCollapsed: { justifyContent: 'center', paddingHorizontal: 0 },
  badgeDot: { position: 'absolute', top: 2, right: 4, minWidth: 18, height: 18 },
  brandSub: { fontFamily: font.medium, fontSize: 12, color: c.faint, marginTop: 1 },

  profile: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 18, padding: 12, borderRadius: 16, backgroundColor: c.surface, borderWidth: 1, borderColor: c.divider },
  profileName: { fontFamily: font.bold, fontSize: 14, color: c.text },
  profileSub: { fontFamily: font.regular, fontSize: 12, color: c.muted, marginTop: 2 },
  idBox: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, paddingHorizontal: 10, height: 34, borderRadius: 10, backgroundColor: c.surface, borderWidth: 1, borderColor: c.divider },
  idBoxLabel: { fontFamily: font.medium, fontSize: 12, color: c.muted },
  idBoxValue: { flex: 1, textAlign: 'right', fontFamily: font.bold, fontSize: 12, color: c.text },
  roleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  role: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 24, paddingHorizontal: 9, borderRadius: 999 },
  roleText: { fontFamily: font.semibold, fontSize: 11 },

  search: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 40, paddingHorizontal: 12, marginTop: 16, borderRadius: 12, backgroundColor: c.surface, borderWidth: 1, borderColor: c.divider },
  searchInput: { flex: 1, height: '100%', fontFamily: font.medium, fontSize: 13, color: c.text, ...(Platform.OS === 'web' && { outlineStyle: 'none' }) },

  menuLabel: { fontFamily: font.bold, fontSize: 11, color: c.faint, textTransform: 'uppercase', letterSpacing: 1.2, marginTop: 22, marginBottom: 10, paddingHorizontal: 4 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 48, paddingHorizontal: 8, borderRadius: 12 },
  itemActive: { backgroundColor: c.primarySoft },
  itemIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  itemText: { flex: 1, fontFamily: font.semibold, fontSize: 14, color: c.muted },
  badge: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: c.lost, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: font.bold, fontSize: 11, color: '#FFFFFF' },
  logout: { marginTop: 8 },
});
