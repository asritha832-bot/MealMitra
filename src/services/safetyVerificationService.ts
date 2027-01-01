import type {
  SafetyChecklist,
  SafetyStatus,
  SafetyVerificationRecord,
  ServiceResult,
} from '../types';
import { EMPTY_CHECKLIST } from '../config/safetyRedistribution';
import { extractErrorMessage, getSupabaseClient } from './supabaseClient';

export interface SaveSafetyVerificationInput {
  organization_id: string;
  waste_log_id: string;
  item_name: string;
  quantity_kg: number;
  prepared_time: string;
  storage_details: string;
  checklist: SafetyChecklist;
  status: SafetyStatus;
  reviewer_name: string;
  collect_by_time: string;
  notes: string;
}

function normalizeSafety(row: Record<string, unknown>): SafetyVerificationRecord {
  const rawChecklist = (row.checklist ?? {}) as Partial<SafetyChecklist>;
  return {
    ...(row as unknown as SafetyVerificationRecord),
    quantity_kg: Number(row.quantity_kg),
    checklist: { ...EMPTY_CHECKLIST, ...rawChecklist },
  };
}

function mapSafetyError(message: string): string {
  if (
    message.includes('safety_verifications') &&
    (message.includes('does not exist') || message.includes('schema cache'))
  ) {
    return 'Database table missing. Please run supabase/005_safety_redistribution.sql in your Supabase SQL Editor first.';
  }
  if (message.includes('safety_verifications_unique_waste_log')) {
    return 'This unserved surplus batch already has a safety review. Edit the existing review instead.';
  }
  return message;
}

export const safetyVerificationService = {
  async listByOrganisation(
    organizationId: string
  ): Promise<ServiceResult<SafetyVerificationRecord[]>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client
        .from('safety_verifications')
        .select('*')
        .eq('organization_id', organizationId)
        .order('reviewed_at', { ascending: false });

      if (error) {
        return { data: null, error: mapSafetyError(error.message) };
      }
      return {
        data: (data ?? []).map((row) => normalizeSafety(row as Record<string, unknown>)),
        error: null,
      };
    } catch (err) {
      return { data: null, error: mapSafetyError(extractErrorMessage(err)) };
    }
  },

  async create(
    input: SaveSafetyVerificationInput
  ): Promise<ServiceResult<SafetyVerificationRecord>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client
        .from('safety_verifications')
        .insert({
          organization_id: input.organization_id,
          waste_log_id: input.waste_log_id,
          item_name: input.item_name.trim(),
          quantity_kg: input.quantity_kg,
          prepared_time: input.prepared_time,
          storage_details: input.storage_details.trim(),
          checklist: input.checklist,
          status: input.status,
          reviewer_name: input.reviewer_name.trim(),
          collect_by_time: input.collect_by_time,
          notes: input.notes.trim(),
        })
        .select('*')
        .single();

      if (error) {
        return { data: null, error: mapSafetyError(error.message) };
      }
      return { data: normalizeSafety(data as Record<string, unknown>), error: null };
    } catch (err) {
      return { data: null, error: mapSafetyError(extractErrorMessage(err)) };
    }
  },

  async update(
    id: string,
    input: Omit<SaveSafetyVerificationInput, 'organization_id' | 'waste_log_id'>
  ): Promise<ServiceResult<SafetyVerificationRecord>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client
        .from('safety_verifications')
        .update({
          item_name: input.item_name.trim(),
          quantity_kg: input.quantity_kg,
          prepared_time: input.prepared_time,
          storage_details: input.storage_details.trim(),
          checklist: input.checklist,
          status: input.status,
          reviewer_name: input.reviewer_name.trim(),
          collect_by_time: input.collect_by_time,
          notes: input.notes.trim(),
        })
        .eq('id', id)
        .select('*')
        .single();

      if (error) {
        return { data: null, error: mapSafetyError(error.message) };
      }
      return { data: normalizeSafety(data as Record<string, unknown>), error: null };
    } catch (err) {
      return { data: null, error: mapSafetyError(extractErrorMessage(err)) };
    }
  },

  async remove(id: string): Promise<ServiceResult<null>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { error } = await client.from('safety_verifications').delete().eq('id', id);
      if (error) {
        return { data: null, error: mapSafetyError(error.message) };
      }
      return { data: null, error: null };
    } catch (err) {
      return { data: null, error: mapSafetyError(extractErrorMessage(err)) };
    }
  },
};
