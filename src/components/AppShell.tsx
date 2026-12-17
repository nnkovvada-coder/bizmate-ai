import { useState, type ReactNode } from 'react';
import {
  CreditCard,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  PenLine,
  ShieldCheck,
  Store,
  X,
} from 'lucide-react';
import { PLAN_CONFIG } from '../shared/catalog.ts';
import { Link, useRouter } from '../lib/router.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { ProgressBar } from './ProgressBar.tsx';

interface AppShellProps {
  title: string;
  children: ReactNode;
}

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/generator', label: 'AI Generator', icon: PenLine },
  { to: '/history', label: 'Content History', icon: History },
  { to: '/profile', label: 'Business Profiles', icon: Store },
  { to: '/billing', label: 'Subscription', icon: CreditCard },
  { to: '/admin', label: 'Admin Console', icon: ShieldCheck },
] as const;

export function AppShell({ title, children }: AppShellProps) {
  const { pathname, navigate } = useRouter();
  const { user, usage, logout } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);

  if (!user) return null;

  const planDef = PLAN_CONFIG[user.plan];
  const used = usage?.used ?? 0;
  const limit = usage?.limit ?? planDef.monthlyCredits;
  const remaining = usage?.remaining ?? Math.max(0, limit - used);
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 100;

  const handleSignOut = async () => {
    setDrawerOpen(false);
    await logout();
    navigate('/login');
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-[#E6E1F0]">
      <div className="h-16 px-5 flex items-center justify-between border-b border-[#E6E1F0]">
        <Link
          to="/dashboard"
          onClick={() => setDrawerOpen(false)}
          className="font-display text-lg font-bold tracking-tight text-[#181326] whitespace-nowrap shrink-0"
        >
          BIZMATE AI
        </Link>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label="Close sidebar"
          className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg text-[#484257] hover:bg-[#F4F1FA]"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav aria-label="Workspace navigation" className="flex-1 px-3 py-5 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const active = pathname === item.to || (item.to === '/billing' && pathname === '/pricing');
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setDrawerOpen(false)}
              aria-current={active ? 'page' : undefined}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap min-h-[42px] ${
                active
                  ? 'bg-[#F4F1FA] text-[#372085]'
                  : 'text-[#484257] hover:bg-[#FAF9FC] hover:text-[#181326]'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${active ? 'text-[#5235B8]' : 'text-[#6C657C]'}`}
                strokeWidth={1.8}
              />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="p-4 border-t border-[#E6E1F0] space-y-4">
        <div className="p-3.5 rounded-xl bg-[#FAF9FC] border border-[#E6E1F0]">
          <div className="flex items-baseline justify-between gap-2 text-xs">
            <span className="font-semibold text-[#181326]">{planDef.name} plan</span>
            <span className="font-mono tabular-nums text-[#6C657C]">
              {remaining} / {limit} left
            </span>
          </div>
          <ProgressBar
            value={used}
            max={limit}
            tone={remaining === 0 ? 'danger' : pct >= 80 ? 'warning' : 'accent'}
            label="Monthly generation credits used"
            className="mt-2.5 h-1.5"
          />
          {user.plan !== 'pro' ? (
            <Link
              to="/billing"
              onClick={() => setDrawerOpen(false)}
              className="mt-3 block text-xs font-medium text-[#5235B8] hover:text-[#42299A] hover:underline underline-offset-4"
            >
              Upgrade plan
            </Link>
          ) : (
            <p className="mt-2.5 text-xs text-[#6C657C]">Resets next calendar month</p>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 px-1">
          <Link
            to="/profile"
            onClick={() => setDrawerOpen(false)}
            className="min-w-0 flex-1 group"
          >
            <p className="text-sm font-medium text-[#181326] truncate group-hover:text-[#5235B8] transition-colors">
              {user.name}
            </p>
            <p className="text-xs text-[#6C657C] truncate">{user.email}</p>
          </Link>
          <button
            type="button"
            onClick={handleSignOut}
            aria-label="Sign out"
            title="Sign out"
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-[#6C657C] hover:text-[#181326] hover:bg-[#F4F1FA] transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" strokeWidth={1.8} />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FAF9FC] flex">
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">{sidebarContent}</aside>

      {drawerOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#181326]/30"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full">{sidebarContent}</aside>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-16 bg-[#FAF9FC]/95 backdrop-blur-sm border-b border-[#E6E1F0] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation sidebar"
              className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg text-[#181326] hover:bg-[#F4F1FA] shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-[#6C657C] whitespace-nowrap">Workspace</span>
              <span className="hidden sm:inline text-[#CFC7E2]" aria-hidden="true">
                /
              </span>
              <h1 className="font-display font-semibold text-[#181326] truncate text-base sm:text-lg">
                {title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {pathname !== '/generator' && (
              <Link
                to="/generator"
                className="inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-white bg-[#5235B8] hover:bg-[#42299A] rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
              >
                New draft
              </Link>
            )}
          </div>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 animate-enter">
          {children}
        </main>
      </div>
    </div>
  );
}
