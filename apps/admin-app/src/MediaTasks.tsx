// Media tasks: give one, review the work that comes in. The archive, the team list and Google Drive
// stay on team.turon.one/tasks. Rules and calls are the website's (lib/mediaApi.ts, lib/mediaRules.ts).
import React, { useRef, useState } from 'react';
import { Alert, FlatList, Image, KeyboardAvoidingView, Modal, Platform, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import type { Row } from '@/lib/adminToday';
import { invalidateToday } from '@/lib/adminTodayData';
import { TEAM_URL } from '@/lib/domains';
import {
  cancelTask, cleanVersions, driveStatus, fetchMe, fetchPeople, fetchTasks, fetchThumbs, fetchWaiting, reviewWork, saveCaption, saveTask, type Person, type TaskInput,
} from '@/lib/mediaApi';
import { dayText, driveView, dueText, isLate, latest, manages, openGroups, PROJECTS, sizeText, today, type MediaProject, type MediaTask, type MediaVersion } from '@/lib/mediaRules';
import { useLoad } from './load';
import { Button, Card, Choice, Empty, errorText, Failed, Header, Icon, Loading, openUrl, Press, Sheet, toast, ToastHost, Txt, useTheme } from './ui';

export const MEDIA = '/media-tasks';
const SITE = `${TEAM_URL}/tasks`;

/** For Today: the work waiting for a review; null = this person doesn't manage media tasks. */
export async function mediaWaiting(): Promise<Row[] | null> {
  const me = await fetchMe();
  return me && manages(me.level) ? fetchWaiting() : null;
}

const ask = (title: string, text: string, yes: string, no = 'Go back') => (Platform.OS === 'web'
  ? Promise.resolve(window.confirm(`${title}\n${text}`))
  : new Promise<boolean>(r => Alert.alert(title, text, [{ text: no, style: 'cancel', onPress: () => r(false) }, { text: yes, style: 'destructive', onPress: () => r(true) }], { cancelable: true, onDismiss: () => r(false) })));

type Open = { kind: 'task'; id: string } | { kind: 'form'; id: string | null };

export function MediaTasks({ onBack }: { onBack: () => void }) {
  const t = useTheme();
  const { data, error, refreshing, load } = useLoad(() => fetchTasks(true), 'media', 60_000);
  const drive = useLoad(() => driveStatus().catch(() => null), 'media-drive');
  const [open, setOpen] = useState<Open | null>(null);
  const groups = openGroups(data ?? [], 'owner', null);
  const rows = groups.flatMap(g => [g.title, ...g.tasks] as (string | MediaTask)[]);
  const task = open?.id ? data?.find(x => x.id === open.id) ?? null : null;
  const changed = () => { load(true); invalidateToday(); };

  return (
    <View style={{ flex: 1 }}>
      <Header title="Media tasks" sub={data ? `${data.length} open` : undefined} onBack={onBack} />
      {error && !data ? <Failed error={error} retry={() => load()} /> : !data ? <Loading /> : (
        <FlatList data={rows} keyExtractor={r => (typeof r === 'string' ? r : r.id)} contentContainerStyle={{ padding: 16, paddingBottom: 24, gap: 10 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load()} colors={[t.brand]} />}
          ListHeaderComponent={
            <View style={{ gap: 10 }}>
              {!!error && <Txt accessibilityRole="alert" color={t.red} size={14}>{errorText(error)}</Txt>}
              {drive.data && drive.data.state !== 'ok' && (
                <Card style={{ backgroundColor: t.amberBg, padding: 16, gap: 12 }}>
                  <Txt color={t.amber}>{drive.data.state === 'full' ? 'Google Drive is full' : 'Google Drive isn’t connected'}, so nobody can submit work.</Txt>
                  <Button kind="plain" label="Open Drive settings" icon="open-outline" onPress={() => openUrl(`${SITE}/drive`)} style={{ alignSelf: 'flex-start' }} />
                </Card>
              )}
              <Button label="New task" icon="add" onPress={() => setOpen({ kind: 'form', id: null })} />
            </View>
          }
          ListEmptyComponent={<Empty>No open tasks. Give someone the next one.</Empty>}
          ListFooterComponent={<Button kind="plain" label="Archive and team on the website" icon="open-outline" onPress={() => openUrl(`${SITE}/archive`)} style={{ marginTop: 10 }} />}
          renderItem={({ item }) => (typeof item === 'string'
            ? <Txt accessibilityRole="header" bold size={17} style={{ marginTop: 10 }}>{item}</Txt>
            : (
              <Card>
                <Press onPress={() => setOpen({ kind: 'task', id: item.id })} style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Txt bold size={17} numberOfLines={2}>{item.title}</Txt>
                    <Txt size={14} numberOfLines={1}>{item.person?.name ?? 'Someone'} · {PROJECTS[item.project].name}</Txt>
                    <Txt size={14} muted={!isLate(item)} color={isLate(item) ? t.red : undefined}>{dueText(item.deadline)}</Txt>
                  </View>
                  <Icon name="chevron-forward" size={20} />
                </Press>
              </Card>
            ))} />
      )}
      {open?.kind === 'form' && <Form key={open.id ?? 'new'} task={task} onClose={() => setOpen(open.id ? { kind: 'task', id: open.id } : null)} onSaved={() => { changed(); setOpen(null); }} />}
      {open?.kind === 'task' && <Task key={open.id} task={task} onClose={() => setOpen(null)} onEdit={() => setOpen({ kind: 'form', id: open.id })} onChanged={changed} />}
    </View>
  );
}

/** A full screen of its own; Back asks first when something typed would be lost. */
function Screen({ title, sub, dirty, onClose, bar, children }: { title: string; sub?: string; dirty: boolean; onClose: () => void; bar?: React.ReactNode; children: React.ReactNode }) {
  const t = useTheme();
  const back = async () => { if (!dirty || await ask('Leave without saving?', 'What you wrote here will be lost.', 'Leave', 'Stay')) onClose(); };
  return (
    <Modal animationType="slide" onRequestClose={back} statusBarTranslucent navigationBarTranslucent>
      <SafeAreaProvider><SafeAreaView style={{ flex: 1, backgroundColor: '#013399' }}>
        <Header title={title} sub={sub} onBack={back} />
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: t.bg }}>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 18 }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
          {bar && <View style={{ backgroundColor: t.card, borderTopWidth: StyleSheet.hairlineWidth, borderColor: t.line, padding: 12, gap: 10 }}>{bar}</View>}
        </KeyboardAvoidingView>
        <ToastHost />
      </SafeAreaView></SafeAreaProvider>
    </Modal>
  );
}

function Field({ label, value, onChange, max, lines = 1, placeholder, autoFocus }: { label: string; value: string; onChange: (v: string) => void; max: number; lines?: number; placeholder?: string; autoFocus?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Txt bold size={15}>{label}</Txt>
      <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} maxLength={max} multiline={lines > 1} placeholder={placeholder} placeholderTextColor={t.muted} autoFocus={autoFocus} textAlignVertical={lines > 1 ? 'top' : 'center'}
        style={{ minHeight: lines > 1 ? lines * 24 + 24 : 50, borderWidth: 1, borderColor: t.line, borderRadius: 12, padding: 12, fontSize: 16, color: t.ink, backgroundColor: t.card }} />
    </View>
  );
}

const Problem = ({ children }: { children: string }) => { const t = useTheme(); return children ? <Txt accessibilityRole="alert" color={t.red} size={15}>{children}</Txt> : null; };
const Part = ({ title, children }: { title: string; children: string }) => <View style={{ gap: 4 }}><Txt accessibilityRole="header" bold>{title}</Txt><Txt selectable>{children}</Txt></View>;

// ── One task ──
function Task({ task, onClose, onEdit, onChanged }: { task: MediaTask | null; onClose: () => void; onEdit: () => void; onChanged: () => void }) {
  const t = useTheme();
  const work = task && latest(task);
  const files = work?.files.map(f => f.id).join() ?? '';
  const thumbs = useLoad(() => fetchThumbs(files ? files.split(',') : []), `thumbs-${files}`).data ?? {};
  const [caption, setCaption] = useState(task?.caption ?? '');
  const [asking, setAsking] = useState(false);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState<'ok' | 'no' | 'cancel' | null>(null);
  const [problem, setProblem] = useState('');
  if (!task) {
    return <Screen title="Task" dirty={false} onClose={onClose}><Txt>This task isn’t open any more. Someone else may have reviewed or cancelled it.</Txt><Button label="All open tasks" onPress={onClose} /></Screen>;
  }
  const reviewing = task.status === 'submitted' && !!work;
  const who = task.person?.name ?? 'Someone';
  const captionChanged = reviewing && caption.trim() !== task.caption;

  const run = async (kind: NonNullable<typeof busy>, job: () => Promise<string>) => {
    if (busy) return;
    setBusy(kind); setProblem('');
    try { toast(await job()); onChanged(); onClose(); } catch (e) { setProblem(errorText(e)); setBusy(null); onChanged(); }
  };
  const review = (ok: boolean) => run(ok ? 'ok' : 'no', async () => {
    if (!ok && !comment.trim()) throw new Error('Write what should change.');
    const inDrive = captionChanged ? (await saveCaption(task.id, caption)).drive : true;
    await reviewWork(task.id, work!.n, ok, ok ? '' : comment);
    const cleaned = !ok || task.versions.length < 2 || await cleanVersions().then(() => true, () => false);
    // One message on a phone: what still needs attention comes with the result.
    return `${ok ? 'Approved' : 'Sent back'}. ${who} gets a notification.${inDrive ? '' : ' Google Drive didn’t take the caption; it is saved here.'}${cleaned ? '' : ' Older versions go with the next approval.'}`;
  });
  const cancel = async () => {
    if (await ask('Cancel this task?', `It disappears from ${who}’s tasks. Files already in Google Drive stay.`, 'Yes, cancel it', 'Keep it')) await run('cancel', async () => { await cancelTask(task.id); return 'Task cancelled'; });
  };

  return (
    <Screen title={task.title} sub={reviewing ? `Submitted by ${work.made_by}` : `Given to ${who}`} dirty={captionChanged || !!comment.trim()} onClose={onClose}
      bar={reviewing ? (
        <>
          <Problem>{problem}</Problem>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {asking ? <Button kind="plain" label="Back to review" disabled={!!busy} onPress={() => { setAsking(false); setComment(''); setProblem(''); }} style={{ flex: 1 }} />
              : <Button kind="plain" label="Ask for changes" disabled={!!busy} onPress={() => { setAsking(true); setProblem(''); }} style={{ flex: 1 }} />}
            {asking ? <Button label="Send changes" busy={busy === 'no'} onPress={() => review(false)} style={{ flex: 1 }} />
              : <Button label="Approve" busy={busy === 'ok'} disabled={!!busy} onPress={() => review(true)} style={{ flex: 1 }} />}
          </View>
        </>
      ) : undefined}>
      {/* While asking for changes the comment comes first, so the keyboard doesn't hide it. */}
      {asking && <Field label="What should change?" value={comment} onChange={v => { setComment(v); setProblem(''); }} max={2000} lines={3} autoFocus />}
      {task.status === 'changes' && !!work?.comment && <Card style={{ padding: 16, gap: 4, backgroundColor: t.amberBg }}><Txt bold color={t.amber}>Changes needed</Txt><Txt selectable>{work.comment}</Txt></Card>}
      {work && <Files version={work} thumbs={thumbs} />}
      {!!work?.note && <Part title={`Note from ${work.made_by}`}>{work.note}</Part>}
      {reviewing && !asking && <Field label="Caption (optional)" value={caption} onChange={v => { setCaption(v); setProblem(''); }} max={4000} lines={4} placeholder="Add it now or later" />}
      {reviewing && !asking && task.versions.length > 1 && <Txt muted size={14}>Approving this version deletes the older ones.</Txt>}
      <Card style={{ padding: 16, gap: 14 }}>
        <Txt><Txt bold color={isLate(task) ? t.red : undefined}>{dueText(task.deadline)}</Txt> · {PROJECTS[task.project].name}</Txt>
        {!!task.brief && <Part title={reviewing ? 'What was asked for' : 'What to make'}>{task.brief}</Part>}
      </Card>
      {task.versions.filter(v => v !== work && v.comment).map(v => <Part key={v.id} title={`Changes asked for in version ${v.n}`}>{v.comment}</Part>)}
      {!reviewing && <Problem>{problem}</Problem>}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button kind="plain" label="Edit task" disabled={!!busy} onPress={async () => { if (!(captionChanged || comment.trim()) || await ask('Leave without saving?', 'What you wrote here will be lost.', 'Leave', 'Stay')) onEdit(); }} style={{ flex: 1 }} />
        <Button kind="danger" label="Cancel task" busy={busy === 'cancel'} disabled={!!busy} onPress={cancel} style={{ flex: 1 }} />
      </View>
    </Screen>
  );
}

function Files({ version, thumbs }: { version: MediaVersion; thumbs: Record<string, string> }) {
  const t = useTheme();
  return (
    <View style={{ gap: 12 }}>
      {version.files.map((f, i) => {
        const kind = f.mime.startsWith('video/') ? 'Video' : 'Photo';
        return (
          <Card key={f.id}>
            <Press onPress={() => openUrl(driveView(f.drive_id!))} accessibilityLabel={`Open ${kind.toLowerCase()} ${i + 1} in Google Drive`}>
              {!!thumbs[f.id] && <Image source={{ uri: thumbs[f.id] }} resizeMode="contain" accessible={false} style={{ width: '100%', height: version.files.length > 1 ? 200 : 300, backgroundColor: t.soft }} />}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}>
                <Icon name={kind === 'Video' ? 'play-circle-outline' : 'image-outline'} color={t.link} />
                <View style={{ flex: 1 }}><Txt bold color={t.link}>{kind === 'Video' ? 'Watch in Google Drive' : 'Open in Google Drive'}</Txt><Txt muted size={13}>{kind}, {sizeText(f.size)}</Txt></View>
                <Icon name="open-outline" size={18} />
              </View>
            </Press>
          </Card>
        );
      })}
    </View>
  );
}

// ── Giving and editing ──
function Form({ task, onClose, onSaved }: { task: MediaTask | null; onClose: () => void; onSaved: () => void }) {
  const start = useRef<TaskInput>(task ? { title: task.title, brief: task.brief, project: task.project, assignee: task.assignee, deadline: task.deadline } : { title: '', brief: '', project: 'turon', assignee: '', deadline: '' });
  const [f, setF] = useState(start.current);
  const [pick, setPick] = useState<'who' | 'project' | 'day' | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const people = useLoad<Person[]>(fetchPeople, 'media-people');
  const set = (v: Partial<TaskInput>) => { setF(x => ({ ...x, ...v })); setPick(null); setProblem(''); };
  const who = people.data?.find(p => p.id === f.assignee)?.name;
  const save = async () => {
    if (busy) return;
    setBusy(true); setProblem('');
    try {
      await saveTask(task?.id ?? null, { ...f, assignee: who ? f.assignee : '' });
      toast(!task ? `Task given. ${who} gets a notification.` : f.assignee !== task.assignee ? `Saved. ${who} gets a notification.` : 'Saved');
      onSaved();
    } catch (e) { setProblem(errorText(e)); setBusy(false); }
  };
  const ready = !!people.data?.length;
  return (
    <Screen title={task ? 'Edit task' : 'New task'} dirty={JSON.stringify(f) !== JSON.stringify(start.current)} onClose={onClose}
      bar={ready ? <><Problem>{problem}</Problem><Button label={task ? 'Save' : 'Give task'} busy={busy} onPress={save} /></> : undefined}>
      {people.error && !people.data ? <Failed error={people.error} retry={() => people.load()} /> : !people.data ? <Loading /> : !ready ? (
        <><Txt>Add the media team on the website first. Then you can give tasks here.</Txt><Button label="Open the team list" icon="open-outline" onPress={() => openUrl(`${SITE}/people`)} /><Button kind="plain" label="Check again" busy={people.refreshing} onPress={() => people.load()} /></>
      ) : (
        <>
          <Field label="What is it?" value={f.title} onChange={title => set({ title })} max={120} />
          <Field label="What to make" value={f.brief} onChange={brief => set({ brief })} max={4000} lines={5} />
          <Picked label="Who does it" value={who ?? 'Choose a person'} onPress={() => setPick('who')} />
          <Picked label="Project" value={PROJECTS[f.project as MediaProject].name} onPress={() => setPick('project')} />
          <Picked label="Deadline" value={f.deadline ? dayText(f.deadline) : 'Choose a day'} onPress={() => setPick('day')} />
        </>
      )}
      {pick === 'who' && <Sheet title="Who does it" onClose={() => setPick(null)}><ScrollView style={{ maxHeight: 420 }}><Choice value={f.assignee} options={people.data!.map(p => ({ value: p.id, label: p.open_tasks ? `${p.name} (${p.open_tasks} open)` : p.name }))} onChange={assignee => set({ assignee })} /></ScrollView></Sheet>}
      {pick === 'project' && <Sheet title="Project" onClose={() => setPick(null)}><Choice value={f.project} options={Object.entries(PROJECTS).map(([value, p]) => ({ value, label: p.name }))} onChange={project => set({ project })} /></Sheet>}
      {pick === 'day' && <Sheet title="Deadline" onClose={() => setPick(null)}><Month value={f.deadline} onChange={deadline => set({ deadline })} /></Sheet>}
    </Screen>
  );
}

function Picked({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Txt bold size={15}>{label}</Txt>
      <Press onPress={onPress} accessibilityLabel={`${label}: ${value}`} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 50, borderWidth: 1, borderColor: t.line, borderRadius: 12, paddingHorizontal: 12, backgroundColor: t.card }}>
        <Txt style={{ flex: 1 }}>{value}</Txt><Icon name="chevron-down" size={18} />
      </Press>
    </View>
  );
}

/** A month to choose a day from; days before today can't be chosen. */
function Month({ value, onChange }: { value: string; onChange: (day: string) => void }) {
  const t = useTheme();
  const now = today();
  const [month, setMonth] = useState((value || now).slice(0, 7));
  const first = new Date(`${month}-01T12:00:00Z`);
  const move = (n: number) => { const d = new Date(first); d.setUTCMonth(d.getUTCMonth() + n); setMonth(d.toISOString().slice(0, 7)); };
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const cells = [...Array((first.getUTCDay() + 6) % 7).fill(null), ...Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)] as (string | null)[];
  while (cells.length % 7) cells.push(null);
  const arrow = (icon: 'chevron-back' | 'chevron-forward', label: string, n: number, off = false) => <Press disabled={off} accessibilityLabel={label} onPress={() => move(n)} style={{ width: 48, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} color={t.link} /></Press>;
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {arrow('chevron-back', 'Month before', -1, month <= now.slice(0, 7))}
        <Txt bold style={{ flex: 1, textAlign: 'center' }}>{first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</Txt>
        {arrow('chevron-forward', 'Next month', 1)}
      </View>
      <View style={{ flexDirection: 'row' }}>{['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(d => <Txt key={d} muted size={13} style={{ flex: 1, textAlign: 'center' }}>{d}</Txt>)}</View>
      {Array.from({ length: cells.length / 7 }, (_, w) => (
        <View key={w} style={{ flexDirection: 'row' }}>
          {cells.slice(w * 7, w * 7 + 7).map((d, i) => (d === null ? <View key={i} style={{ flex: 1 }} /> : (
            <Press key={d} disabled={d < now} accessibilityLabel={dayText(d)} aria-selected={d === value} onPress={() => onChange(d)}
              style={{ flex: 1, minHeight: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 23, borderWidth: d === now ? 1 : 0, borderColor: t.link, backgroundColor: d === value ? t.brand : undefined }}>
              <Txt bold={d === value} color={d === value ? t.onBrand : undefined}>{Number(d.slice(8))}</Txt>
            </Press>
          )))}
        </View>
      ))}
    </View>
  );
}
