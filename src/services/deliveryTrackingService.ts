import type {
  DeliveryEventRecord,
  DeliveryEventType,
  DeliveryStatus,
  DeliveryTrackRecord,
  ServiceResult,
} from '../types';
import { extractErrorMessage, getSupabaseClient } from './supabaseClient';

export const DELIVERY_STATUS_META: Record<
  DeliveryEventType,
  { label: string; tone: 'neutral' | 'brand' | 'success' | 'warning' | 'danger' }
> = {
  listed: { label: 'Listed', tone: 'neutral' },
  accepted: { label: 'Accepted', tone: 'brand' },
  collected: { label: 'Collected', tone: 'warning' },
  delivered: { label: 'Delivered', tone: 'success' },
  rejected: { label: 'Rejected', tone: 'warning' },
  expired: { label: 'Expired', tone: 'danger' },
  cancelled: { label: 'Cancelled', tone: 'danger' },
};

export const DELIVERY_MAIN_STEPS: DeliveryStatus[] = [
  'listed',
  'accepted',
  'collected',
  'delivered',
];

function normalizeTrack(row: Record<string, unknown>): DeliveryTrackRecord {
  return {
    ...(row as unknown as DeliveryTrackRecord),
    listed_quantity_kg: Number(row.listed_quantity_kg),
    collected_quantity_kg:
      row.collected_quantity_kg === null || row.collected_quantity_kg === undefined
        ? null
        : Number(row.collected_quantity_kg),
    delivered_quantity_kg:
      row.delivered_quantity_kg === null || row.delivered_quantity_kg === undefined
        ? null
        : Number(row.delivered_quantity_kg),
  };
}

function normalizeEvent(row: Record<string, unknown>): DeliveryEventRecord {
  return {
    ...(row as unknown as DeliveryEventRecord),
    quantity_kg:
      row.quantity_kg === null || row.quantity_kg === undefined
        ? null
        : Number(row.quantity_kg),
  };
}

function mapTrackingError(message: string): string {
  if (
    (message.includes('delivery_tracks') || message.includes('delivery_events')) &&
    (message.includes('does not exist') || message.includes('schema cache'))
  ) {
    return 'Database tables missing. Please run supabase/006_delivery_tracking.sql in your Supabase SQL Editor first.';
  }
  return message;
}

export const deliveryTrackingService = {
  async listTracks(): Promise<ServiceResult<DeliveryTrackRecord[]>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      await client.rpc('sync_delivery_expiries');

      const { data, error } = await client
        .from('delivery_tracks')
        .select('*')
        .order('listed_at', { ascending: false });

      if (error) {
        return { data: null, error: mapTrackingError(error.message) };
      }
      return {
        data: (data ?? []).map((row) => normalizeTrack(row as Record<string, unknown>)),
        error: null,
      };
    } catch (err) {
      return { data: null, error: mapTrackingError(extractErrorMessage(err)) };
    }
  },

  async listEvents(): Promise<ServiceResult<DeliveryEventRecord[]>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client
        .from('delivery_events')
        .select('*')
        .order('occurred_at', { ascending: true });

      if (error) {
        return { data: null, error: mapTrackingError(error.message) };
      }
      return {
        data: (data ?? []).map((row) => normalizeEvent(row as Record<string, unknown>)),
        error: null,
      };
    } catch (err) {
      return { data: null, error: mapTrackingError(extractErrorMessage(err)) };
    }
  },

  async markCollected(
    listingId: string,
    quantityKg: number,
    confirmationNote: string
  ): Promise<ServiceResult<DeliveryTrackRecord>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client.rpc('mark_delivery_collected', {
        p_listing_id: listingId,
        p_quantity_kg: quantityKg,
        p_confirmation_note: confirmationNote.trim(),
      });

      if (error) {
        return { data: null, error: mapTrackingError(error.message) };
      }
      return { data: normalizeTrack(data as Record<string, unknown>), error: null };
    } catch (err) {
      return { data: null, error: mapTrackingError(extractErrorMessage(err)) };
    }
  },

  async markDelivered(
    listingId: string,
    quantityKg: number,
    confirmationNote: string
  ): Promise<ServiceResult<DeliveryTrackRecord>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client.rpc('mark_delivery_delivered', {
        p_listing_id: listingId,
        p_quantity_kg: quantityKg,
        p_confirmation_note: confirmationNote.trim(),
      });

      if (error) {
        return { data: null, error: mapTrackingError(error.message) };
      }
      return { data: normalizeTrack(data as Record<string, unknown>), error: null };
    } catch (err) {
      return { data: null, error: mapTrackingError(extractErrorMessage(err)) };
    }
  },

  async cancelListing(
    listingId: string,
    reason: string
  ): Promise<ServiceResult<DeliveryTrackRecord>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client.rpc('cancel_delivery_listing', {
        p_listing_id: listingId,
        p_reason: reason.trim(),
      });

      if (error) {
        return { data: null, error: mapTrackingError(error.message) };
      }
      return { data: normalizeTrack(data as Record<string, unknown>), error: null };
    } catch (err) {
      return { data: null, error: mapTrackingError(extractErrorMessage(err)) };
    }
  },
};
