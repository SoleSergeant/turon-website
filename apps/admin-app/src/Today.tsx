import React from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { PROJECT_LABELS } from '@/lib/adminNav';
import { ageLabel, total, type TodayProject } from '@/lib/adminToday';
import type { TodayData } from '@/lib/adminTodayData';
import { UpdateNotice } from './release';
import { useMe } from './session';
import { ADMIN, Button, Card, errorText, Failed, Header, Icon, Loading, openUrl, Press, PROJECT_DOT, Txt, useTheme } from './ui';

/** `go` opens a page inside the app and returns false when the app doesn't have it. */
export function Today({ today, go }: { today: { data: TodayData | null; error: unknown; refreshing: boolean; load: () => void }; go: (path: string) => boolean }) {
  const t = useTheme();
  const { name } = useMe();
  const { data, error, refreshing, load } = today;
  const open = (path: string) => { if (!go(path)) openUrl(ADMIN + path); };
  const n = data ? total(data.items) : 0;
  const projects = data ? [...new Set(data.items.map(i => i.project))] as TodayProject[] : [];

  return (
    <View style={{ flex: 1 }}>
      <Header title="Today" sub={name ? `Hi ${name.split(' ')[0]}` : undefined} />
      {error && !data ? <Failed error={error} retry={load} /> : !data ? <Loading /> : (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} colors={[t.brand]} />}>
          <UpdateNotice />
          {!!error && <Txt accessibilityRole="alert" color={t.red} size={14}>{errorText(error)}</Txt>}
          <Txt bold size={24}>{n ? `${n} waiting` : data.failed.length ? "Some counts didn't load" : 'Nothing is waiting'}</Txt>
          {data.alerts.map(a => (
            <Card key={a.key} style={{ backgroundColor: a.tone === 'red' ? t.redBg : t.amberBg, padding: 16, gap: 12 }}>
              <Txt color={a.tone === 'red' ? t.red : t.amber}><Txt bold color={a.tone === 'red' ? t.red : t.amber}>{a.title}</Txt> {a.text}</Txt>
              <Button kind="plain" label={a.action} icon="open-outline" onPress={() => open(a.path)} style={{ alignSelf: 'flex-start' }} />
            </Card>
          ))}
          {projects.map(p => (
            <Card key={p}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12 }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: PROJECT_DOT[p] }} />
                <Txt accessibilityRole="header" bold size={17}>{PROJECT_LABELS[p]}</Txt>
              </View>
              {data.items.filter(i => i.project === p).map(i => (
                <Press key={i.key} onPress={() => open(i.path)} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderColor: t.line }}>
                  <Txt bold size={22} color={t.link} style={{ minWidth: 34 }}>{i.count}</Txt>
                  <View style={{ flex: 1 }}><Txt>{i.label}</Txt><Txt muted size={13}>Oldest: {ageLabel(i.oldest)}</Txt></View>
                  <Icon name="chevron-forward" size={20} />
                </Press>
              ))}
            </Card>
          ))}
          {data.failed.map(f => <Txt key={f.key} muted size={14}>{PROJECT_LABELS[f.project]}: couldn't load {f.label.toLowerCase()}.</Txt>)}
        </ScrollView>
      )}
    </View>
  );
}
