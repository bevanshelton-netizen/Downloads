import assert from 'node:assert/strict';
import test from 'node:test';
import { authorizeProductionAccess } from '../lib/ott/production-access-policy.mjs';

test('free productions are available without a subscription or purchase', () => {
  assert.deepEqual(authorizeProductionAccess({ accessMode: 'free' }), {
    allowed: true, reason: 'free_access', adsRequired: false,
  });
});

test('ad-supported productions are available without a subscription and require ads', () => {
  assert.deepEqual(authorizeProductionAccess({ accessMode: 'ad_supported' }), {
    allowed: true, reason: 'ad_supported_access', adsRequired: true,
  });
});

test('premium productions require an active subscription', () => {
  assert.equal(authorizeProductionAccess({ accessMode: 'premium' }).reason, 'subscription_required');
  assert.equal(authorizeProductionAccess({ accessMode: 'premium', hasActiveSubscription: true }).allowed, true);
});

test('pay-per-view productions require a completed purchase, not merely a subscription', () => {
  assert.equal(authorizeProductionAccess({ accessMode: 'pay_per_view', hasActiveSubscription: true }).reason, 'purchase_required');
  assert.equal(authorizeProductionAccess({ accessMode: 'pay_per_view', hasCompletedPurchase: true }).allowed, true);
});

test('unknown access modes fail closed', () => {
  assert.deepEqual(authorizeProductionAccess({ accessMode: 'unknown' }), {
    allowed: false, reason: 'unsupported_access_mode', adsRequired: false,
  });
});
