export type ScanSource = 'qr' | 'nfc';

export function buildNfcTapUrl(origin: string, serialId: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return `${cleanOrigin}/q/${encodeURIComponent(serialId.trim())}?source=nfc`;
}

export function buildShortNfcUrl(origin: string, serialId: string): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return `${cleanOrigin}/nfc/${encodeURIComponent(serialId.trim())}`;
}

export function detectScanSource(rawSource?: string | null, rawReferrer?: string | null): ScanSource {
  const src = String(rawSource || '').trim().toLowerCase();
  if (src === 'nfc' || src === 'nfc-tap' || src === 'tap') return 'nfc';
  const ref = String(rawReferrer || '').trim().toLowerCase();
  if (ref === 'nfc' || ref === 'nfc-tap' || ref.includes('source=nfc') || ref.includes('/nfc/')) {
    return 'nfc';
  }
  return 'qr';
}

export function extractPublicCardRoute(
  pathname: string,
  search = ''
): { serialId: string | null; source: ScanSource } {
  const match = pathname.match(/^\/(q|card|nfc)\/([^/?#]+)/i);
  if (!match) {
    return { serialId: null, source: 'qr' };
  }
  const routePrefix = match[1].toLowerCase();
  const serialId = decodeURIComponent(match[2]);
  const params = new URLSearchParams(search || '');
  const querySource = (params.get('source') || params.get('via') || '').trim().toLowerCase();
  const isTapParam = params.get('tap') === '1';

  const source: ScanSource =
    routePrefix === 'nfc' || querySource === 'nfc' || querySource === 'nfc-tap' || isTapParam
      ? 'nfc'
      : 'qr';

  return { serialId, source };
}

export function buildVirtualMenuUrl(origin: string, slug: string, source: ScanSource = 'qr'): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const cleanSlug = encodeURIComponent(slug.trim());
  return source === 'nfc' ? `${cleanOrigin}/menu/${cleanSlug}?source=nfc` : `${cleanOrigin}/menu/${cleanSlug}`;
}

export function extractPublicMenuRoute(
  pathname: string,
  search = ''
): { slug: string | null; source: ScanSource } {
  const match = pathname.match(/^\/(?:menu|m)\/([^/?#]+)/i);
  if (!match) {
    return { slug: null, source: 'qr' };
  }
  const slug = decodeURIComponent(match[1]);
  const params = new URLSearchParams(search || '');
  const querySource = (params.get('source') || params.get('via') || '').trim().toLowerCase();
  const isTapParam = params.get('tap') === '1';
  const source: ScanSource =
    querySource === 'nfc' || querySource === 'nfc-tap' || isTapParam ? 'nfc' : 'qr';
  return { slug, source };
}

export function isWebNfcSupported(): boolean {
  return typeof window !== 'undefined' && 'NDEFReader' in window;
}

interface WebNdefReader {
  write: (message: { records: Array<{ recordType: string; data: string }> }) => Promise<void>;
}

export async function writeUrlToNfcTag(url: string): Promise<void> {
  if (!isWebNfcSupported()) {
    throw new Error(
      'Direct NFC writing requires Chrome on Android over HTTPS. Copy the NFC Tap URL below and write it with any NFC writer app (such as NFC Tools).'
    );
  }
  const NdefCtor = (window as unknown as { NDEFReader: new () => WebNdefReader }).NDEFReader;
  const reader = new NdefCtor();
  await reader.write({
    records: [{ recordType: 'url', data: url }],
  });
}
