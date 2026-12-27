import React from 'react';
import { motion } from 'framer-motion';
import RegistrationSteps from './RegistrationSteps';
import DynamicFormStep from './DynamicFormStep';
import AdditionalInfoStep from './AdditionalInfoStep';
import ConfirmationStep from './ConfirmationStep';
import type { FormQuestion } from '@/hooks/useFormSettings';
import { questionsForStep } from '@/lib/defaultQuestions';
import { Link } from 'react-router-dom';

interface RegistrationContentProps {
  step: number;
  formData: any;
  isSubmitting: boolean;
  calculateFee: () => { originalFee: number; discount: number; finalFee: number };
  handleChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => void;
  nextStep: () => void;
  prevStep: () => void;
  handleSubmit: (e: React.FormEvent) => Promise<void>;
  stepLabels?: string[];
  formQuestions?: FormQuestion[];  // if provided, use dynamic rendering
}

const STEP_SUBTITLES: Record<number, string> = {
  1: 'Please provide your basic information for registration',
  2: 'Tell us about your MUN experience and background',
  3: 'Select your preferred committees in order of preference',
  4: 'Share your interests and motivation',
  5: 'Final details and confirmation',
};

const RegistrationContent: React.FC<RegistrationContentProps> = ({
  step,
  formData,
  isSubmitting,
  calculateFee,
  handleChange,
  nextStep,
  prevStep,
  handleSubmit,
  stepLabels,
  formQuestions,
}) => {
  const fee = calculateFee();

  const resolvedLabels = stepLabels ?? [
    'Personal Info', 'Experience', 'Committees', 'Essays', 'Details',
  ];

  return (
    <div className="container">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="mb-12 text-center"
      >
        <motion.span
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.2 }}
          className="chip-gold mb-3"
        >
          Delegate Application
        </motion.span>
        <h1 className="text-4xl md:text-5xl font-display font-bold text-diplomatic-900 mb-6">
          Apply as a delegate
        </h1>
        <p className="text-lg text-neutral-600 max-w-2xl mx-auto mb-6">
          Five short pages, about ten minutes. Your answers are saved in this browser as you go.
        </p>
      </motion.div>

      {/* Registration steps indicator */}
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 }}>
        <RegistrationSteps currentStep={step} labels={stepLabels} />
      </motion.div>

      {/* Registration form */}
      <div className="max-w-3xl mx-auto" id="registration-form-section" style={{ scrollMarginTop: '80px' }}>
        <motion.div
          key={`step-${step}`}
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -20 }}
          transition={{ duration: 0.3 }}
        >
          {step <= 4 && (
            <DynamicFormStep
              stepTitle={`Page ${step}: ${resolvedLabels[step - 1]}`} stepSubtitle={STEP_SUBTITLES[step]}
              questions={questionsForStep('delegate', formQuestions, step)} formData={formData}
              handleChange={handleChange} nextStep={nextStep} prevStep={prevStep} isFirst={step === 1}
            />
          )}

          {step === 5 && (
            <AdditionalInfoStep
              formData={formData} handleChange={handleChange}
              calculateFee={calculateFee} handleSubmit={handleSubmit}
              prevStep={prevStep} isSubmitting={isSubmitting}
            />
          )}

          {step === 6 && <ConfirmationStep fee={fee} />}
        </motion.div>
        {step <= 5 && (
          <p className="mt-4 text-center text-sm">
            <Link to="/register" className="inline-block py-2 text-diplomatic-700 underline underline-offset-2">← Back to registration</Link>
          </p>
        )}
      </div>
    </div>
  );
};

export default RegistrationContent;
