// Job alerts and notification taps.
// - When the app opens (or comes back to the foreground), it asks the server whether saved searches
//   have new jobs, and shows a notification (phones) or a toast (web) for new ones.
// - On Android, when the app has an EAS project ID, it also registers for push, so alerts arrive while
//   it's closed (sent by the server through Expo's push service and Firebase). iPhone push needs a paid
//   Apple Developer account, so iPhones keep the in-app check below.
// - Tapping any notification opens the screen it points to.
import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import { router } from 'expo-router';
import * as ExpoNotifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { searches } from '../api/client';
import { ensurePermission, notificationsSupported, notifyNow, scheduleWeekly } from '../utils/notify';
import { toast } from './motion';

const ALERTED_KEY = 'dw.alerted'; // search id -> newest job ids already announced
const CHECK_EVERY_MS = 15 * 60 * 1000;

/** Registers this phone for server push. Returns true when push is set up. */
async function registerForPush() {
  const projectId = Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId;
  // Android emulators with Google Play can receive push too; other simulators can't.
  if (Platform.OS !== 'android' || !projectId || !(Device.isDevice || Device.osName === 'Android')) return false;
  if (!(await ensurePermission())) return false;
  const { data } = await ExpoNotifications.getExpoPushTokenAsync({ projectId });
  await searches.registerPushToken(data, Platform.OS);
  return true;
}

export default function Notifications() {
  const { signedIn } = useAuth();
  const { settings, ready } = useApp();
  const lastCheck = useRef(0);
  const pushActive = useRef(false);

  // Tapping a notification opens its screen.
  useEffect(() => {
    if (!notificationsSupported) return undefined;
    const open = (response) => {
      const url = response?.notification?.request?.content?.data?.url;
      if (typeof url === 'string' && url.startsWith('/')) setTimeout(() => router.push(url), 300);
    };
    ExpoNotifications.getLastNotificationResponseAsync().then(open).catch(() => {});
    const sub = ExpoNotifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (ready) scheduleWeekly(settings.weeklySummary).catch(() => {});
  }, [ready, settings.weeklySummary]);

  useEffect(() => {
    if (!signedIn) return undefined;
    registerForPush()
      .then((ok) => (pushActive.current = ok))
      .catch((err) => console.warn('[push] Not registered:', err.message));

    const check = async () => {
      if (Date.now() - lastCheck.current < CHECK_EVERY_MS) return;
      lastCheck.current = Date.now();
      try {
        const list = await searches.list();
        const alerted = JSON.parse((await AsyncStorage.getItem(ALERTED_KEY)) || '{}');
        for (const s of list) {
          if (!s.notify || !s.newCount) continue;
          const fresh = s.newJobs.filter((j) => !(alerted[s.id] || []).includes(j.id));
          if (!fresh.length) continue;
          alerted[s.id] = [...(alerted[s.id] || []), ...fresh.map((j) => j.id)].slice(-200);
          const title = `${s.newCount} new ${s.newCount === 1 ? 'job' : 'jobs'}: ${s.name}`;
          const body = `${fresh[0].title} at ${fresh[0].company}${s.newCount > 1 ? ` and ${s.newCount - 1} more` : ''}`;
          // With push on, the server has already sent this alert; only mark it as seen.
          if (pushActive.current) continue;
          if (notificationsSupported) await notifyNow({ title, body, url: `/searches?open=${s.id}` });
          else toast(title, { description: body });
        }
        await AsyncStorage.setItem(ALERTED_KEY, JSON.stringify(alerted));
      } catch {
        // offline: try again next time
      }
    };
    const first = setTimeout(check, 4000);
    const sub = AppState.addEventListener('change', (state) => state === 'active' && check());
    return () => {
      clearTimeout(first);
      sub.remove();
    };
  }, [signedIn]);

  return null;
}
