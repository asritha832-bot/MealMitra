import type { ModuleSlug, OrganisationType, UserRole } from '../types';
import { getOrgTypeLabels } from './orgTypeLabels';

export interface ModuleConfig {
  slug: ModuleSlug;
  path: string;
  defaultLabel: string;
  purpose: string;
  plannedCapabilities: string[];
  futureBackendHint: string;
  allowedRoles: UserRole[];
  iconName:
    | 'UtensilsCrossed'
    | 'ClipboardList'
    | 'Boxes'
    | 'TrendingUp'
    | 'ChefHat'
    | 'Activity'
    | 'Trash2'
    | 'ShieldCheck'
    | 'HeartHandshake'
    | 'Users'
    | 'Truck'
    | 'BarChart3';
}

export const MODULE_CONFIGS: ModuleConfig[] = [
  {
    slug: 'menu-management',
    path: '/modules/menu-management',
    defaultLabel: 'Menu Management',
    purpose:
      'Plan daily and weekly menus, portion sizes, and recipe ingredient lists so kitchens prepare accurate quantities.',
    plannedCapabilities: [
      'Meal slot planning (breakfast, lunch, snacks, dinner or service shifts)',
      'Recipe definitions and standard serving weights',
      'Dietary tags and allergen documentation',
    ],
    futureBackendHint: 'Planned FastAPI endpoints: /api/v1/menus & /api/v1/recipes',
    allowedRoles: ['org_admin', 'kitchen_staff'],
    iconName: 'UtensilsCrossed',
  },
  {
    slug: 'attendance-orders',
    path: '/modules/attendance-orders',
    defaultLabel: 'Attendance and Orders',
    purpose:
      'Capture real demand inputs tailored to your organisation type — attendance and meal registrations for hostels and canteens, or orders and sales for restaurants.',
    plannedCapabilities: [
      'Structured daily demand input logging',
      'CSV import and manual correction history',
      'Peak-period comparison across weekdays and weekends',
    ],
    futureBackendHint: 'Planned FastAPI endpoints: /api/v1/attendance & /api/v1/orders',
    allowedRoles: ['org_admin', 'kitchen_staff'],
    iconName: 'ClipboardList',
  },
  {
    slug: 'inventory',
    path: '/modules/inventory',
    defaultLabel: 'Inventory',
    purpose:
      'Monitor ingredient stock levels, batch expiry dates, and storage conditions to reduce spoilage before cooking.',
    plannedCapabilities: [
      'Stock-in and consumption ledger',
      'Expiry and low-stock alert rules',
      'Perishable item priority tracking (FIFO)',
    ],
    futureBackendHint: 'Planned FastAPI endpoints: /api/v1/inventory',
    allowedRoles: ['org_admin', 'kitchen_staff'],
    iconName: 'Boxes',
  },
  {
    slug: 'demand-prediction',
    path: '/modules/demand-prediction',
    defaultLabel: 'Demand Prediction',
    purpose:
      'Forecast expected meal demand using historical records, calendar events, and attendance or sales patterns to prevent over-preparation.',
    plannedCapabilities: [
      'Daily and meal-slot demand forecasts powered by ML',
      'Confidence ranges and model accuracy reporting',
      'Human-in-the-loop quantity approval before cooking',
    ],
    futureBackendHint: 'Planned Python ML service: /api/v1/predictions/demand',
    allowedRoles: ['org_admin'],
    iconName: 'TrendingUp',
  },
  {
    slug: 'food-preparation',
    path: '/modules/food-preparation',
    defaultLabel: 'Food Preparation',
    purpose:
      'Translate approved meal counts into batch preparation checklists so kitchen teams cook only what is needed.',
    plannedCapabilities: [
      'Batch cooking logs linked to planned menu items',
      'Planned vs. actually prepared quantity comparison',
      'Staff assignment and preparation timestamps',
    ],
    futureBackendHint: 'Planned FastAPI endpoints: /api/v1/preparation',
    allowedRoles: ['org_admin', 'kitchen_staff'],
    iconName: 'ChefHat',
  },
  {
    slug: 'food-monitoring',
    path: '/modules/food-monitoring',
    defaultLabel: 'Food Monitoring',
    purpose:
      'Track food holding times, serving temperatures, and remaining tray levels during live meal service.',
    plannedCapabilities: [
      'Live serving-line quantity checkpoints',
      'Temperature and freshness time logs',
      'Early surplus detection before service closes',
    ],
    futureBackendHint: 'Planned FastAPI endpoints: /api/v1/monitoring',
    allowedRoles: ['org_admin', 'kitchen_staff'],
    iconName: 'Activity',
  },
  {
    slug: 'waste-management',
    path: '/modules/waste-management',
    defaultLabel: 'Waste Management',
    purpose:
      'Record unavoidable kitchen trim waste, plate waste, and spoiled batches with root-cause reasons to guide reduction efforts.',
    plannedCapabilities: [
      'Category-wise waste weighing (prep, unserved, plate, spoilage)',
      'Reason codes to identify recurring over-preparation causes',
      'Disposal method logging (compost, biogas, landfill)',
    ],
    futureBackendHint: 'Planned FastAPI endpoints: /api/v1/waste-logs',
    allowedRoles: ['org_admin', 'kitchen_staff'],
    iconName: 'Trash2',
  },
  {
    slug: 'safety-verification',
    path: '/modules/safety-verification',
    defaultLabel: 'Safety Verification',
    purpose:
      'Confirm that unserved surplus food meets hygiene, temperature, and time-window requirements before it is offered for redistribution.',
    plannedCapabilities: [
      'Standard food safety inspection checklist',
      'Photo evidence upload using Supabase Storage',
      'Clear eligible / not-eligible sign-off audit trail',
    ],
    futureBackendHint: 'Planned FastAPI endpoints: /api/v1/safety-checks',
    allowedRoles: ['org_admin', 'kitchen_staff', 'ngo_recipient', 'platform_admin'],
    iconName: 'ShieldCheck',
  },
  {
    slug: 'surplus-redistribution',
    path: '/modules/surplus-redistribution',
    defaultLabel: 'Surplus Redistribution',
    purpose:
      'List verified, safe unserved food for claim by approved NGOs and community recipients within safe pickup windows.',
    plannedCapabilities: [
      'Verified surplus batch listings with pickup deadlines',
      'Claim and allocation workflow for verified NGOs',
      'Handoff confirmation records',
    ],
    futureBackendHint: 'Planned FastAPI endpoints: /api/v1/surplus',
    allowedRoles: ['org_admin', 'kitchen_staff', 'ngo_recipient', 'platform_admin'],
    iconName: 'HeartHandshake',
  },
  {
    slug: 'recipient-management',
    path: '/modules/recipient-management',
    defaultLabel: 'Recipient Management',
    purpose:
      'Manage verified NGOs and recipient organisations, service areas, capacity limits, and verification documents.',
    plannedCapabilities: [
      'Recipient directory with verification status history',
      'Pickup capacity and dietary acceptance preferences',
      'Document verification storage via Supabase Storage',
    ],
    futureBackendHint: 'Planned FastAPI endpoints: /api/v1/recipients',
    allowedRoles: ['org_admin', 'ngo_recipient', 'platform_admin'],
    iconName: 'Users',
  },
  {
    slug: 'delivery-tracking',
    path: '/modules/delivery-tracking',
    defaultLabel: 'Delivery Tracking',
    purpose:
      'Coordinate pickup confirmation, transit status, and final receipt timestamps for redistributed surplus batches.',
    plannedCapabilities: [
      'Pickup dispatch and status milestones',
      'Delivery completion confirmation with timestamps',
      'Temperature and condition notes upon handoff',
    ],
    futureBackendHint: 'Planned FastAPI endpoints: /api/v1/deliveries',
    allowedRoles: ['org_admin', 'ngo_recipient', 'platform_admin'],
    iconName: 'Truck',
  },
  {
    slug: 'analytics-reports',
    path: '/modules/analytics-reports',
    defaultLabel: 'Analytics and Reports',
    purpose:
      'Review waste reduction trends, meals redistributed, forecast accuracy, and downloadable compliance reports.',
    plannedCapabilities: [
      'Period-over-period waste and surplus trend charts',
      'Exportable CSV/PDF sustainability reports',
      'Cross-organisation metrics for Platform Admins',
    ],
    futureBackendHint: 'Planned FastAPI endpoints: /api/v1/analytics',
    allowedRoles: ['org_admin', 'platform_admin'],
    iconName: 'BarChart3',
  },
];

export function getModuleBySlug(slug: ModuleSlug): ModuleConfig | undefined {
  return MODULE_CONFIGS.find((item) => item.slug === slug);
}

export function getModulesForRole(role: UserRole): ModuleConfig[] {
  return MODULE_CONFIGS.filter((item) => item.allowedRoles.includes(role));
}

export function getModuleLabel(
  mod: ModuleConfig,
  orgType?: OrganisationType | null
): string {
  if (mod.slug === 'attendance-orders') {
    return getOrgTypeLabels(orgType).demandNavLabel;
  }
  return mod.defaultLabel;
}
