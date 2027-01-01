import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Boxes,
  Clock,
  Pencil,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { inventoryService } from '../../services';
import { INVENTORY_UNIT_OPTIONS } from '../../services/inventoryService';
import { formatShortDate, getTodayIsoDate } from '../../config/meals';
import { formatQuantity } from '../../config/prepWaste';
import { formatDateTimeDisplay } from '../../config/safetyRedistribution';
import { getOrgTypeLabels } from '../../config/orgTypeLabels';
import type {
  InventoryItemRecord,
  InventoryMovementRecord,
  InventoryUnit,
  StockMovementType,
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

function daysUntilExpiry(expiryIso: string | null): number | null {
  if (!expiryIso) return null;
  const todayStr = getTodayIsoDate();
  const [ty, tm, td] = todayStr.split('-').map(Number);
  const [ey, em, ed] = expiryIso.split('-').map(Number);
  const todayMs = new Date(ty, tm - 1, td).getTime();
  const expMs = new Date(ey, em - 1, ed).getTime();
  return Math.round((expMs - todayMs) / (1000 * 60 * 60 * 24));
}

function getExpiryStatus(expiryIso: string | null): {
  kind: 'none' | 'expired' | 'near' | 'ok';
  label: string;
} {
  const days = daysUntilExpiry(expiryIso);
  if (days === null) return { kind: 'none', label: 'No expiry set' };
  if (days < 0) return { kind: 'expired', label: `Expired (${Math.abs(days)}d ago)` };
  if (days === 0) return { kind: 'near', label: 'Expires today' };
  if (days <= 3) return { kind: 'near', label: `Expires in ${days}d` };
  return { kind: 'ok', label: `${days}d left` };
}

export function InventoryPage() {
  const { organisation } = useAuth();
  const orgLabels = getOrgTypeLabels(organisation?.org_type);

  const [items, setItems] = useState<InventoryItemRecord[]>([]);
  const [movements, setMovements] = useState<InventoryMovementRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Add / edit ingredient form
  const [editingId, setEditingId] = useState<string | null>(null);
  const [ingredientName, setIngredientName] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState<InventoryUnit>('kg');
  const [expiryDate, setExpiryDate] = useState('');
  const [minimumStock, setMinimumStock] = useState('0');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Stock in / out inline form
  const [adjustingItemId, setAdjustingItemId] = useState<string | null>(null);
  const [adjustType, setAdjustType] = useState<StockMovementType>('stock_in');
  const [adjustQty, setAdjustQty] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjusting, setAdjusting] = useState(false);

  // Filter
  const [filterMode, setFilterMode] = useState<'all' | 'low' | 'expiry'>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!organisation?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const [itemsRes, movRes] = await Promise.all([
      inventoryService.listItems(organisation.id),
      inventoryService.listMovements(organisation.id),
    ]);
    const firstErr = itemsRes.error || movRes.error;
    if (firstErr) {
      setError(firstErr);
    } else {
      setItems(itemsRes.data ?? []);
      setMovements(movRes.data ?? []);
    }
    setLoading(false);
  }, [organisation?.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const itemById = useMemo(() => {
    const map = new Map<string, InventoryItemRecord>();
    for (const i of items) map.set(i.id, i);
    return map;
  }, [items]);

  const lowStockItems = useMemo(
    () => items.filter((i) => i.quantity <= i.minimum_stock),
    [items]
  );

  const nearExpiryItems = useMemo(
    () =>
      items.filter((i) => {
        const s = getExpiryStatus(i.expiry_date);
        return s.kind === 'expired' || s.kind === 'near';
      }),
    [items]
  );

  const visibleItems = useMemo(() => {
    if (filterMode === 'low') return lowStockItems;
    if (filterMode === 'expiry') return nearExpiryItems;
    return items;
  }, [filterMode, items, lowStockItems, nearExpiryItems]);

  const resetForm = () => {
    setEditingId(null);
    setIngredientName('');
    setQuantity('');
    setUnit('kg');
    setExpiryDate('');
    setMinimumStock('0');
    setNotes('');
  };

  const startEdit = (item: InventoryItemRecord) => {
    setError(null);
    setMessage(null);
    setAdjustingItemId(null);
    setConfirmDeleteId(null);
    setEditingId(item.id);
    setIngredientName(item.ingredient_name);
    setQuantity(String(item.quantity));
    setUnit(item.unit);
    setExpiryDate(item.expiry_date ?? '');
    setMinimumStock(String(item.minimum_stock));
    setNotes(item.notes);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveItem = async (e: FormEvent) => {
    e.preventDefault();
    if (!organisation?.id) return;
    setError(null);
    setMessage(null);

    if (ingredientName.trim().length < 2) {
      setError('Please enter an ingredient name.');
      return;
    }

    const minNum = minimumStock === '' ? 0 : Number(minimumStock);
    if (Number.isNaN(minNum) || minNum < 0) {
      setError('Minimum stock cannot be negative.');
      return;
    }

    if (editingId) {
      setSaving(true);
      const res = await inventoryService.updateItemDetails(editingId, {
        ingredient_name: ingredientName,
        unit,
        expiry_date: expiryDate || null,
        minimum_stock: minNum,
        notes,
      });
      setSaving(false);
      if (res.error) {
        setError(res.error);
        return;
      }
      setMessage(`Updated "${ingredientName.trim()}". Use Stock In / Out to change quantity.`);
      resetForm();
      await loadData();
      return;
    }

    const qtyNum = quantity === '' ? 0 : Number(quantity);
    if (Number.isNaN(qtyNum) || qtyNum < 0) {
      setError('Starting quantity cannot be negative.');
      return;
    }

    setSaving(true);
    const res = await inventoryService.createItem({
      organization_id: organisation.id,
      ingredient_name: ingredientName,
      quantity: qtyNum,
      unit,
      expiry_date: expiryDate || null,
      minimum_stock: minNum,
      notes,
    });
    setSaving(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setMessage(`Added "${ingredientName.trim()}" (${formatQuantity(qtyNum, unit)}).`);
    resetForm();
    await loadData();
  };

  const openAdjust = (item: InventoryItemRecord, type: StockMovementType) => {
    setError(null);
    setMessage(null);
    setConfirmDeleteId(null);
    setAdjustingItemId(item.id);
    setAdjustType(type);
    setAdjustQty('');
    setAdjustReason('');
  };

  const handleAdjustSubmit = async (e: FormEvent, item: InventoryItemRecord) => {
    e.preventDefault();
    setError(null);
    setMessage(null);

    const qty = Number(adjustQty);
    if (adjustQty.trim() === '' || Number.isNaN(qty) || qty <= 0) {
      setError('Stock quantity must be greater than 0.');
      return;
    }
    if (adjustType === 'stock_out' && qty > item.quantity) {
      setError(
        `Not enough stock. Available: ${formatQuantity(item.quantity, item.unit)}. Negative stock is not allowed.`
      );
      return;
    }

    setAdjusting(true);
    const res = await inventoryService.adjustStock(
      item.id,
      adjustType,
      qty,
      adjustReason
    );
    setAdjusting(false);

    if (res.error) {
      setError(res.error);
      await loadData();
      return;
    }

    setAdjustingItemId(null);
    setAdjustQty('');
    setAdjustReason('');
    setMessage(
      `${adjustType === 'stock_in' ? 'Stock In' : 'Stock Out'} saved for "${
        item.ingredient_name
      }". New balance: ${formatQuantity(res.data?.quantity ?? 0, item.unit)}.`
    );
    await loadData();
  };

  const handleDelete = async (item: InventoryItemRecord) => {
    setError(null);
    setMessage(null);
    setDeletingId(item.id);
    const res = await inventoryService.removeItem(item.id);
    setDeletingId(null);
    setConfirmDeleteId(null);
    if (res.error) {
      setError(res.error);
      return;
    }
    if (editingId === item.id) resetForm();
    setMessage(`Deleted "${item.ingredient_name}".`);
    await loadData();
  };

  return (
    <AppShell>
      <PageHeader
        title="Inventory"
        description={`Track ingredients, expiry dates, minimum stock, and every Stock In / Stock Out movement for ${organisation?.name ?? 'your organisation'}.`}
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

      {!loading && (lowStockItems.length > 0 || nearExpiryItems.length > 0) && (
        <div className="mb-6 space-y-3">
          {lowStockItems.length > 0 && (
            <Alert tone="warning" title={`Low stock alert (${lowStockItems.length} item${lowStockItems.length > 1 ? 's' : ''})`}>
              {lowStockItems
                .slice(0, 6)
                .map(
                  (i) =>
                    `${i.ingredient_name} (${formatQuantity(i.quantity, i.unit)} / min ${formatQuantity(i.minimum_stock, i.unit)})`
                )
                .join(' · ')}
            </Alert>
          )}
          {nearExpiryItems.length > 0 && (
            <Alert tone="danger" title={`Expiry alert (${nearExpiryItems.length} item${nearExpiryItems.length > 1 ? 's' : ''})`}>
              {nearExpiryItems
                .slice(0, 6)
                .map((i) => `${i.ingredient_name} (${getExpiryStatus(i.expiry_date).label})`)
                .join(' · ')}
            </Alert>
          )}
        </div>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Ingredients Tracked"
          value={loading ? '…' : items.length}
          hint="Active inventory items"
          icon={<Boxes className="h-4 w-4" />}
        />
        <StatCard
          label="Low Stock Alerts"
          value={loading ? '…' : lowStockItems.length}
          hint="Quantity at or below minimum stock"
          icon={<AlertTriangle className="h-4 w-4" />}
        />
        <StatCard
          label="Near / Past Expiry"
          value={loading ? '…' : nearExpiryItems.length}
          hint="Expired or expiring within 3 days"
          icon={<Clock className="h-4 w-4" />}
        />
      </div>

      <Card
        title={editingId ? 'Edit ingredient details' : 'Add ingredient'}
        description={
          editingId
            ? 'Edit name, unit, expiry date, or minimum stock. Use Stock In / Out below to change quantity.'
            : 'Negative stock and negative minimum stock are blocked.'
        }
        className="mb-6"
      >
        <form onSubmit={handleSaveItem} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Input
              label="Ingredient name"
              type="text"
              required
              value={ingredientName}
              onChange={(e) => setIngredientName(e.target.value)}
              placeholder="e.g. Basmati Rice"
            />
            {!editingId && (
              <Input
                label="Starting quantity"
                type="number"
                min={0}
                step="0.001"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                placeholder="e.g. 50"
              />
            )}
            <Select
              label="Unit"
              value={unit}
              onChange={(e) => setUnit(e.target.value as InventoryUnit)}
              options={INVENTORY_UNIT_OPTIONS}
            />
            <Input
              label="Minimum stock"
              type="number"
              min={0}
              step="0.001"
              required
              value={minimumStock}
              onChange={(e) => setMinimumStock(e.target.value)}
              placeholder="e.g. 10"
            />
            <Input
              label="Expiry date (optional)"
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
            />
          </div>

          <Input
            label="Notes (optional)"
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g. Store in dry rack B"
          />

          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={saving}>
              {editingId ? 'Save changes' : 'Add ingredient'}
            </Button>
            {editingId && (
              <Button type="button" variant="outline" onClick={resetForm}>
                Cancel edit
              </Button>
            )}
          </div>
        </form>
      </Card>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant={filterMode === 'all' ? 'primary' : 'outline'}
          onClick={() => setFilterMode('all')}
        >
          All ({items.length})
        </Button>
        <Button
          size="sm"
          variant={filterMode === 'low' ? 'primary' : 'outline'}
          onClick={() => setFilterMode('low')}
        >
          Low stock ({lowStockItems.length})
        </Button>
        <Button
          size="sm"
          variant={filterMode === 'expiry' ? 'primary' : 'outline'}
          onClick={() => setFilterMode('expiry')}
        >
          Near / past expiry ({nearExpiryItems.length})
        </Button>
      </div>

      <div className="mb-6">
        <DataTableShell
          title="Current Stock"
          description="Separated by organisation via Supabase RLS. Stock Out cannot make quantity negative."
          columns={['Ingredient', 'Current / Min', 'Expiry', 'Alerts', 'Actions']}
          hasRows={!loading && visibleItems.length > 0}
          emptyTitle="No ingredients found"
          emptyDescription={
            filterMode === 'all'
              ? 'Add your first ingredient above to start tracking stock.'
              : 'No ingredients match this alert filter right now.'
          }
        >
          {visibleItems.map((item) => {
            const isLow = item.quantity <= item.minimum_stock;
            const expiry = getExpiryStatus(item.expiry_date);
            const isAdjusting = adjustingItemId === item.id;
            const isConfirming = confirmDeleteId === item.id;

            return (
              <tr key={item.id} className="align-top hover:bg-surface-base/60">
                <td className="px-3 py-3">
                  <p className="font-medium text-slate-900">{item.ingredient_name}</p>
                  {item.notes && (
                    <p className="mt-0.5 text-xs text-slate-500">{item.notes}</p>
                  )}
                  {isAdjusting && (
                    <form
                      onSubmit={(e) => void handleAdjustSubmit(e, item)}
                      className="mt-3 space-y-2 rounded-lg border border-brand-200 bg-brand-50/50 p-3"
                    >
                      <p className="text-xs font-semibold text-slate-900">
                        {adjustType === 'stock_in' ? 'Stock In (+)' : 'Stock Out (−)'} —{' '}
                        {item.ingredient_name}
                      </p>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <Input
                          label={`Quantity (${item.unit})`}
                          type="number"
                          min="0.001"
                          step="0.001"
                          max={adjustType === 'stock_out' ? item.quantity : undefined}
                          required
                          value={adjustQty}
                          onChange={(e) => setAdjustQty(e.target.value)}
                        />
                        <Input
                          label="Reason (optional)"
                          value={adjustReason}
                          onChange={(e) => setAdjustReason(e.target.value)}
                          placeholder={
                            adjustType === 'stock_in'
                              ? 'e.g. Supplier delivery'
                              : 'e.g. Used for lunch prep'
                          }
                        />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button type="submit" size="sm" loading={adjusting}>
                          Save {adjustType === 'stock_in' ? 'Stock In' : 'Stock Out'}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={adjusting}
                          onClick={() => setAdjustingItemId(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    </form>
                  )}
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-slate-800">
                  <p className="font-semibold">
                    {formatQuantity(item.quantity, item.unit)}
                  </p>
                  <p className="text-xs text-slate-500">
                    Min: {formatQuantity(item.minimum_stock, item.unit)}
                  </p>
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-700">
                  <p>{item.expiry_date ? formatShortDate(item.expiry_date) : '—'}</p>
                  {expiry.kind !== 'none' && (
                    <p
                      className={
                        expiry.kind === 'expired'
                          ? 'mt-0.5 font-semibold text-red-700'
                          : expiry.kind === 'near'
                            ? 'mt-0.5 font-semibold text-amber-800'
                            : 'mt-0.5 text-slate-500'
                      }
                    >
                      {expiry.label}
                    </p>
                  )}
                </td>
                <td className="px-3 py-3">
                  <div className="flex flex-wrap gap-1.5">
                    {isLow && <Badge tone="warning">Low stock</Badge>}
                    {expiry.kind === 'expired' && <Badge tone="danger">Expired</Badge>}
                    {expiry.kind === 'near' && <Badge tone="warning">Near expiry</Badge>}
                    {!isLow && expiry.kind !== 'expired' && expiry.kind !== 'near' && (
                      <Badge tone="success">OK</Badge>
                    )}
                  </div>
                </td>
                <td className="whitespace-nowrap px-3 py-3">
                  {isConfirming ? (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="danger"
                        loading={deletingId === item.id}
                        onClick={() => void handleDelete(item)}
                      >
                        Confirm
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={deletingId === item.id}
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => openAdjust(item, 'stock_in')}
                      >
                        <ArrowUpCircle className="h-3.5 w-3.5" />
                        In
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={item.quantity <= 0}
                        onClick={() => openAdjust(item, 'stock_out')}
                      >
                        <ArrowDownCircle className="h-3.5 w-3.5" />
                        Out
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => startEdit(item)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setConfirmDeleteId(item.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-red-700" />
                      </Button>
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </DataTableShell>
      </div>

      <DataTableShell
        title="Recent Stock In / Stock Out History"
        description="Audit ledger saved automatically by the database."
        columns={['Time', 'Ingredient', 'Move', 'Balance Change', 'By / Reason']}
        hasRows={!loading && movements.length > 0}
        emptyTitle="No stock movements yet"
        emptyDescription="Every opening stock, Stock In, and Stock Out entry appears here."
      >
        {movements.map((mv) => {
          const item = itemById.get(mv.item_id);
          const u = item?.unit ?? '';
          return (
            <tr key={mv.id} className="hover:bg-surface-base/60">
              <td className="whitespace-nowrap px-3 py-2.5 text-xs text-slate-600">
                {formatDateTimeDisplay(mv.moved_at)}
              </td>
              <td className="px-3 py-2.5 font-medium text-slate-900">
                {item?.ingredient_name ?? 'Deleted item'}
              </td>
              <td className="whitespace-nowrap px-3 py-2.5">
                <Badge tone={mv.movement_type === 'stock_in' ? 'success' : 'warning'}>
                  {mv.movement_type === 'stock_in' ? 'Stock In' : 'Stock Out'}
                </Badge>
              </td>
              <td className="whitespace-nowrap px-3 py-2.5 text-xs text-slate-700">
                {formatQuantity(mv.previous_quantity, u)} →{' '}
                <strong>{formatQuantity(mv.new_quantity, u)}</strong> (
                {mv.movement_type === 'stock_in' ? '+' : '−'}
                {formatQuantity(mv.quantity, u)})
              </td>
              <td className="px-3 py-2.5 text-xs text-slate-600">
                <p>{mv.actor_name || '—'}</p>
                {mv.reason && <p className="text-slate-500">{mv.reason}</p>}
              </td>
            </tr>
          );
        })}
      </DataTableShell>
    </AppShell>
  );
}
