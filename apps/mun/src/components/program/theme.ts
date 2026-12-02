/**
 * Class sets for the public apply pages, so one flow (ProgramApply) can wear
 * the Vibe Turon look (navy slabs, violet edge) or the Turon Research look
 * (navy + teal, apps/research/assets/research.css).
 */
export interface ApplyTheme {
  card: string;
  panel: string;
  heading: string;
  body: string;
  muted: string;
  label: string;
  input: string;
  primary: string;
  secondary: string;
  link: string;
  danger: string;
  focus: string;
  accentText: string;
  rule: string;
  error: string;
  tabOn: string;
  tabOff: string;
  code: string;
}

const vibeFocus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vibe-violet focus-visible:ring-offset-2 focus-visible:ring-offset-white';

export const VIBE_THEME: ApplyTheme = {
  card: 'rounded-2xl border-2 border-vibe-navy bg-white p-5 shadow-[5px_5px_0_0_#6741D9] sm:p-7',
  panel: 'rounded-xl bg-vibe-violet-50 p-4',
  heading: 'font-vibe font-extrabold tracking-[-0.03em] text-vibe-navy-900',
  body: 'text-vibe-navy-900',
  muted: 'text-vibe-navy-800/75',
  label: 'mb-1 block font-medium text-vibe-navy-800',
  input: 'w-full rounded-lg border border-vibe-navy/25 bg-white px-3 py-2.5 text-base text-vibe-navy-900 placeholder:text-vibe-navy-800/40 focus:border-vibe-violet focus:outline-none focus:ring-2 focus:ring-vibe-violet/30',
  primary: `inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-xl bg-vibe-navy px-6 py-3 text-base font-semibold text-white shadow-[4px_4px_0_0_#6741D9] transition-[transform,box-shadow,background-color] duration-150 hover:bg-vibe-navy-800 active:translate-x-[4px] active:translate-y-[4px] active:shadow-none disabled:opacity-60 motion-reduce:transition-none ${vibeFocus}`,
  secondary: `inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-xl border-2 border-vibe-navy bg-white px-5 py-2.5 text-base font-semibold text-vibe-navy transition-colors hover:bg-vibe-navy-50 disabled:opacity-60 ${vibeFocus}`,
  link: `rounded text-vibe-violet-700 hover:underline ${vibeFocus}`,
  danger: `rounded text-sm font-medium text-red-700 hover:underline ${vibeFocus}`,
  focus: vibeFocus,
  accentText: 'text-vibe-violet',
  rule: 'bg-vibe-navy/15',
  error: 'rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700',
  tabOn: 'bg-vibe-navy text-white',
  tabOff: 'bg-white text-vibe-navy-800 hover:bg-vibe-violet-50',
  code: 'font-vibe text-2xl font-extrabold tracking-[0.2em] text-vibe-navy-900',
};

const researchFocus = 'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#0B7285] focus-visible:ring-offset-2 focus-visible:ring-offset-white';

export const RESEARCH_THEME: ApplyTheme = {
  card: 'rounded-[20px] bg-white p-5 shadow-sm ring-1 ring-[#CBD5EA] sm:p-7',
  panel: 'rounded-xl bg-[#E3F4F6] p-4',
  heading: 'font-vibe font-bold tracking-[-0.03em] text-[#013399]',
  body: 'text-[#0D1E4A]',
  muted: 'text-[#42557E]',
  label: 'mb-1 block font-medium text-[#0D1E4A]',
  input: 'w-full rounded-xl border border-[#CBD5EA] bg-white px-3 py-2.5 text-base text-[#0D1E4A] placeholder:text-[#42557E]/60 focus:border-[#0B7285] focus:outline-none focus:ring-2 focus:ring-[#0B7285]/25',
  primary: `inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[14px] bg-[#0B7285] px-6 py-3 text-base font-semibold text-white transition-colors hover:bg-[#095F6F] disabled:opacity-60 ${researchFocus}`,
  secondary: `inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[14px] border-[1.5px] border-[#CBD5EA] bg-white px-5 py-2.5 text-base font-semibold text-[#013399] transition-colors hover:border-[#013399] disabled:opacity-60 ${researchFocus}`,
  link: `rounded text-[#0B7285] hover:underline ${researchFocus}`,
  danger: `rounded text-sm font-medium text-red-700 hover:underline ${researchFocus}`,
  focus: researchFocus,
  accentText: 'text-[#0B7285]',
  rule: 'bg-[#CBD5EA]',
  error: 'rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700',
  tabOn: 'bg-[#013399] text-white',
  tabOff: 'bg-white text-[#013399] hover:bg-[#E3F4F6]',
  code: 'font-vibe text-2xl font-bold tracking-[0.2em] text-[#013399]',
};

const teamFocus = 'focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-[#F6A81C] focus-visible:ring-offset-2 focus-visible:ring-offset-white';

/** team.turon.one: the turon.one hub look (Turon blue, gold accent). */
export const TEAM_THEME: ApplyTheme = {
  card: 'rounded-[20px] bg-white p-5 shadow-sm ring-1 ring-[#D5DEEE] sm:p-7',
  panel: 'rounded-xl bg-[#FFF4DF] p-4',
  heading: 'font-vibe font-bold tracking-[-0.03em] text-[#013399]',
  body: 'text-[#0D1E4A]',
  muted: 'text-[#42557E]',
  label: 'mb-1 block font-medium text-[#0D1E4A]',
  input: 'w-full rounded-xl border border-[#D5DEEE] bg-white px-3 py-2.5 text-base text-[#0D1E4A] placeholder:text-[#42557E]/60 focus:border-[#013399] focus:outline-none focus:ring-2 focus:ring-[#013399]/20',
  primary: `inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-[#013399] px-6 py-3 text-base font-semibold text-white transition-colors hover:bg-[#001644] disabled:opacity-60 ${teamFocus}`,
  secondary: `inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full border-[1.5px] border-[#D5DEEE] bg-white px-5 py-2.5 text-base font-semibold text-[#013399] transition-colors hover:border-[#013399] disabled:opacity-60 ${teamFocus}`,
  link: `rounded text-[#013399] underline-offset-2 hover:underline ${teamFocus}`,
  danger: `rounded text-sm font-medium text-red-700 hover:underline ${teamFocus}`,
  focus: teamFocus,
  accentText: 'text-[#8A5A00]',
  rule: 'bg-[#D5DEEE]',
  error: 'rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700',
  tabOn: 'bg-[#013399] text-white',
  tabOff: 'bg-white text-[#013399] hover:bg-[#F3F6FB]',
  code: 'font-vibe text-2xl font-bold tracking-[0.2em] text-[#013399]',
};
