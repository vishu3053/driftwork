// Launch animation shown right after the native splash screen hides:
// the logo springs in, the wordmark slides up, then the whole layer fades away.
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { brand, F } from '../theme';

export default function AnimatedSplash({ onDone }) {
  const logo = useSharedValue(0);
  const word = useSharedValue(0);
  const layer = useSharedValue(1);

  useEffect(() => {
    logo.value = withSequence(withSpring(1.08, { damping: 9, stiffness: 160 }), withSpring(1, { damping: 12 }));
    word.value = withDelay(250, withTiming(1, { duration: 450, easing: Easing.out(Easing.cubic) }));
    layer.value = withDelay(
      1250,
      withTiming(0, { duration: 380 }, (finished) => {
        if (finished) runOnJS(onDone)();
      }),
    );
  }, []);

  const logoStyle = useAnimatedStyle(() => ({ opacity: Math.min(logo.value, 1), transform: [{ scale: 0.6 + logo.value * 0.4 }] }));
  const wordStyle = useAnimatedStyle(() => ({ opacity: word.value, transform: [{ translateY: (1 - word.value) * 14 }] }));
  const layerStyle = useAnimatedStyle(() => ({ opacity: layer.value }));

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.layer, layerStyle]} pointerEvents="none">
      <Animated.Image source={require('../../assets/logo.png')} style={[styles.logo, logoStyle]} />
      <Animated.View style={[{ alignItems: 'center' }, wordStyle]}>
        <Text style={styles.word}>Driftwork</Text>
        <View style={styles.tagRow}>
          <View style={styles.dot} />
          <Text style={styles.tag}>Remote jobs, steered by AI</Text>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  layer: { backgroundColor: brand.ink, alignItems: 'center', justifyContent: 'center', gap: 22, zIndex: 100 },
  logo: { width: 120, height: 120, borderRadius: 30 },
  word: { color: '#F4F4F6', fontSize: 34, fontFamily: F[800], letterSpacing: -0.8 },
  tagRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: brand.lime },
  tag: { color: '#8E8F99', fontSize: 14, fontFamily: F[500] },
});
