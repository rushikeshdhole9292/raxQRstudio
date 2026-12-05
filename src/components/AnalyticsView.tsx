import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ShieldAlert } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { DashboardAnalytics, QrCard } from '../types';

export function AnalyticsView() {
  const [range, setRange] = useState<'today' | '7d' | '30d' | '90d'>('30d');
  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(null);
  const [cards, setCards] = useState<QrCard[]>([]);
  const [selectedCardId, setSelectedCardId] = useState<string>('all');
  const [cardDetail, setCardDetail] = useState<{
    card: QrCard;
    destinations: Array<{ id: number; platform_name: string; custom_label: string; clicks_count: number }>;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      apiRequest<DashboardAnalytics>(`/api/admin/analytics?range=${range}`),
      apiRequest<{ cards: QrCard[] }>('/api/admin/cards?includeAll=1'),
    ])
      .then(([aRes, cRes]) => {
        setAnalytics(aRes);
        setCards(cRes.cards);
      })
      .finally(() => setLoading(false));
  }, [range]);

  useEffect(() => {
    if (selectedCardId === 'all') {
      setCardDetail(null);
      return;
    }
    apiRequest<{
      card: QrCard;
      destinations: Array<{ id: number; platform_name: string; custom_label: string; clicks_count: number }>;
    }>(`/api/admin/cards/${selectedCardId}`)
      .then((res) => setCardDetail(res))
      .catch(() => setCardDetail(null));
  }, [selectedCardId]);

  const totalScans = analytics?.summary.recordedScans || 0;
  const uniqueScans = analytics?.summary.uniqueScans || 0;
  const repeatScans = Math.max(0, totalScans - uniqueScans);
  const clicks = analytics?.summary.destinationClicks || 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-950">Analytics &amp; Attribution</h1>
          <p className="mt-1 text-sm text-zinc-600">
            Compare QR scans, repeat visitor behavior, and destination link conversion rates.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter analytics by card"
            value={selectedCardId}
            onChange={(e) => setSelectedCardId(e.target.value)}
            className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-800"
          >
            <option value="all">All Cards Portfolio</option>
            {cards.map((c) => (
              <option key={c.id} value={c.id}>
                {c.serial_id} — {c.business_name}
              </option>
            ))}
          </select>

          <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-1">
            {(['today', '7d', '30d', '90d'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md ${
                  range === r ? 'bg-white text-zinc-950 shadow-sm' : 'text-zinc-600'
                }`}
              >
                {r === 'today' ? 'Today' : r.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Privacy & Methodology Callout */}
      <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 flex items-start gap-3">
        <ShieldAlert className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
        <div className="text-xs text-zinc-600 leading-relaxed">
          <span className="font-semibold text-zinc-900">Privacy-Conscious Analytics Notice:</span> Raw visitor IP
          addresses are never stored. Unique vs. returning visitors are estimated using a daily rotating one-way SHA-256
          session hash, so cross-day visits or private browser resets appear as new sessions. Approximate country and
          city rely on upstream CDN/proxy geolocation headers when present and are marked unavailable on local or
          private networks. Destination link clicks are always tracked separately and never counted as QR scans.
        </div>
      </div>

      {cardDetail ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="rounded-xl border border-zinc-200 bg-white p-4">
              <div className="text-xs text-zinc-500">Total Card Scans</div>
              <div className="mt-1.5 text-2xl font-bold tabular-nums">{cardDetail.card.total_scans ?? 0}</div>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-white p-4">
              <div className="text-xs text-zinc-500">Unique Visitors</div>
              <div className="mt-1.5 text-2xl font-bold tabular-nums">{cardDetail.card.unique_scans ?? 0}</div>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-white p-4">
              <div className="text-xs text-zinc-500">Repeat Scans</div>
              <div className="mt-1.5 text-2xl font-bold tabular-nums">
                {Math.max(0, (cardDetail.card.total_scans ?? 0) - (cardDetail.card.unique_scans ?? 0))}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-white p-4">
              <div className="text-xs text-zinc-500">Destination Clicks</div>
              <div className="mt-1.5 text-2xl font-bold text-amber-700 tabular-nums">
                {cardDetail.card.total_clicks ?? 0}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-white p-5">
            <h2 className="text-base font-semibold text-zinc-950 mb-4">
              Link Performance for {cardDetail.card.serial_id}
            </h2>
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-200 text-xs font-medium text-zinc-500">
                <tr>
                  <th className="py-2">Platform</th>
                  <th className="py-2">Button Label</th>
                  <th className="py-2 text-right">Recorded Clicks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {cardDetail.destinations.map((d) => (
                  <tr key={d.id}>
                    <td className="py-2.5 font-medium text-zinc-900">{d.platform_name}</td>
                    <td className="py-2.5 text-zinc-600">{d.custom_label}</td>
                    <td className="py-2.5 text-right font-mono font-semibold tabular-nums">
                      {d.clicks_count ?? 0}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="rounded-xl border border-zinc-200 bg-white p-4">
              <div className="text-xs text-zinc-500">Total Scans ({range})</div>
              <div className="mt-1.5 text-2xl font-bold tabular-nums">{totalScans}</div>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-white p-4">
              <div className="text-xs text-zinc-500">Unique Visitors</div>
              <div className="mt-1.5 text-2xl font-bold tabular-nums">{uniqueScans}</div>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-white p-4">
              <div className="text-xs text-zinc-500">Repeat Scans</div>
              <div className="mt-1.5 text-2xl font-bold tabular-nums">{repeatScans}</div>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-white p-4">
              <div className="text-xs text-zinc-500">Destination Clicks</div>
              <div className="mt-1.5 text-2xl font-bold text-amber-700 tabular-nums">{clicks}</div>
            </div>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-white p-5">
            <h2 className="text-base font-semibold text-zinc-950 mb-4">Weekly Scan vs. Click Comparison</h2>
            <div className="h-72 w-full">
              {loading ? (
                <div className="h-full flex items-center justify-center text-sm text-zinc-400">Loading...</div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics?.weeklyScans || []} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E4E4E7" />
                    <XAxis dataKey="week" tick={{ fontSize: 11, fill: '#71717A' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#71717A' }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="scans" name="QR Scans" fill="#09090B" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="clicks" name="Destination Clicks" fill="#B8860B" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
