export function authorizeProductionAccess({
  accessMode,
  hasActiveSubscription = false,
  hasCompletedPurchase = false,
}) {
  switch (accessMode) {
    case 'free':
      return { allowed: true, reason: 'free_access', adsRequired: false };
    case 'ad_supported':
      return { allowed: true, reason: 'ad_supported_access', adsRequired: true };
    case 'premium':
      return hasActiveSubscription
        ? { allowed: true, reason: 'active_subscription', adsRequired: false }
        : { allowed: false, reason: 'subscription_required', adsRequired: false };
    case 'pay_per_view':
      return hasCompletedPurchase
        ? { allowed: true, reason: 'completed_purchase', adsRequired: false }
        : { allowed: false, reason: 'purchase_required', adsRequired: false };
    default:
      return { allowed: false, reason: 'unsupported_access_mode', adsRequired: false };
  }
}
