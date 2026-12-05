import { normalizePlanTier } from './packages.ts';
import {
  normalizeDestinationUrl,
  normalizeHexColor,
  normalizePrintFormat,
  sanitizeSafeUrl,
} from './qrLogic.ts';
import {
  isValidBankAccountNumber,
  isValidIfscCode,
  isValidPayPhone,
  isValidUpiId,
  normalizeBankAccountNumber,
  normalizeIfscCode,
  normalizePayPhone,
  normalizeUpiAmount,
  normalizeUpiId,
  sanitizeUpiNote,
} from './upi.ts';

export const ALLOWED_CARD_STATUSES = [
  'active',
  'inactive',
  'draft',
  'assigned',
  'unassigned',
  'archived',
] as const;

export const ALLOWED_VERIFICATION_STATUSES = [
  'unverified',
  'pending',
  'verified',
] as const;

export interface HospitalityMetaSummary {
  id: number | null;
  slug: string;
  name: string;
  category: string;
  menu_title: string;
  opening_hours: string;
}

export function clampText(raw: unknown, maxLen: number): string {
  return String(raw ?? '').trim().slice(0, maxLen);
}

export function safeEmailString(raw: unknown): string {
  return String(raw ?? '').trim().toLowerCase().slice(0, 200);
}

export function nullableFiniteNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = typeof raw === 'number' ? raw : Number(raw);
  return typeof num === 'number' && Number.isFinite(num) ? num : null;
}

export function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

export function normalizeCardUrlField(raw: unknown, maxLen = 1000, fieldLabel = 'URL'): string {
  const s = clampText(raw, maxLen);
  if (!s) return '';
  const safe = sanitizeSafeUrl(s);
  if (!safe) {
    throw new Error(`Enter a valid ${fieldLabel} (e.g. https://...).`);
  }
  return safe.slice(0, maxLen);
}

export function normalizeCardMediaField(raw: unknown, fieldLabel = 'Image'): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (s.startsWith('data:image/')) {
    if (s.length > 450000) {
      throw new Error(`${fieldLabel} exceeds the 450 KB limit. Please re-upload it to compress.`);
    }
    if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(s)) {
      return s;
    }
    throw new Error(`${fieldLabel} must be a valid PNG, JPG, or WebP image.`);
  }
  if ((s.startsWith('/src/assets/') || s.startsWith('/assets/') || s.startsWith('/uploads/')) && !s.includes('..')) {
    return s.slice(0, 1000);
  }
  const safe = sanitizeSafeUrl(s);
  if (safe && (safe.startsWith('http://') || safe.startsWith('https://'))) {
    return safe.slice(0, 1000);
  }
  throw new Error(`Invalid ${fieldLabel} URL.`);
}

function coerceStoredUrlField(raw: unknown, maxLen = 1000): string {
  const s = clampText(raw, maxLen);
  if (!s) return '';
  const safe = sanitizeSafeUrl(s);
  return safe ? safe.slice(0, maxLen) : '';
}

function coerceStoredMediaField(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (s.startsWith('data:image/')) {
    if (s.length <= 450000 && /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(s)) {
      return s;
    }
    return '';
  }
  if ((s.startsWith('/src/assets/') || s.startsWith('/assets/') || s.startsWith('/uploads/')) && !s.includes('..')) {
    return s.slice(0, 1000);
  }
  const safe = sanitizeSafeUrl(s);
  if (safe && (safe.startsWith('http://') || safe.startsWith('https://'))) {
    return safe.slice(0, 1000);
  }
  return '';
}

export function parseCustomConfigObject(body: Record<string, unknown>): Record<string, unknown> {
  if (isPlainRecord(body.custom_card_config)) {
    return body.custom_card_config;
  }
  if (typeof body.custom_card_config_json === 'string' && body.custom_card_config_json.trim()) {
    try {
      const parsed = JSON.parse(body.custom_card_config_json);
      if (isPlainRecord(parsed)) return parsed;
    } catch {
      return {};
    }
  }
  if (isPlainRecord(body.customCardConfig)) {
    return body.customCardConfig;
  }
  if (typeof body.customCardConfigJson === 'string' && body.customCardConfigJson.trim()) {
    try {
      const parsed = JSON.parse(body.customCardConfigJson);
      if (isPlainRecord(parsed)) return parsed;
    } catch {
      return {};
    }
  }
  return {};
}

export function sanitizeAdminDestinationsInput(
  rawList: unknown,
  cardId: number
): Array<Record<string, unknown>> {
  if (!Array.isArray(rawList)) return [];
  const out: Array<Record<string, unknown>> = [];
  for (const raw of rawList.slice(0, 30)) {
    if (!isPlainRecord(raw)) continue;
    const rawUrl = String(raw.url || '').trim();
    if (!rawUrl) continue;
    const platformName = clampText(raw.platform_name || 'Custom URL', 80) || 'Custom URL';
    const safeUrl = normalizeDestinationUrl(rawUrl, platformName);
    if (!safeUrl) {
      throw new Error(`Invalid destination link URL: ${rawUrl.slice(0, 80)}`);
    }
    out.push({
      id: out.length + 1,
      qr_card_id: cardId,
      platform_name: platformName,
      custom_label: clampText(raw.custom_label || platformName, 120) || platformName,
      url: safeUrl.slice(0, 1000),
      custom_icon: clampText(raw.custom_icon || 'link', 40) || 'link',
      display_order: out.length + 1,
      is_active: raw.is_active === 0 || raw.is_active === false ? 0 : 1,
    });
  }
  return out;
}

function sanitizeStoredDestinationsFallback(rawList: unknown, cardId: number): Array<Record<string, unknown>> {
  if (!Array.isArray(rawList)) return [];
  const out: Array<Record<string, unknown>> = [];
  for (const raw of rawList.slice(0, 30)) {
    if (!isPlainRecord(raw)) continue;
    const url = clampText(raw.url, 1000);
    if (!url) continue;
    const platformName = clampText(raw.platform_name || 'Custom URL', 80) || 'Custom URL';
    out.push({
      id: nullableFiniteNumber(raw.id) ?? out.length + 1,
      qr_card_id: nullableFiniteNumber(raw.qr_card_id) ?? cardId,
      platform_name: platformName,
      custom_label: clampText(raw.custom_label || platformName, 120) || platformName,
      url,
      custom_icon: clampText(raw.custom_icon || 'link', 40) || 'link',
      display_order: nullableFiniteNumber(raw.display_order) ?? out.length + 1,
      is_active: raw.is_active === 0 || raw.is_active === false ? 0 : 1,
    });
  }
  return out;
}

export const CARD_ALLOWED_KEYS = [
  'id', 'card_uuid', 'serial_id', 'batch_id', 'template_id', 'customer_id',
  'hospitality_business_id', 'plan_tier', 'business_name', 'card_title',
  'card_description', 'headline', 'subheadline', 'landing_title',
  'landing_description', 'google_review_url', 'website_url', 'phone',
  'whatsapp', 'email', 'address', 'logo_url', 'cover_image_url',
  'upi_id', 'pay_phone', 'bank_account_number', 'bank_ifsc_code',
  'upi_payee_name', 'upi_amount', 'upi_note',
  'custom_card_artwork_url', 'custom_card_config', 'custom_design_notes',
  'print_format', 'serial_id_color', 'nfc_enabled', 'nfc_tag_uid',
  'status', 'verification_status', 'is_deleted', 'deleted_at',
  'ownerEmail', 'ownerName', 'ownerBusinessName', 'destinations',
  'adminEmails', 'createdAt', 'updatedAt',
] as const;

export const CARD_ALLOWED_KEY_SET = new Set<string>(CARD_ALLOWED_KEYS);

export const PUBLIC_CARD_ALLOWED_KEYS = [
  'card_doc_id', 'id', 'serial_id', 'plan_tier', 'hospitality_business_id',
  'hospitality_slug', 'hospitality_name', 'hospitality_category',
  'hospitality_menu_title', 'hospitality_opening_hours', 'business_name',
  'card_title', 'headline', 'subheadline', 'landing_title',
  'landing_description', 'google_review_url', 'website_url', 'phone',
  'whatsapp', 'email', 'address', 'logo_url', 'cover_image_url',
  'upi_id', 'pay_phone', 'bank_account_number', 'bank_ifsc_code',
  'upi_payee_name', 'upi_amount', 'upi_note',
  'nfc_enabled', 'status', 'is_deleted', 'destinations',
  'createdAt', 'updatedAt',
] as const;

export const PUBLIC_CARD_ALLOWED_KEY_SET = new Set<string>(PUBLIC_CARD_ALLOWED_KEYS);

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export function isFirestoreTimestampLike(val: unknown): boolean {
  if (!val || typeof val !== 'object') return false;
  const rec = val as Record<string, unknown>;
  if (typeof rec.toDate === 'function' && typeof rec.seconds === 'number') {
    return true;
  }
  return typeof rec._seconds === 'number' && typeof rec._nanoseconds === 'number';
}

export function safeCardUuid(raw: unknown, fallbackUuid?: string): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (VALID_ID_RE.test(trimmed)) return trimmed;
  }
  if (typeof fallbackUuid === 'string' && VALID_ID_RE.test(fallbackUuid.trim())) {
    return fallbackUuid.trim();
  }
  const generated =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `uuid-${Date.now()}`;
  return generated.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
}

export function hasValidImmutableCardFields(cur: unknown): boolean {
  if (!isPlainRecord(cur)) return false;
  if (typeof cur.id !== 'number' || !Number.isFinite(cur.id)) return false;
  if (typeof cur.card_uuid !== 'string' || !VALID_ID_RE.test(cur.card_uuid)) return false;
  if (typeof cur.serial_id !== 'string' || !VALID_ID_RE.test(cur.serial_id)) return false;
  if (!isFirestoreTimestampLike(cur.createdAt)) return false;
  return true;
}

export function getUnknownCardKeys(cur: unknown): string[] {
  if (!isPlainRecord(cur)) return [];
  return Object.keys(cur).filter((key) => !CARD_ALLOWED_KEY_SET.has(key));
}

export function shouldReplaceFullCardDoc(cur: unknown): boolean {
  if (!hasValidImmutableCardFields(cur)) return true;
  return getUnknownCardKeys(cur).length > 0;
}

export function hasValidImmutablePublicCardFields(existingPub: unknown): boolean {
  if (!isPlainRecord(existingPub)) return false;
  if (typeof existingPub.card_doc_id !== 'string' || !VALID_ID_RE.test(existingPub.card_doc_id)) return false;
  if (typeof existingPub.id !== 'number' || !Number.isFinite(existingPub.id)) return false;
  if (typeof existingPub.serial_id !== 'string' || !VALID_ID_RE.test(existingPub.serial_id)) return false;
  if (!isFirestoreTimestampLike(existingPub.createdAt)) return false;
  return true;
}

export function getUnknownPublicCardKeys(existingPub: unknown): string[] {
  if (!isPlainRecord(existingPub)) return [];
  return Object.keys(existingPub).filter((key) => !PUBLIC_CARD_ALLOWED_KEY_SET.has(key));
}

export function shouldReplaceFullPublicCardDoc(existingPub: unknown): boolean {
  if (!hasValidImmutablePublicCardFields(existingPub)) return true;
  return getUnknownPublicCardKeys(existingPub).length > 0;
}

export function omitImmutableCardFields(payload: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload)) {
    if (k === 'id' || k === 'card_uuid' || k === 'serial_id' || k === 'createdAt') continue;
    out[k] = v;
  }
  return out;
}

export function omitImmutablePublicCardFields(payload: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload)) {
    if (k === 'card_doc_id' || k === 'id' || k === 'serial_id' || k === 'createdAt') continue;
    out[k] = v;
  }
  return out;
}

export const OPTIONAL_PAYMENT_KEYS = [
  'pay_phone',
  'bank_account_number',
  'bank_ifsc_code',
] as const;

export function omitUnsetEmptyOptionalKeys(
  payload: Record<string, unknown>,
  existingDoc: Record<string, unknown> | null | undefined,
  keys: readonly string[] = OPTIONAL_PAYMENT_KEYS
): Record<string, unknown> {
  const keySet = new Set(keys);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload)) {
    if (keySet.has(k) && v === '' && !(existingDoc && k in existingDoc)) {
      continue;
    }
    out[k] = v;
  }
  return out;
}

export function buildAdminCardUpdatePayload(params: {
  cur: Record<string, unknown>;
  body: Record<string, unknown>;
  adminEmails: string[];
  updatedAtValue: unknown;
  fallbackId?: number;
  fallbackUuid?: string;
  fallbackCreatedAt?: unknown;
}): Record<string, unknown> {
  const { cur, body, adminEmails, updatedAtValue, fallbackId, fallbackUuid, fallbackCreatedAt } = params;
  const cardId = nullableFiniteNumber(cur.id) ?? nullableFiniteNumber(fallbackId) ?? Date.now() * 1000;
  const serialId = clampText(cur.serial_id, 64) || `RAX-${cardId}`;

  const nextBusinessName =
    clampText(body.business_name ?? cur.business_name, 180) ||
    clampText(cur.business_name, 180) ||
    'Business';
  const nextCardTitle =
    clampText(body.card_title ?? cur.card_title, 180) ||
    clampText(cur.card_title, 180) ||
    serialId;

  let nextOwnerEmail = safeEmailString(cur.ownerEmail);
  let nextOwnerName = clampText(cur.ownerName, 120);
  let nextOwnerBiz = clampText(cur.ownerBusinessName, 180);
  if (body.unlink_owner) {
    nextOwnerEmail = '';
    nextOwnerName = '';
    nextOwnerBiz = '';
  } else if (body.owner_email !== undefined) {
    const cleaned = safeEmailString(body.owner_email);
    if (cleaned && !cleaned.includes('@')) {
      throw new Error('Enter a valid Business Owner email address.');
    }
    nextOwnerEmail = cleaned;
    nextOwnerName = clampText(body.owner_name ?? (cleaned ? cur.ownerName || nextBusinessName : ''), 120);
    nextOwnerBiz = cleaned ? nextBusinessName : '';
  }

  const nextDestinations = Array.isArray(body.destinations)
    ? sanitizeAdminDestinationsInput(body.destinations, cardId)
    : sanitizeStoredDestinationsFallback(cur.destinations, cardId);

  const nextPlanTier =
    body.plan_tier !== undefined ? normalizePlanTier(body.plan_tier) : normalizePlanTier(cur.plan_tier);

  const candidateStatus = body.status !== undefined ? String(body.status) : String(cur.status || 'active');
  const nextStatus = (ALLOWED_CARD_STATUSES as readonly string[]).includes(candidateStatus)
    ? candidateStatus
    : (ALLOWED_CARD_STATUSES as readonly string[]).includes(String(cur.status))
      ? String(cur.status)
      : 'active';

  const curVerStatus = String(cur.verification_status || 'unverified');
  const nextVerificationStatus = (ALLOWED_VERIFICATION_STATUSES as readonly string[]).includes(curVerStatus)
    ? curVerStatus
    : 'unverified';

  let nextUpiId = clampText(cur.upi_id, 120);
  if (body.upi_id !== undefined) {
    const cleanedUpi = normalizeUpiId(body.upi_id);
    if (cleanedUpi && !isValidUpiId(cleanedUpi)) {
      throw new Error('Enter a valid UPI ID (e.g. merchant@okaxis or 9876543210@ybl).');
    }
    nextUpiId = cleanedUpi;
  }

  let nextPayPhone = clampText(cur.pay_phone, 32);
  if (body.pay_phone !== undefined) {
    const cleanedPayPhone = normalizePayPhone(body.pay_phone);
    if (cleanedPayPhone && !isValidPayPhone(cleanedPayPhone)) {
      throw new Error('Enter a valid Business Pay Number (7 to 15 digits).');
    }
    nextPayPhone = cleanedPayPhone;
  }

  let nextBankAcc = clampText(cur.bank_account_number, 40);
  if (body.bank_account_number !== undefined) {
    const cleanedAcc = normalizeBankAccountNumber(body.bank_account_number);
    if (cleanedAcc && !isValidBankAccountNumber(cleanedAcc)) {
      throw new Error('Enter a valid Bank Account Number (6 to 34 letters/digits).');
    }
    nextBankAcc = cleanedAcc;
  }

  let nextIfsc = clampText(cur.bank_ifsc_code, 20);
  if (body.bank_ifsc_code !== undefined) {
    const cleanedIfsc = normalizeIfscCode(body.bank_ifsc_code);
    if (cleanedIfsc && !isValidIfscCode(cleanedIfsc)) {
      throw new Error('Enter a valid 11-character IFSC Code (e.g. SBIN0001234).');
    }
    nextIfsc = cleanedIfsc;
  }

  const incomingCustomConfig =
    body.custom_card_config !== undefined ||
    body.custom_card_config_json !== undefined ||
    body.customCardConfig !== undefined ||
    body.customCardConfigJson !== undefined
      ? parseCustomConfigObject(body)
      : null;

  const existingCustomConfig = isPlainRecord(cur.custom_card_config) ? cur.custom_card_config : {};
  const mergedCustomConfig = incomingCustomConfig
    ? { ...existingCustomConfig, ...incomingCustomConfig }
    : existingCustomConfig;

  const nextTemplateId =
    body.template_id !== undefined
      ? nullableFiniteNumber(body.template_id)
      : nullableFiniteNumber(cur.template_id);

  const safeAdmins = adminEmails
    .map((e) => safeEmailString(e))
    .filter(Boolean)
    .slice(0, 15);

  const resolvedCreatedAt = isFirestoreTimestampLike(cur.createdAt)
    ? cur.createdAt
    : fallbackCreatedAt !== undefined
      ? fallbackCreatedAt
      : cur.createdAt;

  return {
    id: cardId,
    card_uuid: safeCardUuid(cur.card_uuid, fallbackUuid),
    serial_id: serialId,
    batch_id: nullableFiniteNumber(cur.batch_id),
    template_id: nextTemplateId,
    customer_id: nullableFiniteNumber(cur.customer_id),
    hospitality_business_id: nullableFiniteNumber(cur.hospitality_business_id),
    plan_tier: nextPlanTier,
    business_name: nextBusinessName,
    card_title: nextCardTitle,
    card_description: clampText(body.card_description ?? cur.card_description, 800),
    headline: clampText(body.headline ?? cur.headline, 240),
    subheadline: clampText(body.subheadline ?? cur.subheadline, 360),
    landing_title: clampText(body.landing_title ?? cur.landing_title, 240),
    landing_description: clampText(body.landing_description ?? cur.landing_description, 2000),
    google_review_url:
      body.google_review_url !== undefined
        ? normalizeCardUrlField(body.google_review_url, 1000, 'Google Review URL')
        : coerceStoredUrlField(cur.google_review_url, 1000),
    website_url:
      body.website_url !== undefined
        ? normalizeCardUrlField(body.website_url, 1000, 'Business Website URL')
        : coerceStoredUrlField(cur.website_url, 1000),
    phone: clampText(body.phone ?? cur.phone, 60),
    whatsapp: clampText(body.whatsapp ?? cur.whatsapp, 60),
    email: clampText(body.email ?? cur.email, 200),
    address: clampText(body.address ?? cur.address, 400),
    logo_url:
      body.logo_url !== undefined
        ? normalizeCardMediaField(body.logo_url, 'Logo image')
        : coerceStoredMediaField(cur.logo_url),
    cover_image_url:
      body.cover_image_url !== undefined
        ? normalizeCardMediaField(body.cover_image_url, 'Cover image')
        : coerceStoredMediaField(cur.cover_image_url),
    upi_id: nextUpiId,
    pay_phone: nextPayPhone,
    bank_account_number: nextBankAcc,
    bank_ifsc_code: nextIfsc,
    upi_payee_name:
      body.upi_payee_name !== undefined
        ? clampText(body.upi_payee_name, 120)
        : clampText(cur.upi_payee_name, 120),
    upi_amount:
      body.upi_amount !== undefined
        ? normalizeUpiAmount(body.upi_amount).slice(0, 20)
        : clampText(cur.upi_amount, 20),
    upi_note:
      body.upi_note !== undefined
        ? sanitizeUpiNote(body.upi_note).slice(0, 120)
        : clampText(cur.upi_note, 120),
    custom_card_artwork_url:
      body.custom_card_artwork_url !== undefined
        ? normalizeCardMediaField(body.custom_card_artwork_url, 'Custom card artwork')
        : coerceStoredMediaField(cur.custom_card_artwork_url),
    custom_card_config: mergedCustomConfig,
    custom_design_notes: clampText(body.custom_design_notes ?? cur.custom_design_notes, 1000),
    print_format: normalizePrintFormat(body.print_format ?? cur.print_format, '4.72x4.72'),
    serial_id_color:
      body.serial_id_color !== undefined
        ? clampText(normalizeHexColor(String(body.serial_id_color || '')) || '', 32)
        : clampText(cur.serial_id_color, 32),
    nfc_enabled:
      body.nfc_enabled !== undefined
        ? body.nfc_enabled === false || body.nfc_enabled === 0
          ? 0
          : 1
        : cur.nfc_enabled === 0 || cur.nfc_enabled === false
          ? 0
          : 1,
    nfc_tag_uid: clampText(body.nfc_tag_uid ?? cur.nfc_tag_uid, 128),
    status: nextStatus,
    verification_status: nextVerificationStatus,
    is_deleted: cur.is_deleted === 1 || cur.is_deleted === true ? 1 : 0,
    deleted_at:
      typeof cur.deleted_at === 'string' && cur.deleted_at.trim()
        ? clampText(cur.deleted_at, 60)
        : null,
    ownerEmail: nextOwnerEmail,
    ownerName: nextOwnerName,
    ownerBusinessName: nextOwnerBiz,
    destinations: nextDestinations,
    adminEmails: safeAdmins,
    ...(resolvedCreatedAt !== undefined ? { createdAt: resolvedCreatedAt } : {}),
    updatedAt: updatedAtValue,
  };
}

export function buildPublicCardProjectionPayload(params: {
  cardData: Record<string, unknown>;
  hospitalityMeta: HospitalityMetaSummary | null;
  includeCreatedAt: boolean;
  timestampValue: unknown;
  existingCreatedAt?: unknown;
}): Record<string, unknown> {
  const { cardData, hospitalityMeta, includeCreatedAt, timestampValue, existingCreatedAt } = params;
  const base: Record<string, unknown> = {
    card_doc_id: String(cardData.id),
    id: Number(cardData.id),
    serial_id: String(cardData.serial_id),
    plan_tier: normalizePlanTier(cardData.plan_tier),
    hospitality_business_id:
      hospitalityMeta?.id ?? nullableFiniteNumber(cardData.hospitality_business_id),
    hospitality_slug: clampText(hospitalityMeta?.slug || '', 140),
    hospitality_name: clampText(hospitalityMeta?.name || '', 180),
    hospitality_category: clampText(hospitalityMeta?.category || '', 40),
    hospitality_menu_title: clampText(hospitalityMeta?.menu_title || '', 200),
    hospitality_opening_hours: clampText(hospitalityMeta?.opening_hours || '', 160),
    business_name: clampText(cardData.business_name, 180) || 'Business',
    card_title: clampText(cardData.card_title, 180) || clampText(cardData.serial_id, 64) || 'QR Card',
    headline: clampText(cardData.headline, 240),
    subheadline: clampText(cardData.subheadline, 360),
    landing_title: clampText(cardData.landing_title, 240),
    landing_description: clampText(cardData.landing_description, 2000),
    google_review_url: clampText(cardData.google_review_url, 1000),
    website_url: clampText(cardData.website_url, 1000),
    phone: clampText(cardData.phone, 60),
    whatsapp: clampText(cardData.whatsapp, 60),
    email: clampText(cardData.email, 200),
    address: clampText(cardData.address, 400),
    logo_url: coerceStoredMediaField(cardData.logo_url),
    cover_image_url: coerceStoredMediaField(cardData.cover_image_url),
    upi_id: clampText(cardData.upi_id, 120),
    pay_phone: clampText(cardData.pay_phone, 32),
    bank_account_number: clampText(cardData.bank_account_number, 40),
    bank_ifsc_code: clampText(cardData.bank_ifsc_code, 20),
    upi_payee_name: clampText(cardData.upi_payee_name, 120),
    upi_amount: clampText(cardData.upi_amount, 20),
    upi_note: clampText(cardData.upi_note, 120),
    nfc_enabled: cardData.nfc_enabled === 0 || cardData.nfc_enabled === false ? 0 : 1,
    status: String(cardData.status || 'active'),
    is_deleted: cardData.is_deleted === 1 || cardData.is_deleted === true ? 1 : 0,
    destinations: Array.isArray(cardData.destinations) ? cardData.destinations.slice(0, 30) : [],
    updatedAt: timestampValue,
  };
  if (includeCreatedAt) {
    base.createdAt = isFirestoreTimestampLike(existingCreatedAt) ? existingCreatedAt : timestampValue;
  }
  return base;
}

export function shouldCreatePublicCardDoc(
  pubSnap: { exists: () => boolean } | null | undefined
): boolean {
  return Boolean(pubSnap && !pubSnap.exists());
}
