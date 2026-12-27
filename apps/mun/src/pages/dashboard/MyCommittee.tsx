import React, { useEffect, useState } from 'react';
import { FileText, Upload, MapPin, CheckCircle, Download } from 'lucide-react';
import { PageHeader, Panel, Placard, Loading } from '@/components/desk/Desk';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import type { Tables } from '@/integrations/supabase/types';
import { getFlagUrl, useFlagOverrides } from '@/hooks/useFlagOverrides';
import { getCurrentSeason, inSeason } from '@/lib/season';
import { PrivateFileLink } from '@/components/PrivateFile';
import LoadFailed from '@/components/LoadFailed';

interface PositionPaperRow {
  id?: string;
  application_id: string;
  committee_id: string | null;
  content: string | null;
  file_url?: string | null;
  status: string | null;
  feedback?: string | null;
  score?: number | null;
  chair_feedback?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
}

function MyCommittee() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState('overview');
  const [positionPaperText, setPositionPaperText] = useState('');
  const [application, setApplication] = useState<Tables<'applications'> | null>(null);
  const [committee, setCommittee] = useState<Tables<'committees'> | null>(null);
  const [scheduleEvents, setScheduleEvents] = useState<Tables<'schedule_events'>[]>([]);
  // The seat (country) once the secretariat has allocated one, and the season's name.
  const [country, setCountry] = useState<string | null>(null);
  const [seasonName, setSeasonName] = useState<string | null>(null);
  const [flagError, setFlagError] = useState(false);
  useFlagOverrides(); // loads admin-uploaded flags so getFlagUrl can use them
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [positionPaperRecord, setPositionPaperRecord] = useState<PositionPaperRow | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);
  const [submitting, setSubmitting] = useState(false);


  useEffect(() => {
    const loadCommitteeData = async () => {
      if (!user?.email) {
        setLoading(false);
        return;
      }

      try {
        // Linked by account or by email (accounts made after applying); the latest one.
        const { data: app, error } = await inSeason(supabase.from('applications')
          .select('*')
          .or(`user_id.eq.${user.id},email.eq."${user.email}"`), await getCurrentSeason())
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();


        if (error) throw error;
        if (app) {
          setApplication(app);

          const { data: seat } = await supabase.from('country_assignments')
            .select('country, country_name')
            .eq('application_id', app.id)
            .maybeSingle();
          setCountry(seat?.country_name || seat?.country || null);

          if (app.assigned_committee_id) {

            const { data: comm, error: commError } = await supabase.from('committees')
              .select('*')
              .eq('id', app.assigned_committee_id)
              .single();


            if (commError) throw commError;
            setCommittee(comm);

            const { data: events } = await supabase
              .from('schedule_events')
              .select('*')
              .eq('committee_id', app.assigned_committee_id)
              .order('event_date', { ascending: true })
              .order('start_time', { ascending: true });
            setScheduleEvents(events || []);

            const { data: paper, error: paperError } = await supabase.from('position_papers')
              .select('*')
              .eq('application_id', app.id)
              .eq('committee_id', app.assigned_committee_id)
              .order('created_at', { ascending: false })
              .limit(1)
              .maybeSingle();


            // Without this, a paper already sent would look like one never written.
            if (paperError) throw paperError;
            if (paper) {
              setPositionPaperRecord(paper as PositionPaperRow);
              setPositionPaperText(paper.content || '');
            }
          }
        }
      } catch {
        setFailed(true);
      } finally {
        setLoading(false);
      }
    };

    loadCommitteeData();
    getCurrentSeason().then(season => setSeasonName(season?.name ?? null));
  }, [user]);

  const committeeName = committee?.name || 'Committee not assigned yet';
  const flagUrl = getFlagUrl(country, 80);
  const seatLabel = country || 'Country not assigned yet';
  const venue = scheduleEvents.find(e => e.location)?.location || null;
  const committeeDescription = committee?.description || (committee ? "The Secretariat hasn't published a description yet." : 'Once your committee is assigned, details will appear here.');
  const topics = committee?.topics || [];
  const chairName = committee?.chair || 'To be announced';
  const coChairName = committee?.co_chair || 'To be announced';

  const calculateProgress = () => {
    let progress = 0;
    if (application?.status === 'approved') progress += 20;
    if (application?.payment_status === 'paid') progress += 30;
    const s = (positionPaperRecord as any)?.status;
    if (s && s !== 'draft') progress += 50; // submitted or graded
    return progress;
  };

  const progressPercentage = calculateProgress();

  // The chair grades with 'approved' / 'needs_revision' / 'reviewed' — treat all
  // of those as "reviewed" on the delegate side so the badge & progress are right.
  const rawPaperStatus = (positionPaperRecord as any)?.status as string | undefined;
  const normalizedPaperStatus: 'draft' | 'submitted' | 'reviewed' =
    ['reviewed', 'approved', 'needs_revision'].includes(rawPaperStatus || '')
      ? 'reviewed'
      : rawPaperStatus === 'submitted'
        ? 'submitted'
        : 'draft';

  const positionPaperStatus = {
    submitted: normalizedPaperStatus !== 'draft',
    deadline: 'TBA',
    feedback: null,
    status: normalizedPaperStatus,
  };

  const [uploading, setUploading] = useState(false);

  const handlePaperUpload = async (file: File | undefined) => {
    if (!file || !application || !committee) return;
    const okTypes = ['pdf', 'doc', 'docx'];
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    if (!okTypes.includes(ext)) {
      toast({ title: 'Unsupported file', description: 'Please upload a PDF or Word document (.pdf, .doc, .docx).', variant: 'destructive' });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast({ title: 'The file is too big', description: `This file is bigger than 10 MB. Save it as a PDF without large pictures and try again.`, variant: 'destructive' });
      return;
    }
    try {
      setUploading(true);
      const path = `position_papers/${(application as any).id}_${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage
        .from('applications')
        .upload(path, file, { upsert: true });
      if (upErr) throw upErr;
      const payload: any = {
        id: (positionPaperRecord as any)?.id,
        application_id: (application as any).id,
        committee_id: (application as any).assigned_committee_id,
        file_url: path,
        status: 'submitted',
        submitted_at: new Date().toISOString(),
      };
      const { data, error } = await supabase.from('position_papers')
        .upsert(payload).select('*').single();
      if (error) throw error;
      if (data) setPositionPaperRecord(data as PositionPaperRow);
      toast({ title: 'Position paper submitted', description: file.name });
    } catch (err: any) {
      toast({ title: 'Upload failed', description: /fetch/i.test(err.message || '') ? 'There is no internet connection right now. Try again in a moment.' : err.message || 'Could not upload the file.', variant: 'destructive' });
    } finally {
      setUploading(false);
    }
  };

  const ACCEPT = '.pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  const exportCalendar = () => {
    const esc = (t: string) => t.replace(/\\/g, '\\\\').replace(/[,;]/g, m => `\\${m}`).replace(/\n/g, '\\n');
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TuronMUN//Committee schedule//EN', 'CALSCALE:GREGORIAN'];
    scheduleEvents.forEach(ev => {
      const day = ev.event_date?.replace(/-/g, '') || '';
      const start = ev.start_time?.replace(/:/g, '').slice(0, 4) || '0900';
      const end = ev.end_time?.replace(/:/g, '').slice(0, 4) || '1000';
      lines.push('BEGIN:VEVENT', `UID:${ev.id}@turon.one`, `DTSTAMP:${stamp}`,
        `DTSTART;TZID=Asia/Tashkent:${day}T${start}00`, `DTEND;TZID=Asia/Tashkent:${day}T${end}00`,
        `SUMMARY:${esc(`${committeeName}: ${ev.title}`)}`, ...(ev.location ? [`LOCATION:${esc(ev.location)}`] : []), 'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    const url = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `turonmun-${(committee?.name || 'schedule').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <Loading />;
  if (failed) return <LoadFailed what="your committee" />;

  const paper = positionPaperRecord as any;
  const graded = paper && (paper.score !== null && paper.score !== undefined || paper.chair_feedback);
  const fmtDay = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  const tabs = [
    { id: 'overview', name: 'Committee' },
    { id: 'position-paper', name: 'Position paper' },
    { id: 'schedule', name: 'Schedule' },
  ];

  return (
    <>
      <PageHeader title={committee?.name || 'My committee'}
        lede={committee ? `${seasonName || 'This season'}${venue ? `, ${venue}` : ''}.` : 'The Secretariat assigns committees after accepting applications. This page fills in once you have one.'} />

      <div className="space-y-6">
        {committee && (
          <section className="flex flex-wrap items-center gap-x-6 gap-y-4 rounded-xl bg-desk-deep px-5 py-5 text-white sm:px-6" aria-label="Your seat">
            <div className="min-w-0">
              <p className="mb-2 text-sm text-white/70">You represent</p>
              {country ? (
                <div className="flex items-center gap-3">
                  <Placard className="text-[1.25rem] sm:text-[1.5rem]">{country}</Placard>
                  {flagUrl && !flagError && <img src={flagUrl} alt="" onError={() => setFlagError(true)} className="h-8 w-11 rounded-[2px] object-cover ring-1 ring-white/20" />}
                </div>
              ) : <p className="text-white/85">Your country hasn't been allocated yet. You'll see it here first.</p>}
            </div>
            <dl className="grid sm:ml-auto grid-cols-2 gap-x-8 gap-y-1 text-sm">
              <dt className="text-white/65">Chair</dt><dt className="text-white/65">Co-chair</dt>
              <dd className="font-semibold">{chairName}</dd><dd className="font-semibold">{coChairName}</dd>
            </dl>
          </section>
        )}

        <div className="desk-seg" role="tablist" aria-label="Committee sections">
          {tabs.map(t => (
            <button key={t.id} role="tab" id={`tab-${t.id}`} aria-controls={`panel-${t.id}`} aria-selected={activeTab === t.id}
              aria-pressed={activeTab === t.id} onClick={() => setActiveTab(t.id)}>{t.name}</button>
          ))}
        </div>

        {activeTab === 'overview' && (
          <div role="tabpanel" id="panel-overview" aria-labelledby="tab-overview" className="grid items-start gap-5 lg:grid-cols-12">
            <Panel title="About the committee" className="lg:col-span-7">
              <p className="max-w-prose leading-relaxed text-desk-ink2">{committeeDescription}</p>
            </Panel>
            <Panel title="Agenda" className="lg:col-span-5" bodyClass="">
              {topics.length ? (
                <ol className="desk-rows">
                  {topics.map((t, i) => (
                    <li key={i} className="flex gap-3 py-3">
                      <span className="w-5 shrink-0 text-right text-sm tabular-nums text-desk-muted">{i + 1}</span>
                      <span className="leading-snug">{t}</span>
                    </li>
                  ))}
                </ol>
              ) : <p className="py-3 text-sm text-desk-muted">The Secretariat hasn't published the agenda yet.</p>}
            </Panel>
          </div>
        )}

        {activeTab === 'position-paper' && (
          <div role="tabpanel" id="panel-position-paper" aria-labelledby="tab-position-paper" className="grid items-start gap-5 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-7">
              <Panel title="Your position paper"
                action={<span className={`desk-tag ${positionPaperStatus.status === 'reviewed' ? 'bg-desk-pass-wash text-desk-pass' : positionPaperStatus.status === 'submitted' ? 'bg-desk-wash text-desk-navy' : 'bg-desk-gold-wash text-desk-gold-ink'}`}>
                  {positionPaperStatus.status === 'reviewed' ? 'Reviewed' : positionPaperStatus.status === 'submitted' ? 'Waiting for review' : 'Not submitted'}
                </span>}>
                {!committee ? (
                  <p className="text-sm text-desk-muted">You can upload your paper once you have a committee.</p>
                ) : paper?.file_url ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <CheckCircle className="h-5 w-5 text-desk-pass" aria-hidden />
                    <p className="flex-1 font-medium">Submitted{paper.submitted_at ? ` on ${new Date(paper.submitted_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}` : ''}.</p>
                    <PrivateFileLink value={paper.file_url} className="desk-btn-quiet"><FileText className="h-4 w-4" aria-hidden /> Open</PrivateFileLink>
{!graded && (<label className="desk-btn-quiet cursor-pointer">
                      <Upload className="h-4 w-4" aria-hidden /> {uploading ? 'Uploading…' : 'Replace'}
                      <input type="file" accept={ACCEPT} className="sr-only" disabled={uploading} onChange={e => handlePaperUpload(e.target.files?.[0])} />
                    </label>)}
                  </div>
                ) : (
                  <label className="flex cursor-pointer flex-col items-center rounded-lg border border-dashed border-desk-line-strong bg-desk-paper px-4 py-8 text-center hover:border-desk-navy">
                    <Upload className="h-6 w-6 text-desk-navy" aria-hidden />
                    <span className="mt-2 font-semibold">{uploading ? 'Uploading…' : 'Upload your paper'}</span>
                    <span className="mt-0.5 text-sm text-desk-muted">PDF or Word (.pdf, .doc, .docx)</span>
                    <input type="file" accept={ACCEPT} className="sr-only" disabled={uploading} onChange={e => handlePaperUpload(e.target.files?.[0])} />
                  </label>
                )}
              </Panel>

              {graded && (
                <Panel title="The chair's review">
                  {paper.score !== null && paper.score !== undefined && (
                    <p className="flex items-baseline gap-2"><span className="font-desk text-3xl font-semibold tabular-nums">{paper.score}</span><span className="text-sm text-desk-muted">out of 100</span></p>
                  )}
                  <p className="mt-3 whitespace-pre-wrap leading-relaxed text-desk-ink2">{paper.chair_feedback || 'No written feedback.'}</p>
                </Panel>
              )}
            </div>
            <Panel title="What to include" className="lg:col-span-5">
              <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-desk-ink2 marker:text-desk-muted">
                <li>Your country's position on each agenda topic.</li>
                <li>At most two pages, single-spaced, 12 pt.</li>
                <li>At least three official or academic sources.</li>
                <li>Solutions your country could realistically support.</li>
              </ul>
            </Panel>
          </div>
        )}

        {activeTab === 'schedule' && (
          <Panel title="Committee schedule" bodyClass="" className="max-w-3xl"
            action={<button className="desk-btn-quiet" disabled={!scheduleEvents.length} onClick={exportCalendar}><Download className="h-4 w-4" aria-hidden /> Add to calendar</button>}>
            <div role="tabpanel" id="panel-schedule" aria-labelledby="tab-schedule">
              {scheduleEvents.length ? (
                <ul className="desk-rows">
                  {scheduleEvents.map(ev => (
                    <li key={ev.id} className="grid grid-cols-[7.5rem_1fr] gap-3 py-3">
                      <span className="text-sm text-desk-muted">
                        <span className="block font-medium text-desk-ink2">{ev.event_date ? fmtDay(ev.event_date) : ''}</span>
                        <span className="tabular-nums">{String(ev.start_time || '').slice(0, 5)}{ev.end_time ? `–${String(ev.end_time).slice(0, 5)}` : ''}</span>
                      </span>
                      <span>
                        <span className="block font-medium">{ev.title}</span>
                        {ev.location && <span className="flex items-center gap-1 text-sm text-desk-muted"><MapPin className="h-3.5 w-3.5" aria-hidden /> {ev.location}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : <p className="py-3 text-sm text-desk-muted">Your committee's sessions haven't been scheduled yet.</p>}
            </div>
          </Panel>
        )}
      </div>
    </>
  );
}

export default React.memo(MyCommittee);
