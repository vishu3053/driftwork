// Career Copilot: chat with a tool-using AI agent. Replies stream in word by word. Each reply shows
// the agent's steps, the listings it drew on, the jobs it recommends, and any actions it took
// (saving jobs, setting reminders, drafting emails). Chats are saved; the header opens the list.
import { useEffect, useRef, useState } from 'react';
import { FlatList, Keyboard, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Stack, useLocalSearchParams, router } from 'expo-router';
import { SettingsButton, useTabBarSpace } from '../../components/TabBar';
import { useRequireAccount } from '../../hooks';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ai, fetchUsage } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import VoiceButton from '../../components/VoiceButton';
import { timeAgo } from '../../utils/format';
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
// Message ids (outside the component: Date.now() is impure).
const messageId = (suffix = '') => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}${suffix}`;
const WAVE_FLOAT = { distance: 4, scaleAmount: 0.08 };
const WAVE_ROUNDS = { delayBetween: 300 };

const SUGGESTIONS = [
  'Find 3 remote jobs that fit my profile and save the best one',
  'Which of my applications should I follow up on? Draft the email',
  'Which skills are most in demand for React jobs right now?',
  "I'm a student. Build me a 30-day plan to land my first remote job",
];

const TOOL_ICONS = {
  search_jobs: 'search',
  get_job_details: 'document-text',
  get_market_insights: 'stats-chart',
  save_job: 'bookmark',
  list_categories: 'list',
  get_my_applications: 'albums',
  add_reminder: 'alarm',
  draft_follow_up_email: 'mail',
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
  const { profile, chat, setChat, saveJob, isSaved, toggleSave, setFollowUp, tracker, chats, startNewChat } = useApp();
  const { signedIn } = useAuth();
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [error, setError] = useState('');
  const [showChats, setShowChats] = useState(false);
  const [usage, setUsage] = useState(null);
  const listRef = useRef(null);
  const abortRef = useRef(null);

  useEffect(() => {
    if (signedIn) fetchUsage().then(setUsage).catch(() => {});
  }, [signedIn]);
  // Leaving the screen mid-reply stops the stream. (Switching chats stops it too: see newChat / ChatsSheet.)
  useEffect(() => () => abortRef.current?.abort(), []);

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
    const userMsg = { id: messageId(), role: 'user', content };
    const next = [...chat, userMsg];
    const replyId = messageId('-a');
    // The reply streams into a placeholder message.
    const chatId = setChat([...next, { id: replyId, role: 'assistant', content: '', steps: [], pending: true }]);
    setThinking(true);
    // Every update goes to the chat this reply belongs to, never to whichever chat is open.
    const patch = (fn) => setChat((list) => list.map((m) => (m.id === replyId ? fn(m) : m)), chatId);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const history = next.map(({ role, content: c }) => ({ role, content: c }));
      const res = await ai.chatStream(profile, history, {
        signal: controller.signal,
        onStep: (step) => patch((m) => ({ ...m, steps: [...m.steps, step] })),
        onText: (delta) => patch((m) => ({ ...m, content: m.content + delta })),
      });
      applyActions(res);
      if (res.usage) setUsage(res.usage);
      haptic.success();
      patch(() => ({
        id: replyId,
        role: 'assistant',
        content: res.reply,
        steps: res.steps,
        jobs: res.jobs,
        actions: res.actions,
        sources: res.sources,
        offline: res.mode === 'offline' ? res.reason || 'offline' : undefined,
      }));
    } catch (err) {
      if (err.name !== 'AbortError') setError(err.message);
      // Drop the unfinished reply from its own chat (the question stays).
      setChat((list) => list.filter((m) => m.id !== replyId), chatId);
    } finally {
      setThinking(false);
      abortRef.current = null;
    }
  };

  const newChat = () => {
    abortRef.current?.abort();
    setError('');
    setShowChats(false);
    startNewChat();
  };

  // Apply actions the agent took on the user's behalf.
  const applyActions = (res) => {
    const jobFor = (id) => res.jobs?.find((j) => j.id === id) || tracker[id]?.job;
    for (const action of res.actions || []) {
      const job = jobFor(action.jobId);
      if (action.type === 'save_job' && job) {
        saveJob(job, action.note);
        toast.success('Copilot saved a job', { description: `${job.title} · ${job.company}` });
      }
      if (action.type === 'add_reminder' && job) {
        saveJob(job);
        // The tracker entry exists after the next render.
        setTimeout(() => setFollowUp(job.id, action.at, action.note), 150);
        toast.success('Reminder set', { description: `${new Date(action.at).toDateString()} · ${job.company}` });
      }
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
          headerRight: () => (
            <View style={styles.headerBtns}>
              <Pressable onPress={() => setShowChats(true)} hitSlop={8} accessibilityLabel="Saved chats" style={styles.headerBtn}>
                <Ionicons name="chatbubbles-outline" size={21} color={t.text} />
                {chats.length > 1 && (
                  <View style={[styles.badge, { backgroundColor: t.highlight }]}>
                    <Text style={[styles.badgeText, { color: t.onHighlight }]}>{chats.length}</Text>
                  </View>
                )}
              </Pressable>
              {chat.length ? (
                <Pressable onPress={newChat} style={styles.headerBtn} hitSlop={8} accessibilityLabel="New chat">
                  <Ionicons name="create-outline" size={21} color={t.text} />
                </Pressable>
              ) : (
                <SettingsButton />
              )}
            </View>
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
            {thinking && !chat.at(-1)?.content && (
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
      {usage && (
        <Text style={[styles.usage, { color: usage.remaining <= 5 ? t.warning : t.textMuted }]}>
          {usage.remaining > 0 ? `${usage.remaining} of ${usage.limit} AI requests left today` : 'Daily AI limit reached · keyword search until midnight UTC'}
        </Text>
      )}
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
        <VoiceButton disabled={thinking} beforeStart={requireAccount} onText={(text) => setInput((v) => (v ? `${v} ${text}` : text))} />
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
      {showChats && <ChatsSheet onClose={() => setShowChats(false)} onNew={newChat} onSwitch={() => abortRef.current?.abort()} />}
    </KeyboardAvoidingView>
  );
}

function ChatsSheet({ onClose, onNew, onSwitch }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { chats, activeChat, openChat, deleteChat } = useApp();
  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close chats" />
      <View style={[styles.sheet, { backgroundColor: t.background, paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.sheetHead}>
          <Text style={[styles.sheetTitle, { color: t.text }]}>Your chats</Text>
          <Pressable onPress={onNew} style={[styles.newBtn, { backgroundColor: t.primary }]} accessibilityRole="button">
            <Ionicons name="add" size={16} color={t.onPrimary} />
            <Text style={{ color: t.onPrimary, fontFamily: F[700], fontSize: 13 }}>New chat</Text>
          </Pressable>
        </View>
        <FlatList
          data={chats}
          keyExtractor={(c) => c.id}
          style={{ maxHeight: 460 }}
          contentContainerStyle={{ gap: 6 }}
          ListEmptyComponent={<Text style={{ color: t.textMuted, padding: 12 }}>No saved chats yet. Ask the Copilot something to start one.</Text>}
          renderItem={({ item }) => {
            const active = item.id === activeChat?.id;
            return (
              <View style={[styles.chatRow, { backgroundColor: active ? t.surfaceAlt : t.surface, borderColor: t.border }]}>
                <Pressable style={{ flex: 1 }} onPress={() => { if (!active) onSwitch(); openChat(item.id); onClose(); }} accessibilityRole="button" accessibilityLabel={`Open chat ${item.title}`}>
                  <Text style={{ color: t.text, fontFamily: F[700], fontSize: 14.5 }} numberOfLines={1}>{item.title}</Text>
                  <Text style={{ color: t.textMuted, fontSize: 12 }}>{timeAgo(new Date(item.updatedAt).toISOString())}</Text>
                </Pressable>
                <Pressable onPress={() => { if (active) onSwitch(); deleteChat(item.id); }} hitSlop={8} accessibilityLabel={`Delete chat ${item.title}`}>
                  <Ionicons name="trash-outline" size={17} color={t.textMuted} />
                </Pressable>
              </View>
            );
          }}
        />
      </View>
    </Modal>
  );
}

function EmailDraft({ action }) {
  const t = useTheme();
  const copy = async () => {
    await Clipboard.setStringAsync(`Subject: ${action.subject}\n\n${action.body}`);
    haptic.success();
    toast.success('Email copied');
  };
  const openMail = () => Linking.openURL(`mailto:?subject=${encodeURIComponent(action.subject)}&body=${encodeURIComponent(action.body)}`).catch(() => copy());
  return (
    <View style={[styles.draft, { backgroundColor: t.surface, borderColor: t.border }]}>
      <View style={styles.draftHead}>
        <Ionicons name="mail-outline" size={16} color={t.accent} />
        <Text style={{ color: t.textMuted, fontSize: 12, fontFamily: F[700], textTransform: 'uppercase', letterSpacing: 0.5 }}>Email draft</Text>
      </View>
      <Text style={{ color: t.text, fontFamily: F[700], fontSize: 14.5 }}>{action.subject}</Text>
      <Text style={{ color: t.text, fontSize: 14, lineHeight: 20 }} selectable>{action.body}</Text>
      <View style={styles.draftBtns}>
        <Pressable onPress={copy} style={[styles.draftBtn, { backgroundColor: t.surfaceAlt }]} accessibilityRole="button">
          <Ionicons name="copy-outline" size={15} color={t.text} />
          <Text style={{ color: t.text, fontFamily: F[700], fontSize: 13 }}>Copy</Text>
        </Pressable>
        <Pressable onPress={openMail} style={[styles.draftBtn, { backgroundColor: t.primary }]} accessibilityRole="button">
          <Ionicons name="send-outline" size={15} color={t.onPrimary} />
          <Text style={{ color: t.onPrimary, fontFamily: F[700], fontSize: 13 }}>Open in mail</Text>
        </Pressable>
      </View>
      <Text style={{ color: t.textMuted, fontSize: 11.5 }}>Nothing is sent until you send it yourself.</Text>
    </View>
  );
}

function Sources({ sources }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const jobs = sources?.jobs || [];
  const market = sources?.market || [];
  if (!jobs.length && !market.length) return null;
  const parts = [jobs.length && `${jobs.length} listing${jobs.length === 1 ? '' : 's'}`, market.length && 'market data'].filter(Boolean).join(' and ');
  return (
    <View style={{ gap: 6 }}>
      <Pressable onPress={() => setOpen((o) => !o)} style={styles.sourcesHead} accessibilityRole="button" accessibilityLabel="Show sources">
        <Ionicons name="library-outline" size={14} color={t.textMuted} />
        <Text style={{ color: t.textMuted, fontSize: 12.5, fontFamily: F[600] }}>Based on {parts}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={13} color={t.textMuted} />
      </Pressable>
      {open && (
        <View style={styles.sourceList}>
          {jobs.map((j) => (
            <Pressable key={j.id} onPress={() => router.push(`/job/${encodeURIComponent(j.id)}`)} style={[styles.sourceChip, { backgroundColor: t.surfaceAlt }]}>
              <Ionicons name={j.read ? 'document-text-outline' : 'search-outline'} size={12} color={t.textMuted} />
              <Text style={{ color: t.text, fontSize: 12.5 }} numberOfLines={1}>{j.title} · {j.company}</Text>
            </Pressable>
          ))}
          {market.map((m, i) => (
            <View key={i} style={[styles.sourceChip, { backgroundColor: t.surfaceAlt }]}>
              <Ionicons name="stats-chart-outline" size={12} color={t.textMuted} />
              <Text style={{ color: t.text, fontSize: 12.5 }}>{m.openings} openings for “{m.query}”</Text>
            </View>
          ))}
        </View>
      )}
    </View>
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
        Copilot searches live listings from job boards and company career sites, reads postings, analyzes the market and can save jobs to your tracker — all grounded in real listings.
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
      {!!message.content && (
        <View style={[styles.aiBubble, { backgroundColor: t.surface, borderColor: t.border }]}>
          <RichText text={message.content + (message.pending ? ' ▍' : '')} size={14.5} />
        </View>
      )}
      {!!message.offline && (
        <Text style={{ color: t.textMuted, fontSize: 12 }}>
          {message.offline === 'daily_limit'
            ? 'Keyword search: today’s AI requests are used up.'
            : message.offline === 'busy'
              ? 'Keyword search: Gemini is busy, ask again in a minute.'
              : 'Keyword search: AI is offline on the server.'}
        </Text>
      )}
      {(message.actions || []).map((a, i) =>
        a.type === 'draft_email' ? (
          <EmailDraft key={i} action={a} />
        ) : (
          <View key={i} style={[styles.action, { backgroundColor: t.primarySoft }]}>
            <Ionicons name={a.type === 'add_reminder' ? 'alarm' : 'bookmark'} size={14} color={t.primary} />
            <Text style={{ color: t.text, fontSize: 13 }}>
              {a.type === 'add_reminder' ? `Reminder set for ${new Date(a.at).toDateString()}` : 'Saved to your tracker'}
            </Text>
          </View>
        ),
      )}
      {!message.pending && <Sources sources={message.sources} />}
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
  headerBtns: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingRight: 8 },
  headerBtn: { padding: 8 },
  badge: { position: 'absolute', top: 2, right: 0, minWidth: 16, height: 16, borderRadius: 8, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  badgeText: { fontSize: 10, fontFamily: F[800] },
  usage: { textAlign: 'center', fontSize: 11.5, fontFamily: F[600], paddingTop: 4, paddingBottom: 2 },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 16, gap: 12, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, maxWidth: 620, alignSelf: 'center', width: '100%' },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sheetTitle: { fontSize: 18, fontFamily: F[800] },
  newBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.pill },
  chatRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, borderWidth: 1 },
  draft: { padding: 14, borderRadius: radius.lg, borderWidth: 1, gap: 8 },
  draftHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  draftBtns: { flexDirection: 'row', gap: 8, marginTop: 2 },
  draftBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.pill },
  sourcesHead: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  sourceList: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  sourceChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 5, borderRadius: radius.pill, maxWidth: '100%' },
  welcome: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 16 },
  welcomeIcon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  welcomeTitle: { fontSize: 22, fontFamily: F[800] },
  welcomeSub: { fontSize: 14, textAlign: 'center', lineHeight: 20, maxWidth: 340 },
  suggestion: { flexDirection: 'row', gap: 10, alignItems: 'center', padding: 14, borderRadius: radius.md, borderWidth: 1 },
});
