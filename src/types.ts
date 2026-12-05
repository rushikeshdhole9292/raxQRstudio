export type AdminRole = 'super_admin' | 'admin' | 'editor';

export type PlanTier = 'basic' | 'premium' | 'customize';

export type CardStatus =
  | 'active'
  | 'inactive'
  | 'draft'
  | 'assigned'
  | 'unassigned'
  | 'archived';

export type PrintFormat = '4x4' | '4x6' | '4.72x4.72';

export type PresetCardStyleId =
  | 'basic-white-pvc'
  | 'basic-black-pvc'
  | 'basic-kraft'
  | 'premium-24k-gold-blue'
  | 'premium-chameleon-metal'
  | 'premium-platinum-map';

export type VerificationStatus = 'unverified' | 'pending' | 'verified';

export interface AdminUser {
  id: number;
  email: string;
  name: string;
  role: AdminRole;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface CardOwner {
  id: number;
  email: string;
  name: string;
  business_name: string;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface Customer {
  id: number;
  name: string;
  email: string;
  phone: string;
  company: string;
  notes: string;
  assigned_cards_count?: number;
  created_at: string;
  updated_at: string;
}

export interface TemplateConfig {
  qrXPercent: number; // center X % (0-100)
  qrYPercent: number; // center Y % (0-100)
  qrSizePercent: number; // width % relative to min(cardWidth, cardHeight)
  backgroundColor: string;
  textColor: string;
  accentColor: string;
  borderColor: string;
  serialIdColor?: string;
  presetCardStyle?: PresetCardStyleId;
  qrDarkColor?: string;
  qrLightColor?: string;
  showLogo: boolean;
  showBusinessName: boolean;
  showHeadline: boolean;
  showSubheadline: boolean;
  showSerialId: boolean;
  showCtaFooter: boolean;
  cardHeaderText?: string;
  cardSubtext?: string;
  layoutVariant: 'classic-light' | 'obsidian-gold' | 'ivory-frame' | 'custom-image' | 'split-preset';
}

export interface QrTemplate {
  id: number;
  name: string;
  description: string;
  plan_tier?: PlanTier;
  price_inr?: number;
  print_format: PrintFormat;
  background_image_url: string;
  config_json: string;
  config?: TemplateConfig;
  is_default: number;
  is_system: number;
  created_at: string;
}

export interface QrBatch {
  id: number;
  batch_name: string;
  batch_title: string;
  business_name: string;
  prefix: string;
  quantity: number;
  template_id: number | null;
  plan_tier?: PlanTier;
  print_format: PrintFormat;
  nfc_enabled?: number;
  created_by: number | null;
  created_at: string;
}

export interface QrDestination {
  id: number;
  qr_card_id: number;
  platform_name: string;
  custom_label: string;
  url: string;
  custom_icon: string;
  display_order: number;
  is_active: number;
  clicks_count?: number;
  created_at?: string;
}

export interface QrCard {
  id: number;
  card_uuid: string;
  serial_id: string;
  batch_id: number | null;
  template_id: number | null;
  customer_id: number | null;
  owner_id?: number | null;
  hospitality_business_id?: number | null;
  plan_tier?: PlanTier;
  business_name: string;
  card_title: string;
  card_description: string;
  headline: string;
  subheadline: string;
  landing_title: string;
  landing_description: string;
  google_review_url: string;
  website_url: string;
  phone: string;
  whatsapp?: string;
  email: string;
  address: string;
  logo_url: string;
  cover_image_url: string;
  upi_id?: string;
  pay_phone?: string;
  bank_account_number?: string;
  bank_ifsc_code?: string;
  upi_payee_name?: string;
  upi_amount?: string;
  upi_note?: string;
  custom_card_artwork_url?: string;
  custom_card_config_json?: string;
  custom_design_notes?: string;
  print_format: PrintFormat;
  serial_id_color?: string;
  nfc_enabled?: number;
  nfc_tag_uid?: string;
  status: CardStatus;
  verification_status: VerificationStatus;
  is_deleted: number;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  // Joined/aggregated fields
  total_scans?: number;
  qr_scans_count?: number;
  nfc_taps_count?: number;
  unique_scans?: number;
  repeat_scans?: number;
  total_clicks?: number;
  last_scan_at?: string | null;
  active_links_count?: number;
  total_links_count?: number;
  customer_name?: string | null;
  customer_email?: string | null;
  customer_phone?: string | null;
  owner_email?: string | null;
  owner_name?: string | null;
  batch_name?: string | null;
  template_name?: string | null;
  destinations?: QrDestination[];
}

export interface QrScan {
  id: number;
  qr_card_id: number;
  serial_id: string;
  business_name: string;
  scanned_at: string;
  device_type: string;
  os: string;
  browser: string;
  referrer: string;
  country: string;
  city: string;
  visitor_hash: string;
  is_unique_visitor: number;
  scan_source?: 'qr' | 'nfc';
}

export interface CardAssignment {
  id: number;
  qr_card_id: number;
  customer_id: number;
  serial_id?: string;
  business_name?: string;
  customer_name?: string;
  customer_email?: string;
  customer_phone?: string;
  assigned_by: number | null;
  assigned_at: string;
  unassigned_at: string | null;
  verification_status: VerificationStatus;
  activation_status: 'active' | 'inactive';
  notes: string;
}

export interface CardActivityLog {
  id: number;
  admin_user_id: number | null;
  admin_name?: string | null;
  admin_email?: string | null;
  qr_card_id: number | null;
  action_type: string;
  entity_type: string;
  entity_id: string;
  details_json: string;
  created_at: string;
}

export interface PlatformSettings {
  platform_name: string;
  logo_url: string;
  admin_email: string;
  contact_phone: string;
  contact_address: string;
  timezone: string;
  default_language: string;
  serial_prefix: string;
  default_qr_status: CardStatus;
  default_qr_format: PrintFormat;
  qr_error_correction: 'L' | 'M' | 'Q' | 'H';
  default_qr_size: number;
  default_template_id: number | null;
  print_margin_inches: number;
  export_dpi: number;
  scan_tracking_enabled: boolean;
  unique_visitor_tracking_enabled: boolean;
  analytics_retention_days: number;
}

export interface DashboardAnalytics {
  summary: {
    totalCards: number;
    activeCards: number;
    inactiveCards: number;
    uniqueCards: number;
    recordedScans: number;
    qrScans?: number;
    nfcTaps?: number;
    uniqueScans: number;
    destinationClicks: number;
    bulkGeneratedCards: number;
    assignedCards: number;
    unassignedCards: number;
  };
  dailyScans: Array<{ date: string; scans: number; uniqueScans: number; clicks: number }>;
  weeklyScans: Array<{ week: string; scans: number; clicks: number }>;
  monthlyScans: Array<{ month: string; scans: number; clicks: number }>;
  topCards: Array<{
    id: number;
    serial_id: string;
    business_name: string;
    card_title: string;
    scans: number;
    unique_scans: number;
    clicks: number;
  }>;
  topBusinesses: Array<{ business_name: string; cards: number; scans: number; clicks: number }>;
  deviceBreakdown: Array<{ name: string; value: number }>;
  browserBreakdown: Array<{ name: string; value: number }>;
  locationBreakdown: Array<{ country: string; city: string; scans: number }>;
  destinationClickBreakdown: Array<{ platform_name: string; clicks: number }>;
}

export interface ReviewSuggestion {
  title: string;
  tone: string;
  text: string;
}

export interface ReviewAssistantResponse {
  reply: string;
  reviews: ReviewSuggestion[];
}

export type HospitalityCategory = 'restobar' | 'restaurant' | 'hotel' | 'bar' | 'lodge';

export type DietaryType = 'veg' | 'non_veg' | 'egg' | 'drink' | 'room' | 'none';

export interface HospitalityBusiness {
  id: number;
  slug: string;
  name: string;
  category: HospitalityCategory;
  tagline: string;
  description: string;
  cuisine_or_specialty: string;
  address: string;
  city: string;
  phone: string;
  email: string;
  website_url: string;
  google_review_url: string;
  instagram_url: string;
  opening_hours: string;
  logo_url: string;
  cover_image_url: string;
  menu_title: string;
  menu_subtitle: string;
  menu_pdf_url: string;
  is_active: number;
  created_at: string;
  updated_at: string;
  menu_items_count?: number;
  nfc_cards_count?: number;
  total_scans?: number;
}

export interface HospitalityMenuItem {
  id: number;
  business_id: number;
  category_name: string;
  item_name: string;
  description: string;
  price_inr: number;
  dietary_type: DietaryType;
  is_bestseller: number;
  is_available: number;
  image_url: string;
  display_order: number;
  created_at: string;
}


