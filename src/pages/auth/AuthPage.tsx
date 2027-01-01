import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, ShieldCheck } from 'lucide-react';
import { authService } from '../../services';
import { useAuth } from '../../context/AuthContext';
import { SIGNUP_ROLE_OPTIONS } from '../../config/roles';
import type { SignupRole } from '../../types';
import { Alert, Button, Card, Input, Select } from '../../components/ui';
import { BrandLogo } from '../../components/layout/BrandLogo';
import { SetupNoticeBanner } from '../../components/layout/SetupNoticeBanner';

type AuthMode = 'login' | 'signup';

export function AuthPage() {
  const { configured, refreshAccount } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<SignupRole>('org_admin');
  const [ngoName, setNgoName] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const selectedRoleOption = SIGNUP_ROLE_OPTIONS.find((item) => item.value === role);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError(null);
    setNotice(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!configured) {
      setError('Connect Supabase in your .env file before signing in or creating an account.');
      return;
    }

    if (mode === 'signup') {
      if (fullName.trim().length < 2) {
        setError('Please enter your full name.');
        return;
      }
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (role === 'ngo_recipient' && ngoName.trim().length < 2) {
        setError('Please enter your NGO or recipient organisation name.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        const res = await authService.signIn(email, password);
        if (res.error) {
          setError(res.error);
          return;
        }
        await refreshAccount();
        navigate('/', { replace: true });
      } else {
        const res = await authService.signUp({
          email,
          password,
          fullName,
          phone,
          role,
          ngoName,
        });
        if (res.error) {
          setError(res.error);
          return;
        }
        if (res.data?.needsEmailConfirmation) {
          setNotice(
            'Account created! Please open your email inbox and click the confirmation link from Supabase, then return here to sign in.'
          );
          setMode('login');
          setPassword('');
          return;
        }
        await refreshAccount();
        navigate('/', { replace: true });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface-base lg:grid lg:grid-cols-12">
      {/* Left sustainability panel */}
      <div className="flex flex-col justify-between bg-brand-900 px-6 py-8 text-white lg:col-span-5 lg:px-10 lg:py-12">
        <BrandLogo dark />

        <div className="my-8 max-w-md space-y-5 lg:my-0">
          <h1 className="text-3xl font-semibold tracking-tight leading-tight">
            Smart food waste prevention for institutional kitchens.
          </h1>
          <p className="text-sm leading-relaxed text-brand-100">
            MealMitra helps hostels, college canteens, and restaurants prepare
            accurate quantities, monitor daily waste, and coordinate safe surplus
            redistribution to verified recipients.
          </p>

          <ul className="space-y-3 pt-2 text-sm text-brand-50">
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-300" />
              <span>
                Tailored workflows: attendance and meal registrations for hostels
                &amp; canteens, orders and sales for restaurants.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-300" />
              <span>
                Strict role-based access and organisation isolation enforced via
                Supabase Row-Level Security.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-300" />
              <span>
                Clean service layer structured for future Python FastAPI demand
                prediction and analytics.
              </span>
            </li>
          </ul>
        </div>

        <p className="text-xs text-brand-200/90">
          MealMitra Foundation · No fabricated metrics or sample results shown as real data.
        </p>
      </div>

      {/* Right auth form */}
      <div className="flex items-center justify-center px-4 py-10 sm:px-6 lg:col-span-7 lg:px-12">
        <div className="w-full max-w-md space-y-4">
          {!configured && <SetupNoticeBanner />}

          <Card>
            <div className="mb-6 grid grid-cols-2 rounded-lg bg-surface-subtle p-1">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`rounded-md py-2 text-sm font-medium transition-colors ${
                  mode === 'login'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => switchMode('signup')}
                className={`rounded-md py-2 text-sm font-medium transition-colors ${
                  mode === 'signup'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Create Account
              </button>
            </div>

            <div className="mb-5">
              <h2 className="text-xl font-semibold text-slate-900">
                {mode === 'login'
                  ? 'Welcome back to MealMitra'
                  : 'Create your MealMitra account'}
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                {mode === 'login'
                  ? 'Sign in with your email and password to open your role dashboard.'
                  : 'Select your role below to begin setup.'}
              </p>
            </div>

            {error && (
              <Alert tone="danger" className="mb-4">
                {error}
              </Alert>
            )}
            {notice && (
              <Alert tone="success" className="mb-4">
                {notice}
              </Alert>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'signup' && (
                <>
                  <Input
                    label="Full name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Priya Sharma"
                    autoComplete="name"
                  />

                  <Select
                    label="Account role"
                    value={role}
                    onChange={(e) => setRole(e.target.value as SignupRole)}
                    options={SIGNUP_ROLE_OPTIONS.map((opt) => ({
                      value: opt.value,
                      label: opt.label,
                    }))}
                    hint={selectedRoleOption?.description}
                  />

                  {role === 'ngo_recipient' && (
                    <Input
                      label="NGO / Recipient organisation name"
                      type="text"
                      required
                      value={ngoName}
                      onChange={(e) => setNgoName(e.target.value)}
                      placeholder="e.g. Hope Community Kitchen"
                    />
                  )}

                  <Input
                    label="Phone number (optional)"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="e.g. +91 98765 43210"
                    autoComplete="tel"
                  />
                </>
              )}

              <Input
                label="Email address"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
              />

              <Input
                label="Password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter your password'}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              />

              <Button
                type="submit"
                size="lg"
                loading={submitting}
                className="w-full"
              >
                {mode === 'login' ? 'Sign In' : 'Create Account'}
              </Button>
            </form>

            {mode === 'signup' && (
              <div className="mt-5 flex items-start gap-2 rounded-lg border border-surface-border bg-surface-base px-3 py-2.5 text-xs text-slate-600">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
                <p>
                  <strong>Platform Admin</strong> accounts cannot be created during
                  signup. They are assigned only inside the database by the project
                  owner.
                </p>
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
