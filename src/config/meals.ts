import type { MealType, RestaurantMealType } from '../types';

export const MEAL_TYPE_OPTIONS: Array<{ value: MealType; label: string }> = [
  { value: 'breakfast', label: 'Breakfast' },
  { value: 'lunch', label: 'Lunch' },
  { value: 'snacks', label: 'Snacks' },
  { value: 'dinner', label: 'Dinner' },
];

export const RESTAURANT_MEAL_OPTIONS: Array<{
  value: RestaurantMealType;
  label: string;
}> = [
  ...MEAL_TYPE_OPTIONS,
  { value: 'all_day', label: 'All Day Total' },
];

export const MEAL_SORT_ORDER: Record<RestaurantMealType, number> = {
  breakfast: 1,
  lunch: 2,
  snacks: 3,
  dinner: 4,
  all_day: 5,
};

export function getMealLabel(mealType: RestaurantMealType): string {
  const found = RESTAURANT_MEAL_OPTIONS.find((item) => item.value === mealType);
  return found ? found.label : mealType;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return isoDate;
  }
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount);
}
