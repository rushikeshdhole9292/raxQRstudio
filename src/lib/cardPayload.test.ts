import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAdminCardUpdatePayload,
  buildPublicCardProjectionPayload,
  CARD_ALLOWED_KEY_SET,
  getUnknownCardKeys,
  getUnknownPublicCardKeys,
  hasValidImmutableCardFields,
  hasValidImmutablePublicCardFields,
  omitImmutableCardFields,
  omitImmutablePublicCardFields,
  omitUnsetEmptyOptionalKeys,
  PUBLIC_CARD_ALLOWED_KEY_SET,
  shouldCreatePublicCardDoc,
  shouldReplaceFullCardDoc,
  shouldReplaceFullPublicCardDoc,
} from './cardPayload.ts';

test('buildAdminCardUpdatePayload produces exact Firestore card schema keys and coerces legacy nulls', () => {
  const createdAtMarker = { _seconds: 1700000000, _nanoseconds: 0 };
  const updatedAtMarker = { _methodName: 'serverTimestamp' };

  const updated = buildAdminCardUpdatePayload({
    cur: {
      id: 1796133577464003,
      card_uuid: 'uuid-1234',
      serial_id: 'RAX-000001',
      batch_id: '',
      template_id: '4',
      customer_id: undefined,
      hospitality_business_id: '',
      plan_tier: 'premium',
      business_name: 'Rax Demo',
      card_title: 'Rax Demo Card',
      status: 'active',
      verification_status: 'unexpected-legacy',
      is_deleted: 0,
      deleted_at: '',
      custom_card_config: null,
      createdAt: createdAtMarker,
    },
    body: {
      pay_phone: ' +91 98765 43210 ',
      upi_id: 'SHOP@OKAXIS',
      bank_account_number: '1234 5678 9012',
      bank_ifsc_code: 'sbin0001234',
      destinations: [
        {
          platform_name: 'WhatsApp Chat',
          custom_label: 'Chat on WhatsApp',
          url: '9876543210',
          custom_icon: 'whatsapp',
          is_active: true,
        },
      ],
    },
    adminEmails: ['rushikeshdhole334@gmail.com', 'onetapflow1@gmail.com'],
    updatedAtValue: updatedAtMarker,
  });

  assert.equal(Object.keys(updated).length, CARD_ALLOWED_KEY_SET.size);
  for (const key of Object.keys(updated)) {
    assert.ok(CARD_ALLOWED_KEY_SET.has(key), `Unexpected key: ${key}`);
  }
  assert.equal(updated.batch_id, null);
  assert.equal(updated.template_id, 4);
  assert.equal(updated.customer_id, null);
  assert.equal(updated.hospitality_business_id, null);
  assert.equal(updated.verification_status, 'unverified');
  assert.equal(updated.deleted_at, null);
  assert.deepEqual(updated.custom_card_config, {});
  assert.equal(updated.pay_phone, '+91 98765 43210');
  assert.equal(updated.upi_id, 'SHOP@OKAXIS');
  assert.equal(updated.bank_account_number, '123456789012');
  assert.equal(updated.bank_ifsc_code, 'SBIN0001234');
  assert.equal(updated.createdAt, createdAtMarker);
  assert.equal(updated.updatedAt, updatedAtMarker);

  const mutable = omitImmutableCardFields(updated);
  assert.equal('id' in mutable, false);
  assert.equal('card_uuid' in mutable, false);
  assert.equal('serial_id' in mutable, false);
  assert.equal('createdAt' in mutable, false);
  assert.equal(mutable.upi_id, 'SHOP@OKAXIS');
});

test('shouldReplaceFullCardDoc and immutable/unknown-key helpers handle legacy docs safely', () => {
  const createdAtMarker = { _seconds: 1700000000, _nanoseconds: 0 };
  const cleanCur = {
    id: 1796133601225051,
    card_uuid: 'abc-123',
    serial_id: 'RAX-000045',
    createdAt: createdAtMarker,
  };
  assert.equal(hasValidImmutableCardFields(cleanCur), true);
  assert.deepEqual(getUnknownCardKeys(cleanCur), []);
  assert.equal(shouldReplaceFullCardDoc(cleanCur), false);

  const legacyExtraCur = {
    id: 1796133601225051,
    card_uuid: 'abc-123',
    serial_id: 'RAX-000045',
    createdAt: createdAtMarker,
    legacy_extra_field: true,
  };
  assert.equal(hasValidImmutableCardFields(legacyExtraCur), true);
  assert.deepEqual(getUnknownCardKeys(legacyExtraCur), ['legacy_extra_field']);
  assert.equal(shouldReplaceFullCardDoc(legacyExtraCur), true);

  assert.equal(
    hasValidImmutableCardFields({
      id: 1796133601225051,
      serial_id: 'RAX-000045',
      createdAt: createdAtMarker,
    }),
    false
  );
  assert.equal(
    shouldReplaceFullCardDoc({
      id: 1796133601225051,
      serial_id: 'RAX-000045',
      createdAt: createdAtMarker,
    }),
    true
  );
  assert.equal(
    hasValidImmutablePublicCardFields({
      card_doc_id: '1796133601225050',
      id: 1796133601225050,
      serial_id: 'RAX-000044',
      createdAt: createdAtMarker,
      legacy_pub_field: 1,
    }),
    true
  );
  assert.deepEqual(
    getUnknownPublicCardKeys({
      card_doc_id: '1796133601225050',
      id: 1796133601225050,
      serial_id: 'RAX-000044',
      createdAt: createdAtMarker,
      legacy_pub_field: 1,
    }),
    ['legacy_pub_field']
  );
  assert.equal(
    shouldReplaceFullCardDoc({
      id: 1796133601225051,
      card_uuid: 'abc-123',
      serial_id: 'RAX-000045',
      createdAt: '2026-12-01T14:00:01.656Z',
    }),
    true
  );

  const serverTsFallback = { _methodName: 'serverTimestamp' };
  const healed = buildAdminCardUpdatePayload({
    cur: {
      serial_id: 'RAX-000045',
      business_name: 'business',
      card_title: 'RAX #10',
      createdAt: '2026-12-01T14:00:01.656Z',
    },
    body: { headline: 'Updated' },
    adminEmails: ['onetapflow1@gmail.com'],
    updatedAtValue: serverTsFallback,
    fallbackId: 1796133601225051,
    fallbackUuid: 'healed-uuid-45',
    fallbackCreatedAt: serverTsFallback,
  });
  assert.equal(healed.id, 1796133601225051);
  assert.equal(healed.card_uuid, 'healed-uuid-45');
  assert.equal(healed.createdAt, serverTsFallback);
});

test('buildPublicCardProjectionPayload and shouldReplaceFullPublicCardDoc handle clean and legacy projections', () => {
  const ts = { _methodName: 'serverTimestamp' };
  const existingCreatedAt = { _seconds: 1700000000, _nanoseconds: 0 };

  assert.equal(
    shouldReplaceFullPublicCardDoc({
      card_doc_id: '1796133601225051',
      id: 1796133601225051,
      serial_id: 'RAX-000045',
      createdAt: existingCreatedAt,
    }),
    false
  );
  assert.equal(
    shouldReplaceFullPublicCardDoc({
      card_doc_id: '1796133601225051',
      id: 1796133601225051,
      serial_id: 'RAX-000045',
      createdAt: existingCreatedAt,
      unknown_field: 'x',
    }),
    true
  );

  const pubUpdate = buildPublicCardProjectionPayload({
    cardData: {
      id: 1796133577464003,
      serial_id: 'RAX-000001',
      plan_tier: 'premium',
      hospitality_business_id: null,
      business_name: 'Rax Demo',
      card_title: 'Rax Demo Card',
      pay_phone: '+91 9876543210',
      upi_id: 'shop@okaxis',
      bank_account_number: '123456789012',
      bank_ifsc_code: 'SBIN0001234',
      nfc_enabled: 1,
      status: 'active',
      is_deleted: 0,
      destinations: [],
    },
    hospitalityMeta: null,
    includeCreatedAt: false,
    timestampValue: ts,
  });

  assert.equal('createdAt' in pubUpdate, false);
  for (const key of Object.keys(pubUpdate)) {
    assert.ok(PUBLIC_CARD_ALLOWED_KEY_SET.has(key), `Unexpected public key: ${key}`);
  }
  const mutablePub = omitImmutablePublicCardFields(pubUpdate);
  assert.equal('card_doc_id' in mutablePub, false);
  assert.equal('id' in mutablePub, false);
  assert.equal('serial_id' in mutablePub, false);
  assert.equal('createdAt' in mutablePub, false);

  const pubHeal = buildPublicCardProjectionPayload({
    cardData: {
      id: 1796133577464003,
      serial_id: 'RAX-000001',
      plan_tier: 'premium',
      business_name: 'Rax Demo',
      card_title: 'Rax Demo Card',
    },
    hospitalityMeta: null,
    includeCreatedAt: true,
    timestampValue: ts,
    existingCreatedAt,
  });
  assert.equal(pubHeal.createdAt, existingCreatedAt);
  assert.equal(Object.keys(pubHeal).length, PUBLIC_CARD_ALLOWED_KEY_SET.size);
});

test('shouldCreatePublicCardDoc only returns true when snapshot explicitly confirms absence', () => {
  assert.equal(shouldCreatePublicCardDoc(null), false);
  assert.equal(shouldCreatePublicCardDoc(undefined), false);
  assert.equal(shouldCreatePublicCardDoc({ exists: () => true }), false);
  assert.equal(shouldCreatePublicCardDoc({ exists: () => false }), true);
});

test('2026-12-01 bulk-generated card RAX-000046 and string-id docs produce valid rule-compliant updates', () => {
  const createdAtTs = { toDate: () => new Date('2026-12-01T14:00:01.656Z'), seconds: 1796133601 };
  const serverTs = { _methodName: 'serverTimestamp' };

  assert.equal(
    shouldReplaceFullCardDoc({
      id: '1796133601225052',
      card_uuid: 'bulk-uuid-46',
      serial_id: 'RAX-000046',
      createdAt: createdAtTs,
    }),
    true
  );

  const curBulkCard = {
    id: 1796133601225052,
    card_uuid: 'bulk-uuid-46',
    serial_id: 'RAX-000046',
    batch_id: 1796133600000001,
    template_id: 1,
    customer_id: null,
    hospitality_business_id: null,
    plan_tier: 'premium',
    business_name: 'business',
    card_title: 'RAX #11',
    status: 'unassigned',
    verification_status: 'unverified',
    is_deleted: 0,
    deleted_at: null,
    destinations: [],
    adminEmails: ['rushikeshdhole334@gmail.com'],
    createdAt: createdAtTs,
  };

  assert.equal(shouldReplaceFullCardDoc(curBulkCard), false);

  const updated = buildAdminCardUpdatePayload({
    cur: curBulkCard,
    body: {
      business_name: 'Demo Cafe',
      card_title: 'Front Counter',
      status: 'active',
      plan_tier: 'premium',
      print_format: '4.72x4.72',
      custom_card_config_json: JSON.stringify({
        showLogo: false,
        showBusinessName: false,
        showHeadline: false,
        showSubheadline: false,
        cardHeaderText: '',
        cardSubtext: '',
      }),
      destinations: [],
    },
    adminEmails: ['rushikeshdhole334@gmail.com', 'onetapflow1@gmail.com'],
    updatedAtValue: serverTs,
    fallbackId: 1796133601225052,
    fallbackCreatedAt: serverTs,
  });

  const mutable = omitImmutableCardFields(updated);
  assert.equal('id' in mutable, false);
  assert.equal('card_uuid' in mutable, false);
  assert.equal('serial_id' in mutable, false);
  assert.equal('createdAt' in mutable, false);
  assert.equal(mutable.business_name, 'Demo Cafe');
  assert.equal(mutable.status, 'active');
  assert.equal(mutable.updatedAt, serverTs);

  const compatPatch = omitUnsetEmptyOptionalKeys(mutable, curBulkCard);
  assert.equal('pay_phone' in compatPatch, false);
  assert.equal('bank_account_number' in compatPatch, false);
  assert.equal('bank_ifsc_code' in compatPatch, false);

  const clearedPatch = omitUnsetEmptyOptionalKeys(
    { pay_phone: '', bank_account_number: '123456', bank_ifsc_code: '' },
    { pay_phone: '+919999999999' }
  );
  assert.equal(clearedPatch.pay_phone, '');
  assert.equal(clearedPatch.bank_account_number, '123456');
  assert.equal('bank_ifsc_code' in clearedPatch, false);
});
