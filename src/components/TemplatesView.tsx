import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Check, Crown, Palette, Save, Upload } from 'lucide-react';
import { apiRequest, uploadImageFile } from '../lib/api';
import {
  getPackageMeta,
  getSplitPresetByStyle,
  getTemplatesForPlan,
  normalizePlanTier,
  PACKAGE_DEFINITIONS,
  PACKAGE_ORDER,
} from '../lib/packages';
import { formatPrintDimensionsLabel, parseTemplateConfig } from '../lib/qrLogic';
import type { PrintFormat, QrTemplate, TemplateConfig } from '../types';
import { PrintCardLivePreview } from './QrPreviewBox';
import { SerialColorPicker } from './SerialColorPicker';

interface TemplatesViewProps {
  templates: QrTemplate[];
  onTemplatesChanged: () => Promise<void>;
}

export function TemplatesView({ templates, onTemplatesChanged }: TemplatesViewProps) {
  const [selectedId, setSelectedId] = useState<number>(templates[0]?.id || 1);
  const currentTpl = templates.find((t) => t.id === selectedId) || templates[0] || null;

  const [name, setName] = useState(currentTpl?.name || '');
  const [description, setDescription] = useState(currentTpl?.description || '');
  const [printFormat, setPrintFormat] = useState<PrintFormat>(currentTpl?.print_format || '4x4');
  const [bgImageUrl, setBgImageUrl] = useState(currentTpl?.background_image_url || '');
  const [config, setConfig] = useState<TemplateConfig>(() =>
    parseTemplateConfig(currentTpl?.config_json, currentTpl?.print_format || '4x4')
  );
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function selectTemplate(tpl: QrTemplate) {
    setError(null);
    setNotice(null);
    setSelectedId(tpl.id);
    setName(tpl.name);
    setDescription(tpl.description || '');
    setPrintFormat(tpl.print_format);
    setBgImageUrl(tpl.background_image_url || '');
    setConfig(parseTemplateConfig(tpl.config_json, tpl.print_format));
  }

  async function handleBgUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const url = await uploadImageFile(file);
      setBgImageUrl(url);
      setConfig((prev) => ({ ...prev, layoutVariant: 'custom-image' }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload card artwork.');
    } finally {
      setUploading(false);
    }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!currentTpl) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/api/admin/templates/${currentTpl.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name,
          description,
          print_format: printFormat,
          background_image_url: bgImageUrl,
          config,
        }),
      });
      await onTemplatesChanged();
      setNotice(`${name} layout and styling updated.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save package card design.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSetDefault(id: number) {
    await apiRequest(`/api/admin/templates/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ is_default: true }),
    });
    await onTemplatesChanged();
    setNotice('Default package card updated.');
  }

  const activeTier = normalizePlanTier(currentTpl?.plan_tier);
  const previewTemplate: QrTemplate = {
    id: currentTpl?.id || 1,
    name: name || 'Package Card',
    description,
    plan_tier: activeTier,
    price_inr: currentTpl?.price_inr,
    print_format: printFormat,
    background_image_url: bgImageUrl,
    config_json: JSON.stringify(config),
    is_default: currentTpl?.is_default || 0,
    is_system: 1,
    created_at: currentTpl?.created_at || new Date().toISOString(),
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-950">
          3-Package System &amp; Split Preset Cards
        </h1>
        <p className="mt-1 text-sm text-zinc-600">
          All presets are organized into your 3 packages — 3 individual 4.72 × 4.72 in designs under Basic (₹999), 3 individual 4.72 × 4.72 in metal designs under Premium (₹1,499), and your custom bespoke card under Customize (₹1,999).
        </p>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* 3 Package Compartments with Split Cards */}
      <div className="space-y-5">
        {PACKAGE_ORDER.map((tierKey) => {
          const pkg = PACKAGE_DEFINITIONS[tierKey];
          const tierTpls = getTemplatesForPlan(templates, tierKey);
          return (
            <section key={tierKey} className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-zinc-100 pb-3">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold uppercase tracking-wider text-amber-800">
                    {tierKey === 'premium' && <Crown className="h-3.5 w-3.5" />}
                    {tierKey === 'customize' && <Palette className="h-3.5 w-3.5" />}
                    <span>
                      {pkg.name} · {pkg.priceLabel}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-zinc-600">{pkg.tagline}</p>
                </div>
                <span className="font-mono text-xs text-zinc-500">
                  {tierTpls.length} {tierTpls.length === 1 ? 'Card Preset' : 'Split 4.72 × 4.72 in Cards'}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {tierTpls.map((tpl) => {
                  const tplCfg = parseTemplateConfig(tpl.config_json, tpl.print_format);
                  const splitMeta = getSplitPresetByStyle(tplCfg.presetCardStyle);
                  const active = (currentTpl?.id || selectedId) === tpl.id;
                  return (
                    <div
                      key={tpl.id}
                      data-template-card={tplCfg.presetCardStyle || tpl.name}
                      className={`rounded-xl border p-4 transition-all flex flex-col justify-between gap-3 ${
                        active
                          ? 'border-amber-600 bg-amber-50/30 ring-2 ring-amber-500/20'
                          : 'border-zinc-200 bg-zinc-50/40 hover:border-zinc-300'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => selectTemplate(tpl)}
                        className="text-left w-full space-y-3"
                      >
                        <PrintCardLivePreview
                          card={{
                            serial_id: 'RAX-000001',
                            business_name: 'Kinfolk Coffee Roasters',
                            card_title: tpl.name,
                            headline: 'Enjoyed your visit?',
                            subheadline: 'Tap or scan to review',
                            logo_url: '',
                            print_format: tpl.print_format,
                            plan_tier: tierKey,
                            serial_id_color: tplCfg.serialIdColor || '',
                          }}
                          template={tpl}
                          maxWidth={180}
                        />
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-bold text-zinc-950">{tpl.name}</span>
                            {splitMeta && (
                              <span className="rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                                {splitMeta.code}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-600 line-clamp-2">
                            {splitMeta?.subtitle || tpl.description || pkg.tagline}
                          </p>
                          <div className="font-mono text-[10px] text-amber-800">
                            {formatPrintDimensionsLabel(tpl.print_format, 300)}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center justify-between border-t border-zinc-200/80 pt-2.5 text-xs">
                        <button
                          type="button"
                          onClick={() => selectTemplate(tpl)}
                          className="font-semibold text-zinc-900 hover:underline"
                        >
                          Configure Card
                        </button>
                        {tpl.is_default ? (
                          <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                            <Check className="h-3.5 w-3.5" />
                            Default
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleSetDefault(tpl.id)}
                            className="text-zinc-500 hover:text-zinc-900"
                          >
                            Set Default
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      {/* Package Card Configurator + Live Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleSave} className="lg:col-span-7 rounded-xl border border-zinc-200 bg-white p-6 space-y-5">
          <h2 className="text-base font-semibold text-zinc-950">
            Configure {name || 'Package Card'}
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="tpl-name" className="block text-xs font-medium text-zinc-700 mb-1">
                Package Card Title *
              </label>
              <input
                id="tpl-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-950"
              />
            </div>
            <div>
              <label htmlFor="tpl-format" className="block text-xs font-medium text-zinc-700 mb-1">
                Target Print Size
              </label>
              <select
                id="tpl-format"
                value={printFormat}
                onChange={(e) => setPrintFormat(e.target.value as PrintFormat)}
                className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950"
              >
                <option value="4.72x4.72">4.72 × 4.72 Inches (12×12 cm Square)</option>
                <option value="4x4">4 × 4 Inches (Square)</option>
                <option value="4x6">4 × 6 Inches (Portrait)</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="tpl-desc" className="block text-xs font-medium text-zinc-700 mb-1">
              Description
            </label>
            <input
              id="tpl-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-950"
            />
          </div>

          {/* Background Template Image Upload */}
          <div className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50 p-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-xs font-semibold text-zinc-800">Custom Template Artwork (PNG / JPG / WEBP)</div>
                <p className="text-[11px] text-zinc-500">
                  Original design proportions are preserved; the square QR code sits precisely inside the calibrated frame.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-100">
                  <Upload className="h-3.5 w-3.5" />
                  <span>{uploading ? 'Uploading...' : 'Upload Image'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    onChange={handleBgUpload}
                  />
                </label>
                {bgImageUrl && (
                  <button
                    type="button"
                    onClick={() => setBgImageUrl('')}
                    className="text-xs text-red-600 hover:underline"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* QR Zone Calibration Sliders */}
          <div className="space-y-3 border-t border-zinc-100 pt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Designated QR Zone Calibration
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="qr-x" className="flex justify-between text-xs text-zinc-700 mb-1">
                  <span>Horizontal X</span>
                  <span className="font-mono tabular-nums">{config.qrXPercent}%</span>
                </label>
                <input
                  id="qr-x"
                  type="range"
                  min={10}
                  max={90}
                  step={0.5}
                  value={config.qrXPercent}
                  onChange={(e) => setConfig((c) => ({ ...c, qrXPercent: Number(e.target.value) }))}
                  className="w-full accent-zinc-950"
                />
              </div>
              <div>
                <label htmlFor="qr-y" className="flex justify-between text-xs text-zinc-700 mb-1">
                  <span>Vertical Y</span>
                  <span className="font-mono tabular-nums">{config.qrYPercent}%</span>
                </label>
                <input
                  id="qr-y"
                  type="range"
                  min={10}
                  max={90}
                  step={0.5}
                  value={config.qrYPercent}
                  onChange={(e) => setConfig((c) => ({ ...c, qrYPercent: Number(e.target.value) }))}
                  className="w-full accent-zinc-950"
                />
              </div>
              <div>
                <label htmlFor="qr-size" className="flex justify-between text-xs text-zinc-700 mb-1">
                  <span>QR Size (1:1)</span>
                  <span className="font-mono tabular-nums">{config.qrSizePercent}%</span>
                </label>
                <input
                  id="qr-size"
                  type="range"
                  min={12}
                  max={70}
                  step={0.5}
                  value={config.qrSizePercent}
                  onChange={(e) => setConfig((c) => ({ ...c, qrSizePercent: Number(e.target.value) }))}
                  className="w-full accent-zinc-950"
                />
              </div>
            </div>
          </div>

          {/* Colors & Text Layers */}
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label htmlFor="tpl-bg-color" className="block text-xs font-medium text-zinc-700 mb-1">
                Background Color
              </label>
              <input
                id="tpl-bg-color"
                type="color"
                value={config.backgroundColor}
                onChange={(e) => setConfig((c) => ({ ...c, backgroundColor: e.target.value }))}
                className="h-9 w-full rounded border border-zinc-200 cursor-pointer"
              />
            </div>
            <div>
              <label htmlFor="tpl-text-color" className="block text-xs font-medium text-zinc-700 mb-1">
                Text Color
              </label>
              <input
                id="tpl-text-color"
                type="color"
                value={config.textColor}
                onChange={(e) => setConfig((c) => ({ ...c, textColor: e.target.value }))}
                className="h-9 w-full rounded border border-zinc-200 cursor-pointer"
              />
            </div>
            <div>
              <label htmlFor="tpl-accent-color" className="block text-xs font-medium text-zinc-700 mb-1">
                Gold / Accent Color
              </label>
              <input
                id="tpl-accent-color"
                type="color"
                value={config.accentColor}
                onChange={(e) => setConfig((c) => ({ ...c, accentColor: e.target.value }))}
                className="h-9 w-full rounded border border-zinc-200 cursor-pointer"
              />
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4">
            <SerialColorPicker
              backgroundColor={config.backgroundColor}
              accentColor={config.accentColor}
              textColor={config.textColor}
              value={config.serialIdColor || ''}
              onChange={(hex) => setConfig((c) => ({ ...c, serialIdColor: hex, showSerialId: true }))}
            />
          </div>

          <div className="space-y-3 border-t border-zinc-100 pt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Text on Card Options
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="tpl-header-text" className="block text-xs font-medium text-zinc-700 mb-1">
                  Custom Card Header Text
                </label>
                <input
                  id="tpl-header-text"
                  type="text"
                  value={config.cardHeaderText || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setConfig((c) => ({
                      ...c,
                      cardHeaderText: val,
                      showHeadline: val.trim() ? true : c.showHeadline,
                    }));
                  }}
                  placeholder="WE WOULD APPRECIATE YOUR REVIEW!"
                  className="w-full rounded-lg border border-zinc-200 px-3 py-1.5 text-xs text-zinc-950"
                />
              </div>
              <div>
                <label htmlFor="tpl-subtext" className="block text-xs font-medium text-zinc-700 mb-1">
                  Custom Card Subtext
                </label>
                <input
                  id="tpl-subtext"
                  type="text"
                  value={config.cardSubtext || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setConfig((c) => ({
                      ...c,
                      cardSubtext: val,
                      showSubheadline: val.trim() ? true : c.showSubheadline,
                    }));
                  }}
                  placeholder="Optional line below header text"
                  className="w-full rounded-lg border border-zinc-200 px-3 py-1.5 text-xs text-zinc-950"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-4 text-xs text-zinc-800">
              {(
                [
                  ['showLogo', 'Show Logo'],
                  ['showBusinessName', 'Show Business Name'],
                  ['showHeadline', 'Show Text / Headline'],
                  ['showSubheadline', 'Show Subtext'],
                  ['showCtaFooter', 'Show Tap/Scan CTA'],
                  ['showSerialId', 'Show Serial ID'],
                ] as Array<[keyof TemplateConfig, string]>
              ).map(([key, label]) => (
                <label key={key} className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(config[key])}
                    onChange={(e) => setConfig((c) => ({ ...c, [key]: e.target.checked }))}
                    className="h-3.5 w-3.5 rounded border-zinc-300"
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-zinc-950 px-5 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
            >
              <Save className="h-4 w-4 text-amber-400" />
              <span>{saving ? 'Saving Preset...' : 'Save Template Preset'}</span>
            </button>
          </div>
        </form>

        {/* Live Calibrated Preview */}
        <div className="lg:col-span-5 rounded-xl border border-zinc-200 bg-white p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-950">Live Print Frame Preview</h2>
            <span className="font-mono text-xs text-zinc-500">
              {formatPrintDimensionsLabel(printFormat, 300)}
            </span>
          </div>
          <PrintCardLivePreview
            card={{
              serial_id: 'RAX-000001',
              business_name: 'Kinfolk Coffee Roasters',
              card_title: 'Counter Stand',
              headline: 'Enjoyed your pour-over?',
              subheadline: 'Tap or scan for reviews & seasonal beans',
              logo_url: '',
              print_format: printFormat,
              plan_tier: activeTier,
              serial_id_color: config.serialIdColor || '',
            }}
            template={previewTemplate}
            maxWidth={340}
          />
        </div>
      </div>
    </div>
  );
}
