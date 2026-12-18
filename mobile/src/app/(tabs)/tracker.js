// Application Tracker: a lightweight pipeline (Saved → Applied → Interview → Offer).
import { useMemo, useState } from 'react';
import { Alert, FlatList, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { STATUSES, useApp } from '../../context/AppContext';
import JobCard from '../../components/JobCard';
import { Button, Chip, EmptyState } from '../../components/ui';
import { AnimatedNumber, haptic, toast } from '../../components/motion';
import Animated, { FadeOut } from 'react-native-reanimated';
import { radius, useTheme, F } from '../../theme';
import { useTabBarSpace } from '../../components/TabBar';

export default function Tracker() {
  const t = useTheme();
  const tabSpace = useTabBarSpace();
  const { tracker, setStatus, removeJob, matches } = useApp();
  const [filter, setFilter] = useState('all');

  const entries = useMemo(() => Object.values(tracker).sort((a, b) => b.updatedAt - a.updatedAt), [tracker]);
  const counts = useMemo(() => {
    const c = {};
    for (const e of entries) c[e.status] = (c[e.status] || 0) + 1;
    return c;
  }, [entries]);
  const visible = filter === 'all' ? entries : entries.filter((e) => e.status === filter);

  const confirmRemove = (entry) => {
    const doRemove = () => {
      removeJob(entry.job.id);
      toast('Removed from tracker', { description: entry.job.title });
    };
    if (Platform.OS === 'web') return doRemove();
    Alert.alert('Remove job?', `Remove "${entry.job.title}" from your tracker?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: doRemove },
    ]);
  };

  if (!entries.length) {
    return (
      <EmptyState
        icon="albums-outline"
        title="Your tracker is empty"
        message="Save jobs from Discover, or ask the Copilot to shortlist jobs for you. Then track each application from saved to offer."
        action={<Button title="Discover jobs" icon="compass" onPress={() => router.navigate('/')} style={{ marginTop: 8 }} />}
      />
    );
  }

  return (
    <FlatList
      data={visible}
      keyExtractor={(e) => e.job.id}
      contentContainerStyle={{ padding: 20, gap: 12, paddingBottom: tabSpace + 12 }}
      ListHeaderComponent={
        <View style={{ gap: 14, marginBottom: 2 }}>
          <View style={styles.stats}>
            {STATUSES.slice(0, 4).map((s) => (
              <View key={s.key} style={[styles.stat, { backgroundColor: t.surface, borderColor: t.border }]}>
                <Ionicons name={s.icon} size={18} color={t.accent} />
                <AnimatedNumber value={counts[s.key] || 0} size={20} />
                <Text style={[styles.statLabel, { color: t.textMuted }]}>{s.label}</Text>
              </View>
            ))}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            <Chip label={`All (${entries.length})`} active={filter === 'all'} onPress={() => setFilter('all')} />
            {STATUSES.map((s) => (
              <Chip
                key={s.key}
                label={`${s.label} (${counts[s.key] || 0})`}
                active={filter === s.key}
                onPress={() => setFilter(s.key)}
              />
            ))}
          </ScrollView>
        </View>
      }
      ListEmptyComponent={<EmptyState icon="filter-outline" title="Nothing here yet" message="No jobs with this status." />}
      renderItem={({ item, index }) => (
        <Animated.View exiting={FadeOut.duration(200)}>
          <JobCard
            index={index}
            job={item.job}
            match={matches[item.job.id]}
            footer={
              <View style={{ gap: 10 }}>
                {!!item.note && (
                  <View style={[styles.note, { backgroundColor: t.accentSoft }]}>
                    <Ionicons name="sparkles" size={13} color={t.accent} />
                    <Text style={{ color: t.text, fontSize: 13, flex: 1, lineHeight: 18 }}>{item.note}</Text>
                  </View>
                )}
                <View style={[styles.divider, { backgroundColor: t.border }]} />
                <View style={styles.statusRow}>
                  {STATUSES.map((s) => {
                    const active = item.status === s.key;
                    return (
                      <Pressable
                        key={s.key}
                        onPress={() => {
                          if (item.status === s.key) return;
                          haptic.light();
                          setStatus(item.job.id, s.key);
                          if (s.key === 'offer')
                            toast.success('Congratulations! 🎉', { description: `Offer from ${item.job.company}` });
                        }}
                        style={[styles.statusBtn, { backgroundColor: active ? t.primary : t.surfaceAlt }]}
                      >
                        <Text style={{ color: active ? t.onPrimary : t.textMuted, fontSize: 11.5, fontFamily: F[700] }}>{s.label}</Text>
                      </Pressable>
                    );
                  })}
                  <Pressable onPress={() => confirmRemove(item)} hitSlop={8} style={{ marginLeft: 'auto' }}>
                    <Ionicons name="trash-outline" size={18} color={t.textMuted} />
                  </Pressable>
                </View>
              </View>
            }
          />
        </Animated.View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  stats: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: radius.md, borderWidth: 1, gap: 2 },
  statNum: { fontSize: 20, fontFamily: F[800] },
  statLabel: { fontSize: 11.5, fontFamily: F[600] },
  note: { flexDirection: 'row', gap: 6, padding: 10, borderRadius: radius.sm, alignItems: 'flex-start' },
  divider: { height: 1 },
  statusRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  statusBtn: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: radius.pill },
});
