// Colours and the few parts every screen uses.
import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator, Linking, Modal, Platform, Pressable, StyleSheet, Text as RNText, ToastAndroid, useColorScheme, View,
  type PressableProps, type StyleProp, type TextProps, type ViewStyle,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView, initialWindowMetrics } from 'react-native-safe-area-context';
import type { TodayProject } from '@/lib/adminToday';

const light = {
  bg: '#F3F6FB', card: '#FFFFFF', ink: '#0D1E4A', muted: '#42557E', line: '#D9E1EF', soft: '#E6ECF7',
  brand: '#013399', onBrand: '#FFFFFF', link: '#013399', red: '#B42318', redBg: '#FDECEA', amber: '#8A5A00', amberBg: '#FFF4DC',
  green: '#1B7A3D', greenBg: '#E3F5E9', orange: '#B4470F',
};
const dark: typeof light = {
  bg: '#0B1226', card: '#141D37', ink: '#EEF2FB', muted: '#A9B6D3', line: '#2A3658', soft: '#1E2A4C',
  brand: '#2F62D9', onBrand: '#FFFFFF', link: '#9DB9FF', red: '#FF9A8F', redBg: '#3A1B1F', amber: '#F9C35B', amberBg: '#35290F',
  green: '#7FD79C', greenBg: '#12331F', orange: '#FFB37F',
};
export const useTheme = () => (useColorScheme() === 'dark' ? dark : light);
export type Theme = typeof light;

export const PROJECT_DOT: Record<TodayProject, string> = { mun: '#F6A81C', debate: '#D6336C', vibe: '#7C5CE0', research: '#1296AC', team: '#3D6BD6' };

export function Txt({ style, muted, size = 16, bold, color, ...rest }: TextProps & { muted?: boolean; size?: number; bold?: boolean; color?: string }) {
  const t = useTheme();
  return <RNText {...rest} style={[{ color: color ?? (muted ? t.muted : t.ink), fontSize: size, lineHeight: Math.round(size * 1.4), fontWeight: bold ? '600' : '400' }, style]} />;
}

export type IconName = React.ComponentProps<typeof Ionicons>['name'];
export const Icon = ({ name, size = 22, color }: { name: IconName; size?: number; color?: string }) => {
  const t = useTheme();
  return <Ionicons name={name} size={size} color={color ?? t.muted} accessible={false} />;
};

export function Press({ style, children, ...rest }: Omit<PressableProps, 'style' | 'children'> & { style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="button" android_ripple={{ color: t.line }} {...rest}
      style={({ pressed }) => [{ minHeight: 48, overflow: 'hidden' }, style, pressed && Platform.OS !== 'android' && { opacity: 0.7 }, rest.disabled && { opacity: 0.55 }]}>
      {children}
    </Pressable>
  );
}

export function Button({ label, onPress, kind = 'main', busy, disabled, icon, style }: {
  label: string; onPress: () => void; kind?: 'main' | 'plain' | 'danger'; busy?: boolean; disabled?: boolean; icon?: IconName; style?: StyleProp<ViewStyle>;
}) {
  const t = useTheme();
  const fg = kind === 'main' ? t.onBrand : kind === 'danger' ? t.red : t.ink;
  return (
    <Press onPress={onPress} accessibilityLabel={label} disabled={busy || disabled} aria-busy={busy} aria-disabled={busy || disabled}
      style={[{ flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 12, paddingHorizontal: 18, minHeight: 50 },
        kind === 'main' ? { backgroundColor: t.brand } : { backgroundColor: t.card, borderWidth: 1, borderColor: t.line }, style]}>
      {busy ? <ActivityIndicator color={fg} /> : icon ? <Icon name={icon} size={20} color={fg} /> : null}
      <Txt bold color={fg}>{label}</Txt>
    </Press>
  );
}

export const Card = ({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) => {
  const t = useTheme();
  return <View style={[{ backgroundColor: t.card, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: t.line, overflow: 'hidden' }, style]}>{children}</View>;
};

/** Screen title on the blue bar, with an optional way back. */
export function Header({ title, sub, onBack, right }: { title: string; sub?: string; onBack?: () => void; right?: React.ReactNode }) {
  return (
    <View style={{ backgroundColor: '#013399', flexDirection: 'row', alignItems: 'center', minHeight: 64, paddingLeft: onBack ? 4 : 18, paddingRight: 8 }}>
      {onBack && <Press onPress={onBack} accessibilityLabel="Back" style={{ width: 48, alignItems: 'center', justifyContent: 'center' }}><Icon name="arrow-back" size={24} color="#fff" /></Press>}
      <View style={{ flex: 1, paddingVertical: 8 }}>
        <Txt accessibilityRole="header" bold size={20} color="#fff" numberOfLines={1}>{title}</Txt>
        {!!sub && <Txt size={13} color="#D5E0FA" numberOfLines={1}>{sub}</Txt>}
      </View>
      {right}
    </View>
  );
}

export const Loading = () => { const t = useTheme(); return <View style={{ padding: 48 }}><ActivityIndicator size="large" color={t.link} accessibilityLabel="Loading" /></View>; };

export function Failed({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <View style={{ padding: 28, gap: 16, alignItems: 'center' }}>
      <Icon name="cloud-offline-outline" size={40} />
      <Txt accessibilityRole="alert" style={{ textAlign: 'center' }}>{errorText(error)}</Txt>
      <Button label="Try again" onPress={retry} />
    </View>
  );
}

export const Empty = ({ children }: { children: string }) => <Txt muted style={{ textAlign: 'center', padding: 32 }}>{children}</Txt>;

/** What went wrong, in words. A missing connection says so. */
export function errorText(e: unknown): string {
  const m = (e as { message?: string })?.message || (typeof e === 'string' ? e : '');
  if (/network request failed|failed to fetch|fetch failed|networkerror/i.test(m)) return 'No internet connection. Check it and try again.';
  return m || 'Something went wrong. Please try again.';
}

// ── Short messages at the bottom ───────────────────────────────────────
let showWeb: ((m: string) => void) | null = null;
export function toast(message: string) {
  if (Platform.OS === 'android') ToastAndroid.show(message, ToastAndroid.LONG);
  else showWeb?.(message);
}
export function ToastHost() {
  const [m, setM] = useState('');
  useEffect(() => { showWeb = setM; return () => { showWeb = null; }; }, []);
  useEffect(() => { if (!m) return; const id = setTimeout(() => setM(''), 3500); return () => clearTimeout(id); }, [m]);
  return m ? <View style={{ position: 'absolute', bottom: 90, left: 20, right: 20, alignItems: 'center', pointerEvents: 'none' }}><View style={{ backgroundColor: '#222', borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10 }}><Txt color="#fff" size={14}>{m}</Txt></View></View> : null;
}

/** A panel from the bottom: a short question or choice. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <SafeAreaProvider initialMetrics={initialWindowMetrics} style={{ justifyContent: 'flex-end' }}>
        <Pressable accessibilityLabel="Close" onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,10,40,.5)' }]} />
        <SafeAreaView edges={['bottom']} style={{ backgroundColor: t.card, borderTopLeftRadius: 20, borderTopRightRadius: 20 }}>
            <View style={{ padding: 20, gap: 14 }}>
              <Txt accessibilityRole="header" bold size={19}>{title}</Txt>
              {children}
            </View>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

/** One choice of several, as rows with a tick. */
export function Choice<T extends string>({ value, options, onChange }: { value: T | null; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const t = useTheme();
  return (
    <View>
      {options.map(o => (
        <Press key={o.value} onPress={() => onChange(o.value)} accessibilityRole="radio" aria-checked={o.value === value}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.line }}>
          <Icon name={o.value === value ? 'radio-button-on' : 'radio-button-off'} color={o.value === value ? t.link : t.muted} />
          <Txt style={{ flex: 1 }}>{o.label}</Txt>
        </Press>
      ))}
    </View>
  );
}

export const openUrl = (url: string) => Linking.openURL(url).catch(() => toast("Couldn't open it on this phone."));
export const ADMIN = 'https://admin.turon.one';
export const day = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
export const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
