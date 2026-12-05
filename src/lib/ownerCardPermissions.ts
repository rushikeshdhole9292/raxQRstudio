import { normalizeDestinationUrl, sanitizeSafeUrl } from './qrLogic.ts';
import {
  isValidUpiId,
  normalizeBankAccountNumber,
  normalizeIfscCode,
  normalizePayPhone,
  normalizeUpiAmount,
  normalizeUpiId,
  sanitizeUpiNote,
} from './upi.ts';

export const OWNER_EDITABLE_CARD_FIELDS = [
  'headline',
  'subheadline',
  'landing_title',
  'landing_description',
  'google_review_url',
  'website_url',
  'phone',
  'whatsapp',
  'email',
  'address',
  'logo_url',
  'cover_image_url',
  'upi_id',
  'pay_phone',
  'bank_account_number',
  'bank_ifsc_code',
  'upi_payee_name',
  'upi_amount',
  'upi_note',
] as const;

export type OwnerEditableCardField = (typeof OWNER_EDITABLE_CARD_FIELDS)[number];

export interface OwnerCardUpdatePayload {
  headline: string;
  subheadline: string;
  landing_title: string;
  landing_description: string;
  google_review_url: string;
  website_url: string;
  phone: string;
  whatsapp: string;
  email: string;
  address: string;
  logo_url: string;
  cover_image_url: string;
  upi_id: string;
  pay_phone: string;
  bank_account_number: string;
  bank_ifsc_code: string;
  upi_payee_name: string;
  upi_amount: string;
  upi_note: string;
}

export interface OwnerDestinationInput {
  platform_name: string;
  custom_label: string;
  url: string;
  custom_icon: string;
  display_order: number;
  is_active: number;
}

function clampText(raw: unknown, fallback: string, maxLen: number): string {
  if (raw === undefined) return fallback;
  return String(raw ?? '').trim().slice(0, maxLen);
}

const SAFE_RASTER_DATA_RE = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/;

export function sanitizeOwnerMediaUrl(raw: unknown, fallback = '', fieldLabel = 'Image'): string {
  if (raw === undefined) return fallback;
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:image/')) {
    if (trimmed.length > 450000) {
      throw new Error(`${fieldLabel} exceeds the 450 KB storage limit. Please re-upload it so it can be compressed.`);
    }
    if (!SAFE_RASTER_DATA_RE.test(trimmed)) {
      throw new Error(`${fieldLabel} must be a PNG, JPG, or WebP image.`);
    }
    return trimmed;
  }
  if ((trimmed.startsWith('/uploads/') || trimmed.startsWith('/assets/') || trimmed.startsWith('/src/assets/')) && !trimmed.includes('..')) {
    return trimmed.slice(0, 1000);
  }
  const safe = sanitizeSafeUrl(trimmed);
  if (safe) {
    const lower = safe.toLowerCase();
    if (lower.startsWith('http://') || lower.startsWith('https://')) {
      return safe.slice(0, 1000);
    }
  }
  throw new Error(`Invalid ${fieldLabel} URL.`);
}

function sanitizeOwnerLinkField(raw: unknown, fallback: string, fieldLabel: string): string {
  if (raw === undefined) return fallback;
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return '';
  const safe = sanitizeSafeUrl(trimmed);
  if (!safe) {
    throw new Error(`Enter a valid ${fieldLabel} (e.g. https://...).`);
  }
  return safe.slice(0, 1000);
}

function sanitizeOwnerUpiIdField(raw: unknown, fallback: string): string {
  if (raw === undefined) return fallback;
  const normalized = normalizeUpiId(raw);
  if (!normalized) return '';
  return isValidUpiId(normalized) ? normalized : '';
}

/**
 * Strictly extracts ONLY owner-editable public landing page fields (headline,
 * copy, contact details, logo, background/cover image, and direct UPI settings).
 * All admin-controlled fields (serial_id, plan_tier, template_id, status,
 * nfc_enabled, business_name, custom_card_artwork_url, owner_id, etc.) are
 * intentionally ignored.
 */
export function buildOwnerCardUpdatePayload(
  input: Record<string, unknown> | null | undefined,
  existing: Partial<Record<OwnerEditableCardField, unknown>> = {}
): OwnerCardUpdatePayload {
  const b = input && typeof input === 'object' ? input : {};
  return {
    headline: clampText(b.headline, String(existing.headline ?? ''), 240),
    subheadline: clampText(b.subheadline, String(existing.subheadline ?? ''), 360),
    landing_title: clampText(b.landing_title, String(existing.landing_title ?? ''), 240),
    landing_description: clampText(b.landing_description, String(existing.landing_description ?? ''), 2000),
    google_review_url: sanitizeOwnerLinkField(
      b.google_review_url,
      String(existing.google_review_url ?? ''),
      'Google Review URL'
    ),
    website_url: sanitizeOwnerLinkField(
      b.website_url,
      String(existing.website_url ?? ''),
      'Business Website URL'
    ),
    phone: clampText(b.phone, String(existing.phone ?? ''), 60),
    whatsapp: clampText(b.whatsapp, String(existing.whatsapp ?? ''), 60),
    email: clampText(b.email, String(existing.email ?? ''), 200),
    address: clampText(b.address, String(existing.address ?? ''), 400),
    logo_url: sanitizeOwnerMediaUrl(b.logo_url, String(existing.logo_url ?? ''), 'Logo image'),
    cover_image_url: sanitizeOwnerMediaUrl(b.cover_image_url, String(existing.cover_image_url ?? ''), 'Background image'),
    upi_id: sanitizeOwnerUpiIdField(b.upi_id, String(existing.upi_id ?? '')),
    pay_phone:
      b.pay_phone === undefined
        ? normalizePayPhone(existing.pay_phone)
        : normalizePayPhone(b.pay_phone),
    bank_account_number:
      b.bank_account_number === undefined
        ? normalizeBankAccountNumber(existing.bank_account_number)
        : normalizeBankAccountNumber(b.bank_account_number),
    bank_ifsc_code:
      b.bank_ifsc_code === undefined
        ? normalizeIfscCode(existing.bank_ifsc_code)
        : normalizeIfscCode(b.bank_ifsc_code),
    upi_payee_name: clampText(b.upi_payee_name, String(existing.upi_payee_name ?? ''), 120),
    upi_amount: b.upi_amount === undefined ? normalizeUpiAmount(existing.upi_amount) : normalizeUpiAmount(b.upi_amount),
    upi_note: b.upi_note === undefined ? sanitizeUpiNote(existing.upi_note) : sanitizeUpiNote(b.upi_note),
  };
}

export function sanitizeOwnerDestinations(rawList: unknown): OwnerDestinationInput[] {
  if (!Array.isArray(rawList)) return [];
  const out: OwnerDestinationInput[] = [];
  for (const item of rawList.slice(0, 30)) {
    if (!item || typeof item !== 'object') continue;
    const d = item as Record<string, unknown>;
    const rawUrl = String(d.url || '').trim();
    if (!rawUrl) continue;
    const platformName = String(d.platform_name || 'Custom URL').trim().slice(0, 80) || 'Custom URL';
    const safeUrl = normalizeDestinationUrl(rawUrl, platformName);
    if (!safeUrl) {
      throw new Error(`Invalid destination link URL: ${rawUrl.slice(0, 80)}`);
    }
    const customLabel = String(d.custom_label || platformName).trim().slice(0, 120) || platformName;
    const customIcon = String(d.custom_icon || 'link').trim().slice(0, 40) || 'link';
    out.push({
      platform_name: platformName,
      custom_label: customLabel,
      url: safeUrl.slice(0, 1000),
      custom_icon: customIcon,
      display_order: out.length + 1,
      is_active: d.is_active === 0 || d.is_active === false ? 0 : 1,
    });
  }
  return out;
}
