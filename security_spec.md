# Security Specification (Phase 0)

## 1. Data Invariants
1. **Default Deny**: Any unmatched path in Firestore is denied for both read and write.
2. **Verified Identity Only**: All authenticated admin and card-owner operations require `request.auth != null && request.auth.token.email_verified == true`.
3. **Strict PII Isolation**: `public_cards/{serialId}` must never expose `ownerEmail`, `ownerName`, `ownerBusinessName`, or `customer_*` PII, and `allow list` is disabled (`false`) on `public_cards` and `public_menus` to prevent scraping.
4. **Tiered Card Update Isolation**:
   - Admins may manage all cards, batches, templates, settings, customers, assignments, and hospitality venues.
   - Card Owners may ONLY read and update cards where `resource.data.ownerEmail == request.auth.token.email`, and on update may ONLY mutate the 12 landing-page/media/destination fields (`headline`, `subheadline`, `landing_title`, `google_review_url`, `landing_description`, `website_url`, `phone`, `whatsapp`, `email`, `address`, `logo_url`, `cover_image_url`, `destinations`, `updatedAt`). Serial ID, plan tier, status, print format, NFC hardware settings, and ownership fields remain immutable to owners.
5. **Immutable Audit & Analytics Events**: `public_scan_events`, `public_click_events`, and `activity_logs` are strictly append-only (`update: false, delete: false`).
6. **Temporal & Structural Integrity**: Document IDs must pass `^[a-zA-Z0-9_-]+$` (`<= 128` chars), `createdAt` must equal `request.time` on creation and remain immutable on update, and every string/list enforces strict size bounds.
7. **Zero-PII Bounded Counters (`public_card_stats`)**: Aggregate card scan/click counters (`total_scans`, `qr_scans_count`, `nfc_taps_count`, `unique_scans`, `total_clicks`) enforce monotonic `+0/+1` increment bounds per public event with `list: false`, zero PII, and capped arrays/maps (`daily_counts <= 60`, `platform_clicks <= 30`, `recent_scans <= 25`).

## 2. Dirty Dozen Adversarial Payloads
1. **Shadow Admin Claim**: Signed-in non-admin user tries creating `/admins/{uid}` with `role: "super_admin"` -> Denied (requires bootstrap admin email or matching invite).
2. **Unverified Email Spoofing**: User with `email: "rushikeshdhole334@gmail.com"` and `email_verified: false` tries reading `/cards` -> Denied (`email_verified == true` required).
3. **Cross-Owner Card Access**: Card Owner A (`a@example.com`) tries `get` or `list` on Card Owner B's `/cards/{cardId}` -> Denied (`ownerEmail == request.auth.token.email`).
4. **Owner Plan Escalation (Ghost Field)**: Card Owner tries updating `plan_tier: "customize"` or `serial_id` on their own `/cards/{cardId}` -> Denied (`affectedKeys().hasOnly(...)` blocks non-landing fields).
5. **Owner Ownership Hijack**: Card Owner tries changing `ownerEmail` on `/cards/{cardId}` -> Denied (immutable to owners).
6. **Public Card List Scraping**: Unauthenticated client executes `list` query on `/public_cards` or `/public_menus` -> Denied (`allow list: if false`).
7. **Malicious >1MB String Injection**: Public client tries writing a 900KB `referrer` or `device_type` string into `/public_scan_events/{eventId}` -> Denied (`.size() <= 240` / `<= 40`).
8. **Backdated Timestamp Poisoning**: Client submits `createdAt` from 2020 instead of `serverTimestamp()` -> Denied (`incoming().createdAt == request.time`).
9. **ID Poisoning Attack**: Client targets `/public_cards/invalid$id..` or 300-char ID -> Denied (`isValidId` regex & length check).
10. **Scan Event Tampering**: Client tries `update` or `delete` on `/public_scan_events/{eventId}` -> Denied (`allow update, delete: if false`).
11. **Unbounded Array Exhaustion**: Admin/Owner tries writing 500 items into `destinations` on a card -> Denied (`destinations.size() <= 30`).
12. **Orphaned Public Card**: Client tries creating `/public_cards/{serialId}` pointing to a non-existent `card_doc_id` -> Denied (`existsAfter` fails).
