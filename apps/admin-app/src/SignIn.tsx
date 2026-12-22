import * as WebBrowser from 'expo-web-browser';
import React, { useState } from 'react';
import { Image, KeyboardAvoidingView, ScrollView, TextInput, View, type TextInputProps } from 'react-native';
import { useSession } from './session';
import { supabase } from './supabase';
import { Button, errorText, openUrl, Txt, useTheme } from './ui';

export function Field({ label, ...rest }: TextInputProps & { label: string }) {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Txt size={14} bold>{label}</Txt>
      <TextInput accessibilityLabel={label} placeholderTextColor={t.muted} {...rest}
        style={{ minHeight: 50, borderWidth: 1, borderColor: t.line, borderRadius: 12, backgroundColor: t.card, color: t.ink, fontSize: 17, paddingHorizontal: 14 }} />
    </View>
  );
}

const Shell = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24 }}>
      <View style={{ width: '100%', maxWidth: 420, alignSelf: 'center', gap: 18 }}>
        <Image source={require('../assets/icon.png')} style={{ width: 72, height: 72, borderRadius: 18 }} accessibilityIgnoresInvertColors />
        <Txt accessibilityRole="header" bold size={26}>{title}</Txt>
        {children}
      </View>
    </ScrollView>
  </KeyboardAvoidingView>
);
const Problem = ({ text }: { text: string }) => { const t = useTheme(); return text ? <Txt accessibilityRole="alert" color={t.red} size={15}>{text}</Txt> : null; };

export function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'' | 'password' | 'google'>('');
  const [problem, setProblem] = useState('');

  const run = async (kind: 'password' | 'google', f: () => Promise<void>) => {
    setBusy(kind); setProblem('');
    try { await f(); } catch (e) { setProblem(errorText(e)); } finally { setBusy(''); }
  };
  const withPassword = () => run('password', async () => {
    if (!email.trim() || !password) throw new Error('Enter your email and password.');
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw /invalid login/i.test(error.message) ? new Error("The email or password isn't right. If you use Google on the website, continue with Google here too.") : error;
  });
  const withGoogle = () => run('google', async () => {
    const back = 'turonadmin://auth';
    const { data, error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: back, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } } });
    if (error) throw error;
    const result = await WebBrowser.openAuthSessionAsync(data.url, back);
    if (result.type !== 'success') return; // closed by the person
    const params = new URL(result.url).searchParams;
    const code = params.get('code');
    if (!code) throw new Error(params.get('error_description') || 'Google sign-in did not finish. Please try again.');
    const done = await supabase.auth.exchangeCodeForSession(code);
    if (done.error) throw done.error;
  });

  return (
    <Shell title="Turon Admin">
      <Txt muted>Sign in with the account you use on admin.turon.one.</Txt>
      <Button kind="plain" icon="logo-google" label="Continue with Google" busy={busy === 'google'} disabled={!!busy} onPress={withGoogle} />
      <Txt muted size={14} style={{ textAlign: 'center' }}>or with your email</Txt>
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" autoCorrect={false} />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" onSubmitEditing={withPassword} returnKeyType="go" />
      <Problem text={problem} />
      <Button label="Sign in" busy={busy === 'password'} disabled={!!busy} onPress={withPassword} />
      <Button kind="plain" label="Forgot your password?" onPress={() => openUrl('https://mun.turon.one/reset-password')} />
    </Shell>
  );
}

export function Code({ factorId }: { factorId: string }) {
  const { refresh, signOut } = useSession();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const send = async () => {
    setBusy(true); setProblem('');
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: code.replace(/\s/g, '') });
    if (error) { setProblem(/invalid|expired/i.test(error.message) ? "That code isn't right. Wait for a new one and try again." : errorText(error)); setCode(''); } else await refresh();
    setBusy(false);
  };
  return (
    <Shell title="Enter your code">
      <Txt muted>Open your authenticator app and type the 6-digit code for Turon Admin.</Txt>
      <Field label="Code" value={code} onChangeText={setCode} keyboardType="number-pad" autoComplete="one-time-code" maxLength={7} autoFocus onSubmitEditing={send} />
      <Problem text={problem} />
      <Button label="Continue" busy={busy} disabled={code.replace(/\s/g, '').length < 6} onPress={send} />
      <Button kind="plain" label="Use another account" onPress={signOut} />
    </Shell>
  );
}

export function NoAccess({ email }: { email: string }) {
  const { refresh, signOut } = useSession();
  return (
    <Shell title="No admin access">
      <Txt>{email} isn't an admin account. Ask an Owner to add this email, or sign in with another one.</Txt>
      <Button label="Check again" onPress={refresh} />
      <Button kind="plain" label="Use another account" onPress={signOut} />
    </Shell>
  );
}
