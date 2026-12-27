import { useContent } from '@/content/store';

/** Registration is open when switched on and the deadline (if any) hasn't passed. */
export function useDebateRegistrationOpen() {
  const d = useContent('debate');
  const deadline = d.registration_deadline ? new Date(d.registration_deadline) : null;
  const beforeDeadline = !deadline || isNaN(deadline.getTime()) || Date.now() < deadline.getTime();
  return { open: !!d.registration_open && beforeDeadline, deadline };
}
