// Welcome / auth landing: create an account, log in, or look around as a guest.
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeInDown, FadeInUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuth } from '../context/AuthContext';
import { Button, Logo } from '../components/ui';
import { brand, F, radius, useTheme } from '../theme';

const PERKS = [
  { icon: 'sparkles', text: 'AI match scores, resume tailoring and interview prep' },
  { icon: 'sync', text: 'Your profile and tracker synced across devices' },
  { icon: 'globe-outline', text: 'Fresh jobs from job boards and 30+ company career sites' },
];

export default function Welcome() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { continueAsGuest } = useAuth();

  return (
    <View style={[styles.screen, { backgroundColor: brand.ink, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 20 }]}>
      {/* decorative shapes */}
      <View style={[styles.blob, { backgroundColor: brand.lime, top: -80, right: -60 }]} />
      <View style={[styles.blob, styles.blobSmall, { backgroundColor: brand.lavender, top: 150, left: -50 }]} />

      <Animated.View entering={FadeInDown.springify().damping(16)} style={styles.brandRow}>
        <Logo size={40} />
        <Text style={styles.brand}>Driftwork</Text>
      </Animated.View>

      <View style={{ flex: 1 }} />

      <Animated.Text entering={FadeInDown.delay(80).springify().damping(16)} style={styles.title}>
        Your next{'\n'}remote job,{'\n'}
        <Text style={{ color: brand.lime }}>steered by AI.</Text>
      </Animated.Text>

      <Animated.View entering={FadeInDown.delay(160).springify().damping(16)} style={styles.perks}>
        {PERKS.map((p) => (
          <View key={p.text} style={styles.perk}>
            <View style={styles.perkIcon}>
              <Ionicons name={p.icon} size={15} color={brand.ink} />
            </View>
            <Text style={styles.perkText}>{p.text}</Text>
          </View>
        ))}
      </Animated.View>

      <Animated.View entering={FadeInUp.delay(240).springify().damping(16)} style={styles.actions}>
        <Button
          title="Create free account"
          icon="person-add"
          onPress={() => router.push('/signup')}
          style={{ backgroundColor: brand.lime }}
          textColor={brand.ink}
        />
        <Button
          title="I already have an account"
          variant="outline"
          onPress={() => router.push('/login')}
          style={{ borderColor: '#3A3B44' }}
          textColor="#F4F4F6"
        />
        <Text onPress={continueAsGuest} style={[styles.guest, { color: t.dark ? t.textMuted : '#A5A6AF' }]} accessibilityRole="button">
          Just looking? <Text style={{ color: '#F4F4F6', fontFamily: F[700] }}>Continue as guest</Text>
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 24, overflow: 'hidden' },
  blob: { position: 'absolute', width: 260, height: 260, borderRadius: 130, opacity: 0.9 },
  blobSmall: { width: 140, height: 140, borderRadius: 70, opacity: 0.85 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  brand: { color: '#F4F4F6', fontSize: 20, fontFamily: F[800], letterSpacing: -0.4 },
  title: { color: '#F4F4F6', fontSize: 42, lineHeight: 48, fontFamily: F[800], letterSpacing: -1.4 },
  perks: { gap: 12, marginTop: 24 },
  perk: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  perkIcon: { width: 28, height: 28, borderRadius: 14, backgroundColor: brand.lavender, alignItems: 'center', justifyContent: 'center' },
  perkText: { color: '#C9CAD1', fontSize: 14, fontFamily: F[500], flex: 1 },
  actions: { gap: 12, marginTop: 32 },
  guest: { textAlign: 'center', fontSize: 14, fontFamily: F[500], paddingVertical: 8, borderRadius: radius.md },
});
