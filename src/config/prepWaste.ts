import type { FoodPreparationRecord, PrepUnit, WasteType } from '../types';

export const PREP_UNIT_OPTIONS: Array<{ value: PrepUnit; label: string }> = [
  { value: 'kg', label: 'kg (kilograms)' },
  { value: 'g', label: 'g (grams)' },
  { value: 'litres', label: 'litres' },
  { value: 'servings', label: 'servings' },
  { value: 'portions', label: 'portions' },
  { value: 'plates', label: 'plates' },
];

export const WASTE_TYPE_OPTIONS: Array<{
  value: WasteType;
  label: string;
  description: string;
}> = [
  {
    value: 'unserved_surplus',
    label: 'Unserved surplus',
    description: 'Clean food prepared but never served to diners.',
  },
  {
    value: 'plate_waste',
    label: 'Plate waste',
    description: 'Food left behind on plates after service.',
  },
  {
    value: 'kitchen_waste',
    label: 'Kitchen waste',
    description: 'Peels, trimmings, burnt food, or spoiled ingredients.',
  },
];

export const WASTE_TYPE_META: Record<
  WasteType,
  { label: string; tone: 'brand' | 'warning' | 'danger' }
> = {
  unserved_surplus: { label: 'Unserved surplus', tone: 'brand' },
  plate_waste: { label: 'Plate waste', tone: 'warning' },
  kitchen_waste: { label: 'Kitchen waste', tone: 'danger' },
};

/**
 * Computes leftover quantity in the preparation's original unit.
 */
export function getRemainingQuantity(
  prep: Pick<FoodPreparationRecord, 'quantity_prepared' | 'quantity_served'>
): number {
  return Math.max(0, round3(prep.quantity_prepared - prep.quantity_served));
}

/**
 * Converts prepared - served to kg ONLY when the preparation unit matches weight
 * (kg directly, or g divided by 1000). Returns null when units do not match kg
 * so we never invent a fake weight conversion.
 */
export function calculateSurplusWeightKg(
  prep: Pick<FoodPreparationRecord, 'quantity_prepared' | 'quantity_served' | 'unit'>
): number | null {
  const remaining = getRemainingQuantity(prep);
  if (prep.unit === 'kg') {
    return round3(remaining);
  }
  if (prep.unit === 'g') {
    return round3(remaining / 1000);
  }
  return null;
}

export function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function formatWeightKg(value: number): string {
  return `${Number(value.toFixed(3))} kg`;
}

export function formatQuantity(value: number, unit: string): string {
  return `${Number(value.toFixed(3))} ${unit}`;
}

export function formatTimeDisplay(timeStr: string): string {
  if (!timeStr) return '—';
  // Supabase "time" comes as "HH:MM:SS"
  const parts = timeStr.split(':');
  if (parts.length < 2) return timeStr;
  const h = Number(parts[0]);
  const m = parts[1];
  if (Number.isNaN(h)) return timeStr;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${m} ${suffix}`;
}

export function getCurrentTimeValue(): string {
  const now = new Date();
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}
