import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNfcTapUrl,
  buildShortNfcUrl,
  detectScanSource,
  extractPublicCardRoute,
} from './nfc';

test('buildNfcTapUrl and buildShortNfcUrl generate matching serial URLs', () => {
  assert.equal(
    buildNfcTapUrl('https://cards.example.com/', 'RAX-000001'),
    'https://cards.example.com/q/RAX-000001?source=nfc'
  );
  assert.equal(
    buildShortNfcUrl('https://cards.example.com/', 'RAX-000001'),
    'https://cards.example.com/nfc/RAX-000001'
  );
});

test('extractPublicCardRoute resolves both QR and NFC paths to the same serialId', () => {
  assert.deepEqual(extractPublicCardRoute('/q/RAX-000001', ''), {
    serialId: 'RAX-000001',
    source: 'qr',
  });
  assert.deepEqual(extractPublicCardRoute('/q/RAX-000001', '?source=nfc'), {
    serialId: 'RAX-000001',
    source: 'nfc',
  });
  assert.deepEqual(extractPublicCardRoute('/nfc/RAX-000001', ''), {
    serialId: 'RAX-000001',
    source: 'nfc',
  });
  assert.deepEqual(extractPublicCardRoute('/card/RAX-000001', '?via=nfc'), {
    serialId: 'RAX-000001',
    source: 'nfc',
  });
  assert.deepEqual(extractPublicCardRoute('/dashboard', ''), {
    serialId: null,
    source: 'qr',
  });
});

test('detectScanSource accurately distinguishes NFC taps from QR scans', () => {
  assert.equal(detectScanSource('nfc', ''), 'nfc');
  assert.equal(detectScanSource('', 'nfc-tap'), 'nfc');
  assert.equal(detectScanSource('', 'https://app.test/nfc/RAX-000001'), 'nfc');
  assert.equal(detectScanSource('qr', 'qr-direct'), 'qr');
  assert.equal(detectScanSource(undefined, undefined), 'qr');
});
