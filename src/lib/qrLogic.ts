import type { PrintFormat, TemplateConfig } from '../types';

export interface PlatformPresetOption {
  platform: string;
  label: string;
  icon: string;
  placeholder: string;
}

export const PREDEFINED_PLATFORMS: PlatformPresetOption[] = [
  { platform: 'Google Reviews', label: 'Leave a Google Review', icon: 'star', placeholder: 'https://g.page/r/...' },
  { platform: 'WhatsApp Chat', label: 'Chat on WhatsApp', icon: 'whatsapp-chat', placeholder: 'https://wa.me/919876543210 or +91 9876543210' },
  { platform: 'WhatsApp Group', label: 'Join WhatsApp Group', icon: 'whatsapp-group', placeholder: 'https://chat.whatsapp.com/...' },
  { platform: 'Instagram', label: 'Follow on Instagram', icon: 'instagram', placeholder: 'https://instagram.com/...' },
  { platform: 'Facebook', label: 'Visit Facebook Page', icon: 'facebook', placeholder: 'https://facebook.com/...' },
  { platform: 'YouTube', label: 'Watch on YouTube', icon: 'youtube', placeholder: 'https://youtube.com/@...' },
  { platform: 'Website', label: 'Visit Official Website', icon: 'globe', placeholder: 'https://example.com' },
  { platform: 'LinkedIn', label: 'Connect on LinkedIn', icon: 'linkedin', placeholder: 'https://linkedin.com/company/...' },
  { platform: 'X', label: 'Follow on X', icon: 'twitter', placeholder: 'https://x.com/...' },
  { platform: 'Phone', label: 'Call Us', icon: 'phone', placeholder: 'tel:+919876543210' },
  { platform: 'Email', label: 'Send Email', icon: 'mail', placeholder: 'mailto:hello@example.com' },
  { platform: 'Google Maps', label: 'Get Directions', icon: 'map-pin', placeholder: 'https://maps.google.com/?q=...' },
  { platform: 'Custom URL', label: 'Custom Link', icon: 'link', placeholder: 'https://...' },
];

export function formatSerialId(prefix: string, sequenceNumber: number, padWidth = 6): string {
  const cleanPrefix = (prefix || 'RAX').trim().toUpperCase().replace(/[^A-Z0-9]/g, '') || 'RAX';
  const safeNum = Math.max(1, Math.floor(sequenceNumber));
  return `${cleanPrefix}-${String(safeNum).padStart(padWidth, '0')}`;
}

export function parseSerialNumber(serialId: string, prefix: string): number | null {
  const cleanPrefix = (prefix || 'RAX').trim().toUpperCase().replace(/[^A-Z0-9]/g, '') || 'RAX';
  const escaped = cleanPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = serialId.trim().toUpperCase().match(new RegExp(`^${escaped}-(\\d+)$`));
  if (!match) return null;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function buildDynamicQrUrl(origin: string, serialId: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return `${cleanOrigin}/q/${encodeURIComponent(serialId.trim())}`;
}

export function sanitizeSafeUrl(rawUrl: string): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;

  // Normalize tel: and mailto:
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('vbscript:')) {
    return null;
  }
  if (lower.startsWith('tel:') || lower.startsWith('mailto:')) {
    return trimmed;
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }

  try {
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function normalizeDestinationUrl(rawUrl: string, platformName?: string): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('vbscript:')) {
    return null;
  }

  const normalizedPlatform = (platformName || '').trim().toLowerCase();
  const isWhatsappChat =
    normalizedPlatform === 'whatsapp chat' ||
    normalizedPlatform === 'whatsapp_chat' ||
    normalizedPlatform === 'whatsapp';

  if (isWhatsappChat && /^[+\d\s().-]+$/.test(trimmed)) {
    const digits = trimmed.replace(/[^\d]/g, '');
    if (digits.length >= 7 && digits.length <= 15) {
      return `https://wa.me/${digits}`;
    }
    return null;
  }

  return sanitizeSafeUrl(trimmed);
}

export function resolveEffectivePlatformName(platformName: string, url?: string, customLabel?: string): string {
  const plat = (platformName || '').trim();
  const lowerPlat = plat.toLowerCase();
  const lowerUrl = (url || '').trim().toLowerCase();
  const lowerLabel = (customLabel || '').trim().toLowerCase();

  const isGeneric = !plat || lowerPlat === 'custom url' || lowerPlat === 'custom link' || lowerPlat === 'link';

  if (lowerUrl.includes('chat.whatsapp.com') || lowerPlat.includes('whatsapp group') || lowerLabel.includes('whatsapp group')) {
    return 'WhatsApp Group';
  }
  if (
    lowerUrl.includes('wa.me/') ||
    lowerUrl.includes('api.whatsapp.com') ||
    lowerUrl.includes('whatsapp.com/send') ||
    lowerPlat.includes('whatsapp') ||
    (isGeneric && lowerLabel.includes('whatsapp'))
  ) {
    return 'WhatsApp Chat';
  }

  if (!isGeneric) return plat;

  if (lowerUrl.includes('instagram.com')) return 'Instagram';
  if (lowerUrl.includes('facebook.com') || lowerUrl.includes('fb.com')) return 'Facebook';
  if (lowerUrl.includes('youtube.com') || lowerUrl.includes('youtu.be')) return 'YouTube';
  if (lowerUrl.includes('linkedin.com')) return 'LinkedIn';
  if (lowerUrl.includes('x.com/') || lowerUrl.includes('twitter.com')) return 'X';
  if (lowerUrl.includes('g.page') || lowerUrl.includes('writereview')) return 'Google Reviews';
  if (lowerUrl.includes('maps.google') || lowerUrl.includes('maps.app.goo.gl')) return 'Google Maps';
  if (lowerUrl.startsWith('tel:')) return 'Phone';
  if (lowerUrl.startsWith('mailto:')) return 'Email';

  return plat || 'Custom URL';
}

export function normalizePrintFormat(raw: unknown, fallback: PrintFormat = '4x4'): PrintFormat {
  const val = String(raw || '').trim().toLowerCase();
  if (val === '4.72x4.72' || val === '12x12' || val === '12cmx12cm') return '4.72x4.72';
  if (val === '4x6') return '4x6';
  if (val === '4x4') return '4x4';
  return fallback;
}

export function getPrintDimensionsInches(format: PrintFormat): { widthIn: number; heightIn: number } {
  const fmt = normalizePrintFormat(format);
  if (fmt === '4.72x4.72') return { widthIn: 4.72, heightIn: 4.72 };
  return fmt === '4x6' ? { widthIn: 4, heightIn: 6 } : { widthIn: 4, heightIn: 4 };
}

export function formatPrintDimensionsLabel(format: PrintFormat, dpi = 300): string {
  const fmt = normalizePrintFormat(format);
  const { widthIn, heightIn } = getPrintDimensionsInches(fmt);
  const wPx = Math.round(widthIn * dpi);
  const hPx = Math.round(heightIn * dpi);
  const wLabel = Number.isInteger(widthIn) ? String(widthIn) : widthIn.toFixed(2);
  const hLabel = Number.isInteger(heightIn) ? String(heightIn) : heightIn.toFixed(2);
  return `${wLabel} × ${hLabel} in (${wPx}×${hPx} px)`;
}

export function getDefaultTemplateConfig(format: PrintFormat): TemplateConfig {
  const fmt = normalizePrintFormat(format);
  if (fmt === '4x6') {
    return {
      qrXPercent: 50,
      qrYPercent: 56,
      qrSizePercent: 48,
      backgroundColor: '#FFFFFF',
      textColor: '#09090B',
      accentColor: '#B8860B',
      borderColor: '#E4E4E7',
      showLogo: true,
      showBusinessName: true,
      showHeadline: true,
      showSubheadline: true,
      showSerialId: true,
      showCtaFooter: true,
      layoutVariant: 'classic-light',
    };
  }
  return {
    qrXPercent: 50,
    qrYPercent: 54,
    qrSizePercent: 46,
    backgroundColor: '#FFFFFF',
    textColor: '#09090B',
    accentColor: '#B8860B',
    borderColor: '#E4E4E7',
    showLogo: true,
    showBusinessName: true,
    showHeadline: true,
    showSubheadline: false,
    showSerialId: true,
    showCtaFooter: false,
    layoutVariant: 'classic-light',
  };
}

export function parseTemplateConfig(configJson: string | undefined, format: PrintFormat): TemplateConfig {
  const fallback = getDefaultTemplateConfig(format);
  if (!configJson) return fallback;
  try {
    const parsed = JSON.parse(configJson);
    return {
      ...fallback,
      ...parsed,
    };
  } catch {
    return fallback;
  }
}

export function computeQrPlacementPixels(
  format: PrintFormat,
  dpi: number,
  config: TemplateConfig,
  marginInches = 0.25
): {
  canvasWidth: number;
  canvasHeight: number;
  marginPx: number;
  qrSizePx: number;
  qrX: number;
  qrY: number;
  quietZonePx: number;
} {
  const { widthIn, heightIn } = getPrintDimensionsInches(format);
  const canvasWidth = Math.round(widthIn * dpi);
  const canvasHeight = Math.round(heightIn * dpi);
  const marginPx = Math.round(Math.max(0.125, marginInches) * dpi);

  const minSide = Math.min(canvasWidth, canvasHeight);
  const maxQrSize = minSide - marginPx * 2;
  const rawQrSize = Math.round((Math.min(72, Math.max(12, config.qrSizePercent)) / 100) * minSide);
  const qrSizePx = Math.min(maxQrSize, Math.max(Math.round(minSide * 0.12), rawQrSize));

  const centerX = Math.round((Math.min(90, Math.max(10, config.qrXPercent)) / 100) * canvasWidth);
  const centerY = Math.round((Math.min(90, Math.max(10, config.qrYPercent)) / 100) * canvasHeight);

  const qrX = Math.max(marginPx, Math.min(canvasWidth - marginPx - qrSizePx, Math.round(centerX - qrSizePx / 2)));
  const qrY = Math.max(marginPx, Math.min(canvasHeight - marginPx - qrSizePx, Math.round(centerY - qrSizePx / 2)));
  const quietZonePx =
    config.qrSizePercent < 28 ? Math.max(4, Math.round(qrSizePx * 0.028)) : Math.max(12, Math.round(qrSizePx * 0.06));

  return {
    canvasWidth,
    canvasHeight,
    marginPx,
    qrSizePx,
    qrX,
    qrY,
    quietZonePx,
  };
}

export function computeScanMetrics(
  scans: Array<{ visitor_hash: string }>,
  destinationClicksCount: number
): {
  totalScans: number;
  uniqueVisitors: number;
  repeatScans: number;
  destinationClicks: number;
} {
  const totalScans = scans.length;
  const uniqueSet = new Set(scans.map((s) => s.visitor_hash).filter(Boolean));
  const uniqueVisitors = uniqueSet.size;
  const repeatScans = Math.max(0, totalScans - uniqueVisitors);
  return {
    totalScans,
    uniqueVisitors,
    repeatScans,
    destinationClicks: Math.max(0, destinationClicksCount),
  };
}

export function isGoogleReviewDestination(platformName: string): boolean {
  const normalized = (platformName || '').trim().toLowerCase();
  return normalized.includes('google review') || normalized === 'google_review';
}

export function sanitizeReviewChatMessage(text: string, maxLength = 500): string {
  return (text || '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export interface SerialIdColorOption {
  label: string;
  hex: string;
}

export function normalizeHexColor(raw?: string): string | null {
  const trimmed = (raw || '').trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(trimmed)) return trimmed.toUpperCase();
  if (/^#[0-9A-Fa-f]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return null;
}

function hexToRgb(hex: string): [number, number, number] {
  const normalized = normalizeHexColor(hex) || '#FFFFFF';
  return [
    Number.parseInt(normalized.slice(1, 3), 16),
    Number.parseInt(normalized.slice(3, 5), 16),
    Number.parseInt(normalized.slice(5, 7), 16),
  ];
}

export function getRelativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const lumA = getRelativeLuminance(hexA);
  const lumB = getRelativeLuminance(hexB);
  const bright = Math.max(lumA, lumB);
  const dark = Math.min(lumA, lumB);
  return (bright + 0.05) / (dark + 0.05);
}

export function isDarkBackground(backgroundColor: string): boolean {
  const norm = normalizeHexColor(backgroundColor) || '#FFFFFF';
  return getRelativeLuminance(norm) < 0.22;
}

export function getSerialIdColorOptions(
  backgroundColor: string,
  accentColor?: string,
  textColor?: string
): SerialIdColorOption[] {
  const bg = normalizeHexColor(backgroundColor) || '#FFFFFF';
  const darkBg = isDarkBackground(bg);

  const candidates: SerialIdColorOption[] = [];
  const normAccent = normalizeHexColor(accentColor);
  const normText = normalizeHexColor(textColor);

  if (normAccent && getContrastRatio(bg, normAccent) >= 3.2) {
    candidates.push({ label: 'Preset Accent', hex: normAccent });
  }
  if (normText && getContrastRatio(bg, normText) >= 4.0) {
    candidates.push({ label: 'Card Ink', hex: normText });
  }

  const curated = darkBg
    ? [
        { label: 'Crisp White', hex: '#FFFFFF' },
        { label: 'Electric Cyan', hex: '#38BDF8' },
        { label: 'Champagne Gold', hex: '#FBBF24' },
        { label: 'Soft Silver', hex: '#E4E4E7' },
        { label: 'Mint Glow', hex: '#34D399' },
        { label: 'Rose Coral', hex: '#FB7185' },
      ]
    : [
        { label: 'Obsidian Black', hex: '#09090B' },
        { label: 'Royal Navy', hex: '#0F2A4A' },
        { label: 'Deep Espresso', hex: '#432818' },
        { label: 'Antique Gold', hex: '#9A6B16' },
        { label: 'Slate Charcoal', hex: '#3F3F46' },
        { label: 'Emerald Ink', hex: '#065F46' },
      ];

  for (const item of curated) {
    if (getContrastRatio(bg, item.hex) >= 3.0) {
      candidates.push(item);
    }
  }

  const seen = new Set<string>();
  const unique: SerialIdColorOption[] = [];
  for (const opt of candidates) {
    if (!seen.has(opt.hex)) {
      seen.add(opt.hex);
      unique.push(opt);
    }
    if (unique.length >= 6) break;
  }
  return unique;
}

export function resolveSerialIdColor(config: TemplateConfig, overrideColor?: string): string {
  const cardHex = normalizeHexColor(overrideColor);
  if (cardHex) return cardHex;
  const tplHex = normalizeHexColor(config.serialIdColor);
  if (tplHex) return tplHex;
  const options = getSerialIdColorOptions(config.backgroundColor, config.accentColor, config.textColor);
  return options[0]?.hex || (isDarkBackground(config.backgroundColor) ? '#FFFFFF' : '#09090B');
}

export function computeSerialIdPlacement(
  placement: {
    canvasWidth: number;
    canvasHeight: number;
    marginPx: number;
    qrSizePx: number;
    qrX: number;
    qrY: number;
  },
  dpi: number,
  config: TemplateConfig,
  hasBackgroundImage: boolean
): { x: number; y: number; fontSize: number } {
  const x = Math.round(placement.qrX + placement.qrSizePx / 2);
  const qrBottom = placement.qrY + placement.qrSizePx;
  const isSplitPreset = config.layoutVariant === 'split-preset' || Boolean(config.presetCardStyle);
  const fontSize = isSplitPreset ? Math.round(dpi * 0.106) : Math.round(dpi * 0.102);
  const isCustomFrame = hasBackgroundImage || config.layoutVariant === 'custom-image';

  let rawY: number;
  if (isSplitPreset) {
    // Sit neatly centered below the bottom-right corner brackets around the QR box
    rawY = qrBottom + Math.max(Math.round(dpi * 0.145), Math.round(placement.qrSizePx * 0.13));
  } else if (isCustomFrame && config.showCtaFooter) {
    rawY = qrBottom + Math.round(dpi * 0.34);
  } else if (isCustomFrame) {
    // Clear ornate outer borders around QR frame boxes on custom-image presets cleanly
    rawY = qrBottom + Math.max(Math.round(placement.canvasHeight * 0.04), Math.round(dpi * 0.115));
  } else if (config.showCtaFooter) {
    rawY = qrBottom + Math.round(dpi * 0.34);
  } else {
    rawY = qrBottom + Math.round(dpi * 0.13);
  }

  const minY = qrBottom + Math.max(6, Math.round(dpi * 0.05));
  const maxY = isSplitPreset
    ? placement.canvasHeight - Math.round(dpi * 0.21)
    : placement.canvasHeight - Math.round(dpi * 0.24);
  const y = Math.max(minY, Math.min(maxY, rawY));

  return { x, y, fontSize };
}

