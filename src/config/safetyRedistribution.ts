import type { SafetyChecklist, SurplusListingStatus } from '../types';

export const SAFETY_CHECKLIST_ITEMS: Array<{
  key: keyof SafetyChecklist;
  label: string;
  description: string;
}> = [
  {
    key: 'covered_and_clean',
    label: 'Covered & clean containers',
    description: 'Food was kept covered in clean, food-grade containers.',
  },
  {
    key: 'not_previously_served',
    label: 'Never served to diners',
    description: 'This is unserved surplus only (not plate waste or kitchen waste).',
  },
  {
    key: 'safe_temperature',
    label: 'Kept at safe temperature',
    description: 'Stored hot or chilled appropriately after cooking.',
  },
  {
    key: 'within_time_limit',
    label: 'Within holding time limit',
    description: 'Time since preparation is still within safe distribution limits.',
  },
  {
    key: 'no_spoilage_signs',
    label: 'No signs of spoilage',
    description: 'No unusual smell, colour, texture, or container damage.',
  },
  {
    key: 'allergen_info_noted',
    label: 'Ingredients & allergen info noted',
    description: 'Basic ingredient / veg / allergen details can be shared on pickup.',
  },
];

export const EMPTY_CHECKLIST: SafetyChecklist = {
  covered_and_clean: false,
  not_previously_served: false,
  safe_temperature: false,
  within_time_limit: false,
  no_spoilage_signs: false,
  allergen_info_noted: false,
};

export function areAllChecklistItemsChecked(checklist: SafetyChecklist): boolean {
  return SAFETY_CHECKLIST_ITEMS.every((item) => Boolean(checklist[item.key]));
}

export const LISTING_STATUS_META: Record<
  SurplusListingStatus,
  { label: string; tone: 'brand' | 'success' | 'danger' }
> = {
  available: { label: 'Available', tone: 'brand' },
  accepted: { label: 'Accepted', tone: 'success' },
  expired: { label: 'Expired', tone: 'danger' },
};

export function formatCountdown(collectByIso: string, nowMs: number): {
  expired: boolean;
  label: string;
} {
  const targetMs = new Date(collectByIso).getTime();
  if (Number.isNaN(targetMs)) {
    return { expired: false, label: '—' };
  }
  const diff = targetMs - nowMs;
  if (diff <= 0) {
    return { expired: true, label: 'Expired' };
  }
  const totalSeconds = Math.floor(diff / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return { expired: false, label: `${days}d ${remHours}h ${minutes}m left` };
  }
  if (hours > 0) {
    return {
      expired: false,
      label: `${hours}h ${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s left`,
    };
  }
  return {
    expired: false,
    label: `${minutes}m ${String(seconds).padStart(2, '0')}s left`,
  };
}

export function toDateTimeLocalValue(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day}T${hh}:${mm}`;
}

export function fromDateTimeLocalToIso(localValue: string): string {
  if (!localValue) return '';
  const d = new Date(localValue);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString();
}

export function defaultCollectByLocalValue(hoursAhead = 2): string {
  const d = new Date(Date.now() + hoursAhead * 3600 * 1000);
  d.setSeconds(0, 0);
  return toDateTimeLocalValue(d.toISOString());
}

export function formatDateTimeDisplay(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return isoString;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function buildPrepDateTimeLocal(dateStr: string, timeStr?: string): string {
  if (!dateStr) return '';
  const t = timeStr ? timeStr.slice(0, 5) : '12:00';
  return `${dateStr}T${t}`;
}
