import type {
  InventoryItemRecord,
  InventoryMovementRecord,
  InventoryUnit,
  ServiceResult,
  StockMovementType,
} from '../types';
import { extractErrorMessage, getSupabaseClient } from './supabaseClient';

export const INVENTORY_UNIT_OPTIONS: Array<{ value: InventoryUnit; label: string }> = [
  { value: 'kg', label: 'kg' },
  { value: 'g', label: 'g' },
  { value: 'litres', label: 'litres' },
  { value: 'ml', label: 'ml' },
  { value: 'pieces', label: 'pieces' },
  { value: 'packets', label: 'packets' },
  { value: 'bags', label: 'bags' },
  { value: 'boxes', label: 'boxes' },
];

export interface CreateInventoryItemInput {
  organization_id: string;
  ingredient_name: string;
  quantity: number;
  unit: InventoryUnit;
  expiry_date: string | null;
  minimum_stock: number;
  notes: string;
}

export interface UpdateInventoryItemInput {
  ingredient_name: string;
  unit: InventoryUnit;
  expiry_date: string | null;
  minimum_stock: number;
  notes: string;
}

function normalizeItem(row: Record<string, unknown>): InventoryItemRecord {
  return {
    ...(row as unknown as InventoryItemRecord),
    quantity: Number(row.quantity),
    minimum_stock: Number(row.minimum_stock),
  };
}

function normalizeMovement(row: Record<string, unknown>): InventoryMovementRecord {
  return {
    ...(row as unknown as InventoryMovementRecord),
    quantity: Number(row.quantity),
    previous_quantity: Number(row.previous_quantity),
    new_quantity: Number(row.new_quantity),
  };
}

function mapInventoryError(message: string): string {
  if (
    (message.includes('inventory_items') || message.includes('inventory_movements')) &&
    (message.includes('does not exist') || message.includes('schema cache'))
  ) {
    return 'Database tables missing. Please run supabase/007_inventory.sql in your Supabase SQL Editor first.';
  }
  return message;
}

export const inventoryService = {
  async listItems(
    organizationId: string
  ): Promise<ServiceResult<InventoryItemRecord[]>> {
    const client = getSupabaseClient();
    if (!client) return { data: null, error: 'Supabase is not configured yet.' };

    try {
      const { data, error } = await client
        .from('inventory_items')
        .select('*')
        .eq('organization_id', organizationId)
        .order('ingredient_name', { ascending: true });

      if (error) return { data: null, error: mapInventoryError(error.message) };
      return {
        data: (data ?? []).map((r) => normalizeItem(r as Record<string, unknown>)),
        error: null,
      };
    } catch (err) {
      return { data: null, error: mapInventoryError(extractErrorMessage(err)) };
    }
  },

  async listMovements(
    organizationId: string
  ): Promise<ServiceResult<InventoryMovementRecord[]>> {
    const client = getSupabaseClient();
    if (!client) return { data: null, error: 'Supabase is not configured yet.' };

    try {
      const { data, error } = await client
        .from('inventory_movements')
        .select('*')
        .eq('organization_id', organizationId)
        .order('moved_at', { ascending: false })
        .limit(100);

      if (error) return { data: null, error: mapInventoryError(error.message) };
      return {
        data: (data ?? []).map((r) =>
          normalizeMovement(r as Record<string, unknown>)
        ),
        error: null,
      };
    } catch (err) {
      return { data: null, error: mapInventoryError(extractErrorMessage(err)) };
    }
  },

  async createItem(
    input: CreateInventoryItemInput
  ): Promise<ServiceResult<InventoryItemRecord>> {
    const client = getSupabaseClient();
    if (!client) return { data: null, error: 'Supabase is not configured yet.' };
    if (input.quantity < 0 || input.minimum_stock < 0) {
      return { data: null, error: 'Quantity and minimum stock cannot be negative.' };
    }

    try {
      const { data, error } = await client
        .from('inventory_items')
        .insert({
          organization_id: input.organization_id,
          ingredient_name: input.ingredient_name.trim(),
          quantity: input.quantity,
          unit: input.unit,
          expiry_date: input.expiry_date || null,
          minimum_stock: input.minimum_stock,
          notes: input.notes.trim(),
        })
        .select('*')
        .single();

      if (error) return { data: null, error: mapInventoryError(error.message) };
      return { data: normalizeItem(data as Record<string, unknown>), error: null };
    } catch (err) {
      return { data: null, error: mapInventoryError(extractErrorMessage(err)) };
    }
  },

  async updateItemDetails(
    id: string,
    input: UpdateInventoryItemInput
  ): Promise<ServiceResult<InventoryItemRecord>> {
    const client = getSupabaseClient();
    if (!client) return { data: null, error: 'Supabase is not configured yet.' };
    if (input.minimum_stock < 0) {
      return { data: null, error: 'Minimum stock cannot be negative.' };
    }

    try {
      const { data, error } = await client
        .from('inventory_items')
        .update({
          ingredient_name: input.ingredient_name.trim(),
          unit: input.unit,
          expiry_date: input.expiry_date || null,
          minimum_stock: input.minimum_stock,
          notes: input.notes.trim(),
        })
        .eq('id', id)
        .select('*')
        .single();

      if (error) return { data: null, error: mapInventoryError(error.message) };
      return { data: normalizeItem(data as Record<string, unknown>), error: null };
    } catch (err) {
      return { data: null, error: mapInventoryError(extractErrorMessage(err)) };
    }
  },

  async adjustStock(
    itemId: string,
    movementType: StockMovementType,
    quantity: number,
    reason = ''
  ): Promise<ServiceResult<InventoryItemRecord>> {
    const client = getSupabaseClient();
    if (!client) return { data: null, error: 'Supabase is not configured yet.' };

    try {
      const { data, error } = await client.rpc('adjust_inventory_stock', {
        p_item_id: itemId,
        p_movement_type: movementType,
        p_quantity: quantity,
        p_reason: reason.trim(),
      });

      if (error) return { data: null, error: mapInventoryError(error.message) };
      return { data: normalizeItem(data as Record<string, unknown>), error: null };
    } catch (err) {
      return { data: null, error: mapInventoryError(extractErrorMessage(err)) };
    }
  },

  async removeItem(id: string): Promise<ServiceResult<null>> {
    const client = getSupabaseClient();
    if (!client) return { data: null, error: 'Supabase is not configured yet.' };

    try {
      const { error } = await client.from('inventory_items').delete().eq('id', id);
      if (error) return { data: null, error: mapInventoryError(error.message) };
      return { data: null, error: null };
    } catch (err) {
      return { data: null, error: mapInventoryError(extractErrorMessage(err)) };
    }
  },
};
