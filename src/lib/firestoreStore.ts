import { signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type WriteBatch,
} from 'firebase/firestore';
import { auth, db, ensureFirestoreOnline, googleProvider, handleFirestoreError, OperationType } from './firebase';
import { slugifyBusinessName } from './hospitality';
import {
  canUseAiReviews,
  extractReviewFingerprints,
  normalizePlanTier,
  PACKAGE_DEFINITIONS,
  SPLIT_PRESET_CARDS,
} from './packages';
import {
  buildOwnerCardUpdatePayload,
  sanitizeOwnerDestinations,
} from './ownerCardPermissions';
import {
  buildAdminCardUpdatePayload,
  buildPublicCardProjectionPayload,
  getUnknownCardKeys,
  getUnknownPublicCardKeys,
  hasValidImmutableCardFields,
  hasValidImmutablePublicCardFields,
  isFirestoreTimestampLike,
  nullableFiniteNumber,
  omitImmutableCardFields,
  omitImmutablePublicCardFields,
  omitUnsetEmptyOptionalKeys,
  shouldCreatePublicCardDoc,
} from './cardPayload';
import {
  normalizeDestinationUrl,
  normalizeHexColor,
  normalizePrintFormat,
  parseTemplateConfig,
  sanitizeSafeUrl,
} from './qrLogic';
import {
  isValidBankAccountNumber,
  isValidIfscCode,
  isValidPayPhone,
  isValidUpiId,
  normalizeBankAccountNumber,
  normalizeIfscCode,
  normalizePayPhone,
  normalizeUpiAmount,
  normalizeUpiId,
  sanitizeUpiNote,
} from './upi';
import type {
  AdminRole,
  AdminUser,
  CardActivityLog,
  CardAssignment,
  CardOwner,
  CardStatus,
  Customer,
  DashboardAnalytics,
  DietaryType,
  HospitalityBusiness,
  HospitalityCategory,
  HospitalityMenuItem,
  PlanTier,
  PlatformSettings,
  PrintFormat,
  QrBatch,
  QrCard,
  QrDestination,
  QrScan,
  QrTemplate,
  VerificationStatus,
} from '../types';

export const BOOTSTRAP_ADMIN_EMAILS = [
  'rushikeshdhole334@gmail.com',
  'onetapflow1@gmail.com',
] as const;

const PORTAL_PREFERENCE_KEY = 'raxqr_portal_role';
let idSeq = 0;

function nextNumericId(): number {
  idSeq = (idSeq + 1) % 1000;
  return Date.now() * 1000 + idSeq;
}

function clampStr(raw: unknown, maxLen: number): string {
  return String(raw ?? '').trim().slice(0, maxLen);
}

function safeIdStr(raw: unknown, fallback = 'doc'): string {
  const cleaned = String(raw ?? '').trim().replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120);
  return cleaned || fallback;
}

function safeEmail(raw: unknown): string {
  return String(raw ?? '').trim().toLowerCase().slice(0, 200);
}

function tsToIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function sanitizeMapKey(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9 _-]/g, '_').trim().slice(0, 60) || 'Link';
}

function normalizeUrlField(raw: unknown, maxLen = 1000, fieldLabel = 'URL'): string {
  const s = clampStr(raw, maxLen);
  if (!s) return '';
  const safe = sanitizeSafeUrl(s);
  if (!safe) {
    throw new Error(`Enter a valid ${fieldLabel} (e.g. https://...).`);
  }
  return safe.slice(0, maxLen);
}

function normalizeMediaField(raw: unknown, fieldLabel = 'Image'): string {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (s.startsWith('data:image/')) {
    if (s.length > 450000) {
      throw new Error(`${fieldLabel} exceeds the 450 KB limit. Please re-upload it to compress.`);
    }
    if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(s)) {
      return s;
    }
    throw new Error(`${fieldLabel} must be a valid PNG, JPG, or WebP image.`);
  }
  if ((s.startsWith('/src/assets/') || s.startsWith('/assets/') || s.startsWith('/uploads/')) && !s.includes('..')) {
    return s.slice(0, 1000);
  }
  const safe = sanitizeSafeUrl(s);
  if (safe && (safe.startsWith('http://') || safe.startsWith('https://'))) {
    return safe.slice(0, 1000);
  }
  throw new Error(`Invalid ${fieldLabel} URL.`);
}

function parseUserAgentInfo(uaRaw: string | undefined): {
  deviceType: string;
  os: string;
  browser: string;
} {
  const ua = (uaRaw || '').toLowerCase();
  let deviceType = 'Desktop';
  if (/ipad|tablet|playbook|silk/.test(ua)) deviceType = 'Tablet';
  else if (/mobi|iphone|ipod|android.*mobile|windows phone/.test(ua)) deviceType = 'Mobile';

  let os = 'Unknown';
  if (/iphone|ipad|ipod/.test(ua)) os = 'iOS';
  else if (/android/.test(ua)) os = 'Android';
  else if (/mac os x|macintosh/.test(ua)) os = 'macOS';
  else if (/windows/.test(ua)) os = 'Windows';
  else if (/linux/.test(ua)) os = 'Linux';

  let browser = 'Browser';
  if (/edg\//.test(ua)) browser = 'Edge';
  else if (/opr\/|opera/.test(ua)) browser = 'Opera';
  else if (/chrome|crios/.test(ua) && !/edg/.test(ua)) browser = 'Chrome';
  else if (/safari/.test(ua) && !/chrome|crios/.test(ua)) browser = 'Safari';
  else if (/firefox|fxios/.test(ua)) browser = 'Firefox';

  return { deviceType, os, browser };
}

function getOrCreateVisitorHash(serialId: string): string {
  const key = `raxqr_vh_${serialId}`;
  try {
    const existing = localStorage.getItem(key);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const created = `v_${crypto.randomUUID().replace(/-/g, '').slice(0, 24)}`;
    localStorage.setItem(key, created);
    return created;
  } catch {
    return `v_${Date.now().toString(36)}`;
  }
}

function markVisitorSeen(serialId: string): boolean {
  const key = `raxqr_seen_${serialId}`;
  try {
    if (localStorage.getItem(key) === '1') return false;
    localStorage.setItem(key, '1');
    return true;
  } catch {
    return true;
  }
}

export function setPortalPreference(role: 'admin' | 'owner' | null) {
  try {
    if (role) sessionStorage.setItem(PORTAL_PREFERENCE_KEY, role);
    else sessionStorage.removeItem(PORTAL_PREFERENCE_KEY);
  } catch {
    // Ignore storage restriction
  }
}

export function getPortalPreference(): 'admin' | 'owner' | null {
  try {
    const val = sessionStorage.getItem(PORTAL_PREFERENCE_KEY);
    return val === 'owner' || val === 'admin' ? val : null;
  } catch {
    return null;
  }
}

function isBootstrapAdminEmail(email: string): boolean {
  return (BOOTSTRAP_ADMIN_EMAILS as readonly string[]).includes(email.trim().toLowerCase());
}

async function getActiveAdminEmails(): Promise<string[]> {
  const set = new Set<string>(BOOTSTRAP_ADMIN_EMAILS);
  const curr = safeEmail(auth.currentUser?.email);
  if (curr) set.add(curr);
  try {
    const [adminsSnap, invitesSnap] = await Promise.all([
      getDocs(collection(db, 'admins')).catch(() => null),
      getDocs(collection(db, 'admin_invites')).catch(() => null),
    ]);
    adminsSnap?.forEach((d) => {
      const data = d.data();
      if (data.isActive !== false && typeof data.email === 'string' && data.email.trim()) {
        set.add(data.email.trim().toLowerCase());
      }
    });
    invitesSnap?.forEach((d) => {
      const data = d.data();
      if (data.isActive !== false && typeof data.email === 'string' && data.email.trim()) {
        set.add(data.email.trim().toLowerCase());
      }
    });
  } catch {
    // Fallback to bootstrap list
  }
  return Array.from(set).slice(0, 15);
}

function isTransientOfflineError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return msg.includes('offline') || msg.includes('unavailable') || msg.includes('failed to get document');
}

async function withOnlineRetry<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (err) {
    if (!isTransientOfflineError(err)) {
      throw err;
    }
    await ensureFirestoreOnline();
    await new Promise((r) => setTimeout(r, 350));
    return await operation();
  }
}

export async function ensureAdminUserDoc(firebaseUser: User): Promise<AdminUser | null> {
  const email = safeEmail(firebaseUser.email);
  if (!email || !firebaseUser.emailVerified) return null;

  const adminRef = doc(db, 'admins', firebaseUser.uid);
  let adminSnap;
  try {
    adminSnap = await withOnlineRetry(() => getDocFromServer(adminRef));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `admins/${firebaseUser.uid}`);
  }

  if (adminSnap.exists()) {
    const d = adminSnap.data();
    if (d.isActive === false) return null;
    if (!isBootstrapAdminEmail(email)) {
      try {
        const inviteSnap = await getDoc(doc(db, 'admin_invites', email));
        if (!inviteSnap.exists() || inviteSnap.data()?.isActive === false) {
          return null;
        }
      } catch {
        return null;
      }
    }
    return {
      id: 1,
      email: String(d.email || email),
      name: String(d.name || firebaseUser.displayName || email.split('@')[0]),
      role: (['super_admin', 'admin', 'editor'].includes(String(d.role)) ? d.role : 'admin') as AdminRole,
      is_active: d.isActive === false ? 0 : 1,
      created_at: tsToIso(d.createdAt),
      updated_at: tsToIso(d.updatedAt),
    };
  }

  // Not yet in /admins: check bootstrap or /admin_invites/{email}
  let targetRole: AdminRole | null = isBootstrapAdminEmail(email) ? 'super_admin' : null;
  let inviteName = firebaseUser.displayName || email.split('@')[0] || 'Admin';

  if (!targetRole) {
    try {
      const inviteSnap = await getDoc(doc(db, 'admin_invites', email));
      if (inviteSnap.exists()) {
        const inv = inviteSnap.data();
        if (inv.isActive === true) {
          targetRole = (['super_admin', 'admin', 'editor'].includes(String(inv.role)) ? inv.role : 'admin') as AdminRole;
          if (typeof inv.name === 'string' && inv.name.trim()) inviteName = inv.name.trim();
        }
      }
    } catch {
      return null;
    }
  }

  if (!targetRole) return null;

  try {
    await setDoc(adminRef, {
      uid: firebaseUser.uid,
      email,
      name: clampStr(inviteName, 120) || 'Administrator',
      role: targetRole,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `admins/${firebaseUser.uid}`);
  }

  return {
    id: 1,
    email,
    name: clampStr(inviteName, 120) || 'Administrator',
    role: targetRole,
    is_active: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

let bootstrapPromise: Promise<void> | null = null;

/**
 * Seeds ONLY global platform defaults (`platform_settings/config`) and the 7 system card
 * presets (`templates/1..7`) if missing. NEVER seeds demo QR cards, customers, batches,
 * scans, or hospitality venues.
 */
export async function ensureSystemBootstrap(): Promise<void> {
  if (bootstrapPromise) return bootstrapPromise;
  bootstrapPromise = (async () => {
    const adminEmails = await getActiveAdminEmails();
    const settingsRef = doc(db, 'platform_settings', 'config');
    let settingsSnap;
    try {
      settingsSnap = await getDoc(settingsRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, 'platform_settings/config');
    }

    if (!settingsSnap.exists()) {
      const defaults: Record<string, unknown> = {
        platform_name: 'RaxQR Studio',
        logo_url: '',
        admin_email: safeEmail(auth.currentUser?.email) || BOOTSTRAP_ADMIN_EMAILS[0],
        contact_phone: '',
        contact_address: '',
        timezone: 'Asia/Kolkata',
        default_language: 'en',
        serial_prefix: 'RAX',
        default_qr_status: 'active',
        default_qr_format: '4.72x4.72',
        qr_error_correction: 'H',
        default_qr_size: 320,
        default_template_id: 1,
        print_margin_inches: 0.25,
        export_dpi: 300,
        scan_tracking_enabled: true,
        unique_visitor_tracking_enabled: true,
        analytics_retention_days: 365,
        adminEmails,
        updatedAt: serverTimestamp(),
      };
      try {
        await setDoc(settingsRef, defaults);
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'platform_settings/config');
      }
    }

    let tplSnap;
    try {
      tplSnap = await getDocs(collection(db, 'templates'));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'templates');
    }

    const existingIds = new Set<number>();
    tplSnap.forEach((d) => {
      const idNum = Number(d.data().id || d.id);
      if (Number.isFinite(idNum)) existingIds.add(idNum);
    });

    const systemTemplates: Array<{
      id: number;
      name: string;
      description: string;
      plan_tier: PlanTier;
      price_inr: number;
      print_format: PrintFormat;
      config: Record<string, unknown>;
      is_default: number;
    }> = [];

    SPLIT_PRESET_CARDS.forEach((preset, idx) => {
      systemTemplates.push({
        id: idx + 1,
        name: preset.name,
        description: preset.description,
        plan_tier: preset.planTier,
        price_inr: PACKAGE_DEFINITIONS[preset.planTier].priceInr,
        print_format: preset.printFormat,
        config: { ...preset.config } as unknown as Record<string, unknown>,
        is_default: preset.isDefault ? 1 : 0,
      });
    });

    const custPkg = PACKAGE_DEFINITIONS.customize;
    systemTemplates.push({
      id: SPLIT_PRESET_CARDS.length + 1,
      name: custPkg.defaultTemplateName,
      description: custPkg.defaultTemplateDescription,
      plan_tier: 'customize',
      price_inr: custPkg.priceInr,
      print_format: '4.72x4.72',
      config: { ...custPkg.defaultTemplateConfig } as unknown as Record<string, unknown>,
      is_default: 0,
    });

    const missing = systemTemplates.filter((t) => !existingIds.has(t.id));
    if (missing.length > 0) {
      const batch = writeBatch(db);
      for (const t of missing) {
        batch.set(doc(db, 'templates', String(t.id)), {
          id: t.id,
          name: clampStr(t.name, 140),
          description: clampStr(t.description, 500),
          plan_tier: t.plan_tier,
          price_inr: t.price_inr,
          print_format: t.print_format,
          background_image_url: '',
          config: t.config,
          is_default: t.is_default,
          is_system: 1,
          adminEmails,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'templates');
      }
    }
  })().catch((err) => {
    bootstrapPromise = null;
    throw err;
  });

  return bootstrapPromise;
}

export async function signInAdminWithGoogle(): Promise<AdminUser> {
  const cred = await signInWithPopup(auth, googleProvider);
  const admin = await ensureAdminUserDoc(cred.user);
  if (!admin) {
    await signOut(auth).catch(() => {});
    throw new Error(
      `Google account ${cred.user.email || ''} is not authorized as an Administrator. Ask a Super Admin to invite this email in Settings → Security & RBAC.`
    );
  }
  setPortalPreference('admin');
  await ensureSystemBootstrap();
  return admin;
}

async function getOwnedCardDocs(email: string) {
  const cleanEmail = safeEmail(email);
  try {
    const q = query(collection(db, 'cards'), where('ownerEmail', '==', cleanEmail));
    const snap = await withOnlineRetry(() => getDocs(q));
    return snap.docs.filter((d) => Number(d.data().is_deleted ?? 0) === 0);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'cards');
  }
}

export async function signInOwnerWithGoogle(optionalSerialId?: string): Promise<{
  owner: CardOwner;
  focusedSerialId: string | null;
}> {
  const cred = await signInWithPopup(auth, googleProvider);
  const email = safeEmail(cred.user.email);
  if (!email || !cred.user.emailVerified) {
    await signOut(auth).catch(() => {});
    throw new Error('A verified Google account is required to access the Business Owner Portal.');
  }

  const ownedDocs = await getOwnedCardDocs(email);
  if (ownedDocs.length === 0) {
    await signOut(auth).catch(() => {});
    throw new Error(
      `No QR or NFC cards are currently assigned to ${email}. Ask your administrator to set ${email} as the Owner Login Email on your card.`
    );
  }

  const serialFilter = String(optionalSerialId || '').trim().toUpperCase();
  let focusedSerialId: string | null = null;
  if (serialFilter) {
    const match = ownedDocs.find((d) => String(d.data().serial_id || '').toUpperCase() === serialFilter);
    if (!match) {
      await signOut(auth).catch(() => {});
      throw new Error(
        `Card ${serialFilter} is not assigned to ${email}. Leave Serial ID blank to open all cards linked to your Google account.`
      );
    }
    focusedSerialId = String(match.data().serial_id);
  }

  const first = ownedDocs[0].data();
  setPortalPreference('owner');
  return {
    owner: {
      id: 1,
      email,
      name: String(first.ownerName || cred.user.displayName || email.split('@')[0]),
      business_name: String(first.ownerBusinessName || first.business_name || ''),
      is_active: 1,
      created_at: tsToIso(first.createdAt),
      updated_at: tsToIso(first.updatedAt),
    },
    focusedSerialId,
  };
}

export async function resolvePortalSession(user: User | null): Promise<{
  admin: AdminUser | null;
  owner: CardOwner | null;
}> {
  if (!user || !user.email || !user.emailVerified) {
    return { admin: null, owner: null };
  }
  const email = safeEmail(user.email);
  const pref = getPortalPreference();

  if (pref === 'owner') {
    const ownedDocs = await getOwnedCardDocs(email);
    if (ownedDocs.length > 0) {
      const first = ownedDocs[0].data();
      return {
        admin: null,
        owner: {
          id: 1,
          email,
          name: String(first.ownerName || user.displayName || email.split('@')[0]),
          business_name: String(first.ownerBusinessName || first.business_name || ''),
          is_active: 1,
          created_at: tsToIso(first.createdAt),
          updated_at: tsToIso(first.updatedAt),
        },
      };
    }
  }

  const admin = await ensureAdminUserDoc(user);
  if (admin) {
    await ensureSystemBootstrap();
    return { admin, owner: null };
  }

  const ownedDocs = await getOwnedCardDocs(email);
  if (ownedDocs.length > 0) {
    const first = ownedDocs[0].data();
    return {
      admin: null,
      owner: {
        id: 1,
        email,
        name: String(first.ownerName || user.displayName || email.split('@')[0]),
        business_name: String(first.ownerBusinessName || first.business_name || ''),
        is_active: 1,
        created_at: tsToIso(first.createdAt),
        updated_at: tsToIso(first.updatedAt),
      },
    };
  }

  return { admin: null, owner: null };
}

export async function signOutPortal(): Promise<void> {
  setPortalPreference(null);
  bootstrapPromise = null;
  await signOut(auth);
}

// ---------- Doc Mappers ----------

function mapTemplateDoc(data: Record<string, unknown>, docId: string): QrTemplate {
  const cfgObj =
    data.config && typeof data.config === 'object' ? data.config : {};
  const fmt = normalizePrintFormat(data.print_format, '4.72x4.72');
  return {
    id: Number(data.id || docId || 1),
    name: String(data.name || 'Package Card'),
    description: String(data.description || ''),
    plan_tier: normalizePlanTier(data.plan_tier),
    price_inr: Number(data.price_inr ?? 999),
    print_format: fmt,
    background_image_url: String(data.background_image_url || ''),
    config_json: JSON.stringify(cfgObj),
    config: parseTemplateConfig(JSON.stringify(cfgObj), fmt),
    is_default: Number(data.is_default ?? 0),
    is_system: Number(data.is_system ?? 1),
    created_at: tsToIso(data.createdAt),
  };
}

function mapDestinationsArray(
  rawList: unknown,
  cardId: number
): QrDestination[] {
  if (!Array.isArray(rawList)) return [];
  return rawList.map((item, idx) => {
    const d = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    return {
      id: Number(d.id || idx + 1),
      qr_card_id: cardId,
      platform_name: String(d.platform_name || 'Custom URL'),
      custom_label: String(d.custom_label || d.platform_name || 'Open Link'),
      url: String(d.url || ''),
      custom_icon: String(d.custom_icon || 'link'),
      display_order: Number(d.display_order ?? idx + 1),
      is_active: d.is_active === 0 || d.is_active === false ? 0 : 1,
      clicks_count: Number(d.clicks_count ?? 0),
    };
  });
}

function mapCardDoc(data: Record<string, unknown>): QrCard {
  const id = Number(data.id);
  const customConfig =
    data.custom_card_config && typeof data.custom_card_config === 'object'
      ? data.custom_card_config
      : {};
  const destinations = mapDestinationsArray(data.destinations, id);

  return {
    id,
    card_uuid: String(data.card_uuid || ''),
    serial_id: String(data.serial_id || ''),
    batch_id: data.batch_id != null ? Number(data.batch_id) : null,
    template_id: data.template_id != null ? Number(data.template_id) : null,
    customer_id: data.customer_id != null ? Number(data.customer_id) : null,
    owner_id: data.ownerEmail ? 1 : null,
    hospitality_business_id:
      data.hospitality_business_id != null ? Number(data.hospitality_business_id) : null,
    plan_tier: normalizePlanTier(data.plan_tier),
    business_name: String(data.business_name || ''),
    card_title: String(data.card_title || ''),
    card_description: String(data.card_description || ''),
    headline: String(data.headline || ''),
    subheadline: String(data.subheadline || ''),
    landing_title: String(data.landing_title || ''),
    landing_description: String(data.landing_description || ''),
    google_review_url: String(data.google_review_url || ''),
    website_url: String(data.website_url || ''),
    phone: String(data.phone || ''),
    whatsapp: String(data.whatsapp || ''),
    email: String(data.email || ''),
    address: String(data.address || ''),
    logo_url: String(data.logo_url || ''),
    cover_image_url: String(data.cover_image_url || ''),
    upi_id: String(data.upi_id || ''),
    pay_phone: String(data.pay_phone || ''),
    bank_account_number: String(data.bank_account_number || ''),
    bank_ifsc_code: String(data.bank_ifsc_code || ''),
    upi_payee_name: String(data.upi_payee_name || ''),
    upi_amount: String(data.upi_amount || ''),
    upi_note: String(data.upi_note || ''),
    custom_card_artwork_url: String(data.custom_card_artwork_url || ''),
    custom_card_config_json: JSON.stringify(customConfig),
    custom_design_notes: String(data.custom_design_notes || ''),
    print_format: normalizePrintFormat(data.print_format, '4.72x4.72'),
    serial_id_color: String(data.serial_id_color || ''),
    nfc_enabled: data.nfc_enabled !== undefined ? Number(data.nfc_enabled) : 1,
    nfc_tag_uid: String(data.nfc_tag_uid || ''),
    status: (data.status || 'active') as CardStatus,
    verification_status: (data.verification_status || 'unverified') as VerificationStatus,
    is_deleted: Number(data.is_deleted ?? 0),
    deleted_at: data.deleted_at ? String(data.deleted_at) : null,
    created_at: tsToIso(data.createdAt),
    updated_at: tsToIso(data.updatedAt),
    owner_email: data.ownerEmail ? String(data.ownerEmail) : null,
    owner_name: data.ownerName ? String(data.ownerName) : null,
    destinations,
    active_links_count: destinations.filter((d) => d.is_active === 1).length,
    total_links_count: destinations.length,
  };
}

function buildPublicCardPayload(
  cardData: Record<string, unknown>,
  hospitalityMeta: {
    id: number | null;
    slug: string;
    name: string;
    category: string;
    menu_title: string;
    opening_hours: string;
  } | null,
  includeCreatedAt: boolean,
  existingCreatedAt?: unknown
): Record<string, unknown> {
  return buildPublicCardProjectionPayload({
    cardData,
    hospitalityMeta,
    includeCreatedAt,
    timestampValue: serverTimestamp(),
    existingCreatedAt,
  });
}

function buildInitialCardStatsPayload(cardId: number, serialId: string): Record<string, unknown> {
  return {
    card_doc_id: String(cardId),
    id: cardId,
    serial_id: serialId,
    total_scans: 0,
    qr_scans_count: 0,
    nfc_taps_count: 0,
    unique_scans: 0,
    total_clicks: 0,
    last_scan_at: '',
    daily_counts: {},
    platform_clicks: {},
    recent_scans: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function sanitizeDestinationsInput(rawList: unknown, cardId: number): Array<Record<string, unknown>> {
  if (!Array.isArray(rawList)) return [];
  const out: Array<Record<string, unknown>> = [];
  for (const raw of rawList.slice(0, 30)) {
    if (!raw || typeof raw !== 'object') continue;
    const d = raw as Record<string, unknown>;
    const rawUrl = String(d.url || '').trim();
    if (!rawUrl) continue;
    const platformName = clampStr(d.platform_name || 'Custom URL', 80) || 'Custom URL';
    const safeUrl = normalizeDestinationUrl(rawUrl, platformName);
    if (!safeUrl) {
      throw new Error(`Invalid destination link URL: ${rawUrl.slice(0, 80)}`);
    }
    out.push({
      id: out.length + 1,
      qr_card_id: cardId,
      platform_name: platformName,
      custom_label: clampStr(d.custom_label || platformName, 120) || platformName,
      url: safeUrl.slice(0, 1000),
      custom_icon: clampStr(d.custom_icon || 'link', 40) || 'link',
      display_order: out.length + 1,
      is_active: d.is_active === 0 || d.is_active === false ? 0 : 1,
    });
  }
  return out;
}

function parseCustomConfigMap(body: Record<string, unknown>): Record<string, unknown> {
  if (body.custom_card_config && typeof body.custom_card_config === 'object' && !Array.isArray(body.custom_card_config)) {
    return body.custom_card_config as Record<string, unknown>;
  }
  if (typeof body.custom_card_config_json === 'string' && body.custom_card_config_json.trim()) {
    try {
      const parsed = JSON.parse(body.custom_card_config_json);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
  }
  if (body.customCardConfig && typeof body.customCardConfig === 'object' && !Array.isArray(body.customCardConfig)) {
    return body.customCardConfig as Record<string, unknown>;
  }
  if (typeof body.customCardConfigJson === 'string' && body.customCardConfigJson.trim()) {
    try {
      const parsed = JSON.parse(body.customCardConfigJson);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
  }
  return {};
}

async function addActivityLogToBatch(
  batch: WriteBatch,
  actionType: string,
  entityType: string,
  entityId: string | number,
  details: Record<string, unknown> = {},
  qrCardId: number | null = null,
  adminEmails?: string[]
) {
  const emails = adminEmails || (await getActiveAdminEmails());
  const logId = nextNumericId();
  batch.set(doc(db, 'activity_logs', String(logId)), {
    id: logId,
    admin_email: safeEmail(auth.currentUser?.email) || BOOTSTRAP_ADMIN_EMAILS[0],
    admin_name: clampStr(auth.currentUser?.displayName || 'Administrator', 120),
    qr_card_id: qrCardId,
    action_type: clampStr(actionType, 80),
    entity_type: clampStr(entityType, 80),
    entity_id: clampStr(String(entityId), 128),
    details,
    adminEmails: emails,
    createdAt: serverTimestamp(),
  });
}

async function allocateSerialIds(prefixRaw: string, count: number): Promise<string[]> {
  const prefix = (prefixRaw || 'RAX').trim().toUpperCase().replace(/[^A-Z0-9]/g, '') || 'RAX';
  let snap;
  try {
    snap = await getDocs(collection(db, 'cards'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'cards');
  }
  let maxNum = 0;
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`^${escaped}-(\\d+)$`, 'i');
  snap.forEach((d) => {
    const serial = String(d.data().serial_id || '');
    const m = serial.match(re);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  });
  const out: string[] = [];
  for (let i = 1; i <= count; i++) {
    out.push(`${prefix}-${String(maxNum + i).padStart(6, '0')}`);
  }
  return out;
}

async function getHospitalityMetaMap(): Promise<
  Map<
    number,
    {
      id: number;
      slug: string;
      name: string;
      category: string;
      menu_title: string;
      opening_hours: string;
    }
  >
> {
  const map = new Map();
  try {
    const snap = await getDocs(collection(db, 'hospitality_businesses'));
    snap.forEach((d) => {
      const b = d.data();
      map.set(Number(b.id), {
        id: Number(b.id),
        slug: String(b.slug || ''),
        name: String(b.name || ''),
        category: String(b.category || 'restobar'),
        menu_title: String(b.menu_title || ''),
        opening_hours: String(b.opening_hours || ''),
      });
    });
  } catch {
    // Non-fatal
  }
  return map;
}

// ---------- Public Endpoints (Unauthenticated QR / NFC / Virtual Menu) ----------

export async function fetchPublicCardBySerial(serialRaw: string, sourceRaw?: string) {
  const serialId = safeIdStr(serialRaw.toUpperCase(), 'INVALID');
  let cardSnap;
  try {
    cardSnap = await getDoc(doc(db, 'public_cards', serialId));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `public_cards/${serialId}`);
  }

  if (!cardSnap.exists()) {
    throw new Error('QR card not found.');
  }

  const d = cardSnap.data();
  if (Number(d.is_deleted ?? 0) === 1) {
    throw new Error('QR card not found.');
  }

  const status = String(d.status || 'active') as CardStatus;
  if (status === 'inactive' || status === 'archived' || status === 'draft') {
    return {
      unavailable: true,
      status,
      business_name: String(d.business_name || ''),
      serial_id: String(d.serial_id || serialId),
      platform_name: 'RaxQR Studio',
    };
  }

  const nfcEnabled = Number(d.nfc_enabled ?? 1);
  if (sourceRaw === 'nfc' && nfcEnabled === 0) {
    return {
      unavailable: true,
      nfcDisabled: true,
      status: 'nfc-disabled',
      business_name: String(d.business_name || ''),
      serial_id: String(d.serial_id || serialId),
      platform_name: 'RaxQR Studio',
    };
  }

  const normalizedTier = normalizePlanTier(d.plan_tier);
  const destinations = mapDestinationsArray(d.destinations, Number(d.id)).filter(
    (dest) => dest.is_active === 1
  );

  const card: QrCard = {
    id: Number(d.id),
    card_uuid: String(d.card_doc_id || d.id),
    serial_id: String(d.serial_id || serialId),
    batch_id: null,
    template_id: null,
    customer_id: null,
    hospitality_business_id: d.hospitality_business_id != null ? Number(d.hospitality_business_id) : null,
    plan_tier: normalizedTier,
    business_name: String(d.business_name || ''),
    card_title: String(d.card_title || ''),
    card_description: '',
    headline: String(d.headline || ''),
    subheadline: String(d.subheadline || ''),
    landing_title: String(d.landing_title || ''),
    landing_description: String(d.landing_description || ''),
    google_review_url: String(d.google_review_url || ''),
    website_url: String(d.website_url || ''),
    phone: String(d.phone || ''),
    whatsapp: String(d.whatsapp || ''),
    email: String(d.email || ''),
    address: String(d.address || ''),
    logo_url: String(d.logo_url || ''),
    cover_image_url: String(d.cover_image_url || ''),
    upi_id: String(d.upi_id || ''),
    pay_phone: String(d.pay_phone || ''),
    bank_account_number: String(d.bank_account_number || ''),
    bank_ifsc_code: String(d.bank_ifsc_code || ''),
    upi_payee_name: String(d.upi_payee_name || ''),
    upi_amount: String(d.upi_amount || ''),
    upi_note: String(d.upi_note || ''),
    print_format: '4.72x4.72',
    nfc_enabled: nfcEnabled,
    status,
    verification_status: 'verified',
    is_deleted: 0,
    deleted_at: null,
    created_at: tsToIso(d.createdAt),
    updated_at: tsToIso(d.updatedAt),
  };

  const hospitalityBusiness =
    d.hospitality_slug && d.hospitality_business_id
      ? {
          id: Number(d.hospitality_business_id),
          slug: String(d.hospitality_slug),
          name: String(d.hospitality_name || d.business_name || ''),
          category: String(d.hospitality_category || 'restobar'),
          menu_title: String(d.hospitality_menu_title || 'Live Digital Menu'),
          opening_hours: String(d.hospitality_opening_hours || ''),
        }
      : null;

  return {
    unavailable: false,
    card: {
      ...card,
      ai_review_enabled: canUseAiReviews(normalizedTier),
    },
    destinations,
    hospitalityBusiness,
    platform_name: 'RaxQR Studio',
  };
}

export async function recordPublicScan(
  serialRaw: string,
  scanSource: 'qr' | 'nfc',
  referrerRaw?: string
): Promise<void> {
  const serialId = safeIdStr(serialRaw.toUpperCase(), 'INVALID');
  const pubSnap = await getDoc(doc(db, 'public_cards', serialId)).catch(() => null);
  if (!pubSnap || !pubSnap.exists()) return;
  const pub = pubSnap.data();
  if (Number(pub.is_deleted ?? 0) === 1 || ['inactive', 'archived', 'draft'].includes(String(pub.status))) {
    return;
  }
  if (scanSource === 'nfc' && Number(pub.nfc_enabled ?? 1) === 0) return;

  const { deviceType, os, browser } = parseUserAgentInfo(navigator.userAgent);
  const visitorHash = getOrCreateVisitorHash(serialId);
  const isUnique = markVisitorSeen(serialId) ? 1 : 0;
  const nowIso = new Date().toISOString();
  const dateKey = nowIso.slice(0, 10);

  const eventId = safeIdStr(`sc_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`);
  try {
    await setDoc(doc(db, 'public_scan_events', eventId), {
      qr_card_id: Number(pub.id),
      serial_id: serialId,
      business_name: clampStr(pub.business_name || 'Business', 180),
      scan_source: scanSource,
      device_type: clampStr(deviceType, 40),
      os: clampStr(os, 40),
      browser: clampStr(browser, 40),
      referrer: clampStr(scanSource === 'nfc' ? 'nfc-tap' : referrerRaw || 'qr-direct', 240),
      visitor_hash: safeIdStr(visitorHash, 'visitor'),
      is_unique_visitor: isUnique,
      scanned_at: nowIso,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Do not break public card page if telemetry fails
  }

  try {
    const statsRef = doc(db, 'public_card_stats', serialId);
    const statsSnap = await getDoc(statsRef);
    if (statsSnap.exists()) {
      const st = statsSnap.data();
      const daily = { ...(typeof st.daily_counts === 'object' && st.daily_counts ? st.daily_counts : {}) } as Record<
        string,
        { scans: number; qrScans: number; nfcTaps: number; clicks: number }
      >;
      const prevDay = daily[dateKey] || { scans: 0, qrScans: 0, nfcTaps: 0, clicks: 0 };
      daily[dateKey] = {
        scans: Number(prevDay.scans || 0) + 1,
        qrScans: Number(prevDay.qrScans || 0) + (scanSource === 'qr' ? 1 : 0),
        nfcTaps: Number(prevDay.nfcTaps || 0) + (scanSource === 'nfc' ? 1 : 0),
        clicks: Number(prevDay.clicks || 0),
      };
      // Cap map keys at 60
      const dailyKeys = Object.keys(daily).sort();
      while (dailyKeys.length > 60) {
        const oldest = dailyKeys.shift();
        if (oldest) delete daily[oldest];
      }

      const prevRecent = Array.isArray(st.recent_scans) ? st.recent_scans : [];
      const nextRecent = [
        {
          scanned_at: nowIso,
          scan_source: scanSource,
          device_type: clampStr(deviceType, 40),
          os: clampStr(os, 40),
          browser: clampStr(browser, 40),
        },
        ...prevRecent,
      ].slice(0, 25);

      await updateDoc(statsRef, {
        total_scans: Number(st.total_scans || 0) + 1,
        qr_scans_count: Number(st.qr_scans_count || 0) + (scanSource === 'qr' ? 1 : 0),
        nfc_taps_count: Number(st.nfc_taps_count || 0) + (scanSource === 'nfc' ? 1 : 0),
        unique_scans: Number(st.unique_scans || 0) + isUnique,
        last_scan_at: nowIso,
        daily_counts: daily,
        recent_scans: nextRecent,
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-fatal
  }
}

export async function recordPublicClick(input: {
  serialId: string;
  destinationId?: number | null;
  platformName: string;
  destinationLabel: string;
}): Promise<void> {
  const serialId = safeIdStr(input.serialId.toUpperCase(), 'INVALID');
  const pubSnap = await getDoc(doc(db, 'public_cards', serialId)).catch(() => null);
  if (!pubSnap || !pubSnap.exists()) return;
  const pub = pubSnap.data();
  const { deviceType } = parseUserAgentInfo(navigator.userAgent);
  const visitorHash = getOrCreateVisitorHash(serialId);
  const nowIso = new Date().toISOString();
  const dateKey = nowIso.slice(0, 10);

  const eventId = safeIdStr(`ck_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`);
  try {
    await setDoc(doc(db, 'public_click_events', eventId), {
      qr_card_id: Number(pub.id),
      serial_id: serialId,
      destination_id: input.destinationId ? Number(input.destinationId) : null,
      platform_name: clampStr(input.platformName || 'Link', 80) || 'Link',
      destination_label: clampStr(input.destinationLabel || input.platformName || 'Open Link', 160) || 'Open Link',
      device_type: clampStr(deviceType, 40),
      visitor_hash: safeIdStr(visitorHash, 'visitor'),
      clicked_at: nowIso,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal
  }

  try {
    const statsRef = doc(db, 'public_card_stats', serialId);
    const statsSnap = await getDoc(statsRef);
    if (statsSnap.exists()) {
      const st = statsSnap.data();
      const daily = { ...(typeof st.daily_counts === 'object' && st.daily_counts ? st.daily_counts : {}) } as Record<
        string,
        { scans: number; qrScans: number; nfcTaps: number; clicks: number }
      >;
      const prevDay = daily[dateKey] || { scans: 0, qrScans: 0, nfcTaps: 0, clicks: 0 };
      daily[dateKey] = {
        scans: Number(prevDay.scans || 0),
        qrScans: Number(prevDay.qrScans || 0),
        nfcTaps: Number(prevDay.nfcTaps || 0),
        clicks: Number(prevDay.clicks || 0) + 1,
      };
      const dailyKeys = Object.keys(daily).sort();
      while (dailyKeys.length > 60) {
        const oldest = dailyKeys.shift();
        if (oldest) delete daily[oldest];
      }

      const pClicks = { ...(typeof st.platform_clicks === 'object' && st.platform_clicks ? st.platform_clicks : {}) } as Record<string, number>;
      const pKey = sanitizeMapKey(input.platformName);
      if (Object.keys(pClicks).length < 30 || pKey in pClicks) {
        pClicks[pKey] = Number(pClicks[pKey] || 0) + 1;
      }

      await updateDoc(statsRef, {
        total_clicks: Number(st.total_clicks || 0) + 1,
        daily_counts: daily,
        platform_clicks: pClicks,
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-fatal
  }
}

export async function fetchPublicReviewHistory(
  serialRaw: string
): Promise<{ recentReviews: string[]; fingerprints: string[] }> {
  const serialId = safeIdStr(serialRaw.toUpperCase(), 'INVALID');
  if (!serialId || serialId === 'INVALID') {
    return { recentReviews: [], fingerprints: [] };
  }
  try {
    const snap = await getDoc(doc(db, 'public_review_history', serialId));
    if (!snap.exists()) {
      return { recentReviews: [], fingerprints: [] };
    }
    const data = snap.data();
    const recentReviews = Array.isArray(data.recent_reviews)
      ? data.recent_reviews.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(-60)
      : [];
    const fingerprints = Array.isArray(data.fingerprints)
      ? data.fingerprints.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(-600)
      : [];
    return { recentReviews, fingerprints };
  } catch {
    return { recentReviews: [], fingerprints: [] };
  }
}

export async function recordIssuedPublicReviews(
  serialRaw: string,
  reviewTexts: string[]
): Promise<void> {
  const serialId = safeIdStr(serialRaw.toUpperCase(), 'INVALID');
  if (!serialId || serialId === 'INVALID') return;

  const cleaned = reviewTexts
    .map((t) => clampStr(t, 360))
    .filter((t) => t.length > 0)
    .slice(0, 15);
  if (cleaned.length === 0) return;

  const newFps = extractReviewFingerprints(cleaned);
  const histRef = doc(db, 'public_review_history', serialId);

  try {
    await runTransaction(db, async (tx) => {
      const pubSnap = await tx.get(doc(db, 'public_cards', serialId));
      if (!pubSnap.exists()) return;

      const histSnap = await tx.get(histRef);
      if (!histSnap.exists()) {
        tx.set(histRef, {
          serial_id: serialId,
          recent_reviews: cleaned.slice(-60),
          fingerprints: newFps.slice(-600),
          total_issued: cleaned.length,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return;
      }

      const cur = histSnap.data();
      const prevRecent = Array.isArray(cur.recent_reviews)
        ? cur.recent_reviews.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        : [];
      const prevFps = Array.isArray(cur.fingerprints)
        ? cur.fingerprints.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        : [];

      const mergedRecent = [...prevRecent];
      for (const txt of cleaned) {
        if (!mergedRecent.includes(txt)) mergedRecent.push(txt);
      }

      const fpSet = new Set(prevFps);
      const mergedFps = [...prevFps];
      for (const fp of newFps) {
        if (!fpSet.has(fp)) {
          fpSet.add(fp);
          mergedFps.push(fp);
        }
      }

      const prevTotal = Number(cur.total_issued || 0);
      tx.update(histRef, {
        recent_reviews: mergedRecent.slice(-60),
        fingerprints: mergedFps.slice(-600),
        total_issued: prevTotal + cleaned.length,
        updatedAt: serverTimestamp(),
      });
    });
  } catch {
    // Non-fatal so UI never fails if offline
  }
}

export async function fetchPublicMenuBySlug(slugRaw: string) {
  const slug = safeIdStr(slugRaw.toLowerCase(), 'invalid');
  let snap;
  try {
    snap = await getDoc(doc(db, 'public_menus', slug));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `public_menus/${slug}`);
  }
  if (!snap.exists()) {
    throw new Error('Hospitality menu not found.');
  }
  const d = snap.data();
  if (Number(d.is_active ?? 1) !== 1) {
    throw new Error('Hospitality menu not found.');
  }

  const business: HospitalityBusiness = {
    id: Number(d.id),
    slug: String(d.slug || slug),
    name: String(d.name || ''),
    category: (d.category || 'restobar') as HospitalityCategory,
    tagline: String(d.tagline || ''),
    description: String(d.description || ''),
    cuisine_or_specialty: String(d.cuisine_or_specialty || ''),
    address: String(d.address || ''),
    city: String(d.city || ''),
    phone: String(d.phone || ''),
    email: String(d.email || ''),
    website_url: String(d.website_url || ''),
    google_review_url: String(d.google_review_url || ''),
    instagram_url: String(d.instagram_url || ''),
    opening_hours: String(d.opening_hours || ''),
    logo_url: String(d.logo_url || ''),
    cover_image_url: String(d.cover_image_url || ''),
    menu_title: String(d.menu_title || ''),
    menu_subtitle: String(d.menu_subtitle || ''),
    menu_pdf_url: String(d.menu_pdf_url || ''),
    is_active: Number(d.is_active ?? 1),
    created_at: tsToIso(d.createdAt),
    updated_at: tsToIso(d.updatedAt),
  };

  const menuItems: HospitalityMenuItem[] = (Array.isArray(d.menu_items) ? d.menu_items : [])
    .filter((m) => m && typeof m === 'object' && Number((m as Record<string, unknown>).is_available ?? 1) === 1)
    .map((m, idx) => {
      const r = m as Record<string, unknown>;
      return {
        id: Number(r.id || idx + 1),
        business_id: Number(d.id),
        category_name: String(r.category_name || 'Chef Specials'),
        item_name: String(r.item_name || ''),
        description: String(r.description || ''),
        price_inr: Number(r.price_inr ?? 0),
        dietary_type: (r.dietary_type || 'veg') as DietaryType,
        is_bestseller: Number(r.is_bestseller ?? 0),
        is_available: Number(r.is_available ?? 1),
        image_url: String(r.image_url || ''),
        display_order: Number(r.display_order ?? idx + 1),
        created_at: String(r.created_at || tsToIso(d.createdAt)),
      };
    })
    .sort((a, b) => a.display_order - b.display_order);

  const linkedCard =
    d.linked_card && typeof d.linked_card === 'object'
      ? {
          serial_id: String((d.linked_card as Record<string, unknown>).serial_id || ''),
          plan_tier: String((d.linked_card as Record<string, unknown>).plan_tier || 'premium'),
          google_review_url: String((d.linked_card as Record<string, unknown>).google_review_url || ''),
        }
      : null;

  return { business, menuItems, linkedCard };
}

// ---------- Admin & Owner API Router (Replaces HTTP calls to SQLite) ----------

async function fetchAllStatsMap(): Promise<Map<string, Record<string, unknown>>> {
  const map = new Map<string, Record<string, unknown>>();
  // Aggregate from events so Admin view always stays in sync
  const [scanSnap, clickSnap] = await Promise.all([
    getDocs(collection(db, 'public_scan_events')).catch(() => null),
    getDocs(collection(db, 'public_click_events')).catch(() => null),
  ]);

  const byCard = new Map<
    string,
    {
      total_scans: number;
      qr_scans_count: number;
      nfc_taps_count: number;
      visitors: Set<string>;
      last_scan_at: string;
      total_clicks: number;
      destClicks: Map<number, number>;
    }
  >();

  const ensure = (serial: string) => {
    let entry = byCard.get(serial);
    if (!entry) {
      entry = {
        total_scans: 0,
        qr_scans_count: 0,
        nfc_taps_count: 0,
        visitors: new Set<string>(),
        last_scan_at: '',
        total_clicks: 0,
        destClicks: new Map<number, number>(),
      };
      byCard.set(serial, entry);
    }
    return entry;
  };

  scanSnap?.forEach((d) => {
    const s = d.data();
    const serial = String(s.serial_id || '');
    if (!serial) return;
    const entry = ensure(serial);
    entry.total_scans += 1;
    if (s.scan_source === 'nfc') entry.nfc_taps_count += 1;
    else entry.qr_scans_count += 1;
    if (s.visitor_hash) entry.visitors.add(String(s.visitor_hash));
    const ts = String(s.scanned_at || '');
    if (ts > entry.last_scan_at) entry.last_scan_at = ts;
  });

  clickSnap?.forEach((d) => {
    const c = d.data();
    const serial = String(c.serial_id || '');
    if (!serial) return;
    const entry = ensure(serial);
    entry.total_clicks += 1;
    if (c.destination_id != null) {
      const did = Number(c.destination_id);
      entry.destClicks.set(did, (entry.destClicks.get(did) || 0) + 1);
    }
  });

  for (const [serial, entry] of byCard.entries()) {
    map.set(serial, {
      total_scans: entry.total_scans,
      qr_scans_count: entry.qr_scans_count,
      nfc_taps_count: entry.nfc_taps_count,
      unique_scans: entry.visitors.size,
      last_scan_at: entry.last_scan_at || null,
      total_clicks: entry.total_clicks,
      destClicks: entry.destClicks,
    });
  }
  return map;
}

export async function dispatchFirestoreApiRequest<T = unknown>(
  rawUrl: string,
  options: RequestInit = {}
): Promise<T> {
  const method = String(options.method || 'GET').toUpperCase();
  const parsedUrl = new URL(rawUrl, 'http://localhost');
  const pathname = parsedUrl.pathname;
  const searchParams = parsedUrl.searchParams;
  let body: Record<string, unknown> = {};
  if (typeof options.body === 'string' && options.body.trim()) {
    try {
      body = JSON.parse(options.body);
    } catch {
      body = {};
    }
  }

  const user = auth.currentUser;
  if (!user || !user.email || !user.emailVerified) {
    throw new Error('Verified Google authentication is required. Please sign in with Google.');
  }

  // ==================== OWNER ENDPOINTS ====================
  if (pathname === '/api/owner/dashboard' && method === 'GET') {
    const email = safeEmail(user.email);
    const ownedDocs = await getOwnedCardDocs(email);
    let tplSnap;
    try {
      tplSnap = await getDocs(query(collection(db, 'templates'), where('is_system', '==', 1)));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'templates');
    }
    const templates = tplSnap.docs
      .map((d) => mapTemplateDoc(d.data(), d.id))
      .sort((a, b) => (a.price_inr || 0) - (b.price_inr || 0) || a.id - b.id);
    const tplNameById = new Map(templates.map((t) => [t.id, t.name]));

    const cards: QrCard[] = [];
    let totalScans = 0;
    let qrScans = 0;
    let nfcTaps = 0;
    let uniqueVisitors = 0;
    let destinationClicks = 0;
    const dailyMap = new Map<string, { date: string; scans: number; qrScans: number; nfcTaps: number; clicks: number }>();
    const platformClickMap = new Map<string, number>();
    const recentScans: QrScan[] = [];

    for (const d of ownedDocs) {
      const card = mapCardDoc(d.data());
      card.template_name = card.template_id ? tplNameById.get(card.template_id) || null : null;
      let statsData: Record<string, unknown> | null = null;
      try {
        const stSnap = await getDoc(doc(db, 'public_card_stats', card.serial_id));
        if (stSnap.exists()) statsData = stSnap.data();
      } catch {
        // Non-fatal
      }

      if (statsData) {
        const ts = Number(statsData.total_scans || 0);
        const qs = Number(statsData.qr_scans_count || 0);
        const nt = Number(statsData.nfc_taps_count || 0);
        const us = Number(statsData.unique_scans || 0);
        const tc = Number(statsData.total_clicks || 0);

        card.total_scans = ts;
        card.qr_scans_count = qs;
        card.nfc_taps_count = nt;
        card.unique_scans = us;
        card.total_clicks = tc;
        card.last_scan_at = statsData.last_scan_at ? String(statsData.last_scan_at) : null;

        totalScans += ts;
        qrScans += qs;
        nfcTaps += nt;
        uniqueVisitors += us;
        destinationClicks += tc;

        const dailyObj = statsData.daily_counts as Record<string, Record<string, number>> | undefined;
        if (dailyObj && typeof dailyObj === 'object') {
          for (const [dateKey, counts] of Object.entries(dailyObj)) {
            const cur = dailyMap.get(dateKey) || { date: dateKey, scans: 0, qrScans: 0, nfcTaps: 0, clicks: 0 };
            cur.scans += Number(counts.scans || 0);
            cur.qrScans += Number(counts.qrScans || 0);
            cur.nfcTaps += Number(counts.nfcTaps || 0);
            cur.clicks += Number(counts.clicks || 0);
            dailyMap.set(dateKey, cur);
          }
        }

        const pClicks = statsData.platform_clicks as Record<string, number> | undefined;
        if (pClicks && typeof pClicks === 'object') {
          for (const [plat, cnt] of Object.entries(pClicks)) {
            platformClickMap.set(plat, (platformClickMap.get(plat) || 0) + Number(cnt || 0));
          }
        }

        const recList = Array.isArray(statsData.recent_scans) ? statsData.recent_scans : [];
        recList.forEach((r, idx) => {
          const rec = r as Record<string, unknown>;
          recentScans.push({
            id: card.id * 100 + idx,
            qr_card_id: card.id,
            serial_id: card.serial_id,
            business_name: card.business_name,
            scanned_at: String(rec.scanned_at || ''),
            device_type: String(rec.device_type || 'Mobile'),
            os: String(rec.os || 'Unknown'),
            browser: String(rec.browser || 'Browser'),
            referrer: rec.scan_source === 'nfc' ? 'nfc-tap' : 'qr-direct',
            country: '',
            city: '',
            visitor_hash: '',
            is_unique_visitor: 1,
            scan_source: rec.scan_source === 'nfc' ? 'nfc' : 'qr',
          });
        });
      }
      cards.push(card);
    }

    cards.sort((a, b) => b.created_at.localeCompare(a.created_at));
    recentScans.sort((a, b) => b.scanned_at.localeCompare(a.scanned_at));

    const first = cards[0];
    const owner: CardOwner = {
      id: 1,
      email,
      name: String(first?.owner_name || user.displayName || email.split('@')[0]),
      business_name: String(first?.business_name || ''),
      is_active: 1,
      created_at: first?.created_at || new Date().toISOString(),
      updated_at: first?.updated_at || new Date().toISOString(),
    };

    return {
      owner,
      cards,
      templates,
      summary: {
        totalCards: cards.length,
        totalScans,
        qrScans,
        nfcTaps,
        uniqueVisitors,
        destinationClicks,
      },
      dailyScans: Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
      destinationClicks: Array.from(platformClickMap.entries())
        .map(([platform_name, clicks]) => ({ platform_name, clicks }))
        .sort((a, b) => b.clicks - a.clicks),
      recentScans: recentScans.slice(0, 25),
    } as T;
  }

  if (pathname.startsWith('/api/owner/cards/') && method === 'PUT') {
    const cardIdStr = pathname.split('/').pop() || '';
    const cardRef = doc(db, 'cards', cardIdStr);
    let snap;
    try {
      snap = await withOnlineRetry(() => getDocFromServer(cardRef));
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `cards/${cardIdStr}`);
    }
    if (!snap.exists() || Number(snap.data().is_deleted ?? 0) === 1) {
      throw new Error('QR card not found.');
    }
    const existing = snap.data();
    const email = safeEmail(user.email);
    if (safeEmail(existing.ownerEmail) !== email) {
      throw new Error('You do not have permission to edit this card.');
    }

    const cardIdNum = Number(existing.id);
    const serialId = String(existing.serial_id);
    const rawUpiId = normalizeUpiId(body.upi_id);
    if (body.upi_id !== undefined && rawUpiId && !isValidUpiId(rawUpiId)) {
      throw new Error('Enter a valid UPI ID (e.g. merchant@okaxis or 9876543210@ybl).');
    }
    const rawPayPhone = normalizePayPhone(body.pay_phone);
    if (body.pay_phone !== undefined && rawPayPhone && !isValidPayPhone(rawPayPhone)) {
      throw new Error('Enter a valid Business Pay Number (7 to 15 digits).');
    }
    const rawAccNo = normalizeBankAccountNumber(body.bank_account_number);
    if (body.bank_account_number !== undefined && rawAccNo && !isValidBankAccountNumber(rawAccNo)) {
      throw new Error('Enter a valid Bank Account Number (6 to 34 letters/digits).');
    }
    const rawIfsc = normalizeIfscCode(body.bank_ifsc_code);
    if (body.bank_ifsc_code !== undefined && rawIfsc && !isValidIfscCode(rawIfsc)) {
      throw new Error('Enter a valid 11-character IFSC Code (e.g. SBIN0001234).');
    }
    const payload = buildOwnerCardUpdatePayload(body, existing);
    const sanitizedDests = Array.isArray(body.destinations)
      ? sanitizeOwnerDestinations(body.destinations)
          .slice(0, 30)
          .map((d, idx) => ({
            id: idx + 1,
            qr_card_id: cardIdNum,
            platform_name: clampStr(d.platform_name, 80),
            custom_label: clampStr(d.custom_label, 120),
            url: clampStr(d.url, 1000),
            custom_icon: clampStr(d.custom_icon, 40),
            display_order: idx + 1,
            is_active: d.is_active ? 1 : 0,
          }))
      : (Array.isArray(existing.destinations) ? existing.destinations : []);

    const ownerUpdateFields: Record<string, unknown> = {
      headline: clampStr(payload.headline, 240),
      subheadline: clampStr(payload.subheadline, 360),
      landing_title: clampStr(payload.landing_title, 240),
      landing_description: clampStr(payload.landing_description, 2000),
      google_review_url: clampStr(payload.google_review_url, 1000),
      website_url: clampStr(payload.website_url, 1000),
      phone: clampStr(payload.phone, 60),
      whatsapp: clampStr(payload.whatsapp, 60),
      email: clampStr(payload.email, 200),
      address: clampStr(payload.address, 400),
      logo_url: normalizeMediaField(payload.logo_url, 'Logo image'),
      cover_image_url: normalizeMediaField(payload.cover_image_url, 'Background image'),
      upi_id: clampStr(payload.upi_id, 120),
      pay_phone: clampStr(payload.pay_phone, 32),
      bank_account_number: clampStr(payload.bank_account_number, 40),
      bank_ifsc_code: clampStr(payload.bank_ifsc_code, 20),
      upi_payee_name: clampStr(payload.upi_payee_name, 120),
      upi_amount: clampStr(payload.upi_amount, 20),
      upi_note: clampStr(payload.upi_note, 120),
      destinations: sanitizedDests,
      updatedAt: serverTimestamp(),
    };

    const pubRef = doc(db, 'public_cards', serialId);
    const pubSnap = await withOnlineRetry(() => getDocFromServer(pubRef)).catch((err) =>
      handleFirestoreError(err, OperationType.GET, `public_cards/${serialId}`)
    );
    const ownerCardPatch = omitUnsetEmptyOptionalKeys(ownerUpdateFields, existing);
    const ownerPubPatch = omitUnsetEmptyOptionalKeys(ownerUpdateFields, pubSnap.exists() ? pubSnap.data() : null);
    try {
      await updateDoc(cardRef, ownerCardPatch);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `cards/${cardIdStr}`);
    }
    if (pubSnap.exists()) {
      try {
        await updateDoc(pubRef, ownerPubPatch);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `public_cards/${serialId}`);
      }
    }

    const updatedSnap = await getDoc(cardRef);
    const updatedCard = mapCardDoc(updatedSnap.data() || existing);
    return { card: updatedCard, destinations: updatedCard.destinations || [] } as T;
  }

  // ==================== ADMIN AUTH / SETTINGS / TEMPLATES ====================
  if (pathname === '/api/admin/settings' && method === 'GET') {
    await ensureSystemBootstrap();
    let snap;
    try {
      snap = await getDoc(doc(db, 'platform_settings', 'config'));
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, 'platform_settings/config');
    }
    const d = snap.data() || {};
    const settings: PlatformSettings = {
      platform_name: String(d.platform_name || 'RaxQR Studio'),
      logo_url: String(d.logo_url || ''),
      admin_email: String(d.admin_email || ''),
      contact_phone: String(d.contact_phone || ''),
      contact_address: String(d.contact_address || ''),
      timezone: String(d.timezone || 'Asia/Kolkata'),
      default_language: String(d.default_language || 'en'),
      serial_prefix: String(d.serial_prefix || 'RAX'),
      default_qr_status: (d.default_qr_status || 'active') as CardStatus,
      default_qr_format: normalizePrintFormat(d.default_qr_format, '4.72x4.72'),
      qr_error_correction: (['L', 'M', 'Q', 'H'].includes(String(d.qr_error_correction)) ? d.qr_error_correction : 'H') as 'L' | 'M' | 'Q' | 'H',
      default_qr_size: Number(d.default_qr_size ?? 320),
      default_template_id: d.default_template_id != null ? Number(d.default_template_id) : 1,
      print_margin_inches: Number(d.print_margin_inches ?? 0.25),
      export_dpi: Number(d.export_dpi ?? 300),
      scan_tracking_enabled: d.scan_tracking_enabled !== false,
      unique_visitor_tracking_enabled: d.unique_visitor_tracking_enabled !== false,
      analytics_retention_days: Number(d.analytics_retention_days ?? 365),
    };
    return { settings } as T;
  }

  if (pathname === '/api/admin/settings' && method === 'PUT') {
    const incoming = (body.settings && typeof body.settings === 'object' ? body.settings : body) as Record<string, unknown>;
    const adminEmails = await getActiveAdminEmails();
    const prefix = (String(incoming.serial_prefix || 'RAX').trim().toUpperCase().replace(/[^A-Z0-9]/g, '') || 'RAX').slice(0, 12);
    const nextSettings = {
      platform_name: clampStr(incoming.platform_name || 'RaxQR Studio', 120) || 'RaxQR Studio',
      logo_url: normalizeMediaField(incoming.logo_url),
      admin_email: clampStr(incoming.admin_email || '', 200),
      contact_phone: clampStr(incoming.contact_phone || '', 60),
      contact_address: clampStr(incoming.contact_address || '', 300),
      timezone: clampStr(incoming.timezone || 'Asia/Kolkata', 80),
      default_language: clampStr(incoming.default_language || 'en', 16),
      serial_prefix: prefix,
      default_qr_status: ['active', 'inactive', 'draft', 'assigned', 'unassigned', 'archived'].includes(String(incoming.default_qr_status))
        ? String(incoming.default_qr_status)
        : 'active',
      default_qr_format: normalizePrintFormat(incoming.default_qr_format, '4.72x4.72'),
      qr_error_correction: ['L', 'M', 'Q', 'H'].includes(String(incoming.qr_error_correction))
        ? String(incoming.qr_error_correction)
        : 'H',
      default_qr_size: Number(incoming.default_qr_size ?? 320),
      default_template_id: incoming.default_template_id ? Number(incoming.default_template_id) : 1,
      print_margin_inches: Number(incoming.print_margin_inches ?? 0.25),
      export_dpi: Number(incoming.export_dpi ?? 300),
      scan_tracking_enabled: Boolean(incoming.scan_tracking_enabled ?? true),
      unique_visitor_tracking_enabled: Boolean(incoming.unique_visitor_tracking_enabled ?? true),
      analytics_retention_days: Number(incoming.analytics_retention_days ?? 365),
      adminEmails,
      updatedAt: serverTimestamp(),
    };

    const batch = writeBatch(db);
    batch.set(doc(db, 'platform_settings', 'config'), nextSettings);
    await addActivityLogToBatch(batch, 'SETTINGS_UPDATED', 'platform_settings', 'config', {}, null, adminEmails);
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'platform_settings/config');
    }
    return { settings: nextSettings } as T;
  }

  if (pathname === '/api/admin/templates' && method === 'GET') {
    await ensureSystemBootstrap();
    let snap;
    try {
      snap = await getDocs(collection(db, 'templates'));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'templates');
    }
    const templates = snap.docs
      .map((d) => mapTemplateDoc(d.data(), d.id))
      .sort((a, b) => (a.price_inr || 0) - (b.price_inr || 0) || a.id - b.id);
    return { templates } as T;
  }

  if (pathname.startsWith('/api/admin/templates/') && method === 'PUT') {
    const idStr = pathname.split('/').pop() || '';
    const tplRef = doc(db, 'templates', idStr);
    let snap;
    try {
      snap = await getDoc(tplRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `templates/${idStr}`);
    }
    if (!snap.exists()) throw new Error('Package template not found.');
    const cur = snap.data();
    const adminEmails = await getActiveAdminEmails();

    const batch = writeBatch(db);
    if (body.is_default) {
      const allSnap = await getDocs(collection(db, 'templates'));
      allSnap.forEach((td) => {
        if (td.id !== idStr && Number(td.data().is_default || 0) === 1) {
          batch.update(td.ref, { is_default: 0, updatedAt: serverTimestamp() });
        }
      });
    }

    batch.update(tplRef, {
      name: clampStr(body.name ?? cur.name, 140),
      description: clampStr(body.description ?? cur.description, 500),
      print_format: normalizePrintFormat(body.print_format ?? cur.print_format, '4.72x4.72'),
      background_image_url:
        body.background_image_url !== undefined
          ? normalizeMediaField(body.background_image_url)
          : String(cur.background_image_url || ''),
      config:
        body.config && typeof body.config === 'object'
          ? (body.config as Record<string, unknown>)
          : cur.config || {},
      is_default: body.is_default !== undefined ? (body.is_default ? 1 : 0) : Number(cur.is_default ?? 0),
      adminEmails,
      updatedAt: serverTimestamp(),
    });
    await addActivityLogToBatch(batch, 'TEMPLATE_UPDATED', 'qr_template', idStr, {}, null, adminEmails);
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `templates/${idStr}`);
    }
    const updatedSnap = await getDoc(tplRef);
    return { template: mapTemplateDoc(updatedSnap.data() || cur, idStr) } as T;
  }

  if (pathname === '/api/admin/users' && method === 'GET') {
    const [adminsSnap, invitesSnap] = await Promise.all([
      getDocs(collection(db, 'admins')).catch((err) => handleFirestoreError(err, OperationType.LIST, 'admins')),
      getDocs(collection(db, 'admin_invites')).catch(() => null),
    ]);
    const seenEmails = new Set<string>();
    const users: AdminUser[] = [];
    let idx = 1;
    adminsSnap.forEach((d) => {
      const a = d.data();
      const email = safeEmail(a.email);
      seenEmails.add(email);
      users.push({
        id: idx++,
        email,
        name: String(a.name || ''),
        role: (a.role || 'admin') as AdminRole,
        is_active: a.isActive === false ? 0 : 1,
        created_at: tsToIso(a.createdAt),
        updated_at: tsToIso(a.updatedAt),
      });
    });
    invitesSnap?.forEach((d) => {
      const inv = d.data();
      const email = safeEmail(inv.email || d.id);
      if (seenEmails.has(email)) return;
      users.push({
        id: idx++,
        email,
        name: `${String(inv.name || email)} (Invited)`,
        role: (inv.role || 'admin') as AdminRole,
        is_active: inv.isActive === false ? 0 : 1,
        created_at: tsToIso(inv.createdAt),
        updated_at: tsToIso(inv.updatedAt),
      });
    });
    return { users } as T;
  }

  if (pathname === '/api/admin/users' && method === 'POST') {
    const caller = await ensureAdminUserDoc(user);
    if (!caller || caller.role !== 'super_admin') {
      throw new Error('Only a Super Admin can invite administrator accounts.');
    }
    const email = safeEmail(body.email);
    const name = clampStr(body.name, 120);
    const role: AdminRole = ['super_admin', 'admin', 'editor'].includes(String(body.role))
      ? (body.role as AdminRole)
      : 'admin';
    if (!email || !email.includes('@') || !name) {
      throw new Error('Name and valid Google email address are required.');
    }

    const adminEmails = await getActiveAdminEmails();
    const batch = writeBatch(db);
    batch.set(doc(db, 'admin_invites', email), {
      email,
      name,
      role,
      isActive: true,
      invitedByUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await addActivityLogToBatch(batch, 'ADMIN_INVITED', 'admin_invite', email, { role }, null, adminEmails);
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `admin_invites/${email}`);
    }
    return {
      user: {
        id: Date.now(),
        email,
        name,
        role,
        is_active: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    } as T;
  }

  if (pathname.startsWith('/api/admin/users/') && method === 'DELETE') {
    const caller = await ensureAdminUserDoc(user);
    if (!caller || caller.role !== 'super_admin') {
      throw new Error('Only a Super Admin can revoke administrator access.');
    }
    const email = safeEmail(decodeURIComponent(pathname.split('/').pop() || ''));
    if (!email || isBootstrapAdminEmail(email)) {
      throw new Error('Primary bootstrap administrators cannot be removed.');
    }
    const adminEmails = await getActiveAdminEmails();
    const batch = writeBatch(db);
    batch.delete(doc(db, 'admin_invites', email));
    try {
      const matchingAdmins = await getDocs(query(collection(db, 'admins'), where('email', '==', email)));
      matchingAdmins.forEach((d) => {
        if (d.id !== user.uid) {
          batch.delete(d.ref);
        }
      });
    } catch {
      // Proceed with invite deletion even if admin doc query returns empty
    }
    await addActivityLogToBatch(batch, 'ADMIN_REVOKED', 'admin_invite', email, {}, null, adminEmails);
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `admin_invites/${email}`);
    }
    return { ok: true } as T;
  }

  if (pathname === '/api/admin/activity-logs' && method === 'GET') {
    let snap;
    try {
      snap = await getDocs(collection(db, 'activity_logs'));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'activity_logs');
    }
    const logs: CardActivityLog[] = snap.docs
      .map((d) => {
        const l = d.data();
        return {
          id: Number(l.id || d.id),
          admin_user_id: 1,
          admin_name: l.admin_name ? String(l.admin_name) : null,
          admin_email: l.admin_email ? String(l.admin_email) : null,
          qr_card_id: l.qr_card_id != null ? Number(l.qr_card_id) : null,
          action_type: String(l.action_type || ''),
          entity_type: String(l.entity_type || ''),
          entity_id: String(l.entity_id || ''),
          details_json: JSON.stringify(l.details || {}),
          created_at: tsToIso(l.createdAt),
        };
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 100);
    return { logs } as T;
  }

  // ==================== ADMIN CARDS & BULK ====================
  if (pathname === '/api/admin/next-serial' && method === 'GET') {
    const settingsSnap = await getDoc(doc(db, 'platform_settings', 'config')).catch(() => null);
    const prefix = String(settingsSnap?.data()?.serial_prefix || 'RAX');
    const [nextSerial] = await allocateSerialIds(prefix, 1);
    return { nextSerial, prefix } as T;
  }

  if (pathname === '/api/admin/cards' && method === 'GET') {
    const [cardsSnap, custSnap, batchSnap, tplSnap, statsMap] = await Promise.all([
      getDocs(collection(db, 'cards')).catch((err) => handleFirestoreError(err, OperationType.LIST, 'cards')),
      getDocs(collection(db, 'customers')).catch(() => null),
      getDocs(collection(db, 'batches')).catch(() => null),
      getDocs(collection(db, 'templates')).catch(() => null),
      fetchAllStatsMap(),
    ]);

    const custMap = new Map<number, { name: string; email: string; phone: string }>();
    custSnap?.forEach((d) => {
      const c = d.data();
      custMap.set(Number(c.id), {
        name: String(c.name || ''),
        email: String(c.email || ''),
        phone: String(c.phone || ''),
      });
    });

    const batchMap = new Map<number, string>();
    batchSnap?.forEach((d) => {
      const b = d.data();
      batchMap.set(Number(b.id), String(b.batch_name || ''));
    });

    const tplMap = new Map<number, string>();
    tplSnap?.forEach((d) => {
      const t = d.data();
      tplMap.set(Number(t.id || d.id), String(t.name || ''));
    });

    let cards = cardsSnap.docs
      .map((d) => mapCardDoc(d.data()))
      .filter((c) => c.is_deleted === 0)
      .map((c) => {
        const cust = c.customer_id ? custMap.get(c.customer_id) : undefined;
        const st = statsMap.get(c.serial_id);
        return {
          ...c,
          customer_name: cust?.name || null,
          customer_email: cust?.email || null,
          customer_phone: cust?.phone || null,
          batch_name: c.batch_id ? batchMap.get(c.batch_id) || null : null,
          template_name: c.template_id ? tplMap.get(c.template_id) || null : null,
          total_scans: Number(st?.total_scans || 0),
          qr_scans_count: Number(st?.qr_scans_count || 0),
          nfc_taps_count: Number(st?.nfc_taps_count || 0),
          unique_scans: Number(st?.unique_scans || 0),
          last_scan_at: (st?.last_scan_at as string | null) || null,
          total_clicks: Number(st?.total_clicks || 0),
        };
      });

    const search = (searchParams.get('search') || '').trim().toLowerCase();
    const status = searchParams.get('status') || 'all';
    const format = searchParams.get('format') || 'all';
    const dateFrom = (searchParams.get('dateFrom') || '').trim();
    const dateTo = (searchParams.get('dateTo') || '').trim();
    const sort = searchParams.get('sort') || 'newest';
    const includeAll = searchParams.get('includeAll') === '1';

    if (search) {
      cards = cards.filter(
        (c) =>
          c.serial_id.toLowerCase().includes(search) ||
          c.business_name.toLowerCase().includes(search) ||
          c.card_title.toLowerCase().includes(search)
      );
    }
    if (status && status !== 'all') cards = cards.filter((c) => c.status === status);
    if (format && format !== 'all') cards = cards.filter((c) => c.print_format === format);
    if (dateFrom) cards = cards.filter((c) => c.created_at.slice(0, 10) >= dateFrom);
    if (dateTo) cards = cards.filter((c) => c.created_at.slice(0, 10) <= dateTo);

    if (sort === 'oldest') cards.sort((a, b) => a.created_at.localeCompare(b.created_at));
    else if (sort === 'most_scanned') cards.sort((a, b) => (b.total_scans || 0) - (a.total_scans || 0));
    else if (sort === 'least_scanned') cards.sort((a, b) => (a.total_scans || 0) - (b.total_scans || 0));
    else cards.sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id);

    const total = cards.length;
    const page = Math.max(1, Number.parseInt(searchParams.get('page') || '1', 10) || 1);
    const limit = includeAll
      ? 5000
      : Math.min(100, Math.max(5, Number.parseInt(searchParams.get('limit') || '15', 10) || 15));
    const offset = (page - 1) * limit;
    const paged = cards.slice(offset, offset + limit);

    return {
      cards: paged,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    } as T;
  }

  if (pathname === '/api/admin/cards/export-bundle' && method === 'POST') {
    const [cardsSnap, tplSnap] = await Promise.all([
      getDocs(collection(db, 'cards')).catch((err) => handleFirestoreError(err, OperationType.LIST, 'cards')),
      getDocs(collection(db, 'templates')).catch((err) => handleFirestoreError(err, OperationType.LIST, 'templates')),
    ]);
    const idSet = Array.isArray(body.cardIds)
      ? new Set(body.cardIds.map((x) => Number(x)).filter((n) => Number.isFinite(n)))
      : null;

    const cards = cardsSnap.docs
      .map((d) => mapCardDoc(d.data()))
      .filter((c) => c.is_deleted === 0 && (!idSet || idSet.size === 0 || idSet.has(c.id)))
      .sort((a, b) => a.id - b.id);
    const templates = tplSnap.docs.map((d) => mapTemplateDoc(d.data(), d.id));
    return { cards, templates } as T;
  }

  if (pathname === '/api/admin/cards/bulk-action' && method === 'POST') {
    const cardIds = Array.isArray(body.cardIds) ? body.cardIds.map(Number).filter(Number.isFinite) : [];
    const action = String(body.action || '');
    if (cardIds.length === 0) throw new Error('Select at least one QR card.');

    const adminEmails = await getActiveAdminEmails();
    const hospMetaMap = await getHospitalityMetaMap();
    const batch = writeBatch(db);
    let affected = 0;

    for (const cid of cardIds) {
      const cRef = doc(db, 'cards', String(cid));
      const snap = await withOnlineRetry(() => getDocFromServer(cRef));
      if (!snap.exists()) continue;
      const cur = snap.data();
      const serialId = String(cur.serial_id || `RAX-${cid}`);
      const hospMeta = cur.hospitality_business_id ? hospMetaMap.get(Number(cur.hospitality_business_id)) || null : null;

      let nextStatus = String(cur.status);
      let nextDeleted = Number(cur.is_deleted ?? 0);
      let nextDeletedAt: string | null = cur.deleted_at ? String(cur.deleted_at) : null;

      if (action === 'activate') nextStatus = 'active';
      else if (action === 'deactivate') nextStatus = 'inactive';
      else if (action === 'archive') nextStatus = 'archived';
      else if (action === 'delete') {
        nextStatus = 'archived';
        nextDeleted = 1;
        nextDeletedAt = new Date().toISOString();
      }

      if (!hasValidImmutableCardFields(cur)) {
        const healedCard = buildAdminCardUpdatePayload({
          cur,
          body: { status: nextStatus },
          adminEmails,
          updatedAtValue: serverTimestamp(),
          fallbackId: cid,
          fallbackCreatedAt: serverTimestamp(),
        });
        healedCard.is_deleted = nextDeleted;
        healedCard.deleted_at = nextDeletedAt;
        batch.set(cRef, healedCard);
      } else {
        const bulkCardPatch: Record<string, unknown> = {
          status: nextStatus,
          is_deleted: nextDeleted,
          deleted_at: nextDeletedAt,
          adminEmails,
          updatedAt: serverTimestamp(),
        };
        for (const extraKey of getUnknownCardKeys(cur)) {
          bulkCardPatch[extraKey] = deleteField();
        }
        batch.update(cRef, bulkCardPatch);
      }
      const pubRef = doc(db, 'public_cards', serialId);
      const pubSnap = await withOnlineRetry(() => getDocFromServer(pubRef)).catch(() => null);
      if (pubSnap && pubSnap.exists()) {
        const existingPub = pubSnap.data();
        if (!hasValidImmutablePublicCardFields(existingPub)) {
          const sanitizedCard = buildAdminCardUpdatePayload({
            cur,
            body: { status: nextStatus },
            adminEmails,
            updatedAtValue: serverTimestamp(),
            fallbackId: cid,
            fallbackCreatedAt: serverTimestamp(),
          });
          sanitizedCard.is_deleted = nextDeleted;
          batch.set(
            pubRef,
            buildPublicCardPayload(
              sanitizedCard,
              hospMeta,
              true,
              isFirestoreTimestampLike(existingPub.createdAt) ? existingPub.createdAt : undefined
            )
          );
        } else {
          const bulkPubPatch: Record<string, unknown> = {
            status: nextStatus,
            is_deleted: nextDeleted,
            updatedAt: serverTimestamp(),
          };
          for (const extraKey of getUnknownPublicCardKeys(existingPub)) {
            bulkPubPatch[extraKey] = deleteField();
          }
          batch.update(pubRef, bulkPubPatch);
        }
      } else if (shouldCreatePublicCardDoc(pubSnap)) {
        const sanitizedCard = buildAdminCardUpdatePayload({
          cur,
          body: { status: nextStatus },
          adminEmails,
          updatedAtValue: serverTimestamp(),
          fallbackId: cid,
          fallbackCreatedAt: serverTimestamp(),
        });
        sanitizedCard.is_deleted = nextDeleted;
        batch.set(pubRef, buildPublicCardPayload(sanitizedCard, hospMeta, true));
      }
      affected++;
    }

    await addActivityLogToBatch(batch, `BULK_${action.toUpperCase()}`, 'qr_card', cardIds.join(','), { count: affected }, null, adminEmails);
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'cards');
    }
    return { ok: true, affected } as T;
  }

  if (pathname.match(/^\/api\/admin\/cards\/[^/]+$/) && method === 'GET') {
    const idStr = pathname.split('/').pop() || '';
    const cardSnap = await getDoc(doc(db, 'cards', idStr)).catch((err) =>
      handleFirestoreError(err, OperationType.GET, `cards/${idStr}`)
    );
    if (!cardSnap.exists() || Number(cardSnap.data().is_deleted ?? 0) === 1) {
      throw new Error('QR card not found.');
    }
    const card = mapCardDoc(cardSnap.data());

    const [statsMap, assignSnap, scanSnap, custSnap, tplSnap] = await Promise.all([
      fetchAllStatsMap(),
      getDocs(query(collection(db, 'card_assignments'), where('qr_card_id', '==', card.id))).catch(() => null),
      getDocs(query(collection(db, 'public_scan_events'), where('serial_id', '==', card.serial_id))).catch(() => null),
      getDocs(collection(db, 'customers')).catch(() => null),
      getDocs(collection(db, 'templates')).catch(() => null),
    ]);

    const st = statsMap.get(card.serial_id);
    if (st) {
      card.total_scans = Number(st.total_scans || 0);
      card.qr_scans_count = Number(st.qr_scans_count || 0);
      card.nfc_taps_count = Number(st.nfc_taps_count || 0);
      card.unique_scans = Number(st.unique_scans || 0);
      card.last_scan_at = (st.last_scan_at as string | null) || null;
      card.total_clicks = Number(st.total_clicks || 0);
    }

    const destClicksMap = st?.destClicks as Map<number, number> | undefined;
    const destinations = (card.destinations || []).map((d) => ({
      ...d,
      clicks_count: destClicksMap?.get(d.id) || 0,
    }));

    if (card.customer_id && custSnap) {
      const custDoc = custSnap.docs.find((c) => Number(c.data().id) === card.customer_id);
      if (custDoc) {
        const cd = custDoc.data();
        card.customer_name = String(cd.name || '');
        card.customer_email = String(cd.email || '');
        card.customer_phone = String(cd.phone || '');
      }
    }
    if (card.template_id && tplSnap) {
      const tplDoc = tplSnap.docs.find((t) => Number(t.data().id || t.id) === card.template_id);
      if (tplDoc) card.template_name = String(tplDoc.data().name || '');
    }

    const assignments: CardAssignment[] = (assignSnap?.docs || [])
      .map((d) => {
        const a = d.data();
        return {
          id: Number(a.id),
          qr_card_id: Number(a.qr_card_id),
          customer_id: Number(a.customer_id),
          serial_id: String(a.serial_id || card.serial_id),
          business_name: String(a.business_name || card.business_name),
          customer_name: String(a.customer_name || ''),
          customer_email: String(a.customer_email || ''),
          customer_phone: String(a.customer_phone || ''),
          assigned_by: 1,
          assigned_at: String(a.assigned_at || tsToIso(a.createdAt)),
          unassigned_at: a.unassigned_at ? String(a.unassigned_at) : null,
          verification_status: (a.verification_status || 'verified') as VerificationStatus,
          activation_status: (a.activation_status || 'active') as 'active' | 'inactive',
          notes: String(a.notes || ''),
        };
      })
      .sort((a, b) => b.assigned_at.localeCompare(a.assigned_at));

    const recentScans: QrScan[] = (scanSnap?.docs || [])
      .map((d, idx) => {
        const s = d.data();
        return {
          id: idx + 1,
          qr_card_id: card.id,
          serial_id: String(s.serial_id || card.serial_id),
          business_name: String(s.business_name || card.business_name),
          scanned_at: String(s.scanned_at || tsToIso(s.createdAt)),
          device_type: String(s.device_type || 'Mobile'),
          os: String(s.os || 'Unknown'),
          browser: String(s.browser || 'Browser'),
          referrer: String(s.referrer || 'qr-direct'),
          country: '',
          city: '',
          visitor_hash: String(s.visitor_hash || ''),
          is_unique_visitor: Number(s.is_unique_visitor ?? 1),
          scan_source: s.scan_source === 'nfc' ? 'nfc' : 'qr',
        } as QrScan;
      })
      .sort((a, b) => b.scanned_at.localeCompare(a.scanned_at))
      .slice(0, 25);

    return { card, destinations, assignments, recentScans } as T;
  }

  if (pathname === '/api/admin/cards' && method === 'POST') {
    const businessName = clampStr(body.business_name, 180);
    const cardTitle = clampStr(body.card_title, 180);
    if (!businessName || !cardTitle) {
      throw new Error('Business Name and Card Title are required.');
    }

    const adminEmails = await getActiveAdminEmails();
    const settingsSnap = await getDoc(doc(db, 'platform_settings', 'config')).catch(() => null);
    const prefix = String(settingsSnap?.data()?.serial_prefix || 'RAX');

    let serialId = safeIdStr(String(body.serial_id || '').toUpperCase(), '');
    if (!serialId) {
      serialId = (await allocateSerialIds(prefix, 1))[0];
    } else {
      const dupSnap = await getDoc(doc(db, 'public_cards', serialId)).catch(() => null);
      if (dupSnap && dupSnap.exists()) {
        throw new Error(`Serial ID ${serialId} already exists.`);
      }
    }

    const ownerEmail = safeEmail(body.owner_email);
    if (ownerEmail && !ownerEmail.includes('@')) {
      throw new Error('Enter a valid Business Owner email address.');
    }

    const planTier = normalizePlanTier(body.plan_tier);
    const printFormat = normalizePrintFormat(body.print_format, '4.72x4.72');
    const cardId = nextNumericId();
    const cardUuid = safeIdStr(crypto.randomUUID());
    const destinations = sanitizeDestinationsInput(body.destinations, cardId);

    const rawUpiId = normalizeUpiId(body.upi_id);
    if (rawUpiId && !isValidUpiId(rawUpiId)) {
      throw new Error('Enter a valid UPI ID (e.g. merchant@okaxis or 9876543210@ybl).');
    }
    const rawPayPhone = normalizePayPhone(body.pay_phone);
    if (rawPayPhone && !isValidPayPhone(rawPayPhone)) {
      throw new Error('Enter a valid Business Pay Number (7 to 15 digits).');
    }
    const rawAccNo = normalizeBankAccountNumber(body.bank_account_number);
    if (rawAccNo && !isValidBankAccountNumber(rawAccNo)) {
      throw new Error('Enter a valid Bank Account Number (6 to 34 letters/digits).');
    }
    const rawIfsc = normalizeIfscCode(body.bank_ifsc_code);
    if (rawIfsc && !isValidIfscCode(rawIfsc)) {
      throw new Error('Enter a valid 11-character IFSC Code (e.g. SBIN0001234).');
    }

    const cardDocData: Record<string, unknown> = {
      id: cardId,
      card_uuid: cardUuid,
      serial_id: serialId,
      batch_id: null,
      template_id: body.template_id ? Number(body.template_id) : 1,
      customer_id: null,
      hospitality_business_id: null,
      plan_tier: planTier,
      business_name: businessName,
      card_title: cardTitle,
      card_description: clampStr(body.card_description, 800),
      headline: clampStr(body.headline, 240),
      subheadline: clampStr(body.subheadline, 360),
      landing_title: clampStr(body.landing_title || businessName, 240),
      landing_description: clampStr(body.landing_description, 2000),
      google_review_url: normalizeUrlField(body.google_review_url, 1000, 'Google Review URL'),
      website_url: normalizeUrlField(body.website_url, 1000, 'Business Website URL'),
      phone: clampStr(body.phone, 60),
      whatsapp: clampStr(body.whatsapp, 60),
      email: clampStr(body.email, 200),
      address: clampStr(body.address, 400),
      logo_url: normalizeMediaField(body.logo_url, 'Logo image'),
      cover_image_url: normalizeMediaField(body.cover_image_url, 'Cover image'),
      upi_id: rawUpiId,
      pay_phone: rawPayPhone,
      bank_account_number: rawAccNo,
      bank_ifsc_code: rawIfsc,
      upi_payee_name: clampStr(body.upi_payee_name, 120),
      upi_amount: normalizeUpiAmount(body.upi_amount),
      upi_note: sanitizeUpiNote(body.upi_note),
      custom_card_artwork_url: normalizeMediaField(body.custom_card_artwork_url, 'Custom card artwork'),
      custom_card_config: parseCustomConfigMap(body),
      custom_design_notes: clampStr(body.custom_design_notes, 1000),
      print_format: printFormat,
      serial_id_color: clampStr(normalizeHexColor(String(body.serial_id_color || '')) || '', 32),
      nfc_enabled: body.nfc_enabled === false || body.nfc_enabled === 0 ? 0 : 1,
      nfc_tag_uid: clampStr(body.nfc_tag_uid, 128),
      status: ['active', 'inactive', 'draft', 'assigned', 'unassigned', 'archived'].includes(String(body.status))
        ? String(body.status)
        : 'active',
      verification_status: 'unverified',
      is_deleted: 0,
      deleted_at: null,
      ownerEmail,
      ownerName: clampStr(body.owner_name || (ownerEmail ? businessName : ''), 120),
      ownerBusinessName: ownerEmail ? businessName : '',
      destinations,
      adminEmails,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const cleanCreateCard = omitUnsetEmptyOptionalKeys(cardDocData, null);
    const cleanCreatePub = omitUnsetEmptyOptionalKeys(buildPublicCardPayload(cardDocData, null, true), null);
    const batch = writeBatch(db);
    batch.set(doc(db, 'cards', String(cardId)), cleanCreateCard);
    batch.set(doc(db, 'public_cards', serialId), cleanCreatePub);
    batch.set(doc(db, 'public_card_stats', serialId), buildInitialCardStatsPayload(cardId, serialId));
    await addActivityLogToBatch(batch, 'CARD_CREATED', 'qr_card', serialId, { businessName, cardTitle, planTier }, cardId, adminEmails);

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `cards/${cardId}`);
    }

    const createdSnap = await getDoc(doc(db, 'cards', String(cardId)));
    return { card: mapCardDoc(createdSnap.data() || cardDocData) } as T;
  }

  if (pathname.match(/^\/api\/admin\/cards\/[^/]+$/) && method === 'PUT') {
    const idStr = pathname.split('/').pop() || '';
    const cardRef = doc(db, 'cards', idStr);
    const snap = await withOnlineRetry(() => getDocFromServer(cardRef)).catch((err) =>
      handleFirestoreError(err, OperationType.GET, `cards/${idStr}`)
    );
    if (!snap.exists() || Number(snap.data().is_deleted ?? 0) === 1) {
      throw new Error('QR card not found.');
    }

    const cur = snap.data();
    const cardId = nullableFiniteNumber(cur.id) ?? nullableFiniteNumber(idStr) ?? Date.now() * 1000;
    const serialId = clampStr(cur.serial_id, 64) || `RAX-${cardId}`;
    const adminEmails = await getActiveAdminEmails();
    const pubRef = doc(db, 'public_cards', serialId);
    const [hospMetaMap, pubSnap] = await Promise.all([
      getHospitalityMetaMap(),
      withOnlineRetry(() => getDocFromServer(pubRef)).catch((err) =>
        handleFirestoreError(err, OperationType.GET, `public_cards/${serialId}`)
      ),
    ]);
    const existingPub = pubSnap.exists() ? pubSnap.data() : null;
    const hospIdNum = typeof cur.hospitality_business_id === 'number' && Number.isFinite(cur.hospitality_business_id)
      ? cur.hospitality_business_id
      : null;
    const hospMetaFromDb = hospIdNum ? hospMetaMap.get(hospIdNum) || null : null;
    const hospMeta =
      hospMetaFromDb ||
      (hospIdNum && existingPub && existingPub.hospitality_slug
        ? {
            id: hospIdNum,
            slug: String(existingPub.hospitality_slug || ''),
            name: String(existingPub.hospitality_name || ''),
            category: String(existingPub.hospitality_category || 'restobar'),
            menu_title: String(existingPub.hospitality_menu_title || ''),
            opening_hours: String(existingPub.hospitality_opening_hours || ''),
          }
        : null);

    const updatedData = buildAdminCardUpdatePayload({
      cur,
      body,
      adminEmails,
      updatedAtValue: serverTimestamp(),
      fallbackId: Number(idStr),
      fallbackCreatedAt: serverTimestamp(),
    });

    const nextPlanTier = normalizePlanTier(updatedData.plan_tier);
    const nextStatus = String(updatedData.status || 'active');

    let publicMenuExists = false;
    if (hospMeta && hospMeta.slug) {
      const menuSnap = await withOnlineRetry(() => getDocFromServer(doc(db, 'public_menus', hospMeta.slug))).catch(() => null);
      publicMenuExists = Boolean(menuSnap && menuSnap.exists());
    }

    const canPatchCard = hasValidImmutableCardFields(cur);
    try {
      if (canPatchCard) {
        const cardPatch = omitUnsetEmptyOptionalKeys(omitImmutableCardFields(updatedData), cur);
        for (const extraKey of getUnknownCardKeys(cur)) {
          cardPatch[extraKey] = deleteField();
        }
        await updateDoc(cardRef, cardPatch);
      } else {
        await setDoc(cardRef, omitUnsetEmptyOptionalKeys(updatedData, cur));
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `cards/${idStr}`);
    }

    const canPatchPub = pubSnap.exists() && hasValidImmutablePublicCardFields(existingPub);
    try {
      if (canPatchPub) {
        const pubPatch = omitUnsetEmptyOptionalKeys(
          omitImmutablePublicCardFields(buildPublicCardPayload(updatedData, hospMeta, false)),
          existingPub
        );
        for (const extraKey of getUnknownPublicCardKeys(existingPub)) {
          pubPatch[extraKey] = deleteField();
        }
        await updateDoc(pubRef, pubPatch);
      } else {
        const existingPubCreatedAt =
          existingPub && isFirestoreTimestampLike(existingPub.createdAt)
            ? existingPub.createdAt
            : undefined;
        await setDoc(
          pubRef,
          omitUnsetEmptyOptionalKeys(
            buildPublicCardPayload(updatedData, hospMeta, true, existingPubCreatedAt),
            existingPub
          )
        );
      }
    } catch (err) {
      handleFirestoreError(
        err,
        pubSnap.exists() ? OperationType.UPDATE : OperationType.CREATE,
        `public_cards/${serialId}`
      );
    }

    if (hospMeta && hospMeta.slug && publicMenuExists) {
      try {
        await updateDoc(doc(db, 'public_menus', hospMeta.slug), {
          linked_card: {
            serial_id: serialId,
            plan_tier: nextPlanTier,
            google_review_url: String(updatedData.google_review_url || ''),
          },
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `public_menus/${hospMeta.slug}`);
      }
    }

    const logId = nextNumericId();
    try {
      await setDoc(doc(db, 'activity_logs', String(logId)), {
        id: logId,
        admin_email: safeEmail(auth.currentUser?.email) || BOOTSTRAP_ADMIN_EMAILS[0],
        admin_name: clampStr(auth.currentUser?.displayName || 'Administrator', 120),
        qr_card_id: cardId,
        action_type: 'CARD_UPDATED',
        entity_type: 'qr_card',
        entity_id: clampStr(serialId, 128),
        details: { status: nextStatus, planTier: nextPlanTier },
        adminEmails,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `activity_logs/${logId}`);
    }

    const afterSnap = await getDoc(cardRef);
    return { card: mapCardDoc(afterSnap.data() || updatedData) } as T;
  }

  if (pathname.match(/^\/api\/admin\/cards\/[^/]+$/) && method === 'DELETE') {
    const idStr = pathname.split('/').pop() || '';
    const cardRef = doc(db, 'cards', idStr);
    const snap = await withOnlineRetry(() => getDocFromServer(cardRef)).catch((err) =>
      handleFirestoreError(err, OperationType.GET, `cards/${idStr}`)
    );
    if (!snap.exists()) throw new Error('Card not found.');
    const cur = snap.data();
    const serialId = String(cur.serial_id);
    const adminEmails = await getActiveAdminEmails();

    const batch = writeBatch(db);
    batch.update(cardRef, {
      is_deleted: 1,
      deleted_at: new Date().toISOString(),
      status: 'archived',
      adminEmails,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'public_cards', serialId), {
      is_deleted: 1,
      status: 'archived',
      updatedAt: serverTimestamp(),
    });
    await addActivityLogToBatch(batch, 'CARD_DELETED', 'qr_card', serialId, {}, Number(cur.id), adminEmails);

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `cards/${idStr}`);
    }
    return { ok: true } as T;
  }

  if (pathname === '/api/admin/bulk-generate' && method === 'POST') {
    const quantity = Number.parseInt(String(body.quantity || '0'), 10);
    const businessName = clampStr(body.businessName, 180);
    const batchName = clampStr(body.batchName, 180);
    const batchTitle = clampStr(body.batchTitle || batchName, 180);
    if (!Number.isFinite(quantity) || quantity < 1 || quantity > 2000) {
      throw new Error('Quantity must be between 1 and 2,000 cards per batch.');
    }
    if (!businessName || !batchName) {
      throw new Error('Business Name and Batch Name are required.');
    }

    const adminEmails = await getActiveAdminEmails();
    const settingsSnap = await getDoc(doc(db, 'platform_settings', 'config')).catch(() => null);
    const prefix =
      (String(body.prefix || settingsSnap?.data()?.serial_prefix || 'RAX')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '') || 'RAX').slice(0, 12);
    const planTier = normalizePlanTier(body.planTier);
    const printFormat = normalizePrintFormat(body.printFormat, '4.72x4.72');
    const nfcEnabled = body.nfcEnabled === false || body.nfcEnabled === 0 ? 0 : 1;
    const batchId = nextNumericId();
    const serialIds = await allocateSerialIds(prefix, quantity);

    const safeGoogle = normalizeUrlField(body.googleReviewUrl, 1000);
    const safeWebsite = normalizeUrlField(body.websiteUrl, 1000);
    const batchSerialColor = clampStr(normalizeHexColor(String(body.serialIdColor || '')) || '', 32);
    const cardStatus: CardStatus = body.initialStatus === 'unassigned' ? 'unassigned' : 'active';
    const customArtworkUrl = normalizeMediaField(body.customCardArtworkUrl);
    const customConfig = parseCustomConfigMap(body);
    const customDesignNotes = clampStr(body.customDesignNotes, 1000);

    const batchDocData = {
      id: batchId,
      batch_name: batchName,
      batch_title: batchTitle,
      business_name: businessName,
      prefix,
      quantity,
      template_id: body.templateId ? Number(body.templateId) : 1,
      plan_tier: planTier,
      print_format: printFormat,
      nfc_enabled: nfcEnabled,
      created_by_email: safeEmail(user.email),
      adminEmails,
      createdAt: serverTimestamp(),
    };

    const createdCards: QrCard[] = [];
    // Chunk 140 cards per WriteBatch (140 * 3 docs = 420 writes < 500 Firestore batch limit)
    const CHUNK_SIZE = 140;
    for (let start = 0; start < serialIds.length; start += CHUNK_SIZE) {
      const wb = writeBatch(db);
      if (start === 0) {
        wb.set(doc(db, 'batches', String(batchId)), batchDocData);
        await addActivityLogToBatch(
          wb,
          'BULK_GENERATED',
          'qr_batch',
          batchId,
          { batchName, businessName, planTier, quantity, firstSerial: serialIds[0], lastSerial: serialIds[serialIds.length - 1] },
          null,
          adminEmails
        );
      }
      const slice = serialIds.slice(start, start + CHUNK_SIZE);
      slice.forEach((serial, localIdx) => {
        const idx = start + localIdx;
        const cardId = nextNumericId();
        const cardUuid = safeIdStr(crypto.randomUUID());
        const cardTitle = clampStr(batchTitle ? `${batchTitle} #${idx + 1}` : `${batchName} #${idx + 1}`, 180);
        const destinations = sanitizeDestinationsInput(body.defaultLinks, cardId);
        const cardData: Record<string, unknown> = {
          id: cardId,
          card_uuid: cardUuid,
          serial_id: serial,
          batch_id: batchId,
          template_id: body.templateId ? Number(body.templateId) : 1,
          customer_id: null,
          hospitality_business_id: null,
          plan_tier: planTier,
          business_name: businessName,
          card_title: cardTitle,
          card_description: '',
          headline: clampStr(body.headline || 'Scan to Connect', 240),
          subheadline: clampStr(body.subheadline || 'Tap or scan for verified links & reviews', 360),
          landing_title: businessName,
          landing_description: clampStr(body.landingDescription || `Official dynamic QR experience for ${businessName}.`, 2000),
          google_review_url: safeGoogle,
          website_url: safeWebsite,
          phone: '',
          whatsapp: '',
          email: '',
          address: '',
          logo_url: '',
          cover_image_url: '',
          custom_card_artwork_url: customArtworkUrl,
          custom_card_config: customConfig,
          custom_design_notes: customDesignNotes,
          print_format: printFormat,
          serial_id_color: batchSerialColor,
          nfc_enabled: nfcEnabled,
          nfc_tag_uid: '',
          status: cardStatus,
          verification_status: 'unverified',
          is_deleted: 0,
          deleted_at: null,
          ownerEmail: '',
          ownerName: '',
          ownerBusinessName: '',
          destinations,
          adminEmails,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        wb.set(doc(db, 'cards', String(cardId)), cardData);
        wb.set(doc(db, 'public_cards', serial), buildPublicCardPayload(cardData, null, true));
        wb.set(doc(db, 'public_card_stats', serial), buildInitialCardStatsPayload(cardId, serial));
        createdCards.push(mapCardDoc({ ...cardData, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }));
      });

      try {
        await wb.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'cards');
      }
    }

    const batchOut: QrBatch = {
      id: batchId,
      batch_name: batchName,
      batch_title: batchTitle,
      business_name: businessName,
      prefix,
      quantity,
      template_id: body.templateId ? Number(body.templateId) : 1,
      plan_tier: planTier,
      print_format: printFormat,
      nfc_enabled: nfcEnabled,
      created_by: 1,
      created_at: new Date().toISOString(),
    };
    return { batch: batchOut, cards: createdCards } as T;
  }

  if (pathname === '/api/admin/batches' && method === 'GET') {
    const [bSnap, cSnap] = await Promise.all([
      getDocs(collection(db, 'batches')).catch((err) => handleFirestoreError(err, OperationType.LIST, 'batches')),
      getDocs(collection(db, 'cards')).catch(() => null),
    ]);
    const counts = new Map<number, number>();
    cSnap?.forEach((d) => {
      const c = d.data();
      if (c.batch_id != null && Number(c.is_deleted ?? 0) === 0) {
        const bid = Number(c.batch_id);
        counts.set(bid, (counts.get(bid) || 0) + 1);
      }
    });
    const batches = bSnap.docs
      .map((d) => {
        const b = d.data();
        return {
          id: Number(b.id),
          batch_name: String(b.batch_name || ''),
          batch_title: String(b.batch_title || ''),
          business_name: String(b.business_name || ''),
          prefix: String(b.prefix || 'RAX'),
          quantity: Number(b.quantity || 0),
          template_id: b.template_id != null ? Number(b.template_id) : null,
          plan_tier: normalizePlanTier(b.plan_tier),
          print_format: normalizePrintFormat(b.print_format, '4.72x4.72'),
          nfc_enabled: Number(b.nfc_enabled ?? 1),
          created_by: 1,
          created_at: tsToIso(b.createdAt),
          active_card_count: counts.get(Number(b.id)) || 0,
        };
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 50);
    return { batches } as T;
  }

  // ==================== CUSTOMERS & ASSIGNMENTS ====================
  if (pathname === '/api/admin/customers' && method === 'GET') {
    const [custSnap, cardSnap] = await Promise.all([
      getDocs(collection(db, 'customers')).catch((err) => handleFirestoreError(err, OperationType.LIST, 'customers')),
      getDocs(collection(db, 'cards')).catch(() => null),
    ]);
    const countByCust = new Map<number, number>();
    cardSnap?.forEach((d) => {
      const c = d.data();
      if (c.customer_id != null && Number(c.is_deleted ?? 0) === 0) {
        const cid = Number(c.customer_id);
        countByCust.set(cid, (countByCust.get(cid) || 0) + 1);
      }
    });
    const customers: Customer[] = custSnap.docs
      .map((d) => {
        const c = d.data();
        const id = Number(c.id);
        return {
          id,
          name: String(c.name || ''),
          email: String(c.email || ''),
          phone: String(c.phone || ''),
          company: String(c.company || ''),
          notes: String(c.notes || ''),
          assigned_cards_count: countByCust.get(id) || 0,
          created_at: tsToIso(c.createdAt),
          updated_at: tsToIso(c.updatedAt),
        };
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    return { customers } as T;
  }

  if (pathname === '/api/admin/customers' && method === 'POST') {
    const name = clampStr(body.name, 160);
    if (!name) throw new Error('Customer name is required.');
    const adminEmails = await getActiveAdminEmails();
    const id = nextNumericId();
    const custData = {
      id,
      name,
      email: clampStr(body.email, 200),
      phone: clampStr(body.phone, 60),
      company: clampStr(body.company, 180),
      notes: clampStr(body.notes, 1000),
      adminEmails,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const batch = writeBatch(db);
    batch.set(doc(db, 'customers', String(id)), custData);
    await addActivityLogToBatch(batch, 'CUSTOMER_CREATED', 'customer', id, { name }, null, adminEmails);
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `customers/${id}`);
    }
    return {
      customer: {
        ...custData,
        assigned_cards_count: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    } as T;
  }

  if (pathname === '/api/admin/assignments' && method === 'GET') {
    const snap = await getDocs(collection(db, 'card_assignments')).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, 'card_assignments')
    );
    const assignments: CardAssignment[] = snap.docs
      .map((d) => {
        const a = d.data();
        return {
          id: Number(a.id),
          qr_card_id: Number(a.qr_card_id),
          customer_id: Number(a.customer_id),
          serial_id: String(a.serial_id || ''),
          business_name: String(a.business_name || ''),
          customer_name: String(a.customer_name || ''),
          customer_email: String(a.customer_email || ''),
          customer_phone: String(a.customer_phone || ''),
          assigned_by: 1,
          assigned_at: String(a.assigned_at || tsToIso(a.createdAt)),
          unassigned_at: a.unassigned_at ? String(a.unassigned_at) : null,
          verification_status: (a.verification_status || 'verified') as VerificationStatus,
          activation_status: (a.activation_status || 'active') as 'active' | 'inactive',
          notes: String(a.notes || ''),
        };
      })
      .sort((a, b) => b.assigned_at.localeCompare(a.assigned_at))
      .slice(0, 200);
    return { assignments } as T;
  }

  if (pathname === '/api/admin/assignments' && method === 'POST') {
    const qrCardId = Number(body.qrCardId);
    const customerId = Number(body.customerId);
    const [cardSnap, custSnap, prevAssignSnap] = await Promise.all([
      getDoc(doc(db, 'cards', String(qrCardId))),
      getDoc(doc(db, 'customers', String(customerId))),
      getDocs(query(collection(db, 'card_assignments'), where('qr_card_id', '==', qrCardId))).catch(() => null),
    ]);
    if (!cardSnap.exists()) throw new Error('Matching QR card not found.');
    if (!custSnap.exists()) throw new Error('Select a valid customer.');

    const card = cardSnap.data();
    const cust = custSnap.data();
    const adminEmails = await getActiveAdminEmails();
    const verStatus: VerificationStatus = ['unverified', 'pending', 'verified'].includes(String(body.verificationStatus))
      ? (body.verificationStatus as VerificationStatus)
      : 'verified';
    const actStatus: 'active' | 'inactive' = body.activationStatus === 'inactive' ? 'inactive' : 'active';
    const nextCardStatus = actStatus === 'active' ? 'assigned' : 'inactive';
    const assignId = nextNumericId();
    const nowIso = new Date().toISOString();

    const batch = writeBatch(db);
    prevAssignSnap?.forEach((d) => {
      if (!d.data().unassigned_at) {
        batch.update(d.ref, { unassigned_at: nowIso });
      }
    });

    const assignData = {
      id: assignId,
      qr_card_id: qrCardId,
      customer_id: customerId,
      serial_id: String(card.serial_id),
      business_name: clampStr(card.business_name, 180),
      customer_name: clampStr(cust.name, 160),
      customer_email: clampStr(cust.email, 200),
      customer_phone: clampStr(cust.phone, 60),
      assigned_at: nowIso,
      unassigned_at: null,
      verification_status: verStatus,
      activation_status: actStatus,
      notes: clampStr(body.notes, 1000),
      adminEmails,
      createdAt: serverTimestamp(),
    };
    batch.set(doc(db, 'card_assignments', String(assignId)), assignData);
    batch.update(cardSnap.ref, {
      customer_id: customerId,
      verification_status: verStatus,
      status: nextCardStatus,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'public_cards', String(card.serial_id)), {
      status: nextCardStatus,
      updatedAt: serverTimestamp(),
    });
    await addActivityLogToBatch(batch, 'CARD_ASSIGNED', 'qr_card', String(card.serial_id), { customerId, verStatus }, qrCardId, adminEmails);

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'card_assignments');
    }
    return { assignment: assignData } as T;
  }

  if (pathname.match(/^\/api\/admin\/assignments\/[^/]+\/verify$/) && method === 'PATCH') {
    const idStr = pathname.split('/')[4];
    const assignRef = doc(db, 'card_assignments', idStr);
    const snap = await getDoc(assignRef);
    if (!snap.exists()) throw new Error('Assignment not found.');
    const a = snap.data();
    const verStatus: VerificationStatus = ['unverified', 'pending', 'verified'].includes(String(body.verification_status))
      ? (body.verification_status as VerificationStatus)
      : 'verified';
    const actStatus: 'active' | 'inactive' = body.activation_status === 'inactive' ? 'inactive' : 'active';
    const nextCardStatus = actStatus === 'active' ? 'assigned' : 'inactive';

    const batch = writeBatch(db);
    batch.update(assignRef, { verification_status: verStatus, activation_status: actStatus });
    batch.update(doc(db, 'cards', String(a.qr_card_id)), {
      verification_status: verStatus,
      status: nextCardStatus,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'public_cards', String(a.serial_id)), {
      status: nextCardStatus,
      updatedAt: serverTimestamp(),
    });
    await addActivityLogToBatch(batch, 'CARD_VERIFIED', 'card_assignment', idStr, { verStatus, actStatus }, Number(a.qr_card_id));
    await batch.commit();
    return { ok: true } as T;
  }

  if (pathname.match(/^\/api\/admin\/assignments\/[^/]+\/unassign$/) && method === 'POST') {
    const idStr = pathname.split('/')[4];
    const assignRef = doc(db, 'card_assignments', idStr);
    const snap = await getDoc(assignRef);
    if (!snap.exists()) throw new Error('Assignment record not found.');
    const a = snap.data();

    const batch = writeBatch(db);
    batch.update(assignRef, { unassigned_at: new Date().toISOString() });
    batch.update(doc(db, 'cards', String(a.qr_card_id)), {
      customer_id: null,
      status: 'unassigned',
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'public_cards', String(a.serial_id)), {
      status: 'unassigned',
      updatedAt: serverTimestamp(),
    });
    await addActivityLogToBatch(batch, 'CARD_UNASSIGNED', 'card_assignment', idStr, {}, Number(a.qr_card_id));
    await batch.commit();
    return { ok: true } as T;
  }

  // ==================== ANALYTICS & SCANS ====================
  if (pathname === '/api/admin/analytics' && method === 'GET') {
    const [cardsSnap, scanSnap, clickSnap] = await Promise.all([
      getDocs(collection(db, 'cards')).catch((err) => handleFirestoreError(err, OperationType.LIST, 'cards')),
      getDocs(collection(db, 'public_scan_events')).catch(() => null),
      getDocs(collection(db, 'public_click_events')).catch(() => null),
    ]);

    const range = searchParams.get('range') || '30d';
    const now = new Date();
    let startDate: Date;
    let endDate = new Date(now.getTime() + 86400_000);
    if (range === 'today') {
      startDate = new Date(now.toISOString().slice(0, 10) + 'T00:00:00.000Z');
    } else if (range === '7d') {
      startDate = new Date(now.getTime() - 7 * 86400_000);
    } else if (range === '90d') {
      startDate = new Date(now.getTime() - 90 * 86400_000);
    } else if (range === 'custom' && searchParams.get('start') && searchParams.get('end')) {
      startDate = new Date(String(searchParams.get('start')) + 'T00:00:00.000Z');
      endDate = new Date(String(searchParams.get('end')) + 'T23:59:59.999Z');
    } else {
      startDate = new Date(now.getTime() - 30 * 86400_000);
    }
    const startIso = startDate.toISOString();
    const endIso = endDate.toISOString();

    const cards = cardsSnap.docs.map((d) => mapCardDoc(d.data())).filter((c) => c.is_deleted === 0);
    const activeCards = cards.filter((c) => c.status === 'active').length;
    const inactiveCards = cards.filter((c) => c.status === 'inactive').length;
    const bulkGeneratedCards = cards.filter((c) => c.batch_id != null).length;
    const assignedCards = cards.filter((c) => c.customer_id != null || c.status === 'assigned').length;
    const unassignedCards = cards.filter((c) => c.customer_id == null && c.status !== 'assigned').length;

    let recordedScans = 0;
    let qrScans = 0;
    let nfcTaps = 0;
    const uniqPairs = new Set<string>();
    const dailyMap = new Map<string, { scans: number; uniqueScans: number; clicks: number }>();
    const weeklyMap = new Map<string, { scans: number; clicks: number }>();
    const monthlyMap = new Map<string, { scans: number; clicks: number }>();
    const deviceMap = new Map<string, number>();
    const browserMap = new Map<string, number>();
    const cardAgg = new Map<number, { scans: number; visitors: Set<string>; clicks: number }>();

    const weekKey = (iso: string) => {
      const dt = new Date(iso);
      const start = new Date(dt.getUTCFullYear(), 0, 1);
      const w = Math.floor((dt.getTime() - start.getTime()) / (7 * 86400_000)) + 1;
      return `${dt.getUTCFullYear()}-W${String(w).padStart(2, '0')}`;
    };

    scanSnap?.forEach((d) => {
      const s = d.data();
      const ts = String(s.scanned_at || '');
      if (ts < startIso || ts > endIso) return;
      recordedScans += 1;
      if (s.scan_source === 'nfc') nfcTaps += 1;
      else qrScans += 1;
      const cid = Number(s.qr_card_id);
      const vh = String(s.visitor_hash || '');
      if (vh) uniqPairs.add(`${cid}:${vh}`);

      const day = ts.slice(0, 10);
      const dm = dailyMap.get(day) || { scans: 0, uniqueScans: 0, clicks: 0 };
      dm.scans += 1;
      if (Number(s.is_unique_visitor ?? 0) === 1) dm.uniqueScans += 1;
      dailyMap.set(day, dm);

      const wk = weekKey(ts);
      const wm = weeklyMap.get(wk) || { scans: 0, clicks: 0 };
      wm.scans += 1;
      weeklyMap.set(wk, wm);

      const mo = ts.slice(0, 7);
      const mm = monthlyMap.get(mo) || { scans: 0, clicks: 0 };
      mm.scans += 1;
      monthlyMap.set(mo, mm);

      const dev = String(s.device_type || 'Mobile');
      deviceMap.set(dev, (deviceMap.get(dev) || 0) + 1);
      const br = String(s.browser || 'Browser');
      browserMap.set(br, (browserMap.get(br) || 0) + 1);

      const ca = cardAgg.get(cid) || { scans: 0, visitors: new Set(), clicks: 0 };
      ca.scans += 1;
      if (vh) ca.visitors.add(vh);
      cardAgg.set(cid, ca);
    });

    let destinationClicks = 0;
    const platClicks = new Map<string, number>();
    clickSnap?.forEach((d) => {
      const c = d.data();
      const ts = String(c.clicked_at || '');
      if (ts < startIso || ts > endIso) return;
      destinationClicks += 1;
      const day = ts.slice(0, 10);
      const dm = dailyMap.get(day) || { scans: 0, uniqueScans: 0, clicks: 0 };
      dm.clicks += 1;
      dailyMap.set(day, dm);

      const wk = weekKey(ts);
      const wm = weeklyMap.get(wk) || { scans: 0, clicks: 0 };
      wm.clicks += 1;
      weeklyMap.set(wk, wm);

      const mo = ts.slice(0, 7);
      const mm = monthlyMap.get(mo) || { scans: 0, clicks: 0 };
      mm.clicks += 1;
      monthlyMap.set(mo, mm);

      const plat = String(c.platform_name || 'Custom URL');
      platClicks.set(plat, (platClicks.get(plat) || 0) + 1);

      const cid = Number(c.qr_card_id);
      const ca = cardAgg.get(cid) || { scans: 0, visitors: new Set(), clicks: 0 };
      ca.clicks += 1;
      cardAgg.set(cid, ca);
    });

    const topCards = cards
      .map((c) => {
        const agg = cardAgg.get(c.id);
        return {
          id: c.id,
          serial_id: c.serial_id,
          business_name: c.business_name,
          card_title: c.card_title,
          scans: agg?.scans || 0,
          unique_scans: agg?.visitors.size || 0,
          clicks: agg?.clicks || 0,
        };
      })
      .sort((a, b) => b.scans - a.scans || b.clicks - a.clicks)
      .slice(0, 8);

    const bizAgg = new Map<string, { cards: number; scans: number; clicks: number }>();
    cards.forEach((c) => {
      const agg = cardAgg.get(c.id);
      const b = bizAgg.get(c.business_name) || { cards: 0, scans: 0, clicks: 0 };
      b.cards += 1;
      b.scans += agg?.scans || 0;
      b.clicks += agg?.clicks || 0;
      bizAgg.set(c.business_name, b);
    });

    const analytics: DashboardAnalytics = {
      summary: {
        totalCards: cards.length,
        activeCards,
        inactiveCards,
        uniqueCards: cards.length,
        recordedScans,
        qrScans,
        nfcTaps,
        uniqueScans: uniqPairs.size,
        destinationClicks,
        bulkGeneratedCards,
        assignedCards,
        unassignedCards,
      },
      dailyScans: Array.from(dailyMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, v]) => ({ date, ...v })),
      weeklyScans: Array.from(weeklyMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([week, v]) => ({ week, ...v })),
      monthlyScans: Array.from(monthlyMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([month, v]) => ({ month, ...v })),
      topCards,
      topBusinesses: Array.from(bizAgg.entries())
        .map(([business_name, v]) => ({ business_name, ...v }))
        .sort((a, b) => b.scans - a.scans || b.cards - a.cards)
        .slice(0, 8),
      deviceBreakdown: Array.from(deviceMap.entries())
        .map(([name, value]) => ({ name, value }))
        .sort((a, b) => b.value - a.value),
      browserBreakdown: Array.from(browserMap.entries())
        .map(([name, value]) => ({ name, value }))
        .sort((a, b) => b.value - a.value),
      locationBreakdown: [],
      destinationClickBreakdown: Array.from(platClicks.entries())
        .map(([platform_name, clicks]) => ({ platform_name, clicks }))
        .sort((a, b) => b.clicks - a.clicks),
    };
    return analytics as T;
  }

  if (pathname === '/api/admin/scans' && method === 'GET') {
    const snap = await getDocs(collection(db, 'public_scan_events')).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, 'public_scan_events')
    );
    let scans: QrScan[] = snap.docs.map((d, idx) => {
      const s = d.data();
      return {
        id: idx + 1,
        qr_card_id: Number(s.qr_card_id || 0),
        serial_id: String(s.serial_id || ''),
        business_name: String(s.business_name || ''),
        scanned_at: String(s.scanned_at || tsToIso(s.createdAt)),
        device_type: String(s.device_type || 'Mobile'),
        os: String(s.os || 'Unknown'),
        browser: String(s.browser || 'Browser'),
        referrer: String(s.referrer || 'qr-direct'),
        country: '',
        city: '',
        visitor_hash: String(s.visitor_hash || ''),
        is_unique_visitor: Number(s.is_unique_visitor ?? 1),
        scan_source: s.scan_source === 'nfc' ? 'nfc' : 'qr',
      };
    });

    const search = (searchParams.get('search') || '').trim().toLowerCase();
    const device = searchParams.get('device') || 'all';
    const source = searchParams.get('source') || 'all';
    const visitorType = searchParams.get('visitorType') || 'all';
    const sort = searchParams.get('sort') || 'newest';

    if (search) {
      scans = scans.filter(
        (s) =>
          s.serial_id.toLowerCase().includes(search) ||
          s.business_name.toLowerCase().includes(search) ||
          s.browser.toLowerCase().includes(search)
      );
    }
    if (device !== 'all') scans = scans.filter((s) => s.device_type === device);
    if (source === 'nfc') scans = scans.filter((s) => s.scan_source === 'nfc');
    else if (source === 'qr') scans = scans.filter((s) => s.scan_source !== 'nfc');
    if (visitorType === 'new') scans = scans.filter((s) => s.is_unique_visitor === 1);
    else if (visitorType === 'returning') scans = scans.filter((s) => s.is_unique_visitor === 0);

    scans.sort((a, b) =>
      sort === 'oldest' ? a.scanned_at.localeCompare(b.scanned_at) : b.scanned_at.localeCompare(a.scanned_at)
    );

    const total = scans.length;
    const page = Math.max(1, Number.parseInt(searchParams.get('page') || '1', 10) || 1);
    const limit = Math.min(100, Math.max(10, Number.parseInt(searchParams.get('limit') || '20', 10) || 20));
    const offset = (page - 1) * limit;

    return {
      scans: scans.slice(offset, offset + limit),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    } as T;
  }

  // ==================== HOSPITALITY (HOTELS & RESTOBARS) ====================
  if (pathname === '/api/admin/hospitality/businesses' && method === 'GET') {
    const [bizSnap, cardSnap, statsMap] = await Promise.all([
      getDocs(collection(db, 'hospitality_businesses')).catch((err) =>
        handleFirestoreError(err, OperationType.LIST, 'hospitality_businesses')
      ),
      getDocs(collection(db, 'cards')).catch(() => null),
      fetchAllStatsMap(),
    ]);

    const cardsByBiz = new Map<number, { count: number; scans: number }>();
    cardSnap?.forEach((d) => {
      const c = d.data();
      if (c.hospitality_business_id != null && Number(c.is_deleted ?? 0) === 0) {
        const bid = Number(c.hospitality_business_id);
        const cur = cardsByBiz.get(bid) || { count: 0, scans: 0 };
        cur.count += 1;
        cur.scans += Number(statsMap.get(String(c.serial_id))?.total_scans || 0);
        cardsByBiz.set(bid, cur);
      }
    });

    const cat = (searchParams.get('category') || 'all').toLowerCase();
    const search = (searchParams.get('search') || '').trim().toLowerCase();

    let businesses: HospitalityBusiness[] = bizSnap.docs.map((d) => {
      const b = d.data();
      const id = Number(b.id);
      const menuItems = Array.isArray(b.menu_items) ? b.menu_items : [];
      const cardAgg = cardsByBiz.get(id);
      return {
        id,
        slug: String(b.slug || ''),
        name: String(b.name || ''),
        category: (b.category || 'restobar') as HospitalityCategory,
        tagline: String(b.tagline || ''),
        description: String(b.description || ''),
        cuisine_or_specialty: String(b.cuisine_or_specialty || ''),
        address: String(b.address || ''),
        city: String(b.city || ''),
        phone: String(b.phone || ''),
        email: String(b.email || ''),
        website_url: String(b.website_url || ''),
        google_review_url: String(b.google_review_url || ''),
        instagram_url: String(b.instagram_url || ''),
        opening_hours: String(b.opening_hours || ''),
        logo_url: String(b.logo_url || ''),
        cover_image_url: String(b.cover_image_url || ''),
        menu_title: String(b.menu_title || ''),
        menu_subtitle: String(b.menu_subtitle || ''),
        menu_pdf_url: String(b.menu_pdf_url || ''),
        is_active: Number(b.is_active ?? 1),
        created_at: tsToIso(b.createdAt),
        updated_at: tsToIso(b.updatedAt),
        menu_items_count: menuItems.length,
        nfc_cards_count: cardAgg?.count || 0,
        total_scans: cardAgg?.scans || 0,
      };
    });

    if (cat !== 'all') businesses = businesses.filter((b) => b.category === cat);
    if (search) {
      businesses = businesses.filter(
        (b) =>
          b.name.toLowerCase().includes(search) ||
          b.city.toLowerCase().includes(search) ||
          b.cuisine_or_specialty.toLowerCase().includes(search) ||
          b.tagline.toLowerCase().includes(search)
      );
    }
    businesses.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return { businesses } as T;
  }

  if (pathname === '/api/admin/hospitality/businesses' && method === 'POST') {
    const name = clampStr(body.name, 180);
    if (!name) throw new Error('Business name is required.');
    const adminEmails = await getActiveAdminEmails();
    const category: HospitalityCategory = ['restobar', 'restaurant', 'hotel', 'bar', 'lodge'].includes(String(body.category))
      ? (body.category as HospitalityCategory)
      : 'restobar';

    const existingSnap = await getDocs(collection(db, 'hospitality_businesses'));
    const existingSlugs = new Set(existingSnap.docs.map((d) => String(d.data().slug || '')));
    const baseSlug = slugifyBusinessName(name);
    let slug = baseSlug;
    let ctr = 2;
    while (existingSlugs.has(slug)) slug = `${baseSlug}-${ctr++}`;
    slug = safeIdStr(slug.toLowerCase());

    const bizId = nextNumericId();
    const bizData: Record<string, unknown> = {
      id: bizId,
      slug,
      name,
      category,
      tagline: clampStr(body.tagline, 240),
      description: clampStr(body.description, 2000),
      cuisine_or_specialty: clampStr(body.cuisine_or_specialty, 200),
      address: clampStr(body.address, 400),
      city: clampStr(body.city, 120),
      phone: clampStr(body.phone, 60),
      email: clampStr(body.email, 200),
      website_url: normalizeUrlField(body.website_url, 1000),
      google_review_url: normalizeUrlField(body.google_review_url, 1000),
      instagram_url: normalizeUrlField(body.instagram_url, 1000),
      opening_hours: clampStr(body.opening_hours, 160),
      logo_url: normalizeMediaField(body.logo_url),
      cover_image_url: normalizeMediaField(body.cover_image_url),
      menu_title: clampStr(body.menu_title || `${name} — Digital Menu`, 200),
      menu_subtitle: clampStr(body.menu_subtitle || 'Scan QR or tap NFC to explore our live digital menu', 360),
      menu_pdf_url: normalizeUrlField(body.menu_pdf_url, 1000),
      is_active: 1,
      menu_items: [],
      adminEmails,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const batch = writeBatch(db);
    batch.set(doc(db, 'hospitality_businesses', String(bizId)), bizData);

    let linkedCardMeta: Record<string, unknown> | null = null;
    if (body.createInitialCard !== false) {
      const tier = normalizePlanTier(body.initialCardPlanTier || 'premium');
      const [serialId] = await allocateSerialIds('RAX', 1);
      const cardId = nextNumericId();
      const destinations = [
        {
          id: 1,
          qr_card_id: cardId,
          platform_name: 'Custom URL',
          custom_label: 'Open Live Virtual Menu',
          url: `/menu/${slug}`,
          custom_icon: 'link',
          display_order: 1,
          is_active: 1,
        },
        ...(bizData.google_review_url
          ? [
              {
                id: 2,
                qr_card_id: cardId,
                platform_name: 'Google Reviews',
                custom_label: 'Leave a 5-Star Google Review',
                url: String(bizData.google_review_url),
                custom_icon: 'star',
                display_order: 2,
                is_active: 1,
              },
            ]
          : []),
      ];

      const cardData: Record<string, unknown> = {
        id: cardId,
        card_uuid: safeIdStr(crypto.randomUUID()),
        serial_id: serialId,
        batch_id: null,
        template_id: body.initialCardTemplateId ? Number(body.initialCardTemplateId) : 4,
        customer_id: null,
        hospitality_business_id: bizId,
        plan_tier: tier,
        business_name: name,
        card_title: clampStr(body.initialCardTitle || `${name} NFC Menu & Review Card`, 180),
        card_description: `Primary NFC & QR Virtual Menu Card for ${name}.`,
        headline: clampStr(body.tagline || `Welcome to ${name}`, 240),
        subheadline: 'Tap NFC or scan QR for live virtual menu & reviews',
        landing_title: name,
        landing_description: clampStr(body.description, 2000),
        google_review_url: String(bizData.google_review_url || ''),
        website_url: String(bizData.website_url || ''),
        phone: String(bizData.phone || ''),
        whatsapp: '',
        email: String(bizData.email || ''),
        address: String(bizData.address || ''),
        logo_url: String(bizData.logo_url || ''),
        cover_image_url: String(bizData.cover_image_url || ''),
        custom_card_artwork_url: '',
        custom_card_config: {},
        custom_design_notes: '',
        print_format: normalizePrintFormat(body.initialCardPrintFormat, '4.72x4.72'),
        serial_id_color: '',
        nfc_enabled: 1,
        nfc_tag_uid: '',
        status: 'active',
        verification_status: 'verified',
        is_deleted: 0,
        deleted_at: null,
        ownerEmail: '',
        ownerName: '',
        ownerBusinessName: '',
        destinations,
        adminEmails,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      linkedCardMeta = {
        serial_id: serialId,
        plan_tier: tier,
        google_review_url: String(cardData.google_review_url || ''),
      };
      batch.set(doc(db, 'cards', String(cardId)), cardData);
      batch.set(
        doc(db, 'public_cards', serialId),
        buildPublicCardPayload(
          cardData,
          {
            id: bizId,
            slug,
            name,
            category,
            menu_title: String(bizData.menu_title),
            opening_hours: String(bizData.opening_hours),
          },
          true
        )
      );
      batch.set(doc(db, 'public_card_stats', serialId), buildInitialCardStatsPayload(cardId, serialId));
    }

    const publicMenuData: Record<string, unknown> = {
      business_doc_id: String(bizId),
      id: bizId,
      slug,
      name,
      category,
      tagline: bizData.tagline,
      description: bizData.description,
      cuisine_or_specialty: bizData.cuisine_or_specialty,
      address: bizData.address,
      city: bizData.city,
      phone: bizData.phone,
      email: bizData.email,
      website_url: bizData.website_url,
      google_review_url: bizData.google_review_url,
      instagram_url: bizData.instagram_url,
      opening_hours: bizData.opening_hours,
      logo_url: bizData.logo_url,
      cover_image_url: bizData.cover_image_url,
      menu_title: bizData.menu_title,
      menu_subtitle: bizData.menu_subtitle,
      menu_pdf_url: bizData.menu_pdf_url,
      is_active: 1,
      linked_card: linkedCardMeta,
      menu_items: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    batch.set(doc(db, 'public_menus', slug), publicMenuData);
    await addActivityLogToBatch(batch, 'HOSPITALITY_BUSINESS_CREATED', 'hospitality_business', bizId, { name, category }, null, adminEmails);

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `hospitality_businesses/${bizId}`);
    }

    return {
      business: {
        id: bizId,
        slug,
        name,
        category,
        tagline: String(bizData.tagline),
        description: String(bizData.description),
        cuisine_or_specialty: String(bizData.cuisine_or_specialty),
        address: String(bizData.address),
        city: String(bizData.city),
        phone: String(bizData.phone),
        email: String(bizData.email),
        website_url: String(bizData.website_url),
        google_review_url: String(bizData.google_review_url),
        instagram_url: String(bizData.instagram_url),
        opening_hours: String(bizData.opening_hours),
        logo_url: String(bizData.logo_url),
        cover_image_url: String(bizData.cover_image_url),
        menu_title: String(bizData.menu_title),
        menu_subtitle: String(bizData.menu_subtitle),
        menu_pdf_url: String(bizData.menu_pdf_url),
        is_active: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    } as T;
  }

  if (pathname.match(/^\/api\/admin\/hospitality\/businesses\/[^/]+$/) && method === 'GET') {
    const idStr = pathname.split('/').pop() || '';
    const bizSnap = await getDoc(doc(db, 'hospitality_businesses', idStr)).catch((err) =>
      handleFirestoreError(err, OperationType.GET, `hospitality_businesses/${idStr}`)
    );
    if (!bizSnap.exists()) throw new Error('Hospitality business not found.');
    const b = bizSnap.data();
    const bizId = Number(b.id);

    const [cardsSnap, statsMap, tplSnap] = await Promise.all([
      getDocs(query(collection(db, 'cards'), where('hospitality_business_id', '==', bizId))),
      fetchAllStatsMap(),
      getDocs(collection(db, 'templates')).catch(() => null),
    ]);
    const tplNameMap = new Map<number, string>();
    tplSnap?.forEach((t) => tplNameMap.set(Number(t.data().id || t.id), String(t.data().name || '')));

    const cards = cardsSnap.docs
      .map((d) => mapCardDoc(d.data()))
      .filter((c) => c.is_deleted === 0)
      .map((c) => {
        const st = statsMap.get(c.serial_id);
        return {
          ...c,
          template_name: c.template_id ? tplNameMap.get(c.template_id) || null : null,
          total_scans: Number(st?.total_scans || 0),
          qr_scans_count: Number(st?.qr_scans_count || 0),
          nfc_taps_count: Number(st?.nfc_taps_count || 0),
          total_clicks: Number(st?.total_clicks || 0),
        };
      })
      .sort((a, b2) => b2.created_at.localeCompare(a.created_at));

    const menuItems = (Array.isArray(b.menu_items) ? b.menu_items : []).map((m, idx) => {
      const r = m as Record<string, unknown>;
      return {
        id: Number(r.id || idx + 1),
        business_id: bizId,
        category_name: String(r.category_name || 'Chef Specials'),
        item_name: String(r.item_name || ''),
        description: String(r.description || ''),
        price_inr: Number(r.price_inr ?? 0),
        dietary_type: (r.dietary_type || 'veg') as DietaryType,
        is_bestseller: Number(r.is_bestseller ?? 0),
        is_available: Number(r.is_available ?? 1),
        image_url: String(r.image_url || ''),
        display_order: Number(r.display_order ?? idx + 1),
        created_at: String(r.created_at || tsToIso(b.createdAt)),
      };
    });

    const business: HospitalityBusiness = {
      id: bizId,
      slug: String(b.slug || ''),
      name: String(b.name || ''),
      category: (b.category || 'restobar') as HospitalityCategory,
      tagline: String(b.tagline || ''),
      description: String(b.description || ''),
      cuisine_or_specialty: String(b.cuisine_or_specialty || ''),
      address: String(b.address || ''),
      city: String(b.city || ''),
      phone: String(b.phone || ''),
      email: String(b.email || ''),
      website_url: String(b.website_url || ''),
      google_review_url: String(b.google_review_url || ''),
      instagram_url: String(b.instagram_url || ''),
      opening_hours: String(b.opening_hours || ''),
      logo_url: String(b.logo_url || ''),
      cover_image_url: String(b.cover_image_url || ''),
      menu_title: String(b.menu_title || ''),
      menu_subtitle: String(b.menu_subtitle || ''),
      menu_pdf_url: String(b.menu_pdf_url || ''),
      is_active: Number(b.is_active ?? 1),
      created_at: tsToIso(b.createdAt),
      updated_at: tsToIso(b.updatedAt),
      menu_items_count: menuItems.length,
      nfc_cards_count: cards.length,
      total_scans: cards.reduce((sum, c) => sum + Number(c.total_scans || 0), 0),
    };

    return { business, menuItems, cards } as T;
  }

  if (pathname.match(/^\/api\/admin\/hospitality\/businesses\/[^/]+$/) && method === 'PUT') {
    const idStr = pathname.split('/').pop() || '';
    const bizRef = doc(db, 'hospitality_businesses', idStr);
    const snap = await getDoc(bizRef);
    if (!snap.exists()) throw new Error('Hospitality business not found.');
    const cur = snap.data();
    const adminEmails = await getActiveAdminEmails();
    const nextName = clampStr(body.name ?? cur.name, 180);
    if (!nextName) throw new Error('Business name cannot be empty.');
    const nextCat = ['restobar', 'restaurant', 'hotel', 'bar', 'lodge'].includes(String(body.category))
      ? String(body.category)
      : String(cur.category);
    const slug = String(cur.slug);

    const updatedBiz: Record<string, unknown> = {
      id: Number(cur.id),
      slug,
      name: nextName,
      category: nextCat,
      tagline: clampStr(body.tagline ?? cur.tagline, 240),
      description: clampStr(body.description ?? cur.description, 2000),
      cuisine_or_specialty: clampStr(body.cuisine_or_specialty ?? cur.cuisine_or_specialty, 200),
      address: clampStr(body.address ?? cur.address, 400),
      city: clampStr(body.city ?? cur.city, 120),
      phone: clampStr(body.phone ?? cur.phone, 60),
      email: clampStr(body.email ?? cur.email, 200),
      website_url: body.website_url !== undefined ? normalizeUrlField(body.website_url, 1000) : String(cur.website_url || ''),
      google_review_url: body.google_review_url !== undefined ? normalizeUrlField(body.google_review_url, 1000) : String(cur.google_review_url || ''),
      instagram_url: body.instagram_url !== undefined ? normalizeUrlField(body.instagram_url, 1000) : String(cur.instagram_url || ''),
      opening_hours: clampStr(body.opening_hours ?? cur.opening_hours, 160),
      logo_url: body.logo_url !== undefined ? normalizeMediaField(body.logo_url) : String(cur.logo_url || ''),
      cover_image_url: body.cover_image_url !== undefined ? normalizeMediaField(body.cover_image_url) : String(cur.cover_image_url || ''),
      menu_title: clampStr(body.menu_title ?? cur.menu_title, 200),
      menu_subtitle: clampStr(body.menu_subtitle ?? cur.menu_subtitle, 360),
      menu_pdf_url: body.menu_pdf_url !== undefined ? normalizeUrlField(body.menu_pdf_url, 1000) : String(cur.menu_pdf_url || ''),
      is_active: body.is_active !== undefined ? (body.is_active ? 1 : 0) : Number(cur.is_active ?? 1),
      menu_items: Array.isArray(cur.menu_items) ? cur.menu_items.slice(0, 250) : [],
      adminEmails,
      createdAt: cur.createdAt,
      updatedAt: serverTimestamp(),
    };

    const linkedCardsSnap = await getDocs(
      query(collection(db, 'cards'), where('hospitality_business_id', '==', Number(cur.id)))
    ).catch(() => null);

    const batch = writeBatch(db);
    batch.set(bizRef, updatedBiz);
    batch.update(doc(db, 'public_menus', slug), {
      name: updatedBiz.name,
      category: updatedBiz.category,
      tagline: updatedBiz.tagline,
      description: updatedBiz.description,
      cuisine_or_specialty: updatedBiz.cuisine_or_specialty,
      address: updatedBiz.address,
      city: updatedBiz.city,
      phone: updatedBiz.phone,
      email: updatedBiz.email,
      website_url: updatedBiz.website_url,
      google_review_url: updatedBiz.google_review_url,
      instagram_url: updatedBiz.instagram_url,
      opening_hours: updatedBiz.opening_hours,
      logo_url: updatedBiz.logo_url,
      cover_image_url: updatedBiz.cover_image_url,
      menu_title: updatedBiz.menu_title,
      menu_subtitle: updatedBiz.menu_subtitle,
      menu_pdf_url: updatedBiz.menu_pdf_url,
      is_active: updatedBiz.is_active,
      updatedAt: serverTimestamp(),
    });
    linkedCardsSnap?.forEach((cd) => {
      const c = cd.data();
      if (Number(c.is_deleted ?? 0) === 0) {
        batch.update(doc(db, 'public_cards', String(c.serial_id)), {
          hospitality_name: nextName,
          hospitality_category: nextCat,
          hospitality_menu_title: updatedBiz.menu_title,
          hospitality_opening_hours: updatedBiz.opening_hours,
          updatedAt: serverTimestamp(),
        });
      }
    });
    await addActivityLogToBatch(batch, 'HOSPITALITY_BUSINESS_UPDATED', 'hospitality_business', idStr, { name: nextName }, null, adminEmails);
    await batch.commit();
    return { business: { ...updatedBiz, created_at: tsToIso(cur.createdAt), updated_at: new Date().toISOString() } } as T;
  }

  if (pathname.match(/^\/api\/admin\/hospitality\/businesses\/[^/]+$/) && method === 'DELETE') {
    const idStr = pathname.split('/').pop() || '';
    const bizRef = doc(db, 'hospitality_businesses', idStr);
    const snap = await getDoc(bizRef);
    if (!snap.exists()) throw new Error('Business not found.');
    const cur = snap.data();
    const batch = writeBatch(db);
    batch.delete(bizRef);
    batch.delete(doc(db, 'public_menus', String(cur.slug)));
    await addActivityLogToBatch(batch, 'HOSPITALITY_BUSINESS_DELETED', 'hospitality_business', idStr, { name: cur.name });
    await batch.commit();
    return { ok: true } as T;
  }

  if (pathname.match(/^\/api\/admin\/hospitality\/businesses\/[^/]+\/menu-items$/) && method === 'POST') {
    const bizIdStr = pathname.split('/')[5];
    const bizRef = doc(db, 'hospitality_businesses', bizIdStr);
    const snap = await getDoc(bizRef);
    if (!snap.exists()) throw new Error('Business not found.');
    const cur = snap.data();
    const itemName = clampStr(body.item_name, 160);
    if (!itemName) throw new Error('Item or dish name is required.');
    const curItems = Array.isArray(cur.menu_items) ? [...cur.menu_items] : [];
    const newItem = {
      id: nextNumericId(),
      business_id: Number(cur.id),
      category_name: clampStr(body.category_name || 'Chef Specials', 100),
      item_name: itemName,
      description: clampStr(body.description, 400),
      price_inr: Math.max(0, Math.round(Number(body.price_inr) || 0)),
      dietary_type: ['veg', 'non_veg', 'egg', 'drink', 'room', 'none'].includes(String(body.dietary_type))
        ? String(body.dietary_type)
        : 'veg',
      is_bestseller: body.is_bestseller ? 1 : 0,
      is_available: body.is_available === false || body.is_available === 0 ? 0 : 1,
      image_url: normalizeMediaField(body.image_url),
      display_order: curItems.length + 1,
      created_at: new Date().toISOString(),
    };
    const nextItems = [...curItems, newItem].slice(0, 250);
    const batch = writeBatch(db);
    batch.update(bizRef, { menu_items: nextItems, updatedAt: serverTimestamp() });
    batch.update(doc(db, 'public_menus', String(cur.slug)), { menu_items: nextItems, updatedAt: serverTimestamp() });
    await batch.commit();
    return { item: newItem } as T;
  }

  if (pathname.match(/^\/api\/admin\/hospitality\/menu-items\/[^/]+$/) && (method === 'PUT' || method === 'DELETE')) {
    const itemIdNum = Number(pathname.split('/').pop());
    const allBizSnap = await getDocs(collection(db, 'hospitality_businesses'));
    for (const bizDoc of allBizSnap.docs) {
      const cur = bizDoc.data();
      const items = Array.isArray(cur.menu_items) ? [...cur.menu_items] : [];
      const idx = items.findIndex((m) => Number((m as Record<string, unknown>).id) === itemIdNum);
      if (idx === -1) continue;

      let nextItems: unknown[];
      let updatedItem: unknown = null;
      if (method === 'DELETE') {
        nextItems = items.filter((m) => Number((m as Record<string, unknown>).id) !== itemIdNum);
      } else {
        const existing = items[idx] as Record<string, unknown>;
        updatedItem = {
          ...existing,
          category_name: clampStr(body.category_name ?? existing.category_name, 100),
          item_name: clampStr(body.item_name ?? existing.item_name, 160),
          description: clampStr(body.description ?? existing.description, 400),
          price_inr: body.price_inr !== undefined ? Math.max(0, Math.round(Number(body.price_inr) || 0)) : Number(existing.price_inr || 0),
          dietary_type: ['veg', 'non_veg', 'egg', 'drink', 'room', 'none'].includes(String(body.dietary_type))
            ? String(body.dietary_type)
            : String(existing.dietary_type || 'veg'),
          is_bestseller: body.is_bestseller !== undefined ? (body.is_bestseller ? 1 : 0) : Number(existing.is_bestseller || 0),
          is_available: body.is_available !== undefined ? (body.is_available ? 1 : 0) : Number(existing.is_available ?? 1),
          image_url: body.image_url !== undefined ? normalizeMediaField(body.image_url) : String(existing.image_url || ''),
        };
        items[idx] = updatedItem;
        nextItems = items;
      }

      const batch = writeBatch(db);
      batch.update(bizDoc.ref, { menu_items: nextItems, updatedAt: serverTimestamp() });
      batch.update(doc(db, 'public_menus', String(cur.slug)), { menu_items: nextItems, updatedAt: serverTimestamp() });
      await batch.commit();
      return (method === 'DELETE' ? { ok: true } : { item: updatedItem }) as T;
    }
    throw new Error('Menu item not found.');
  }

  if (pathname.match(/^\/api\/admin\/hospitality\/businesses\/[^/]+\/cards$/) && method === 'POST') {
    const bizIdStr = pathname.split('/')[5];
    const bizSnap = await getDoc(doc(db, 'hospitality_businesses', bizIdStr));
    if (!bizSnap.exists()) throw new Error('Business not found.');
    const biz = bizSnap.data();
    const cardTitle = clampStr(body.card_title, 180);
    if (!cardTitle) throw new Error('Card Title is required.');

    const ownerEmail = safeEmail(body.owner_email);
    if (ownerEmail && !ownerEmail.includes('@')) {
      throw new Error('Enter a valid Business Owner email address.');
    }

    const adminEmails = await getActiveAdminEmails();
    const [serialId] = await allocateSerialIds('RAX', 1);
    const cardId = nextNumericId();
    const planTier = normalizePlanTier(body.plan_tier || 'premium');
    const printFormat = normalizePrintFormat(body.print_format, '4.72x4.72');
    const slug = String(biz.slug);

    const dests: Array<Record<string, unknown>> = [];
    if (body.include_virtual_menu_link !== false) {
      dests.push({
        id: dests.length + 1,
        qr_card_id: cardId,
        platform_name: 'Custom URL',
        custom_label: 'Open Live Virtual Menu',
        url: `/menu/${slug}`,
        custom_icon: 'link',
        display_order: dests.length + 1,
        is_active: 1,
      });
    }
    const revUrl = normalizeUrlField(body.google_review_url ?? biz.google_review_url, 1000);
    if (revUrl) {
      dests.push({
        id: dests.length + 1,
        qr_card_id: cardId,
        platform_name: 'Google Reviews',
        custom_label: 'Leave a 5-Star Google Review',
        url: revUrl,
        custom_icon: 'star',
        display_order: dests.length + 1,
        is_active: 1,
      });
    }
    const igUrl = normalizeUrlField(body.instagram_url ?? biz.instagram_url, 1000);
    if (igUrl) {
      dests.push({
        id: dests.length + 1,
        qr_card_id: cardId,
        platform_name: 'Instagram',
        custom_label: 'Follow Us on Instagram',
        url: igUrl,
        custom_icon: 'instagram',
        display_order: dests.length + 1,
        is_active: 1,
      });
    }

    const cardData: Record<string, unknown> = {
      id: cardId,
      card_uuid: safeIdStr(crypto.randomUUID()),
      serial_id: serialId,
      batch_id: null,
      template_id: body.template_id ? Number(body.template_id) : 4,
      customer_id: null,
      hospitality_business_id: Number(biz.id),
      plan_tier: planTier,
      business_name: clampStr(biz.name, 180),
      card_title: cardTitle,
      card_description: clampStr(body.card_description || `NFC & QR card for ${biz.name}`, 800),
      headline: clampStr(body.headline || biz.tagline || `Welcome to ${biz.name}`, 240),
      subheadline: clampStr(body.subheadline || 'Tap NFC or scan QR for our live virtual menu & reviews', 360),
      landing_title: clampStr(biz.name, 240),
      landing_description: clampStr(body.landing_description || biz.description, 2000),
      google_review_url: revUrl,
      website_url: normalizeUrlField(body.website_url ?? biz.website_url, 1000),
      phone: clampStr(biz.phone, 60),
      whatsapp: '',
      email: clampStr(biz.email, 200),
      address: clampStr(biz.address, 400),
      logo_url: normalizeMediaField(biz.logo_url),
      cover_image_url: normalizeMediaField(biz.cover_image_url),
      custom_card_artwork_url: '',
      custom_card_config: parseCustomConfigMap(body),
      custom_design_notes: '',
      print_format: printFormat,
      serial_id_color: clampStr(normalizeHexColor(String(body.serial_id_color || '')) || '', 32),
      nfc_enabled: body.nfc_enabled === false || body.nfc_enabled === 0 ? 0 : 1,
      nfc_tag_uid: clampStr(body.nfc_tag_uid, 128),
      status: 'active',
      verification_status: 'verified',
      is_deleted: 0,
      deleted_at: null,
      ownerEmail,
      ownerName: clampStr(body.owner_name || (ownerEmail ? biz.name : ''), 120),
      ownerBusinessName: ownerEmail ? clampStr(biz.name, 180) : '',
      destinations: dests,
      adminEmails,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const batch = writeBatch(db);
    batch.set(doc(db, 'cards', String(cardId)), cardData);
    batch.set(
      doc(db, 'public_cards', serialId),
      buildPublicCardPayload(
        cardData,
        {
          id: Number(biz.id),
          slug,
          name: String(biz.name),
          category: String(biz.category),
          menu_title: String(biz.menu_title || ''),
          opening_hours: String(biz.opening_hours || ''),
        },
        true
      )
    );
    batch.set(doc(db, 'public_card_stats', serialId), buildInitialCardStatsPayload(cardId, serialId));
    batch.update(doc(db, 'public_menus', slug), {
      linked_card: {
        serial_id: serialId,
        plan_tier: planTier,
        google_review_url: revUrl,
      },
      updatedAt: serverTimestamp(),
    });
    await addActivityLogToBatch(
      batch,
      'HOSPITALITY_CARD_CREATED',
      'qr_card',
      serialId,
      { businessId: Number(biz.id), businessName: biz.name, planTier },
      cardId,
      adminEmails
    );
    await batch.commit();
    return { card: mapCardDoc(cardData) } as T;
  }

  throw new Error(`Unsupported Firestore API route: ${method} ${pathname}`);
}
