import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import type { QrCard, QrTemplate } from '../types';
import { buildDynamicQrUrl } from '../lib/qrLogic';
import { renderCardToCanvas } from '../lib/cardRenderer';

export function QrThumbnail({
  serialId,
  size = 44,
  className = '',
}: {
  serialId: string;
  size?: number;
  className?: string;
}) {
  const [src, setSrc] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    const url = buildDynamicQrUrl(window.location.origin, serialId);
    QRCode.toDataURL(url, {
      width: Math.max(96, size * 2),
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#09090B', light: '#FFFFFF' },
    })
      .then((dataUrl) => {
        if (!cancelled) setSrc(dataUrl);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [serialId, size]);

  return (
    <div
      style={{ width: size, height: size }}
      className={`shrink-0 overflow-hidden rounded border border-zinc-200 bg-white flex items-center justify-center ${className}`}
    >
      {src ? (
        <img
          src={src}
          alt={`QR code for ${serialId}`}
          className="h-full w-full object-contain"
          referrerPolicy="no-referrer"
        />
      ) : (
        <div className="h-3 w-3 rounded-sm bg-zinc-200" />
      )}
    </div>
  );
}

export function PrintCardLivePreview({
  card,
  template,
  maxWidth = 320,
}: {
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
  >;
  template?: QrTemplate | null;
  maxWidth?: number;
}) {
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [rendering, setRendering] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setRendering(true);
    renderCardToCanvas(card, template, window.location.origin, {
      dpi: 150,
      serialIdColor: card.serial_id_color,
    })
      .then((canvas) => {
        if (!cancelled) {
          setPreviewUrl(canvas.toDataURL('image/png'));
          setRendering(false);
        }
      })
      .catch(() => {
        if (!cancelled) setRendering(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    card.serial_id,
    card.business_name,
    card.card_title,
    card.headline,
    card.subheadline,
    card.logo_url,
    card.print_format,
    card.serial_id_color,
    card.plan_tier,
    card.custom_card_artwork_url,
    card.custom_card_config_json,
    template?.id,
    template?.config_json,
    template?.background_image_url,
  ]);

  const aspectClass = card.print_format === '4x6' ? 'aspect-[2/3]' : 'aspect-square';

  return (
    <div
      style={{ maxWidth }}
      className={`w-full mx-auto overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50 shadow-sm ${aspectClass} flex items-center justify-center`}
    >
      {previewUrl ? (
        <img
          src={previewUrl}
          alt={`Print preview for ${card.serial_id} (${card.print_format})`}
          className={`h-full w-full object-contain transition-opacity duration-150 ${rendering ? 'opacity-60' : 'opacity-100'}`}
          referrerPolicy="no-referrer"
        />
      ) : (
        <div className="text-xs text-zinc-400">Rendering print card...</div>
      )}
    </div>
  );
}
