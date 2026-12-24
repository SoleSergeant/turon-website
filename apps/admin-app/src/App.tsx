import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { loadToday, onTodayInvalidated, type TodayData } from '@/lib/adminTodayData';
import { total } from '@/lib/adminToday';
import { appTabs } from '@/lib/adminApp';
import { can, type Membership } from '@/lib/adminNav';
import { Applications } from './Applications';
import { CheckIn } from './CheckIn';
import { desksFor } from './desks';
import { TEAM_URL } from '@/lib/domains';
import { listsFor, TEAM_LIST } from './lists';
import { useLoad } from './load';
import { MEDIA, MediaTasks, mediaWaiting } from './MediaTasks';
import { Messages, MESSAGES, seesMessages } from './Messages';
import { More } from './More';
import { onTap } from './push';
import { SessionProvider, useMe, useSession } from './session';
import { Code, NoAccess, SignIn } from './SignIn';
import { Today } from './Today';
import { ADMIN, Button, Failed, Header, Icon, Loading, openUrl, Press, ToastHost, Txt, useTheme, type IconName } from './ui';

export default function App() {
  return <SafeAreaProvider><SessionProvider><Root /></SessionProvider></SafeAreaProvider>;
}

function Root() {
  const t = useTheme();
  const { state, refresh } = useSession();
  const blue = state.screen === 'in';
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: blue ? '#013399' : t.bg }} edges={['top', 'left', 'right']}>
      <StatusBar style={blue ? 'light' : 'auto'} />
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        {state.screen === 'loading' ? <Loading />
          : state.screen === 'signin' ? <SignIn />
          : state.screen === 'code' ? <Code factorId={state.factorId} />
          : state.screen === 'none' ? <NoAccess email={state.email} />
          : state.screen === 'failed' ? <Failed error={state.error} retry={refresh} />
          // Another account or other levels: start afresh.
          : <Main key={state.email + JSON.stringify(state.memberships)} />}
      </View>
      <ToastHost />
    </SafeAreaView>
  );
}

/** Today, with the media work to review for who manages it (their level is not an admin level). */
async function loadAll(m: Membership[]): Promise<TodayData & { media: boolean }> {
  const owner = isOwner(m);
  const [data, rows] = await Promise.all([loadToday(m, true), mediaWaiting().catch(() => 'failed' as const)]);
  const line = { key: 'media', project: 'team', label: 'Media work to review', path: MEDIA, action: 'Review', badge: 'team' } as const;
  if (rows === 'failed') return { ...data, media: owner, failed: owner ? [...data.failed, { ...line, rows: null }] : data.failed };
  const oldest = rows?.map(r => r.created_at!).sort()[0] ?? null;
  return { ...data, media: !!rows, items: rows?.length ? [...data.items, { ...line, count: rows.length, oldest }] : data.items };
}

const isOwner = (m: Membership[]) => can(m, 'all', ['owner']);

type Tab = 'home' | 'applications' | 'checkin' | 'judging' | 'more';
const ICONS: Record<Tab, [IconName, IconName]> = {
  home: ['today-outline', 'today'], applications: ['documents-outline', 'documents'], checkin: ['qr-code-outline', 'qr-code'],
  judging: ['star-outline', 'star'], more: ['menu-outline', 'menu'],
};

function Main() {
  const t = useTheme();
  const { memberships } = useMe();
  const tabs: { id: Tab; label: string }[] = [...appTabs(memberships).map(x => ({ id: x.id, label: x.id === 'home' ? 'Today' : x.label })), { id: 'more', label: 'More' }];
  const first = tabs[0].id;
  const [tab, setTab] = useState<Tab | 'messages' | 'media'>(first);
  // A tapped notification starts its screen afresh, so the new one is on it.
  const [visit, setVisit] = useState(0);
  const [listPath, setListPath] = useState<string | null>(null);
  const [deskPath, setDeskPath] = useState<string | null>(null);
  const today = useLoad(() => loadAll(memberships), 'today', 60_000);
  const { load } = today;
  const media = today.data?.media ?? isOwner(memberships);
  useEffect(() => onTodayInvalidated(() => load(true)), [load]);

  const go = useCallback((path: string) => {
    if (listsFor(memberships).some(l => l.path === path)) { setListPath(path); setTab('applications'); return true; }
    if (desksFor(memberships).some(d => d.path === path)) { setDeskPath(path); setTab('checkin'); return true; }
    if (path === MESSAGES && seesMessages(memberships)) { setTab('messages'); return true; }
    if (path === MEDIA && media) { setTab('media'); return true; }
    return false;
  }, [memberships, media]);
  // A notification always opens the app. What has no screen here is on Today, with a button to the website.
  useEffect(() => onTap(url => { setVisit(v => v + 1); load(true); if (!go(url === `${TEAM_URL}/admin` ? TEAM_LIST : url)) setTab(first); }), [go, first, load]);
  // The phone's Back goes to the first tab, then leaves the app.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { if (tab === first) return false; setTab(first); return true; });
    return () => sub.remove();
  }, [tab, first]);

  const waiting = today.data ? total(today.data.items.filter(i => listsFor(memberships).some(l => l.path === i.path))) : 0;
  return (
    <View style={{ flex: 1 }}>
      <View key={visit} style={{ flex: 1 }}>
        {tab === 'home' ? <Today today={today} go={go} />
          : tab === 'applications' ? <Applications path={listPath} onPath={setListPath} />
          : tab === 'checkin' ? <CheckIn path={deskPath} onPath={setDeskPath} />
          : tab === 'judging' ? <Judging />
          : tab === 'messages' ? <Messages onBack={() => setTab(first)} />
          : tab === 'media' ? <MediaTasks onBack={() => setTab(first)} />
          : <More go={go} media={media} />}
      </View>
      <SafeAreaView edges={['bottom']} style={{ backgroundColor: t.card, borderTopWidth: StyleSheet.hairlineWidth, borderColor: t.line }}>
        <View accessibilityRole="tablist" style={{ flexDirection: 'row' }}>
          {tabs.map(x => {
            const on = x.id === tab;
            const n = x.id === 'applications' ? waiting : 0;
            return (
              <Press key={x.id} accessibilityRole="tab" aria-selected={on} accessibilityLabel={n ? `${x.label}, ${n} waiting` : x.label} onPress={() => setTab(x.id)}
                style={{ flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 60, gap: 2 }}>
                <View>
                  <Icon name={ICONS[x.id][on ? 1 : 0]} size={24} color={on ? t.link : t.muted} />
                  {n > 0 && <View style={{ position: 'absolute', left: 14, top: -6, backgroundColor: t.brand, borderRadius: 10, minWidth: 20, paddingHorizontal: 5, alignItems: 'center' }}><Txt size={12} bold color="#fff">{n > 99 ? '99+' : n}</Txt></View>}
                </View>
                <Txt size={12} bold={on} color={on ? t.link : t.muted} numberOfLines={1}>{x.label}</Txt>
              </Press>
            );
          })}
        </View>
      </SafeAreaView>
    </View>
  );
}

const Judging = () => (
  <View style={{ flex: 1 }}>
    <Header title="Judging" />
    <View style={{ padding: 24, gap: 16 }}>
      <Txt>Rounds are started and scored on the website for now.</Txt>
      <Button label="Open judging" icon="open-outline" onPress={() => openUrl(`${ADMIN}/judging`)} />
    </View>
  </View>
);
