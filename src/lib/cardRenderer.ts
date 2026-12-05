import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
import type { QrCard, QrTemplate, TemplateConfig } from '../types';
import {
  buildDynamicQrUrl,
  computeQrPlacementPixels,
  computeSerialIdPlacement,
  getPrintDimensionsInches,
  isDarkBackground,
  normalizePrintFormat,
  parseTemplateConfig,
  resolveSerialIdColor,
} from './qrLogic';
import { buildNfcTapUrl } from './nfc';
import { getPackageMeta, resolveEffectiveCardTemplate } from './packages';
import { drawProviderAttribution, drawSplitPresetCardArtwork } from './presetCardArt';

export interface RenderOptions {
  dpi?: number;
  marginInches?: number;
  errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H';
  serialIdColor?: string;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 2
): number {
  if (!text) return y;
  const words = text.split(/\s+/);
  let line = '';
  let currentY = y;
  let lineCount = 0;

  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    const metrics = ctx.measureText(testLine);
    if (metrics.width > maxWidth && line) {
      lineCount++;
      if (lineCount >= maxLines) {
        ctx.fillText(line.slice(0, Math.max(0, line.length - 1)) + '…', x, currentY);
        return currentY + lineHeight;
      }
      ctx.fillText(line, x, currentY);
      line = words[i];
      currentY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, currentY);
    currentY += lineHeight;
  }
  return currentY;
}

export async function renderCardToCanvas(
  card: Pick<
    QrCard,
    | 'serial_id'
    | 'business_name'
    | 'card_title'
    | 'headline'
    | 'subheadline'
    | 'logo_url'
    | 'print_format'
    | 'serial_id_color'
    | 'plan_tier'
    | 'custom_card_artwork_url'
    | 'custom_card_config_json'
  >,
  template: QrTemplate | null | undefined,
  origin: string,
  options: RenderOptions = {}
): Promise<HTMLCanvasElement> {
  const dpi = options.dpi || 300;
  const marginInches = options.marginInches ?? 0.25;
  const ecl = options.errorCorrectionLevel || 'H';
  const format = normalizePrintFormat(card.print_format, template?.print_format ? normalizePrintFormat(template.print_format) : '4x4');
  const effectiveTemplate = resolveEffectiveCardTemplate(card, template);
  const config: TemplateConfig = parseTemplateConfig(effectiveTemplate.config_json, format);
  const placement = computeQrPlacementPixels(format, dpi, config, marginInches);

  const canvas = document.createElement('canvas');
  canvas.width = placement.canvasWidth;
  canvas.height = placement.canvasHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  const isSplitPreset =
    Boolean(config.presetCardStyle) && !effectiveTemplate.background_image_url;

  // 1. Background fill
  ctx.fillStyle = config.backgroundColor || '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // 2. Background artwork (split-preset procedural art, uploaded background image, or clean studio border)
  if (isSplitPreset && config.presetCardStyle) {
    drawSplitPresetCardArtwork(
      ctx,
      config.presetCardStyle,
      canvas.width,
      canvas.height,
      {
        qrX: placement.qrX,
        qrY: placement.qrY,
        qrSizePx: placement.qrSizePx,
      },
      {
        businessName: card.business_name,
        headline: card.headline,
        subheadline: card.subheadline,
        cardHeaderText: config.cardHeaderText,
        cardSubtext: config.cardSubtext,
        showBusinessName: config.showBusinessName,
        showHeadline: config.showHeadline,
        showSubheadline: config.showSubheadline,
      },
      dpi
    );
  } else if (effectiveTemplate.background_image_url) {
    const bgImg = await loadImage(effectiveTemplate.background_image_url);
    if (bgImg && bgImg.width > 0 && bgImg.height > 0) {
      const imgAspect = bgImg.width / bgImg.height;
      const canvasAspect = canvas.width / canvas.height;
      let sx = 0;
      let sy = 0;
      let sw = bgImg.width;
      let sh = bgImg.height;
      if (imgAspect > canvasAspect) {
        sw = bgImg.height * canvasAspect;
        sx = (bgImg.width - sw) / 2;
      } else {
        sh = bgImg.width / canvasAspect;
        sy = (bgImg.height - sh) / 2;
      }
      ctx.drawImage(bgImg, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    }
  } else {
    // Clean studio hairline border when no custom background image is set
    const inset = Math.round(placement.marginPx * 0.65);
    ctx.strokeStyle = config.borderColor || '#E4E4E7';
    ctx.lineWidth = Math.max(2, Math.round(dpi * 0.01));
    ctx.strokeRect(inset, inset, canvas.width - inset * 2, canvas.height - inset * 2);

    // Subtle gold top accent rule
    ctx.fillStyle = config.accentColor || '#B8860B';
    ctx.fillRect(inset, inset, canvas.width - inset * 2, Math.max(4, Math.round(dpi * 0.025)));
  }

  // 3. Top typography zone (kept cleanly above the QR zone; skipped on split-preset cards which render custom artwork)
  if (!isSplitPreset) {
    const contentMaxWidth = canvas.width - placement.marginPx * 2.4;
    const centerX = canvas.width / 2;
    let cursorY = placement.marginPx * 1.45;
    const maxTopZoneBottom = placement.qrY - Math.round(dpi * 0.12);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';

    if (config.showLogo && card.logo_url && cursorY + dpi * 0.42 < maxTopZoneBottom) {
      const logoImg = await loadImage(card.logo_url);
      if (logoImg) {
        const logoH = Math.round(dpi * 0.4);
        const logoW = Math.min(Math.round(dpi * 1.4), Math.round((logoImg.width / logoImg.height) * logoH));
        ctx.drawImage(logoImg, centerX - logoW / 2, cursorY, logoW, logoH);
        cursorY += logoH + Math.round(dpi * 0.08);
      }
    }

    if (config.showBusinessName && cursorY + dpi * 0.28 < maxTopZoneBottom) {
      ctx.fillStyle = config.textColor || '#09090B';
      ctx.font = `700 ${Math.round(dpi * 0.19)}px "Plus Jakarta Sans", system-ui, sans-serif`;
      cursorY = drawWrappedText(ctx, card.business_name, centerX, cursorY, contentMaxWidth, Math.round(dpi * 0.23), 1);
    }

    const displayHeadline = (config.cardHeaderText || card.headline || '').trim();
    if (config.showHeadline && displayHeadline && cursorY + dpi * 0.22 < maxTopZoneBottom) {
      ctx.fillStyle = config.accentColor || '#B8860B';
      ctx.font = `600 ${Math.round(dpi * 0.13)}px "DM Sans", system-ui, sans-serif`;
      cursorY = drawWrappedText(ctx, displayHeadline, centerX, cursorY + Math.round(dpi * 0.02), contentMaxWidth, Math.round(dpi * 0.17), 1);
    }

    const displaySubheadline = (config.cardSubtext || card.subheadline || '').trim();
    if (config.showSubheadline && displaySubheadline && cursorY + dpi * 0.2 < maxTopZoneBottom) {
      ctx.fillStyle = config.textColor === '#FFFFFF' ? '#D4D4D8' : '#52525B';
      ctx.font = `400 ${Math.round(dpi * 0.105)}px "DM Sans", system-ui, sans-serif`;
      drawWrappedText(ctx, displaySubheadline, centerX, cursorY + Math.round(dpi * 0.02), contentMaxWidth, Math.round(dpi * 0.14), 2);
    }
  } else if (config.showLogo && card.logo_url) {
    const logoImg = await loadImage(card.logo_url);
    if (logoImg) {
      const logoH = Math.round(dpi * 0.28);
      const logoW = Math.min(Math.round(dpi * 0.9), Math.round((logoImg.width / logoImg.height) * logoH));
      ctx.drawImage(logoImg, Math.round(placement.marginPx * 0.8), Math.round(placement.marginPx * 0.7), logoW, logoH);
    }
  }

  // 4. Crisp quiet-zone container + square 1:1 QR code
  const qrLight = isSplitPreset ? config.qrLightColor || '#FFFFFF' : '#FFFFFF';
  const qrDark = isSplitPreset ? config.qrDarkColor || '#09090B' : '#09090B';

  ctx.fillStyle = qrLight;
  if (isSplitPreset) {
    ctx.beginPath();
    ctx.roundRect(placement.qrX, placement.qrY, placement.qrSizePx, placement.qrSizePx, Math.max(4, Math.round(placement.qrSizePx * 0.03)));
    ctx.fill();
  } else {
    ctx.fillRect(placement.qrX, placement.qrY, placement.qrSizePx, placement.qrSizePx);
  }

  if (!effectiveTemplate.background_image_url && !isSplitPreset) {
    ctx.strokeStyle = config.borderColor || '#E4E4E7';
    ctx.lineWidth = Math.max(1.5, Math.round(dpi * 0.006));
    ctx.strokeRect(placement.qrX, placement.qrY, placement.qrSizePx, placement.qrSizePx);
  }

  const qrInnerSize = placement.qrSizePx - placement.quietZonePx * 2;
  const qrCanvas = document.createElement('canvas');
  const dynamicUrl = buildDynamicQrUrl(origin, card.serial_id);
  await QRCode.toCanvas(qrCanvas, dynamicUrl, {
    width: qrInnerSize,
    margin: 1,
    errorCorrectionLevel: ecl,
    color: {
      dark: qrDark,
      light: qrLight,
    },
  });

  // Draw strictly 1:1 square without stretching or cropping
  ctx.drawImage(
    qrCanvas,
    placement.qrX + placement.quietZonePx,
    placement.qrY + placement.quietZonePx,
    qrInnerSize,
    qrInnerSize
  );

  // 5. Bottom metadata & CTA zone (strictly outside and below the QR code box)
  const bottomStart = placement.qrY + placement.qrSizePx + Math.round(dpi * 0.12);
  const bottomLimit = canvas.height - placement.marginPx * 0.9;
  const qrCenterX = Math.round(placement.qrX + placement.qrSizePx / 2);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  if (!isSplitPreset && config.showCtaFooter && bottomStart + dpi * 0.24 < bottomLimit) {
    ctx.fillStyle = config.textColor || '#09090B';
    ctx.font = `600 ${Math.round(dpi * 0.115)}px "DM Sans", system-ui, sans-serif`;
    ctx.fillText('SCAN QR OR TAP NFC CARD', qrCenterX, bottomStart);
  }

  if (config.showSerialId !== false) {
    const serialPos = computeSerialIdPlacement(
      placement,
      dpi,
      config,
      Boolean(effectiveTemplate.background_image_url)
    );
    const serialColor = resolveSerialIdColor(config, options.serialIdColor || card.serial_id_color);
    ctx.fillStyle = serialColor;
    ctx.font = `700 ${serialPos.fontSize}px "JetBrains Mono", monospace`;
    ctx.fillText(card.serial_id, serialPos.x, serialPos.y);
  }

  // 6. Bottom middle centre business attribution ("provided by OneTapFlow")
  if (!isSplitPreset) {
    const attrColor =
      config.textColor || (isDarkBackground(config.backgroundColor || '#FFFFFF') ? '#F4F4F5' : '#27272A');
    drawProviderAttribution(ctx, canvas.width, canvas.height, dpi, attrColor);
  }

  return canvas;
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadCardPng(
  card: QrCard,
  template: QrTemplate | null | undefined,
  origin: string,
  options: RenderOptions = {}
) {
  const canvas = await renderCardToCanvas(card, template, origin, options);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error(`Failed to encode PNG for ${card.serial_id}`);
  triggerBlobDownload(blob, `${card.serial_id}-${card.print_format}.png`);
}

export async function downloadCardPdf(
  card: QrCard,
  template: QrTemplate | null | undefined,
  origin: string,
  options: RenderOptions = {}
) {
  const format = normalizePrintFormat(card.print_format, template?.print_format ? normalizePrintFormat(template.print_format) : '4x4');
  const { widthIn, heightIn } = getPrintDimensionsInches(format);
  const canvas = await renderCardToCanvas(card, template, origin, options);
  const dataUrl = canvas.toDataURL('image/png', 1.0);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'in',
    format: [widthIn, heightIn],
    compress: true,
  });
  doc.addImage(dataUrl, 'PNG', 0, 0, widthIn, heightIn, undefined, 'FAST');
  doc.save(`${card.serial_id}-${format}.pdf`);
}

export interface BatchExportResult {
  exportedCount: number;
  failed: Array<{ serialId: string; error: string }>;
}

export async function exportBulkPdf(
  cards: QrCard[],
  templates: QrTemplate[],
  origin: string,
  filename: string,
  onProgress?: (completed: number, total: number) => void,
  options: RenderOptions = {}
): Promise<BatchExportResult> {
  if (cards.length === 0) throw new Error('No cards selected for PDF export.');
  const templateMap = new Map(templates.map((t) => [t.id, t]));
  const firstFmt = normalizePrintFormat(cards[0].print_format);
  const firstDim = getPrintDimensionsInches(firstFmt);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'in',
    format: [firstDim.widthIn, firstDim.heightIn],
    compress: true,
  });

  const failed: Array<{ serialId: string; error: string }> = [];
  let exportedCount = 0;

  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    const fmt = normalizePrintFormat(card.print_format);
    const dim = getPrintDimensionsInches(fmt);
    try {
      const tpl = card.template_id ? templateMap.get(card.template_id) : templates.find((t) => t.print_format === fmt);
      const canvas = await renderCardToCanvas(card, tpl, origin, {
        dpi: options.dpi || (cards.length > 50 ? 200 : 300),
        marginInches: options.marginInches,
        errorCorrectionLevel: options.errorCorrectionLevel,
        serialIdColor: options.serialIdColor,
      });
      const dataUrl = canvas.toDataURL('image/png', 0.95);
      if (exportedCount > 0) {
        doc.addPage([dim.widthIn, dim.heightIn], 'portrait');
      }
      doc.addImage(dataUrl, 'PNG', 0, 0, dim.widthIn, dim.heightIn, undefined, 'FAST');
      exportedCount++;
    } catch (err) {
      failed.push({
        serialId: card.serial_id,
        error: err instanceof Error ? err.message : 'Unknown render error',
      });
    }
    onProgress?.(i + 1, cards.length);
    // Yield to browser UI thread on large batches
    if (i % 8 === 0) await new Promise((r) => setTimeout(r, 0));
  }

  if (exportedCount > 0) {
    doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
  }
  return { exportedCount, failed };
}

export async function exportBulkPngZip(
  cards: QrCard[],
  templates: QrTemplate[],
  origin: string,
  filename: string,
  onProgress?: (completed: number, total: number) => void,
  options: RenderOptions = {}
): Promise<BatchExportResult> {
  if (cards.length === 0) throw new Error('No cards selected for PNG ZIP export.');
  const templateMap = new Map(templates.map((t) => [t.id, t]));
  const zip = new JSZip();
  const failed: Array<{ serialId: string; error: string }> = [];
  let exportedCount = 0;

  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    const fmt = normalizePrintFormat(card.print_format);
    try {
      const tpl = card.template_id ? templateMap.get(card.template_id) : templates.find((t) => t.print_format === fmt);
      const canvas = await renderCardToCanvas(card, tpl, origin, {
        dpi: options.dpi || (cards.length > 50 ? 200 : 300),
        marginInches: options.marginInches,
        errorCorrectionLevel: options.errorCorrectionLevel,
        serialIdColor: options.serialIdColor,
      });
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('PNG encoding failed');
      zip.file(`${card.serial_id}-${fmt}.png`, blob);
      exportedCount++;
    } catch (err) {
      failed.push({
        serialId: card.serial_id,
        error: err instanceof Error ? err.message : 'Unknown render error',
      });
    }
    onProgress?.(i + 1, cards.length);
    if (i % 8 === 0) await new Promise((r) => setTimeout(r, 0));
  }

  if (exportedCount > 0) {
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    triggerBlobDownload(zipBlob, filename.endsWith('.zip') ? filename : `${filename}.zip`);
  }
  return { exportedCount, failed };
}

export function exportInventoryCsv(cards: QrCard[], origin: string, filename = 'raxqr-inventory.csv') {
  const escape = (val: unknown) => {
    const s = String(val ?? '');
    if (s.includes('"') || s.includes(',') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const headers = [
    'Serial ID',
    'Card UUID',
    'Package Plan',
    'Dynamic QR URL',
    'NFC Enabled',
    'NFC Tap URL',
    'Business Name',
    'Card Title',
    'Print Format',
    'Status',
    'Verification Status',
    'Customer Name',
    'Total Scans',
    'Unique Scans',
    'Destination Clicks',
    'Last Scan',
    'Created Date',
  ];
  const rows = cards.map((c) => {
    const pkg = getPackageMeta(c.plan_tier);
    return [
      c.serial_id,
      c.card_uuid,
      `${pkg.name} (${pkg.priceLabel})`,
      buildDynamicQrUrl(origin, c.serial_id),
      c.nfc_enabled !== 0 ? 'Yes' : 'No',
      c.nfc_enabled !== 0 ? buildNfcTapUrl(origin, c.serial_id) : '',
      c.business_name,
      c.card_title,
      c.print_format,
      c.status,
      c.verification_status,
      c.customer_name || '',
      c.total_scans ?? 0,
      c.unique_scans ?? 0,
      c.total_clicks ?? 0,
      c.last_scan_at || '',
      c.created_at,
    ];
  });
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  triggerBlobDownload(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), filename);
}
