import type { OrganisationType } from '../types';

export interface OrgTypeLabels {
  typeName: string;
  shortName: string;
  kitchenUnit: string;
  demandNavLabel: string;
  demandPageTitle: string;
  demandMetricTitle: string;
  demandDescription: string;
  audienceTerm: string;
  eventTerm: string;
  registrationExample: string;
}

export const ORG_TYPE_LABELS: Record<OrganisationType, OrgTypeLabels> = {
  hostel: {
    typeName: 'Hostel',
    shortName: 'Hostel Mess',
    kitchenUnit: 'Mess Kitchen',
    demandNavLabel: 'Attendance & Registrations',
    demandPageTitle: 'Attendance and Meal Registrations',
    demandMetricTitle: 'Meal Registrations',
    demandDescription:
      'Track resident attendance, meal opt-ins, and leave requests for breakfast, lunch, snacks, and dinner.',
    audienceTerm: 'Residents',
    eventTerm: 'Attendance & Meal Registrations',
    registrationExample: 'Resident check-ins and meal opt-ins',
  },
  college_canteen: {
    typeName: 'College Canteen',
    shortName: 'Campus Canteen',
    kitchenUnit: 'Canteen Kitchen',
    demandNavLabel: 'Attendance & Registrations',
    demandPageTitle: 'Attendance and Meal Registrations',
    demandMetricTitle: 'Registered Meals',
    demandDescription:
      'Monitor student and staff campus attendance, pre-booked meal coupons, and class-schedule demand shifts.',
    audienceTerm: 'Students & Staff',
    eventTerm: 'Attendance & Meal Registrations',
    registrationExample: 'Campus attendance and meal token bookings',
  },
  restaurant: {
    typeName: 'Restaurant',
    shortName: 'Restaurant Kitchen',
    kitchenUnit: 'Service Kitchen',
    demandNavLabel: 'Orders & Sales',
    demandPageTitle: 'Orders and Sales',
    demandMetricTitle: 'Orders Recorded',
    demandDescription:
      'Track dine-in, takeaway, and delivery orders alongside daily item-level sales trends.',
    audienceTerm: 'Diners / Covers',
    eventTerm: 'Orders & Sales',
    registrationExample: 'Dine-in covers, takeaway, and POS sales',
  },
};

export const ORG_TYPE_OPTIONS: Array<{
  value: OrganisationType;
  label: string;
  description: string;
}> = [
  {
    value: 'hostel',
    label: 'Hostel',
    description: 'Uses resident attendance and meal registrations.',
  },
  {
    value: 'college_canteen',
    label: 'College Canteen',
    description: 'Uses student/staff attendance and meal registrations.',
  },
  {
    value: 'restaurant',
    label: 'Restaurant',
    description: 'Uses customer orders and sales data.',
  },
];

export function getOrgTypeLabels(orgType?: OrganisationType | null): OrgTypeLabels {
  if (!orgType) {
    return {
      typeName: 'Organisation',
      shortName: 'Kitchen',
      kitchenUnit: 'Kitchen',
      demandNavLabel: 'Attendance & Orders',
      demandPageTitle: 'Attendance and Orders',
      demandMetricTitle: 'Attendance / Orders',
      demandDescription:
        'Connects to attendance and meal registrations for hostels and canteens, or orders and sales for restaurants.',
      audienceTerm: 'Diners',
      eventTerm: 'Attendance & Orders',
      registrationExample: 'Attendance, meal registrations, or orders',
    };
  }
  return ORG_TYPE_LABELS[orgType];
}
