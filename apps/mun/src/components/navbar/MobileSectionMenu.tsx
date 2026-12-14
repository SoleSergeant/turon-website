import { Menu } from 'lucide-react';

export default function MobileSectionMenu({ links, focusClass }: {
  links: { href: string; label: string }[];
  focusClass: string;
}) {
  return (
    <details
      className="relative md:hidden"
      onKeyDown={event => {
        if (event.key !== 'Escape' || !event.currentTarget.open) return;
        event.currentTarget.open = false;
        event.currentTarget.querySelector('summary')?.focus();
      }}
    >
      <summary className={`grid h-11 w-11 cursor-pointer list-none place-items-center rounded-lg [&::-webkit-details-marker]:hidden ${focusClass}`}>
        <Menu className="h-5 w-5" aria-hidden="true" />
        <span className="sr-only">Section menu</span>
      </summary>
      <nav aria-label="Sections" className="absolute right-0 top-full mt-2 max-h-[65vh] w-48 overflow-y-auto rounded-xl bg-white p-2 text-left shadow-lg ring-1 ring-slate-200">
        {links.map(link => (
          <a
            key={link.href}
            href={link.href}
            className={`flex min-h-11 items-center rounded-lg px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100 ${focusClass}`}
            onClick={event => { event.currentTarget.closest('details')!.open = false; }}
          >
            {link.label}
          </a>
        ))}
      </nav>
    </details>
  );
}
