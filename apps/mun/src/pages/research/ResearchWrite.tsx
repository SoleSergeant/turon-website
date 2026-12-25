import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { errorMessage } from '@/lib/program';
import { mySchool, savePart, uploadPicture } from '@/lib/research';
import { canWrite, firstName, leadOf, partInfo, partOf, sourceCount, type PartInfo, type School } from '@/lib/researchSchool';
import { wordCount } from '@/lib/researchForm';
import { Note, Now, Row } from './Paper';
import { Margin } from './SchoolHome';
import { Pictures, SchoolPage } from './useSchool';
import { useResearchPaths } from './paths';

/** /me/write/PART: one part of the team's paper. Saved while typing; a copy stays on the device until the site has it. */
export default function ResearchWrite() {
  const { part = '' } = useParams();
  const { write, me } = useResearchPaths();
  const info = partInfo(part);
  return (
    <SchoolPage title={info?.title ?? 'My paper'} returnTo={write(part)}>
      {(school, set) => !info || !school.team
        ? <Row><h1 className="sm">{info ? 'You don’t have a team yet' : 'This part doesn’t exist'}</h1><div className="bs"><Link className="b" to={me}>Back to my page</Link></div></Row>
        : <Editor key={info.id} info={info} school={school} setSchool={set} />}
    </SchoolPage>
  );
}

interface Text { body: string; images: string[] }
interface Backup extends Text { version: number }
type Saving = 'saved' | 'saving' | 'waiting' | 'conflict';
const same = (a: Text, b: Text) => a.body === b.body && a.images.join() === b.images.join();

function Editor({ info, school, setSchool }: { info: PartInfo; school: School; setSchool: (s: School) => void }) {
  const { me } = useResearchPaths();
  const navigate = useNavigate();
  const team = school.team!;
  const p = partOf(team, info.id);
  const lead = leadOf(team, info.id);
  const over = !school.is_current || school.week > 8;
  const may = canWrite(team, info.id) && !over;
  const key = `turon:paper:${team.id}:${info.id}`;

  // Text this device kept because it never reached the site.
  const [kept] = useState<Backup | null>(() => { try { const b = JSON.parse(localStorage.getItem(key) ?? 'null') as Backup | null; return b && !same(b, p) ? b : null; } catch { return null; } });
  const [text, setText] = useState<Text>(may && kept ? { body: kept.body, images: kept.images } : { body: p.body, images: p.images });
  const [state, setState] = useState<Saving>(may && kept ? (kept.version === p.version ? 'waiting' : 'conflict') : 'saved');
  const [open, setOpen] = useState(p.status === 'draft' || p.status === 'changes' || !!kept);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<'send' | 'picture' | null>(null);
  const now = useRef(text);
  const version = useRef(kept ? kept.version : p.version);
  const stored = useRef<Text>({ body: p.body, images: p.images });
  const blocked = useRef(state === 'conflict');
  const chain = useRef<Promise<boolean>>(Promise.resolve(true));

  const backup = useCallback((t: Text) => { try { localStorage.setItem(key, JSON.stringify({ ...t, version: version.current })); } catch { /* storage is off: the site still saves */ } }, [key]);
  const forget = useCallback(() => { try { localStorage.removeItem(key); } catch { /* same */ } }, [key]);

  /** Saves run one after another, each with the newest text. */
  const save = useCallback((send = false) => {
    chain.current = chain.current.then(async () => {
      const t = now.current;
      if (blocked.current || (!send && same(t, stored.current))) return !blocked.current;
      setState('saving');
      try {
        const s = await savePart({ part: info.id, ...t, version: version.current, send });
        version.current = partOf(s.team!, info.id).version;
        stored.current = t;
        if (same(now.current, t)) { forget(); setState('saved'); } else { backup(now.current); setState('waiting'); }
        setProblem(null);
        if (send) setSchool(s);
        return true;
      } catch (err) {
        const message = errorMessage(err);
        if (message.startsWith('This part changed')) {
          blocked.current = true; setState('conflict');
          await mySchool().then(s => { if (s) setSchool(s); }, () => undefined);
        } else { setState('waiting'); setProblem(message); }
        return false;
      }
    });
    return chain.current;
  }, [backup, forget, info.id, setSchool]);

  const change = (t: Text) => { now.current = t; setText(t); backup(t); if (!blocked.current) setState('waiting'); };
  // A second and a half after the last key; then every ten seconds while it hasn't worked.
  useEffect(() => {
    if (state !== 'waiting') return;
    const id = window.setTimeout(() => void save(), problem ? 10_000 : 1500);
    const online = () => void save();
    window.addEventListener('online', online);
    return () => { window.clearTimeout(id); window.removeEventListener('online', online); };
  }, [state, text, problem, save]);
  // Leaving the page saves what is left.
  useEffect(() => () => { void save(); }, [save]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.body.trim()) { setProblem('Write something first.'); return; }
    setBusy('send');
    if (await save(true)) navigate(me);
    setBusy(null);
  };
  const addPicture = async (file: File | undefined) => {
    if (!file) return;
    setBusy('picture'); setProblem(null);
    try { const path = await uploadPicture(team.id, file); change({ ...now.current, images: [...now.current.images, path] }); }
    catch (err) { setProblem(errorMessage(err)); }
    setBusy(null);
  };
  const keepMine = () => { version.current = p.version; blocked.current = false; backup(now.current); setState('waiting'); };
  const useTheirs = () => { const t = { body: p.body, images: p.images }; version.current = p.version; stored.current = t; now.current = t; blocked.current = false; forget(); setText(t); setState('saved'); };

  const words = wordCount(text.body);
  const count = info.id === 'references' ? `${sourceCount(text.body)} ${sourceCount(text.body) === 1 ? 'source' : 'sources'}. You need at least 3.` : `${words} ${words === 1 ? 'word' : 'words'}.`;
  const saved = { saved: 'Saved.', saving: 'Saving…', waiting: problem ? 'Not saved yet. Your text is kept on this device, and we’ll try again.' : 'Saving…', conflict: 'Not saved.' }[state];
  const title = info.id === 'question' ? 'Your team’s question' : info.title;

  return (
    <Row margin={<>
      <Margin comments={p.comments} />
      <Note q="What goes here">{info.goes}</Note>
      {info.example && <Note q="For example">“{info.example}”</Note>}
      <Note q="Used AI for wording?">Fine. Say so in the last line. Never use it to make data or results.</Note>
    </>}>
      <Link className="t" to={me}>Back to the paper</Link>
      <h1 className="sm top14">{title}</h1>
      <p className="by top14">{!info.led ? 'The whole team writes this. Agree who types, so nobody loses text.' : lead ? (lead.is_me ? 'You lead this part. Your team can read it.' : `${firstName(lead.name)} leads this part.`) : 'Nobody leads this part yet. Ask your group leader.'}</p>
      {state === 'conflict' && may && (
        <Now title="Someone changed this part while you were writing" text="Compare the two. Your text is still below.">
          <blockquote className="said">{p.body || '(empty)'}</blockquote>
          <button type="button" className="b" onClick={keepMine}>Keep my text</button>
          <button type="button" className="b o" onClick={useTheirs}>Use theirs</button>
        </Now>
      )}
      {!may || !open ? (
        <>
          {p.status === 'sent' && !over && <Now title="With your group leader" text="You’ll see comments in the margin.">{may && <button type="button" className="t" onClick={() => setOpen(true)}>Change it</button>}</Now>}
          {p.status === 'done' && may && <Now title="Done" text="Your group leader is happy with it. If you change it, send it again."><button type="button" className="t" onClick={() => setOpen(true)}>Change it</button></Now>}
          <p className="said reading top14">{p.body || 'Nothing here yet.'}</p>
          <Pictures paths={p.images} alt={`${info.title}, picture`} />
        </>
      ) : (
        <form onSubmit={send} className="fld wide top14">
          <label className="f" htmlFor="part-text">Your text</label>
          <p className="help" id="part-help">{info.ask}</p>
          <textarea id="part-text" className={info.id === 'question' || info.id === 'conclusion' ? 'write short' : 'write'} aria-describedby="part-help part-count" maxLength={20000} value={text.body} onChange={e => change({ ...now.current, body: e.target.value })} />
          <p className="cnt" id="part-count" role="status">{count} {saved}</p>
          {problem && <p className="err" role="alert">{problem}</p>}
          <Pictures paths={text.images} alt={`${info.title}, picture`} />
          {info.led && (
            <div className="bs">
              {text.images.map((path, i) => <button key={path} type="button" className="t" onClick={() => change({ ...now.current, images: now.current.images.filter(x => x !== path) })}>Remove picture {i + 1}</button>)}
              {text.images.length < 2 && <label className="t file">{busy === 'picture' ? 'Adding…' : 'Add a chart or photo'}<input type="file" className="vh" accept="image/jpeg,image/png,image/webp" disabled={!!busy} onChange={e => { void addPicture(e.target.files?.[0]); e.target.value = ''; }} /></label>}
            </div>
          )}
          <div className="bs"><button className="b" disabled={!!busy || state === 'conflict'}>{busy === 'send' ? 'Sending…' : 'Send for comments'}</button></div>
          <p className="small top14">No names, phone numbers or faces of the people who answered.</p>
        </form>
      )}
    </Row>
  );
}
