import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Download, Search, Trash2, X } from 'lucide-react';
import {
  LANGUAGES,
  LANGUAGE_MAP,
  TONE_MAP,
  TOOL_CATALOG,
  TOOL_MAP,
  formatRelativeDate,
  formatShortDate,
  type GenerationRecord,
} from '../shared/catalog.ts';
import { ApiError, apiFetch, downloadAuthenticatedCsv } from '../lib/api.ts';
import { copyTextToClipboard } from '../lib/clipboard.ts';
import { Link, useRouter } from '../lib/router.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { AppShell } from '../components/AppShell.tsx';
import { GenerationOutput } from '../components/GenerationOutput.tsx';

export function HistoryPage() {
  const { showToast } = useAuth();
  const { params } = useRouter();

  const [items, setItems] = useState<GenerationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [toolFilter, setToolFilter] = useState('');
  const [langFilter, setLangFilter] = useState('');

  const [selected, setSelected] = useState<GenerationRecord | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (toolFilter) qs.set('tool', toolFilter);
      if (langFilter) qs.set('language', langFilter);
      if (search.trim()) qs.set('q', search.trim());
      const query = qs.toString();
      const res = await apiFetch<{ generations: GenerationRecord[] }>(
        `/api/generations${query ? `?${query}` : ''}`,
      );
      setItems(res.generations);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load content history.');
    } finally {
      setLoading(false);
    }
  }, [toolFilter, langFilter, search]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadHistory();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadHistory]);

  useEffect(() => {
    const requestedId = params.get('id');
    if (!requestedId || !/^\d+$/.test(requestedId)) return;
    const idNum = Number(requestedId);
    const localMatch = items.find((i) => i.id === idNum);
    if (localMatch) {
      setSelected(localMatch);
      return;
    }
    if (loading) return;
    let active = true;
    apiFetch<{ generation: GenerationRecord }>(`/api/generations/${idNum}`)
      .then((res) => {
        if (active) setSelected(res.generation);
      })
      .catch(() => {
        // Ignore if deleted or missing
      });
    return () => {
      active = false;
    };
  }, [params, items, loading]);

  const handleCopy = async (item: GenerationRecord) => {
    const ok = await copyTextToClipboard(item.outputText);
    if (ok) {
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1800);
    } else {
      showToast('Copy failed. Open the draft to select text manually.', 'error');
    }
  };

  const handleDelete = async (id: number) => {
    setDeletingId(id);
    try {
      await apiFetch(`/api/generations/${id}`, { method: 'DELETE' });
      setItems((prev) => prev.filter((item) => item.id !== id));
      if (selected?.id === id) setSelected(null);
      setConfirmDeleteId(null);
      showToast('Draft deleted.', 'neutral');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Unable to delete draft.', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      await downloadAuthenticatedCsv('/api/generations/export.csv', 'bizmate-ai-history.csv');
      showToast('History exported as CSV.', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Unable to export CSV.', 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <AppShell title="Content History">
      <div className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold tracking-tight text-[#181326]">
              Saved marketing drafts
            </h2>
            <p className="mt-1 text-sm text-[#484257]">
              Search, filter, reopen, download, or export everything generated in your account.
            </p>
          </div>
          <button
            type="button"
            disabled={exporting || items.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-[#181326] bg-white border border-[#CFC7E2] hover:bg-[#F4F1FA] disabled:opacity-50 rounded-lg transition-colors min-h-[40px] whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            {exporting ? 'Exporting...' : 'Export CSV'}
          </button>
        </div>

        {/* Filter Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-6 relative">
            <Search className="w-4 h-4 text-[#6C657C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by business, product, or phrase..."
              aria-label="Search content history"
              className="w-full pl-10 pr-3.5 py-2 text-sm bg-white border border-[#CFC7E2] rounded-lg text-[#181326] placeholder:text-[#6C657C]/70 min-h-[42px]"
            />
          </div>
          <div className="sm:col-span-3">
            <select
              value={toolFilter}
              onChange={(e) => setToolFilter(e.target.value)}
              aria-label="Filter by tool"
              className="w-full px-3 py-2 text-sm bg-white border border-[#CFC7E2] rounded-lg text-[#181326] min-h-[42px]"
            >
              <option value="">All content types</option>
              {TOOL_CATALOG.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.shortLabel}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-3">
            <select
              value={langFilter}
              onChange={(e) => setLangFilter(e.target.value)}
              aria-label="Filter by language"
              className="w-full px-3 py-2 text-sm bg-white border border-[#CFC7E2] rounded-lg text-[#181326] min-h-[42px]"
            >
              <option value="">All languages</option>
              {LANGUAGES.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B]"
          >
            {error}
          </div>
        )}

        {/* Table / List */}
        <div className="bg-white border border-[#E6E1F0] rounded-2xl overflow-hidden">
          {loading ? (
            <div className="divide-y divide-[#E6E1F0]">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="p-5 flex items-center justify-between gap-4">
                  <div className="space-y-2 flex-1">
                    <div className="h-4 w-52 bg-[#F4F1FA] rounded" />
                    <div className="h-3 w-96 max-w-full bg-[#FAF9FC] rounded" />
                  </div>
                  <div className="h-8 w-24 bg-[#F4F1FA] rounded" />
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="p-12 text-center">
              <p className="font-display text-lg font-semibold text-[#181326]">
                {search || toolFilter || langFilter
                  ? 'No drafts match those filters'
                  : 'Your history is empty'}
              </p>
              <p className="mt-1.5 text-sm text-[#484257]">
                {search || toolFilter || langFilter
                  ? 'Try clearing a filter or searching for a different keyword.'
                  : 'Every marketing draft you create is stored here automatically.'}
              </p>
              {!search && !toolFilter && !langFilter && (
                <Link
                  to="/generator"
                  className="mt-5 inline-flex items-center justify-center px-4 py-2.5 text-sm font-medium text-white bg-[#5235B8] hover:bg-[#42299A] rounded-lg transition-colors min-h-[42px]"
                >
                  Generate first draft
                </Link>
              )}
            </div>
          ) : (
            <div className="divide-y divide-[#E6E1F0]">
              {items.map((item) => {
                const tool = TOOL_MAP[item.tool];
                const lang = LANGUAGE_MAP[item.language];
                const tone = TONE_MAP[item.tone];
                const snippet = item.outputText.replace(/\s+/g, ' ').slice(0, 160);
                const confirming = confirmDeleteId === item.id;

                return (
                  <div
                    key={item.id}
                    className="p-4 sm:px-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-[#FAF9FC] transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => setSelected(item)}
                      className="text-left min-w-0 flex-1 group"
                    >
                      <p className="text-sm font-semibold text-[#181326] group-hover:text-[#5235B8] truncate">
                        {item.businessName}
                      </p>
                      <p className="text-xs text-[#6C657C] mt-0.5">
                        {tool.shortLabel} · {lang.label} · {tone.label} ·{' '}
                        {formatRelativeDate(item.createdAt)}
                      </p>
                      <p className="text-sm text-[#484257] mt-1.5 truncate">{snippet}</p>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopy(item)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#484257] hover:text-[#181326] border border-[#E6E1F0] rounded-lg hover:bg-white transition-colors min-h-[34px]"
                      >
                        {copiedId === item.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#15803D]" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            Copy
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => setSelected(item)}
                        className="inline-flex items-center px-3 py-1.5 text-xs font-medium text-[#372085] bg-[#F4F1FA] hover:bg-[#EBE5F7] rounded-lg transition-colors min-h-[34px]"
                      >
                        View
                      </button>

                      {confirming ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={deletingId === item.id}
                            onClick={() => handleDelete(item.id)}
                            className="px-2.5 py-1.5 text-xs font-medium text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg min-h-[34px]"
                          >
                            {deletingId === item.id ? 'Removing...' : 'Delete'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1.5 text-xs font-medium text-[#6C657C] hover:text-[#181326] min-h-[34px]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(item.id)}
                          aria-label={`Delete draft for ${item.businessName}`}
                          className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-[#6C657C] hover:text-[#B91C1C] hover:bg-[#FEF2F2] transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Detail Slide-Over */}
      {selected && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-[#181326]/30"
            onClick={() => setSelected(null)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Draft details"
            className="relative z-10 w-full max-w-2xl bg-white h-full overflow-y-auto border-l border-[#E6E1F0] p-6 sm:p-8 flex flex-col animate-enter"
          >
            <div className="flex items-center justify-between gap-4 mb-6">
              <p className="text-xs text-[#6C657C]">
                Created {formatShortDate(selected.createdAt)} · {selected.businessCategory}
              </p>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Close draft details"
                className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-[#484257] hover:bg-[#F4F1FA]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1">
              <GenerationOutput
                record={selected}
                compact
                onCopyFeedback={(ok, label) =>
                  showToast(
                    ok
                      ? label
                        ? `${label} copied to clipboard.`
                        : 'Copied to clipboard.'
                      : 'Copy failed. Please select text manually.',
                    ok ? 'success' : 'error',
                  )
                }
              />
            </div>

            <div className="mt-8 pt-5 border-t border-[#E6E1F0] grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-[#484257]">
              <div>
                <p className="font-medium text-[#181326] mb-1">Product or service</p>
                <p>{selected.productOrService}</p>
              </div>
              <div>
                <p className="font-medium text-[#181326] mb-1">Target audience</p>
                <p>{selected.targetAudience}</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
