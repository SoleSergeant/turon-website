import { CameraView, useCameraPermissions } from 'expo-camera';
import React, { useDeferredValue, useEffect, useRef, useState } from 'react';
import { FlatList, Linking, Modal, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { parseCheckInCode } from '@/lib/checkInCode';
import { Pills, SearchBox } from './Applications';
import { desksFor, type Desk, type Person } from './desks';
import { useLoad } from './load';
import { useMe } from './session';
import { Button, Card, clock, Empty, errorText, Failed, Header, Icon, Loading, Press, Sheet, toast, Txt, useTheme } from './ui';

export function CheckIn({ path, onPath }: { path: string | null; onPath: (p: string) => void }) {
  const desks = desksFor(useMe().memberships);
  const desk = desks.find(d => d.path === path) ?? desks[0];
  return (
    <View style={{ flex: 1 }}>
      <Header title="Check-in" />
      {desks.length > 1 && <View style={{ paddingTop: 12 }}><Pills value={desk.path} options={desks.map(d => ({ value: d.path, label: d.label }))} onChange={onPath} /></View>}
      <DeskList key={desk.path} desk={desk} />
    </View>
  );
}

function DeskList({ desk }: { desk: Desk }) {
  const t = useTheme();
  // Several desks work at once: the list refreshes itself every 20 seconds.
  const { data, error, refreshing, load, patch } = useLoad(desk.load, desk.path, 20_000);
  const [search, setSearch] = useState('');
  const [camera, setCamera] = useState(false);
  const [chosen, setChosen] = useState<{ id: string; scanned: boolean } | null>(null);
  const q = useDeferredValue(search.trim().toLowerCase());

  if (error && !data) return <Failed error={error} retry={() => load()} />;
  if (!data) return <Loading />;
  const arrived = data.filter(p => p.at).length;
  const shown = data.filter(p => !q || `${p.name}\n${p.detail}`.toLowerCase().includes(q));
  const person = data.find(p => p.id === chosen?.id) ?? null;
  const close = () => { if (chosen?.scanned) setCamera(true); setChosen(null); };

  const onScan = (text: string) => {
    const code = parseCheckInCode(text);
    if (!code) return "That isn't a TuronMUN code. Ask them to open their dashboard, or search by name.";
    const p = data.find(x => x.id === code.id && x.kind === code.kind);
    if (!p) return 'Not on the list. Only accepted delegates with a seat, and chairs with a committee, can check in.';
    setCamera(false);
    setChosen({ id: p.id, scanned: true });
    return null;
  };

  return (
    <View style={{ flex: 1, paddingTop: 12, gap: 12 }}>
      {desk.camera && <Button label="Scan a code" icon="qr-code-outline" onPress={() => setCamera(true)} style={{ marginHorizontal: 16 }} />}
      <SearchBox value={search} onChange={setSearch} label="Search by name" />
      <View style={{ paddingHorizontal: 16, gap: 6 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Txt><Txt bold>{arrived}</Txt> of {data.length} arrived</Txt><Txt muted>{data.length - arrived} to come</Txt></View>
        <View style={{ height: 8, borderRadius: 4, backgroundColor: t.soft, overflow: 'hidden' }}><View style={{ height: 8, backgroundColor: t.green, width: `${data.length ? (arrived / data.length) * 100 : 0}%` }} /></View>
      </View>
      <FlatList data={shown} keyExtractor={p => `${p.kind}:${p.id}`} keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24, gap: 8 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load()} colors={[t.brand]} />}
        ListHeaderComponent={error ? <Txt accessibilityRole="alert" color={t.red} size={14}>{errorText(error)}</Txt> : undefined}
        ListEmptyComponent={<Empty>{q ? 'Nobody matches this search.' : 'Nobody is on the check-in list yet.'}</Empty>}
        renderItem={({ item }) => (
          <Card>
            <Press onPress={() => setChosen({ id: item.id, scanned: false })} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}>
              <View style={{ flex: 1 }}><Txt bold size={17}>{item.name}</Txt><Txt muted size={14}>{item.detail}</Txt></View>
              {item.at ? <><Icon name="checkmark-circle" color={t.green} /><Txt size={14} color={t.green}>{clock(item.at)}</Txt></> : <Icon name="chevron-forward" size={20} />}
            </Press>
          </Card>
        )} />
      {camera && <Scanner onScan={onScan} onClose={() => setCamera(false)} />}
      {person && <Confirm person={person} desk={desk} scanned={!!chosen?.scanned} onClose={close}
        onSaved={at => { patch(d => d.map(x => (x.id === person.id && x.kind === person.kind ? { ...x, at } : x))); setSearch(''); close(); }} />}
    </View>
  );
}

function Confirm({ person, desk, scanned, onClose, onSaved }: { person: Person; desk: Desk; scanned: boolean; onClose: () => void; onSaved: (at: string | null) => void }) {
  const t = useTheme();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const save = async (checked: boolean) => {
    setBusy(true); setProblem('');
    try {
      const at = await desk.set(person, checked);
      toast(checked ? `${person.name} is checked in` : `${person.name}: check-in undone`);
      onSaved(at);
    } catch (e) { setProblem(errorText(e)); setBusy(false); }
  };
  return (
    <Sheet title={person.name} onClose={onClose}>
      <Txt muted size={17}>{person.detail}</Txt>
      {!!person.at && <Txt bold color={t.amber}>Already checked in at {clock(person.at)}.</Txt>}
      {!!problem && <Txt accessibilityRole="alert" color={t.red}>{problem}</Txt>}
      {person.at ? <Button kind="danger" label="Undo check-in" busy={busy} onPress={() => save(false)} /> : <Button label="Check in" icon="checkmark" busy={busy} onPress={() => save(true)} />}
      <Button kind="plain" label={scanned ? 'Scan the next one' : 'Close'} disabled={busy} onPress={onClose} />
    </Sheet>
  );
}

function Scanner({ onScan, onClose }: { onScan: (text: string) => string | null; onClose: () => void }) {
  const [permission, ask] = useCameraPermissions();
  const [problem, setProblem] = useState('');
  const [torch, setTorch] = useState(false);
  const last = useRef({ text: '', at: 0 });
  const asked = useRef(false);
  useEffect(() => { if (permission && !permission.granted && permission.canAskAgain && !asked.current) { asked.current = true; ask(); } }, [permission, ask]);

  const scanned = (text: string) => {
    // The camera reports the same code many times a second.
    const now = Date.now();
    if (text === last.current.text && now - last.current.at < 2500) return;
    last.current = { text, at: now };
    setProblem(onScan(text) ?? '');
  };
  return (
    <Modal animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <SafeAreaProvider><SafeAreaView style={{ flex: 1, backgroundColor: '#000' }}>
        <Header title="Scan a code" onBack={onClose} right={permission?.granted ? <Press accessibilityLabel={torch ? 'Turn the light off' : 'Turn the light on'} onPress={() => setTorch(v => !v)} style={{ width: 48, alignItems: 'center', justifyContent: 'center' }}><Icon name={torch ? 'flash' : 'flash-outline'} color="#fff" /></Press> : undefined} />
        {!permission ? <Loading /> : !permission.granted ? (
          <View style={{ flex: 1, justifyContent: 'center', padding: 28, gap: 16 }}>
            <Txt color="#fff" size={18}>Turon Admin can't use the camera. Allow it, or go back and search by name.</Txt>
            <Button label={permission.canAskAgain ? 'Allow the camera' : 'Open the phone settings'} onPress={() => (permission.canAskAgain ? ask() : Linking.openSettings())} />
            <Button kind="plain" label="Search by name" onPress={onClose} />
          </View>
        ) : (
          <View style={{ flex: 1 }}>
            <CameraView style={StyleSheet.absoluteFill} facing="back" enableTorch={torch} barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={r => scanned(r.data)} onMountError={() => setProblem("The camera didn't start. Close other apps that use it, or search by name.")} />
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
              <View style={{ width: 250, height: 250, borderRadius: 24, borderWidth: 4, borderColor: '#F6A81C' }} />
            </View>
            <View style={{ backgroundColor: 'rgba(0,0,0,.75)', padding: 20 }}>
              <Txt accessibilityLiveRegion="polite" color="#fff" size={17} style={{ textAlign: 'center' }}>{problem || 'Point at the QR code on their badge or dashboard.'}</Txt>
            </View>
          </View>
        )}
      </SafeAreaView></SafeAreaProvider>
    </Modal>
  );
}
