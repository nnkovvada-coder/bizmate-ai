import { useEffect, useState, type FormEvent } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import {
  BUSINESS_CATEGORIES,
  LANGUAGES,
  PLAN_CONFIG,
  TONES,
  TONE_MAP,
  canAccessPlan,
  type BusinessProfile,
  type CurrencyId,
  type LanguageId,
  type ToneId,
  type UserSummary,
} from '../shared/catalog.ts';
import { ApiError, apiFetch } from '../lib/api.ts';
import { Link } from '../lib/router.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { AppShell } from '../components/AppShell.tsx';

interface ProfileDraft {
  name: string;
  category: string;
  productOrService: string;
  targetAudience: string;
  location: string;
  defaultTone: ToneId;
  isDefault: boolean;
}

const EMPTY_DRAFT: ProfileDraft = {
  name: '',
  category: BUSINESS_CATEGORIES[0],
  productOrService: '',
  targetAudience: '',
  location: '',
  defaultTone: 'friendly',
  isDefault: false,
};

export function ProfilePage() {
  const { user, updateUser, rotateToken, showToast } = useAuth();

  // Account settings
  const [name, setName] = useState(user?.name ?? '');
  const [defaultLanguage, setDefaultLanguage] = useState<LanguageId>(
    user?.defaultLanguage ?? 'english',
  );
  const [preferredCurrency, setPreferredCurrency] = useState<CurrencyId>(
    user?.preferredCurrency ?? 'INR',
  );
  const [savingAccount, setSavingAccount] = useState(false);

  // Password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // Business profiles
  const [profiles, setProfiles] = useState<BusinessProfile[]>([]);
  const [maxProfiles, setMaxProfiles] = useState(1);
  const [loadingProfiles, setLoadingProfiles] = useState(true);
  const [editingId, setEditingId] = useState<number | 'new' | null>(null);
  const [draft, setDraft] = useState<ProfileDraft>(EMPTY_DRAFT);
  const [savingBiz, setSavingBiz] = useState(false);
  const [bizError, setBizError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  useEffect(() => {
    if (!user) return;
    setName(user.name);
    setDefaultLanguage(user.defaultLanguage);
    setPreferredCurrency(user.preferredCurrency);
  }, [user]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoadingProfiles(true);
      try {
        const res = await apiFetch<{ profiles: BusinessProfile[]; maxProfiles: number }>(
          '/api/profiles',
        );
        if (!active) return;
        setProfiles(res.profiles);
        setMaxProfiles(res.maxProfiles);
      } catch (err) {
        if (active) {
          setBizError(err instanceof ApiError ? err.message : 'Unable to load profiles.');
        }
      } finally {
        if (active) setLoadingProfiles(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, []);

  if (!user) return null;

  const atLimit = profiles.length >= maxProfiles;

  const handleSaveAccount = async (event: FormEvent) => {
    event.preventDefault();
    setSavingAccount(true);
    try {
      const res = await apiFetch<{ user: UserSummary }>('/api/auth/profile', {
        method: 'PATCH',
        body: { name: name.trim(), defaultLanguage, preferredCurrency },
      });
      updateUser(res.user);
      showToast('Account settings updated.', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Unable to save settings.', 'error');
    } finally {
      setSavingAccount(false);
    }
  };

  const handleChangePassword = async (event: FormEvent) => {
    event.preventDefault();
    setPasswordError(null);
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }
    setSavingPassword(true);
    try {
      const res = await apiFetch<{ ok: boolean; token: string }>('/api/auth/password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      });
      rotateToken(res.token);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast('Password updated and other sessions signed out.', 'success');
    } catch (err) {
      setPasswordError(err instanceof ApiError ? err.message : 'Unable to update password.');
    } finally {
      setSavingPassword(false);
    }
  };

  const startCreate = () => {
    setBizError(null);
    setDraft({ ...EMPTY_DRAFT, isDefault: profiles.length === 0 });
    setEditingId('new');
  };

  const startEdit = (profile: BusinessProfile) => {
    setBizError(null);
    setDraft({
      name: profile.name,
      category: profile.category,
      productOrService: profile.productOrService,
      targetAudience: profile.targetAudience,
      location: profile.location,
      defaultTone: profile.defaultTone,
      isDefault: profile.isDefault,
    });
    setEditingId(profile.id);
  };

  const handleSaveBusiness = async (event: FormEvent) => {
    event.preventDefault();
    setBizError(null);
    setSavingBiz(true);
    try {
      if (editingId === 'new') {
        const res = await apiFetch<{ profile: BusinessProfile }>('/api/profiles', {
          method: 'POST',
          body: draft,
        });
        setProfiles((prev) => {
          const cleared = res.profile.isDefault
            ? prev.map((p) => ({ ...p, isDefault: false }))
            : prev;
          return [res.profile, ...cleared];
        });
        showToast('Business profile added.', 'success');
      } else if (typeof editingId === 'number') {
        const res = await apiFetch<{ profile: BusinessProfile }>(`/api/profiles/${editingId}`, {
          method: 'PATCH',
          body: draft,
        });
        setProfiles((prev) =>
          prev.map((p) => {
            if (p.id === editingId) return res.profile;
            return res.profile.isDefault ? { ...p, isDefault: false } : p;
          }),
        );
        showToast('Business profile updated.', 'success');
      }
      setEditingId(null);
    } catch (err) {
      setBizError(err instanceof ApiError ? err.message : 'Unable to save business profile.');
    } finally {
      setSavingBiz(false);
    }
  };

  const handleDeleteBusiness = async (id: number) => {
    try {
      await apiFetch(`/api/profiles/${id}`, { method: 'DELETE' });
      setProfiles((prev) => prev.filter((p) => p.id !== id));
      setConfirmDeleteId(null);
      showToast('Business profile removed.', 'neutral');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Unable to remove profile.', 'error');
    }
  };

  return (
    <AppShell title="Business Profiles">
      <div className="space-y-10">
        {/* Business Profiles Section */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-semibold tracking-tight text-[#181326]">
                Saved business profiles
              </h2>
              <p className="mt-1 text-sm text-[#484257]">
                Store your shop or client details once and pre-fill the AI generator in one click.{' '}
                <span className="font-mono text-xs text-[#6C657C] tabular-nums">
                  {profiles.length} / {maxProfiles} used ({PLAN_CONFIG[user.plan].name} plan)
                </span>
              </p>
            </div>

            {editingId === null && (
              <button
                type="button"
                disabled={atLimit}
                onClick={startCreate}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#5235B8] hover:bg-[#42299A] disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors min-h-[42px] whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Add business profile
              </button>
            )}
          </div>

          {atLimit && user.plan !== 'pro' && editingId === null && (
            <div className="p-4 rounded-xl bg-[#F4F1FA] border border-[#D8CEF0] text-sm text-[#372085] flex flex-wrap items-center justify-between gap-3">
              <span>
                Your {PLAN_CONFIG[user.plan].name} plan includes {maxProfiles} business profile.
                Upgrade to Pro to save up to {PLAN_CONFIG.pro.maxProfiles} profiles.
              </span>
              <Link
                to="/billing?plan=pro"
                className="font-medium underline underline-offset-4 whitespace-nowrap"
              >
                Upgrade to Pro
              </Link>
            </div>
          )}

          {editingId !== null && (
            <form
              onSubmit={handleSaveBusiness}
              className="bg-white border border-[#5235B8] rounded-2xl p-6 space-y-4 animate-enter"
            >
              <h3 className="font-display text-lg font-semibold text-[#181326]">
                {editingId === 'new' ? 'New business profile' : 'Edit business profile'}
              </h3>

              {bizError && (
                <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
                  {bizError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="bp-name" className="block text-sm font-medium text-[#181326] mb-1">
                    Business name
                  </label>
                  <input
                    id="bp-name"
                    required
                    maxLength={100}
                    value={draft.name}
                    onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                    placeholder="Filter & Crumb Bakery"
                    className="w-full px-3.5 py-2 text-sm border border-[#CFC7E2] rounded-lg min-h-[42px]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="bp-category"
                    className="block text-sm font-medium text-[#181326] mb-1"
                  >
                    Category
                  </label>
                  <select
                    id="bp-category"
                    value={draft.category}
                    onChange={(e) => setDraft((d) => ({ ...d, category: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-[#CFC7E2] rounded-lg min-h-[42px] bg-white"
                  >
                    {BUSINESS_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label
                    htmlFor="bp-product"
                    className="block text-sm font-medium text-[#181326] mb-1"
                  >
                    Core product or service
                  </label>
                  <textarea
                    id="bp-product"
                    required
                    rows={2}
                    maxLength={400}
                    value={draft.productOrService}
                    onChange={(e) => setDraft((d) => ({ ...d, productOrService: e.target.value }))}
                    placeholder="Freshly baked eggless sourdough loaves, croissants, and weekend celebration cakes"
                    className="w-full px-3.5 py-2 text-sm border border-[#CFC7E2] rounded-lg resize-y"
                  />
                </div>
                <div>
                  <label
                    htmlFor="bp-audience"
                    className="block text-sm font-medium text-[#181326] mb-1"
                  >
                    Target audience
                  </label>
                  <input
                    id="bp-audience"
                    required
                    maxLength={240}
                    value={draft.targetAudience}
                    onChange={(e) => setDraft((d) => ({ ...d, targetAudience: e.target.value }))}
                    placeholder="Families and young professionals in Indiranagar"
                    className="w-full px-3.5 py-2 text-sm border border-[#CFC7E2] rounded-lg min-h-[42px]"
                  />
                </div>
                <div>
                  <label htmlFor="bp-tone" className="block text-sm font-medium text-[#181326] mb-1">
                    Default tone
                  </label>
                  <select
                    id="bp-tone"
                    value={draft.defaultTone}
                    onChange={(e) =>
                      setDraft((d) => ({ ...d, defaultTone: e.target.value as ToneId }))
                    }
                    className="w-full px-3 py-2 text-sm border border-[#CFC7E2] rounded-lg min-h-[42px] bg-white"
                  >
                    {TONES.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="bp-loc" className="block text-sm font-medium text-[#181326] mb-1">
                    City / location <span className="font-normal text-[#6C657C]">(optional)</span>
                  </label>
                  <input
                    id="bp-loc"
                    maxLength={100}
                    value={draft.location}
                    onChange={(e) => setDraft((d) => ({ ...d, location: e.target.value }))}
                    placeholder="Bengaluru, India"
                    className="w-full px-3.5 py-2 text-sm border border-[#CFC7E2] rounded-lg min-h-[42px]"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-sm text-[#484257] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.isDefault}
                      onChange={(e) => setDraft((d) => ({ ...d, isDefault: e.target.checked }))}
                      className="w-4 h-4 accent-[#5235B8] rounded"
                    />
                    Use as default in generator
                  </label>
                </div>
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="submit"
                  disabled={savingBiz}
                  className="px-4 py-2 text-sm font-medium text-white bg-[#5235B8] hover:bg-[#42299A] disabled:opacity-50 rounded-lg min-h-[40px]"
                >
                  {savingBiz ? 'Saving...' : 'Save profile'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingId(null)}
                  className="px-4 py-2 text-sm font-medium text-[#484257] hover:text-[#181326] min-h-[40px]"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {loadingProfiles ? (
            <div className="bg-white border border-[#E6E1F0] rounded-2xl p-6 space-y-3">
              <div className="h-5 w-44 bg-[#F4F1FA] rounded" />
              <div className="h-4 w-72 bg-[#FAF9FC] rounded" />
            </div>
          ) : profiles.length === 0 ? (
            <div className="bg-white border border-[#E6E1F0] rounded-2xl p-10 text-center">
              <p className="font-display text-lg font-semibold text-[#181326]">
                No saved business profiles yet
              </p>
              <p className="mt-1.5 text-sm text-[#484257]">
                Add your primary business once so you don’t have to retype your audience for every
                post.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {profiles.map((profile) => (
                <div
                  key={profile.id}
                  className="bg-white border border-[#E6E1F0] rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <p className="text-xs text-[#6C657C]">
                      {profile.category}
                      {profile.location ? ` · ${profile.location}` : ''}
                      {profile.isDefault ? ' · Default' : ''}
                    </p>
                    <h3 className="mt-1 font-display text-lg font-semibold text-[#181326]">
                      {profile.name}
                    </h3>
                    <p className="mt-2 text-sm text-[#484257] line-clamp-2">
                      {profile.productOrService}
                    </p>
                    <p className="mt-2 text-xs text-[#6C657C]">
                      Audience: {profile.targetAudience} · Tone: {TONE_MAP[profile.defaultTone].label}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#E6E1F0]">
                    <Link
                      to="/generator"
                      className="text-xs font-medium text-[#5235B8] hover:underline underline-offset-4"
                    >
                      Use in generator
                    </Link>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => startEdit(profile)}
                        aria-label={`Edit ${profile.name}`}
                        className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-[#484257] hover:bg-[#F4F1FA]"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>

                      {confirmDeleteId === profile.id ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleDeleteBusiness(profile.id)}
                            className="px-2.5 py-1 text-xs font-medium text-white bg-[#B91C1C] rounded-md"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 text-xs text-[#6C657C]"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(profile.id)}
                          aria-label={`Delete ${profile.name}`}
                          className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-[#6C657C] hover:text-[#B91C1C] hover:bg-[#FEF2F2]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Account Preferences & Password */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-4 border-t border-[#E6E1F0]">
          <form
            onSubmit={handleSaveAccount}
            className="bg-white border border-[#E6E1F0] rounded-2xl p-6 space-y-4"
          >
            <h2 className="font-display text-lg font-semibold text-[#181326]">Account settings</h2>

            <div>
              <label htmlFor="acc-name" className="block text-sm font-medium text-[#181326] mb-1">
                Full name
              </label>
              <input
                id="acc-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-[#CFC7E2] rounded-lg min-h-[42px]"
              />
            </div>

            <div>
              <label htmlFor="acc-email" className="block text-sm font-medium text-[#181326] mb-1">
                Email address
              </label>
              <input
                id="acc-email"
                disabled
                value={user.email}
                className="w-full px-3.5 py-2 text-sm border border-[#E6E1F0] bg-[#FAF9FC] text-[#6C657C] rounded-lg min-h-[42px]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="acc-lang" className="block text-sm font-medium text-[#181326] mb-1">
                  Default language
                </label>
                <select
                  id="acc-lang"
                  value={defaultLanguage}
                  onChange={(e) => setDefaultLanguage(e.target.value as LanguageId)}
                  className="w-full px-3 py-2 text-sm border border-[#CFC7E2] rounded-lg min-h-[42px] bg-white"
                >
                  {LANGUAGES.map((l) => (
                    <option
                      key={l.id}
                      value={l.id}
                      disabled={!canAccessPlan(user.plan, l.minPlan)}
                    >
                      {l.label}
                      {!canAccessPlan(user.plan, l.minPlan) ? ' (Starter+)' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="acc-curr" className="block text-sm font-medium text-[#181326] mb-1">
                  Display currency
                </label>
                <select
                  id="acc-curr"
                  value={preferredCurrency}
                  onChange={(e) => setPreferredCurrency(e.target.value as CurrencyId)}
                  className="w-full px-3 py-2 text-sm border border-[#CFC7E2] rounded-lg min-h-[42px] bg-white"
                >
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={savingAccount}
              className="px-4 py-2 text-sm font-medium text-white bg-[#5235B8] hover:bg-[#42299A] disabled:opacity-50 rounded-lg min-h-[42px]"
            >
              {savingAccount ? 'Saving...' : 'Save settings'}
            </button>
          </form>

          <form
            onSubmit={handleChangePassword}
            className="bg-white border border-[#E6E1F0] rounded-2xl p-6 space-y-4"
          >
            <h2 className="font-display text-lg font-semibold text-[#181326]">Change password</h2>

            {passwordError && (
              <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
                {passwordError}
              </div>
            )}

            <div>
              <label htmlFor="pw-curr" className="block text-sm font-medium text-[#181326] mb-1">
                Current password
              </label>
              <input
                id="pw-curr"
                type="password"
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-[#CFC7E2] rounded-lg min-h-[42px]"
              />
            </div>

            <div>
              <label htmlFor="pw-new" className="block text-sm font-medium text-[#181326] mb-1">
                New password
              </label>
              <input
                id="pw-new"
                type="password"
                required
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 8 characters"
                className="w-full px-3.5 py-2 text-sm border border-[#CFC7E2] rounded-lg min-h-[42px]"
              />
            </div>

            <div>
              <label htmlFor="pw-conf" className="block text-sm font-medium text-[#181326] mb-1">
                Confirm new password
              </label>
              <input
                id="pw-conf"
                type="password"
                required
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-[#CFC7E2] rounded-lg min-h-[42px]"
              />
            </div>

            <button
              type="submit"
              disabled={savingPassword}
              className="px-4 py-2 text-sm font-medium text-[#181326] bg-white border border-[#CFC7E2] hover:bg-[#F4F1FA] disabled:opacity-50 rounded-lg min-h-[42px]"
            >
              {savingPassword ? 'Updating...' : 'Update password'}
            </button>
          </form>
        </section>
      </div>
    </AppShell>
  );
}
