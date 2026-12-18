// App-level animated building blocks (Reanimated 4 + Reacticx).
import { useEffect } from 'react';
import { Platform, Pressable as RNPressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
} from 'react-native-reanimated';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { CircularProgress } from './rx/organisms/circular-progress';
import { NumberFlow } from './rx/molecules/number-flow';
import { Shimmer } from './rx/molecules/Shimmer/Shimmer';
import { toast } from './rx/molecules/Toast';
import { radius, useTheme } from '../theme';
import { scoreColor } from '../utils/format';

export const haptic = {
  light: () => Platform.OS !== 'web' && Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}),
  success: () =>
    Platform.OS !== 'web' && Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}),
};

/** Staggered fade-in for list items (caps the delay so long lists stay snappy). */
export function enterAt(index = 0) {
  return FadeInDown.delay(Math.min(index, 8) * 55).springify().damping(18);
}

/** Bookmark icon that pops when toggled, with a toast + haptic. */
export function BookmarkButton({ saved, onToggle, job, size = 22 }) {
  const t = useTheme();
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  const press = () => {
    scale.value = withSequence(withSpring(1.4, { damping: 6, stiffness: 400 }), withSpring(1, { damping: 10 }));
    haptic.light();
    onToggle(job);
    if (saved) toast('Removed from tracker', { description: job.title });
    else toast.success('Saved to tracker', { description: `${job.title} · ${job.company}` });
  };

  return (
    <RNPressable hitSlop={12} onPress={press} accessibilityLabel={saved ? 'Remove from saved' : 'Save job'}>
      <Animated.View style={style}>
        <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={size} color={saved ? t.primary : t.textMuted} />
      </Animated.View>
    </RNPressable>
  );
}

/** Animated ring that fills to the match score (Reacticx CircularProgress + NumberFlow). */
export function ScoreRing({ score, size = 76, stroke = 7 }) {
  const t = useTheme();
  const progress = useSharedValue(0);
  const color = scoreColor(score, t);
  useEffect(() => {
    progress.value = withSpring(score, { damping: 20, stiffness: 60 });
  }, [score]);
  return (
    <CircularProgress
      progress={progress}
      size={size}
      strokeWidth={stroke}
      gap={3}
      outerCircleColor={t.surfaceAlt}
      progressCircleColor={color}
      backgroundColor={t.surface}
      renderIcon={() => <NumberFlow value={score} fontSize={size * 0.3} color={color} fontWeight="900" />}
    />
  );
}

/** Rolling animated number. */
export function AnimatedNumber({ value, size = 20, color, weight = '900' }) {
  const t = useTheme();
  return <NumberFlow value={value} fontSize={size} color={color || t.text} fontWeight={weight} />;
}

/** Skeleton placeholder shaped like a JobCard. */
export function JobCardSkeleton() {
  const t = useTheme();
  const colors = t.dark
    ? ['rgba(255,255,255,0)', 'rgba(255,255,255,0.06)', 'rgba(255,255,255,0)']
    : ['rgba(255,255,255,0)', 'rgba(255,255,255,0.75)', 'rgba(255,255,255,0)'];
  const bone = (style) => (
    <Shimmer preset="custom" shimmerColors={colors} duration={1300} style={{ backgroundColor: t.surfaceAlt, borderRadius: 6, ...style }} />
  );
  return (
    <View style={[styles.skeleton, { backgroundColor: t.surface, borderColor: t.border }]}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        {bone({ width: 46, height: 46, borderRadius: 13 })}
        <View style={{ flex: 1, gap: 8 }}>
          {bone({ height: 14, width: '80%' })}
          {bone({ height: 11, width: '45%' })}
        </View>
      </View>
      {bone({ height: 11, width: '65%' })}
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {bone({ height: 22, width: 56 })}
        {bone({ height: 22, width: 70 })}
        {bone({ height: 22, width: 48 })}
      </View>
    </View>
  );
}

/** Small "AI" pill used in headers. */
export function AIPill({ label = 'AI' }) {
  const t = useTheme();
  return (
    <View style={[styles.pill, { backgroundColor: t.accentSoft }]}>
      <Ionicons name="sparkles" size={11} color={t.accent} />
      <Text style={{ color: t.accent, fontSize: 11, fontWeight: '800' }}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  skeleton: { borderRadius: radius.lg, borderWidth: 1, padding: 16, gap: 14 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 7, paddingVertical: 3, borderRadius: radius.pill },
});

export { toast };
