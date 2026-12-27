import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Mail, Lock, Eye, EyeOff, ArrowRight, AlertCircle, Check } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import { CustomButton } from '../components/ui/custom-button';
import { useAuth } from '../hooks/useAuth';

import { safeNext } from '@/lib/safeUrl';
import { CheckedForm, FieldProblem } from '@/components/CheckedForm';
import GoogleIcon from '@/components/GoogleIcon';
import { plainError } from '@/lib/plainError';
const Login = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectTo = safeNext(searchParams.get('redirect'), '/');
  const { login, signInWithGoogle, isLoading, error, setError } = useAuth();
  const [showPassword, setShowPassword] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [formData, setFormData] = useState({
    email: '',
    password: '',
  });

  const handleGoogleLogin = async () => {
    const result = await signInWithGoogle(redirectTo);
    if (!result.success) {
      console.error('Google login failed:', result.error);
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

    const result = await login(formData.email, formData.password);

    if (result.success) {
      navigate(redirectTo, { replace: true });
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
            {/* Header */}
            <motion.div variants={itemVariants} className="text-center mb-8">
              <h1 className="text-4xl font-bold text-diplomatic-900 mb-2">Welcome Back</h1>
              <p className="text-neutral-600">Sign in to your TuronMUN account</p>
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
                  <p className="text-red-800 font-medium">We couldn't sign you in</p>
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

            {/* Form Card */}
            <motion.div
              variants={itemVariants}
              className="bg-white rounded-2xl shadow-elegant border border-neutral-100 p-8"
            >
              <CheckedForm onSubmit={handleSubmit} className="space-y-6">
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
                      autoComplete="current-password"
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
                  <FieldProblem of="password" />
                </div>

                {/* Everyone stays signed in until they sign out. */}
                <div className="flex items-center justify-end text-sm">
                  <Link to="/reset-password" className="inline-block py-2 text-diplomatic-600 hover:text-diplomatic-700 font-medium">
                    Forgot your password?
                  </Link>
                </div>

                {/* Submit Button */}
                <CustomButton
                  type="submit"
                  variant="accent"
                  size="lg"
                  disabled={isLoading}
                  className="w-full group"
                >
                  {isLoading ? 'Signing in…' : 'Sign in'}
                  {!isLoading && <ArrowRight className="transition-transform group-hover:translate-x-1" size={18} />}
                </CustomButton>
              </CheckedForm>

              {/* Divider */}
              <div className="flex items-center gap-4 my-6">
                <div className="flex-1 h-px bg-neutral-200"></div>
                <span className="text-sm text-neutral-500">or</span>
                <div className="flex-1 h-px bg-neutral-200"></div>
              </div>

              {/* Google Login Button */}
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={isLoading}
                className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-lg border border-neutral-200 hover:border-neutral-300 hover:bg-neutral-50 transition-colors disabled:opacity-70 font-medium text-neutral-700"
              >
                <GoogleIcon />
                Continue with Google
              </button>

            </motion.div>

            {/* Sign Up Link */}
            <motion.div variants={itemVariants} className="text-center mt-6">
              <p className="text-neutral-600">
                Don't have an account?{' '}
                <Link to="/signup" className="inline-block py-2 text-diplomatic-600 hover:text-diplomatic-700 font-semibold">
                  Sign up
                </Link>
              </p>
            </motion.div>
          </motion.div>
        </div>
      </main>
      <Footer />
    </div>
  );
};

export default Login;
