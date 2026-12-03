import { useEffect, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';
import { api } from '../api';
import { categoryMeta } from '../config';
import { PageTitle, SectionHead } from '../hero';
import { font, tint, useStyles, useTheme } from '../theme';
import { Button, CategorySheet, ErrorText, Field, formatDate, PropChip, Sheet, Toggle, useUi } from '../ui';

const localDate = (daysBack = 0) => {
  const d = new Date(Date.now() - daysBack * 86_400_000); // local date, not UTC
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
// Same rule as the server: a real YYYY-MM-DD date, not in the future
const validDate = (text) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return false;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return d.getFullYear() === +m[1] && d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] && +m[1] >= 2000 && d <= new Date();
};
const emptyForm = (type = 'lost') => ({
  type, title: '', category: null, location: '', date_occurred: localDate(), description: '',
});
const DAYS = [['Today', 0], ['Yesterday', 1], ['2 days ago', 2], ['3 days ago', 3]];
const PLACES = ['Library', 'Canteen', 'Main gate', 'Hostel', 'Parking', 'Auditorium', 'Sports ground', 'Computer lab'];

// Linear-style composer: a big title, a description, then property chips that each open a small picker
export default function PostScreen({ navigation, route }) {
  const { colors: c, isDark } = useTheme();
  const s = useStyles(makeStyles);
  const ui = useUi();
  const { width } = useWindowDimensions();
  const wide = width >= 760;
  const [form, setForm] = useState(() => emptyForm(route.params?.type));
  const [photo, setPhoto] = useState(null);
  const [picker, setPicker] = useState(null); // 'category' | 'place' | 'date'
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Other screens can open this tab with a type already chosen
  useEffect(() => {
    if (route.params?.type) setForm((f) => ({ ...f, type: route.params.type }));
  }, [route.params?.type, route.params?.t]);

  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const isLost = form.type === 'lost';
  const missing = [!form.title.trim() && 'a title', !form.category && 'a category', !form.location.trim() && 'a place', !validDate(form.date_occurred) && 'a valid date'].filter(Boolean);
  const hint = missing.length ? `Add ${missing.length > 1 ? `${missing.slice(0, -1).join(', ')} and ${missing.at(-1)}` : missing[0]}` : 'Ready to post';

  async function pickPhoto(fromCamera) {
    const options = { mediaTypes: ['images'], quality: 0.6 };
    if (fromCamera) {
      const { granted } = await ImagePicker.requestCameraPermissionsAsync();
      if (!granted) return setError('Camera permission is needed to take a photo');
    }
    const result = fromCamera
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
    if (!result.canceled) setPhoto(result.assets[0]);
  }

  async function submit() {
    setError('');
    if (missing.length) return setError(`${hint} first`);

    const data = new FormData();
    Object.entries(form).forEach(([k, v]) => data.append(k, v));
    if (photo) {
      const name = photo.fileName || 'photo.jpg';
      if (Platform.OS === 'web') {
        // On web the picker gives a blob/data URI, so convert it to a real Blob
        data.append('image', await (await fetch(photo.uri)).blob(), name);
      } else {
        data.append('image', { uri: photo.uri, name, type: photo.mimeType || 'image/jpeg' });
      }
    }

    setBusy(true);
    try {
      const { item } = await api('/items', { method: 'POST', form: data });
      setForm(emptyForm(form.type));
      setPhoto(null);
      navigation.navigate('ItemDetail', { id: item.id, justPosted: true });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const dayLabel = DAYS.find(([, n]) => localDate(n) === form.date_occurred)?.[0] || (validDate(form.date_occurred) ? formatDate(form.date_occurred) : 'Check the date');
  const cat = form.category ? categoryMeta(form.category) : null;
  const accent = isLost ? c.lost : c.found;
  const done = 4 - missing.length;
  const postButton = (
    <Button title={isLost ? 'Post lost item' : 'Post found item'} onPress={submit} loading={busy} disabled={missing.length > 0} />
  );

  const composer = (
    <>
      {/* Coloured band: changes with lost / found */}
      {wide ? <Text style={s.wideEyebrow}>New report</Text> : <PageTitle eyebrow="New report" title={isLost ? 'Report a lost item' : 'Report a found item'} subtitle={isLost ? 'The campus will keep an eye out for it.' : 'Help it get back to its owner.'} />}
      {wide ? <Text style={s.wideTitle}>{isLost ? 'Report a lost item' : 'Report a found item'}</Text> : null}
      <Toggle
          value={form.type} onChange={set('type')} style={{ marginBottom: 8 }}
          options={[{ value: 'lost', label: 'I lost something', dot: c.lost }, { value: 'found', label: 'I found something', dot: c.found }]}
        />

      {/* Progress */}
      <View style={s.progressRow}>
        <Text style={s.progressText}>{done} of 4 details added</Text>
        <Text style={[s.progressText, { color: accent }]}>{done === 4 ? 'Ready to post' : ''}</Text>
      </View>
      <View style={s.progressTrack}><View style={[s.progressFill, { width: `${(done / 4) * 100}%`, backgroundColor: accent }]} /></View>

      <SectionHead eyebrow="Step 1" title="What is it?" style={{ marginTop: 4 }} />
      <View style={s.inputCard}>
        <TextInput
          value={form.title} onChangeText={set('title')} maxLength={80}
          placeholder={isLost ? 'What did you lose?' : 'What did you find?'}
          placeholderTextColor={c.faint} style={s.title}
        />
        <TextInput
          value={form.description} onChangeText={set('description')} multiline maxLength={1000}
          placeholder={isLost ? 'Add details: colour, brand, marks, what was inside…' : 'Describe it in general terms. Keep one detail back to check the real owner.'}
          placeholderTextColor={c.faint} style={s.description}
        />
      </View>

      <SectionHead eyebrow="Step 2" title="Where and when" style={{ marginTop: 24 }} />
      <View style={s.chips}>
        <PropChip icon={cat ? cat.icon : 'pricetag-outline'} iconColor={cat?.color} value={form.category} placeholder="Category" onPress={() => setPicker('category')} />
        <PropChip icon="location-outline" value={form.location.trim()} placeholder={isLost ? 'Where you lost it' : 'Where you found it'} onPress={() => setPicker('place')} />
        <PropChip icon="calendar-outline" value={dayLabel} onPress={() => setPicker('date')} />
      </View>

      <SectionHead eyebrow="Step 3 · optional" title="Add a photo" style={{ marginTop: 24 }} />
      {photo ? (
        <View style={s.photoWrap}>
          <Image source={{ uri: photo.uri }} style={s.photo} />
          <Pressable style={s.removePhoto} onPress={() => setPhoto(null)} accessibilityLabel="Remove photo">
            <Ionicons name="close" size={16} color="#fff" />
          </Pressable>
        </View>
      ) : (
        <View style={s.photoRow}>
          <Pressable onPress={() => pickPhoto(false)} style={({ hovered }) => [s.drop, hovered && { borderColor: accent }]} accessibilityRole="button">
            <View style={[s.dropIcon, { backgroundColor: tint(c.primary, isDark) }]}><Ionicons name="images-outline" size={22} color={c.primary} /></View>
            <Text style={s.dropTitle}>Add a photo</Text>
            <Text style={s.dropSub}>Posts with a photo are recognised much faster</Text>
          </Pressable>
          {Platform.OS !== 'web' ? (
            <Pressable onPress={() => pickPhoto(true)} style={({ pressed }) => [s.drop, s.dropSmall, pressed && { borderColor: accent }]} accessibilityRole="button">
              <View style={[s.dropIcon, { backgroundColor: tint(c.primary, isDark) }]}><Ionicons name="camera-outline" size={22} color={c.primary} /></View>
              <Text style={s.dropTitle}>Camera</Text>
            </Pressable>
          ) : null}
        </View>
      )}

      {/* A tip that fits what they are doing */}
      <View style={[s.tip, { backgroundColor: tint(c.warn, isDark) }]}>
        <Ionicons name={isLost ? 'search-outline' : 'key-outline'} size={18} color={c.warn} />
        <Text style={s.tipText}>
          {isLost
            ? 'Check Home first: someone may already have found it. Matching posts are also emailed to you automatically.'
            : 'Keep one detail out of the description (a sticker, the lock screen, what is inside). Ask the owner for it before handing over.'}
        </Text>
      </View>

      <ErrorText>{error}</ErrorText>
    </>
  );

  return (
    <View style={[ui.screen, { backgroundColor: c.bg }]}>
      <ScrollView contentContainerStyle={[s.page, wide && s.pageWide]} keyboardShouldPersistTaps="handled">
        {wide ? (
          <View style={s.card}>
            {composer}
            <View style={s.cardFooter}>
              <Text style={s.footHint}>{hint}</Text>
              {postButton}
            </View>
          </View>
        ) : composer}
      </ScrollView>

      {!wide ? (
        <View style={s.bar}>
          <Text style={s.footHint}>{hint}</Text>
          {postButton}
        </View>
      ) : null}

      <CategorySheet visible={picker === 'category'} onClose={() => setPicker(null)} value={form.category} onPick={set('category')} />

      <Sheet visible={picker === 'place'} onClose={() => setPicker(null)} title={isLost ? 'Where did you lose it?' : 'Where did you find it?'}>
        <Field icon="location-outline" value={form.location} onChangeText={set('location')} placeholder="e.g. Library, 2nd floor" autoFocus maxLength={100} onSubmitEditing={() => setPicker(null)} />
        <View style={s.suggestions}>
          {PLACES.map((p) => (
            <Pressable key={p} onPress={() => set('location')(p)} style={[s.suggestion, form.location === p && s.suggestionActive]}>
              <Text style={[s.suggestionText, form.location === p && { color: c.bg }]}>{p}</Text>
            </Pressable>
          ))}
        </View>
        <Button title="Done" onPress={() => setPicker(null)} style={{ marginTop: 18 }} />
      </Sheet>

      <Sheet visible={picker === 'date'} onClose={() => setPicker(null)} title="When?">
        {DAYS.map(([label, n]) => {
          const active = form.date_occurred === localDate(n);
          return (
            <Pressable
              key={label}
              onPress={() => { set('date_occurred')(localDate(n)); setPicker(null); }}
              style={({ hovered }) => [s.row, (active || hovered) && { backgroundColor: c.surface }]}
            >
              <Text style={s.catText}>{label}</Text>
              <Text style={s.dateSub}>{formatDate(localDate(n))}</Text>
              {active ? <Ionicons name="checkmark" size={16} color={c.text} /> : null}
            </Pressable>
          );
        })}
        <Field
          icon="calendar-outline" value={form.date_occurred} onChangeText={set('date_occurred')}
          placeholder="YYYY-MM-DD" hint="Or type an earlier date as YYYY-MM-DD" style={{ marginTop: 14, marginBottom: 0 }}
        />
      </Sheet>
    </View>
  );
}

const makeStyles = (c) => ({
  wideEyebrow: { fontFamily: font.bold, fontSize: 11, color: c.gold, textTransform: 'uppercase', letterSpacing: 1.2 },
  wideTitle: { fontFamily: font.serif, fontSize: 28, color: c.text, marginTop: 4, marginBottom: 14 },
  page: { paddingHorizontal: 20, paddingTop: 0, paddingBottom: 150, width: '100%', maxWidth: 640, alignSelf: 'center' },
  pageWide: { maxWidth: 720, paddingTop: 48, paddingBottom: 64 },
  band: { borderRadius: 20, padding: 16 },
  bandTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  bandIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  bandTitle: { fontFamily: font.serif, fontSize: 22, color: c.text },
  bandSub: { fontFamily: font.regular, fontSize: 13, color: c.muted, marginTop: 2 },
  progressRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 18, marginBottom: 6 },
  progressText: { fontFamily: font.semibold, fontSize: 12, color: c.muted },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: c.surface, overflow: 'hidden', marginBottom: 16 },
  progressFill: { height: 6, borderRadius: 3 },
  inputCard: { borderRadius: 16, borderWidth: 1, borderColor: c.divider, backgroundColor: c.card, paddingHorizontal: 16, paddingVertical: 10 },
  label: { fontFamily: font.bold, fontSize: 14, color: c.text, marginTop: 20, marginBottom: 10 },
  optional: { fontFamily: font.regular, color: c.faint },
  photoRow: { flexDirection: 'row', gap: 10 },
  drop: { flex: 1, borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.border, padding: 16, alignItems: 'center', gap: 6 },
  dropSmall: { flex: 0, width: 110, justifyContent: 'center' },
  dropIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  dropTitle: { fontFamily: font.semibold, fontSize: 14, color: c.text },
  dropSub: { fontFamily: font.regular, fontSize: 12, color: c.muted, textAlign: 'center' },
  tip: { flexDirection: 'row', gap: 10, padding: 14, borderRadius: 14, marginTop: 20, alignItems: 'flex-start' },
  tipText: { flex: 1, fontFamily: font.medium, fontSize: 13, color: c.text, lineHeight: 19 },
  card: { borderRadius: 18, borderWidth: 1, borderColor: c.divider, backgroundColor: c.card, padding: 24, boxShadow: `0 20px 60px ${c.shadow}` },
  cardFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, marginTop: 8, paddingTop: 18, borderTopWidth: 1, borderTopColor: c.divider },

  title: {
    fontFamily: font.bold, fontSize: 22, letterSpacing: -0.5, color: c.text, paddingVertical: 4,
    ...(Platform.OS === 'web' && { outlineStyle: 'none' }),
  },
  description: {
    fontFamily: font.regular, fontSize: 15, lineHeight: 23, color: c.text, minHeight: 72, marginTop: 8, paddingVertical: 4,
    textAlignVertical: 'top', ...(Platform.OS === 'web' && { outlineStyle: 'none' }),
  },

  photoWrap: { alignSelf: 'flex-start' },
  photo: { width: 180, height: 180, borderRadius: 16, backgroundColor: c.surface },
  removePhoto: {
    position: 'absolute', top: 6, right: 6, width: 26, height: 26, borderRadius: 13,
    backgroundColor: 'rgba(0,0,0,0.65)', alignItems: 'center', justifyContent: 'center',
  },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  bar: {
    position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14,
    backgroundColor: c.bg, borderTopWidth: 1, borderTopColor: c.divider, paddingVertical: 12, paddingHorizontal: 20,
  },
  footHint: { flex: 1, fontFamily: font.medium, fontSize: 13, color: c.faint },

  row: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 42, paddingHorizontal: 12, borderRadius: 10 },
  catText: { flex: 1, fontFamily: font.medium, fontSize: 14, color: c.text },
  dateSub: { fontFamily: font.regular, fontSize: 13, color: c.faint },

  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  suggestion: { height: 32, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: c.border, justifyContent: 'center' },
  suggestionActive: { backgroundColor: c.text, borderColor: c.text },
  suggestionText: { fontFamily: font.medium, fontSize: 13, color: c.text },
});
