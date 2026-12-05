import { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  LayoutDashboard,
  Layers,
  LogOut,
  Menu,
  Palette,
  PlusSquare,
  Printer,
  QrCode,
  Settings as SettingsIcon,
  Table2,
  Users,
  UtensilsCrossed,
  Wallet,
  X,
} from 'lucide-react';
import { onAuthStateChanged } from 'firebase/auth';
import { apiRequest } from './lib/api';
import { auth } from './lib/firebase';
import { resolvePortalSession, signOutPortal } from './lib/firestoreStore';
import { extractPublicCardRoute, extractPublicMenuRoute } from './lib/nfc';
import type { AdminUser, CardOwner, PlatformSettings, QrCard, QrTemplate } from './types';
import { AuthViews } from './components/AuthViews';
import { OwnerDashboardView } from './components/OwnerDashboardView';
import { PublicLandingPage } from './components/PublicLandingPage';
import { PublicVirtualMenuPage } from './components/PublicVirtualMenuPage';
import { DashboardView } from './components/DashboardView';
import { InventoryView } from './components/InventoryView';
import { CardWalletView } from './components/CardWalletView';
import { HotelsRestoBarsView } from './components/HotelsRestoBarsView';
import { CardEditorView } from './components/CardEditorView';
import { BulkGenerateView } from './components/BulkGenerateView';
import { ScanActivityView } from './components/ScanActivityView';
import { AnalyticsView } from './components/AnalyticsView';
import { TemplatesView } from './components/TemplatesView';
import { CustomersView } from './components/CustomersView';
import { PrintExportView } from './components/PrintExportView';
import { SettingsView } from './components/SettingsView';
import { CardDetailModal } from './components/CardDetailModal';

type NavTab =
  | 'dashboard'
  | 'inventory'
  | 'wallet'
  | 'hospitality'
  | 'new-card'
  | 'bulk-generate'
  | 'scan-activity'
  | 'analytics'
  | 'templates'
  | 'customers'
  | 'print-export'
  | 'settings';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'inventory', label: 'QR Inventory', icon: Table2 },
  { id: 'wallet', label: 'QR Card Wallet', icon: Wallet },
  { id: 'hospitality', label: 'Hotels & RestoBars', icon: UtensilsCrossed },
  { id: 'new-card', label: 'New Card', icon: PlusSquare },
  { id: 'bulk-generate', label: 'Bulk Generate', icon: Layers },
  { id: 'scan-activity', label: 'Scan Activity', icon: Activity },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'templates', label: 'Packages & Custom Card', icon: Palette },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'print-export', label: 'Print & Export', icon: Printer },
  { id: 'settings', label: 'Settings', icon: SettingsIcon },
];

export default function App() {
  const { serialId: publicSerial, source } = extractPublicCardRoute(
    window.location.pathname,
    window.location.search
  );
  const { slug: publicMenuSlug, source: publicMenuSource } = extractPublicMenuRoute(
    window.location.pathname,
    window.location.search
  );

  // Public QR / NFC landing page works independently without admin authentication
  if (publicSerial) {
    return <PublicLandingPage serialId={publicSerial} initialSource={source} />;
  }

  // Public NFC / QR Virtual Menu page for Hotels, Restaurants & Bars
  if (publicMenuSlug) {
    return <PublicVirtualMenuPage slug={publicMenuSlug} initialSource={publicMenuSource} />;
  }

  return <AdminShell />;
}

function AdminShell() {
  const [bootLoading, setBootLoading] = useState(true);
  const [authBootError, setAuthBootError] = useState<string | null>(null);
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [owner, setOwner] = useState<CardOwner | null>(null);
  const [ownerFocusedSerialId, setOwnerFocusedSerialId] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [templates, setTemplates] = useState<QrTemplate[]>([]);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings | null>(null);
  const [editingCard, setEditingCard] = useState<QrCard | null>(null);
  const [detailCardId, setDetailCardId] = useState<number | null>(null);

  async function loadSharedAdminResources() {
    const [tRes, sRes] = await Promise.all([
      apiRequest<{ templates: QrTemplate[] }>('/api/admin/templates'),
      apiRequest<{ settings: PlatformSettings }>('/api/admin/settings'),
    ]);
    setTemplates(tRes.templates);
    setPlatformSettings(sRes.settings);
  }

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      try {
        setAuthBootError(null);
        const session = await resolvePortalSession(firebaseUser);
        if (!active) return;
        if (session.admin) {
          setOwner(null);
          setAdmin(session.admin);
          await loadSharedAdminResources();
        } else if (session.owner) {
          setAdmin(null);
          setOwner(session.owner);
        } else {
          setAdmin(null);
          setOwner(null);
        }
      } catch (err) {
        if (!active) return;
        setAdmin(null);
        setOwner(null);
        const raw = err instanceof Error ? err.message : String(err);
        if (raw.toLowerCase().includes('offline') || raw.toLowerCase().includes('unavailable')) {
          setAuthBootError(
            'Unable to reach Cloud Firestore right now. Check your internet connection and click Continue with Google to retry.'
          );
        }
      } finally {
        if (active) setBootLoading(false);
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  async function handleAuthenticated(loggedInAdmin: AdminUser) {
    setOwner(null);
    setAdmin(loggedInAdmin);
    await loadSharedAdminResources();
  }

  function handleOwnerAuthenticated(
    loggedInOwner: CardOwner,
    focusedSerialId?: string | null
  ) {
    setAdmin(null);
    setOwnerFocusedSerialId(focusedSerialId || null);
    setOwner(loggedInOwner);
  }

  async function handleSignOut() {
    try {
      await signOutPortal();
    } catch {
      // Ignore sign out errors
    }
    setAdmin(null);
    setOwner(null);
    setActiveTab('dashboard');
  }

  async function handleOwnerSignOut() {
    try {
      await signOutPortal();
    } catch {
      // Ignore sign out errors
    }
    setOwner(null);
    setAdmin(null);
    setOwnerFocusedSerialId(null);
  }

  if (bootLoading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-sm text-zinc-500">Initializing RaxQR Studio...</div>
      </div>
    );
  }

  if (owner && !admin) {
    return (
      <OwnerDashboardView
        owner={owner}
        focusedSerialId={ownerFocusedSerialId}
        onSignOut={handleOwnerSignOut}
      />
    );
  }

  if (!admin) {
    return (
      <AuthViews
        initialError={authBootError}
        onAuthenticated={handleAuthenticated}
        onOwnerAuthenticated={handleOwnerAuthenticated}
      />
    );
  }

  const activeNavMeta = NAV_ITEMS.find((n) => n.id === activeTab);

  function navigateTo(tab: string) {
    if (tab === 'new-card') {
      setEditingCard(null);
    }
    if (tab === 'new-card' || tab === 'bulk-generate' || tab === 'templates' || tab === 'print-export') {
      loadSharedAdminResources().catch(() => {});
    }
    setActiveTab(tab as NavTab);
    setMobileMenuOpen(false);
  }

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-950 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-zinc-950/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar Navigation (12 Required Items) */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-zinc-200 flex flex-col justify-between transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex flex-col min-h-0 flex-1">
          <div className="h-16 px-5 border-b border-zinc-200 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-950 text-amber-400">
                <QrCode className="h-4 w-4" aria-hidden="true" />
              </div>
              <span className="font-display font-bold text-base tracking-tight text-zinc-950 truncate">
                {platformSettings?.platform_name || 'RaxQR Studio'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className="lg:hidden rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <nav aria-label="Primary sidebar navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-zinc-950 text-white'
                      : 'text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950'
                  }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-amber-400' : 'text-zinc-500'}`} />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Admin Info + Sign Out */}
        <div className="border-t border-zinc-200 p-3 space-y-2 shrink-0">
          <div className="px-3 py-1.5">
            <div className="text-xs font-semibold text-zinc-950 truncate">{admin.name}</div>
            <div className="text-[11px] text-zinc-500 truncate">
              {admin.email} · {admin.role}
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50 transition-colors"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="h-16 border-b border-zinc-200 bg-white px-4 sm:px-8 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden rounded-lg border border-zinc-200 p-2 text-zinc-700 hover:bg-zinc-50"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-sm text-zinc-500 truncate">
              <span className="hidden sm:inline font-medium text-zinc-950">Admin</span>
              <span className="hidden sm:inline text-zinc-300">/</span>
              <span className="font-medium text-zinc-800 truncate">
                {editingCard && activeTab === 'new-card'
                  ? `Edit ${editingCard.serial_id}`
                  : activeNavMeta?.label || 'Dashboard'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => navigateTo('bulk-generate')}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 whitespace-nowrap shrink-0"
            >
              <Layers className="h-3.5 w-3.5 text-amber-700" />
              <span>Bulk Generate</span>
            </button>
            <button
              type="button"
              onClick={() => navigateTo('new-card')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-white hover:bg-zinc-800 whitespace-nowrap shrink-0"
            >
              <span>+ New Card</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1440px] w-full mx-auto">
          {activeTab === 'dashboard' && <DashboardView onNavigate={navigateTo} />}
          {activeTab === 'inventory' && (
            <InventoryView
              templates={templates}
              onOpenDetail={(id) => setDetailCardId(id)}
              onEditCard={(card) => {
                setEditingCard(card);
                setActiveTab('new-card');
              }}
              onNewCard={() => navigateTo('new-card')}
            />
          )}
          {activeTab === 'wallet' && (
            <CardWalletView
              templates={templates}
              onOpenDetail={(id) => setDetailCardId(id)}
              onEditCard={(card) => {
                setEditingCard(card);
                setActiveTab('new-card');
              }}
              onGoToCustomers={() => navigateTo('customers')}
              onGoToAnalytics={() => navigateTo('analytics')}
            />
          )}
          {activeTab === 'hospitality' && (
            <HotelsRestoBarsView
              templates={templates}
              onOpenCardDetail={(id) => setDetailCardId(id)}
              onEditCard={(card) => {
                setEditingCard(card);
                setActiveTab('new-card');
              }}
            />
          )}
          {activeTab === 'new-card' && (
            <CardEditorView
              editingCard={editingCard}
              templates={templates}
              onSaved={() => {
                setEditingCard(null);
                setActiveTab('inventory');
              }}
              onCancel={() => {
                setEditingCard(null);
                setActiveTab('inventory');
              }}
            />
          )}
          {activeTab === 'bulk-generate' && (
            <BulkGenerateView
              templates={templates}
              defaultPrefix={platformSettings?.serial_prefix || 'RAX'}
            />
          )}
          {activeTab === 'scan-activity' && <ScanActivityView />}
          {activeTab === 'analytics' && <AnalyticsView />}
          {activeTab === 'templates' && (
            <TemplatesView
              templates={templates}
              onTemplatesChanged={async () => {
                const res = await apiRequest<{ templates: QrTemplate[] }>('/api/admin/templates');
                setTemplates(res.templates);
              }}
            />
          )}
          {activeTab === 'customers' && <CustomersView />}
          {activeTab === 'print-export' && <PrintExportView templates={templates} />}
          {activeTab === 'settings' && (
            <SettingsView
              currentAdmin={admin}
              templates={templates}
              onSettingsUpdated={(s) => setPlatformSettings(s)}
            />
          )}
        </main>
      </div>

      <CardDetailModal
        cardId={detailCardId}
        templates={templates}
        onClose={() => setDetailCardId(null)}
        onEdit={(card) => {
          setDetailCardId(null);
          setEditingCard(card);
          setActiveTab('new-card');
        }}
      />
    </div>
  );
}
