import { memo } from 'react';
import { Pressable as RNPressable, StyleSheet, Text, View } from 'react-native';
import Animated, { LinearTransition } from 'react-native-reanimated';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable } from './rx/atoms/pressable';
import { BookmarkButton, enterAt } from './motion';
import { radius, useTheme, F } from '../theme';
import { jobTypeLabel, timeAgo } from '../utils/format';
import { CompanyLogo, MatchBadge, Tag } from './ui';

const PRESS = { scale: 0.97, useSpring: true, damping: 15, stiffness: 300 };

function JobCard({ job, saved, onToggleSave, onMore, match, footer, index = 0, animate = true }) {
  const t = useTheme();
  return (
    <Animated.View entering={animate ? enterAt(index) : undefined} layout={LinearTransition.springify().damping(18)}>
      <Pressable
        onPress={() => router.push(`/job/${encodeURIComponent(job.id)}`)}
        pressAnimation={PRESS}
        feedback={{ haptic: true, hapticType: 'selection' }}
        style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}
        accessibilityRole="button"
        accessibilityLabel={`${job.title} at ${job.company}`}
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
          {onToggleSave && <BookmarkButton saved={saved} onToggle={onToggleSave} job={job} />}
          {onMore && (
            <RNPressable onPress={() => onMore(job)} hitSlop={10} accessibilityLabel={`More actions for ${job.title}`} style={styles.more}>
              <Ionicons name="ellipsis-horizontal" size={20} color={t.textMuted} />
            </RNPressable>
          )}
        </View>

        <View style={styles.meta}>
          <Meta icon="globe-outline" text={job.location} />
          <Meta icon="briefcase-outline" text={jobTypeLabel(job.jobType)} />
          {!!job.salary && <Meta icon="cash-outline" text={job.salary} />}
          {!!job.source && <Meta icon="link-outline" text={job.source} />}
        </View>

        <View style={styles.tags}>
          {match && <MatchBadge score={match.score} compact />}
          {job.tags.slice(0, match ? 3 : 4).map((tag) => (
            <Tag key={tag} label={tag} />
          ))}
        </View>
        {footer}
      </Pressable>
    </Animated.View>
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
  more: { paddingVertical: 4, paddingLeft: 2 },
  title: { fontSize: 16, fontFamily: F[700], lineHeight: 21 },
  company: { fontSize: 13, marginTop: 2 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '60%' },
  metaText: { fontSize: 12.5 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
});
