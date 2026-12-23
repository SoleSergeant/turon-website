// Messages from the contact form: read and answer them. Deleting one stays on the website.
import React, { useEffect, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Modal, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { accessFor, can, type Membership } from '@/lib/adminNav';
import { invalidateToday } from '@/lib/adminTodayData';
import { buildEmail, loadEmailTexts, sendEmails } from '@/lib/email';
import { Pills } from './Applications';
import { useLoad } from './load';
import { useMe } from './session';
import { supabase } from './supabase';
import { Button, Card, clock, day, Empty, errorText, Failed, Header, Icon, Loading, openUrl, Press, toast, ToastHost, Txt, useTheme } from './ui';

export const MESSAGES = '/messages';
export const seesMessages = (m: Membership[]) => { const a = accessFor(MESSAGES); return !!a && can(m, a.project, a.roles); };

interface Message {
  id: string; full_name: string; email: string; phone: string | null; subject: string; message: string;
  created_at: string; is_read: boolean | null; responded_at: string | null; response_message: string | null;
}
type Filter = 'open' | 'replied' | 'all';

async function fetchMessages(): Promise<Message[]> {
  const { data, error } = await supabase.from('contact_messages')
    .select('id, full_name, email, phone, subject, message, created_at, is_read, responded_at, response_message').order('created_at', { ascending: false });
  if (error) throw error;
  return data as Message[];
}
async function save(id: string, fields: Partial<Message> & { responded_by?: string | null }) {
  const { data, error } = await supabase.from('contact_messages').update(fields).eq('id', id).select('id');
  if (error) throw error;
  if (!data?.length) throw new Error("Your level can't change this message.");
}

export function Messages({ onBack }: { onBack: () => void }) {
  const t = useTheme();
  const { data, error, refreshing, load, patch } = useLoad(fetchMessages, 'messages', 60_000);
  const [filter, setFilter] = useState<Filter>('open');
  const [openId, setOpenId] = useState<string | null>(null);
  const shown = (data ?? []).filter(m => filter === 'all' || !!m.responded_at === (filter === 'replied'));
  const replied = (data ?? []).filter(m => m.responded_at).length;
  const open = data?.find(m => m.id === openId) ?? null;

  return (
    <View style={{ flex: 1 }}>
      <Header title="Messages" sub="From the contact form" onBack={onBack} />
      {error && !data ? <Failed error={error} retry={() => load()} /> : !data ? <Loading /> : (
        <View style={{ flex: 1, paddingTop: 12, gap: 12 }}>
          <Pills value={filter} onChange={setFilter} options={[{ value: 'open', label: `Needs reply ${data.length - replied}` }, { value: 'replied', label: `Replied ${replied}` }, { value: 'all', label: `All ${data.length}` }]} />
          <FlatList data={shown} keyExtractor={m => m.id} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24, gap: 10 }}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load()} colors={[t.brand]} />}
            ListHeaderComponent={error ? <Txt accessibilityRole="alert" color={t.red} size={14}>{errorText(error)}</Txt> : undefined}
            ListEmptyComponent={<Empty>{filter === 'open' ? 'No messages are waiting for a reply.' : 'No messages here.'}</Empty>}
            renderItem={({ item: m }) => (
              <Card>
                <Press onPress={() => setOpenId(m.id)} style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Txt bold={!m.is_read} size={17} numberOfLines={2}>{m.subject || 'No subject'}</Txt>
                    <Txt size={14} numberOfLines={1}>{m.full_name}</Txt>
                    <Txt muted size={14} numberOfLines={2}>{m.message}</Txt>
                    <Txt muted size={13}>{day(m.created_at)}, {clock(m.created_at)}{m.responded_at ? ' · Replied' : m.is_read ? '' : ' · New'}</Txt>
                  </View>
                  <Icon name="chevron-forward" size={20} />
                </Press>
              </Card>
            )} />
        </View>
      )}
      {open && <Detail key={open.id} m={open} onClose={() => setOpenId(null)} onChange={f => { patch(d => d.map(x => (x.id === open.id ? { ...x, ...f } : x))); if (f.responded_at) invalidateToday(); }} />}
    </View>
  );
}

function Detail({ m, onClose, onChange }: { m: Message; onClose: () => void; onChange: (f: Partial<Message>) => void }) {
  const t = useTheme();
  const me = useMe();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  // Opening a message is reading it. If that can't be saved it just stays "New".
  useEffect(() => { if (!m.is_read) save(m.id, { is_read: true }).then(() => onChange({ is_read: true })).catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const send = async () => {
    const reply = text.trim();
    if (!reply || busy) return;
    setBusy(true); setProblem('');
    try {
      const texts = await loadEmailTexts();
      await sendEmails([buildEmail('mun_reply', m.email, { name: m.full_name, subject: m.subject || 'Your message to TuronMUN', message: reply }, texts)], 'message_reply');
    } catch (e) { setProblem(errorText(e)); setBusy(false); return; }
    // It has gone out: from here a problem must not invite sending it twice.
    setText('');
    try {
      const { data: admin } = await supabase.from('admin_users').select('id').eq('email', me.email.toLowerCase()).maybeSingle();
      const done = { is_read: true, responded_at: new Date().toISOString(), response_message: reply };
      await save(m.id, { ...done, responded_by: admin?.id ?? null });
      onChange(done);
      toast(`Reply sent to ${m.full_name}`);
    } catch (e) { setProblem(`The reply was emailed, but it isn't marked as answered (${errorText(e)}). Don't send it again.`); } finally { setBusy(false); }
  };

  const contact = (icon: 'mail-outline' | 'call-outline', value: string, url: string) => (
    <Press onPress={() => openUrl(url)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><Icon name={icon} color={t.link} /><Txt color={t.link} style={{ flex: 1 }}>{value}</Txt></Press>
  );
  return (
    <Modal animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <SafeAreaProvider><SafeAreaView style={{ flex: 1, backgroundColor: '#013399' }}>
        <Header title={m.subject || 'No subject'} sub={m.full_name} onBack={onClose} />
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: t.bg }}>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 16 }} keyboardShouldPersistTaps="handled">
            <Txt muted size={14}>{day(m.created_at)}, {clock(m.created_at)}</Txt>
            <Card style={{ padding: 16 }}><Txt selectable>{m.message}</Txt></Card>
            <Card style={{ paddingHorizontal: 16, paddingVertical: 4 }}>
              {contact('mail-outline', m.email, `mailto:${m.email}`)}
              {!!m.phone && contact('call-outline', m.phone, `tel:${m.phone.replace(/[^\d+]/g, '')}`)}
            </Card>
            {!!m.response_message && <Card style={{ padding: 16, gap: 6, backgroundColor: t.greenBg }}><Txt bold size={14} color={t.green}>Replied {day(m.responded_at)}</Txt><Txt selectable>{m.response_message}</Txt></Card>}
          </ScrollView>
          <View style={{ backgroundColor: t.card, borderTopWidth: StyleSheet.hairlineWidth, borderColor: t.line, padding: 12, gap: 10 }}>
            {!!problem && <Txt accessibilityRole="alert" color={t.red} size={15}>{problem}</Txt>}
            <TextInput accessibilityLabel="Your reply" placeholder={m.responded_at ? 'Write another reply' : 'Write a reply'} placeholderTextColor={t.muted} value={text} onChangeText={setText} editable={!busy} multiline textAlignVertical="top"
              style={{ minHeight: 72, maxHeight: 180, borderWidth: 1, borderColor: t.line, borderRadius: 12, padding: 12, fontSize: 16, color: t.ink, backgroundColor: t.bg }} />
            <Button label="Send reply by email" icon="send" busy={busy} disabled={!text.trim()} onPress={send} />
          </View>
        </KeyboardAvoidingView>
        <ToastHost />
      </SafeAreaView></SafeAreaProvider>
    </Modal>
  );
}
