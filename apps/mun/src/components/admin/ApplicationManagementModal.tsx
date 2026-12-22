import React from 'react';
import DecisionBar from '@/components/admin/DecisionBar';
import { isChairApplication } from '@/lib/applications';
import { safeHref } from '@/lib/safeUrl';
import { PrivateFileLink, PrivateImage } from '@/components/PrivateFile';
import { hasFile } from '@/lib/storedPath';
import {
  X,
  Mail,
  Phone,
  MapPin,
  School,
  Calendar,
  Upload,
  Award,
  DollarSign,
  Users,
  CheckCircle,
  XCircle,
  Clock,
  ExternalLink,
  Trash2,
  FileText,
  User,
  MessageSquare,
  Heart,
  Hash,
  Cake,
  BadgeCheck,
} from 'lucide-react';

interface Application {
  id: string;
  full_name: string;
  email: string;
  telegram_username?: string;
  institution: string;
  date_of_birth?: string;
  country: string;
  phone?: string;
  experience: string;
  previous_muns?: string;
  portfolio_link?: string;
  unique_delegate_trait?: string;
  issue_interest?: string;
  type1_selected_prompt?: string;
  type1_insight_response?: string;
  type2_selected_prompt?: string;
  type2_political_response?: string;
  committee_preference1: string;
  committee_preference2: string;
  committee_preference3: string;
  motivation?: string;
  fee_agreement?: boolean | null;
  discount_eligibility?: string;
  final_confirmation?: boolean;
  has_ielts: boolean;
  has_sat: boolean;
  ielts_score?: number;
  sat_score?: number;
  payment_amount?: number;
  dietary_restrictions?: string;
  status: 'pending' | 'approved' | 'rejected' | 'waitlisted';
  created_at: string;
  application_id?: string;
  photo_url?: string;
  certificate_url?: string;
  ielts_certificate_url?: string;
  sat_certificate_url?: string;
  emergency_contact_relation?: string;
  notes?: string;
}

interface ApplicationManagementModalProps {
  application: Application;
  onClose: () => void;
  onUpdateStatus: (id: string, status: 'approved' | 'rejected' | 'waitlisted') => void;
  // Omit to hide the Delete control (e.g. for Academics Manager).
  onDelete?: (id: string) => void;
  /** Shown above the answers: payment, seat, editing (delegates page). */
  adminPanel?: React.ReactNode;
  /** Buttons for the footer in place of Accept / Waitlist / Reject (chairs: Accept & Assign…). */
  actions?: React.ReactNode;
}

const ApplicationManagementModal: React.FC<ApplicationManagementModalProps> = ({
  application,
  onClose,
  onUpdateStatus,
  onDelete,
  adminPanel,
  actions,
}) => {
  // Esc closes, unless a confirm dialog is open on top of this one.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('[role="alertdialog"]')) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // ── Helpers ──────────────────────────────────────────────
  const calculateAge = (dob: string) => {
    if (!dob) return null;
    const birthDate = new Date(dob);
    const today = new Date();
    let age = today.getFullYear() - birthDate.getFullYear();
    const m = today.getMonth() - birthDate.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) age--;
    return age;
  };

  const formatDate = (dateString: string) =>
    new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric', month: 'long', day: 'numeric'
    });

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'approved':   return 'bg-green-100 text-green-800 border-green-300';
      case 'rejected':   return 'bg-red-100 text-red-800 border-red-300';
      case 'waitlisted': return 'bg-orange-100 text-orange-800 border-orange-300';
      default:           return 'bg-yellow-100 text-yellow-800 border-yellow-300';
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'approved':   return <CheckCircle size={18} className="text-green-600" />;
      case 'rejected':   return <XCircle size={18} className="text-red-600" />;
      case 'waitlisted': return <Clock size={18} className="text-orange-500" />;
      default:           return <Clock size={18} className="text-yellow-600" />;
    }
  };

  // ── Parse notes for extra data ──────────────────────────
  const getFromNotes = (label: string): string | null => {
    if (!application.notes) return null;
    const regex = new RegExp(`${label}:?\\s*(.+)`, 'i');
    const match = application.notes.match(regex);
    if (!match) return null;
    const val = match[1].trim();
    return (val && val !== 'N/A' && val !== 'None' && val !== 'Not Specified' && val !== 'null') ? val : null;
  };

  const getUrlFromNotes = (label: string): string | null => {
    if (!application.notes) return null;
    const regex = new RegExp(`${label}:?[ \\t]*(\\S+)`, 'i');
    const match = application.notes.match(regex);
    return match && hasFile(match[1]) ? match[1] : null;
  };

  // Resolved values
  const photoUrl = application.photo_url || getUrlFromNotes('Photo URL');
  const ieltsUrl = application.ielts_certificate_url || getUrlFromNotes('IELTS URL');
  const satUrl   = application.sat_certificate_url || getUrlFromNotes('SAT URL');
  const certUrl  = application.certificate_url;
  const hasFiles = photoUrl || ieltsUrl || satUrl || certUrl;

  const gender          = getFromNotes('Gender');
  const grade           = getFromNotes('Grade');
  const medicalCond     = getFromNotes('Medical Conditions');
  const previousMuns    = application.previous_muns || getFromNotes('Previous MUNs');
  const telegram        = application.telegram_username || getFromNotes('Telegram');
  const phone           = application.phone || getFromNotes('Phone');
  const dob             = application.date_of_birth || getFromNotes('Date of Birth');
  const ieltsScore      = application.ielts_score ?? getFromNotes('IELTS Score');
  const satScore        = application.sat_score ?? getFromNotes('SAT Score');

  // Chair-specific notes fields (only relevant on chair applications)
  const isChair                 = isChairApplication(application as any);
  const rolePreference          = getFromNotes('Role Preference');
  const previousChairExperience = getFromNotes('Previous Chair Experience');
  const leadershipExample       = getFromNotes('Leadership Example');

  // Emergency contact (delegates only — chair form doesn't ask for these)
  const emergencyName  = (application as any).emergency_contact_name
                       || (application as any).emergency_contact_relation;
  const emergencyPhone = (application as any).emergency_contact_phone;

  // Strip "Interest: " prefix from the delegate essay so it reads cleanly
  const motivationText = application.motivation?.startsWith('Interest:')
    ? application.motivation.replace(/^Interest:\s*/, '')
    : application.motivation;

  // ── Parse ALL notes lines into rows so admins see every response ────────
  // Lines that already get their own structured display in the modal are
  // filtered out (case-insensitive) so we don't duplicate.
  const ALREADY_SHOWN = new Set([
    'application type', 'gender', 'grade', 'medical conditions',
    'previous muns', 'telegram', 'phone', 'country/city',
    'photo url', 'ielts url', 'sat url', 'date of birth',
    'ielts score', 'sat score',
    'role preference', 'previous chair experience', 'leadership example',
  ]);
  const allNotesRows: { label: string; value: string }[] = [];
  if (application.notes) {
    application.notes.split('\n').forEach((rawLine) => {
      const line = rawLine.trim();
      if (!line) return;
      const m = line.match(/^([^:]+):\s*(.+)$/);
      if (!m) return;
      const rawLabel = m[1].trim();
      // Map verbose question labels to short, scannable ones for admins.
      const LABEL_ALIASES: Array<[RegExp, string]> = [
        [/do you want to be considered.*delegate/i, 'Considered for Delegate'],
      ];
      const label = LABEL_ALIASES.find(([re]) => re.test(rawLabel))?.[1] ?? rawLabel;
      const value = m[2].trim();
      // Skip empty / placeholder values
      if (!value || ['N/A','None','Not Specified','null','-'].includes(value)) return;
      // Skip URL lines (already extracted into file sections)
      if (/^https?:\/\//i.test(value)) return;
      // Skip duplicates of already-displayed info
      if (ALREADY_SHOWN.has(label.toLowerCase())) return;
      allNotesRows.push({ label, value });
    });
  }

  // ── Detail row component ───────────────────────────────
  const DetailRow = ({ icon: Icon, label, value, color = 'text-gray-400', valueClass = '' }: {
    icon: any; label: string; value: React.ReactNode; color?: string; valueClass?: string;
  }) => (
    <div className="flex items-start py-2.5 border-b border-gray-100 last:border-0">
      <Icon size={15} className={`mr-3 mt-0.5 flex-shrink-0 ${color}`} />
      <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide w-28 flex-shrink-0 mt-0.5">{label}</span>
      <span className={`text-sm text-gray-800 flex-1 ${valueClass}`}>{value}</span>
    </div>
  );

  // ── Render ──────────────────────────────────────────────
  return (
    <div className="!mt-0 fixed inset-0 z-50 overflow-hidden">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      
      {/* Modal */}
      <div className="absolute inset-0 bg-white overflow-hidden flex flex-col max-w-6xl mx-auto pt-[env(safe-area-inset-top)] md:inset-8 md:rounded-2xl md:pt-0 md:shadow-2xl lg:inset-12">
        
        {/* ─── Header ─── */}
        <div className="relative flex flex-wrap items-center justify-between gap-3 px-5 py-4 pr-14 sm:px-8 sm:py-5 border-b border-gray-200 bg-panel-900">
          <div className="flex items-center space-x-4">
            {photoUrl ? (
              <img src={photoUrl} alt={application.full_name}
                className="w-14 h-14 rounded-full object-cover border-2 border-white/30 shadow-lg"
                onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
              />
            ) : (
              <div className="w-14 h-14 bg-white/10 rounded-full flex items-center justify-center border border-white/20">
                <User size={24} className="text-white/70" />
              </div>
            )}
            <div>
              <h2 className="text-xl font-bold text-white tracking-tight">{application.full_name}</h2>
              <p className="text-slate-300 text-sm">{application.institution} · {application.country}</p>
              {telegram && (
                <a
                  href={`https://t.me/${telegram.replace('@', '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 mt-1 text-xs text-sky-300 hover:text-sky-200 hover:underline"
                  title="Open in Telegram"
                >
                  <MessageSquare size={11} /> {telegram}
                </a>
              )}
            </div>
          </div>
          
          <div className="flex flex-wrap items-center gap-2">
            {/* Application type badge — uses column when available, notes as fallback */}
            {isChair ? (
              <span className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-500/20 text-purple-200 text-xs font-bold border border-purple-400/30">
                <Users size={12} /> Chair / Co-Chair
              </span>
            ) : (
              <span className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-500/20 text-sky-200 text-xs font-bold border border-sky-400/30">
                <BadgeCheck size={12} /> Delegate
              </span>
            )}
            <div className={`flex items-center gap-2 px-4 py-1.5 rounded-full text-sm font-semibold border ${getStatusColor(application.status)}`}>
              {getStatusIcon(application.status)}
              <span className="capitalize">{application.status}</span>
            </div>
            {/* Pinned to the corner so it's always reachable on narrow screens. */}
            <button onClick={onClose} aria-label="Close" className="absolute right-3 top-3 p-2 text-white/70 hover:text-white hover:bg-white/10 rounded-full transition-colors">
              <X size={22} />
            </button>
          </div>
        </div>
        
        {/* ─── Content ─── */}
        <div className="flex-1 overflow-y-auto p-6 md:p-8">
          {adminPanel && <div className="mb-6">{adminPanel}</div>}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

            {/* ════════ LEFT COLUMN ════════ */}
            <div className="space-y-5 min-w-0">

              {/* Personal Information */}
              <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
                <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-3 flex items-center gap-2">
                  <User size={16} className="text-panel-600" /> Personal Information
                </h3>
                <div className="divide-y divide-gray-100">
                  <DetailRow icon={Mail} label="Email" value={
                    <a href={`mailto:${application.email}`} className="text-panel-600 hover:underline">{application.email}</a>
                  } color="text-panel-400" />

                  {telegram && (
                    <DetailRow icon={MessageSquare} label="Telegram" value={
                      <a
                        href={`https://t.me/${telegram.replace('@', '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sky-600 hover:underline font-medium flex items-center gap-1"
                      >
                        {telegram} <ExternalLink size={11} />
                      </a>
                    } color="text-sky-400" />
                  )}

                  {phone && (
                    <DetailRow icon={Phone} label="Phone" value={phone} color="text-green-400" />
                  )}

                  <DetailRow icon={MapPin} label="Location" value={application.country} color="text-red-400" />

                  <DetailRow icon={School} label="Institution" value={application.institution} color="text-purple-400" />

                  {dob && (
                    <DetailRow icon={Cake} label="Birth Date" value={
                      <span>{formatDate(dob)} <span className="text-gray-400 ml-1">({calculateAge(dob)} years)</span></span>
                    } color="text-pink-400" />
                  )}

                  {gender && (
                    <DetailRow icon={User} label="Gender" value={gender} color="text-panel-400" />
                  )}

                  {grade && (
                    <DetailRow icon={Hash} label="Grade" value={grade} color="text-amber-400" />
                  )}
                </div>
              </div>

              {/* Experience & Background */}
              <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
                <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-3 flex items-center gap-2">
                  <Award size={16} className="text-amber-600" /> Experience & Background
                </h3>
                <div className="divide-y divide-gray-100">
                  <DetailRow icon={Award} label="MUN Exp." value={application.experience || 'None'} color="text-amber-400" />

                  {previousMuns && (
                    <DetailRow icon={FileText} label="Past MUNs" value={previousMuns} color="text-orange-400" />
                  )}

                  {application.portfolio_link && (
                    <DetailRow icon={ExternalLink} label="Portfolio" value={
                      // Applicant-typed: only http(s) becomes a link, anything else is shown as text.
                      safeHref(application.portfolio_link) ? (
                        <a href={safeHref(application.portfolio_link)} target="_blank" rel="noopener noreferrer"
                          className="text-panel-600 hover:underline flex items-center gap-1">
                          View Profile <ExternalLink size={12} />
                        </a>
                      ) : application.portfolio_link
                    } color="text-panel-400" />
                  )}
                </div>
              </div>

              {/* Chair-specific responses (only on chair applications) */}
              {isChair && (rolePreference || previousChairExperience || leadershipExample) && (
                <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
                  <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-3 flex items-center gap-2">
                    <Users size={16} className="text-purple-600" /> Chair Application
                  </h3>
                  <div className="divide-y divide-gray-100">
                    {rolePreference && (
                      <DetailRow icon={BadgeCheck} label="Role Pref." value={
                        <span className="inline-block px-2 py-0.5 rounded-full bg-purple-100 text-purple-700 text-xs font-bold">
                          {rolePreference}
                        </span>
                      } color="text-purple-400" />
                    )}
                    {previousChairExperience && (
                      <div className="py-3">
                        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5">Previous Chair Experience</p>
                        <p className="text-sm text-gray-700 bg-gray-50 p-3 rounded-lg border border-gray-100 leading-relaxed whitespace-pre-wrap break-words">
                          {previousChairExperience}
                        </p>
                      </div>
                    )}
                    {leadershipExample && (
                      <div className="py-3">
                        <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5">Leadership Example</p>
                        <p className="text-sm text-gray-700 bg-gray-50 p-3 rounded-lg border border-gray-100 leading-relaxed whitespace-pre-wrap break-words">
                          {leadershipExample}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Health & Emergency (delegate-only — chair form doesn't ask these) */}
              {!isChair && (medicalCond || application.dietary_restrictions || emergencyName || emergencyPhone) && (
                <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
                  <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-3 flex items-center gap-2">
                    <Heart size={16} className="text-red-500" /> Health & Emergency
                  </h3>
                  <div className="divide-y divide-gray-100">
                    {medicalCond && (
                      <DetailRow icon={Heart} label="Medical" value={medicalCond} color="text-red-400" />
                    )}
                    {application.dietary_restrictions && (
                      <DetailRow icon={Heart} label="Dietary" value={application.dietary_restrictions} color="text-orange-400" />
                    )}
                    {emergencyName && (
                      <DetailRow icon={User} label="Emergency" value={emergencyName} color="text-red-400" />
                    )}
                    {emergencyPhone && (
                      <DetailRow icon={Phone} label="Em. Phone" value={
                        <a href={`tel:${emergencyPhone}`} className="text-panel-600 hover:underline">{emergencyPhone}</a>
                      } color="text-red-400" />
                    )}
                  </div>
                </div>
              )}

              {/* Timeline */}
              <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
                <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-3 flex items-center gap-2">
                  <Clock size={16} className="text-gray-500" /> Application Timeline
                </h3>
                <div className="divide-y divide-gray-100">
                  <DetailRow icon={Calendar} label="Submitted" value={formatDate(application.created_at)} color="text-gray-400" />
                  <DetailRow icon={BadgeCheck} label="Status" value={
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${getStatusColor(application.status)}`}>
                      {getStatusIcon(application.status)}
                      {application.status.charAt(0).toUpperCase() + application.status.slice(1)}
                    </span>
                  } color="text-gray-400" />
                </div>
                {application.application_id && (
                  <p className="text-[10px] text-gray-400 mt-3 font-mono">ID: {application.id}</p>
                )}
              </div>
            </div>

            {/* ════════ RIGHT COLUMN ════════ */}
            <div className="space-y-5 min-w-0">

              {/* Committee Preferences */}
              <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
                <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-3 flex items-center gap-2">
                  <Users size={16} className="text-green-600" /> Committee Preferences
                </h3>

                <div className="space-y-2 mb-4">
                  {[
                    { n: '1st', val: application.committee_preference1, color: 'bg-green-50 border-green-200 text-green-800' },
                    { n: '2nd', val: application.committee_preference2, color: 'bg-panel-50 border-panel-200 text-panel-800' },
                    { n: '3rd', val: application.committee_preference3, color: 'bg-purple-50 border-purple-200 text-purple-800' },
                  ].map(c => (
                    <div key={c.n} className={`flex items-center gap-3 px-3 py-2 rounded-lg border ${c.color}`}>
                      <span className="text-xs font-bold w-8">{c.n}</span>
                      <span className="text-sm font-medium">{c.val}</span>
                    </div>
                  ))}
                </div>

                {motivationText && motivationText !== 'Not provided' && (
                  <div>
                    <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                      {isChair ? 'Why Chair' : 'Issue of Interest'}
                    </span>
                    <p className="text-sm text-gray-700 mt-1.5 bg-gray-50 p-3 rounded-lg border border-gray-100 leading-relaxed max-h-40 overflow-y-auto whitespace-pre-wrap">
                      {motivationText}
                    </p>
                  </div>
                )}
              </div>

              {/* Uploaded Files & Scores (delegate-only — chair form has no fee/IELTS/SAT/photo).
                  Shown for chairs only if they actually uploaded a file. */}
              {(!isChair || hasFiles) && (
              <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
                <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-3 flex items-center gap-2">
                  <Upload size={16} className="text-purple-600" /> Uploaded Files{!isChair && ' & Scores'}
                </h3>

                {hasFiles ? (
                  <div className="space-y-3">
                    {/* Photo */}
                    {photoUrl && (
                      <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg border border-gray-100">
                        <PrivateImage value={photoUrl} alt="Applicant"
                          className="w-12 h-12 rounded-lg object-cover border border-gray-200"
                        />
                        <div className="flex-1">
                          <span className="text-xs font-semibold text-gray-700">Applicant Photo</span>
                          <PrivateFileLink value={photoUrl}
                            className="block text-xs text-purple-600 hover:underline mt-0.5 flex items-center gap-1">
                            View Full Size <ExternalLink size={10} />
                          </PrivateFileLink>
                        </div>
                      </div>
                    )}

                    {/* IELTS */}
                    {ieltsUrl && (
                      <div className="p-3 bg-green-50 rounded-lg border border-green-200">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <FileText size={16} className="text-green-600" />
                            <span className="text-sm font-semibold text-green-800">IELTS Certificate</span>
                          </div>
                          {ieltsScore && (
                            <span className="text-sm font-bold text-green-700 bg-green-100 px-2 py-0.5 rounded">
                              Score: {ieltsScore}
                            </span>
                          )}
                        </div>
                        <PrivateFileLink value={ieltsUrl}
                          className="mt-2 inline-flex items-center gap-1 text-xs text-green-700 hover:underline font-medium">
                          <ExternalLink size={12} /> Open Document
                        </PrivateFileLink>
                      </div>
                    )}

                    {/* SAT */}
                    {satUrl && (
                      <div className="p-3 bg-panel-50 rounded-lg border border-panel-200">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <FileText size={16} className="text-panel-600" />
                            <span className="text-sm font-semibold text-panel-800">SAT Certificate</span>
                          </div>
                          {satScore && (
                            <span className="text-sm font-bold text-panel-700 bg-panel-100 px-2 py-0.5 rounded">
                              Score: {satScore}
                            </span>
                          )}
                        </div>
                        <PrivateFileLink value={satUrl}
                          className="mt-2 inline-flex items-center gap-1 text-xs text-panel-700 hover:underline font-medium">
                          <ExternalLink size={12} /> Open Document
                        </PrivateFileLink>
                      </div>
                    )}

                    {/* Legacy cert */}
                    {certUrl && !ieltsUrl && !satUrl && (
                      <div className="p-3 bg-gray-50 rounded-lg border border-gray-200">
                        <div className="flex items-center gap-2">
                          <FileText size={16} className="text-gray-600" />
                          <span className="text-sm font-semibold text-gray-800">Certificate</span>
                        </div>
                        <PrivateFileLink value={certUrl}
                          className="mt-2 inline-flex items-center gap-1 text-xs text-gray-700 hover:underline font-medium">
                          <ExternalLink size={12} /> Open Document
                        </PrivateFileLink>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-gray-400 italic">No files uploaded</p>
                )}

                {/* Discount tags (delegate-only — chair form doesn't ask about IELTS/SAT) */}
                {!isChair && (
                  <div className="flex items-center gap-2 mt-4 pt-3 border-t border-gray-100">
                    <span className="text-xs text-gray-500 font-medium">Discounts:</span>
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${application.has_ielts ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-400'}`}>
                      IELTS {application.has_ielts ? '✓' : '✗'}
                    </span>
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${application.has_sat ? 'bg-panel-100 text-panel-700' : 'bg-gray-100 text-gray-400'}`}>
                      SAT {application.has_sat ? '✓' : '✗'}
                    </span>
                  </div>
                )}
              </div>
              )}

              {/* Fee & Payment (delegate-only — chairs don't pay) */}
              {!isChair && (
              <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
                <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-3 flex items-center gap-2">
                  <DollarSign size={16} className="text-emerald-600" /> Fee & Payment
                </h3>
                <div className="divide-y divide-gray-100">
                  {application.fee_agreement != null && (
                    <DetailRow icon={CheckCircle} label="Fee Agreed" value={
                      <span className={`inline-block text-xs font-semibold px-2 py-0.5 rounded ${
                        application.fee_agreement ? 'bg-green-100 text-green-700'  : 'bg-red-100 text-red-700'
                      }`}>{application.fee_agreement ? 'Yes' : 'No'}</span>
                    } color="text-green-400" />
                  )}

                  {application.payment_amount != null && (
                    <DetailRow icon={DollarSign} label="Amount" value={
                      <span className="font-semibold">{application.payment_amount.toLocaleString()} UZS</span>
                    } color="text-emerald-400" />
                  )}

                  {(application as any).payment_status && (
                    <DetailRow icon={DollarSign} label="Pay Status" value={
                      <span className={`inline-block text-xs font-bold px-2 py-0.5 rounded uppercase ${
                        (application as any).payment_status === 'paid'    ? 'bg-green-100 text-green-700'
                        : (application as any).payment_status === 'overdue' ? 'bg-red-100 text-red-700'
                        : 'bg-amber-100 text-amber-700'
                      }`}>{(application as any).payment_status}</span>
                    } color="text-emerald-400" />
                  )}

                  {application.discount_eligibility && (
                    <DetailRow icon={Award} label="Discounts" value={application.discount_eligibility} color="text-amber-400" />
                  )}

                  <DetailRow icon={BadgeCheck} label="Confirmed" value={
                    <span className={`inline-block text-xs font-semibold px-2 py-0.5 rounded ${
                      application.final_confirmation ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'
                    }`}>{application.final_confirmation ? 'Yes' : 'No'}</span>
                  } color="text-gray-400" />
                </div>
              </div>
              )}

              {/* All form responses (catch-all — shows ANY notes line we
                  haven't already surfaced in a dedicated section). Guarantees
                  no field the applicant filled in is hidden. */}
              {(allNotesRows.length > 0 || application.unique_delegate_trait ||
                application.type1_selected_prompt || application.type1_insight_response ||
                application.type2_selected_prompt || application.type2_political_response) && (
                <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm">
                  <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-3 flex items-center gap-2">
                    <FileText size={16} className="text-panel-500" /> All Form Responses
                  </h3>
                  <div className="space-y-3">
                    {application.unique_delegate_trait && (
                      <div>
                        <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wide mb-1">Unique Delegate Trait</p>
                        <p className="text-sm text-gray-700 bg-gray-50 p-3 rounded-lg border border-gray-100 whitespace-pre-wrap">
                          {application.unique_delegate_trait}
                        </p>
                      </div>
                    )}
                    {application.type1_selected_prompt && (
                      <div>
                        <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wide mb-1">
                          Insight Prompt: {application.type1_selected_prompt}
                        </p>
                        {application.type1_insight_response && (
                          <p className="text-sm text-gray-700 bg-gray-50 p-3 rounded-lg border border-gray-100 whitespace-pre-wrap">
                            {application.type1_insight_response}
                          </p>
                        )}
                      </div>
                    )}
                    {application.type2_selected_prompt && (
                      <div>
                        <p className="text-[11px] font-bold text-gray-500 uppercase tracking-wide mb-1">
                          Political Prompt: {application.type2_selected_prompt}
                        </p>
                        {application.type2_political_response && (
                          <p className="text-sm text-gray-700 bg-gray-50 p-3 rounded-lg border border-gray-100 whitespace-pre-wrap">
                            {application.type2_political_response}
                          </p>
                        )}
                      </div>
                    )}
                    {allNotesRows.length > 0 && (
                      <div className="divide-y divide-gray-100">
                        {allNotesRows.map((row, i) => (
                          <div key={i} className="flex items-start py-2 gap-3">
                            <span className="text-[11px] font-bold text-gray-500 uppercase tracking-wide w-32 shrink-0 pt-0.5">
                              {row.label}
                            </span>
                            <span className="text-sm text-gray-800 flex-1 min-w-0 whitespace-pre-wrap break-words">
                              {row.value}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Raw Notes (collapsed) */}
              {application.notes && (
                <details className="bg-white border border-gray-200 rounded-xl shadow-sm">
                  <summary className="px-5 py-3 cursor-pointer text-sm font-bold text-gray-900 uppercase tracking-wider flex items-center gap-2 select-none">
                    <FileText size={16} className="text-gray-400" /> Raw Notes
                  </summary>
                  <pre className="px-5 pb-4 text-xs text-gray-600 whitespace-pre-wrap font-mono leading-relaxed max-h-48 overflow-y-auto">
                    {application.notes}
                  </pre>
                </details>
              )}
            </div>
          </div>
        </div>
        
        {/* ─── Action Footer ─── */}
        <div className="border-t border-gray-200 px-5 sm:px-8 py-4 bg-gray-50 flex items-center justify-between flex-wrap gap-3 max-md:py-3 max-md:pb-[calc(env(safe-area-inset-bottom)+0.75rem)]">
          {!actions && <div className="w-full md:hidden"><DecisionBar status={application.status} onDecide={s => onUpdateStatus(application.id, s)} /></div>}
          <div className="flex items-center gap-3">
            <div className="text-xs text-gray-400">
              Submitted {formatDate(application.created_at)} · <span className="font-mono">#{application.id.substring(0, 8)}</span>
            </div>
            {/* Telegram quick-contact — most important action */}
            {telegram && (
              <a
                href={`https://t.me/${telegram.replace('@', '')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 px-4 py-2 bg-[#0088cc] hover:bg-[#0077b5] text-white rounded-lg text-sm font-semibold shadow-sm transition-all"
              >
                <MessageSquare size={15} /> Open Telegram
              </a>
            )}
          </div>

          {actions ?? <div className="flex items-center gap-2 flex-wrap [&>button:not(:last-child)]:max-md:hidden">
            <button
              onClick={() => onUpdateStatus(application.id, 'approved')}
              disabled={application.status === 'approved'}
              className={`px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-2 transition-all ${
                application.status === 'approved'
                  ? 'bg-green-100 text-green-700 cursor-default'
                  : 'bg-green-600 text-white hover:bg-green-700 shadow-sm hover:shadow-md'
              }`}
            >
              <CheckCircle size={15} /> Accept
            </button>

            <button
              onClick={() => onUpdateStatus(application.id, 'waitlisted')}
              disabled={application.status === 'waitlisted'}
              className={`px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-2 transition-all ${
                application.status === 'waitlisted'
                  ? 'bg-orange-100 text-orange-800 cursor-default'
                  : 'bg-orange-700 text-white hover:bg-orange-800 shadow-sm hover:shadow-md'
              }`}
            >
              <Clock size={15} /> Waitlist
            </button>

            <button
              onClick={() => onUpdateStatus(application.id, 'rejected')}
              disabled={application.status === 'rejected'}
              className={`px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-2 transition-all ${
                application.status === 'rejected'
                  ? 'bg-red-100 text-red-700 cursor-default'
                  : 'bg-red-600 text-white hover:bg-red-700 shadow-sm hover:shadow-md'
              }`}
            >
              <XCircle size={15} /> Reject
            </button>

            {onDelete && (
              <button
                onClick={() => onDelete(application.id)}
                className="px-4 py-2 border border-red-200 bg-white text-red-700 rounded-lg text-sm font-semibold flex items-center gap-2 hover:bg-red-50 transition-colors"
              >
                <Trash2 size={15} /> Delete
              </button>
            )}
          </div>}
        </div>
      </div>
    </div>
  );
};

export default ApplicationManagementModal;