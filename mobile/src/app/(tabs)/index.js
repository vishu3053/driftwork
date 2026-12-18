// Discover: search, filter and sort remote jobs, save searches for alerts, hide jobs,
// and let the AI Match Agent rank them.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ai, fetchJobs, getCategoriesFrom, searches } from '../../api/client';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { useRequireAccount } from '../../hooks';
import JobCard from '../../components/JobCard';
import JobActions from '../../components/JobActions';
import { Button, Chip, EmptyState, ErrorBox } from '../../components/ui';
import { AnimatedNumber, JobCardSkeleton, toast } from '../../components/motion';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { brand, radius, useTheme, F } from '../../theme';
import { JOB_TYPES, initials } from '../../utils/format';

const SALARY_OPTIONS = [0, 50000, 80000, 100000, 130000];
const SKELETONS = [{ id: 'sk-1' }, { id: 'sk-2' }, { id: 'sk-3' }, { id: 'sk-4' }];

export default function Discover() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { profile, profileComplete, isSaved, toggleSave, matches, addMatches, feedback } = useApp();
  const { user } = useAuth();
  const requireAccount = useRequireAccount();

  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [category, setCategory] = useState('');
  const [jobType, setJobType] = useState('');
  const [minSalary, setMinSalary] = useState(0);
  const [showFilters, setShowFilters] = useState(false);
  // 'relevance' (newest, or best keyword hits when searching), 'salary' (server-side), or 'match' (AI scores).
  const [sort, setSort] = useState('relevance');
  const sortByMatch = sort === 'match';
  const serverSort = sort === 'salary' ? 'salary' : 'relevance';
  const [menuJob, setMenuJob] = useState(null);
  const [savingSearch, setSavingSearch] = useState(false);
  const [cachedAt, setCachedAt] = useState(null);

  const [jobs, setJobs] = useState([]);
  const [categories, setCategories] = useState([]);
  const [offline, setOffline] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [matching, setMatching] = useState(false);
  const [matchError, setMatchError] = useState('');

  useEffect(() => {
    const id = setTimeout(() => setDebounced(query.trim()), 350);
    return () => clearTimeout(id);
  }, [query]);

  const apply = useCallback(
    (res) => {
      setJobs(res.jobs);
      setOffline(res.offline);
      setCachedAt(res.cachedAt || null);
      if (!debounced && !category && !jobType && !minSalary) setCategories(getCategoriesFrom(res.jobs));
    },
    [debounced, category, jobType, minSalary],
  );
  const load = useCallback(
    () => fetchJobs({ q: debounced, category, jobType, minSalary, sort: serverSort }).then(apply),
    [debounced, category, jobType, minSalary, serverSort, apply],
  );

  // "loading" = the results on screen are for an older query.
  const queryKey = JSON.stringify([debounced, category, jobType, minSalary, serverSort]);
  const [loadedKey, setLoadedKey] = useState(null);
  const loading = loadedKey !== queryKey;
  useEffect(() => {
    let cancelled = false;
    fetchJobs({ q: debounced, category, jobType, minSalary, sort: serverSort }).then((res) => {
      if (cancelled) return; // a newer query started
      apply(res);
      setLoadedKey(queryKey);
    });
    return () => {
      cancelled = true;
    };
  }, [debounced, category, jobType, minSalary, serverSort, apply, queryKey]);

  // Hidden and not-interested jobs stay out of the list.
  const shownJobs = useMemo(() => jobs.filter((j) => !feedback[j.id]), [jobs, feedback]);
  const hiddenHere = jobs.length - shownJobs.length;
  const hasSearch = Boolean(debounced || category || jobType || minSalary);
  const saveSearch = async () => {
    if (!requireAccount()) return;
    setSavingSearch(true);
    try {
      const saved = await searches.create({ q: debounced, category, jobType, minSalary });
      toast.success('Search saved', {
        description: `We'll let you know about new jobs for ${saved.summary}.`,
        action: { label: 'View', onPress: () => router.push('/searches') },
      });
    } catch (err) {
      toast.error("Couldn't save the search", { description: err.message });
    } finally {
      setSavingSearch(false);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const runMatch = async () => {
    if (!requireAccount()) return;
    if (!profileComplete) {
      router.navigate('/profile');
      return;
    }
    setMatching(true);
    setMatchError('');
    try {
      const unscored = shownJobs.filter((j) => !matches[j.id]).slice(0, 10);
      const target = unscored.length ? unscored : shownJobs.slice(0, 10);
      const result = await ai.match(profile, target.map((j) => j.id));
      addMatches(result);
      setSort('match');
      const best = [...result].sort((a, b) => b.score - a.score)[0];
      const bestJob = target.find((j) => j.id === best?.jobId);
      const top = bestJob ? `Top match: ${bestJob.title} (${best.score}%)` : '';
      if (result[0]?.offline) {
        const why = result[0].reason === 'daily_limit' ? "You've used today's AI requests" : 'AI is offline';
        toast(`Scored ${result.length} jobs by keywords`, { description: `${why}, so these are keyword estimates. ${top}`.trim() });
      } else {
        toast.success(`Scored ${result.length} jobs`, { description: top || undefined });
      }
    } catch (err) {
      setMatchError(err.message);
    } finally {
      setMatching(false);
    }
  };

  const visibleJobs = useMemo(() => {
    if (!sortByMatch) return shownJobs;
    return [...shownJobs].sort((a, b) => (matches[b.id]?.score ?? -1) - (matches[a.id]?.score ?? -1));
  }, [shownJobs, matches, sortByMatch]);

  const scoredCount = shownJobs.filter((j) => matches[j.id]).length;
  const activeFilters = [jobType, minSalary].filter(Boolean).length;

  const firstName = (user?.name || profile.name || '').split(' ')[0];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  const header = (
    <View style={{ paddingTop: insets.top + 10 }}>
      <View style={styles.topBar}>
        <Pressable onPress={() => router.push('/settings')} style={[styles.avatar, { backgroundColor: t.highlight }]} accessibilityLabel="Open settings">
          <Text style={[styles.avatarText, { color: t.onHighlight }]}>{initials(user?.name || profile.name || 'Guest') || 'G'}</Text>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={[styles.greet, { color: t.textMuted }]}>{greeting}{firstName ? ',' : ''}</Text>
          <Text style={[styles.greetName, { color: t.text }]}>{firstName || 'Explorer'} 👋</Text>
        </View>
        <Pressable onPress={() => router.push('/settings')} style={[styles.iconBtn, { backgroundColor: t.surface, borderColor: t.border }]} accessibilityLabel="Settings">
          <Ionicons name="settings-outline" size={20} color={t.text} />
        </Pressable>
      </View>

      <Text style={[styles.heroTitle, { color: t.text }]}>
        Find your next{'\n'}
        <Text style={{ color: t.dark ? t.highlight : t.accent }}>remote</Text> role.
      </Text>

      <View style={styles.searchRow}>
        <View style={[styles.searchBox, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Ionicons name="search" size={19} color={t.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search roles, skills, companies…"
            placeholderTextColor={t.textMuted}
            style={[styles.searchInput, { color: t.text }]}
            returnKeyType="search"
            autoCorrect={false}
          />
          {!!query && (
            <Pressable onPress={() => setQuery('')} hitSlop={10}>
              <Ionicons name="close-circle" size={18} color={t.textMuted} />
            </Pressable>
          )}
        </View>
        <Pressable
          onPress={() => setShowFilters((s) => !s)}
          style={[styles.filterBtn, { backgroundColor: showFilters ? t.highlight : t.primary }]}
          accessibilityLabel="Filters"
        >
          <Ionicons name="options" size={20} color={showFilters ? t.onHighlight : t.onPrimary} />
          {activeFilters > 0 && <View style={[styles.filterDot, { backgroundColor: t.accent, borderColor: t.primary }]} />}
        </Pressable>
      </View>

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

      <Animated.View layout={LinearTransition} style={[styles.aiCard, { backgroundColor: t.highlight }]}>
        <View style={styles.aiTop}>
          <View style={[styles.aiPill, { backgroundColor: t.onHighlight }]}>
            <Ionicons name="sparkles" size={12} color={t.highlight} />
            <Text style={[styles.aiPillText, { color: t.highlight }]}>AI Match Agent</Text>
          </View>
          {scoredCount > 0 && (
            <Text style={[styles.aiStat, { color: t.onHighlight }]}>
              {scoredCount}/{shownJobs.length} scored
            </Text>
          )}
        </View>
        <Text style={[styles.aiTitle, { color: t.onHighlight }]}>
          {profileComplete ? 'Which of these jobs fit you best?' : 'Get personal match scores'}
        </Text>
        <Text style={[styles.aiSub, { color: t.onHighlight }]}>
          {profileComplete
            ? 'AI reads each posting and scores it against your skills, level and goals.'
            : 'Add your skills and experience in Profile, then let AI rank every job for you.'}
        </Text>
        <Button
          variant="primary"
          title={profileComplete ? (scoredCount ? 'Score more jobs' : 'Match me') : 'Set up my profile'}
          icon={profileComplete ? 'flash' : 'person-add'}
          loading={matching}
          onPress={runMatch}
          disabled={!jobs.length}
          style={[styles.aiBtn, { backgroundColor: brand.ink }]}
          textColor={brand.lime}
        />
      </Animated.View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sortRow}>
        <Chip label={debounced ? 'Relevant' : 'Newest'} icon="time-outline" active={sort === 'relevance'} onPress={() => setSort('relevance')} />
        <Chip label="Highest salary" icon="cash-outline" active={sort === 'salary'} onPress={() => setSort('salary')} />
        {scoredCount > 0 && <Chip label="Best match" icon="sparkles-outline" active={sortByMatch} onPress={() => setSort('match')} />}
      </ScrollView>
      <View style={{ paddingHorizontal: 20 }}>
        <ErrorBox message={matchError} onRetry={runMatch} />
      </View>

      <View style={styles.countRow}>
        {loading ? (
          <Text style={[styles.count, { color: t.textMuted }]}>Loading jobs…</Text>
        ) : (
          <>
            <Text style={[styles.sectionTitle, { color: t.text }]}>
              {sortByMatch ? 'Best matches' : sort === 'salary' ? 'Top paying' : hasSearch ? 'Results' : 'Latest jobs'}
            </Text>
            <View style={{ flex: 1 }} />
            <AnimatedNumber value={shownJobs.length} size={13} color={t.textMuted} />
            <Text style={[styles.count, { color: t.textMuted }]}>{offline && !cachedAt ? ' sample jobs' : ' open roles'}</Text>
          </>
        )}
      </View>
      {(hasSearch || hiddenHere > 0) && !loading && (
        <View style={styles.toolsRow}>
          {hasSearch && (
            <Chip label={savingSearch ? 'Saving…' : 'Save search & get alerts'} icon="notifications-outline" onPress={saveSearch} />
          )}
          {hiddenHere > 0 && (
            <Chip label={`${hiddenHere} hidden`} icon="eye-off-outline" onPress={() => router.push('/hidden-jobs')} />
          )}
        </View>
      )}
      {offline && (
        <Text style={[styles.offline, { color: t.warning }]}>
          {cachedAt
            ? `You're offline. Showing jobs saved on this device ${timeAgoShort(cachedAt)}. Saved jobs open offline too.`
            : 'Server not reachable — showing offline sample jobs. Start the API server for live jobs and AI.'}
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
      contentContainerStyle={{ paddingBottom: 120 }}
      ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
      renderItem={({ item, index }) => (
        <View style={{ paddingHorizontal: 20 }}>
          {loading ? (
            <JobCardSkeleton />
          ) : (
            <JobCard job={item} index={index} saved={isSaved(item.id)} onToggleSave={toggleSave} onMore={setMenuJob} match={matches[item.id]} />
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
      ListFooterComponent={menuJob ? <JobActions job={menuJob} onClose={() => setMenuJob(null)} /> : null}
    />
  );
}

function timeAgoShort(ms) {
  const minutes = Math.round((Date.now() - ms) / 60000);
  if (minutes < 60) return `${Math.max(1, minutes)} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours} h ago` : `${Math.round(hours / 24)} d ago`;
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20 },
  avatar: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 16, fontFamily: F[800] },
  greet: { fontSize: 13, fontFamily: F[500] },
  greetName: { fontSize: 17, fontFamily: F[800] },
  iconBtn: { width: 46, height: 46, borderRadius: 23, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  heroTitle: { fontSize: 34, lineHeight: 40, fontFamily: F[800], letterSpacing: -0.8, paddingHorizontal: 20, marginTop: 22 },
  searchRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 20, marginTop: 18 },
  searchBox: { flex: 1, flexDirection: 'row', alignItems: 'center', borderRadius: radius.pill, borderWidth: 1, paddingHorizontal: 18, gap: 10, height: 56 },
  searchInput: { flex: 1, fontSize: 15, height: '100%', fontFamily: F[500], outlineStyle: 'none' },
  filterBtn: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  filterDot: { position: 'absolute', top: 14, right: 14, width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
  chips: { gap: 8, paddingHorizontal: 20, paddingVertical: 16 },
  filters: { marginHorizontal: 20, marginBottom: 14, padding: 16, borderRadius: radius.lg, borderWidth: 1, gap: 8 },
  filterLabel: { fontSize: 12, fontFamily: F[700], textTransform: 'uppercase', letterSpacing: 0.5 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6 },
  aiCard: { marginHorizontal: 20, marginBottom: 16, padding: 20, borderRadius: radius.xl, gap: 8 },
  aiTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  aiPill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill },
  aiPillText: { fontSize: 11.5, fontFamily: F[700] },
  aiStat: { fontSize: 13, fontFamily: F[700] },
  aiTitle: { fontSize: 22, lineHeight: 27, fontFamily: F[800], letterSpacing: -0.4 },
  aiSub: { fontSize: 13.5, lineHeight: 19, opacity: 0.75 },
  aiBtn: { marginTop: 8, alignSelf: 'flex-start' },
  sortRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 20, marginBottom: 14 },
  toolsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 20, marginBottom: 12 },
  countRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, marginTop: 4, marginBottom: 12 },
  sectionTitle: { fontSize: 20, fontFamily: F[800], letterSpacing: -0.3 },
  count: { fontSize: 13, fontFamily: F[600] },
  offline: { paddingHorizontal: 20, marginBottom: 10, fontSize: 12.5, lineHeight: 17 },
});
