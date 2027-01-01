import type {
  ConfidenceLevel,
  DemandPredictionRecord,
  MealType,
  OrganisationType,
  RestaurantMealType,
  SampleDataCounts,
  ServiceResult,
} from '../types';
import { extractErrorMessage, getSupabaseClient } from './supabaseClient';

export interface SaveDemandPredictionInput {
  organization_id: string;
  target_date: string;
  meal_type: RestaurantMealType;
  org_type: OrganisationType;
  unit_label: 'meals' | 'orders';
  suggested_meals: number | null;
  confirmed_meals: number;
  confidence_level: ConfidenceLevel;
  reason: string;
  records_used: number;
  same_weekday_used: number;
  target_expected: number | null;
  is_holiday: boolean;
  event_note: string;
  menu_summary: string;
  sample_data_used: boolean;
  admin_notes: string;
}

export interface SampleLoadCounts {
  menus: number;
  attendance: number;
  orders: number;
  total: number;
}

function mapDemandError(message: string): string {
  if (
    message.includes('demand_predictions') ||
    message.includes('is_sample') ||
    message.includes('schema cache')
  ) {
    return 'Demand Prediction database setup is missing. Run supabase/003_demand_predictions.sql in the Supabase SQL Editor, then try again.';
  }
  return message;
}

function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function addDaysIso(iso: string, delta: number): string {
  const date = parseIsoDate(iso);
  date.setDate(date.getDate() + delta);
  return toIsoDate(date);
}

const SAMPLE_NOTE = 'SAMPLE DATA - safe to remove from Demand Prediction';

const MENU_MEALS: MealType[] = ['breakfast', 'lunch', 'snacks', 'dinner'];
const RESTAURANT_MEALS: RestaurantMealType[] = [
  'breakfast',
  'lunch',
  'snacks',
  'dinner',
  'all_day',
];

const SAMPLE_MENU_ITEMS: Record<MealType, string> = {
  breakfast: 'SAMPLE: Poha, Boiled Eggs, Banana, Tea',
  lunch: 'SAMPLE: Rice, Dal, Mixed Vegetable, Roti, Salad',
  snacks: 'SAMPLE: Samosa, Biscuits, Tea',
  dinner: 'SAMPLE: Chapati, Paneer Curry, Rice, Dal',
};

const SAMPLE_EXPECTED_ATTENDANCE: Record<MealType, number> = {
  breakfast: 150,
  lunch: 260,
  snacks: 120,
  dinner: 220,
};

const SAMPLE_BASE_ORDERS: Record<RestaurantMealType, number> = {
  breakfast: 60,
  lunch: 140,
  snacks: 80,
  dinner: 180,
  all_day: 420,
};

const SAMPLE_AVG_TICKET: Record<RestaurantMealType, number> = {
  breakfast: 90,
  lunch: 190,
  snacks: 70,
  dinner: 230,
  all_day: 170,
};

function buildSampleMenus(organizationId: string, todayIso: string) {
  const rows: Array<Record<string, unknown>> = [];
  for (const meal of MENU_MEALS) {
    for (const offset of [0, 1]) {
      rows.push({
        organization_id: organizationId,
        menu_date: addDaysIso(todayIso, offset),
        meal_type: meal,
        items: SAMPLE_MENU_ITEMS[meal],
        expected_servings: SAMPLE_EXPECTED_ATTENDANCE[meal],
        notes: SAMPLE_NOTE,
        is_sample: true,
      });
    }
  }
  return rows;
}

function buildSampleAttendance(organizationId: string, todayIso: string) {
  const rows: Array<Record<string, unknown>> = [];
  for (const meal of MENU_MEALS) {
    const mealIndex = MENU_MEALS.indexOf(meal);
    for (let offset = 1; offset <= 30; offset++) {
      const dateIso = addDaysIso(todayIso, -offset);
      const weekday = parseIsoDate(dateIso).getDay();
      const isWeekend = weekday === 0 || weekday === 6;
      const weekendFactor = isWeekend ? 0.82 : 1;
      const trendFactor = 1 + (30 - offset) * 0.002;
      const expected = Math.round(
        SAMPLE_EXPECTED_ATTENDANCE[meal] * weekendFactor * trendFactor
      );

      const isHoliday = offset === 11 || offset === 24;
      const isEvent = offset === 5 || offset === 18;
      let ratio = 0.9 + ((offset + mealIndex) % 5) * 0.01;
      if (isHoliday) ratio = 0.55;
      if (isEvent) ratio = 1.08;
      const mealsServed = Math.round(expected * ratio);

      rows.push({
        organization_id: organizationId,
        record_date: dateIso,
        meal_type: meal,
        expected_attendance: expected,
        meals_served: mealsServed,
        is_holiday: isHoliday,
        event_note: isHoliday
          ? 'Sample holiday'
          : isEvent
            ? 'Sample event: Annual Fest'
            : '',
        notes: SAMPLE_NOTE,
        is_sample: true,
      });
    }
  }
  return rows;
}

function buildSampleRestaurantOrders(organizationId: string, todayIso: string) {
  const rows: Array<Record<string, unknown>> = [];
  for (const meal of RESTAURANT_MEALS) {
    const mealIndex = RESTAURANT_MEALS.indexOf(meal);
    for (let offset = 1; offset <= 30; offset++) {
      const dateIso = addDaysIso(todayIso, -offset);
      const weekday = parseIsoDate(dateIso).getDay();
      const isWeekend = weekday === 0 || weekday === 6;
      const weekendFactor = isWeekend ? 1.12 : 1;
      const trendFactor = 1 + (30 - offset) * 0.002;
      const covers = Math.round(SAMPLE_BASE_ORDERS[meal] * weekendFactor * trendFactor);

      const isEvent = offset === 5 || offset === 18;
      let ratio = 0.88 + ((offset + mealIndex) % 5) * 0.015;
      if (isEvent) ratio = 1.08;
      const orderCount = Math.round(covers * ratio);

      rows.push({
        organization_id: organizationId,
        record_date: dateIso,
        meal_type: meal,
        order_count: orderCount,
        sales_amount: orderCount * SAMPLE_AVG_TICKET[meal],
        covers_count: covers,
        event_note: isEvent ? 'Sample event: Local Festival' : '',
        notes: SAMPLE_NOTE,
        is_sample: true,
      });
    }
  }
  return rows;
}

export const demandPredictionService = {
  async listPredictions(
    organizationId: string
  ): Promise<ServiceResult<DemandPredictionRecord[]>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client
        .from('demand_predictions')
        .select('*')
        .eq('organization_id', organizationId)
        .order('target_date', { ascending: false })
        .order('created_at', { ascending: false });

      if (error) {
        return { data: null, error: mapDemandError(error.message) };
      }
      return { data: (data ?? []) as DemandPredictionRecord[], error: null };
    } catch (err) {
      return { data: null, error: mapDemandError(extractErrorMessage(err)) };
    }
  },

  async savePrediction(
    input: SaveDemandPredictionInput
  ): Promise<ServiceResult<DemandPredictionRecord>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client
        .from('demand_predictions')
        .upsert(
          {
            organization_id: input.organization_id,
            target_date: input.target_date,
            meal_type: input.meal_type,
            org_type: input.org_type,
            unit_label: input.unit_label,
            suggested_meals: input.suggested_meals,
            confirmed_meals: input.confirmed_meals,
            confidence_level: input.confidence_level,
            reason: input.reason,
            records_used: input.records_used,
            same_weekday_used: input.same_weekday_used,
            target_expected: input.target_expected,
            is_holiday: input.is_holiday,
            event_note: input.event_note.trim(),
            menu_summary: input.menu_summary,
            sample_data_used: input.sample_data_used,
            admin_notes: input.admin_notes.trim(),
            confirmed_at: new Date().toISOString(),
          },
          { onConflict: 'organization_id,target_date,meal_type' }
        )
        .select('*')
        .single();

      if (error) {
        return { data: null, error: mapDemandError(error.message) };
      }
      return { data: data as DemandPredictionRecord, error: null };
    } catch (err) {
      return { data: null, error: mapDemandError(extractErrorMessage(err)) };
    }
  },

  async getSampleDataCounts(
    organizationId: string
  ): Promise<ServiceResult<SampleDataCounts>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const [menusRes, attendanceRes, ordersRes] = await Promise.all([
        client
          .from('menus')
          .select('id', { count: 'exact', head: true })
          .eq('organization_id', organizationId)
          .eq('is_sample', true),
        client
          .from('attendance_records')
          .select('id', { count: 'exact', head: true })
          .eq('organization_id', organizationId)
          .eq('is_sample', true),
        client
          .from('restaurant_orders')
          .select('id', { count: 'exact', head: true })
          .eq('organization_id', organizationId)
          .eq('is_sample', true),
      ]);

      const firstError = menusRes.error ?? attendanceRes.error ?? ordersRes.error;
      if (firstError) {
        return { data: null, error: mapDemandError(firstError.message) };
      }

      const menus = menusRes.count ?? 0;
      const attendance = attendanceRes.count ?? 0;
      const restaurantOrders = ordersRes.count ?? 0;
      return {
        data: {
          menus,
          attendance,
          restaurantOrders,
          total: menus + attendance + restaurantOrders,
        },
        error: null,
      };
    } catch (err) {
      return { data: null, error: mapDemandError(extractErrorMessage(err)) };
    }
  },

  async loadSampleData(
    organizationId: string,
    orgType: OrganisationType
  ): Promise<ServiceResult<SampleLoadCounts>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const todayIso = toIsoDate(new Date());
      const isRestaurant = orgType === 'restaurant';

      const menuRows = buildSampleMenus(organizationId, todayIso);
      const menusRes = await client
        .from('menus')
        .upsert(menuRows, {
          onConflict: 'organization_id,menu_date,meal_type',
          ignoreDuplicates: true,
        })
        .select('id');

      if (menusRes.error) {
        return { data: null, error: mapDemandError(menusRes.error.message) };
      }

      let attendanceCount = 0;
      let ordersCount = 0;

      if (isRestaurant) {
        const orderRows = buildSampleRestaurantOrders(organizationId, todayIso);
        const ordersRes = await client
          .from('restaurant_orders')
          .upsert(orderRows, {
            onConflict: 'organization_id,record_date,meal_type',
            ignoreDuplicates: true,
          })
          .select('id');
        if (ordersRes.error) {
          return { data: null, error: mapDemandError(ordersRes.error.message) };
        }
        ordersCount = ordersRes.data?.length ?? 0;
      } else {
        const attendanceRows = buildSampleAttendance(organizationId, todayIso);
        const attendanceRes = await client
          .from('attendance_records')
          .upsert(attendanceRows, {
            onConflict: 'organization_id,record_date,meal_type',
            ignoreDuplicates: true,
          })
          .select('id');
        if (attendanceRes.error) {
          return { data: null, error: mapDemandError(attendanceRes.error.message) };
        }
        attendanceCount = attendanceRes.data?.length ?? 0;
      }

      const menusCount = menusRes.data?.length ?? 0;
      return {
        data: {
          menus: menusCount,
          attendance: attendanceCount,
          orders: ordersCount,
          total: menusCount + attendanceCount + ordersCount,
        },
        error: null,
      };
    } catch (err) {
      return { data: null, error: mapDemandError(extractErrorMessage(err)) };
    }
  },

  async removeSampleData(
    organizationId: string
  ): Promise<ServiceResult<SampleLoadCounts>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const [menusRes, attendanceRes, ordersRes] = await Promise.all([
        client
          .from('menus')
          .delete()
          .eq('organization_id', organizationId)
          .eq('is_sample', true)
          .select('id'),
        client
          .from('attendance_records')
          .delete()
          .eq('organization_id', organizationId)
          .eq('is_sample', true)
          .select('id'),
        client
          .from('restaurant_orders')
          .delete()
          .eq('organization_id', organizationId)
          .eq('is_sample', true)
          .select('id'),
      ]);

      const firstError = menusRes.error ?? attendanceRes.error ?? ordersRes.error;
      if (firstError) {
        return { data: null, error: mapDemandError(firstError.message) };
      }

      const menus = menusRes.data?.length ?? 0;
      const attendance = attendanceRes.data?.length ?? 0;
      const orders = ordersRes.data?.length ?? 0;
      return {
        data: { menus, attendance, orders, total: menus + attendance + orders },
        error: null,
      };
    } catch (err) {
      return { data: null, error: mapDemandError(extractErrorMessage(err)) };
    }
  },
};
