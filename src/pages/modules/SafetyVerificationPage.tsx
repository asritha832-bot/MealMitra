import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Pencil, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  foodPreparationService,
  safetyVerificationService,
  surplusRedistributionService,
  wasteManagementService,
} from '../../services';
import { formatShortDate, getMealLabel } from '../../config/meals';
import { formatWeightKg } from '../../config/prepWaste';
import {
  EMPTY_CHECKLIST,
  SAFETY_CHECKLIST_ITEMS,
  areAllChecklistItemsChecked,
  buildPrepDateTimeLocal,
  defaultCollectByLocalValue,
  formatDateTimeDisplay,
  fromDateTimeLocalToIso,
  toDateTimeLocalValue,
} from '../../config/safetyRedistribution';
import type {
  FoodPreparationRecord,
  SafetyChecklist,
  SafetyStatus,
  SafetyVerificationRecord,
  SurplusListingRecord,
  WasteLogRecord,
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
  Textarea,
} from '../../components/ui';

export function SafetyVerificationPage() {
  const { profile, organisation } = useAuth();
  const isOrgAdmin = profile?.role === 'org_admin';
  const isNgo = profile?.role === 'ngo_recipient';

  const [surplusLogs, setSurplusLogs] = useState<WasteLogRecord[]>([]);
  const [preps, setPreps] = useState<FoodPreparationRecord[]>([]);
  const [reviews, setReviews] = useState<SafetyVerificationRecord[]>([]);
  const [listings, setListings] = useState<SurplusListingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Form state (Org Admin only)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [wasteLogId, setWasteLogId] = useState('');
  const [itemName, setItemName] = useState('');
  const [quantityKg, setQuantityKg] = useState('');
  const [preparedTimeLocal, setPreparedTimeLocal] = useState('');
  const [storageDetails, setStorageDetails] = useState('');
  const [checklist, setChecklist] = useState<SafetyChecklist>({ ...EMPTY_CHECKLIST });
  const [status, setStatus] = useState<SafetyStatus>('passed');
  const [reviewerName, setReviewerName] = useState(profile?.full_name ?? '');
  const [collectByLocal, setCollectByLocal] = useState(defaultCollectByLocalValue(2));
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (isNgo || !organisation?.id) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    const [wasteRes, prepRes, reviewRes, listingRes] = await Promise.all([
      wasteManagementService.listByOrganisation(organisation.id, {
        wasteType: 'unserved_surplus',
      }),
      foodPreparationService.listByOrganisation(organisation.id),
      safetyVerificationService.listByOrganisation(organisation.id),
      surplusRedistributionService.listListings(),
    ]);

    const firstError =
      wasteRes.error || prepRes.error || reviewRes.error || listingRes.error;
    if (firstError) {
      setError(firstError);
    } else {
      // Extra client-side safety guard: keep strictly unserved_surplus only.
      setSurplusLogs(
        (wasteRes.data ?? []).filter((w) => w.waste_type === 'unserved_surplus')
      );
      setPreps(prepRes.data ?? []);
      setReviews(reviewRes.data ?? []);
      setListings(listingRes.data ?? []);
    }
    setLoading(false);
  }, [isNgo, organisation?.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!editingId && !reviewerName && profile?.full_name) {
      setReviewerName(profile.full_name);
    }
  }, [editingId, reviewerName, profile?.full_name]);

  const prepById = useMemo(() => {
    const map = new Map<string, FoodPreparationRecord>();
    for (const p of preps) map.set(p.id, p);
    return map;
  }, [preps]);

  const wasteById = useMemo(() => {
    const map = new Map<string, WasteLogRecord>();
    for (const w of surplusLogs) map.set(w.id, w);
    return map;
  }, [surplusLogs]);

  const reviewByWasteId = useMemo(() => {
    const map = new Map<string, SafetyVerificationRecord>();
    for (const r of reviews) map.set(r.waste_log_id, r);
    return map;
  }, [reviews]);

  const listedSafetyIds = useMemo(
    () => new Set(listings.map((l) => l.safety_check_id)),
    [listings]
  );

  const selectedWaste = wasteLogId ? wasteById.get(wasteLogId) ?? null : null;
  const allChecked = areAllChecklistItemsChecked(checklist);
  const checkedCount = SAFETY_CHECKLIST_ITEMS.filter((i) => checklist[i.key]).length;

  const resetForm = () => {
    setEditingId(null);
    setWasteLogId('');
    setItemName('');
    setQuantityKg('');
    setPreparedTimeLocal('');
    setStorageDetails('');
    setChecklist({ ...EMPTY_CHECKLIST });
    setStatus('passed');
    setReviewerName(profile?.full_name ?? '');
    setCollectByLocal(defaultCollectByLocalValue(2));
    setNotes('');
  };

  const applyWasteSelection = (nextWasteId: string) => {
    setError(null);
    setMessage(null);
    setWasteLogId(nextWasteId);

    if (!nextWasteId) {
      resetForm();
      return;
    }

    const existing = reviewByWasteId.get(nextWasteId);
    if (existing) {
      startEdit(existing);
      setMessage(
        'This unserved surplus batch already has a safety review. Editing updates the existing review.'
      );
      return;
    }

    const waste = wasteById.get(nextWasteId);
    if (!waste) return;

    const linkedPrep = waste.preparation_id
      ? prepById.get(waste.preparation_id)
      : undefined;

    setEditingId(null);
    setItemName(waste.item_name || linkedPrep?.item_name || '');
    setQuantityKg(String(waste.weight_kg));
    setPreparedTimeLocal(
      linkedPrep
        ? buildPrepDateTimeLocal(linkedPrep.prep_date, linkedPrep.prep_time)
        : buildPrepDateTimeLocal(waste.waste_date, '12:00')
    );
    setStorageDetails('');
    setChecklist({ ...EMPTY_CHECKLIST });
    setStatus('failed');
    setReviewerName(profile?.full_name ?? '');
    setCollectByLocal(defaultCollectByLocalValue(2));
    setNotes('');
  };

  const startEdit = (review: SafetyVerificationRecord) => {
    setError(null);
    setMessage(null);
    setConfirmDeleteId(null);
    setEditingId(review.id);
    setWasteLogId(review.waste_log_id);
    setItemName(review.item_name);
    setQuantityKg(String(review.quantity_kg));
    setPreparedTimeLocal(toDateTimeLocalValue(review.prepared_time));
    setStorageDetails(review.storage_details);
    setChecklist({ ...review.checklist });
    setStatus(review.status);
    setReviewerName(review.reviewer_name);
    setCollectByLocal(toDateTimeLocalValue(review.collect_by_time));
    setNotes(review.notes);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const toggleChecklistItem = (key: keyof SafetyChecklist) => {
    setChecklist((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (!areAllChecklistItemsChecked(next) && status === 'passed') {
        setStatus('failed');
      }
      return next;
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!organisation?.id || !isOrgAdmin) return;
    setError(null);
    setMessage(null);

    if (!wasteLogId || !selectedWaste) {
      setError('Please select an unserved surplus batch to review.');
      return;
    }
    if (selectedWaste.waste_type !== 'unserved_surplus') {
      setError('Only unserved surplus can be reviewed. Plate and kitchen waste are blocked.');
      return;
    }
    if (itemName.trim().length < 2) {
      setError('Please enter the item name.');
      return;
    }

    const qty = Number(quantityKg);
    if (quantityKg.trim() === '' || Number.isNaN(qty) || qty <= 0) {
      setError('Quantity (kg) must be greater than 0.');
      return;
    }
    if (qty > selectedWaste.weight_kg) {
      setError(
        `Quantity cannot exceed the available unserved surplus (${formatWeightKg(selectedWaste.weight_kg)}).`
      );
      return;
    }

    const preparedIso = fromDateTimeLocalToIso(preparedTimeLocal);
    const collectByIso = fromDateTimeLocalToIso(collectByLocal);
    if (!preparedIso) {
      setError('Please enter the prepared time.');
      return;
    }
    if (!collectByIso) {
      setError('Please enter the collect-by time.');
      return;
    }
    if (storageDetails.trim().length < 3) {
      setError('Please describe how the food was stored.');
      return;
    }
    if (reviewerName.trim().length < 2) {
      setError('Please enter the reviewer name.');
      return;
    }

    if (status === 'passed') {
      if (!allChecked) {
        setError(
          'All safety checklist items must be checked before marking food as Passed.'
        );
        return;
      }
      if (new Date(collectByIso).getTime() <= Date.now()) {
        setError('Collect-by time must be in the future when marking food as Passed.');
        return;
      }
    }

    setSaving(true);
    if (editingId) {
      const res = await safetyVerificationService.update(editingId, {
        item_name: itemName,
        quantity_kg: qty,
        prepared_time: preparedIso,
        storage_details: storageDetails,
        checklist,
        status,
        reviewer_name: reviewerName,
        collect_by_time: collectByIso,
        notes,
      });
      setSaving(false);
      if (res.error) {
        setError(res.error);
        return;
      }
      setMessage(`Updated safety review for "${itemName.trim()}" (${status.toUpperCase()}).`);
    } else {
      const res = await safetyVerificationService.create({
        organization_id: organisation.id,
        waste_log_id: wasteLogId,
        item_name: itemName,
        quantity_kg: qty,
        prepared_time: preparedIso,
        storage_details: storageDetails,
        checklist,
        status,
        reviewer_name: reviewerName,
        collect_by_time: collectByIso,
        notes,
      });
      setSaving(false);
      if (res.error) {
        setError(res.error);
        return;
      }
      setMessage(
        status === 'passed'
          ? `Saved manual review as PASSED for "${itemName.trim()}". You can now list it in Surplus Redistribution.`
          : `Saved manual review as FAILED (not eligible) for "${itemName.trim()}".`
      );
    }

    resetForm();
    await loadData();
  };

  const handleDelete = async (review: SafetyVerificationRecord) => {
    setError(null);
    setMessage(null);
    setDeletingId(review.id);
    const res = await safetyVerificationService.remove(review.id);
    setDeletingId(null);
    setConfirmDeleteId(null);
    if (res.error) {
      setError(res.error);
      return;
    }
    if (editingId === review.id) resetForm();
    setMessage(`Deleted safety review for "${review.item_name}".`);
    await loadData();
  };

  const stats = useMemo(() => {
    const unreviewed = surplusLogs.filter((w) => !reviewByWasteId.has(w.id)).length;
    const passed = reviews.filter((r) => r.status === 'passed').length;
    const failed = reviews.filter((r) => r.status === 'failed').length;
    return { unreviewed, passed, failed };
  }, [surplusLogs, reviews, reviewByWasteId]);

  const surplusOptions = useMemo(() => {
    return [
      { value: '', label: 'Select an unserved surplus batch…' },
      ...surplusLogs.map((w) => {
        const reviewed = reviewByWasteId.has(w.id);
        return {
          value: w.id,
          label: `${formatShortDate(w.waste_date)} · ${getMealLabel(w.meal_type)} · ${
            w.item_name || 'Unserved surplus'
          } — ${formatWeightKg(w.weight_kg)}${reviewed ? ' [reviewed]' : ''}`,
        };
      }),
    ];
  }, [surplusLogs, reviewByWasteId]);

  // NGO view: manual safety checks are completed by the source kitchen admin.
  if (isNgo) {
    return (
      <AppShell>
        <PageHeader
          title="Safety Verification"
          description="Source kitchen admins complete a manual checklist before listing unserved surplus food."
          badges={<Badge tone="success">Active</Badge>}
          actions={
            <Link to="/modules/surplus-redistribution">
              <Button size="sm">Open Surplus Redistribution</Button>
            </Link>
          }
        />

        <Alert tone="warning" title="Important food safety notice" className="mb-6">
          MealMitra records a kitchen admin&apos;s manual checklist only. This app{' '}
          <strong>does not test food or prove that food is safe to eat</strong>.
          Always inspect food condition and packaging on pickup before distributing.
        </Alert>

        <Card>
          <EmptyState
            icon={<ShieldCheck className="h-5 w-5" />}
            title="Safety reviews are completed by Organisation Admins"
            description={
              profile?.verification_status === 'verified'
                ? 'Your NGO is verified. Visit Surplus Redistribution to see safety-reviewed unserved surplus listings and their storage details.'
                : 'Your NGO account must be verified by a Platform Admin before you can view surplus listings.'
            }
            action={
              <Link to="/modules/surplus-redistribution">
                <Button>Go to Surplus Redistribution</Button>
              </Link>
            }
          />
        </Card>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <PageHeader
        title="Safety Verification"
        description="Manually review unserved surplus food before listing it for redistribution. Plate waste and kitchen waste are never allowed."
        badges={
          <>
            <Badge tone="success">Active</Badge>
            <Badge tone="brand">{isOrgAdmin ? 'Admin Review' : 'Read Only'}</Badge>
          </>
        }
        actions={
          <Link to="/modules/surplus-redistribution">
            <Button variant="secondary" size="sm">
              Go to Surplus Redistribution
            </Button>
          </Link>
        }
      />

      <Alert tone="warning" title="Important safety disclaimer" className="mb-5">
        This checklist only records your manual review.{' '}
        <strong>MealMitra does not test food or prove that food is safe to eat.</strong>{' '}
        Follow local food safety rules before offering food for redistribution.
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

      {!organisation ? (
        <Card>
          <EmptyState
            title="Organisation review workspace"
            description="Platform Admins manage NGO verification from the Platform Admin Dashboard. Kitchen Safety Verification reviews are created by each Organisation Admin inside their own organisation."
          />
        </Card>
      ) : (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-3">
            <StatCard
              label="Waiting for Review"
              value={loading ? '…' : stats.unreviewed}
              hint="Unserved surplus batches not yet reviewed"
              icon={<ShieldAlert className="h-4 w-4" />}
            />
            <StatCard
              label="Passed (Eligible)"
              value={loading ? '…' : stats.passed}
              hint="Eligible to list in Surplus Redistribution"
              icon={<CheckCircle2 className="h-4 w-4" />}
            />
            <StatCard
              label="Failed (Not Eligible)"
              value={loading ? '…' : stats.failed}
              hint="Blocked from redistribution"
              icon={<ShieldCheck className="h-4 w-4" />}
            />
          </div>

          {isOrgAdmin && (
            <Card
              title={editingId ? 'Edit safety review' : 'Review unserved surplus'}
              description="Only unserved surplus records from Waste Management appear here. Never plate waste or kitchen waste."
              className="mb-6"
            >
              {surplusLogs.length === 0 ? (
                <EmptyState
                  compact
                  title="No unserved surplus batches recorded yet"
                  description="Record an Unserved surplus batch in Waste Management first, then come back here to complete the safety checklist."
                  action={
                    <Link to="/modules/waste-management">
                      <Button variant="secondary" size="sm">
                        Go to Waste Management
                      </Button>
                    </Link>
                  }
                />
              ) : (
                <form onSubmit={handleSubmit} className="space-y-5">
                  <Select
                    label="Unserved surplus batch"
                    value={wasteLogId}
                    disabled={Boolean(editingId)}
                    onChange={(e) => applyWasteSelection(e.target.value)}
                    options={surplusOptions}
                    hint="Only waste records marked 'Unserved surplus' are allowed."
                  />

                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <Input
                      label="Item name"
                      type="text"
                      required
                      value={itemName}
                      onChange={(e) => setItemName(e.target.value)}
                      placeholder="e.g. Dal Tadka"
                    />
                    <Input
                      label="Quantity (kg)"
                      type="number"
                      min="0.001"
                      step="0.001"
                      max={selectedWaste?.weight_kg}
                      required
                      value={quantityKg}
                      onChange={(e) => setQuantityKg(e.target.value)}
                      hint={
                        selectedWaste
                          ? `Max available: ${formatWeightKg(selectedWaste.weight_kg)}`
                          : 'Select a surplus batch first.'
                      }
                    />
                    <Input
                      label="Prepared time"
                      type="datetime-local"
                      required
                      value={preparedTimeLocal}
                      onChange={(e) => setPreparedTimeLocal(e.target.value)}
                    />
                    <Input
                      label="Collect-by time"
                      type="datetime-local"
                      required
                      value={collectByLocal}
                      onChange={(e) => setCollectByLocal(e.target.value)}
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Input
                      label="Storage details"
                      type="text"
                      required
                      value={storageDetails}
                      onChange={(e) => setStorageDetails(e.target.value)}
                      placeholder="e.g. Covered stainless vessel in hot box"
                    />
                    <Input
                      label="Reviewer name"
                      type="text"
                      required
                      value={reviewerName}
                      onChange={(e) => setReviewerName(e.target.value)}
                      placeholder="Full name of admin reviewing this batch"
                    />
                  </div>

                  <fieldset className="space-y-2.5 rounded-lg border border-surface-border bg-surface-base/60 p-4">
                    <legend className="px-1 text-sm font-semibold text-slate-900">
                      Manual safety checklist ({checkedCount}/{SAFETY_CHECKLIST_ITEMS.length})
                    </legend>
                    <p className="text-xs text-slate-600">
                      All 6 items must be checked to mark a batch as <strong>Passed</strong>.
                    </p>
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {SAFETY_CHECKLIST_ITEMS.map((item) => (
                        <label
                          key={item.key}
                          className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-surface-border bg-white p-3 hover:bg-brand-50/40"
                        >
                          <input
                            type="checkbox"
                            checked={checklist[item.key]}
                            onChange={() => toggleChecklistItem(item.key)}
                            className="mt-0.5 h-4 w-4 rounded border-surface-border text-brand-700 focus:ring-brand-600"
                          />
                          <div className="text-xs">
                            <p className="font-semibold text-slate-900">{item.label}</p>
                            <p className="mt-0.5 text-slate-600">{item.description}</p>
                          </div>
                        </label>
                      ))}
                    </div>
                  </fieldset>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <Select
                      label="Review result"
                      value={status}
                      onChange={(e) => setStatus(e.target.value as SafetyStatus)}
                      options={[
                        {
                          value: 'failed',
                          label: 'Failed — Not eligible to list',
                        },
                        {
                          value: 'passed',
                          label: 'Passed — Eligible for redistribution',
                        },
                      ]}
                      hint={
                        allChecked
                          ? 'All checklist items are checked. You can mark this batch as Passed.'
                          : 'Unchecked items exist — only Failed can be saved until all 6 are checked.'
                      }
                    />
                    <Input
                      label="Notes (optional)"
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="e.g. Checked seal and temperature before shift end"
                    />
                  </div>

                  {status === 'passed' && !allChecked && (
                    <Alert tone="warning">
                      Please check all 6 safety checklist items before saving as Passed,
                      or switch Review result to Failed.
                    </Alert>
                  )}

                  <Textarea
                    label="Manual confirmation note"
                    rows={2}
                    readOnly
                    value="I understand this form records my manual checklist only. MealMitra does not test food or guarantee food safety."
                  />

                  <div className="flex flex-wrap gap-2">
                    <Button type="submit" loading={saving}>
                      {editingId ? 'Save review changes' : 'Save safety review'}
                    </Button>
                    {editingId && (
                      <Button type="button" variant="outline" onClick={resetForm}>
                        Cancel edit
                      </Button>
                    )}
                  </div>
                </form>
              )}
            </Card>
          )}

          <DataTableShell
            title="Saved Safety Reviews"
            description="Only Passed batches can be listed in Surplus Redistribution. Once listed, a review is locked."
            columns={['Item / Quantity', 'Times', 'Storage / Reviewer', 'Result', 'Actions']}
            hasRows={!loading && reviews.length > 0}
            emptyTitle="No safety reviews recorded yet"
            emptyDescription="Complete a review above for an unserved surplus batch."
          >
            {reviews.map((review) => {
              const isListed = listedSafetyIds.has(review.id);
              const count = SAFETY_CHECKLIST_ITEMS.filter(
                (i) => review.checklist[i.key]
              ).length;
              const isConfirming = confirmDeleteId === review.id;
              const isDeleting = deletingId === review.id;

              return (
                <tr key={review.id} className="align-top hover:bg-surface-base/60">
                  <td className="px-3 py-3">
                    <p className="font-medium text-slate-900">{review.item_name}</p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {formatWeightKg(review.quantity_kg)} · Checklist {count}/
                      {SAFETY_CHECKLIST_ITEMS.length}
                    </p>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-700">
                    <p>Prepared: {formatDateTimeDisplay(review.prepared_time)}</p>
                    <p className="mt-1 font-medium text-slate-900">
                      Collect by: {formatDateTimeDisplay(review.collect_by_time)}
                    </p>
                  </td>
                  <td className="px-3 py-3 text-xs text-slate-700">
                    <p>{review.storage_details}</p>
                    <p className="mt-1 text-slate-500">
                      Reviewer: {review.reviewer_name}
                    </p>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    <div className="flex flex-col items-start gap-1">
                      <Badge tone={review.status === 'passed' ? 'success' : 'danger'}>
                        {review.status === 'passed' ? 'Passed' : 'Failed'}
                      </Badge>
                      {isListed && <Badge tone="brand">Listed</Badge>}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">
                    {!isOrgAdmin ? (
                      <span className="text-xs text-slate-500">View only</span>
                    ) : isListed ? (
                      <Link to="/modules/surplus-redistribution">
                        <Button size="sm" variant="outline">
                          View listing
                        </Button>
                      </Link>
                    ) : isConfirming ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          size="sm"
                          variant="danger"
                          loading={isDeleting}
                          onClick={() => void handleDelete(review)}
                        >
                          Confirm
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
                        {review.status === 'passed' && (
                          <Link to="/modules/surplus-redistribution">
                            <Button size="sm" variant="secondary">
                              List food
                            </Button>
                          </Link>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => startEdit(review)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setConfirmDeleteId(review.id)}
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
        </>
      )}
    </AppShell>
  );
}
