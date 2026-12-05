import { useState } from 'react';
import { Check, Copy, ExternalLink, Nfc, QrCode, Smartphone } from 'lucide-react';
import { buildDynamicQrUrl } from '../lib/qrLogic';
import { buildNfcTapUrl, buildShortNfcUrl, isWebNfcSupported, writeUrlToNfcTag } from '../lib/nfc';

interface NfcTapPanelProps {
  serialId: string;
  nfcEnabled: boolean;
  nfcTagUid?: string;
  compact?: boolean;
}

export function NfcTapPanel({ serialId, nfcEnabled, nfcTagUid, compact = false }: NfcTapPanelProps) {
  const [copiedKey, setCopiedKey] = useState<'qr' | 'nfc' | 'short' | null>(null);
  const [writing, setWriting] = useState(false);
  const [writeMessage, setWriteMessage] = useState<{ type: 'ok' | 'info' | 'err'; text: string } | null>(null);

  const cleanSerial = (serialId || 'RAX-000001').trim() || 'RAX-000001';
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const qrUrl = buildDynamicQrUrl(origin, cleanSerial);
  const nfcUrl = buildNfcTapUrl(origin, cleanSerial);
  const shortNfcUrl = buildShortNfcUrl(origin, cleanSerial);
  const webNfcAvailable = isWebNfcSupported();

  async function copyUrl(key: 'qr' | 'nfc' | 'short', value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      setWriteMessage({ type: 'err', text: 'Clipboard permission denied. Select and copy the URL manually.' });
    }
  }

  async function handleWriteNfcTag() {
    if (!nfcEnabled) {
      setWriteMessage({
        type: 'info',
        text: 'Enable NFC Tap on this card first before writing the NDEF link to an NFC chip.',
      });
      return;
    }

    if (!webNfcAvailable) {
      await copyUrl('nfc', nfcUrl);
      setWriteMessage({
        type: 'info',
        text: 'NFC Tap URL copied. Direct browser writing works in Chrome on Android; on iPhone or desktop, paste this URL into NFC Tools to program your NFC chip.',
      });
      return;
    }

    setWriting(true);
    setWriteMessage({ type: 'info', text: 'Hold your phone near the NFC card or sticker to write...' });
    try {
      await writeUrlToNfcTag(nfcUrl);
      setWriteMessage({
        type: 'ok',
        text: `Successfully wrote ${cleanSerial} NFC Tap link to the chip.`,
      });
    } catch (err) {
      setWriteMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to write NFC tag.',
      });
    } finally {
      setWriting(false);
    }
  }

  return (
    <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 space-y-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-zinc-900">
          <Nfc className="h-3.5 w-3.5 text-amber-700" />
          <span>QR + NFC Dual Tap Link</span>
        </div>
        <span
          className={`font-medium ${
            nfcEnabled ? 'text-emerald-700' : 'text-zinc-500'
          }`}
        >
          {nfcEnabled ? 'NFC Tap Enabled' : 'QR Only'}
        </span>
      </div>

      <p className="text-[11px] text-zinc-600 leading-relaxed">
        Tapping the NFC chip or scanning the QR code on <span className="font-mono font-semibold text-zinc-900">{cleanSerial}</span> opens the exact same business landing page.
      </p>

      {/* QR Scan URL */}
      <div className="rounded-lg border border-zinc-200 bg-white p-2.5 space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-600">
            <QrCode className="h-3 w-3" />
            <span>QR Scan URL</span>
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => copyUrl('qr', qrUrl)}
              aria-label={`Copy QR URL for ${cleanSerial}`}
              className="inline-flex items-center gap-1 rounded border border-zinc-200 px-1.5 py-0.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50"
            >
              {copiedKey === 'qr' ? <Check className="h-3 w-3 text-emerald-700" /> : <Copy className="h-3 w-3" />}
              <span>{copiedKey === 'qr' ? 'Copied' : 'Copy'}</span>
            </button>
            <a
              href={qrUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Open QR page for ${cleanSerial}`}
              className="inline-flex items-center gap-1 rounded border border-zinc-200 px-1.5 py-0.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50"
            >
              <span>Open</span>
              <ExternalLink className="h-2.5 w-2.5" />
            </a>
          </div>
        </div>
        <div className="font-mono text-[11px] text-zinc-900 break-all">{qrUrl}</div>
      </div>

      {/* NFC Tap URL */}
      <div
        className={`rounded-lg border p-2.5 space-y-1.5 ${
          nfcEnabled ? 'border-amber-200 bg-amber-50/40' : 'border-zinc-200 bg-zinc-100/70 opacity-75'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-900">
            <Smartphone className="h-3 w-3" />
            <span>NFC Tap URL (NDEF URI)</span>
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => copyUrl('nfc', nfcUrl)}
              aria-label={`Copy NFC URL for ${cleanSerial}`}
              className="inline-flex items-center gap-1 rounded border border-amber-300 bg-white px-1.5 py-0.5 text-[11px] font-medium text-zinc-800 hover:bg-amber-50"
            >
              {copiedKey === 'nfc' ? <Check className="h-3 w-3 text-emerald-700" /> : <Copy className="h-3 w-3" />}
              <span>{copiedKey === 'nfc' ? 'Copied' : 'Copy'}</span>
            </button>
            {nfcEnabled && (
              <a
                href={nfcUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Test NFC tap for ${cleanSerial}`}
                className="inline-flex items-center gap-1 rounded bg-zinc-950 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-zinc-800"
              >
                <span>Test Tap</span>
                <ExternalLink className="h-2.5 w-2.5 text-amber-400" />
              </a>
            )}
          </div>
        </div>
        <div className="font-mono text-[11px] text-zinc-900 break-all">{nfcUrl}</div>
        {!compact && (
          <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-zinc-500">
            <span className="truncate font-mono">Short alias: {shortNfcUrl}</span>
            <button
              type="button"
              onClick={() => copyUrl('short', shortNfcUrl)}
              className="shrink-0 text-amber-800 hover:underline font-medium"
            >
              {copiedKey === 'short' ? 'Copied' : 'Copy alias'}
            </button>
          </div>
        )}
        {nfcTagUid && (
          <div className="text-[11px] text-zinc-600 font-mono">
            Chip UID: <span className="font-semibold text-zinc-900">{nfcTagUid}</span>
          </div>
        )}
      </div>

      <button
        type="button"
        disabled={writing || !nfcEnabled}
        onClick={handleWriteNfcTag}
        className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-900 hover:bg-zinc-100 disabled:opacity-50"
      >
        <Nfc className="h-3.5 w-3.5 text-amber-700" />
        <span>
          {writing
            ? 'Hold Card Near Phone...'
            : webNfcAvailable
              ? 'Write URL to NFC Card'
              : 'Copy NFC NDEF Link for Chip Writer'}
        </span>
      </button>

      {writeMessage && (
        <div
          className={`rounded-lg border px-2.5 py-2 text-[11px] leading-relaxed ${
            writeMessage.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : writeMessage.type === 'err'
                ? 'border-red-200 bg-red-50 text-red-700'
                : 'border-zinc-200 bg-white text-zinc-700'
          }`}
        >
          {writeMessage.text}
        </div>
      )}
    </div>
  );
}
