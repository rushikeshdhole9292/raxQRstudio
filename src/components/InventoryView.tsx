import { useEffect, useState } from 'react';
import {
  CheckSquare,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Maximize2,
  Nfc,
  Pencil,
  Printer,
  Search,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import {
  downloadCardPdf,
  downloadCardPng,
  exportBulkPdf,
  exportBulkPngZip,
  exportInventoryCsv,
} from '../lib/cardRenderer';
import { buildNfcTapUrl } from '../lib/nfc';
import { getPackageMeta, normalizePlanTier } from '../lib/packages';
import { buildDynamicQrUrl } from '../lib/qrLogic';
import type { CardStatus, QrCard, QrTemplate } from '../types';
import { ConfirmDialog } from './ConfirmDialog';
import { QrThumbnail } from './QrPreviewBox';

interface InventoryViewProps {
  templates: QrTemplate[];
  onOpenDetail: (cardId: number) => void;
  onEditCard: (card: QrCard) => void;
  onNewCard: () => void;
}

function statusTextClass(status: CardStatus): string {
  switch (status) {
    case 'active':
      return 'text-emerald-700 font-medium';
    case 'assigned':
      return 'text-amber-800 font-medium';
    case 'inactive':
      return 'text-zinc-500';
    case 'draft':
      return 'text-sky-700';
    case 'archived':
      return 'text-red-700';
    default:
      return 'text-zinc-700';
  }
}

export function InventoryView({
  templates,
  onOpenDetail,
  onEditCard,
  onNewCard,
}: InventoryViewProps) {
  const [cards, setCards] = useState<QrCard[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters & Sorting
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [format, setFormat] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sort, setSort] = useState('newest');

  // Selection & Export
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [exportProgress, setExportProgress] = useState<{ done: number; total: number; label: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Confirmation Dialog
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  async function loadCards(targetPage = page) {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        page: String(targetPage),
        limit: '12',
        sort,
      });
      if (search.trim()) qs.set('search', search.trim());
      if (status !== 'all') qs.set('status', status);
      if (format !== 'all') qs.set('format', format);
      if (dateFrom) qs.set('dateFrom', dateFrom);
      if (dateTo) qs.set('dateTo', dateTo);

      const res = await apiRequest<{
        cards: QrCard[];
        total: number;
        page: number;
        totalPages: number;
      }>(`/api/admin/cards?${qs.toString()}`);

      setCards(res.cards);
      setTotal(res.total);
      setPage(res.page);
      setTotalPages(res.totalPages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load QR inventory.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      loadCards(1);
    }, 180);
    return () => clearTimeout(timer);
  }, [search, status, format, dateFrom, dateTo, sort]);

  function toggleSelectAll() {
    if (selectedIds.length === cards.length && cards.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(cards.map((c) => c.id));
    }
  }

  function toggleSelectRow(id: number) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function runBulkStatusAction(action: 'activate' | 'deactivate' | 'delete') {
    if (selectedIds.length === 0) return;
    setActionBusy(true);
    try {
      await apiRequest('/api/admin/cards/bulk-action', {
        method: 'POST',
        body: JSON.stringify({ cardIds: selectedIds, action }),
      });
      setSelectedIds([]);
      setNotice(`Updated ${selectedIds.length} selected cards (${action}).`);
      await loadCards(page);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk action failed.');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleExportSelectedPdf() {
    const targetCards = selectedIds.length > 0 ? cards.filter((c) => selectedIds.includes(c.id)) : cards;
    if (targetCards.length === 0) return;
    setExportProgress({ done: 0, total: targetCards.length, label: 'Generating PDF' });
    try {
      const result = await exportBulkPdf(
        targetCards,
        templates,
        window.location.origin,
        `raxqr-selected-${Date.now()}.pdf`,
        (done, t) => setExportProgress({ done, total: t, label: 'Generating PDF' })
      );
      setNotice(`Exported ${result.exportedCount} cards to PDF.${result.failed.length ? ` (${result.failed.length} failed)` : ''}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF export failed.');
    } finally {
      setExportProgress(null);
    }
  }

  async function handleExportSelectedPngZip() {
    const targetCards = selectedIds.length > 0 ? cards.filter((c) => selectedIds.includes(c.id)) : cards;
    if (targetCards.length === 0) return;
    setExportProgress({ done: 0, total: targetCards.length, label: 'Generating PNG ZIP' });
    try {
      const result = await exportBulkPngZip(
        targetCards,
        templates,
        window.location.origin,
        `raxqr-pngs-${Date.now()}.zip`,
        (done, t) => setExportProgress({ done, total: t, label: 'Generating PNG ZIP' })
      );
      setNotice(`Exported ${result.exportedCount} PNG cards into ZIP.${result.failed.length ? ` (${result.failed.length} failed)` : ''}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PNG ZIP export failed.');
    } finally {
      setExportProgress(null);
    }
  }

  async function handleExportCsv() {
    const targetCards = selectedIds.length > 0 ? cards.filter((c) => selectedIds.includes(c.id)) : cards;
    exportInventoryCsv(targetCards, window.location.origin);
    setNotice(`Exported ${targetCards.length} inventory rows to CSV.`);
  }

  async function handleDeleteSingle(card: QrCard) {
    setConfirmState({
      open: true,
      title: `Delete ${card.serial_id}?`,
      message: `This will archive and remove "${card.card_title}" (${card.business_name}) from active inventory. Unrelated QR cards remain untouched.`,
      onConfirm: async () => {
        setActionBusy(true);
        try {
          await apiRequest(`/api/admin/cards/${card.id}`, { method: 'DELETE' });
          setConfirmState(null);
          setSelectedIds((prev) => prev.filter((x) => x !== card.id));
          await loadCards(page);
        } finally {
          setActionBusy(false);
        }
      },
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-950">QR Inventory</h1>
          <p className="mt-1 text-sm text-zinc-600">
            Central registry of all {total.toLocaleString()} dynamic QR &amp; NFC cards.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={onNewCard}
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
          >
            <span>+ New QR Card</span>
          </button>
        </div>
      </div>

      {/* Search, Filters & Sort */}
      <div className="rounded-xl border border-zinc-200 bg-white p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
        <div className="md:col-span-4">
          <label htmlFor="inv-search" className="block text-xs font-medium text-zinc-600 mb-1">
            Search Serial, Business, or Title
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
            <input
              id="inv-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="RAX-000001, Kinfolk, Table Tent..."
              className="w-full rounded-lg border border-zinc-200 bg-white pl-9 pr-3 py-2 text-sm text-zinc-950 focus:border-amber-600 focus:outline-none"
            />
          </div>
        </div>

        <div className="md:col-span-2">
          <label htmlFor="inv-status" className="block text-xs font-medium text-zinc-600 mb-1">
            Status
          </label>
          <select
            id="inv-status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-sm text-zinc-900"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="draft">Draft</option>
            <option value="assigned">Assigned</option>
            <option value="unassigned">Unassigned</option>
            <option value="archived">Archived</option>
          </select>
        </div>

        <div className="md:col-span-2">
          <label htmlFor="inv-format" className="block text-xs font-medium text-zinc-600 mb-1">
            Print Format
          </label>
          <select
            id="inv-format"
            value={format}
            onChange={(e) => setFormat(e.target.value)}
            className="w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-sm text-zinc-900"
          >
            <option value="all">All Formats</option>
            <option value="4.72x4.72">4.72 × 4.72 Inches</option>
            <option value="4x4">4 × 4 Inches</option>
            <option value="4x6">4 × 6 Inches</option>
          </select>
        </div>

        <div className="md:col-span-2">
          <label htmlFor="inv-date" className="block text-xs font-medium text-zinc-600 mb-1">
            Created From
          </label>
          <input
            id="inv-date"
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-sm text-zinc-900"
          />
        </div>

        <div className="md:col-span-2">
          <label htmlFor="inv-sort" className="block text-xs font-medium text-zinc-600 mb-1">
            Sort By
          </label>
          <select
            id="inv-sort"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-sm text-zinc-900"
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
            <option value="most_scanned">Most Scanned</option>
            <option value="least_scanned">Least Scanned</option>
          </select>
        </div>
      </div>

      {/* Bulk Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2.5">
        <div className="flex items-center gap-3 text-xs text-zinc-700">
          <button
            type="button"
            onClick={toggleSelectAll}
            className="inline-flex items-center gap-1.5 font-medium text-zinc-900 hover:text-amber-800"
          >
            <CheckSquare className="h-4 w-4" />
            <span>{selectedIds.length === cards.length && cards.length > 0 ? 'Deselect All' : 'Select All'}</span>
          </button>
          <span className="text-zinc-400">·</span>
          <span className="tabular-nums">{selectedIds.length} selected</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={selectedIds.length === 0 || actionBusy}
            onClick={() => runBulkStatusAction('activate')}
            className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-40"
          >
            Activate Selected
          </button>
          <button
            type="button"
            disabled={selectedIds.length === 0 || actionBusy}
            onClick={() => runBulkStatusAction('deactivate')}
            className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-40"
          >
            Deactivate Selected
          </button>
          <button
            type="button"
            disabled={cards.length === 0 || Boolean(exportProgress)}
            onClick={handleExportSelectedPdf}
            className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-40"
          >
            Export PDF
          </button>
          <button
            type="button"
            disabled={cards.length === 0 || Boolean(exportProgress)}
            onClick={handleExportSelectedPngZip}
            className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-40"
          >
            Export PNG ZIP
          </button>
          <button
            type="button"
            disabled={selectedIds.length === 0}
            onClick={() => window.print()}
            className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-40"
          >
            Print Selected
          </button>
          <button
            type="button"
            disabled={selectedIds.length === 0 || actionBusy}
            onClick={() =>
              setConfirmState({
                open: true,
                title: `Delete ${selectedIds.length} selected cards?`,
                message: 'Selected QR cards will be archived and removed from active inventory.',
                onConfirm: async () => {
                  setConfirmState(null);
                  await runBulkStatusAction('delete');
                },
              })
            }
            className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-40"
          >
            Delete Selected
          </button>
        </div>
      </div>

      {exportProgress && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex items-center justify-between">
          <span>
            {exportProgress.label}: {exportProgress.done} / {exportProgress.total} cards rendered
          </span>
          <span className="font-mono font-semibold tabular-nums">
            {Math.round((exportProgress.done / Math.max(1, exportProgress.total)) * 100)}%
          </span>
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800 flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="font-medium underline">
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Inventory Table */}
      <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-500 font-semibold">
              <tr>
                <th className="w-8 px-2.5 py-3">
                  <input
                    type="checkbox"
                    aria-label="Select all visible cards"
                    checked={cards.length > 0 && selectedIds.length === cards.length}
                    onChange={toggleSelectAll}
                    className="h-4 w-4 rounded border-zinc-300"
                  />
                </th>
                <th className="px-2 py-3 whitespace-nowrap">Serial ID</th>
                <th className="px-2 py-3 whitespace-nowrap">Business</th>
                <th className="px-2 py-3 whitespace-nowrap">Card Title</th>
                <th className="px-2 py-3 whitespace-nowrap">QR</th>
                <th className="px-2 py-3 whitespace-nowrap">Format</th>
                <th className="px-2 py-3 whitespace-nowrap text-right">Links</th>
                <th className="px-2 py-3 whitespace-nowrap">Status</th>
                <th className="px-2 py-3 whitespace-nowrap text-right">Scans</th>
                <th className="px-2 py-3 whitespace-nowrap text-right">Unique</th>
                <th className="px-2 py-3 whitespace-nowrap">Last Scan</th>
                <th className="px-2 py-3 whitespace-nowrap">Created</th>
                <th className="px-2.5 py-3 whitespace-nowrap text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {loading ? (
                <tr>
                  <td colSpan={13} className="px-4 py-12 text-center text-sm text-zinc-400">
                    Loading inventory...
                  </td>
                </tr>
              ) : cards.length === 0 ? (
                <tr>
                  <td colSpan={13} className="px-4 py-12 text-center">
                    <p className="text-sm font-medium text-zinc-700">No QR cards match your current filters.</p>
                    <button
                      type="button"
                      onClick={() => {
                        setSearch('');
                        setStatus('all');
                        setFormat('all');
                        setDateFrom('');
                        setDateTo('');
                      }}
                      className="mt-2 text-xs font-semibold text-amber-700 hover:underline"
                    >
                      Clear all filters
                    </button>
                  </td>
                </tr>
              ) : (
                cards.map((card) => {
                  const cardTier = normalizePlanTier(card.plan_tier);
                  const pkg = getPackageMeta(cardTier);
                  const tpl =
                    templates.find((t) => t.id === card.template_id) ||
                    templates.find((t) => normalizePlanTier(t.plan_tier) === cardTier) ||
                    templates[0];
                  return (
                    <tr key={card.id} className="hover:bg-zinc-50/80 transition-colors">
                      <td className="px-2.5 py-2.5">
                        <input
                          type="checkbox"
                          aria-label={`Select ${card.serial_id}`}
                          checked={selectedIds.includes(card.id)}
                          onChange={() => toggleSelectRow(card.id)}
                          className="h-4 w-4 rounded border-zinc-300"
                        />
                      </td>
                      <td className="px-2 py-2.5 font-mono font-semibold text-zinc-950 whitespace-nowrap tabular-nums">
                        {card.serial_id}
                      </td>
                      <td className="px-2 py-2.5 font-medium text-zinc-900 max-w-[135px] truncate">
                        {card.business_name}
                      </td>
                      <td className="px-2 py-2.5 text-zinc-600 max-w-[145px]">
                        <div className="truncate">{card.card_title}</div>
                        <div className="text-[10px] font-mono text-amber-800">
                          {pkg.shortName} · {pkg.priceLabel}
                        </div>
                      </td>
                      <td className="px-2 py-2.5">
                        <QrThumbnail serialId={card.serial_id} size={32} />
                      </td>
                      <td className="px-2 py-2.5 font-mono text-zinc-700 whitespace-nowrap">
                        <div>{card.print_format}</div>
                        <div className={`text-[10px] ${card.nfc_enabled !== 0 ? 'text-amber-800' : 'text-zinc-400'}`}>
                          {card.nfc_enabled !== 0 ? 'QR + NFC' : 'QR Only'}
                        </div>
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono text-zinc-700 tabular-nums">
                        {card.active_links_count ?? 0}/{card.total_links_count ?? 0}
                      </td>
                      <td className={`px-2 py-2.5 capitalize whitespace-nowrap ${statusTextClass(card.status)}`}>
                        {card.status}
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono font-semibold text-zinc-950 tabular-nums">
                        {card.total_scans ?? 0}
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono text-zinc-600 tabular-nums">
                        {card.unique_scans ?? 0}
                      </td>
                      <td className="px-2 py-2.5 text-zinc-500 whitespace-nowrap tabular-nums">
                        {card.last_scan_at ? card.last_scan_at.slice(0, 10) : 'Never'}
                      </td>
                      <td className="px-2 py-2.5 text-zinc-500 whitespace-nowrap tabular-nums">
                        {card.created_at.slice(0, 10)}
                      </td>
                      <td className="px-2.5 py-2.5">
                        <div className="flex items-center justify-end gap-0.5">
                          <button
                            type="button"
                            onClick={() => onOpenDetail(card.id)}
                            aria-label={`View details for ${card.serial_id}`}
                            title="View Details"
                            className="rounded p-1 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onEditCard(card)}
                            aria-label={`Edit ${card.serial_id}`}
                            title="Edit Card"
                            className="rounded p-1 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <a
                            href={buildDynamicQrUrl(window.location.origin, card.serial_id)}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open public landing page for ${card.serial_id}`}
                            title="Open Public Landing Page (QR)"
                            className="rounded p-1 text-zinc-600 hover:bg-zinc-100 hover:text-amber-800"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                          {card.nfc_enabled !== 0 && (
                            <a
                              href={buildNfcTapUrl(window.location.origin, card.serial_id)}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Test NFC tap landing page for ${card.serial_id}`}
                              title="Open via NFC Tap Link"
                              className="rounded p-1 text-amber-800 hover:bg-amber-50"
                            >
                              <Nfc className="h-3.5 w-3.5" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenDetail(card.id)}
                            aria-label={`Full screen preview for ${card.serial_id}`}
                            title="Full Screen Preview"
                            className="rounded p-1 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950"
                          >
                            <Maximize2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => window.print()}
                            aria-label={`Print ${card.serial_id}`}
                            title="Print Card"
                            className="rounded p-1 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950"
                          >
                            <Printer className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadCardPdf(card, tpl, window.location.origin)}
                            aria-label={`Download PDF for ${card.serial_id}`}
                            title="Download PDF"
                            className="rounded p-1 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950"
                          >
                            <FileText className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadCardPng(card, tpl, window.location.origin)}
                            aria-label={`Download PNG for ${card.serial_id}`}
                            title="Download PNG"
                            className="rounded p-1 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSingle(card)}
                            aria-label={`Delete ${card.serial_id}`}
                            title="Delete Card"
                            className="rounded p-1 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-zinc-200 bg-zinc-50 px-4 py-3 text-xs text-zinc-600">
          <span className="tabular-nums">
            Page {page} of {totalPages} · {total.toLocaleString()} total cards
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => loadCards(page - 1)}
              className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => loadCards(page + 1)}
              className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {confirmState && (
        <ConfirmDialog
          open={confirmState.open}
          title={confirmState.title}
          message={confirmState.message}
          confirmLabel="Delete"
          loading={actionBusy}
          onConfirm={confirmState.onConfirm}
          onCancel={() => setConfirmState(null)}
        />
      )}
    </div>
  );
}
