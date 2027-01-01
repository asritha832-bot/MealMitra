import type {
  ServiceResult,
  SurplusListingRecord,
  SurplusListingResponseRecord,
} from '../types';
import { extractErrorMessage, getSupabaseClient } from './supabaseClient';

export interface CreateSurplusListingInput {
  organization_id: string;
  waste_log_id: string;
  safety_check_id: string;
  item_name: string;
  quantity_kg: number;
  collect_by_time: string;
  pickup_address: string;
  pickup_instructions: string;
}

function normalizeListing(row: Record<string, unknown>): SurplusListingRecord {
  return {
    ...(row as unknown as SurplusListingRecord),
    quantity_kg: Number(row.quantity_kg),
  };
}

function mapSurplusError(message: string): string {
  if (
    (message.includes('surplus_listings') || message.includes('expire_due_surplus_listings')) &&
    (message.includes('does not exist') || message.includes('schema cache'))
  ) {
    return 'Database tables missing. Please run supabase/005_safety_redistribution.sql in your Supabase SQL Editor first.';
  }
  if (
    message.includes('surplus_listings_unique_safety_check') ||
    message.includes('surplus_listings_unique_waste_log')
  ) {
    return 'This verified surplus batch is already listed. It cannot be listed twice.';
  }
  return message;
}

export const surplusRedistributionService = {
  async expireDueListings(): Promise<ServiceResult<number>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client.rpc('expire_due_surplus_listings');
      if (error) {
        return { data: null, error: mapSurplusError(error.message) };
      }
      return { data: Number(data ?? 0), error: null };
    } catch (err) {
      return { data: null, error: mapSurplusError(extractErrorMessage(err)) };
    }
  },

  async listListings(): Promise<ServiceResult<SurplusListingRecord[]>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      // Trigger server-side expiry first so status matches server clock.
      await client.rpc('expire_due_surplus_listings');

      const { data, error } = await client
        .from('surplus_listings')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        return { data: null, error: mapSurplusError(error.message) };
      }
      return {
        data: (data ?? []).map((row) => normalizeListing(row as Record<string, unknown>)),
        error: null,
      };
    } catch (err) {
      return { data: null, error: mapSurplusError(extractErrorMessage(err)) };
    }
  },

  async listResponses(): Promise<ServiceResult<SurplusListingResponseRecord[]>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client
        .from('surplus_listing_responses')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        return { data: null, error: mapSurplusError(error.message) };
      }
      return { data: (data ?? []) as SurplusListingResponseRecord[], error: null };
    } catch (err) {
      return { data: null, error: mapSurplusError(extractErrorMessage(err)) };
    }
  },

  async createListing(
    input: CreateSurplusListingInput
  ): Promise<ServiceResult<SurplusListingRecord>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client
        .from('surplus_listings')
        .insert({
          organization_id: input.organization_id,
          waste_log_id: input.waste_log_id,
          safety_check_id: input.safety_check_id,
          item_name: input.item_name.trim(),
          quantity_kg: input.quantity_kg,
          collect_by_time: input.collect_by_time,
          pickup_address: input.pickup_address.trim(),
          pickup_instructions: input.pickup_instructions.trim(),
        })
        .select('*')
        .single();

      if (error) {
        return { data: null, error: mapSurplusError(error.message) };
      }
      return { data: normalizeListing(data as Record<string, unknown>), error: null };
    } catch (err) {
      return { data: null, error: mapSurplusError(extractErrorMessage(err)) };
    }
  },

  async deleteUnacceptedListing(id: string): Promise<ServiceResult<null>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { error } = await client.from('surplus_listings').delete().eq('id', id);
      if (error) {
        return { data: null, error: mapSurplusError(error.message) };
      }
      return { data: null, error: null };
    } catch (err) {
      return { data: null, error: mapSurplusError(extractErrorMessage(err)) };
    }
  },

  async acceptListing(listingId: string): Promise<ServiceResult<SurplusListingRecord>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client.rpc('accept_surplus_listing', {
        p_listing_id: listingId,
      });

      if (error) {
        return { data: null, error: mapSurplusError(error.message) };
      }
      return { data: normalizeListing(data as Record<string, unknown>), error: null };
    } catch (err) {
      return { data: null, error: mapSurplusError(extractErrorMessage(err)) };
    }
  },

  async rejectListing(
    listingId: string,
    reason = ''
  ): Promise<ServiceResult<SurplusListingResponseRecord>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client.rpc('reject_surplus_listing', {
        p_listing_id: listingId,
        p_reason: reason.trim(),
      });

      if (error) {
        return { data: null, error: mapSurplusError(error.message) };
      }
      return { data: data as SurplusListingResponseRecord, error: null };
    } catch (err) {
      return { data: null, error: mapSurplusError(extractErrorMessage(err)) };
    }
  },
};
