// Jobs the user hid or marked "Not interested", with a way to bring them back.
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useApp } from '../context/AppContext';
import { Button, EmptyState, Tag } from '../components/ui';
import { F, radius, useTheme } from '../theme';

export default function HiddenJobs() {
  const t = useTheme();
  const { feedback, unhideJob, clearHidden } = useApp();
  const items = Object.values(feedback).sort((a, b) => b.at - a.at);
  return (
    <FlatList
      style={{ backgroundColor: t.background }}
      contentContainerStyle={{ padding: 20, gap: 10, paddingBottom: 60 }}
      data={items}
      keyExtractor={(i) => i.jobId}
      ListHeaderComponent={items.length ? <Button variant="soft" icon="refresh" title="Show all hidden jobs again" onPress={clearHidden} /> : null}
      renderItem={({ item }) => (
        <View style={[styles.row, { backgroundColor: t.surface, borderColor: t.border }]}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[styles.title, { color: t.text }]} numberOfLines={2}>{item.title}</Text>
            <Text style={{ color: t.textMuted, fontSize: 13 }}>{item.company}</Text>
            <Tag label={item.kind === 'not_interested' ? 'Not interested' : 'Hidden'} />
          </View>
          <Pressable onPress={() => unhideJob(item.jobId)} hitSlop={8} accessibilityRole="button">
            <Text style={[styles.link, { color: t.text }]}>Show again</Text>
          </Pressable>
        </View>
      )}
      ListEmptyComponent={<EmptyState icon="eye-outline" title="Nothing hidden" message="Use the ⋯ menu on a job to hide it or mark it Not interested." />}
    />
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.lg, borderWidth: 1 },
  title: { fontSize: 15, fontFamily: F[700] },
  link: { fontSize: 13.5, fontFamily: F[700] },
});
