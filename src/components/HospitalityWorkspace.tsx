import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  ExternalLink,
  Nfc,
  Pencil,
  Plus,
  QrCode,
  Save,
  Trash2,
  Upload,
  UtensilsCrossed,
} from 'lucide-react';
import { apiRequest, uploadImageFile } from '../lib/api';
import {
  DIETARY_LABELS,
  getHospitalityCategoryLabel,
  HOSPITALITY_CATEGORIES,
} from '../lib/hospitality';
import { buildNfcTapUrl, buildVirtualMenuUrl } from '../lib/nfc';
import {
  getPackageMeta,
  getSplitPresetByStyle,
  getTemplatesForPlan,
  PACKAGE_DEFINITIONS,
  PACKAGE_ORDER,
} from '../lib/packages';
import { parseTemplateConfig } from '../lib/qrLogic';
import type {
  DietaryType,
  HospitalityBusiness,
  HospitalityCategory,
  HospitalityMenuItem,
  PlanTier,
  PrintFormat,
  QrCard,
  QrTemplate,
} from '../types';
import { PrintCardLivePreview, QrThumbnail } from './QrPreviewBox';
import { SerialColorPicker } from './SerialColorPicker';

type WorkspaceTab = 'details' | 'menu' | 'cards';

interface WorkspaceDetailResponse {
  business: HospitalityBusiness;
  menuItems: HospitalityMenuItem[];
  cards: QrCard[];
}

interface HospitalityWorkspaceProps {
  businessId: number;
  templates: QrTemplate[];
  onBack: () => void;
  onOpenCardDetail: (cardId: number) => void;
  onEditCard: (card: QrCard) => void;
  onBusinessDeleted: () => void;
  onBusinessUpdated: () => void;
}

const COVER_PRESETS = [
  { label: 'RestoBar Lounge', url: '/src/assets/images/hospitality_restobar_cover_1795770212242.jpg' },
  { label: 'Boutique Hotel', url: '/src/assets/images/hospitality_hotel_cover_1795770212954.jpg' },
  { label: 'Fine Dining', url: '/src/assets/images/hospitality_restaurant_cover_1795770213255.jpg' },
  { label: 'Heritage Lodge', url: '/src/assets/images/hospitality_lodge_cover_1795770214102.jpg' },
];

export function HospitalityWorkspace({
  businessId,
  templates,
  onBack,
  onOpenCardDetail,
  onEditCard,
  onBusinessDeleted,
  onBusinessUpdated,
}: HospitalityWorkspaceProps) {
  const [tab, setTab] = useState<WorkspaceTab>('details');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [data, setData] = useState<WorkspaceDetailResponse | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Details form state
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState<HospitalityCategory>('restobar');
  const [formTagline, setFormTagline] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formSpecialty, setFormSpecialty] = useState('');
  const [formCity, setFormCity] = useState('');
  const [formAddress, setFormAddress] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formHours, setFormHours] = useState('');
  const [formReviewUrl, setFormReviewUrl] = useState('');
  const [formInstagramUrl, setFormInstagramUrl] = useState('');
  const [formWebsiteUrl, setFormWebsiteUrl] = useState('');
  const [formCoverUrl, setFormCoverUrl] = useState('');
  const [formLogoUrl, setFormLogoUrl] = useState('');
  const [formMenuTitle, setFormMenuTitle] = useState('');
  const [formMenuSubtitle, setFormMenuSubtitle] = useState('');
  const [formMenuPdfUrl, setFormMenuPdfUrl] = useState('');
  const [savingDetails, setSavingDetails] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);

  // Menu Item Add / Edit state
  const [editingMenuId, setEditingMenuId] = useState<number | null>(null);
  const [menuCat, setMenuCat] = useState('Chef Specials');
  const [menuItemName, setMenuItemName] = useState('');
  const [menuDesc, setMenuDesc] = useState('');
  const [menuPrice, setMenuPrice] = useState('450');
  const [menuDiet, setMenuDiet] = useState<DietaryType>('veg');
  const [menuBestseller, setMenuBestseller] = useState(false);
  const [savingMenu, setSavingMenu] = useState(false);

  // Inline NFC Card Creation state
  const [showNewCardForm, setShowNewCardForm] = useState(false);
  const [newCardTitle, setNewCardTitle] = useState('');
  const [newCardPlan, setNewCardPlan] = useState<PlanTier>('premium');
  const [newCardTplId, setNewCardTplId] = useState<number>(templates[0]?.id || 1);
  const [newCardFormat, setNewCardFormat] = useState<PrintFormat>('4.72x4.72');
  const [newCardSerialColor, setNewCardSerialColor] = useState('');
  const [newCardNfcEnabled, setNewCardNfcEnabled] = useState(true);
  const [newCardNfcUid, setNewCardNfcUid] = useState('');
  const [newCardHeadline, setNewCardHeadline] = useState('');
  const [newCardShowBizName, setNewCardShowBizName] = useState(false);
  const [newCardShowCustomText, setNewCardShowCustomText] = useState(false);
  const [newCardCustomText, setNewCardCustomText] = useState('');
  const [newCardIncludeMenu, setNewCardIncludeMenu] = useState(true);
  const [newCardOwnerEmail, setNewCardOwnerEmail] = useState('');
  const [creatingCard, setCreatingCard] = useState(false);

  async function loadWorkspace() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<WorkspaceDetailResponse>(
        `/api/admin/hospitality/businesses/${businessId}`
      );
      setData(res);
      syncFormFromBusiness(res.business);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load hospitality business.');
    } finally {
      setLoading(false);
    }
  }

  function syncFormFromBusiness(b: HospitalityBusiness) {
    setFormName(b.name);
    setFormCategory(b.category);
    setFormTagline(b.tagline || '');
    setFormDescription(b.description || '');
    setFormSpecialty(b.cuisine_or_specialty || '');
    setFormCity(b.city || '');
    setFormAddress(b.address || '');
    setFormPhone(b.phone || '');
    setFormEmail(b.email || '');
    setFormHours(b.opening_hours || '');
    setFormReviewUrl(b.google_review_url || '');
    setFormInstagramUrl(b.instagram_url || '');
    setFormWebsiteUrl(b.website_url || '');
    setFormCoverUrl(b.cover_image_url || '');
    setFormLogoUrl(b.logo_url || '');
    setFormMenuTitle(b.menu_title || '');
    setFormMenuSubtitle(b.menu_subtitle || '');
    setFormMenuPdfUrl(b.menu_pdf_url || '');
    if (!newCardTitle) setNewCardTitle(`${b.name} Table NFC Card`);
    if (!newCardHeadline) setNewCardHeadline(b.tagline || `Welcome to ${b.name}`);
  }

  useEffect(() => {
    loadWorkspace();
  }, [businessId]);

  useEffect(() => {
    const matching = getTemplatesForPlan(templates, newCardPlan);
    if (matching.length > 0 && !matching.some((t) => t.id === newCardTplId)) {
      setNewCardTplId(matching[0].id);
      setNewCardFormat(matching[0].print_format || '4.72x4.72');
    }
  }, [newCardPlan, templates]);

  function showNotice(msg: string) {
    setNotice(msg);
    setTimeout(() => setNotice((cur) => (cur === msg ? null : cur)), 4500);
  }

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1800);
    } catch {
      setError('Clipboard copy failed.');
    }
  }

  async function handleSaveBusiness(e?: FormEvent) {
    if (e) e.preventDefault();
    setSavingDetails(true);
    setError(null);
    try {
      const res = await apiRequest<{ business: HospitalityBusiness }>(
        `/api/admin/hospitality/businesses/${businessId}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            name: formName,
            category: formCategory,
            tagline: formTagline,
            description: formDescription,
            cuisine_or_specialty: formSpecialty,
            city: formCity,
            address: formAddress,
            phone: formPhone,
            email: formEmail,
            opening_hours: formHours,
            google_review_url: formReviewUrl,
            instagram_url: formInstagramUrl,
            website_url: formWebsiteUrl,
            cover_image_url: formCoverUrl,
            logo_url: formLogoUrl,
            menu_title: formMenuTitle,
            menu_subtitle: formMenuSubtitle,
            menu_pdf_url: formMenuPdfUrl,
          }),
        }
      );
      setData((prev) =>
        prev
          ? {
              ...prev,
              business: res.business,
            }
          : prev
      );
      syncFormFromBusiness(res.business);
      onBusinessUpdated();
      showNotice('Business details saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save details.');
    } finally {
      setSavingDetails(false);
    }
  }

  async function handleCoverUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCover(true);
    try {
      const url = await uploadImageFile(file);
      setFormCoverUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cover upload failed.');
    } finally {
      setUploadingCover(false);
      e.target.value = '';
    }
  }

  async function handleSaveMenuItem(e: FormEvent) {
    e.preventDefault();
    setSavingMenu(true);
    setError(null);
    try {
      if (editingMenuId) {
        await apiRequest(`/api/admin/hospitality/menu-items/${editingMenuId}`, {
          method: 'PUT',
          body: JSON.stringify({
            category_name: menuCat,
            item_name: menuItemName,
            description: menuDesc,
            price_inr: Number(menuPrice) || 0,
            dietary_type: menuDiet,
            is_bestseller: menuBestseller,
          }),
        });
        showNotice('Menu item updated.');
      } else {
        await apiRequest(`/api/admin/hospitality/businesses/${businessId}/menu-items`, {
          method: 'POST',
          body: JSON.stringify({
            category_name: menuCat,
            item_name: menuItemName,
            description: menuDesc,
            price_inr: Number(menuPrice) || 0,
            dietary_type: menuDiet,
            is_bestseller: menuBestseller,
          }),
        });
        showNotice('Menu item added to live Virtual Menu.');
      }
      setEditingMenuId(null);
      setMenuItemName('');
      setMenuDesc('');
      setMenuPrice('450');
      setMenuBestseller(false);
      await loadWorkspace();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save menu item.');
    } finally {
      setSavingMenu(false);
    }
  }

  async function toggleMenuItemAvailable(item: HospitalityMenuItem) {
    await apiRequest(`/api/admin/hospitality/menu-items/${item.id}`, {
      method: 'PUT',
      body: JSON.stringify({ is_available: item.is_available ? 0 : 1 }),
    });
    await loadWorkspace();
  }

  async function deleteMenuItem(itemId: number) {
    await apiRequest(`/api/admin/hospitality/menu-items/${itemId}`, { method: 'DELETE' });
    await loadWorkspace();
  }

  async function handleCreateBusinessCard(e: FormEvent) {
    e.preventDefault();
    setCreatingCard(true);
    setError(null);
    try {
      await apiRequest(`/api/admin/hospitality/businesses/${businessId}/cards`, {
        method: 'POST',
        body: JSON.stringify({
          card_title: newCardTitle.trim() || `${data?.business.name} NFC Card`,
          plan_tier: newCardPlan,
          template_id: newCardTplId,
          print_format: newCardFormat,
          serial_id_color: newCardSerialColor,
          nfc_enabled: newCardNfcEnabled,
          nfc_tag_uid: newCardNfcUid,
          headline: newCardHeadline,
          custom_card_config_json: JSON.stringify({
            showBusinessName: newCardShowBizName,
            showHeadline: newCardShowCustomText,
            cardHeaderText: newCardCustomText.trim(),
          }),
          include_virtual_menu_link: newCardIncludeMenu,
          owner_email: newCardOwnerEmail,
        }),
      });
      setShowNewCardForm(false);
      setNewCardCustomText('');
      setNewCardNfcUid('');
      setNewCardOwnerEmail('');
      showNotice('New Business NFC & QR Card created and linked.');
      await loadWorkspace();
      onBusinessUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create NFC card.');
    } finally {
      setCreatingCard(false);
    }
  }

  async function handleDeleteBusiness() {
    await apiRequest(`/api/admin/hospitality/businesses/${businessId}`, { method: 'DELETE' });
    onBusinessDeleted();
  }

  const groupedMenu = useMemo(() => {
    const map = new Map<string, HospitalityMenuItem[]>();
    for (const item of data?.menuItems || []) {
      const arr = map.get(item.category_name) || [];
      arr.push(item);
      map.set(item.category_name, arr);
    }
    return Array.from(map.entries());
  }, [data?.menuItems]);

  const activeNewCardTemplate = useMemo(
    () => templates.find((t) => t.id === newCardTplId) || templates[0] || null,
    [templates, newCardTplId]
  );

  const activeNewCardConfig = useMemo(
    () => parseTemplateConfig(activeNewCardTemplate?.config_json, newCardFormat),
    [activeNewCardTemplate, newCardFormat]
  );

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-10 w-56 rounded-lg bg-zinc-200 animate-pulse" />
        <div className="h-52 rounded-2xl bg-zinc-200 animate-pulse" />
        <div className="h-96 rounded-2xl bg-zinc-100 animate-pulse" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700 space-y-3">
        <div>{error || 'Unable to load business workspace.'}</div>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Hotels &amp; RestoBars</span>
        </button>
      </div>
    );
  }

  const { business, cards } = data;
  const totalScans = business.total_scans ?? cards.reduce((sum, c) => sum + (c.total_scans ?? 0), 0);
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const virtualMenuUrl = buildVirtualMenuUrl(origin, business.slug, 'qr');
  const virtualMenuNfcUrl = buildVirtualMenuUrl(origin, business.slug, 'nfc');
  const primaryCard = cards[0] || null;
  const primaryCardTpl = primaryCard ? templates.find((t) => t.id === primaryCard.template_id) || null : null;

  const tabs: Array<{ id: WorkspaceTab; label: string; count?: number }> = [
    { id: 'details', label: 'Details & Settings' },
    { id: 'menu', label: 'NFC Virtual Menu Card', count: data.menuItems.length },
    { id: 'cards', label: 'Business NFC Cards', count: cards.length },
  ];

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Hotels &amp; RestoBars</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => copyText('menu-url', virtualMenuNfcUrl)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
          >
            {copiedKey === 'menu-url' ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copiedKey === 'menu-url' ? 'Copied NFC Menu Link' : 'Copy NFC Menu URL'}</span>
          </button>
          <a
            href={virtualMenuUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
          >
            <UtensilsCrossed className="h-3.5 w-3.5 text-amber-400" />
            <span>Open Live Virtual Menu</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>

      {/* Editorial Venue Banner */}
      <section className="rounded-2xl border border-zinc-200 bg-white overflow-hidden">
        <div className="relative h-48 sm:h-56 bg-zinc-900">
          {business.cover_image_url ? (
            <img
              src={business.cover_image_url}
              alt={business.name}
              className="h-full w-full object-cover"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-zinc-900 via-zinc-800 to-zinc-950" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7 text-white flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                {getHospitalityCategoryLabel(business.category)}
                {business.city ? ` · ${business.city}` : ''}
                {business.opening_hours ? ` · ${business.opening_hours}` : ''}
              </div>
              <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-white">
                {business.name}
              </h1>
              {business.tagline && (
                <p className="mt-1 text-sm text-zinc-200 max-w-2xl">{business.tagline}</p>
              )}
            </div>
            <div className="grid grid-cols-3 gap-4 sm:gap-6 border-t sm:border-t-0 sm:border-l border-white/20 pt-3 sm:pt-0 sm:pl-6 shrink-0">
              <div>
                <div className="text-[11px] text-zinc-300">Menu Items</div>
                <div className="text-lg font-bold font-mono tabular-nums">{data.menuItems.length}</div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-300">NFC Cards</div>
                <div className="text-lg font-bold font-mono tabular-nums">{cards.length}</div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-300">Total Scans</div>
                <div className="text-lg font-bold font-mono tabular-nums">{totalScans}</div>
              </div>
            </div>
          </div>
        </div>

        {/* Workspace Navigation Tabs */}
        <div
          role="tablist"
          aria-label="Hospitality venue workspace sections"
          className="flex items-center gap-1 overflow-x-auto border-t border-zinc-200 bg-zinc-50 px-4 py-2"
        >
          {tabs.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.id)}
                className={`shrink-0 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap ${
                  active
                    ? 'bg-zinc-950 text-white'
                    : 'text-zinc-700 hover:bg-zinc-200/60 hover:text-zinc-950'
                }`}
              >
                <span>{t.label}</span>
                {t.count !== undefined && (
                  <span className={`ml-1.5 font-mono tabular-nums ${active ? 'text-amber-300' : 'text-zinc-500'}`}>
                    ({t.count})
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">{error}</div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* TAB 1: DETAILS & EDIT */}
      {tab === 'details' && (
        <form onSubmit={handleSaveBusiness} className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 rounded-2xl border border-zinc-200 bg-white p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-zinc-950">Business Profile &amp; Contact Info</h2>
                <p className="text-xs text-zinc-500">All edits update the public Virtual Menu &amp; NFC card info.</p>
              </div>
              <button
                type="submit"
                disabled={savingDetails}
                className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5 text-amber-400" />
                <span>{savingDetails ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="biz-name" className="block text-xs font-medium text-zinc-700 mb-1">
                  Business Name *
                </label>
                <input
                  id="biz-name"
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm focus:border-zinc-950 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="biz-category" className="block text-xs font-medium text-zinc-700 mb-1">
                  Venue Type
                </label>
                <select
                  id="biz-category"
                  value={formCategory}
                  onChange={(e) => setFormCategory(e.target.value as HospitalityCategory)}
                  className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm bg-white focus:border-zinc-950 focus:outline-none"
                >
                  {HOSPITALITY_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="biz-tagline" className="block text-xs font-medium text-zinc-700 mb-1">
                  Tagline
                </label>
                <input
                  id="biz-tagline"
                  type="text"
                  value={formTagline}
                  onChange={(e) => setFormTagline(e.target.value)}
                  className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm focus:border-zinc-950 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="biz-desc" className="block text-xs font-medium text-zinc-700 mb-1">
                  Full Description
                </label>
                <textarea
                  id="biz-desc"
                  rows={3}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm focus:border-zinc-950 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="biz-specialty" className="block text-xs font-medium text-zinc-700 mb-1">
                  Cuisine / Room Specialty
                </label>
                <input
                  id="biz-specialty"
                  type="text"
                  value={formSpecialty}
                  onChange={(e) => setFormSpecialty(e.target.value)}
                  className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm focus:border-zinc-950 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="biz-city" className="block text-xs font-medium text-zinc-700 mb-1">
                  City
                </label>
                <input
                  id="biz-city"
                  type="text"
                  value={formCity}
                  onChange={(e) => setFormCity(e.target.value)}
                  className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm focus:border-zinc-950 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="biz-address" className="block text-xs font-medium text-zinc-700 mb-1">
                  Street Address
                </label>
                <input
                  id="biz-address"
                  type="text"
                  value={formAddress}
                  onChange={(e) => setFormAddress(e.target.value)}
                  className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm focus:border-zinc-950 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="biz-phone" className="block text-xs font-medium text-zinc-700 mb-1">
                  Phone Number
                </label>
                <input
                  id="biz-phone"
                  type="text"
                  value={formPhone}
                  onChange={(e) => setFormPhone(e.target.value)}
                  className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm font-mono focus:border-zinc-950 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="biz-email" className="block text-xs font-medium text-zinc-700 mb-1">
                  Email
                </label>
                <input
                  id="biz-email"
                  type="email"
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm focus:border-zinc-950 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="biz-hours" className="block text-xs font-medium text-zinc-700 mb-1">
                  Opening Hours
                </label>
                <input
                  id="biz-hours"
                  type="text"
                  value={formHours}
                  onChange={(e) => setFormHours(e.target.value)}
                  placeholder="12:00 PM – 1:30 AM Daily"
                  className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm focus:border-zinc-950 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="biz-review" className="block text-xs font-medium text-zinc-700 mb-1">
                  Google Review URL
                </label>
                <input
                  id="biz-review"
                  type="text"
                  value={formReviewUrl}
                  onChange={(e) => setFormReviewUrl(e.target.value)}
                  className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm focus:border-zinc-950 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="biz-ig" className="block text-xs font-medium text-zinc-700 mb-1">
                  Instagram URL
                </label>
                <input
                  id="biz-ig"
                  type="text"
                  value={formInstagramUrl}
                  onChange={(e) => setFormInstagramUrl(e.target.value)}
                  className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm focus:border-zinc-950 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Right Column: Cover Image + Danger */}
          <div className="space-y-6">
            <div className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-4">
              <h3 className="text-sm font-bold text-zinc-950">Cover Photography</h3>
              <div className="aspect-[16/9] rounded-xl overflow-hidden border border-zinc-200 bg-zinc-100">
                {formCoverUrl ? (
                  <img src={formCoverUrl} alt="Venue cover" className="h-full w-full object-cover" />
                ) : (
                  <div className="h-full w-full flex items-center justify-center text-xs text-zinc-400">
                    No cover selected
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {COVER_PRESETS.map((p) => (
                  <button
                    key={p.url}
                    type="button"
                    onClick={() => setFormCoverUrl(p.url)}
                    className={`rounded-lg border px-2 py-1 text-[11px] font-medium ${
                      formCoverUrl === p.url
                        ? 'border-zinc-950 bg-zinc-950 text-white'
                        : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <label className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-100 cursor-pointer">
                <Upload className="h-3.5 w-3.5" />
                <span>{uploadingCover ? 'Uploading...' : 'Upload Custom Cover Photo'}</span>
                <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleCoverUpload} />
              </label>
            </div>

            <div className="rounded-2xl border border-red-200 bg-white p-5 space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-red-700">Remove Venue</h3>
              <p className="text-xs text-zinc-600">
                Deletes this hospitality workspace (any printed NFC cards remain preserved in QR Inventory).
              </p>
              <button
                type="button"
                onClick={handleDeleteBusiness}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete Business</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* TAB 2: NFC VIRTUAL MENU CARD */}
      {tab === 'menu' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            {/* Menu Header & PDF Settings */}
            <div className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-zinc-950">Virtual Menu Header &amp; PDF Attachment</h2>
                  <p className="text-xs text-zinc-500">Shown at the top when guests tap your table or room NFC card.</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleSaveBusiness()}
                  disabled={savingDetails}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-900 hover:bg-zinc-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Save Header</span>
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="menu-title-in" className="block text-xs font-medium text-zinc-700 mb-1">
                    Menu Title
                  </label>
                  <input
                    id="menu-title-in"
                    type="text"
                    value={formMenuTitle}
                    onChange={(e) => setFormMenuTitle(e.target.value)}
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="menu-sub-in" className="block text-xs font-medium text-zinc-700 mb-1">
                    Menu Subtitle
                  </label>
                  <input
                    id="menu-sub-in"
                    type="text"
                    value={formMenuSubtitle}
                    onChange={(e) => setFormMenuSubtitle(e.target.value)}
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="menu-pdf-in" className="block text-xs font-medium text-zinc-700 mb-1">
                    Optional PDF Menu URL
                  </label>
                  <input
                    id="menu-pdf-in"
                    type="text"
                    value={formMenuPdfUrl}
                    onChange={(e) => setFormMenuPdfUrl(e.target.value)}
                    placeholder="https://.../menu.pdf"
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </div>

            {/* Add / Edit Dish or Suite Form */}
            <form onSubmit={handleSaveMenuItem} className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-zinc-950">
                  {editingMenuId ? 'Edit Menu Item' : 'Add Dish, Cocktail or Suite to Virtual Menu'}
                </h2>
                {editingMenuId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingMenuId(null);
                      setMenuItemName('');
                      setMenuDesc('');
                    }}
                    className="text-xs font-medium text-zinc-600 hover:text-zinc-950"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="mi-cat" className="block text-xs font-medium text-zinc-700 mb-1">
                    Category
                  </label>
                  <input
                    id="mi-cat"
                    type="text"
                    value={menuCat}
                    onChange={(e) => setMenuCat(e.target.value)}
                    placeholder="Tandoor Tapas"
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="mi-name" className="block text-xs font-medium text-zinc-700 mb-1">
                    Item / Dish / Room Name *
                  </label>
                  <input
                    id="mi-name"
                    type="text"
                    required
                    value={menuItemName}
                    onChange={(e) => setMenuItemName(e.target.value)}
                    placeholder="e.g. Truffle Butter Chicken Kulcha"
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="mi-price" className="block text-xs font-medium text-zinc-700 mb-1">
                    Price (₹)
                  </label>
                  <input
                    id="mi-price"
                    type="number"
                    min={0}
                    value={menuPrice}
                    onChange={(e) => setMenuPrice(e.target.value)}
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm font-mono"
                  />
                </div>

                <div>
                  <label htmlFor="mi-diet" className="block text-xs font-medium text-zinc-700 mb-1">
                    Type
                  </label>
                  <select
                    id="mi-diet"
                    value={menuDiet}
                    onChange={(e) => setMenuDiet(e.target.value as DietaryType)}
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm bg-white"
                  >
                    {Object.entries(DIETARY_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="mi-desc" className="block text-xs font-medium text-zinc-700 mb-1">
                    Short Description
                  </label>
                  <input
                    id="mi-desc"
                    type="text"
                    value={menuDesc}
                    onChange={(e) => setMenuDesc(e.target.value)}
                    placeholder="Chef notes, spice level or suite inclusions"
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
                  />
                </div>
                <div className="flex items-end pb-1">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={menuBestseller}
                      onChange={(e) => setMenuBestseller(e.target.checked)}
                      className="rounded border-zinc-300"
                    />
                    <span>Chef Bestseller</span>
                  </label>
                </div>
              </div>

              <button
                type="submit"
                disabled={savingMenu}
                className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5 text-amber-400" />
                <span>{savingMenu ? 'Saving...' : editingMenuId ? 'Update Menu Item' : 'Add to Virtual Menu'}</span>
              </button>
            </form>

            {/* Menu Items List */}
            <div className="rounded-2xl border border-zinc-200 bg-white overflow-hidden">
              <div className="px-5 py-4 border-b border-zinc-200 flex items-center justify-between">
                <h3 className="text-sm font-bold text-zinc-950">Current Virtual Menu Items</h3>
                <span className="text-xs font-mono tabular-nums text-zinc-500">{data.menuItems.length} total</span>
              </div>
              {groupedMenu.length === 0 ? (
                <div className="p-8 text-center text-sm text-zinc-500">
                  No virtual menu items added yet. Use the form above to add dishes, cocktails, or suites.
                </div>
              ) : (
                <div className="divide-y divide-zinc-200">
                  {groupedMenu.map(([cat, items]) => (
                    <div key={cat} className="p-5 space-y-3">
                      <div className="text-xs font-bold uppercase tracking-wider text-amber-800">{cat}</div>
                      <div className="divide-y divide-zinc-100">
                        {items.map((item) => (
                          <div key={item.id} className="py-2.5 flex items-start justify-between gap-4">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className={`text-sm font-semibold ${item.is_available ? 'text-zinc-950' : 'text-zinc-400 line-through'}`}>
                                  {item.item_name}
                                </span>
                                {item.is_bestseller === 1 && (
                                  <span className="text-[11px] font-semibold text-amber-700">· Bestseller</span>
                                )}
                              </div>
                              <div className="text-xs text-zinc-500">
                                {DIETARY_LABELS[item.dietary_type]}
                                {item.description ? ` · ${item.description}` : ''}
                              </div>
                            </div>
                            <div className="flex items-center gap-3 shrink-0">
                              <span className="font-mono text-sm font-semibold tabular-nums text-zinc-950">
                                ₹{item.price_inr.toLocaleString('en-IN')}
                              </span>
                              <button
                                type="button"
                                onClick={() => toggleMenuItemAvailable(item)}
                                className={`text-xs font-medium px-2 py-1 rounded border ${
                                  item.is_available
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                    : 'border-zinc-200 bg-zinc-50 text-zinc-500'
                                }`}
                              >
                                {item.is_available ? 'In Stock' : 'Hidden'}
                              </button>
                              <button
                                type="button"
                                aria-label={`Edit ${item.item_name}`}
                                onClick={() => {
                                  setEditingMenuId(item.id);
                                  setMenuCat(item.category_name);
                                  setMenuItemName(item.item_name);
                                  setMenuDesc(item.description);
                                  setMenuPrice(String(item.price_inr));
                                  setMenuDiet(item.dietary_type);
                                  setMenuBestseller(item.is_bestseller === 1);
                                }}
                                className="p-1.5 rounded border border-zinc-200 text-zinc-700 hover:bg-zinc-50"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete ${item.item_name}`}
                                onClick={() => deleteMenuItem(item.id)}
                                className="p-1.5 rounded border border-red-200 text-red-700 hover:bg-red-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Live Paired NFC Virtual Menu Card */}
          <div className="space-y-4">
            <div className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Nfc className="h-4 w-4 text-amber-700" />
                <h3 className="text-sm font-bold text-zinc-950">Paired NFC Virtual Menu Card</h3>
              </div>
              <p className="text-xs text-zinc-600 leading-relaxed">
                Program table/room NFC chips with the Virtual Menu URL below or use the paired NFC + QR card so guests see both your menu &amp; 5-star review tools.
              </p>

              <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 space-y-1.5 text-xs">
                <div className="font-semibold text-amber-950">Direct NFC Tap Virtual Menu URL</div>
                <div className="font-mono text-[11px] text-zinc-800 break-all">{virtualMenuNfcUrl}</div>
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => copyText('nfc-menu', virtualMenuNfcUrl)}
                    className="inline-flex items-center gap-1 rounded border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-900"
                  >
                    <Copy className="h-3 w-3" />
                    <span>{copiedKey === 'nfc-menu' ? 'Copied!' : 'Copy NFC URL'}</span>
                  </button>
                  <a
                    href={virtualMenuNfcUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded bg-zinc-950 px-2.5 py-1 text-[11px] font-semibold text-white"
                  >
                    <span>Preview Mobile Menu</span>
                    <ExternalLink className="h-3 w-3 text-amber-400" />
                  </a>
                </div>
              </div>

              {primaryCard ? (
                <div className="space-y-3 pt-2 border-t border-zinc-100">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-zinc-900">{primaryCard.card_title}</span>
                    <span className="font-mono text-zinc-600">{primaryCard.serial_id}</span>
                  </div>
                  <PrintCardLivePreview card={primaryCard} template={primaryCardTpl} maxWidth={250} />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenCardDetail(primaryCard.id)}
                      className="flex-1 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-900 hover:bg-zinc-50"
                    >
                      Print &amp; NFC Panel
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditCard(primaryCard)}
                      className="flex-1 rounded-lg bg-zinc-950 px-3 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
                    >
                      Edit Card
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setShowNewCardForm(true);
                    setTab('cards');
                  }}
                  className="w-full rounded-lg bg-zinc-950 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-zinc-800"
                >
                  + Create NFC Virtual Menu Card
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: BUSINESS NFC CARDS (CREATE & EDIT INSIDE WORKSPACE) */}
      {tab === 'cards' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-zinc-950">Business NFC &amp; QR Cards</h2>
              <p className="text-xs text-zinc-500">
                Create new table, reception, or room NFC cards directly for {business.name} or edit existing cards.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowNewCardForm((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
            >
              <Plus className="h-3.5 w-3.5 text-amber-400" />
              <span>{showNewCardForm ? 'Hide Card Creator' : '+ Create Business NFC Card'}</span>
            </button>
          </div>

          {showNewCardForm && (
            <form
              onSubmit={handleCreateBusinessCard}
              className="rounded-2xl border border-zinc-300 bg-white p-6 grid grid-cols-1 lg:grid-cols-3 gap-6"
            >
              <div className="lg:col-span-2 space-y-4">
                <h3 className="text-sm font-bold text-zinc-950 border-b border-zinc-100 pb-2">
                  Create New NFC + QR Card for {business.name}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label htmlFor="nc-title" className="block text-xs font-medium text-zinc-700 mb-1">
                      Card Title *
                    </label>
                    <input
                      id="nc-title"
                      type="text"
                      required
                      value={newCardTitle}
                      onChange={(e) => setNewCardTitle(e.target.value)}
                      placeholder="e.g. Table #12 Rooftop Stand"
                      className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="nc-format" className="block text-xs font-medium text-zinc-700 mb-1">
                      Print Format
                    </label>
                    <select
                      id="nc-format"
                      value={newCardFormat}
                      onChange={(e) => setNewCardFormat(e.target.value as PrintFormat)}
                      className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm bg-white"
                    >
                      <option value="4.72x4.72">4.72 × 4.72 in (12cm NFC Stand)</option>
                      <option value="4x4">4 × 4 in Square</option>
                      <option value="4x6">4 × 6 in Standee</option>
                    </select>
                  </div>
                </div>

                {/* Package Tier & Preset Selection */}
                <div className="space-y-2">
                  <div className="text-xs font-medium text-zinc-700">Package Plan</div>
                  <div className="grid grid-cols-3 gap-2.5">
                    {PACKAGE_ORDER.map((tier) => {
                      const pkg = PACKAGE_DEFINITIONS[tier];
                      const active = newCardPlan === tier;
                      return (
                        <button
                          key={tier}
                          type="button"
                          onClick={() => setNewCardPlan(tier)}
                          className={`rounded-xl border p-3 text-left transition-colors ${
                            active
                              ? 'border-zinc-950 bg-zinc-950 text-white'
                              : 'border-zinc-200 bg-white text-zinc-900 hover:bg-zinc-50'
                          }`}
                        >
                          <div className="text-xs font-bold">{pkg.shortName}</div>
                          <div className={`text-xs font-mono tabular-nums ${active ? 'text-amber-300' : 'text-zinc-500'}`}>
                            {pkg.priceLabel}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Preset Card Picker */}
                <div className="space-y-2">
                  <div className="text-xs font-medium text-zinc-700">Card Design Preset</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {getTemplatesForPlan(templates, newCardPlan).map((tpl) => {
                      const cfg = parseTemplateConfig(tpl.config_json, tpl.print_format || '4.72x4.72');
                      const preset = getSplitPresetByStyle(cfg.presetCardStyle);
                      const active = newCardTplId === tpl.id;
                      return (
                        <button
                          key={tpl.id}
                          type="button"
                          onClick={() => {
                            setNewCardTplId(tpl.id);
                            setNewCardFormat(tpl.print_format || '4.72x4.72');
                          }}
                          className={`rounded-xl border p-2.5 text-left flex items-center gap-2.5 ${
                            active
                              ? 'border-zinc-950 bg-amber-50/70'
                              : 'border-zinc-200 bg-white hover:bg-zinc-50'
                          }`}
                        >
                          <span
                            className="h-7 w-7 rounded-md border border-zinc-300 shrink-0"
                            style={{ background: preset?.swatchGradient || cfg.backgroundColor }}
                          />
                          <span className="text-xs font-semibold text-zinc-900 truncate">{tpl.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <SerialColorPicker
                  backgroundColor={activeNewCardConfig.backgroundColor}
                  accentColor={activeNewCardConfig.accentColor}
                  textColor={activeNewCardConfig.textColor}
                  value={newCardSerialColor}
                  onChange={setNewCardSerialColor}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label htmlFor="nc-headline" className="block text-xs font-medium text-zinc-700 mb-1">
                      Landing Headline
                    </label>
                    <input
                      id="nc-headline"
                      type="text"
                      value={newCardHeadline}
                      onChange={(e) => setNewCardHeadline(e.target.value)}
                      className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="nc-uid" className="block text-xs font-medium text-zinc-700 mb-1">
                      NFC Chip UID (Optional)
                    </label>
                    <input
                      id="nc-uid"
                      type="text"
                      value={newCardNfcUid}
                      onChange={(e) => setNewCardNfcUid(e.target.value)}
                      placeholder="04:A1:2B:3C:4D:5E:80"
                      className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm font-mono"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="nc-own-email" className="block text-xs font-medium text-zinc-700 mb-1">
                      Card Owner Google Email (Optional)
                    </label>
                    <input
                      id="nc-own-email"
                      type="email"
                      value={newCardOwnerEmail}
                      onChange={(e) => setNewCardOwnerEmail(e.target.value)}
                      placeholder="owner@gmail.com (for Business Owner Portal Google Sign-In)"
                      className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-5 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newCardNfcEnabled}
                      onChange={(e) => setNewCardNfcEnabled(e.target.checked)}
                      className="rounded border-zinc-300"
                    />
                    <span>Enable NFC Tap on this card</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newCardIncludeMenu}
                      onChange={(e) => setNewCardIncludeMenu(e.target.checked)}
                      className="rounded border-zinc-300"
                    />
                    <span>Auto-link Virtual Menu (/menu/{business.slug})</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newCardShowBizName}
                      onChange={(e) => setNewCardShowBizName(e.target.checked)}
                      className="rounded border-zinc-300"
                    />
                    <span>Print Business Name on Card</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newCardShowCustomText}
                      onChange={(e) => setNewCardShowCustomText(e.target.checked)}
                      className="rounded border-zinc-300"
                    />
                    <span>Print Custom Text on Card</span>
                  </label>
                </div>

                <div>
                  <label htmlFor="nc-card-text" className="block text-xs font-medium text-zinc-700 mb-1">
                    Custom Text on Card (Optional)
                  </label>
                  <input
                    id="nc-card-text"
                    type="text"
                    value={newCardCustomText}
                    onChange={(e) => {
                      setNewCardCustomText(e.target.value);
                      if (e.target.value.trim()) setNewCardShowCustomText(true);
                    }}
                    placeholder="e.g. TAP FOR LIVE MENU & 5-STAR REVIEW"
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
                  />
                </div>

                <button
                  type="submit"
                  disabled={creatingCard}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 px-5 py-2.5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  <QrCode className="h-3.5 w-3.5 text-amber-400" />
                  <span>{creatingCard ? 'Creating NFC Card...' : 'Generate & Link NFC Card'}</span>
                </button>
              </div>

              <div className="flex flex-col items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 p-4 space-y-2">
                <div className="text-xs font-semibold text-zinc-700">Live Print Card Preview</div>
                <PrintCardLivePreview
                  card={{
                    serial_id: 'RAX-NEW',
                    business_name: business.name,
                    card_title: newCardTitle || business.name,
                    headline: newCardHeadline,
                    subheadline: '',
                    logo_url: business.logo_url,
                    print_format: newCardFormat,
                    serial_id_color: newCardSerialColor,
                    plan_tier: newCardPlan,
                    custom_card_config_json: JSON.stringify({
                      showBusinessName: newCardShowBizName,
                      showHeadline: newCardShowCustomText,
                      cardHeaderText: newCardCustomText.trim(),
                    }),
                  }}
                  template={activeNewCardTemplate}
                  maxWidth={220}
                />
              </div>
            </form>
          )}

          {/* Existing Linked NFC Cards */}
          {cards.length === 0 ? (
            <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center text-sm text-zinc-500">
              No NFC cards linked to {business.name} yet. Click "+ Create Business NFC Card" above to issue one.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {cards.map((card) => {
                const pkg = getPackageMeta(card.plan_tier);
                return (
                  <div
                    key={card.id}
                    className="rounded-2xl border border-zinc-200 bg-white p-4 flex items-start gap-4"
                  >
                    <QrThumbnail serialId={card.serial_id} size={64} />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-zinc-950 truncate">{card.card_title}</div>
                          <div className="text-xs text-zinc-500 font-mono tabular-nums">
                            {card.serial_id} · {pkg.shortName} · {card.print_format}
                          </div>
                        </div>
                        <span className="text-xs font-medium text-emerald-700 shrink-0">{card.status}</span>
                      </div>

                      <div className="text-xs text-zinc-600 tabular-nums">
                        Scans: <strong className="text-zinc-950">{card.total_scans ?? 0}</strong> · NFC Taps:{' '}
                        <strong className="text-zinc-950">{card.nfc_taps_count ?? 0}</strong> · Clicks:{' '}
                        <strong className="text-zinc-950">{card.total_clicks ?? 0}</strong>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onOpenCardDetail(card.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-semibold text-zinc-800 hover:bg-zinc-50"
                        >
                          <QrCode className="h-3 w-3" />
                          <span>Inspect / Print</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditCard(card)}
                          className="inline-flex items-center gap-1 rounded-lg bg-zinc-950 px-2.5 py-1 text-xs font-semibold text-white hover:bg-zinc-800"
                        >
                          <Edit3 className="h-3 w-3 text-amber-400" />
                          <span>Edit Card</span>
                        </button>
                        <a
                          href={buildNfcTapUrl(origin, card.serial_id)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100"
                        >
                          <Nfc className="h-3 w-3" />
                          <span>Test Tap</span>
                        </a>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
