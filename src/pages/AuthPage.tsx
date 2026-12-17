import { useState, type FormEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { ApiError } from '../lib/api.ts';
import { Link, useRouter } from '../lib/router.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { EditorialImage, MEDIA } from '../lib/media.tsx';

interface AuthPageProps {
  mode: 'login' | 'signup';
}

export function AuthPage({ mode }: AuthPageProps) {
  const { login, signup, showToast } = useAuth();
  const { navigate, params } = useRouter();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isSignup = mode === 'signup';
  const requestedTool = params.get('tool');
  const requestedPlan = params.get('plan');

  const resolveDestination = () => {
    if (requestedTool) return `/generator?tool=${encodeURIComponent(requestedTool)}`;
    if (requestedPlan === 'starter' || requestedPlan === 'pro') {
      return `/billing?plan=${encodeURIComponent(requestedPlan)}`;
    }
    return '/dashboard';
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    if (isSignup && name.trim().length < 2) {
      setError('Enter your full name (at least 2 characters).');
      return;
    }
    if (!email.trim().includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    if (isSignup && password.length < 8) {
      setError('Choose a password with at least 8 characters.');
      return;
    }

    setSubmitting(true);
    try {
      if (isSignup) {
        await signup(name.trim(), email.trim(), password);
        showToast('Account created. You have 5 free generations this month.', 'success');
      } else {
        await login(email.trim(), password);
        showToast('Signed in successfully.', 'success');
      }
      navigate(resolveDestination(), { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Something went wrong. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF9FC] grid grid-cols-1 lg:grid-cols-12">
      <div className="lg:col-span-6 flex flex-col justify-between px-6 sm:px-12 lg:px-16 py-8">
        <div>
          <Link
            to="/"
            className="font-display text-lg font-bold tracking-tight text-[#181326] whitespace-nowrap"
          >
            BIZMATE AI
          </Link>
        </div>

        <div className="w-full max-w-md mx-auto py-12">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#181326]">
            {isSignup ? 'Create your account' : 'Sign in to your workspace'}
          </h1>
          <p className="mt-2 text-sm text-[#484257]">
            {isSignup
              ? 'Start with 5 free AI marketing generations each month. No card required.'
              : 'Access your saved business profiles, drafts, and monthly credits.'}
          </p>

          {error && (
            <div
              role="alert"
              className="mt-6 p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B]"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
            {isSignup && (
              <div>
                <label htmlFor="auth-name" className="block text-sm font-medium text-[#181326] mb-1.5">
                  Full name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  autoComplete="name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ananya Sharma"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CFC7E2] rounded-lg text-[#181326] placeholder:text-[#6C657C]/70 focus:border-[#5235B8] min-h-[44px]"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-sm font-medium text-[#181326] mb-1.5">
                Email address
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@yourbusiness.com"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#CFC7E2] rounded-lg text-[#181326] placeholder:text-[#6C657C]/70 focus:border-[#5235B8] min-h-[44px]"
              />
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-sm font-medium text-[#181326] mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={isSignup ? 'new-password' : 'current-password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isSignup ? 'At least 8 characters' : 'Enter your password'}
                  className="w-full pl-3.5 pr-11 py-2.5 text-sm bg-white border border-[#CFC7E2] rounded-lg text-[#181326] placeholder:text-[#6C657C]/70 focus:border-[#5235B8] min-h-[44px]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-9 h-9 rounded-md text-[#6C657C] hover:text-[#181326]"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full mt-2 inline-flex items-center justify-center px-4 py-2.5 text-sm font-medium text-white bg-[#5235B8] hover:bg-[#42299A] disabled:opacity-60 rounded-lg transition-colors min-h-[44px]"
            >
              {submitting
                ? isSignup
                  ? 'Creating account...'
                  : 'Signing in...'
                : isSignup
                  ? 'Create free account'
                  : 'Sign in'}
            </button>
          </form>

          <p className="mt-6 text-sm text-[#484257]">
            {isSignup ? 'Already have an account? ' : 'New to BIZMATE AI? '}
            <Link
              to={isSignup ? '/login' : '/signup'}
              className="font-medium text-[#5235B8] hover:text-[#42299A] hover:underline underline-offset-4"
            >
              {isSignup ? 'Sign in' : 'Create a free account'}
            </Link>
          </p>
        </div>

        <p className="text-xs text-[#6C657C]">
          Smarter Marketing. Simpler Business.
        </p>
      </div>

      <div className="hidden lg:block lg:col-span-6 p-6 bg-[#F4F1FA] border-l border-[#E6E1F0]">
        <div className="h-full flex flex-col justify-between gap-6">
          <EditorialImage
            src={MEDIA.bakeryDesk}
            alt="Minimalist home-bakery packing desk with a cream pastry box tied with lilac twine"
            caption="BIZMATE AI workspace"
            containerClassName="flex-1 rounded-2xl border border-[#E6E1F0]"
          />
          <div className="px-2 pb-2 max-w-lg">
            <p className="font-display text-xl font-semibold text-[#181326] text-balance">
              Captions, WhatsApp broadcasts, Reel scripts, and weekly calendars in one calm place.
            </p>
            <p className="mt-2 text-sm text-[#484257]">
              Passwords are salted and hashed on the server, and your generated history stays tied
              strictly to your account.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
