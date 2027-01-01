import type {
  AttendanceRecord,
  MealType,
  RestaurantMealType,
  RestaurantOrderRecord,
  ServiceResult,
} from '../types';
import { extractErrorMessage, getSupabaseClient } from './supabaseClient';

export interface SaveAttendanceInput {
  organization_id: string;
  record_date: string;
  meal_type: MealType;
  expected_attendance: number;
  meals_served: number;
  is_holiday: boolean;
  event_note: string;
  notes: string;
}

export interface SaveRestaurantOrderInput {
  organization_id: string;
  record_date: string;
  meal_type: RestaurantMealType;
  order_count: number;
  sales_amount: number;
  covers_count: number | null;
  event_note: string;
  notes: string;
}

export interface RecordFilters<TMeal extends string> {
  date?: string;
  mealType?: TMeal | '';
}

function mapUniqueError(message: string, noun: string): string {
  if (message.includes('unique') || message.includes('duplicate key')) {
    return `A ${noun} entry already exists for this date and meal. Please edit the existing entry instead.`;
  }
  return message;
}

export const attendanceOrdersService = {
  // Hostel & College Canteen attendance records
  async listAttendance(
    organizationId: string,
    filters: RecordFilters<MealType> = {}
  ): Promise<ServiceResult<AttendanceRecord[]>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      let query = client
        .from('attendance_records')
        .select('*')
        .eq('organization_id', organizationId)
        .order('record_date', { ascending: false })
        .order('meal_type', { ascending: true });

      if (filters.date) {
        query = query.eq('record_date', filters.date);
      }
      if (filters.mealType) {
        query = query.eq('meal_type', filters.mealType);
      }

      const { data, error } = await query;
      if (error) {
        return { data: null, error: error.message };
      }
      return { data: (data ?? []) as AttendanceRecord[], error: null };
    } catch (err) {
      return { data: null, error: extractErrorMessage(err) };
    }
  },

  async createAttendance(
    input: SaveAttendanceInput
  ): Promise<ServiceResult<AttendanceRecord>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client
        .from('attendance_records')
        .insert({
          organization_id: input.organization_id,
          record_date: input.record_date,
          meal_type: input.meal_type,
          expected_attendance: input.expected_attendance,
          meals_served: input.meals_served,
          is_holiday: input.is_holiday,
          event_note: input.event_note.trim(),
          notes: input.notes.trim(),
        })
        .select('*')
        .single();

      if (error) {
        return { data: null, error: mapUniqueError(error.message, 'attendance') };
      }
      return { data: data as AttendanceRecord, error: null };
    } catch (err) {
      return { data: null, error: mapUniqueError(extractErrorMessage(err), 'attendance') };
    }
  },

  async updateAttendance(
    id: string,
    input: Omit<SaveAttendanceInput, 'organization_id'>
  ): Promise<ServiceResult<AttendanceRecord>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client
        .from('attendance_records')
        .update({
          record_date: input.record_date,
          meal_type: input.meal_type,
          expected_attendance: input.expected_attendance,
          meals_served: input.meals_served,
          is_holiday: input.is_holiday,
          event_note: input.event_note.trim(),
          notes: input.notes.trim(),
        })
        .eq('id', id)
        .select('*')
        .single();

      if (error) {
        return { data: null, error: mapUniqueError(error.message, 'attendance') };
      }
      return { data: data as AttendanceRecord, error: null };
    } catch (err) {
      return { data: null, error: mapUniqueError(extractErrorMessage(err), 'attendance') };
    }
  },

  async removeAttendance(id: string): Promise<ServiceResult<null>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { error } = await client.from('attendance_records').delete().eq('id', id);
      if (error) {
        return { data: null, error: error.message };
      }
      return { data: null, error: null };
    } catch (err) {
      return { data: null, error: extractErrorMessage(err) };
    }
  },

  // Restaurant orders & sales records
  async listRestaurantOrders(
    organizationId: string,
    filters: RecordFilters<RestaurantMealType> = {}
  ): Promise<ServiceResult<RestaurantOrderRecord[]>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      let query = client
        .from('restaurant_orders')
        .select('*')
        .eq('organization_id', organizationId)
        .order('record_date', { ascending: false })
        .order('meal_type', { ascending: true });

      if (filters.date) {
        query = query.eq('record_date', filters.date);
      }
      if (filters.mealType) {
        query = query.eq('meal_type', filters.mealType);
      }

      const { data, error } = await query;
      if (error) {
        return { data: null, error: error.message };
      }
      const rows = (data ?? []).map((row) => ({
        ...(row as RestaurantOrderRecord),
        sales_amount: Number((row as { sales_amount: number | string }).sales_amount),
      }));
      return { data: rows, error: null };
    } catch (err) {
      return { data: null, error: extractErrorMessage(err) };
    }
  },

  async createRestaurantOrder(
    input: SaveRestaurantOrderInput
  ): Promise<ServiceResult<RestaurantOrderRecord>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client
        .from('restaurant_orders')
        .insert({
          organization_id: input.organization_id,
          record_date: input.record_date,
          meal_type: input.meal_type,
          order_count: input.order_count,
          sales_amount: input.sales_amount,
          covers_count: input.covers_count,
          event_note: input.event_note.trim(),
          notes: input.notes.trim(),
        })
        .select('*')
        .single();

      if (error) {
        return { data: null, error: mapUniqueError(error.message, 'orders and sales') };
      }
      return {
        data: {
          ...(data as RestaurantOrderRecord),
          sales_amount: Number((data as { sales_amount: number | string }).sales_amount),
        },
        error: null,
      };
    } catch (err) {
      return {
        data: null,
        error: mapUniqueError(extractErrorMessage(err), 'orders and sales'),
      };
    }
  },

  async updateRestaurantOrder(
    id: string,
    input: Omit<SaveRestaurantOrderInput, 'organization_id'>
  ): Promise<ServiceResult<RestaurantOrderRecord>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client
        .from('restaurant_orders')
        .update({
          record_date: input.record_date,
          meal_type: input.meal_type,
          order_count: input.order_count,
          sales_amount: input.sales_amount,
          covers_count: input.covers_count,
          event_note: input.event_note.trim(),
          notes: input.notes.trim(),
        })
        .eq('id', id)
        .select('*')
        .single();

      if (error) {
        return { data: null, error: mapUniqueError(error.message, 'orders and sales') };
      }
      return {
        data: {
          ...(data as RestaurantOrderRecord),
          sales_amount: Number((data as { sales_amount: number | string }).sales_amount),
        },
        error: null,
      };
    } catch (err) {
      return {
        data: null,
        error: mapUniqueError(extractErrorMessage(err), 'orders and sales'),
      };
    }
  },

  async removeRestaurantOrder(id: string): Promise<ServiceResult<null>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { error } = await client.from('restaurant_orders').delete().eq('id', id);
      if (error) {
        return { data: null, error: error.message };
      }
      return { data: null, error: null };
    } catch (err) {
      return { data: null, error: extractErrorMessage(err) };
    }
  },
};
