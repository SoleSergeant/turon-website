import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Mail, Lock, User, Eye, EyeOff, ArrowRight, Check, AlertCircle } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import { CustomButton } from '../components/ui/custom-button';
import { useAuth } from '../hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { useContent, useFill, rich } from '@/content/store';

import { safeNext } from '@/lib/safeUrl';
import { HUB_URL } from '@/lib/domains';
import { CheckedForm, FieldProblem } from '@/components/CheckedForm';
import GoogleIcon from '@/components/GoogleIcon';
import { plainError } from '@/lib/plainError';
const Signup = () => {
  const regText = useContent('registration');
  const fill = useFill();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectTo = safeNext(searchParams.get('redirect'), '/dashboard');
  const { signup, signInWithGoogle, isLoading, error, setError } = useAuth();
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    password: '',
    confirmPassword: '',
  });

  const handleGoogleSignup = async () => {
    const result = await signInWithGoogle();
    if (!result.success) {
      console.error('Google signup failed:', result.error);
    }
  };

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

    const result = await signup(formData.email, formData.password, formData.fullName);

    if (result.success) {
      // Auto sign-in immediately after account creation
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: formData.email,
        password: formData.password,
      });

      if (!signInError) {
        navigate(redirectTo, { replace: true });
      } else {
        // If auto-login fails (e.g. email confirmation required), show a friendly message
        setSuccessMessage('Account created! Please check your email to confirm, then sign in.');
      }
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

  const features = [
    'Apply as a delegate or chair',
    'Follow your application',
    'See your committee, country and schedule',
    'Download your certificates'
  ];

  return (
    <div className="page-transition-container min-h-screen flex flex-col bg-gradient-to-b from-white to-diplomatic-50">
      <Navbar />
      <main className="flex-grow pt-28 pb-16">
        <div className="container mx-auto px-4">
          <motion.div
            variants={containerVariants}
            animate="visible"
            className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center max-w-5xl mx-auto"
          >
            {/* Left Side - Features */}
            <motion.div variants={itemVariants} className="hidden lg:block">
              <h2 className="text-3xl font-bold text-diplomatic-900 mb-8">Join TuronMUN</h2>
              <div className="space-y-4">
                {features.map((feature, index) => (
                  <motion.div
                    key={index}
                    variants={itemVariants}
                    className="flex items-start gap-3"
                  >
                    <Check className="text-diplomatic-600 mt-1 flex-shrink-0" size={14} strokeWidth={1.5} />
                    <span className="text-neutral-700">{feature}</span>
                  </motion.div>
                ))}
              </div>
              <motion.div
                variants={itemVariants}
                className="mt-8 p-6 bg-diplomatic-50 rounded-xl border border-diplomatic-200"
              >
                <p className="text-sm text-diplomatic-700">
                  <span className="font-semibold">Tip:</span> {fill(regText.signup_tip)}
                </p>
              </motion.div>
            </motion.div>

            {/* Right Side - Form */}
            <motion.div variants={itemVariants}>
              <div className="text-center mb-8 lg:text-left">
                <h1 className="text-4xl font-bold text-diplomatic-900 mb-2">Create your account</h1>
                <p className="text-neutral-600">One account for TuronMUN and Turon Debate</p>
              </div>

              {/* Error Message */}
              {error && (
                <motion.div
                  variants={itemVariants}
                  role="alert"
                className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-start gap-3 mb-6"
                >
                  <AlertCircle className="text-red-600 flex-shrink-0 mt-0.5" size={20} />
                  <div>
                    <p className="text-red-800 font-medium">We couldn't create your account</p>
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
                  <Check className="text-green-600 flex-shrink-0 mt-0.5" size={16} strokeWidth={2} />
                  <p className="text-green-800">{successMessage}</p>
                </motion.div>
              )}

              <div className="bg-white rounded-2xl shadow-elegant border border-neutral-100 p-8">
                <CheckedForm
                  onSubmit={handleSubmit}
                  className="space-y-5"
                  check={() => ({
                    confirmPassword: !!formData.confirmPassword && formData.password !== formData.confirmPassword && 'The two passwords are not the same.',
                    terms: !agreed && 'Please agree to the privacy policy.',
                  })}
                >
                  {/* Full Name Field */}
                  <div>
                    <label htmlFor="fullName" className="block text-sm font-medium text-neutral-700 mb-2">
                      Full name
                    </label>
                    <div className="relative">
                      <User className="absolute left-3 top-3.5 text-diplomatic-500" size={20} />
                      <input
                        type="text"
                        id="fullName"
                        name="fullName"
                        value={formData.fullName}
                        onChange={handleChange}
                        className="w-full pl-10 pr-4 py-3 rounded-lg border border-neutral-300 focus:outline-none focus:ring-2 focus:ring-diplomatic-500 focus:border-transparent transition-all"
                        placeholder="First and last name"
                        autoComplete="name"
                        required
                      />
                    </div>
                    <FieldProblem of="fullName" />
                  </div>

                  {/* Email Field */}
                  <div>
                    <label htmlFor="email" className="block text-sm font-medium text-neutral-700 mb-2">
                      Email
                    </label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-3.5 text-diplomatic-500" size={20} />
                      <input
                        type="email"
                        id="email"
                        name="email"
                        value={formData.email}
                        onChange={handleChange}
                        className="w-full pl-10 pr-4 py-3 rounded-lg border border-neutral-300 focus:outline-none focus:ring-2 focus:ring-diplomatic-500 focus:border-transparent transition-all"
                        placeholder="your@email.com"
                        autoComplete="email"
                        required
                      />
                    </div>
                    <FieldProblem of="email" />
                  </div>

                  {/* Password Field */}
                  <div>
                    <label htmlFor="password" className="block text-sm font-medium text-neutral-700 mb-2">
                      Password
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
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-md absolute right-1 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-neutral-700 transition-colors"
                      >
                        {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                    <p className="mt-1 text-xs text-neutral-600">At least 8 characters.</p>
                    <FieldProblem of="password" />
                  </div>

                  {/* Confirm Password Field */}
                  <div>
                    <label htmlFor="confirmPassword" className="block text-sm font-medium text-neutral-700 mb-2">
                      Password again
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
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                        aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-md absolute right-1 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-neutral-700 transition-colors"
                      >
                        {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                    <FieldProblem of="confirmPassword" />
                  </div>

                  {/* Terms Checkbox */}
                  <div>
                  <label className="flex items-start gap-3 cursor-pointer py-1">
                    <input id="terms" type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 rounded border-neutral-400 accent-diplomatic-600" />
                    <span className="text-sm text-neutral-600">
                      I agree to the{' '}
                      <a href={`${HUB_URL}/privacy`} target="_blank" rel="noopener noreferrer" className="text-diplomatic-600 hover:text-diplomatic-700 font-medium underline underline-offset-2">
                        Privacy Policy
                      </a>
                    </span>
                  </label>
                  <FieldProblem of="terms" />
                  </div>

                  {/* Submit Button */}
                  <CustomButton
                    type="submit"
                    variant="accent"
                    size="lg"
                    disabled={isLoading}
                    className="w-full group"
                  >
                    {isLoading ? 'Creating your account…' : 'Create account'}
                    {!isLoading && <ArrowRight className="transition-transform group-hover:translate-x-1" size={18} />}
                  </CustomButton>
                </CheckedForm>

                {/* Divider */}
                <div className="flex items-center gap-4 my-6">
                  <div className="flex-1 h-px bg-neutral-200"></div>
                  <span className="text-sm text-neutral-500">or</span>
                  <div className="flex-1 h-px bg-neutral-200"></div>
                </div>

                {/* Google Signup Button */}
                <button
                  type="button"
                  onClick={handleGoogleSignup}
                  disabled={isLoading}
                  className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-lg border border-neutral-200 hover:border-neutral-300 hover:bg-neutral-50 transition-colors disabled:opacity-70 font-medium text-neutral-700"
                >
                  <GoogleIcon />
                  Continue with Google
                </button>

              </div>

              {/* Sign In Link */}
              <motion.div variants={itemVariants} className="text-center mt-6">
                <p className="text-neutral-600">
                  Already have an account?{' '}
                  <Link to="/login" className="inline-block py-2 text-diplomatic-600 hover:text-diplomatic-700 font-semibold">
                    Sign in
                  </Link>
                </p>
              </motion.div>
            </motion.div>
          </motion.div>
        </div>
      </main>
      <Footer />
    </div>
  );
};

export default Signup;
