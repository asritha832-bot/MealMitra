import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ChefHat,
  Clock,
  Pencil,
  Trash2,
  UtensilsCrossed,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { foodPreparationService, menuService } from '../../services';
import {
  MEAL_SORT_ORDER,
  MEAL_TYPE_OPTIONS,
  formatShortDate,
  getMealLabel,
  getTodayIsoDate,
} from '../../config/meals';
import {
  PREP_UNIT_OPTIONS,
  calculateSurplusWeightKg,
  formatQuantity,
  formatTimeDisplay,
  formatWeightKg,
  getCurrentTimeValue,
  getRemainingQuantity,
} from '../../config/prepWaste';
import { getOrgTypeLabels } from '../../config/orgTypeLabels';
import type {
  FoodPreparationRecord,
  MealType,
  MenuRecord,
  PrepUnit,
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

export function FoodPreparationPage() {
  const { organisation } = useAuth();
  const orgLabels = getOrgTypeLabels(organisation?.org_type);

  const [records, setRecords] = useState<FoodPreparationRecord[]>([]);
  const [menus, setMenus] = useState<MenuRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Filters
  const [filterDate, setFilterDate] = useState('');
  const [filterMeal, setFilterMeal] = useState<MealType | ''>('');

  // Form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [prepDate, setPrepDate] = useState(getTodayIsoDate());
  const [mealType, setMealType] = useState<MealType>('lunch');
  const [menuId, setMenuId] = useState('');
  const [itemName, setItemName] = useState('');
  const [quantityPrepared, setQuantityPrepared] = useState('');
  const [unit, setUnit] = useState<PrepUnit>('kg');
  const [prepTime, setPrepTime] = useState(getCurrentTimeValue());
  const [quantityServed, setQuantityServed] = useState('0');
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

    const [prepRes, menuRes] = await Promise.all([
      foodPreparationService.listByOrganisation(organisation.id, {
        date: filterDate || undefined,
        mealType: filterMeal || undefined,
      }),
      menuService.listByOrganisation(organisation.id),
    ]);

    const firstError = prepRes.error || menuRes.error;
    if (firstError) {
      setError(firstError);
    } else {
      const sorted = [...(prepRes.data ?? [])].sort((a, b) => {
        if (a.prep_date !== b.prep_date) {
          return b.prep_date.localeCompare(a.prep_date);
        }
        const mealDiff = MEAL_SORT_ORDER[a.meal_type] - MEAL_SORT_ORDER[b.meal_type];
        if (mealDiff !== 0) return mealDiff;
        return b.prep_time.localeCompare(a.prep_time);
      });
      setRecords(sorted);
      setMenus(menuRes.data ?? []);
    }
    setLoading(false);
  }, [organisation?.id, filterDate, filterMeal]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Menus matching selected date + meal
  const matchingMenu = useMemo(
    () =>
      menus.find((m) => m.menu_date === prepDate && m.meal_type === mealType) ??
      null,
    [menus, prepDate, mealType]
  );

  // Auto-link menu when adding a new record and user switches date or meal.
  useEffect(() => {
    if (editingId) return;
    setMenuId(matchingMenu ? matchingMenu.id : '');
  }, [matchingMenu, editingId]);

  const menuById = useMemo(() => {
    const map = new Map<string, MenuRecord>();
    for (const m of menus) {
      map.set(m.id, m);
    }
    return map;
  }, [menus]);

  const resetForm = () => {
    setEditingId(null);
    const today = getTodayIsoDate();
    setPrepDate(today);
    setMealType('lunch');
    const found = menus.find((m) => m.menu_date === today && m.meal_type === 'lunch');
    setMenuId(found ? found.id : '');
    setItemName('');
    setQuantityPrepared('');
    setUnit('kg');
    setPrepTime(getCurrentTimeValue());
    setQuantityServed('0');
    setNotes('');
  };

  const startEdit = (record: FoodPreparationRecord) => {
    setError(null);
    setMessage(null);
    setConfirmDeleteId(null);
    setEditingId(record.id);
    setPrepDate(record.prep_date);
    setMealType(record.meal_type);
    setMenuId(record.menu_id ?? '');
    setItemName(record.item_name);
    setQuantityPrepared(String(record.quantity_prepared));
    setUnit(record.unit);
    setPrepTime(record.prep_time.slice(0, 5));
    setQuantityServed(String(record.quantity_served));
    setNotes(record.notes);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!organisation?.id) return;
    setError(null);
    setMessage(null);

    if (!prepDate) {
      setError('Please select a date.');
      return;
    }
    if (itemName.trim().length < 2) {
      setError('Please enter an item name.');
      return;
    }
    if (!prepTime) {
      setError('Please enter the preparation time.');
      return;
    }

    const prepared = Number(quantityPrepared);
    const served = quantityServed === '' ? 0 : Number(quantityServed);

    if (quantityPrepared.trim() === '' || Number.isNaN(prepared) || prepared < 0) {
      setError('Quantity prepared must be 0 or more (no negative numbers).');
      return;
    }
    if (Number.isNaN(served) || served < 0) {
      setError('Quantity served must be 0 or more (no negative numbers).');
      return;
    }
    if (served > prepared) {
      setError('Quantity served cannot be greater than quantity prepared.');
      return;
    }

    setSaving(true);
    if (editingId) {
      const res = await foodPreparationService.update(editingId, {
        menu_id: menuId || null,
        prep_date: prepDate,
        meal_type: mealType,
        item_name: itemName,
        quantity_prepared: prepared,
        quantity_served: served,
        unit,
        prep_time: prepTime,
        notes,
      });
      setSaving(false);
      if (res.error) {
        setError(res.error);
        return;
      }
      setMessage(`Updated "${itemName.trim()}" for ${formatShortDate(prepDate)}.`);
    } else {
      const res = await foodPreparationService.create({
        organization_id: organisation.id,
        menu_id: menuId || null,
        prep_date: prepDate,
        meal_type: mealType,
        item_name: itemName,
        quantity_prepared: prepared,
        quantity_served: served,
        unit,
        prep_time: prepTime,
        notes,
      });
      setSaving(false);
      if (res.error) {
        setError(res.error);
        return;
      }
      setMessage(`Saved "${itemName.trim()}" for ${formatShortDate(prepDate)}.`);
    }

    resetForm();
    await loadData();
  };

  const handleDelete = async (record: FoodPreparationRecord) => {
    setError(null);
    setMessage(null);
    setDeletingId(record.id);
    const res = await foodPreparationService.remove(record.id);
    setDeletingId(null);
    setConfirmDeleteId(null);
    if (res.error) {
      setError(res.error);
      return;
    }
    if (editingId === record.id) resetForm();
    setMessage(`Deleted "${record.item_name}".`);
    await loadData();
  };

  const summary = useMemo(() => {
    if (records.length === 0) {
      return { batches: null, linkedMenus: null, leftoverWeightKg: null, leftoverBatches: null };
    }
    const linkedMenus = records.filter((r) => Boolean(r.menu_id)).length;
    const leftoverBatches = records.filter(
      (r) => r.quantity_prepared > r.quantity_served
    ).length;
    const weightLeftovers = records
      .map((r) => calculateSurplusWeightKg(r))
      .filter((v): v is number => v !== null && v > 0);
    const leftoverWeightKg =
      weightLeftovers.length > 0
        ? formatWeightKg(weightLeftovers.reduce((acc, n) => acc + n, 0))
        : null;
    return { batches: records.length, linkedMenus, leftoverWeightKg, leftoverBatches };
  }, [records]);

  const menuOptions = useMemo(() => {
    const base = [{ value: '', label: 'No menu linked' }];
    const ordered = [...menus].sort((a, b) => {
      if (a.menu_date !== b.menu_date) return b.menu_date.localeCompare(a.menu_date);
      return MEAL_SORT_ORDER[a.meal_type] - MEAL_SORT_ORDER[b.meal_type];
    });
    return [
      ...base,
      ...ordered.map((m) => ({
        value: m.id,
        label: `${formatShortDate(m.menu_date)} · ${getMealLabel(m.meal_type)} — ${m.items.slice(0, 45)}`,
      })),
    ];
  }, [menus]);

  return (
    <AppShell>
      <PageHeader
        title="Food Preparation"
        description={`Record each item prepared, unit, preparation time, and quantity served for ${organisation?.name ?? 'your organisation'}.`}
        badges={
          <>
            <Badge tone="success">Active</Badge>
            {organisation && <Badge tone="neutral">{orgLabels.typeName}</Badge>}
          </>
        }
        actions={
          <Link to="/modules/waste-management">
            <Button variant="secondary" size="sm">
              Go to Waste Management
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
          label="Items Prepared"
          value={loading ? '…' : summary.batches}
          hint="Matches current filters"
          icon={<ChefHat className="h-4 w-4" />}
        />
        <StatCard
          label="Linked to Menu"
          value={loading ? '…' : summary.linkedMenus}
          hint="Connected to a saved menu"
          icon={<UtensilsCrossed className="h-4 w-4" />}
        />
        <StatCard
          label="Batches With Leftover"
          value={loading ? '…' : summary.leftoverBatches}
          hint="Prepared minus served > 0"
          icon={<Clock className="h-4 w-4" />}
        />
        <StatCard
          label="Leftover (Weight Units)"
          value={loading ? '…' : summary.leftoverWeightKg}
          hint="Auto-calculated only for kg / g items"
          icon={<ChefHat className="h-4 w-4" />}
        />
      </div>

      <Card
        title={editingId ? 'Edit food preparation' : 'Add food preparation'}
        description="Negative quantities and served quantities greater than prepared are blocked."
        className="mb-6"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Input
              label="Date"
              type="date"
              required
              value={prepDate}
              onChange={(e) => setPrepDate(e.target.value)}
            />
            <Select
              label="Meal"
              value={mealType}
              onChange={(e) => setMealType(e.target.value as MealType)}
              options={MEAL_TYPE_OPTIONS}
            />
            <Input
              label="Preparation time"
              type="time"
              required
              value={prepTime}
              onChange={(e) => setPrepTime(e.target.value)}
            />
          </div>

          <Select
            label="Linked menu (optional)"
            value={menuId}
            onChange={(e) => setMenuId(e.target.value)}
            options={menuOptions}
            hint={
              matchingMenu
                ? `Matching menu found for ${formatShortDate(prepDate)} ${getMealLabel(mealType)}: ${matchingMenu.items}`
                : `No menu saved for ${formatShortDate(prepDate)} ${getMealLabel(mealType)} yet. You can add one in Menu Management or save without linking.`
            }
          />

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Input
              label="Item / dish name"
              type="text"
              required
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="e.g. Dal Tadka"
            />
            <Input
              label="Quantity prepared"
              type="number"
              min={0}
              step="0.001"
              required
              value={quantityPrepared}
              onChange={(e) => setQuantityPrepared(e.target.value)}
              placeholder="e.g. 25"
            />
            <Select
              label="Unit"
              value={unit}
              onChange={(e) => setUnit(e.target.value as PrepUnit)}
              options={PREP_UNIT_OPTIONS}
              hint="Use kg or g to auto-calculate surplus weight."
            />
            <Input
              label="Quantity served"
              type="number"
              min={0}
              step="0.001"
              required
              value={quantityServed}
              onChange={(e) => setQuantityServed(e.target.value)}
              placeholder="e.g. 20"
            />
          </div>

          <Input
            label="Notes (optional)"
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Second batch cooked at 12:45 PM"
          />

          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={saving}>
              {editingId ? 'Save changes' : 'Save preparation'}
            </Button>
            {editingId && (
              <Button type="button" variant="outline" onClick={resetForm}>
                Cancel edit
              </Button>
            )}
          </div>
        </form>
      </Card>

      <Card title="Filter preparation records" className="mb-6">
        <div className="flex flex-wrap items-end gap-4">
          <div className="w-full sm:w-48">
            <Input
              label="Filter by date"
              type="date"
              value={filterDate}
              onChange={(e) => setFilterDate(e.target.value)}
            />
          </div>
          <div className="w-full sm:w-48">
            <Select
              label="Filter by meal"
              value={filterMeal}
              onChange={(e) => setFilterMeal(e.target.value as MealType | '')}
              options={[{ value: '', label: 'All meals' }, ...MEAL_TYPE_OPTIONS]}
            />
          </div>
          {(filterDate || filterMeal) && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setFilterDate('');
                setFilterMeal('');
              }}
            >
              Clear filters
            </Button>
          )}
        </div>
      </Card>

      <DataTableShell
        title="Saved Food Preparation Records"
        description="Separated by organisation using Supabase Row-Level Security."
        columns={['Date & Time', 'Meal / Menu', 'Item', 'Prepared / Served', 'Remaining', 'Actions']}
        hasRows={!loading && records.length > 0}
        emptyTitle="No food preparation records yet"
        emptyDescription="Use the form above to record prepared items, units, preparation time, and quantities served."
      >
        {records.map((rec) => {
          const linkedMenu = rec.menu_id ? menuById.get(rec.menu_id) : undefined;
          const remaining = getRemainingQuantity(rec);
          const surplusKg = calculateSurplusWeightKg(rec);
          const isConfirming = confirmDeleteId === rec.id;
          const isDeleting = deletingId === rec.id;

          return (
            <tr key={rec.id} className="align-top hover:bg-surface-base/60">
              <td className="whitespace-nowrap px-3 py-3">
                <p className="font-medium text-slate-900">
                  {formatShortDate(rec.prep_date)}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  {formatTimeDisplay(rec.prep_time)}
                </p>
              </td>
              <td className="px-3 py-3">
                <Badge tone="brand">{getMealLabel(rec.meal_type)}</Badge>
                {linkedMenu ? (
                  <p className="mt-1 max-w-xs truncate text-xs text-slate-600" title={linkedMenu.items}>
                    Menu: {linkedMenu.items}
                  </p>
                ) : (
                  <p className="mt-1 text-xs text-slate-400">No menu linked</p>
                )}
              </td>
              <td className="px-3 py-3">
                <p className="font-medium text-slate-900">{rec.item_name}</p>
                {rec.notes && (
                  <p className="mt-0.5 text-xs text-slate-500">Note: {rec.notes}</p>
                )}
              </td>
              <td className="whitespace-nowrap px-3 py-3 text-slate-700">
                <p>Prepared: {formatQuantity(rec.quantity_prepared, rec.unit)}</p>
                <p className="text-xs text-slate-500">
                  Served: {formatQuantity(rec.quantity_served, rec.unit)}
                </p>
              </td>
              <td className="whitespace-nowrap px-3 py-3">
                <p className="font-medium text-slate-900">
                  {formatQuantity(remaining, rec.unit)}
                </p>
                {surplusKg !== null && rec.unit === 'g' && (
                  <p className="text-xs text-slate-500">
                    = {formatWeightKg(surplusKg)}
                  </p>
                )}
                {surplusKg === null && remaining > 0 && (
                  <p className="text-xs text-amber-700">Not a weight unit</p>
                )}
              </td>
              <td className="whitespace-nowrap px-3 py-3">
                {isConfirming ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="danger"
                      loading={isDeleting}
                      onClick={() => void handleDelete(rec)}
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
                      onClick={() => startEdit(rec)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setConfirmDeleteId(rec.id)}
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
