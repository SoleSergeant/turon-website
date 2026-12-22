// Notifications on this phone. The phone's address (a Firebase token) goes to the database with the
// chosen topics; push-send does the rest.
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { supabase } from './supabase';

export const pushReady = Platform.OS === 'android' && Constants.expoConfig?.extra?.push === true;

if (Platform.OS === 'android') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
}

const token = async () => `fcm:${(await Notifications.getDevicePushTokenAsync()).data}`;

/** The topics this phone hears about, or null when it's off. */
export async function loadTopics(): Promise<string[] | null> {
  if (!pushReady || !(await Notifications.getPermissionsAsync()).granted) return null;
  const { data, error } = await supabase.from('push_subscriptions').select('topics').eq('endpoint', await token()).maybeSingle();
  if (error) throw error;
  return data?.topics ?? null;
}

export async function saveTopics(topics: string[]) {
  // Android asks for permission only once the app has a channel.
  await Notifications.setNotificationChannelAsync('new', { name: 'New applications and messages', importance: Notifications.AndroidImportance.HIGH });
  if (!(await Notifications.requestPermissionsAsync()).granted) throw new Error("Notifications are blocked for Turon Admin. Allow them in the phone's settings, then try again.");
  const { error } = await supabase.rpc('save_push_device', { p_token: (await token()).slice(4), p_topics: topics });
  if (error) throw error;
}

export async function forgetDevice() {
  if (!pushReady || !(await Notifications.getPermissionsAsync()).granted) return;
  const { error } = await supabase.rpc('delete_push_subscription', { p_endpoint: await token() });
  if (error) throw error;
}

/** Calls back with the page a tapped notification points to, also when the tap started the app. */
export function onTap(open: (url: string) => void) {
  if (Platform.OS !== 'android') return () => {};
  const handle = (r: Notifications.NotificationResponse | null) => {
    const url = r?.notification.request.content.data?.url;
    if (typeof url === 'string') open(url);
  };
  const last = Notifications.getLastNotificationResponse();
  if (last) { handle(last); Notifications.clearLastNotificationResponse(); }
  const sub = Notifications.addNotificationResponseReceivedListener(handle);
  return () => sub.remove();
}
