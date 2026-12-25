import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import ProgramSignIn from '@/components/program/ProgramSignIn';
import { useAuth } from '@/hooks/useAuth';
import { errorMessage } from '@/lib/program';
import { mySchool, pictureUrls } from '@/lib/research';
import type { School } from '@/lib/researchSchool';
import { Failed, Loading, PAPER_THEME, Paper, Row, type Inside } from './Paper';
import { useResearchPaths } from './paths';

export function useInside(): Inside {
  const { me, files } = useResearchPaths();
  return [{ path: me, label: 'My paper' }, { path: files, label: 'Sessions and files' }];
}

/** A page for someone in the School: signs in, loads, and says so when there is no place. */
export function SchoolPage({ title, returnTo, children }: { title: string; returnTo: string; children: (school: School, set: (s: School) => void) => React.ReactNode }) {
  const { user, loading } = useAuth();
  const { me } = useResearchPaths();
  const inside = useInside();
  const [school, setSchool] = useState<School | null | undefined>();
  const [error, setError] = useState<string | null>(null);
  const userId = user?.id;
  const load = useCallback(async () => {
    setError(null);
    try { setSchool(await mySchool()); } catch (err) { setError(errorMessage(err)); }
  }, []);
  useEffect(() => { setSchool(undefined); if (userId) void load(); }, [userId, load]);
  let body: React.ReactNode;
  if (loading) body = <Loading />;
  else if (!user) body = <Row><h1 className="sm">{title}</h1><div className="top14"><ProgramSignIn t={PAPER_THEME} returnTo={returnTo} title="Sign in" intro="Use the account you applied with." /></div></Row>;
  else if (error) body = <Failed message={error} retry={load} />;
  else if (school === undefined) body = <Loading />;
  else if (!school) body = <Row><h1 className="sm">This page is for students in the School</h1><div className="bs"><Link className="b" to={me}>Go to my page</Link></div></Row>;
  else body = children(school, setSchool);
  return <Paper title={title} signedIn={!!user} noindex inside={school ? inside : undefined}>{body}</Paper>;
}

/** Links to private pictures, by path. */
export function usePictures(paths: string[]) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const key = paths.join('|');
  useEffect(() => {
    let on = true;
    const want = key ? key.split('|') : [];
    if (want.length) pictureUrls(want).then(u => { if (on) setUrls(x => ({ ...x, ...u })); }, () => { /* the picture's description stays */ });
    return () => { on = false; };
  }, [key]);
  return urls;
}
export function Pictures({ paths, alt }: { paths: string[]; alt: string }) {
  const urls = usePictures(paths);
  return <>{paths.map((p, i) => <figure className="fig" key={p}>{urls[p] ? <img src={urls[p]} alt={`${alt} ${i + 1}`} /> : <span className="wait">Loading the picture…</span>}</figure>)}</>;
}
