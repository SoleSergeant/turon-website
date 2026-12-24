import type { FormQuestion } from '@/hooks/useFormSettings';

/**
 * The questions a form asks when Admin → Form and fees has none for a step.
 * They go through DynamicFormStep like the admin's own, so every form behaves the same.
 */
type Short = Omit<FormQuestion, 'id' | 'step' | 'order' | 'visible' | 'required'> & { required?: boolean };
const build = (steps: Record<number, Short[]>): FormQuestion[] =>
  Object.entries(steps).flatMap(([step, list]) =>
    list.map((q, i) => ({ required: true, visible: true, ...q, id: `default-${q.name}`, step: Number(step), order: i + 1 })));

const EXPERIENCE = ['None', '1-2', '3-5', '6+'];

export const DEFAULT_QUESTIONS: Record<'delegate' | 'chair' | 'volunteer', FormQuestion[]> = {
  delegate: build({
    1: [
      { name: 'fullName', label: 'Full Name', type: 'text' },
      { name: 'email', label: 'Email Address', type: 'email', readonly: true },
      { name: 'telegramUsername', label: 'Telegram Username', type: 'text', placeholder: '@username' },
      { name: 'institution', label: 'Institution of Study or Workplace', type: 'text' },
      { name: 'dateOfBirth', label: 'Date of Birth', type: 'date' },
      { name: 'countryAndCity', label: 'Country and City', type: 'text' },
      { name: 'phone', label: 'Contact Phone Number', type: 'tel', required: false },
    ],
    2: [
      { name: 'experience', label: 'MUN Experience Level', type: 'select', options: EXPERIENCE, placeholder: 'Select your experience level' },
      { name: 'previousMUNs', label: 'List previous MUNs and awards (if any)', type: 'textarea', required: false },
    ],
    3: [
      { name: 'committee_preference1', label: 'First Committee Preference', type: 'select', widget: 'committee_select' },
      { name: 'committee_preference2', label: 'Second Committee Preference', type: 'select', widget: 'committee_select' },
      { name: 'committee_preference3', label: 'Third Committee Preference', type: 'select', widget: 'committee_select' },
    ],
    4: [{ name: 'issueInterest', label: 'A topic or issue you care about or know well', type: 'textarea', helpText: 'Tell us why it matters to you. A few sentences is enough.' }],
  }),
  chair: build({
    1: [
      { name: 'fullName', label: 'Full Name', type: 'text' },
      { name: 'email', label: 'Email Address', type: 'email' },
      { name: 'telegramUsername', label: 'Telegram Username', type: 'text', placeholder: '@username' },
      { name: 'institution', label: 'Institution / School', type: 'text' },
      { name: 'countryAndCity', label: 'Country and City', type: 'text' },
    ],
    2: [
      { name: 'rolePreference', label: 'Preferred Role', type: 'select', options: ['Chair', 'Co-Chair'], placeholder: 'Select a role' },
      { name: 'committeePreference1', label: 'First Committee Preference', type: 'select', widget: 'committee_select' },
      { name: 'committeePreference2', label: 'Second Committee Preference', type: 'select', widget: 'committee_select' },
    ],
    3: [
      { name: 'munExperienceYears', label: 'MUN Experience Level', type: 'select', options: ['None', '1 conference', '2-3 conferences', '4+ conferences'], placeholder: 'Select experience level' },
      { name: 'previousChairExperience', label: 'Previous Chair / Staff Experience', type: 'textarea', required: false },
      { name: 'whyChair', label: 'Why do you want to be a Chair at TuronMUN?', type: 'textarea', minLength: 50 },
    ],
  }),
  volunteer: build({
    1: [
      { name: 'fullName', label: 'Full Name', type: 'text', helpText: 'Used for badges and certificates, so please check it is correct.' },
      { name: 'dateOfBirth', label: 'Birthday', type: 'date' },
      { name: 'location', label: 'Where do you live?', type: 'text', placeholder: 'City, region' },
      { name: 'telegramOrPhone', label: 'Telegram username or phone number', type: 'text', placeholder: '@username or +998…' },
      { name: 'schoolName', label: 'Name of school', type: 'text', required: false, placeholder: 'Leave blank if you have already graduated' },
    ],
    2: [
      { name: 'whatYouBring', label: 'What will you bring to the team and to the event?', type: 'textarea', minLength: 30, helpText: 'For example organising, design or working with people. At least 30 characters.' },
      { name: 'anythingElse', label: "Anything else you'd like us to know?", type: 'textarea', required: false },
    ],
  }),
};

/**
 * The questions of one step. The admin's list replaces the built-in questions when it holds them
 * (each can be edited or hidden there); questions added to a form without such a list come after them.
 */
export function questionsForStep(form: 'delegate' | 'chair' | 'volunteer', configured: FormQuestion[] | undefined, step: number): FormQuestion[] {
  const own = (configured ?? []).filter(q => q.step === step);
  const builtIn = DEFAULT_QUESTIONS[form].filter(q => q.step === step);
  const replaces = own.some(q => q.system || builtIn.some(b => b.name === q.name));
  const inOrder = (list: FormQuestion[]) => [...list].sort((a, b) => a.order - b.order);
  return replaces ? inOrder(own) : [...inOrder(builtIn), ...inOrder(own)];
}
