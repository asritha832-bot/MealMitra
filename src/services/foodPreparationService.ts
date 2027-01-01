import type { FoodPreparationRecord, MealType, PrepUnit, ServiceResult } from '../types';
import { extractErrorMessage, getSupabaseClient } from './supabaseClient';

export interface SaveFoodPreparationInput {
  organization_id: string;
  menu_id: string | null;
  prep_date: string;
  meal_type: MealType;
  item_name: string;
  quantity_prepared: number;
  quantity_served: number;
  unit: PrepUnit;
  prep_time: string;
  notes: string;
}

export interface FoodPrepFilters {
  date?: string;
  mealType?: MealType | '';
}

function normalizePrep(row: Record<string, unknown>): FoodPreparationRecord {
  return {
    ...(row as unknown as FoodPreparationRecord),
    quantity_prepared: Number(row.quantity_prepared),
    quantity_served: Number(row.quantity_served),
  };
}

function mapPrepError(message: string): string {
  if (message.includes('food_preparations_served_lte_prepared')) {
    return 'Quantity served cannot be greater than quantity prepared.';
  }
  if (
    message.includes('food_preparations') &&
    (message.includes('does not exist') || message.includes('schema cache'))
  ) {
    return 'Database table missing. Please run supabase/004_food_prep_waste.sql in your Supabase SQL Editor first.';
  }
  return message;
}

export const foodPreparationService = {
  async listByOrganisation(
    organizationId: string,
    filters: FoodPrepFilters = {}
  ): Promise<ServiceResult<FoodPreparationRecord[]>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      let query = client
        .from('food_preparations')
        .select('*')
        .eq('organization_id', organizationId)
        .order('prep_date', { ascending: false })
        .order('prep_time', { ascending: false });

      if (filters.date) {
        query = query.eq('prep_date', filters.date);
      }
      if (filters.mealType) {
        query = query.eq('meal_type', filters.mealType);
      }

      const { data, error } = await query;
      if (error) {
        return { data: null, error: mapPrepError(error.message) };
      }
      return {
        data: (data ?? []).map((row) => normalizePrep(row as Record<string, unknown>)),
        error: null,
      };
    } catch (err) {
      return { data: null, error: mapPrepError(extractErrorMessage(err)) };
    }
  },

  async create(
    input: SaveFoodPreparationInput
  ): Promise<ServiceResult<FoodPreparationRecord>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    if (input.quantity_prepared < 0 || input.quantity_served < 0) {
      return { data: null, error: 'Quantities cannot be negative.' };
    }
    if (input.quantity_served > input.quantity_prepared) {
      return {
        data: null,
        error: 'Quantity served cannot be greater than quantity prepared.',
      };
    }

    try {
      const { data, error } = await client
        .from('food_preparations')
        .insert({
          organization_id: input.organization_id,
          menu_id: input.menu_id,
          prep_date: input.prep_date,
          meal_type: input.meal_type,
          item_name: input.item_name.trim(),
          quantity_prepared: input.quantity_prepared,
          quantity_served: input.quantity_served,
          unit: input.unit,
          prep_time: input.prep_time,
          notes: input.notes.trim(),
        })
        .select('*')
        .single();

      if (error) {
        return { data: null, error: mapPrepError(error.message) };
      }
      return { data: normalizePrep(data as Record<string, unknown>), error: null };
    } catch (err) {
      return { data: null, error: mapPrepError(extractErrorMessage(err)) };
    }
  },

  async update(
    id: string,
    input: Omit<SaveFoodPreparationInput, 'organization_id'>
  ): Promise<ServiceResult<FoodPreparationRecord>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    if (input.quantity_prepared < 0 || input.quantity_served < 0) {
      return { data: null, error: 'Quantities cannot be negative.' };
    }
    if (input.quantity_served > input.quantity_prepared) {
      return {
        data: null,
        error: 'Quantity served cannot be greater than quantity prepared.',
      };
    }

    try {
      const { data, error } = await client
        .from('food_preparations')
        .update({
          menu_id: input.menu_id,
          prep_date: input.prep_date,
          meal_type: input.meal_type,
          item_name: input.item_name.trim(),
          quantity_prepared: input.quantity_prepared,
          quantity_served: input.quantity_served,
          unit: input.unit,
          prep_time: input.prep_time,
          notes: input.notes.trim(),
        })
        .eq('id', id)
        .select('*')
        .single();

      if (error) {
        return { data: null, error: mapPrepError(error.message) };
      }
      return { data: normalizePrep(data as Record<string, unknown>), error: null };
    } catch (err) {
      return { data: null, error: mapPrepError(extractErrorMessage(err)) };
    }
  },

  async remove(id: string): Promise<ServiceResult<null>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { error } = await client.from('food_preparations').delete().eq('id', id);
      if (error) {
        return { data: null, error: mapPrepError(error.message) };
      }
      return { data: null, error: null };
    } catch (err) {
      return { data: null, error: mapPrepError(extractErrorMessage(err)) };
    }
  },
};
