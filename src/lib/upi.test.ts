import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildUpiAppLaunchUrl,
  buildUpiPaymentUri,
  classifyUpiVpa,
  isValidBankAccountNumber,
  isValidIfscCode,
  isValidPayPhone,
  isValidUpiId,
  normalizeBankAccountNumber,
  normalizeIfscCode,
  normalizePayPhone,
  normalizeUpiAmount,
  normalizeUpiId,
  sanitizeUpiNote,
} from './upi';

test('payment detail helpers normalize and validate phone, account number, and IFSC code', () => {
  assert.equal(normalizePayPhone('  +91 98765  43210 '), '+91 98765 43210');
  assert.equal(isValidPayPhone('+91 98765 43210'), true);
  assert.equal(isValidPayPhone('9876543210'), true);
  assert.equal(isValidPayPhone('123'), false);

  assert.equal(normalizeBankAccountNumber(' 1234 5678-9012 '), '123456789012');
  assert.equal(isValidBankAccountNumber('1234 5678 9012'), true);
  assert.equal(isValidBankAccountNumber('123'), false);

  assert.equal(normalizeIfscCode(' sbin 0001234 '), 'SBIN0001234');
  assert.equal(isValidIfscCode('sbin0001234'), true);
  assert.equal(isValidIfscCode('HDFC0000123'), true);
  assert.equal(isValidIfscCode('INVALID'), false);
});

test('buildUpiAppLaunchUrl opens PhonePe, Google Pay, Paytm, and BHIM without owner UPI or payment params', () => {
  const androidUa =
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36';
  const iosUa =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1';

  const androidPhonepe = buildUpiAppLaunchUrl('phonepe', androidUa);
  const androidGpay = buildUpiAppLaunchUrl('gpay', androidUa);
  const androidPaytm = buildUpiAppLaunchUrl('paytm', androidUa);
  const androidBhim = buildUpiAppLaunchUrl('bhim', androidUa);

  assert.match(androidPhonepe, /^intent:\/\/#Intent;.*package=com\.phonepe\.app;/);
  assert.match(androidGpay, /^intent:\/\/#Intent;.*package=com\.google\.android\.apps\.nbu\.paisa\.user;/);
  assert.match(androidPaytm, /^intent:\/\/#Intent;.*package=net\.one97\.paytm;/);
  assert.match(androidBhim, /^intent:\/\/#Intent;.*package=in\.org\.npci\.upiapp;/);

  for (const uri of [androidPhonepe, androidGpay, androidPaytm, androidBhim]) {
    assert.equal(uri.includes('pa='), false);
    assert.equal(uri.includes('am='), false);
  }

  assert.equal(buildUpiAppLaunchUrl('phonepe', iosUa), 'phonepe://');
  assert.equal(buildUpiAppLaunchUrl('gpay', iosUa), 'gpay://');
  assert.equal(buildUpiAppLaunchUrl('paytm', iosUa), 'paytmmp://');
  assert.equal(buildUpiAppLaunchUrl('bhim', iosUa), 'bhim://');
});

test('isValidUpiId validates real merchant and personal VPAs and blocks unsafe input', () => {
  assert.equal(isValidUpiId('merchant@okaxis'), true);
  assert.equal(isValidUpiId('9876543210@ybl'), true);
  assert.equal(isValidUpiId('cafe.bandra-01@paytm'), true);
  assert.equal(isValidUpiId('shop@hdfcbank'), true);

  assert.equal(isValidUpiId(''), false);
  assert.equal(isValidUpiId('not-a-upi-id'), false);
  assert.equal(isValidUpiId('a@b'), false);
  assert.equal(isValidUpiId('javascript:alert(1)@okaxis'), false);
  assert.equal(isValidUpiId('user@okaxis<script>'), false);
});

test('classifyUpiVpa distinguishes merchant business VPAs from personal P2P VPAs', () => {
  assert.equal(classifyUpiVpa('q12345678@ybl').type, 'merchant');
  assert.equal(classifyUpiVpa('Q98765432@ibl').type, 'merchant');
  assert.equal(classifyUpiVpa('cafe@okbizaxis').type, 'merchant');
  assert.equal(classifyUpiVpa('bakery@okbizicici').type, 'merchant');
  assert.equal(classifyUpiVpa('paytmqr281005050101@paytm').type, 'merchant');
  assert.equal(classifyUpiVpa('shop@ptys').type, 'merchant');
  assert.equal(classifyUpiVpa('bharatpe.90012345@fbpe').type, 'merchant');
  assert.equal(classifyUpiVpa('store.coffee@axl').type, 'merchant');

  assert.equal(classifyUpiVpa('7338383121-2@ybl').type, 'personal');
  assert.equal(classifyUpiVpa('9876543210@ybl').type, 'personal');
  assert.equal(classifyUpiVpa('rushikesh@okaxis').type, 'personal');

  assert.equal(classifyUpiVpa('invalid-vpa').type, 'invalid');
});

test('normalizeUpiAmount accepts valid INR amounts and rejects invalid or out-of-range values', () => {
  assert.equal(normalizeUpiAmount(''), '');
  assert.equal(normalizeUpiAmount('₹ 499'), '499');
  assert.equal(normalizeUpiAmount('1,250.50'), '1250.50');
  assert.equal(normalizeUpiAmount('99.5'), '99.50');
  assert.equal(normalizeUpiAmount('0'), '');
  assert.equal(normalizeUpiAmount('-50'), '');
  assert.equal(normalizeUpiAmount('100001'), '');
  assert.equal(normalizeUpiAmount('abc'), '');
});

test('buildUpiPaymentUri generates PhonePe, Google Pay, Paytm, and generic UPI intents', () => {
  const params = {
    upiId: '  kinfolk.coffee@okaxis ',
    payeeName: 'Kinfolk Coffee',
    amount: '250',
    note: 'Table 4 Bill',
  };

  assert.equal(normalizeUpiId(params.upiId), 'kinfolk.coffee@okaxis');

  const phonepe = buildUpiPaymentUri('phonepe', params);
  const gpay = buildUpiPaymentUri('gpay', params);
  const paytm = buildUpiPaymentUri('paytm', params);
  const generic = buildUpiPaymentUri('generic', params);

  assert.equal(
    phonepe,
    'phonepe://pay?pa=kinfolk.coffee%40okaxis&pn=Kinfolk%20Coffee&am=250&cu=INR&tn=Table%204%20Bill'
  );
  assert.equal(
    gpay,
    'tez://upi/pay?pa=kinfolk.coffee%40okaxis&pn=Kinfolk%20Coffee&am=250&cu=INR&tn=Table%204%20Bill'
  );
  assert.equal(
    paytm,
    'paytmmp://pay?pa=kinfolk.coffee%40okaxis&pn=Kinfolk%20Coffee&am=250&cu=INR&tn=Table%204%20Bill'
  );
  assert.equal(
    generic,
    'upi://pay?pa=kinfolk.coffee%40okaxis&pn=Kinfolk%20Coffee&am=250&cu=INR&tn=Table%204%20Bill'
  );
});

test('buildUpiPaymentUri omits optional amount and note when blank and returns null on invalid VPA', () => {
  assert.equal(
    buildUpiPaymentUri('generic', {
      upiId: 'store@ybl',
      payeeName: 'Storefront',
      amount: '',
      note: '',
    }),
    'upi://pay?pa=store%40ybl&pn=Storefront&cu=INR'
  );

  assert.equal(
    buildUpiPaymentUri('phonepe', {
      upiId: 'javascript:alert(1)',
      payeeName: 'Evil',
    }),
    null
  );

  assert.equal(sanitizeUpiNote('Line 1\nLine 2\tPay'), 'Line 1 Line 2 Pay');
});
