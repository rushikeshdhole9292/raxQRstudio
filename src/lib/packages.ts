import type { PlanTier, PresetCardStyleId, PrintFormat, QrCard, QrTemplate, ReviewSuggestion, TemplateConfig } from '../types.ts';
import { getDefaultTemplateConfig, normalizePrintFormat, parseTemplateConfig } from './qrLogic.ts';

export interface SplitPresetCardDefinition {
  styleId: PresetCardStyleId;
  planTier: 'basic' | 'premium';
  code: 'A' | 'B' | 'C';
  name: string;
  subtitle: string;
  description: string;
  printFormat: PrintFormat;
  isDefault?: boolean;
  swatchGradient: string;
  config: TemplateConfig;
}

export const SPLIT_PRESET_CARDS: SplitPresetCardDefinition[] = [
  // BASIC COLLECTION (₹999) — 3 separate 4.72 × 4.72 in cards
  {
    styleId: 'basic-white-pvc',
    planTier: 'basic',
    code: 'A',
    name: 'Standard White PVC',
    subtitle: 'Clean matte plastic, single-layer print',
    description: '4.72 × 4.72 in matte white PVC card with 5-star review prompt, color icons, NFC tap badge, and QR frame.',
    printFormat: '4.72x4.72',
    isDefault: true,
    swatchGradient: 'linear-gradient(135deg, #FFFFFF 0%, #F4F4F6 100%)',
    config: {
      qrXPercent: 72.5,
      qrYPercent: 71.5,
      qrSizePercent: 22.8,
      backgroundColor: '#FAFAFC',
      textColor: '#111113',
      accentColor: '#111113',
      borderColor: '#E4E4E7',
      serialIdColor: '#09090B',
      presetCardStyle: 'basic-white-pvc',
      qrDarkColor: '#09090B',
      qrLightColor: '#FFFFFF',
      showLogo: false,
      showBusinessName: false,
      showHeadline: false,
      showSubheadline: false,
      showSerialId: true,
      showCtaFooter: false,
      layoutVariant: 'split-preset',
    },
  },
  {
    styleId: 'basic-black-pvc',
    planTier: 'basic',
    code: 'B',
    name: 'Standard Black PVC',
    subtitle: 'Everyday matte plastic, high-contrast print',
    description: '4.72 × 4.72 in matte black PVC card with high-contrast white stars, outlined icons, NFC badge, and QR frame.',
    printFormat: '4.72x4.72',
    swatchGradient: 'linear-gradient(135deg, #1F1F23 0%, #111113 100%)',
    config: {
      qrXPercent: 72.5,
      qrYPercent: 71.5,
      qrSizePercent: 22.8,
      backgroundColor: '#18181B',
      textColor: '#FFFFFF',
      accentColor: '#FFFFFF',
      borderColor: '#FFFFFF',
      serialIdColor: '#FFFFFF',
      presetCardStyle: 'basic-black-pvc',
      qrDarkColor: '#09090B',
      qrLightColor: '#FFFFFF',
      showLogo: false,
      showBusinessName: false,
      showHeadline: false,
      showSubheadline: false,
      showSerialId: true,
      showCtaFooter: false,
      layoutVariant: 'split-preset',
    },
  },
  {
    styleId: 'basic-kraft',
    planTier: 'basic',
    code: 'C',
    name: 'Laminated Kraft Card',
    subtitle: 'Budget-friendly eco-coated finish',
    description: '4.72 × 4.72 in natural eco-coated kraft card with deep espresso ink icons, NFC tap mark, and QR frame.',
    printFormat: '4.72x4.72',
    swatchGradient: 'linear-gradient(135deg, #D0B189 0%, #B89266 100%)',
    config: {
      qrXPercent: 72.5,
      qrYPercent: 71.5,
      qrSizePercent: 22.8,
      backgroundColor: '#C6A47A',
      textColor: '#2D251E',
      accentColor: '#2D251E',
      borderColor: '#2D251E',
      serialIdColor: '#231C16',
      presetCardStyle: 'basic-kraft',
      qrDarkColor: '#231C16',
      qrLightColor: '#F7F1E6',
      showLogo: false,
      showBusinessName: false,
      showHeadline: false,
      showSubheadline: false,
      showSerialId: true,
      showCtaFooter: false,
      layoutVariant: 'split-preset',
    },
  },

  // PREMIUM COLLECTION (₹1,499) — 3 separate 4.72 × 4.72 in cards
  {
    styleId: 'premium-24k-gold-blue',
    planTier: 'premium',
    code: 'A',
    name: '24K Gold & Blue',
    subtitle: 'Precision-etched and filled pure 24k gold',
    description: '4.72 × 4.72 in deep midnight-blue wave card with 24K gold medallions, NFC tap graphic, and gold-framed QR.',
    printFormat: '4.72x4.72',
    swatchGradient: 'linear-gradient(135deg, #0A162B 0%, #152E58 65%, #D4AF37 100%)',
    config: {
      qrXPercent: 72.5,
      qrYPercent: 71.5,
      qrSizePercent: 22.8,
      backgroundColor: '#0A162B',
      textColor: '#F3D37A',
      accentColor: '#D4AF37',
      borderColor: '#D4AF37',
      serialIdColor: '#FBBF24',
      presetCardStyle: 'premium-24k-gold-blue',
      qrDarkColor: '#081224',
      qrLightColor: '#F6DF98',
      showLogo: false,
      showBusinessName: false,
      showHeadline: false,
      showSubheadline: false,
      showSerialId: true,
      showCtaFooter: false,
      layoutVariant: 'split-preset',
    },
  },
  {
    styleId: 'premium-chameleon-metal',
    planTier: 'premium',
    code: 'B',
    name: 'Chameleon Metal',
    subtitle: 'Chameleon metal, light-shifting, micro-etching',
    description: '4.72 × 4.72 in iridescent teal-plum metal card with PCB micro-etching, rose-copper medallions, and QR frame.',
    printFormat: '4.72x4.72',
    swatchGradient: 'linear-gradient(135deg, #183F40 0%, #292E4A 50%, #452A3F 100%)',
    config: {
      qrXPercent: 72.5,
      qrYPercent: 71.5,
      qrSizePercent: 22.8,
      backgroundColor: '#292E4A',
      textColor: '#E4B497',
      accentColor: '#D49B7E',
      borderColor: '#D49B7E',
      serialIdColor: '#F0C3A8',
      presetCardStyle: 'premium-chameleon-metal',
      qrDarkColor: '#1D2233',
      qrLightColor: '#F3D7C7',
      showLogo: false,
      showBusinessName: false,
      showHeadline: false,
      showSubheadline: false,
      showSerialId: true,
      showCtaFooter: false,
      layoutVariant: 'split-preset',
    },
  },
  {
    styleId: 'premium-platinum-map',
    planTier: 'premium',
    code: 'C',
    name: 'Platinum Map',
    subtitle: 'Precision laser-engraved platinum map',
    description: '4.72 × 4.72 in brushed silver platinum card with topographic contour engraving, gunmetal icons, and QR frame.',
    printFormat: '4.72x4.72',
    swatchGradient: 'linear-gradient(135deg, #D9DDE4 0%, #F1F4F8 55%, #B9C0CA 100%)',
    config: {
      qrXPercent: 72.5,
      qrYPercent: 71.5,
      qrSizePercent: 22.8,
      backgroundColor: '#D9DDE4',
      textColor: '#2B303A',
      accentColor: '#3F4654',
      borderColor: '#3F4654',
      serialIdColor: '#1F242D',
      presetCardStyle: 'premium-platinum-map',
      qrDarkColor: '#1F242D',
      qrLightColor: '#F5F7FA',
      showLogo: false,
      showBusinessName: false,
      showHeadline: false,
      showSubheadline: false,
      showSerialId: true,
      showCtaFooter: false,
      layoutVariant: 'split-preset',
    },
  },
];

export function getSplitPresetByStyle(styleId?: string | null): SplitPresetCardDefinition | undefined {
  if (!styleId) return undefined;
  return SPLIT_PRESET_CARDS.find((p) => p.styleId === styleId);
}

export function getSplitPresetsForPlan(tier: PlanTier): SplitPresetCardDefinition[] {
  return SPLIT_PRESET_CARDS.filter((p) => p.planTier === tier);
}

export function getTemplatesForPlan(templates: QrTemplate[], tier: PlanTier): QrTemplate[] {
  return templates.filter((t) => normalizePlanTier(t.plan_tier) === tier);
}

export interface PackageDefinition {
  tier: PlanTier;
  name: string;
  shortName: string;
  priceInr: number;
  priceLabel: string;
  tagline: string;
  landingStyle: 'standard' | 'premium';
  aiReviewEnabled: boolean;
  customCardConfigurable: boolean;
  features: string[];
  defaultTemplateName: string;
  defaultTemplateDescription: string;
  defaultTemplateConfig: TemplateConfig;
}

export const PACKAGE_DEFINITIONS: Record<PlanTier, PackageDefinition> = {
  basic: {
    tier: 'basic',
    name: 'Basic Plan',
    shortName: 'Basic',
    priceInr: 999,
    priceLabel: '₹999',
    tagline: 'Standard digital business card with QR + NFC Tap',
    landingStyle: 'standard',
    aiReviewEnabled: false,
    customCardConfigurable: false,
    features: [
      '3 split 4.72 × 4.72 in cards (White PVC, Black PVC, Kraft)',
      'Standard clean public card interface',
      'QR Scan + NFC Tap on the same Serial ID',
      'Direct Google Review & social links (No AI review bot)',
      'Business Owner analytics dashboard access',
    ],
    defaultTemplateName: SPLIT_PRESET_CARDS[0].name,
    defaultTemplateDescription: SPLIT_PRESET_CARDS[0].description,
    defaultTemplateConfig: SPLIT_PRESET_CARDS[0].config,
  },
  premium: {
    tier: 'premium',
    name: 'Premium Plan',
    shortName: 'Premium',
    priceInr: 1499,
    priceLabel: '₹1,499',
    tagline: 'High-premium luxury interface + Fast 5+ AI Review Assistant',
    landingStyle: 'premium',
    aiReviewEnabled: true,
    customCardConfigurable: false,
    features: [
      '3 split 4.72 × 4.72 in metal cards (24K Gold & Blue, Chameleon, Platinum Map)',
      'High-premium obsidian & champagne-gold landing page',
      'AI Positive Google Review Assistant (5+ non-repeating drafts)',
      'QR Scan + NFC Tap on the same Serial ID',
      'Business Owner analytics dashboard access',
    ],
    defaultTemplateName: SPLIT_PRESET_CARDS[3].name,
    defaultTemplateDescription: SPLIT_PRESET_CARDS[3].description,
    defaultTemplateConfig: SPLIT_PRESET_CARDS[3].config,
  },
  customize: {
    tier: 'customize',
    name: 'Customize Plan',
    shortName: 'Customize',
    priceInr: 1999,
    priceLabel: '₹1,999',
    tagline: 'All Premium features + Custom bespoke card designed by us',
    landingStyle: 'premium',
    aiReviewEnabled: true,
    customCardConfigurable: true,
    features: [
      'Everything in Premium (High-premium UI + 5+ AI Reviews)',
      'Dedicated Customize Plan Card tailored to brand artwork',
      'Custom card colors, artwork upload, QR frame & print notes',
      'Business Owner analytics dashboard access',
    ],
    defaultTemplateName: 'Customize Plan Card (₹1,999)',
    defaultTemplateDescription: 'Bespoke plan card tailored by our team with custom artwork, colors, and QR calibration.',
    defaultTemplateConfig: {
      qrXPercent: 50,
      qrYPercent: 55,
      qrSizePercent: 44,
      backgroundColor: '#FAF8F5',
      textColor: '#18181B',
      accentColor: '#B8860B',
      borderColor: '#D4A63B',
      serialIdColor: '#18181B',
      showLogo: true,
      showBusinessName: true,
      showHeadline: true,
      showSubheadline: true,
      showSerialId: true,
      showCtaFooter: true,
      layoutVariant: 'ivory-frame',
    },
  },
};

export const PACKAGE_ORDER: PlanTier[] = ['basic', 'premium', 'customize'];

export function normalizePlanTier(raw: unknown): PlanTier {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'premium') return 'premium';
  if (val === 'customize' || val === 'customise' || val === 'custom') return 'customize';
  return 'basic';
}

export function getPackageMeta(tier: unknown): PackageDefinition {
  return PACKAGE_DEFINITIONS[normalizePlanTier(tier)];
}

export function canUseAiReviews(tier: unknown): boolean {
  return getPackageMeta(tier).aiReviewEnabled;
}

export function isPremiumLanding(tier: unknown): boolean {
  return getPackageMeta(tier).landingStyle === 'premium';
}

export function isCustomizablePlan(tier: unknown): boolean {
  return getPackageMeta(tier).customCardConfigurable;
}

export function parseCustomCardConfig(
  rawJson: string | undefined | null,
  format: PrintFormat = '4x4'
): Partial<TemplateConfig> {
  if (!rawJson || !rawJson.trim() || rawJson.trim() === '{}') return {};
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Partial<TemplateConfig>;
  } catch {
    return parseTemplateConfig(undefined, format);
  }
}

export function resolveEffectiveCardTemplate(
  card: Pick<
    QrCard,
    'plan_tier' | 'print_format' | 'serial_id_color' | 'custom_card_artwork_url' | 'custom_card_config_json'
  >,
  baseTemplate?: QrTemplate | null
): QrTemplate {
  const format = normalizePrintFormat(card.print_format, baseTemplate?.print_format ? normalizePrintFormat(baseTemplate.print_format) : '4x4');
  const tier = normalizePlanTier(card.plan_tier);
  const pkg = getPackageMeta(tier);
  const baseConfig = parseTemplateConfig(baseTemplate?.config_json, format);

  if (tier !== 'customize') {
    const resolvedBase: QrTemplate = baseTemplate || {
      id: 0,
      name: pkg.defaultTemplateName,
      description: pkg.defaultTemplateDescription,
      plan_tier: tier,
      price_inr: pkg.priceInr,
      print_format: '4.72x4.72',
      background_image_url: '',
      config_json: JSON.stringify(pkg.defaultTemplateConfig),
      is_default: 0,
      is_system: 1,
      created_at: '',
    };
    const overrides = parseCustomCardConfig(card.custom_card_config_json, format);
    const hasTextOverrides =
      overrides.showLogo !== undefined ||
      overrides.showBusinessName !== undefined ||
      overrides.showHeadline !== undefined ||
      overrides.showSubheadline !== undefined ||
      overrides.cardHeaderText !== undefined ||
      overrides.cardSubtext !== undefined;

    if (!hasTextOverrides && !card.serial_id_color) {
      return resolvedBase;
    }

    const baseParsed = parseTemplateConfig(resolvedBase.config_json, format);
    const mergedPresetConfig: TemplateConfig = {
      ...baseParsed,
      ...(overrides.showLogo !== undefined ? { showLogo: Boolean(overrides.showLogo) } : {}),
      ...(overrides.showBusinessName !== undefined ? { showBusinessName: Boolean(overrides.showBusinessName) } : {}),
      ...(overrides.showHeadline !== undefined ? { showHeadline: Boolean(overrides.showHeadline) } : {}),
      ...(overrides.showSubheadline !== undefined ? { showSubheadline: Boolean(overrides.showSubheadline) } : {}),
      ...(typeof overrides.cardHeaderText === 'string' ? { cardHeaderText: overrides.cardHeaderText } : {}),
      ...(typeof overrides.cardSubtext === 'string' ? { cardSubtext: overrides.cardSubtext } : {}),
      ...(card.serial_id_color ? { serialIdColor: card.serial_id_color } : {}),
    };

    return {
      ...resolvedBase,
      config_json: JSON.stringify(mergedPresetConfig),
    };
  }

  const overrides = parseCustomCardConfig(card.custom_card_config_json, format);
  const fallbackDefault = getDefaultTemplateConfig(format);
  const mergedConfig: TemplateConfig = {
    ...fallbackDefault,
    ...baseConfig,
    ...overrides,
    ...(card.serial_id_color ? { serialIdColor: card.serial_id_color } : {}),
  };

  if (card.custom_card_artwork_url) {
    mergedConfig.layoutVariant = 'custom-image';
  }

  return {
    id: baseTemplate?.id || 0,
    name: baseTemplate?.name || pkg.defaultTemplateName,
    description: baseTemplate?.description || pkg.defaultTemplateDescription,
    plan_tier: 'customize',
    price_inr: pkg.priceInr,
    print_format: format,
    background_image_url: card.custom_card_artwork_url || baseTemplate?.background_image_url || '',
    config_json: JSON.stringify(mergedConfig),
    is_default: baseTemplate?.is_default || 0,
    is_system: baseTemplate?.is_system || 1,
    created_at: baseTemplate?.created_at || '',
  };
}

export function normalizeReviewFingerprint(text: string): string {
  return (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function fnv1aHex(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function hashReviewFingerprint(text: string): string {
  const norm = normalizeReviewFingerprint(text);
  if (!norm) return '';
  return `rv_${fnv1aHex(norm)}_${norm.length}`;
}

export function hashReviewOpener(text: string): string {
  const norm = normalizeReviewFingerprint(text);
  if (!norm) return '';
  const words = norm.split(' ');
  if (words.length < 4) return '';
  return `op_${fnv1aHex(words.slice(0, 4).join(' '))}`;
}

export function extractReviewFingerprints(texts: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const t of texts) {
    if (typeof t !== 'string' || !t.trim()) continue;
    const full = hashReviewFingerprint(t);
    if (full && !seen.has(full)) {
      seen.add(full);
      out.push(full);
    }
    const opener = hashReviewOpener(t);
    if (opener && !seen.has(opener)) {
      seen.add(opener);
      out.push(opener);
    }
  }
  return out;
}

export function areReviewsTooSimilar(a: string, b: string): boolean {
  const normA = normalizeReviewFingerprint(a);
  const normB = normalizeReviewFingerprint(b);
  if (!normA || !normB) return false;
  if (normA === normB) return true;

  // Check identical opening 4 words (prevents formulaic Hinglish/English openers)
  const wordsA = normA.split(' ');
  const wordsB = normB.split(' ');
  if (wordsA.length >= 4 && wordsB.length >= 4) {
    const leadA = wordsA.slice(0, 4).join(' ');
    const leadB = wordsB.slice(0, 4).join(' ');
    if (leadA === leadB) return true;
  }

  // Jaccard token overlap threshold
  const setA = new Set(wordsA.filter((w) => w.length > 2));
  const setB = new Set(wordsB.filter((w) => w.length > 2));
  if (setA.size === 0 || setB.size === 0) return false;

  let intersection = 0;
  for (const w of setA) {
    if (setB.has(w)) intersection++;
  }
  const union = new Set([...setA, ...setB]).size;
  return union > 0 && intersection / union >= 0.72;
}

export function dedupeAndFilterReviews(
  candidates: ReviewSuggestion[],
  previousTexts: string[] = [],
  previousFingerprints: string[] = []
): ReviewSuggestion[] {
  const seen: string[] = previousTexts.filter((t) => typeof t === 'string' && t.trim().length > 0);
  const fpSet = new Set<string>(
    previousFingerprints.filter((f) => typeof f === 'string' && f.trim().length > 0)
  );
  for (const prev of seen) {
    const full = hashReviewFingerprint(prev);
    const op = hashReviewOpener(prev);
    if (full) fpSet.add(full);
    if (op) fpSet.add(op);
  }

  const result: ReviewSuggestion[] = [];

  for (const item of candidates) {
    if (!item || typeof item.text !== 'string') continue;
    const text = item.text.trim();
    if (!text) continue;

    const candFull = hashReviewFingerprint(text);
    const candOpener = hashReviewOpener(text);
    if ((candFull && fpSet.has(candFull)) || (candOpener && fpSet.has(candOpener))) {
      continue;
    }

    const isDuplicate = seen.some((prev) => areReviewsTooSimilar(text, prev));
    if (isDuplicate) continue;

    seen.push(text);
    if (candFull) fpSet.add(candFull);
    if (candOpener) fpSet.add(candOpener);

    result.push({
      title: String(item.title || 'Positive Review').trim().slice(0, 60),
      tone: String(item.tone || 'Positive').trim().slice(0, 40),
      text,
    });
  }

  return result;
}
