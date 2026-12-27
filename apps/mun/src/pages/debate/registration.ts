// Shared by the registration form and the admin list, so the admin doesn't load the public page.

export interface DebateRegistration {
  id: string;
  user_id: string;
  full_name: string;
  email: string;
  phone: string;
  telegram: string | null;
  date_of_birth: string | null;
  gender: string | null;
  institution: string;
  grade: string | null;
  city: string | null;
  english_level: string | null;
  experience: string | null;
  past_tournaments: string | null;
  motivation: string | null;
  heard_from: string | null;
  preferred_side: string | null;
  agreed_to_rules: boolean;
  status: 'pending' | 'approved' | 'waitlisted' | 'rejected';
  admin_notes: string | null;
  decision_emailed_at?: string | null;
  created_at: string;
  updated_at: string;
}

export const EXPERIENCE = [
  { value: 'none', label: 'No experience — this is my first' },
  { value: 'some', label: 'Some — 1 to 3 tournaments' },
  { value: 'experienced', label: 'Experienced — 4 or more tournaments' },
];
