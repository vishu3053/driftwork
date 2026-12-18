// Career Copilot: chat with a tool-using AI agent. Each reply shows the
// agent's steps (which tools it called and what it found), the jobs it
// recommends, and any actions it took (like saving jobs to your tracker).
import { useEffect, useRef, useState } from 'react';
import { FlatList, Keyboard, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Stack, useLocalSearchParams, router } from 'expo-router';
import { SettingsButton, useTabBarSpace } from '../../components/TabBar';
import { useRequireAccount } from '../../hooks';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ai } from '../../api/client';
import { useApp } from '../../context/AppContext';
import JobCard from '../../components/JobCard';
import { ErrorBox, RichText } from '../../components/ui';
import { radius, useTheme, F } from '../../theme';
import Animated, { FadeIn, FadeInDown, FadeInUp } from 'react-native-reanimated';
import { ShimmerWaveText } from '../../components/rx/base/shimmer-wave-text';
import { Pressable as SpringPressable } from '../../components/rx/atoms/pressable';
import { haptic, toast } from '../../components/motion';

const WAVE_SHIMMER = {
  duration: 1600,
  colors: ['transparent', 'rgba(20,184,166,0.35)', 'rgba(20,184,166,0.9)', 'rgba(79,70,229,0.9)', 'rgba(79,70,229,0.35)', 'transparent'],
};
const WAVE_FLOAT = { distance: 4, scaleAmount: 0.08 };
const WAVE_ROUNDS = { delayBetween: 300 };

const SUGGESTIONS = [
  'Find 3 remote jobs that fit my profile and save the best one',
  'Which skills are most in demand for React jobs right now?',
  'What salary should I expect as a junior frontend developer?',
  "I'm a student. Build me a 30-day plan to land my first remote job",
];

const TOOL_ICONS = {
  search_jobs: 'search',
  get_job_details: 'document-text',
  get_market_insights: 'stats-chart',
  save_job: 'bookmark',
  list_categories: 'list',
};

export default function Copilot() {
  const t = useTheme();
  const tabSpace = useTabBarSpace();
  const requireAccount = useRequireAccount();
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [inputHeight, setInputHeight] = useState(44);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardWillShow', () => setKeyboardOpen(true));
    const hide = Keyboard.addListener('keyboardWillHide', () => setKeyboardOpen(false));
    const showA = Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true));
    const hideA = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => [show, hide, showA, hideA].forEach((l) => l.remove());
  }, []);
  const params = useLocalSearchParams();
  const { profile, chat, setChat, saveJob, isSaved, toggleSave } = useApp();
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [error, setError] = useState('');
  const listRef = useRef(null);

  // Prefill from "Ask Copilot about this job" (adjust state during render, then clear the param).
  const [lastPrompt, setLastPrompt] = useState(null);
  if (params.prompt && params.prompt !== lastPrompt) {
    setLastPrompt(params.prompt);
    setInput(String(params.prompt));
  }
  useEffect(() => {
    if (params.prompt) router.setParams({ prompt: undefined });
  }, [params.prompt]);

  const send = async (text) => {
    const content = (text ?? input).trim();
    if (!content || thinking) return;
    if (!requireAccount()) return;
    setInput('');
    setError('');
    const userMsg = { id: `${Date.now()}`, role: 'user', content };
    const next = [...chat, userMsg];
    setChat(next);
    setThinking(true);
    try {
      const history = next.map(({ role, content: c }) => ({ role, content: c }));
      const res = await ai.chat(profile, history);
      // Apply actions the agent took on the user's behalf.
      for (const action of res.actions || []) {
        if (action.type === 'save_job') {
          const job = res.jobs.find((j) => j.id === action.jobId);
          if (job) {
            saveJob(job, action.note);
            toast.success('Copilot saved a job', { description: `${job.title} · ${job.company}` });
          }
        }
      }
      haptic.success();
      setChat([
        ...next,
        { id: `${Date.now()}-a`, role: 'assistant', content: res.reply, steps: res.steps, jobs: res.jobs, actions: res.actions },
      ]);
    } catch (err) {
      setError(err.message);
      setChat(next);
    } finally {
      setThinking(false);
    }
  };

  useEffect(() => {
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
  }, [chat.length, thinking]);

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: t.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
    >
      <Stack.Screen
        options={{
          headerRight: () =>
            chat.length ? (
              <Pressable onPress={() => setChat([])} style={{ paddingHorizontal: 16 }} hitSlop={8}>
                <Text style={{ color: t.text, fontFamily: F[700] }}>New chat</Text>
              </Pressable>
            ) : (
              <SettingsButton />
            ),
        }}
      />
      <FlatList
        ref={listRef}
        data={chat}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ padding: 16, gap: 14, flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<Welcome onPick={send} />}
        renderItem={({ item }) =>
          item.role === 'user' ? (
            <Animated.View entering={FadeInUp.springify().damping(18)} style={[styles.userBubble, { backgroundColor: t.primary }]}>
              <Text style={[styles.userText, { color: t.onPrimary }]}>{item.content}</Text>
            </Animated.View>
          ) : (
            <AssistantMessage message={item} isSaved={isSaved} toggleSave={toggleSave} />
          )
        }
        ListFooterComponent={
          <View style={{ gap: 10, marginTop: chat.length ? 4 : 0 }}>
            {thinking && (
              <Animated.View entering={FadeIn} style={[styles.thinking, { backgroundColor: t.surface, borderColor: t.border }]}>
                <Ionicons name="sparkles" size={16} color={t.accent} />
                <ShimmerWaveText
                  text="Researching jobs and market data…"
                  textColor={t.textMuted}
                  textStyle={{ fontSize: 14, fontFamily: F[600] }}
                  shimmerConfig={WAVE_SHIMMER}
                  floatConfig={WAVE_FLOAT}
                  roundConfig={WAVE_ROUNDS}
                />
              </Animated.View>
            )}
            <ErrorBox message={error} />
          </View>
        }
      />
      <View style={[styles.inputBar, { backgroundColor: t.background, borderColor: t.border, paddingBottom: keyboardOpen ? 10 : tabSpace }]}>
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder="Ask about jobs, skills, salaries…"
          placeholderTextColor={t.textMuted}
          style={[styles.input, { backgroundColor: t.surfaceAlt, color: t.text }, Platform.OS === 'web' && { height: inputHeight }]}
          multiline
          // Web text areas don't grow by themselves: size to the content, between one line and maxHeight.
          onContentSizeChange={(e) => setInputHeight(Math.min(120, Math.max(44, Math.ceil(e.nativeEvent.contentSize.height))))}
          onSubmitEditing={() => send()}
          blurOnSubmit
        />
        <SpringPressable
          onPress={() => send()}
          disabled={!input.trim() || thinking}
          pressAnimation={{ scale: 0.85, useSpring: true }}
          style={{ opacity: !input.trim() || thinking ? 0.4 : 1 }}
          accessibilityLabel="Send"
        >
          <View style={[styles.sendBtn, { backgroundColor: t.highlight }]}>
            <Ionicons name="arrow-up" size={20} color={t.onHighlight} />
          </View>
        </SpringPressable>
      </View>
    </KeyboardAvoidingView>
  );
}

function Welcome({ onPick }) {
  const t = useTheme();
  return (
    <View style={styles.welcome}>
      <Animated.View entering={FadeInDown.springify().damping(14)}>
        <View style={[styles.welcomeIcon, { backgroundColor: t.highlight }]}>
          <Ionicons name="sparkles" size={30} color={t.onHighlight} />
        </View>
      </Animated.View>
      <Text style={[styles.welcomeTitle, { color: t.text }]}>Your AI career agent</Text>
      <Text style={[styles.welcomeSub, { color: t.textMuted }]}>
        Copilot searches live listings from six job boards, reads postings, analyzes the market and can save jobs to your tracker — all grounded in real listings.
      </Text>
      <View style={{ gap: 8, width: '100%', marginTop: 8 }}>
        {SUGGESTIONS.map((s, i) => (
          <Animated.View key={s} entering={FadeInDown.delay(120 + i * 70).springify().damping(18)}>
            <SpringPressable
              onPress={() => onPick(s)}
              pressAnimation={{ scale: 0.97, useSpring: true }}
              feedback={{ haptic: true, hapticType: 'selection' }}
              style={[styles.suggestion, { backgroundColor: t.surface, borderColor: t.border }]}
            >
              <Ionicons name="flash-outline" size={16} color={t.accent} />
              <Text style={{ color: t.text, flex: 1, fontSize: 14 }}>{s}</Text>
            </SpringPressable>
          </Animated.View>
        ))}
      </View>
    </View>
  );
}

function AssistantMessage({ message, isSaved, toggleSave }) {
  const t = useTheme();
  const [showSteps, setShowSteps] = useState(false);
  const steps = message.steps || [];
  return (
    <Animated.View entering={FadeInDown.springify().damping(18)} style={{ gap: 10 }}>
      {steps.length > 0 && (
        <Pressable onPress={() => setShowSteps((s) => !s)} style={[styles.steps, { backgroundColor: t.accentSoft }]}>
          <View style={styles.stepsHeader}>
            <Ionicons name="git-network-outline" size={15} color={t.accent} />
            <Text style={{ color: t.text, fontFamily: F[700], fontSize: 13, flex: 1 }}>
              Agent ran {steps.length} step{steps.length === 1 ? '' : 's'}
            </Text>
            <Ionicons name={showSteps ? 'chevron-up' : 'chevron-down'} size={15} color={t.textMuted} />
          </View>
          {showSteps &&
            steps.map((s, i) => (
              <View key={i} style={styles.step}>
                <Ionicons name={TOOL_ICONS[s.tool] || 'construct'} size={13} color={s.error ? t.danger : t.accent} />
                <Text style={{ color: t.textMuted, fontSize: 12.5, flex: 1 }}>
                  <Text style={{ fontFamily: F[700], color: t.text }}>{s.tool}</Text> — {s.summary}
                </Text>
              </View>
            ))}
        </Pressable>
      )}
      <View style={[styles.aiBubble, { backgroundColor: t.surface, borderColor: t.border }]}>
        <RichText text={message.content} size={14.5} />
      </View>
      {(message.actions || []).map((a, i) => (
        <View key={i} style={[styles.action, { backgroundColor: t.primarySoft }]}>
          <Ionicons name="bookmark" size={14} color={t.primary} />
          <Text style={{ color: t.text, fontSize: 13 }}>Saved to your tracker</Text>
        </View>
      ))}
      {(message.jobs || []).map((job, i) => (
        <JobCard key={job.id} job={job} index={i + 1} saved={isSaved(job.id)} onToggleSave={toggleSave} />
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  userBubble: { alignSelf: 'flex-end', maxWidth: '85%', paddingHorizontal: 14, paddingVertical: 10, borderRadius: radius.lg, borderBottomRightRadius: 4 },
  userText: { fontSize: 15, lineHeight: 21 },
  aiBubble: { padding: 14, borderRadius: radius.lg, borderTopLeftRadius: 4, borderWidth: 1 },
  steps: { padding: 10, borderRadius: radius.md, gap: 8 },
  stepsHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  step: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', paddingLeft: 4 },
  action: { flexDirection: 'row', gap: 6, alignItems: 'center', alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill },
  thinking: { flexDirection: 'row', gap: 10, alignItems: 'center', padding: 12, borderRadius: radius.md, borderWidth: 1 },
  inputBar: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, padding: 10, borderTopWidth: 1 },
  input: { flex: 1, borderRadius: 22, paddingHorizontal: 16, paddingTop: 11, paddingBottom: 11, fontSize: 15, maxHeight: 120 },
  sendBtn: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  welcome: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 16 },
  welcomeIcon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  welcomeTitle: { fontSize: 22, fontFamily: F[800] },
  welcomeSub: { fontSize: 14, textAlign: 'center', lineHeight: 20, maxWidth: 340 },
  suggestion: { flexDirection: 'row', gap: 10, alignItems: 'center', padding: 14, borderRadius: radius.md, borderWidth: 1 },
});
