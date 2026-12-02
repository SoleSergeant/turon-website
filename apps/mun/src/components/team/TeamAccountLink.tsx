import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { UserRound } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { fetchMyRecord } from '@/lib/teamRecordApi';
import { photoStyle } from '@/lib/teamPhoto';
import type { TeamRecord } from '@/lib/teamRecord';
import { initials } from './teamGroups';
import { teamFocusDark } from './TeamShell';

/**
 * The signed-in person's team record, if their email is on the Team list.
 * Shares its cache with the dashboard. `null` = not signed in, or not on the list.
 */
export function useMyTeamRecord(): TeamRecord | null {
  const { user } = useAuth();
  const { data } = useQuery({
    queryKey: ['my-service-record', user?.id],
    queryFn: fetchMyRecord,
    enabled: !!user,
    staleTime: 60_000,
    retry: false,
  });
  if (!user || !data?.length) return null;
  // Someone listed twice: the current entry first.
  return data.find(r => !r.is_past) ?? data[0];
}

/**
 * Header link on team.turon.one (on the blue header).
 * Members on the list: "My record" with their photo. Everyone else: "Member sign-in"
 * ("Sign in" on phones), which opens the dashboard and its sign-in form.
 */
export function TeamAccountLink({ record }: { record: TeamRecord | null }) {
  if (record) {
    return (
      <Link
        to="/dashboard"
        className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-full border-[1.5px] border-white/35 py-1 pl-1.5 pr-4 text-[15px] font-semibold text-white transition-colors hover:border-white/70 ${teamFocusDark}`}
      >
        <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-[#F6A81C] text-[13px] font-bold text-[#001644]">
          {record.photo_url
            ? <img src={record.photo_url} alt="" className="h-full w-full object-cover" style={photoStyle({ photo_x: record.photo_x ?? 50, photo_y: record.photo_y ?? 50, photo_zoom: record.photo_zoom ?? 1 })} />
            : initials(record.name)}
        </span>
        My record
      </Link>
    );
  }
  return (
    <Link
      to="/dashboard"
      className={`inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-md px-1 text-[15px] font-semibold text-white underline decoration-white/45 underline-offset-4 hover:decoration-white ${teamFocusDark}`}
    >
      <UserRound className="h-[18px] w-[18px]" aria-hidden />
      <span className="sm:hidden">Sign in</span>
      <span className="hidden sm:inline">Member sign-in</span>
    </Link>
  );
}
