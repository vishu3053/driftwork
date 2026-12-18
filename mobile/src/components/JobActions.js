// Bottom sheet with actions for one job: hide it, mark it "Not interested", or see the company's other roles.
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useApp } from '../context/AppContext';
import { haptic, toast } from './motion';
import { F, radius, useTheme } from '../theme';

export default function JobActions({ job, onClose }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { hideJob, unhideJob, isHidden } = useApp();
  if (!job) return null;
  const hidden = isHidden(job.id);

  const act = (fn) => () => {
    onClose();
    fn();
  };
  const dismiss = (kind) => {
    hideJob(job, kind);
    haptic.light();
    toast(kind === 'not_interested' ? 'Got it: fewer jobs like this' : 'Job hidden', {
      description: kind === 'not_interested' ? 'Matching will score similar jobs lower.' : 'Find it in Settings › Hidden jobs.',
      action: { label: 'Undo', onPress: () => unhideJob(job.id) },
    });
  };

  const items = [
    hidden
      ? { icon: 'eye-outline', label: 'Show this job again', onPress: () => unhideJob(job.id) }
      : { icon: 'eye-off-outline', label: 'Hide this job', hint: 'Removes it from your lists', onPress: () => dismiss('hidden') },
    !hidden && { icon: 'thumbs-down-outline', label: 'Not interested', hint: 'Hides it and teaches matching what you skip', onPress: () => dismiss('not_interested') },
    { icon: 'business-outline', label: `More jobs at ${job.company}`, onPress: () => router.push(`/company/${encodeURIComponent(job.company)}`) },
  ].filter(Boolean);

  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close menu">
        <Pressable style={[styles.sheet, { backgroundColor: t.surface, paddingBottom: insets.bottom + 16 }]} onPress={() => {}}>
          <View style={[styles.handle, { backgroundColor: t.border }]} />
          <Text style={[styles.title, { color: t.text }]} numberOfLines={1}>{job.title}</Text>
          <Text style={[styles.sub, { color: t.textMuted }]} numberOfLines={1}>{job.company}</Text>
          {items.map((item) => (
            <Pressable key={item.label} onPress={act(item.onPress)} style={({ pressed }) => [styles.item, { backgroundColor: pressed ? t.surfaceAlt : 'transparent' }]} accessibilityRole="button">
              <View style={[styles.icon, { backgroundColor: t.surfaceAlt }]}>
                <Ionicons name={item.icon} size={19} color={t.text} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: t.text }]}>{item.label}</Text>
                {item.hint && <Text style={[styles.hint, { color: t.textMuted }]}>{item.hint}</Text>}
              </View>
            </Pressable>
          ))}
          <Pressable onPress={onClose} style={[styles.cancel, { backgroundColor: t.surfaceAlt }]} accessibilityRole="button">
            <Text style={[styles.label, { color: t.text }]}>Cancel</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: 16, gap: 4, width: '100%', maxWidth: 560, alignSelf: 'center' },
  handle: { width: 40, height: 5, borderRadius: 3, alignSelf: 'center', marginBottom: 10 },
  title: { fontSize: 17, fontFamily: F[800], paddingHorizontal: 8 },
  sub: { fontSize: 13, fontFamily: F[500], paddingHorizontal: 8, marginBottom: 8 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: radius.md },
  icon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 15, fontFamily: F[700] },
  hint: { fontSize: 12.5, marginTop: 1 },
  cancel: { marginTop: 8, padding: 14, borderRadius: radius.md, alignItems: 'center' },
});
