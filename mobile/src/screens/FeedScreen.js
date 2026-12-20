import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Platform, Pressable, RefreshControl, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { api, imageUrl } from '../api';
import { useAuth } from '../AuthContext';
import { CATEGORIES, categoryMeta } from '../config';
import GridCard, { GridCardSkeleton } from '../GridCard';
import { BrandGradient, BrandMark } from '../decor';
import { SectionHead } from '../hero';
import { font, tint, useStyles, useTheme } from '../theme';
import { Avatar, CategorySheet, Chip, EmptyState, ErrorText, PropChip, SpringPress, Thumb, timeAgo, Toggle, useUi } from '../ui';

// Short, useful tips shown on Home (one per day)
const TIPS = [
  ['camera-outline', 'Posts with a photo are recognised much faster. Add one if you can.'],
  ['key-outline', 'Found something? Keep one detail out of the post, so you can check the real owner.'],
  ['shield-checkmark-outline', 'Your phone number stays hidden until you approve a response.'],
  ['location-outline', 'Be specific about the place, like "Library, 2nd floor", so matches are more accurate.'],
  ['people-outline', 'Hand items over somewhere public on campus, like the library desk or canteen.'],
];
// Categories shown as quick pills on Home; the rest are in the Category picker
const QUICK = ['Phone', 'ID Card', 'Wallet & Cash', 'Keys', 'Earphones', 'Charger & Cables', 'Bottle & Tiffin', 'Bag', 'Books & Notes', 'Spectacles'];

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};

export default function FeedScreen({ navigation, route }) {
  const { user } = useAuth();
  const { colors: c, isDark } = useTheme();
  const s = useStyles(makeStyles);
  const ui = useUi();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  // 2 photo columns on phones, 3 on tablets, 4 on wide screens
  const cols = width >= 1100 ? 4 : width >= 700 ? 3 : 2;
  const desktop = width >= 1024; // matches the side menu in App.js
  const sideBySide = width >= 900;
  const today = new Date().toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

  const [type, setType] = useState('all');
  const [category, setCategory] = useState(null);
  const [query, setQuery] = useState('');
  const [items, setItems] = useState([]);
  const [returned, setReturned] = useState([]);
  const [stats, setStats] = useState(null);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [picker, setPicker] = useState(false);
  const searchRef = useRef(null);

  // On the web, press / to jump to search
  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    const onKey = (e) => {
      const typing = ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName);
      if (e.key === '/' && !typing) { e.preventDefault(); searchRef.current?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Explore opens Home with a category already chosen
  useEffect(() => {
    if (route.params?.category) { setCategory(route.params.category); setType('all'); }
  }, [route.params?.category, route.params?.t]);

  const latest = useRef(0); // id of the newest request, so slower replies to older searches are ignored
  const load = useCallback(async () => {
    const request = ++latest.current;
    const params = new URLSearchParams();
    if (type !== 'all') params.set('type', type);
    if (category) params.set('category', category);
    if (query.trim()) params.set('q', query.trim());
    try {
      const [{ items }, stats, back] = await Promise.all([
        api(`/items?${params}`), api('/items/stats'), api('/items?status=resolved'),
      ]);
      if (request !== latest.current) return;
      setItems(items);
      setStats(stats);
      setReturned(back.items.slice(0, 8));
      setError('');
    } catch (e) {
      setError(e.message);
    } finally {
      setLoaded(true);
    }
  }, [type, category, query]);

  // Debounce so typing in the search box doesn't fire a request per keystroke
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  // Refresh when coming back from posting or viewing an item.
  // Uses a ref so filter changes go through the debounce above, not this.
  const loadRef = useRef(load);
  loadRef.current = load;
  useFocusEffect(useCallback(() => { loadRef.current(); }, []));

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const filtered = type !== 'all' || category || query.trim();
  const clearFilters = () => { setType('all'); setCategory(null); setQuery(''); };
  const report = (kind) => navigation.navigate('Report', { type: kind, t: Date.now() });
  const open = (id) => navigation.navigate('ItemDetail', { id });
  const tip = TIPS[new Date().getDate() % TIPS.length];
  const firstName = (user.name || '').split(' ')[0];

  const cat = category ? categoryMeta(category) : null;
  const header = (
    <View style={{ paddingTop: insets.top + 12 }}>
      {/* Top bar: on desktop the side menu already shows the brand, so show the page name and date instead */}
      <View style={s.topRow}>
        {desktop ? (
          <View style={{ flex: 1 }}>
            <Text style={s.topEyebrow}>Student portal</Text>
            <Text style={s.topTitle}>Dashboard</Text>
          </View>
        ) : (
          <>
            <BrandMark size={32} />
            <Text style={s.brand} numberOfLines={1}>Campus Lost & Found</Text>
          </>
        )}
        {desktop ? (
          <View style={s.dateChip}>
            <Ionicons name="calendar-outline" size={14} color={c.primary} />
            <Text style={s.dateText}>{today}</Text>
          </View>
        ) : null}
        {desktop ? (
          <Pressable onPress={() => navigation.navigate('Profile')} accessibilityLabel="Profile" style={({ hovered }) => [s.nameChip, hovered && { borderColor: c.primary }]}>
            <Avatar name={user.name} size={30} />
            <Text style={s.nameChipText}>{firstName}</Text>
            <Ionicons name="chevron-down" size={14} color={c.muted} />
          </Pressable>
        ) : (
          <Pressable onPress={() => navigation.navigate('Profile')} accessibilityLabel="Profile" style={s.avatar}>
            <Avatar name={user.name} size={36} />
          </Pressable>
        )}
      </View>

      {/* Search card */}
      <View style={[s.searchCard, desktop && s.searchCardRow]}>
        <View style={[s.search, desktop && { flex: 1, maxWidth: 640 }]}>
          <Ionicons name="search" size={17} color={c.faint} />
          <TextInput
            ref={searchRef} value={query} onChangeText={setQuery} placeholder="Search lost and found items, places…" placeholderTextColor={c.faint}
            returnKeyType="search" style={s.searchInput}
          />
          {query ? (
            <Pressable onPress={() => setQuery('')} hitSlop={10} accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={17} color={c.faint} />
            </Pressable>
          ) : Platform.OS === 'web' ? <Text style={s.kbd}>/</Text> : null}
        </View>
        {desktop ? (
          <View style={s.profileChip}>
            <Avatar name={user.name} size={38} />
            <View style={{ minWidth: 0 }}>
              <Text style={s.profileChipName} numberOfLines={1}>{user.name}</Text>
              <Text style={s.profileChipSub} numberOfLines={1}>{user.is_admin ? 'Verified student · Moderator' : 'Verified student'}</Text>
            </View>
          </View>
        ) : null}
      </View>

      {!filtered ? (
        <>
          {/* Welcome banner with a campus card, like a student portal */}
          <BrandGradient style={s.banner}>
            <View style={[s.bannerRow, !sideBySide && { flexDirection: 'column' }]}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.bannerEyebrow}>{greeting()}</Text>
                <Text style={s.bannerTitle}>Welcome back, {firstName}</Text>
                <Text style={s.bannerText}>Your campus lost and found portal: report items, get matched automatically and hand things back safely.</Text>
                <View style={s.chips}>
                  <Chipish icon="checkmark-circle-outline" text="Verified student" s={s} />
                  {stats ? <Chipish icon="help-buoy-outline" text={`${stats.lost_open} still lost`} s={s} /> : null}
                  {stats ? <Chipish icon="hand-left-outline" text={`${stats.found_open} waiting for owners`} s={s} /> : null}
                  {stats ? <Chipish icon="ribbon-outline" text={`${stats.reunited} returned`} s={s} /> : null}
                </View>
                <View style={s.heroActions}>
                  <Pressable onPress={() => report('lost')} style={({ pressed, hovered }) => [s.heroBtn, s.heroBtnSolid, (pressed || hovered) && { opacity: 0.9 }]} accessibilityRole="button">
                    <Ionicons name="help-buoy-outline" size={18} color="#1B1B1B" />
                    <Text style={[s.heroBtnText, { color: '#1B1B1B' }]}>I lost something</Text>
                  </Pressable>
                  <Pressable onPress={() => report('found')} style={({ pressed, hovered }) => [s.heroBtn, s.heroBtnOutline, (pressed || hovered) && { backgroundColor: 'rgba(255,255,255,0.12)' }]} accessibilityRole="button">
                    <Ionicons name="hand-left-outline" size={18} color="#fff" />
                    <Text style={s.heroBtnText}>I found something</Text>
                  </Pressable>
                </View>
              </View>

              <View style={[s.idCard, sideBySide && { width: 320 }]}>
                <View style={s.idHead}>
                  <Text style={s.idTitle}>Your campus card</Text>
                  <Ionicons name="id-card-outline" size={20} color="rgba(255,255,255,0.8)" />
                </View>
                <IdRow label="Name" value={user.name} s={s} />
                <IdRow label="Email" value={user.email} s={s} />
                <IdRow label="Role" value={user.is_admin ? 'Student · Moderator' : 'Student'} s={s} />
                <IdRow label="Email alerts" value={user.notify_email === false ? 'Off' : 'On'} s={s} />
                <IdRow label="Status" value="Active" s={s} last />
              </View>
            </View>
          </BrandGradient>

          {/* Tip of the day, as a quote */}
          <View style={s.quote}>
            <Text style={s.quoteMark}>“</Text>
            <View style={{ flex: 1 }}>
              <Text style={s.quoteText}>{tip[1]}</Text>
              <Text style={s.quoteBy}>— Campus tip of the day</Text>
            </View>
          </View>

          {/* Quick links */}
          <View style={s.featureGrid}>
            <Feature s={s} icon="help-buoy" color={c.lost} title="Report a lost item" sub="The campus keeps an eye out" onPress={() => report('lost')} />
            <Feature s={s} icon="hand-left" color={c.found} title="Report a found item" sub="Help it get back home" onPress={() => report('found')} />
            <Feature s={s} icon="albums" color={c.primary} title="My activity" sub="Your posts and responses" onPress={() => navigation.navigate('Activity')} />
            <Feature s={s} icon="compass" color={c.gold} title="Explore categories" sub="Browse by type of item" onPress={() => navigation.navigate('Explore')} />
          </View>

          {stats ? (
            <>
              <SectionHead eyebrow="At a glance" title="Campus numbers" />
              <View style={s.stats}>
                <StatTile s={s} color={c.lost} bg={tint(c.lost, isDark)} icon="help-buoy-outline" value={stats.lost_open} label="Still lost" onPress={() => setType('lost')} />
                <StatTile s={s} color={c.found} bg={tint(c.found, isDark)} icon="hand-left-outline" value={stats.found_open} label="Waiting for owner" onPress={() => setType('found')} />
                <StatTile s={s} color={c.gold} bg={tint(c.gold, isDark)} icon="ribbon-outline" value={stats.reunited} label="Returned" />
              </View>
            </>
          ) : null}

          <SectionHead eyebrow="Browse" title="By category" action="View all" onAction={() => navigation.navigate('Explore')} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.pillScroll} contentContainerStyle={s.pills}>
            {QUICK.map((name) => {
              const m = categoryMeta(name);
              return (
                <SpringPress key={name} onPress={() => setCategory(name)} scaleTo={0.95} style={[s.pill, { backgroundColor: tint(m.color, isDark) }]}>
                  <Ionicons name={m.icon} size={16} color={m.color} />
                  <Text style={s.pillText}>{name}</Text>
                </SpringPress>
              );
            })}
            <SpringPress onPress={() => setPicker(true)} scaleTo={0.95} style={[s.pill, s.pillMore]}>
              <Ionicons name="grid-outline" size={16} color={c.text} />
              <Text style={s.pillText}>All {CATEGORIES.length}</Text>
            </SpringPress>
          </ScrollView>

          {returned.length ? (
            <>
              <SectionHead eyebrow="Success stories" title="Recently returned" />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.pillScroll} contentContainerStyle={{ gap: 12, paddingHorizontal: 20 }}>
                {returned.map((it) => (
                  <SpringPress key={it.id} onPress={() => open(it.id)} scaleTo={0.97} style={s.returned}>
                    <Thumb category={it.category} uri={imageUrl(it.image_url)} size={52} radius={12} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={s.returnedTitle} numberOfLines={1}>{it.title}</Text>
                      <Text style={s.returnedMeta} numberOfLines={1}>Back with its owner · {timeAgo(it.resolved_at || it.created_at)}</Text>
                    </View>
                  </SpringPress>
                ))}
              </ScrollView>
            </>
          ) : null}

          <SectionHead eyebrow="Latest" title="New on campus" />
        </>
      ) : null}

      <View style={[s.filters, filtered && { marginTop: 18 }]}>
        <Toggle
          value={type} onChange={setType}
          options={[{ value: 'all', label: 'All' }, { value: 'lost', label: 'Lost', dot: c.lost }, { value: 'found', label: 'Found', dot: c.found }]}
        />
        <PropChip
          icon={cat ? cat.icon : 'pricetag-outline'} iconColor={cat?.color} value={category} placeholder="Category"
          onPress={() => setPicker(true)} onClear={() => setCategory(null)}
        />
        {loaded ? <Text style={s.count}>{items.length} {items.length === 1 ? 'item' : 'items'}</Text> : null}
      </View>
      <ErrorText>{error}</ErrorText>
    </View>
  );

  // Footer, like the bottom of a university page
  const footer = loaded && !filtered ? (
    <View style={s.footer}>
      <View style={s.footerBrand}>
        <BrandMark size={28} />
        <Text style={s.footerTitle}>Campus Lost & Found</Text>
      </View>
      <Text style={s.footerText}>A safe place for students to report and recover lost items. Contact details stay private until you approve a response.</Text>
      <View style={s.footerLinks}>
        {[['How it works', 'Profile'], ['Explore categories', 'Explore'], ['My activity', 'Activity']].map(([label, to]) => (
          <Pressable key={label} onPress={() => navigation.navigate(to)} hitSlop={6}>
            <Text style={s.footerLink}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  ) : null;

  return (
    <View style={[ui.screen, { backgroundColor: c.bg }]}>
      <FlatList
        key={`grid-${cols}`} // numColumns can't change on the fly, so remount when it does
        contentContainerStyle={[ui.content, { maxWidth: 1240, paddingBottom: 120 }]}
        data={loaded ? items : Array.from({ length: cols * 2 }, (_, i) => ({ id: `sk${i}`, skeleton: true }))}
        numColumns={cols}
        columnWrapperStyle={{ gap: 14 }}
        keyExtractor={(i) => String(i.id)}
        ListHeaderComponent={header}
        ItemSeparatorComponent={() => <View style={{ height: 24 }} />}
        renderItem={({ item, index }) => (
          <View style={{ flex: 1 / cols }}>
            {item.skeleton ? <GridCardSkeleton /> : (
              <GridCard item={item} index={index} onPress={() => open(item.id)} />
            )}
          </View>
        )}
        ListEmptyComponent={
          !loaded || error ? null : filtered ? (
            <EmptyState
              icon="search-outline" title="No matching items"
              subtitle="Try a different category or fewer words."
              action={<Chip label="Clear filters" icon="close" onPress={clearFilters} />}
            />
          ) : (
            <EmptyState
              icon="file-tray-outline" title="Nothing reported yet"
              subtitle="Lost or found something? Report it and the campus will help."
              action={<Chip label="Report an item" icon="add" onPress={() => navigation.navigate('Report')} />}
            />
          )
        }
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.muted} />}
        ListFooterComponent={footer}
        keyboardShouldPersistTaps="handled"
      />
      <CategorySheet visible={picker} onClose={() => setPicker(false)} value={category} onPick={setCategory} />
    </View>
  );
}

function Chipish({ icon, text, s }) {
  return (
    <View style={s.chipish}>
      <Ionicons name={icon} size={14} color="#FFFFFF" />
      <Text style={s.chipishText}>{text}</Text>
    </View>
  );
}

function IdRow({ label, value, s, last }) {
  return (
    <View style={[s.idRow, !last && s.idRowBorder]}>
      <Text style={s.idLabel}>{label}</Text>
      <Text style={s.idValue} numberOfLines={1}>{value}</Text>
    </View>
  );
}

// A quick-link card with a coloured icon and a soft shape in the corner
function Feature({ icon, color, title, sub, onPress, s }) {
  const { isDark } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ hovered, pressed }) => [s.feature, (hovered || pressed) && { transform: [{ translateY: -2 }], borderColor: color }]}>
      <View style={[s.featureBlob, { backgroundColor: tint(color, isDark) }]} />
      <View style={[s.featureIcon, { backgroundColor: tint(color, isDark) }]}><Ionicons name={icon} size={22} color={color} /></View>
      <Text style={s.featureTitle}>{title}</Text>
      <Text style={s.featureSub}>{sub}</Text>
    </Pressable>
  );
}

function StatTile({ value, label, icon, color, bg, onPress, s }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [s.statTile, { backgroundColor: bg }, pressed && { opacity: 0.8 }]}>
      <Ionicons name={icon} size={18} color={color} />
      <Text style={[s.statValue, { color }]}>{value}</Text>
      <Text style={s.statLabel} numberOfLines={2}>{label}</Text>
    </Pressable>
  );
}

const makeStyles = (c) => ({
  nameChip: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingLeft: 6, paddingRight: 12, borderRadius: 999, borderWidth: 1, borderColor: c.divider, backgroundColor: c.card },
  nameChipText: { fontFamily: font.bold, fontSize: 14, color: c.text },
  searchCardRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 },
  profileChip: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, paddingLeft: 6, paddingRight: 16, borderRadius: 16, borderWidth: 1, borderColor: c.divider, backgroundColor: c.surface, maxWidth: 340 },
  profileChipName: { fontFamily: font.bold, fontSize: 14, color: c.text, textTransform: 'uppercase', letterSpacing: 0.3 },
  profileChipSub: { fontFamily: font.regular, fontSize: 12, color: c.muted, marginTop: 1 },
  topEyebrow: { fontFamily: font.bold, fontSize: 11, color: c.gold, textTransform: 'uppercase', letterSpacing: 1.2 },
  topTitle: { fontFamily: font.serif, fontSize: 28, color: c.text, marginTop: 2 },
  dateChip: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: c.divider, backgroundColor: c.card },
  dateText: { fontFamily: font.semibold, fontSize: 13, color: c.text },
  searchCard: { padding: 12, borderRadius: 20, backgroundColor: c.card, borderWidth: 1, borderColor: c.divider },

  banner: { borderRadius: 24, padding: 22, marginTop: 16, overflow: 'hidden' },
  bannerRow: { flexDirection: 'row', gap: 20 },
  bannerEyebrow: { fontFamily: font.semibold, fontSize: 12, color: 'rgba(255,255,255,0.8)', textTransform: 'uppercase', letterSpacing: 1 },
  bannerTitle: { fontFamily: font.serif, fontSize: 32, lineHeight: 38, color: '#FFFFFF', marginTop: 6 },
  bannerText: { fontFamily: font.regular, fontSize: 14.5, lineHeight: 21, color: 'rgba(255,255,255,0.9)', marginTop: 8, maxWidth: 560 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 },
  chipish: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.14)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.28)' },
  chipishText: { fontFamily: font.semibold, fontSize: 12.5, color: '#FFFFFF' },
  idCard: { borderRadius: 18, padding: 16, backgroundColor: 'rgba(5,16,40,0.35)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)', alignSelf: 'stretch' },
  idHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  idTitle: { fontFamily: font.serifSemi, fontSize: 18, color: '#FFFFFF' },
  idRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9 },
  idRowBorder: { borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.12)' },
  idLabel: { width: 92, fontFamily: font.semibold, fontSize: 12.5, color: 'rgba(255,255,255,0.7)' },
  idValue: { flex: 1, fontFamily: font.semibold, fontSize: 13, color: '#FFFFFF' },

  quote: { flexDirection: 'row', gap: 14, marginTop: 16, padding: 18, paddingLeft: 20, borderRadius: 20, backgroundColor: c.card, borderWidth: 1, borderColor: c.divider, borderLeftWidth: 4, borderLeftColor: c.primary },
  quoteMark: { fontFamily: font.quote, fontSize: 56, lineHeight: 52, color: c.primary, marginTop: -4 },
  quoteText: { fontFamily: font.quote, fontStyle: 'italic', fontSize: 17, lineHeight: 25, color: c.text },
  quoteBy: { fontFamily: font.bold, fontSize: 11, color: c.gold, textTransform: 'uppercase', letterSpacing: 1.2, marginTop: 8, textAlign: 'right' },

  featureGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 16 },
  feature: { flexGrow: 1, flexBasis: '22%', minWidth: 140, minHeight: 130, padding: 16, borderRadius: 20, backgroundColor: c.card, borderWidth: 1, borderColor: c.divider, overflow: 'hidden' },
  featureBlob: { position: 'absolute', top: -34, right: -34, width: 110, height: 110, borderRadius: 55 },
  featureIcon: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 14 },
  featureTitle: { fontFamily: font.bold, fontSize: 15.5, color: c.text },
  featureSub: { fontFamily: font.regular, fontSize: 13, color: c.muted, marginTop: 3 },

  topRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },
  brand: { flex: 1, fontFamily: font.serifSemi, fontSize: 18, color: c.text },
  avatar: { borderRadius: 999 },

  hero: { borderRadius: 24, padding: 20, paddingTop: 22, overflow: 'hidden' },
  heroEyebrow: { fontFamily: font.semibold, fontSize: 12, color: 'rgba(255,255,255,0.75)', textTransform: 'uppercase', letterSpacing: 1 },
  heroTitle: { fontFamily: font.serif, fontSize: 30, lineHeight: 36, color: '#fff', marginTop: 8 },
  heroSub: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: 'rgba(255,255,255,0.85)', marginTop: 6 },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, paddingHorizontal: 16,
    backgroundColor: c.surface, borderRadius: 14,
  },
  searchInput: {
    flex: 1, height: '100%', fontFamily: font.medium, fontSize: 15, color: c.text,
    ...(Platform.OS === 'web' && { outlineStyle: 'none' }),
  },
  kbd: {
    fontFamily: font.semibold, fontSize: 11, color: c.faint, borderWidth: 1, borderColor: c.border,
    borderRadius: 5, paddingHorizontal: 6, paddingVertical: 1,
  },
  heroActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
  heroBtn: { flexGrow: 1, flexBasis: 150, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 46, borderRadius: 12, paddingHorizontal: 14 },
  heroBtnSolid: { backgroundColor: '#F2C14E' },
  heroBtnOutline: { borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.7)' },
  heroBtnText: { fontFamily: font.bold, fontSize: 14.5, color: '#fff' },

  status: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14, paddingHorizontal: 4 },
  liveDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { flex: 1, fontFamily: font.regular, fontSize: 12.5, color: c.muted, lineHeight: 18 },
  statusStrong: { fontFamily: font.semibold, color: c.text },

  sectionHead: { flexDirection: 'row', alignItems: 'flex-end', marginTop: 28, marginBottom: 12 },
  eyebrow: { fontFamily: font.bold, fontSize: 11, color: c.gold, textTransform: 'uppercase', letterSpacing: 1.2 },
  sectionTitle: { fontFamily: font.serif, fontSize: 21, color: c.text, marginTop: 2 },
  viewAll: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingBottom: 3 },
  viewAllText: { fontFamily: font.semibold, fontSize: 13, color: c.primary },

  stats: { flexDirection: 'row', gap: 10 },
  statTile: { flex: 1, borderRadius: 16, padding: 12 },
  statValue: { fontFamily: font.extrabold, fontSize: 24, letterSpacing: -0.6, marginTop: 6 },
  statLabel: { fontFamily: font.medium, fontSize: 12, color: c.muted, marginTop: 1 },

  pillScroll: { marginHorizontal: -20 },
  pills: { gap: 8, paddingHorizontal: 20 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 38, paddingHorizontal: 14, borderRadius: 999 },
  pillMore: { borderWidth: 1, borderColor: c.border },
  pillText: { fontFamily: font.semibold, fontSize: 13, color: c.text },

  returned: {
    flexDirection: 'row', alignItems: 'center', gap: 12, width: 250, padding: 10, borderRadius: 16,
    borderWidth: 1, borderColor: c.divider, backgroundColor: c.card,
  },
  returnedTitle: { fontFamily: font.semibold, fontSize: 14, color: c.text },
  returnedMeta: { fontFamily: font.regular, fontSize: 12, color: c.found, marginTop: 3 },

  tip: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, marginTop: 24 },
  tipIcon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  tipLabel: { fontFamily: font.bold, fontSize: 11, textTransform: 'uppercase', letterSpacing: 1 },
  tipText: { fontFamily: font.medium, fontSize: 13.5, color: c.text, marginTop: 2, lineHeight: 19 },

  filters: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  count: { flex: 1, textAlign: 'right', fontFamily: font.medium, fontSize: 13, color: c.faint },

  footer: { marginTop: 40, paddingTop: 22, borderTopWidth: 1, borderTopColor: c.divider, gap: 10 },
  footerBrand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  footerTitle: { fontFamily: font.serifSemi, fontSize: 16, color: c.text },
  footerText: { fontFamily: font.regular, fontSize: 13, color: c.muted, lineHeight: 19, maxWidth: 520 },
  footerLinks: { flexDirection: 'row', flexWrap: 'wrap', gap: 18, marginTop: 4 },
  footerLink: { fontFamily: font.semibold, fontSize: 13, color: c.primary },
});
