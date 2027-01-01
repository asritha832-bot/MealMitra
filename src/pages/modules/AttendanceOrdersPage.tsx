import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CalendarCheck2,
  ClipboardList,
  Pencil,
  ReceiptIndianRupee,
  ShoppingBag,
  Trash2,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { attendanceOrdersService } from '../../services';
import {
  MEAL_SORT_ORDER,
  MEAL_TYPE_OPTIONS,
  RESTAURANT_MEAL_OPTIONS,
  formatCurrency,
  formatShortDate,
  getMealLabel,
  getTodayIsoDate,
} from '../../config/meals';
import { getOrgTypeLabels } from '../../config/orgTypeLabels';
import type {
  AttendanceRecord,
  MealType,
  RestaurantMealType,
  RestaurantOrderRecord,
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

function HostelCanteenAttendanceView() {
  const { organisation } = useAuth();
  const orgLabels = getOrgTypeLabels(organisation?.org_type);

  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [filterDate, setFilterDate] = useState('');
  const [filterMeal, setFilterMeal] = useState<MealType | ''>('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [recordDate, setRecordDate] = useState(getTodayIsoDate());
  const [mealType, setMealType] = useState<MealType>('lunch');
  const [expectedAttendance, setExpectedAttendance] = useState('');
  const [mealsServed, setMealsServed] = useState('');
  const [isHoliday, setIsHoliday] = useState(false);
  const [eventNote, setEventNote] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadRecords = useCallback(async () => {
    if (!organisation?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const res = await attendanceOrdersService.listAttendance(organisation.id, {
      date: filterDate || undefined,
      mealType: filterMeal || undefined,
    });
    if (res.error) {
      setError(res.error);
    } else {
      const sorted = [...(res.data ?? [])].sort((a, b) => {
        if (a.record_date !== b.record_date) {
          return b.record_date.localeCompare(a.record_date);
        }
        return MEAL_SORT_ORDER[a.meal_type] - MEAL_SORT_ORDER[b.meal_type];
      });
      setRecords(sorted);
    }
    setLoading(false);
  }, [organisation?.id, filterDate, filterMeal]);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  const resetForm = () => {
    setEditingId(null);
    setRecordDate(getTodayIsoDate());
    setMealType('lunch');
    setExpectedAttendance('');
    setMealsServed('');
    setIsHoliday(false);
    setEventNote('');
    setNotes('');
  };

  const startEdit = (record: AttendanceRecord) => {
    setError(null);
    setMessage(null);
    setConfirmDeleteId(null);
    setEditingId(record.id);
    setRecordDate(record.record_date);
    setMealType(record.meal_type);
    setExpectedAttendance(String(record.expected_attendance));
    setMealsServed(String(record.meals_served));
    setIsHoliday(record.is_holiday);
    setEventNote(record.event_note);
    setNotes(record.notes);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!organisation?.id) return;
    setError(null);
    setMessage(null);

    const expectedNum = expectedAttendance === '' ? 0 : Number(expectedAttendance);
    const servedNum = mealsServed === '' ? 0 : Number(mealsServed);

    if (!Number.isInteger(expectedNum) || expectedNum < 0) {
      setError('Expected attendance must be a whole number (0 or more).');
      return;
    }
    if (!Number.isInteger(servedNum) || servedNum < 0) {
      setError('Meals served must be a whole number (0 or more).');
      return;
    }

    setSaving(true);
    if (editingId) {
      const res = await attendanceOrdersService.updateAttendance(editingId, {
        record_date: recordDate,
        meal_type: mealType,
        expected_attendance: expectedNum,
        meals_served: servedNum,
        is_holiday: isHoliday,
        event_note: eventNote,
        notes,
      });
      setSaving(false);
      if (res.error) {
        setError(res.error);
        return;
      }
      setMessage(
        `Updated attendance record for ${formatShortDate(recordDate)} (${getMealLabel(mealType)}).`
      );
    } else {
      const res = await attendanceOrdersService.createAttendance({
        organization_id: organisation.id,
        record_date: recordDate,
        meal_type: mealType,
        expected_attendance: expectedNum,
        meals_served: servedNum,
        is_holiday: isHoliday,
        event_note: eventNote,
        notes,
      });
      setSaving(false);
      if (res.error) {
        setError(res.error);
        return;
      }
      setMessage(
        `Saved attendance record for ${formatShortDate(recordDate)} (${getMealLabel(mealType)}).`
      );
    }

    resetForm();
    await loadRecords();
  };

  const handleDelete = async (record: AttendanceRecord) => {
    setError(null);
    setMessage(null);
    setDeletingId(record.id);
    const res = await attendanceOrdersService.removeAttendance(record.id);
    setDeletingId(null);
    setConfirmDeleteId(null);
    if (res.error) {
      setError(res.error);
      return;
    }
    if (editingId === record.id) resetForm();
    setMessage(
      `Deleted attendance record for ${formatShortDate(record.record_date)} (${getMealLabel(record.meal_type)}).`
    );
    await loadRecords();
  };

  const summary = useMemo(() => {
    if (records.length === 0) {
      return { expected: null, served: null, events: null, count: null };
    }
    return {
      count: records.length,
      expected: records.reduce((acc, r) => acc + r.expected_attendance, 0),
      served: records.reduce((acc, r) => acc + r.meals_served, 0),
      events: records.filter((r) => r.is_holiday || r.event_note.trim() !== '').length,
    };
  }, [records]);

  return (
    <>
      <PageHeader
        title={orgLabels.demandPageTitle}
        description={`Record expected attendance, meals served, and events or holidays for ${organisation?.name ?? 'your organisation'}.`}
        badges={
          <>
            <Badge tone="success">Active</Badge>
            <Badge tone="neutral">{orgLabels.typeName}</Badge>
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

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Entries Logged"
          value={loading ? '…' : summary.count}
          hint="Matches current filters"
          icon={<ClipboardList className="h-4 w-4" />}
        />
        <StatCard
          label="Expected Attendance"
          value={loading ? '…' : summary.expected}
          hint={`Total expected ${orgLabels.audienceTerm.toLowerCase()}`}
          icon={<Users className="h-4 w-4" />}
        />
        <StatCard
          label="Meals Served"
          value={loading ? '…' : summary.served}
          hint="Total actual meals served"
          icon={<CalendarCheck2 className="h-4 w-4" />}
        />
        <StatCard
          label="Events / Holidays"
          value={loading ? '…' : summary.events}
          hint="Entries marked with an event or holiday"
          icon={<CalendarCheck2 className="h-4 w-4" />}
        />
      </div>

      <Card
        title={editingId ? 'Edit attendance record' : 'Record attendance'}
        description="Save expected attendance, actual meals served, and any event or holiday note."
        className="mb-6"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Input
              label="Date"
              type="date"
              required
              value={recordDate}
              onChange={(e) => setRecordDate(e.target.value)}
            />
            <Select
              label="Meal"
              value={mealType}
              onChange={(e) => setMealType(e.target.value as MealType)}
              options={MEAL_TYPE_OPTIONS}
            />
            <Input
              label="Expected attendance"
              type="number"
              min={0}
              step={1}
              required
              value={expectedAttendance}
              onChange={(e) => setExpectedAttendance(e.target.value)}
              placeholder="e.g. 200"
            />
            <Input
              label="Meals served"
              type="number"
              min={0}
              step={1}
              required
              value={mealsServed}
              onChange={(e) => setMealsServed(e.target.value)}
              placeholder="e.g. 185"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Event or holiday name (optional)"
              type="text"
              value={eventNote}
              onChange={(e) => setEventNote(e.target.value)}
              placeholder="e.g. Annual Fest, Diwali Holiday, Exam Week"
            />
            <Input
              label="Extra notes (optional)"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Heavy rain reduced turnout"
            />
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-800">
            <input
              type="checkbox"
              checked={isHoliday}
              onChange={(e) => setIsHoliday(e.target.checked)}
              className="h-4 w-4 rounded border-surface-border text-brand-700 focus:ring-brand-600"
            />
            Mark this date/meal as a holiday
          </label>

          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={saving}>
              {editingId ? 'Save changes' : 'Save record'}
            </Button>
            {editingId && (
              <Button type="button" variant="outline" onClick={resetForm}>
                Cancel edit
              </Button>
            )}
          </div>
        </form>
      </Card>

      <Card title="Filter records" className="mb-6">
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
        title="Saved Attendance Records"
        description="Separated by organisation using Supabase Row-Level Security."
        columns={['Date', 'Meal', 'Expected', 'Served', 'Event / Holiday', 'Actions']}
        hasRows={!loading && records.length > 0}
        emptyTitle="No attendance records yet"
        emptyDescription="Use the form above to record expected attendance, meals served, and events or holidays."
      >
        {records.map((rec) => {
          const isConfirming = confirmDeleteId === rec.id;
          const isDeleting = deletingId === rec.id;
          return (
            <tr key={rec.id} className="align-top hover:bg-surface-base/60">
              <td className="whitespace-nowrap px-3 py-3 font-medium text-slate-900">
                {formatShortDate(rec.record_date)}
              </td>
              <td className="whitespace-nowrap px-3 py-3">
                <Badge tone="brand">{getMealLabel(rec.meal_type)}</Badge>
              </td>
              <td className="whitespace-nowrap px-3 py-3 text-slate-800">
                {rec.expected_attendance}
              </td>
              <td className="whitespace-nowrap px-3 py-3 font-medium text-slate-900">
                {rec.meals_served}
              </td>
              <td className="px-3 py-3 text-slate-700">
                <div className="flex flex-wrap items-center gap-1.5">
                  {rec.is_holiday && <Badge tone="warning">Holiday</Badge>}
                  {rec.event_note && <span>{rec.event_note}</span>}
                  {!rec.is_holiday && !rec.event_note && <span>—</span>}
                </div>
                {rec.notes && (
                  <p className="mt-1 text-xs text-slate-500">Note: {rec.notes}</p>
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
    </>
  );
}

function RestaurantOrdersView() {
  const { organisation } = useAuth();

  const [orders, setOrders] = useState<RestaurantOrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [filterDate, setFilterDate] = useState('');
  const [filterMeal, setFilterMeal] = useState<RestaurantMealType | ''>('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [recordDate, setRecordDate] = useState(getTodayIsoDate());
  const [mealType, setMealType] = useState<RestaurantMealType>('all_day');
  const [orderCount, setOrderCount] = useState('');
  const [salesAmount, setSalesAmount] = useState('');
  const [coversCount, setCoversCount] = useState('');
  const [eventNote, setEventNote] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    if (!organisation?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const res = await attendanceOrdersService.listRestaurantOrders(organisation.id, {
      date: filterDate || undefined,
      mealType: filterMeal || undefined,
    });
    if (res.error) {
      setError(res.error);
    } else {
      const sorted = [...(res.data ?? [])].sort((a, b) => {
        if (a.record_date !== b.record_date) {
          return b.record_date.localeCompare(a.record_date);
        }
        return MEAL_SORT_ORDER[a.meal_type] - MEAL_SORT_ORDER[b.meal_type];
      });
      setOrders(sorted);
    }
    setLoading(false);
  }, [organisation?.id, filterDate, filterMeal]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const resetForm = () => {
    setEditingId(null);
    setRecordDate(getTodayIsoDate());
    setMealType('all_day');
    setOrderCount('');
    setSalesAmount('');
    setCoversCount('');
    setEventNote('');
    setNotes('');
  };

  const startEdit = (record: RestaurantOrderRecord) => {
    setError(null);
    setMessage(null);
    setConfirmDeleteId(null);
    setEditingId(record.id);
    setRecordDate(record.record_date);
    setMealType(record.meal_type);
    setOrderCount(String(record.order_count));
    setSalesAmount(String(record.sales_amount));
    setCoversCount(record.covers_count === null ? '' : String(record.covers_count));
    setEventNote(record.event_note);
    setNotes(record.notes);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!organisation?.id) return;
    setError(null);
    setMessage(null);

    const parsedOrders = orderCount === '' ? 0 : Number(orderCount);
    const parsedSales = salesAmount === '' ? 0 : Number(salesAmount);

    if (!Number.isInteger(parsedOrders) || parsedOrders < 0) {
      setError('Orders must be a whole number (0 or more).');
      return;
    }
    if (Number.isNaN(parsedSales) || parsedSales < 0) {
      setError('Sales amount must be 0 or more.');
      return;
    }

    let parsedCovers: number | null = null;
    if (coversCount.trim() !== '') {
      const n = Number(coversCount);
      if (!Number.isInteger(n) || n < 0) {
        setError('Diners / covers must be a whole number (0 or more).');
        return;
      }
      parsedCovers = n;
    }

    setSaving(true);
    if (editingId) {
      const res = await attendanceOrdersService.updateRestaurantOrder(editingId, {
        record_date: recordDate,
        meal_type: mealType,
        order_count: parsedOrders,
        sales_amount: parsedSales,
        covers_count: parsedCovers,
        event_note: eventNote,
        notes,
      });
      setSaving(false);
      if (res.error) {
        setError(res.error);
        return;
      }
      setMessage(
        `Updated orders and sales for ${formatShortDate(recordDate)} (${getMealLabel(mealType)}).`
      );
    } else {
      const res = await attendanceOrdersService.createRestaurantOrder({
        organization_id: organisation.id,
        record_date: recordDate,
        meal_type: mealType,
        order_count: parsedOrders,
        sales_amount: parsedSales,
        covers_count: parsedCovers,
        event_note: eventNote,
        notes,
      });
      setSaving(false);
      if (res.error) {
        setError(res.error);
        return;
      }
      setMessage(
        `Saved orders and sales for ${formatShortDate(recordDate)} (${getMealLabel(mealType)}).`
      );
    }

    resetForm();
    await loadOrders();
  };

  const handleDelete = async (record: RestaurantOrderRecord) => {
    setError(null);
    setMessage(null);
    setDeletingId(record.id);
    const res = await attendanceOrdersService.removeRestaurantOrder(record.id);
    setDeletingId(null);
    setConfirmDeleteId(null);
    if (res.error) {
      setError(res.error);
      return;
    }
    if (editingId === record.id) resetForm();
    setMessage(
      `Deleted orders and sales entry for ${formatShortDate(record.record_date)} (${getMealLabel(record.meal_type)}).`
    );
    await loadOrders();
  };

  const summary = useMemo(() => {
    if (orders.length === 0) {
      return { count: null, totalOrders: null, totalSales: null, avgOrder: null };
    }
    const totalOrders = orders.reduce((acc, o) => acc + o.order_count, 0);
    const totalSales = orders.reduce((acc, o) => acc + o.sales_amount, 0);
    return {
      count: orders.length,
      totalOrders,
      totalSales: formatCurrency(totalSales),
      avgOrder: totalOrders > 0 ? formatCurrency(totalSales / totalOrders) : null,
    };
  }, [orders]);

  return (
    <>
      <PageHeader
        title="Orders and Sales"
        description={`Record daily orders and sales totals for ${organisation?.name ?? 'your restaurant'}.`}
        badges={
          <>
            <Badge tone="success">Active</Badge>
            <Badge tone="neutral">Restaurant</Badge>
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

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Entries Logged"
          value={loading ? '…' : summary.count}
          hint="Matches current filters"
          icon={<ClipboardList className="h-4 w-4" />}
        />
        <StatCard
          label="Total Orders"
          value={loading ? '…' : summary.totalOrders}
          hint="Total orders recorded"
          icon={<ShoppingBag className="h-4 w-4" />}
        />
        <StatCard
          label="Total Sales"
          value={loading ? '…' : summary.totalSales}
          hint="Combined sales amount"
          icon={<ReceiptIndianRupee className="h-4 w-4" />}
        />
        <StatCard
          label="Avg. Order Value"
          value={loading ? '…' : summary.avgOrder}
          hint="Calculated from saved orders"
          icon={<ReceiptIndianRupee className="h-4 w-4" />}
        />
      </div>

      <Card
        title={editingId ? 'Edit orders and sales' : 'Record orders and sales'}
        description="Log orders and sales for a meal shift or the full day."
        className="mb-6"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Input
              label="Date"
              type="date"
              required
              value={recordDate}
              onChange={(e) => setRecordDate(e.target.value)}
            />
            <Select
              label="Service slot"
              value={mealType}
              onChange={(e) => setMealType(e.target.value as RestaurantMealType)}
              options={RESTAURANT_MEAL_OPTIONS}
            />
            <Input
              label="Orders"
              type="number"
              min={0}
              step={1}
              required
              value={orderCount}
              onChange={(e) => setOrderCount(e.target.value)}
              placeholder="e.g. 95"
            />
            <Input
              label="Sales amount (₹)"
              type="number"
              min={0}
              step="0.01"
              required
              value={salesAmount}
              onChange={(e) => setSalesAmount(e.target.value)}
              placeholder="e.g. 24500"
            />
            <Input
              label="Diners (optional)"
              type="number"
              min={0}
              step={1}
              value={coversCount}
              onChange={(e) => setCoversCount(e.target.value)}
              placeholder="e.g. 160"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Event / holiday / offer (optional)"
              type="text"
              value={eventNote}
              onChange={(e) => setEventNote(e.target.value)}
              placeholder="e.g. Weekend rush, Holiday special"
            />
            <Input
              label="Notes (optional)"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. High takeaway demand"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={saving}>
              {editingId ? 'Save changes' : 'Save entry'}
            </Button>
            {editingId && (
              <Button type="button" variant="outline" onClick={resetForm}>
                Cancel edit
              </Button>
            )}
          </div>
        </form>
      </Card>

      <Card title="Filter entries" className="mb-6">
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
              label="Filter by service slot"
              value={filterMeal}
              onChange={(e) => setFilterMeal(e.target.value as RestaurantMealType | '')}
              options={[
                { value: '', label: 'All slots' },
                ...RESTAURANT_MEAL_OPTIONS,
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
        title="Saved Orders & Sales"
        description="Separated by organisation using Supabase Row-Level Security."
        columns={['Date', 'Slot', 'Orders', 'Sales', 'Diners', 'Actions']}
        hasRows={!loading && orders.length > 0}
        emptyTitle="No orders or sales recorded yet"
        emptyDescription="Use the form above to record your first orders and sales entry."
      >
        {orders.map((rec) => {
          const isConfirming = confirmDeleteId === rec.id;
          const isDeleting = deletingId === rec.id;
          return (
            <tr key={rec.id} className="align-top hover:bg-surface-base/60">
              <td className="whitespace-nowrap px-3 py-3 font-medium text-slate-900">
                {formatShortDate(rec.record_date)}
              </td>
              <td className="whitespace-nowrap px-3 py-3">
                <Badge tone="brand">{getMealLabel(rec.meal_type)}</Badge>
              </td>
              <td className="whitespace-nowrap px-3 py-3 text-slate-800">
                {rec.order_count}
              </td>
              <td className="whitespace-nowrap px-3 py-3 font-medium text-slate-900">
                {formatCurrency(rec.sales_amount)}
              </td>
              <td className="px-3 py-3 text-slate-700">
                <div>{rec.covers_count ?? '—'}</div>
                {(rec.event_note || rec.notes) && (
                  <p className="mt-1 text-xs text-slate-500">
                    {[rec.event_note, rec.notes].filter(Boolean).join(' · ')}
                  </p>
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
    </>
  );
}

export function AttendanceOrdersPage() {
  const { organisation } = useAuth();
  const isRestaurant = organisation?.org_type === 'restaurant';

  return (
    <AppShell>
      {isRestaurant ? <RestaurantOrdersView /> : <HostelCanteenAttendanceView />}
    </AppShell>
  );
}
