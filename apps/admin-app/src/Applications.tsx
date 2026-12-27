import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Modal, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { invalidateToday } from '@/lib/adminTodayData';
import { privateFileUrl } from '@/lib/privateFile';
import { safeHref } from '@/lib/safeUrl';
import { DecidedMeanwhile, acceptChair, committees, listsFor, STATUS, type AppList, type Decision, type Item, type Line, type Status } from './lists';
import { useLoad } from './load';
import { useMe } from './session';
import { Button, Card, Choice, day, Empty, errorText, Failed, Header, Icon, Loading, openUrl, Press, Sheet, toast, ToastHost, Txt, useTheme, type IconName, type Theme } from './ui';

export const tone = (t: Theme, s: Status) => ({
  pending: { fg: t.amber, bg: t.amberBg }, accepted: { fg: t.green, bg: t.greenBg }, waitlisted: { fg: t.orange, bg: t.amberBg }, rejected: { fg: t.red, bg: t.redBg },
}[s]);
const Pill = ({ status, text }: { status: Status; text?: string }) => {
  const c = tone(useTheme(), status);
  return <View style={{ backgroundColor: c.bg, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 3 }}><Txt size={13} bold color={c.fg}>{text ?? STATUS[status]}</Txt></View>;
};

/** Pills in a row that scrolls sideways when there are more than fit. */
export function Pills<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const t = useTheme();
  const row = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const at = useRef(new Map<T, number>());
  // The chosen one can start off-screen: Today and notifications open any list.
  const reveal = (v: T) => { const x = at.current.get(v); if (x !== undefined) row.current?.scrollTo({ x: Math.max(0, x - 60), animated: false }); };
  useEffect(() => reveal(value), [value]);
  return (
    <ScrollView ref={row} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
      {options.map(o => {
        const on = o.value === value;
        return (
          <Press key={o.value} onPress={() => onChange(o.value)} aria-selected={on}
            onLayout={e => { at.current.set(o.value, e.nativeEvent.layout.x); if (on) reveal(o.value); }}
            style={{ borderRadius: 99, paddingHorizontal: 16, justifyContent: 'center', backgroundColor: on ? t.brand : t.card, borderWidth: 1, borderColor: on ? t.brand : t.line }}>
            <Txt size={15} bold={on} color={on ? t.onBrand : t.ink}>{o.label}</Txt>
          </Press>
        );
      })}
    </ScrollView>
  );
}

export function SearchBox({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const t = useTheme();
  return (
    <View style={{ marginHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 14, borderRadius: 12, borderWidth: 1, borderColor: t.line, backgroundColor: t.card }}>
      <Icon name="search" size={20} />
      <TextInput accessibilityLabel={label} placeholder={label} placeholderTextColor={t.muted} value={value} onChangeText={onChange} autoCorrect={false} style={{ flex: 1, minHeight: 48, fontSize: 16, color: t.ink }} />
      {!!value && <Press accessibilityLabel="Clear search" onPress={() => onChange('')} style={{ width: 48, alignItems: 'center', justifyContent: 'center' }}><Icon name="close" size={20} /></Press>}
    </View>
  );
}

/** `path` = the list to show; changes when Today or a notification points to one. */
export function Applications({ path, onPath }: { path: string | null; onPath: (p: string) => void }) {
  const lists = listsFor(useMe().memberships);
  const list = lists.find(l => l.path === path) ?? lists[0];
  return (
    <View style={{ flex: 1 }}>
      <Header title="Applications" />
      {lists.length > 1 && <View style={{ paddingTop: 12 }}><Pills value={list.path} options={lists.map(l => ({ value: l.path, label: l.label }))} onChange={onPath} /></View>}
      <List key={list.path} list={list} />
    </View>
  );
}

function List({ list }: { list: AppList }) {
  const t = useTheme();
  const { data, error, refreshing, load, patch } = useLoad(list.load, list.path, 60_000);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<Status | 'all'>('pending');
  const [openId, setOpenId] = useState<string | null>(null);
  const q = useDeferredValue(search.trim().toLowerCase());
  const shown = useMemo(() => (data ?? []).filter(i => (status === 'all' || i.status === status) && (!q || i.search.includes(q))), [data, status, q]);
  const count = (s: Status) => (data ?? []).filter(i => i.status === s).length;
  const open = data?.find(i => i.id === openId) ?? null;

  if (error && !data) return <Failed error={error} retry={() => load()} />;
  if (!data) return <Loading />;
  const filters = [{ value: 'all' as const, label: `All ${data.length}` }, ...(Object.keys(STATUS) as Status[]).map(s => ({ value: s, label: `${STATUS[s]} ${count(s)}` }))];
  return (
    <View style={{ flex: 1, paddingTop: 12, gap: 12 }}>
      <SearchBox value={search} onChange={setSearch} label="Search name, email, school" />
      <Pills value={status} options={[filters[1], filters[0], ...filters.slice(2)]} onChange={setStatus} />
      <FlatList data={shown} keyExtractor={i => i.id} keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24, gap: 10 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load()} colors={[t.brand]} />}
        ListHeaderComponent={error ? <Txt accessibilityRole="alert" color={t.red} size={14}>{errorText(error)}</Txt> : undefined}
        ListEmptyComponent={<Empty>{q ? 'Nobody matches this search.' : status === 'pending' ? `No ${list.noun} are waiting.` : `No ${list.noun} here.`}</Empty>}
        renderItem={({ item }) => (
          <Card>
            <Press onPress={() => setOpenId(item.id)} style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Txt bold size={17} numberOfLines={2}>{item.title}</Txt>
                {!!item.sub && <Txt muted size={14} numberOfLines={1}>{item.sub}</Txt>}
                <Txt muted size={13}>{day(item.created)}</Txt>
              </View>
              <Pill status={item.status} text={item.note} />
            </Press>
          </Card>
        )} />
      {open && <Detail key={open.id} item={open} list={list} onClose={() => setOpenId(null)}
        onSaved={(s, raw) => { patch(d => d.map(i => (i.id === open.id ? { ...i, status: s, raw, note: undefined } : i))); invalidateToday(); }} />}
    </View>
  );
}

const DECISIONS: { d: Decision; label: string }[] = [{ d: 'accepted', label: 'Accept' }, { d: 'waitlisted', label: 'Waitlist' }, { d: 'rejected', label: 'Reject' }];

function Detail({ item, list, onClose, onSaved }: { item: Item; list: AppList; onClose: () => void; onSaved: (s: Status, raw: string) => void }) {
  const t = useTheme();
  const [busy, setBusy] = useState<Decision | null>(null);
  const [assign, setAssign] = useState(false);
  const [problem, setProblem] = useState('');
  // A chair who was accepted has an account and a committee: undoing that stays on the website.
  const locked = !!item.chair && item.status === 'accepted';

  const decide = async (d: Decision) => {
    if (busy || item.status === d) return;
    if (item.chair && d === 'accepted') { setAssign(true); return; }
    setBusy(d); setProblem('');
    try {
      await list.decide(item, d);
      onSaved(d, list.raw(d));
      toast(`${item.title}: ${STATUS[d].toLowerCase()}`);
    } catch (e) {
      if (e instanceof DecidedMeanwhile) onSaved(e.status, e.raw);
      setProblem(errorText(e));
    } finally { setBusy(null); }
  };

  return (
    <Modal animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <SafeAreaProvider><SafeAreaView style={{ flex: 1, backgroundColor: '#013399' }}>
        <Header title={item.title} sub={item.sub} onBack={onClose} />
        <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: 16, gap: 16 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <Pill status={item.status} text={item.note} /><Txt muted size={14}>Applied {day(item.created)}</Txt>
          </View>
          {item.sections.map((s, i) => (
            <Card key={i} style={{ paddingHorizontal: 16, paddingVertical: 12 }}>
              <Txt accessibilityRole="header" bold size={16} style={{ marginBottom: 4 }}>{s.title}</Txt>
              {s.lines.map((l, n) => <Answer key={n} line={l} first={n === 0} />)}
            </Card>
          ))}
        </ScrollView>
        <View style={{ backgroundColor: t.card, borderTopWidth: StyleSheet.hairlineWidth, borderColor: t.line, padding: 12, gap: 10 }}>
          {!!problem && <Txt accessibilityRole="alert" color={t.red} size={15}>{problem}</Txt>}
          {locked ? <Button kind="plain" label="Change on the website" icon="open-outline" onPress={() => openUrl(`https://admin.turon.one${list.path}`)} /> : (
            <View accessibilityLabel="Decision" style={{ flexDirection: 'row', gap: 8 }}>
              {DECISIONS.map(({ d, label }) => {
                const on = item.status === d, c = tone(t, d);
                return <Press key={d} onPress={() => decide(d)} disabled={!!busy} aria-selected={on} aria-busy={busy === d}
                  style={{ flex: 1, minHeight: 54, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: on ? 2 : 1, borderColor: on ? c.fg : t.line, backgroundColor: on ? c.bg : t.card }}>
                  <Txt bold color={c.fg}>{busy === d ? 'Saving…' : label}</Txt>
                </Press>;
              })}
            </View>
          )}
        </View>
        {assign && <AssignChair item={item} onClose={() => setAssign(false)} onDone={() => { setAssign(false); onSaved('accepted', 'approved'); toast(`${item.title}: accepted`); }} />}
        <ToastHost />
      </SafeAreaView></SafeAreaProvider>
    </Modal>
  );
}

const ICONS: Record<NonNullable<Line['kind']>, IconName> = { email: 'mail-outline', phone: 'call-outline', telegram: 'paper-plane-outline', file: 'document-outline', link: 'open-outline' };
/** Where tapping an answer leads, or null when it's plain text. */
export function target(l: Line): string | null {
  if (l.kind === 'email') return `mailto:${l.value}`;
  if (l.kind === 'phone') return `tel:${l.value.replace(/[^\d+]/g, '')}`;
  if (l.kind === 'telegram') { const m = l.value.match(/^(?:https?:\/\/)?(?:t\.me\/)?@?([A-Za-z0-9_]{4,32})$/); return m ? `https://t.me/${m[1]}` : null; }
  if (l.kind === 'link') return safeHref(l.value) ?? null;
  return null;
}

function Answer({ line, first }: { line: Line; first: boolean }) {
  const t = useTheme();
  const url = target(line);
  const tap = line.kind === 'file' || !!url;
  const go = async () => {
    if (url) { openUrl(url); return; }
    try { const f = await privateFileUrl(line.value); if (f) openUrl(f); else toast('This file has no valid address.'); }
    catch (e) { toast(errorText(e)); }
  };
  const body = (
    <View style={{ flex: 1 }}>
      <Txt muted size={13}>{line.label}</Txt>
      <Txt selectable={!tap} color={tap ? t.link : t.ink}>{line.kind === 'file' ? 'Open file' : line.value}</Txt>
    </View>
  );
  const style = { paddingVertical: 9, borderTopWidth: first ? 0 : StyleSheet.hairlineWidth, borderColor: t.line, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12 };
  return tap ? <Press onPress={go} accessibilityLabel={`${line.label}: ${line.kind === 'file' ? 'open file' : line.value}`} style={style}>{body}<Icon name={ICONS[line.kind!]} color={t.link} /></Press> : <View style={style}>{body}</View>;
}

function AssignChair({ item, onClose, onDone }: { item: Item; onClose: () => void; onDone: () => void }) {
  const t = useTheme();
  const { data, error, load } = useLoad(committees, 'committees');
  const [role, setRole] = useState<string>(item.chair!.role);
  const [committee, setCommittee] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  useEffect(() => { if (data) setCommittee(c => c ?? data.find(x => x.name === item.chair!.committee)?.id ?? null); }, [data, item]);
  const go = async () => {
    setBusy(true); setProblem('');
    try { await acceptChair(item, role, committee!); onDone(); } catch (e) { setProblem(errorText(e)); setBusy(false); }
  };
  return (
    <Sheet title={`Accept ${item.title}`} onClose={onClose}>
      {error ? <Failed error={error} retry={() => load()} /> : !data ? <Loading /> : (
        <>
          <Choice value={role} options={[{ value: 'chair', label: 'Chair' }, { value: 'co_chair', label: 'Co-Chair' }]} onChange={setRole} />
          <Txt bold>Committee</Txt>
          <ScrollView style={{ maxHeight: 260 }}><Choice value={committee} options={data.map(c => ({ value: c.id, label: c.name }))} onChange={setCommittee} /></ScrollView>
          {!!problem && <Txt accessibilityRole="alert" color={t.red}>{problem}</Txt>}
          <Button label="Accept and assign" busy={busy} disabled={!committee} onPress={go} />
        </>
      )}
    </Sheet>
  );
}
