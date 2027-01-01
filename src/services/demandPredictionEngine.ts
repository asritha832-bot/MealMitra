import { getMealLabel } from '../config/meals';
import type {
  AttendanceRecord,
  ConfidenceLevel,
  MenuRecord,
  OrganisationType,
  RestaurantMealType,
  RestaurantOrderRecord,
} from '../types';

export interface PredictionInput {
  orgType: OrganisationType;
  targetDate: string;
  mealType: RestaurantMealType;
  targetExpected: number | null;
  isHoliday: boolean;
  eventNote: string;
  menuForTarget: MenuRecord | null;
  pastAttendance: AttendanceRecord[];
  pastOrders: RestaurantOrderRecord[];
}

export interface HistoricalPoint {
  date: string;
  value: number;
  expected: number | null;
  weight: number;
  sameWeekday: boolean;
  isHoliday: boolean;
  eventNote: string;
  isSample: boolean;
}

export interface PredictionOutput {
  unitLabel: 'meals' | 'orders';
  suggestedMeals: number | null;
  baseWeightedAverage: number | null;
  confidence: ConfidenceLevel;
  reasons: string[];
  reasonText: string;
  recordsUsed: number;
  sameWeekdayUsed: number;
  sampleRecordsUsed: number;
  realRecordsUsed: number;
  sampleDataUsed: boolean;
  menuSummary: string;
  comparablePoints: HistoricalPoint[];
}

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function diffInDays(targetIso: string, pastIso: string): number {
  const msPerDay = 1000 * 60 * 60 * 24;
  return Math.round(
    (parseIsoDate(targetIso).getTime() - parseIsoDate(pastIso).getTime()) / msPerDay
  );
}

function weightedMean(items: Array<{ value: number; weight: number }>): number {
  const weightSum = items.reduce((acc, item) => acc + item.weight, 0);
  if (weightSum === 0) return 0;
  return items.reduce((acc, item) => acc + item.value * item.weight, 0) / weightSum;
}

/**
 * Pure, deterministic weighted-average demand estimator.
 * Isolated here so a future Python FastAPI + ML model can replace or compare with it.
 */
export function calculateDemandPrediction(input: PredictionInput): PredictionOutput {
  const isRestaurant = input.orgType === 'restaurant';
  const unitLabel: 'meals' | 'orders' = isRestaurant ? 'orders' : 'meals';
  const mealLabel = getMealLabel(input.mealType);
  const targetDay = parseIsoDate(input.targetDate);
  const targetWeekday = targetDay.getDay();
  const weekdayName = WEEKDAY_NAMES[targetWeekday];

  const menuSummary = input.menuForTarget
    ? `${input.menuForTarget.items}${
        input.menuForTarget.expected_servings !== null
          ? ` (planned servings: ${input.menuForTarget.expected_servings})`
          : ''
      }`
    : '';

  // Normalize past rows matching the same meal strictly before targetDate.
  const allSameMeal: HistoricalPoint[] = isRestaurant
    ? input.pastOrders
        .filter((r) => r.meal_type === input.mealType && r.record_date < input.targetDate)
        .map((r) => {
          const daysAgo = Math.max(1, diffInDays(input.targetDate, r.record_date));
          return {
            date: r.record_date,
            value: r.order_count,
            expected: r.covers_count,
            weight: Math.exp(-daysAgo / 14),
            sameWeekday: parseIsoDate(r.record_date).getDay() === targetWeekday,
            isHoliday: false,
            eventNote: r.event_note.trim(),
            isSample: Boolean(r.is_sample),
          };
        })
    : input.pastAttendance
        .filter((r) => r.meal_type === input.mealType && r.record_date < input.targetDate)
        .map((r) => {
          const daysAgo = Math.max(1, diffInDays(input.targetDate, r.record_date));
          return {
            date: r.record_date,
            value: r.meals_served,
            expected: r.expected_attendance,
            weight: Math.exp(-daysAgo / 14),
            sameWeekday: parseIsoDate(r.record_date).getDay() === targetWeekday,
            isHoliday: r.is_holiday,
            eventNote: r.event_note.trim(),
            isSample: Boolean(r.is_sample),
          };
        });

  allSameMeal.sort((a, b) => b.date.localeCompare(a.date));

  const reasons: string[] = [];

  if (menuSummary) {
    reasons.push(`Saved menu for this meal: ${menuSummary}.`);
  } else {
    reasons.push(`No menu saved yet for ${mealLabel} on ${input.targetDate}.`);
  }

  // Honest minimum-data check: never invent a number when data is too small.
  if (allSameMeal.length < 2) {
    reasons.unshift(
      `Not enough past ${mealLabel} records before ${input.targetDate} (found ${allSameMeal.length}; need at least 2). No suggestion was invented — enter your own number below, add more records, or load Sample data to test.`
    );
    return {
      unitLabel,
      suggestedMeals: null,
      baseWeightedAverage: null,
      confidence: 'insufficient',
      reasons,
      reasonText: reasons.join(' '),
      recordsUsed: allSameMeal.length,
      sameWeekdayUsed: allSameMeal.filter((p) => p.sameWeekday).length,
      sampleRecordsUsed: allSameMeal.filter((p) => p.isSample).length,
      realRecordsUsed: allSameMeal.filter((p) => !p.isSample).length,
      sampleDataUsed: allSameMeal.some((p) => p.isSample),
      menuSummary,
      comparablePoints: allSameMeal,
    };
  }

  const sameWeekdayRows = allSameMeal.filter((p) => p.sameWeekday);
  const usingSameWeekdayOnly = sameWeekdayRows.length >= 2;
  const basisRows = usingSameWeekdayOnly ? sameWeekdayRows : allSameMeal;

  const sampleRecordsUsed = basisRows.filter((p) => p.isSample).length;
  const realRecordsUsed = basisRows.filter((p) => !p.isSample).length;
  const sampleDataUsed = sampleRecordsUsed > 0;

  // Give recent days higher weight (exponential decay half-life ~10 days).
  // In fallback mode (mixed weekdays), give matching weekday rows a gentle 1.5x lift.
  const weightedBasis = basisRows.map((p) => ({
    value: p.value,
    weight: !usingSameWeekdayOnly && p.sameWeekday ? p.weight * 1.5 : p.weight,
  }));

  const baseWeightedAvg = weightedMean(weightedBasis);
  let estimate = baseWeightedAvg;

  if (usingSameWeekdayOnly) {
    reasons.unshift(
      `Weighted average of ${sameWeekdayRows.length} past ${weekdayName} ${mealLabel} days (more recent days carry higher weight): ${Math.round(baseWeightedAvg)} ${unitLabel}.`
    );
  } else {
    reasons.unshift(
      `Only ${sameWeekdayRows.length} past ${weekdayName} ${mealLabel} record(s) found, so this uses ${allSameMeal.length} recent ${mealLabel} days across weekdays (recent days weighted higher): ${Math.round(baseWeightedAvg)} ${unitLabel}.`
    );
  }

  // Adjustment 1: Expected attendance (hostel/canteen) or expected orders (restaurant)
  if (input.targetExpected !== null && input.targetExpected >= 0) {
    if (isRestaurant) {
      const blended = input.targetExpected * 0.6 + baseWeightedAvg * 0.4;
      reasons.push(
        `Adjusted for today's expected orders (${input.targetExpected}): blended 60% expected orders with 40% recent weighted trend -> ${Math.round(blended)} orders.`
      );
      estimate = blended;
    } else {
      const withExpected = basisRows.filter((p) => p.expected !== null && p.expected > 0);
      const ratioSource =
        withExpected.length >= 2
          ? withExpected
          : allSameMeal.filter((p) => p.expected !== null && p.expected > 0);

      if (ratioSource.length >= 2) {
        const wServed = weightedMean(
          ratioSource.map((p) => ({ value: p.value, weight: p.weight }))
        );
        const wExpected = weightedMean(
          ratioSource.map((p) => ({ value: p.expected as number, weight: p.weight }))
        );
        if (wExpected > 0) {
          const turnoutRatio = wServed / wExpected;
          const adjusted = input.targetExpected * turnoutRatio;
          reasons.push(
            `Adjusted for today's expected attendance (${input.targetExpected}) using past turnout ratio of ${Math.round(
              turnoutRatio * 100
            )}% (meals served ÷ expected) -> ${Math.round(adjusted)} meals.`
          );
          estimate = adjusted;
        }
      } else {
        reasons.push(
          `Expected attendance (${input.targetExpected}) noted, but too few past records have expected attendance to compute a turnout ratio.`
        );
      }
    }
  }

  // Adjustment 2: Holiday adjustment
  if (input.isHoliday) {
    const pastHolidays = allSameMeal.filter((p) => p.isHoliday);
    const pastNormal = allSameMeal.filter((p) => !p.isHoliday);
    if (pastHolidays.length >= 2 && pastNormal.length >= 2) {
      const holidayAvg = weightedMean(
        pastHolidays.map((p) => ({ value: p.value, weight: p.weight }))
      );
      const normalAvg = weightedMean(
        pastNormal.map((p) => ({ value: p.value, weight: p.weight }))
      );
      if (normalAvg > 0) {
        const factor = holidayAvg / normalAvg;
        estimate = estimate * factor;
        reasons.push(
          `Holiday adjustment from ${pastHolidays.length} past holiday day(s): applied ${Math.round(
            factor * 100
          )}% factor -> ${Math.round(estimate)} ${unitLabel}.`
        );
      }
    } else {
      estimate = estimate * 0.75;
      reasons.push(
        `Holiday rule adjustment: fewer than 2 past holiday days exist, so a 25% reduction (×0.75) was applied -> ${Math.round(
          estimate
        )} ${unitLabel}. Please double-check before confirming.`
      );
    }
  }

  // Adjustment 3: Event note adjustment
  if (input.eventNote.trim() !== '') {
    const pastEvents = allSameMeal.filter(
      (p) => p.eventNote !== '' && !p.isHoliday
    );
    const pastRegular = allSameMeal.filter(
      (p) => p.eventNote === '' && !p.isHoliday
    );
    if (pastEvents.length >= 2 && pastRegular.length >= 2) {
      const eventAvg = weightedMean(
        pastEvents.map((p) => ({ value: p.value, weight: p.weight }))
      );
      const regularAvg = weightedMean(
        pastRegular.map((p) => ({ value: p.value, weight: p.weight }))
      );
      if (regularAvg > 0) {
        const factor = eventAvg / regularAvg;
        estimate = estimate * factor;
        reasons.push(
          `Event "${input.eventNote.trim()}" adjustment from ${pastEvents.length} past event day(s): applied ${Math.round(
            factor * 100
          )}% factor -> ${Math.round(estimate)} ${unitLabel}.`
        );
      }
    } else {
      reasons.push(
        `Event noted ("${input.eventNote.trim()}"), but fewer than 2 past event days exist to measure its effect automatically. Please review and adjust before confirming.`
      );
    }
  }

  // Explicit sample data notice
  if (sampleDataUsed) {
    reasons.push(
      `Includes Sample data: ${sampleRecordsUsed} sample record(s) and ${realRecordsUsed} real record(s).`
    );
  } else {
    reasons.push(`Based entirely on ${realRecordsUsed} real saved record(s).`);
  }

  // Confidence level
  let confidence: ConfidenceLevel = 'low';
  if (sameWeekdayRows.length >= 3 && allSameMeal.length >= 8) {
    confidence = 'high';
  } else if (
    (usingSameWeekdayOnly && sameWeekdayRows.length >= 2) ||
    allSameMeal.length >= 5
  ) {
    confidence = 'medium';
  }

  return {
    unitLabel,
    suggestedMeals: Math.max(0, Math.round(estimate)),
    baseWeightedAverage: Math.max(0, Math.round(baseWeightedAvg)),
    confidence,
    reasons,
    reasonText: reasons.join(' '),
    recordsUsed: basisRows.length,
    sameWeekdayUsed: sameWeekdayRows.length,
    sampleRecordsUsed,
    realRecordsUsed,
    sampleDataUsed,
    menuSummary,
    comparablePoints: basisRows.slice(0, 8),
  };
}
