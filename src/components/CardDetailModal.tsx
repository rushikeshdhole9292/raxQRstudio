import { useEffect, useState } from 'react';
import { Download, FileText, Pencil, Printer, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { downloadCardPdf, downloadCardPng } from '../lib/cardRenderer';
import { getPackageMeta, normalizePlanTier } from '../lib/packages';
import { NfcTapPanel } from './NfcTapPanel';
import { PrintCardLivePreview } from './QrPreviewBox';
import type { CardAssignment, QrCard, QrDestination, QrScan, QrTemplate } from '../types';

interface CardDetailModalProps {
  cardId: number | null;
  templates: QrTemplate[];
  onClose: () => void;
  onEdit: (card: QrCard) => void;
}

export function CardDetailModal({ cardId, templates, onClose, onEdit }: CardDetailModalProps) {
  const [loading, setLoading] = useState(false);
  const [card, setCard] = useState<QrCard | null>(null);
  const [destinations, setDestinations] = useState<QrDestination[]>([]);
  const [assignments, setAssignments] = useState<CardAssignment[]>([]);
  const [recentScans, setRecentScans] = useState<QrScan[]>([]);

  useEffect(() => {
    if (!cardId) return;
    setLoading(true);
    apiRequest<{
      card: QrCard;
      destinations: QrDestination[];
      assignments: CardAssignment[];
      recentScans: QrScan[];
    }>(`/api/admin/cards/${cardId}`)
      .then((res) => {
        setCard(res.card);
        setDestinations(res.destinations);
        setAssignments(res.assignments);
        setRecentScans(res.recentScans);
      })
      .finally(() => setLoading(false));
  }, [cardId]);

  if (!cardId) return null;

  const cardTier = card ? normalizePlanTier(card.plan_tier) : 'basic';
  const cardPkg = getPackageMeta(cardTier);
  const tpl = card
    ? templates.find((t) => t.id === card.template_id) ||
      templates.find((t) => normalizePlanTier(t.plan_tier) === cardTier) ||
      templates[0]
    : undefined;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/60 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-label="QR Card Details and Preview"
    >
      <div className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-2xl border border-zinc-200 bg-white shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-zinc-200 bg-white px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-zinc-950">
              {card ? `${card.serial_id} — ${card.business_name}` : 'Loading Card...'}
            </h2>
            {card && (
              <p className="text-xs text-zinc-500">
                {card.card_title} · {cardPkg.name} ({cardPkg.priceLabel}) · Format {card.print_format} · Status {card.status}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close card preview modal"
            className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {loading || !card ? (
          <div className="p-8 text-center text-sm text-zinc-500">Loading card details...</div>
        ) : (
          <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 space-y-4">
              <PrintCardLivePreview card={card} template={tpl} maxWidth={340} />
              <NfcTapPanel
                serialId={card.serial_id}
                nfcEnabled={card.nfc_enabled !== 0}
                nfcTagUid={card.nfc_tag_uid}
              />

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => downloadCardPdf(card, tpl, window.location.origin)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-zinc-950 px-3 py-2 text-xs font-medium text-white hover:bg-zinc-800"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Download PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => downloadCardPng(card, tpl, window.location.origin)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download PNG</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onEdit({ ...card, destinations });
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 hover:bg-amber-100"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Edit Card</span>
                </button>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-5">
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl border border-zinc-200 p-3">
                  <div className="text-xs text-zinc-500">Total Scans &amp; Taps</div>
                  <div className="mt-1 text-xl font-bold tabular-nums">{card.total_scans ?? 0}</div>
                  <div className="mt-0.5 text-[11px] text-zinc-500 tabular-nums">
                    {card.qr_scans_count ?? 0} QR · {card.nfc_taps_count ?? 0} NFC
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-200 p-3">
                  <div className="text-xs text-zinc-500">Unique Visitors</div>
                  <div className="mt-1 text-xl font-bold tabular-nums">{card.unique_scans ?? 0}</div>
                </div>
                <div className="rounded-xl border border-zinc-200 p-3">
                  <div className="text-xs text-zinc-500">Link Clicks</div>
                  <div className="mt-1 text-xl font-bold text-amber-700 tabular-nums">{card.total_clicks ?? 0}</div>
                </div>
              </div>

              {(card.owner_email || card.custom_design_notes) && (
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 space-y-1.5 text-xs">
                  {card.owner_email && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-zinc-800">Owner Portal Account:</span>
                      <span className="font-mono text-zinc-700">
                        {card.owner_name ? `${card.owner_name} · ` : ''}
                        {card.owner_email}
                      </span>
                    </div>
                  )}
                  {card.custom_design_notes && (
                    <div className="text-zinc-600">
                      <span className="font-semibold text-zinc-800">Customize Card Brief: </span>
                      {card.custom_design_notes}
                    </div>
                  )}
                </div>
              )}

              <div>
                <h3 className="text-sm font-semibold text-zinc-950 mb-2">
                  Configured Destination Links ({destinations.length})
                </h3>
                {destinations.length === 0 ? (
                  <p className="text-xs text-zinc-500">No destination links configured yet.</p>
                ) : (
                  <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200">
                    {destinations.map((d) => (
                      <div key={d.id} className="flex items-center justify-between px-3.5 py-2.5 text-xs">
                        <div className="min-w-0">
                          <div className="font-medium text-zinc-900">
                            {d.custom_label}{' '}
                            <span className="text-zinc-400 font-normal">({d.platform_name})</span>
                          </div>
                          <div className="text-zinc-500 truncate max-w-sm">{d.url}</div>
                        </div>
                        <div className="text-right shrink-0 ml-3">
                          <span className="font-mono font-semibold tabular-nums">{d.clicks_count ?? 0} clicks</span>
                          <div className="text-[11px] text-zinc-400">{d.is_active ? 'Active' : 'Disabled'}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h3 className="text-sm font-semibold text-zinc-950 mb-2">Customer Assignment History</h3>
                {assignments.length === 0 ? (
                  <p className="text-xs text-zinc-500">Unassigned inventory card.</p>
                ) : (
                  <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200">
                    {assignments.map((a) => (
                      <div key={a.id} className="px-3.5 py-2.5 text-xs flex items-center justify-between">
                        <div>
                          <div className="font-medium text-zinc-900">{a.customer_name}</div>
                          <div className="text-zinc-500">
                            {a.customer_email || a.customer_phone || 'No contact'} · {a.verification_status}
                          </div>
                        </div>
                        <div className="text-right text-zinc-500 tabular-nums">
                          <div>Assigned {a.assigned_at.slice(0, 10)}</div>
                          {a.unassigned_at && <div>Unassigned {a.unassigned_at.slice(0, 10)}</div>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h3 className="text-sm font-semibold text-zinc-950 mb-2">Recent Scan Log</h3>
                {recentScans.length === 0 ? (
                  <p className="text-xs text-zinc-500">No scans recorded for this card yet.</p>
                ) : (
                  <div className="max-h-40 overflow-y-auto divide-y divide-zinc-100 rounded-xl border border-zinc-200">
                    {recentScans.map((s) => (
                      <div key={s.id} className="px-3.5 py-2 text-xs flex items-center justify-between gap-2">
                        <span className="text-zinc-800">
                          <span
                            className={`mr-1.5 font-mono text-[10px] font-semibold uppercase ${
                              s.scan_source === 'nfc' || s.referrer === 'nfc-tap'
                                ? 'text-amber-800'
                                : 'text-zinc-500'
                            }`}
                          >
                            {s.scan_source === 'nfc' || s.referrer === 'nfc-tap' ? 'NFC' : 'QR'}
                          </span>
                          {s.device_type} · {s.os} · {s.browser}
                        </span>
                        <span className="font-mono text-zinc-500 tabular-nums shrink-0">
                          {new Date(s.scanned_at).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
