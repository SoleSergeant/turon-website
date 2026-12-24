import React, { useState } from 'react';
import { Alert, Linking, Platform, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { topicsFor } from '@/lib/adminApp';
import { describeMemberships } from '@/lib/adminNav';
import { useLoad } from './load';
import { MEDIA } from './MediaTasks';
import { MESSAGES, seesMessages } from './Messages';
import { forgetDevice, loadTopics, pushReady, saveTopics } from './push';
import { UpdateNotice, VERSION } from './release';
import { useMe, useSession } from './session';
import { ADMIN, Button, Card, errorText, Header, Icon, Loading, openUrl, Press, toast, Txt, useTheme, type IconName } from './ui';

const Row = ({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) => {
  const t = useTheme();
  return <Press onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, minHeight: 56, borderTopWidth: StyleSheet.hairlineWidth, borderColor: t.line }}><Icon name={icon} /><Txt style={{ flex: 1 }}>{label}</Txt></Press>;
};

export function More({ go, media }: { go: (path: string) => boolean; media: boolean }) {
  const me = useMe();
  const { signOut } = useSession();
  const leave = () => {
    if (Platform.OS === 'web') { signOut(); return; }
    Alert.alert('Log out of Turon Admin?', 'Notifications on this phone stop too.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Log out', style: 'destructive', onPress: signOut }]);
  };
  return (
    <View style={{ flex: 1 }}>
      <Header title="More" />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
        <UpdateNotice />
        <Card>
          <View style={{ padding: 16 }}><Txt bold size={18}>{me.name ?? me.email}</Txt><Txt muted size={14}>{describeMemberships(me.memberships)}</Txt></View>
          {seesMessages(me.memberships) && <Row icon="mail-outline" label="Contact messages" onPress={() => go(MESSAGES)} />}
          {media && <Row icon="videocam-outline" label="Media tasks" onPress={() => go(MEDIA)} />}
          <Row icon="open-outline" label="Open the full admin website" onPress={() => openUrl(ADMIN)} />
          <Row icon="log-out-outline" label="Log out" onPress={leave} />
        </Card>
        <Topics />
        <Txt muted size={13} style={{ textAlign: 'center' }}>Turon Admin {VERSION}</Txt>
      </ScrollView>
    </View>
  );
}

function Topics() {
  const t = useTheme();
  const topics = topicsFor(useMe().memberships);
  const { data, error, load, patch } = useLoad(async () => ({ on: await loadTopics() }), 'topics');
  const [busy, setBusy] = useState(false);
  if (!topics.length) return null;
  const change = async (on: string[] | null) => {
    setBusy(true);
    try { if (on) await saveTopics(on); else await forgetDevice(); patch(() => ({ on })); }
    catch (e) {
      const m = errorText(e);
      if (/blocked/.test(m)) Alert.alert('Notifications are blocked', m, [{ text: 'Not now', style: 'cancel' }, { text: 'Open settings', onPress: () => Linking.openSettings() }]); else toast(m);
    } finally { setBusy(false); }
  };
  const on = data?.on ?? null;
  return (
    <Card style={{ padding: 16, gap: 12 }}>
      <Txt accessibilityRole="header" bold size={18}>Notifications</Txt>
      {!pushReady ? <Txt muted>Notifications aren't set up in this version of the app yet.</Txt>
        : error ? <><Txt color={t.red}>{errorText(error)}</Txt><Button kind="plain" label="Try again" onPress={() => load()} /></>
        : !data ? <Loading /> : (
          <>
            <Txt muted size={14}>They say which project and how many, never anyone's name. At most one every 10 minutes for each kind.</Txt>
            {on === null ? <Button label="Turn on notifications" busy={busy} onPress={() => change(topics.map(x => x.id))} /> : (
              <>
                {topics.map(x => (
                  <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 }}>
                    <View style={{ flex: 1 }}><Txt>{x.label}</Txt><Txt muted size={13}>{x.group}</Txt></View>
                    <Switch accessibilityLabel={`${x.group}: ${x.label}`} disabled={busy} value={on.includes(x.id)} trackColor={{ true: t.brand, false: t.line }} thumbColor="#fff"
                      onValueChange={v => change(v ? [...on, x.id] : on.filter(i => i !== x.id))} />
                  </View>
                ))}
                <Button kind="plain" label="Turn off on this phone" busy={busy} onPress={() => change(null)} />
              </>
            )}
          </>
        )}
    </Card>
  );
}
