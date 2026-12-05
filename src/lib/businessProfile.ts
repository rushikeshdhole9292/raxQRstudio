export interface BusinessReviewSource {
  business_name?: string | null;
  landing_title?: string | null;
  headline?: string | null;
  subheadline?: string | null;
  landing_description?: string | null;
  address?: string | null;
  website_url?: string | null;
  google_review_url?: string | null;
  upi_payee_name?: string | null;
  hospitality_name?: string | null;
  hospitality_category?: string | null;
  hospitality_menu_title?: string | null;
  destinations?: Array<{
    platform_name?: string | null;
    custom_label?: string | null;
    url?: string | null;
    is_active?: number | boolean | null;
  }> | null;
}

export interface ResolvedBusinessReviewContext {
  targetBusinessName: string;
  branchOrTitle: string;
  categoryHint: string;
  headline: string;
  description: string;
  address: string;
  highlights: string[];
}

const PLATFORM_OR_PLACEHOLDER_PATTERNS = [
  /^rax\s*qr(?:\s+studio)?$/i,
  /^raxqr(?:\s+studio)?(?:\s+dynamic.*)?$/i,
  /^one\s*tap\s*flow$/i,
  /^onetapflow$/i,
  /^my\s+business$/i,
  /^your\s+business(?:\s+name)?$/i,
  /^business\s+name$/i,
  /^merchant$/i,
  /^this\s+business$/i,
  /^card\s+title$/i,
  /^qr\s*card$/i,
  /^nfc\s*card$/i,
];

const GENERIC_BOILERPLATE_PATTERNS = [
  /^official\s+dynamic\s+qr\s+experience\b/i,
  /^scan\s+to\s+connect$/i,
  /^tap\s+or\s+scan\b/i,
  /^tap\s+nfc\s+or\s+scan\s+qr\b/i,
  /^enjoyed\s+your\s+visit\??$/i,
  /^we\s+would\s+appreciate\s+your\s+review!?$/i,
  /^leave\s+(?:us\s+)?a\s+(?:5-star\s+)?google\s+review!?$/i,
  /raxqr/i,
  /onetapflow/i,
];

export function isPlatformOrPlaceholderName(raw: string | null | undefined): boolean {
  const clean = (raw || '').trim();
  if (!clean) return true;
  if (PLATFORM_OR_PLACEHOLDER_PATTERNS.some((re) => re.test(clean))) {
    return true;
  }
  const lower = clean.toLowerCase();
  return lower.includes('raxqr') || lower.includes('onetapflow');
}

function isGenericBoilerplateText(raw: string | null | undefined): boolean {
  const clean = (raw || '').trim();
  if (!clean) return true;
  return GENERIC_BOILERPLATE_PATTERNS.some((re) => re.test(clean));
}

function stripPlatformBoilerplate(raw: string | null | undefined): string {
  const clean = (raw || '').replace(/\s+/g, ' ').trim();
  if (!clean || isGenericBoilerplateText(clean)) return '';
  return clean;
}

export function extractBusinessNameFromUrl(rawUrl: string | null | undefined): string {
  const raw = (rawUrl || '').trim();
  if (!raw) return '';
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    const host = url.hostname.toLowerCase();

    // Google Maps: /maps/place/Royal+Spice+Cafe/@...
    if (host.includes('google.')) {
      const placeMatch = url.pathname.match(/\/maps\/place\/([^/]+)/i);
      if (placeMatch?.[1]) {
        const decoded = decodeURIComponent(placeMatch[1]).replace(/\+/g, ' ').trim();
        if (decoded && !isPlatformOrPlaceholderName(decoded)) {
          return decoded;
        }
      }
      const queryParam = url.searchParams.get('query') || url.searchParams.get('q');
      if (queryParam) {
        const cleanedQuery = queryParam.replace(/\+/g, ' ').trim();
        if (cleanedQuery && !/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(cleanedQuery) && !isPlatformOrPlaceholderName(cleanedQuery)) {
          return cleanedQuery;
        }
      }
    }

    // g.page/<BrandSlug>/review (ignore opaque g.page/r/TOKEN)
    if (host === 'g.page') {
      const segs = url.pathname.split('/').filter(Boolean);
      if (segs.length >= 1 && segs[0].toLowerCase() !== 'r' && !/^[A-Za-z0-9_-]{18,}$/.test(segs[0])) {
        const decoded = decodeURIComponent(segs[0]).replace(/[-_+]+/g, ' ').trim();
        if (decoded && !isPlatformOrPlaceholderName(decoded)) {
          return decoded;
        }
      }
    }
  } catch {
    return '';
  }
  return '';
}

function extractHeadlineBusinessCandidate(headline: string | null | undefined): string {
  const clean = stripPlatformBoilerplate(headline);
  if (!clean) return '';
  const welcomeMatch = clean.match(/^(?:welcome\s+to|visit|about)\s+(.+)$/i);
  const candidate = (welcomeMatch ? welcomeMatch[1] : '').trim();
  if (candidate && candidate.length <= 80 && !isPlatformOrPlaceholderName(candidate)) {
    return candidate;
  }
  return '';
}

export function resolveDisplayBusinessName(source: BusinessReviewSource): string {
  const direct = (source.business_name || '').trim();
  if (direct && !isPlatformOrPlaceholderName(direct)) {
    return direct;
  }
  const hospName = (source.hospitality_name || '').trim();
  if (hospName && !isPlatformOrPlaceholderName(hospName)) {
    return hospName;
  }
  const landingTitle = (source.landing_title || '').trim();
  if (landingTitle && !isPlatformOrPlaceholderName(landingTitle) && !isGenericBoilerplateText(landingTitle)) {
    return landingTitle;
  }
  const payeeName = (source.upi_payee_name || '').trim();
  if (payeeName && !isPlatformOrPlaceholderName(payeeName)) {
    return payeeName;
  }
  const fromGoogle = extractBusinessNameFromUrl(source.google_review_url);
  if (fromGoogle) {
    return fromGoogle;
  }
  const fromHeadline = extractHeadlineBusinessCandidate(source.headline);
  if (fromHeadline) {
    return fromHeadline;
  }
  return '';
}

export function resolveBusinessReviewContext(source: BusinessReviewSource): ResolvedBusinessReviewContext {
  const targetBusinessName = resolveDisplayBusinessName(source);
  const rawLandingTitle = stripPlatformBoilerplate(source.landing_title);
  const branchOrTitle =
    rawLandingTitle && rawLandingTitle.toLowerCase() !== targetBusinessName.toLowerCase()
      ? rawLandingTitle
      : '';

  const categoryMap: Record<string, string> = {
    hotel: 'Hotel & Hospitality',
    restaurant: 'Restaurant & Dining',
    cafe: 'Cafe & Coffee Shop',
    restobar: 'RestoBar & Lounge',
    bakery: 'Bakery & Desserts',
  };
  const catRaw = (source.hospitality_category || '').trim().toLowerCase();
  const categoryHint = categoryMap[catRaw] || (catRaw ? catRaw : '');

  const headline = stripPlatformBoilerplate(source.headline);
  const subheadline = stripPlatformBoilerplate(source.subheadline);
  const description = stripPlatformBoilerplate(source.landing_description);
  const address = (source.address || '').trim();

  const highlights: string[] = [];
  if (subheadline && subheadline !== headline) {
    highlights.push(subheadline);
  }
  if (source.hospitality_menu_title && !isGenericBoilerplateText(source.hospitality_menu_title)) {
    highlights.push(`Menu: ${source.hospitality_menu_title.trim()}`);
  }
  if (Array.isArray(source.destinations)) {
    const labels = source.destinations
      .filter((d) => d && d.is_active !== 0 && d.is_active !== false)
      .map((d) => {
        const platform = (d.platform_name || '').trim();
        const label = (d.custom_label || '').trim();
        if (!label || isGenericBoilerplateText(label) || /^follow\s+(us|on)/i.test(label) || /^visit\s+official/i.test(label)) {
          return platform && !/google\s*review|custom\s*url|website|phone|email/i.test(platform) ? platform : '';
        }
        return label;
      })
      .filter((x) => Boolean(x) && !isPlatformOrPlaceholderName(x));
    if (labels.length > 0) {
      highlights.push(`Offerings / Links: ${Array.from(new Set(labels)).slice(0, 5).join(', ')}`);
    }
  }
  if (source.website_url && !isPlatformOrPlaceholderName(source.website_url)) {
    highlights.push(`Website: ${source.website_url.trim()}`);
  }

  return {
    targetBusinessName,
    branchOrTitle,
    categoryHint,
    headline,
    description,
    address,
    highlights,
  };
}
