import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  BarChart3,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Lock,
  LogOut,
  MousePointerClick,
  Nfc,
  Pencil,
  Plus,
  QrCode,
  Save,
  Sparkles,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ownerApiRequest, uploadOwnerImageFile } from '../lib/api';
import { downloadCardPdf, downloadCardPng } from '../lib/cardRenderer';
import { buildNfcTapUrl } from '../lib/nfc';
import { getPackageMeta } from '../lib/packages';
import { buildDynamicQrUrl, normalizeDestinationUrl, PREDEFINED_PLATFORMS, sanitizeSafeUrl } from '../lib/qrLogic';
import {
  isValidBankAccountNumber,
  isValidIfscCode,
  isValidPayPhone,
  isValidUpiId,
  normalizeBankAccountNumber,
  normalizeIfscCode,
  normalizePayPhone,
  normalizeUpiId,
} from '../lib/upi';
import type { CardOwner, QrCard, QrDestination, QrScan, QrTemplate } from '../types';
import { BrandPlatformIcon } from './BrandPlatformIcon';
import { NfcTapPanel } from './NfcTapPanel';
import { PrintCardLivePreview } from './QrPreviewBox';

interface OwnerDashboardPayload {
  owner: CardOwner;
  cards: QrCard[];
  templates: QrTemplate[];
  summary: {
    totalCards: number;
    totalScans: number;
    qrScans: number;
    nfcTaps: number;
    uniqueVisitors: number;
    destinationClicks: number;
  };
  dailyScans: Array<{
    date: string;
    scans: number;
    qrScans: number;
    nfcTaps: number;
    clicks: number;
  }>;
  destinationClicks: Array<{ platform_name: string; clicks: number }>;
  recentScans: QrScan[];
}

interface DraftOwnerDestination {
  localId: string;
  platform_name: string;
  custom_label: string;
  url: string;
  custom_icon: string;
  is_active: boolean;
  clicks_count?: number;
}

interface OwnerDashboardViewProps {
  owner: CardOwner;
  focusedSerialId?: string | null;
  onSignOut: () => Promise<void>;
}

export function OwnerDashboardView({
  owner,
  focusedSerialId,
  onSignOut,
}: OwnerDashboardViewProps) {
  const [data, setData] = useState<OwnerDashboardPayload | null>(null);
  const [selectedSerial, setSelectedSerial] = useState<string>(focusedSerialId || '');
  const [activeTab, setActiveTab] = useState<'overview' | 'edit'>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Restricted Owner Editor State (Public Landing Page Content & Media + Destination Links ONLY)
  const [headline, setHeadline] = useState('');
  const [subheadline, setSubheadline] = useState('');
  const [landingTitle, setLandingTitle] = useState('');
  const [googleReviewUrl, setGoogleReviewUrl] = useState('');
  const [landingDescription, setLandingDescription] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [coverImageUrl, setCoverImageUrl] = useState('');
  const [payPhone, setPayPhone] = useState('');
  const [upiId, setUpiId] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [bankIfscCode, setBankIfscCode] = useState('');

  const [destinations, setDestinations] = useState<DraftOwnerDestination[]>([]);
  const [newPlatform, setNewPlatform] = useState(PREDEFINED_PLATFORMS[0].platform);
  const [newLabel, setNewLabel] = useState(PREDEFINED_PLATFORMS[0].label);
  const [newUrl, setNewUrl] = useState('');
  const [newIcon, setNewIcon] = useState(PREDEFINED_PLATFORMS[0].icon);

  const [uploading, setUploading] = useState<'logo' | 'cover' | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    ownerApiRequest<OwnerDashboardPayload>('/api/owner/dashboard')
      .then((res) => {
        if (cancelled) return;
        setData(res);
        if (res.cards.length > 0) {
          const match = focusedSerialId
            ? res.cards.find((c) => c.serial_id.toUpperCase() === focusedSerialId.toUpperCase())
            : null;
          setSelectedSerial(match ? match.serial_id : res.cards[0].serial_id);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load card owner dashboard.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [focusedSerialId]);

  const cards = data?.cards || [];
  const activeCard = cards.find((c) => c.serial_id === selectedSerial) || cards[0] || null;

  function hydrateEditorFromCard(card: QrCard | null) {
    if (!card) return;
    setHeadline(card.headline || '');
    setSubheadline(card.subheadline || '');
    setLandingTitle(card.landing_title || '');
    setGoogleReviewUrl(card.google_review_url || '');
    setLandingDescription(card.landing_description || '');
    setWebsiteUrl(card.website_url || '');
    setPhone(card.phone || '');
    setWhatsapp(card.whatsapp || '');
    setEmail(card.email || '');
    setAddress(card.address || '');
    setLogoUrl(card.logo_url || '');
    setCoverImageUrl(card.cover_image_url || '');
    setPayPhone(card.pay_phone || '');
    setUpiId(card.upi_id || '');
    setBankAccountNumber(card.bank_account_number || '');
    setBankIfscCode(card.bank_ifsc_code || '');
    setDestinations(
      (card.destinations || []).map((d) => ({
        localId: String(d.id),
        platform_name: d.platform_name,
        custom_label: d.custom_label,
        url: d.url,
        custom_icon: d.custom_icon,
        is_active: Boolean(d.is_active),
        clicks_count: d.clicks_count,
      }))
    );
    setSaveError(null);
    setSaveSuccess(null);
  }

  useEffect(() => {
    hydrateEditorFromCard(activeCard);
  }, [activeCard?.id]);

  function handlePlatformChange(platformName: string) {
    setNewPlatform(platformName);
    const preset = PREDEFINED_PLATFORMS.find((p) => p.platform === platformName);
    if (preset) {
      setNewLabel(preset.label);
      setNewIcon(preset.icon);
    }
  }

  function addDestinationLink() {
    const safe = normalizeDestinationUrl(newUrl, newPlatform);
    if (!safe) {
      setSaveError('Enter a valid destination URL (https://, tel:, mailto:, or a WhatsApp phone number).');
      return;
    }
    setSaveError(null);
    setSaveSuccess(null);
    setDestinations((prev) => [
      ...prev,
      {
        localId: `tmp-${Date.now()}-${Math.random()}`,
        platform_name: newPlatform,
        custom_label: newLabel.trim() || newPlatform,
        url: safe,
        custom_icon: newIcon || 'link',
        is_active: true,
      },
    ]);
    setNewUrl('');
  }

  function moveDestination(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= destinations.length) return;
    setDestinations((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  }

  async function handleMediaUpload(kind: 'logo' | 'cover', e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(kind);
    setSaveError(null);
    setSaveSuccess(null);
    try {
      const url = await uploadOwnerImageFile(file);
      if (kind === 'logo') setLogoUrl(url);
      else setCoverImageUrl(url);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploading(null);
      e.target.value = '';
    }
  }

  async function handleSaveCardEdits(e: FormEvent) {
    e.preventDefault();
    if (!activeCard) return;

    let nextDestinations = destinations;
    if (newUrl.trim()) {
      const safePending = normalizeDestinationUrl(newUrl, newPlatform);
      if (!safePending) {
        setSaveError('Enter a valid URL or WhatsApp number in the Add New Link field, or clear it before saving.');
        return;
      }
      nextDestinations = [
        ...destinations,
        {
          localId: `tmp-${Date.now()}-${Math.random()}`,
          platform_name: newPlatform,
          custom_label: newLabel.trim() || newPlatform,
          url: safePending,
          custom_icon: newIcon || 'link',
          is_active: true,
        },
      ];
      setDestinations(nextDestinations);
      setNewUrl('');
    }

    const cleanPayPhone = normalizePayPhone(payPhone);
    if (cleanPayPhone && !isValidPayPhone(cleanPayPhone)) {
      setSaveError('Enter a valid Business Pay Number (7–15 digits) or leave it blank.');
      return;
    }
    const cleanUpiId = normalizeUpiId(upiId);
    if (cleanUpiId && !isValidUpiId(cleanUpiId)) {
      setSaveError('Enter a valid UPI ID (e.g. business@okaxis) or leave it blank.');
      return;
    }
    const cleanBankAcc = normalizeBankAccountNumber(bankAccountNumber);
    if (cleanBankAcc && !isValidBankAccountNumber(cleanBankAcc)) {
      setSaveError('Enter a valid Account Number (6–34 letters/digits) or leave it blank.');
      return;
    }
    const cleanIfsc = normalizeIfscCode(bankIfscCode);
    if (cleanIfsc && !isValidIfscCode(cleanIfsc)) {
      setSaveError('Enter a valid 11-character IFSC Code (e.g. SBIN0001234) or leave it blank.');
      return;
    }

    setSaving(true);
    setSaveError(null);
    setSaveSuccess(null);

    try {
      const res = await ownerApiRequest<{ card: QrCard; destinations: QrDestination[] }>(
        `/api/owner/cards/${activeCard.id}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            headline,
            subheadline,
            landing_title: landingTitle,
            google_review_url: googleReviewUrl,
            landing_description: landingDescription,
            website_url: websiteUrl,
            phone,
            whatsapp,
            email,
            address,
            logo_url: logoUrl,
            cover_image_url: coverImageUrl,
            pay_phone: cleanPayPhone,
            upi_id: cleanUpiId,
            bank_account_number: cleanBankAcc,
            bank_ifsc_code: cleanIfsc,
            destinations: nextDestinations.map((d, idx) => ({
              platform_name: d.platform_name,
              custom_label: d.custom_label,
              url: d.url,
              custom_icon: d.custom_icon,
              display_order: idx + 1,
              is_active: d.is_active ? 1 : 0,
            })),
          }),
        }
      );

      setData((prev) => {
        if (!prev) return prev;
        const nextCards = prev.cards.map((c) =>
          c.id === res.card.id ? { ...c, ...res.card, destinations: res.destinations } : c
        );
        return { ...prev, cards: nextCards };
      });
      setDestinations(
        (res.destinations || []).map((d) => ({
          localId: String(d.id),
          platform_name: d.platform_name,
          custom_label: d.custom_label,
          url: d.url,
          custom_icon: d.custom_icon,
          is_active: Boolean(d.is_active),
          clicks_count: d.clicks_count,
        }))
      );
      setSaveSuccess(`Saved! Customers tapping or scanning ${activeCard.serial_id} will now see your updated page.`);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unable to save card updates.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-50 flex items-center justify-center p-6">
        <div className="text-sm text-zinc-500">Loading your card analytics...</div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-zinc-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-8 text-center space-y-4">
          <div className="text-base font-semibold text-zinc-950">Owner Portal Error</div>
          <p className="text-sm text-red-700">{error || 'Unable to load owner portal data.'}</p>
          <button
            type="button"
            onClick={onSignOut}
            className="rounded-lg bg-zinc-950 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
          >
            Back to Sign In
          </button>
        </div>
      </div>
    );
  }

  const activeTemplate = activeCard
    ? data.templates.find((t) => t.id === activeCard.template_id) || data.templates[0]
    : undefined;
  const activePkg = activeCard ? getPackageMeta(activeCard.plan_tier) : null;
  const activeRecentScans = activeCard
    ? data.recentScans.filter((s) => s.qr_card_id === activeCard.id || s.serial_id === activeCard.serial_id)
    : [];

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-950">
      {/* Top Bar — Strictly Business Owner Portal (Zero Admin Links) */}
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-950 text-amber-400">
              <QrCode className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-display font-bold text-base tracking-tight text-zinc-950 truncate">
                  {owner.business_name || activeCard?.business_name || 'Business Owner Portal'}
                </span>
                <span className="hidden sm:inline-block rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-900">
                  Card Owner
                </span>
              </div>
              <p className="text-xs text-zinc-500 truncate">
                {owner.name} · {owner.email}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 sm:px-8 py-8 space-y-6">
        {cards.length === 0 ? (
          <div className="rounded-2xl border border-zinc-200 bg-white p-10 text-center space-y-2">
            <h1 className="text-lg font-semibold text-zinc-950">No Cards Linked Yet</h1>
            <p className="text-sm text-zinc-600">
              Your business owner account is active, but no QR or NFC cards are currently assigned to it.
            </p>
          </div>
        ) : (
          <>
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-zinc-950">
                  Card Analytics &amp; Public Page Editor
                </h1>
                <p className="mt-1 text-sm text-zinc-600">
                  View live scans and customize your post-scan logo, background, landing page details, and links.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {cards.length > 1 && (
                  <div className="flex items-center gap-2">
                    <label htmlFor="owner-card-select" className="text-xs font-medium text-zinc-600">
                      Your Card Serial:
                    </label>
                    <select
                      id="owner-card-select"
                      value={activeCard?.serial_id || ''}
                      onChange={(e) => setSelectedSerial(e.target.value)}
                      className="rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-xs font-semibold text-zinc-950"
                    >
                      {cards.map((c) => (
                        <option key={c.id} value={c.serial_id}>
                          {c.serial_id} — {c.card_title}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div role="tablist" aria-label="Owner dashboard sections" className="inline-flex rounded-xl border border-zinc-200 bg-white p-1">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'overview'}
                    onClick={() => setActiveTab('overview')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                      activeTab === 'overview'
                        ? 'bg-zinc-950 text-white'
                        : 'text-zinc-600 hover:text-zinc-950'
                    }`}
                  >
                    <BarChart3 className="h-3.5 w-3.5" />
                    <span>Analytics &amp; Overview</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'edit'}
                    onClick={() => setActiveTab('edit')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                      activeTab === 'edit'
                        ? 'bg-zinc-950 text-amber-300'
                        : 'text-zinc-700 hover:text-zinc-950'
                    }`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Edit Landing Page &amp; Links</span>
                  </button>
                </div>
              </div>
            </div>

            {activeTab === 'overview' && (
              <>
                {/* KPI Summary Row */}
                <section aria-label="Owner summary metrics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="rounded-xl border border-zinc-200 bg-white p-5">
                    <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
                      <span>Active Serial ID</span>
                      <QrCode className="h-4 w-4 text-amber-700" />
                    </div>
                    <div className="mt-2 font-mono text-2xl font-bold text-zinc-950 tabular-nums">
                      {activeCard?.serial_id}
                    </div>
                    <div className="mt-1 text-xs text-zinc-500 capitalize">
                      {activePkg?.name} ({activePkg?.priceLabel}) · {activeCard?.status}
                    </div>
                  </div>

                  <div className="rounded-xl border border-zinc-200 bg-white p-5">
                    <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
                      <span>Total Scans &amp; NFC Taps</span>
                      <Activity className="h-4 w-4 text-amber-700" />
                    </div>
                    <div className="mt-2 text-2xl font-bold text-zinc-950 tabular-nums">
                      {(activeCard?.total_scans ?? data.summary.totalScans).toLocaleString()}
                    </div>
                    <div className="mt-1 text-xs text-zinc-500 tabular-nums">
                      {activeCard?.qr_scans_count ?? data.summary.qrScans} QR ·{' '}
                      {activeCard?.nfc_taps_count ?? data.summary.nfcTaps} NFC
                    </div>
                  </div>

                  <div className="rounded-xl border border-zinc-200 bg-white p-5">
                    <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
                      <span>Unique Visitors</span>
                      <Users className="h-4 w-4 text-amber-700" />
                    </div>
                    <div className="mt-2 text-2xl font-bold text-zinc-950 tabular-nums">
                      {(activeCard?.unique_scans ?? data.summary.uniqueVisitors).toLocaleString()}
                    </div>
                    <div className="mt-1 text-xs text-zinc-500">
                      {activeCard?.last_scan_at
                        ? `Last activity ${new Date(activeCard.last_scan_at).toLocaleDateString()}`
                        : 'Awaiting first scan or tap'}
                    </div>
                  </div>

                  <div className="rounded-xl border border-zinc-200 bg-white p-5">
                    <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
                      <span>Link Clicks</span>
                      <MousePointerClick className="h-4 w-4 text-amber-700" />
                    </div>
                    <div className="mt-2 text-2xl font-bold text-amber-700 tabular-nums">
                      {(activeCard?.total_clicks ?? data.summary.destinationClicks).toLocaleString()}
                    </div>
                    <div className="mt-1 text-xs text-zinc-500">
                      {activeCard?.active_links_count ?? 0} active links configured
                    </div>
                  </div>
                </section>

                {/* Main 2-Column Details + Analytics */}
                {activeCard && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    {/* Left Column: Card Artwork & Direct Links */}
                    <section className="lg:col-span-5 rounded-xl border border-zinc-200 bg-white p-6 space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h2 className="text-base font-semibold text-zinc-950">{activeCard.card_title}</h2>
                          <p className="text-xs text-zinc-500">
                            {activeCard.business_name} · Format {activeCard.print_format} in
                          </p>
                        </div>
                        {activePkg && (
                          <span className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 shrink-0">
                            {activePkg.name} · {activePkg.priceLabel}
                          </span>
                        )}
                      </div>

                      <PrintCardLivePreview card={activeCard} template={activeTemplate} maxWidth={320} />

                      <NfcTapPanel
                        serialId={activeCard.serial_id}
                        nfcEnabled={activeCard.nfc_enabled !== 0}
                        nfcTagUid={activeCard.nfc_tag_uid}
                        compact
                      />

                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <a
                          href={buildDynamicQrUrl(window.location.origin, activeCard.serial_id)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-zinc-950 px-3 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
                        >
                          <ExternalLink className="h-3.5 w-3.5 text-amber-400" />
                          <span>Open Public Card</span>
                        </a>
                        {activeCard.nfc_enabled !== 0 && (
                          <a
                            href={buildNfcTapUrl(window.location.origin, activeCard.serial_id)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                          >
                            <Nfc className="h-3.5 w-3.5" />
                            <span>Test NFC Tap URL</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => downloadCardPdf(activeCard, activeTemplate, window.location.origin)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          <span>Download PDF</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadCardPng(activeCard, activeTemplate, window.location.origin)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>Download PNG</span>
                        </button>
                      </div>

                      {activePkg && (
                        <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 space-y-1.5">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-900">
                            <Sparkles className="h-3.5 w-3.5 text-amber-700" />
                            <span>Included in Your {activePkg.name}</span>
                          </div>
                          <ul className="space-y-1 text-xs text-zinc-600 list-disc pl-4">
                            {activePkg.features.map((feat) => (
                              <li key={feat}>{feat}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </section>

                    {/* Right Column: Chart, Destination Clicks, Recent Activity */}
                    <div className="lg:col-span-7 space-y-6">
                      {/* 30-Day Activity Chart */}
                      <section className="rounded-xl border border-zinc-200 bg-white p-6 space-y-4">
                        <div className="flex items-center justify-between">
                          <div>
                            <h2 className="text-base font-semibold text-zinc-950">30-Day Scan &amp; Tap Activity</h2>
                            <p className="text-xs text-zinc-500">Daily QR scans, NFC taps, and link clicks</p>
                          </div>
                          <BarChart3 className="h-4 w-4 text-zinc-400" />
                        </div>

                        {data.dailyScans.length === 0 ? (
                          <div className="h-56 flex items-center justify-center rounded-lg border border-dashed border-zinc-200 text-xs text-zinc-500">
                            No scan or tap activity recorded in the last 30 days yet.
                          </div>
                        ) : (
                          <div className="h-60 w-full">
                            <ResponsiveContainer width="100%" height="100%">
                              <BarChart data={data.dailyScans}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#E4E4E7" />
                                <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#71717A' }} />
                                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#71717A' }} />
                                <Tooltip />
                                <Bar dataKey="qrScans" name="QR Scans" fill="#09090B" radius={[4, 4, 0, 0]} />
                                <Bar dataKey="nfcTaps" name="NFC Taps" fill="#D97706" radius={[4, 4, 0, 0]} />
                                <Bar dataKey="clicks" name="Link Clicks" fill="#10B981" radius={[4, 4, 0, 0]} />
                              </BarChart>
                            </ResponsiveContainer>
                          </div>
                        )}
                      </section>

                      {/* Configured Destination Links */}
                      <section className="rounded-xl border border-zinc-200 bg-white p-6 space-y-3">
                        <div className="flex items-center justify-between gap-3">
                          <h2 className="text-base font-semibold text-zinc-950">
                            Card Destination Links ({activeCard.destinations?.length || 0})
                          </h2>
                          <button
                            type="button"
                            onClick={() => setActiveTab('edit')}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-900 hover:bg-zinc-50"
                          >
                            <Pencil className="h-3.5 w-3.5 text-amber-700" />
                            <span>Edit Page &amp; Add Links</span>
                          </button>
                        </div>
                        {!activeCard.destinations || activeCard.destinations.length === 0 ? (
                          <p className="text-xs text-zinc-500">No destination links configured on this card.</p>
                        ) : (
                          <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200">
                            {activeCard.destinations.map((dest) => (
                              <div
                                key={dest.id}
                                className="flex items-center justify-between gap-3 px-4 py-3 text-xs"
                              >
                                <div className="min-w-0">
                                  <div className="font-semibold text-zinc-950">
                                    {dest.custom_label}{' '}
                                    <span className="font-normal text-zinc-400">({dest.platform_name})</span>
                                  </div>
                                  <div className="text-zinc-500 truncate max-w-md">{dest.url}</div>
                                </div>
                                <div className="text-right shrink-0">
                                  <div className="font-mono font-semibold text-zinc-950 tabular-nums">
                                    {dest.clicks_count ?? 0} clicks
                                  </div>
                                  <div className="text-[11px] text-zinc-400">
                                    {dest.is_active ? 'Active' : 'Disabled'}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </section>

                      {/* Recent Scans & Taps */}
                      <section className="rounded-xl border border-zinc-200 bg-white p-6 space-y-3">
                        <h2 className="text-base font-semibold text-zinc-950">Recent Customer Visits</h2>
                        {activeRecentScans.length === 0 ? (
                          <p className="text-xs text-zinc-500">No visits recorded for this card yet.</p>
                        ) : (
                          <div className="max-h-60 overflow-y-auto divide-y divide-zinc-100 rounded-xl border border-zinc-200">
                            {activeRecentScans.map((scan) => (
                              <div
                                key={scan.id}
                                className="px-4 py-2.5 text-xs flex items-center justify-between gap-3"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span
                                    className={`font-mono text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded ${
                                      scan.scan_source === 'nfc'
                                        ? 'bg-amber-100 text-amber-900'
                                        : 'bg-zinc-100 text-zinc-700'
                                    }`}
                                  >
                                    {scan.scan_source === 'nfc' ? 'NFC Tap' : 'QR Scan'}
                                  </span>
                                  <span className="text-zinc-700 truncate">
                                    {scan.device_type} · {scan.os} · {scan.browser}
                                  </span>
                                </div>
                                <span className="font-mono text-zinc-500 tabular-nums shrink-0">
                                  {new Date(scan.scanned_at).toLocaleString()}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </section>
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Restricted Owner Editor Tab */}
            {activeTab === 'edit' && activeCard && (
              <form onSubmit={handleSaveCardEdits} className="space-y-6">
                {/* Permissions Summary & Actions Header */}
                <div className="rounded-xl border border-zinc-200 bg-white p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-0.5">
                        {activeCard.serial_id}
                      </span>
                      <h2 className="text-base font-semibold text-zinc-950">
                        Edit Post-Scan / Tap Interface &amp; Links
                      </h2>
                    </div>
                    <p className="inline-flex items-center gap-1.5 text-xs text-zinc-500">
                      <Lock className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                      <span>
                        You can update your Logo, Background, Public Landing Page Content, Contact Info, Payment Details &amp; Destination Links. Package Plan ({activePkg?.shortName}), Serial ID, Print Card Artwork &amp; NFC Chip settings remain locked by Admin.
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <a
                      href={buildDynamicQrUrl(window.location.origin, activeCard.serial_id)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
                    >
                      <ExternalLink className="h-3.5 w-3.5 text-amber-700" />
                      <span>Preview Public Card</span>
                    </a>
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 px-5 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
                    >
                      <Save className="h-3.5 w-3.5 text-amber-400" />
                      <span>{saving ? 'Saving...' : 'Save Changes'}</span>
                    </button>
                  </div>
                </div>

                {saveError && (
                  <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    {saveError}
                  </div>
                )}

                {saveSuccess && (
                  <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
                      <span>{saveSuccess}</span>
                    </span>
                    <a
                      href={buildDynamicQrUrl(window.location.origin, activeCard.serial_id)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-semibold underline shrink-0"
                    >
                      Open Live Card
                    </a>
                  </div>
                )}

                {/* Visual Branding: Logo & Background Image */}
                <section className="rounded-xl border border-zinc-200 bg-white p-6 space-y-4">
                  <div className="flex items-center gap-2">
                    <ImageIcon className="h-4 w-4 text-amber-700" />
                    <div>
                      <h3 className="text-base font-semibold text-zinc-950">
                        Logo &amp; Background Interface (After Scan / Tap)
                      </h3>
                      <p className="text-xs text-zinc-500">
                        Customize the business logo and hero background image shown when customers tap or scan your card.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50/50 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-zinc-800">Business Logo</span>
                        {logoUrl && (
                          <button
                            type="button"
                            onClick={() => setLogoUrl('')}
                            className="text-xs text-red-600 hover:underline"
                          >
                            Remove Logo
                          </button>
                        )}
                      </div>
                      <label
                        htmlFor="owner-logo-upload"
                        className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        <span>{uploading === 'logo' ? 'Uploading Logo...' : 'Upload Logo (PNG / JPG / WEBP)'}</span>
                        <input
                          id="owner-logo-upload"
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="sr-only"
                          onChange={(e) => handleMediaUpload('logo', e)}
                        />
                      </label>
                      {logoUrl ? (
                        <div className="flex items-center gap-3 pt-1">
                          <img
                            src={logoUrl}
                            alt="Business logo preview"
                            className="h-14 w-14 rounded-xl object-contain border border-zinc-200 bg-white"
                            referrerPolicy="no-referrer"
                          />
                          <span className="text-[11px] text-zinc-500 truncate">{logoUrl}</span>
                        </div>
                      ) : (
                        <p className="text-[11px] text-zinc-400">No logo uploaded yet (initials fallback shown).</p>
                      )}
                    </div>

                    <div className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50/50 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-zinc-800">Background / Cover Image</span>
                        {coverImageUrl && (
                          <button
                            type="button"
                            onClick={() => setCoverImageUrl('')}
                            className="text-xs text-red-600 hover:underline"
                          >
                            Remove Background
                          </button>
                        )}
                      </div>
                      <label
                        htmlFor="owner-cover-upload"
                        className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
                      >
                        <Upload className="h-3.5 w-3.5" />
                        <span>{uploading === 'cover' ? 'Uploading Background...' : 'Upload Background (PNG / JPG / WEBP)'}</span>
                        <input
                          id="owner-cover-upload"
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="sr-only"
                          onChange={(e) => handleMediaUpload('cover', e)}
                        />
                      </label>
                      {coverImageUrl ? (
                        <img
                          src={coverImageUrl}
                          alt="Public background cover preview"
                          className="h-20 w-full rounded-xl object-cover border border-zinc-200"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <p className="text-[11px] text-zinc-400">No custom background uploaded yet (theme gradient shown).</p>
                      )}
                    </div>
                  </div>
                </section>

                {/* Public Landing Page Content & Media (10 Requested Fields) */}
                <section className="rounded-xl border border-zinc-200 bg-white p-6 space-y-4">
                  <h3 className="text-base font-semibold text-zinc-950">
                    Public Landing Page Content &amp; Media
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="owner-headline" className="block text-xs font-medium text-zinc-700 mb-1">
                        Main Headline
                      </label>
                      <input
                        id="owner-headline"
                        type="text"
                        value={headline}
                        onChange={(e) => setHeadline(e.target.value)}
                        placeholder="Enjoyed your visit?"
                        className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-amber-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="owner-subheadline" className="block text-xs font-medium text-zinc-700 mb-1">
                        Subheadline
                      </label>
                      <input
                        id="owner-subheadline"
                        type="text"
                        value={subheadline}
                        onChange={(e) => setSubheadline(e.target.value)}
                        placeholder="Tap or scan to review or follow us"
                        className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-amber-600 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="owner-landing-title" className="block text-xs font-medium text-zinc-700 mb-1">
                        Landing Page Title
                      </label>
                      <input
                        id="owner-landing-title"
                        type="text"
                        value={landingTitle}
                        onChange={(e) => setLandingTitle(e.target.value)}
                        placeholder="Business Name — Branch"
                        className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-amber-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="owner-google-review" className="block text-xs font-medium text-zinc-700 mb-1">
                        Google Review URL
                      </label>
                      <input
                        id="owner-google-review"
                        type="text"
                        value={googleReviewUrl}
                        onChange={(e) => setGoogleReviewUrl(e.target.value)}
                        placeholder="https://g.page/r/..."
                        className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-amber-600 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="owner-landing-desc" className="block text-xs font-medium text-zinc-700 mb-1">
                      Landing Page Description
                    </label>
                    <textarea
                      id="owner-landing-desc"
                      rows={2}
                      value={landingDescription}
                      onChange={(e) => setLandingDescription(e.target.value)}
                      placeholder="Brief story or welcome message for visitors scanning this card"
                      className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-amber-600 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="owner-website" className="block text-xs font-medium text-zinc-700 mb-1">
                        Business Website
                      </label>
                      <input
                        id="owner-website"
                        type="text"
                        value={websiteUrl}
                        onChange={(e) => setWebsiteUrl(e.target.value)}
                        placeholder="https://example.com"
                        className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-amber-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="owner-phone" className="block text-xs font-medium text-zinc-700 mb-1">
                        Phone Number
                      </label>
                      <input
                        id="owner-phone"
                        type="text"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91 98200 11223"
                        className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-amber-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="owner-whatsapp" className="block text-xs font-medium text-zinc-700 mb-1">
                        WhatsApp Number
                      </label>
                      <input
                        id="owner-whatsapp"
                        type="text"
                        value={whatsapp}
                        onChange={(e) => setWhatsapp(e.target.value)}
                        placeholder="+91 98200 11223"
                        className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-amber-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="owner-email" className="block text-xs font-medium text-zinc-700 mb-1">
                        Contact Email
                      </label>
                      <input
                        id="owner-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="hello@business.com"
                        className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-amber-600 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="owner-address" className="block text-xs font-medium text-zinc-700 mb-1">
                      Business Address
                    </label>
                    <input
                      id="owner-address"
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="14th Road, Khar West, Mumbai"
                      className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-amber-600 focus:outline-none"
                    />
                  </div>
                </section>

                {/* Payment Details for 2. Pay Section */}
                <section className="rounded-xl border border-zinc-200 bg-white p-6 space-y-4">
                  <div>
                    <h3 className="text-base font-semibold text-zinc-950">
                      Payment Details (2. Pay Section)
                    </h3>
                    <p className="text-xs text-zinc-500">
                      Shown above PhonePe, Google Pay, Paytm, and BHIM on your 2. Pay tab with Copy buttons so customers can copy and enter them manually in their app.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="owner-pay-phone" className="block text-xs font-medium text-zinc-700 mb-1">
                        Business Pay Number
                      </label>
                      <input
                        id="owner-pay-phone"
                        type="text"
                        value={payPhone}
                        onChange={(e) => setPayPhone(e.target.value)}
                        placeholder="+91 98200 11223"
                        className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-amber-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="owner-upi-id" className="block text-xs font-medium text-zinc-700 mb-1">
                        UPI ID
                      </label>
                      <input
                        id="owner-upi-id"
                        type="text"
                        value={upiId}
                        onChange={(e) => setUpiId(e.target.value)}
                        placeholder="business@okaxis"
                        className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm text-zinc-950 focus:border-amber-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="owner-bank-account" className="block text-xs font-medium text-zinc-700 mb-1">
                        Account Number
                      </label>
                      <input
                        id="owner-bank-account"
                        type="text"
                        value={bankAccountNumber}
                        onChange={(e) => setBankAccountNumber(e.target.value)}
                        placeholder="123456789012"
                        className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm text-zinc-950 focus:border-amber-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="owner-bank-ifsc" className="block text-xs font-medium text-zinc-700 mb-1">
                        IFSC Code
                      </label>
                      <input
                        id="owner-bank-ifsc"
                        type="text"
                        value={bankIfscCode}
                        onChange={(e) => setBankIfscCode(e.target.value.toUpperCase())}
                        placeholder="SBIN0001234"
                        className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm uppercase text-zinc-950 focus:border-amber-600 focus:outline-none"
                      />
                    </div>
                  </div>
                </section>

                {/* Add & Manage Destination Links */}
                <section className="rounded-xl border border-zinc-200 bg-white p-6 space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-base font-semibold text-zinc-950">Add &amp; Manage Destination Links</h3>
                      <p className="text-xs text-zinc-500">
                        Add more social, review, website, map, or custom links. Active links appear automatically on your card landing page.
                      </p>
                    </div>
                    <span className="font-mono text-xs text-zinc-500 tabular-nums shrink-0">
                      {destinations.length} links
                    </span>
                  </div>

                  {/* Add New Link Row */}
                  <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                    <div className="sm:col-span-3">
                      <label htmlFor="owner-dest-platform" className="block text-[11px] font-medium text-zinc-600 mb-1">
                        Platform
                      </label>
                      <select
                        id="owner-dest-platform"
                        value={newPlatform}
                        onChange={(e) => handlePlatformChange(e.target.value)}
                        className="w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-xs text-zinc-900"
                      >
                        {PREDEFINED_PLATFORMS.map((p) => (
                          <option key={p.platform} value={p.platform}>
                            {p.platform}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-3">
                      <label htmlFor="owner-dest-label" className="block text-[11px] font-medium text-zinc-600 mb-1">
                        Custom Label
                      </label>
                      <input
                        id="owner-dest-label"
                        type="text"
                        value={newLabel}
                        onChange={(e) => setNewLabel(e.target.value)}
                        placeholder="Leave a Review"
                        className="w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-xs text-zinc-900"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label htmlFor="owner-dest-url" className="block text-[11px] font-medium text-zinc-600 mb-1">
                        Destination URL / Phone
                      </label>
                      <input
                        id="owner-dest-url"
                        type="text"
                        value={newUrl}
                        onChange={(e) => setNewUrl(e.target.value)}
                        placeholder={
                          PREDEFINED_PLATFORMS.find((p) => p.platform === newPlatform)?.placeholder || 'https://...'
                        }
                        className="w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-xs text-zinc-900"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <button
                        type="button"
                        onClick={addDestinationLink}
                        className="w-full inline-flex items-center justify-center gap-1 rounded-lg bg-zinc-950 px-3 py-2 text-xs font-medium text-white hover:bg-zinc-800"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Add Link</span>
                      </button>
                    </div>
                  </div>

                  {destinations.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-zinc-200 py-6 text-center text-xs text-zinc-500">
                      No destination links configured yet. Add Google Reviews, WhatsApp Chat, WhatsApp Group, Instagram, Website, or any custom link above.
                    </div>
                  ) : (
                    <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200">
                      {destinations.map((dest, idx) => (
                        <div key={dest.localId} className="p-3 flex flex-col sm:flex-row sm:items-center gap-3">
                          <div className="flex items-center gap-2 shrink-0">
                            <BrandPlatformIcon
                              platform={dest.platform_name}
                              url={dest.url}
                              label={dest.custom_label}
                              size="sm"
                            />
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveDestination(idx, -1)}
                              aria-label={`Move ${dest.custom_label} up`}
                              className="rounded p-1 text-zinc-500 hover:bg-zinc-100 disabled:opacity-30"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === destinations.length - 1}
                              onClick={() => moveDestination(idx, 1)}
                              aria-label={`Move ${dest.custom_label} down`}
                              className="rounded p-1 text-zinc-500 hover:bg-zinc-100 disabled:opacity-30"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 flex-1">
                            <input
                              type="text"
                              aria-label="Platform name"
                              value={dest.platform_name}
                              onChange={(e) =>
                                setDestinations((prev) =>
                                  prev.map((d) =>
                                    d.localId === dest.localId ? { ...d, platform_name: e.target.value } : d
                                  )
                                )
                              }
                              className="rounded border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-900"
                            />
                            <input
                              type="text"
                              aria-label="Custom label"
                              value={dest.custom_label}
                              onChange={(e) =>
                                setDestinations((prev) =>
                                  prev.map((d) =>
                                    d.localId === dest.localId ? { ...d, custom_label: e.target.value } : d
                                  )
                                )
                              }
                              className="rounded border border-zinc-200 px-2.5 py-1.5 text-xs text-zinc-900"
                            />
                            <input
                              type="text"
                              aria-label="Destination URL"
                              value={dest.url}
                              onChange={(e) =>
                                setDestinations((prev) =>
                                  prev.map((d) => (d.localId === dest.localId ? { ...d, url: e.target.value } : d))
                                )
                              }
                              className="rounded border border-zinc-200 px-2.5 py-1.5 text-xs text-zinc-600"
                            />
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {typeof dest.clicks_count === 'number' && (
                              <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                                {dest.clicks_count} clicks
                              </span>
                            )}
                            <label className="inline-flex items-center gap-1.5 text-xs text-zinc-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={dest.is_active}
                                onChange={(e) =>
                                  setDestinations((prev) =>
                                    prev.map((d) =>
                                      d.localId === dest.localId ? { ...d, is_active: e.target.checked } : d
                                    )
                                  )
                                }
                                className="h-3.5 w-3.5 rounded border-zinc-300"
                              />
                              <span>Active</span>
                            </label>
                            {sanitizeSafeUrl(dest.url) && (
                              <a
                                href={sanitizeSafeUrl(dest.url)!}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Preview ${dest.custom_label}`}
                                className="rounded p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setDestinations((prev) => prev.filter((d) => d.localId !== dest.localId))
                              }
                              aria-label={`Remove ${dest.custom_label}`}
                              className="rounded p-1.5 text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex justify-end pt-2 border-t border-zinc-100">
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-2 rounded-lg bg-zinc-950 px-5 py-2.5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
                    >
                      <Save className="h-3.5 w-3.5 text-amber-400" />
                      <span>{saving ? 'Saving...' : 'Save Changes to Live Card'}</span>
                    </button>
                  </div>
                </section>
              </form>
            )}
          </>
        )}
      </main>
    </div>
  );
}
