// Career profile: the context every AI agent uses. Cached on-device; synced to the account when signed in.
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { useTabBarSpace } from '../../components/TabBar';
import { API_URL } from '../../api/client';
import { Button, Card, Chip, SectionTitle, Tag } from '../../components/ui';
import { radius, useTheme, F } from '../../theme';
import { haptic, toast } from '../../components/motion';

const LEVELS = ['Student', 'Junior', 'Mid-level', 'Senior', 'Lead'];

const SAMPLE = {
  name: 'Alex Morgan',
  headline: 'Computer Science graduate & React Native developer',
  experienceLevel: 'Junior',
  skills: ['javascript', 'react', 'react native', 'expo', 'node.js', 'git', 'firebase'],
  preferredLocation: 'India (open to worldwide remote)',
  desiredSalary: '$40k – $70k',
  resume:
    'B.Tech in Computer Science (2026).\n' +
    'Projects: Driftwork – cross-platform remote jobs app (React Native, Expo, Node.js, Claude AI agents); ' +
    'Campus marketplace web app (React, Firebase) used by 400+ students.\n' +
    'Internship: Frontend intern at a fintech startup (3 months) – built dashboard components in React, improved page load by 30%.\n' +
    'Hackathons: Finalist at a national AI hackathon.',
};

export default function Profile() {
  const t = useTheme();
  const { profile, setProfile, clearMatches } = useApp();
  const { signedIn } = useAuth();
  const tabSpace = useTabBarSpace();
  const [draft, setDraft] = useState(profile);
  const [skillInput, setSkillInput] = useState('');
  const [server, setServer] = useState({ state: 'checking' });

  // Reset the form when the saved profile changes (e.g. after sync).
  const [prevProfile, setPrevProfile] = useState(profile);
  if (profile !== prevProfile) {
    setPrevProfile(profile);
    setDraft(profile);
  }

  useEffect(() => {
    fetch(`${API_URL}/api/health`)
      .then((r) => r.json())
      .then((d) => setServer({ state: 'online', ...d }))
      .catch(() => setServer({ state: 'offline' }));
  }, []);

  const update = (key, value) => setDraft((d) => ({ ...d, [key]: value }));

  const addSkills = () => {
    const parts = skillInput
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (!parts.length) return;
    update('skills', [...new Set([...draft.skills, ...parts])]);
    setSkillInput('');
  };

  const save = () => {
    setProfile(draft);
    clearMatches(); // old scores were computed against the old profile
    haptic.success();
    toast.success('Profile saved', { description: 'AI features will now use your updated profile.' });
  };

  const field = (label, key, props = {}) => (
    <View style={{ gap: 6 }}>
      <Text style={[styles.label, { color: t.textMuted }]}>{label}</Text>
      <TextInput
        value={draft[key]}
        onChangeText={(v) => update(key, v)}
        placeholderTextColor={t.textMuted}
        style={[styles.input, { backgroundColor: t.surfaceAlt, color: t.text }, props.multiline && styles.multiline]}
        {...props}
      />
    </View>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: tabSpace + 12 }} keyboardShouldPersistTaps="handled">
        <Card style={[styles.intro, { backgroundColor: t.accentSoft, borderColor: t.accentSoft }]}>
          <Ionicons name="sparkles" size={20} color={t.accent} />
          <Text style={{ color: t.text, flex: 1, lineHeight: 20, fontSize: 13.5 }}>
            Your profile powers match scores, resume tailoring, interview prep and the Copilot. {signedIn ? 'It syncs to your account' : 'As a guest it stays on this device'}, and it is only sent to the AI when you use an AI feature.
          </Text>
        </Card>

        <Card style={{ gap: 14 }}>
          <SectionTitle icon="person-outline">About you</SectionTitle>
          {field('Name', 'name', { placeholder: 'Your name' })}
          {field('Headline', 'headline', { placeholder: 'e.g. Frontend developer who loves mobile UX' })}
          <View style={{ gap: 6 }}>
            <Text style={[styles.label, { color: t.textMuted }]}>Experience level</Text>
            <View style={styles.wrap}>
              {LEVELS.map((l) => (
                <Chip key={l} label={l} active={draft.experienceLevel === l} onPress={() => update('experienceLevel', l)} />
              ))}
            </View>
          </View>
          <View style={{ gap: 6 }}>
            <Text style={[styles.label, { color: t.textMuted }]}>Skills</Text>
            <View style={styles.skillRow}>
              <TextInput
                value={skillInput}
                onChangeText={setSkillInput}
                onSubmitEditing={addSkills}
                placeholder="react, sql, figma…"
                placeholderTextColor={t.textMuted}
                autoCapitalize="none"
                style={[styles.input, { flex: 1, backgroundColor: t.surfaceAlt, color: t.text }]}
              />
              <Button small title="Add" icon="add" onPress={addSkills} />
            </View>
            <View style={styles.wrap}>
              {draft.skills.map((s) => (
                <Chip key={s} label={`${s}  ✕`} onPress={() => update('skills', draft.skills.filter((x) => x !== s))} />
              ))}
            </View>
          </View>
          {field('Preferred location / time zone', 'preferredLocation', { placeholder: 'e.g. India, Europe, worldwide' })}
          {field('Desired salary', 'desiredSalary', { placeholder: 'e.g. $50k – $70k' })}
        </Card>

        <Card style={{ gap: 10 }}>
          <SectionTitle icon="document-text-outline">Resume</SectionTitle>
          <Text style={{ color: t.textMuted, fontSize: 13, lineHeight: 18 }}>
            Paste your resume text (education, projects, experience). The AI only uses what&apos;s here — it won&apos;t invent experience.
          </Text>
          {field('', 'resume', { multiline: true, placeholder: 'Paste resume text…', textAlignVertical: 'top' })}
        </Card>

        <Button icon="checkmark-circle" title="Save profile" onPress={save} />
        <Button variant="ghost" icon="flask-outline" title="Fill with a sample profile (demo)" onPress={() => setDraft(SAMPLE)} />

        <Card style={{ gap: 8 }}>
          <SectionTitle icon="server-outline">Server</SectionTitle>
          <Text style={{ color: t.textMuted, fontSize: 13 }}>{API_URL}</Text>
          {server.state === 'checking' && <Tag label="Checking…" />}
          {server.state === 'offline' && (
            <Text style={{ color: t.danger, fontSize: 13, lineHeight: 18 }}>
              Offline — AI features need the API server. Run &quot;npm run dev&quot; in the server folder and check EXPO_PUBLIC_API_URL.
            </Text>
          )}
          {server.state === 'online' && (
            <View style={styles.wrap}>
              <Tag label="Online" />
              <Tag label={`Model: ${server.model}`} />
              <Tag label={server.liveJobs ? `${server.jobCount} live jobs` : 'Sample jobs'} />
            </View>
          )}
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  intro: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  label: { fontSize: 12, fontFamily: F[700], textTransform: 'uppercase', letterSpacing: 0.5 },
  input: { borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15 },
  multiline: { minHeight: 160 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  skillRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
});
