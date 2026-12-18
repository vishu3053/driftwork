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
import { radius, useTheme, F } from '../../theme';
import { useRequireAccount } from '../../hooks';
import { jobTypeLabel, timeAgo } from '../../utils/format';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { ScoreRing, haptic, toast } from '../../components/motion';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '../../components/rx/molecules/accordion';
import { ShimmerWaveText } from '../../components/rx/base/shimmer-wave-text';

export default function JobDetails() {
  const t = useTheme();
  const requireAccount = useRequireAccount();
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
    if (!requireAccount()) return;
    if (!profileComplete) return;
    if (name === 'fit' && match) return;
    if (name !== 'fit' && results[name] && results[name].offline !== 'busy') return; // a "busy" basic version can be retried
    setBusy(name);
    try {
      if (name === 'fit') {
        addMatches(await ai.match(profile, [job.id]));
        haptic.success();
      }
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
    if (Platform.OS === 'web') {
      navigator.clipboard?.writeText(text);
      toast.success('Cover letter copied');
    } else Share.share({ message: text });
  };

  const onToggleSave = () => {
    haptic.light();
    toggleSave(job);
    if (saved) toast('Removed from tracker', { description: job.title });
    else toast.success('Saved to tracker', { description: `${job.title} · ${job.company}` });
  };

  return (
    <View style={{ flex: 1, backgroundColor: t.background }}>
      <Stack.Screen options={{ title: job.company }} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 120 }}>
        <View style={styles.header}>
          <CompanyLogo name={job.company} uri={job.companyLogo} size={64} />
          <Text style={[styles.title, { color: t.text }]}>{job.title}</Text>
          <Text style={[styles.company, { color: t.textMuted }]}>
            <Text style={{ color: t.text, fontFamily: F[700], textDecorationLine: 'underline' }} onPress={() => router.push(`/company/${encodeURIComponent(job.company)}`)} accessibilityRole="link">
              {job.company}
            </Text>{' '}
            · Posted {timeAgo(job.publishedAt).toLowerCase()}
          </Text>
          <View style={styles.metaRow}>
            <Pill icon="globe-outline" text={job.location} />
            <Pill icon="briefcase-outline" text={jobTypeLabel(job.jobType)} />
            {!!job.salary && <Pill icon="cash-outline" text={job.salary} />}
          </View>
          {match && (
            <Animated.View entering={FadeIn}>
              <MatchBadge score={match.score} />
            </Animated.View>
          )}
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
              router.dismissTo({
                pathname: '/copilot',
                params: { prompt: `Tell me about the "${job.title}" job at ${job.company} (id ${job.id}). Is it a good fit for me, and what should I do to stand out?` },
              })
            }
            style={styles.askRow}
          >
            <Ionicons name="chatbubble-ellipses-outline" size={16} color={t.accent} />
            <Text style={{ color: t.accent, fontFamily: F[700], fontSize: 13.5 }}>Ask Copilot about this job</Text>
          </Pressable>

          {tool && !profileComplete && (
            <View style={{ gap: 10 }}>
              <Text style={{ color: t.textMuted, lineHeight: 20 }}>
                The AI tools use your skills and resume. Add them to your profile first.
              </Text>
              <Button title="Complete profile" icon="person" variant="soft" onPress={() => router.dismissTo('/profile')} />
            </View>
          )}
          <ErrorBox message={error} onRetry={() => runTool(tool)} />
          {busy && <BusyText text={busy === 'fit' ? 'Analyzing your fit' : busy === 'tailor' ? 'Tailoring your resume' : 'Preparing interview questions'} />}
          {tool === 'fit' && match && (
            <Animated.View entering={FadeInDown.springify().damping(18)}>
              <FitResult match={match} />
            </Animated.View>
          )}
          {tool === 'tailor' && results.tailor && (
            <Animated.View entering={FadeInDown.springify().damping(18)}>
              <TailorResult data={results.tailor} onCopy={share} />
            </Animated.View>
          )}
          {tool === 'interview' && results.interview && (
            <Animated.View entering={FadeInDown.springify().damping(18)}>
              <InterviewResult data={results.interview} />
            </Animated.View>
          )}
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
        {job.sourceUrl ? (
          // Sources like Adzuna ask for their name as a visible link on every listing.
          <Pressable onPress={() => WebBrowser.openBrowserAsync(job.sourceUrl)} accessibilityRole="link" style={styles.sourceLink}>
            <Text style={[styles.source, { color: t.textMuted }]}>Jobs by</Text>
            <Text style={{ color: t.text, fontFamily: F[800], fontSize: 16, textDecorationLine: 'underline' }}>{job.source}</Text>
          </Pressable>
        ) : (
          <Text style={[styles.source, { color: t.textMuted }]}>
            Listing source: {job.source === 'Company site' ? `${job.company}'s careers site` : job.source || 'Driftwork'}. Apply on the original posting.
          </Text>
        )}
      </ScrollView>

      <View style={[styles.footer, { backgroundColor: t.surface, borderColor: t.border, paddingBottom: insets.bottom + 12 }]}>
        <Button
          variant="outline"
          icon={saved ? 'bookmark' : 'bookmark-outline'}
          title={saved ? 'Saved' : 'Save'}
          onPress={onToggleSave}
          style={{ flex: 1 }}
        />
        <Button
          icon="open-outline"
          title={
            job.source === 'Company site' ? `Apply at ${job.company}`.slice(0, 28) : job.source && !job.source.startsWith('Driftwork') ? `Apply on ${job.source}` : 'Apply'
          }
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
      <Text numberOfLines={1} style={{ color: t.text, fontSize: 12.5, fontFamily: F[600], flexShrink: 1 }}>{text}</Text>
    </View>
  );
}

function ToolButton({ icon, label, active, onPress }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={[styles.toolBtn, { backgroundColor: active ? t.highlight : t.surfaceAlt }]}
    >
      <Ionicons name={icon} size={20} color={active ? t.onHighlight : t.text} />
      <Text style={{ color: active ? t.onHighlight : t.text, fontFamily: F[700], fontSize: 12.5, textAlign: 'center' }}>{label}</Text>
    </Pressable>
  );
}

function FitResult({ match }) {
  const t = useTheme();
  return (
    <View style={{ gap: 10 }}>
      <View style={styles.scoreRow}>
        <ScoreRing score={match.score} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: t.text, fontFamily: F[800], fontSize: 17, textTransform: 'capitalize' }}>{match.verdict} fit</Text>
          <Text style={{ color: t.textMuted, fontSize: 13 }}>
            {match.offline ? 'Keyword estimate (AI is offline)' : 'Match score vs. your profile'}
          </Text>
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

function OfflineNote({ reason }) {
  const t = useTheme();
  if (!reason) return null;
  return (
    <View style={[styles.offlineNote, { backgroundColor: t.surfaceAlt }]}>
      <Ionicons name="information-circle-outline" size={16} color={t.textMuted} />
      <Text style={{ color: t.textMuted, fontSize: 12.5, lineHeight: 18, flex: 1 }}>
        {reason === 'daily_limit'
          ? "Basic version: you've used today's AI requests. It's built from your profile and the posting; edit it before you use it."
          : reason === 'busy'
            ? 'Basic version: Gemini is very busy right now. Tap the button again in a minute for the full AI version.'
          : 'Basic version: AI is off on the server. It’s built from your profile and the posting; edit it before you use it.'}
      </Text>
    </View>
  );
}

function TailorResult({ data, onCopy }) {
  const t = useTheme();
  return (
    <View style={{ gap: 10 }}>
      <OfflineNote reason={data.offline} />
      <Text style={[styles.subhead, { color: t.textMuted }]}>Headline</Text>
      <Text style={{ color: t.text, fontFamily: F[700], fontSize: 15 }}>{data.headline}</Text>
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
      {!!data.missingSkills?.length && (
        <>
          <Text style={[styles.subhead, { color: t.textMuted }]}>In the posting, not in your profile</Text>
          <View style={styles.tags}>
            {data.missingSkills.map((k) => (
              <Tag key={k} label={k} />
            ))}
          </View>
        </>
      )}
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
  const accordionTheme = {
    backgroundColor: t.surface,
    borderColor: t.border,
    headlineColor: t.text,
    subtitleColor: t.textMuted,
    iconColor: t.textMuted,
  };
  return (
    <View style={{ gap: 8 }}>
      <OfflineNote reason={data.offline} />
      <Accordion type="single" theme={accordionTheme}>
        {data.questions.map((q, i) => (
          <AccordionItem key={i} value={`q${i}`} pop>
            <AccordionTrigger>
              <View style={{ flexDirection: 'row', gap: 8, flex: 1, paddingRight: 8 }}>
                <Text style={{ color: t.accent, fontFamily: F[800] }}>Q{i + 1}</Text>
                <Text style={{ color: t.text, fontFamily: F[700], flex: 1, lineHeight: 20 }}>{q.question}</Text>
              </View>
            </AccordionTrigger>
            <AccordionContent>
              <View style={{ gap: 6 }}>
                <Tag label={q.type} />
                <Text style={{ color: t.textMuted, lineHeight: 19 }}>
                  <Text style={{ fontFamily: F[700] }}>Why they ask: </Text>
                  {q.whyTheyAsk}
                </Text>
                <Text style={{ color: t.text, lineHeight: 19 }}>
                  <Text style={{ fontFamily: F[700] }}>How to answer: </Text>
                  {q.answerTips}
                </Text>
              </View>
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
      <Text style={[styles.subhead, { color: t.textMuted }]}>Questions to ask them</Text>
      <RichText text={data.questionsToAskThem.map((q) => `- ${q}`).join('\n')} size={14} />
      <Text style={[styles.subhead, { color: t.textMuted }]}>Prep checklist</Text>
      <RichText text={data.prepChecklist.map((q) => `- ${q}`).join('\n')} size={14} />
    </View>
  );
}

const styles = StyleSheet.create({
  offlineNote: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', padding: 10, borderRadius: radius.md },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: { alignItems: 'center', gap: 8, paddingVertical: 8 },
  title: { fontSize: 22, fontFamily: F[800], textAlign: 'center', lineHeight: 28 },
  company: { fontSize: 14 },
  metaRow: { alignSelf: 'stretch', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginVertical: 4 },
  pill: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill },
  tools: { flexDirection: 'row', gap: 8 },
  toolBtn: { flex: 1, alignItems: 'center', gap: 6, paddingVertical: 12, paddingHorizontal: 4, borderRadius: radius.md },
  askRow: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', paddingVertical: 2 },
  scoreRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  subhead: { fontSize: 12, fontFamily: F[800], textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 6 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  letter: { padding: 12, borderRadius: radius.md },
  source: { fontSize: 12, textAlign: 'center' },
  sourceLink: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minWidth: 116, minHeight: 28, alignSelf: 'center' },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 1 },
});

const WAVE_SHIMMER = {
  duration: 1600,
  colors: ['transparent', 'rgba(20,184,166,0.35)', 'rgba(20,184,166,0.9)', 'rgba(79,70,229,0.9)', 'rgba(79,70,229,0.35)', 'transparent'],
};
const WAVE_FLOAT = { distance: 4, scaleAmount: 0.08 };
const WAVE_ROUNDS = { delayBetween: 300 };

/** Reacticx shimmer-wave text used while an AI tool is working. */
function BusyText({ text }) {
  const t = useTheme();
  return (
    <ShimmerWaveText
      text={`${text}…`}
      textColor={t.textMuted}
      textStyle={{ fontSize: 15, fontFamily: F[700] }}
      containerStyle={{ paddingVertical: 6, alignSelf: 'flex-start' }}
      shimmerConfig={WAVE_SHIMMER}
      floatConfig={WAVE_FLOAT}
      roundConfig={WAVE_ROUNDS}
    />
  );
}
