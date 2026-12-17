import { useAuth } from '../context/AuthContext.tsx';
import { useRouter } from '../lib/router.tsx';
import { PublicHeader } from '../components/PublicHeader.tsx';
import { AppShell } from '../components/AppShell.tsx';
import { PricingSection } from '../components/PricingSection.tsx';
import { Link } from '../lib/router.tsx';

export function PricingPage() {
  const { user } = useAuth();
  const { navigate } = useRouter();

  if (user) {
    return (
      <AppShell title="Pricing">
        <PricingSection
          currentPlan={user.plan}
          initialCurrency={user.preferredCurrency}
          onSelectPlan={(plan) => {
            if (plan === 'free') {
              navigate('/billing');
              return;
            }
            navigate(`/billing?plan=${plan}`);
          }}
        />
      </AppShell>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF9FC] flex flex-col">
      <PublicHeader />
      <main className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
        <PricingSection />
      </main>
      <footer className="bg-white border-t border-[#E6E1F0]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex items-center justify-between text-xs text-[#6C657C]">
          <span>© 2026 BIZMATE AI</span>
          <Link to="/" className="hover:text-[#181326]">
            Back to home
          </Link>
        </div>
      </footer>
    </div>
  );
}
