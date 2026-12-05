import test from 'node:test';
import assert from 'node:assert/strict';
import {
  areReviewsTooSimilar,
  canUseAiReviews,
  dedupeAndFilterReviews,
  extractReviewFingerprints,
  getPackageMeta,
  getSplitPresetByStyle,
  getSplitPresetsForPlan,
  isCustomizablePlan,
  isPremiumLanding,
  normalizePlanTier,
  PACKAGE_ORDER,
  resolveEffectiveCardTemplate,
  SPLIT_PRESET_CARDS,
} from './packages';

test('3-package pricing and capabilities match specification', () => {
  assert.deepEqual(PACKAGE_ORDER, ['basic', 'premium', 'customize']);

  const basic = getPackageMeta('basic');
  assert.equal(basic.priceInr, 999);
  assert.equal(basic.priceLabel, '₹999');
  assert.equal(canUseAiReviews('basic'), false);
  assert.equal(isPremiumLanding('basic'), false);
  assert.equal(isCustomizablePlan('basic'), false);

  const premium = getPackageMeta('premium');
  assert.equal(premium.priceInr, 1499);
  assert.equal(premium.priceLabel, '₹1,499');
  assert.equal(canUseAiReviews('premium'), true);
  assert.equal(isPremiumLanding('premium'), true);
  assert.equal(isCustomizablePlan('premium'), false);

  const customize = getPackageMeta('customize');
  assert.equal(customize.priceInr, 1999);
  assert.equal(customize.priceLabel, '₹1,999');
  assert.equal(canUseAiReviews('customize'), true);
  assert.equal(isPremiumLanding('customize'), true);
  assert.equal(isCustomizablePlan('customize'), true);
});

test('6 split 4.72x4.72 presets map 3 to basic and 3 to premium with QR & Serial ID calibrated', () => {
  assert.equal(SPLIT_PRESET_CARDS.length, 6);
  const basicPresets = getSplitPresetsForPlan('basic');
  const premiumPresets = getSplitPresetsForPlan('premium');
  assert.deepEqual(
    basicPresets.map((p) => p.name),
    ['Standard White PVC', 'Standard Black PVC', 'Laminated Kraft Card']
  );
  assert.deepEqual(
    premiumPresets.map((p) => p.name),
    ['24K Gold & Blue', 'Chameleon Metal', 'Platinum Map']
  );

  for (const preset of SPLIT_PRESET_CARDS) {
    assert.equal(preset.printFormat, '4.72x4.72');
    assert.equal(preset.config.layoutVariant, 'split-preset');
    assert.equal(preset.config.showSerialId, true);
    assert.ok(preset.config.qrSizePercent >= 20 && preset.config.qrSizePercent <= 25);
    assert.ok(preset.config.qrXPercent > 65);
    assert.ok(preset.config.qrYPercent > 65);
  }
  assert.equal(getSplitPresetByStyle('premium-chameleon-metal')?.name, 'Chameleon Metal');
});

test('normalizePlanTier handles aliases and defaults to basic', () => {
  assert.equal(normalizePlanTier('PREMIUM'), 'premium');
  assert.equal(normalizePlanTier('customise'), 'customize');
  assert.equal(normalizePlanTier('unknown'), 'basic');
  assert.equal(normalizePlanTier(undefined), 'basic');
});

test('resolveEffectiveCardTemplate applies custom artwork & overrides only for customize tier', () => {
  const effective = resolveEffectiveCardTemplate(
    {
      plan_tier: 'customize',
      print_format: '4.72x4.72',
      serial_id_color: '#38BDF8',
      custom_card_artwork_url: '/uploads/bespoke.png',
      custom_card_config_json: JSON.stringify({ backgroundColor: '#101828', qrSizePercent: 40 }),
    },
    null
  );
  assert.equal(effective.print_format, '4.72x4.72');
  assert.equal(effective.background_image_url, '/uploads/bespoke.png');
  const parsed = JSON.parse(effective.config_json);
  assert.equal(parsed.backgroundColor, '#101828');
  assert.equal(parsed.qrSizePercent, 40);
  assert.equal(parsed.serialIdColor, '#38BDF8');
  assert.equal(parsed.layoutVariant, 'custom-image');
});

test('resolveEffectiveCardTemplate merges card text overrides on basic & premium presets safely', () => {
  const effectiveBasic = resolveEffectiveCardTemplate(
    {
      plan_tier: 'basic',
      print_format: '4.72x4.72',
      serial_id_color: '#111111',
      custom_card_artwork_url: '/uploads/should-be-ignored.png',
      custom_card_config_json: JSON.stringify({
        showBusinessName: true,
        showHeadline: true,
        showSubheadline: true,
        cardHeaderText: 'CUSTOM CARD HEADER',
        cardSubtext: 'Table 7 VIP',
        backgroundColor: '#FF0000',
      }),
    },
    null
  );
  assert.equal(effectiveBasic.background_image_url, '');
  const parsed = JSON.parse(effectiveBasic.config_json);
  assert.equal(parsed.showBusinessName, true);
  assert.equal(parsed.showHeadline, true);
  assert.equal(parsed.showSubheadline, true);
  assert.equal(parsed.cardHeaderText, 'CUSTOM CARD HEADER');
  assert.equal(parsed.cardSubtext, 'Table 7 VIP');
  assert.equal(parsed.serialIdColor, '#111111');
  // Non-customize background color override must not overwrite preset finish
  assert.notEqual(parsed.backgroundColor, '#FF0000');
});

test('dedupeAndFilterReviews blocks exact, leading-phrase, and high-overlap repeats', () => {
  const prev = [
    'Amazing service and super welcoming staff! Everything was quick, clean, and worth every visit.',
  ];
  const candidates = [
    {
      title: 'Dup Exact',
      tone: 'Warm',
      text: 'Amazing service and super welcoming staff! Everything was quick, clean, and worth every visit.',
    },
    {
      title: 'Dup Lead',
      tone: 'Warm',
      text: 'Amazing service and super welcoming staff! I came back twice and loved the vibe.',
    },
    {
      title: 'Dup Overlap',
      tone: 'Warm',
      text: 'Amazing service, super welcoming staff, and quick clean visit worth every moment!',
    },
    {
      title: 'Fresh 1',
      tone: 'Crisp',
      text: 'Stopped by this afternoon and had an effortless experience from start to finish. Truly attentive team!',
    },
    {
      title: 'Fresh 2',
      tone: 'Detailed',
      text: 'The atmosphere here feels thoughtful and relaxed, and the quality consistently stands out.',
    },
  ];

  const unique = dedupeAndFilterReviews(candidates, prev);
  assert.equal(unique.length, 2);
  assert.equal(unique[0].title, 'Fresh 1');
  assert.equal(unique[1].title, 'Fresh 2');
  assert.equal(areReviewsTooSimilar(prev[0], candidates[3].text), false);
});

test('dedupeAndFilterReviews blocks persistent fingerprints across customers even without raw text history', () => {
  const customer1Shown = [
    'Yahan ka experience ekdum mast tha! Staff bahut polite hai aur service super fast mili.',
    'Khana aur ambiance dono lajawab hai, full paisa vasool vibe mili doston ke saath.',
  ];
  const persistedFingerprints = extractReviewFingerprints(customer1Shown);

  const customer2Candidates = [
    {
      title: 'Repeated Exact',
      tone: 'Mast',
      text: 'Yahan ka experience ekdum mast tha! Staff bahut polite hai aur service super fast mili.',
    },
    {
      title: 'Repeated Opener',
      tone: 'Warm',
      text: 'Yahan ka experience ekdum mast tha! Sab kuch time par mila aur atmosphere awesome hai.',
    },
    {
      title: 'Fresh Hinglish 1',
      tone: 'Friendly',
      text: 'Team ka behavior bahut warm aur helpful laga. Family ke saath aane ke liye ekdum best jagah hai!',
    },
  ];

  // Even if recent raw text window no longer holds Customer 1's drafts, stored fingerprints still block repeats
  const uniqueForCustomer2 = dedupeAndFilterReviews(customer2Candidates, [], persistedFingerprints);
  assert.equal(uniqueForCustomer2.length, 1);
  assert.equal(uniqueForCustomer2[0].title, 'Fresh Hinglish 1');
});
