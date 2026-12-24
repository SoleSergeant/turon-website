// Newer versions: Owners put them on admin.turon.one → App and notifications.
import Constants from 'expo-constants';
import React, { useState } from 'react';
import { Platform } from 'react-native';
import { useLoad } from './load';
import { supabase } from './supabase';
import { Button, Card, errorText, openUrl, toast, Txt } from './ui';

export const VERSION = Constants.expoConfig?.version ?? '';
const CODE = Number(Constants.expoConfig?.extra?.versionCode ?? 0);
interface Release { version_code: number; version_name: string; notes: string | null; path: string }

async function newest(): Promise<Release | null> {
  const { data, error } = await supabase.from('app_releases').select('version_code, version_name, notes, path').order('version_code', { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return data && data.version_code > CODE ? data : null;
}

export function UpdateNotice() {
  // Checked again every hour the app stays open; a failed check says nothing.
  const { data } = useLoad(newest, 'release', 3_600_000);
  const [busy, setBusy] = useState(false);
  if (!data || Platform.OS === 'ios') return null;
  const get = async () => {
    setBusy(true);
    const { data: link, error } = await supabase.storage.from('admin-app').createSignedUrl(data.path, 3600, { download: `TuronAdmin-${data.version_name}.apk` });
    setBusy(false);
    if (error) toast(errorText(error)); else openUrl(link.signedUrl);
  };
  return (
    <Card style={{ padding: 16, gap: 10 }}>
      <Txt bold size={17}>Version {data.version_name} is ready</Txt>
      <Txt muted>{data.notes || 'Download it, then open the file to update. You stay signed in.'}</Txt>
      <Button label="Download the update" icon="download-outline" busy={busy} onPress={get} />
    </Card>
  );
}
