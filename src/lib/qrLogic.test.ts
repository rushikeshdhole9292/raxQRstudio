import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDynamicQrUrl,
  computeQrPlacementPixels,
  computeScanMetrics,
  computeSerialIdPlacement,
  formatPrintDimensionsLabel,
  formatSerialId,
  getContrastRatio,
  getDefaultTemplateConfig,
  getPrintDimensionsInches,
  getSerialIdColorOptions,
  isGoogleReviewDestination,
  normalizeDestinationUrl,
  normalizePrintFormat,
  parseSerialNumber,
  PREDEFINED_PLATFORMS,
  resolveEffectivePlatformName,
  resolveSerialIdColor,
  sanitizeReviewChatMessage,
  sanitizeSafeUrl,
} from './qrLogic';

test('formatSerialId and parseSerialNumber produce non-duplicated padded serials', () => {
  assert.equal(formatSerialId('RAX', 1), 'RAX-000001');
  assert.equal(formatSerialId('rax', 42), 'RAX-000042');
  assert.equal(formatSerialId('custom', 1200), 'CUSTOM-001200');
  assert.equal(parseSerialNumber('RAX-000001', 'RAX'), 1);
  assert.equal(parseSerialNumber('RAX-000999', 'RAX'), 999);
  assert.equal(parseSerialNumber('OTHER-000005', 'RAX'), null);
});

test('buildDynamicQrUrl always targets permanent platform redirect path', () => {
  assert.equal(buildDynamicQrUrl('https://cards.example.com/', 'RAX-000001'), 'https://cards.example.com/q/RAX-000001');
});

test('sanitizeSafeUrl permits safe protocols and blocks javascript/data schemes', () => {
  assert.equal(sanitizeSafeUrl('https://instagram.com/brand'), 'https://instagram.com/brand');
  assert.equal(sanitizeSafeUrl('example.com/menu'), 'https://example.com/menu');
  assert.equal(sanitizeSafeUrl('tel:+15551234567'), 'tel:+15551234567');
  assert.equal(sanitizeSafeUrl('mailto:team@brand.com'), 'mailto:team@brand.com');
  assert.equal(sanitizeSafeUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeSafeUrl('data:text/html,<script>alert(1)</script>'), null);
});

test('PREDEFINED_PLATFORMS includes WhatsApp Chat & WhatsApp Group and normalizeDestinationUrl formats direct phone chats', () => {
  const platforms = PREDEFINED_PLATFORMS.map((p) => p.platform);
  assert.ok(platforms.includes('WhatsApp Chat'));
  assert.ok(platforms.includes('WhatsApp Group'));

  assert.equal(normalizeDestinationUrl('+91 98765 43210', 'WhatsApp Chat'), 'https://wa.me/919876543210');
  assert.equal(normalizeDestinationUrl('wa.me/919876543210', 'WhatsApp Chat'), 'https://wa.me/919876543210');
  assert.equal(
    normalizeDestinationUrl('https://chat.whatsapp.com/InviteCode123', 'WhatsApp Group'),
    'https://chat.whatsapp.com/InviteCode123'
  );
  assert.equal(normalizeDestinationUrl('javascript:alert(1)', 'WhatsApp Chat'), null);
  assert.equal(
    resolveEffectivePlatformName('Custom URL', 'https://chat.whatsapp.com/CaXno2JicgP9UpCkFCJNKH', 'Whatsapp Group'),
    'WhatsApp Group'
  );
  assert.equal(
    resolveEffectivePlatformName('Custom URL', 'https://wa.me/919876543210', 'Message Owner'),
    'WhatsApp Chat'
  );
  assert.equal(
    resolveEffectivePlatformName('Custom URL', 'https://instagram.com/brand', 'Follow'),
    'Instagram'
  );
});

test('print dimensions and QR placement preserve 1:1 square proportions and quiet zones including 4.72x4.72', () => {
  assert.equal(normalizePrintFormat('4.72x4.72'), '4.72x4.72');
  assert.equal(normalizePrintFormat('12x12'), '4.72x4.72');
  assert.equal(normalizePrintFormat('4x6'), '4x6');
  assert.equal(normalizePrintFormat('unknown'), '4x4');

  assert.deepEqual(getPrintDimensionsInches('4x4'), { widthIn: 4, heightIn: 4 });
  assert.deepEqual(getPrintDimensionsInches('4x6'), { widthIn: 4, heightIn: 6 });
  assert.deepEqual(getPrintDimensionsInches('4.72x4.72'), { widthIn: 4.72, heightIn: 4.72 });
  assert.equal(formatPrintDimensionsLabel('4.72x4.72', 300), '4.72 × 4.72 in (1416×1416 px)');

  const placement472 = computeQrPlacementPixels(
    '4.72x4.72',
    300,
    {
      ...getDefaultTemplateConfig('4.72x4.72'),
      qrXPercent: 72.5,
      qrYPercent: 71.5,
      qrSizePercent: 22.8,
      layoutVariant: 'split-preset',
      presetCardStyle: 'basic-white-pvc',
    },
    0.25
  );
  assert.equal(placement472.canvasWidth, 1416);
  assert.equal(placement472.canvasHeight, 1416);
  assert.equal(placement472.qrSizePx, Math.round(1416 * 0.228));
  assert.ok(placement472.qrX + placement472.qrSizePx <= placement472.canvasWidth - placement472.marginPx);
  assert.ok(placement472.qrY + placement472.qrSizePx <= placement472.canvasHeight - placement472.marginPx);

  const placement4x6 = computeQrPlacementPixels('4x6', 300, getDefaultTemplateConfig('4x6'), 0.25);
  assert.equal(placement4x6.canvasWidth, 1200);
  assert.equal(placement4x6.canvasHeight, 1800);
  assert.ok(placement4x6.qrX + placement4x6.qrSizePx <= placement4x6.canvasWidth - placement4x6.marginPx);
  assert.ok(placement4x6.qrY + placement4x6.qrSizePx <= placement4x6.canvasHeight - placement4x6.marginPx);
});

test('computeScanMetrics separates QR scans from destination clicks', () => {
  const metrics = computeScanMetrics(
    [
      { visitor_hash: 'v1' },
      { visitor_hash: 'v2' },
      { visitor_hash: 'v1' },
    ],
    14
  );
  assert.equal(metrics.totalScans, 3);
  assert.equal(metrics.uniqueVisitors, 2);
  assert.equal(metrics.repeatScans, 1);
  assert.equal(metrics.destinationClicks, 14);
});

test('isGoogleReviewDestination matches Google Reviews and sanitizeReviewChatMessage bounds input', () => {
  assert.equal(isGoogleReviewDestination('Google Reviews'), true);
  assert.equal(isGoogleReviewDestination('Google Review'), true);
  assert.equal(isGoogleReviewDestination('Google Maps'), false);
  assert.equal(isGoogleReviewDestination('Instagram'), false);

  assert.equal(sanitizeReviewChatMessage('  Great\n\tservice!  '), 'Great service!');
  assert.equal(sanitizeReviewChatMessage('a'.repeat(600), 100).length, 100);
});

test('getSerialIdColorOptions returns readable background-suited colors and computeSerialIdPlacement places ID centered below split-preset QR box', () => {
  const darkOpts = getSerialIdColorOptions('#040406', '#38BDF8', '#FFFFFF');
  assert.ok(darkOpts.length >= 4);
  for (const opt of darkOpts) {
    assert.ok(getContrastRatio('#040406', opt.hex) >= 3.0, `Expected high contrast on dark bg for ${opt.hex}`);
  }

  const lightOpts = getSerialIdColorOptions('#FDF3E7', '#F97316', '#2E1A12');
  assert.ok(lightOpts.length >= 4);
  for (const opt of lightOpts) {
    assert.ok(getContrastRatio('#FDF3E7', opt.hex) >= 3.0, `Expected high contrast on light bg for ${opt.hex}`);
  }

  const kraftOpts = getSerialIdColorOptions('#C6A47A', '#2D251E', '#2D251E');
  assert.ok(kraftOpts.length >= 4, 'Expected at least 4 high-contrast Serial ID options on Kraft card');
  for (const opt of kraftOpts) {
    assert.ok(getContrastRatio('#C6A47A', opt.hex) >= 3.0, `Expected high contrast on Kraft bg for ${opt.hex}`);
  }

  const splitPresetCfg = {
    ...getDefaultTemplateConfig('4.72x4.72'),
    qrXPercent: 72.5,
    qrYPercent: 71.5,
    qrSizePercent: 22.8,
    backgroundColor: '#0A162B',
    accentColor: '#D4AF37',
    textColor: '#F3D37A',
    serialIdColor: '#FBBF24',
    presetCardStyle: 'premium-24k-gold-blue' as const,
    layoutVariant: 'split-preset' as const,
  };
  assert.equal(resolveSerialIdColor(splitPresetCfg), '#FBBF24');

  const placement = computeQrPlacementPixels('4.72x4.72', 300, splitPresetCfg, 0.25);
  const serialPos = computeSerialIdPlacement(placement, 300, splitPresetCfg, false);
  assert.ok(Math.abs(serialPos.x - (placement.qrX + placement.qrSizePx / 2)) <= 1);
  assert.ok(serialPos.y >= placement.qrY + placement.qrSizePx + 38);
  assert.ok(serialPos.y < placement.canvasHeight - 40);
});
