export type ProductionAccessMode = 'free' | 'ad_supported' | 'premium' | 'pay_per_view';

export interface ProductionAccessInput {
  accessMode: ProductionAccessMode;
  hasActiveSubscription?: boolean;
  hasCompletedPurchase?: boolean;
}

export interface ProductionAccessDecision {
  allowed: boolean;
  reason: 'free_access' | 'ad_supported_access' | 'active_subscription' | 'subscription_required' | 'completed_purchase' | 'purchase_required' | 'unsupported_access_mode';
  adsRequired: boolean;
}

export function authorizeProductionAccess(input: ProductionAccessInput): ProductionAccessDecision;
