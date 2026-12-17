import { Component, useEffect, type ErrorInfo, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { RouterProvider, useRouter } from './lib/router.tsx';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { LandingPage } from './pages/LandingPage.tsx';
import { AuthPage } from './pages/AuthPage.tsx';
import { PricingPage } from './pages/PricingPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { GeneratorPage } from './pages/GeneratorPage.tsx';
import { HistoryPage } from './pages/HistoryPage.tsx';
import { ProfilePage } from './pages/ProfilePage.tsx';
import { BillingPage } from './pages/BillingPage.tsx';
import { AdminPage } from './pages/AdminPage.tsx';

class ErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled UI error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FAF9FC] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#E6E1F0] rounded-2xl p-8 text-center">
            <h1 className="font-display text-2xl font-semibold text-[#181326]">
              Something went wrong
            </h1>
            <p className="mt-2 text-sm text-[#484257]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 px-4 py-2.5 text-sm font-medium text-white bg-[#5235B8] hover:bg-[#42299A] rounded-lg min-h-[42px]"
            >
              Reload application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { navigate } = useRouter();

  useEffect(() => {
    if (!user) {
      navigate('/login', { replace: true });
    }
  }, [user, navigate]);

  if (!user) {
    return <AuthPage mode="login" />;
  }
  return <>{children}</>;
}

function GuestOnlyRoute({ mode }: { mode: 'login' | 'signup' }) {
  const { user } = useAuth();
  const { navigate, params } = useRouter();

  useEffect(() => {
    if (!user) return;
    const requestedTool = params.get('tool');
    const requestedPlan = params.get('plan');
    if (requestedTool) {
      navigate(`/generator?tool=${encodeURIComponent(requestedTool)}`, { replace: true });
      return;
    }
    if (requestedPlan === 'starter' || requestedPlan === 'pro') {
      navigate(`/billing?plan=${encodeURIComponent(requestedPlan)}`, { replace: true });
      return;
    }
    navigate('/dashboard', { replace: true });
  }, [user, navigate, params]);

  if (user) return <DashboardPage />;
  return <AuthPage mode={mode} />;
}

function ToastRegion() {
  const { toast, dismissToast } = useAuth();
  if (!toast) return null;

  const toneClass =
    toast.tone === 'success'
      ? 'bg-[#181326] text-white border-[#181326]'
      : toast.tone === 'error'
        ? 'bg-[#991B1B] text-white border-[#991B1B]'
        : 'bg-white text-[#181326] border-[#CFC7E2]';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 max-w-sm w-[calc(100vw-2.5rem)] animate-enter"
    >
      <div
        className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-sm shadow-sm ${toneClass}`}
      >
        <span className="leading-snug">{toast.text}</span>
        <button
          type="button"
          onClick={dismissToast}
          aria-label="Dismiss notification"
          className="opacity-75 hover:opacity-100 shrink-0 p-1"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

function AppRoutes() {
  const { pathname } = useRouter();

  switch (pathname) {
    case '/':
      return <LandingPage />;
    case '/login':
      return <GuestOnlyRoute mode="login" />;
    case '/signup':
      return <GuestOnlyRoute mode="signup" />;
    case '/pricing':
      return <PricingPage />;
    case '/dashboard':
      return (
        <ProtectedRoute>
          <DashboardPage />
        </ProtectedRoute>
      );
    case '/generator':
      return (
        <ProtectedRoute>
          <GeneratorPage />
        </ProtectedRoute>
      );
    case '/history':
      return (
        <ProtectedRoute>
          <HistoryPage />
        </ProtectedRoute>
      );
    case '/profile':
      return (
        <ProtectedRoute>
          <ProfilePage />
        </ProtectedRoute>
      );
    case '/billing':
      return (
        <ProtectedRoute>
          <BillingPage />
        </ProtectedRoute>
      );
    case '/admin':
      return (
        <ProtectedRoute>
          <AdminPage />
        </ProtectedRoute>
      );
    default:
      return <LandingPage />;
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <RouterProvider>
        <AuthProvider>
          <AppRoutes />
          <ToastRegion />
        </AuthProvider>
      </RouterProvider>
    </ErrorBoundary>
  );
}
