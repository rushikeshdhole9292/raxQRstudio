import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { formatSerialId, parseSerialNumber } from '../src/lib/qrLogic.ts';
import { PACKAGE_DEFINITIONS, SPLIT_PRESET_CARDS } from '../src/lib/packages.ts';

const DATA_DIR = process.env.DATA_DIR?.trim()
  ? path.resolve(process.env.DATA_DIR.trim())
  : path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'raxqr.db');

export const db = new Database(DB_PATH);
db.pragma('busy_timeout = 5000');
db.pragma('journal_mode = DELETE');
db.pragma('synchronous = NORMAL');
db.pragma('foreign_keys = ON');

export function checkpointDatabase() {
  try {
    const modeRow = db.pragma('journal_mode', { simple: true });
    if (String(modeRow).toLowerCase() === 'wal') {
      db.pragma('wal_checkpoint(TRUNCATE)');
    }
  } catch {
    // Ignore checkpoint errors
  }
}

export function initializeDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admin_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'admin' CHECK (role IN ('super_admin', 'admin', 'editor')),
      reset_token_hash TEXT,
      reset_expires_at TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS admin_sessions (
      id TEXT PRIMARY KEY,
      admin_user_id INTEGER NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
      user_agent TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL,
      revoked_at TEXT
    );

    CREATE TABLE IF NOT EXISTS customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      company TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS card_owners (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      business_name TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS owner_sessions (
      id TEXT PRIMARY KEY,
      owner_id INTEGER NOT NULL REFERENCES card_owners(id) ON DELETE CASCADE,
      user_agent TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL,
      revoked_at TEXT
    );

    CREATE TABLE IF NOT EXISTS qr_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      plan_tier TEXT NOT NULL DEFAULT 'basic' CHECK (plan_tier IN ('basic', 'premium', 'customize')),
      price_inr INTEGER NOT NULL DEFAULT 999,
      print_format TEXT NOT NULL DEFAULT '4.72x4.72' CHECK (print_format IN ('4x4', '4x6', '4.72x4.72')),
      background_image_url TEXT NOT NULL DEFAULT '',
      config_json TEXT NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 0,
      is_system INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS qr_batches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      batch_name TEXT NOT NULL,
      batch_title TEXT NOT NULL DEFAULT '',
      business_name TEXT NOT NULL,
      prefix TEXT NOT NULL DEFAULT 'RAX',
      quantity INTEGER NOT NULL,
      template_id INTEGER REFERENCES qr_templates(id) ON DELETE SET NULL,
      plan_tier TEXT NOT NULL DEFAULT 'basic' CHECK (plan_tier IN ('basic', 'premium', 'customize')),
      print_format TEXT NOT NULL DEFAULT '4.72x4.72' CHECK (print_format IN ('4x4', '4x6', '4.72x4.72')),
      nfc_enabled INTEGER NOT NULL DEFAULT 1,
      created_by INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS qr_cards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      card_uuid TEXT NOT NULL UNIQUE,
      serial_id TEXT NOT NULL UNIQUE,
      batch_id INTEGER REFERENCES qr_batches(id) ON DELETE SET NULL,
      template_id INTEGER REFERENCES qr_templates(id) ON DELETE SET NULL,
      customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
      owner_id INTEGER REFERENCES card_owners(id) ON DELETE SET NULL,
      plan_tier TEXT NOT NULL DEFAULT 'basic' CHECK (plan_tier IN ('basic', 'premium', 'customize')),
      business_name TEXT NOT NULL,
      card_title TEXT NOT NULL,
      card_description TEXT NOT NULL DEFAULT '',
      headline TEXT NOT NULL DEFAULT '',
      subheadline TEXT NOT NULL DEFAULT '',
      landing_title TEXT NOT NULL DEFAULT '',
      landing_description TEXT NOT NULL DEFAULT '',
      google_review_url TEXT NOT NULL DEFAULT '',
      website_url TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      whatsapp TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      logo_url TEXT NOT NULL DEFAULT '',
      cover_image_url TEXT NOT NULL DEFAULT '',
      custom_card_artwork_url TEXT NOT NULL DEFAULT '',
      custom_card_config_json TEXT NOT NULL DEFAULT '{}',
      custom_design_notes TEXT NOT NULL DEFAULT '',
      print_format TEXT NOT NULL DEFAULT '4.72x4.72' CHECK (print_format IN ('4x4', '4x6', '4.72x4.72')),
      serial_id_color TEXT NOT NULL DEFAULT '',
      nfc_enabled INTEGER NOT NULL DEFAULT 1,
      nfc_tag_uid TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'draft', 'assigned', 'unassigned', 'archived')),
      verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified', 'pending', 'verified')),
      is_deleted INTEGER NOT NULL DEFAULT 0,
      deleted_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS qr_destinations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      qr_card_id INTEGER NOT NULL REFERENCES qr_cards(id) ON DELETE CASCADE,
      platform_name TEXT NOT NULL,
      custom_label TEXT NOT NULL,
      url TEXT NOT NULL,
      custom_icon TEXT NOT NULL DEFAULT 'link',
      display_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS qr_scans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      qr_card_id INTEGER NOT NULL REFERENCES qr_cards(id) ON DELETE CASCADE,
      serial_id TEXT NOT NULL,
      business_name TEXT NOT NULL,
      scanned_at TEXT NOT NULL DEFAULT (datetime('now')),
      device_type TEXT NOT NULL DEFAULT 'Unknown',
      os TEXT NOT NULL DEFAULT 'Unknown',
      browser TEXT NOT NULL DEFAULT 'Unknown',
      referrer TEXT NOT NULL DEFAULT '',
      country TEXT NOT NULL DEFAULT 'Unknown',
      city TEXT NOT NULL DEFAULT 'Unknown',
      visitor_hash TEXT NOT NULL,
      is_unique_visitor INTEGER NOT NULL DEFAULT 1,
      scan_source TEXT NOT NULL DEFAULT 'qr'
    );

    CREATE TABLE IF NOT EXISTS qr_destination_clicks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      qr_card_id INTEGER NOT NULL REFERENCES qr_cards(id) ON DELETE CASCADE,
      destination_id INTEGER REFERENCES qr_destinations(id) ON DELETE SET NULL,
      platform_name TEXT NOT NULL,
      destination_label TEXT NOT NULL,
      clicked_at TEXT NOT NULL DEFAULT (datetime('now')),
      device_type TEXT NOT NULL DEFAULT 'Unknown',
      visitor_hash TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS card_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      qr_card_id INTEGER NOT NULL REFERENCES qr_cards(id) ON DELETE CASCADE,
      customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
      assigned_by INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
      assigned_at TEXT NOT NULL DEFAULT (datetime('now')),
      unassigned_at TEXT,
      verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('unverified', 'pending', 'verified')),
      activation_status TEXT NOT NULL DEFAULT 'active' CHECK (activation_status IN ('active', 'inactive')),
      notes TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS card_activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_user_id INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
      qr_card_id INTEGER REFERENCES qr_cards(id) ON DELETE SET NULL,
      action_type TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL DEFAULT '',
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS platform_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS hospitality_businesses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'restobar' CHECK (category IN ('restobar', 'restaurant', 'hotel', 'bar', 'lodge')),
      tagline TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      cuisine_or_specialty TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      whatsapp TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      website_url TEXT NOT NULL DEFAULT '',
      google_review_url TEXT NOT NULL DEFAULT '',
      instagram_url TEXT NOT NULL DEFAULT '',
      opening_hours TEXT NOT NULL DEFAULT '',
      logo_url TEXT NOT NULL DEFAULT '',
      cover_image_url TEXT NOT NULL DEFAULT '',
      menu_title TEXT NOT NULL DEFAULT 'Digital Menu',
      menu_subtitle TEXT NOT NULL DEFAULT '',
      menu_pdf_url TEXT NOT NULL DEFAULT '',
      bot_enabled INTEGER NOT NULL DEFAULT 1,
      bot_messages_per_week INTEGER NOT NULL DEFAULT 2 CHECK (bot_messages_per_week IN (1, 2)),
      bot_tone TEXT NOT NULL DEFAULT 'spicy_hinglish',
      bot_sender_name TEXT NOT NULL DEFAULT '',
      whatsapp_phone_number_id TEXT NOT NULL DEFAULT '',
      bot_auto_reply_enabled INTEGER NOT NULL DEFAULT 1,
      bot_send_days TEXT NOT NULL DEFAULT 'tue,fri',
      bot_send_hour INTEGER NOT NULL DEFAULT 18,
      bot_last_auto_run_at TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS hospitality_menu_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      business_id INTEGER NOT NULL REFERENCES hospitality_businesses(id) ON DELETE CASCADE,
      category_name TEXT NOT NULL DEFAULT 'Chef Specials',
      item_name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      price_inr INTEGER NOT NULL DEFAULT 0,
      dietary_type TEXT NOT NULL DEFAULT 'veg' CHECK (dietary_type IN ('veg', 'non_veg', 'egg', 'drink', 'room', 'none')),
      is_bestseller INTEGER NOT NULL DEFAULT 0,
      is_available INTEGER NOT NULL DEFAULT 1,
      image_url TEXT NOT NULL DEFAULT '',
      display_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS hospitality_customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      business_id INTEGER NOT NULL REFERENCES hospitality_businesses(id) ON DELETE CASCADE,
      customer_name TEXT NOT NULL DEFAULT 'Guest',
      whatsapp_number TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      opted_in INTEGER NOT NULL DEFAULT 1,
      visit_count INTEGER NOT NULL DEFAULT 1,
      last_bot_sent_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(business_id, whatsapp_number)
    );

    CREATE TABLE IF NOT EXISTS hospitality_offer_campaigns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      business_id INTEGER NOT NULL REFERENCES hospitality_businesses(id) ON DELETE CASCADE,
      offer_title TEXT NOT NULL,
      offer_message TEXT NOT NULL,
      sent_count INTEGER NOT NULL DEFAULT 0,
      queued_count INTEGER NOT NULL DEFAULT 0,
      failed_count INTEGER NOT NULL DEFAULT 0,
      created_by INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS hospitality_whatsapp_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      business_id INTEGER NOT NULL REFERENCES hospitality_businesses(id) ON DELETE CASCADE,
      customer_id INTEGER REFERENCES hospitality_customers(id) ON DELETE SET NULL,
      whatsapp_number TEXT NOT NULL,
      message_type TEXT NOT NULL CHECK (message_type IN ('weekly_bot', 'offer_broadcast', 'auto_reply')),
      direction TEXT NOT NULL DEFAULT 'outbound' CHECK (direction IN ('outbound', 'inbound')),
      sender_label TEXT NOT NULL DEFAULT '',
      campaign_id INTEGER REFERENCES hospitality_offer_campaigns(id) ON DELETE SET NULL,
      message_body TEXT NOT NULL,
      fingerprint TEXT NOT NULL DEFAULT '',
      delivery_status TEXT NOT NULL DEFAULT 'channel_pending' CHECK (delivery_status IN ('sent', 'queued_manual', 'channel_pending', 'failed', 'received')),
      provider_message_id TEXT NOT NULL DEFAULT '',
      error_message TEXT NOT NULL DEFAULT '',
      sent_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_qr_cards_serial ON qr_cards(serial_id);
    CREATE INDEX IF NOT EXISTS idx_qr_cards_status ON qr_cards(status, is_deleted);
    CREATE INDEX IF NOT EXISTS idx_qr_cards_batch ON qr_cards(batch_id);
    CREATE INDEX IF NOT EXISTS idx_qr_cards_customer ON qr_cards(customer_id);
    CREATE INDEX IF NOT EXISTS idx_qr_dest_card ON qr_destinations(qr_card_id, display_order);
    CREATE INDEX IF NOT EXISTS idx_qr_scans_card_time ON qr_scans(qr_card_id, scanned_at);
    CREATE INDEX IF NOT EXISTS idx_qr_scans_visitor ON qr_scans(qr_card_id, visitor_hash);
    CREATE INDEX IF NOT EXISTS idx_qr_clicks_card_time ON qr_destination_clicks(qr_card_id, clicked_at);
    CREATE INDEX IF NOT EXISTS idx_assignments_card ON card_assignments(qr_card_id, unassigned_at);
    CREATE INDEX IF NOT EXISTS idx_activity_created ON card_activity_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_hosp_menu_biz ON hospitality_menu_items(business_id, display_order);
    CREATE INDEX IF NOT EXISTS idx_hosp_cust_biz ON hospitality_customers(business_id, opted_in);
    CREATE INDEX IF NOT EXISTS idx_hosp_msg_biz_time ON hospitality_whatsapp_messages(business_id, sent_at DESC);
    CREATE INDEX IF NOT EXISTS idx_hosp_msg_cust_type ON hospitality_whatsapp_messages(customer_id, message_type, sent_at DESC);
  `);

  const tplCols = db.prepare(`PRAGMA table_info(qr_templates)`).all() as Array<{ name: string }>;
  if (!tplCols.some((c) => c.name === 'plan_tier')) {
    db.exec(`ALTER TABLE qr_templates ADD COLUMN plan_tier TEXT NOT NULL DEFAULT 'basic'`);
  }
  if (!tplCols.some((c) => c.name === 'price_inr')) {
    db.exec(`ALTER TABLE qr_templates ADD COLUMN price_inr INTEGER NOT NULL DEFAULT 999`);
  }

  const qrCardCols = db.prepare(`PRAGMA table_info(qr_cards)`).all() as Array<{ name: string }>;
  if (!qrCardCols.some((c) => c.name === 'serial_id_color')) {
    db.exec(`ALTER TABLE qr_cards ADD COLUMN serial_id_color TEXT NOT NULL DEFAULT ''`);
  }
  if (!qrCardCols.some((c) => c.name === 'nfc_enabled')) {
    db.exec(`ALTER TABLE qr_cards ADD COLUMN nfc_enabled INTEGER NOT NULL DEFAULT 1`);
  }
  if (!qrCardCols.some((c) => c.name === 'nfc_tag_uid')) {
    db.exec(`ALTER TABLE qr_cards ADD COLUMN nfc_tag_uid TEXT NOT NULL DEFAULT ''`);
  }
  if (!qrCardCols.some((c) => c.name === 'plan_tier')) {
    db.exec(`ALTER TABLE qr_cards ADD COLUMN plan_tier TEXT NOT NULL DEFAULT 'basic'`);
  }
  if (!qrCardCols.some((c) => c.name === 'custom_card_artwork_url')) {
    db.exec(`ALTER TABLE qr_cards ADD COLUMN custom_card_artwork_url TEXT NOT NULL DEFAULT ''`);
  }
  if (!qrCardCols.some((c) => c.name === 'custom_card_config_json')) {
    db.exec(`ALTER TABLE qr_cards ADD COLUMN custom_card_config_json TEXT NOT NULL DEFAULT '{}'`);
  }
  if (!qrCardCols.some((c) => c.name === 'custom_design_notes')) {
    db.exec(`ALTER TABLE qr_cards ADD COLUMN custom_design_notes TEXT NOT NULL DEFAULT ''`);
  }
  if (!qrCardCols.some((c) => c.name === 'owner_id')) {
    db.exec(`ALTER TABLE qr_cards ADD COLUMN owner_id INTEGER REFERENCES card_owners(id) ON DELETE SET NULL`);
  }

  const batchCols = db.prepare(`PRAGMA table_info(qr_batches)`).all() as Array<{ name: string }>;
  if (!batchCols.some((c) => c.name === 'nfc_enabled')) {
    db.exec(`ALTER TABLE qr_batches ADD COLUMN nfc_enabled INTEGER NOT NULL DEFAULT 1`);
  }
  if (!batchCols.some((c) => c.name === 'plan_tier')) {
    db.exec(`ALTER TABLE qr_batches ADD COLUMN plan_tier TEXT NOT NULL DEFAULT 'basic'`);
  }

  const scanCols = db.prepare(`PRAGMA table_info(qr_scans)`).all() as Array<{ name: string }>;
  if (!scanCols.some((c) => c.name === 'scan_source')) {
    db.exec(`ALTER TABLE qr_scans ADD COLUMN scan_source TEXT NOT NULL DEFAULT 'qr'`);
    db.exec(`UPDATE qr_scans SET scan_source = 'nfc' WHERE referrer = 'nfc-tap'`);
  }

  db.exec(`CREATE INDEX IF NOT EXISTS idx_qr_cards_owner ON qr_cards(owner_id)`);

  migratePrintFormatCheckConstraint();

  const postMigrateCols = db.prepare(`PRAGMA table_info(qr_cards)`).all() as Array<{ name: string }>;
  if (!postMigrateCols.some((c) => c.name === 'hospitality_business_id')) {
    db.exec(
      `ALTER TABLE qr_cards ADD COLUMN hospitality_business_id INTEGER REFERENCES hospitality_businesses(id) ON DELETE SET NULL`
    );
  }
  db.exec(`CREATE INDEX IF NOT EXISTS idx_qr_cards_hospitality ON qr_cards(hospitality_business_id)`);

  const hospBizCols = db.prepare(`PRAGMA table_info(hospitality_businesses)`).all() as Array<{ name: string }>;
  if (!hospBizCols.some((c) => c.name === 'bot_sender_name')) {
    db.exec(`ALTER TABLE hospitality_businesses ADD COLUMN bot_sender_name TEXT NOT NULL DEFAULT ''`);
  }
  if (!hospBizCols.some((c) => c.name === 'whatsapp_phone_number_id')) {
    db.exec(`ALTER TABLE hospitality_businesses ADD COLUMN whatsapp_phone_number_id TEXT NOT NULL DEFAULT ''`);
  }
  if (!hospBizCols.some((c) => c.name === 'bot_auto_reply_enabled')) {
    db.exec(`ALTER TABLE hospitality_businesses ADD COLUMN bot_auto_reply_enabled INTEGER NOT NULL DEFAULT 1`);
  }
  if (!hospBizCols.some((c) => c.name === 'bot_send_days')) {
    db.exec(`ALTER TABLE hospitality_businesses ADD COLUMN bot_send_days TEXT NOT NULL DEFAULT 'tue,fri'`);
  }
  if (!hospBizCols.some((c) => c.name === 'bot_send_hour')) {
    db.exec(`ALTER TABLE hospitality_businesses ADD COLUMN bot_send_hour INTEGER NOT NULL DEFAULT 18`);
  }
  if (!hospBizCols.some((c) => c.name === 'bot_last_auto_run_at')) {
    db.exec(`ALTER TABLE hospitality_businesses ADD COLUMN bot_last_auto_run_at TEXT`);
  }

  db.exec(`
    UPDATE hospitality_businesses
    SET bot_sender_name = name || ' Bot'
    WHERE TRIM(COALESCE(bot_sender_name, '')) = ''
  `);
  db.exec(`
    UPDATE hospitality_businesses
    SET bot_send_days = CASE WHEN bot_messages_per_week = 1 THEN 'fri' ELSE 'tue,fri' END
    WHERE TRIM(COALESCE(bot_send_days, '')) = ''
  `);

  migrateHospitalityWhatsappMessagesSchema();

  seedInitialData();
  checkpointDatabase();
}

function migrateHospitalityWhatsappMessagesSchema() {
  const msgSchema = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'hospitality_whatsapp_messages'`)
    .get() as { sql?: string } | undefined;

  if (!msgSchema?.sql || (msgSchema.sql.includes('auto_reply') && msgSchema.sql.includes('channel_pending'))) {
    return;
  }

  db.pragma('foreign_keys = OFF');
  try {
    db.transaction(() => {
      db.exec(`
        CREATE TABLE hospitality_whatsapp_messages_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          business_id INTEGER NOT NULL REFERENCES hospitality_businesses(id) ON DELETE CASCADE,
          customer_id INTEGER REFERENCES hospitality_customers(id) ON DELETE SET NULL,
          whatsapp_number TEXT NOT NULL,
          message_type TEXT NOT NULL CHECK (message_type IN ('weekly_bot', 'offer_broadcast', 'auto_reply')),
          direction TEXT NOT NULL DEFAULT 'outbound' CHECK (direction IN ('outbound', 'inbound')),
          sender_label TEXT NOT NULL DEFAULT '',
          campaign_id INTEGER REFERENCES hospitality_offer_campaigns(id) ON DELETE SET NULL,
          message_body TEXT NOT NULL,
          fingerprint TEXT NOT NULL DEFAULT '',
          delivery_status TEXT NOT NULL DEFAULT 'channel_pending' CHECK (delivery_status IN ('sent', 'queued_manual', 'channel_pending', 'failed', 'received')),
          provider_message_id TEXT NOT NULL DEFAULT '',
          error_message TEXT NOT NULL DEFAULT '',
          sent_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        INSERT INTO hospitality_whatsapp_messages_new (
          id, business_id, customer_id, whatsapp_number, message_type,
          campaign_id, message_body, fingerprint, delivery_status,
          provider_message_id, error_message, sent_at
        )
        SELECT
          id, business_id, customer_id, whatsapp_number, message_type,
          campaign_id, message_body, fingerprint, delivery_status,
          provider_message_id, error_message, sent_at
        FROM hospitality_whatsapp_messages;

        DROP TABLE hospitality_whatsapp_messages;
        ALTER TABLE hospitality_whatsapp_messages_new RENAME TO hospitality_whatsapp_messages;

        CREATE INDEX IF NOT EXISTS idx_hosp_msg_biz_time ON hospitality_whatsapp_messages(business_id, sent_at DESC);
        CREATE INDEX IF NOT EXISTS idx_hosp_msg_cust_type ON hospitality_whatsapp_messages(customer_id, message_type, sent_at DESC);
      `);
    })();
  } finally {
    db.pragma('foreign_keys = ON');
  }
}

function migratePrintFormatCheckConstraint() {
  const cardSchema = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'qr_cards'`)
    .get() as { sql?: string } | undefined;

  if (!cardSchema?.sql || cardSchema.sql.includes('4.72x4.72')) {
    return;
  }

  db.pragma('foreign_keys = OFF');
  try {
    db.transaction(() => {
      db.exec(`
        CREATE TABLE qr_templates_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          plan_tier TEXT NOT NULL DEFAULT 'basic' CHECK (plan_tier IN ('basic', 'premium', 'customize')),
          price_inr INTEGER NOT NULL DEFAULT 999,
          print_format TEXT NOT NULL DEFAULT '4.72x4.72' CHECK (print_format IN ('4x4', '4x6', '4.72x4.72')),
          background_image_url TEXT NOT NULL DEFAULT '',
          config_json TEXT NOT NULL,
          is_default INTEGER NOT NULL DEFAULT 0,
          is_system INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        INSERT INTO qr_templates_new (
          id, name, description, plan_tier, price_inr, print_format,
          background_image_url, config_json, is_default, is_system, created_at
        )
        SELECT
          id, name, description, plan_tier, price_inr, print_format,
          background_image_url, config_json, is_default, is_system, created_at
        FROM qr_templates;

        DROP TABLE qr_templates;
        ALTER TABLE qr_templates_new RENAME TO qr_templates;

        CREATE TABLE qr_batches_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          batch_name TEXT NOT NULL,
          batch_title TEXT NOT NULL DEFAULT '',
          business_name TEXT NOT NULL,
          prefix TEXT NOT NULL DEFAULT 'RAX',
          quantity INTEGER NOT NULL,
          template_id INTEGER REFERENCES qr_templates(id) ON DELETE SET NULL,
          plan_tier TEXT NOT NULL DEFAULT 'basic' CHECK (plan_tier IN ('basic', 'premium', 'customize')),
          print_format TEXT NOT NULL DEFAULT '4.72x4.72' CHECK (print_format IN ('4x4', '4x6', '4.72x4.72')),
          nfc_enabled INTEGER NOT NULL DEFAULT 1,
          created_by INTEGER REFERENCES admin_users(id) ON DELETE SET NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        INSERT INTO qr_batches_new (
          id, batch_name, batch_title, business_name, prefix, quantity,
          template_id, plan_tier, print_format, nfc_enabled, created_by, created_at
        )
        SELECT
          id, batch_name, batch_title, business_name, prefix, quantity,
          template_id, plan_tier, print_format, nfc_enabled, created_by, created_at
        FROM qr_batches;

        DROP TABLE qr_batches;
        ALTER TABLE qr_batches_new RENAME TO qr_batches;

        CREATE TABLE qr_cards_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          card_uuid TEXT NOT NULL UNIQUE,
          serial_id TEXT NOT NULL UNIQUE,
          batch_id INTEGER REFERENCES qr_batches(id) ON DELETE SET NULL,
          template_id INTEGER REFERENCES qr_templates(id) ON DELETE SET NULL,
          customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
          owner_id INTEGER REFERENCES card_owners(id) ON DELETE SET NULL,
          plan_tier TEXT NOT NULL DEFAULT 'basic' CHECK (plan_tier IN ('basic', 'premium', 'customize')),
          business_name TEXT NOT NULL,
          card_title TEXT NOT NULL,
          card_description TEXT NOT NULL DEFAULT '',
          headline TEXT NOT NULL DEFAULT '',
          subheadline TEXT NOT NULL DEFAULT '',
          landing_title TEXT NOT NULL DEFAULT '',
          landing_description TEXT NOT NULL DEFAULT '',
          google_review_url TEXT NOT NULL DEFAULT '',
          website_url TEXT NOT NULL DEFAULT '',
          phone TEXT NOT NULL DEFAULT '',
          whatsapp TEXT NOT NULL DEFAULT '',
          email TEXT NOT NULL DEFAULT '',
          address TEXT NOT NULL DEFAULT '',
          logo_url TEXT NOT NULL DEFAULT '',
          cover_image_url TEXT NOT NULL DEFAULT '',
          custom_card_artwork_url TEXT NOT NULL DEFAULT '',
          custom_card_config_json TEXT NOT NULL DEFAULT '{}',
          custom_design_notes TEXT NOT NULL DEFAULT '',
          print_format TEXT NOT NULL DEFAULT '4.72x4.72' CHECK (print_format IN ('4x4', '4x6', '4.72x4.72')),
          serial_id_color TEXT NOT NULL DEFAULT '',
          nfc_enabled INTEGER NOT NULL DEFAULT 1,
          nfc_tag_uid TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'draft', 'assigned', 'unassigned', 'archived')),
          verification_status TEXT NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified', 'pending', 'verified')),
          is_deleted INTEGER NOT NULL DEFAULT 0,
          deleted_at TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        INSERT INTO qr_cards_new (
          id, card_uuid, serial_id, batch_id, template_id, customer_id, owner_id, plan_tier,
          business_name, card_title, card_description, headline, subheadline,
          landing_title, landing_description, google_review_url, website_url,
          phone, whatsapp, email, address, logo_url, cover_image_url,
          custom_card_artwork_url, custom_card_config_json, custom_design_notes,
          print_format, serial_id_color, nfc_enabled, nfc_tag_uid, status,
          verification_status, is_deleted, deleted_at, created_at, updated_at
        )
        SELECT
          id, card_uuid, serial_id, batch_id, template_id, customer_id, owner_id, plan_tier,
          business_name, card_title, card_description, headline, subheadline,
          landing_title, landing_description, google_review_url, website_url,
          phone, whatsapp, email, address, logo_url, cover_image_url,
          custom_card_artwork_url, custom_card_config_json, custom_design_notes,
          print_format, serial_id_color, nfc_enabled, nfc_tag_uid, status,
          verification_status, is_deleted, deleted_at, created_at, updated_at
        FROM qr_cards;

        DROP TABLE qr_cards;
        ALTER TABLE qr_cards_new RENAME TO qr_cards;

        CREATE INDEX IF NOT EXISTS idx_qr_cards_serial ON qr_cards(serial_id);
        CREATE INDEX IF NOT EXISTS idx_qr_cards_status ON qr_cards(status, is_deleted);
        CREATE INDEX IF NOT EXISTS idx_qr_cards_batch ON qr_cards(batch_id);
        CREATE INDEX IF NOT EXISTS idx_qr_cards_customer ON qr_cards(customer_id);
        CREATE INDEX IF NOT EXISTS idx_qr_cards_owner ON qr_cards(owner_id);
      `);
    })();
  } finally {
    db.pragma('foreign_keys = ON');
  }
}

export function allocateSerialIds(prefix: string, count: number): string[] {
  const cleanPrefix = (prefix || 'RAX').trim().toUpperCase().replace(/[^A-Z0-9]/g, '') || 'RAX';
  const rows = db
    .prepare(`SELECT serial_id FROM qr_cards WHERE serial_id LIKE ?`)
    .all(`${cleanPrefix}-%`) as Array<{ serial_id: string }>;

  let maxNum = 0;
  for (const r of rows) {
    const num = parseSerialNumber(r.serial_id, cleanPrefix);
    if (num !== null && num > maxNum) {
      maxNum = num;
    }
  }

  const result: string[] = [];
  for (let i = 1; i <= count; i++) {
    result.push(formatSerialId(cleanPrefix, maxNum + i, 6));
  }
  return result;
}

export function logAdminActivity(
  adminUserId: number | null,
  actionType: string,
  entityType: string,
  entityId: string | number,
  details: Record<string, unknown> = {},
  qrCardId: number | null = null
) {
  db.prepare(
    `INSERT INTO card_activity_logs (admin_user_id, qr_card_id, action_type, entity_type, entity_id, details_json)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(adminUserId, qrCardId, actionType, entityType, String(entityId), JSON.stringify(details));
}

function seedInitialData() {
  // 1. Platform Settings
  const existingSetting = db.prepare(`SELECT key FROM platform_settings WHERE key = 'config'`).get();
  if (!existingSetting) {
    const defaultSettings = {
      platform_name: 'RaxQR Studio',
      logo_url: '',
      admin_email: 'admin@raxqr.studio',
      contact_phone: '+1 (415) 890-4420',
      contact_address: '548 Market St, San Francisco, CA 94104',
      timezone: 'America/Los_Angeles',
      default_language: 'en',
      serial_prefix: 'RAX',
      default_qr_status: 'active',
      default_qr_format: '4x4',
      qr_error_correction: 'H',
      default_qr_size: 48,
      default_template_id: 1,
      print_margin_inches: 0.25,
      export_dpi: 300,
      scan_tracking_enabled: true,
      unique_visitor_tracking_enabled: true,
      analytics_retention_days: 365,
    };
    db.prepare(`INSERT INTO platform_settings (key, value_json) VALUES ('config', ?)`).run(
      JSON.stringify(defaultSettings)
    );
  }

  // 2. Seed/Sync the 7 System Cards across the 3 Packages:
  //    - Basic (₹999): 3 split 4.72x4.72 cards (Standard White PVC, Standard Black PVC, Laminated Kraft Card)
  //    - Premium (₹1,499): 3 split 4.72x4.72 cards (24K Gold & Blue, Chameleon Metal, Platinum Map)
  //    - Customize (₹1,999): 1 Customize Plan Card
  const packageTemplateIds: Record<'basic' | 'premium' | 'customize', number> = {
    basic: 0,
    premium: 0,
    customize: 0,
  };
  const keepIds: number[] = [];

  db.transaction(() => {
    for (const preset of SPLIT_PRESET_CARDS) {
      const priceInr = PACKAGE_DEFINITIONS[preset.planTier].priceInr;
      const existingPreset = db
        .prepare(`SELECT id FROM qr_templates WHERE name = ? AND plan_tier = ? ORDER BY id ASC LIMIT 1`)
        .get(preset.name, preset.planTier) as { id: number } | undefined;

      let presetId: number;
      if (existingPreset) {
        presetId = existingPreset.id;
        db.prepare(
          `UPDATE qr_templates
           SET description = ?, price_inr = ?, print_format = ?, config_json = ?, is_system = 1
           WHERE id = ?`
        ).run(preset.description, priceInr, preset.printFormat, JSON.stringify(preset.config), presetId);
      } else {
        const info = db
          .prepare(
            `INSERT INTO qr_templates (name, description, plan_tier, price_inr, print_format, background_image_url, config_json, is_default, is_system)
             VALUES (?, ?, ?, ?, ?, '', ?, ?, 1)`
          )
          .run(
            preset.name,
            preset.description,
            preset.planTier,
            priceInr,
            preset.printFormat,
            JSON.stringify(preset.config),
            preset.isDefault ? 1 : 0
          );
        presetId = info.lastInsertRowid as number;
      }

      keepIds.push(presetId);
      if (packageTemplateIds[preset.planTier] === 0) {
        packageTemplateIds[preset.planTier] = presetId;
      }
    }

    const custPkg = PACKAGE_DEFINITIONS.customize;
    const existingCust = db
      .prepare(`SELECT id FROM qr_templates WHERE name = ? AND plan_tier = 'customize' ORDER BY id ASC LIMIT 1`)
      .get(custPkg.defaultTemplateName) as { id: number } | undefined;

    if (existingCust) {
      packageTemplateIds.customize = existingCust.id;
      db.prepare(`UPDATE qr_templates SET price_inr = ?, is_system = 1 WHERE id = ?`).run(
        custPkg.priceInr,
        existingCust.id
      );
    } else {
      const info = db
        .prepare(
          `INSERT INTO qr_templates (name, description, plan_tier, price_inr, print_format, background_image_url, config_json, is_default, is_system)
           VALUES (?, ?, 'customize', ?, '4.72x4.72', '', ?, 0, 1)`
        )
        .run(
          custPkg.defaultTemplateName,
          custPkg.defaultTemplateDescription,
          custPkg.priceInr,
          JSON.stringify(custPkg.defaultTemplateConfig)
        );
      packageTemplateIds.customize = info.lastInsertRowid as number;
    }
    keepIds.push(packageTemplateIds.customize);

    const placeholders = keepIds.map(() => '?').join(',');

    // Remap any existing cards/batches that referenced replaced legacy templates onto the matching plan's primary preset card
    const legacyTemplates = db
      .prepare(`SELECT id, name, plan_tier FROM qr_templates WHERE id NOT IN (${placeholders})`)
      .all(...keepIds) as Array<{ id: number; name: string; plan_tier?: string }>;

    if (legacyTemplates.length > 0) {
      for (const oldTpl of legacyTemplates) {
        const lowerName = oldTpl.name.toLowerCase();
        const inferredTier: 'basic' | 'premium' | 'customize' =
          oldTpl.plan_tier === 'premium' || oldTpl.plan_tier === 'customize'
            ? oldTpl.plan_tier
            : lowerName.includes('premium') || lowerName.includes('obsidian') || lowerName.includes('ornate') || lowerName.includes('neon')
              ? 'premium'
              : lowerName.includes('onetapflow') || lowerName.includes('custom')
                ? 'customize'
                : 'basic';

        db.prepare(
          `UPDATE qr_cards
           SET template_id = ?,
               plan_tier = CASE WHEN plan_tier IN ('premium', 'customize') THEN plan_tier ELSE ? END,
               print_format = CASE WHEN ? IN ('basic', 'premium') THEN '4.72x4.72' ELSE print_format END
           WHERE template_id = ?`
        ).run(packageTemplateIds[inferredTier], inferredTier, inferredTier, oldTpl.id);

        db.prepare(
          `UPDATE qr_batches
           SET template_id = ?,
               plan_tier = ?,
               print_format = CASE WHEN ? IN ('basic', 'premium') THEN '4.72x4.72' ELSE print_format END
           WHERE template_id = ?`
        ).run(packageTemplateIds[inferredTier], inferredTier, inferredTier, oldTpl.id);
      }

      db.prepare(`DELETE FROM qr_templates WHERE id NOT IN (${placeholders})`).run(...keepIds);
    }

    // Ensure every card points to a valid template in its plan
    for (const tier of ['basic', 'premium', 'customize'] as const) {
      db.prepare(
        `UPDATE qr_cards SET template_id = ? WHERE plan_tier = ? AND (template_id IS NULL OR template_id NOT IN (${placeholders}))`
      ).run(packageTemplateIds[tier], tier, ...keepIds);
    }

    // Update default_template_id in platform_settings if pointing to a removed preset
    const cfgRow = db.prepare(`SELECT value_json FROM platform_settings WHERE key = 'config'`).get() as
      | { value_json: string }
      | undefined;
    if (cfgRow) {
      try {
        const parsedCfg = JSON.parse(cfgRow.value_json);
        if (!keepIds.includes(Number(parsedCfg.default_template_id))) {
          parsedCfg.default_template_id = packageTemplateIds.basic;
          db.prepare(`UPDATE platform_settings SET value_json = ? WHERE key = 'config'`).run(
            JSON.stringify(parsedCfg)
          );
        }
      } catch {
        // Ignore invalid settings JSON
      }
    }
  })();

  // Zero demo cards, customers, batches, scans, or hospitality venues are seeded.
}


