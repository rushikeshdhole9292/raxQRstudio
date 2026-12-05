import { useEffect, useState } from 'react';
import {
  BarChart3,
  Download,
  ExternalLink,
  Nfc,
  Pencil,
  Power,
  Search,
  UserCheck,
  UserMinus,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { downloadCardPdf } from '../lib/cardRenderer';
import { buildNfcTapUrl } from '../lib/nfc';
import { getPackageMeta, normalizePlanTier } from '../lib/packages';
import { buildDynamicQrUrl } from '../lib/qrLogic';
import type { QrCard, QrTemplate } from '../types';
import { QrThumbnail } from './QrPreviewBox';

interface CardWalletViewProps {
  templates: QrTemplate[];
  onOpenDetail: (cardId: number) => void;
  onEditCard: (card: QrCard) => void;
  onGoToCustomers: () => void;
  onGoToAnalytics: () => void;
}

export function CardWalletView({
  templates,
  onOpenDetail,
  onEditCard,
  onGoToCustomers,
  onGoToAnalytics,
}: CardWalletViewProps) {
  const [cards, setCards] = useState<QrCard[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);

  async function loadWallet() {
    setLoading(true);
    try {
      const res = await apiRequest<{ cards: QrCard[] }>('/api/admin/cards?includeAll=1');
      setCards(res.cards);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadWallet();
  }, []);

  async function toggleStatus(card: QrCard) {
    setBusyId(card.id);
    try {
      const nextStatus = card.status === 'active' || card.status === 'assigned' ? 'inactive' : 'active';
      await apiRequest(`/api/admin/cards/${card.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadWallet();
    } finally {
      setBusyId(null);
    }
  }

  async function handleUnassign(card: QrCard) {
    setBusyId(card.id);
    try {
      const detail = await apiRequest<{ assignments: Array<{ id: number; unassigned_at: string | null }> }>(
        `/api/admin/cards/${card.id}`
      );
      const activeAssign = detail.assignments.find((a) => !a.unassigned_at);
      if (activeAssign) {
        await apiRequest(`/api/admin/assignments/${activeAssign.id}/unassign`, { method: 'POST' });
        await loadWallet();
      }
    } finally {
      setBusyId(null);
    }
  }

  const filtered = cards.filter((c) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      c.serial_id.toLowerCase().includes(q) ||
      c.business_name.toLowerCase().includes(q) ||
      c.card_title.toLowerCase().includes(q);
    const matchesStatus = statusFilter === 'all' || c.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-950">QR Card Wallet</h1>
          <p className="mt-1 text-sm text-zinc-600">
            Visual wallet overview of every generated NFC &amp; QR card under your administration.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
            <input
              type="search"
              aria-label="Search wallet cards"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search wallet..."
              className="rounded-lg border border-zinc-200 bg-white pl-9 pr-3 py-2 text-sm text-zinc-950 focus:border-amber-600 focus:outline-none"
            />
          </div>
          <select
            aria-label="Filter wallet by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900"
          >
            <option value="all">All</option>
            <option value="active">Active</option>
            <option value="assigned">Assigned</option>
            <option value="unassigned">Unassigned</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-44 rounded-xl border border-zinc-200 bg-zinc-50 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-zinc-200 bg-white p-12 text-center text-sm text-zinc-500">
          No cards match your wallet filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((card) => {
            const cardTier = normalizePlanTier(card.plan_tier);
            const pkg = getPackageMeta(cardTier);
            const tpl =
              templates.find((t) => t.id === card.template_id) ||
              templates.find((t) => normalizePlanTier(t.plan_tier) === cardTier) ||
              templates[0];
            const isLive = card.status === 'active' || card.status === 'assigned';
            return (
              <div
                key={card.id}
                className="rounded-xl border border-zinc-200 bg-white p-5 flex flex-col justify-between gap-4 hover:border-zinc-300 transition-colors"
              >
                <div className="flex items-start gap-4">
                  <QrThumbnail serialId={card.serial_id} size={72} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-amber-800 tabular-nums">
                        {card.serial_id}
                      </span>
                      <span
                        className={`text-xs capitalize font-medium ${
                          isLive ? 'text-emerald-700' : 'text-zinc-500'
                        }`}
                      >
                        {card.status}
                      </span>
                    </div>
                    <h2 className="mt-1 text-base font-semibold text-zinc-950 truncate">{card.business_name}</h2>
                    <div className="flex items-center gap-2 text-xs text-zinc-600">
                      <span className="truncate">{card.card_title}</span>
                      <span className="shrink-0 font-mono text-[10px] font-semibold text-amber-800">
                        · {pkg.shortName} {pkg.priceLabel}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-2 text-xs text-zinc-500 tabular-nums">
                      <span>{card.total_scans ?? 0} scans</span>
                      <span aria-hidden="true">·</span>
                      <span>{card.last_scan_at ? `Last ${card.last_scan_at.slice(0, 10)}` : 'No scans yet'}</span>
                    </div>
                    <div className="mt-1 text-[11px] text-zinc-400 tabular-nums">
                      Created {card.created_at.slice(0, 10)}
                      {' · '}
                      <span className={card.nfc_enabled !== 0 ? 'text-amber-800 font-medium' : 'text-zinc-400'}>
                        {card.nfc_enabled !== 0 ? 'QR + NFC' : 'QR Only'}
                      </span>
                      {card.owner_email ? ` · Owner: ${card.owner_email}` : card.customer_name ? ` · Assigned to ${card.customer_name}` : ''}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 border-t border-zinc-100 pt-3">
                  <a
                    href={buildDynamicQrUrl(window.location.origin, card.serial_id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
                  >
                    <ExternalLink className="h-3 w-3" />
                    <span>Open QR</span>
                  </a>
                  {card.nfc_enabled !== 0 && (
                    <a
                      href={buildNfcTapUrl(window.location.origin, card.serial_id)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100"
                    >
                      <Nfc className="h-3 w-3" />
                      <span>Tap NFC</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => onEditCard(card)}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
                  >
                    <Pencil className="h-3 w-3" />
                    <span>Edit</span>
                  </button>
                  {card.customer_id ? (
                    <button
                      type="button"
                      disabled={busyId === card.id}
                      onClick={() => handleUnassign(card)}
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
                    >
                      <UserMinus className="h-3 w-3" />
                      <span>Unassign</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onGoToCustomers}
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
                    >
                      <UserCheck className="h-3 w-3" />
                      <span>Assign</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyId === card.id}
                    onClick={() => toggleStatus(card)}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
                  >
                    <Power className="h-3 w-3" />
                    <span>{isLive ? 'Deactivate' : 'Activate'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadCardPdf(card, tpl, window.location.origin)}
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
                  >
                    <Download className="h-3 w-3" />
                    <span>PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenDetail(card.id);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100"
                  >
                    <BarChart3 className="h-3 w-3" />
                    <span>Analytics</span>
                  </button>
                  <button
                    type="button"
                    onClick={onGoToAnalytics}
                    className="sr-only"
                    aria-label={`Portfolio analytics for ${card.serial_id}`}
                  >
                    Portfolio Analytics
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
