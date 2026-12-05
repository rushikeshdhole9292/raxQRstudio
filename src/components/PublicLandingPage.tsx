import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Copy,
  IndianRupee,
  Link2,
  MapPin,
  Nfc,
  QrCode,
  Share2,
  Sparkles,
} from 'lucide-react';
import type { QrCard, QrDestination } from '../types';
import type { ScanSource } from '../lib/nfc';
import { canUseAiReviews, getPackageMeta, normalizePlanTier } from '../lib/packages';
import {
  isGoogleReviewDestination,
  normalizeDestinationUrl,
  resolveEffectivePlatformName,
  sanitizeSafeUrl,
} from '../lib/qrLogic';
import { resolveDisplayBusinessName } from '../lib/businessProfile';
import {
  buildUpiAppLaunchUrl,
  normalizeBankAccountNumber,
  normalizeIfscCode,
  normalizePayPhone,
  normalizeUpiId,
  UPI_APP_OPTIONS,
} from '../lib/upi';
import {
  fetchPublicCardBySerial,
  recordPublicClick,
  recordPublicScan,
} from '../lib/firestoreStore';
import { BrandPlatformIcon, UpiAppBrandMark } from './BrandPlatformIcon';
import { GoogleReviewChatbotModal } from './GoogleReviewChatbotModal';

interface PublicCardResponse {
  unavailable: boolean;
  nfcDisabled?: boolean;
  status?: string;
  business_name?: string;
  serial_id?: string;
  platform_name?: string;
  card?: QrCard;
  destinations?: QrDestination[];
  hospitalityBusiness?: {
    id: number;
    slug: string;
    name: string;
    category: string;
    menu_title: string;
    opening_hours: string;
  } | null;
}

function getDestinationSubtitle(platformName: string, usesReviewBot: boolean): string {
  if (usesReviewBot) return 'Google Reviews · AI 5-Star Review Assistant';
  const lower = (platformName || '').trim().toLowerCase();
  if (lower.includes('whatsapp group') || lower.includes('wa group')) {
    return 'Join official WhatsApp group';
  }
  if (lower.includes('whatsapp')) {
    return 'Message directly on WhatsApp';
  }
  return platformName || 'Open Link';
}

export function PublicLandingPage({
  serialId,
  initialSource = 'qr',
}: {
  serialId: string;
  initialSource?: ScanSource;
}) {
  const [data, setData] = useState<PublicCardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reviewBotUrl, setReviewBotUrl] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<'social' | 'pay'>(() => {
    if (typeof window === 'undefined') return 'social';
    const tabParam = new URLSearchParams(window.location.search).get('tab');
    return tabParam === 'pay' ? 'pay' : 'social';
  });
  const [copiedField, setCopiedField] = useState<
    'pay_phone' | 'upi_id' | 'bank_account_number' | 'bank_ifsc_code' | null
  >(null);
  const copyTimerRef = useRef<number | null>(null);
  const scanRecordedForRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchPublicCardBySerial(serialId, initialSource)
      .then((json) => {
        if (cancelled) return;
        const typed = json as PublicCardResponse;
        setData(typed);
        setLoading(false);

        const visitKey = `${serialId}:${initialSource}`;
        if (!json.unavailable && scanRecordedForRef.current !== visitKey) {
          scanRecordedForRef.current = visitKey;
          recordPublicScan(
            serialId,
            initialSource,
            initialSource === 'nfc' ? 'nfc-tap' : document.referrer || 'qr-direct'
          ).catch(() => {});
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load card.');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [serialId, initialSource]);

  function handleDestinationClick(dest: { id?: number; platform_name: string; custom_label: string; url: string }) {
    const safeUrl = normalizeDestinationUrl(dest.url, dest.platform_name);
    if (!safeUrl) return;

    recordPublicClick({
      serialId,
      destinationId: dest.id || null,
      platformName: dest.platform_name,
      destinationLabel: dest.custom_label,
    }).catch(() => {});
  }

  function handleUpiAppClick(platformName: string, appDisplayName: string) {
    recordPublicClick({
      serialId,
      destinationId: null,
      platformName,
      destinationLabel: appDisplayName,
    }).catch(() => {});
  }

  async function copyPaymentField(
    fieldKey: 'pay_phone' | 'upi_id' | 'bank_account_number' | 'bank_ifsc_code',
    value: string
  ) {
    if (!value) return;
    let copied = false;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied && typeof document !== 'undefined') {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = value;
        textarea.setAttribute('readonly', 'true');
        textarea.style.position = 'fixed';
        textarea.style.left = '-9999px';
        document.body.appendChild(textarea);
        textarea.select();
        copied = document.execCommand('copy');
        document.body.removeChild(textarea);
      } catch {
        copied = false;
      }
    }

    if (copied) {
      setCopiedField(fieldKey);
      if (copyTimerRef.current) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedField((cur) => (cur === fieldKey ? null : cur));
      }, 2500);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-xl rounded-3xl border border-zinc-200 bg-white p-6 sm:p-8 space-y-4 shadow-xs">
          <div className="h-36 rounded-2xl bg-zinc-100 animate-pulse" />
          <div className="h-6 w-48 rounded bg-zinc-100 animate-pulse" />
          <div className="h-4 w-full rounded bg-zinc-100 animate-pulse" />
          <div className="h-14 w-full rounded-2xl bg-zinc-100 animate-pulse" />
          <div className="h-14 w-full rounded-2xl bg-zinc-100 animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-3xl border border-zinc-200 bg-white p-8 text-center shadow-xs">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-zinc-200 bg-zinc-50 text-zinc-700">
            <QrCode className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-semibold text-zinc-950">QR Card Not Found</h1>
          <p className="mt-2 text-sm text-zinc-600">{error || 'This dynamic QR serial ID does not exist or was archived.'}</p>
        </div>
      </div>
    );
  }

  if (data.unavailable || !data.card) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-3xl border border-zinc-200 bg-white p-8 text-center shadow-xs">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-zinc-200 bg-zinc-50 text-zinc-700">
            {data.nfcDisabled ? <Nfc className="h-6 w-6" /> : <QrCode className="h-6 w-6" />}
          </div>
          <h1 className="text-lg font-semibold text-zinc-950">{data.business_name || 'Card Unavailable'}</h1>
          <p className="mt-2 text-sm text-zinc-600">
            {data.nfcDisabled ? (
              <>
                NFC Tap is currently disabled for card{' '}
                <span className="font-mono font-medium text-zinc-900">{data.serial_id || serialId}</span>. Please scan
                the QR code or contact the business.
              </>
            ) : (
              <>
                This NFC / QR card is currently <span className="font-medium text-zinc-900">{data.status}</span>. Please
                check back later.
              </>
            )}
          </p>
        </div>
      </div>
    );
  }

  const { card, destinations = [] } = data;
  const planTier = normalizePlanTier(card.plan_tier);
  const pkgMeta = getPackageMeta(planTier);
  const aiReviewsEnabled = canUseAiReviews(planTier);

  const visibleDestinations = destinations.filter((d) =>
    Boolean(normalizeDestinationUrl(d.url, d.platform_name))
  );
  const hasContactDetails = Boolean(card.phone || card.whatsapp || card.email || card.address || card.website_url);
  const hasSocialLinks =
    Boolean(data.hospitalityBusiness) ||
    visibleDestinations.length > 0 ||
    Boolean(card.google_review_url && sanitizeSafeUrl(card.google_review_url)) ||
    hasContactDetails;

  const paymentDetails = [
    {
      key: 'pay_phone' as const,
      label: 'Business Pay Number',
      value: normalizePayPhone(card.pay_phone),
    },
    {
      key: 'upi_id' as const,
      label: 'UPI ID',
      value: normalizeUpiId(card.upi_id),
    },
    {
      key: 'bank_account_number' as const,
      label: 'Account Number',
      value: normalizeBankAccountNumber(card.bank_account_number),
    },
    {
      key: 'bank_ifsc_code' as const,
      label: 'IFSC Code',
      value: normalizeIfscCode(card.bank_ifsc_code),
    },
  ].filter((item) => Boolean(item.value));

  const initials = (card.business_name || 'QR')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  return (
    <div
      data-plan-tier={planTier}
      data-landing-style="executive-white"
      className="min-h-screen bg-white sm:bg-[#F4F5F7] text-zinc-950 py-0 sm:py-10 px-0 sm:px-6"
    >
      <main className="mx-auto w-full max-w-xl bg-white sm:rounded-3xl sm:border sm:border-zinc-200/90 sm:shadow-[0_12px_40px_rgba(15,23,42,0.06)] overflow-hidden">
        {/* Crisp White Header Cover */}
        <div
          className={`relative w-full bg-zinc-50 overflow-hidden border-b border-zinc-100 ${
            card.cover_image_url ? 'h-44 sm:h-52' : 'h-24 sm:h-28'
          }`}
        >
          {card.cover_image_url ? (
            <>
              <img
                src={card.cover_image_url}
                alt={`${card.business_name} cover`}
                className="h-full w-full object-cover"
                referrerPolicy="no-referrer"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-white/75 via-transparent to-transparent" />
            </>
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-slate-50 via-white to-zinc-100 flex items-center justify-center">
              <div className="h-px w-24 bg-gradient-to-r from-transparent via-zinc-300 to-transparent" />
            </div>
          )}
        </div>

        {/* Business Identity & Logo */}
        <div className="px-5 sm:px-8 pb-8">
          <div className="-mt-10 relative flex items-end justify-between gap-4">
            <div className="h-20 w-20 rounded-2xl border-4 border-white bg-white ring-1 ring-zinc-200/80 shadow-[0_6px_20px_rgba(15,23,42,0.08)] overflow-hidden flex items-center justify-center shrink-0">
              {card.logo_url ? (
                <img
                  src={card.logo_url}
                  alt={`${card.business_name} logo`}
                  className="h-full w-full object-cover bg-white"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <span className="text-xl font-bold text-zinc-900 tracking-tight">{initials || 'QR'}</span>
              )}
            </div>

            {typeof navigator !== 'undefined' && 'share' in navigator && (
              <button
                type="button"
                onClick={() => {
                  navigator
                    .share({
                      title: card.business_name,
                      text: card.headline || card.business_name,
                      url: window.location.href,
                    })
                    .catch(() => {});
                }}
                aria-label={`Share ${card.business_name} card`}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 shadow-2xs transition-colors"
              >
                <Share2 className="h-4 w-4 text-zinc-600" />
                <span>Share</span>
              </button>
            )}
          </div>

          <div className="mt-4">
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-zinc-500">
              {card.business_name}
            </p>
            <h1 className="mt-1 text-2xl sm:text-[28px] font-bold tracking-tight text-zinc-950 leading-tight [text-wrap:balance]">
              {card.headline || card.landing_title || card.business_name}
            </h1>
            {card.subheadline && (
              <p className="mt-2 text-sm sm:text-base leading-relaxed text-zinc-600">
                {card.subheadline}
              </p>
            )}
            {card.landing_description && (
              <p className="mt-2.5 text-sm leading-relaxed text-zinc-500">
                {card.landing_description}
              </p>
            )}
          </div>

          {/* Two Distinct Sections: 1. Social & 2. Pay */}
          <div
            role="tablist"
            aria-label="Choose 1. Social or 2. Pay section"
            className="mt-6 grid grid-cols-2 gap-1.5 rounded-2xl border border-zinc-200 bg-zinc-100/90 p-1.5"
          >
            <button
              type="button"
              role="tab"
              id="tab-social"
              aria-selected={activeSection === 'social'}
              aria-controls="panel-social"
              onClick={() => setActiveSection('social')}
              className={`min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm transition-all whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-950 ${
                activeSection === 'social'
                  ? 'bg-white font-semibold text-zinc-950 shadow-xs border border-zinc-200/80'
                  : 'font-medium text-zinc-600 hover:text-zinc-950'
              }`}
            >
              <Link2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>1. Social</span>
            </button>
            <button
              type="button"
              role="tab"
              id="tab-pay"
              aria-selected={activeSection === 'pay'}
              aria-controls="panel-pay"
              onClick={() => setActiveSection('pay')}
              className={`min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm transition-all whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-950 ${
                activeSection === 'pay'
                  ? 'bg-white font-semibold text-zinc-950 shadow-xs border border-zinc-200/80'
                  : 'font-medium text-zinc-600 hover:text-zinc-950'
              }`}
            >
              <IndianRupee className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>2. Pay</span>
            </button>
          </div>

          {/* SECTION 1: SOCIAL (Links, Menu, Reviews & Contact) */}
          {activeSection === 'social' && (
            <div id="panel-social" role="tabpanel" aria-labelledby="tab-social">

          {/* Featured Hospitality Virtual Menu Link when card belongs to a Hotel / RestoBar */}
          {data.hospitalityBusiness && (
            <div className="mt-6">
              <a
                href={`/menu/${encodeURIComponent(data.hospitalityBusiness.slug)}?source=${initialSource}`}
                onClick={() =>
                  handleDestinationClick({
                    platform_name: 'Virtual Menu',
                    custom_label: data.hospitalityBusiness!.menu_title || 'Open Live Digital Menu',
                    url: `/menu/${data.hospitalityBusiness!.slug}`,
                  })
                }
                className="min-h-[60px] w-full flex items-center justify-between gap-3.5 rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-zinc-950 shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-zinc-300 hover:bg-zinc-50/80 transition-all"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <BrandPlatformIcon platform="Virtual Menu" size="md" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate text-zinc-950">
                      {data.hospitalityBusiness.menu_title || 'Open Live Digital Menu'}
                    </div>
                    <div className="text-xs truncate text-zinc-500">
                      Browse dishes, drinks &amp; venue details
                    </div>
                  </div>
                </div>
                <ArrowUpRight className="h-4 w-4 shrink-0 text-zinc-400" />
              </a>
            </div>
          )}

          {/* Destination Action Links — White Buttons with Full-Color Original Brand Icons */}
          {(visibleDestinations.length > 0 ||
            Boolean(card.google_review_url && sanitizeSafeUrl(card.google_review_url))) && (
            <section aria-label="Quick links" className="mt-6 space-y-3">
              {visibleDestinations.map((dest) => {
                const safeHref = normalizeDestinationUrl(dest.url, dest.platform_name);
                if (!safeHref) return null;
                const effectivePlatform = resolveEffectivePlatformName(
                  dest.platform_name,
                  safeHref,
                  dest.custom_label
                );
                const isGoogleReview = isGoogleReviewDestination(effectivePlatform);
                const usesReviewBot = isGoogleReview && aiReviewsEnabled;
                const subtitle = getDestinationSubtitle(effectivePlatform, usesReviewBot);
                return (
                  <a
                    key={dest.id}
                    href={safeHref}
                    target={safeHref.startsWith('http') ? '_blank' : undefined}
                    rel={safeHref.startsWith('http') ? 'noopener noreferrer' : undefined}
                    onClick={(e) => {
                      handleDestinationClick(dest);
                      if (usesReviewBot) {
                        e.preventDefault();
                        setReviewBotUrl(safeHref);
                      }
                    }}
                    className="min-h-[60px] w-full flex items-center justify-between gap-3.5 rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-zinc-950 shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-zinc-300 hover:bg-zinc-50/80 active:scale-[0.99] transition-all"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <BrandPlatformIcon
                        platform={dest.platform_name}
                        url={safeHref}
                        label={dest.custom_label}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold truncate text-zinc-950">
                          {dest.custom_label || dest.platform_name}
                        </div>
                        <div className="text-xs truncate text-zinc-500">
                          {usesReviewBot ? (
                            <span className="inline-flex items-center gap-1">
                              <Sparkles className="h-3 w-3 shrink-0 text-amber-500" />
                              <span>{subtitle}</span>
                            </span>
                          ) : (
                            subtitle
                          )}
                        </div>
                      </div>
                    </div>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-zinc-400" />
                  </a>
                );
              })}

              {/* Fallback Google Review Button when configured directly on the card */}
              {visibleDestinations.length === 0 && card.google_review_url && sanitizeSafeUrl(card.google_review_url) && (
                <a
                  href={sanitizeSafeUrl(card.google_review_url)!}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => {
                    const url = sanitizeSafeUrl(card.google_review_url)!;
                    handleDestinationClick({
                      platform_name: 'Google Reviews',
                      custom_label: 'Leave a Google Review',
                      url,
                    });
                    if (aiReviewsEnabled) {
                      e.preventDefault();
                      setReviewBotUrl(url);
                    }
                  }}
                  className="min-h-[60px] w-full flex items-center justify-between gap-3.5 rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-zinc-950 shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-zinc-300 hover:bg-zinc-50/80 active:scale-[0.99] transition-all"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <BrandPlatformIcon platform="Google Reviews" size="md" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate text-zinc-950">Leave a Google Review</div>
                      <div className="text-xs truncate text-zinc-500">
                        {aiReviewsEnabled ? 'Google Reviews · AI 5-Star Review Assistant' : 'Google Reviews'}
                      </div>
                    </div>
                  </div>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-zinc-400" />
                </a>
              )}
            </section>
          )}

          {/* Contact & Location Section (Inside 1. Social) */}
          {hasContactDetails && (
            <section aria-label="Contact information" className="mt-7 border-t border-zinc-100 pt-6">
              <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-zinc-500 mb-3">
                Contact &amp; Location
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                {card.phone && (
                  <a
                    href={`tel:${card.phone.replace(/[^+\d]/g, '')}`}
                    onClick={() =>
                      handleDestinationClick({
                        platform_name: 'Phone',
                        custom_label: card.phone,
                        url: `tel:${card.phone}`,
                      })
                    }
                    className="min-h-[54px] flex items-center gap-3 rounded-2xl border border-zinc-200 bg-white px-3.5 py-2.5 text-zinc-900 hover:border-zinc-300 hover:bg-zinc-50 transition-all"
                  >
                    <BrandPlatformIcon platform="Phone" size="sm" />
                    <span className="truncate font-medium tabular-nums">{card.phone}</span>
                  </a>
                )}
                {card.whatsapp && card.whatsapp.replace(/[^\d]/g, '') && (
                  <a
                    href={`https://wa.me/${card.whatsapp.replace(/[^\d]/g, '')}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() =>
                      handleDestinationClick({
                        platform_name: 'WhatsApp Chat',
                        custom_label: card.whatsapp || 'WhatsApp',
                        url: `https://wa.me/${card.whatsapp!.replace(/[^\d]/g, '')}`,
                      })
                    }
                    className="min-h-[54px] flex items-center gap-3 rounded-2xl border border-zinc-200 bg-white px-3.5 py-2.5 text-zinc-900 hover:border-zinc-300 hover:bg-zinc-50 transition-all"
                  >
                    <BrandPlatformIcon platform="WhatsApp Chat" size="sm" />
                    <span className="truncate font-medium tabular-nums">{card.whatsapp}</span>
                  </a>
                )}
                {card.email && (
                  <a
                    href={`mailto:${card.email}`}
                    onClick={() =>
                      handleDestinationClick({
                        platform_name: 'Email',
                        custom_label: card.email,
                        url: `mailto:${card.email}`,
                      })
                    }
                    className="min-h-[54px] flex items-center gap-3 rounded-2xl border border-zinc-200 bg-white px-3.5 py-2.5 text-zinc-900 hover:border-zinc-300 hover:bg-zinc-50 transition-all"
                  >
                    <BrandPlatformIcon platform="Email" size="sm" />
                    <span className="truncate font-medium">{card.email}</span>
                  </a>
                )}
                {card.website_url && sanitizeSafeUrl(card.website_url) && (
                  <a
                    href={sanitizeSafeUrl(card.website_url)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() =>
                      handleDestinationClick({
                        platform_name: 'Website',
                        custom_label: card.website_url,
                        url: card.website_url,
                      })
                    }
                    className="min-h-[54px] flex items-center gap-3 rounded-2xl border border-zinc-200 bg-white px-3.5 py-2.5 text-zinc-900 hover:border-zinc-300 hover:bg-zinc-50 transition-all"
                  >
                    <BrandPlatformIcon platform="Website" size="sm" />
                    <span className="truncate font-medium">{card.website_url.replace(/^https?:\/\//, '')}</span>
                  </a>
                )}
                {card.address && (
                  <div className="sm:col-span-2 flex items-start gap-3 rounded-2xl border border-zinc-200 bg-white px-3.5 py-3 text-zinc-700">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-50 border border-zinc-200 text-zinc-700">
                      <MapPin className="h-4 w-4 text-[#EA4335]" aria-hidden="true" />
                    </span>
                    <span className="text-sm leading-snug pt-1">{card.address}</span>
                  </div>
                )}
              </div>
            </section>
          )}

          {!hasSocialLinks && (
            <div className="mt-6 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-6 text-center space-y-3">
              <p className="text-sm text-zinc-600">
                No social or contact links are configured on this card yet.
              </p>
              <button
                type="button"
                onClick={() => setActiveSection('pay')}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-zinc-50 shadow-2xs"
              >
                <IndianRupee className="h-4 w-4" />
                <span>Go to 2. Pay</span>
              </button>
            </div>
          )}
            </div>
          )}

          {/* SECTION 2: PAY (Payment Details with Copy + Open Customer Payment App Directly) */}
          {activeSection === 'pay' && (
            <div id="panel-pay" role="tabpanel" aria-labelledby="tab-pay" className="mt-6 space-y-6">
              {paymentDetails.length > 0 && (
                <section aria-label="Payment details" className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-zinc-500">
                      Payment Details
                    </h2>
                    <span className="text-[11px] font-medium text-zinc-400">Copy &amp; Pay Manually</span>
                  </div>

                  <div className="rounded-2xl border border-zinc-200 bg-white divide-y divide-zinc-100 shadow-[0_1px_2px_rgba(15,23,42,0.04)] overflow-hidden">
                    {paymentDetails.map((item) => {
                      const isCopied = copiedField === item.key;
                      return (
                        <div
                          key={item.key}
                          className="flex items-center justify-between gap-3 px-4 py-3.5"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-[11px] font-medium uppercase tracking-[0.06em] text-zinc-500">
                              {item.label}
                            </div>
                            <div className="mt-0.5 font-mono text-sm font-semibold text-zinc-950 break-all select-all">
                              {item.value}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => copyPaymentField(item.key, item.value)}
                            aria-label={`Copy ${item.label}`}
                            className={`min-h-[40px] shrink-0 inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-950 ${
                              isCopied
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                : 'border-zinc-200 bg-zinc-50 text-zinc-800 hover:border-zinc-300 hover:bg-zinc-100 active:scale-[0.98]'
                            }`}
                          >
                            {isCopied ? (
                              <>
                                <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-zinc-500">
                    Open Payment App
                  </h2>
                  <span className="text-[11px] font-medium text-zinc-400">Scan QR or Pay by Number</span>
                </div>

                <section aria-label="Payment apps" className="space-y-3">
                  {UPI_APP_OPTIONS.map((app) => {
                    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
                    const launchUrl = buildUpiAppLaunchUrl(app.id, ua);
                    return (
                      <a
                        key={app.id}
                        href={launchUrl}
                        onClick={() => handleUpiAppClick(app.clickPlatformName, app.name)}
                        className="min-h-[60px] w-full flex items-center justify-between gap-3.5 rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-zinc-950 shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-zinc-300 hover:bg-zinc-50/80 active:scale-[0.99] transition-all"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <UpiAppBrandMark appId={app.id} />
                          <div className="min-w-0">
                            <div className="text-sm font-semibold truncate text-zinc-950">{app.name}</div>
                            <div className="text-xs truncate text-zinc-500">{app.subtitle}</div>
                          </div>
                        </div>
                        <ArrowUpRight className="h-4 w-4 shrink-0 text-zinc-400" />
                      </a>
                    );
                  })}
                </section>
              </div>
            </div>
          )}



          {/* Quiet Footer */}
          <footer className="mt-8 border-t border-zinc-100 pt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
            <span>
              {data.platform_name || 'RaxQR Studio'} · {pkgMeta.shortName}
            </span>
            <span className="inline-flex items-center gap-2 font-mono tabular-nums text-zinc-500">
              <span>{initialSource === 'nfc' ? 'NFC Tap' : card.nfc_enabled !== 0 ? 'QR & NFC Card' : 'QR Scan'}</span>
              <span aria-hidden="true">·</span>
              <span>{card.serial_id}</span>
            </span>
          </footer>
        </div>
      </main>

      {aiReviewsEnabled && (
        <GoogleReviewChatbotModal
          open={Boolean(reviewBotUrl)}
          serialId={card.serial_id}
          businessName={
            resolveDisplayBusinessName({
              business_name: card.business_name,
              landing_title: card.landing_title,
              headline: card.headline,
              google_review_url: card.google_review_url,
              upi_payee_name: card.upi_payee_name,
              hospitality_name: data.hospitalityBusiness?.name,
            }) || 'this business'
          }
          googleReviewUrl={reviewBotUrl || sanitizeSafeUrl(card.google_review_url) || 'https://g.page/'}
          onClose={() => setReviewBotUrl(null)}
        />
      )}
    </div>
  );
}
