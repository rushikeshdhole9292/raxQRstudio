import { useEffect, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { QrScan } from '../types';

export function ScanActivityView() {
  const [scans, setScans] = useState<QrScan[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState('');
  const [device, setDevice] = useState('all');
  const [source, setSource] = useState('all');
  const [visitorType, setVisitorType] = useState('all');
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest');
  const [loading, setLoading] = useState(true);

  async function loadScans(targetPage = page) {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(targetPage),
        limit: '20',
        device,
        source,
        visitorType,
        sort,
      });
      if (search.trim()) qs.set('search', search.trim());
      const res = await apiRequest<{
        scans: QrScan[];
        total: number;
        page: number;
        totalPages: number;
      }>(`/api/admin/scans?${qs.toString()}`);
      setScans(res.scans);
      setTotal(res.total);
      setPage(res.page);
      setTotalPages(res.totalPages);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const t = setTimeout(() => loadScans(1), 180);
    return () => clearTimeout(t);
  }, [search, device, source, visitorType, sort]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-950">Scan Activity</h1>
          <p className="mt-1 text-sm text-zinc-600">
            Real-time audit log of {total.toLocaleString()} recorded QR &amp; NFC card scans.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadScans(page)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 self-start"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Activity</span>
        </button>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-zinc-200 bg-white p-4 grid grid-cols-1 sm:grid-cols-5 gap-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
          <input
            type="search"
            aria-label="Search scan logs"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Serial ID, Business, Browser..."
            className="w-full rounded-lg border border-zinc-200 pl-9 pr-3 py-2 text-sm text-zinc-950 focus:border-amber-600 focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter by method"
          value={source}
          onChange={(e) => setSource(e.target.value)}
          className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900"
        >
          <option value="all">All Methods (QR &amp; NFC)</option>
          <option value="qr">QR Scan Only</option>
          <option value="nfc">NFC Tap Only</option>
        </select>

        <select
          aria-label="Filter by device"
          value={device}
          onChange={(e) => setDevice(e.target.value)}
          className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900"
        >
          <option value="all">All Devices</option>
          <option value="Mobile">Mobile</option>
          <option value="Desktop">Desktop</option>
          <option value="Tablet">Tablet</option>
        </select>

        <select
          aria-label="Filter by visitor type"
          value={visitorType}
          onChange={(e) => setVisitorType(e.target.value)}
          className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900"
        >
          <option value="all">All Visitors</option>
          <option value="new">New Visitors</option>
          <option value="returning">Returning Visitors</option>
        </select>

        <select
          aria-label="Sort scan activity"
          value={sort}
          onChange={(e) => setSort(e.target.value as 'newest' | 'oldest')}
          className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900"
        >
          <option value="newest">Newest Scans First</option>
          <option value="oldest">Oldest Scans First</option>
        </select>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-500 font-semibold">
              <tr>
                <th className="px-4 py-3">Scan ID</th>
                <th className="px-4 py-3">Serial ID</th>
                <th className="px-4 py-3">Method</th>
                <th className="px-4 py-3">Business Name</th>
                <th className="px-4 py-3">Scan Date</th>
                <th className="px-4 py-3">Scan Time</th>
                <th className="px-4 py-3">Device</th>
                <th className="px-4 py-3">Browser</th>
                <th className="px-4 py-3">OS</th>
                <th className="px-4 py-3">Approximate Location</th>
                <th className="px-4 py-3">Visitor Type</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {loading ? (
                <tr>
                  <td colSpan={11} className="px-4 py-10 text-center text-sm text-zinc-400">
                    Loading scan records...
                  </td>
                </tr>
              ) : scans.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-4 py-10 text-center text-sm text-zinc-500">
                    No scan records found for this filter.
                  </td>
                </tr>
              ) : (
                scans.map((scan) => {
                  const dt = new Date(scan.scanned_at);
                  const isNfc = scan.scan_source === 'nfc' || scan.referrer === 'nfc-tap';
                  return (
                    <tr key={scan.id} className="hover:bg-zinc-50/70">
                      <td className="px-4 py-2.5 font-mono text-zinc-500 tabular-nums">#{scan.id}</td>
                      <td className="px-4 py-2.5 font-mono font-semibold text-zinc-950 tabular-nums">
                        {scan.serial_id}
                      </td>
                      <td className="px-4 py-2.5 font-medium whitespace-nowrap">
                        <span className={isNfc ? 'text-amber-800' : 'text-zinc-700'}>
                          {isNfc ? 'NFC Tap' : 'QR Scan'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 font-medium text-zinc-900">{scan.business_name}</td>
                      <td className="px-4 py-2.5 text-zinc-700 tabular-nums">{dt.toLocaleDateString()}</td>
                      <td className="px-4 py-2.5 font-mono text-zinc-600 tabular-nums">{dt.toLocaleTimeString()}</td>
                      <td className="px-4 py-2.5 text-zinc-800">{scan.device_type}</td>
                      <td className="px-4 py-2.5 text-zinc-700">{scan.browser}</td>
                      <td className="px-4 py-2.5 text-zinc-600">{scan.os}</td>
                      <td className="px-4 py-2.5 text-zinc-600">
                        {scan.city !== 'Unavailable' ? `${scan.city}, ${scan.country}` : scan.country}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={
                            scan.is_unique_visitor ? 'font-medium text-emerald-700' : 'text-zinc-600'
                          }
                        >
                          {scan.is_unique_visitor ? 'New' : 'Returning'}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-zinc-200 bg-zinc-50 px-4 py-3 text-xs text-zinc-600">
          <span className="tabular-nums">
            Page {page} of {totalPages} · {total.toLocaleString()} scans
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => loadScans(page - 1)}
              className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 font-medium text-zinc-800 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => loadScans(page + 1)}
              className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 font-medium text-zinc-800 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
