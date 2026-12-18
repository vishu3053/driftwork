// Settings: account & security, appearance, jobs & alerts, AI status and usage,
// job sources (with the credit each board asks for), data & privacy.
import { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import Constants from 'expo-constants';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { API_URL, fetchHealth, fetchSources, fetchUsage } from '../api/client';
import { authenticate, biometricSupport } from '../components/AppLock';
import { notificationsSupported } from '../utils/notify';
import { Button, Card, Chip, SectionTitle } from '../components/ui';
import { toast } from '../components/motion';
import { F, radius, useTheme, useThemePref } from '../theme';
import { initials, timeAgo } from '../utils/format';

function confirm(title, message, action) {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${message}`)) action();
    return;
  }
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: title, style: 'destructive', onPress: action },
  ]);
}

export default function Settings() {
  const t = useTheme();
  const { pref, setPref } = useThemePref();
  const { user, guest, logout, deleteAccount, appLock, setAppLock } = useAuth();
  const { syncing, tracker, feedback, settings, updateSettings } = useApp();
  const [bio, setBio] = useState({ available: false, label: 'Biometric unlock' });
  const [usage, setUsage] = useState(null);
  const [sources, setSources] = useState(null);
  const [sourcesError, setSourcesError] = useState('');
  const [health, setHealth] = useState(null);

  useEffect(() => {
    fetchSources()
      .then(setSources)
      .catch((err) => setSourcesError(err.message));
    fetchHealth()
      .then(setHealth)
      .catch(() => {});
    biometricSupport().then(setBio);
  }, []);
  useEffect(() => {
    if (user) fetchUsage().then(setUsage).catch(() => {});
  }, [user]);

  const toggleLock = async (on) => {
    // Confirm with the biometric first, so nobody locks themselves out by accident.
    if (on && !(await authenticate(`Turn on ${bio.label}`))) return;
    setAppLock(on);
    toast(on ? `${bio.label} lock is on` : 'App lock is off');
  };
  const hiddenCount = Object.keys(feedback).length;

  const signOut = () =>
    confirm('Sign out', 'Your synced data stays in your account. This device will be cleared.', async () => {
      await logout();
      toast('Signed out');
    });

  const removeAccount = () =>
    confirm('Delete account', 'This permanently deletes your account, profile and tracker from the server. It cannot be undone.', async () => {
      try {
        await deleteAccount();
        toast('Account deleted');
      } catch (err) {
        toast.error('Could not delete account', { description: err.message });
      }
    });

  return (
    <ScrollView style={{ backgroundColor: t.background }} contentContainerStyle={styles.content}>
      {/* Account */}
      <Card style={styles.account}>
        <View style={[styles.avatar, { backgroundColor: t.highlight }]}>
          <Text style={[styles.avatarText, { color: t.onHighlight }]}>{user ? initials(user.name) : 'G'}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.name, { color: t.text }]}>{user ? user.name : 'Guest'}</Text>
          <Text style={[styles.email, { color: t.textMuted }]}>
            {user ? user.email : 'Saved jobs live only on this device'}
          </Text>
        </View>
        {user && (
          <View style={[styles.syncPill, { backgroundColor: t.accentSoft }]}>
            <Ionicons name={syncing ? 'sync' : 'cloud-done'} size={13} color={t.accent} />
            <Text style={[styles.syncText, { color: t.accent }]}>{syncing ? 'Syncing' : 'Synced'}</Text>
          </View>
        )}
      </Card>
      {user && !user.emailVerified && (
        <Pressable onPress={() => router.push('/account/verify-email')} style={[styles.banner, { backgroundColor: t.accentSoft }]} accessibilityRole="button">
          <Ionicons name="mail-unread-outline" size={18} color={t.accent} />
          <Text style={{ color: t.text, flex: 1, fontSize: 13.5, lineHeight: 19 }}>
            <Text style={{ fontFamily: F[700] }}>Verify your email.</Text> Enter the code we sent to {user.email}.
          </Text>
          <Ionicons name="chevron-forward" size={16} color={t.textMuted} />
        </Pressable>
      )}

      {user && (
        <>
          <SectionTitle icon="shield-checkmark-outline">Account &amp; security</SectionTitle>
          <Card style={{ paddingVertical: 4 }}>
            <Row icon="key-outline" label={user.hasPassword === false ? 'Set a password' : 'Change password'} onPress={() => router.push('/account/password')} />
            <Row icon="mail-outline" label="Change email" value={user.email} onPress={() => router.push('/account/email')} />
            {!user.emailVerified && <Row icon="checkmark-done-outline" label="Verify email" onPress={() => router.push('/account/verify-email')} />}
            {Platform.OS !== 'web' && (
              <Row
                icon={bio.label.includes('Face') ? 'scan-outline' : 'finger-print-outline'}
                label={`Unlock with ${bio.label}`}
                hint={bio.available ? 'Asks when the app opens' : bio.hardware ? `Set up ${bio.label} on this device first` : 'Not available on this device'}
                right={<Switch value={appLock} onValueChange={toggleLock} disabled={!bio.available && !appLock} accessibilityLabel={`Unlock with ${bio.label}`} />}
              />
            )}
          </Card>
        </>
      )}

      <SectionTitle icon="notifications-outline">Jobs &amp; alerts</SectionTitle>
      <Card style={{ paddingVertical: 4 }}>
        <Row icon="bookmarks-outline" label="Saved searches" hint="Get alerts for new jobs" onPress={() => router.push('/searches')} />
        <Row icon="eye-off-outline" label="Hidden jobs" value={hiddenCount ? String(hiddenCount) : 'None'} onPress={() => router.push('/hidden-jobs')} />
        {notificationsSupported && (
          <Row
            icon="calendar-outline"
            label="Weekly summary"
            hint="Monday 9:00 notification"
            right={<Switch value={settings.weeklySummary} onValueChange={(v) => updateSettings({ weeklySummary: v })} accessibilityLabel="Weekly summary" />}
          />
        )}
        <View style={styles.rowBlock}>
          <Text style={[styles.rowLabel, { color: t.text }]}>Follow-up reminder after applying</Text>
          <View style={styles.chips}>
            {[[0, 'Off'], [3, '3 days'], [7, '1 week'], [14, '2 weeks']].map(([d, label]) => (
              <Chip key={d} label={label} active={settings.followUpDays === d} onPress={() => updateSettings({ followUpDays: d })} />
            ))}
          </View>
        </View>
      </Card>

      {guest && (
        <Card style={[styles.cta, { backgroundColor: t.highlight, borderColor: t.highlight }]}>
          <Text style={[styles.ctaTitle, { color: t.onHighlight }]}>Create a free account</Text>
          <Text style={[styles.ctaBody, { color: t.onHighlight }]}>
            Unlock the AI agents and keep your {Object.keys(tracker).length || ''} saved jobs in sync across devices.
          </Text>
          <View style={styles.row}>
            <Button small title="Sign up" onPress={() => router.push('/signup')} style={{ backgroundColor: '#0A0A0B' }} textColor="#C8F560" />
            <Button small title="Log in" variant="ghost" onPress={() => router.push('/login')} textColor="#0A0A0B" />
          </View>
        </Card>
      )}

      {/* Appearance */}
      <SectionTitle icon="color-palette-outline">Appearance</SectionTitle>
      <View style={[styles.segment, { backgroundColor: t.surfaceAlt }]}>
        {[
          ['system', 'System', 'phone-portrait-outline'],
          ['light', 'Light', 'sunny-outline'],
          ['dark', 'Dark', 'moon-outline'],
        ].map(([key, label, icon]) => {
          const active = pref === key;
          return (
            <Pressable
              key={key}
              onPress={() => setPref(key)}
              style={[styles.segItem, active && { backgroundColor: t.surface }]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <Ionicons name={icon} size={16} color={active ? t.text : t.textMuted} />
              <Text style={[styles.segText, { color: active ? t.text : t.textMuted }]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      {/* AI status */}
      <SectionTitle icon="sparkles-outline">AI</SectionTitle>
      <Card style={styles.aiCard}>
        <View style={[styles.statusDot, { marginTop: 6, backgroundColor: !health ? t.textMuted : health.ai?.live ? t.success : t.warning }]} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[styles.sourceName, { color: t.text }]}>
            {!health ? 'Checking…' : health.ai?.live ? `On · ${health.ai.providerLabel ?? 'AI'}` : 'Offline mode'}
          </Text>
          <Text style={[styles.muted, { color: t.textMuted }]}>
            {!health
              ? ' '
              : health.ai?.live
                ? `Match scores, resume tailoring, interview prep and the Copilot use ${health.ai.model}.${
                    health.ai.minimalPersonalData ? ' Your name and contact details are never sent to it.' : ''
                  }`
                : 'No AI credentials on the server. Matching uses keyword scoring and the Copilot does a plain job search, for free. Tailoring and interview prep need AI.'}
          </Text>
          {usage && (
            <View style={{ gap: 6, marginTop: 8 }}>
              <Text style={[styles.muted, { color: t.text }]}>
                Today: {usage.used} of {usage.limit} AI requests used
              </Text>
              <View style={[styles.usageTrack, { backgroundColor: t.surfaceAlt }]}>
                <View style={{ height: '100%', borderRadius: 999, width: `${Math.min(100, (usage.used / usage.limit) * 100)}%`, backgroundColor: usage.remaining <= 5 ? t.warning : t.text }} />
              </View>
              <Text style={{ color: t.textMuted, fontSize: 12 }}>Resets at midnight UTC. Keyword matching and job search stay free and unlimited.</Text>
            </View>
          )}
        </View>
      </Card>

      {/* Job sources */}
      <SectionTitle icon="globe-outline">Job sources</SectionTitle>
      <Card style={{ gap: 2, paddingVertical: 6 }}>
        {sourcesError ? (
          <Text style={[styles.muted, { color: t.textMuted, paddingVertical: 10 }]}>Server not reachable ({API_URL}).</Text>
        ) : !sources ? (
          <Text style={[styles.muted, { color: t.textMuted, paddingVertical: 10 }]}>Loading…</Text>
        ) : (
          sources.sources.map((s, i) => (
            <Pressable
              key={s.name}
              onPress={() => WebBrowser.openBrowserAsync(s.site)}
              style={[styles.source, i > 0 && { borderTopWidth: 1, borderTopColor: t.border }]}
              accessibilityRole="link"
            >
              <View style={[styles.statusDot, { backgroundColor: s.ok ? t.success : s.ok === false ? t.danger : t.textMuted }]} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.sourceName, { color: t.text }]}>{s.name}</Text>
                <Text style={[styles.muted, { color: t.textMuted }]}>
                  {s.ok ? `${s.count} jobs · updated ${timeAgo(new Date(s.lastFetched).toISOString()).toLowerCase()}` : s.error || 'Not fetched yet'}
                </Text>
              </View>
              <Ionicons name="open-outline" size={16} color={t.textMuted} />
            </Pressable>
          ))
        )}
      </Card>
      <Text style={[styles.note, { color: t.textMuted }]}>
        Listings come from these boards&apos; free public APIs. Each job links back to its original posting, and you apply on the
        board&apos;s own site.
      </Text>

      {/* Data & privacy */}
      <SectionTitle icon="shield-checkmark-outline">Data & privacy</SectionTitle>
      <Card style={{ gap: 10 }}>
        <Info icon="phone-portrait-outline" text="Your profile, saved jobs, match scores and chat are cached on this device." />
        <Info
          icon="server-outline"
          text={user ? 'Your profile and tracker are also stored in your account on the Driftwork server (SQLite).' : 'As a guest, nothing is stored on the server.'}
        />
        <Info icon="key-outline" text="Passwords are salted scrypt hashes. Your session token is kept in the device keychain." />
        <Info
          icon="sparkles-outline"
          text={`When you use an AI feature, your profile and the job are sent to ${health?.ai?.providerLabel ?? 'the AI provider'} to generate the answer.${
            health?.ai?.minimalPersonalData
              ? ' On its free tier Google may review prompts to improve its products, so your name and contact details are left out.'
              : ''
          }`}
        />
      </Card>

      {user && (
        <View style={{ gap: 10, marginTop: 6 }}>
          <Button title="Sign out" variant="soft" icon="log-out-outline" onPress={signOut} />
          <Button title="Delete account" variant="ghost" icon="trash-outline" onPress={removeAccount} textColor={t.danger} />
        </View>
      )}

      <Text style={[styles.version, { color: t.textMuted }]}>
        Driftwork v{Constants.expoConfig?.version ?? '1.0.0'} · API {API_URL}
      </Text>
    </ScrollView>
  );
}

function Info({ icon, text }) {
  const t = useTheme();
  return (
    <View style={styles.info}>
      <Ionicons name={icon} size={17} color={t.accent} style={{ marginTop: 1 }} />
      <Text style={[styles.infoText, { color: t.text }]}>{text}</Text>
    </View>
  );
}

function Row({ icon, label, value, hint, onPress, right }) {
  const t = useTheme();
  const body = (
    <>
      <Ionicons name={icon} size={19} color={t.text} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowLabel, { color: t.text }]}>{label}</Text>
        {!!hint && <Text style={{ color: t.textMuted, fontSize: 12.5 }}>{hint}</Text>}
      </View>
      {!!value && <Text style={{ color: t.textMuted, fontSize: 13, maxWidth: '45%' }} numberOfLines={1}>{value}</Text>}
      {right || (onPress && <Ionicons name="chevron-forward" size={16} color={t.textMuted} />)}
    </>
  );
  return onPress ? (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.rowItem, pressed && { opacity: 0.6 }]} accessibilityRole="button" accessibilityLabel={label}>
      {body}
    </Pressable>
  ) : (
    <View style={styles.rowItem}>{body}</View>
  );
}

const styles = StyleSheet.create({
  usageTrack: { height: 6, borderRadius: 999, overflow: 'hidden' },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: radius.lg },
  rowItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  rowLabel: { fontSize: 15, fontFamily: F[600] },
  rowBlock: { paddingVertical: 12, gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  content: { padding: 20, gap: 14, paddingBottom: 48 },
  account: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 19, fontFamily: F[800] },
  name: { fontSize: 18, fontFamily: F[800] },
  email: { fontSize: 13, marginTop: 2, fontFamily: F[500] },
  syncPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 5, borderRadius: radius.pill },
  syncText: { fontSize: 11.5, fontFamily: F[700] },
  cta: { gap: 6 },
  ctaTitle: { fontSize: 19, fontFamily: F[800] },
  ctaBody: { fontSize: 13.5, lineHeight: 19, opacity: 0.8 },
  row: { flexDirection: 'row', gap: 8, marginTop: 6 },
  segment: { flexDirection: 'row', padding: 4, borderRadius: radius.pill, marginTop: -4 },
  segItem: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 42, borderRadius: radius.pill },
  segText: { fontSize: 13.5, fontFamily: F[700] },
  source: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
  aiCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  statusDot: { width: 9, height: 9, borderRadius: 5 },
  sourceName: { fontSize: 15, fontFamily: F[700] },
  muted: { fontSize: 12.5, fontFamily: F[500] },
  note: { fontSize: 12, lineHeight: 17, marginTop: -4, fontFamily: F[500] },
  info: { flexDirection: 'row', gap: 10 },
  infoText: { flex: 1, fontSize: 13.5, lineHeight: 19 },
  version: { textAlign: 'center', fontSize: 12, marginTop: 10, fontFamily: F[500] },
});
