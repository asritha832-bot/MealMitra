import type { MealType, MenuRecord, ServiceResult } from '../types';
import { extractErrorMessage, getSupabaseClient } from './supabaseClient';

export interface SaveMenuInput {
  organization_id: string;
  menu_date: string;
  meal_type: MealType;
  items: string;
  expected_servings: number | null;
  notes: string;
}

export interface MenuFilters {
  date?: string;
  mealType?: MealType | '';
}

function mapMenuError(message: string): string {
  if (message.includes('menus_org_date_meal_unique') || message.includes('duplicate key')) {
    return 'A menu already exists for this date and meal. Please edit the existing entry instead.';
  }
  return message;
}

export const menuService = {
  async listByOrganisation(
    organizationId: string,
    filters: MenuFilters = {}
  ): Promise<ServiceResult<MenuRecord[]>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      let query = client
        .from('menus')
        .select('*')
        .eq('organization_id', organizationId)
        .order('menu_date', { ascending: false })
        .order('meal_type', { ascending: true });

      if (filters.date) {
        query = query.eq('menu_date', filters.date);
      }
      if (filters.mealType) {
        query = query.eq('meal_type', filters.mealType);
      }

      const { data, error } = await query;
      if (error) {
        return { data: null, error: error.message };
      }
      return { data: (data ?? []) as MenuRecord[], error: null };
    } catch (err) {
      return { data: null, error: extractErrorMessage(err) };
    }
  },

  async create(input: SaveMenuInput): Promise<ServiceResult<MenuRecord>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client
        .from('menus')
        .insert({
          organization_id: input.organization_id,
          menu_date: input.menu_date,
          meal_type: input.meal_type,
          items: input.items.trim(),
          expected_servings: input.expected_servings,
          notes: input.notes.trim(),
        })
        .select('*')
        .single();

      if (error) {
        return { data: null, error: mapMenuError(error.message) };
      }
      return { data: data as MenuRecord, error: null };
    } catch (err) {
      return { data: null, error: mapMenuError(extractErrorMessage(err)) };
    }
  },

  async update(
    id: string,
    input: Omit<SaveMenuInput, 'organization_id'>
  ): Promise<ServiceResult<MenuRecord>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client
        .from('menus')
        .update({
          menu_date: input.menu_date,
          meal_type: input.meal_type,
          items: input.items.trim(),
          expected_servings: input.expected_servings,
          notes: input.notes.trim(),
        })
        .eq('id', id)
        .select('*')
        .single();

      if (error) {
        return { data: null, error: mapMenuError(error.message) };
      }
      return { data: data as MenuRecord, error: null };
    } catch (err) {
      return { data: null, error: mapMenuError(extractErrorMessage(err)) };
    }
  },

  async remove(id: string): Promise<ServiceResult<null>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { error } = await client.from('menus').delete().eq('id', id);
      if (error) {
        return { data: null, error: error.message };
      }
      return { data: null, error: null };
    } catch (err) {
      return { data: null, error: extractErrorMessage(err) };
    }
  },
};
