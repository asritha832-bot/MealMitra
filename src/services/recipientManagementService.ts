import type {
  FoodTypeCategory,
  RecipientProfileRecord,
  ServiceResult,
  VerifiedRecipientDirectoryRow,
} from '../types';
import { extractErrorMessage, getSupabaseClient } from './supabaseClient';

export const FOOD_TYPE_OPTIONS: Array<{ value: FoodTypeCategory; label: string }> = [
  { value: 'vegetarian', label: 'Vegetarian' },
  { value: 'vegan', label: 'Vegan' },
  { value: 'non_vegetarian', label: 'Non-Vegetarian' },
  { value: 'cooked_meals', label: 'Cooked Meals' },
  { value: 'dry_rations', label: 'Dry Rations / Grains' },
  { value: 'bakery', label: 'Bakery / Bread' },
  { value: 'fruits_vegetables', label: 'Fruits & Vegetables' },
];

export function getFoodTypeLabel(value: FoodTypeCategory): string {
  return FOOD_TYPE_OPTIONS.find((opt) => opt.value === value)?.label ?? value;
}

export interface SaveRecipientProfileInput {
  ngo_id: string;
  capacity_kg: number;
  accepted_food_types: FoodTypeCategory[];
  location: string;
  collection_start_time: string;
  collection_end_time: string;
  notes: string;
}

export interface ListingSuitabilityResult {
  suitable: boolean;
  reasons: string[];
  warnings: string[];
}

function timeToMinutes(timeStr: string): number | null {
  if (!timeStr) return null;
  const parts = timeStr.split(':');
  if (parts.length < 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

/**
 * Evaluates whether a verified NGO suits a surplus listing based strictly on
 * saved recipient profile details, returning plain-English reasons.
 */
export function evaluateRecipientSuitability(
  recipient: VerifiedRecipientDirectoryRow,
  criteria: {
    quantityKg: number | null;
    foodType: FoodTypeCategory | '';
    collectByIso: string;
    preferredLocation: string;
  }
): ListingSuitabilityResult {
  const reasons: string[] = [];
  const warnings: string[] = [];
  let suitable = true;

  // 1. Capacity check
  if (criteria.quantityKg !== null && criteria.quantityKg > 0) {
    if (recipient.capacity_kg <= 0) {
      suitable = false;
      warnings.push('Capacity is not set yet (0 kg).');
    } else if (recipient.capacity_kg >= criteria.quantityKg) {
      reasons.push(
        `Capacity fits (${recipient.capacity_kg} kg ≥ ${criteria.quantityKg} kg).`
      );
    } else {
      suitable = false;
      warnings.push(
        `Capacity too small (${recipient.capacity_kg} kg < ${criteria.quantityKg} kg).`
      );
    }
  } else if (recipient.capacity_kg > 0) {
    reasons.push(`Saved pickup capacity: ${recipient.capacity_kg} kg.`);
  } else {
    warnings.push('Capacity not saved yet.');
  }

  // 2. Food type check
  if (criteria.foodType) {
    if (recipient.accepted_food_types.length === 0) {
      suitable = false;
      warnings.push('Accepted food types not set yet.');
    } else if (recipient.accepted_food_types.includes(criteria.foodType)) {
      reasons.push(`Accepts ${getFoodTypeLabel(criteria.foodType)}.`);
    } else {
      suitable = false;
      warnings.push(`Does not list ${getFoodTypeLabel(criteria.foodType)} as accepted.`);
    }
  } else if (recipient.accepted_food_types.length > 0) {
    reasons.push(
      `Accepts: ${recipient.accepted_food_types.map(getFoodTypeLabel).join(', ')}.`
    );
  }

  // 3. Collection hours check against collect-by time
  if (criteria.collectByIso) {
    const dt = new Date(criteria.collectByIso);
    if (!Number.isNaN(dt.getTime())) {
      const targetMins = dt.getHours() * 60 + dt.getMinutes();
      const startMins = timeToMinutes(recipient.collection_start_time);
      const endMins = timeToMinutes(recipient.collection_end_time);
      if (startMins !== null && endMins !== null) {
        const within =
          startMins <= endMins
            ? targetMins >= startMins && targetMins <= endMins
            : targetMins >= startMins || targetMins <= endMins;
        if (within) {
          reasons.push(
            `Collect-by time falls within collection hours (${recipient.collection_start_time.slice(0, 5)}–${recipient.collection_end_time.slice(0, 5)}).`
          );
        } else {
          suitable = false;
          warnings.push(
            `Collect-by time is outside collection hours (${recipient.collection_start_time.slice(0, 5)}–${recipient.collection_end_time.slice(0, 5)}).`
          );
        }
      }
    }
  } else {
    reasons.push(
      `Collection hours: ${recipient.collection_start_time.slice(0, 5)}–${recipient.collection_end_time.slice(0, 5)}.`
    );
  }

  // 4. Location keyword match (informational reason — never blocks by itself unless empty)
  const prefLoc = criteria.preferredLocation.trim().toLowerCase();
  const recLoc = recipient.location.trim().toLowerCase();
  if (prefLoc) {
    if (!recLoc) {
      warnings.push('NGO location not saved yet.');
    } else if (recLoc.includes(prefLoc) || prefLoc.includes(recLoc)) {
      reasons.push(`Location matches "${recipient.location}".`);
    } else {
      warnings.push(`Different area: "${recipient.location}".`);
    }
  } else if (recipient.location.trim()) {
    reasons.push(`Location: ${recipient.location}.`);
  } else {
    warnings.push('Location not saved yet.');
  }

  return { suitable, reasons, warnings };
}

function normalizeRow(row: Record<string, unknown>): VerifiedRecipientDirectoryRow {
  return {
    ...(row as unknown as VerifiedRecipientDirectoryRow),
    capacity_kg: Number(row.capacity_kg ?? 0),
    accepted_food_types: Array.isArray(row.accepted_food_types)
      ? (row.accepted_food_types as FoodTypeCategory[])
      : [],
  };
}

function mapRecipientError(message: string): string {
  if (
    (message.includes('recipient_profiles') ||
      message.includes('list_verified_recipients') ||
      message.includes('platform_list_all_recipients')) &&
    (message.includes('does not exist') || message.includes('schema cache'))
  ) {
    return 'Database tables missing. Please run supabase/009_recipient_management.sql in your Supabase SQL Editor first.';
  }
  return message;
}

export const recipientManagementService = {
  async getOwnProfile(
    ngoId: string
  ): Promise<ServiceResult<RecipientProfileRecord | null>> {
    const client = getSupabaseClient();
    if (!client) return { data: null, error: 'Supabase is not configured yet.' };

    try {
      const { data, error } = await client
        .from('recipient_profiles')
        .select('*')
        .eq('ngo_id', ngoId)
        .maybeSingle();

      if (error) return { data: null, error: mapRecipientError(error.message) };
      if (!data) return { data: null, error: null };

      return {
        data: {
          ...(data as unknown as RecipientProfileRecord),
          capacity_kg: Number((data as { capacity_kg: number | string }).capacity_kg),
          accepted_food_types: Array.isArray(
            (data as { accepted_food_types?: unknown }).accepted_food_types
          )
            ? ((data as { accepted_food_types: FoodTypeCategory[] }).accepted_food_types)
            : [],
        },
        error: null,
      };
    } catch (err) {
      return { data: null, error: mapRecipientError(extractErrorMessage(err)) };
    }
  },

  async saveOwnProfile(
    input: SaveRecipientProfileInput
  ): Promise<ServiceResult<RecipientProfileRecord>> {
    const client = getSupabaseClient();
    if (!client) return { data: null, error: 'Supabase is not configured yet.' };
    if (input.capacity_kg < 0) {
      return { data: null, error: 'Capacity cannot be negative.' };
    }

    try {
      const { data, error } = await client
        .from('recipient_profiles')
        .upsert(
          {
            ngo_id: input.ngo_id,
            capacity_kg: input.capacity_kg,
            accepted_food_types: input.accepted_food_types,
            location: input.location.trim(),
            collection_start_time: input.collection_start_time,
            collection_end_time: input.collection_end_time,
            notes: input.notes.trim(),
          },
          { onConflict: 'ngo_id' }
        )
        .select('*')
        .single();

      if (error) return { data: null, error: mapRecipientError(error.message) };
      return {
        data: {
          ...(data as unknown as RecipientProfileRecord),
          capacity_kg: Number((data as { capacity_kg: number | string }).capacity_kg),
          accepted_food_types: Array.isArray(
            (data as { accepted_food_types?: unknown }).accepted_food_types
          )
            ? ((data as { accepted_food_types: FoodTypeCategory[] }).accepted_food_types)
            : [],
        },
        error: null,
      };
    } catch (err) {
      return { data: null, error: mapRecipientError(extractErrorMessage(err)) };
    }
  },

  async listVerifiedRecipients(): Promise<
    ServiceResult<VerifiedRecipientDirectoryRow[]>
  > {
    const client = getSupabaseClient();
    if (!client) return { data: null, error: 'Supabase is not configured yet.' };

    try {
      const { data, error } = await client.rpc('list_verified_recipients');
      if (error) return { data: null, error: mapRecipientError(error.message) };
      return {
        data: (data ?? []).map((r: unknown) =>
          normalizeRow(r as Record<string, unknown>)
        ),
        error: null,
      };
    } catch (err) {
      return { data: null, error: mapRecipientError(extractErrorMessage(err)) };
    }
  },

  async platformListAllRecipients(): Promise<
    ServiceResult<VerifiedRecipientDirectoryRow[]>
  > {
    const client = getSupabaseClient();
    if (!client) return { data: null, error: 'Supabase is not configured yet.' };

    try {
      const { data, error } = await client.rpc('platform_list_all_recipients');
      if (error) return { data: null, error: mapRecipientError(error.message) };
      return {
        data: (data ?? []).map((r: unknown) =>
          normalizeRow(r as Record<string, unknown>)
        ),
        error: null,
      };
    } catch (err) {
      return { data: null, error: mapRecipientError(extractErrorMessage(err)) };
    }
  },
};
