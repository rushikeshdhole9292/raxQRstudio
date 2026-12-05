import { sanitizeReviewChatMessage } from './qrLogic.ts';

export type UpiAppId = 'phonepe' | 'gpay' | 'paytm' | 'bhim' | 'generic';

export interface UpiAppOption {
  id: UpiAppId;
  name: string;
  subtitle: string;
  clickPlatformName: string;
}

export const UPI_APP_OPTIONS: UpiAppOption[] = [
  {
    id: 'phonepe',
    name: 'PhonePe',
    subtitle: 'Open PhonePe · Scan QR or pay',
    clickPlatformName: 'Pay App - PhonePe',
  },
  {
    id: 'gpay',
    name: 'Google Pay',
    subtitle: 'Open GPay · Scan QR or pay',
    clickPlatformName: 'Pay App - Google Pay',
  },
  {
    id: 'paytm',
    name: 'Paytm',
    subtitle: 'Open Paytm · Scan QR or pay',
    clickPlatformName: 'Pay App - Paytm',
  },
  {
    id: 'bhim',
    name: 'BHIM',
    subtitle: 'Open BHIM · Scan QR or pay',
    clickPlatformName: 'Pay App - BHIM',
  },
];

/**
 * Builds a clean app-launcher URL that opens the customer's payment app directly
 * (no owner UPI ID or transaction parameters) so the customer can scan a QR code
 * or enter a mobile number / UPI ID as they wish.
 */
export function buildUpiAppLaunchUrl(app: UpiAppId, userAgent = ''): string {
  const isAndroid = /android/i.test(userAgent);

  switch (app) {
    case 'phonepe':
      return isAndroid
        ? 'intent://#Intent;scheme=phonepe;package=com.phonepe.app;S.browser_fallback_url=https%3A%2F%2Fplay.google.com%2Fstore%2Fapps%2Fdetails%3Fid%3Dcom.phonepe.app;end;'
        : 'phonepe://';
    case 'gpay':
      return isAndroid
        ? 'intent://#Intent;scheme=tez;package=com.google.android.apps.nbu.paisa.user;S.browser_fallback_url=https%3A%2F%2Fplay.google.com%2Fstore%2Fapps%2Fdetails%3Fid%3Dcom.google.android.apps.nbu.paisa.user;end;'
        : 'gpay://';
    case 'paytm':
      return isAndroid
        ? 'intent://#Intent;scheme=paytmmp;package=net.one97.paytm;S.browser_fallback_url=https%3A%2F%2Fplay.google.com%2Fstore%2Fapps%2Fdetails%3Fid%3Dnet.one97.paytm;end;'
        : 'paytmmp://';
    case 'bhim':
    case 'generic':
    default:
      return isAndroid
        ? 'intent://#Intent;scheme=bhim;package=in.org.npci.upiapp;S.browser_fallback_url=https%3A%2F%2Fplay.google.com%2Fstore%2Fapps%2Fdetails%3Fid%3Din.org.npci.upiapp;end;'
        : 'bhim://';
  }
}

const UPI_ID_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,64}(?:[.-][a-zA-Z0-9]{1,32})*$/;

export function normalizeUpiId(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .replace(/\s+/g, '')
    .slice(0, 120);
}

export function isValidUpiId(raw: unknown): boolean {
  const clean = normalizeUpiId(raw);
  if (!clean || clean.length > 120) return false;
  return UPI_ID_REGEX.test(clean);
}

export function normalizePayPhone(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .replace(/[^\d+\-\s()]/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 32);
}

export function isValidPayPhone(raw: unknown): boolean {
  const clean = normalizePayPhone(raw);
  if (!clean) return false;
  const digits = clean.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

export function normalizeBankAccountNumber(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 40);
}

export function isValidBankAccountNumber(raw: unknown): boolean {
  const clean = normalizeBankAccountNumber(raw);
  if (!clean) return false;
  return /^[A-Z0-9]{6,34}$/.test(clean);
}

export function normalizeIfscCode(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 20);
}

export function isValidIfscCode(raw: unknown): boolean {
  const clean = normalizeIfscCode(raw);
  if (!clean) return false;
  return /^[A-Z]{4}0[A-Z0-9]{6}$/.test(clean);
}

export interface UpiVpaClassification {
  type: 'merchant' | 'personal' | 'invalid';
  hint: string;
}

const MERCHANT_HANDLE_SUFFIXES = [
  '@okbizaxis',
  '@okbizicici',
  '@okbizhdfcbank',
  '@okbizsbi',
  '@ptys',
  '@pthdfc',
  '@ptsbi',
  '@ptaxis',
  '@fbpe',
  '@rapl',
];

/**
 * Classifies whether a UPI ID matches a known verified Indian merchant/business
 * VPA format (PhonePe Business, Google Pay for Business, Paytm for Business, BharatPe)
 * versus a personal/P2P savings-account handle. NPCI applies UPI Risk Policy limits
 * or blocks browser-initiated payment intents targeting personal VPAs.
 */
export function classifyUpiVpa(raw: unknown): UpiVpaClassification {
  const clean = normalizeUpiId(raw).toLowerCase();
  if (!isValidUpiId(clean)) {
    return {
      type: 'invalid',
      hint: 'Enter a valid UPI ID such as name@okaxis or merchant@okbizaxis.',
    };
  }

  const atIdx = clean.indexOf('@');
  const localPart = clean.slice(0, atIdx);
  const handle = clean.slice(atIdx);

  const isMerchantHandle = MERCHANT_HANDLE_SUFFIXES.some((suffix) => handle === suffix);
  const isPhonePeBusiness = /^q\d{5,}$/.test(localPart) && /^@(ybl|ibl|axl)$/.test(handle);
  const isPaytmBusiness = localPart.startsWith('paytmqr') || localPart.startsWith('paytm-');
  const isPosOrGatewayPrefix =
    /^(bharatpe|pinelabs|ezetap|mswipe|mab|merchant|store|shop|pos)\./.test(localPart) ||
    localPart.startsWith('bharatpe');

  if (isMerchantHandle || isPhonePeBusiness || isPaytmBusiness || isPosOrGatewayPrefix) {
    return {
      type: 'merchant',
      hint: 'Verified Business/Merchant UPI format detected — supports smooth 1-tap PhonePe, GPay & Paytm payments.',
    };
  }

  return {
    type: 'personal',
    hint: 'Personal UPI ID detected: NPCI restricts browser payment links to personal IDs ("UPI risk policy"). Use Copy UPI ID to pay inside the app, or switch to a free Business/Merchant UPI ID for 1-tap links.',
  };
}

export function normalizeUpiAmount(raw: unknown): string {
  const trimmed = String(raw ?? '')
    .trim()
    .replace(/[₹,\s]/g, '');
  if (!trimmed) return '';
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) return '';
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num <= 0 || num > 100000) return '';
  return Number.isInteger(num) ? String(num) : num.toFixed(2);
}

export function sanitizeUpiNote(raw: unknown): string {
  return sanitizeReviewChatMessage(String(raw ?? ''), 80);
}

export function sanitizeUpiPayeeName(raw: unknown, fallback = 'Merchant'): string {
  const clean = sanitizeReviewChatMessage(String(raw ?? ''), 80);
  return clean || fallback;
}

export interface BuildUpiUriParams {
  upiId: string;
  payeeName: string;
  amount?: string;
  note?: string;
}

/**
 * Constructs a direct NPCI UPI intent URI or app-specific deep link with zero
 * third-party gateway intermediaries. Returns null when the UPI ID is invalid.
 */
export function buildUpiPaymentUri(
  app: UpiAppId,
  params: BuildUpiUriParams
): string | null {
  const pa = normalizeUpiId(params.upiId);
  if (!isValidUpiId(pa)) return null;

  const pn = sanitizeUpiPayeeName(params.payeeName);
  const am = normalizeUpiAmount(params.amount);
  const tn = sanitizeUpiNote(params.note);

  const query = new URLSearchParams();
  query.set('pa', pa);
  query.set('pn', pn);
  if (am) {
    query.set('am', am);
  }
  query.set('cu', 'INR');
  if (tn) {
    query.set('tn', tn);
  }

  // NPCI / Indian UPI apps expect %20 rather than + for spaces in payee/note names
  const qs = query.toString().replace(/\+/g, '%20');

  switch (app) {
    case 'phonepe':
      return `phonepe://pay?${qs}`;
    case 'gpay':
      return `tez://upi/pay?${qs}`;
    case 'paytm':
      return `paytmmp://pay?${qs}`;
    case 'generic':
    default:
      return `upi://pay?${qs}`;
  }
}
