// Career profile: the context every AI agent uses. Cached on-device; synced to the account when signed in.
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { useTabBarSpace } from '../../components/TabBar';
import { API_URL, ai, fetchSkillSuggestions } from '../../api/client';
import { pickPdf } from '../../utils/files';
import { useRequireAccount } from '../../hooks';
import { Button, Card, Chip, SectionTitle, Tag } from '../../components/ui';
import { radius, useTheme, F } from '../../theme';
import { haptic, toast } from '../../components/motion';

const LEVELS = ['Student', 'Junior', 'Mid-level', 'Senior', 'Lead'];
const CURRENCIES = ['USD', 'EUR', 'GBP', 'INR', 'CAD', 'AUD'];
const TIME_ZONES = ['UTC−8 Pacific', 'UTC−5 Eastern', 'UTC+0 London', 'UTC+1 Central Europe', 'UTC+5:30 India', 'UTC+8 Singapore', 'UTC+10 Sydney'];

/** This device's time zone, e.g. "UTC+5:30 (Asia/Kolkata)". */
function detectTimeZone() {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const minutes = -new Date().getTimezoneOffset();
  const sign = minutes >= 0 ? '+' : '−';
  const h = Math.floor(Math.abs(minutes) / 60);
  const m = Math.abs(minutes) % 60;
  return `UTC${sign}${h}${m ? `:${String(m).padStart(2, '0')}` : ''}${zone ? ` (${zone})` : ''}`;
}

const SAMPLE = {
  name: 'Alex Morgan',
  headline: 'Computer Science graduate & React Native developer',
  experienceLevel: 'Junior',
  skills: ['javascript', 'react', 'react native', 'expo', 'node.js', 'git', 'firebase'],
  preferredLocation: 'India (open to worldwide remote)',
  desiredSalary: '$40k – $70k',
  salaryCurrency: 'USD',
  timeZone: 'UTC+5:30 India',
  needsVisaSponsorship: false,
  resume:
    'B.Tech in Computer Science (2026).\n' +
    'Projects: Driftwork – cross-platform remote jobs app (React Native, Expo, Node.js, AI agents); ' +
    'Campus marketplace web app (React, Firebase) used by 400+ students.\n' +
    'Internship: Frontend intern at a fintech startup (3 months) – built dashboard components in React, improved page load by 30%.\n' +
    'Hackathons: Finalist at a national AI hackathon.',
};

export default function Profile() {
  const t = useTheme();
  const { profile, setProfile, clearMatches, completeness } = useApp();
  const { signedIn } = useAuth();
  const requireAccount = useRequireAccount();
  const tabSpace = useTabBarSpace();
  const [draft, setDraft] = useState(profile);
  const [skillInput, setSkillInput] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [importing, setImporting] = useState(false);
  const [server, setServer] = useState({ state: 'checking' });

  // Skill suggestions as you type (the last item after a comma).
  useEffect(() => {
    const q = skillInput.split(',').pop().trim();
    if (q.length < 1) return undefined;
    let live = true;
    const timer = setTimeout(() => {
      fetchSkillSuggestions(q).then((list) => live && setSuggestions(list.filter((x) => !draft.skills.includes(x.toLowerCase()))));
    }, 180);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [skillInput, draft.skills]);
  const visibleSuggestions = skillInput.split(',').pop().trim() ? suggestions : [];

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

  const addSkills = (extra) => {
    const parts = (extra ? [extra] : skillInput.split(','))
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (!parts.length) return;
    update('skills', [...new Set([...draft.skills, ...parts])]);
    setSkillInput('');
    setSuggestions([]);
  };

  // Resume PDF -> text and profile fields (AI when available, keyword detection otherwise).
  const importPdf = async () => {
    if (!requireAccount()) return;
    try {
      const file = await pickPdf();
      if (!file) return;
      setImporting(true);
      const { fields, resume, mode } = await ai.importResume(file.base64);
      const addedSkills = fields.skills.map((x) => x.toLowerCase()).filter((x) => !draft.skills.includes(x));
      setDraft((d) => ({
        ...d,
        resume,
        headline: d.headline || fields.headline,
        experienceLevel: fields.experienceLevel || d.experienceLevel,
        preferredLocation: d.preferredLocation || fields.preferredLocation,
        skills: [...new Set([...d.skills, ...fields.skills.map((x) => x.toLowerCase())])].slice(0, 40),
      }));
      haptic.success();
      toast.success(`Imported ${file.name}`, {
        description: `${addedSkills.length} skill${addedSkills.length === 1 ? '' : 's'} added${mode === 'offline' ? ' by keyword detection' : ''}. Review the fields, then save.`,
      });
    } catch (err) {
      toast.error("Couldn't import that resume", { description: err.message });
    } finally {
      setImporting(false);
    }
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

        <Completeness completeness={completeness} t={t} />

        <Card style={{ gap: 10 }}>
          <SectionTitle icon="cloud-upload-outline">Import your resume</SectionTitle>
          <Text style={{ color: t.textMuted, fontSize: 13, lineHeight: 18 }}>
            Upload a PDF and we&apos;ll fill in your skills, level and headline. You can review everything before saving.
          </Text>
          <Button variant="soft" icon="document-attach-outline" title={importing ? 'Reading your resume…' : 'Upload resume (PDF)'} loading={importing} onPress={importPdf} />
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
                placeholder="Start typing: react, sql, figma…"
                placeholderTextColor={t.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel="Add skills"
                style={[styles.input, { flex: 1, backgroundColor: t.surfaceAlt, color: t.text }]}
              />
              <Button small title="Add" icon="add" onPress={() => addSkills()} />
            </View>
            {visibleSuggestions.length > 0 && (
              <View style={styles.wrap} accessibilityLabel="Skill suggestions">
                {visibleSuggestions.map((sug) => (
                  <Chip key={sug} label={`+ ${sug}`} onPress={() => addSkills(sug)} />
                ))}
              </View>
            )}
            <View style={styles.wrap}>
              {draft.skills.map((s) => (
                <Chip key={s} label={`${s}  ✕`} onPress={() => update('skills', draft.skills.filter((x) => x !== s))} />
              ))}
            </View>
          </View>
          {field('Preferred location', 'preferredLocation', { placeholder: 'e.g. India, Europe, worldwide' })}
        </Card>

        <Card style={{ gap: 14 }}>
          <SectionTitle icon="options-outline">Preferences</SectionTitle>
          <View style={{ gap: 6 }}>
            <View style={styles.labelRow}>
              <Text style={[styles.label, { color: t.textMuted }]}>Time zone</Text>
              <Pressable onPress={() => update('timeZone', detectTimeZone())} hitSlop={8}>
                <Text style={[styles.link, { color: t.text }]}>Use this device&apos;s</Text>
              </Pressable>
            </View>
            <TextInput
              value={draft.timeZone || ''}
              onChangeText={(v) => update('timeZone', v)}
              placeholder="e.g. UTC+5:30 India"
              placeholderTextColor={t.textMuted}
              style={[styles.input, { backgroundColor: t.surfaceAlt, color: t.text }]}
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {TIME_ZONES.map((z) => (
                <Chip key={z} label={z} active={draft.timeZone === z} onPress={() => update('timeZone', z)} />
              ))}
            </ScrollView>
          </View>
          <View style={{ gap: 6 }}>
            <Text style={[styles.label, { color: t.textMuted }]}>Salary currency</Text>
            <View style={styles.wrap}>
              {CURRENCIES.map((c) => (
                <Chip key={c} label={c} active={(draft.salaryCurrency || 'USD') === c} onPress={() => update('salaryCurrency', c)} />
              ))}
            </View>
          </View>
          {field('Desired salary (per year)', 'desiredSalary', { placeholder: draft.salaryCurrency === 'INR' ? 'e.g. ₹12L – ₹18L' : 'e.g. 50k – 70k' })}
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.switchTitle, { color: t.text }]}>I need visa sponsorship</Text>
              <Text style={{ color: t.textMuted, fontSize: 12.5, lineHeight: 17 }}>Matching scores jobs lower when they say they can&apos;t sponsor.</Text>
            </View>
            <Switch
              value={Boolean(draft.needsVisaSponsorship)}
              onValueChange={(v) => update('needsVisaSponsorship', v)}
              accessibilityLabel="I need visa sponsorship"
              trackColor={{ true: t.primary }}
            />
          </View>
        </Card>

        <Card style={{ gap: 10 }}>
          <SectionTitle icon="document-text-outline">Resume</SectionTitle>
          <Text style={{ color: t.textMuted, fontSize: 13, lineHeight: 18 }}>
            Paste your resume text, or upload a PDF above. The AI only uses what&apos;s here — it won&apos;t invent experience.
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
              <Tag label={server.ai?.live ? `AI: ${server.ai.model}` : 'AI offline (free mode)'} />
              <Tag label={server.liveJobs ? `${server.jobCount} live jobs` : 'Sample jobs'} />
            </View>
          )}
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Completeness({ completeness, t }) {
  const { percent, missing } = completeness;
  const done = percent === 100;
  return (
    <Card style={{ gap: 10 }}>
      <View style={styles.labelRow}>
        <SectionTitle icon={done ? 'checkmark-circle' : 'speedometer-outline'}>Profile strength</SectionTitle>
        <Text style={[styles.percent, { color: t.text }]}>{percent}%</Text>
      </View>
      <View style={[styles.track, { backgroundColor: t.surfaceAlt }]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: percent }}>
        <View style={[styles.fill, { width: `${percent}%`, backgroundColor: done ? t.success : t.highlight }]} />
      </View>
      <Text style={{ color: t.textMuted, fontSize: 13, lineHeight: 18 }}>
        {done ? 'Your profile is complete. AI matching has everything it needs.' : 'A fuller profile gives better matches. Next steps:'}
      </Text>
      {!done && (
        <View style={styles.wrap}>
          {missing.slice(0, 4).map((m) => (
            <Tag key={m.key} label={m.label} />
          ))}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  link: { fontSize: 12.5, fontFamily: F[700] },
  percent: { fontSize: 18, fontFamily: F[800] },
  track: { height: 10, borderRadius: 999, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 999 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  switchTitle: { fontSize: 15, fontFamily: F[700], marginBottom: 2 },
  intro: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  label: { fontSize: 12, fontFamily: F[700], textTransform: 'uppercase', letterSpacing: 0.5 },
  input: { borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15 },
  multiline: { minHeight: 160 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  skillRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
});
