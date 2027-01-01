import type { FoodMonitoringLogRecord, MealType, ServiceResult } from '../types';
import { STORAGE_BUCKET } from './config';
import { extractErrorMessage, getSupabaseClient } from './supabaseClient';

export interface SaveFoodMonitoringInput {
  organization_id: string;
  monitor_date: string;
  meal_type: MealType;
  preparation_id: string | null;
  item_name: string;
  holding_minutes: number;
  temperature_c: number | null;
  storage_method: string;
  notes: string;
  photo_path: string | null;
}

function normalizeLog(row: Record<string, unknown>): FoodMonitoringLogRecord {
  return {
    ...(row as unknown as FoodMonitoringLogRecord),
    holding_minutes: Number(row.holding_minutes),
    temperature_c:
      row.temperature_c === null || row.temperature_c === undefined
        ? null
        : Number(row.temperature_c),
  };
}

function mapMonitoringError(message: string): string {
  if (
    message.includes('food_monitoring_logs') &&
    (message.includes('does not exist') || message.includes('schema cache'))
  ) {
    return 'Database table missing. Please run supabase/008_food_monitoring.sql in your Supabase SQL Editor first.';
  }
  return message;
}

export const foodMonitoringService = {
  async listByOrganisation(
    organizationId: string,
    filters: { date?: string; mealType?: MealType | '' } = {}
  ): Promise<ServiceResult<FoodMonitoringLogRecord[]>> {
    const client = getSupabaseClient();
    if (!client) return { data: null, error: 'Supabase is not configured yet.' };

    try {
      let query = client
        .from('food_monitoring_logs')
        .select('*')
        .eq('organization_id', organizationId)
        .order('monitor_date', { ascending: false })
        .order('checked_at', { ascending: false });

      if (filters.date) query = query.eq('monitor_date', filters.date);
      if (filters.mealType) query = query.eq('meal_type', filters.mealType);

      const { data, error } = await query;
      if (error) return { data: null, error: mapMonitoringError(error.message) };
      return {
        data: (data ?? []).map((r) => normalizeLog(r as Record<string, unknown>)),
        error: null,
      };
    } catch (err) {
      return { data: null, error: mapMonitoringError(extractErrorMessage(err)) };
    }
  },

  async uploadMonitoringPhoto(
    organizationId: string,
    file: File
  ): Promise<ServiceResult<string>> {
    const client = getSupabaseClient();
    if (!client) return { data: null, error: 'Supabase is not configured yet.' };

    const maxBytes = 5 * 1024 * 1024;
    if (file.size > maxBytes) {
      return { data: null, error: 'Photo must be 5 MB or smaller.' };
    }
    if (!file.type.startsWith('image/')) {
      return { data: null, error: 'Please select an image file (JPG, PNG, or WebP).' };
    }

    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const path = `org/${organizationId}/monitoring/${Date.now()}_${safeName}`;
      const { error } = await client.storage
        .from(STORAGE_BUCKET)
        .upload(path, file, { upsert: false, contentType: file.type });

      if (error) {
        return { data: null, error: mapMonitoringError(error.message) };
      }
      return { data: path, error: null };
    } catch (err) {
      return { data: null, error: mapMonitoringError(extractErrorMessage(err)) };
    }
  },

  async getSignedPhotoUrl(path: string): Promise<ServiceResult<string>> {
    const client = getSupabaseClient();
    if (!client) return { data: null, error: 'Supabase is not configured yet.' };

    try {
      const { data, error } = await client.storage
        .from(STORAGE_BUCKET)
        .createSignedUrl(path, 300);

      if (error) return { data: null, error: error.message };
      return { data: data.signedUrl, error: null };
    } catch (err) {
      return { data: null, error: extractErrorMessage(err) };
    }
  },

  async create(
    input: SaveFoodMonitoringInput
  ): Promise<ServiceResult<FoodMonitoringLogRecord>> {
    const client = getSupabaseClient();
    if (!client) return { data: null, error: 'Supabase is not configured yet.' };
    if (input.holding_minutes < 0) {
      return { data: null, error: 'Holding time cannot be negative.' };
    }

    try {
      const { data, error } = await client
        .from('food_monitoring_logs')
        .insert({
          organization_id: input.organization_id,
          monitor_date: input.monitor_date,
          meal_type: input.meal_type,
          preparation_id: input.preparation_id,
          item_name: input.item_name.trim(),
          holding_minutes: input.holding_minutes,
          temperature_c: input.temperature_c,
          storage_method: input.storage_method.trim(),
          notes: input.notes.trim(),
          photo_path: input.photo_path,
        })
        .select('*')
        .single();

      if (error) return { data: null, error: mapMonitoringError(error.message) };
      return { data: normalizeLog(data as Record<string, unknown>), error: null };
    } catch (err) {
      return { data: null, error: mapMonitoringError(extractErrorMessage(err)) };
    }
  },

  async remove(log: FoodMonitoringLogRecord): Promise<ServiceResult<null>> {
    const client = getSupabaseClient();
    if (!client) return { data: null, error: 'Supabase is not configured yet.' };

    try {
      const { error } = await client
        .from('food_monitoring_logs')
        .delete()
        .eq('id', log.id);
      if (error) return { data: null, error: mapMonitoringError(error.message) };

      if (log.photo_path) {
        await client.storage.from(STORAGE_BUCKET).remove([log.photo_path]);
      }
      return { data: null, error: null };
    } catch (err) {
      return { data: null, error: mapMonitoringError(extractErrorMessage(err)) };
    }
  },
};
