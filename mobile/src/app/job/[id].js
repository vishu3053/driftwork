// Job details + per-job AI tools: Fit check, Resume Tailor, Interview Coach.
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ai, fetchJob } from '../../api/client';
import { useApp } from '../../context/AppContext';
import { Button, Card, CompanyLogo, EmptyState, ErrorBox, MatchBadge, RichText, SectionTitle, Tag } from '../../components/ui';
import { radius, useTheme } from '../../theme';
import { jobTypeLabel, scoreColor, timeAgo } from '../../utils/format';

export default function JobDetails() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams();
  const { profile, profileComplete, isSaved, toggleSave, matches, addMatches, tracker } = useApp();

  const [job, setJob] = useState(tracker[id]?.job || null);
  const [loading, setLoading] = useState(!job);
  const [tool, setTool] = useState(null); // 'fit' | 'tailor' | 'interview'
  const [results, setResults] = useState({});
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchJob(id)
      .then((j) => j && setJob(j))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={t.primary} />
      </View>
    );
  }
  if (!job) return <EmptyState icon="alert-circle-outline" title="Job not found" message="It may have been removed." />;

  const match = matches[job.id];
  const saved = isSaved(job.id);

  const runTool = async (name) => {
    setTool(name);
    setError('');
    if (!profileComplete) return;
    if (name === 'fit' && match) return;
    if (name !== 'fit' && results[name]) return;
    setBusy(name);
    try {
      if (name === 'fit') addMatches(await ai.match(profile, [job.id]));
      if (name === 'tailor') {
        const res = await ai.tailor(profile, job.id);
        setResults((r) => ({ ...r, tailor: res }));
      }
      if (name === 'interview') {
        const res = await ai.interview(profile, job.id);
        setResults((r) => ({ ...r, interview: res }));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  };

  const share = (text) => {
    if (Platform.OS === 'web') navigator.clipboard?.writeText(text);
    else Share.share({ message: text });
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.background }}>
      <Stack.Screen options={{ title: job.company }} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 120 }}>
        <View style={styles.header}>
          <CompanyLogo name={job.company} uri={job.companyLogo} size={64} />
          <Text style={[styles.title, { color: t.text }]}>{job.title}</Text>
          <Text style={[styles.company, { color: t.textMuted }]}>
            {job.company} · Posted {timeAgo(job.publishedAt).toLowerCase()}
          </Text>
          <View style={styles.metaRow}>
            <Pill icon="globe-outline" text={job.location} />
            <Pill icon="briefcase-outline" text={jobTypeLabel(job.jobType)} />
            {!!job.salary && <Pill icon="cash-outline" text={job.salary} />}
          </View>
          {match && <MatchBadge score={match.score} />}
        </View>

        {/* AI toolbelt */}
        <Card style={{ gap: 12 }}>
          <SectionTitle icon="sparkles">AI career tools</SectionTitle>
          <View style={styles.tools}>
            <ToolButton icon="analytics" label="Fit check" active={tool === 'fit'} onPress={() => runTool('fit')} />
            <ToolButton icon="document-text" label="Tailor resume" active={tool === 'tailor'} onPress={() => runTool('tailor')} />
            <ToolButton icon="mic" label="Interview prep" active={tool === 'interview'} onPress={() => runTool('interview')} />
          </View>
          <Pressable
            onPress={() =>
              router.push({
                pathname: '/copilot',
                params: { prompt: `Tell me about the "${job.title}" job at ${job.company} (id ${job.id}). Is it a good fit for me, and what should I do to stand out?` },
              })
            }
            style={styles.askRow}
          >
            <Ionicons name="chatbubble-ellipses-outline" size={16} color={t.primary} />
            <Text style={{ color: t.primary, fontWeight: '700', fontSize: 13.5 }}>Ask Copilot about this job</Text>
          </Pressable>

          {tool && !profileComplete && (
            <View style={{ gap: 10 }}>
              <Text style={{ color: t.textMuted, lineHeight: 20 }}>
                The AI tools use your skills and resume. Add them to your profile first.
              </Text>
              <Button title="Complete profile" icon="person" variant="soft" onPress={() => router.push('/profile')} />
            </View>
          )}
          <ErrorBox message={error} onRetry={() => runTool(tool)} />
          {busy && (
            <View style={styles.busy}>
              <ActivityIndicator color={t.accent} />
              <Text style={{ color: t.textMuted }}>
                {busy === 'fit' ? 'Analyzing your fit…' : busy === 'tailor' ? 'Tailoring your resume…' : 'Preparing interview questions…'}
              </Text>
            </View>
          )}
          {tool === 'fit' && match && <FitResult match={match} />}
          {tool === 'tailor' && results.tailor && <TailorResult data={results.tailor} onCopy={share} />}
          {tool === 'interview' && results.interview && <InterviewResult data={results.interview} />}
        </Card>

        <Card>
          <SectionTitle icon="reader-outline">About the role</SectionTitle>
          <RichText text={job.description} size={14.5} />
          <View style={[styles.tags, { marginTop: 14 }]}>
            {job.tags.map((tag) => (
              <Tag key={tag} label={tag} />
            ))}
          </View>
        </Card>
        <Text style={[styles.source, { color: t.textMuted }]}>
          Listing source: {job.source || 'Driftwork'}. Apply on the original posting.
        </Text>
      </ScrollView>

      <View style={[styles.footer, { backgroundColor: t.surface, borderColor: t.border, paddingBottom: insets.bottom + 12 }]}>
        <Button
          variant="outline"
          icon={saved ? 'bookmark' : 'bookmark-outline'}
          title={saved ? 'Saved' : 'Save'}
          onPress={() => toggleSave(job)}
          style={{ flex: 1 }}
        />
        <Button
          icon="open-outline"
          title={job.source === 'Remotive' ? 'Apply on Remotive' : 'Apply'}
          onPress={() => WebBrowser.openBrowserAsync(job.url)}
          style={{ flex: 1.6 }}
        />
      </View>
    </View>
  );
}

function Pill({ icon, text }) {
  const t = useTheme();
  return (
    <View style={[styles.pill, { backgroundColor: t.surfaceAlt }]}>
      <Ionicons name={icon} size={13} color={t.textMuted} />
      <Text style={{ color: t.text, fontSize: 12.5, fontWeight: '600' }}>{text}</Text>
    </View>
  );
}

function ToolButton({ icon, label, active, onPress }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={[styles.toolBtn, { backgroundColor: active ? t.primary : t.primarySoft }]}
    >
      <Ionicons name={icon} size={20} color={active ? '#fff' : t.primary} />
      <Text style={{ color: active ? '#fff' : t.primary, fontWeight: '700', fontSize: 12.5, textAlign: 'center' }}>{label}</Text>
    </Pressable>
  );
}

function FitResult({ match }) {
  const t = useTheme();
  const color = scoreColor(match.score, t);
  return (
    <View style={{ gap: 10 }}>
      <View style={styles.scoreRow}>
        <Text style={[styles.score, { color }]}>{match.score}</Text>
        <View style={{ flex: 1 }}>
          <Text style={{ color: t.text, fontWeight: '800', fontSize: 16, textTransform: 'capitalize' }}>{match.verdict} fit</Text>
          <View style={[styles.bar, { backgroundColor: t.surfaceAlt }]}>
            <View style={{ width: `${match.score}%`, backgroundColor: color, height: '100%', borderRadius: 4 }} />
          </View>
        </View>
      </View>
      {match.reasons.map((r, i) => (
        <Text key={i} style={{ color: t.text, lineHeight: 20 }}>
          ✓ {r}
        </Text>
      ))}
      {match.missingSkills.length > 0 && (
        <>
          <Text style={[styles.subhead, { color: t.textMuted }]}>Skills to strengthen</Text>
          <View style={styles.tags}>
            {match.missingSkills.map((s) => (
              <Tag key={s} label={s} />
            ))}
          </View>
        </>
      )}
    </View>
  );
}

function TailorResult({ data, onCopy }) {
  const t = useTheme();
  return (
    <View style={{ gap: 10 }}>
      <Text style={[styles.subhead, { color: t.textMuted }]}>Headline</Text>
      <Text style={{ color: t.text, fontWeight: '700', fontSize: 15 }}>{data.headline}</Text>
      <Text style={[styles.subhead, { color: t.textMuted }]}>Summary</Text>
      <Text style={{ color: t.text, lineHeight: 21 }}>{data.summary}</Text>
      <Text style={[styles.subhead, { color: t.textMuted }]}>Resume bullet points</Text>
      <RichText text={data.bulletPoints.map((b) => `- ${b}`).join('\n')} size={14} />
      <Text style={[styles.subhead, { color: t.textMuted }]}>Keywords to include</Text>
      <View style={styles.tags}>
        {data.keywordsToAdd.map((k) => (
          <Tag key={k} label={k} />
        ))}
      </View>
      <Text style={[styles.subhead, { color: t.textMuted }]}>Cover letter</Text>
      <View style={[styles.letter, { backgroundColor: t.surfaceAlt }]}>
        <Text style={{ color: t.text, lineHeight: 21, fontSize: 14 }}>{data.coverLetter}</Text>
      </View>
      <Button
        small
        variant="soft"
        icon={Platform.OS === 'web' ? 'copy-outline' : 'share-outline'}
        title={Platform.OS === 'web' ? 'Copy cover letter' : 'Share cover letter'}
        onPress={() => onCopy(data.coverLetter)}
      />
    </View>
  );
}

function InterviewResult({ data }) {
  const t = useTheme();
  const [open, setOpen] = useState(0);
  return (
    <View style={{ gap: 8 }}>
      {data.questions.map((q, i) => (
        <Pressable key={i} onPress={() => setOpen(open === i ? -1 : i)} style={[styles.question, { borderColor: t.border }]}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
            <Text style={{ color: t.accent, fontWeight: '800' }}>Q{i + 1}</Text>
            <Text style={{ color: t.text, fontWeight: '700', flex: 1, lineHeight: 20 }}>{q.question}</Text>
            <Ionicons name={open === i ? 'chevron-up' : 'chevron-down'} size={16} color={t.textMuted} />
          </View>
          {open === i && (
            <View style={{ gap: 6, marginTop: 8 }}>
              <Tag label={q.type} />
              <Text style={{ color: t.textMuted, lineHeight: 19 }}>
                <Text style={{ fontWeight: '700' }}>Why they ask: </Text>
                {q.whyTheyAsk}
              </Text>
              <Text style={{ color: t.text, lineHeight: 19 }}>
                <Text style={{ fontWeight: '700' }}>How to answer: </Text>
                {q.answerTips}
              </Text>
            </View>
          )}
        </Pressable>
      ))}
      <Text style={[styles.subhead, { color: t.textMuted }]}>Questions to ask them</Text>
      <RichText text={data.questionsToAskThem.map((q) => `- ${q}`).join('\n')} size={14} />
      <Text style={[styles.subhead, { color: t.textMuted }]}>Prep checklist</Text>
      <RichText text={data.prepChecklist.map((q) => `- ${q}`).join('\n')} size={14} />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: { alignItems: 'center', gap: 8, paddingVertical: 8 },
  title: { fontSize: 22, fontWeight: '800', textAlign: 'center', lineHeight: 28 },
  company: { fontSize: 14 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginVertical: 4 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill },
  tools: { flexDirection: 'row', gap: 8 },
  toolBtn: { flex: 1, alignItems: 'center', gap: 6, paddingVertical: 12, paddingHorizontal: 4, borderRadius: radius.md },
  askRow: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', paddingVertical: 2 },
  busy: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 8 },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  score: { fontSize: 44, fontWeight: '900' },
  bar: { height: 8, borderRadius: 4, marginTop: 6, overflow: 'hidden' },
  subhead: { fontSize: 12, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 6 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  letter: { padding: 12, borderRadius: radius.md },
  question: { borderWidth: 1, borderRadius: radius.md, padding: 12 },
  source: { fontSize: 12, textAlign: 'center' },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 1 },
});
