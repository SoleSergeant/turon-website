import { useState } from 'react';
import { useToast } from './use-toast';
import { supabase } from '@/integrations/supabase/client';
import { fieldProblems } from '@/lib/requiredFields';

export type ContactField = 'fullName' | 'email' | 'subject' | 'message';
const FIELDS: { name: ContactField; label: string; type?: string }[] = [
  { name: 'fullName', label: 'Your name' }, { name: 'email', label: 'Email', type: 'email' },
  { name: 'subject', label: 'Subject' }, { name: 'message', label: 'Message' },
];
const EMPTY = { fullName: '', email: '', subject: '', message: '', website: '' };

export const useContactForm = () => {
  const [formData, setFormData] = useState(EMPTY);
  const [tried, setTried] = useState(false);
  const [sent, setSent] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { toast } = useToast();
  const missing = fieldProblems(FIELDS, formData);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };
  const finish = () => { setFormData(EMPTY); setTried(false); setSent(true); };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const first = Object.keys(missing)[0];
    if (first) {
      setTried(true);
      e.currentTarget.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      return;
    }
    if (formData.website) { finish(); return; } // a bot: say yes, save nothing
    setIsSubmitting(true);
    try {
      // No .select(): visitors may insert but not read, so asking for the row back is refused.
      const { error } = await supabase.from('contact_messages').insert({
        full_name: formData.fullName.trim(), email: formData.email.trim(), phone: null,
        subject: formData.subject.trim(), message: formData.message.trim(), is_read: false,
      });
      if (!error) { finish(); return; }
      // The database's own limits: too many messages (P0001), or a field too long / a bad email (23514).
      toast({
        title: error.code === 'P0001' ? 'Please wait a little' : 'Your message was not sent',
        description: error.code === 'P0001' ? error.message
          : error.code === '23514' ? 'Please check your email address, and keep the message under 5,000 characters.'
          : 'Please try again, or write to us on Telegram.',
        variant: 'destructive',
      });
    } catch {
      toast({ title: 'Your message was not sent', description: 'Please check your connection and try again.', variant: 'destructive' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return { formData, problems: tried ? missing : {}, isSubmitting, sent, handleChange, handleSubmit, writeAnother: () => setSent(false) };
};
