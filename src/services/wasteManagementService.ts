import type { MealType, ServiceResult, WasteLogRecord, WasteType } from '../types';
import { extractErrorMessage, getSupabaseClient } from './supabaseClient';

export interface SaveWasteLogInput {
  organization_id: string;
  waste_date: string;
  meal_type: MealType;
  waste_type: WasteType;
  preparation_id: string | null;
  item_name: string;
  weight_kg: number;
  calculated_weight_kg: number | null;
  is_corrected: boolean;
  reason: string;
  notes: string;
}

export interface WasteFilters {
  date?: string;
  mealType?: MealType | '';
  wasteType?: WasteType | '';
}

function normalizeWaste(row: Record<string, unknown>): WasteLogRecord {
  return {
    ...(row as unknown as WasteLogRecord),
    weight_kg: Number(row.weight_kg),
    calculated_weight_kg:
      row.calculated_weight_kg === null || row.calculated_weight_kg === undefined
        ? null
        : Number(row.calculated_weight_kg),
  };
}

function mapWasteError(message: string): string {
  if (
    message.includes('idx_waste_logs_unique_surplus_per_prep') ||
    message.includes('duplicate key')
  ) {
    return 'Unserved surplus for this preparation item is already recorded. Edit the existing row instead so it is not counted twice.';
  }
  if (
    message.includes('waste_logs') &&
    (message.includes('does not exist') || message.includes('schema cache'))
  ) {
    return 'Database table missing. Please run supabase/004_food_prep_waste.sql in your Supabase SQL Editor first.';
  }
  return message;
}

export const wasteManagementService = {
  async listByOrganisation(
    organizationId: string,
    filters: WasteFilters = {}
  ): Promise<ServiceResult<WasteLogRecord[]>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      let query = client
        .from('waste_logs')
        .select('*')
        .eq('organization_id', organizationId)
        .order('waste_date', { ascending: false })
        .order('created_at', { ascending: false });

      if (filters.date) {
        query = query.eq('waste_date', filters.date);
      }
      if (filters.mealType) {
        query = query.eq('meal_type', filters.mealType);
      }
      if (filters.wasteType) {
        query = query.eq('waste_type', filters.wasteType);
      }

      const { data, error } = await query;
      if (error) {
        return { data: null, error: mapWasteError(error.message) };
      }
      return {
        data: (data ?? []).map((row) => normalizeWaste(row as Record<string, unknown>)),
        error: null,
      };
    } catch (err) {
      return { data: null, error: mapWasteError(extractErrorMessage(err)) };
    }
  },

  async create(input: SaveWasteLogInput): Promise<ServiceResult<WasteLogRecord>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    if (input.weight_kg < 0) {
      return { data: null, error: 'Weight cannot be negative.' };
    }

    try {
      const { data, error } = await client
        .from('waste_logs')
        .insert({
          organization_id: input.organization_id,
          waste_date: input.waste_date,
          meal_type: input.meal_type,
          waste_type: input.waste_type,
          preparation_id: input.preparation_id,
          item_name: input.item_name.trim(),
          weight_kg: input.weight_kg,
          calculated_weight_kg: input.calculated_weight_kg,
          is_corrected: input.is_corrected,
          reason: input.reason.trim(),
          notes: input.notes.trim(),
        })
        .select('*')
        .single();

      if (error) {
        return { data: null, error: mapWasteError(error.message) };
      }
      return { data: normalizeWaste(data as Record<string, unknown>), error: null };
    } catch (err) {
      return { data: null, error: mapWasteError(extractErrorMessage(err)) };
    }
  },

  async update(
    id: string,
    input: Omit<SaveWasteLogInput, 'organization_id'>
  ): Promise<ServiceResult<WasteLogRecord>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    if (input.weight_kg < 0) {
      return { data: null, error: 'Weight cannot be negative.' };
    }

    try {
      const { data, error } = await client
        .from('waste_logs')
        .update({
          waste_date: input.waste_date,
          meal_type: input.meal_type,
          waste_type: input.waste_type,
          preparation_id: input.preparation_id,
          item_name: input.item_name.trim(),
          weight_kg: input.weight_kg,
          calculated_weight_kg: input.calculated_weight_kg,
          is_corrected: input.is_corrected,
          reason: input.reason.trim(),
          notes: input.notes.trim(),
        })
        .eq('id', id)
        .select('*')
        .single();

      if (error) {
        return { data: null, error: mapWasteError(error.message) };
      }
      return { data: normalizeWaste(data as Record<string, unknown>), error: null };
    } catch (err) {
      return { data: null, error: mapWasteError(extractErrorMessage(err)) };
    }
  },

  async remove(id: string): Promise<ServiceResult<null>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { error } = await client.from('waste_logs').delete().eq('id', id);
      if (error) {
        return { data: null, error: mapWasteError(error.message) };
      }
      return { data: null, error: null };
    } catch (err) {
      return { data: null, error: mapWasteError(extractErrorMessage(err)) };
    }
  },
};
