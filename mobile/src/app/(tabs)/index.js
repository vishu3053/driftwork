// Discover: search + filter remote jobs, and let the AI Match Agent rank them.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ai, fetchJobs, getCategoriesFrom } from '../../api/client';
import { useApp } from '../../context/AppContext';
import JobCard from '../../components/JobCard';
import { Button, Chip, EmptyState, ErrorBox } from '../../components/ui';
import { AnimatedNumber, JobCardSkeleton, toast } from '../../components/motion';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { brand, radius, useTheme } from '../../theme';
import { JOB_TYPES } from '../../utils/format';

const SALARY_OPTIONS = [0, 50000, 80000, 100000, 130000];
const SKELETONS = [{ id: 'sk-1' }, { id: 'sk-2' }, { id: 'sk-3' }, { id: 'sk-4' }];

export default function Discover() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { profile, profileComplete, isSaved, toggleSave, matches, addMatches } = useApp();

  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [category, setCategory] = useState('');
  const [jobType, setJobType] = useState('');
  const [minSalary, setMinSalary] = useState(0);
  const [showFilters, setShowFilters] = useState(false);
  const [sortByMatch, setSortByMatch] = useState(false);

  const [jobs, setJobs] = useState([]);
  const [categories, setCategories] = useState([]);
  const [source, setSource] = useState('');
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [matching, setMatching] = useState(false);
  const [matchError, setMatchError] = useState('');

  useEffect(() => {
    const id = setTimeout(() => setDebounced(query.trim()), 350);
    return () => clearTimeout(id);
  }, [query]);

  const load = useCallback(async () => {
    const res = await fetchJobs({ q: debounced, category, jobType, minSalary });
    setJobs(res.jobs);
    setSource(res.source);
    setOffline(res.offline);
    if (!debounced && !category && !jobType && !minSalary) setCategories(getCategoriesFrom(res.jobs));
  }, [debounced, category, jobType, minSalary]);

  useEffect(() => {
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const runMatch = async () => {
    if (!profileComplete) {
      router.push('/profile');
      return;
    }
    setMatching(true);
    setMatchError('');
    try {
      const unscored = jobs.filter((j) => !matches[j.id]).slice(0, 10);
      const target = unscored.length ? unscored : jobs.slice(0, 10);
      const result = await ai.match(profile, target.map((j) => j.id));
      addMatches(result);
      setSortByMatch(true);
      const best = [...result].sort((a, b) => b.score - a.score)[0];
      const bestJob = target.find((j) => j.id === best?.jobId);
      toast.success(`Scored ${result.length} jobs`, {
        description: bestJob ? `Top match: ${bestJob.title} (${best.score}%)` : undefined,
      });
    } catch (err) {
      setMatchError(err.message);
    } finally {
      setMatching(false);
    }
  };

  const visibleJobs = useMemo(() => {
    if (!sortByMatch) return jobs;
    return [...jobs].sort((a, b) => (matches[b.id]?.score ?? -1) - (matches[a.id]?.score ?? -1));
  }, [jobs, matches, sortByMatch]);

  const scoredCount = jobs.filter((j) => matches[j.id]).length;
  const activeFilters = [jobType, minSalary].filter(Boolean).length;

  const header = (
    <View>
      <LinearGradient colors={brand.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.hero, { paddingTop: insets.top + 16 }]}>
        <View style={styles.brandRow}>
          <Image source={require('../../../assets/logo.png')} style={styles.logo} />
          <Text style={styles.brandName}>Driftwork</Text>
        </View>
        <Text style={styles.heroTitle}>
          {profile.name ? `Hi ${profile.name.split(' ')[0]}, find` : 'Find'} remote work that fits you.
        </Text>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color="#64748B" />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search roles, skills, companies…"
            placeholderTextColor="#94A3B8"
            style={styles.searchInput}
            returnKeyType="search"
            autoCorrect={false}
          />
          {!!query && (
            <Pressable onPress={() => setQuery('')} hitSlop={10}>
              <Ionicons name="close-circle" size={18} color="#94A3B8" />
            </Pressable>
          )}
          <Pressable onPress={() => setShowFilters((s) => !s)} style={styles.filterBtn} hitSlop={6}>
            <Ionicons name="options" size={18} color={brand.indigo} />
            {activeFilters > 0 && <View style={styles.filterDot} />}
          </Pressable>
        </View>
      </LinearGradient>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        <Chip label="All" active={!category} onPress={() => setCategory('')} />
        {categories.map((c) => (
          <Chip key={c} label={c} active={category === c} onPress={() => setCategory(category === c ? '' : c)} />
        ))}
      </ScrollView>

      {showFilters && (
        <Animated.View
          entering={FadeIn.duration(180)}
          exiting={FadeOut.duration(140)}
          style={[styles.filters, { backgroundColor: t.surface, borderColor: t.border }]}
        >
          <Text style={[styles.filterLabel, { color: t.textMuted }]}>Job type</Text>
          <View style={styles.wrap}>
            <Chip label="Any" active={!jobType} onPress={() => setJobType('')} />
            {Object.entries(JOB_TYPES)
              .filter(([k]) => k !== 'other')
              .map(([key, label]) => (
                <Chip key={key} label={label} active={jobType === key} onPress={() => setJobType(jobType === key ? '' : key)} />
              ))}
          </View>
          <Text style={[styles.filterLabel, { color: t.textMuted }]}>Minimum salary (USD / year)</Text>
          <View style={styles.wrap}>
            {SALARY_OPTIONS.map((s) => (
              <Chip key={s} label={s ? `$${s / 1000}k+` : 'Any'} active={minSalary === s} onPress={() => setMinSalary(s)} />
            ))}
          </View>
        </Animated.View>
      )}

      <Animated.View layout={LinearTransition} style={[styles.aiCard, { backgroundColor: t.surface, borderColor: t.border }]}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[styles.aiTitle, { color: t.text }]}>
            <Ionicons name="sparkles" size={15} color={t.accent} /> AI Match Agent
          </Text>
          <Text style={[styles.aiSub, { color: t.textMuted }]}>
            {profileComplete
              ? scoredCount
                ? `${scoredCount} of ${jobs.length} jobs scored against your profile`
                : 'Score these jobs against your skills and goals'
              : 'Add your skills in Profile to get personal match scores'}
          </Text>
        </View>
        <Button
          small
          variant="ai"
          title={profileComplete ? (scoredCount ? 'Score more' : 'Match me') : 'Set up'}
          icon={profileComplete ? 'flash' : 'person-add'}
          loading={matching}
          onPress={runMatch}
          disabled={!jobs.length}
        />
      </Animated.View>
      {scoredCount > 0 && (
        <View style={styles.sortRow}>
          <Chip label="Newest" icon="time-outline" active={!sortByMatch} onPress={() => setSortByMatch(false)} />
          <Chip label="Best match" icon="sparkles-outline" active={sortByMatch} onPress={() => setSortByMatch(true)} />
        </View>
      )}
      <View style={{ paddingHorizontal: 16 }}>
        <ErrorBox message={matchError} onRetry={runMatch} />
      </View>

      <View style={styles.countRow}>
        {loading ? (
          <Text style={[styles.count, { color: t.textMuted }]}>Loading jobs…</Text>
        ) : (
          <>
            <AnimatedNumber value={jobs.length} size={13} weight="700" color={t.textMuted} />
            <Text style={[styles.count, { color: t.textMuted }]}>
              {` remote job${jobs.length === 1 ? '' : 's'}`}
              {source ? `  ·  via ${source}` : ''}
            </Text>
          </>
        )}
      </View>
      {offline && (
        <Text style={[styles.offline, { color: t.warning }]}>
          Server not reachable — showing offline sample jobs. Start the API server for live jobs and AI.
        </Text>
      )}
    </View>
  );

  return (
    <FlatList
      style={{ backgroundColor: t.background }}
      data={loading ? SKELETONS : visibleJobs}
      keyExtractor={(item) => item.id}
      ListHeaderComponent={header}
      contentContainerStyle={{ paddingBottom: 32 }}
      ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
      renderItem={({ item, index }) => (
        <View style={{ paddingHorizontal: 16 }}>
          {loading ? (
            <JobCardSkeleton />
          ) : (
            <JobCard job={item} index={index} saved={isSaved(item.id)} onToggleSave={toggleSave} match={matches[item.id]} />
          )}
        </View>
      )}
      ListEmptyComponent={
        loading ? null : (
          <EmptyState
            icon="telescope-outline"
            title="No jobs match"
            message="Try a different keyword or clear some filters. Or ask the Copilot to search for you."
          />
        )
      }
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.primary} />}
      keyboardShouldPersistTaps="handled"
    />
  );
}

const styles = StyleSheet.create({
  hero: { paddingHorizontal: 20, paddingBottom: 22, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, gap: 14 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logo: { width: 32, height: 32, borderRadius: 9, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.6)' },
  brandName: { color: '#fff', fontSize: 20, fontWeight: '800', letterSpacing: 0.3 },
  heroTitle: { color: '#fff', fontSize: 24, fontWeight: '800', lineHeight: 31 },
  searchBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: radius.md, paddingLeft: 14, gap: 8, height: 50 },
  searchInput: { flex: 1, fontSize: 15, color: '#0F172A', height: '100%' },
  filterBtn: { height: 50, width: 48, alignItems: 'center', justifyContent: 'center', borderLeftWidth: 1, borderLeftColor: '#E2E8F0' },
  filterDot: { position: 'absolute', top: 12, right: 12, width: 8, height: 8, borderRadius: 4, backgroundColor: brand.teal },
  chips: { gap: 8, paddingHorizontal: 16, paddingVertical: 14 },
  filters: { marginHorizontal: 16, marginBottom: 12, padding: 14, borderRadius: radius.lg, borderWidth: 1, gap: 8 },
  filterLabel: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6 },
  aiCard: { marginHorizontal: 16, marginBottom: 12, padding: 14, borderRadius: radius.lg, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  aiTitle: { fontSize: 15, fontWeight: '800' },
  aiSub: { fontSize: 12.5, lineHeight: 17 },
  sortRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginBottom: 12 },
  countRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, marginTop: 4, marginBottom: 10 },
  count: { fontSize: 13, fontWeight: '600' },
  offline: { paddingHorizontal: 16, marginBottom: 10, fontSize: 12.5, lineHeight: 17 },
});
