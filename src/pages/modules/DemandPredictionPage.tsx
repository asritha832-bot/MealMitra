import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  FlaskConical,
  RefreshCw,
  Save,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  attendanceOrdersService,
  demandPredictionService,
  menuService,
} from '../../services';
import { calculateDemandPrediction } from '../../services/demandPredictionEngine';
import {
  MEAL_TYPE_OPTIONS,
  RESTAURANT_MEAL_OPTIONS,
  formatShortDate,
  getMealLabel,
  getTodayIsoDate,
} from '../../config/meals';
import { getOrgTypeLabels } from '../../config/orgTypeLabels';
import type {
  AttendanceRecord,
  ConfidenceLevel,
  DemandPredictionRecord,
  MenuRecord,
  RestaurantMealType,
  RestaurantOrderRecord,
  SampleDataCounts,
} from '../../types';
import { AppShell } from '../../components/layout/AppShell';
import { StatCard } from '../../components/data/StatCard';
import { DataTableShell } from '../../components/data/DataTableShell';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  PageHeader,
  Select,
} from '../../components/ui';

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const CONFIDENCE_META: Record<
  ConfidenceLevel,
  { label: string; tone: 'warning' | 'brand' | 'success' }
> = {
  insufficient: { label: 'Not enough data', tone: 'warning' },
  low: { label: 'Low confidence', tone: 'warning' },
  medium: { label: 'Medium confidence', tone: 'brand' },
  high: { label: 'High confidence', tone: 'success' },
};

function getWeekdayName(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return '';
  return WEEKDAY_NAMES[new Date(y, m - 1, d).getDay()];
}

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function DemandPredictionPage() {
  const { organisation } = useAuth();
  const orgLabels = getOrgTypeLabels(organisation?.org_type);
  const isRestaurant = organisation?.org_type === 'restaurant';
  const unitLabel = isRestaurant ? 'orders' : 'meals';

  const [menus, setMenus] = useState<MenuRecord[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [orders, setOrders] = useState<RestaurantOrderRecord[]>([]);
  const [predictions, setPredictions] = useState<DemandPredictionRecord[]>([]);
  const [sampleCounts, setSampleCounts] = useState<SampleDataCounts>({
    menus: 0,
    attendance: 0,
    restaurantOrders: 0,
    total: 0,
  });

  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [sampleBusy, setSampleBusy] = useState(false);
  const [sampleAction, setSampleAction] = useState<'load' | 'remove' | null>(null);
  const [confirmRemoveSample, setConfirmRemoveSample] = useState(false);

  // Forecast inputs
  const [targetDate, setTargetDate] = useState(getTodayIsoDate());
  const [mealType, setMealType] = useState<RestaurantMealType>('lunch');
  const [targetExpected, setTargetExpected] = useState('');
  const [isHoliday, setIsHoliday] = useState(false);
  const [eventNote, setEventNote] = useState('');
  const [selectionNonce, setSelectionNonce] = useState(0);

  // Admin confirmation
  const [confirmValue, setConfirmValue] = useState('');
  const [confirmTouched, setConfirmTouched] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [adminNotes, setAdminNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(
    async (showSpinner: boolean) => {
      if (!organisation?.id) {
        setInitialLoading(false);
        setRefreshing(false);
        return;
      }

      if (showSpinner) {
        setInitialLoading(true);
      } else {
        setRefreshing(true);
      }

      try {
        const restaurantOrg = organisation.org_type === 'restaurant';
        const [menusRes, recordsRes, predictionsRes, sampleRes] = await Promise.all([
          menuService.listByOrganisation(organisation.id),
          restaurantOrg
            ? attendanceOrdersService.listRestaurantOrders(organisation.id)
            : attendanceOrdersService.listAttendance(organisation.id),
          demandPredictionService.listPredictions(organisation.id),
          demandPredictionService.getSampleDataCounts(organisation.id),
        ]);

        const firstError =
          menusRes.error ?? recordsRes.error ?? predictionsRes.error ?? sampleRes.error;
        if (firstError) {
          setError(firstError);
        }

        setMenus(menusRes.data ?? []);
        if (restaurantOrg) {
          setOrders((recordsRes.data ?? []) as RestaurantOrderRecord[]);
          setAttendance([]);
        } else {
          setAttendance((recordsRes.data ?? []) as AttendanceRecord[]);
          setOrders([]);
        }
        setPredictions(predictionsRes.data ?? []);
        if (sampleRes.data) {
          setSampleCounts(sampleRes.data);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not load demand data.');
      }

      setInitialLoading(false);
      setRefreshing(false);
    },
    [organisation?.id, organisation?.org_type]
  );

  useEffect(() => {
    void loadData(true);
  }, [loadData]);

  const savedPrediction = useMemo(
    () =>
      predictions.find(
        (p) => p.target_date === targetDate && p.meal_type === mealType
      ) ?? null,
    [predictions, targetDate, mealType]
  );

  // When the date/meal changes (or data first loads), load any saved confirmation
  // for that slot or reset the confirmation form for a fresh forecast.
  useEffect(() => {
    if (initialLoading) return;

    const saved =
      predictions.find(
        (p) => p.target_date === targetDate && p.meal_type === mealType
      ) ?? null;

    if (saved) {
      setTargetExpected(
        saved.target_expected === null ? '' : String(saved.target_expected)
      );
      setIsHoliday(saved.is_holiday);
      setEventNote(saved.event_note);
      setAdminNotes(saved.admin_notes);
      setConfirmValue(String(saved.confirmed_meals));
      setConfirmTouched(true);
    } else {
      setTargetExpected('');
      setIsHoliday(false);
      setEventNote('');
      setAdminNotes('');
      setConfirmValue('');
      setConfirmTouched(false);
    }
    setConfirmError(null);
    // Intentionally only reacts to selection changes / first data load, not to
    // every prediction list refresh (which would overwrite live edits).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetDate, mealType, selectionNonce, initialLoading]);

  const parsedExpected = useMemo(() => {
    if (targetExpected.trim() === '') return null;
    const value = Number(targetExpected);
    return Number.isInteger(value) && value >= 0 ? value : null;
  }, [targetExpected]);

  const expectedInvalid = targetExpected.trim() !== '' && parsedExpected === null;

  const menuForTarget = useMemo(() => {
    if (!organisation) return null;
    return (
      menus.find((m) => m.menu_date === targetDate && m.meal_type === mealType) ?? null
    );
  }, [menus, targetDate, mealType, organisation]);

  const prediction = useMemo(() => {
    if (!organisation) return null;
    return calculateDemandPrediction({
      orgType: organisation.org_type,
      targetDate,
      mealType,
      targetExpected: parsedExpected,
      isHoliday,
      eventNote,
      menuForTarget,
      pastAttendance: attendance,
      pastOrders: orders,
    });
  }, [
    organisation,
    targetDate,
    mealType,
    parsedExpected,
    isHoliday,
    eventNote,
    menuForTarget,
    attendance,
    orders,
  ]);

  const suggestion = prediction?.suggestedMeals ?? null;

  // Keep the confirmation box pre-filled with the live suggestion until the
  // admin edits it or saves their own number.
  useEffect(() => {
    if (initialLoading || savedPrediction || confirmTouched) return;
    setConfirmValue(suggestion === null ? '' : String(suggestion));
  }, [initialLoading, savedPrediction, confirmTouched, suggestion]);

  const mealOptions = isRestaurant ? RESTAURANT_MEAL_OPTIONS : MEAL_TYPE_OPTIONS;

  const handleLoadSample = async () => {
    if (!organisation?.id) return;
    setError(null);
    setMessage(null);
    setConfirmRemoveSample(false);
    setSampleBusy(true);
    setSampleAction('load');

    const res = await demandPredictionService.loadSampleData(
      organisation.id,
      organisation.org_type
    );

    setSampleBusy(false);
    setSampleAction(null);

    if (res.error) {
      setError(res.error);
      return;
    }

    const loaded = res.data;
    if (loaded && loaded.total > 0) {
      setMessage(
        `Loaded sample data for testing: ${loaded.menus} sample menu(s) and ${
          isRestaurant ? loaded.orders : loaded.attendance
        } sample ${isRestaurant ? 'order' : 'attendance'} record(s). Every sample row is labelled Sample and can be removed safely.`
      );
    } else {
      setMessage(
        'No new sample rows were added (real rows or sample rows already exist for those dates). Remove sample data first to load a fresh copy.'
      );
    }

    await loadData(false);
  };

  const handleRemoveSample = async () => {
    if (!organisation?.id) return;
    setError(null);
    setMessage(null);
    setSampleBusy(true);
    setSampleAction('remove');

    const res = await demandPredictionService.removeSampleData(organisation.id);

    setSampleBusy(false);
    setSampleAction(null);
    setConfirmRemoveSample(false);

    if (res.error) {
      setError(res.error);
      return;
    }

    const removed = res.data;
    setMessage(
      `Removed ${removed?.total ?? 0} sample row(s). Your real records were not changed.`
    );
    await loadData(false);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!organisation || !prediction) return;

    setError(null);
    setMessage(null);
    setConfirmError(null);

    if (confirmValue.trim() === '') {
      setConfirmError(
        'Please confirm the suggested number or enter your own number before saving.'
      );
      return;
    }
    const confirmed = Number(confirmValue);
    if (!Number.isInteger(confirmed) || confirmed < 0) {
      setConfirmError('Enter a whole number (0 or more).');
      return;
    }
    if (expectedInvalid) {
      setError(
        `Expected ${isRestaurant ? 'orders' : 'attendance'} must be a whole number (0 or more), or leave it blank.`
      );
      return;
    }

    setSaving(true);
    const res = await demandPredictionService.savePrediction({
      organization_id: organisation.id,
      target_date: targetDate,
      meal_type: mealType,
      org_type: organisation.org_type,
      unit_label: prediction.unitLabel,
      suggested_meals: prediction.suggestedMeals,
      confirmed_meals: confirmed,
      confidence_level: prediction.confidence,
      reason: prediction.reasonText,
      records_used: prediction.recordsUsed,
      same_weekday_used: prediction.sameWeekdayUsed,
      target_expected: parsedExpected,
      is_holiday: isHoliday,
      event_note: eventNote,
      menu_summary: prediction.menuSummary,
      sample_data_used: prediction.sampleDataUsed,
      admin_notes: adminNotes,
    });
    setSaving(false);

    if (res.error) {
      setError(res.error);
      return;
    }

    setConfirmTouched(true);
    setMessage(
      `Confirmed and saved ${confirmed} ${prediction.unitLabel} for ${getMealLabel(
        mealType
      )} on ${formatShortDate(targetDate)}.`
    );
    await loadData(false);
  };

  const openSavedPrediction = (record: DemandPredictionRecord) => {
    setError(null);
    setMessage(null);
    setTargetDate(record.target_date);
    setMealType(record.meal_type);
    setSelectionNonce((n) => n + 1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const maxPointWeight = prediction
    ? Math.max(1, ...prediction.comparablePoints.map((p) => p.weight))
    : 1;

  const sampleRecordCount = isRestaurant
    ? sampleCounts.restaurantOrders
    : sampleCounts.attendance;

  return (
    <AppShell>
      <PageHeader
        title="Demand Prediction"
        description={`Suggest how many ${unitLabel} to prepare for ${organisation?.name ?? 'your organisation'} using a weighted average of similar past days, adjusted for expected ${isRestaurant ? 'orders' : 'attendance'} and events.`}
        badges={
          <>
            <Badge tone="success">Active</Badge>
            <Badge tone="neutral">{orgLabels.typeName}</Badge>
          </>
        }
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            loading={refreshing}
            disabled={initialLoading}
            onClick={() => void loadData(false)}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh data
          </Button>
        }
      />

      {error && (
        <Alert tone="danger" className="mb-5">
          {error}
        </Alert>
      )}
      {message && (
        <Alert tone="success" className="mb-5">
          {message}
        </Alert>
      )}

      <Card
        title="Sample data (for testing only)"
        description="Loads 30 days of clearly labelled sample past records and sample menus for today & tomorrow so you can try the forecast. Sample rows are flagged and can be removed without touching your real records."
        className="mb-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 flex-1 text-sm text-slate-700">
            {initialLoading ? (
              'Checking sample data…'
            ) : sampleCounts.total > 0 ? (
              <>
                Sample data loaded:{' '}
                <span className="font-semibold text-slate-900">
                  {sampleCounts.total} sample row(s)
                </span>{' '}
                — {sampleCounts.menus} menu(s) and {sampleRecordCount}{' '}
                {isRestaurant ? 'order' : 'attendance'} record(s).
              </>
            ) : (
              'No sample data is loaded right now.'
            )}
            <p className="mt-1 text-xs text-slate-500">
              Forecasts always state when sample data is included. Removing sample
              data only deletes rows flagged as sample.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {confirmRemoveSample ? (
              <>
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  loading={sampleBusy && sampleAction === 'remove'}
                  disabled={sampleBusy}
                  onClick={() => void handleRemoveSample()}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Confirm remove sample data
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={sampleBusy}
                  onClick={() => setConfirmRemoveSample(false)}
                >
                  Cancel
                </Button>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={sampleBusy && sampleAction === 'load'}
                  disabled={sampleBusy || initialLoading || sampleCounts.total > 0}
                  onClick={() => void handleLoadSample()}
                >
                  <FlaskConical className="h-3.5 w-3.5" />
                  Load 30 days sample data
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={sampleBusy || initialLoading || sampleCounts.total === 0}
                  onClick={() => setConfirmRemoveSample(true)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove sample data
                </Button>
              </>
            )}
          </div>
        </div>
        {sampleCounts.total > 0 && !confirmRemoveSample && (
          <p className="mt-3 text-xs text-slate-500">
            Remove sample data first if you want to load a fresh copy.
          </p>
        )}
      </Card>

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Past Records Used"
          value={initialLoading ? '…' : prediction ? prediction.recordsUsed : null}
          hint={`Past ${getMealLabel(mealType)} records before ${formatShortDate(targetDate)}`}
          icon={<TrendingUp className="h-4 w-4" />}
        />
        <StatCard
          label="Same Weekday Records"
          value={initialLoading ? '…' : prediction ? prediction.sameWeekdayUsed : null}
          hint={`Past records on ${getWeekdayName(targetDate) || 'this weekday'}`}
          icon={<CalendarDays className="h-4 w-4" />}
        />
        <StatCard
          label="Saved Confirmations"
          value={initialLoading ? '…' : predictions.length}
          hint="Admin-confirmed demand numbers"
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
      </div>

      <Card
        title="Forecast inputs"
        description="Choose the date and meal you want to plan. The suggestion updates as you change these inputs."
        className="mb-6"
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            label="Target date"
            type="date"
            value={targetDate}
            onChange={(e) => {
              setTargetDate(e.target.value);
              setError(null);
              setMessage(null);
            }}
            hint="Only past records before this date are used."
          />
          <Select
            label="Meal"
            value={mealType}
            options={mealOptions}
            onChange={(e) => {
              setMealType(e.target.value as RestaurantMealType);
              setError(null);
              setMessage(null);
            }}
          />
          <Input
            label={
              isRestaurant
                ? 'Expected orders today (optional)'
                : 'Expected attendance today (optional)'
            }
            type="number"
            min={0}
            step={1}
            value={targetExpected}
            onChange={(e) => setTargetExpected(e.target.value)}
            placeholder={isRestaurant ? 'e.g. 150' : 'e.g. 250'}
            error={
              expectedInvalid
                ? 'Enter a whole number (0 or more), or leave blank.'
                : undefined
            }
            hint={
              isRestaurant
                ? 'Blends your expected orders with the recent weighted trend.'
                : 'Applied to your past turnout ratio (meals served ÷ expected attendance).'
            }
          />
          <Input
            label="Event / occasion (optional)"
            type="text"
            value={eventNote}
            onChange={(e) => setEventNote(e.target.value)}
            placeholder="e.g. Annual Fest, Exam Week"
            hint="If enough past event days exist, their effect is applied automatically."
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-800">
            <input
              type="checkbox"
              checked={isHoliday}
              onChange={(e) => setIsHoliday(e.target.checked)}
              className="h-4 w-4 rounded border-surface-border text-brand-700 focus:ring-brand-600"
            />
            Mark {targetDate ? formatShortDate(targetDate) : 'this date'} as a
            holiday / closed day
          </label>
          {menuForTarget ? (
            <p className="text-xs text-slate-600">
              Saved menu for {getMealLabel(mealType)}:{' '}
              <span className="font-medium text-slate-900">{menuForTarget.items}</span>
              {menuForTarget.expected_servings !== null && (
                <> (planned servings: {menuForTarget.expected_servings})</>
              )}{' '}
              {menuForTarget.is_sample && <Badge tone="warning">Sample</Badge>}
            </p>
          ) : (
            <p className="text-xs text-slate-500">
              No saved menu for {getMealLabel(mealType)} on{' '}
              {targetDate ? formatShortDate(targetDate) : 'this date'}. You can still
              forecast demand.
            </p>
          )}
        </div>
      </Card>

      {!organisation ? (
        <EmptyState
          title="No organisation linked"
          description="Ask your Platform Admin to link your account to an organisation before using Demand Prediction."
        />
      ) : (
        prediction && (
          <>
            <Card
              title="Suggested demand"
              description={`System suggestion for ${getMealLabel(mealType)} on ${formatShortDate(targetDate)}.`}
              action={
                <Badge tone={CONFIDENCE_META[prediction.confidence].tone}>
                  {CONFIDENCE_META[prediction.confidence].label}
                </Badge>
              }
              className="mb-6"
            >
              {prediction.confidence === 'insufficient' ? (
                <div className="space-y-4">
                  <Alert tone="warning" title="Not enough data to suggest a number">
                    {prediction.reasons[0]}
                  </Alert>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Why no suggestion was made
                    </h3>
                    <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-slate-700">
                      {prediction.reasons.map((reason, index) => (
                        <li key={index}>{reason}</li>
                      ))}
                    </ul>
                  </div>
                  <p className="text-sm text-slate-700">
                    Please enter your own {unitLabel} number in the admin confirmation
                    section below and save it. Loading sample data is a safe way to see
                    how a forecast works.
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
                    <div>
                      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                        System suggestion
                      </p>
                      <p className="mt-1 text-4xl font-semibold tracking-tight text-brand-800">
                        {prediction.suggestedMeals}{' '}
                        <span className="text-lg font-medium text-slate-600">
                          {prediction.unitLabel}
                        </span>
                      </p>
                    </div>
                    <div className="space-y-1 text-sm text-slate-600">
                      <p>
                        Weighted past-day average:{' '}
                        <span className="font-medium text-slate-900">
                          {prediction.baseWeightedAverage} {prediction.unitLabel}
                        </span>
                      </p>
                      <p>
                        Records used:{' '}
                        <span className="font-medium text-slate-900">
                          {prediction.recordsUsed}
                        </span>{' '}
                        ({prediction.sameWeekdayUsed} on the same weekday)
                      </p>
                    </div>
                  </div>

                  {prediction.sampleDataUsed && (
                    <Alert tone="info">
                      This suggestion includes sample data (
                      {prediction.sampleRecordsUsed} sample and{' '}
                      {prediction.realRecordsUsed} real record(s)). Real saved records
                      will be used automatically once you remove sample data.
                    </Alert>
                  )}

                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Why this suggestion
                    </h3>
                    <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-700">
                      {prediction.reasons.map((reason, index) => (
                        <li key={index}>{reason}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </Card>

            {prediction.comparablePoints.length > 0 && (
              <div className="mb-6">
                <DataTableShell
                  title="Past days used in this calculation"
                  description="Weighted average inputs, newest first. More recent days carry a higher recency weight."
                  columns={[
                    'Date',
                    'Day',
                    'Actual',
                    'Expected',
                    'Recency weight',
                    'Event / holiday',
                    'Data',
                  ]}
                  hasRows
                  emptyTitle="No past days available yet"
                  emptyDescription="Save past attendance or order records, or load sample data to test the forecast."
                >
                  {prediction.comparablePoints.slice(0, 8).map((point) => (
                    <tr key={point.date} className="align-top hover:bg-surface-base/60">
                      <td className="whitespace-nowrap px-3 py-3 font-medium text-slate-900">
                        {formatShortDate(point.date)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-slate-700">
                        {getWeekdayName(point.date)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-slate-800">
                        {point.value} {prediction.unitLabel}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-slate-700">
                        {point.expected ?? '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-slate-700">
                        {Math.round((point.weight / maxPointWeight) * 100)}%
                      </td>
                      <td className="px-3 py-3 text-slate-700">
                        {point.isHoliday
                          ? 'Holiday'
                          : point.eventNote !== ''
                            ? point.eventNote
                            : '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3">
                        {point.isSample ? (
                          <Badge tone="warning">Sample</Badge>
                        ) : (
                          <Badge tone="neutral">Real</Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </DataTableShell>
              </div>
            )}

            <Card
              title="Admin confirmation"
              description="You must confirm or change the number before it is saved. The saved number is the final demand plan for your kitchen."
              className="mb-6"
            >
              {savedPrediction && (
                <Alert tone="success" className="mb-4" title="Already confirmed and saved">
                  {savedPrediction.confirmed_meals} {savedPrediction.unit_label} saved
                  for {getMealLabel(savedPrediction.meal_type)} on{' '}
                  {formatShortDate(savedPrediction.target_date)} (last saved{' '}
                  {formatDateTime(savedPrediction.updated_at)}). You can change the
                  number below and save again.
                </Alert>
              )}

              <form onSubmit={handleSave} className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input
                    label={`Final confirmed ${unitLabel} (required)`}
                    type="number"
                    min={0}
                    step={1}
                    value={confirmValue}
                    onChange={(e) => {
                      setConfirmValue(e.target.value);
                      setConfirmTouched(true);
                      setConfirmError(null);
                    }}
                    placeholder={
                      suggestion !== null
                        ? `Suggested: ${suggestion}`
                        : `Enter your own ${unitLabel} number`
                    }
                    error={confirmError ?? undefined}
                    hint={
                      suggestion === null
                        ? 'No suggestion was made because there is too little data. Enter the number yourself.'
                        : confirmTouched
                          ? 'Your own confirmed number will be saved. Click “Use suggested value” to switch back to the suggestion.'
                          : 'Pre-filled with the system suggestion. Change it if you disagree.'
                    }
                  />
                  <Input
                    label="Admin note (optional)"
                    type="text"
                    value={adminNotes}
                    onChange={(e) => setAdminNotes(e.target.value)}
                    placeholder="e.g. Confirmed with kitchen supervisor"
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button type="submit" loading={saving}>
                    <Save className="h-4 w-4" />
                    {savedPrediction ? 'Update saved demand' : 'Confirm & save demand'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={suggestion === null}
                    onClick={() => {
                      if (suggestion === null) return;
                      setConfirmValue(String(suggestion));
                      setConfirmTouched(true);
                      setConfirmError(null);
                    }}
                  >
                    Use suggested value
                  </Button>
                </div>
                {!savedPrediction && (
                  <p className="text-xs text-slate-500">
                    Nothing is saved until you click “Confirm &amp; save demand”.
                  </p>
                )}
              </form>
            </Card>

            <DataTableShell
              title="Saved confirmations"
              description="Admin-confirmed demand numbers saved in Supabase for your organisation (enforced by Row-Level Security)."
              columns={[
                'Date',
                'Meal',
                'Suggested',
                'Confirmed',
                'Confidence',
                'Reason',
                'Action',
              ]}
              hasRows={!initialLoading && predictions.length > 0}
              emptyTitle="No confirmed demand saved yet"
              emptyDescription="Confirm or change the number in the admin confirmation section above and click Confirm & save demand."
            >
              {predictions.map((record) => (
                <tr key={record.id} className="align-top hover:bg-surface-base/60">
                  <td className="whitespace-nowrap px-3 py-3 font-medium text-slate-900">
                    {formatShortDate(record.target_date)}
                    <p className="mt-1 text-xs font-normal text-slate-500">
                      Saved {formatDateTime(record.updated_at)}
                    </p>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    <Badge tone="brand">{getMealLabel(record.meal_type)}</Badge>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-slate-700">
                    {record.suggested_meals === null
                      ? 'No suggestion'
                      : `${record.suggested_meals} ${record.unit_label}`}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    <span className="font-semibold text-slate-900">
                      {record.confirmed_meals} {record.unit_label}
                    </span>
                    {record.sample_data_used && (
                      <p className="mt-1">
                        <Badge tone="warning">Sample basis</Badge>
                      </p>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    <Badge tone={CONFIDENCE_META[record.confidence_level].tone}>
                      {CONFIDENCE_META[record.confidence_level].label}
                    </Badge>
                  </td>
                  <td className="max-w-xs px-3 py-3">
                    <p
                      className="line-clamp-3 text-xs leading-relaxed text-slate-600"
                      title={record.reason}
                    >
                      {record.reason || '—'}
                    </p>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => openSavedPrediction(record)}
                    >
                      Open
                    </Button>
                  </td>
                </tr>
              ))}
            </DataTableShell>
          </>
        )
      )}
    </AppShell>
  );
}
