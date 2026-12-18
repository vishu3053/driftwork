// Saved searches: new-job counts, alerts on/off, and delete.
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { router } from 'expo-router';
import { searches } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { EmptyState, ErrorBox, Tag } from '../components/ui';
import { toast } from '../components/motion';
import { F, radius, useTheme } from '../theme';

export default function SavedSearches() {
  const t = useTheme();
  const { signedIn } = useAuth();
  const [list, setList] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    searches.list().then(setList).catch((err) => setError(err.message));
  }, []);
  useEffect(() => {
    if (signedIn) load();
  }, [signedIn, load]);

  if (!signedIn) return <EmptyState icon="notifications-outline" title="Sign in to save searches" message="Saved searches and job alerts need a free account." />;
  if (!list) return error ? <ErrorBox message={error} onRetry={load} /> : <View style={styles.center}><ActivityIndicator color={t.primary} /></View>;

  const update = (s) => setList((l) => l.map((x) => (x.id === s.id ? s : x)));
  return (
    <FlatList
      style={{ backgroundColor: t.background }}
      contentContainerStyle={{ padding: 20, gap: 10, paddingBottom: 60 }}
      data={list}
      keyExtractor={(s) => String(s.id)}
      renderItem={({ item }) => (
        <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: t.text }]}>{item.name}</Text>
              <Text style={{ color: t.textMuted, fontSize: 13 }}>{item.total} matching jobs</Text>
            </View>
            {item.newCount > 0 && <Tag label={`${item.newCount} new`} />}
          </View>
          {item.newJobs.slice(0, 3).map((j) => (
            <Pressable key={j.id} onPress={() => router.push(`/job/${encodeURIComponent(j.id)}`)}>
              <Text style={{ color: t.text, fontSize: 13.5 }} numberOfLines={1}>• {j.title} · {j.company}</Text>
            </Pressable>
          ))}
          <View style={styles.row}>
            <Text style={{ color: t.text, flex: 1, fontFamily: F[600] }}>Alerts</Text>
            <Switch value={item.notify} onValueChange={(v) => searches.setNotify(item.id, v).then(update).catch((e) => toast.error(e.message))} accessibilityLabel="Alerts" />
          </View>
          <View style={styles.row}>
            {item.newCount > 0 && (
              <Pressable onPress={() => searches.markSeen(item.id).then(update)} hitSlop={8}>
                <Text style={[styles.link, { color: t.text }]}>Mark all seen</Text>
              </Pressable>
            )}
            <View style={{ flex: 1 }} />
            <Pressable onPress={() => searches.remove(item.id).then(() => setList((l) => l.filter((x) => x.id !== item.id)))} hitSlop={8}>
              <Text style={[styles.link, { color: t.danger }]}>Delete</Text>
            </Pressable>
          </View>
        </View>
      )}
      ListEmptyComponent={<EmptyState icon="notifications-outline" title="No saved searches" message="Search or filter on Discover, then tap “Save search & get alerts”." />}
    />
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: { padding: 16, borderRadius: radius.lg, borderWidth: 1, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontSize: 16, fontFamily: F[700] },
  link: { fontSize: 13.5, fontFamily: F[700] },
});
