import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Building2,
  MapPin,
  Plus,
  Search,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { getHospitalityCategoryLabel, HOSPITALITY_CATEGORIES } from '../lib/hospitality';
import type { HospitalityBusiness, HospitalityCategory, PlanTier, QrCard, QrTemplate } from '../types';
import { HospitalityWorkspace } from './HospitalityWorkspace';

interface BusinessesListResponse {
  businesses: HospitalityBusiness[];
}

interface HotelsRestoBarsViewProps {
  templates: QrTemplate[];
  onOpenCardDetail: (cardId: number) => void;
  onEditCard: (card: QrCard) => void;
}

const DEFAULT_COVER_BY_CATEGORY: Record<HospitalityCategory, string> = {
  restobar: '/src/assets/images/hospitality_restobar_cover_1795770212242.jpg',
  hotel: '/src/assets/images/hospitality_hotel_cover_1795770212954.jpg',
  restaurant: '/src/assets/images/hospitality_restaurant_cover_1795770213255.jpg',
  bar: '/src/assets/images/hospitality_restobar_cover_1795770212242.jpg',
  lodge: '/src/assets/images/hospitality_lodge_cover_1795770214102.jpg',
};

export function HotelsRestoBarsView({
  templates,
  onOpenCardDetail,
  onEditCard,
}: HotelsRestoBarsViewProps) {
  const [businesses, setBusinesses] = useState<HospitalityBusiness[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<'all' | HospitalityCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBusinessId, setSelectedBusinessId] = useState<number | null>(null);

  // Add Business Modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<HospitalityCategory>('restobar');
  const [newCity, setNewCity] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newSpecialty, setNewSpecialty] = useState('');
  const [newTagline, setNewTagline] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newReviewUrl, setNewReviewUrl] = useState('');
  const [newHours, setNewHours] = useState('12:00 PM – 1:00 AM Daily');
  const [createInitialCard, setCreateInitialCard] = useState(true);
  const [initialCardPlan, setInitialCardPlan] = useState<PlanTier>('premium');

  async function fetchBusinesses() {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (categoryFilter !== 'all') qs.set('category', categoryFilter);
      if (searchQuery.trim()) qs.set('search', searchQuery.trim());
      const res = await apiRequest<BusinessesListResponse>(
        `/api/admin/hospitality/businesses?${qs.toString()}`
      );
      setBusinesses(res.businesses);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Hotels & RestoBars.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchBusinesses();
  }, [categoryFilter]);

  async function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    fetchBusinesses();
  }

  async function handleCreateBusiness(e: FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const res = await apiRequest<{ business: HospitalityBusiness }>(
        '/api/admin/hospitality/businesses',
        {
          method: 'POST',
          body: JSON.stringify({
            name: newName,
            category: newCategory,
            city: newCity,
            address: newAddress,
            cuisine_or_specialty: newSpecialty,
            tagline: newTagline,
            phone: newPhone,
            google_review_url: newReviewUrl,
            opening_hours: newHours,
            cover_image_url: DEFAULT_COVER_BY_CATEGORY[newCategory],
            createInitialCard,
            initialCardPlanTier: initialCardPlan,
          }),
        }
      );
      setShowCreateModal(false);
      setNewName('');
      setNewCity('');
      setNewAddress('');
      setNewSpecialty('');
      setNewTagline('');
      setNewPhone('');
      setNewReviewUrl('');
      await fetchBusinesses();
      setSelectedBusinessId(res.business.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create hospitality business.');
    } finally {
      setCreating(false);
    }
  }

  if (selectedBusinessId !== null) {
    return (
      <HospitalityWorkspace
        businessId={selectedBusinessId}
        templates={templates}
        onBack={() => {
          setSelectedBusinessId(null);
          fetchBusinesses();
        }}
        onOpenCardDetail={onOpenCardDetail}
        onEditCard={onEditCard}
        onBusinessDeleted={() => {
          setSelectedBusinessId(null);
          fetchBusinesses();
        }}
        onBusinessUpdated={() => {
          fetchBusinesses();
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-950">Hotels &amp; RestoBars</h1>
          <p className="mt-1 text-sm text-zinc-600">
            Manage restaurants, hotels, bars &amp; lodges with live NFC Virtual Menus and paired venue NFC &amp; QR cards.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreateModal(true)}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-zinc-950 px-4 py-2.5 text-xs font-semibold text-white hover:bg-zinc-800 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4 text-amber-400" />
          <span>Add Hotel / RestoBar</span>
        </button>
      </div>

      {/* Category Tabs + Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-3.5">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              categoryFilter === 'all'
                ? 'bg-zinc-950 text-white'
                : 'text-zinc-700 hover:bg-zinc-100'
            }`}
          >
            All Venues
          </button>
          {HOSPITALITY_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(cat.id)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                categoryFilter === cat.id
                  ? 'bg-zinc-950 text-white'
                  : 'text-zinc-700 hover:bg-zinc-100'
              }`}
            >
              {cat.pluralLabel}
            </button>
          ))}
        </div>

        <form onSubmit={handleSearchSubmit} className="relative w-full md:w-72">
          <Search className="h-4 w-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            aria-label="Search hotels, restaurants, bars or lodges"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search venue, city or cuisine..."
            className="w-full rounded-lg border border-zinc-200 bg-zinc-50 pl-9 pr-3 py-1.5 text-sm focus:bg-white focus:border-zinc-950 focus:outline-none"
          />
        </form>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">{error}</div>
      )}

      {/* Large Hospitality Venue Showcase Grid */}
      {loading ? (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="rounded-2xl border border-zinc-200 bg-white overflow-hidden">
              <div className="aspect-[16/9] bg-zinc-100 animate-pulse" />
              <div className="p-6 space-y-3">
                <div className="h-5 w-48 rounded bg-zinc-100 animate-pulse" />
                <div className="h-4 w-full rounded bg-zinc-100 animate-pulse" />
              </div>
            </div>
          ))}
        </div>
      ) : businesses.length === 0 ? (
        <div className="rounded-2xl border border-zinc-200 bg-white p-12 text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-700">
            <Building2 className="h-6 w-6" />
          </div>
          <h2 className="text-base font-bold text-zinc-950">No hospitality businesses found</h2>
          <p className="text-sm text-zinc-600 max-w-md mx-auto">
            Add a Restaurant, Hotel, RestoBar, Bar, or Lodge to manage its live NFC Virtual Menu and NFC cards.
          </p>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-4 py-2.5 text-xs font-semibold text-white"
          >
            <Plus className="h-4 w-4 text-amber-400" />
            <span>Add First Hotel / RestoBar</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6" data-testid="hospitality-showcase-grid">
          {businesses.map((biz) => (
            <button
              key={biz.id}
              type="button"
              onClick={() => setSelectedBusinessId(biz.id)}
              className="group text-left rounded-2xl border border-zinc-200 bg-white overflow-hidden hover:border-zinc-400 transition-all focus:outline-none focus:ring-2 focus:ring-zinc-950 flex flex-col"
            >
              {/* Large Editorial Venue Image Banner */}
              <div className="relative aspect-[16/9] w-full bg-zinc-900 overflow-hidden">
                {biz.cover_image_url ? (
                  <img
                    src={biz.cover_image_url}
                    alt={biz.name}
                    className="h-full w-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="h-full w-full bg-gradient-to-br from-zinc-800 via-zinc-900 to-black" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6 text-white">
                  <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                    {getHospitalityCategoryLabel(biz.category)}
                    {biz.city ? ` · ${biz.city}` : ''}
                    {biz.opening_hours ? ` · ${biz.opening_hours}` : ''}
                  </div>
                  <h2 className="mt-1 text-xl sm:text-2xl font-bold tracking-tight text-white">
                    {biz.name}
                  </h2>
                  {biz.tagline && (
                    <p className="mt-1 text-xs sm:text-sm text-zinc-200 line-clamp-2">{biz.tagline}</p>
                  )}
                </div>
              </div>

              {/* Clean Venue Body & Metric Strip */}
              <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-4 w-full">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-zinc-800">
                      {biz.cuisine_or_specialty || getHospitalityCategoryLabel(biz.category)}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 group-hover:translate-x-0.5 transition-transform shrink-0">
                      <span>Open Workspace</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                  {biz.address && (
                    <div className="flex items-center gap-1.5 text-xs text-zinc-500">
                      <MapPin className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                      <span className="truncate">{biz.address}</span>
                    </div>
                  )}
                </div>

                {/* 3-column Unboxed Stat Row */}
                <div className="grid grid-cols-3 gap-3 border-t border-zinc-100 pt-4">
                  <div>
                    <div className="text-[11px] text-zinc-500">Menu Items</div>
                    <div className="mt-0.5 text-base font-bold font-mono tabular-nums text-zinc-950">
                      {biz.menu_items_count ?? 0}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-zinc-500">NFC Cards</div>
                    <div className="mt-0.5 text-base font-bold font-mono tabular-nums text-zinc-950">
                      {biz.nfc_cards_count ?? 0}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-zinc-500">Total Scans</div>
                    <div className="mt-0.5 text-base font-bold font-mono tabular-nums text-zinc-950">
                      {biz.total_scans ?? 0}
                    </div>
                  </div>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Add Hotel / RestoBar Modal */}
      {showCreateModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Add Hospitality Business"
          className="fixed inset-0 z-50 bg-zinc-950/60 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="w-full max-w-2xl rounded-2xl border border-zinc-200 bg-white shadow-xl overflow-hidden my-8">
            <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UtensilsCrossed className="h-4 w-4 text-amber-700" />
                <h2 className="text-base font-bold text-zinc-950">Add Hotel, Restaurant, Bar or Lodge</h2>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setShowCreateModal(false)}
                className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateBusiness} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="add-biz-name" className="block text-xs font-medium text-zinc-700 mb-1">
                    Business Name *
                  </label>
                  <input
                    id="add-biz-name"
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. Velvet Ember Lounge"
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="add-biz-cat" className="block text-xs font-medium text-zinc-700 mb-1">
                    Category *
                  </label>
                  <select
                    id="add-biz-cat"
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as HospitalityCategory)}
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm bg-white"
                  >
                    {HOSPITALITY_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="add-biz-city" className="block text-xs font-medium text-zinc-700 mb-1">
                    City
                  </label>
                  <input
                    id="add-biz-city"
                    type="text"
                    value={newCity}
                    onChange={(e) => setNewCity(e.target.value)}
                    placeholder="e.g. Pune"
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="add-biz-specialty" className="block text-xs font-medium text-zinc-700 mb-1">
                    Cuisine / Specialty
                  </label>
                  <input
                    id="add-biz-specialty"
                    type="text"
                    value={newSpecialty}
                    onChange={(e) => setNewSpecialty(e.target.value)}
                    placeholder="e.g. Craft Cocktails & Wood-Fired Pizza"
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="add-biz-tagline" className="block text-xs font-medium text-zinc-700 mb-1">
                    Tagline
                  </label>
                  <input
                    id="add-biz-tagline"
                    type="text"
                    value={newTagline}
                    onChange={(e) => setNewTagline(e.target.value)}
                    placeholder="Short atmospheric hook shown on the venue card"
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="add-biz-addr" className="block text-xs font-medium text-zinc-700 mb-1">
                    Address
                  </label>
                  <input
                    id="add-biz-addr"
                    type="text"
                    value={newAddress}
                    onChange={(e) => setNewAddress(e.target.value)}
                    placeholder="Street, neighborhood, PIN"
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label htmlFor="add-biz-phone" className="block text-xs font-medium text-zinc-700 mb-1">
                    Phone
                  </label>
                  <input
                    id="add-biz-phone"
                    type="tel"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="+91 98200 11223"
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="add-biz-hours" className="block text-xs font-medium text-zinc-700 mb-1">
                    Opening Hours
                  </label>
                  <input
                    id="add-biz-hours"
                    type="text"
                    value={newHours}
                    onChange={(e) => setNewHours(e.target.value)}
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="add-biz-review" className="block text-xs font-medium text-zinc-700 mb-1">
                    Google Review URL
                  </label>
                  <input
                    id="add-biz-review"
                    type="text"
                    value={newReviewUrl}
                    onChange={(e) => setNewReviewUrl(e.target.value)}
                    placeholder="https://g.page/r/..."
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {/* Initial NFC Card Option */}
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={createInitialCard}
                      onChange={(e) => setCreateInitialCard(e.target.checked)}
                      className="rounded border-zinc-300"
                    />
                    <span>Create paired NFC Virtual Menu &amp; Review Card immediately</span>
                  </label>

                  {createInitialCard && (
                    <select
                      aria-label="Initial NFC Card Plan"
                      value={initialCardPlan}
                      onChange={(e) => setInitialCardPlan(e.target.value as PlanTier)}
                      className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-semibold"
                    >
                      <option value="basic">Basic Plan (₹999)</option>
                      <option value="premium">Premium Plan (₹1,499)</option>
                      <option value="customize">Customize Plan (₹1,999)</option>
                    </select>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-lg border border-zinc-200 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 px-5 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5 text-amber-400" />
                  <span>{creating ? 'Creating...' : 'Create Hospitality Business'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
