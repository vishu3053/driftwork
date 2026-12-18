// Application Tracker: a pipeline (Saved → Applied → Interview → Offer) with follow-up reminders,
// interview dates, a notes timeline per application, CSV export and a weekly summary.
import { useMemo, useState } from 'react';
import { Alert, FlatList, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { STATUSES, useApp } from '../../context/AppContext';
import JobCard from '../../components/JobCard';
import ApplicationSheet from '../../components/ApplicationSheet';
import { followUpState, trackerToCsv, weeklySummary } from '../../utils/tracker';
import { shareTextFile } from '../../utils/files';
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
  const [openId, setOpenId] = useState(null);

  const entries = useMemo(() => Object.values(tracker).sort((a, b) => b.updatedAt - a.updatedAt), [tracker]);
  const counts = useMemo(() => {
    const c = {};
    for (const e of entries) c[e.status] = (c[e.status] || 0) + 1;
    return c;
  }, [entries]);
  const visible = filter === 'all' ? entries : entries.filter((e) => e.status === filter);
  const week = useMemo(() => weeklySummary(entries), [entries]);

  const exportCsv = async () => {
    try {
      const how = await shareTextFile(`driftwork-applications-${new Date().toISOString().slice(0, 10)}.csv`, trackerToCsv(entries), 'text/csv');
      if (how === 'downloaded') toast.success('Tracker exported', { description: `${entries.length} jobs saved as a CSV file.` });
    } catch (err) {
      toast.error("Couldn't export", { description: err.message });
    }
  };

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
          <View style={[styles.week, { backgroundColor: t.highlight }]}>
            <View style={styles.weekTop}>
              <Text style={[styles.weekTitle, { color: t.onHighlight }]}>This week</Text>
              <Pressable onPress={exportCsv} style={[styles.exportBtn, { backgroundColor: t.onHighlight }]} accessibilityRole="button" accessibilityLabel="Export tracker to CSV">
                <Ionicons name="download-outline" size={14} color={t.highlight} />
                <Text style={{ color: t.highlight, fontSize: 12, fontFamily: F[700] }}>Export CSV</Text>
              </Pressable>
            </View>
            <View style={styles.weekStats}>
              <WeekStat value={week.saved} label="saved" color={t.onHighlight} />
              <WeekStat value={week.applied} label="applied" color={t.onHighlight} />
              <WeekStat value={week.interviews} label="interviews" color={t.onHighlight} />
            </View>
            {week.upcoming.slice(0, 2).map((e) => (
              <Pressable key={e.job.id} onPress={() => setOpenId(e.job.id)} style={styles.weekLine}>
                <Ionicons name="calendar" size={14} color={t.onHighlight} />
                <Text style={{ color: t.onHighlight, fontSize: 13, flex: 1 }} numberOfLines={1}>
                  {new Date(e.interviewAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })} · {e.job.company} interview
                </Text>
              </Pressable>
            ))}
            {week.followUpsDue.slice(0, 2).map((e) => (
              <Pressable key={e.job.id} onPress={() => setOpenId(e.job.id)} style={styles.weekLine}>
                <Ionicons name="alarm" size={14} color={t.onHighlight} />
                <Text style={{ color: t.onHighlight, fontSize: 13, flex: 1 }} numberOfLines={1}>Follow up with {e.job.company}</Text>
              </Pressable>
            ))}
            {!week.saved && !week.applied && !week.upcoming.length && (
              <Text style={{ color: t.onHighlight, fontSize: 13, opacity: 0.75 }}>Nothing yet this week. Apply to one job today to get going.</Text>
            )}
          </View>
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
                <ApplicationMeta item={item} t={t} onOpen={() => setOpenId(item.job.id)} />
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
                  <Pressable onPress={() => setOpenId(item.job.id)} hitSlop={8} style={{ marginLeft: 'auto' }} accessibilityLabel={`Notes and reminders for ${item.job.title}`}>
                    <Ionicons name="create-outline" size={18} color={t.textMuted} />
                  </Pressable>
                  <Pressable onPress={() => confirmRemove(item)} hitSlop={8} accessibilityLabel={`Remove ${item.job.title}`}>
                    <Ionicons name="trash-outline" size={18} color={t.textMuted} />
                  </Pressable>
                </View>
              </View>
            }
          />
        </Animated.View>
      )}
      ListFooterComponent={openId ? <ApplicationSheet jobId={openId} onClose={() => setOpenId(null)} /> : null}
    />
  );
}

function WeekStat({ value, label, color }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={{ color, fontSize: 26, fontFamily: F[800] }}>{value}</Text>
      <Text style={{ color, fontSize: 12.5, fontFamily: F[600], opacity: 0.75 }}>{label}</Text>
    </View>
  );
}

function ApplicationMeta({ item, t, onOpen }) {
  const follow = followUpState(item);
  const notes = (item.timeline || []).filter((x) => x.type === 'note').length;
  if (!follow && !item.interviewAt && !notes) return null;
  const tone = { danger: t.danger, warning: t.warning, muted: t.textMuted };
  return (
    <Pressable onPress={onOpen} style={styles.metaRow}>
      {follow && (
        <View style={styles.metaItem}>
          <Ionicons name="alarm-outline" size={13} color={tone[follow.tone]} />
          <Text style={{ color: tone[follow.tone], fontSize: 12.5, fontFamily: F[600] }}>{follow.text}</Text>
        </View>
      )}
      {!!item.interviewAt && (
        <View style={styles.metaItem}>
          <Ionicons name="calendar-outline" size={13} color={t.accent} />
          <Text style={{ color: t.text, fontSize: 12.5, fontFamily: F[600] }}>
            Interview {new Date(item.interviewAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
          </Text>
        </View>
      )}
      {notes > 0 && (
        <View style={styles.metaItem}>
          <Ionicons name="create-outline" size={13} color={t.textMuted} />
          <Text style={{ color: t.textMuted, fontSize: 12.5 }}>{notes} note{notes === 1 ? '' : 's'}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  week: { padding: 18, borderRadius: radius.xl, gap: 10 },
  weekTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  weekTitle: { fontSize: 18, fontFamily: F[800] },
  exportBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill },
  weekStats: { flexDirection: 'row', gap: 8 },
  weekLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  stats: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: radius.md, borderWidth: 1, gap: 2 },
  statNum: { fontSize: 20, fontFamily: F[800] },
  statLabel: { fontSize: 11.5, fontFamily: F[600] },
  note: { flexDirection: 'row', gap: 6, padding: 10, borderRadius: radius.sm, alignItems: 'flex-start' },
  divider: { height: 1 },
  statusRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  statusBtn: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: radius.pill },
});
