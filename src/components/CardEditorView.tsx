import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Building2,
  Check,
  Crown,
  ExternalLink,
  Nfc,
  Palette,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiRequest, uploadImageFile } from '../lib/api';
import {
  getPackageMeta,
  getSplitPresetByStyle,
  getTemplatesForPlan,
  normalizePlanTier,
  PACKAGE_DEFINITIONS,
  PACKAGE_ORDER,
  parseCustomCardConfig,
} from '../lib/packages';
import {
  getDefaultTemplateConfig,
  normalizeDestinationUrl,
  parseTemplateConfig,
  PREDEFINED_PLATFORMS,
  sanitizeSafeUrl,
} from '../lib/qrLogic';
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
import type { CardStatus, PlanTier, PrintFormat, QrCard, QrDestination, QrTemplate, TemplateConfig } from '../types';
import { BrandPlatformIcon } from './BrandPlatformIcon';
import { NfcTapPanel } from './NfcTapPanel';
import { PrintCardLivePreview } from './QrPreviewBox';
import { SerialColorPicker } from './SerialColorPicker';

interface DraftDestination {
  localId: string;
  platform_name: string;
  custom_label: string;
  url: string;
  custom_icon: string;
  is_active: boolean;
}

interface CardEditorViewProps {
  editingCard: QrCard | null;
  templates: QrTemplate[];
  onSaved: (card: QrCard) => void;
  onCancel: () => void;
}

export function CardEditorView({
  editingCard,
  templates,
  onSaved,
  onCancel,
}: CardEditorViewProps) {
  const [serialId, setSerialId] = useState(editingCard?.serial_id || '');
  const [businessName, setBusinessName] = useState(editingCard?.business_name || '');
  const [cardTitle, setCardTitle] = useState(editingCard?.card_title || '');
  const [cardDescription, setCardDescription] = useState(editingCard?.card_description || '');
  const [headline, setHeadline] = useState(editingCard?.headline || '');
  const [subheadline, setSubheadline] = useState(editingCard?.subheadline || '');
  const [landingTitle, setLandingTitle] = useState(editingCard?.landing_title || '');
  const [landingDescription, setLandingDescription] = useState(editingCard?.landing_description || '');
  const [googleReviewUrl, setGoogleReviewUrl] = useState(editingCard?.google_review_url || '');
  const [websiteUrl, setWebsiteUrl] = useState(editingCard?.website_url || '');
  const [phone, setPhone] = useState(editingCard?.phone || '');
  const [whatsapp, setWhatsapp] = useState(editingCard?.whatsapp || '');
  const [email, setEmail] = useState(editingCard?.email || '');
  const [address, setAddress] = useState(editingCard?.address || '');
  const [logoUrl, setLogoUrl] = useState(editingCard?.logo_url || '');
  const [coverImageUrl, setCoverImageUrl] = useState(editingCard?.cover_image_url || '');
  const [payPhone, setPayPhone] = useState(editingCard?.pay_phone || '');
  const [upiId, setUpiId] = useState(editingCard?.upi_id || '');
  const [bankAccountNumber, setBankAccountNumber] = useState(editingCard?.bank_account_number || '');
  const [bankIfscCode, setBankIfscCode] = useState(editingCard?.bank_ifsc_code || '');
  const [liveTemplates, setLiveTemplates] = useState<QrTemplate[]>(templates);
  const [printFormat, setPrintFormat] = useState<PrintFormat>(editingCard?.print_format || '4.72x4.72');
  const [planTier, setPlanTier] = useState<PlanTier>(normalizePlanTier(editingCard?.plan_tier));
  const [templateId, setTemplateId] = useState<number>(editingCard?.template_id || templates[0]?.id || 1);
  const [serialIdColor, setSerialIdColor] = useState<string>(editingCard?.serial_id_color || '');
  const [nfcEnabled, setNfcEnabled] = useState<boolean>(editingCard ? editingCard.nfc_enabled !== 0 : true);
  const [nfcTagUid, setNfcTagUid] = useState<string>(editingCard?.nfc_tag_uid || '');
  const [status, setStatus] = useState<CardStatus>(editingCard?.status || 'active');

  // Customize Plan Card state
  const [customArtworkUrl, setCustomArtworkUrl] = useState<string>(
    editingCard?.custom_card_artwork_url || ''
  );
  const [customConfig, setCustomConfig] = useState<TemplateConfig>(() => ({
    ...getDefaultTemplateConfig(editingCard?.print_format || '4x4'),
    ...PACKAGE_DEFINITIONS.customize.defaultTemplateConfig,
    ...parseCustomCardConfig(editingCard?.custom_card_config_json, editingCard?.print_format || '4x4'),
  }));
  const [customDesignNotes, setCustomDesignNotes] = useState<string>(
    editingCard?.custom_design_notes || ''
  );

  // Text on Printed Card Options (works on Basic, Premium, and Customize cards)
  const initialCustomTextCfg = parseCustomCardConfig(
    editingCard?.custom_card_config_json,
    editingCard?.print_format || '4.72x4.72'
  );
  const initialIsCustomize = normalizePlanTier(editingCard?.plan_tier) === 'customize';
  const [cardShowBusinessName, setCardShowBusinessName] = useState<boolean>(
    initialCustomTextCfg.showBusinessName !== undefined
      ? Boolean(initialCustomTextCfg.showBusinessName)
      : initialIsCustomize
  );
  const [cardShowHeadline, setCardShowHeadline] = useState<boolean>(
    initialCustomTextCfg.showHeadline !== undefined
      ? Boolean(initialCustomTextCfg.showHeadline)
      : initialIsCustomize
  );
  const [cardShowSubheadline, setCardShowSubheadline] = useState<boolean>(
    initialCustomTextCfg.showSubheadline !== undefined
      ? Boolean(initialCustomTextCfg.showSubheadline)
      : initialIsCustomize
  );
  const [cardShowLogo, setCardShowLogo] = useState<boolean>(
    initialCustomTextCfg.showLogo !== undefined
      ? Boolean(initialCustomTextCfg.showLogo)
      : initialIsCustomize
  );
  const [cardHeaderText, setCardHeaderText] = useState<string>(
    typeof initialCustomTextCfg.cardHeaderText === 'string' ? initialCustomTextCfg.cardHeaderText : ''
  );
  const [cardSubtext, setCardSubtext] = useState<string>(
    typeof initialCustomTextCfg.cardSubtext === 'string' ? initialCustomTextCfg.cardSubtext : ''
  );

  // Business / Card Owner Portal Access (Google Sign-In Email)
  const [ownerName, setOwnerName] = useState<string>(editingCard?.owner_name || '');
  const [ownerEmail, setOwnerEmail] = useState<string>(editingCard?.owner_email || '');
  const [unlinkOwner, setUnlinkOwner] = useState<boolean>(false);

  const [destinations, setDestinations] = useState<DraftDestination[]>([]);
  const [newPlatform, setNewPlatform] = useState(PREDEFINED_PLATFORMS[0].platform);
  const [newLabel, setNewLabel] = useState(PREDEFINED_PLATFORMS[0].label);
  const [newUrl, setNewUrl] = useState('');
  const [newIcon, setNewIcon] = useState(PREDEFINED_PLATFORMS[0].icon);

  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<'logo' | 'cover' | 'custom_card' | null>(null);
  const [destinationsHydrated, setDestinationsHydrated] = useState<boolean>(
    !editingCard || Array.isArray(editingCard.destinations)
  );
  const [expiredMedia, setExpiredMedia] = useState<{ logo?: boolean; cover?: boolean }>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLiveTemplates(templates);
  }, [templates]);

  useEffect(() => {
    let active = true;
    apiRequest<{ templates: QrTemplate[] }>('/api/admin/templates')
      .then((res) => {
        if (active && res.templates.length > 0) {
          setLiveTemplates(res.templates);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  function findTemplateForTier(tier: PlanTier, pool = liveTemplates): QrTemplate | undefined {
    return pool.find((t) => normalizePlanTier(t.plan_tier) === tier) || pool[0];
  }

  function selectPackageTier(nextTier: PlanTier) {
    setPlanTier(nextTier);
    if (!editingCard) {
      setSerialIdColor('');
    }
    const matched = findTemplateForTier(nextTier);
    if (matched) {
      setTemplateId(matched.id);
      setPrintFormat(matched.print_format || '4.72x4.72');
      const tplCfg = parseTemplateConfig(matched.config_json, matched.print_format || '4.72x4.72');
      if (!editingCard && !cardHeaderText.trim() && !cardSubtext.trim()) {
        setCardShowBusinessName(Boolean(tplCfg.showBusinessName));
        setCardShowHeadline(Boolean(tplCfg.showHeadline));
        setCardShowSubheadline(Boolean(tplCfg.showSubheadline));
        setCardShowLogo(Boolean(tplCfg.showLogo));
      }
    }
  }

  function selectSplitPresetTemplate(tpl: QrTemplate) {
    setTemplateId(tpl.id);
    setPrintFormat(tpl.print_format || '4.72x4.72');
    if (!editingCard) {
      setSerialIdColor('');
    }
  }

  useEffect(() => {
    if (editingCard) {
      const tier = normalizePlanTier(editingCard.plan_tier);
      setSerialId(editingCard.serial_id);
      setBusinessName(editingCard.business_name);
      setCardTitle(editingCard.card_title);
      setCardDescription(editingCard.card_description || '');
      setHeadline(editingCard.headline || '');
      setSubheadline(editingCard.subheadline || '');
      setLandingTitle(editingCard.landing_title || '');
      setLandingDescription(editingCard.landing_description || '');
      setGoogleReviewUrl(editingCard.google_review_url || '');
      setWebsiteUrl(editingCard.website_url || '');
      setPhone(editingCard.phone || '');
      setWhatsapp(editingCard.whatsapp || '');
      setEmail(editingCard.email || '');
      setAddress(editingCard.address || '');
      setLogoUrl(editingCard.logo_url || '');
      setCoverImageUrl(editingCard.cover_image_url || '');
      setPayPhone(editingCard.pay_phone || '');
      setUpiId(editingCard.upi_id || '');
      setBankAccountNumber(editingCard.bank_account_number || '');
      setBankIfscCode(editingCard.bank_ifsc_code || '');
      setPrintFormat(editingCard.print_format || '4x4');
      setPlanTier(tier);
      setTemplateId(editingCard.template_id || findTemplateForTier(tier)?.id || 1);
      setSerialIdColor(editingCard.serial_id_color || '');
      setNfcEnabled(editingCard.nfc_enabled !== 0);
      setNfcTagUid(editingCard.nfc_tag_uid || '');
      setStatus(editingCard.status || 'active');
      setCustomArtworkUrl(editingCard.custom_card_artwork_url || '');
      const parsedCardOverrides = parseCustomCardConfig(
        editingCard.custom_card_config_json,
        editingCard.print_format || '4.72x4.72'
      );
      setCustomConfig({
        ...getDefaultTemplateConfig(editingCard.print_format || '4x4'),
        ...PACKAGE_DEFINITIONS.customize.defaultTemplateConfig,
        ...parsedCardOverrides,
      });
      setCustomDesignNotes(editingCard.custom_design_notes || '');
      setCardShowBusinessName(
        parsedCardOverrides.showBusinessName !== undefined
          ? Boolean(parsedCardOverrides.showBusinessName)
          : tier === 'customize'
      );
      setCardShowHeadline(
        parsedCardOverrides.showHeadline !== undefined
          ? Boolean(parsedCardOverrides.showHeadline)
          : tier === 'customize'
      );
      setCardShowSubheadline(
        parsedCardOverrides.showSubheadline !== undefined
          ? Boolean(parsedCardOverrides.showSubheadline)
          : tier === 'customize'
      );
      setCardShowLogo(
        parsedCardOverrides.showLogo !== undefined
          ? Boolean(parsedCardOverrides.showLogo)
          : tier === 'customize'
      );
      setCardHeaderText(
        typeof parsedCardOverrides.cardHeaderText === 'string' ? parsedCardOverrides.cardHeaderText : ''
      );
      setCardSubtext(
        typeof parsedCardOverrides.cardSubtext === 'string' ? parsedCardOverrides.cardSubtext : ''
      );
      setOwnerName(editingCard.owner_name || '');
      setOwnerEmail(editingCard.owner_email || '');
      setUnlinkOwner(false);
      setExpiredMedia({});

      if (editingCard.destinations) {
        setDestinations(
          editingCard.destinations.map((d) => ({
            localId: String(d.id),
            platform_name: d.platform_name,
            custom_label: d.custom_label,
            url: d.url,
            custom_icon: d.custom_icon,
            is_active: Boolean(d.is_active),
          }))
        );
        setDestinationsHydrated(true);
      } else {
        setDestinationsHydrated(false);
        apiRequest<{ card?: QrCard; destinations: QrDestination[] }>(`/api/admin/cards/${editingCard.id}`)
          .then((res) => {
            if (res.card) {
              setOwnerName(res.card.owner_name || '');
              setOwnerEmail(res.card.owner_email || '');
            }
            setDestinations(
              res.destinations.map((d) => ({
                localId: String(d.id),
                platform_name: d.platform_name,
                custom_label: d.custom_label,
                url: d.url,
                custom_icon: d.custom_icon,
                is_active: Boolean(d.is_active),
              }))
            );
            setDestinationsHydrated(true);
          })
          .catch(() => {
            setDestinationsHydrated(true);
          });
      }
    } else {
      const matched = findTemplateForTier('basic', liveTemplates);
      if (matched) {
        setTemplateId(matched.id);
        setPrintFormat(matched.print_format || '4.72x4.72');
      }
      apiRequest<{ nextSerial: string }>('/api/admin/next-serial')
        .then((res) => setSerialId(res.nextSerial))
        .catch(() => {});
    }
  }, [editingCard?.id]);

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
      setError('Enter a valid destination URL (https://, tel:, mailto:, or a WhatsApp phone number).');
      return;
    }
    setError(null);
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

  async function handleImageUpload(
    kind: 'logo' | 'cover' | 'custom_card',
    e: ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(kind);
    setError(null);
    try {
      const url = await uploadImageFile(file);
      if (kind === 'logo') {
        setLogoUrl(url);
        setExpiredMedia((prev) => ({ ...prev, logo: false }));
      } else if (kind === 'cover') {
        setCoverImageUrl(url);
        setExpiredMedia((prev) => ({ ...prev, cover: false }));
      } else {
        setCustomArtworkUrl(url);
        setCustomConfig((prev) => ({ ...prev, layoutVariant: 'custom-image' }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploading(null);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (editingCard && !destinationsHydrated) {
      setError('Please wait a second while existing card links finish loading before saving.');
      return;
    }

    let nextDestinations = destinations;
    if (newUrl.trim()) {
      const safePending = normalizeDestinationUrl(newUrl, newPlatform);
      if (!safePending) {
        setError('Enter a valid URL or WhatsApp number in the Add New Link field, or clear it before saving.');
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
      setError('Enter a valid Business Pay Number (7–15 digits) or leave it blank.');
      return;
    }
    const cleanUpiId = normalizeUpiId(upiId);
    if (cleanUpiId && !isValidUpiId(cleanUpiId)) {
      setError('Enter a valid UPI ID (e.g. business@okaxis) or leave it blank.');
      return;
    }
    const cleanBankAcc = normalizeBankAccountNumber(bankAccountNumber);
    if (cleanBankAcc && !isValidBankAccountNumber(cleanBankAcc)) {
      setError('Enter a valid Account Number (6–34 letters/digits) or leave it blank.');
      return;
    }
    const cleanIfsc = normalizeIfscCode(bankIfscCode);
    if (cleanIfsc && !isValidIfscCode(cleanIfsc)) {
      setError('Enter a valid 11-character IFSC Code (e.g. SBIN0001234) or leave it blank.');
      return;
    }

    setSaving(true);
    try {
      const cardTextOverrides: Partial<TemplateConfig> = {
        showLogo: cardShowLogo,
        showBusinessName: cardShowBusinessName,
        showHeadline: cardShowHeadline,
        showSubheadline: cardShowSubheadline,
        cardHeaderText: cardHeaderText.trim(),
        cardSubtext: cardSubtext.trim(),
      };
      const customConfigJson =
        planTier === 'customize'
          ? JSON.stringify({ ...customConfig, ...cardTextOverrides })
          : JSON.stringify(cardTextOverrides);
      const payload = {
        serial_id: serialId,
        plan_tier: planTier,
        business_name: businessName,
        card_title: cardTitle,
        card_description: cardDescription,
        headline,
        subheadline,
        landing_title: landingTitle || businessName,
        landing_description: landingDescription,
        google_review_url: googleReviewUrl,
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
        custom_card_artwork_url: planTier === 'customize' ? customArtworkUrl : '',
        custom_card_config_json: customConfigJson,
        custom_design_notes: planTier === 'customize' ? customDesignNotes : '',
        print_format: printFormat,
        template_id:
          tierTemplates.find((t) => t.id === Number(templateId))?.id ||
          tierTemplates[0]?.id ||
          templateId,
        serial_id_color: serialIdColor,
        nfc_enabled: nfcEnabled ? 1 : 0,
        nfc_tag_uid: nfcTagUid,
        status,
        owner_name: ownerName.trim(),
        owner_email: ownerEmail.trim(),
        unlink_owner: unlinkOwner,
        destinations: nextDestinations.map((d, idx) => ({
          platform_name: d.platform_name,
          custom_label: d.custom_label,
          url: d.url,
          custom_icon: d.custom_icon,
          display_order: idx + 1,
          is_active: d.is_active,
        })),
      };

      const res = editingCard
        ? await apiRequest<{ card: QrCard }>(`/api/admin/cards/${editingCard.id}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
          })
        : await apiRequest<{ card: QrCard }>('/api/admin/cards', {
            method: 'POST',
            body: JSON.stringify(payload),
          });

      onSaved(res.card);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save QR card.');
    } finally {
      setSaving(false);
    }
  }

  const tierTemplates = getTemplatesForPlan(liveTemplates, planTier);
  const activeTemplate =
    tierTemplates.find((t) => t.id === Number(templateId)) ||
    tierTemplates[0] ||
    liveTemplates[0];
  const activePkgMeta = getPackageMeta(planTier);
  const activeTemplateConfig =
    planTier === 'customize'
      ? customConfig
      : parseTemplateConfig(activeTemplate?.config_json, printFormat);

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-950">
            {editingCard ? `Edit Card ${editingCard.serial_id}` : 'Create New Dynamic QR Card'}
          </h1>
          <p className="mt-1 text-sm text-zinc-600">
            Every card encodes a permanent dynamic redirect URL so you can edit destinations anytime without reprinting.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-zinc-950 px-5 py-2 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            <Save className="h-4 w-4 text-amber-400" />
            <span>{saving ? 'Saving...' : editingCard ? 'Save Changes' : 'Create QR Card'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Form Columns */}
        <div className="xl:col-span-8 space-y-6">
          {/* 3-Package Compartments */}
          <section className="rounded-xl border border-zinc-200 bg-white p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-zinc-950">Select Package Plan (3 Tiers)</h2>
                <p className="text-xs text-zinc-500">
                  Each package controls the public tap/scan interface, AI review assistant access, and bespoke card customization.
                </p>
              </div>
              <span className="font-mono text-xs font-semibold text-amber-800 shrink-0">
                Active: {activePkgMeta.shortName} · {activePkgMeta.priceLabel}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              {PACKAGE_ORDER.map((tierKey) => {
                const pkg = PACKAGE_DEFINITIONS[tierKey];
                const selected = planTier === tierKey;
                return (
                  <button
                    key={tierKey}
                    type="button"
                    data-package-tier={tierKey}
                    aria-pressed={selected}
                    onClick={() => selectPackageTier(tierKey)}
                    className={`text-left rounded-xl border p-4 transition-all flex flex-col justify-between gap-3 ${
                      selected
                        ? tierKey === 'basic'
                          ? 'border-zinc-950 bg-zinc-50 ring-2 ring-zinc-950/15'
                          : 'border-amber-600 bg-amber-50/40 ring-2 ring-amber-500/25'
                        : 'border-zinc-200 bg-white hover:border-zinc-300'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-sm font-bold text-zinc-950">
                          {tierKey === 'premium' && <Crown className="h-4 w-4 text-amber-600" />}
                          {tierKey === 'customize' && <Palette className="h-4 w-4 text-amber-700" />}
                          <span>{pkg.name}</span>
                        </span>
                        <span className="font-mono text-sm font-bold text-amber-800">{pkg.priceLabel}</span>
                      </div>
                      <p className="text-xs text-zinc-600 leading-snug">{pkg.tagline}</p>
                      <ul className="space-y-1 pt-1">
                        {pkg.features.map((feat) => (
                          <li key={feat} className="flex items-start gap-1.5 text-[11px] text-zinc-600">
                            <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div
                      className={`text-[11px] font-semibold pt-2 border-t ${
                        selected ? 'border-amber-200 text-zinc-950' : 'border-zinc-100 text-zinc-400'
                      }`}
                    >
                      {selected ? 'Selected Compartment' : `Choose ${pkg.shortName}`}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Split 4.72 × 4.72 in Card Preset Picker inside Basic / Premium Plans */}
            {(planTier === 'basic' || planTier === 'premium') && tierTemplates.length > 0 && (
              <div className="pt-3 border-t border-zinc-100 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-zinc-900">
                      Split {activePkgMeta.shortName} Cards ({tierTemplates.length} Individual 4.72 × 4.72 in Designs)
                    </h3>
                    <p className="text-[11px] text-zinc-500">
                      Each preset renders separately at 4.72 × 4.72 in with the QR code calibrated inside the bottom-right brackets and Serial ID centered below it.
                    </p>
                  </div>
                  <span className="font-mono text-[11px] text-zinc-500">12cm × 12cm</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {tierTemplates.map((tpl) => {
                    const tplCfg = parseTemplateConfig(tpl.config_json, tpl.print_format);
                    const splitMeta = getSplitPresetByStyle(tplCfg.presetCardStyle);
                    const isPicked = activeTemplate?.id === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        data-preset-card={tplCfg.presetCardStyle || tpl.name}
                        aria-pressed={isPicked}
                        onClick={() => selectSplitPresetTemplate(tpl)}
                        className={`text-left rounded-xl border p-3 transition-all flex items-start gap-3 ${
                          isPicked
                            ? 'border-amber-600 bg-amber-50/40 ring-2 ring-amber-500/20'
                            : 'border-zinc-200 bg-white hover:border-zinc-300'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          style={{
                            background: splitMeta?.swatchGradient || tplCfg.backgroundColor,
                          }}
                          className="mt-0.5 h-9 w-9 shrink-0 rounded-lg border border-zinc-300 shadow-inner"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-bold text-zinc-950 truncate">{tpl.name}</span>
                            {splitMeta && (
                              <span className="font-mono text-[10px] font-semibold text-zinc-500 shrink-0">
                                {splitMeta.code}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] text-zinc-500 line-clamp-2">
                            {splitMeta?.subtitle || tpl.description}
                          </p>
                          <div className="mt-1 font-mono text-[10px] text-amber-800">
                            {tpl.print_format === '4.72x4.72' ? '4.72 × 4.72 in' : tpl.print_format}
                            {isPicked ? ' · Active' : ''}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Customize Plan Card Designer (shown when Customize ₹1,999 is selected) */}
          {planTier === 'customize' && (
            <section className="rounded-xl border border-amber-300 bg-amber-50/20 p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-800">
                    <Palette className="h-3.5 w-3.5" />
                    <span>Customize Plan Card Studio (₹1,999)</span>
                  </div>
                  <h2 className="mt-0.5 text-base font-semibold text-zinc-950">
                    Bespoke Card Customisation by Your Team
                  </h2>
                  <p className="text-xs text-zinc-600">
                    Includes all Premium features plus custom artwork upload, bespoke colors, and exact QR placement for this business.
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-dashed border-amber-300 bg-white p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-zinc-900">Custom Bespoke Card Artwork (PNG / JPG / WEBP)</div>
                  <p className="text-[11px] text-zinc-500">
                    Upload the custom-designed card background; QR &amp; Serial ID align cleanly on top.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{uploading === 'custom_card' ? 'Uploading...' : 'Upload Card Artwork'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      onChange={(e) => handleImageUpload('custom_card', e)}
                    />
                  </label>
                  {customArtworkUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setCustomArtworkUrl('');
                        setCustomConfig((prev) => ({ ...prev, layoutVariant: 'ivory-frame' }));
                      }}
                      className="text-xs text-red-600 hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="cust-bg-color" className="block text-xs font-medium text-zinc-700 mb-1">
                    Card Background Color
                  </label>
                  <input
                    id="cust-bg-color"
                    type="color"
                    value={customConfig.backgroundColor}
                    onChange={(e) => setCustomConfig((c) => ({ ...c, backgroundColor: e.target.value }))}
                    className="h-9 w-full rounded border border-zinc-200 cursor-pointer bg-white"
                  />
                </div>
                <div>
                  <label htmlFor="cust-text-color" className="block text-xs font-medium text-zinc-700 mb-1">
                    Card Text Color
                  </label>
                  <input
                    id="cust-text-color"
                    type="color"
                    value={customConfig.textColor}
                    onChange={(e) => setCustomConfig((c) => ({ ...c, textColor: e.target.value }))}
                    className="h-9 w-full rounded border border-zinc-200 cursor-pointer bg-white"
                  />
                </div>
                <div>
                  <label htmlFor="cust-accent-color" className="block text-xs font-medium text-zinc-700 mb-1">
                    Accent / Border Color
                  </label>
                  <input
                    id="cust-accent-color"
                    type="color"
                    value={customConfig.accentColor}
                    onChange={(e) =>
                      setCustomConfig((c) => ({ ...c, accentColor: e.target.value, borderColor: e.target.value }))
                    }
                    className="h-9 w-full rounded border border-zinc-200 cursor-pointer bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="cust-qr-x" className="flex justify-between text-xs text-zinc-700 mb-1">
                    <span>QR Horizontal X</span>
                    <span className="font-mono tabular-nums">{customConfig.qrXPercent}%</span>
                  </label>
                  <input
                    id="cust-qr-x"
                    type="range"
                    min={15}
                    max={85}
                    step={0.5}
                    value={customConfig.qrXPercent}
                    onChange={(e) => setCustomConfig((c) => ({ ...c, qrXPercent: Number(e.target.value) }))}
                    className="w-full accent-zinc-950"
                  />
                </div>
                <div>
                  <label htmlFor="cust-qr-y" className="flex justify-between text-xs text-zinc-700 mb-1">
                    <span>QR Vertical Y</span>
                    <span className="font-mono tabular-nums">{customConfig.qrYPercent}%</span>
                  </label>
                  <input
                    id="cust-qr-y"
                    type="range"
                    min={20}
                    max={85}
                    step={0.5}
                    value={customConfig.qrYPercent}
                    onChange={(e) => setCustomConfig((c) => ({ ...c, qrYPercent: Number(e.target.value) }))}
                    className="w-full accent-zinc-950"
                  />
                </div>
                <div>
                  <label htmlFor="cust-qr-size" className="flex justify-between text-xs text-zinc-700 mb-1">
                    <span>QR Size (1:1)</span>
                    <span className="font-mono tabular-nums">{customConfig.qrSizePercent}%</span>
                  </label>
                  <input
                    id="cust-qr-size"
                    type="range"
                    min={18}
                    max={68}
                    step={0.5}
                    value={customConfig.qrSizePercent}
                    onChange={(e) => setCustomConfig((c) => ({ ...c, qrSizePercent: Number(e.target.value) }))}
                    className="w-full accent-zinc-950"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="cust-design-notes" className="block text-xs font-medium text-zinc-700 mb-1">
                  Custom Design Brief / Notes (Printed Finish, Logo Placement, Foil, etc.)
                </label>
                <textarea
                  id="cust-design-notes"
                  rows={2}
                  value={customDesignNotes}
                  onChange={(e) => setCustomDesignNotes(e.target.value)}
                  placeholder="e.g. Brushed matte black PVC, embossed gold logo at top, custom QR frame bottom-right"
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-950"
                />
              </div>
            </section>
          )}

          {/* Card Identity & Business Info */}
          <section className="rounded-xl border border-zinc-200 bg-white p-6 space-y-4">
            <h2 className="text-base font-semibold text-zinc-950">Card Identity &amp; Business Details</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="card-serial" className="block text-xs font-medium text-zinc-700 mb-1">
                  Serial ID (Permanent)
                </label>
                <input
                  id="card-serial"
                  type="text"
                  readOnly={Boolean(editingCard)}
                  value={serialId}
                  onChange={(e) => setSerialId(e.target.value.toUpperCase())}
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 font-mono text-sm font-semibold text-zinc-950"
                />
              </div>
              <div>
                <label htmlFor="card-biz" className="block text-xs font-medium text-zinc-700 mb-1">
                  Business Name *
                </label>
                <input
                  id="card-biz"
                  type="text"
                  required
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="Kinfolk Coffee Roasters"
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-amber-600 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="card-title" className="block text-xs font-medium text-zinc-700 mb-1">
                  Card Title *
                </label>
                <input
                  id="card-title"
                  type="text"
                  required
                  value={cardTitle}
                  onChange={(e) => setCardTitle(e.target.value)}
                  placeholder="Countertop Review Stand"
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-amber-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="card-desc" className="block text-xs font-medium text-zinc-700 mb-1">
                Internal Card Description
              </label>
              <input
                id="card-desc"
                type="text"
                value={cardDescription}
                onChange={(e) => setCardDescription(e.target.value)}
                placeholder="Where this physical NFC/QR card is deployed"
                className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-amber-600 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div>
                <label htmlFor="card-format" className="block text-xs font-medium text-zinc-700 mb-1">
                  Print Format
                </label>
                <select
                  id="card-format"
                  value={printFormat}
                  onChange={(e) => setPrintFormat(e.target.value as PrintFormat)}
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950"
                >
                  <option value="4.72x4.72">4.72 × 4.72 Inches (12×12 cm Square)</option>
                  <option value="4x4">4 × 4 Inches (Square)</option>
                  <option value="4x6">4 × 6 Inches (Portrait)</option>
                </select>
              </div>
              <div>
                <label htmlFor="card-status" className="block text-xs font-medium text-zinc-700 mb-1">
                  Status
                </label>
                <select
                  id="card-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as CardStatus)}
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950"
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                  <option value="draft">Draft</option>
                  <option value="assigned">Assigned</option>
                  <option value="unassigned">Unassigned</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
            </div>

            {/* NFC Tap Pairing on Same Card */}
            <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
              <div className="sm:col-span-7 flex items-start gap-3">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-950 text-amber-400">
                  <Nfc className="h-4 w-4" aria-hidden="true" />
                </div>
                <label htmlFor="card-nfc-enabled" className="cursor-pointer space-y-0.5">
                  <div className="flex items-center gap-2">
                    <input
                      id="card-nfc-enabled"
                      type="checkbox"
                      checked={nfcEnabled}
                      onChange={(e) => setNfcEnabled(e.target.checked)}
                      className="h-4 w-4 rounded border-zinc-300 text-zinc-950"
                    />
                    <span className="text-xs font-semibold text-zinc-950">
                      Enable NFC Tap on Same Card
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-500">
                    When enabled, tapping the card&apos;s NFC chip or scanning its QR code opens the exact same business info on{' '}
                    <span className="font-mono font-medium text-zinc-800">{serialId || 'this Serial ID'}</span>.
                  </p>
                </label>
              </div>

              <div className="sm:col-span-5">
                <label htmlFor="card-nfc-uid" className="block text-[11px] font-medium text-zinc-600 mb-1">
                  NFC Chip UID (Optional)
                </label>
                <input
                  id="card-nfc-uid"
                  type="text"
                  value={nfcTagUid}
                  onChange={(e) => setNfcTagUid(e.target.value)}
                  placeholder="04:A3:2B:1C:88:4E:80"
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-1.5 font-mono text-xs text-zinc-950 focus:border-amber-600 focus:outline-none"
                />
              </div>
            </div>

            {/* Text on Printed Card Options */}
            <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                <div>
                  <h3 className="text-xs font-semibold text-zinc-950">Text on Printed Card Options</h3>
                  <p className="text-[11px] text-zinc-500">
                    Add your business name, custom message, or subtext directly onto Basic, Premium, or Customize cards. Bottom center prints &quot;provided by OneTapFlow&quot;.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-4 text-xs text-zinc-800">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    id="card-show-biz"
                    type="checkbox"
                    checked={cardShowBusinessName}
                    onChange={(e) => setCardShowBusinessName(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-zinc-300"
                  />
                  <span>Show Business Name on Card</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    id="card-show-headline"
                    type="checkbox"
                    checked={cardShowHeadline}
                    onChange={(e) => setCardShowHeadline(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-zinc-300"
                  />
                  <span>Show Custom Text / Headline</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    id="card-show-subtext"
                    type="checkbox"
                    checked={cardShowSubheadline}
                    onChange={(e) => setCardShowSubheadline(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-zinc-300"
                  />
                  <span>Show Subtext</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    id="card-show-logo"
                    type="checkbox"
                    checked={cardShowLogo}
                    onChange={(e) => setCardShowLogo(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-zinc-300"
                  />
                  <span>Show Logo on Card</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="card-custom-header-text" className="block text-[11px] font-medium text-zinc-600 mb-1">
                    Custom Text on Card (Header / Prompt)
                  </label>
                  <input
                    id="card-custom-header-text"
                    type="text"
                    value={cardHeaderText}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCardHeaderText(val);
                      if (val.trim()) setCardShowHeadline(true);
                    }}
                    placeholder="e.g. WE WOULD APPRECIATE YOUR REVIEW!"
                    className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs text-zinc-950 focus:border-amber-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="card-custom-subtext" className="block text-[11px] font-medium text-zinc-600 mb-1">
                    Card Subtext (Optional Note / Table Label)
                  </label>
                  <input
                    id="card-custom-subtext"
                    type="text"
                    value={cardSubtext}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCardSubtext(val);
                      if (val.trim()) setCardShowSubheadline(true);
                    }}
                    placeholder="e.g. Table 4 · Tap NFC or Scan QR"
                    className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs text-zinc-950 focus:border-amber-600 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Landing Page Copy & Media */}
          <section className="rounded-xl border border-zinc-200 bg-white p-6 space-y-4">
            <h2 className="text-base font-semibold text-zinc-950">Public Landing Page Content &amp; Media</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="card-headline" className="block text-xs font-medium text-zinc-700 mb-1">
                  Main Headline
                </label>
                <input
                  id="card-headline"
                  type="text"
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  placeholder="Enjoyed your visit?"
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950"
                />
              </div>
              <div>
                <label htmlFor="card-subheadline" className="block text-xs font-medium text-zinc-700 mb-1">
                  Subheadline
                </label>
                <input
                  id="card-subheadline"
                  type="text"
                  value={subheadline}
                  onChange={(e) => setSubheadline(e.target.value)}
                  placeholder="Tap or scan to review or follow us"
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="card-landing-title" className="block text-xs font-medium text-zinc-700 mb-1">
                  Landing Page Title
                </label>
                <input
                  id="card-landing-title"
                  type="text"
                  value={landingTitle}
                  onChange={(e) => setLandingTitle(e.target.value)}
                  placeholder="Business Name — Branch"
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950"
                />
              </div>
              <div>
                <label htmlFor="card-google-review" className="block text-xs font-medium text-zinc-700 mb-1">
                  Google Review URL
                </label>
                <input
                  id="card-google-review"
                  type="text"
                  value={googleReviewUrl}
                  onChange={(e) => setGoogleReviewUrl(e.target.value)}
                  placeholder="https://g.page/r/..."
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950"
                />
              </div>
            </div>

            <div>
              <label htmlFor="card-landing-desc" className="block text-xs font-medium text-zinc-700 mb-1">
                Landing Page Description
              </label>
              <textarea
                id="card-landing-desc"
                rows={2}
                value={landingDescription}
                onChange={(e) => setLandingDescription(e.target.value)}
                placeholder="Brief story or welcome message for visitors scanning this card"
                className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950"
              />
            </div>

            {/* Contact Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="card-website" className="block text-xs font-medium text-zinc-700 mb-1">
                  Business Website
                </label>
                <input
                  id="card-website"
                  type="text"
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  placeholder="https://example.com"
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950"
                />
              </div>
              <div>
                <label htmlFor="card-phone" className="block text-xs font-medium text-zinc-700 mb-1">
                  Phone Number
                </label>
                <input
                  id="card-phone"
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+1 (415) 555-0142"
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950"
                />
              </div>
              <div>
                <label htmlFor="card-whatsapp" className="block text-xs font-medium text-zinc-700 mb-1">
                  WhatsApp Number
                </label>
                <input
                  id="card-whatsapp"
                  type="text"
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  placeholder="+91 98200 11223"
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950"
                />
              </div>
              <div>
                <label htmlFor="card-email" className="block text-xs font-medium text-zinc-700 mb-1">
                  Contact Email
                </label>
                <input
                  id="card-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="hello@business.com"
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950"
                />
              </div>
            </div>

            <div>
              <label htmlFor="card-address" className="block text-xs font-medium text-zinc-700 mb-1">
                Business Address
              </label>
              <input
                id="card-address"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="742 Valencia St, San Francisco, CA"
                className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950"
              />
            </div>

            {/* Logo & Cover Uploads */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="rounded-lg border border-dashed border-zinc-300 p-3">
                <div className="text-xs font-medium text-zinc-700 mb-2">Business Logo Upload</div>
                <div className="flex items-center gap-3">
                  <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{uploading === 'logo' ? 'Uploading...' : 'Upload Logo'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      onChange={(e) => handleImageUpload('logo', e)}
                    />
                  </label>
                  {logoUrl && (
                    <button
                      type="button"
                      onClick={() => setLogoUrl('')}
                      className="text-xs text-red-600 hover:underline"
                    >
                      Remove
                    </button>
                  )}
                </div>
                {logoUrl && (
                  <div className="mt-2 space-y-1">
                    <img
                      src={logoUrl}
                      alt="Uploaded logo preview"
                      className="h-12 w-12 rounded-lg object-contain border border-zinc-200 bg-white"
                      referrerPolicy="no-referrer"
                      onError={() => {
                        if (logoUrl.startsWith('/uploads/')) {
                          setExpiredMedia((prev) => ({ ...prev, logo: true }));
                        }
                      }}
                    />
                    {expiredMedia.logo && (
                      <p className="text-[11px] text-amber-800">
                        This older upload expired after redeploy. Click Upload Logo once to store it permanently in cloud storage.
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="rounded-lg border border-dashed border-zinc-300 p-3">
                <div className="text-xs font-medium text-zinc-700 mb-2">Cover Image Upload</div>
                <div className="flex items-center gap-3">
                  <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{uploading === 'cover' ? 'Uploading...' : 'Upload Cover'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      onChange={(e) => handleImageUpload('cover', e)}
                    />
                  </label>
                  {coverImageUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setCoverImageUrl('');
                        setExpiredMedia((prev) => ({ ...prev, cover: false }));
                      }}
                      className="text-xs text-red-600 hover:underline"
                    >
                      Remove
                    </button>
                  )}
                </div>
                {coverImageUrl && (
                  <div className="mt-2 space-y-1">
                    <img
                      src={coverImageUrl}
                      alt="Uploaded cover preview"
                      className="h-14 w-full rounded-lg object-cover border border-zinc-200"
                      referrerPolicy="no-referrer"
                      onError={() => {
                        if (coverImageUrl.startsWith('/uploads/')) {
                          setExpiredMedia((prev) => ({ ...prev, cover: true }));
                        }
                      }}
                    />
                    {expiredMedia.cover && (
                      <p className="text-[11px] text-amber-800">
                        This older upload expired after redeploy. Click Upload Cover once to store it permanently in cloud storage.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Payment Details for 2. Pay Section */}
          <section className="rounded-xl border border-zinc-200 bg-white p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-zinc-950">
                Payment Details (2. Pay Section)
              </h2>
              <p className="text-xs text-zinc-500">
                Displayed above PhonePe, Google Pay, Paytm, and BHIM with Copy buttons so customers can copy and enter them manually in their payment app.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="card-pay-phone" className="block text-xs font-medium text-zinc-700 mb-1">
                  Business Pay Number
                </label>
                <input
                  id="card-pay-phone"
                  type="text"
                  value={payPhone}
                  onChange={(e) => setPayPhone(e.target.value)}
                  placeholder="+91 98200 11223"
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950 focus:border-amber-600 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="card-upi-id" className="block text-xs font-medium text-zinc-700 mb-1">
                  UPI ID
                </label>
                <input
                  id="card-upi-id"
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="business@okaxis"
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm text-zinc-950 focus:border-amber-600 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="card-bank-account" className="block text-xs font-medium text-zinc-700 mb-1">
                  Account Number
                </label>
                <input
                  id="card-bank-account"
                  type="text"
                  value={bankAccountNumber}
                  onChange={(e) => setBankAccountNumber(e.target.value)}
                  placeholder="123456789012"
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm text-zinc-950 focus:border-amber-600 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="card-bank-ifsc" className="block text-xs font-medium text-zinc-700 mb-1">
                  IFSC Code
                </label>
                <input
                  id="card-bank-ifsc"
                  type="text"
                  value={bankIfscCode}
                  onChange={(e) => setBankIfscCode(e.target.value.toUpperCase())}
                  placeholder="SBIN0001234"
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm uppercase text-zinc-950 focus:border-amber-600 focus:outline-none"
                />
              </div>
            </div>
          </section>

          {/* Unlimited Destination Links */}
          <section className="rounded-xl border border-zinc-200 bg-white p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-zinc-950">Unlimited Destination Links</h2>
                <p className="text-xs text-zinc-500">
                  Add, reorder, toggle, or edit as many links as needed. Active links appear automatically on the landing page.
                </p>
              </div>
              <span className="font-mono text-xs text-zinc-500 tabular-nums">{destinations.length} links</span>
            </div>

            {/* Add New Link Row */}
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-3">
                <label htmlFor="dest-platform" className="block text-[11px] font-medium text-zinc-600 mb-1">
                  Platform
                </label>
                <select
                  id="dest-platform"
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
                <label htmlFor="dest-label" className="block text-[11px] font-medium text-zinc-600 mb-1">
                  Custom Label
                </label>
                <input
                  id="dest-label"
                  type="text"
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="Leave a Review"
                  className="w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-xs text-zinc-900"
                />
              </div>
              <div className="sm:col-span-4">
                <label htmlFor="dest-url" className="block text-[11px] font-medium text-zinc-600 mb-1">
                  Destination URL / Phone
                </label>
                <input
                  id="dest-url"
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

            {/* Destination List */}
            {destinations.length === 0 ? (
              <div className="rounded-lg border border-dashed border-zinc-200 py-6 text-center text-xs text-zinc-500">
                No destination links added yet. Add Google Reviews, WhatsApp Chat, WhatsApp Group, Instagram, Website, or any custom URL above.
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
                            prev.map((d) => (d.localId === dest.localId ? { ...d, platform_name: e.target.value } : d))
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
                            prev.map((d) => (d.localId === dest.localId ? { ...d, custom_label: e.target.value } : d))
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
          </section>
          {/* Business Owner Dashboard Access (Strictly Isolated from Admin & Other Businesses) */}
          <section className="rounded-xl border border-zinc-200 bg-white p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-950 text-amber-400">
                  <Building2 className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-zinc-950">Business Owner Portal Login</h2>
                  <p className="text-xs text-zinc-500">
                    Assign a Google account email so the business owner can sign in with Google (for card {serialId || 'RAX-XXXXXX'}) to edit their logo, cover, landing content, and destination links. They cannot access Admin or other businesses.
                  </p>
                </div>
              </div>
              {editingCard?.owner_email && (
                <label className="inline-flex items-center gap-1.5 text-xs text-red-700 cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={unlinkOwner}
                    onChange={(e) => setUnlinkOwner(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-red-300"
                  />
                  <span>Unlink Owner</span>
                </label>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="card-owner-name" className="block text-xs font-medium text-zinc-700 mb-1">
                  Owner Name
                </label>
                <input
                  id="card-owner-name"
                  type="text"
                  disabled={unlinkOwner}
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="Business Owner Name"
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950 disabled:bg-zinc-100"
                />
              </div>
              <div>
                <label htmlFor="card-owner-email" className="block text-xs font-medium text-zinc-700 mb-1">
                  Owner Google Login Email
                </label>
                <input
                  id="card-owner-email"
                  type="email"
                  disabled={unlinkOwner}
                  value={ownerEmail}
                  onChange={(e) => setOwnerEmail(e.target.value)}
                  placeholder="owner@gmail.com"
                  className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950 disabled:bg-zinc-100"
                />
              </div>
            </div>
          </section>
        </div>

        {/* Right Live Preview Column */}
        <aside className="xl:col-span-4 space-y-4 sticky top-6">
          <div className="rounded-xl border border-zinc-200 bg-white p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-zinc-950">Live Print Preview ({printFormat})</h2>
              <span className="font-mono text-xs text-amber-800 tabular-nums">{serialId || 'AUTO'}</span>
            </div>

            <PrintCardLivePreview
              card={{
                serial_id: serialId || 'RAX-000001',
                business_name: businessName || 'Your Business Name',
                card_title: cardTitle || 'Card Title',
                headline: headline || 'Scan to Connect',
                subheadline,
                logo_url: logoUrl,
                print_format: printFormat,
                serial_id_color: serialIdColor,
                plan_tier: planTier,
                custom_card_artwork_url: planTier === 'customize' ? customArtworkUrl : '',
                custom_card_config_json: JSON.stringify({
                  ...(planTier === 'customize' ? customConfig : {}),
                  showLogo: cardShowLogo,
                  showBusinessName: cardShowBusinessName,
                  showHeadline: cardShowHeadline,
                  showSubheadline: cardShowSubheadline,
                  cardHeaderText: cardHeaderText.trim(),
                  cardSubtext: cardSubtext.trim(),
                }),
              }}
              template={activeTemplate}
              maxWidth={300}
            />

            <div className="space-y-2 border-t border-zinc-100 pt-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-800">Active Package Card</span>
                <span className="rounded border border-amber-300 bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-900">
                  {activePkgMeta.shortName} · {activePkgMeta.priceLabel}
                </span>
              </div>
              <p className="text-[11px] text-zinc-500 leading-snug">{activePkgMeta.tagline}</p>
            </div>

            <div className="border-t border-zinc-100 pt-3">
              <SerialColorPicker
                backgroundColor={activeTemplateConfig.backgroundColor}
                accentColor={activeTemplateConfig.accentColor}
                textColor={activeTemplateConfig.textColor}
                value={serialIdColor || activeTemplateConfig.serialIdColor || ''}
                onChange={setSerialIdColor}
                allowInherit={Boolean(serialIdColor)}
              />
            </div>

            <NfcTapPanel
              serialId={serialId || 'RAX-000001'}
              nfcEnabled={nfcEnabled}
              nfcTagUid={nfcTagUid}
              compact
            />
          </div>
        </aside>
      </div>
    </form>
  );
}
