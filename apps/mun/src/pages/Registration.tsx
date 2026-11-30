import React, { useEffect, useState } from 'react';
import { useCommittees } from '@/hooks/useCommittees';
import { preferencesProblem } from '@/lib/committeePrefs';
import { motion } from 'framer-motion';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import RegistrationContent from '../components/registration/RegistrationContent';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from "@/hooks/use-toast";
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useFormSettings } from '@/hooks/useFormSettings';
import { useFormAutosave } from '@/hooks/useFormAutosave';
import { AlertCircle, Clock, Save } from 'lucide-react';
import { getCurrentSeason, inSeason } from '@/lib/season';
import type { Participation } from '@/lib/participations';

const Registration = () => {
  const { toast } = useToast();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { settings: formSettings, isEffectivelyClosed, closedReason, deadlineSoon } = useFormSettings('delegate');
  const [step, setStep] = useState(1);
  const { committees, loading: committeesLoading } = useCommittees({ fallback: false });

  // Past delegate → welcome note and returning discount. The server applies
  // the same rule when the application is saved (059), so this is display only.
  const [pastDelegate, setPastDelegate] = useState<Participation | null>(null);
  useEffect(() => {
    if (!user?.id) return;
    supabase.from('participations').select('*')
      .eq('user_id', user.id).eq('role', 'delegate').not('season', 'is', null)
      .order('created_at', { ascending: false }).limit(1)
      .then(({ data }) => setPastDelegate(data?.[0] ?? null));
  }, [user?.id]);
  const returningDiscount = pastDelegate ? (formSettings?.returning_discount ?? 0) : 0;
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [alreadyApplied, setAlreadyApplied] = useState(false);
  const [checkingApplication, setCheckingApplication] = useState(true);

  const [formData, setFormData] = useState({
    // Personal Information
    fullName: '',
    dateOfBirth: '',
    gender: '',
    email: '',
    phone: '',
    telegramUsername: '',  // Added missing field
    institution: '',
    countryAndCity: '',    // Added missing field
    grade: '',
    munExperience: '',

    // Preferences (Step 2)
    experience: '',        // MUN experience level
    previousMUNs: '',      // Previous MUN conferences
    delegationType: 'individual',
    participationType: 'in-person',

    // Committee Preferences
    committee_preference1: '',
    committee_preference2: '',
    committee_preference3: '',

    // Essay
    motivationEssay: '', // Keeping for backward compatibility if needed, but mainly using new fields
    issueInterest: '',

    // Additional Info
    dietaryRestrictions: '',
    medicalConditions: '',
    emergencyContact: '',
    emergencyPhone: '',
    feeAgreement: '',
    discountEligibility: [] as string[],
    finalConfirmation: false,
    hasIELTS: 'no',
    hasSAT: 'no',
    ieltsScore: '',
    satScore: '',
    agreeToTerms: false,
  });

  // Autosave the form to localStorage so applicants can resume after a refresh.
  const { restoredAt, clearDraft } = useFormAutosave(
    'turonmun:draft:delegate', formData, setFormData, step, setStep,
  );

  const fillTestData = () => {
    setFormData({
      fullName: 'John Doe',
      dateOfBirth: '2005-05-15',
      gender: 'male',
      email: `test_${Math.random().toString(36).substring(2, 7)}@example.com`,
      phone: '+998901234567',
      telegramUsername: '@johndoe_test',
      institution: 'Global Academy',
      countryAndCity: 'Uzbekistan, Tashkent',
      grade: '11',
      munExperience: '1-2',
      experience: '1-2',
      previousMUNs: 'Tashkent MUN 2023, WIUT MUN 2024',
      delegationType: 'individual',
      participationType: 'in-person',
      committee_preference1: 'United Nations Security Council',
      committee_preference2: 'United Nations Human Rights Council',
      committee_preference3: 'DISEC',
      motivationEssay: 'I am highly motivated to participate in this MUN to improve my debating and diplomatic skills.',
      issueInterest: 'International security and climate change mitigation strategies.',
      dietaryRestrictions: 'None',
      medicalConditions: 'None',
      emergencyContact: 'Jane Doe',
      emergencyPhone: '+998907654321',
      feeAgreement: 'Yes',
      discountEligibility: ['IELTS', 'SAT'],
      finalConfirmation: true,
      hasIELTS: 'yes',
      hasSAT: 'yes',
      ieltsScore: '7.5',
      satScore: '1450',
      agreeToTerms: true,
    });
    setStep(5); // Skip directly to file upload step
    toast({
      title: "Test Data Loaded",
      description: "Skipped to step 5 for file upload testing.",
    });
  };

  // Auto-fill name & email from signed-in user, and check for existing application
  useEffect(() => {
    if (!user) return;

    const email = user.email ?? '';
    const fullName = user.user_metadata?.full_name ?? user.user_metadata?.name ?? '';

    setFormData(prev => ({
      ...prev,
      email,
      fullName,
    }));

    // Check if user already submitted an application
    const checkExisting = async () => {
      // This season only: last season's application must not block a new one.
      const season = await getCurrentSeason();
      const { data } = await inSeason(supabase
        .from('applications')
        .select('id')
        .eq('user_id', user.id), season)
        .limit(1);

      if (data && data.length > 0) {
        setAlreadyApplied(true);
      }
      setCheckingApplication(false);
    };

    checkExisting();
  }, [user]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    // Scroll to form section when step changes
    const formSection = document.getElementById('registration-form-section');
    if (formSection && step > 1) {
      formSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [step]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target;

    if (name === 'discountEligibility') {
      const checked = (e.target as HTMLInputElement).checked;
      setFormData(prev => {
        if (checked) {
          // If "None" is selected, clear all other discount options
          if (value === 'None') {
            return { ...prev, discountEligibility: ['None'] };
          }
          // If a discount option is selected, remove "None" and add the new value
          const withoutNone = prev.discountEligibility.filter(item => item !== 'None');
          return { ...prev, discountEligibility: [...withoutNone, value] };
        } else {
          return { ...prev, discountEligibility: prev.discountEligibility.filter(item => item !== value) };
        }
      });
    } else if (type === 'checkbox') {
      const checked = (e.target as HTMLInputElement).checked;
      setFormData(prev => ({
        ...prev,
        [name]: checked
      }));
    } else {
      setFormData(prev => ({
        ...prev,
        [name]: value
      }));
    }
  };

  const calculateFee = () => {
    const baseFee = formSettings?.fee_amount ?? Number(import.meta.env.VITE_APP_DELEGATE_FEE ?? 90000);
    const ieltsDiscount = (formData.hasIELTS === 'yes') ? (formSettings?.ielts_discount ?? 10000) : 0;
    const satDiscount = (formData.hasSAT === 'yes') ? (formSettings?.sat_discount ?? 10000) : 0;
    const discount = ieltsDiscount + satDiscount + returningDiscount;
    return {
      originalFee: baseFee,
      discount,
      finalFee: Math.max(0, baseFee - discount),
    };
  };

  const nextStep = () => {
    // Validate current step before proceeding
    if (step === 1) {
      if (!formData.fullName || !formData.email || !formData.telegramUsername || !formData.institution || !formData.dateOfBirth || !formData.countryAndCity) {
        toast({
          title: "Missing Information",
          description: "Please fill in all required fields",
          variant: "destructive",
        });
        return;
      }
    }

    if (step === 2) {
      if (!formData.experience) {
        toast({
          title: "Missing Experience",
          description: "Please select your MUN experience level",
          variant: "destructive",
        });
        return;
      }
    }

    if (step === 3) {
      const problem = committeesLoading ? 'Committees are still loading.' : preferencesProblem(formData, committees.length);
      if (problem) {
        toast({
          title: "Missing Committees",
          description: problem,
          variant: "destructive",
        });
        return;
      }
    }

    if (step === 4) {
      if (!formData.issueInterest) {
        toast({
          title: "Essay Required",
          description: "Please complete the essay question",
          variant: "destructive",
        });
        return;
      }
    }

    if (step === 5) {
      if (formData.feeAgreement !== 'Yes' || !formData.finalConfirmation || !formData.agreeToTerms) {
        toast({
          title: "Missing Confirmation",
          description: "Please agree to the fee and terms to proceed",
          variant: "destructive",
        });
        return;
      }
    }

    setStep(step + 1);
  };

  const prevStep = () => {
    setStep(step - 1);
  };

  const uploadFile = async (file: File, folder: string): Promise<string | null> => {
    try {
      const fileExt = file.name.split('.').pop();
      const fileName = `${Math.random().toString(36).substring(2)}_${Date.now()}.${fileExt}`;
      const filePath = `${folder}/${fileName}`;

      const { data, error: uploadError } = await supabase.storage
        .from('applications')
        .upload(filePath, file);

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('applications')
        .getPublicUrl(filePath);

      return publicUrl;
    } catch (error) {
      console.error(`Upload failed for ${folder}:`, error);
      return null;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    if (e && e.preventDefault) {
      e.preventDefault();
      e.stopPropagation();
    }
    
    setIsSubmitting(true);

    try {
      // Upload files
      let photoUrl = null;

      if (photoFile) {
        photoUrl = await uploadFile(photoFile, 'photos');
      }

      // Calculate final fee
      const fee = calculateFee();

      // Insert application into database
      const { data, error } = await supabase
        .from('applications')
        .insert({
          user_id: user?.id ?? null,
          full_name: formData.fullName,
          email: formData.email,
          phone: formData.phone || '',
          telegram_username: formData.telegramUsername,
          institution: formData.institution,
          country: formData.countryAndCity,
          date_of_birth: formData.dateOfBirth,
          committee_preference1: formData.committee_preference1,
          committee_preference2: formData.committee_preference2,
          committee_preference3: formData.committee_preference3,
          experience: formData.experience || 'None',
          motivation: `Interest: ${formData.issueInterest}`,
          dietary_restrictions: formData.dietaryRestrictions || null,
          emergency_contact_name: formData.emergencyContact || null,
          emergency_contact_phone: formData.emergencyPhone || null,
          emergency_contact_relation: null,
          has_ielts: formData.hasIELTS === 'yes',
          has_sat: formData.hasSAT === 'yes',
          ielts_score: formData.hasIELTS === 'yes' && formData.ieltsScore
            ? parseFloat(formData.ieltsScore)
            : null,
          sat_score: formData.hasSAT === 'yes' && formData.satScore
            ? parseInt(formData.satScore, 10)
            : null,
          discount_eligibility: Array.isArray(formData.discountEligibility)
            ? formData.discountEligibility.join(', ') || 'None'
            : formData.discountEligibility || 'None',
          fee_agreement: formData.feeAgreement,
          final_confirmation: formData.finalConfirmation,
          payment_amount: fee.finalFee,
          // Explicit status values — DB CHECK constraints reject NULL and the
          // column defaults aren't reliably set in production.
          status: 'pending',
          payment_status: 'pending',
          photo_url: photoUrl,
          ielts_certificate_url: null,
          sat_certificate_url: null,
          certificate_url: null,
          notes: `
Date of Birth: ${formData.dateOfBirth}
Gender: ${formData.gender || 'Not Specified'}
Grade: ${formData.grade || 'N/A'}
Medical Conditions: ${formData.medicalConditions || 'None'}
Previous MUNs: ${formData.previousMUNs || 'N/A'}
Telegram: ${formData.telegramUsername}
Phone: ${formData.phone}
Country/City: ${formData.countryAndCity}
Photo URL: ${photoUrl || 'N/A'}
          `.trim(),
        } as any)
        .select();

      if (error) throw error;

      // Submission succeeded — wipe the saved draft so the next visit starts fresh.
      clearDraft();

      toast({
        title: "Application Submitted!",
        description: "Your registration has been submitted successfully. Check your email for further instructions.",
      });

      // Move to confirmation step
      setStep(6);

      // Redirect to dashboard after 5 seconds
      setTimeout(() => {
        navigate('/dashboard');
      }, 5000);

    } catch (error: any) {
      console.error('Error submitting application:', error);
      toast({
        title: "Submission Failed",
        description: error.message || "There was an error submitting your application. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (checkingApplication) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-diplomatic-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (alreadyApplied) {
    return (
      <div className="page-transition-container min-h-screen flex flex-col bg-gradient-to-b from-white to-diplomatic-50">
        <Navbar />
        <main className="flex-grow pt-20 pb-12 flex items-center justify-center">
          <div className="text-center max-w-md mx-auto px-4">
            <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
              <svg className="w-8 h-8 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <h2 className="text-2xl font-bold text-diplomatic-900 mb-3">Already Applied</h2>
            <p className="text-neutral-600 mb-6">
              You have already submitted an application with this account. Each person may only apply once.
            </p>
            <Link
              to="/dashboard"
              className="inline-block bg-diplomatic-700 text-white px-6 py-3 rounded-lg font-medium hover:bg-diplomatic-800 transition-colors"
            >
              View My Application
            </Link>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  // ── Form closed gate ──────────────────────────────────────────────────────
  if (isEffectivelyClosed) {
    return (
      <div className="page-transition-container min-h-screen flex flex-col bg-gradient-to-b from-white to-diplomatic-50">
        <Navbar />
        <main className="flex-grow pt-20 pb-12 flex items-center justify-center">
          <div className="text-center max-w-lg mx-auto px-6">
            <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-6">
              <AlertCircle className="w-8 h-8 text-red-500" />
            </div>
            <h2 className="text-2xl font-bold text-diplomatic-900 mb-3">Applications Closed</h2>
            <p className="text-neutral-600 mb-6">
              {closedReason ?? 'Delegate applications are not currently open.'}
            </p>
            <Link to="/" className="inline-block bg-diplomatic-700 text-white px-6 py-3 rounded-lg font-medium hover:bg-diplomatic-800 transition-colors">
              Back to Home
            </Link>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="page-transition-container min-h-screen flex flex-col bg-gradient-to-b from-white to-diplomatic-50">
      <Navbar />
      {/* Deadline soon banner */}
      {deadlineSoon && formSettings?.deadline && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 flex items-center justify-center gap-2 text-amber-800 text-sm">
          <Clock size={15} />
          <span>Application deadline: <strong>{new Date(formSettings.deadline).toLocaleString()}</strong></span>
        </div>
      )}
      {pastDelegate && step < 6 && (
        <div className="bg-diplomatic-50 border-b border-diplomatic-100 px-4 py-2 text-center text-diplomatic-900 text-sm">
          <strong>Welcome back!</strong>{' '}
          You were a delegate at {/turon/i.test(pastDelegate.event) ? pastDelegate.event : `TuronMUN ${pastDelegate.event}`}
          {pastDelegate.award ? <>, <strong>{pastDelegate.award}</strong></> : ''}.
          {returningDiscount > 0 && <> Your returning-delegate discount of <strong>{returningDiscount.toLocaleString()} UZS</strong> is included in your fee.</>}
        </div>
      )}
      {/* Draft restored banner */}
      {restoredAt && step < 6 && (
        <div className="bg-emerald-50 border-b border-emerald-200 px-4 py-2 flex items-center justify-center gap-3 text-emerald-800 text-sm">
          <Save size={15} />
          <span>Restored your saved draft from <strong>{restoredAt.toLocaleString()}</strong>. You can carry on where you left off.</span>
          <button
            onClick={() => { if (confirm('Discard the saved draft and start over?')) { clearDraft(); window.location.reload(); } }}
            className="ml-2 text-emerald-700 underline hover:text-emerald-900 text-xs"
          >
            Start over
          </button>
        </div>
      )}
      <main className="flex-grow pt-20 pb-12">
        <RegistrationContent
          step={step}
          formData={formData}
          isSubmitting={isSubmitting}
          calculateFee={calculateFee}
          handleChange={handleChange}
          nextStep={nextStep}
          prevStep={prevStep}
          handleSubmit={handleSubmit}
          photoFile={photoFile}
          updatePhotoFile={setPhotoFile}
          stepLabels={formSettings?.step_labels}
          formQuestions={formSettings?.form_questions}
        />
      </main>
      <Footer />

      {/* Dev Helper - Fill Test Data (development only) */}
      {import.meta.env.DEV && (
        <div className="fixed bottom-6 right-6 z-[9999]">
          <button
            onClick={fillTestData}
            className="bg-diplomatic-800 text-white px-5 py-2.5 rounded-full text-xs font-bold hover:bg-diplomatic-900 shadow-2xl border border-white/20 transition-all active:scale-95"
            type="button"
          >
            DEBUG: Fill Test Data
          </button>
        </div>
      )}
    </div>
  );
};

export default Registration;

