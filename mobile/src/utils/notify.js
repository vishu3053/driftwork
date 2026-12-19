// Local notifications (reminders, job alerts). Phones only: browsers get in-app reminders instead.
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';

export const notificationsSupported = Platform.OS !== 'web';

if (notificationsSupported) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
}

// Android 8+ shows notifications only through a channel. Server pushes use this one too (channelId 'default').
export const ANDROID_CHANNEL = 'default';
if (Platform.OS === 'android') {
  Notifications.setNotificationChannelAsync(ANDROID_CHANNEL, {
    name: 'Job alerts and reminders',
    importance: AndroidImportance.HIGH,
    lightColor: '#C8F560',
  }).catch(() => {});
}

/** Asks for permission once; returns true if notifications can be shown. */
export async function ensurePermission() {
  if (!notificationsSupported) return false;
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

/** Schedules a notification at `at` (ms). Returns its id, or null if it couldn't be scheduled. */
export async function scheduleAt(at, { title, body, url }) {
  if (!notificationsSupported || at <= Date.now() || !(await ensurePermission())) return null;
  try {
    return await Notifications.scheduleNotificationAsync({
      content: { title, body, data: url ? { url } : {} },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at) },
    });
  } catch {
    return null;
  }
}

export async function notifyNow({ title, body, url }) {
  if (!notificationsSupported || !(await ensurePermission())) return null;
  return Notifications.scheduleNotificationAsync({ content: { title, body, data: url ? { url } : {} }, trigger: null }).catch(() => null);
}

export async function cancel(id) {
  if (notificationsSupported && id) await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
}

/** A weekly summary reminder on Monday mornings (replaces any earlier one). */
export async function scheduleWeekly(enabled) {
  if (!notificationsSupported) return;
  const all = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
  await Promise.all(all.filter((n) => n.content.data?.kind === 'weekly').map((n) => cancel(n.identifier)));
  if (!enabled || !(await ensurePermission())) return;
  await Notifications.scheduleNotificationAsync({
    content: { title: 'Your week in job hunting', body: 'See what you saved, applied to and have coming up.', data: { kind: 'weekly', url: '/tracker' } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.WEEKLY, weekday: 2, hour: 9, minute: 0 },
  }).catch(() => {});
}
