import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Calendar, RefreshCw } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { DashboardAnalytics } from '../types';

type DateRangeKey = 'today' | '7d' | '30d' | '90d' | 'custom';
type Granularity = 'daily' | 'weekly' | 'monthly';

const CHART_COLORS = ['#09090B', '#B8860B', '#52525B', '#D4A63B', '#A1A1AA', '#71717A'];

export function DashboardView({ onNavigate }: { onNavigate: (tab: string) => void }) {
  const [range, setRange] = useState<DateRangeKey>('30d');
  const [customStart, setCustomStart] = useState(() => {
    const d = new Date(Date.now() - 14 * 86400_000);
    return d.toISOString().slice(0, 10);
  });
  const [customEnd, setCustomEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [granularity, setGranularity] = useState<Granularity>('daily');
  const [data, setData] = useState<DashboardAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadAnalytics() {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ range });
      if (range === 'custom') {
        qs.set('start', customStart);
        qs.set('end', customEnd);
      }
      const res = await apiRequest<DashboardAnalytics>(`/api/admin/analytics?${qs.toString()}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard analytics.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAnalytics();
  }, [range, customStart, customEnd]);

  const timeSeriesData =
    granularity === 'weekly'
      ? (data?.weeklyScans || []).map((w) => ({ label: w.week, scans: w.scans, clicks: w.clicks }))
      : granularity === 'monthly'
        ? (data?.monthlyScans || []).map((m) => ({ label: m.month, scans: m.scans, clicks: m.clicks }))
        : (data?.dailyScans || []).map((d) => ({ label: d.date.slice(5), scans: d.scans, clicks: d.clicks }));

  const kpis = data
    ? [
        { label: 'Total QR Cards', value: data.summary.totalCards },
        { label: 'Active Cards', value: data.summary.activeCards },
        { label: 'Inactive Cards', value: data.summary.inactiveCards },
        { label: 'Unique Cards', value: data.summary.uniqueCards },
        { label: 'Recorded Scans', value: data.summary.recordedScans },
        { label: 'Unique Scans', value: data.summary.uniqueScans },
        { label: 'Destination Clicks', value: data.summary.destinationClicks },
        { label: 'Bulk Generated', value: data.summary.bulkGeneratedCards },
        { label: 'Assigned Cards', value: data.summary.assignedCards },
        { label: 'Unassigned Cards', value: data.summary.unassignedCards },
      ]
    : [];

  return (
    <div className="space-y-6">
      {/* Header & Date Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-950">Dashboard Overview</h1>
          <p className="mt-1 text-sm text-zinc-600">
            Live inventory metrics, verified QR scans, and destination link clicks across your cards.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-zinc-200 bg-zinc-50 p-1">
            {(
              [
                ['today', 'Today'],
                ['7d', 'Last 7 Days'],
                ['30d', 'Last 30 Days'],
                ['90d', 'Last 90 Days'],
                ['custom', 'Custom'],
              ] as Array<[DateRangeKey, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setRange(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  range === key
                    ? 'bg-white text-zinc-950 shadow-sm border border-zinc-200/80'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {range === 'custom' && (
            <div className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5">
              <Calendar className="h-3.5 w-3.5 text-zinc-500" />
              <input
                type="date"
                aria-label="Start date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="text-xs text-zinc-900 focus:outline-none"
              />
              <span className="text-xs text-zinc-400">to</span>
              <input
                type="date"
                aria-label="End date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="text-xs text-zinc-900 focus:outline-none"
              />
            </div>
          )}

          <button
            type="button"
            onClick={loadAnalytics}
            aria-label="Refresh dashboard analytics"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* 10 KPI Grid */}
      <section aria-label="Key performance metrics">
        {loading && !data ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {Array.from({ length: 10 }).map((_, idx) => (
              <div key={idx} className="h-24 rounded-xl border border-zinc-200 bg-zinc-50 animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {kpis.map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-xl border border-zinc-200 bg-white px-4 py-3.5 transition-colors hover:border-zinc-300"
              >
                <div className="text-xs font-medium text-zinc-500 truncate">{kpi.label}</div>
                <div className="mt-2 text-2xl font-bold tracking-tight text-zinc-950 tabular-nums">
                  {kpi.value.toLocaleString()}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Primary Time-Series Chart + Destination Clicks */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 rounded-xl border border-zinc-200 bg-white p-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-semibold text-zinc-950">QR Scans &amp; Destination Clicks Over Time</h2>
              <p className="text-xs text-zinc-500">
                Scans and destination button clicks are recorded and displayed independently.
              </p>
            </div>
            <div className="inline-flex items-center rounded-lg border border-zinc-200 bg-zinc-50 p-1">
              {(['daily', 'weekly', 'monthly'] as Granularity[]).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGranularity(g)}
                  className={`px-2.5 py-1 text-xs font-medium capitalize rounded-md transition-colors ${
                    granularity === g ? 'bg-white text-zinc-950 shadow-sm' : 'text-zinc-600 hover:text-zinc-950'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>

          <div className="h-72 w-full">
            {timeSeriesData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-zinc-400">
                No scan or click activity recorded in this date range.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={timeSeriesData} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E4E4E7" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#71717A' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#71717A' }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#E4E4E7',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Line
                    type="monotone"
                    dataKey="scans"
                    name="QR Scans"
                    stroke="#09090B"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                    isAnimationActive={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="clicks"
                    name="Destination Clicks"
                    stroke="#B8860B"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Destination Click Analytics */}
        <div className="rounded-xl border border-zinc-200 bg-white p-5">
          <h2 className="text-base font-semibold text-zinc-950">Destination Link Clicks</h2>
          <p className="text-xs text-zinc-500 mb-4">Clicks by destination platform</p>
          <div className="h-72 w-full">
            {(data?.destinationClickBreakdown || []).length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-zinc-400">
                No destination clicks yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data?.destinationClickBreakdown || []}
                  layout="vertical"
                  margin={{ top: 8, right: 20, left: 8, bottom: 8 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#F4F4F5" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#71717A' }} />
                  <YAxis type="category" dataKey="platform_name" width={108} tick={{ fontSize: 11, fill: '#18181B' }} />
                  <Tooltip />
                  <Bar
                    dataKey="clicks"
                    name="Clicks"
                    fill="#B8860B"
                    barSize={22}
                    minPointSize={4}
                    radius={[0, 4, 4, 0]}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Device, Browser & Location Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="rounded-xl border border-zinc-200 bg-white p-5">
          <h2 className="text-base font-semibold text-zinc-950 mb-1">Device Breakdown</h2>
          <p className="text-xs text-zinc-500 mb-4">Measured from scan User-Agent headers</p>
          <div className="h-56 w-full">
            {(data?.deviceBreakdown || []).length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-zinc-400">No scan data</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data?.deviceBreakdown}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={45}
                    outerRadius={72}
                    paddingAngle={2}
                  >
                    {(data?.deviceBreakdown || []).map((_, idx) => (
                      <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-5">
          <h2 className="text-base font-semibold text-zinc-950 mb-1">Browser Breakdown</h2>
          <p className="text-xs text-zinc-500 mb-4">Client browsers opening QR pages</p>
          <div className="h-56 w-full">
            {(data?.browserBreakdown || []).length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-zinc-400">No scan data</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.browserBreakdown} margin={{ top: 4, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#F4F4F5" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#71717A' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#71717A' }} />
                  <Tooltip />
                  <Bar
                    dataKey="value"
                    name="Scans"
                    fill="#09090B"
                    barSize={28}
                    radius={[4, 4, 0, 0]}
                    isAnimationActive={false}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-5">
          <h2 className="text-base font-semibold text-zinc-950 mb-1">Approximate Country &amp; City</h2>
          <p className="text-xs text-zinc-500 mb-3">Derived from proxy headers when available; raw IPs are never stored.</p>
          <div className="divide-y divide-zinc-100 max-h-52 overflow-y-auto">
            {(data?.locationBreakdown || []).length === 0 ? (
              <div className="py-12 text-center text-sm text-zinc-400">No location data yet</div>
            ) : (
              (data?.locationBreakdown || []).map((loc, idx) => (
                <div key={idx} className="flex items-center justify-between py-2 text-sm">
                  <div className="min-w-0">
                    <span className="font-medium text-zinc-900">{loc.city}</span>
                    <span className="text-zinc-400"> · </span>
                    <span className="text-zinc-600">{loc.country}</span>
                  </div>
                  <span className="font-mono text-xs font-semibold text-zinc-900 tabular-nums">
                    {loc.scans}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Most Scanned Cards & Top Performing Businesses */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200">
            <h2 className="text-base font-semibold text-zinc-950">Most Scanned QR Cards</h2>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-medium text-amber-700 hover:text-amber-800"
            >
              View All Cards
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-zinc-50 text-xs font-medium text-zinc-500 border-b border-zinc-200">
                <tr>
                  <th className="px-4 py-2.5">Serial ID</th>
                  <th className="px-4 py-2.5">Business</th>
                  <th className="px-4 py-2.5 text-right">Scans</th>
                  <th className="px-4 py-2.5 text-right">Unique</th>
                  <th className="px-4 py-2.5 text-right">Clicks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {(data?.topCards || []).map((card) => (
                  <tr key={card.id} className="hover:bg-zinc-50/70">
                    <td className="px-4 py-2.5 font-mono text-xs font-medium text-zinc-950 tabular-nums">
                      {card.serial_id}
                    </td>
                    <td className="px-4 py-2.5 text-zinc-800 truncate max-w-[180px]">{card.business_name}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">{card.scans}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-zinc-600 tabular-nums">
                      {card.unique_scans}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-amber-700 tabular-nums">
                      {card.clicks}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-200">
            <h2 className="text-base font-semibold text-zinc-950">Top Performing Businesses</h2>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="text-xs font-medium text-amber-700 hover:text-amber-800"
            >
              Deep Analytics
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-zinc-50 text-xs font-medium text-zinc-500 border-b border-zinc-200">
                <tr>
                  <th className="px-4 py-2.5">Business Name</th>
                  <th className="px-4 py-2.5 text-right">Cards</th>
                  <th className="px-4 py-2.5 text-right">Scans</th>
                  <th className="px-4 py-2.5 text-right">Clicks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {(data?.topBusinesses || []).map((biz) => (
                  <tr key={biz.business_name} className="hover:bg-zinc-50/70">
                    <td className="px-4 py-2.5 font-medium text-zinc-900">{biz.business_name}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-zinc-600 tabular-nums">{biz.cards}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs tabular-nums">{biz.scans}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs text-amber-700 tabular-nums">
                      {biz.clicks}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
