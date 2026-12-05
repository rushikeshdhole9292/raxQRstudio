import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractBusinessNameFromUrl,
  isPlatformOrPlaceholderName,
  resolveBusinessReviewContext,
  resolveDisplayBusinessName,
} from './businessProfile';

test('isPlatformOrPlaceholderName identifies RaxQR Studio, OneTapFlow, and generic placeholders', () => {
  assert.equal(isPlatformOrPlaceholderName('RaxQR Studio'), true);
  assert.equal(isPlatformOrPlaceholderName('raxqr'), true);
  assert.equal(isPlatformOrPlaceholderName('OneTapFlow'), true);
  assert.equal(isPlatformOrPlaceholderName('Your Business Name'), true);
  assert.equal(isPlatformOrPlaceholderName('Royal Spice Cafe'), false);
});

test('resolveDisplayBusinessName ignores RaxQR Studio and resolves the real business from card metadata', () => {
  assert.equal(
    resolveDisplayBusinessName({
      business_name: 'RaxQR Studio',
      landing_title: 'Spice Garden Restaurant',
    }),
    'Spice Garden Restaurant'
  );

  assert.equal(
    resolveDisplayBusinessName({
      business_name: 'RaxQR Studio',
      landing_title: 'RaxQR Studio',
      upi_payee_name: 'Sharma Sweets & Bakery',
    }),
    'Sharma Sweets & Bakery'
  );

  assert.equal(
    resolveDisplayBusinessName({
      business_name: 'RaxQR Studio',
      hospitality_name: 'Grand Horizon Hotel',
      landing_title: 'Digital Menu',
    }),
    'Grand Horizon Hotel'
  );

  assert.equal(
    resolveDisplayBusinessName({
      business_name: 'RaxQR Studio',
      google_review_url: 'https://www.google.com/maps/place/Kinfolk+Coffee+Roasters/@19.076,72.877,17z',
    }),
    'Kinfolk Coffee Roasters'
  );

  assert.equal(
    resolveDisplayBusinessName({
      business_name: 'RaxQR Studio',
      headline: 'Welcome to Glow Studio Salon',
    }),
    'Glow Studio Salon'
  );

  assert.equal(
    resolveDisplayBusinessName({
      business_name: 'RaxQR Studio',
      headline: 'Scan to Connect',
    }),
    ''
  );
});

test('resolveBusinessReviewContext preserves actual business details and strips QR/NFC boilerplate', () => {
  const ctx = resolveBusinessReviewContext({
    business_name: 'Cafe Aroma',
    landing_title: 'Cafe Aroma — Bandra West',
    headline: 'Scan to Connect',
    subheadline: 'Tap or scan for verified links & reviews',
    landing_description: 'Official dynamic QR experience for Cafe Aroma.',
    address: '14th Road, Bandra West, Mumbai',
    hospitality_category: 'cafe',
    hospitality_menu_title: 'Artisan Coffee & Bakes Menu',
    destinations: [
      { platform_name: 'Google Reviews', custom_label: 'Leave a 5-Star Google Review', url: 'https://g.page/r/abc', is_active: 1 },
      { platform_name: 'Instagram', custom_label: 'Daily Brews & Pastries', url: 'https://instagram.com/cafearoma', is_active: 1 },
    ],
  });

  assert.equal(ctx.targetBusinessName, 'Cafe Aroma');
  assert.equal(ctx.branchOrTitle, 'Cafe Aroma — Bandra West');
  assert.equal(ctx.categoryHint, 'Cafe & Coffee Shop');
  assert.equal(ctx.headline, '');
  assert.equal(ctx.description, '');
  assert.equal(ctx.address, '14th Road, Bandra West, Mumbai');
  assert.ok(ctx.highlights.some((h) => h.includes('Artisan Coffee & Bakes Menu')));
  assert.ok(ctx.highlights.some((h) => h.includes('Daily Brews & Pastries')));
});

test('extractBusinessNameFromUrl skips opaque g.page/r tokens and extracts named places', () => {
  assert.equal(extractBusinessNameFromUrl('https://g.page/r/CYz9xAbCdEfGhIjKlM/review'), '');
  assert.equal(extractBusinessNameFromUrl('https://g.page/bombay-chai-house/review'), 'bombay chai house');
  assert.equal(extractBusinessNameFromUrl('https://www.google.com/maps/search/?api=1&query=Urban+Tadka+Thane'), 'Urban Tadka Thane');
});
