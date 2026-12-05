import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DIETARY_LABELS,
  getHospitalityCategoryLabel,
  HOSPITALITY_CATEGORIES,
  slugifyBusinessName,
} from './hospitality.ts';
import { buildVirtualMenuUrl, extractPublicMenuRoute } from './nfc.ts';

test('slugifyBusinessName generates clean URL slugs', () => {
  assert.equal(slugifyBusinessName('Mirchi & Masala RestoBar!'), 'mirchi-and-masala-restobar');
  assert.equal(slugifyBusinessName('   '), 'hospitality-venue');
  assert.equal(slugifyBusinessName('Saffron Courtyard — Hotel'), 'saffron-courtyard-hotel');
});

test('hospitality categories and dietary labels resolve cleanly', () => {
  assert.equal(HOSPITALITY_CATEGORIES.length, 5);
  assert.equal(getHospitalityCategoryLabel('restobar'), 'RestoBar');
  assert.equal(getHospitalityCategoryLabel('lodge'), 'Lodge');
  assert.equal(getHospitalityCategoryLabel('unknown'), 'Hospitality');
  assert.equal(DIETARY_LABELS.veg, 'Veg');
  assert.equal(DIETARY_LABELS.drink, 'Bar / Beverage');
});

test('extractPublicMenuRoute parses /menu/:slug and /m/:slug with nfc source', () => {
  assert.deepEqual(extractPublicMenuRoute('/menu/mirchi-masala-restobar', '?source=nfc'), {
    slug: 'mirchi-masala-restobar',
    source: 'nfc',
  });
  assert.deepEqual(extractPublicMenuRoute('/m/saffron-courtyard-hotel', ''), {
    slug: 'saffron-courtyard-hotel',
    source: 'qr',
  });
  assert.equal(
    buildVirtualMenuUrl('https://raxqr.studio', 'mirchi-bar', 'nfc'),
    'https://raxqr.studio/menu/mirchi-bar?source=nfc'
  );
});
