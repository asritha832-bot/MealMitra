import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  Calculator,
  Pencil,
  Scale,
  Trash2,
  Utensils,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { foodPreparationService, wasteManagementService } from '../../services';
import {
  MEAL_SORT_ORDER,
  MEAL_TYPE_OPTIONS,
  formatShortDate,
  getMealLabel,
  getTodayIsoDate,
} from '../../config/meals';
import {
  WASTE_TYPE_META,
  WASTE_TYPE_OPTIONS,
  calculateSurplusWeightKg,
  formatQuantity,
  formatWeightKg,
  getRemainingQuantity,
  round3,
} from '../../config/prepWaste';
import { getOrgTypeLabels } from '../../config/orgTypeLabels';
import type {
  FoodPreparationRecord,
  MealType,
  WasteLogRecord,
  WasteType,
} from '../../types';
import { AppShell } from '../../components/layout/AppShell';
import { StatCard } from '../../components/data/StatCard';
import { DataTableShell } from '../../components/data/DataTableShell';
import {
  Alert,
  Badge,
  Button,
  Card,
  Input,
  PageHeader,
  Select,
} from '../../components/ui';

export function WasteManagementPage() {
  const { organisation } = useAuth();
  const orgLabels = getOrgTypeLabels(organisation?.org_type);

  const [wasteLogs, setWasteLogs] = useState<WasteLogRecord[]>([]);
  const [preps, setPreps] = useState<FoodPreparationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Filters
  const [filterDate, setFilterDate] = useState('');
  const [filterMeal, setFilterMeal] = useState<MealType | ''>('');
  const [filterType, setFilterType] = useState<WasteType | ''>('');

  // Form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [wasteDate, setWasteDate] = useState(getTodayIsoDate());
  const [mealType, setMealType] = useState<MealType>('lunch');
  const [wasteType, setWasteType] = useState<WasteType>('unserved_surplus');
  const [preparationId, setPreparationId] = useState('');
  const [itemName, setItemName] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [calculatedWeightKg, setCalculatedWeightKg] = useState<number | null>(null);
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Inline delete confirm
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!organisation?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);

    const [wasteRes, prepRes] = await Promise.all([
      wasteManagementService.listByOrganisation(organisation.id),
      foodPreparationService.listByOrganisation(organisation.id),
    ]);

    const firstError = wasteRes.error || prepRes.error;
    if (firstError) {
      setError(firstError);
    } else {
      const sortedWaste = [...(wasteRes.data ?? [])].sort((a, b) => {
        if (a.waste_date !== b.waste_date) {
          return b.waste_date.localeCompare(a.waste_date);
        }
        return MEAL_SORT_ORDER[a.meal_type] - MEAL_SORT_ORDER[b.meal_type];
      });
      setWasteLogs(sortedWaste);
      setPreps(prepRes.data ?? []);
    }
    setLoading(false);
  }, [organisation?.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Map preparation_id -> existing unserved_surplus waste log (prevents double-counting)
  const existingSurplusByPrepId = useMemo(() => {
    const map = new Map<string, WasteLogRecord>();
    for (const log of wasteLogs) {
      if (log.waste_type === 'unserved_surplus' && log.preparation_id) {
        map.set(log.preparation_id, log);
      }
    }
    return map;
  }, [wasteLogs]);

  const prepById = useMemo(() => {
    const map = new Map<string, FoodPreparationRecord>();
    for (const p of preps) {
      map.set(p.id, p);
    }
    return map;
  }, [preps]);

  // Filtered rows for the table & summary cards
  const filteredLogs = useMemo(() => {
    return wasteLogs.filter((log) => {
      if (filterDate && log.waste_date !== filterDate) return false;
      if (filterMeal && log.meal_type !== filterMeal) return false;
      if (filterType && log.waste_type !== filterType) return false;
      return true;
    });
  }, [wasteLogs, filterDate, filterMeal, filterType]);

  // Food preparation batches with leftover (prepared > served) and NO unserved_surplus log yet
  const unloggedSurplusPreps = useMemo(() => {
    return preps.filter(
      (p) =>
        p.quantity_prepared > p.quantity_served &&
        !existingSurplusByPrepId.has(p.id)
    );
  }, [preps, existingSurplusByPrepId]);

  // Warn if user enters unlinked manual unserved surplus when linked surplus already exists for same date+meal
  const hasLinkedSurplusOnSameDateMeal = useMemo(() => {
    if (wasteType !== 'unserved_surplus' || preparationId !== '') return false;
    return wasteLogs.some(
      (log) =>
        log.waste_type === 'unserved_surplus' &&
        log.preparation_id !== null &&
        log.waste_date === wasteDate &&
        log.meal_type === mealType &&
        log.id !== editingId
    );
  }, [wasteType, preparationId, wasteLogs, wasteDate, mealType, editingId]);

  const selectedPrep = preparationId ? prepById.get(preparationId) ?? null : null;
  const selectedPrepSurplusKg = selectedPrep
    ? calculateSurplusWeightKg(selectedPrep)
    : null;
  const selectedPrepRemaining = selectedPrep
    ? getRemainingQuantity(selectedPrep)
    : null;

  const isEditingWeightCorrected = useMemo(() => {
    if (calculatedWeightKg === null || weightKg.trim() === '') return false;
    const parsed = Number(weightKg);
    if (Number.isNaN(parsed)) return false;
    return Math.abs(round3(parsed) - round3(calculatedWeightKg)) > 0.0001;
  }, [calculatedWeightKg, weightKg]);

  const resetForm = () => {
    setEditingId(null);
    setWasteDate(getTodayIsoDate());
    setMealType('lunch');
    setWasteType('unserved_surplus');
    setPreparationId('');
    setItemName('');
    setWeightKg('');
    setCalculatedWeightKg(null);
    setReason('');
    setNotes('');
  };

  // Selecting a food preparation batch auto-calculates surplus (when units match kg/g)
  // and switches to Edit mode if that batch is already logged (never double-counted).
  const applyPreparationSelection = (prepId: string) => {
    setError(null);
    setMessage(null);
    setPreparationId(prepId);

    if (!prepId) {
      setCalculatedWeightKg(null);
      if (editingId) setEditingId(null);
      return;
    }

    const prep = prepById.get(prepId);
    if (!prep) return;

    const calcKg = calculateSurplusWeightKg(prep);
    const existing = existingSurplusByPrepId.get(prep.id);

    setWasteDate(prep.prep_date);
    setMealType(prep.meal_type);
    setWasteType('unserved_surplus');
    setItemName(prep.item_name);
    setCalculatedWeightKg(calcKg);

    if (existing) {
      setEditingId(existing.id);
      setWeightKg(String(existing.weight_kg));
      setReason(existing.reason);
      setNotes(existing.notes);
      setMessage(
        `This preparation batch already has an unserved surplus entry (${formatWeightKg(existing.weight_kg)}). Saving will update it instead of counting it twice.`
      );
    } else {
      setEditingId(null);
      setWeightKg(calcKg !== null ? String(calcKg) : '');
      setReason('');
      setNotes('');
    }
  };

  const startEdit = (log: WasteLogRecord) => {
    setError(null);
    setMessage(null);
    setConfirmDeleteId(null);
    setEditingId(log.id);
    setWasteDate(log.waste_date);
    setMealType(log.meal_type);
    setWasteType(log.waste_type);
    setPreparationId(log.preparation_id ?? '');
    setItemName(log.item_name);
    setWeightKg(String(log.weight_kg));
    const linkedPrep = log.preparation_id ? prepById.get(log.preparation_id) : undefined;
    setCalculatedWeightKg(
      linkedPrep ? calculateSurplusWeightKg(linkedPrep) : log.calculated_weight_kg
    );
    setReason(log.reason);
    setNotes(log.notes);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!organisation?.id) return;
    setError(null);
    setMessage(null);

    if (!wasteDate) {
      setError('Please select a date.');
      return;
    }

    const parsedWeight = Number(weightKg);
    if (weightKg.trim() === '' || Number.isNaN(parsedWeight) || parsedWeight < 0) {
      setError('Weight (kg) must be 0 or more (no negative numbers).');
      return;
    }

    const linkedPrepId = wasteType === 'unserved_surplus' && preparationId ? preparationId : null;
    const calcToSave = linkedPrepId ? calculatedWeightKg : null;
    const corrected =
      calcToSave !== null && Math.abs(round3(parsedWeight) - round3(calcToSave)) > 0.0001;

    setSaving(true);
    if (editingId) {
      const res = await wasteManagementService.update(editingId, {
        waste_date: wasteDate,
        meal_type: mealType,
        waste_type: wasteType,
        preparation_id: linkedPrepId,
        item_name: itemName,
        weight_kg: round3(parsedWeight),
        calculated_weight_kg: calcToSave,
        is_corrected: corrected,
        reason,
        notes,
      });
      setSaving(false);
      if (res.error) {
        setError(res.error);
        return;
      }
      setMessage(
        `Updated ${WASTE_TYPE_META[wasteType].label.toLowerCase()} (${formatWeightKg(round3(parsedWeight))}).`
      );
    } else {
      const res = await wasteManagementService.create({
        organization_id: organisation.id,
        waste_date: wasteDate,
        meal_type: mealType,
        waste_type: wasteType,
        preparation_id: linkedPrepId,
        item_name: itemName,
        weight_kg: round3(parsedWeight),
        calculated_weight_kg: calcToSave,
        is_corrected: corrected,
        reason,
        notes,
      });
      setSaving(false);
      if (res.error) {
        setError(res.error);
        return;
      }
      setMessage(
        `Saved ${WASTE_TYPE_META[wasteType].label.toLowerCase()} (${formatWeightKg(round3(parsedWeight))}).`
      );
    }

    resetForm();
    await loadData();
  };

  const handleDelete = async (log: WasteLogRecord) => {
    setError(null);
    setMessage(null);
    setDeletingId(log.id);
    const res = await wasteManagementService.remove(log.id);
    setDeletingId(null);
    setConfirmDeleteId(null);
    if (res.error) {
      setError(res.error);
      return;
    }
    if (editingId === log.id) resetForm();
    setMessage(`Deleted waste record (${formatWeightKg(log.weight_kg)}).`);
    await loadData();
  };

  const summary = useMemo(() => {
    if (filteredLogs.length === 0) {
      return {
        surplus: null,
        plate: null,
        kitchen: null,
        total: null,
      };
    }
    const surplus = round3(
      filteredLogs
        .filter((l) => l.waste_type === 'unserved_surplus')
        .reduce((acc, l) => acc + l.weight_kg, 0)
    );
    const plate = round3(
      filteredLogs
        .filter((l) => l.waste_type === 'plate_waste')
        .reduce((acc, l) => acc + l.weight_kg, 0)
    );
    const kitchen = round3(
      filteredLogs
        .filter((l) => l.waste_type === 'kitchen_waste')
        .reduce((acc, l) => acc + l.weight_kg, 0)
    );
    return {
      surplus: formatWeightKg(surplus),
      plate: formatWeightKg(plate),
      kitchen: formatWeightKg(kitchen),
      total: formatWeightKg(round3(surplus + plate + kitchen)),
    };
  }, [filteredLogs]);

  const prepOptions = useMemo(() => {
    const base = [{ value: '', label: 'Manual entry (not linked to a prep batch)' }];
    return [
      ...base,
      ...preps.map((p) => {
        const calcKg = calculateSurplusWeightKg(p);
        const already = existingSurplusByPrepId.has(p.id);
        const remaining = getRemainingQuantity(p);
        const suffix =
          calcKg !== null
            ? `leftover ${formatWeightKg(calcKg)}`
            : `leftover ${formatQuantity(remaining, p.unit)} (not kg)`;
        return {
          value: p.id,
          label: `${formatShortDate(p.prep_date)} · ${getMealLabel(p.meal_type)} · ${p.item_name} — ${suffix}${already ? ' [already logged]' : ''}`,
        };
      }),
    ];
  }, [preps, existingSurplusByPrepId]);

  const selectedWasteTypeInfo = WASTE_TYPE_OPTIONS.find(
    (opt) => opt.value === wasteType
  );

  return (
    <AppShell>
      <PageHeader
        title="Waste Management"
        description={`Track unserved surplus, plate waste, and kitchen waste separately by weight (kg) for ${organisation?.name ?? 'your organisation'}.`}
        badges={
          <>
            <Badge tone="success">Active</Badge>
            {organisation && <Badge tone="neutral">{orgLabels.typeName}</Badge>}
          </>
        }
        actions={
          <Link to="/modules/food-preparation">
            <Button variant="secondary" size="sm">
              Go to Food Preparation
            </Button>
          </Link>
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

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Unserved Surplus"
          value={loading ? '…' : summary.surplus}
          hint="Each batch counted once"
          icon={<Calculator className="h-4 w-4" />}
        />
        <StatCard
          label="Plate Waste"
          value={loading ? '…' : summary.plate}
          hint="Left on plates after eating"
          icon={<Utensils className="h-4 w-4" />}
        />
        <StatCard
          label="Kitchen Waste"
          value={loading ? '…' : summary.kitchen}
          hint="Peels, trimmings & spoilage"
          icon={<Trash2 className="h-4 w-4" />}
        />
        <StatCard
          label="Total Recorded Waste"
          value={loading ? '…' : summary.total}
          hint="Sum of all 3 types (no double count)"
          icon={<Scale className="h-4 w-4" />}
        />
      </div>

      {!loading && unloggedSurplusPreps.length > 0 && (
        <Card
          title="Unserved surplus waiting to be recorded"
          description="These Food Preparation batches have prepared minus served > 0 and no surplus entry yet. Click to load one into the form."
          className="mb-6"
        >
          <div className="grid gap-3 md:grid-cols-2">
            {unloggedSurplusPreps.slice(0, 6).map((prep) => {
              const calcKg = calculateSurplusWeightKg(prep);
              const remaining = getRemainingQuantity(prep);
              return (
                <div
                  key={prep.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-surface-border bg-surface-base/70 p-3.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {prep.item_name}
                    </p>
                    <p className="text-xs text-slate-600">
                      {formatShortDate(prep.prep_date)} · {getMealLabel(prep.meal_type)}
                    </p>
                    <p className="mt-1 text-xs text-slate-700">
                      {calcKg !== null ? (
                        <>
                          Calculated surplus:{' '}
                          <strong className="text-brand-800">
                            {formatWeightKg(calcKg)}
                          </strong>
                        </>
                      ) : (
                        <span className="text-amber-800">
                          Leftover: {formatQuantity(remaining, prep.unit)} — unit does
                          not match kg, enter weight manually
                        </span>
                      )}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      applyPreparationSelection(prep.id);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                  >
                    Record surplus
                  </Button>
                </div>
              );
            })}
          </div>
          {unloggedSurplusPreps.length > 6 && (
            <p className="mt-3 text-xs text-slate-500">
              Showing 6 of {unloggedSurplusPreps.length} batches. Select any batch from
              the dropdown inside the form below.
            </p>
          )}
        </Card>
      )}

      <Card
        title={editingId ? 'Edit / correct waste record' : 'Record waste'}
        description="Record waste by weight (kg). Unserved surplus linked to a Food Preparation batch can only be logged once."
        className="mb-6"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Select
              label="Waste type"
              value={wasteType}
              onChange={(e) => {
                const nextType = e.target.value as WasteType;
                setWasteType(nextType);
                if (nextType !== 'unserved_surplus') {
                  setPreparationId('');
                  setCalculatedWeightKg(null);
                }
              }}
              options={WASTE_TYPE_OPTIONS.map((opt) => ({
                value: opt.value,
                label: opt.label,
              }))}
              hint={selectedWasteTypeInfo?.description}
            />
            <Input
              label="Date"
              type="date"
              required
              value={wasteDate}
              onChange={(e) => setWasteDate(e.target.value)}
            />
            <Select
              label="Meal"
              value={mealType}
              onChange={(e) => setMealType(e.target.value as MealType)}
              options={MEAL_TYPE_OPTIONS}
            />
          </div>

          {wasteType === 'unserved_surplus' && (
            <div className="space-y-3 rounded-lg border border-brand-200 bg-brand-50/50 p-4">
              <Select
                label="Link to Food Preparation batch (recommended)"
                value={preparationId}
                onChange={(e) => applyPreparationSelection(e.target.value)}
                options={prepOptions}
              />

              {selectedPrep && selectedPrepSurplusKg !== null && (
                <p className="text-xs text-brand-900">
                  Auto-calculated from prepared minus served (
                  {formatQuantity(selectedPrep.quantity_prepared, selectedPrep.unit)} −{' '}
                  {formatQuantity(selectedPrep.quantity_served, selectedPrep.unit)}):{' '}
                  <strong>{formatWeightKg(selectedPrepSurplusKg)}</strong>. You can
                  change the weight below if the real measured weight differs.
                </p>
              )}

              {selectedPrep && selectedPrepSurplusKg === null && (
                <Alert tone="warning">
                  This batch was recorded in <strong>{selectedPrep.unit}</strong>{' '}
                  (remaining: {selectedPrepRemaining} {selectedPrep.unit}), which does
                  not match <strong>kg</strong>. MealMitra does not invent a conversion —
                  please weigh the unserved food and type the weight in kg below.
                </Alert>
              )}

              {hasLinkedSurplusOnSameDateMeal && (
                <Alert tone="warning">
                  This date and meal already has unserved surplus linked from Food
                  Preparation. Only add a manual entry for <strong>different</strong>{' '}
                  food so nothing is counted twice.
                </Alert>
              )}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <Input
              label="Item / description (optional)"
              type="text"
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder={
                wasteType === 'kitchen_waste'
                  ? 'e.g. Vegetable peels'
                  : wasteType === 'plate_waste'
                    ? 'e.g. Mixed lunch plate waste'
                    : 'e.g. Dal Tadka'
              }
            />
            <Input
              label="Weight (kg)"
              type="number"
              min={0}
              step="0.001"
              required
              value={weightKg}
              onChange={(e) => setWeightKg(e.target.value)}
              placeholder="e.g. 4.5"
              hint={
                isEditingWeightCorrected && calculatedWeightKg !== null
                  ? `Differs from calculated ${formatWeightKg(calculatedWeightKg)} — will be saved as Corrected.`
                  : 'Enter 0 or more in kilograms (no negative values).'
              }
            />
            <Input
              label="Reason (optional)"
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Over-prepared, low turnout"
            />
          </div>

          <Input
            label="Notes (optional)"
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Weighed on kitchen scale after lunch"
          />

          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={saving}>
              {editingId ? 'Save changes' : 'Save waste record'}
            </Button>
            {editingId && (
              <Button type="button" variant="outline" onClick={resetForm}>
                Cancel edit
              </Button>
            )}
          </div>
        </form>
      </Card>

      <Card title="Filter waste records" className="mb-6">
        <div className="flex flex-wrap items-end gap-4">
          <div className="w-full sm:w-44">
            <Input
              label="Filter by date"
              type="date"
              value={filterDate}
              onChange={(e) => setFilterDate(e.target.value)}
            />
          </div>
          <div className="w-full sm:w-44">
            <Select
              label="Filter by meal"
              value={filterMeal}
              onChange={(e) => setFilterMeal(e.target.value as MealType | '')}
              options={[{ value: '', label: 'All meals' }, ...MEAL_TYPE_OPTIONS]}
            />
          </div>
          <div className="w-full sm:w-48">
            <Select
              label="Filter by waste type"
              value={filterType}
              onChange={(e) => setFilterType(e.target.value as WasteType | '')}
              options={[
                { value: '', label: 'All types' },
                ...WASTE_TYPE_OPTIONS.map((opt) => ({
                  value: opt.value,
                  label: opt.label,
                })),
              ]}
            />
          </div>
          {(filterDate || filterMeal || filterType) && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setFilterDate('');
                setFilterMeal('');
                setFilterType('');
              }}
            >
              Clear filters
            </Button>
          )}
        </div>
      </Card>

      <DataTableShell
        title="Saved Waste Records"
        description="Separated by organisation using Supabase Row-Level Security. Each unserved surplus batch is saved at most once."
        columns={['Date / Meal', 'Type', 'Item / Reason', 'Weight (kg)', 'Actions']}
        hasRows={!loading && filteredLogs.length > 0}
        emptyTitle="No waste records yet"
        emptyDescription="Use the form above (or click Record surplus on an unlogged batch) to record waste by weight."
      >
        {filteredLogs.map((log) => {
          const meta = WASTE_TYPE_META[log.waste_type];
          const isConfirming = confirmDeleteId === log.id;
          const isDeleting = deletingId === log.id;

          return (
            <tr key={log.id} className="align-top hover:bg-surface-base/60">
              <td className="whitespace-nowrap px-3 py-3">
                <p className="font-medium text-slate-900">
                  {formatShortDate(log.waste_date)}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {getMealLabel(log.meal_type)}
                </p>
              </td>
              <td className="whitespace-nowrap px-3 py-3">
                <Badge tone={meta.tone}>{meta.label}</Badge>
                {log.preparation_id && (
                  <p className="mt-1 text-xs text-slate-500">Linked to prep</p>
                )}
              </td>
              <td className="px-3 py-3 text-slate-800">
                <p className="font-medium">{log.item_name || '—'}</p>
                {log.reason && (
                  <p className="mt-0.5 text-xs text-slate-600">
                    Reason: {log.reason}
                  </p>
                )}
                {log.notes && (
                  <p className="mt-0.5 text-xs text-slate-500">Note: {log.notes}</p>
                )}
              </td>
              <td className="whitespace-nowrap px-3 py-3">
                <p className="font-semibold text-slate-900">
                  {formatWeightKg(log.weight_kg)}
                </p>
                {log.calculated_weight_kg !== null && (
                  <p className="mt-0.5 text-xs text-slate-500">
                    Calculated: {formatWeightKg(log.calculated_weight_kg)}
                  </p>
                )}
                {log.is_corrected && (
                  <div className="mt-1">
                    <Badge tone="warning">Corrected</Badge>
                  </div>
                )}
              </td>
              <td className="whitespace-nowrap px-3 py-3">
                {isConfirming ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="danger"
                      loading={isDeleting}
                      onClick={() => void handleDelete(log)}
                    >
                      Confirm delete
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isDeleting}
                      onClick={() => setConfirmDeleteId(null)}
                    >
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => startEdit(log)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setConfirmDeleteId(log.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-red-700" />
                      Delete
                    </Button>
                  </div>
                )}
              </td>
            </tr>
          );
        })}
      </DataTableShell>
    </AppShell>
  );
}
