import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Platform, Pressable, RefreshControl, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { api, imageUrl } from '../api';
import { useAuth } from '../AuthContext';
import { CATEGORIES, categoryMeta } from '../config';
import GridCard, { GridCardSkeleton } from '../GridCard';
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
    <View style={{ paddingTop: insets.top + 14 }}>
      <View style={s.topRow}>
        <View style={{ flex: 1 }}>
          <Text style={s.hello}>{greeting()}</Text>
          <Text style={s.name} numberOfLines={1}>Hi, {firstName}</Text>
        </View>
        <Pressable onPress={() => navigation.navigate('Profile')} accessibilityLabel="Profile" style={s.avatar}>
          <Avatar name={user.name} size={40} />
        </Pressable>
      </View>

      <View style={s.search}>
        <Ionicons name="search" size={17} color={c.faint} />
        <TextInput
          ref={searchRef} value={query} onChangeText={setQuery} placeholder="Search keys, ID card, library…" placeholderTextColor={c.faint}
          returnKeyType="search" style={s.searchInput}
        />
        {query ? (
          <Pressable onPress={() => setQuery('')} hitSlop={10} accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={17} color={c.faint} />
          </Pressable>
        ) : Platform.OS === 'web' ? <Text style={s.kbd}>/</Text> : null}
      </View>

      {!filtered ? (
        <>
          {/* Two big ways in */}
          <View style={s.actions}>
            <ActionCard s={s} color={c.lost} bg={tint(c.lost, isDark)} icon="help-buoy-outline" title="I lost something" sub="Post it in about a minute" onPress={() => report('lost')} />
            <ActionCard s={s} color={c.found} bg={tint(c.found, isDark)} icon="hand-left-outline" title="I found something" sub="Help it get back home" onPress={() => report('found')} />
          </View>

          {/* Live campus numbers */}
          {stats ? (
            <View style={s.stats}>
              <StatTile s={s} color={c.lost} bg={tint(c.lost, isDark)} value={stats.lost_open} label="Still lost" onPress={() => setType('lost')} />
              <StatTile s={s} color={c.found} bg={tint(c.found, isDark)} value={stats.found_open} label="Waiting for owner" onPress={() => setType('found')} />
              <StatTile s={s} color={c.primary} bg={tint(c.primary, isDark)} value={stats.reunited} label="Returned" />
            </View>
          ) : null}

          {/* Quick categories */}
          <Text style={s.section}>Browse by category</Text>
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

          {/* Proof that it works: recently returned items */}
          {returned.length ? (
            <>
              <View style={s.sectionRow}>
                <Text style={[s.section, { marginTop: 0, marginBottom: 0 }]}>Recently returned</Text>
                <Ionicons name="checkmark-circle" size={18} color={c.found} />
              </View>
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

          {/* Tip of the day */}
          <View style={[s.tip, { backgroundColor: tint(c.warn, isDark) }]}>
            <View style={[s.tipIcon, { backgroundColor: c.bg }]}><Ionicons name={tip[0]} size={18} color={c.warn} /></View>
            <View style={{ flex: 1 }}>
              <Text style={[s.tipLabel, { color: c.warn }]}>Tip</Text>
              <Text style={s.tipText}>{tip[1]}</Text>
            </View>
          </View>
        </>
      ) : null}

      <View style={s.filters}>
        <Toggle
          value={type} onChange={setType}
          options={[{ value: 'all', label: 'All' }, { value: 'lost', label: 'Lost', dot: c.lost }, { value: 'found', label: 'Found', dot: c.found }]}
        />
        <PropChip
          icon={cat ? cat.icon : 'pricetag-outline'} iconColor={cat?.color} value={category} placeholder="Category"
          onPress={() => setPicker(true)} onClear={() => setCategory(null)}
        />
      </View>

      <View style={s.headingRow}>
        <Text style={s.heading}>{filtered ? 'Results' : 'New on campus'}</Text>
        {loaded ? <Text style={s.count}>{items.length} {items.length === 1 ? 'item' : 'items'}</Text> : null}
      </View>
      <ErrorText>{error}</ErrorText>
    </View>
  );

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
        keyboardShouldPersistTaps="handled"
      />
      <CategorySheet visible={picker} onClose={() => setPicker(false)} value={category} onPick={setCategory} />
    </View>
  );
}

function ActionCard({ icon, title, sub, color, bg, onPress, s }) {
  // The wrapper makes each card take half the row (SpringPress styles only its inner view)
  return (
    <View style={{ flex: 1 }}>
      <SpringPress onPress={onPress} scaleTo={0.97} style={[s.action, { backgroundColor: bg }]} accessibilityRole="button" accessibilityLabel={title}>
        <View style={[s.actionIcon, { backgroundColor: color }]}><Ionicons name={icon} size={22} color="#fff" /></View>
        <Text style={s.actionTitle}>{title}</Text>
        <Text style={s.actionSub}>{sub}</Text>
        <Ionicons name="arrow-forward" size={16} color={color} style={s.actionArrow} />
      </SpringPress>
    </View>
  );
}

function StatTile({ value, label, color, bg, onPress, s }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [s.statTile, { backgroundColor: bg }, pressed && { opacity: 0.8 }]}>
      <Text style={[s.statValue, { color }]}>{value}</Text>
      <Text style={s.statLabel} numberOfLines={2}>{label}</Text>
    </Pressable>
  );
}

const makeStyles = (c) => ({
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  hello: { fontFamily: font.medium, fontSize: 14, color: c.muted },
  name: { fontFamily: font.bold, fontSize: 26, color: c.text, letterSpacing: -0.7, marginTop: 2 },
  avatar: { borderRadius: 999 },
  search: {
    flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, paddingHorizontal: 16,
    backgroundColor: c.surface, borderRadius: 14, borderWidth: 1, borderColor: c.divider,
  },
  searchInput: {
    flex: 1, height: '100%', fontFamily: font.medium, fontSize: 15, color: c.text,
    ...(Platform.OS === 'web' && { outlineStyle: 'none' }),
  },
  kbd: {
    fontFamily: font.semibold, fontSize: 11, color: c.faint, borderWidth: 1, borderColor: c.border,
    borderRadius: 5, paddingHorizontal: 6, paddingVertical: 1,
  },

  actions: { flexDirection: 'row', gap: 12, marginTop: 18 },
  action: { flex: 1, borderRadius: 18, padding: 16, minHeight: 132 },
  actionIcon: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  actionTitle: { fontFamily: font.bold, fontSize: 16, color: c.text, letterSpacing: -0.3 },
  actionSub: { fontFamily: font.regular, fontSize: 12.5, color: c.muted, marginTop: 3, lineHeight: 17 },
  actionArrow: { position: 'absolute', top: 16, right: 16 },

  stats: { flexDirection: 'row', gap: 10, marginTop: 12 },
  statTile: { flex: 1, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 12 },
  statValue: { fontFamily: font.extrabold, fontSize: 24, letterSpacing: -0.6 },
  statLabel: { fontFamily: font.medium, fontSize: 12, color: c.muted, marginTop: 1 },

  section: { fontFamily: font.bold, fontSize: 16, color: c.text, letterSpacing: -0.3, marginTop: 26, marginBottom: 12 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 26, marginBottom: 12 },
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

  tip: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, marginTop: 22 },
  tipIcon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  tipLabel: { fontFamily: font.bold, fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.6 },
  tipText: { fontFamily: font.medium, fontSize: 13.5, color: c.text, marginTop: 2, lineHeight: 19 },

  filters: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 26 },
  headingRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 18, marginBottom: 14 },
  heading: { fontFamily: font.bold, fontSize: 16, color: c.text, letterSpacing: -0.3 },
  count: { fontFamily: font.medium, fontSize: 13, color: c.faint },
});
