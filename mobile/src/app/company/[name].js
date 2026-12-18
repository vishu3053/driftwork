// Company page: every open role from one company, with a few quick facts.
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { fetchCompany, fetchJobs } from '../../api/client';
import { useApp } from '../../context/AppContext';
import JobCard from '../../components/JobCard';
import JobActions from '../../components/JobActions';
import { CompanyLogo, EmptyState, Tag } from '../../components/ui';
import { F, radius, useTheme } from '../../theme';

export default function CompanyPage() {
  const t = useTheme();
  const { name } = useLocalSearchParams();
  const { isSaved, toggleSave, matches, feedback } = useApp();
  const [company, setCompany] = useState(null);
  const [state, setState] = useState('loading');
  const [menuJob, setMenuJob] = useState(null);

  useEffect(() => {
    let live = true;
    fetchCompany(name)
      .then((c) => live && (setCompany(c), setState('ready')))
      .catch(async (err) => {
        // Offline: build the page from the jobs cached on this device.
        const { jobs, offline } = await fetchJobs({});
        const own = jobs.filter((j) => j.company.toLowerCase() === String(name).toLowerCase());
        if (!live) return;
        if (own.length) {
          setCompany({ name: own[0].company, logo: own[0].companyLogo, openRoles: own.length, topSkills: [], locations: [...new Set(own.map((j) => j.location))], jobs: own, offline });
          setState('ready');
        } else setState(err.status === 404 ? 'none' : 'error');
      });
    return () => {
      live = false;
    };
  }, [name]);

  if (state === 'loading') {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={t.primary} />
      </View>
    );
  }
  if (!company) {
    return (
      <EmptyState
        icon="business-outline"
        title={state === 'none' ? 'No open roles right now' : "Couldn't load this company"}
        message={state === 'none' ? `${name} has no listings on the board at the moment.` : 'Check your connection and try again.'}
      />
    );
  }

  const jobs = company.jobs.filter((j) => !feedback[j.id]);
  return (
    <>
      <Stack.Screen options={{ title: company.name }} />
      <FlatList
        style={{ backgroundColor: t.background }}
        contentContainerStyle={{ padding: 20, paddingBottom: 60, gap: 12 }}
        data={jobs}
        keyExtractor={(j) => j.id}
        ListHeaderComponent={
          <View style={[styles.header, { backgroundColor: t.surface, borderColor: t.border }]}>
            <CompanyLogo name={company.name} uri={company.logo} size={64} />
            <Text style={[styles.name, { color: t.text }]}>{company.name}</Text>
            <Text style={[styles.sub, { color: t.textMuted }]}>
              {company.openRoles} open {company.openRoles === 1 ? 'role' : 'roles'}
              {company.locations?.length ? ` · ${company.locations.slice(0, 2).join(', ')}` : ''}
            </Text>
            {company.topSkills?.length > 0 && (
              <View style={styles.tags}>
                {company.topSkills.slice(0, 6).map((s) => (
                  <Tag key={s} label={s} />
                ))}
              </View>
            )}
            {company.sources?.length > 0 && (
              <Text style={[styles.source, { color: t.textMuted }]}>Listings via {company.sources.join(', ')}</Text>
            )}
          </View>
        }
        renderItem={({ item, index }) => (
          <JobCard job={item} index={index} saved={isSaved(item.id)} onToggleSave={toggleSave} onMore={setMenuJob} match={matches[item.id]} />
        )}
        ListEmptyComponent={<EmptyState icon="eye-off-outline" title="All hidden" message="You hid every role from this company." />}
        ListFooterComponent={menuJob ? <JobActions job={menuJob} onClose={() => setMenuJob(null)} /> : null}
      />
    </>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: { alignItems: 'center', padding: 20, borderRadius: radius.lg, borderWidth: 1, gap: 6, marginBottom: 4 },
  name: { fontSize: 22, fontFamily: F[800], marginTop: 8, textAlign: 'center' },
  sub: { fontSize: 14, fontFamily: F[500], textAlign: 'center' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center', marginTop: 6 },
  source: { fontSize: 12, marginTop: 4 },
});
