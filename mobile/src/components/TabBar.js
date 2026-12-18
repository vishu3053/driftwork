// Floating pill tab bar: the active tab grows into a lime pill with its label.
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, LinearTransition } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { haptic } from './motion';
import { F, useTheme } from '../theme';

const BAR_HEIGHT = 66;

/** Space a tab screen should leave at the bottom so content isn't hidden behind the bar. */
export function useTabBarSpace() {
  const insets = useSafeAreaInsets();
  return Math.max(insets.bottom, 12) + BAR_HEIGHT + 16;
}

const ICONS = { index: 'compass', copilot: 'sparkles', tracker: 'albums', profile: 'person' };

// Expo Router 58 passes `emitter` and `navigateToTab(routeKey)` to custom tab bars (no `navigation`).
// The `navigation` fallback keeps it working with the older React Navigation prop shape.
export default function TabBar({ state, descriptors, emitter, navigateToTab, navigation }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: Math.max(insets.bottom, 12) }]}>
      <View style={[styles.bar, { backgroundColor: t.tabBar, shadowColor: '#000' }]}>
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const focused = state.index === index;
          const label = options.title ?? route.name;
          const badge = options.tabBarBadge;
          const icon = ICONS[route.name] || 'ellipse';
          const onPress = () => {
            const event = (emitter ?? navigation)?.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event?.defaultPrevented) {
              haptic.light();
              if (navigateToTab) navigateToTab(route.key);
              else navigation?.navigate(route.name, route.params);
            }
          };
          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              onLongPress={() => (emitter ?? navigation)?.emit({ type: 'tabLongPress', target: route.key })}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={label}
              style={styles.item}
            >
              <Animated.View
                layout={LinearTransition.springify().damping(18).stiffness(220)}
                style={[styles.pill, focused && { backgroundColor: t.tabActive, paddingHorizontal: 16 }]}
              >
                <Ionicons name={focused ? icon : `${icon}-outline`} size={21} color={focused ? '#0A0A0B' : t.tabInactive} />
                {focused && (
                  <Animated.Text entering={FadeIn.duration(220)} style={styles.label} numberOfLines={1}>
                    {label}
                  </Animated.Text>
                )}
                {!!badge && !focused && (
                  <View style={[styles.badge, { backgroundColor: t.tabActive, borderColor: t.tabBar }]}>
                    <Text style={styles.badgeText}>{badge}</Text>
                  </View>
                )}
              </Animated.View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    height: BAR_HEIGHT,
    borderRadius: BAR_HEIGHT / 2,
    paddingHorizontal: 8,
    width: '90%',
    maxWidth: 420,
    justifyContent: 'space-between',
    shadowOpacity: 0.25,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
    ...(Platform.OS === 'web' ? { boxShadow: '0 10px 30px rgba(0,0,0,0.25)' } : null),
  },
  item: { flexGrow: 1, alignItems: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 48, minWidth: 48, justifyContent: 'center', borderRadius: 24 },
  label: { color: '#0A0A0B', fontSize: 13.5, fontFamily: F[700] },
  badge: { position: 'absolute', top: 6, right: 4, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  badgeText: { color: '#0A0A0B', fontSize: 10, fontFamily: F[800] },
});

/** Round gear button for tab screen headers. */
export function SettingsButton() {
  const t = useTheme();
  return (
    <Pressable
      onPress={() => router.push('/settings')}
      hitSlop={8}
      accessibilityLabel="Settings"
      style={{ marginRight: 16, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: t.surface, borderWidth: 1, borderColor: t.border }}
    >
      <Ionicons name="settings-outline" size={19} color={t.text} />
    </Pressable>
  );
}
