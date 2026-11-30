import { PageHeader, Panel } from '@/components/desk/Desk';
import React, { useState, useEffect } from 'react';
import { Lock, Save, Eye, EyeOff, Loader2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';

export default function Settings() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [showPassword, setShowPassword] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  useEffect(() => {
    if (user) {
      setFullName((user.user_metadata as any)?.full_name || '');
      setEmail(user.email || '');
    }
  }, [user]);

  const handleSaveProfile = async () => {
    if (!fullName.trim()) {
      toast({ title: 'Name required', variant: 'destructive' });
      return;
    }
    setSavingProfile(true);
    try {
      const { error } = await supabase.auth.updateUser({
        data: { full_name: fullName.trim() },
      });
      if (error) throw error;
      toast({ title: 'Profile updated', description: 'Your name has been saved.' });
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async () => {
    if (!newPassword || newPassword.length < 8) {
      toast({ title: 'Password too short', description: 'Minimum 8 characters.', variant: 'destructive' });
      return;
    }
    if (newPassword !== confirmPassword) {
      toast({ title: 'Passwords do not match', variant: 'destructive' });
      return;
    }
    setSavingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast({ title: 'Password changed', description: 'Your password has been updated.' });
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' });
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <>
      <PageHeader title="Settings" lede="Your name and how you sign in." />
      <div className="max-w-2xl space-y-5">
        <Panel title="Profile" id="profile-title">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="settings-name" className="desk-label">Full name</label>
              <input id="settings-name" type="text" value={fullName} onChange={e => setFullName(e.target.value)} className="desk-input mt-1" autoComplete="name" />
            </div>
            <div>
              <label htmlFor="settings-email" className="desk-label">Email</label>
              <input id="settings-email" type="email" value={email} disabled className="desk-input mt-1 cursor-not-allowed bg-desk-paper text-desk-muted" />
              <p className="mt-1 text-xs text-desk-muted">Your sign-in email can't be changed here.</p>
            </div>
          </div>
          <button onClick={handleSaveProfile} disabled={savingProfile} className="desk-btn-primary mt-5">
            {savingProfile ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />} Save name
          </button>
        </Panel>

        <Panel title="Password" id="password-title">
          <p className="text-sm text-desk-muted">If you signed in with Google, you may not have a password yet. Set one here to sign in with your email too.</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="settings-password" className="desk-label">New password</label>
              <div className="relative mt-1">
                <input id="settings-password" type={showPassword ? 'text' : 'password'} value={newPassword} onChange={e => setNewPassword(e.target.value)}
                  placeholder="At least 8 characters" autoComplete="new-password" className="desk-input pr-10" />
                <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1 top-1/2 -translate-y-1/2 desk-icon-btn">
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div>
              <label htmlFor="settings-confirm" className="desk-label">Repeat it</label>
              <input id="settings-confirm" type={showPassword ? 'text' : 'password'} value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)}
                autoComplete="new-password" className="desk-input mt-1" />
            </div>
          </div>
          <button onClick={handleChangePassword} disabled={savingPassword || !newPassword || !confirmPassword} className="desk-btn-primary mt-5">
            {savingPassword ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Lock className="h-4 w-4" aria-hidden />} Change password
          </button>
        </Panel>
      </div>
    </>
  );
}
