import type { SignupRole, UserRole, VerificationStatus } from '../types';

export interface RoleMeta {
  value: UserRole;
  label: string;
  shortLabel: string;
  description: string;
  dashboardPath: string;
}

export const ROLE_META: Record<UserRole, RoleMeta> = {
  org_admin: {
    value: 'org_admin',
    label: 'Organisation Admin',
    shortLabel: 'Org Admin',
    description:
      'Creates and manages a hostel, college canteen, or restaurant and invites kitchen staff.',
    dashboardPath: '/dashboard/admin',
  },
  kitchen_staff: {
    value: 'kitchen_staff',
    label: 'Kitchen Staff',
    shortLabel: 'Kitchen Staff',
    description:
      'Joins one organisation using an invite code and supports daily food preparation and monitoring.',
    dashboardPath: '/dashboard/staff',
  },
  ngo_recipient: {
    value: 'ngo_recipient',
    label: 'NGO / Recipient',
    shortLabel: 'NGO / Recipient',
    description:
      'Receives eligible unserved surplus food once verified by a Platform Admin.',
    dashboardPath: '/dashboard/ngo',
  },
  platform_admin: {
    value: 'platform_admin',
    label: 'Platform Admin',
    shortLabel: 'Platform Admin',
    description:
      'Oversees the MealMitra platform, organisations, and NGO/Recipient verification.',
    dashboardPath: '/dashboard/platform',
  },
};

// Platform Admin is intentionally excluded from signup choices.
export const SIGNUP_ROLE_OPTIONS: Array<{
  value: SignupRole;
  label: string;
  description: string;
}> = [
  {
    value: 'org_admin',
    label: ROLE_META.org_admin.label,
    description: 'Create and manage your hostel, college canteen, or restaurant.',
  },
  {
    value: 'kitchen_staff',
    label: ROLE_META.kitchen_staff.label,
    description: 'Join an existing organisation using an admin invite code.',
  },
  {
    value: 'ngo_recipient',
    label: ROLE_META.ngo_recipient.label,
    description: 'Register to receive surplus food (starts as Pending verification).',
  },
];

export const VERIFICATION_META: Record<
  VerificationStatus,
  { label: string; tone: 'neutral' | 'warning' | 'success' | 'danger' }
> = {
  not_applicable: { label: 'Not applicable', tone: 'neutral' },
  pending: { label: 'Pending verification', tone: 'warning' },
  verified: { label: 'Verified', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'danger' },
};

export function getDashboardPath(role: UserRole): string {
  return ROLE_META[role].dashboardPath;
}
