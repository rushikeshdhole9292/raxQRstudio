import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOwnerCardUpdatePayload,
  OWNER_EDITABLE_CARD_FIELDS,
  sanitizeOwnerDestinations,
  sanitizeOwnerMediaUrl,
} from './ownerCardPermissions';

test('buildOwnerCardUpdatePayload updates only allowlisted public landing page fields and ignores admin fields', () => {
  const existing = {
    headline: 'Old Headline',
    subheadline: 'Old Sub',
    landing_title: 'Old Title',
    landing_description: 'Old Desc',
    google_review_url: 'https://g.page/old',
    website_url: 'https://old.example.com',
    phone: '+91 9800000000',
    whatsapp: '+91 9800000001',
    email: 'old@example.com',
    address: 'Old Street',
    logo_url: '/uploads/old-logo.png',
    cover_image_url: '/uploads/old-cover.png',
    upi_id: 'old@okaxis',
    pay_phone: '+91 9800000002',
    bank_account_number: '111122223333',
    bank_ifsc_code: 'HDFC0000001',
    upi_payee_name: 'Old Store',
    upi_amount: '100',
    upi_note: 'Old Note',
  };

  const payload = buildOwnerCardUpdatePayload(
    {
      headline: '  Fresh Coffee & Pastries  ',
      subheadline: 'Scan to review or follow us',
      landing_title: 'Kinfolk Flagship',
      landing_description: 'Crafted daily in Mumbai.',
      google_review_url: 'https://g.page/r/new-review',
      website_url: 'kinfolk.example.com',
      phone: '+91 9820011223',
      whatsapp: '+91 9820011224',
      email: 'hello@kinfolk.example.com',
      address: '14th Road, Bandra West, Mumbai',
      logo_url: '/uploads/new-logo.png',
      cover_image_url: 'https://cdn.example.com/bg.jpg',
      upi_id: 'kinfolk@ybl',
      pay_phone: ' +91 98200 11225 ',
      bank_account_number: '9988 7766 5544',
      bank_ifsc_code: 'sbin0001234',
      upi_payee_name: 'Kinfolk Coffee Roasters',
      upi_amount: '₹ 499',
      upi_note: 'Table Order',
      // Attempted admin privilege / restricted field overrides:
      plan_tier: 'customize',
      serial_id: 'RAX-999999',
      status: 'inactive',
      owner_id: 999,
      template_id: 3,
      nfc_enabled: 0,
      business_name: 'Hijacked Name',
      custom_card_artwork_url: '/uploads/evil.png',
    },
    existing
  );

  assert.deepEqual(Object.keys(payload).sort(), [...OWNER_EDITABLE_CARD_FIELDS].sort());
  assert.equal(payload.headline, 'Fresh Coffee & Pastries');
  assert.equal(payload.website_url, 'https://kinfolk.example.com/');
  assert.equal(payload.whatsapp, '+91 9820011224');
  assert.equal(payload.logo_url, '/uploads/new-logo.png');
  assert.equal(payload.cover_image_url, 'https://cdn.example.com/bg.jpg');
  assert.equal(payload.upi_id, 'kinfolk@ybl');
  assert.equal(payload.pay_phone, '+91 98200 11225');
  assert.equal(payload.bank_account_number, '998877665544');
  assert.equal(payload.bank_ifsc_code, 'SBIN0001234');
  assert.equal(payload.upi_payee_name, 'Kinfolk Coffee Roasters');
  assert.equal(payload.upi_amount, '499');
  assert.equal(payload.upi_note, 'Table Order');
  assert.equal('plan_tier' in payload, false);
  assert.equal('serial_id' in payload, false);
  assert.equal('owner_id' in payload, false);
  assert.equal('nfc_enabled' in payload, false);
  assert.equal('business_name' in payload, false);
});

test('sanitizeOwnerMediaUrl and buildOwnerCardUpdatePayload reject unsafe URLs explicitly and preserve long links', () => {
  assert.throws(() => sanitizeOwnerMediaUrl('javascript:alert(1)'), /Invalid/i);
  assert.throws(() => sanitizeOwnerMediaUrl('data:image/svg+xml,<svg/>'), /PNG, JPG, or WebP/i);
  assert.throws(() => sanitizeOwnerMediaUrl('data:image/svg+xml;base64,PHN2Zz4='), /PNG, JPG, or WebP/i);
  assert.throws(() => sanitizeOwnerMediaUrl('data:text/html;base64,PHNjcmlwdD4='), /Invalid/i);
  assert.throws(() => sanitizeOwnerMediaUrl('/uploads/../secret.txt'), /Invalid/i);
  assert.throws(() => sanitizeOwnerMediaUrl('tel:+15550100'), /Invalid/i);
  assert.equal(sanitizeOwnerMediaUrl('/uploads/logo-123.png'), '/uploads/logo-123.png');
  assert.equal(sanitizeOwnerMediaUrl('data:image/webp;base64,UklGRh4AAABXRUJQVlA4'), 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4');
  assert.equal(sanitizeOwnerMediaUrl('data:image/png;base64,iVBORw0KGgo='), 'data:image/png;base64,iVBORw0KGgo=');
  assert.equal(sanitizeOwnerMediaUrl('', '/uploads/old.png'), '');
  assert.equal(sanitizeOwnerMediaUrl(undefined, '/uploads/old.png'), '/uploads/old.png');

  const longGoogleUrl = `https://www.google.com/maps/place/TestBusiness/@19.0760,72.8777,17z/data=!4m8!3m7!1s${'a'.repeat(580)}`;
  assert.ok(longGoogleUrl.length > 600);
  const preservedPayload = buildOwnerCardUpdatePayload(
    { google_review_url: longGoogleUrl },
    { logo_url: '/uploads/kept-logo.png', upi_id: 'merchant@okaxis' }
  );
  assert.equal(preservedPayload.google_review_url, longGoogleUrl);
  assert.equal(preservedPayload.logo_url, '/uploads/kept-logo.png');
  assert.equal(preservedPayload.upi_id, 'merchant@okaxis');

  assert.throws(() =>
    buildOwnerCardUpdatePayload({
      google_review_url: 'javascript:alert(1)',
    })
  );
  assert.throws(() =>
    buildOwnerCardUpdatePayload({
      logo_url: 'javascript:evil()',
    })
  );
});

test('sanitizeOwnerDestinations preserves WhatsApp Chat & Group, rejects XSS URLs, and preserves order and active state', () => {
  assert.throws(() =>
    sanitizeOwnerDestinations([
      { platform_name: 'Bad', custom_label: 'XSS', url: 'javascript:alert(1)', is_active: true },
    ])
  );

  const result = sanitizeOwnerDestinations([
    { platform_name: 'Instagram', custom_label: 'Follow Us', url: 'instagram.com/cafe', is_active: true },
    { platform_name: 'WhatsApp Chat', custom_label: 'Chat on WhatsApp', url: '+91 98200 11224', is_active: true },
    { platform_name: 'WhatsApp Group', custom_label: 'Join VIP Group', url: 'https://chat.whatsapp.com/AbCdEf', is_active: true },
    { platform_name: 'Phone', custom_label: 'Call Desk', url: 'tel:+919820011223', is_active: false },
  ]);

  assert.equal(result.length, 4);
  assert.equal(result[0].url, 'https://instagram.com/cafe');
  assert.equal(result[0].display_order, 1);
  assert.equal(result[0].is_active, 1);
  assert.equal(result[1].url, 'https://wa.me/919820011224');
  assert.equal(result[1].display_order, 2);
  assert.equal(result[2].url, 'https://chat.whatsapp.com/AbCdEf');
  assert.equal(result[2].display_order, 3);
  assert.equal(result[3].url, 'tel:+919820011223');
  assert.equal(result[3].display_order, 4);
  assert.equal(result[3].is_active, 0);
});
