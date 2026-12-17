import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { Link } from '../lib/router.tsx';
import { useAuth } from '../context/AuthContext.tsx';

export function PublicHeader() {
  const { user } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 bg-[#FAF9FC]/95 backdrop-blur-sm border-b border-[#E6E1F0]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        <Link
          to="/"
          className="font-display text-lg font-bold tracking-tight text-[#181326] whitespace-nowrap shrink-0"
        >
          BIZMATE AI
        </Link>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-[#484257]"
        >
          <Link
            to="/#tools"
            className="hover:text-[#181326] hover:underline underline-offset-4 decoration-[#CFC7E2] transition-colors whitespace-nowrap shrink-0"
          >
            Tools
          </Link>
          <Link
            to="/#languages"
            className="hover:text-[#181326] hover:underline underline-offset-4 decoration-[#CFC7E2] transition-colors whitespace-nowrap shrink-0"
          >
            Languages
          </Link>
          <Link
            to="/pricing"
            className="hover:text-[#181326] hover:underline underline-offset-4 decoration-[#CFC7E2] transition-colors whitespace-nowrap shrink-0"
          >
            Pricing
          </Link>
          <Link
            to={user ? '/dashboard' : '/login'}
            className="hover:text-[#181326] hover:underline underline-offset-4 decoration-[#CFC7E2] transition-colors whitespace-nowrap shrink-0"
          >
            {user ? 'Dashboard' : 'Sign in'}
          </Link>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <Link
            to={user ? '/generator' : '/signup'}
            className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-white bg-[#5235B8] hover:bg-[#42299A] rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            {user ? 'Open studio' : 'Start free'}
          </Link>
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={menuOpen}
            className="md:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg text-[#181326] hover:bg-[#F4F1FA] transition-colors"
          >
            {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {menuOpen && (
        <div className="md:hidden border-t border-[#E6E1F0] bg-white px-4 py-4 animate-enter">
          <nav className="flex flex-col gap-1 text-sm font-medium text-[#484257]">
            <Link
              to="/#tools"
              onClick={() => setMenuOpen(false)}
              className="px-3 py-2.5 rounded-lg hover:bg-[#F4F1FA] hover:text-[#181326]"
            >
              Tools
            </Link>
            <Link
              to="/#languages"
              onClick={() => setMenuOpen(false)}
              className="px-3 py-2.5 rounded-lg hover:bg-[#F4F1FA] hover:text-[#181326]"
            >
              Languages
            </Link>
            <Link
              to="/pricing"
              onClick={() => setMenuOpen(false)}
              className="px-3 py-2.5 rounded-lg hover:bg-[#F4F1FA] hover:text-[#181326]"
            >
              Pricing
            </Link>
            <Link
              to={user ? '/dashboard' : '/login'}
              onClick={() => setMenuOpen(false)}
              className="px-3 py-2.5 rounded-lg hover:bg-[#F4F1FA] hover:text-[#181326]"
            >
              {user ? 'Dashboard' : 'Sign in'}
            </Link>
            <div className="pt-2 mt-2 border-t border-[#E6E1F0]">
              <Link
                to={user ? '/generator' : '/signup'}
                onClick={() => setMenuOpen(false)}
                className="flex items-center justify-center w-full px-4 py-2.5 text-sm font-medium text-white bg-[#5235B8] hover:bg-[#42299A] rounded-lg transition-colors min-h-[44px]"
              >
                {user ? 'Open studio' : 'Start free'}
              </Link>
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
