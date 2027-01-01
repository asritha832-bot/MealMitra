import { fastApiBaseUrl } from './config';

/**
 * Placeholder contract for the future Python FastAPI + ML backend.
 * This backend is intentionally NOT built in the foundation phase.
 * Keeping endpoints defined here makes later migration straightforward.
 */
export const FUTURE_API_ENDPOINTS = {
  menus: '/api/v1/menus',
  attendance: '/api/v1/attendance',
  orders: '/api/v1/orders',
  inventory: '/api/v1/inventory',
  demandPrediction: '/api/v1/predictions/demand',
  preparation: '/api/v1/preparation',
  monitoring: '/api/v1/monitoring',
  wasteLogs: '/api/v1/waste-logs',
  safetyChecks: '/api/v1/safety-checks',
  surplus: '/api/v1/surplus',
  recipients: '/api/v1/recipients',
  deliveries: '/api/v1/deliveries',
  analytics: '/api/v1/analytics',
} as const;

export function isFutureBackendConnected(): boolean {
  return Boolean(fastApiBaseUrl);
}
