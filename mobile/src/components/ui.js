// Small reusable UI primitives.
import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { brand, radius, useTheme } from '../theme';
import { Pressable as SpringPressable } from './rx/atoms/pressable';

const BUTTON_PRESS = { scale: 0.96, useSpring: true, damping: 15, stiffness: 320 };
const CHIP_PRESS = { scale: 0.92, useSpring: true, damping: 14, stiffness: 340 };
import { colorFor, initials, scoreColor } from '../utils/format';

export function Button({ title, onPress, icon, variant = 'primary', loading, disabled, style, small }) {
  const t = useTheme();
  const isGradient = variant === 'ai';
  const bg = { primary: t.primary, outline: 'transparent', ghost: 'transparent', soft: t.primarySoft }[variant];
  const fg = variant === 'primary' || isGradient ? '#fff' : t.primary;
  const content = (
    <View style={[styles.btnInner, small && styles.btnSmall]}>
      {loading ? (
        <ActivityIndicator color={fg} size="small" />
      ) : (
        icon && <Ionicons name={icon} size={small ? 15 : 18} color={fg} />
      )}
      <Text style={[styles.btnText, small && { fontSize: 13 }, { color: fg }]}>{title}</Text>
    </View>
  );
  return (
    <SpringPressable
      onPress={onPress}
      disabled={disabled || loading}
      pressAnimation={BUTTON_PRESS}
      feedback={{ haptic: true, hapticType: 'light' }}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={[
        styles.btn,
        { backgroundColor: isGradient ? undefined : bg, opacity: disabled ? 0.5 : 1 },
        variant === 'outline' && { borderWidth: 1.5, borderColor: t.primary },
        style,
      ].filter(Boolean)}
    >
      {isGradient ? (
        <LinearGradient colors={brand.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.btnGradient}>
          {content}
        </LinearGradient>
      ) : (
        content
      )}
    </SpringPressable>
  );
}

export function Chip({ label, active, onPress, icon }) {
  const t = useTheme();
  return (
    <SpringPressable
      onPress={onPress}
      pressAnimation={CHIP_PRESS}
      feedback={{ haptic: true, hapticType: 'selection' }}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.chip, { backgroundColor: active ? t.primary : t.surface, borderColor: active ? t.primary : t.border }]}
    >
      {icon && <Ionicons name={icon} size={14} color={active ? '#fff' : t.textMuted} />}
      <Text style={[styles.chipText, { color: active ? '#fff' : t.text }]}>{label}</Text>
    </SpringPressable>
  );
}

export function Tag({ label }) {
  const t = useTheme();
  return (
    <View style={[styles.tag, { backgroundColor: t.surfaceAlt }]}>
      <Text style={[styles.tagText, { color: t.textMuted }]}>{label}</Text>
    </View>
  );
}

export function CompanyLogo({ name, uri, size = 46 }) {
  const [failed, setFailed] = useState(false);
  const box = { width: size, height: size, borderRadius: size * 0.28 };
  if (uri && !failed) {
    return <Image source={{ uri }} style={[box, { backgroundColor: '#fff' }]} onError={() => setFailed(true)} />;
  }
  return (
    <View style={[box, styles.logoFallback, { backgroundColor: colorFor(name) }]}>
      <Text style={[styles.logoText, { fontSize: size * 0.36 }]}>{initials(name)}</Text>
    </View>
  );
}

export function MatchBadge({ score, compact }) {
  const t = useTheme();
  const color = scoreColor(score, t);
  return (
    <View style={[styles.badge, { backgroundColor: color + '1A', borderColor: color + '55' }]}>
      <Ionicons name="sparkles" size={compact ? 11 : 13} color={color} />
      <Text style={[styles.badgeText, { color, fontSize: compact ? 11 : 13 }]}>{score}% match</Text>
    </View>
  );
}

export function Card({ children, style }) {
  const t = useTheme();
  return <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }, style]}>{children}</View>;
}

export function SectionTitle({ children, icon, right }) {
  const t = useTheme();
  return (
    <View style={styles.sectionRow}>
      {icon && <Ionicons name={icon} size={18} color={t.primary} />}
      <Text style={[styles.sectionTitle, { color: t.text }]}>{children}</Text>
      <View style={{ flex: 1 }} />
      {right}
    </View>
  );
}

export function EmptyState({ icon = 'search', title, message, action }) {
  const t = useTheme();
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyIcon, { backgroundColor: t.primarySoft }]}>
        <Ionicons name={icon} size={30} color={t.primary} />
      </View>
      <Text style={[styles.emptyTitle, { color: t.text }]}>{title}</Text>
      {message && <Text style={[styles.emptyMsg, { color: t.textMuted }]}>{message}</Text>}
      {action}
    </View>
  );
}

export function ErrorBox({ message, onRetry }) {
  const t = useTheme();
  if (!message) return null;
  return (
    <View style={[styles.error, { backgroundColor: t.danger + '14', borderColor: t.danger + '40' }]}>
      <Ionicons name="alert-circle" size={18} color={t.danger} />
      <Text style={[styles.errorText, { color: t.text }]}>{message}</Text>
      {onRetry && (
        <Pressable onPress={onRetry}>
          <Text style={{ color: t.primary, fontWeight: '700' }}>Retry</Text>
        </Pressable>
      )}
    </View>
  );
}

/** Renders simple AI text: paragraphs, "- " bullets and **bold**. */
export function RichText({ text, color, size = 15 }) {
  const t = useTheme();
  const c = color || t.text;
  const renderInline = (line, key) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return parts.map((p, i) =>
      p.startsWith('**') && p.endsWith('**') ? (
        <Text key={`${key}-${i}`} style={{ fontWeight: '700' }}>
          {p.slice(2, -2)}
        </Text>
      ) : (
        p
      ),
    );
  };
  return (
    <View style={{ gap: 6 }}>
      {text.split('\n').map((raw, i) => {
        const line = raw.replace(/^#+\s*/, '');
        if (!line.trim()) return null;
        const bullet = /^\s*([-*•]|\d+\.)\s+/.exec(line);
        if (bullet) {
          return (
            <View key={i} style={{ flexDirection: 'row', gap: 8, paddingLeft: 2 }}>
              <Text style={{ color: t.accent, fontSize: size, lineHeight: size * 1.45 }}>
                {/\d/.test(bullet[1]) ? bullet[1] : '•'}
              </Text>
              <Text style={{ color: c, fontSize: size, lineHeight: size * 1.45, flex: 1 }}>
                {renderInline(line.slice(bullet[0].length), i)}
              </Text>
            </View>
          );
        }
        return (
          <Text key={i} style={{ color: c, fontSize: size, lineHeight: size * 1.45 }}>
            {renderInline(line, i)}
          </Text>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  btn: { borderRadius: radius.md, overflow: 'hidden' },
  btnGradient: { borderRadius: radius.md },
  btnInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 13, paddingHorizontal: 18 },
  btnSmall: { paddingVertical: 8, paddingHorizontal: 12 },
  btnText: { fontSize: 15, fontWeight: '700' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill, borderWidth: 1 },
  chipText: { fontSize: 13, fontWeight: '600' },
  tag: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: radius.sm },
  tagText: { fontSize: 12, fontWeight: '500' },
  logoFallback: { alignItems: 'center', justifyContent: 'center' },
  logoText: { color: '#fff', fontWeight: '800' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, borderWidth: 1, alignSelf: 'flex-start' },
  badgeText: { fontWeight: '700' },
  card: { borderRadius: radius.lg, borderWidth: 1, padding: 16 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  sectionTitle: { fontSize: 17, fontWeight: '800' },
  empty: { alignItems: 'center', padding: 32, gap: 10 },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  emptyTitle: { fontSize: 18, fontWeight: '800', textAlign: 'center' },
  emptyMsg: { fontSize: 14, textAlign: 'center', lineHeight: 20, maxWidth: 300 },
  error: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, borderWidth: 1 },
  errorText: { flex: 1, fontSize: 13, lineHeight: 18 },
});
