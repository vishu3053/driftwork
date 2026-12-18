// Details for one application: notes timeline, follow-up reminder and interview date.
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useApp } from '../context/AppContext';
import { addInterviewToCalendar } from '../utils/calendar';
import { notificationsSupported } from '../utils/notify';
import { Button, Chip } from './ui';
import { haptic, toast } from './motion';
import { F, radius, useTheme } from '../theme';

const DAY = 86400000;
const TIMELINE_ICONS = { note: 'create-outline', status: 'swap-horizontal-outline', reminder: 'alarm-outline', interview: 'calendar-outline' };

const atNine = (daysFromNow) => {
  const d = new Date(Date.now() + daysFromNow * DAY);
  d.setHours(9, 0, 0, 0);
  return d.getTime();
};
const pad = (n) => String(n).padStart(2, '0');
const toInput = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
/** "2026-12-22 14:30" (local time) -> ms, or null. */
function parseInput(text) {
  const m = text.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?$/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] ?? 10), Number(m[5] ?? 0));
  return Number.isNaN(d.getTime()) ? null : d.getTime();
}

export default function ApplicationSheet({ jobId, onClose }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { tracker, addNote, deleteTimelineItem, setFollowUp, setInterview } = useApp();
  const entry = tracker[jobId];
  const [note, setNote] = useState('');
  const [interviewText, setInterviewText] = useState(entry?.interviewAt ? toInput(entry.interviewAt) : toInput(atNine(3) + DAY / 24));
  const [adding, setAdding] = useState(false);
  if (!entry) return null;

  const saveNote = () => {
    if (!note.trim()) return;
    addNote(jobId, note);
    setNote('');
    haptic.light();
  };

  const remind = (days) => {
    setFollowUp(jobId, days == null ? null : atNine(days));
    toast(days == null ? 'Reminder cleared' : `Reminder set for ${new Date(atNine(days)).toDateString()}`, {
      description: days != null && !notificationsSupported ? "You'll see it here in the tracker." : undefined,
    });
  };

  const saveInterview = async (addToCalendar) => {
    const at = parseInput(interviewText);
    if (!at) return toast.error('Use the format YYYY-MM-DD HH:MM', { description: 'For example 2026-12-22 14:30' });
    setAdding(addToCalendar);
    try {
      let eventId;
      if (addToCalendar) {
        const res = await addInterviewToCalendar({ job: entry.job, at, notes: entry.note });
        eventId = res.eventId;
        toast.success(res.method === 'ics' ? 'Calendar file downloaded' : 'Added to your calendar', {
          description: res.method === 'ics' ? 'Open it to add the interview to any calendar app.' : 'With a reminder an hour before.',
        });
      } else toast.success('Interview date saved');
      setInterview(jobId, at, eventId);
    } catch (err) {
      toast.error("Couldn't add it to your calendar", { description: err.message });
    } finally {
      setAdding(false);
    }
  };

  const timeline = [...(entry.timeline || [])].sort((a, b) => b.at - a.at);
  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close details" />
        <View style={[styles.sheet, { backgroundColor: t.background, paddingBottom: insets.bottom + 12 }]}>
          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: t.text }]} numberOfLines={2}>{entry.job.title}</Text>
              <Text style={{ color: t.textMuted, fontSize: 13 }}>{entry.job.company}</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close">
              <Ionicons name="close" size={24} color={t.text} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ gap: 18, paddingBottom: 12 }} keyboardShouldPersistTaps="handled">
            <View style={{ gap: 8 }}>
              <Text style={[styles.section, { color: t.textMuted }]}>Follow-up reminder</Text>
              <Text style={{ color: t.text, fontSize: 14 }}>
                {entry.followUpAt ? `Set for ${new Date(entry.followUpAt).toDateString()}${entry.followUpNote ? ` · ${entry.followUpNote}` : ''}` : 'No reminder set.'}
              </Text>
              <View style={styles.wrap}>
                <Chip label="Tomorrow" onPress={() => remind(1)} />
                <Chip label="In 3 days" onPress={() => remind(3)} />
                <Chip label="In a week" onPress={() => remind(7)} />
                <Chip label="In 2 weeks" onPress={() => remind(14)} />
                {!!entry.followUpAt && <Chip label="Clear" icon="close" onPress={() => remind(null)} />}
              </View>
            </View>

            <View style={{ gap: 8 }}>
              <Text style={[styles.section, { color: t.textMuted }]}>Interview</Text>
              <TextInput
                value={interviewText}
                onChangeText={setInterviewText}
                placeholder="YYYY-MM-DD HH:MM"
                placeholderTextColor={t.textMuted}
                accessibilityLabel="Interview date and time"
                style={[styles.input, { backgroundColor: t.surface, color: t.text, borderColor: t.border }]}
              />
              <View style={styles.row}>
                <Button small variant="soft" title="Save date" icon="checkmark" onPress={() => saveInterview(false)} style={{ flex: 1 }} />
                <Button small title={Platform.OS === 'web' ? 'Download .ics' : 'Add to calendar'} icon="calendar" loading={adding} onPress={() => saveInterview(true)} style={{ flex: 1 }} />
              </View>
            </View>

            <View style={{ gap: 8 }}>
              <Text style={[styles.section, { color: t.textMuted }]}>Notes timeline</Text>
              <View style={styles.row}>
                <TextInput
                  value={note}
                  onChangeText={setNote}
                  placeholder="Add a note, e.g. Recruiter call went well"
                  placeholderTextColor={t.textMuted}
                  onSubmitEditing={saveNote}
                  returnKeyType="done"
                  accessibilityLabel="New note"
                  style={[styles.input, { flex: 1, backgroundColor: t.surface, color: t.text, borderColor: t.border }]}
                />
                <Button small title="Add" icon="add" onPress={saveNote} />
              </View>
              {timeline.length === 0 && <Text style={{ color: t.textMuted, fontSize: 13 }}>Status changes, reminders and notes will show up here.</Text>}
              {timeline.map((item) => (
                <View key={item.id} style={styles.item}>
                  <View style={[styles.dot, { backgroundColor: t.surfaceAlt }]}>
                    <Ionicons name={TIMELINE_ICONS[item.type] || 'ellipse-outline'} size={15} color={t.text} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: t.text, fontSize: 14, lineHeight: 19 }}>{item.text}</Text>
                    <Text style={{ color: t.textMuted, fontSize: 12 }}>{new Date(item.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</Text>
                  </View>
                  {item.type === 'note' && (
                    <Pressable onPress={() => deleteTimelineItem(jobId, item.id)} hitSlop={8} accessibilityLabel="Delete note">
                      <Ionicons name="trash-outline" size={16} color={t.textMuted} />
                    </Pressable>
                  )}
                </View>
              ))}
            </View>
            <Button variant="ghost" icon="open-outline" title="Open job" onPress={() => { onClose(); router.push(`/job/${encodeURIComponent(jobId)}`); }} />
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: { maxHeight: '88%', borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: 20, gap: 12, width: '100%', maxWidth: 620, alignSelf: 'center' },
  headerRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  title: { fontSize: 18, fontFamily: F[800] },
  section: { fontSize: 12, fontFamily: F[700], textTransform: 'uppercase', letterSpacing: 0.5 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { borderRadius: radius.md, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 11, fontSize: 15 },
  item: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  dot: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
});
