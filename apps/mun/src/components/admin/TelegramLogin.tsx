import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, Loader2, LogOut } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { plainError } from '@/lib/plainError';
import { useToast } from '@/hooks/use-toast';
import { confirmAction } from '@/components/admin/ConfirmDialog';

/**
 * Admin → Telegram: log the TuronMUN account in for the server sender
 * (Edge Function telegram-login, owner only). The session is kept in
 * Supabase Vault and never comes back to the browser.
 */

interface LoginStatus {
  logged_in: boolean;
  account: string | null;
  step: 'code' | 'password' | null;
  phone: string | null;
  has_api: boolean;
}

async function call(body: Record<string, unknown>): Promise<LoginStatus & { error?: string; done?: boolean }> {
  const { data, error } = await supabase.functions.invoke('telegram-login', { body });
  if (error) {
    let detail = error.message;
    try {
      const ctx = (error as { context?: Response }).context;
      if (ctx?.json) detail = (await ctx.json())?.error || detail;
    } catch { /* keep generic message */ }
    throw new Error(detail);
  }
  return data;
}

const input = 'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm';
const primary = 'inline-flex items-center justify-center gap-2 rounded-lg bg-panel-600 px-4 py-2 text-sm font-medium text-white hover:bg-panel-700 disabled:opacity-50';
const secondary = 'rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-50';

export default function TelegramLogin({ onChange }: { onChange: (loggedIn: boolean) => void }) {
  const { toast } = useToast();
  const [status, setStatus] = useState<LoginStatus | null>(null);
  const [failed, setFailed] = useState('');
  const [busy, setBusy] = useState(false);
  const [apiId, setApiId] = useState('');
  const [apiHash, setApiHash] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');

  const apply = useCallback((s: LoginStatus) => {
    setStatus(s);
    onChange(s.logged_in);
  }, [onChange]);

  const check = useCallback(() => {
    setFailed('');
    call({ action: 'status' }).then(apply).catch(e => setFailed(plainError(e.message)));
  }, [apply]);
  useEffect(check, [check]);

  const run = async (body: Record<string, unknown>, done?: string) => {
    setBusy(true);
    try {
      const s = await call(body);
      apply(s);
      setCode('');
      setPassword('');
      if (s.done || done) toast({ title: s.done ? `Logged in${s.account ? ` as ${s.account}` : ''}` : done! });
    } catch (e) {
      toast({ title: 'Telegram', description: (e as Error).message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    if (!(await confirmAction('Log the TuronMUN account out of the sender? Sending stops until someone logs in again.', { title: 'Log out', confirmLabel: 'Log out', danger: true }))) return;
    run({ action: 'logout' }, 'Logged out');
  };

  if (!status && failed) {
    return (
      <section className="rounded-xl border bg-white p-5 shadow-sm">
        <p className="font-semibold text-gray-900">Could not check the Telegram login</p>
        <p className="mb-3 mt-1 text-sm text-gray-600">{failed}</p>
        <button type="button" onClick={check} className={secondary}>Try again</button>
      </section>
    );
  }
  if (!status) {
    return <section className="flex justify-center rounded-xl border bg-white p-5 shadow-sm"><Loader2 className="h-5 w-5 animate-spin text-gray-400" /></section>;
  }

  if (status.logged_in) {
    return (
      <section className="flex flex-wrap items-center gap-3 rounded-xl border bg-white px-5 py-3 shadow-sm">
        <KeyRound className="h-4 w-4 text-gray-400" aria-hidden />
        <p className="min-w-0 flex-1 text-sm text-gray-700">Telegram login: <span className="font-medium text-gray-900">{status.account ?? 'logged in'}</span></p>
        <button type="button" onClick={logout} disabled={busy} className={`${secondary} inline-flex items-center gap-1.5 py-1.5`}>
          <LogOut className="h-4 w-4" /> Log out
        </button>
      </section>
    );
  }

  return (
    <section className="rounded-xl border bg-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold text-gray-900">Log in to Telegram</h2>
      <p className="mt-1 text-sm text-gray-600">
        Log in with the TuronMUN account once. The login is kept encrypted on the server and shows up in Telegram → Settings → Devices as "Turon admin sender".
      </p>

      {status.step === null && (
        <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={e => { e.preventDefault(); run({ action: 'start', api_id: apiId || undefined, api_hash: apiHash || undefined, phone }); }}>
          <p className="text-sm text-gray-600 sm:col-span-2">
            api_id and api_hash: sign in at{' '}
            <a href="https://my.telegram.org/apps" target="_blank" rel="noopener noreferrer" className="font-medium text-panel-700 underline">my.telegram.org</a>{' '}
            with the TuronMUN number → API development tools → create an app (any name, platform "Other").
          </p>
          <div>
            <label className="block text-sm font-medium text-gray-700" htmlFor="tg-api-id">api_id</label>
            <input id="tg-api-id" inputMode="numeric" autoComplete="off" value={apiId} onChange={e => setApiId(e.target.value.trim())}
              placeholder={status.has_api ? 'Saved (type to change)' : '1234567'} className={input} />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700" htmlFor="tg-api-hash">api_hash</label>
            <input id="tg-api-hash" autoComplete="off" spellCheck={false} value={apiHash} onChange={e => setApiHash(e.target.value.trim())}
              placeholder={status.has_api ? 'Saved (type to change)' : '32 letters and digits'} className={`${input} font-mono`} />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-gray-700" htmlFor="tg-phone">Phone number of the TuronMUN account</label>
            <input id="tg-phone" type="tel" autoComplete="off" value={phone} onChange={e => setPhone(e.target.value)} placeholder="+998901234567" className={input} />
          </div>
          <div className="sm:col-span-2">
            <button type="submit" disabled={busy || !phone.trim() || (!status.has_api && (!apiId || !apiHash))} className={primary}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Send code
            </button>
          </div>
        </form>
      )}

      {status.step === 'code' && (
        <form className="mt-4 space-y-3" onSubmit={e => { e.preventDefault(); run({ action: 'code', code }); }}>
          <label className="block text-sm font-medium text-gray-700" htmlFor="tg-code">
            Code Telegram sent to {status.phone ?? 'the account'} (look in the Telegram app, chat "Telegram")
          </label>
          <input id="tg-code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={e => setCode(e.target.value)} className={`${input} max-w-xs tracking-widest`} />
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy || !code.trim()} className={primary}>{busy && <Loader2 className="h-4 w-4 animate-spin" />} Log in</button>
            <button type="button" disabled={busy} onClick={() => run({ action: 'cancel' })} className={secondary}>Start again</button>
          </div>
        </form>
      )}

      {status.step === 'password' && (
        <form className="mt-4 space-y-3" onSubmit={e => { e.preventDefault(); run({ action: 'password', password }); }}>
          <label className="block text-sm font-medium text-gray-700" htmlFor="tg-password">2-step verification password of the TuronMUN account</label>
          <input id="tg-password" type="password" autoComplete="off" value={password} onChange={e => setPassword(e.target.value)} className={`${input} max-w-xs`} />
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy || !password} className={primary}>{busy && <Loader2 className="h-4 w-4 animate-spin" />} Log in</button>
            <button type="button" disabled={busy} onClick={() => run({ action: 'cancel' })} className={secondary}>Start again</button>
          </div>
        </form>
      )}
    </section>
  );
}
