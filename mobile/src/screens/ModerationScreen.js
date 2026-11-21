import { useCallback, useState } from 'react';
import { FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { api, imageUrl } from '../api';
import { font, useStyles, useTheme } from '../theme';
import { Button, confirm, EmptyState, ErrorText, Skeleton, Thumb, timeAgo, useUi } from '../ui';

const REASON = { spam: 'Spam', fake: 'Fake', offensive: 'Offensive', personal_info: 'Personal details', other: 'Other' };

// For moderators (ADMIN_EMAILS on the server): reported and hidden posts, with hide, restore, delete and suspend
export default function ModerationScreen({ navigation }) {
  const { colors: c } = useTheme();
  const s = useStyles(makeStyles);
  const ui = useUi();
  const insets = useSafeAreaInsets();
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null); // id of the post being changed
  const [refreshing, setRefreshing] = useState(false);

  const [stats, setStats] = useState(null);

  const load = useCallback(async () => {
    try {
      const [reports, numbers] = await Promise.all([api('/admin/reports'), api('/admin/stats')]);
      setItems(reports.items);
      setStats(numbers);
      setError('');
    } catch (e) {
      setError(e.message);
      setItems((v) => v || []);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const act = async (id, fn) => {
    setBusy(id);
    setError('');
    try { await fn(); await load(); } catch (e) { setError(e.message); } finally { setBusy(null); }
  };
  const setHidden = (it, hidden) => act(it.id, () => api(`/admin/items/${it.id}`, { method: 'PATCH', body: { hidden } }));
  const remove = async (it) => {
    if (!(await confirm('Delete this post?', `"${it.title}" and its photo will be removed for good.`))) return;
    act(it.id, () => api(`/admin/items/${it.id}`, { method: 'DELETE' }));
  };
  const suspend = async (it, banned) => {
    if (banned && !(await confirm(`Suspend ${it.poster_name}?`, 'They will be logged out at once and all their posts will be hidden.'))) return;
    act(it.id, () => api(`/admin/users/${it.user_id}`, { method: 'PATCH', body: { banned } }));
  };

  const header = (
    <View style={{ paddingTop: insets.top + 6 }}>
      <Pressable onPress={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Home'))} style={s.back} accessibilityLabel="Back">
        <Ionicons name="chevron-back" size={18} color={c.text} />
      </Pressable>
      <Text style={ui.headerTitle}>Moderation</Text>
      <Text style={[ui.headerSubtitle, { marginBottom: 20 }]}>Campus numbers, then reported and hidden posts</Text>
      <ErrorText>{error}</ErrorText>

      {stats ? (
        <>
          <View style={[ui.panel, s.statGrid]}>
            <Stat s={s} value={stats.users} label="Verified students" sub={`+${stats.users_7d} this week`} />
            <Stat s={s} value={stats.posts} label="Posts" sub={`${stats.lost} lost · ${stats.found} found`} />
            <Stat s={s} value={`${stats.return_rate}%`} label="Returned" sub={`${stats.returned} items`} />
            <Stat s={s} value={formatHours(stats.median_hours_to_return)} label="Median time to return" sub="from post to returned" />
            <Stat s={s} value={stats.responses} label="Responses" sub={`${stats.approved} approved`} />
            <Stat s={s} value={stats.posts ? `${Math.round((stats.with_photo / stats.posts) * 100)}%` : '–'} label="Posts with a photo" sub={`${stats.reports} reports · ${stats.hidden} hidden`} />
          </View>
          {stats.top_places.length ? (
            <Text style={s.places}>
              <Text style={s.placesLabel}>Top places in posts</Text>
              {stats.top_places.map((p) => `${p.name} (${p.n})`).join(' · ')}
            </Text>
          ) : null}
        </>
      ) : null}
      <Text style={[ui.section, { marginTop: 26 }]}>
        {items ? `To review · ${items.filter((i) => i.hidden).length} hidden, ${items.length} reported or hidden` : 'To review'}
      </Text>
    </View>
  );

  return (
    <FlatList
      style={[ui.screen, { backgroundColor: c.bg }]}
      contentContainerStyle={[ui.content, { paddingBottom: 60 }]}
      data={items || []}
      keyExtractor={(it) => String(it.id)}
      ListHeaderComponent={header}
      ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={c.muted} />}
      ListEmptyComponent={items ? (
        <EmptyState icon="shield-checkmark-outline" title="Nothing to review" subtitle="Reported posts show up here. A post reported by 3 people is hidden automatically." />
      ) : (
        <View style={{ gap: 12 }}>{[0, 1].map((i) => <Skeleton key={i} height={150} radius={14} />)}</View>
      )}
      renderItem={({ item: it }) => (
        <View style={[ui.panel, s.card]}>
          <Pressable onPress={() => navigation.navigate('ItemDetail', { id: it.id })} style={s.head}>
            <Thumb category={it.category} uri={imageUrl(it.image_url)} size={52} radius={10} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.title} numberOfLines={1}>{it.title}</Text>
              <Text style={s.meta} numberOfLines={1}>{it.poster_name} · {it.poster_email}</Text>
              <View style={s.tags}>
                <Tag s={s} color={it.hidden ? c.warn : c.found} label={it.hidden ? 'Hidden' : 'Visible'} />
                {it.poster_banned ? <Tag s={s} color={c.danger} label="Poster suspended" /> : null}
                {it.report_count ? <Tag s={s} color={c.muted} label={`${it.report_count} ${it.report_count === 1 ? 'report' : 'reports'}`} /> : null}
              </View>
            </View>
          </Pressable>

          {it.reports.length ? (
            <View style={s.reports}>
              {it.reports.slice(0, 4).map((r, i) => (
                <Text key={i} style={s.reportLine} numberOfLines={2}>
                  <Text style={s.reportReason}>{REASON[r.reason] || r.reason}</Text>{r.note ? `  ${r.note}` : ''}
                </Text>
              ))}
              {it.last_reported ? <Text style={s.meta}>Last report {timeAgo(it.last_reported)}</Text> : null}
            </View>
          ) : null}

          <View style={s.actions}>
            {it.hidden
              ? <Button title="Restore" size="sm" variant="secondary" onPress={() => setHidden(it, false)} disabled={busy === it.id} />
              : <Button title="Hide" size="sm" variant="secondary" onPress={() => setHidden(it, true)} disabled={busy === it.id} />}
            <Button title="Delete" size="sm" variant="danger" onPress={() => remove(it)} disabled={busy === it.id} />
            {it.poster_banned
              ? <Button title="Unsuspend poster" size="sm" variant="outline" onPress={() => suspend(it, false)} disabled={busy === it.id} />
              : <Button title="Suspend poster" size="sm" variant="outline" onPress={() => suspend(it, true)} disabled={busy === it.id} />}
          </View>
        </View>
      )}
    />
  );
}

const formatHours = (h) => (h == null ? '–' : h < 1 ? `${Math.round(h * 60)} min` : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} days`);

function Stat({ value, label, sub, s }) {
  return (
    <View style={s.stat}>
      <Text style={s.statValue}>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
      <Text style={s.statSub}>{sub}</Text>
    </View>
  );
}

function Tag({ label, color, s }) {
  return (
    <View style={s.tag}>
      <View style={[s.tagDot, { backgroundColor: color }]} />
      <Text style={s.tagText}>{label}</Text>
    </View>
  );
}

const makeStyles = (c) => ({
  back: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', marginLeft: -8, marginBottom: 10 },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  stat: { width: '50%', minWidth: 150, flexGrow: 1, padding: 14, borderColor: c.divider, borderBottomWidth: 1, borderRightWidth: 1, marginRight: -1, marginBottom: -1 },
  statValue: { fontFamily: font.bold, fontSize: 22, color: c.text, letterSpacing: -0.5 },
  statLabel: { fontFamily: font.semibold, fontSize: 13, color: c.text, marginTop: 2 },
  statSub: { fontFamily: font.regular, fontSize: 12, color: c.faint, marginTop: 2 },
  places: { fontFamily: font.regular, fontSize: 13, color: c.muted, marginTop: 12, lineHeight: 19 },
  placesLabel: { fontFamily: font.semibold, color: c.text },
  card: { padding: 14, gap: 12 },
  head: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  title: { fontFamily: font.semibold, fontSize: 15, color: c.text },
  meta: { fontFamily: font.regular, fontSize: 12, color: c.faint, marginTop: 2 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 6 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  tagDot: { width: 6, height: 6, borderRadius: 3 },
  tagText: { fontFamily: font.medium, fontSize: 12, color: c.muted },
  reports: { borderTopWidth: 1, borderTopColor: c.divider, paddingTop: 10, gap: 4 },
  reportLine: { fontFamily: font.regular, fontSize: 13, color: c.muted, lineHeight: 19 },
  reportReason: { fontFamily: font.semibold, color: c.text },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
