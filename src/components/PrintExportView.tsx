import { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { apiRequest } from '../lib/api';
import {
  downloadCardPdf,
  downloadCardPng,
  exportBulkPdf,
  exportBulkPngZip,
  exportInventoryCsv,
} from '../lib/cardRenderer';
import { formatPrintDimensionsLabel, parseTemplateConfig } from '../lib/qrLogic';
import type { QrBatch, QrCard, QrTemplate } from '../types';
import { PrintCardLivePreview } from './QrPreviewBox';
import { SerialColorPicker } from './SerialColorPicker';

export function PrintExportView({ templates }: { templates: QrTemplate[] }) {
  const [cards, setCards] = useState<QrCard[]>([]);
  const [batches, setBatches] = useState<QrBatch[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [previewCardId, setPreviewCardId] = useState<number | null>(null);
  const [overrideTemplateId, setOverrideTemplateId] = useState<string>('card');
  const [dpi, setDpi] = useState<number>(300);
  const [marginInches, setMarginInches] = useState<number>(0.25);
  const [batchFilter, setBatchFilter] = useState<string>('all');
  const [formatFilter, setFormatFilter] = useState<string>('all');
  const [serialColorOverride, setSerialColorOverride] = useState<string>('');

  const [progress, setProgress] = useState<{ done: number; total: number; label: string } | null>(null);
  const [report, setReport] = useState<{ exportedCount: number; failed: Array<{ serialId: string; error: string }> } | null>(
    null
  );
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      apiRequest<{ cards: QrCard[] }>('/api/admin/cards?includeAll=1'),
      apiRequest<{ batches: QrBatch[] }>('/api/admin/batches'),
    ])
      .then(([cRes, bRes]) => {
        setCards(cRes.cards);
        setBatches(bRes.batches);
        if (cRes.cards[0]) setPreviewCardId(cRes.cards[0].id);
      })
      .finally(() => setLoading(false));
  }, []);

  const filteredCards = cards.filter((c) => {
    const matchBatch = batchFilter === 'all' || String(c.batch_id || '') === batchFilter;
    const matchFmt = formatFilter === 'all' || c.print_format === formatFilter;
    return matchBatch && matchFmt;
  });

  const targetCards =
    selectedIds.length > 0 ? filteredCards.filter((c) => selectedIds.includes(c.id)) : filteredCards;

  const previewCard = filteredCards.find((c) => c.id === previewCardId) || filteredCards[0] || null;
  const activeTemplate =
    overrideTemplateId !== 'card'
      ? templates.find((t) => t.id === Number(overrideTemplateId))
      : previewCard
        ? templates.find((t) => t.id === previewCard.template_id) || templates.find((t) => t.print_format === previewCard.print_format)
        : templates[0];
  const activeTplConfig = parseTemplateConfig(activeTemplate?.config_json, previewCard?.print_format || activeTemplate?.print_format || '4x4');

  function resolveTemplatesForBatch(): QrTemplate[] {
    if (overrideTemplateId === 'card') return templates;
    const forced = templates.find((t) => t.id === Number(overrideTemplateId));
    return forced ? templates.map(() => forced) : templates;
  }

  function selectTopN(n: number) {
    setSelectedIds(filteredCards.slice(0, n).map((c) => c.id));
  }

  async function runBulkPdf(subset: QrCard[], label: string) {
    if (subset.length === 0) return;
    setReport(null);
    setProgress({ done: 0, total: subset.length, label: `Building ${label} PDF` });
    try {
      const effectiveCards =
        overrideTemplateId !== 'card'
          ? subset.map((c) => ({ ...c, template_id: Number(overrideTemplateId) }))
          : subset;
      const res = await exportBulkPdf(
        effectiveCards,
        resolveTemplatesForBatch(),
        window.location.origin,
        `raxqr-${label.toLowerCase().replace(/\s+/g, '-')}.pdf`,
        (done, total) => setProgress({ done, total, label: `Building ${label} PDF` }),
        { dpi, marginInches, serialIdColor: serialColorOverride || undefined }
      );
      setReport(res);
    } finally {
      setProgress(null);
    }
  }

  async function runBulkPngZip(subset: QrCard[]) {
    if (subset.length === 0) return;
    setReport(null);
    setProgress({ done: 0, total: subset.length, label: 'Packaging PNG ZIP' });
    try {
      const effectiveCards =
        overrideTemplateId !== 'card'
          ? subset.map((c) => ({ ...c, template_id: Number(overrideTemplateId) }))
          : subset;
      const res = await exportBulkPngZip(
        effectiveCards,
        resolveTemplatesForBatch(),
        window.location.origin,
        `raxqr-cards-png-${Date.now()}.zip`,
        (done, total) => setProgress({ done, total, label: 'Packaging PNG ZIP' }),
        { dpi, marginInches, serialIdColor: serialColorOverride || undefined }
      );
      setReport(res);
    } finally {
      setProgress(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-950">Print &amp; Export Studio</h1>
        <p className="mt-1 text-sm text-zinc-600">
          Render exact 4.72×4.72 in (12×12 cm), 4×4 in, and 4×6 in print-ready PDFs, high-resolution PNG archives, and CSV inventory exports.
        </p>
      </div>

      {/* Controls & Quick Presets */}
      <div className="rounded-xl border border-zinc-200 bg-white p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label htmlFor="pe-batch" className="block text-xs font-medium text-zinc-700 mb-1">
              Filter by Batch
            </label>
            <select
              id="pe-batch"
              value={batchFilter}
              onChange={(e) => {
                setBatchFilter(e.target.value);
                setSelectedIds([]);
              }}
              className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900"
            >
              <option value="all">All Cards ({cards.length})</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batch_name} ({b.quantity})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="pe-format" className="block text-xs font-medium text-zinc-700 mb-1">
              Print Format
            </label>
            <select
              id="pe-format"
              value={formatFilter}
              onChange={(e) => setFormatFilter(e.target.value)}
              className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900"
            >
              <option value="all">All Formats (4.72×4.72, 4×4 &amp; 4×6)</option>
              <option value="4.72x4.72">4.72 × 4.72 Inches Only (12×12 cm)</option>
              <option value="4x4">4 × 4 Inches Only</option>
              <option value="4x6">4 × 6 Inches Only</option>
            </select>
          </div>

          <div>
            <label htmlFor="pe-template" className="block text-xs font-medium text-zinc-700 mb-1">
              Template Override
            </label>
            <select
              id="pe-template"
              value={overrideTemplateId}
              onChange={(e) => setOverrideTemplateId(e.target.value)}
              className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900"
            >
              <option value="card">Use Each Card&apos;s Assigned Template</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="pe-dpi" className="block text-xs font-medium text-zinc-700 mb-1">
                Export DPI
              </label>
              <select
                id="pe-dpi"
                value={dpi}
                onChange={(e) => setDpi(Number(e.target.value))}
                className="w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-xs font-mono text-zinc-900"
              >
                <option value={300}>300 DPI</option>
                <option value={200}>200 DPI</option>
                <option value={150}>150 DPI</option>
              </select>
            </div>
            <div>
              <label htmlFor="pe-margin" className="block text-xs font-medium text-zinc-700 mb-1">
                Margin (in)
              </label>
              <input
                id="pe-margin"
                type="number"
                step="0.05"
                min="0.125"
                max="0.75"
                value={marginInches}
                onChange={(e) => setMarginInches(Number(e.target.value) || 0.25)}
                className="w-full rounded-lg border border-zinc-200 px-2.5 py-2 text-xs font-mono text-zinc-900"
              />
            </div>
          </div>
        </div>

        {/* Quantity Quick-Select & Bulk Export Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 pt-4">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-zinc-500 font-medium">Quick Select:</span>
            {[10, 100, 200].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => selectTopN(n)}
                className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 font-mono font-medium text-zinc-800 hover:bg-zinc-100"
              >
                First {n}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setSelectedIds(filteredCards.map((c) => c.id))}
              className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 font-medium text-zinc-800 hover:bg-zinc-100"
            >
              All ({filteredCards.length})
            </button>
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="text-zinc-500 hover:text-zinc-900 underline ml-1"
              >
                Clear ({selectedIds.length})
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={targetCards.length === 0 || Boolean(progress)}
              onClick={() => runBulkPdf(targetCards, `${targetCards.length}-cards`)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-40"
            >
              <FileText className="h-3.5 w-3.5 text-amber-400" />
              <span>Export {targetCards.length} Cards to PDF</span>
            </button>
            <button
              type="button"
              disabled={targetCards.length === 0 || Boolean(progress)}
              onClick={() => runBulkPngZip(targetCards)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export PNG ZIP ({targetCards.length})</span>
            </button>
            <button
              type="button"
              disabled={targetCards.length === 0}
              onClick={() => exportInventoryCsv(targetCards, window.location.origin)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-40"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>
      </div>

      {progress && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex items-center justify-between">
          <span>
            {progress.label}: {progress.done} / {progress.total} cards
          </span>
          <span className="font-mono font-semibold tabular-nums">
            {Math.round((progress.done / Math.max(1, progress.total)) * 100)}%
          </span>
        </div>
      )}

      {report && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs ${
            report.failed.length > 0
              ? 'border-amber-300 bg-amber-50 text-amber-900'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          Export completed: {report.exportedCount} cards rendered cleanly.
          {report.failed.length > 0 && (
            <ul className="mt-2 list-disc pl-5">
              {report.failed.map((f) => (
                <li key={f.serialId}>
                  {f.serialId}: {f.error}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Split View: Selectable Card List + Exact Print Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 rounded-xl border border-zinc-200 bg-white overflow-hidden">
          <div className="px-4 py-3 border-b border-zinc-200 text-xs font-semibold text-zinc-700 flex justify-between">
            <span>Cards Queue ({filteredCards.length})</span>
            <span className="text-zinc-400">Click row to preview · Check to include</span>
          </div>
          <div className="max-h-[460px] overflow-y-auto divide-y divide-zinc-100">
            {loading ? (
              <div className="p-8 text-center text-sm text-zinc-400">Loading cards...</div>
            ) : filteredCards.length === 0 ? (
              <div className="p-8 text-center text-sm text-zinc-500">No cards match the current filter.</div>
            ) : (
              filteredCards.map((c) => (
                <div
                  key={c.id}
                  className={`px-4 py-2.5 flex items-center justify-between gap-3 text-xs ${
                    previewCard?.id === c.id ? 'bg-amber-50/50' : 'hover:bg-zinc-50'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <input
                      type="checkbox"
                      aria-label={`Include ${c.serial_id} in export`}
                      checked={selectedIds.includes(c.id)}
                      onChange={() =>
                        setSelectedIds((prev) =>
                          prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id]
                        )
                      }
                      className="h-4 w-4 rounded border-zinc-300"
                    />
                    <button
                      type="button"
                      onClick={() => setPreviewCardId(c.id)}
                      className="text-left min-w-0"
                    >
                      <span className="font-mono font-semibold text-zinc-950">{c.serial_id}</span>
                      <span className="text-zinc-400"> · </span>
                      <span className="font-medium text-zinc-800">{c.business_name}</span>
                      <span className="text-zinc-400"> · </span>
                      <span className="text-zinc-500">{c.print_format}</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        downloadCardPdf(c, activeTemplate, window.location.origin, {
                          dpi,
                          marginInches,
                          serialIdColor: serialColorOverride || undefined,
                        })
                      }
                      className="rounded border border-zinc-200 px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100"
                    >
                      PDF
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadCardPng(c, activeTemplate, window.location.origin, {
                          dpi,
                          marginInches,
                          serialIdColor: serialColorOverride || undefined,
                        })
                      }
                      className="rounded border border-zinc-200 px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100"
                    >
                      PNG
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Exact Print Preview Panel */}
        <div className="lg:col-span-5 rounded-xl border border-zinc-200 bg-white p-6 space-y-4">
          {previewCard ? (
            <>
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-semibold text-zinc-950">Print Preview: {previewCard.serial_id}</h2>
                  <p className="text-xs text-zinc-500">
                    Exact {formatPrintDimensionsLabel(previewCard.print_format, dpi)} at {dpi} DPI
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print</span>
                </button>
              </div>
              <PrintCardLivePreview
                card={
                  serialColorOverride
                    ? { ...previewCard, serial_id_color: serialColorOverride }
                    : previewCard
                }
                template={activeTemplate}
                maxWidth={320}
              />
              <div className="border-t border-zinc-100 pt-3">
                <SerialColorPicker
                  backgroundColor={activeTplConfig.backgroundColor}
                  accentColor={activeTplConfig.accentColor}
                  textColor={activeTplConfig.textColor}
                  value={serialColorOverride || previewCard.serial_id_color || activeTplConfig.serialIdColor || ''}
                  onChange={setSerialColorOverride}
                  allowInherit={Boolean(serialColorOverride)}
                />
              </div>
            </>
          ) : (
            <div className="py-12 text-center text-sm text-zinc-400">Select a card to preview.</div>
          )}
        </div>
      </div>
    </div>
  );
}
