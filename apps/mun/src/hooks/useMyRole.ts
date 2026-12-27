import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

/**
 * The signed-in person's role in `admin_users`; 'delegate' for everyone else, and until it is known.
 * The menus open the admin or chair site with it. Asked once per person every five minutes,
 * however many menus and pages use it.
 */
export function useMyRole(email?: string | null): string {
  const { data } = useQuery({
    queryKey: ['my-role', email],
    enabled: !!email,
    staleTime: 5 * 60 * 1000,
    refetchOnMount: true,
    queryFn: async () => {
      const { data, error } = await supabase.from('admin_users').select('role').eq('email', email!).maybeSingle();
      if (error) throw error;
      return data?.role || 'delegate';
    },
  });
  return data ?? 'delegate';
}
