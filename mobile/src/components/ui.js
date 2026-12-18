// Small reusable UI primitives.
import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { brand, radius, useTheme, F } from '../theme';
import { Pressable as SpringPressable } from './rx/atoms/pressable';
import { colorFor, initials, scoreColor } from '../utils/format';

const BUTTON_PRESS = { scale: 0.96, useSpring: true, damping: 15, stiffness: 320 };
const CHIP_PRESS = { scale: 0.92, useSpring: true, damping: 14, stiffness: 340 };

export function Button({ title, onPress, icon, variant = 'primary', loading, disabled, style, small, textColor }) {
  const t = useTheme();
  const isGradient = variant === 'ai';
  const bg = { primary: t.primary, outline: 'transparent', ghost: 'transparent', soft: t.surfaceAlt }[variant];
  const fg = textColor ? textColor : variant === 'primary' ? t.onPrimary : isGradient ? brand.ink : variant === 'soft' ? t.text : t.primary;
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
        variant === 'outline' && { borderWidth: 1.5, borderColor: t.text },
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

/** Labelled text input with icon, error message and optional show/hide for passwords. */
export function TextField({ label, icon, error, secure, right, style, inputRef, ...props }) {
  const t = useTheme();
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(true);
  return (
    <View style={[{ gap: 7 }, style]}>
      {label && <Text style={[styles.fieldLabel, { color: t.text }]}>{label}</Text>}
      <View
        style={[
          styles.field,
          { backgroundColor: t.surface, borderColor: error ? t.danger : focused ? t.text : t.border },
        ]}
      >
        {icon && <Ionicons name={icon} size={18} color={focused ? t.text : t.textMuted} />}
        <TextInput
          ref={inputRef}
          placeholderTextColor={t.textMuted}
          secureTextEntry={secure && hidden}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[styles.fieldInput, { color: t.text }]}
          {...props}
        />
        {secure && (
          <Pressable hitSlop={10} onPress={() => setHidden((h) => !h)} accessibilityLabel={hidden ? 'Show password' : 'Hide password'}>
            <Ionicons name={hidden ? 'eye-outline' : 'eye-off-outline'} size={19} color={t.textMuted} />
          </Pressable>
        )}
        {right}
      </View>
      {!!error && <Text style={[styles.fieldError, { color: t.danger }]}>{error}</Text>}
    </View>
  );
}

/** Rounded square brand mark (the app icon). */
export function Logo({ size = 44 }) {
  return <Image source={require('../../assets/logo.png')} style={{ width: size, height: size, borderRadius: size * 0.22 }} />;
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
      {icon && <Ionicons name={icon} size={14} color={active ? t.onPrimary : t.textMuted} />}
      <Text style={[styles.chipText, { color: active ? t.onPrimary : t.text }]}>{label}</Text>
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
      {icon && <Ionicons name={icon} size={18} color={t.accent} />}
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
      <View style={[styles.emptyIcon, { backgroundColor: t.highlight }]}>
        <Ionicons name={icon} size={30} color={t.onHighlight} />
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
          <Text style={{ color: t.primary, fontFamily: F[700] }}>Retry</Text>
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
        <Text key={`${key}-${i}`} style={{ fontFamily: F[700] }}>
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
  btn: { borderRadius: radius.pill, overflow: 'hidden' },
  btnGradient: { borderRadius: radius.pill },
  btnInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 15, paddingHorizontal: 22 },
  btnSmall: { paddingVertical: 9, paddingHorizontal: 14 },
  btnText: { fontSize: 15, fontFamily: F[700] },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 9, borderRadius: radius.pill, borderWidth: 1 },
  chipText: { fontSize: 13, fontFamily: F[600] },
  tag: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill },
  tagText: { fontSize: 12, fontFamily: F[500] },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1.5, borderRadius: radius.md, paddingHorizontal: 14, height: 54 },
  fieldInput: { flex: 1, fontSize: 15.5, height: '100%', outlineStyle: 'none' },
  fieldLabel: { fontSize: 13.5, fontFamily: F[600] },
  fieldError: { fontSize: 12.5, fontFamily: F[500] },
  logoFallback: { alignItems: 'center', justifyContent: 'center' },
  logoText: { color: '#fff', fontFamily: F[800] },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, borderWidth: 1, alignSelf: 'flex-start' },
  badgeText: { fontFamily: F[700] },
  card: { borderRadius: radius.lg, borderWidth: 1, padding: 18 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  sectionTitle: { fontSize: 18, fontFamily: F[800] },
  empty: { alignItems: 'center', padding: 32, gap: 10 },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  emptyTitle: { fontSize: 18, fontFamily: F[800], textAlign: 'center' },
  emptyMsg: { fontSize: 14, textAlign: 'center', lineHeight: 20, maxWidth: 300 },
  error: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, borderWidth: 1 },
  errorText: { flex: 1, fontSize: 13, lineHeight: 18 },
});
