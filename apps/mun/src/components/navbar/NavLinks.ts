import { usePastSeasons } from '@/content/seasons';
import { usePublicPages } from '@/hooks/usePublicPages';
import { useContent } from '@/content/store';

export const navLinks = [
  { name: 'Home', path: '/' },
  { name: 'About', path: '/about' },
  {
    name: 'Conference',
    path: '/committees',
    hasDropdown: true,
    dropdownItems: [
      { name: 'Updates', path: '/event-updates' },
      { name: 'Committees', path: '/committees' },
      { name: 'Schedule', path: '/schedule' },
      { name: 'Resources', path: '/resources' },
      { name: 'Awards', path: '/awards' },
    ]
  },
  // Season entries are filled in by useNavLinks() from Site content → Seasons.
  { name: 'Past Conferences', path: '/past-conferences', hasDropdown: true, dropdownItems: [] as { name: string; path: string }[] },
  { name: 'Contact', path: '/contact' },
  { name: 'Apply', path: '/register' },
];

/** Menu links, with the Past Conferences dropdown built from the season list. */
export function useNavLinks() {
  const seasons = usePastSeasons();
  const pages = usePublicPages();
  const { updates_items } = useContent('pages');
  // Pages that have nothing public yet stay out of the menu.
  const hidden = new Set<string>([
    ...(pages.schedule ? [] : ['/schedule']),
    ...(pages.awards ? [] : ['/awards']),
    ...(updates_items?.length ? [] : ['/event-updates']),
  ]);
  return navLinks
    .filter(link => !hidden.has(link.path))
    .map(link => (link.dropdownItems?.length ? { ...link, dropdownItems: link.dropdownItems.filter(i => !hidden.has(i.path)) } : link))
    .map(link =>
    link.name === 'Past Conferences'
      ? {
          ...link,
          dropdownItems: seasons
            .filter(s => s.show_in_menu !== false && s.route)
            .map(s => ({ name: s.menu_label || s.title, path: s.route })),
        }
      : link,
  );
}

export default navLinks;
