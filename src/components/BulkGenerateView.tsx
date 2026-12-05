import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Check, CheckCircle2, Crown, Download, FileSpreadsheet, FileText, Layers, Palette, Plus, Trash2, Upload } from 'lucide-react';
import { apiRequest, uploadImageFile } from '../lib/api';
import { exportBulkPdf, exportBulkPngZip, exportInventoryCsv } from '../lib/cardRenderer';
import {
  getSplitPresetByStyle,
  getTemplatesForPlan,
  normalizePlanTier,
  PACKAGE_DEFINITIONS,
  PACKAGE_ORDER,
} from '../lib/packages';
import { normalizeDestinationUrl, parseTemplateConfig, PREDEFINED_PLATFORMS } from '../lib/qrLogic';
import type { PlanTier, PrintFormat, QrBatch, QrCard, QrTemplate } from '../types';
import { PrintCardLivePreview, QrThumbnail } from './QrPreviewBox';
import { SerialColorPicker } from './SerialColorPicker';

const QUANTITY_PRESETS = [1, 10, 20, 50, 100, 200, 500, 1000];

interface BulkGenerateViewProps {
  templates: QrTemplate[];
  defaultPrefix?: string;
}

export function BulkGenerateView({ templates, defaultPrefix = 'RAX' }: BulkGenerateViewProps) {
  const [quantity, setQuantity] = useState<number>(10);
  const [customQuantity, setCustomQuantity] = useState<string>('10');
  const [businessName, setBusinessName] = useState('');
  const [batchName, setBatchName] = useState('');
  const [batchTitle, setBatchTitle] = useState('');
  const [prefix, setPrefix] = useState(defaultPrefix);
  const [printFormat, setPrintFormat] = useState<PrintFormat>('4.72x4.72');
  const [planTier, setPlanTier] = useState<PlanTier>('basic');
  const [templateId, setTemplateId] = useState<number>(templates[0]?.id || 1);
  const [serialIdColor, setSerialIdColor] = useState<string>('');
  const [customArtworkUrl, setCustomArtworkUrl] = useState<string>('');
  const [customDesignNotes, setCustomDesignNotes] = useState<string>('');
  const [uploadingCustom, setUploadingCustom] = useState<boolean>(false);
  const [headline, setHeadline] = useState('Scan to Connect');
  const [subheadline, setSubheadline] = useState('Tap or scan for verified links & reviews');
  const [showBusinessNameOnCard, setShowBusinessNameOnCard] = useState(false);
  const [showHeadlineOnCard, setShowHeadlineOnCard] = useState(false);
  const [showSubheadlineOnCard, setShowSubheadlineOnCard] = useState(false);
  const [cardHeaderText, setCardHeaderText] = useState('');
  const [cardSubtext, setCardSubtext] = useState('');
  const [initialStatus, setInitialStatus] = useState<'active' | 'unassigned'>('unassigned');
  const [nfcEnabled, setNfcEnabled] = useState(true);

  const [sharedLinks, setSharedLinks] = useState<Array<{ platform_name: string; custom_label: string; url: string }>>([]);
  const [linkPlatform, setLinkPlatform] = useState(PREDEFINED_PLATFORMS[0].platform);
  const [linkUrl, setLinkUrl] = useState('');

  const [generating, setGenerating] = useState(false);
  const [progressMsg, setProgressMsg] = useState<string | null>(null);
  const [exportProgress, setExportProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [generatedBatch, setGeneratedBatch] = useState<{ batch: QrBatch; cards: QrCard[] } | null>(null);

  function selectBulkTier(nextTier: PlanTier) {
    setPlanTier(nextTier);
    setSerialIdColor('');
    const matched = templates.find((t) => normalizePlanTier(t.plan_tier) === nextTier) || templates[0];
    if (matched) {
      setTemplateId(matched.id);
      setPrintFormat(matched.print_format || '4.72x4.72');
    }
  }

  function selectBulkSplitPreset(tpl: QrTemplate) {
    setTemplateId(tpl.id);
    setPrintFormat(tpl.print_format || '4.72x4.72');
    setSerialIdColor('');
  }

  async function handleCustomArtworkUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCustom(true);
    setError(null);
    try {
      const url = await uploadImageFile(file);
      setCustomArtworkUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Artwork upload failed.');
    } finally {
      setUploadingCustom(false);
    }
  }

  function addSharedLink() {
    const safe = normalizeDestinationUrl(linkUrl, linkPlatform);
    if (!safe) {
      setError('Enter a valid URL or WhatsApp phone number for the shared batch destination link.');
      return;
    }
    setError(null);
    const preset = PREDEFINED_PLATFORMS.find((p) => p.platform === linkPlatform);
    setSharedLinks((prev) => [
      ...prev,
      {
        platform_name: linkPlatform,
        custom_label: preset?.label || linkPlatform,
        url: safe,
      },
    ]);
    setLinkUrl('');
  }

  async function handleGenerate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setGenerating(true);
    setProgressMsg(`Allocating ${quantity} unique serial IDs and saving transactional batch...`);

    try {
      const res = await apiRequest<{ batch: QrBatch; cards: QrCard[] }>('/api/admin/bulk-generate', {
        method: 'POST',
        body: JSON.stringify({
          quantity,
          businessName,
          batchName,
          batchTitle: batchTitle || batchName,
          prefix,
          printFormat,
          planTier,
          templateId: selectedTemplate?.id || templateId,
          serialIdColor,
          customCardArtworkUrl: planTier === 'customize' ? customArtworkUrl : '',
          customCardConfigJson: JSON.stringify({
            showBusinessName: showBusinessNameOnCard,
            showHeadline: showHeadlineOnCard,
            showSubheadline: showSubheadlineOnCard,
            cardHeaderText: cardHeaderText.trim(),
            cardSubtext: cardSubtext.trim(),
          }),
          customDesignNotes: planTier === 'customize' ? customDesignNotes : '',
          headline,
          subheadline,
          initialStatus,
          nfcEnabled,
          defaultLinks: sharedLinks,
        }),
      });
      setGeneratedBatch(res);
      setProgressMsg(
        `Successfully generated ${res.cards.length} unique QR cards (${res.cards[0]?.serial_id} – ${res.cards[res.cards.length - 1]?.serial_id}).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk generation failed.');
      setProgressMsg(null);
    } finally {
      setGenerating(false);
    }
  }

  async function handleDownloadBatchPdf() {
    if (!generatedBatch) return;
    setExportProgress({ done: 0, total: generatedBatch.cards.length });
    try {
      const res = await exportBulkPdf(
        generatedBatch.cards,
        templates,
        window.location.origin,
        `${generatedBatch.batch.batch_name.replace(/\s+/g, '-').toLowerCase()}-${printFormat}.pdf`,
        (done, total) => setExportProgress({ done, total })
      );
      if (res.failed.length > 0) {
        setError(`${res.failed.length} cards encountered export errors.`);
      }
    } finally {
      setExportProgress(null);
    }
  }

  async function handleDownloadBatchPngZip() {
    if (!generatedBatch) return;
    setExportProgress({ done: 0, total: generatedBatch.cards.length });
    try {
      await exportBulkPngZip(
        generatedBatch.cards,
        templates,
        window.location.origin,
        `${generatedBatch.batch.batch_name.replace(/\s+/g, '-').toLowerCase()}-pngs.zip`,
        (done, total) => setExportProgress({ done, total })
      );
    } finally {
      setExportProgress(null);
    }
  }

  const tierTemplates = getTemplatesForPlan(templates, planTier);
  const selectedTemplate =
    tierTemplates.find((t) => t.id === Number(templateId)) ||
    tierTemplates[0] ||
    templates[0];
  const selectedTemplateConfig = parseTemplateConfig(selectedTemplate?.config_json, printFormat);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-950">Bulk QR Generator</h1>
        <p className="mt-1 text-sm text-zinc-600">
          Generate batches of 1 to 1,000+ unique, database-backed dynamic QR cards inside an atomic transaction.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <form onSubmit={handleGenerate} className="rounded-xl border border-zinc-200 bg-white p-6 space-y-6">
        {/* Quantity Presets */}
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-500 mb-2">
            Select Batch Quantity
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {QUANTITY_PRESETS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => {
                  setQuantity(q);
                  setCustomQuantity(String(q));
                }}
                className={`rounded-lg border px-3.5 py-2 font-mono text-xs font-semibold tabular-nums transition-colors ${
                  quantity === q
                    ? 'border-zinc-950 bg-zinc-950 text-white'
                    : 'border-zinc-200 bg-white text-zinc-800 hover:bg-zinc-50'
                }`}
              >
                {q} QR
              </button>
            ))}

            <div className="flex items-center gap-2 ml-1">
              <label htmlFor="bulk-custom-qty" className="text-xs font-medium text-zinc-600">
                Custom:
              </label>
              <input
                id="bulk-custom-qty"
                type="number"
                min={1}
                max={2000}
                value={customQuantity}
                onChange={(e) => {
                  setCustomQuantity(e.target.value);
                  const n = Number.parseInt(e.target.value, 10);
                  if (Number.isFinite(n) && n >= 1) setQuantity(Math.min(2000, n));
                }}
                className="w-24 rounded-lg border border-zinc-200 px-2.5 py-1.5 font-mono text-xs text-zinc-950 tabular-nums"
              />
            </div>
          </div>
        </div>

        {/* Batch Metadata */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label htmlFor="bulk-biz" className="block text-xs font-medium text-zinc-700 mb-1">
              Business Name *
            </label>
            <input
              id="bulk-biz"
              type="text"
              required
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="Acme Hospitality Group"
              className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-950 focus:border-amber-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="bulk-name" className="block text-xs font-medium text-zinc-700 mb-1">
              Batch Name *
            </label>
            <input
              id="bulk-name"
              type="text"
              required
              value={batchName}
              onChange={(e) => setBatchName(e.target.value)}
              placeholder="Batch Q4-01"
              className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-950 focus:border-amber-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="bulk-title" className="block text-xs font-medium text-zinc-700 mb-1">
              Card Title Prefix
            </label>
            <input
              id="bulk-title"
              type="text"
              value={batchTitle}
              onChange={(e) => setBatchTitle(e.target.value)}
              placeholder="Table Standee"
              className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-950 focus:border-amber-600 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="bulk-prefix" className="block text-xs font-medium text-zinc-700 mb-1">
              Serial Prefix
            </label>
            <input
              id="bulk-prefix"
              type="text"
              value={prefix}
              onChange={(e) => setPrefix(e.target.value.toUpperCase())}
              className="w-full rounded-lg border border-zinc-200 px-3 py-2 font-mono text-sm text-zinc-950"
            />
          </div>
          <div>
            <label htmlFor="bulk-format" className="block text-xs font-medium text-zinc-700 mb-1">
              Print Format
            </label>
            <select
              id="bulk-format"
              value={printFormat}
              onChange={(e) => setPrintFormat(e.target.value as PrintFormat)}
              className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950"
            >
              <option value="4.72x4.72">4.72 × 4.72 Inches (12×12 cm)</option>
              <option value="4x4">4 × 4 Inches</option>
              <option value="4x6">4 × 6 Inches</option>
            </select>
          </div>
          <div>
            <label htmlFor="bulk-status" className="block text-xs font-medium text-zinc-700 mb-1">
              Initial Inventory Status
            </label>
            <select
              id="bulk-status"
              value={initialStatus}
              onChange={(e) => setInitialStatus(e.target.value as 'active' | 'unassigned')}
              className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950"
            >
              <option value="unassigned">Unassigned (Ready for Handover)</option>
              <option value="active">Active Immediately</option>
            </select>
          </div>
        </div>

        <label htmlFor="bulk-nfc-enabled" className="flex items-center gap-2.5 text-xs text-zinc-800 cursor-pointer">
          <input
            id="bulk-nfc-enabled"
            type="checkbox"
            checked={nfcEnabled}
            onChange={(e) => setNfcEnabled(e.target.checked)}
            className="h-4 w-4 rounded border-zinc-300"
          />
          <span>
            <span className="font-semibold text-zinc-950">Enable NFC Tap on every card in this batch</span>{' '}
            <span className="text-zinc-500">
              (CSV export includes both QR Scan and NFC Tap URLs mapped to each Serial ID)
            </span>
          </span>
        </label>

        {/* 3 Package Compartments + Live Preview */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 items-center">
          <div className="lg:col-span-8 space-y-4">
            <div>
              <div className="text-xs font-semibold text-zinc-800 mb-2">
                Select Batch Package Compartment (3 Plans)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {PACKAGE_ORDER.map((tierKey) => {
                  const pkg = PACKAGE_DEFINITIONS[tierKey];
                  const active = planTier === tierKey;
                  return (
                    <button
                      key={tierKey}
                      type="button"
                      onClick={() => selectBulkTier(tierKey)}
                      className={`rounded-xl border p-3 text-left transition-all ${
                        active
                          ? 'border-amber-600 bg-white ring-2 ring-amber-500/25'
                          : 'border-zinc-200 bg-white hover:border-zinc-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-zinc-950">
                          {tierKey === 'premium' && <Crown className="h-3.5 w-3.5 text-amber-600" />}
                          {tierKey === 'customize' && <Palette className="h-3.5 w-3.5 text-amber-700" />}
                          <span>{pkg.shortName}</span>
                        </span>
                        <span className="font-mono text-xs font-bold text-amber-800">{pkg.priceLabel}</span>
                      </div>
                      <p className="mt-1 text-[11px] text-zinc-500 line-clamp-2">{pkg.tagline}</p>
                      {active && (
                        <div className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                          <Check className="h-3 w-3" />
                          <span>Selected</span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {(planTier === 'basic' || planTier === 'premium') && tierTemplates.length > 0 && (
              <div className="pt-2 space-y-2">
                <div className="text-[11px] font-semibold text-zinc-700">
                  Split Card Preset (4.72 × 4.72 in)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {tierTemplates.map((tpl) => {
                    const tplCfg = parseTemplateConfig(tpl.config_json, tpl.print_format);
                    const splitMeta = getSplitPresetByStyle(tplCfg.presetCardStyle);
                    const isPicked = selectedTemplate?.id === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => selectBulkSplitPreset(tpl)}
                        className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-all ${
                          isPicked
                            ? 'border-amber-600 bg-amber-50/40 ring-1 ring-amber-500/30'
                            : 'border-zinc-200 bg-white hover:border-zinc-300'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          style={{ background: splitMeta?.swatchGradient || tplCfg.backgroundColor }}
                          className="h-6 w-6 shrink-0 rounded border border-zinc-300"
                        />
                        <span className="min-w-0">
                          <span className="block truncate text-[11px] font-semibold text-zinc-900">
                            {tpl.name}
                          </span>
                          <span className="block font-mono text-[10px] text-zinc-500">
                            4.72 × 4.72 in
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {planTier === 'customize' && (
              <div className="rounded-xl border border-amber-300 bg-amber-50/40 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-900">Customize Plan Batch Artwork &amp; Notes</span>
                  <div className="flex items-center gap-2">
                    <label className="cursor-pointer inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-800 hover:bg-zinc-50">
                      <Upload className="h-3 w-3" />
                      <span>{uploadingCustom ? 'Uploading...' : 'Upload Card Artwork'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="sr-only"
                        onChange={handleCustomArtworkUpload}
                      />
                    </label>
                    {customArtworkUrl && (
                      <button
                        type="button"
                        onClick={() => setCustomArtworkUrl('')}
                        className="text-[11px] text-red-600 hover:underline"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
                <input
                  type="text"
                  value={customDesignNotes}
                  onChange={(e) => setCustomDesignNotes(e.target.value)}
                  placeholder="Custom print finish / team design instructions..."
                  className="w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-900"
                />
              </div>
            )}

            <SerialColorPicker
              backgroundColor={selectedTemplateConfig.backgroundColor}
              accentColor={selectedTemplateConfig.accentColor}
              textColor={selectedTemplateConfig.textColor}
              value={serialIdColor || selectedTemplateConfig.serialIdColor || ''}
              onChange={setSerialIdColor}
              allowInherit={Boolean(serialIdColor)}
            />
          </div>

          <div className="lg:col-span-4">
            <PrintCardLivePreview
              card={{
                serial_id: `${(prefix || 'RAX').trim().toUpperCase()}-000001`,
                business_name: businessName || 'Sample Business',
                card_title: batchTitle || batchName || 'Counter Stand',
                headline: headline || 'Scan to Connect',
                subheadline,
                logo_url: '',
                print_format: printFormat,
                serial_id_color: serialIdColor,
                plan_tier: planTier,
                custom_card_artwork_url: planTier === 'customize' ? customArtworkUrl : '',
                custom_card_config_json: JSON.stringify({
                  showBusinessName: showBusinessNameOnCard,
                  showHeadline: showHeadlineOnCard,
                  showSubheadline: showSubheadlineOnCard,
                  cardHeaderText: cardHeaderText.trim(),
                  cardSubtext: cardSubtext.trim(),
                }),
              }}
              template={selectedTemplate}
              maxWidth={210}
            />
          </div>
        </div>

        {/* Text on Printed Card Options */}
        <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 space-y-3">
          <div className="text-xs font-semibold text-zinc-900">Text on Printed Card Options</div>
          <div className="flex flex-wrap gap-4 text-xs text-zinc-800">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showBusinessNameOnCard}
                onChange={(e) => setShowBusinessNameOnCard(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-zinc-300"
              />
              <span>Show Business Name on Card</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showHeadlineOnCard}
                onChange={(e) => setShowHeadlineOnCard(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-zinc-300"
              />
              <span>Show Custom Text on Card</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showSubheadlineOnCard}
                onChange={(e) => setShowSubheadlineOnCard(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-zinc-300"
              />
              <span>Show Subtext on Card</span>
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              aria-label="Custom Text on Card"
              value={cardHeaderText}
              onChange={(e) => {
                setCardHeaderText(e.target.value);
                if (e.target.value.trim()) setShowHeadlineOnCard(true);
              }}
              placeholder="Custom card text (e.g. TAP OR SCAN TO REVIEW)"
              className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs text-zinc-950"
            />
            <input
              type="text"
              aria-label="Card Subtext"
              value={cardSubtext}
              onChange={(e) => {
                setCardSubtext(e.target.value);
                if (e.target.value.trim()) setShowSubheadlineOnCard(true);
              }}
              placeholder="Optional subtext (e.g. Vip Lounge Table Card)"
              className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs text-zinc-950"
            />
          </div>
        </div>

        {/* Shared Card Copy */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="bulk-headline" className="block text-xs font-medium text-zinc-700 mb-1">
              Default Card Headline
            </label>
            <input
              id="bulk-headline"
              type="text"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-950"
            />
          </div>
          <div>
            <label htmlFor="bulk-subheadline" className="block text-xs font-medium text-zinc-700 mb-1">
              Default Subheadline
            </label>
            <input
              id="bulk-subheadline"
              type="text"
              value={subheadline}
              onChange={(e) => setSubheadline(e.target.value)}
              className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-950"
            />
          </div>
        </div>

        {/* Optional Batch Default Links */}
        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 space-y-3">
          <div className="text-xs font-semibold text-zinc-800">
            Optional Default Destination Links for This Batch ({sharedLinks.length})
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <select
              aria-label="Shared destination platform"
              value={linkPlatform}
              onChange={(e) => setLinkPlatform(e.target.value)}
              className="sm:col-span-4 rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-xs text-zinc-900"
            >
              {PREDEFINED_PLATFORMS.map((p) => (
                <option key={p.platform} value={p.platform}>
                  {p.platform}
                </option>
              ))}
            </select>
            <input
              type="text"
              aria-label="Shared destination URL"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              placeholder={
                PREDEFINED_PLATFORMS.find((p) => p.platform === linkPlatform)?.placeholder || 'https://...'
              }
              className="sm:col-span-6 rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-xs text-zinc-900"
            />
            <button
              type="button"
              onClick={addSharedLink}
              className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-100"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add</span>
            </button>
          </div>

          {sharedLinks.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {sharedLinks.map((lnk, idx) => (
                <div
                  key={idx}
                  className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs"
                >
                  <span className="font-medium text-zinc-900">{lnk.platform_name}:</span>
                  <span className="text-zinc-500 max-w-[180px] truncate">{lnk.url}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${lnk.platform_name}`}
                    onClick={() => setSharedLinks((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-red-600 hover:text-red-700"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between pt-2">
          <div className="text-xs text-zinc-500">
            Creates <span className="font-semibold text-zinc-900 tabular-nums">{quantity}</span> individual database
            records with unique dynamic URLs.
          </div>
          <button
            type="submit"
            disabled={generating}
            className="inline-flex items-center gap-2 rounded-lg bg-zinc-950 px-5 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            <Layers className="h-4 w-4 text-amber-400" />
            <span>{generating ? 'Generating Batch...' : `Generate ${quantity} Unique QR Cards`}</span>
          </button>
        </div>
      </form>

      {/* Progress / Result Panel */}
      {progressMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 flex items-center gap-2.5">
          <CheckCircle2 className="h-5 w-5 text-emerald-700 shrink-0" />
          <span>{progressMsg}</span>
        </div>
      )}

      {generatedBatch && (
        <div className="rounded-xl border border-zinc-200 bg-white p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-zinc-950">
                Batch Ready: {generatedBatch.batch.batch_name} ({generatedBatch.cards.length} cards)
              </h2>
              <p className="text-xs text-zinc-500">
                Serial range {generatedBatch.cards[0]?.serial_id} to{' '}
                {generatedBatch.cards[generatedBatch.cards.length - 1]?.serial_id}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={Boolean(exportProgress)}
                onClick={handleDownloadBatchPdf}
                className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
              >
                <FileText className="h-3.5 w-3.5 text-amber-400" />
                <span>Download All as PDF</span>
              </button>
              <button
                type="button"
                disabled={Boolean(exportProgress)}
                onClick={handleDownloadBatchPngZip}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export PNG ZIP</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  exportInventoryCsv(
                    generatedBatch.cards,
                    window.location.origin,
                    `${generatedBatch.batch.batch_name.replace(/\s+/g, '-').toLowerCase()}.csv`
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          {exportProgress && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900 flex items-center justify-between">
              <span>
                Rendering batch export: {exportProgress.done} / {exportProgress.total}
              </span>
              <span className="font-mono font-semibold tabular-nums">
                {Math.round((exportProgress.done / Math.max(1, exportProgress.total)) * 100)}%
              </span>
            </div>
          )}

          {/* Preview Grid (first 24 cards for snappy UI even on 1000-card batches) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {generatedBatch.cards.slice(0, 24).map((card) => (
              <div key={card.id} className="rounded-lg border border-zinc-200 p-3 flex flex-col items-center text-center">
                <QrThumbnail serialId={card.serial_id} size={76} />
                <div className="mt-2 font-mono text-xs font-semibold text-zinc-950 tabular-nums">{card.serial_id}</div>
                <div className="text-[11px] text-zinc-500 truncate w-full">{card.card_title}</div>
              </div>
            ))}
          </div>
          {generatedBatch.cards.length > 24 && (
            <p className="text-xs text-zinc-500">
              Showing first 24 previews of {generatedBatch.cards.length} saved cards. All {generatedBatch.cards.length}{' '}
              cards are included in PDF, PNG ZIP, and CSV exports and available in QR Inventory.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
