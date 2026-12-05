import { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  ExternalLink,
  FileText,
  MapPin,
  Nfc,
  Phone,
  Search,
  Star,
  UtensilsCrossed,
} from 'lucide-react';
import {
  DIETARY_LABELS,
  getHospitalityCategoryLabel,
} from '../lib/hospitality';
import type { ScanSource } from '../lib/nfc';
import { sanitizeSafeUrl } from '../lib/qrLogic';
import { fetchPublicMenuBySlug } from '../lib/firestoreStore';
import type { DietaryType, HospitalityBusiness, HospitalityMenuItem } from '../types';

interface PublicMenuPayload {
  business: HospitalityBusiness;
  menuItems: HospitalityMenuItem[];
  linkedCard: {
    serial_id: string;
    plan_tier: string;
    google_review_url: string;
  } | null;
}

function DietarySquare({ type }: { type: DietaryType }) {
  if (type === 'veg') {
    return (
      <span
        aria-label="Vegetarian"
        className="inline-flex h-4 w-4 items-center justify-center rounded-[3px] border border-emerald-700 shrink-0"
      >
        <span className="h-2 w-2 rounded-full bg-emerald-700" />
      </span>
    );
  }
  if (type === 'non_veg') {
    return (
      <span
        aria-label="Non-Vegetarian"
        className="inline-flex h-4 w-4 items-center justify-center rounded-[3px] border border-red-700 shrink-0"
      >
        <span className="h-2 w-2 rounded-full bg-red-700" />
      </span>
    );
  }
  if (type === 'egg') {
    return (
      <span
        aria-label="Eggetarian"
        className="inline-flex h-4 w-4 items-center justify-center rounded-[3px] border border-amber-600 shrink-0"
      >
        <span className="h-2 w-2 rounded-full bg-amber-600" />
      </span>
    );
  }
  return null;
}

export function PublicVirtualMenuPage({
  slug,
  initialSource = 'qr',
}: {
  slug: string;
  initialSource?: ScanSource;
}) {
  const [data, setData] = useState<PublicMenuPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [dietFilter, setDietFilter] = useState<'all' | 'veg' | 'bestseller'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchPublicMenuBySlug(slug)
      .then((json) => {
        if (!cancelled) {
          setData(json as PublicMenuPayload);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load menu.');
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  const categories = useMemo(() => {
    if (!data) return [];
    const seen = new Set<string>();
    for (const item of data.menuItems) {
      if (item.category_name) seen.add(item.category_name);
    }
    return Array.from(seen);
  }, [data]);

  const filteredItems = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    return data.menuItems.filter((item) => {
      if (selectedCategory !== 'all' && item.category_name !== selectedCategory) return false;
      if (dietFilter === 'veg' && item.dietary_type !== 'veg') return false;
      if (dietFilter === 'bestseller' && !item.is_bestseller) return false;
      if (
        q &&
        !item.item_name.toLowerCase().includes(q) &&
        !item.description.toLowerCase().includes(q) &&
        !item.category_name.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [data, selectedCategory, dietFilter, searchQuery]);

  const groupedItems = useMemo(() => {
    const groups = new Map<string, HospitalityMenuItem[]>();
    for (const item of filteredItems) {
      const cat = item.category_name || 'House Specials';
      const arr = groups.get(cat) || [];
      arr.push(item);
      groups.set(cat, arr);
    }
    return Array.from(groups.entries());
  }, [filteredItems]);

  if (loading) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center p-6">
        <div className="w-full max-w-xl rounded-2xl border border-stone-200 bg-white p-6 space-y-4">
          <div className="h-44 rounded-xl bg-stone-100 animate-pulse" />
          <div className="h-6 w-52 rounded bg-stone-100 animate-pulse" />
          <div className="h-4 w-full rounded bg-stone-100 animate-pulse" />
          <div className="h-16 w-full rounded-xl bg-stone-100 animate-pulse" />
          <div className="h-16 w-full rounded-xl bg-stone-100 animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-stone-200 bg-stone-50 text-stone-700">
            <UtensilsCrossed className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-semibold text-zinc-950">Virtual Menu Not Found</h1>
          <p className="mt-2 text-sm text-zinc-600">
            {error || 'This hospitality menu link is unavailable or inactive.'}
          </p>
        </div>
      </div>
    );
  }

  const { business, linkedCard } = data;
  const safeReviewUrl = sanitizeSafeUrl(business.google_review_url || linkedCard?.google_review_url || '');
  const safeMenuPdfUrl = sanitizeSafeUrl(business.menu_pdf_url || '');

  return (
    <div className="min-h-screen bg-stone-50 text-zinc-950 pb-12">
      <div className="mx-auto w-full max-w-2xl bg-white sm:my-8 sm:rounded-3xl sm:border sm:border-stone-200 sm:shadow-sm overflow-hidden">
        {/* Hero Cover */}
        <div className="relative h-52 sm:h-64 w-full bg-zinc-900 overflow-hidden">
          {business.cover_image_url ? (
            <img
              src={business.cover_image_url}
              alt={business.name}
              className="h-full w-full object-cover"
              referrerPolicy="no-referrer"
            />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-zinc-900 via-stone-800 to-zinc-950" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7 text-white">
            <div className="flex items-center gap-2 text-xs font-medium text-amber-300 tracking-wide uppercase">
              <span>{getHospitalityCategoryLabel(business.category)}</span>
              {business.city && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{business.city}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Nfc className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{initialSource === 'nfc' ? 'NFC Menu Tap' : 'Virtual Menu'}</span>
              </span>
            </div>
            <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-white [text-wrap:balance]">
              {business.name}
            </h1>
            {business.tagline && (
              <p className="mt-1 text-sm text-stone-200 line-clamp-2">{business.tagline}</p>
            )}
          </div>
        </div>

        {/* Venue Info & Quick Actions */}
        <div className="px-5 sm:px-7 py-5 border-b border-stone-200 space-y-4">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-zinc-600">
            {business.opening_hours && (
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-amber-700 shrink-0" />
                <span>{business.opening_hours}</span>
              </span>
            )}
            {business.address && (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-amber-700 shrink-0" />
                <span>{business.address}</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-2.5">
            {linkedCard && (
              <a
                href={`/q/${encodeURIComponent(linkedCard.serial_id)}`}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
              >
                <Star className="h-3.5 w-3.5 text-amber-400" />
                <span>Reviews &amp; Venue Card</span>
              </a>
            )}
            {!linkedCard && safeReviewUrl && (
              <a
                href={safeReviewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
              >
                <Star className="h-3.5 w-3.5 text-amber-400" />
                <span>Leave Google Review</span>
              </a>
            )}
            {business.phone && (
              <a
                href={`tel:${business.phone.replace(/[^+\d]/g, '')}`}
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-900 hover:bg-stone-50"
              >
                <Phone className="h-3.5 w-3.5 text-zinc-700" />
                <span>Call Venue</span>
              </a>
            )}
            {safeMenuPdfUrl && (
              <a
                href={safeMenuPdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-100"
              >
                <FileText className="h-3.5 w-3.5 text-amber-800" />
                <span>Full PDF Menu</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        </div>

        {/* Menu Search & Filter Controls */}
        <div className="px-5 sm:px-7 py-5 border-b border-stone-200 bg-stone-50/70 space-y-3.5">
          <div>
            <h2 className="text-base font-bold text-zinc-950">{business.menu_title || 'Live Digital Menu'}</h2>
            {business.menu_subtitle && (
              <p className="text-xs text-zinc-600 mt-0.5">{business.menu_subtitle}</p>
            )}
          </div>

          <div className="relative">
            <Search className="h-4 w-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="search"
              aria-label="Search dishes, drinks or suites"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search dishes, cocktails, suites..."
              className="w-full rounded-xl border border-stone-200 bg-white pl-9 pr-3.5 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-950 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                selectedCategory === 'all'
                  ? 'bg-zinc-950 text-white'
                  : 'border border-stone-200 bg-white text-zinc-700 hover:bg-stone-100'
              }`}
            >
              All ({data.menuItems.length})
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  selectedCategory === cat
                    ? 'bg-zinc-950 text-white'
                    : 'border border-stone-200 bg-white text-zinc-700 hover:bg-stone-100'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {(
              [
                { id: 'all', label: 'All Items' },
                { id: 'bestseller', label: 'Bestsellers' },
                { id: 'veg', label: 'Veg Only' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDietFilter(opt.id)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  dietFilter === opt.id
                    ? 'bg-amber-600 text-white'
                    : 'border border-stone-200 bg-white text-zinc-700 hover:bg-stone-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Grouped Menu Items */}
        <div className="px-5 sm:px-7 py-6 space-y-7">
          {groupedItems.length === 0 ? (
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-6 text-center text-sm text-zinc-600">
              No menu items match your current filter.
            </div>
          ) : (
            groupedItems.map(([catName, items]) => (
              <section key={catName} aria-label={catName} className="space-y-3">
                <div className="flex items-baseline justify-between border-b border-stone-200 pb-2">
                  <h3 className="text-sm font-bold uppercase tracking-wider text-zinc-950">{catName}</h3>
                  <span className="text-xs font-mono tabular-nums text-zinc-500">{items.length} items</span>
                </div>
                <div className="divide-y divide-stone-100">
                  {items.map((item) => (
                    <div key={item.id} className="py-3.5 flex items-start justify-between gap-4">
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <DietarySquare type={item.dietary_type} />
                          <span className="text-sm font-semibold text-zinc-950">{item.item_name}</span>
                        </div>
                        <div className="text-[11px] text-zinc-500 flex items-center gap-2">
                          <span>{DIETARY_LABELS[item.dietary_type]}</span>
                          {item.is_bestseller === 1 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-amber-700">Chef Bestseller</span>
                            </>
                          )}
                        </div>
                        {item.description && (
                          <p className="text-xs text-zinc-600 leading-relaxed">{item.description}</p>
                        )}
                      </div>
                      <div className="shrink-0 font-mono text-sm font-semibold tabular-nums text-zinc-950">
                        ₹{item.price_inr.toLocaleString('en-IN')}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
