import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  Camera,
  Clock,
  ExternalLink,
  Thermometer,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { foodMonitoringService, foodPreparationService } from '../../services';
import {
  MEAL_SORT_ORDER,
  MEAL_TYPE_OPTIONS,
  formatShortDate,
  getMealLabel,
  getTodayIsoDate,
} from '../../config/meals';
import { formatQuantity, getRemainingQuantity, round3 } from '../../config/prepWaste';
import { formatDateTimeDisplay } from '../../config/safetyRedistribution';
import { getOrgTypeLabels } from '../../config/orgTypeLabels';
import type {
  FoodMonitoringLogRecord,
  FoodPreparationRecord,
  MealType,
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

export function FoodMonitoringPage() {
  const { organisation } = useAuth();
  const orgLabels = getOrgTypeLabels(organisation?.org_type);

  const [filterDate, setFilterDate] = useState(getTodayIsoDate());
  const [filterMeal, setFilterMeal] = useState<MealType | ''>('');

  const [preps, setPreps] = useState<FoodPreparationRecord[]>([]);
  const [logs, setLogs] = useState<FoodMonitoringLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Form state
  const [monitorDate, setMonitorDate] = useState(getTodayIsoDate());
  const [mealType, setMealType] = useState<MealType>('lunch');
  const [preparationId, setPreparationId] = useState('');
  const [itemName, setItemName] = useState('');
  const [holdingMinutes, setHoldingMinutes] = useState('');
  const [temperatureC, setTemperatureC] = useState('');
  const [storageMethod, setStorageMethod] = useState('');
  const [notes, setNotes] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [saving, setSaving] = useState(false);

  // Delete & photo view states
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [openingPhotoId, setOpeningPhotoId] = useState<string | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<{
    url: string;
    label: string;
  } | null>(null);

  const loadData = useCallback(async () => {
    if (!organisation?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);

    const [prepRes, logRes] = await Promise.all([
      foodPreparationService.listByOrganisation(organisation.id, {
        date: filterDate || undefined,
        mealType: filterMeal || undefined,
      }),
      foodMonitoringService.listByOrganisation(organisation.id, {
        date: filterDate || undefined,
        mealType: filterMeal || undefined,
      }),
    ]);

    const firstErr = prepRes.error || logRes.error;
    if (firstErr) {
      setError(firstErr);
    } else {
      setPreps(prepRes.data ?? []);
      setLogs(logRes.data ?? []);
    }
    setLoading(false);
  }, [organisation?.id, filterDate, filterMeal]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Unit-safe prepared / served / unserved summary grouped by date, meal, and unit.
  const serviceSummaryRows = useMemo(() => {
    const map = new Map<
      string,
      {
        date: string;
        meal: MealType;
        unit: string;
        prepared: number;
        served: number;
        unserved: number;
        batches: number;
      }
    >();

    for (const p of preps) {
      const key = `${p.prep_date}|${p.meal_type}|${p.unit}`;
      const cur = map.get(key) ?? {
        date: p.prep_date,
        meal: p.meal_type,
        unit: p.unit,
        prepared: 0,
        served: 0,
        unserved: 0,
        batches: 0,
      };
      cur.prepared = round3(cur.prepared + p.quantity_prepared);
      cur.served = round3(cur.served + p.quantity_served);
      cur.unserved = round3(cur.unserved + getRemainingQuantity(p));
      cur.batches += 1;
      map.set(key, cur);
    }

    return Array.from(map.values()).sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      const md = MEAL_SORT_ORDER[a.meal] - MEAL_SORT_ORDER[b.meal];
      if (md !== 0) return md;
      return a.unit.localeCompare(b.unit);
    });
  }, [preps]);

  const matchingPrepsForForm = useMemo(
    () =>
      preps.filter(
        (p) => p.prep_date === monitorDate && p.meal_type === mealType
      ),
    [preps, monitorDate, mealType]
  );

  const handlePrepSelect = (prepId: string) => {
    setPreparationId(prepId);
    const found = preps.find((p) => p.id === prepId);
    if (found) {
      setItemName(found.item_name);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!organisation?.id) return;
    setError(null);
    setMessage(null);

    const holdNum = Number(holdingMinutes);
    if (
      holdingMinutes.trim() === '' ||
      !Number.isInteger(holdNum) ||
      holdNum < 0
    ) {
      setError('Holding time must be a whole number of minutes (0 or more).');
      return;
    }

    let tempNum: number | null = null;
    if (temperatureC.trim() !== '') {
      const t = Number(temperatureC);
      if (Number.isNaN(t) || t < -30 || t > 150) {
        setError('Storage temperature must be between -30 °C and 150 °C.');
        return;
      }
      tempNum = t;
    }

    setSaving(true);
    let uploadedPhotoPath: string | null = null;
    if (photoFile) {
      const uploadRes = await foodMonitoringService.uploadMonitoringPhoto(
        organisation.id,
        photoFile
      );
      if (uploadRes.error) {
        setSaving(false);
        setError(uploadRes.error);
        return;
      }
      uploadedPhotoPath = uploadRes.data;
    }

    const res = await foodMonitoringService.create({
      organization_id: organisation.id,
      monitor_date: monitorDate,
      meal_type: mealType,
      preparation_id: preparationId || null,
      item_name: itemName,
      holding_minutes: holdNum,
      temperature_c: tempNum,
      storage_method: storageMethod,
      notes,
      photo_path: uploadedPhotoPath,
    });
    setSaving(false);

    if (res.error) {
      setError(res.error);
      return;
    }

    setMessage(
      `Saved monitoring check for ${formatShortDate(monitorDate)} (${getMealLabel(mealType)}).`
    );
    setPreparationId('');
    setItemName('');
    setHoldingMinutes('');
    setTemperatureC('');
    setStorageMethod('');
    setNotes('');
    setPhotoFile(null);
    setFileInputKey((k) => k + 1);
    await loadData();
  };

  const handleOpenPhoto = async (log: FoodMonitoringLogRecord) => {
    if (!log.photo_path) return;
    setError(null);
    setOpeningPhotoId(log.id);
    const res = await foodMonitoringService.getSignedPhotoUrl(log.photo_path);
    setOpeningPhotoId(null);
    if (res.error || !res.data) {
      setError(res.error ?? 'Could not load photo.');
      return;
    }
    setPreviewPhoto({
      url: res.data,
      label: `${formatShortDate(log.monitor_date)} · ${getMealLabel(log.meal_type)}${
        log.item_name ? ` · ${log.item_name}` : ''
      }`,
    });
  };

  const handleDelete = async (log: FoodMonitoringLogRecord) => {
    setError(null);
    setMessage(null);
    setDeletingId(log.id);
    const res = await foodMonitoringService.remove(log);
    setDeletingId(null);
    setConfirmDeleteId(null);
    if (res.error) {
      setError(res.error);
      return;
    }
    setMessage('Deleted monitoring log.');
    await loadData();
  };

  const stats = useMemo(() => {
    const withPhoto = logs.filter((l) => Boolean(l.photo_path)).length;
    const withTemp = logs.filter((l) => l.temperature_c !== null).length;
    return {
      batches: preps.length,
      logsCount: logs.length,
      withTemp,
      withPhoto,
    };
  }, [preps, logs]);

  return (
    <AppShell>
      <PageHeader
        title="Food Monitoring"
        description={`View prepared, served, and unserved quantities by date and meal, and log holding time, storage temperature, notes, and optional photos for ${organisation?.name ?? 'your organisation'}.`}
        badges={
          <>
            <Badge tone="success">Active</Badge>
            {organisation && <Badge tone="neutral">{orgLabels.typeName}</Badge>}
          </>
        }
      />

      <Alert tone="warning" title="Important food safety disclaimer" className="mb-5">
        Monitoring logs and uploaded photos only record staff observations.{' '}
        <strong>
          Photos, notes, and AI do not test food or prove that food is safe to eat.
        </strong>{' '}
        Always follow your local food safety rules and manual Safety Verification
        before redistributing surplus food.
      </Alert>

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

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Prep Batches Shown"
          value={loading ? '…' : stats.batches}
          hint="Matches date/meal filter"
          icon={<Activity className="h-4 w-4" />}
        />
        <StatCard
          label="Monitoring Logs"
          value={loading ? '…' : stats.logsCount}
          hint="Holding time & storage checks"
          icon={<Clock className="h-4 w-4" />}
        />
        <StatCard
          label="Temperature Checks"
          value={loading ? '…' : stats.withTemp}
          hint="Logs with temperature recorded"
          icon={<Thermometer className="h-4 w-4" />}
        />
        <StatCard
          label="Photos Attached"
          value={loading ? '…' : stats.withPhoto}
          hint="Stored privately per organisation"
          icon={<Camera className="h-4 w-4" />}
        />
      </div>

      {/* Filter by Date and Meal */}
      <Card title="Filter by date and meal" className="mb-6">
        <div className="flex flex-wrap items-end gap-4">
          <div className="w-full sm:w-48">
            <Input
              label="Date"
              type="date"
              value={filterDate}
              onChange={(e) => {
                setFilterDate(e.target.value);
                if (e.target.value) setMonitorDate(e.target.value);
              }}
            />
          </div>
          <div className="w-full sm:w-48">
            <Select
              label="Meal"
              value={filterMeal}
              onChange={(e) => {
                const v = e.target.value as MealType | '';
                setFilterMeal(v);
                if (v) setMealType(v);
              }}
              options={[{ value: '', label: 'All meals' }, ...MEAL_TYPE_OPTIONS]}
            />
          </div>
          {(filterDate || filterMeal) && (
            <Button
              variant="outline"
              onClick={() => {
                setFilterDate('');
                setFilterMeal('');
              }}
            >
              Show all dates &amp; meals
            </Button>
          )}
        </div>
      </Card>

      {/* Prepared / Served / Unserved Quantities (Strict Unit Separation) */}
      <div className="mb-6">
        <DataTableShell
          title="Prepared, Served & Unserved Quantities"
          description="Pulled from saved Food Preparation records. Different units are shown on separate rows (never mixed)."
          columns={['Date / Meal', 'Unit', 'Batches', 'Prepared', 'Served', 'Unserved']}
          hasRows={!loading && serviceSummaryRows.length > 0}
          emptyTitle="No food preparation data for this filter"
          emptyDescription="Add dishes in Food Preparation for this date and meal to see prepared, served, and unserved quantities here."
        >
          {serviceSummaryRows.map((row) => (
            <tr
              key={`${row.date}|${row.meal}|${row.unit}`}
              className="hover:bg-surface-base/60"
            >
              <td className="whitespace-nowrap px-3 py-2.5">
                <p className="font-medium text-slate-900">
                  {formatShortDate(row.date)}
                </p>
                <Badge tone="brand">{getMealLabel(row.meal)}</Badge>
              </td>
              <td className="whitespace-nowrap px-3 py-2.5">
                <Badge tone="neutral">{row.unit}</Badge>
              </td>
              <td className="whitespace-nowrap px-3 py-2.5 text-slate-700">
                {row.batches}
              </td>
              <td className="whitespace-nowrap px-3 py-2.5 font-medium text-slate-900">
                {formatQuantity(row.prepared, row.unit)}
              </td>
              <td className="whitespace-nowrap px-3 py-2.5 text-slate-800">
                {formatQuantity(row.served, row.unit)}
              </td>
              <td className="whitespace-nowrap px-3 py-2.5 font-semibold text-brand-800">
                {formatQuantity(row.unserved, row.unit)}
              </td>
            </tr>
          ))}
        </DataTableShell>
      </div>

      {/* Add Monitoring Log Form */}
      <Card
        title="Log holding time, temperature & notes"
        description="Optional photos are stored privately inside your organisation's Supabase Storage folder."
        className="mb-6"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Input
              label="Date"
              type="date"
              required
              value={monitorDate}
              onChange={(e) => setMonitorDate(e.target.value)}
            />
            <Select
              label="Meal"
              value={mealType}
              onChange={(e) => setMealType(e.target.value as MealType)}
              options={MEAL_TYPE_OPTIONS}
            />
            <Select
              label="Link prepared item (optional)"
              value={preparationId}
              onChange={(e) => handlePrepSelect(e.target.value)}
              options={[
                { value: '', label: 'General meal check (no batch)' },
                ...matchingPrepsForForm.map((p) => ({
                  value: p.id,
                  label: `${p.item_name} (${formatQuantity(p.quantity_prepared, p.unit)})`,
                })),
              ]}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Input
              label="Item / tray name (optional)"
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="e.g. Dal Tadka vessel 1"
            />
            <Input
              label="Holding time (minutes)"
              type="number"
              min={0}
              step={1}
              required
              value={holdingMinutes}
              onChange={(e) => setHoldingMinutes(e.target.value)}
              placeholder="e.g. 45"
            />
            <Input
              label="Storage temperature (°C, optional)"
              type="number"
              step="0.1"
              min={-30}
              max={150}
              value={temperatureC}
              onChange={(e) => setTemperatureC(e.target.value)}
              placeholder="e.g. 65.5"
            />
            <Input
              label="Storage method (optional)"
              value={storageMethod}
              onChange={(e) => setStorageMethod(e.target.value)}
              placeholder="e.g. Covered hot box"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Observation notes (optional)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Tray kept covered between service rushes"
            />
            <div className="space-y-1.5">
              <label
                htmlFor="monitoring-photo"
                className="block text-sm font-medium text-slate-800"
              >
                Optional photo (JPG / PNG / WebP, max 5 MB)
              </label>
              <input
                key={fileInputKey}
                id="monitoring-photo"
                type="file"
                accept="image/*"
                onChange={(e) => setPhotoFile(e.target.files?.[0] ?? null)}
                className="block w-full rounded-lg border border-surface-border bg-white px-3 py-1.5 text-sm text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-brand-50 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-brand-800 hover:file:bg-brand-100"
              />
              <p className="text-xs text-slate-500">
                Photos are for visual record only — they do not prove food safety.
              </p>
            </div>
          </div>

          <Button type="submit" loading={saving}>
            Save monitoring log
          </Button>
        </form>
      </Card>

      {/* Photo Preview Modal */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="w-full max-w-lg rounded-xl bg-white p-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-900">
                {previewPhoto.label}
              </p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setPreviewPhoto(null)}
              >
                Close
              </Button>
            </div>
            <img
              src={previewPhoto.url}
              alt={previewPhoto.label}
              className="max-h-[65vh] w-full rounded-lg border border-surface-border object-contain bg-surface-base"
            />
            <p className="mt-2 text-xs text-slate-500">
              Visual record only — does not prove that food is safe to eat.
            </p>
          </div>
        </div>
      )}

      {/* Saved Monitoring Logs */}
      <DataTableShell
        title="Saved Monitoring Logs"
        description="Separated by organisation via Supabase Row-Level Security."
        columns={['Date / Meal', 'Holding & Temp', 'Item / Notes', 'Photo', 'Actions']}
        hasRows={!loading && logs.length > 0}
        emptyTitle="No monitoring logs yet"
        emptyDescription="Use the form above to record holding time, storage temperature, notes, or an optional photo."
      >
        {logs.map((log) => {
          const isConfirming = confirmDeleteId === log.id;
          return (
            <tr key={log.id} className="align-top hover:bg-surface-base/60">
              <td className="whitespace-nowrap px-3 py-3 text-xs">
                <p className="font-medium text-slate-900">
                  {formatShortDate(log.monitor_date)}
                </p>
                <div className="mt-0.5">
                  <Badge tone="brand">{getMealLabel(log.meal_type)}</Badge>
                </div>
                <p className="mt-1 text-slate-500">
                  {formatDateTimeDisplay(log.checked_at)}
                </p>
              </td>
              <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-800">
                <p className="font-semibold">{log.holding_minutes} min holding</p>
                <p className="mt-0.5 text-slate-600">
                  Temp:{' '}
                  {log.temperature_c !== null ? `${log.temperature_c} °C` : '—'}
                </p>
                {log.storage_method && (
                  <p className="mt-0.5 text-slate-500">{log.storage_method}</p>
                )}
              </td>
              <td className="px-3 py-3 text-xs text-slate-700">
                <p className="font-medium text-slate-900">
                  {log.item_name || 'General meal check'}
                </p>
                {log.notes && <p className="mt-0.5">{log.notes}</p>}
                <p className="mt-1 text-slate-500">
                  By: {log.recorded_by_name || 'Staff'}
                </p>
              </td>
              <td className="whitespace-nowrap px-3 py-3">
                {log.photo_path ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={openingPhotoId === log.id}
                    onClick={() => void handleOpenPhoto(log)}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    View photo
                  </Button>
                ) : (
                  <span className="text-xs text-slate-400">No photo</span>
                )}
              </td>
              <td className="whitespace-nowrap px-3 py-3">
                {isConfirming ? (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="danger"
                      loading={deletingId === log.id}
                      onClick={() => void handleDelete(log)}
                    >
                      Confirm
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={deletingId === log.id}
                      onClick={() => setConfirmDeleteId(null)}
                    >
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setConfirmDeleteId(log.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-red-700" />
                    Delete
                  </Button>
                )}
              </td>
            </tr>
          );
        })}
      </DataTableShell>

      {!loading && preps.length === 0 && logs.length === 0 && (
        <div className="mt-4">
          <Card>
            <EmptyState
              compact
              title="Tip: start in Food Preparation"
              description="Prepared, served, and unserved quantities are pulled automatically from your saved Food Preparation records."
            />
          </Card>
        </div>
      )}
    </AppShell>
  );
}
