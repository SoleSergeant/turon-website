import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Lock, Eye, EyeOff, ArrowRight, AlertCircle, CheckCircle, ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import { CustomButton } from '../components/ui/custom-button';
import { supabase } from '@/integrations/supabase/client';
import { CheckedForm, FieldProblem } from '@/components/CheckedForm';
import { plainError } from '@/lib/plainError';

const ResetPasswordChange = () => {
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<{ message: string } | null>(null);
  const [successMessage, setSuccessMessage] = useState('');
  const [formData, setFormData] = useState({
    password: '',
    confirmPassword: '',
  });

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSuccessMessage('');
    setError(null);

    try {
      setIsLoading(true);

      // Update password using Supabase
      const { error: updateError } = await supabase.auth.updateUser({
        password: formData.password,
      });

      if (updateError) {
        setError({
          message: updateError.message || 'Failed to update password',
        });
        return;
      }

      setSuccessMessage('Password updated. Taking you to sign in…');
      setFormData({ password: '', confirmPassword: '' });

      setTimeout(() => {
        navigate('/login');
      }, 3000);
    } catch (err: any) {
      setError({
        message: err.message || 'An error occurred while updating password',
      });
    } finally {
      setIsLoading(false);
    }
  };

  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: { staggerChildren: 0.1, delayChildren: 0.2 }
    }
  };

  const itemVariants = {
    hidden: { opacity: 0, y: 20 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.5 } }
  };

  return (
    <div className="page-transition-container min-h-screen flex flex-col bg-gradient-to-b from-white to-diplomatic-50">
      <Navbar />
      <main className="flex-grow pt-28 pb-16 flex items-center justify-center">
        <div className="container mx-auto px-4">
          <motion.div
            variants={containerVariants}
            animate="visible"
            className="max-w-md mx-auto"
          >
            {/* Back Button */}
            <motion.div variants={itemVariants} className="mb-6">
              <button
                onClick={() => navigate('/login')}
                className="inline-flex items-center gap-2 text-diplomatic-600 hover:text-diplomatic-700 font-medium transition-colors"
              >
                <ArrowLeft size={18} />
                Back to sign in
              </button>
            </motion.div>

            {/* Header */}
            <motion.div variants={itemVariants} className="text-center mb-8">
              <h1 className="text-4xl font-bold text-diplomatic-900 mb-2">Choose a new password</h1>
              <p className="text-neutral-600">Enter your new password below</p>
            </motion.div>

            {/* Error Message */}
            {error && (
              <motion.div
                variants={itemVariants}
                role="alert"
                className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-start gap-3 mb-6"
              >
                <AlertCircle className="text-red-600 flex-shrink-0 mt-0.5" size={20} />
                <div>
                  <p className="text-red-800 font-medium">Your password was not changed</p>
                  <p className="text-red-700 text-sm">{plainError(error.message)}</p>
                </div>
              </motion.div>
            )}

            {/* Success Message */}
            {successMessage && (
              <motion.div
                variants={itemVariants}
                className="bg-green-50 border border-green-200 rounded-lg p-4 flex items-start gap-3 mb-6"
              >
                <CheckCircle className="text-green-600 flex-shrink-0 mt-0.5" size={20} />
                <div>
                  <p className="text-green-800 font-medium">Success!</p>
                  <p className="text-green-700 text-sm">{successMessage}</p>
                </div>
              </motion.div>
            )}

            {/* Form Card */}
            <motion.div
              variants={itemVariants}
              className="bg-white rounded-2xl shadow-elegant border border-neutral-100 p-8"
            >
              <CheckedForm
                onSubmit={handleSubmit}
                className="space-y-6"
                check={() => ({ confirmPassword: !!formData.confirmPassword && formData.password !== formData.confirmPassword && 'The two passwords are not the same.' })}
              >
                {/* New Password Field */}
                <div>
                  <label htmlFor="password" className="block text-sm font-medium text-neutral-700 mb-2">
                    New password
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-3.5 text-diplomatic-500" size={20} />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      id="password"
                      name="password"
                      value={formData.password}
                      onChange={handleChange}
                      className="w-full pl-10 pr-12 py-3 rounded-lg border border-neutral-300 focus:outline-none focus:ring-2 focus:ring-diplomatic-500 focus:border-transparent transition-all"
                      placeholder="••••••••"
                      autoComplete="new-password"
                      minLength={8}
                      required
                      disabled={isLoading}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-md absolute right-1 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-neutral-700"
                      disabled={isLoading}
                    >
                      {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                    </button>
                  </div>
                  <p className="text-xs text-neutral-500 mt-2">
                    At least 8 characters.
                  </p>
                  <FieldProblem of="password" />
                </div>

                {/* Confirm Password Field */}
                <div>
                  <label htmlFor="confirmPassword" className="block text-sm font-medium text-neutral-700 mb-2">
                    New password again
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-3.5 text-diplomatic-500" size={20} />
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      id="confirmPassword"
                      name="confirmPassword"
                      value={formData.confirmPassword}
                      onChange={handleChange}
                      className="w-full pl-10 pr-12 py-3 rounded-lg border border-neutral-300 focus:outline-none focus:ring-2 focus:ring-diplomatic-500 focus:border-transparent transition-all"
                      placeholder="••••••••"
                      autoComplete="new-password"
                      minLength={8}
                      required
                      disabled={isLoading}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-md absolute right-1 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-neutral-700"
                      disabled={isLoading}
                    >
                      {showConfirmPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                    </button>
                  </div>
                  <FieldProblem of="confirmPassword" />
                </div>

                {/* Submit Button */}
                <CustomButton
                  type="submit"
                  variant="accent"
                  size="lg"
                  disabled={isLoading}
                  className="w-full group"
                >
                  {isLoading ? 'Saving…' : 'Save new password'}
                  {!isLoading && <ArrowRight className="transition-transform group-hover:translate-x-1" size={18} />}
                </CustomButton>
              </CheckedForm>
            </motion.div>

            {/* Info Box */}
            <motion.div variants={itemVariants} className="mt-6 p-4 bg-blue-50 border border-blue-200 rounded-lg">
              <p className="text-sm text-blue-700">
                <strong>Tip:</strong> Use a strong password with a mix of uppercase, lowercase, numbers, and special characters for better security.
              </p>
            </motion.div>
          </motion.div>
        </div>
      </main>
      <Footer />
    </div>
  );
};

export default ResetPasswordChange;
