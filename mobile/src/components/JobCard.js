import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { radius, useTheme } from '../theme';
import { jobTypeLabel, timeAgo } from '../utils/format';
import { CompanyLogo, MatchBadge, Tag } from './ui';

function JobCard({ job, saved, onToggleSave, match, footer }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={() => router.push(`/job/${encodeURIComponent(job.id)}`)}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: t.surface, borderColor: t.border, transform: [{ scale: pressed ? 0.985 : 1 }] },
      ]}
    >
      <View style={styles.row}>
        <CompanyLogo name={job.company} uri={job.companyLogo} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: t.text }]} numberOfLines={2}>
            {job.title}
          </Text>
          <Text style={[styles.company, { color: t.textMuted }]} numberOfLines={1}>
            {job.company} · {timeAgo(job.publishedAt)}
          </Text>
        </View>
        {onToggleSave && (
          <Pressable
            hitSlop={12}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              onToggleSave(job);
            }}
            accessibilityLabel={saved ? 'Remove from saved' : 'Save job'}
          >
            <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={22} color={saved ? t.primary : t.textMuted} />
          </Pressable>
        )}
      </View>

      <View style={styles.meta}>
        <Meta icon="globe-outline" text={job.location} />
        <Meta icon="briefcase-outline" text={jobTypeLabel(job.jobType)} />
        {!!job.salary && <Meta icon="cash-outline" text={job.salary} />}
      </View>

      <View style={styles.tags}>
        {match && <MatchBadge score={match.score} compact />}
        {job.tags.slice(0, match ? 3 : 4).map((tag) => (
          <Tag key={tag} label={tag} />
        ))}
      </View>
      {footer}
    </Pressable>
  );
}

function Meta({ icon, text }) {
  const t = useTheme();
  return (
    <View style={styles.metaItem}>
      <Ionicons name={icon} size={13} color={t.textMuted} />
      <Text style={[styles.metaText, { color: t.textMuted }]} numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
}

export default memo(JobCard);

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, borderWidth: 1, padding: 16, gap: 12 },
  row: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  title: { fontSize: 16, fontWeight: '700', lineHeight: 21 },
  company: { fontSize: 13, marginTop: 2 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '60%' },
  metaText: { fontSize: 12.5 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
});
