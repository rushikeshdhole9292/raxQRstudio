import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Plus, ShieldCheck, UserCheck, UserMinus, Users } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { CardAssignment, Customer, QrCard, VerificationStatus } from '../types';

export function CustomersView() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [assignments, setAssignments] = useState<CardAssignment[]>([]);
  const [cards, setCards] = useState<QrCard[]>([]);
  const [loading, setLoading] = useState(true);

  // New Customer Form
  const [custName, setCustName] = useState('');
  const [custEmail, setCustEmail] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custCompany, setCustCompany] = useState('');

  // Handover / Assignment Form
  const [selectedCardId, setSelectedCardId] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [verificationStatus, setVerificationStatus] = useState<VerificationStatus>('verified');
  const [activationStatus, setActivationStatus] = useState<'active' | 'inactive'>('active');
  const [notes, setNotes] = useState('');

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadAll() {
    setLoading(true);
    try {
      const [cRes, aRes, cardsRes] = await Promise.all([
        apiRequest<{ customers: Customer[] }>('/api/admin/customers'),
        apiRequest<{ assignments: CardAssignment[] }>('/api/admin/assignments'),
        apiRequest<{ cards: QrCard[] }>('/api/admin/cards?includeAll=1'),
      ]);
      setCustomers(cRes.customers);
      setAssignments(aRes.assignments);
      setCards(cardsRes.cards);
      if (!selectedCardId && cardsRes.cards.length > 0) {
        const unassigned = cardsRes.cards.find((c) => !c.customer_id);
        setSelectedCardId(String((unassigned || cardsRes.cards[0]).id));
      }
      if (!selectedCustomerId && cRes.customers.length > 0) {
        setSelectedCustomerId(String(cRes.customers[0].id));
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleCreateCustomer(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await apiRequest<{ customer: Customer }>('/api/admin/customers', {
        method: 'POST',
        body: JSON.stringify({
          name: custName,
          email: custEmail,
          phone: custPhone,
          company: custCompany,
        }),
      });
      setCustName('');
      setCustEmail('');
      setCustPhone('');
      setCustCompany('');
      setSelectedCustomerId(String(res.customer.id));
      setNotice(`Added customer "${res.customer.name}".`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create customer.');
    } finally {
      setBusy(false);
    }
  }

  async function handleAssignCard(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await apiRequest('/api/admin/assignments', {
        method: 'POST',
        body: JSON.stringify({
          qrCardId: Number(selectedCardId),
          customerId: Number(selectedCustomerId),
          verificationStatus,
          activationStatus,
          notes,
        }),
      });
      setNotes('');
      setNotice('Physical card verified and assigned. Full admin ownership and destination control remain locked to your admin console.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to assign card.');
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyToggle(assign: CardAssignment) {
    const nextVerify = assign.verification_status === 'verified' ? 'pending' : 'verified';
    await apiRequest(`/api/admin/assignments/${assign.id}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({
        verification_status: nextVerify,
        activation_status: assign.activation_status,
      }),
    });
    await loadAll();
  }

  async function handleUnassign(assignId: number) {
    await apiRequest(`/api/admin/assignments/${assignId}/unassign`, { method: 'POST' });
    setNotice('Card unassigned and returned to available admin stock.');
    await loadAll();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-950">Customers &amp; Card Handover</h1>
        <p className="mt-1 text-sm text-zinc-600">
          Verify and assign physical NFC/QR cards to customers while retaining complete centralized admin control.
        </p>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Card Handover & Verification Form */}
        <form onSubmit={handleAssignCard} className="rounded-xl border border-zinc-200 bg-white p-6 space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-amber-700" />
            <h2 className="text-base font-semibold text-zinc-950">Assign &amp; Verify Card Handover</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="assign-card" className="block text-xs font-medium text-zinc-700 mb-1">
                Card Serial ID
              </label>
              <select
                id="assign-card"
                required
                value={selectedCardId}
                onChange={(e) => setSelectedCardId(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-mono text-zinc-950"
              >
                {cards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.serial_id} — {c.business_name} ({c.status})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="assign-customer" className="block text-xs font-medium text-zinc-700 mb-1">
                Customer
              </label>
              <select
                id="assign-customer"
                required
                value={selectedCustomerId}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
                className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-950"
              >
                {customers.map((cust) => (
                  <option key={cust.id} value={cust.id}>
                    {cust.name} ({cust.company || cust.email || 'No company'})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="assign-verify" className="block text-xs font-medium text-zinc-700 mb-1">
                Verification Status
              </label>
              <select
                id="assign-verify"
                value={verificationStatus}
                onChange={(e) => setVerificationStatus(e.target.value as VerificationStatus)}
                className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-950"
              >
                <option value="verified">Verified</option>
                <option value="pending">Pending Verification</option>
                <option value="unverified">Unverified</option>
              </select>
            </div>
            <div>
              <label htmlFor="assign-activation" className="block text-xs font-medium text-zinc-700 mb-1">
                Activation Status
              </label>
              <select
                id="assign-activation"
                value={activationStatus}
                onChange={(e) => setActivationStatus(e.target.value as 'active' | 'inactive')}
                className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-950"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="assign-notes" className="block text-xs font-medium text-zinc-700 mb-1">
              Handover Verification Notes
            </label>
            <input
              id="assign-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Verified physical NFC tap & QR scan during delivery"
              className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-950"
            />
          </div>

          <button
            type="submit"
            disabled={busy || cards.length === 0 || customers.length === 0}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            <UserCheck className="h-4 w-4 text-amber-400" />
            <span>Assign &amp; Verify Card</span>
          </button>
        </form>

        {/* Add New Customer Form */}
        <form onSubmit={handleCreateCustomer} className="rounded-xl border border-zinc-200 bg-white p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-zinc-800" />
            <h2 className="text-base font-semibold text-zinc-950">Add Customer Record</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="cust-name" className="block text-xs font-medium text-zinc-700 mb-1">
                Customer Name *
              </label>
              <input
                id="cust-name"
                type="text"
                required
                value={custName}
                onChange={(e) => setCustName(e.target.value)}
                placeholder="Jordan Blake"
                className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-950"
              />
            </div>
            <div>
              <label htmlFor="cust-company" className="block text-xs font-medium text-zinc-700 mb-1">
                Business / Company
              </label>
              <input
                id="cust-company"
                type="text"
                value={custCompany}
                onChange={(e) => setCustCompany(e.target.value)}
                placeholder="Verve Salon"
                className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-950"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="cust-email" className="block text-xs font-medium text-zinc-700 mb-1">
                Customer Email
              </label>
              <input
                id="cust-email"
                type="email"
                value={custEmail}
                onChange={(e) => setCustEmail(e.target.value)}
                placeholder="jordan@vervesalon.com"
                className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-950"
              />
            </div>
            <div>
              <label htmlFor="cust-phone" className="block text-xs font-medium text-zinc-700 mb-1">
                Phone Number
              </label>
              <input
                id="cust-phone"
                type="text"
                value={custPhone}
                onChange={(e) => setCustPhone(e.target.value)}
                placeholder="+1 (415) 555-0177"
                className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm text-zinc-950"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-300 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-900 hover:bg-zinc-50 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            <span>Add Customer</span>
          </button>
        </form>
      </div>

      {/* Customer Directory */}
      <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-200">
          <h2 className="text-base font-semibold text-zinc-950">Customers ({customers.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-500 font-semibold">
              <tr>
                <th className="px-4 py-3">Customer Name</th>
                <th className="px-4 py-3">Company</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3 text-right">Assigned Cards</th>
                <th className="px-4 py-3">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-zinc-400">
                    Loading customers...
                  </td>
                </tr>
              ) : (
                customers.map((c) => (
                  <tr key={c.id} className="hover:bg-zinc-50/70">
                    <td className="px-4 py-2.5 font-medium text-zinc-950">{c.name}</td>
                    <td className="px-4 py-2.5 text-zinc-700">{c.company || '—'}</td>
                    <td className="px-4 py-2.5 text-zinc-600">{c.email || '—'}</td>
                    <td className="px-4 py-2.5 text-zinc-600 tabular-nums">{c.phone || '—'}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums">
                      {c.assigned_cards_count ?? 0}
                    </td>
                    <td className="px-4 py-2.5 text-zinc-500 tabular-nums">{c.created_at.slice(0, 10)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Assignment & Verification History */}
      <div className="rounded-xl border border-zinc-200 bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-200">
          <h2 className="text-base font-semibold text-zinc-950">Assignment &amp; Handover History</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-500 font-semibold">
              <tr>
                <th className="px-4 py-3">Card Serial</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Contact</th>
                <th className="px-4 py-3">Assigned Date</th>
                <th className="px-4 py-3">Verification</th>
                <th className="px-4 py-3">Activation</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {assignments.map((a) => (
                <tr key={a.id} className="hover:bg-zinc-50/70">
                  <td className="px-4 py-2.5 font-mono font-semibold text-zinc-950 tabular-nums">{a.serial_id}</td>
                  <td className="px-4 py-2.5 font-medium text-zinc-900">{a.customer_name}</td>
                  <td className="px-4 py-2.5 text-zinc-600">{a.customer_email || a.customer_phone || '—'}</td>
                  <td className="px-4 py-2.5 text-zinc-600 tabular-nums">
                    {a.assigned_at.slice(0, 10)}
                    {a.unassigned_at ? ` (Unassigned ${a.unassigned_at.slice(0, 10)})` : ''}
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`capitalize font-medium ${
                        a.verification_status === 'verified' ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {a.verification_status}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 capitalize text-zinc-700">{a.activation_status}</td>
                  <td className="px-4 py-2.5 text-right">
                    {!a.unassigned_at && (
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleVerifyToggle(a)}
                          className="rounded border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-800 hover:bg-zinc-100"
                        >
                          {a.verification_status === 'verified' ? 'Mark Pending' : 'Verify'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUnassign(a.id)}
                          className="inline-flex items-center gap-1 rounded border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                        >
                          <UserMinus className="h-3 w-3" />
                          <span>Unassign</span>
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
