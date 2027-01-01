import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChefHat,
  HeartHandshake,
  Printer,
  RefreshCw,
  Scale,
  Trash2,
  Utensils,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  attendanceOrdersService,
  deliveryTrackingService,
  demandPredictionService,
  foodPreparationService,
  wasteManagementService,
} from '../../services';
import { getOrgTypeLabels } from '../../config/orgTypeLabels';
import { formatShortDate, getMealLabel, getTodayIsoDate } from '../../config/meals';
import { formatQuantity, formatWeightKg, round3 } from '../../config/prepWaste';
import type {
  AttendanceRecord,
  DeliveryEventRecord,
  DeliveryTrackRecord,
  DemandPredictionRecord,
  FoodPreparationRecord,
  RestaurantOrderRecord,
  WasteLogRecord,
} from '../../types';
import { AppShell } from '../../components/layout/AppShell';
import { StatCard } from '../../components/data/StatCard';
import { DataTableShell } from '../../components/data/DataTableShell';
import { GroupedBarChart, type ChartDatum } from '../../components/data/GroupedBarChart';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
} from '../../components/ui';

type ChartGranularity = 'daily' | 'weekly';

function addDaysIso(baseIso: string, delta: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + delta);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function getIsoWeekStart(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const day = dt.getDay(); // 0=Sun..6=Sat
  const diff = day === 0 ? -6 : 1 - day; // Monday start
  dt.setDate(dt.getDate() + diff);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function shortAxisLabel(isoDate: string, granularity: ChartGranularity): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const label = dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
  return granularity === 'weekly' ? `Wk ${label}` : label;
}

function toLocalDateKey(isoTimestamp: string): string {
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return isoTimestamp.slice(0, 10);
  const yy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function inDateRange(dateStr: string, fromDate: string, toDate: string): boolean {
  if (fromDate && dateStr < fromDate) return false;
  if (toDate && dateStr > toDate) return false;
  return true;
}

export function AnalyticsReportsPage() {
  const { profile, organisation } = useAuth();
  const isRestaurant = organisation?.org_type === 'restaurant';
  const orgLabels = getOrgTypeLabels(organisation?.org_type);

  const todayIso = getTodayIsoDate();
  const [fromDate, setFromDate] = useState(() => addDaysIso(todayIso, -29));
  const [toDate, setToDate] = useState(todayIso);
  const [granularity, setGranularity] = useState<ChartGranularity>('daily');

  const [preps, setPreps] = useState<FoodPreparationRecord[]>([]);
  const [wastes, setWastes] = useState<WasteLogRecord[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [orders, setOrders] = useState<RestaurantOrderRecord[]>([]);
  const [predictions, setPredictions] = useState<DemandPredictionRecord[]>([]);
  const [tracks, setTracks] = useState<DeliveryTrackRecord[]>([]);
  const [events, setEvents] = useState<DeliveryEventRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!organisation?.id) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    const [prepRes, wasteRes, attRes, ordRes, predRes, trackRes, eventRes] =
      await Promise.all([
        foodPreparationService.listByOrganisation(organisation.id),
        wasteManagementService.listByOrganisation(organisation.id),
        isRestaurant
          ? Promise.resolve({ data: [] as AttendanceRecord[], error: null })
          : attendanceOrdersService.listAttendance(organisation.id),
        isRestaurant
          ? attendanceOrdersService.listRestaurantOrders(organisation.id)
          : Promise.resolve({ data: [] as RestaurantOrderRecord[], error: null }),
        demandPredictionService.listPredictions(organisation.id),
        deliveryTrackingService.listTracks(),
        deliveryTrackingService.listEvents(),
      ]);

    const firstError =
      prepRes.error ||
      wasteRes.error ||
      attRes.error ||
      ordRes.error ||
      predRes.error ||
      trackRes.error ||
      eventRes.error;

    if (firstError) {
      setError(firstError);
    } else {
      setPreps(prepRes.data ?? []);
      setWastes(wasteRes.data ?? []);
      setAttendance(attRes.data ?? []);
      setOrders(ordRes.data ?? []);
      setPredictions(predRes.data ?? []);
      setTracks((trackRes.data ?? []).filter((t) => t.organization_id === organisation.id));
      setEvents((eventRes.data ?? []).filter((e) => e.organization_id === organisation.id));
    }
    setLoading(false);
  }, [organisation?.id, isRestaurant]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Date-filtered datasets
  const fPreps = useMemo(
    () => preps.filter((p) => inDateRange(p.prep_date, fromDate, toDate)),
    [preps, fromDate, toDate]
  );
  const fWastes = useMemo(
    () => wastes.filter((w) => inDateRange(w.waste_date, fromDate, toDate)),
    [wastes, fromDate, toDate]
  );
  const fAttendance = useMemo(
    () => attendance.filter((a) => inDateRange(a.record_date, fromDate, toDate)),
    [attendance, fromDate, toDate]
  );
  const fOrders = useMemo(
    () => orders.filter((o) => inDateRange(o.record_date, fromDate, toDate)),
    [orders, fromDate, toDate]
  );
  const fPredictions = useMemo(
    () => predictions.filter((p) => inDateRange(p.target_date, fromDate, toDate)),
    [predictions, fromDate, toDate]
  );
  const fTracks = useMemo(
    () =>
      tracks.filter((t) =>
        inDateRange(toLocalDateKey(t.listed_at), fromDate, toDate)
      ),
    [tracks, fromDate, toDate]
  );
  const fEvents = useMemo(
    () =>
      events.filter((e) =>
        inDateRange(toLocalDateKey(e.occurred_at), fromDate, toDate)
      ),
    [events, fromDate, toDate]
  );

  // Sample data detection (never disguise sample rows as real results)
  const sampleInfo = useMemo(() => {
    const sampleAttendance = fAttendance.filter((a) => a.is_sample).length;
    const sampleOrders = fOrders.filter((o) => o.is_sample).length;
    const samplePredictions = fPredictions.filter((p) => p.sample_data_used).length;
    return {
      any: sampleAttendance > 0 || sampleOrders > 0 || samplePredictions > 0,
      sampleAttendance,
      sampleOrders,
      samplePredictions,
    };
  }, [fAttendance, fOrders, fPredictions]);

  // Food prepared & served grouped STRICTLY by unit (g converts safely to kg; nothing else mixes!)
  const prepByUnit = useMemo(() => {
    const map = new Map<string, { prepared: number; served: number; batches: number }>();
    for (const p of fPreps) {
      const normalizedUnit = p.unit === 'g' ? 'kg' : p.unit;
      const factor = p.unit === 'g' ? 0.001 : 1;
      const cur = map.get(normalizedUnit) ?? { prepared: 0, served: 0, batches: 0 };
      cur.prepared = round3(cur.prepared + p.quantity_prepared * factor);
      cur.served = round3(cur.served + p.quantity_served * factor);
      cur.batches += 1;
      map.set(normalizedUnit, cur);
    }
    return Array.from(map.entries()).map(([unit, stats]) => ({ unit, ...stats }));
  }, [fPreps]);

  // Waste totals strictly in kg
  const wasteTotals = useMemo(() => {
    const surplus = round3(
      fWastes
        .filter((w) => w.waste_type === 'unserved_surplus')
        .reduce((acc, w) => acc + w.weight_kg, 0)
    );
    const plate = round3(
      fWastes
        .filter((w) => w.waste_type === 'plate_waste')
        .reduce((acc, w) => acc + w.weight_kg, 0)
    );
    const kitchen = round3(
      fWastes
        .filter((w) => w.waste_type === 'kitchen_waste')
        .reduce((acc, w) => acc + w.weight_kg, 0)
    );
    return { surplus, plate, kitchen, total: round3(surplus + plate + kitchen) };
  }, [fWastes]);

  // Redistributed food: STRICTLY ONLY status === 'delivered'!
  const pickupMetrics = useMemo(() => {
    const deliveredTracks = fTracks.filter((t) => t.current_status === 'delivered');
    const redistributedKg = round3(
      deliveredTracks.reduce(
        (acc, t) => acc + (t.delivered_quantity_kg ?? 0),
        0
      )
    );
    const delivered = deliveredTracks.length;
    const expired = fTracks.filter((t) => t.current_status === 'expired').length;
    const cancelled = fTracks.filter((t) => t.current_status === 'cancelled').length;
    const inProgress = fTracks.filter((t) =>
      ['listed', 'accepted', 'collected'].includes(t.current_status)
    ).length;
    const rejectedResponses = fEvents.filter(
      (e) => e.event_type === 'rejected'
    ).length;
    const closedTotal = delivered + expired + cancelled;
    const successRate =
      closedTotal > 0 ? Math.round((delivered / closedTotal) * 100) : null;

    return {
      redistributedKg,
      delivered,
      expired,
      cancelled,
      inProgress,
      rejectedResponses,
      closedTotal,
      successRate,
    };
  }, [fTracks, fEvents]);

  // Actual meals served / orders total from Attendance / Orders module
  const demandActualSummary = useMemo(() => {
    if (isRestaurant) {
      if (fOrders.length === 0) return { total: null, unit: 'orders', count: 0 };
      return {
        total: fOrders.reduce((acc, o) => acc + o.order_count, 0),
        unit: 'orders',
        count: fOrders.length,
      };
    }
    if (fAttendance.length === 0) return { total: null, unit: 'meals', count: 0 };
    return {
      total: fAttendance.reduce((acc, a) => acc + a.meals_served, 0),
      unit: 'meals',
      count: fAttendance.length,
    };
  }, [isRestaurant, fAttendance, fOrders]);

  // Daily or Weekly Waste Chart
  const wasteChartData: ChartDatum[] = useMemo(() => {
    const buckets = new Map<
      string,
      { surplus: number; plate: number; kitchen: number }
    >();

    for (const w of fWastes) {
      const key =
        granularity === 'weekly' ? getIsoWeekStart(w.waste_date) : w.waste_date;
      const b = buckets.get(key) ?? { surplus: 0, plate: 0, kitchen: 0 };
      if (w.waste_type === 'unserved_surplus') b.surplus = round3(b.surplus + w.weight_kg);
      else if (w.waste_type === 'plate_waste') b.plate = round3(b.plate + w.weight_kg);
      else b.kitchen = round3(b.kitchen + w.weight_kg);
      buckets.set(key, b);
    }

    return Array.from(buckets.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, b]) => ({
        label: shortAxisLabel(key, granularity),
        values: {
          surplus: b.surplus,
          plate: b.plate,
          kitchen: b.kitchen,
        },
      }));
  }, [fWastes, granularity]);

  // Predicted vs. Actual comparison rows
  const predVsActualRows = useMemo(() => {
    const actualMap = new Map<string, { actual: number; isSample: boolean }>();
    if (isRestaurant) {
      for (const o of fOrders) {
        actualMap.set(`${o.record_date}|${o.meal_type}`, {
          actual: o.order_count,
          isSample: Boolean(o.is_sample),
        });
      }
    } else {
      for (const a of fAttendance) {
        actualMap.set(`${a.record_date}|${a.meal_type}`, {
          actual: a.meals_served,
          isSample: Boolean(a.is_sample),
        });
      }
    }

    const keys = new Set<string>([
      ...fPredictions.map((p) => `${p.target_date}|${p.meal_type}`),
    ]);

    const predMap = new Map<string, DemandPredictionRecord>();
    for (const p of fPredictions) {
      predMap.set(`${p.target_date}|${p.meal_type}`, p);
    }

    return Array.from(keys)
      .map((key) => {
        const [date, meal] = key.split('|');
        const pred = predMap.get(key);
        const act = actualMap.get(key);
        const confirmed = pred ? pred.confirmed_meals : null;
        const suggested = pred ? pred.suggested_meals : null;
        const actual = act ? act.actual : null;
        const diff =
          actual !== null && confirmed !== null ? actual - confirmed : null;
        return {
          key,
          date,
          meal,
          suggested,
          confirmed,
          actual,
          diff,
          sampleUsed: Boolean(pred?.sample_data_used || act?.isSample),
        };
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [isRestaurant, fOrders, fAttendance, fPredictions]);

  // Daily or Weekly Predicted vs Actual Chart
  const predChartData: ChartDatum[] = useMemo(() => {
    const buckets = new Map<
      string,
      { confirmed: number; hasConfirmed: boolean; actual: number; hasActual: boolean }
    >();

    for (const row of predVsActualRows) {
      const key =
        granularity === 'weekly' ? getIsoWeekStart(row.date) : row.date;
      const b = buckets.get(key) ?? {
        confirmed: 0,
        hasConfirmed: false,
        actual: 0,
        hasActual: false,
      };
      if (row.confirmed !== null) {
        b.confirmed += row.confirmed;
        b.hasConfirmed = true;
      }
      if (row.actual !== null) {
        b.actual += row.actual;
        b.hasActual = true;
      }
      buckets.set(key, b);
    }

    return Array.from(buckets.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, b]) => ({
        label: shortAxisLabel(key, granularity),
        values: {
          confirmed: b.hasConfirmed ? b.confirmed : null,
          actual: b.hasActual ? b.actual : null,
        },
      }));
  }, [predVsActualRows, granularity]);

  if (!organisation) {
    return (
      <AppShell>
        <PageHeader
          title="Analytics and Reports"
          description="Organisation-level food waste, redistribution, and demand accuracy reports."
          badges={<Badge tone="success">Active</Badge>}
        />
        <Card>
          <EmptyState
            title="Select an organisation workspace"
            description={`Signed in as ${profile?.role}. Analytics and Reports are currently scoped to each organisation admin's saved kitchen records.`}
          />
        </Card>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <PageHeader
        title="Analytics and Reports"
        description={`Saved food preparation, waste, delivered redistribution, and forecast accuracy report for ${organisation.name} (${orgLabels.typeName}).`}
        badges={
          <>
            <Badge tone="success">Active</Badge>
            {sampleInfo.any && <Badge tone="warning">Includes Sample data</Badge>}
          </>
        }
        actions={
          <div className="no-print flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              loading={loading}
              onClick={() => void loadData()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
            <Button size="sm" onClick={() => window.print()}>
              <Printer className="h-4 w-4" />
              Print report
            </Button>
          </div>
        }
      />

      {error && (
        <Alert tone="danger" className="mb-5">
          {error}
        </Alert>
      )}

      {sampleInfo.any && (
        <Alert tone="warning" title="Sample data included in this date range" className="mb-5">
          This report includes rows tagged as <strong>Sample data</strong> (
          {sampleInfo.sampleAttendance + sampleInfo.sampleOrders} attendance/order
          record(s) and {sampleInfo.samplePredictions} prediction(s) based on sample
          data). Remove sample data in Demand Prediction to view strictly real figures.
        </Alert>
      )}

      {/* Date Filter & Granularity */}
      <Card title="Report date filter" className="no-print mb-6">
        <div className="flex flex-wrap items-end gap-4">
          <div className="w-full sm:w-44">
            <Input
              label="From date"
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
          </div>
          <div className="w-full sm:w-44">
            <Input
              label="To date"
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setFromDate(addDaysIso(todayIso, -6));
                setToDate(todayIso);
              }}
            >
              Last 7 days
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setFromDate(addDaysIso(todayIso, -29));
                setToDate(todayIso);
              }}
            >
              Last 30 days
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setFromDate('');
                setToDate('');
              }}
            >
              All dates
            </Button>
          </div>
          <div className="ml-auto flex rounded-lg border border-surface-border bg-surface-subtle p-1">
            <button
              type="button"
              onClick={() => setGranularity('daily')}
              className={`rounded-md px-3 py-1 text-xs font-medium ${
                granularity === 'daily'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600'
              }`}
            >
              Daily charts
            </button>
            <button
              type="button"
              onClick={() => setGranularity('weekly')}
              className={`rounded-md px-3 py-1 text-xs font-medium ${
                granularity === 'weekly'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600'
              }`}
            >
              Weekly charts
            </button>
          </div>
        </div>
      </Card>

      {/* Print-only date range line */}
      <p className="mb-4 hidden text-xs text-slate-600 print:block">
        Report period: {fromDate ? formatShortDate(fromDate) : 'Earliest'} to{' '}
        {toDate ? formatShortDate(toDate) : 'Latest'} · Printed from MealMitra
      </p>

      {/* Waste & Redistribution KPI Cards (Strictly in kg) */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Unserved Surplus"
          value={loading ? '…' : fWastes.length > 0 ? formatWeightKg(wasteTotals.surplus) : null}
          hint="Weight recorded in kg"
          icon={<Scale className="h-4 w-4" />}
        />
        <StatCard
          label="Plate Waste"
          value={loading ? '…' : fWastes.length > 0 ? formatWeightKg(wasteTotals.plate) : null}
          hint="Weight recorded in kg"
          icon={<Utensils className="h-4 w-4" />}
        />
        <StatCard
          label="Kitchen Waste"
          value={loading ? '…' : fWastes.length > 0 ? formatWeightKg(wasteTotals.kitchen) : null}
          hint="Weight recorded in kg"
          icon={<Trash2 className="h-4 w-4" />}
        />
        <StatCard
          label="Food Redistributed (Delivered)"
          value={
            loading
              ? '…'
              : pickupMetrics.delivered > 0
                ? formatWeightKg(pickupMetrics.redistributedKg)
                : null
          }
          hint="Counts ONLY Delivered batches"
          icon={<HeartHandshake className="h-4 w-4" />}
        />
      </div>

      {/* Food Prepared & Served — STRICTLY Separated by Unit */}
      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card
          title="Food Prepared & Served (by unit)"
          description="Units are never mixed together (grams convert safely to kg; counts like servings stay separate)."
        >
          {prepByUnit.length === 0 ? (
            <EmptyState
              compact
              title="No food preparation records in this period"
              description="Record prepared and served quantities in Food Preparation to see unit-separated totals."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-surface-border text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <th className="py-2 pr-3">Unit</th>
                    <th className="py-2 px-3">Batches</th>
                    <th className="py-2 px-3">Prepared</th>
                    <th className="py-2 pl-3">Served</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-border">
                  {prepByUnit.map((row) => (
                    <tr key={row.unit}>
                      <td className="py-2.5 pr-3">
                        <Badge tone="neutral">{row.unit}</Badge>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">{row.batches}</td>
                      <td className="py-2.5 px-3 font-medium text-slate-900">
                        {formatQuantity(row.prepared, row.unit)}
                      </td>
                      <td className="py-2.5 pl-3 font-medium text-brand-800">
                        {formatQuantity(row.served, row.unit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="mt-4 flex items-center gap-2 rounded-md bg-surface-base px-3 py-2 text-xs text-slate-700">
            <ChefHat className="h-4 w-4 shrink-0 text-brand-700" />
            <span>
              Actual {isRestaurant ? 'orders' : 'meals served'} from{' '}
              {orgLabels.demandPageTitle}:{' '}
              <strong>
                {demandActualSummary.total !== null
                  ? `${demandActualSummary.total} ${demandActualSummary.unit}`
                  : 'No saved records'}
              </strong>
              {sampleInfo.sampleAttendance + sampleInfo.sampleOrders > 0 && (
                <span className="ml-1.5 text-amber-800">(includes Sample data)</span>
              )}
            </span>
          </div>
        </Card>

        <Card
          title="Pickup Success & Failure"
          description="Only Delivered deliveries count as redistributed food."
        >
          {fTracks.length === 0 && pickupMetrics.rejectedResponses === 0 ? (
            <EmptyState
              compact
              title="No surplus listings in this period"
              description="Once surplus food is listed and tracked in Delivery Tracking, pickup success and failure counts appear here."
            />
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-center">
                  <p className="text-xl font-bold text-emerald-900">
                    {pickupMetrics.delivered}
                  </p>
                  <p className="text-xs text-emerald-800">Delivered</p>
                </div>
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-center">
                  <p className="text-xl font-bold text-red-900">
                    {pickupMetrics.expired}
                  </p>
                  <p className="text-xs text-red-800">Expired</p>
                </div>
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-center">
                  <p className="text-xl font-bold text-red-900">
                    {pickupMetrics.cancelled}
                  </p>
                  <p className="text-xs text-red-800">Cancelled</p>
                </div>
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-center">
                  <p className="text-xl font-bold text-amber-900">
                    {pickupMetrics.rejectedResponses}
                  </p>
                  <p className="text-xs text-amber-800">NGO Rejections</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-surface-border bg-surface-base px-3 py-2.5 text-xs text-slate-700">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-brand-700" />
                  Pickup success rate (Delivered ÷ closed listings):{' '}
                  <strong>
                    {pickupMetrics.successRate !== null
                      ? `${pickupMetrics.successRate}% (${pickupMetrics.delivered}/${pickupMetrics.closedTotal})`
                      : 'No closed listings yet'}
                  </strong>
                </span>
                <span>In progress: {pickupMetrics.inProgress}</span>
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* Charts */}
      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <GroupedBarChart
          title={`Waste Breakdown (${granularity === 'weekly' ? 'Weekly' : 'Daily'})`}
          description="Unserved surplus, plate waste, and kitchen waste measured in kg."
          unitLabel="kg"
          series={[
            { key: 'surplus', label: 'Unserved surplus', color: '#226847' },
            { key: 'plate', label: 'Plate waste', color: '#d97706' },
            { key: 'kitchen', label: 'Kitchen waste', color: '#dc2626' },
          ]}
          data={wasteChartData}
        />

        <GroupedBarChart
          title={`Predicted vs Actual ${isRestaurant ? 'Orders' : 'Meals'} (${
            granularity === 'weekly' ? 'Weekly' : 'Daily'
          })`}
          description="Compares admin-confirmed demand predictions against saved actuals."
          unitLabel={isRestaurant ? 'orders' : 'meals'}
          series={[
            { key: 'confirmed', label: 'Confirmed demand', color: '#33835d' },
            { key: 'actual', label: isRestaurant ? 'Actual orders' : 'Actual meals served', color: '#0f172a' },
          ]}
          data={predChartData}
          emptyTitle="No demand predictions in this date range"
          emptyDescription="Confirm a prediction in Demand Prediction to compare predicted vs. actual figures."
        />
      </div>

      {/* Predicted vs Actual Detail Table */}
      <DataTableShell
        title={`Predicted vs Actual ${isRestaurant ? 'Orders' : 'Meals'} Detail`}
        description="Joined strictly by saved date and meal. Missing actuals are shown as '—' (never invented)."
        columns={['Date / Meal', 'Suggested', 'Confirmed', 'Actual', 'Difference']}
        hasRows={!loading && predVsActualRows.length > 0}
        emptyTitle="No saved predictions in this date range"
        emptyDescription="Save confirmed predictions in Demand Prediction to see them compared against actual records here."
      >
        {predVsActualRows.map((row) => (
          <tr key={row.key} className="hover:bg-surface-base/60">
            <td className="whitespace-nowrap px-3 py-2.5">
              <p className="font-medium text-slate-900">
                {formatShortDate(row.date)}
              </p>
              <div className="mt-0.5 flex flex-wrap gap-1.5">
                <Badge tone="brand">{getMealLabel(row.meal as Parameters<typeof getMealLabel>[0])}</Badge>
                {row.sampleUsed && <Badge tone="warning">Sample data</Badge>}
              </div>
            </td>
            <td className="whitespace-nowrap px-3 py-2.5 text-slate-700">
              {row.suggested ?? '—'}
            </td>
            <td className="whitespace-nowrap px-3 py-2.5 font-medium text-slate-900">
              {row.confirmed ?? '—'}
            </td>
            <td className="whitespace-nowrap px-3 py-2.5 font-medium text-slate-900">
              {row.actual ?? '—'}
            </td>
            <td className="whitespace-nowrap px-3 py-2.5">
              {row.diff === null ? (
                <span className="text-slate-400">—</span>
              ) : (
                <span
                  className={
                    row.diff > 0
                      ? 'font-medium text-amber-800'
                      : row.diff < 0
                        ? 'font-medium text-brand-800'
                        : 'font-medium text-slate-700'
                  }
                >
                  {row.diff > 0 ? `+${row.diff}` : row.diff}
                </span>
              )}
            </td>
          </tr>
        ))}
      </DataTableShell>
    </AppShell>
  );
}
