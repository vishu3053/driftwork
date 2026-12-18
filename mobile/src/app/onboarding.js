// First-launch onboarding: three swipeable slides with illustrated cards.
import { useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, {
  Extrapolation,
  FadeInDown,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuth } from '../context/AuthContext';
import { haptic } from '../components/motion';
import { brand, F, radius, useTheme } from '../theme';

const IS_WEB = Platform.OS === 'web';

const SLIDES = [
  {
    key: 'feed',
    title: 'Every remote job,\none feed.',
    body: 'Driftwork pulls fresh listings from remote job boards, company career sites and Hacker News every few hours and removes the duplicates.',
    Visual: FeedVisual,
  },
  {
    key: 'ai',
    title: 'AI that knows\nyour fit.',
    body: 'AI scores each job against your skills, tailors your resume and preps you for the interview.',
    Visual: MatchVisual,
  },
  {
    key: 'track',
    title: 'Track every\napplication.',
    body: 'Save jobs, move them from applied to offer, and pick up on any device when you sign in.',
    Visual: TrackVisual,
  },
];

export default function Onboarding() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  // Use the list's measured width, not the window's: they can differ (e.g. scrollbars on web).
  const [width, setWidth] = useState(windowWidth);
  const { finishOnboarding } = useAuth();
  const listRef = useRef(null);
  const x = useSharedValue(0);
  const [page, setPage] = useState(0);

  const onScroll = useAnimatedScrollHandler((e) => {
    x.value = e.contentOffset.x;
  });

  const goTo = (i) => {
    // Set the page here too: web doesn't fire onMomentumScrollEnd for programmatic scrolls.
    setPage(i);
    listRef.current?.scrollToOffset({ offset: i * width, animated: true });
  };

  const next = () => {
    haptic.light();
    const current = Math.round(x.value / width);
    if (current < SLIDES.length - 1) goTo(current + 1);
    else finishOnboarding();
  };

  return (
    <View style={[styles.screen, { backgroundColor: t.background, paddingTop: insets.top + 8 }]}>
      <View style={styles.top}>
        <Text style={[styles.brand, { color: t.text }]}>Driftwork</Text>
        <Pressable onPress={finishOnboarding} hitSlop={12} accessibilityRole="button">
          <Text style={[styles.skip, { color: t.textMuted }]}>Skip</Text>
        </Pressable>
      </View>

      <Animated.FlatList
        ref={listRef}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={{ flexGrow: 1 }}
        data={SLIDES}
        keyExtractor={(s) => s.key}
        horizontal
        // Web: Chrome's scroll-snap (used for pagingEnabled) snaps back to slide 1, so move with Next / dots there.
        pagingEnabled={!IS_WEB}
        scrollEnabled={!IS_WEB}
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
        onScrollEndDrag={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
        renderItem={({ item, index }) => <Slide slide={item} index={index} width={width} x={x} />}
      />

      <View style={[styles.bottom, { paddingBottom: insets.bottom + 20 }]}>
        <View style={styles.dots}>
          {SLIDES.map((s, i) => (
            <Pressable key={s.key} onPress={() => goTo(i)} hitSlop={8} accessibilityLabel={`Slide ${i + 1}`}>
              <Dot index={i} x={x} width={width} />
            </Pressable>
          ))}
        </View>
        <Pressable
          onPress={next}
          style={[styles.next, { backgroundColor: t.primary }]}
          accessibilityRole="button"
          accessibilityLabel={page === SLIDES.length - 1 ? 'Get started' : 'Next'}
        >
          {page === SLIDES.length - 1 && <Text style={[styles.nextText, { color: t.onPrimary }]}>Get started</Text>}
          <Ionicons name="arrow-forward" size={22} color={t.onPrimary} />
        </Pressable>
      </View>
    </View>
  );
}

function Slide({ slide, index, width, x }) {
  const t = useTheme();
  const { Visual } = slide;
  const visualStyle = useAnimatedStyle(() => {
    const p = interpolate(x.value / width, [index - 1, index, index + 1], [-1, 0, 1], Extrapolation.CLAMP);
    return { opacity: 1 - Math.abs(p) * 0.6, transform: [{ translateX: p * -60 }, { scale: 1 - Math.abs(p) * 0.08 }] };
  });
  return (
    <View style={{ width, paddingHorizontal: 24 }}>
      <Animated.View style={[styles.visual, { backgroundColor: t.surface, borderColor: t.border }, visualStyle]}>
        <Visual />
      </Animated.View>
      <Text style={[styles.title, { color: t.text }]}>{slide.title}</Text>
      <Text style={[styles.body, { color: t.textMuted }]}>{slide.body}</Text>
    </View>
  );
}

function Dot({ index, x, width }) {
  const t = useTheme();
  const style = useAnimatedStyle(() => {
    const d = Math.abs(x.value / width - index);
    return {
      width: interpolate(d, [0, 1], [28, 8], Extrapolation.CLAMP),
      opacity: interpolate(d, [0, 1], [1, 0.35], Extrapolation.CLAMP),
    };
  });
  return <Animated.View style={[styles.dot, { backgroundColor: t.text }, style]} />;
}

// ---------- Illustrations (built from UI pieces, no image assets) ----------
function MiniJob({ title, company, color, tilt = 0, delay = 0 }) {
  const t = useTheme();
  return (
    <Animated.View
      entering={FadeInDown.delay(delay).springify().damping(16)}
      style={[styles.mini, { backgroundColor: t.background, borderColor: t.border, transform: [{ rotate: `${tilt}deg` }] }]}
    >
      <View style={[styles.miniLogo, { backgroundColor: color }]} />
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={[styles.miniTitle, { color: t.text }]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[styles.miniSub, { color: t.textMuted }]} numberOfLines={1}>
          {company}
        </Text>
      </View>
      <Ionicons name="bookmark" size={16} color={t.dark ? brand.lime : t.accent} />
    </Animated.View>
  );
}

function FeedVisual() {
  const sources = ['Remote OK', 'Himalayas', 'Remotive', 'Company sites', 'Hacker News', '+3 more'];
  return (
    <View style={styles.visualInner}>
      <View style={styles.sourceRow}>
        {sources.map((s, i) => (
          <Animated.View key={s} entering={FadeInDown.delay(i * 60)} style={[styles.source, i % 2 ? styles.sourceLav : styles.sourceLime]}>
            <Text style={styles.sourceText}>{s}</Text>
          </Animated.View>
        ))}
      </View>
      <MiniJob title="Senior React Native Engineer" company="Worldwide · $120k – $150k" color="#7B61FF" tilt={-3} delay={150} />
      <MiniJob title="Product Designer" company="Europe · Full-time" color="#2E9E5B" tilt={2} delay={250} />
    </View>
  );
}

function MatchVisual() {
  const t = useTheme();
  return (
    <View style={[styles.visualInner, { alignItems: 'center', justifyContent: 'center' }]}>
      <Animated.View entering={FadeInDown.springify().damping(14)} style={styles.ring}>
        <Text style={styles.ringNum}>92%</Text>
        <Text style={styles.ringLabel}>match</Text>
      </Animated.View>
      <View style={[styles.sourceRow, { justifyContent: 'center', marginTop: 18 }]}>
        {['React', 'TypeScript', 'APIs', 'Mobile'].map((s, i) => (
          <Animated.View key={s} entering={FadeInDown.delay(150 + i * 70)} style={[styles.skill, { backgroundColor: t.accentSoft }]}>
            <Ionicons name="checkmark-circle" size={13} color={t.accent} />
            <Text style={[styles.skillText, { color: t.text }]}>{s}</Text>
          </Animated.View>
        ))}
      </View>
      <View style={[styles.sparkle, { top: 22, right: 30 }]}>
        <Ionicons name="sparkles" size={26} color={brand.lavender} />
      </View>
      <View style={[styles.sparkle, { bottom: 30, left: 26 }]}>
        <Ionicons name="sparkles" size={18} color={brand.lime} />
      </View>
    </View>
  );
}

function TrackVisual() {
  const t = useTheme();
  const steps = [
    { label: 'Saved', icon: 'bookmark', done: true },
    { label: 'Applied', icon: 'send', done: true },
    { label: 'Interview', icon: 'chatbubbles', done: true },
    { label: 'Offer', icon: 'trophy', done: false },
  ];
  return (
    <View style={[styles.visualInner, { justifyContent: 'center', gap: 10 }]}>
      {steps.map((s, i) => (
        <Animated.View
          key={s.label}
          entering={FadeInDown.delay(i * 90).springify().damping(16)}
          style={[
            styles.step,
            { backgroundColor: i === 2 ? brand.lime : t.background, borderColor: i === 2 ? brand.lime : t.border, marginLeft: i * 14 },
          ]}
        >
          <Ionicons name={s.icon} size={17} color={i === 2 ? brand.ink : t.textMuted} />
          <Text style={[styles.stepText, { color: i === 2 ? brand.ink : t.text }]}>{s.label}</Text>
          <View style={{ flex: 1 }} />
          {s.done && <Ionicons name="checkmark-circle" size={18} color={i === 2 ? brand.ink : t.success} />}
        </Animated.View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 24, height: 44 },
  brand: { fontSize: 18, fontFamily: F[800], letterSpacing: -0.3 },
  skip: { fontSize: 15, fontFamily: F[600] },
  visual: { height: 330, borderRadius: radius.xl, borderWidth: 1, marginTop: 12, overflow: 'hidden' },
  visualInner: { flex: 1, padding: 20, gap: 12 },
  title: { fontSize: 34, lineHeight: 40, fontFamily: F[800], letterSpacing: -0.9, marginTop: 30 },
  body: { fontSize: 15.5, lineHeight: 23, marginTop: 12, fontFamily: F[500] },
  bottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24 },
  dots: { flexDirection: 'row', gap: 6 },
  dot: { height: 8, borderRadius: 4 },
  next: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 62, minWidth: 62, paddingHorizontal: 20, borderRadius: 31, justifyContent: 'center' },
  nextText: { fontSize: 16, fontFamily: F[700] },
  sourceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 6 },
  source: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: radius.pill },
  sourceLime: { backgroundColor: brand.lime },
  sourceLav: { backgroundColor: brand.lavender },
  sourceText: { color: brand.ink, fontSize: 12, fontFamily: F[700] },
  mini: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, borderWidth: 1 },
  miniLogo: { width: 38, height: 38, borderRadius: 11 },
  miniTitle: { fontSize: 14, fontFamily: F[700] },
  miniSub: { fontSize: 12, fontFamily: F[500] },
  ring: { width: 150, height: 150, borderRadius: 75, backgroundColor: brand.lime, alignItems: 'center', justifyContent: 'center', borderWidth: 10, borderColor: brand.lavender },
  ringNum: { color: brand.ink, fontSize: 40, fontFamily: F[800], letterSpacing: -1 },
  ringLabel: { color: brand.ink, fontSize: 13, fontFamily: F[700], marginTop: -4 },
  skill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill },
  skillText: { fontSize: 12.5, fontFamily: F[600] },
  sparkle: { position: 'absolute' },
  step: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, height: 52, borderRadius: 16, borderWidth: 1 },
  stepText: { fontSize: 15, fontFamily: F[700] },
});
