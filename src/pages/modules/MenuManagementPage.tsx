import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { CalendarDays, Pencil, Plus, Trash2, UtensilsCrossed } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { menuService } from '../../services';
import {
  MEAL_SORT_ORDER,
  MEAL_TYPE_OPTIONS,
  formatShortDate,
  getMealLabel,
  getTodayIsoDate,
} from '../../config/meals';
import { getOrgTypeLabels } from '../../config/orgTypeLabels';
import type { MealType, MenuRecord } from '../../types';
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
  Textarea,
} from '../../components/ui';

export function MenuManagementPage() {
  const { organisation } = useAuth();
  const orgLabels = getOrgTypeLabels(organisation?.org_type);

  const [menus, setMenus] = useState<MenuRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Filters
  const [filterDate, setFilterDate] = useState('');
  const [filterMeal, setFilterMeal] = useState<MealType | ''>('');

  // Form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [menuDate, setMenuDate] = useState(getTodayIsoDate());
  const [mealType, setMealType] = useState<MealType>('lunch');
  const [items, setItems] = useState('');
  const [expectedServings, setExpectedServings] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Inline delete confirm
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadMenus = useCallback(async () => {
    if (!organisation?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const res = await menuService.listByOrganisation(organisation.id, {
      date: filterDate || undefined,
      mealType: filterMeal || undefined,
    });
    if (res.error) {
      setError(res.error);
    } else {
      const sorted = [...(res.data ?? [])].sort((a, b) => {
        if (a.menu_date !== b.menu_date) {
          return b.menu_date.localeCompare(a.menu_date);
        }
        return MEAL_SORT_ORDER[a.meal_type] - MEAL_SORT_ORDER[b.meal_type];
      });
      setMenus(sorted);
    }
    setLoading(false);
  }, [organisation?.id, filterDate, filterMeal]);

  useEffect(() => {
    void loadMenus();
  }, [loadMenus]);

  const resetForm = () => {
    setEditingId(null);
    setMenuDate(getTodayIsoDate());
    setMealType('lunch');
    setItems('');
    setExpectedServings('');
    setNotes('');
  };

  const startEdit = (record: MenuRecord) => {
    setError(null);
    setMessage(null);
    setConfirmDeleteId(null);
    setEditingId(record.id);
    setMenuDate(record.menu_date);
    setMealType(record.meal_type);
    setItems(record.items);
    setExpectedServings(
      record.expected_servings === null ? '' : String(record.expected_servings)
    );
    setNotes(record.notes);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!organisation?.id) return;
    setError(null);
    setMessage(null);

    if (!menuDate) {
      setError('Please choose a menu date.');
      return;
    }
    if (items.trim().length < 2) {
      setError('Please enter at least one menu item.');
      return;
    }

    let parsedServings: number | null = null;
    if (expectedServings.trim() !== '') {
      const n = Number(expectedServings);
      if (!Number.isInteger(n) || n < 0) {
        setError('Expected servings must be a whole number (0 or more).');
        return;
      }
      parsedServings = n;
    }

    setSaving(true);
    if (editingId) {
      const res = await menuService.update(editingId, {
        menu_date: menuDate,
        meal_type: mealType,
        items,
        expected_servings: parsedServings,
        notes,
      });
      setSaving(false);
      if (res.error) {
        setError(res.error);
        return;
      }
      setMessage(`Updated ${getMealLabel(mealType)} menu for ${formatShortDate(menuDate)}.`);
    } else {
      const res = await menuService.create({
        organization_id: organisation.id,
        menu_date: menuDate,
        meal_type: mealType,
        items,
        expected_servings: parsedServings,
        notes,
      });
      setSaving(false);
      if (res.error) {
        setError(res.error);
        return;
      }
      setMessage(`Saved ${getMealLabel(mealType)} menu for ${formatShortDate(menuDate)}.`);
    }

    resetForm();
    await loadMenus();
  };

  const handleDelete = async (record: MenuRecord) => {
    setError(null);
    setMessage(null);
    setDeletingId(record.id);
    const res = await menuService.remove(record.id);
    setDeletingId(null);
    setConfirmDeleteId(null);
    if (res.error) {
      setError(res.error);
      return;
    }
    if (editingId === record.id) {
      resetForm();
    }
    setMessage(
      `Deleted ${getMealLabel(record.meal_type)} menu for ${formatShortDate(record.menu_date)}.`
    );
    await loadMenus();
  };

  const summary = useMemo(() => {
    if (menus.length === 0) {
      return { total: null, days: null, plannedServings: null };
    }
    const uniqueDays = new Set(menus.map((m) => m.menu_date)).size;
    const servingsList = menus
      .map((m) => m.expected_servings)
      .filter((v): v is number => v !== null);
    const plannedServings =
      servingsList.length > 0
        ? servingsList.reduce((acc, n) => acc + n, 0)
        : null;
    return { total: menus.length, days: uniqueDays, plannedServings };
  }, [menus]);

  return (
    <AppShell>
      <PageHeader
        title="Menu Management"
        description={`Plan, edit, and view daily menus by date and meal for ${organisation?.name ?? 'your organisation'}.`}
        badges={
          <>
            <Badge tone="success">Active</Badge>
            {organisation && <Badge tone="neutral">{orgLabels.typeName}</Badge>}
          </>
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

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Menus Listed"
          value={loading ? '…' : summary.total}
          hint="Matches current filters"
          icon={<UtensilsCrossed className="h-4 w-4" />}
        />
        <StatCard
          label="Dates Covered"
          value={loading ? '…' : summary.days}
          hint="Unique dates in this view"
          icon={<CalendarDays className="h-4 w-4" />}
        />
        <StatCard
          label="Planned Servings"
          value={loading ? '…' : summary.plannedServings}
          hint="Sum of menus with serving count entered"
          icon={<Plus className="h-4 w-4" />}
        />
      </div>

      <Card
        title={editingId ? 'Edit menu' : 'Add menu'}
        description={
          editingId
            ? 'Update the details below and click Save changes.'
            : 'Choose a date and meal, then list the dishes to be served.'
        }
        className="mb-6"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Input
              label="Date"
              type="date"
              required
              value={menuDate}
              onChange={(e) => setMenuDate(e.target.value)}
            />
            <Select
              label="Meal"
              value={mealType}
              onChange={(e) => setMealType(e.target.value as MealType)}
              options={MEAL_TYPE_OPTIONS}
            />
            <Input
              label="Expected servings (optional)"
              type="number"
              min={0}
              step={1}
              value={expectedServings}
              onChange={(e) => setExpectedServings(e.target.value)}
              placeholder="e.g. 120"
            />
          </div>

          <Textarea
            label="Menu items / dishes"
            required
            rows={2}
            value={items}
            onChange={(e) => setItems(e.target.value)}
            placeholder="e.g. Rice, Dal Tadka, Paneer Curry, Roti, Salad"
          />

          <Input
            label="Notes (optional)"
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Contains dairy / less spicy batch"
          />

          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={saving}>
              {editingId ? 'Save changes' : 'Add menu'}
            </Button>
            {editingId && (
              <Button type="button" variant="outline" onClick={resetForm}>
                Cancel edit
              </Button>
            )}
          </div>
        </form>
      </Card>

      <Card
        title="Filter menus"
        description="Narrow down saved menus by date or meal slot."
        className="mb-6"
      >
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
              options={[
                { value: '', label: 'All meals' },
                ...MEAL_TYPE_OPTIONS,
              ]}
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
        title="Saved Menus"
        description="Only menus belonging to your organisation are shown here (enforced by Supabase RLS)."
        columns={['Date', 'Meal', 'Menu Items', 'Servings', 'Actions']}
        hasRows={!loading && menus.length > 0}
        emptyTitle="No menus saved yet"
        emptyDescription={
          filterDate || filterMeal
            ? 'No menus match your current filters. Clear filters to see all menus.'
            : 'Use the Add menu form above to save your first menu.'
        }
      >
        {menus.map((menu) => {
          const isConfirming = confirmDeleteId === menu.id;
          const isDeleting = deletingId === menu.id;
          return (
            <tr key={menu.id} className="align-top hover:bg-surface-base/60">
              <td className="whitespace-nowrap px-3 py-3 font-medium text-slate-900">
                {formatShortDate(menu.menu_date)}
              </td>
              <td className="whitespace-nowrap px-3 py-3">
                <Badge tone="brand">{getMealLabel(menu.meal_type)}</Badge>
              </td>
              <td className="px-3 py-3 text-slate-800">
                <p>{menu.items}</p>
                {menu.notes && (
                  <p className="mt-1 text-xs text-slate-500">Note: {menu.notes}</p>
                )}
              </td>
              <td className="whitespace-nowrap px-3 py-3 text-slate-700">
                {menu.expected_servings ?? '—'}
              </td>
              <td className="whitespace-nowrap px-3 py-3">
                {isConfirming ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="danger"
                      loading={isDeleting}
                      onClick={() => void handleDelete(menu)}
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
                      onClick={() => startEdit(menu)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setConfirmDeleteId(menu.id)}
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
