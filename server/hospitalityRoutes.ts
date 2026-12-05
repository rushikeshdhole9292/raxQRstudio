import crypto from 'node:crypto';
import express from 'express';
import { allocateSerialIds, db, logAdminActivity } from './db.ts';
import type { AuthRequest } from './auth.ts';
import { hashPassword } from './auth.ts';
import { slugifyBusinessName } from '../src/lib/hospitality.ts';
import { normalizePlanTier } from '../src/lib/packages.ts';
import { normalizeHexColor, normalizePrintFormat, sanitizeSafeUrl } from '../src/lib/qrLogic.ts';
import type { DietaryType, HospitalityBusiness, HospitalityCategory, PlanTier, PrintFormat } from '../src/types.ts';

const VALID_CATEGORIES = new Set<HospitalityCategory>(['restobar', 'restaurant', 'hotel', 'bar', 'lodge']);
const VALID_DIETARY = new Set<DietaryType>(['veg', 'non_veg', 'egg', 'drink', 'room', 'none']);

function allocateUniqueBusinessSlug(name: string, excludeId?: number): string {
  const base = slugifyBusinessName(name);
  let candidate = base;
  let counter = 2;
  while (true) {
    const existing = excludeId
      ? db.prepare(`SELECT id FROM hospitality_businesses WHERE slug = ? AND id != ?`).get(candidate, excludeId)
      : db.prepare(`SELECT id FROM hospitality_businesses WHERE slug = ?`).get(candidate);
    if (!existing) return candidate;
    candidate = `${base}-${counter++}`;
  }
}

function resolveTemplateForPlan(planTier: PlanTier, requestedTemplateId?: unknown): number | null {
  if (requestedTemplateId) {
    const tpl = db
      .prepare(`SELECT id, plan_tier FROM qr_templates WHERE id = ?`)
      .get(Number(requestedTemplateId)) as { id: number; plan_tier: string } | undefined;
    if (tpl && tpl.plan_tier === planTier) return tpl.id;
  }
  const first = db
    .prepare(`SELECT id FROM qr_templates WHERE plan_tier = ? ORDER BY id ASC LIMIT 1`)
    .get(planTier) as { id: number } | undefined;
  return first?.id || null;
}

function sanitizeBusinessRow(row: Record<string, unknown>): HospitalityBusiness {
  return {
    id: Number(row.id),
    slug: String(row.slug || ''),
    name: String(row.name || ''),
    category: (VALID_CATEGORIES.has(String(row.category) as HospitalityCategory)
      ? row.category
      : 'restobar') as HospitalityCategory,
    tagline: String(row.tagline || ''),
    description: String(row.description || ''),
    cuisine_or_specialty: String(row.cuisine_or_specialty || ''),
    address: String(row.address || ''),
    city: String(row.city || ''),
    phone: String(row.phone || ''),
    email: String(row.email || ''),
    website_url: String(row.website_url || ''),
    google_review_url: String(row.google_review_url || ''),
    instagram_url: String(row.instagram_url || ''),
    opening_hours: String(row.opening_hours || ''),
    logo_url: String(row.logo_url || ''),
    cover_image_url: String(row.cover_image_url || ''),
    menu_title: String(row.menu_title || ''),
    menu_subtitle: String(row.menu_subtitle || ''),
    menu_pdf_url: String(row.menu_pdf_url || ''),
    is_active: Number(row.is_active ?? 1),
    created_at: String(row.created_at || ''),
    updated_at: String(row.updated_at || ''),
    menu_items_count: row.menu_items_count !== undefined ? Number(row.menu_items_count) : undefined,
    nfc_cards_count: row.nfc_cards_count !== undefined ? Number(row.nfc_cards_count) : undefined,
    total_scans: row.total_scans !== undefined ? Number(row.total_scans) : undefined,
  };
}

export function createPublicHospitalityRouter() {
  const router = express.Router();

  // Public live digital menu for NFC tap / QR scan
  router.get('/menu/:slug', (req, res) => {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const rawBusiness = db
      .prepare(`SELECT * FROM hospitality_businesses WHERE LOWER(slug) = ? AND is_active = 1`)
      .get(slug) as Record<string, unknown> | undefined;

    if (!rawBusiness) {
      return res.status(404).json({ error: 'Hospitality menu not found.' });
    }

    const menuItems = db
      .prepare(
        `SELECT * FROM hospitality_menu_items
         WHERE business_id = ? AND is_available = 1
         ORDER BY display_order ASC, id ASC`
      )
      .all(rawBusiness.id);

    const linkedCard = db
      .prepare(
        `SELECT serial_id, plan_tier, google_review_url FROM qr_cards
         WHERE hospitality_business_id = ? AND is_deleted = 0 AND status IN ('active', 'assigned')
         ORDER BY id ASC LIMIT 1`
      )
      .get(rawBusiness.id) as { serial_id: string; plan_tier: PlanTier; google_review_url: string } | undefined;

    res.json({
      business: sanitizeBusinessRow(rawBusiness),
      menuItems,
      linkedCard: linkedCard || null,
    });
  });

  return router;
}

export function createAdminHospitalityRouter() {
  const router = express.Router();

  // List all hospitality businesses with aggregate metrics
  router.get('/businesses', (req, res) => {
    const category = String(req.query.category || 'all').trim().toLowerCase();
    const search = String(req.query.search || '').trim();
    const where: string[] = ['1 = 1'];
    const params: unknown[] = [];

    if (category !== 'all' && VALID_CATEGORIES.has(category as HospitalityCategory)) {
      where.push(`hb.category = ?`);
      params.push(category);
    }
    if (search) {
      where.push(`(hb.name LIKE ? OR hb.city LIKE ? OR hb.cuisine_or_specialty LIKE ? OR hb.tagline LIKE ?)`);
      const q = `%${search}%`;
      params.push(q, q, q, q);
    }

    const rawBusinesses = db
      .prepare(
        `SELECT hb.*,
                (SELECT COUNT(*) FROM hospitality_menu_items mi WHERE mi.business_id = hb.id) AS menu_items_count,
                (SELECT COUNT(*) FROM qr_cards qc WHERE qc.hospitality_business_id = hb.id AND qc.is_deleted = 0) AS nfc_cards_count,
                (SELECT COUNT(*) FROM qr_scans qs
                 JOIN qr_cards qc2 ON qc2.id = qs.qr_card_id
                 WHERE qc2.hospitality_business_id = hb.id AND qc2.is_deleted = 0) AS total_scans
         FROM hospitality_businesses hb
         WHERE ${where.join(' AND ')}
         ORDER BY hb.created_at DESC, hb.id DESC`
      )
      .all(...params) as Array<Record<string, unknown>>;

    res.json({
      businesses: rawBusinesses.map(sanitizeBusinessRow),
    });
  });

  // Create new hospitality business (optionally with an initial NFC Virtual Menu Card)
  router.post('/businesses', (req: AuthRequest, res) => {
    const b = req.body || {};
    const name = String(b.name || '').trim();
    if (!name) {
      return res.status(400).json({ error: 'Business name is required.' });
    }

    const category: HospitalityCategory = VALID_CATEGORIES.has(String(b.category) as HospitalityCategory)
      ? (b.category as HospitalityCategory)
      : 'restobar';
    const slug = allocateUniqueBusinessSlug(name);

    const created = db.transaction(() => {
      const info = db
        .prepare(
          `INSERT INTO hospitality_businesses (
            slug, name, category, tagline, description, cuisine_or_specialty,
            address, city, phone, whatsapp, email, website_url, google_review_url,
            instagram_url, opening_hours, logo_url, cover_image_url,
            menu_title, menu_subtitle, menu_pdf_url
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          slug,
          name,
          category,
          String(b.tagline || '').trim(),
          String(b.description || '').trim(),
          String(b.cuisine_or_specialty || '').trim(),
          String(b.address || '').trim(),
          String(b.city || '').trim(),
          String(b.phone || '').trim(),
          String(b.email || '').trim(),
          sanitizeSafeUrl(String(b.website_url || '')) || '',
          sanitizeSafeUrl(String(b.google_review_url || '')) || '',
          sanitizeSafeUrl(String(b.instagram_url || '')) || '',
          String(b.opening_hours || '').trim(),
          String(b.logo_url || '').trim(),
          String(b.cover_image_url || '').trim(),
          String(b.menu_title || `${name} — Digital Menu`).trim(),
          String(b.menu_subtitle || 'Scan QR or tap NFC to explore our live digital menu').trim(),
          sanitizeSafeUrl(String(b.menu_pdf_url || '')) || ''
        );

      const businessId = info.lastInsertRowid as number;

      if (b.createInitialCard !== false) {
        const tier: PlanTier = normalizePlanTier(b.initialCardPlanTier || 'premium');
        const templateId = resolveTemplateForPlan(tier, b.initialCardTemplateId);
        const [serialId] = allocateSerialIds('RAX', 1);
        const cardInfo = db
          .prepare(
            `INSERT INTO qr_cards (
              card_uuid, serial_id, template_id, hospitality_business_id, plan_tier,
              business_name, card_title, card_description, headline, subheadline,
              landing_title, landing_description, google_review_url, website_url,
              phone, whatsapp, email, address, logo_url, cover_image_url,
              print_format, nfc_enabled, status, verification_status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, 1, 'active', 'verified')`
          )
          .run(
            crypto.randomUUID(),
            serialId,
            templateId,
            businessId,
            tier,
            name,
            String(b.initialCardTitle || `${name} NFC Menu & Review Card`).trim(),
            `Primary NFC & QR Virtual Menu Card for ${name}.`,
            String(b.tagline || `Welcome to ${name}`).trim(),
            'Tap NFC or scan QR for live virtual menu & reviews',
            name,
            String(b.description || '').trim(),
            sanitizeSafeUrl(String(b.google_review_url || '')) || '',
            sanitizeSafeUrl(String(b.website_url || '')) || '',
            String(b.phone || '').trim(),
            String(b.email || '').trim(),
            String(b.address || '').trim(),
            String(b.logo_url || '').trim(),
            String(b.cover_image_url || '').trim(),
            normalizePrintFormat(b.initialCardPrintFormat, '4.72x4.72')
          );

        const cardId = cardInfo.lastInsertRowid as number;
        const insertDest = db.prepare(
          `INSERT INTO qr_destinations (qr_card_id, platform_name, custom_label, url, custom_icon, display_order, is_active)
           VALUES (?, ?, ?, ?, ?, ?, 1)`
        );
        insertDest.run(cardId, 'Custom URL', 'Open Live Virtual Menu', `/menu/${slug}`, 'link', 1);
        const safeReview = sanitizeSafeUrl(String(b.google_review_url || ''));
        if (safeReview) {
          insertDest.run(cardId, 'Google Reviews', 'Leave a 5-Star Google Review', safeReview, 'star', 2);
        }
      }

      logAdminActivity(req.admin!.id, 'HOSPITALITY_BUSINESS_CREATED', 'hospitality_business', businessId, {
        name,
        category,
      });

      return db.prepare(`SELECT * FROM hospitality_businesses WHERE id = ?`).get(businessId) as Record<
        string,
        unknown
      >;
    })();

    res.status(201).json({ business: sanitizeBusinessRow(created) });
  });

  // Get full detail workspace payload for one hospitality business
  router.get('/businesses/:id', (req, res) => {
    const id = Number.parseInt(req.params.id, 10);
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid business ID.' });

    const rawBusiness = db.prepare(`SELECT * FROM hospitality_businesses WHERE id = ?`).get(id) as
      | Record<string, unknown>
      | undefined;
    if (!rawBusiness) return res.status(404).json({ error: 'Hospitality business not found.' });

    const business = sanitizeBusinessRow(rawBusiness);

    const menuItems = db
      .prepare(
        `SELECT * FROM hospitality_menu_items WHERE business_id = ? ORDER BY display_order ASC, id ASC`
      )
      .all(id);

    const cards = db
      .prepare(
        `SELECT c.*,
                own.email AS owner_email,
                own.name AS owner_name,
                t.name AS template_name,
                (SELECT COUNT(*) FROM qr_scans s WHERE s.qr_card_id = c.id) AS total_scans,
                (SELECT COUNT(*) FROM qr_scans s WHERE s.qr_card_id = c.id AND s.scan_source = 'nfc') AS nfc_taps_count,
                (SELECT COUNT(*) FROM qr_scans s WHERE s.qr_card_id = c.id AND s.scan_source != 'nfc') AS qr_scans_count,
                (SELECT COUNT(*) FROM qr_destination_clicks dc WHERE dc.qr_card_id = c.id) AS total_clicks
         FROM qr_cards c
         LEFT JOIN card_owners own ON own.id = c.owner_id
         LEFT JOIN qr_templates t ON t.id = c.template_id
         WHERE c.hospitality_business_id = ? AND c.is_deleted = 0
         ORDER BY c.created_at DESC, c.id DESC`
      )
      .all(id) as Array<Record<string, unknown>>;

    const cardIds = cards.map((c) => Number(c.id));
    const destMap = new Map<number, unknown[]>();
    if (cardIds.length > 0) {
      const ph = cardIds.map(() => '?').join(',');
      const allDest = db
        .prepare(
          `SELECT * FROM qr_destinations
           WHERE qr_card_id IN (${ph})
           ORDER BY display_order ASC, id ASC`
        )
        .all(...cardIds) as Array<{ qr_card_id: number }>;
      for (const d of allDest) {
        const list = destMap.get(d.qr_card_id) || [];
        list.push(d);
        destMap.set(d.qr_card_id, list);
      }
    }
    const enrichedCards: Array<Record<string, unknown>> = cards.map((c) => ({
      ...c,
      destinations: destMap.get(Number(c.id)) || [],
    }));

    const totalScans = cards.reduce((sum, c) => sum + Number(c.total_scans || 0), 0);
    business.menu_items_count = menuItems.length;
    business.nfc_cards_count = enrichedCards.length;
    business.total_scans = totalScans;

    res.json({
      business,
      menuItems,
      cards: enrichedCards,
    });
  });

  // Update hospitality business details
  router.put('/businesses/:id', (req: AuthRequest, res) => {
    const id = Number.parseInt(req.params.id, 10);
    const existing = db.prepare(`SELECT * FROM hospitality_businesses WHERE id = ?`).get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) return res.status(404).json({ error: 'Hospitality business not found.' });

    const b = req.body || {};
    const nextName = String(b.name ?? existing.name).trim();
    if (!nextName) return res.status(400).json({ error: 'Business name cannot be empty.' });

    const nextCategory = VALID_CATEGORIES.has(String(b.category) as HospitalityCategory)
      ? String(b.category)
      : String(existing.category);

    db.prepare(
      `UPDATE hospitality_businesses SET
        name = ?, category = ?, tagline = ?, description = ?, cuisine_or_specialty = ?,
        address = ?, city = ?, phone = ?, email = ?,
        website_url = ?, google_review_url = ?, instagram_url = ?, opening_hours = ?,
        logo_url = ?, cover_image_url = ?, menu_title = ?, menu_subtitle = ?, menu_pdf_url = ?,
        is_active = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      nextName,
      nextCategory,
      String(b.tagline ?? existing.tagline).trim(),
      String(b.description ?? existing.description).trim(),
      String(b.cuisine_or_specialty ?? existing.cuisine_or_specialty).trim(),
      String(b.address ?? existing.address).trim(),
      String(b.city ?? existing.city).trim(),
      String(b.phone ?? existing.phone).trim(),
      String(b.email ?? existing.email).trim(),
      b.website_url !== undefined ? sanitizeSafeUrl(String(b.website_url)) || '' : existing.website_url,
      b.google_review_url !== undefined ? sanitizeSafeUrl(String(b.google_review_url)) || '' : existing.google_review_url,
      b.instagram_url !== undefined ? sanitizeSafeUrl(String(b.instagram_url)) || '' : existing.instagram_url,
      String(b.opening_hours ?? existing.opening_hours).trim(),
      String(b.logo_url ?? existing.logo_url).trim(),
      String(b.cover_image_url ?? existing.cover_image_url).trim(),
      String(b.menu_title ?? existing.menu_title).trim(),
      String(b.menu_subtitle ?? existing.menu_subtitle).trim(),
      b.menu_pdf_url !== undefined ? sanitizeSafeUrl(String(b.menu_pdf_url)) || '' : existing.menu_pdf_url,
      b.is_active !== undefined ? (b.is_active ? 1 : 0) : existing.is_active,
      id
    );

    logAdminActivity(req.admin!.id, 'HOSPITALITY_BUSINESS_UPDATED', 'hospitality_business', id, { name: nextName });
    const updated = db.prepare(`SELECT * FROM hospitality_businesses WHERE id = ?`).get(id) as Record<string, unknown>;
    res.json({ business: sanitizeBusinessRow(updated) });
  });

  router.delete('/businesses/:id', (req: AuthRequest, res) => {
    const id = Number.parseInt(req.params.id, 10);
    const existing = db.prepare(`SELECT name FROM hospitality_businesses WHERE id = ?`).get(id) as
      | { name: string }
      | undefined;
    if (!existing) return res.status(404).json({ error: 'Business not found.' });
    db.prepare(`DELETE FROM hospitality_businesses WHERE id = ?`).run(id);
    logAdminActivity(req.admin!.id, 'HOSPITALITY_BUSINESS_DELETED', 'hospitality_business', id, { name: existing.name });
    res.json({ ok: true });
  });

  // Virtual Menu Items CRUD
  router.post('/businesses/:id/menu-items', (req, res) => {
    const businessId = Number.parseInt(req.params.id, 10);
    const biz = db.prepare(`SELECT id FROM hospitality_businesses WHERE id = ?`).get(businessId);
    if (!biz) return res.status(404).json({ error: 'Business not found.' });

    const b = req.body || {};
    const itemName = String(b.item_name || '').trim();
    if (!itemName) return res.status(400).json({ error: 'Item or dish name is required.' });

    const priceInr = Math.max(0, Math.round(Number(b.price_inr) || 0));
    const dietary: DietaryType = VALID_DIETARY.has(String(b.dietary_type) as DietaryType)
      ? (b.dietary_type as DietaryType)
      : 'veg';
    const maxOrder = (
      db.prepare(`SELECT COALESCE(MAX(display_order), 0) AS m FROM hospitality_menu_items WHERE business_id = ?`).get(
        businessId
      ) as { m: number }
    ).m;

    const info = db
      .prepare(
        `INSERT INTO hospitality_menu_items (
          business_id, category_name, item_name, description, price_inr,
          dietary_type, is_bestseller, is_available, image_url, display_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        businessId,
        String(b.category_name || 'Chef Specials').trim(),
        itemName,
        String(b.description || '').trim(),
        priceInr,
        dietary,
        b.is_bestseller ? 1 : 0,
        b.is_available === false || b.is_available === 0 ? 0 : 1,
        String(b.image_url || '').trim(),
        maxOrder + 1
      );

    const item = db.prepare(`SELECT * FROM hospitality_menu_items WHERE id = ?`).get(info.lastInsertRowid);
    res.status(201).json({ item });
  });

  router.put('/menu-items/:itemId', (req, res) => {
    const itemId = Number.parseInt(req.params.itemId, 10);
    const existing = db.prepare(`SELECT * FROM hospitality_menu_items WHERE id = ?`).get(itemId) as
      | Record<string, unknown>
      | undefined;
    if (!existing) return res.status(404).json({ error: 'Menu item not found.' });

    const b = req.body || {};
    const dietary: DietaryType = VALID_DIETARY.has(String(b.dietary_type) as DietaryType)
      ? (b.dietary_type as DietaryType)
      : (existing.dietary_type as DietaryType);

    db.prepare(
      `UPDATE hospitality_menu_items SET
        category_name = ?, item_name = ?, description = ?, price_inr = ?,
        dietary_type = ?, is_bestseller = ?, is_available = ?, image_url = ?
       WHERE id = ?`
    ).run(
      String(b.category_name ?? existing.category_name).trim(),
      String(b.item_name ?? existing.item_name).trim(),
      String(b.description ?? existing.description).trim(),
      b.price_inr !== undefined ? Math.max(0, Math.round(Number(b.price_inr) || 0)) : existing.price_inr,
      dietary,
      b.is_bestseller !== undefined ? (b.is_bestseller ? 1 : 0) : existing.is_bestseller,
      b.is_available !== undefined ? (b.is_available ? 1 : 0) : existing.is_available,
      String(b.image_url ?? existing.image_url).trim(),
      itemId
    );

    const item = db.prepare(`SELECT * FROM hospitality_menu_items WHERE id = ?`).get(itemId);
    res.json({ item });
  });

  router.delete('/menu-items/:itemId', (req, res) => {
    const itemId = Number.parseInt(req.params.itemId, 10);
    db.prepare(`DELETE FROM hospitality_menu_items WHERE id = ?`).run(itemId);
    res.json({ ok: true });
  });

  // Create a new NFC + QR card directly inside the Hospitality Business Workspace
  router.post('/businesses/:id/cards', (req: AuthRequest, res) => {
    const businessId = Number.parseInt(req.params.id, 10);
    const biz = db.prepare(`SELECT * FROM hospitality_businesses WHERE id = ?`).get(businessId) as
      | Record<string, unknown>
      | undefined;
    if (!biz) return res.status(404).json({ error: 'Business not found.' });

    const b = req.body || {};
    const cardTitle = String(b.card_title || '').trim();
    if (!cardTitle) return res.status(400).json({ error: 'Card Title is required.' });

    const planTier: PlanTier = normalizePlanTier(b.plan_tier || 'premium');
    const templateId = resolveTemplateForPlan(planTier, b.template_id);
    const printFormat: PrintFormat = normalizePrintFormat(b.print_format, '4.72x4.72');
    const serialIdColor = normalizeHexColor(String(b.serial_id_color || '')) || '';
    const nfcEnabled = b.nfc_enabled === false || b.nfc_enabled === 0 ? 0 : 1;
    const nfcTagUid = String(b.nfc_tag_uid || '').trim().slice(0, 64);

    try {
      const created = db.transaction(() => {
        const [serialId] = allocateSerialIds('RAX', 1);
        let ownerId: number | null = null;
        const ownerEmail = String(b.owner_email || '').trim().toLowerCase();
        const ownerPassword = String(b.owner_password || '');
        if (ownerEmail) {
          if (!ownerEmail.includes('@')) throw new Error('OWNER_EMAIL_INVALID');
          const existingOwner = db
            .prepare(`SELECT id FROM card_owners WHERE LOWER(email) = ?`)
            .get(ownerEmail) as { id: number } | undefined;
          if (existingOwner) {
            ownerId = existingOwner.id;
          } else {
            if (ownerPassword.length < 6) throw new Error('OWNER_PASSWORD_SHORT');
            ownerId = db
              .prepare(
                `INSERT INTO card_owners (email, name, business_name, password_hash, is_active) VALUES (?, ?, ?, ?, 1)`
              )
              .run(
                ownerEmail,
                String(b.owner_name || biz.name).trim(),
                String(biz.name),
                hashPassword(ownerPassword)
              ).lastInsertRowid as number;
          }
        }

        const customConfigJson =
          typeof b.custom_card_config_json === 'string'
            ? b.custom_card_config_json
            : JSON.stringify(b.custom_card_config || {});

        const info = db
          .prepare(
            `INSERT INTO qr_cards (
              card_uuid, serial_id, template_id, owner_id, hospitality_business_id, plan_tier,
              business_name, card_title, card_description, headline, subheadline,
              landing_title, landing_description, google_review_url, website_url,
              phone, whatsapp, email, address, logo_url, cover_image_url, custom_card_config_json,
              print_format, serial_id_color, nfc_enabled, nfc_tag_uid, status, verification_status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 'verified')`
          )
          .run(
            crypto.randomUUID(),
            serialId,
            templateId,
            ownerId,
            businessId,
            planTier,
            String(biz.name),
            cardTitle,
            String(b.card_description || `NFC & QR card for ${biz.name}`).trim(),
            String(b.headline || biz.tagline || `Welcome to ${biz.name}`).trim(),
            String(b.subheadline || 'Tap NFC or scan QR for our live virtual menu & reviews').trim(),
            String(biz.name),
            String(b.landing_description || biz.description || '').trim(),
            sanitizeSafeUrl(String(b.google_review_url ?? biz.google_review_url ?? '')) || '',
            sanitizeSafeUrl(String(b.website_url ?? biz.website_url ?? '')) || '',
            String(biz.phone || ''),
            String(biz.email || ''),
            String(biz.address || ''),
            String(biz.logo_url || ''),
            String(biz.cover_image_url || ''),
            customConfigJson,
            printFormat,
            serialIdColor,
            nfcEnabled,
            nfcTagUid
          );

        const cardId = info.lastInsertRowid as number;
        const insertDest = db.prepare(
          `INSERT INTO qr_destinations (qr_card_id, platform_name, custom_label, url, custom_icon, display_order, is_active)
           VALUES (?, ?, ?, ?, ?, ?, 1)`
        );

        let order = 1;
        if (b.include_virtual_menu_link !== false) {
          insertDest.run(
            cardId,
            'Custom URL',
            'Open Live Virtual Menu',
            `/menu/${biz.slug}`,
            'link',
            order++
          );
        }
        const reviewUrl = sanitizeSafeUrl(String(b.google_review_url ?? biz.google_review_url ?? ''));
        if (reviewUrl) {
          insertDest.run(cardId, 'Google Reviews', 'Leave a 5-Star Google Review', reviewUrl, 'star', order++);
        }
        const igUrl = sanitizeSafeUrl(String(b.instagram_url ?? biz.instagram_url ?? ''));
        if (igUrl) {
          insertDest.run(cardId, 'Instagram', 'Follow Us on Instagram', igUrl, 'instagram', order++);
        }
        const customDests = Array.isArray(b.destinations) ? b.destinations : [];
        for (const d of customDests) {
          const safeUrl = sanitizeSafeUrl(String((d as Record<string, unknown>).url || ''));
          if (!safeUrl) continue;
          const plat = String((d as Record<string, unknown>).platform_name || 'Custom URL');
          insertDest.run(
            cardId,
            plat,
            String((d as Record<string, unknown>).custom_label || 'Open Link'),
            safeUrl,
            String((d as Record<string, unknown>).custom_icon || 'link'),
            order++
          );
        }

        logAdminActivity(
          req.admin!.id,
          'HOSPITALITY_CARD_CREATED',
          'qr_card',
          serialId,
          { businessId, businessName: biz.name, planTier },
          cardId
        );

        return db.prepare(`SELECT * FROM qr_cards WHERE id = ?`).get(cardId);
      })();

      res.status(201).json({ card: created });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'OWNER_EMAIL_INVALID') {
        return res.status(400).json({ error: 'Enter a valid Business Owner email address.' });
      }
      if (msg === 'OWNER_PASSWORD_SHORT') {
        return res.status(400).json({ error: 'Owner password must be at least 6 characters.' });
      }
      console.error('Create hospitality card error:', err);
      res.status(500).json({ error: 'Failed to create hospitality NFC card.' });
    }
  });

  return router;
}
