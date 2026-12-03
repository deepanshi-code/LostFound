// Shared page furniture in the university style: a blue hero band with a serif title and real photos,
// and section headings with a small gold label.
import { Image, Pressable, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BrandGradient } from './decor';
import { font, useStyles, useTheme } from './theme';

const PHOTOS = {
  bottle: require('../assets/welcome/water-bottle.jpg'),
  glasses: require('../assets/welcome/spectacles.jpg'),
  calculator: require('../assets/welcome/calculator.jpg'),
  earbuds: require('../assets/welcome/earbuds.jpg'),
  umbrella: require('../assets/welcome/umbrella.jpg'),
};

// A neat row of photos. Each entry is a photo URL, or the name of a bundled demo photo.
export function PhotoRow({ photos, size = 56 }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8 }} pointerEvents="none">
      {photos.slice(0, 3).map((p, i) => (
        <View
          key={`${p}${i}`}
          style={{
            width: size, height: size, borderRadius: size * 0.24, borderWidth: 2, borderColor: 'rgba(255,255,255,0.9)',
            overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.2)',
          }}
        >
          <Image source={PHOTOS[p] || { uri: p }} style={{ width: '100%', height: '100%' }} />
        </View>
      ))}
    </View>
  );
}

// Slim page title (no coloured box): a small gold label, a serif title and an optional line under it
export function PageTitle({ eyebrow, title, subtitle, right }) {
  const s = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.pageTitle, { paddingTop: insets.top + 18 }]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        {eyebrow ? <Text style={s.sectionEyebrow}>{eyebrow}</Text> : null}
        <Text style={s.pageTitleText}>{title}</Text>
        {subtitle ? <Text style={s.pageSubtitle}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}

// Blue hero band. topInset adds room for the status bar when the hero is the first thing on the screen.
export function PageHero({ eyebrow, title, subtitle, photos, topInset, children }) {
  const s = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 700;
  return (
    <View style={topInset ? { paddingTop: insets.top + 14 } : null}>
      <BrandGradient style={s.hero}>
        <View style={[s.heroTop, !wide && { flexDirection: 'column', alignItems: 'flex-start' }]}>
          <View style={{ flex: 1, minWidth: 0, alignSelf: 'stretch' }}>
            {eyebrow ? <Text style={s.eyebrow}>{eyebrow}</Text> : null}
            <Text style={[s.title, wide && { fontSize: 36, lineHeight: 42 }]}>{title}</Text>
            {subtitle ? <Text style={s.subtitle}>{subtitle}</Text> : null}
          </View>
          {photos?.length ? <PhotoRow photos={photos} size={wide ? 84 : 56} /> : null}
        </View>
        {children}
      </BrandGradient>
    </View>
  );
}

// Small gold uppercase label above a serif title, with an optional "View all" link
export function SectionHead({ eyebrow, title, action, onAction, style }) {
  const { colors: c } = useTheme();
  const s = useStyles(makeStyles);
  return (
    <View style={[s.sectionHead, style]}>
      <View style={{ flex: 1 }}>
        {eyebrow ? <Text style={s.sectionEyebrow}>{eyebrow}</Text> : null}
        <Text style={s.sectionTitle}>{title}</Text>
      </View>
      {action ? (
        <Pressable onPress={onAction} hitSlop={8} style={s.viewAll}>
          <Text style={s.viewAllText}>{action}</Text>
          <Ionicons name="arrow-forward" size={14} color={c.primary} />
        </Pressable>
      ) : null}
    </View>
  );
}

const makeStyles = (c) => ({
  hero: { borderRadius: 24, padding: 20, paddingTop: 22, overflow: 'hidden' },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  eyebrow: { fontFamily: font.semibold, fontSize: 12, color: 'rgba(255,255,255,0.8)', textTransform: 'uppercase', letterSpacing: 1 },
  title: { fontFamily: font.serif, fontSize: 28, lineHeight: 34, color: '#FFFFFF', marginTop: 6 },
  subtitle: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: 'rgba(255,255,255,0.88)', marginTop: 6 },
  pageTitle: { flexDirection: 'row', alignItems: 'flex-end', gap: 12, paddingBottom: 18 },
  pageTitleText: { fontFamily: font.serif, fontSize: 30, lineHeight: 36, color: c.text, marginTop: 4 },
  pageSubtitle: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: c.muted, marginTop: 4 },
  sectionHead: { flexDirection: 'row', alignItems: 'flex-end', marginTop: 28, marginBottom: 12 },
  sectionEyebrow: { fontFamily: font.bold, fontSize: 11, color: c.gold, textTransform: 'uppercase', letterSpacing: 1.2 },
  sectionTitle: { fontFamily: font.serif, fontSize: 21, color: c.text, marginTop: 2 },
  viewAll: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingBottom: 3 },
  viewAllText: { fontFamily: font.semibold, fontSize: 13, color: c.primary },
});
