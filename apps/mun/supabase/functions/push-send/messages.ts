// What each notification says: the project and how many. Never a name or anything from a form.
const count = (n: number, one: string, many: string) => (n === 1 ? `1 new ${one}` : `${n} new ${many}`);

const TEXT: Record<string, { title: string; body: (n: number) => string; url: string }> = {
  mun_delegates: { title: 'TuronMUN', body: n => count(n, 'delegate application', 'delegate applications'), url: '/delegates' },
  mun_chairs: { title: 'TuronMUN', body: n => count(n, 'chair application', 'chair applications'), url: '/chairs' },
  mun_volunteers: { title: 'TuronMUN', body: n => count(n, 'volunteer application', 'volunteer applications'), url: '/volunteers' },
  mun_messages: { title: 'TuronMUN', body: n => count(n, 'contact message', 'contact messages'), url: '/messages' },
  debate: { title: 'Turon Debate', body: n => count(n, 'registration', 'registrations'), url: '/debate' },
  vibe: { title: 'Vibe Turon', body: n => count(n, 'application', 'applications'), url: '/vibe/applications' },
  research: { title: 'Turon Research', body: n => count(n, 'application', 'applications'), url: '/research/applications' },
  team: { title: 'Turon team', body: n => count(n, 'application to join', 'applications to join'), url: 'https://team.turon.one/admin' },
  media: { title: 'Turon media', body: n => count(n, 'piece of work to review', 'pieces of work to review'), url: '/media-tasks' },
  telegram: { title: 'Telegram sender stopped', body: () => 'Open Telegram in the admin to see why and switch it on again.', url: '/telegram' },
};

export function message(topic: string, n: number): string | null {
  const t = TEXT[topic];
  return t ? JSON.stringify({ title: t.title, body: t.body(n), url: t.url, tag: topic }) : null;
}
