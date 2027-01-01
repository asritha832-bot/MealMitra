import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  HeartHandshake,
  RefreshCw,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  safetyVerificationService,
  surplusRedistributionService,
} from '../../services';
import { formatWeightKg } from '../../config/prepWaste';
import {
  LISTING_STATUS_META,
  formatCountdown,
  formatDateTimeDisplay,
  fromDateTimeLocalToIso,
  toDateTimeLocalValue,
} from '../../config/safetyRedistribution';
import type {
  SafetyVerificationRecord,
  SurplusListingRecord,
  SurplusListingResponseRecord,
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

export function SurplusRedistributionPage() {
  const { profile, organisation } = useAuth();
  const isOrgAdmin = profile?.role === 'org_admin';
  const isNgo = profile?.role === 'ngo_recipient';
  const isVerifiedNgo = isNgo && profile?.verification_status === 'verified';

  const [listings, setListings] = useState<SurplusListingRecord[]>([]);
  const [responses, setResponses] = useState<SurplusListingResponseRecord[]>([]);
  const [passedReviews, setPassedReviews] = useState<SafetyVerificationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Live clock for countdown timers
  const [nowMs, setNowMs] = useState(() => Date.now());
  const expirySyncRef = useRef(false);

  // Admin create listing form
  const [selectedSafetyId, setSelectedSafetyId] = useState('');
  const [itemName, setItemName] = useState('');
  const [quantityKg, setQuantityKg] = useState('');
  const [collectByLocal, setCollectByLocal] = useState('');
  const [pickupAddress, setPickupAddress] = useState(organisation?.address ?? '');
  const [pickupInstructions, setPickupInstructions] = useState('');
  const [saving, setSaving] = useState(false);

  // Action busy states
  const [busyListingId, setBusyListingId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    // Unverified NGOs must not fetch listings.
    if (isNgo && !isVerifiedNgo) {
      setListings([]);
      setResponses([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    const [listingRes, responseRes, safetyRes] = await Promise.all([
      surplusRedistributionService.listListings(),
      surplusRedistributionService.listResponses(),
      isOrgAdmin && organisation?.id
        ? safetyVerificationService.listByOrganisation(organisation.id)
        : Promise.resolve({ data: [] as SafetyVerificationRecord[], error: null }),
    ]);

    const firstError = listingRes.error || responseRes.error || safetyRes.error;
    if (firstError) {
      setError(firstError);
    } else {
      setListings(listingRes.data ?? []);
      setResponses(responseRes.data ?? []);
      setPassedReviews(
        (safetyRes.data ?? []).filter((r) => r.status === 'passed')
      );
    }
    setLoading(false);
  }, [isNgo, isVerifiedNgo, isOrgAdmin, organisation?.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!pickupAddress && organisation?.address) {
      setPickupAddress(organisation.address);
    }
  }, [pickupAddress, organisation?.address]);

  // 1-second live countdown ticker
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Automatically sync with server when a visible "available" listing passes collect-by time
  useEffect(() => {
    const hasOverdue = listings.some(
      (l) =>
        l.status === 'available' &&
        new Date(l.collect_by_time).getTime() <= nowMs
    );
    if (hasOverdue && !expirySyncRef.current) {
      expirySyncRef.current = true;
      void loadData().finally(() => {
        window.setTimeout(() => {
          expirySyncRef.current = false;
        }, 3000);
      });
    }
  }, [listings, nowMs, loadData]);

  const listedSafetyIds = useMemo(
    () => new Set(listings.map((l) => l.safety_check_id)),
    [listings]
  );

  // Only safety-PASSED reviews that are NOT yet listed and NOT already expired
  const availableToListReviews = useMemo(
    () => passedReviews.filter((r) => !listedSafetyIds.has(r.id)),
    [passedReviews, listedSafetyIds]
  );

  const selectedReview = useMemo(
    () => availableToListReviews.find((r) => r.id === selectedSafetyId) ?? null,
    [availableToListReviews, selectedSafetyId]
  );

  const applyReviewSelection = (safetyId: string) => {
    setError(null);
    setMessage(null);
    setSelectedSafetyId(safetyId);
    const rev = availableToListReviews.find((r) => r.id === safetyId);
    if (!rev) {
      setItemName('');
      setQuantityKg('');
      setCollectByLocal('');
      return;
    }
    setItemName(rev.item_name);
    setQuantityKg(String(rev.quantity_kg));
    setCollectByLocal(toDateTimeLocalValue(rev.collect_by_time));
    setPickupAddress(organisation?.address ?? '');
    setPickupInstructions('');
  };

  const handleCreateListing = async (e: FormEvent) => {
    e.preventDefault();
    if (!isOrgAdmin || !organisation?.id) return;
    setError(null);
    setMessage(null);

    if (!selectedReview) {
      setError('Please select a safety-passed unserved surplus batch.');
      return;
    }

    const qty = Number(quantityKg);
    if (quantityKg.trim() === '' || Number.isNaN(qty) || qty <= 0) {
      setError('Listing quantity must be greater than 0.');
      return;
    }
    if (qty > selectedReview.quantity_kg) {
      setError(
        `Listing quantity cannot exceed available verified surplus (${formatWeightKg(selectedReview.quantity_kg)}).`
      );
      return;
    }

    const collectIso = fromDateTimeLocalToIso(collectByLocal);
    if (!collectIso || new Date(collectIso).getTime() <= Date.now()) {
      setError('Collect-by time must be in the future.');
      return;
    }
    if (new Date(collectIso).getTime() > new Date(selectedReview.collect_by_time).getTime()) {
      setError(
        `Collect-by time cannot be later than the safety review limit (${formatDateTimeDisplay(selectedReview.collect_by_time)}).`
      );
      return;
    }

    setSaving(true);
    const res = await surplusRedistributionService.createListing({
      organization_id: organisation.id,
      waste_log_id: selectedReview.waste_log_id,
      safety_check_id: selectedReview.id,
      item_name: itemName,
      quantity_kg: qty,
      collect_by_time: collectIso,
      pickup_address: pickupAddress,
      pickup_instructions: pickupInstructions,
    });
    setSaving(false);

    if (res.error) {
      setError(res.error);
      return;
    }

    setMessage(`Listed "${itemName.trim()}" (${formatWeightKg(qty)}) for verified NGOs.`);
    setSelectedSafetyId('');
    setItemName('');
    setQuantityKg('');
    setCollectByLocal('');
    setPickupInstructions('');
    await loadData();
  };

  const handleAccept = async (listing: SurplusListingRecord) => {
    setError(null);
    setMessage(null);
    setBusyListingId(listing.id);
    const res = await surplusRedistributionService.acceptListing(listing.id);
    setBusyListingId(null);

    if (res.error) {
      setError(res.error);
      await loadData();
      return;
    }

    setMessage(
      `Accepted "${listing.item_name}" (${formatWeightKg(listing.quantity_kg)}) from ${listing.organization_name}. Collect before ${formatDateTimeDisplay(listing.collect_by_time)}.`
    );
    await loadData();
  };

  const handleRejectSubmit = async (listing: SurplusListingRecord) => {
    setError(null);
    setMessage(null);
    setBusyListingId(listing.id);
    const res = await surplusRedistributionService.rejectListing(
      listing.id,
      rejectReason
    );
    setBusyListingId(null);
    setRejectingId(null);
    setRejectReason('');

    if (res.error) {
      setError(res.error);
      await loadData();
      return;
    }

    setMessage(
      `Marked "${listing.item_name}" as rejected by your NGO. Other verified NGOs can still accept it.`
    );
    await loadData();
  };

  const handleDeleteListing = async (listing: SurplusListingRecord) => {
    setError(null);
    setMessage(null);
    setBusyListingId(listing.id);
    const res = await surplusRedistributionService.deleteUnacceptedListing(listing.id);
    setBusyListingId(null);
    setConfirmDeleteId(null);

    if (res.error) {
      setError(res.error);
      return;
    }
    setMessage(`Removed listing "${listing.item_name}".`);
    await loadData();
  };

  const myRejectedIds = useMemo(() => {
    const set = new Set<string>();
    if (!profile) return set;
    for (const r of responses) {
      if (r.ngo_id === profile.id && r.response === 'rejected') {
        set.add(r.listing_id);
      }
    }
    return set;
  }, [responses, profile]);

  const rejectionCountByListing = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of responses) {
      if (r.response === 'rejected') {
        map.set(r.listing_id, (map.get(r.listing_id) ?? 0) + 1);
      }
    }
    return map;
  }, [responses]);

  const getEffectiveStatus = (listing: SurplusListingRecord) => {
    if (
      listing.status === 'available' &&
      new Date(listing.collect_by_time).getTime() <= nowMs
    ) {
      return 'expired' as const;
    }
    return listing.status;
  };

  const counts = useMemo(() => {
    let available = 0;
    let accepted = 0;
    let expired = 0;
    for (const l of listings) {
      const s = getEffectiveStatus(l);
      if (s === 'available') available++;
      else if (s === 'accepted') accepted++;
      else expired++;
    }
    return { available, accepted, expired };
  }, [listings, nowMs]);

  // Block unverified NGOs clearly in UI (also enforced by Supabase RLS + RPC).
  if (isNgo && !isVerifiedNgo) {
    return (
      <AppShell>
        <PageHeader
          title="Surplus Redistribution"
          description="Only verified NGO / Recipient accounts can view, accept, or reject surplus food listings."
          badges={
            <Badge
              tone={profile?.verification_status === 'rejected' ? 'danger' : 'warning'}
            >
              {profile?.verification_status === 'rejected'
                ? 'Verification rejected'
                : 'Pending verification'}
            </Badge>
          }
        />

        <Alert
          tone={profile?.verification_status === 'rejected' ? 'danger' : 'warning'}
          title={
            profile?.verification_status === 'rejected'
              ? 'Account not approved for surplus listings'
              : 'Waiting for Platform Admin verification'
          }
        >
          {profile?.verification_status === 'rejected'
            ? 'Your NGO verification request was rejected. You cannot view or accept surplus food listings.'
            : 'Your account status is Pending verification. Once a Platform Admin verifies your NGO, available surplus listings will appear here automatically.'}
        </Alert>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <PageHeader
        title="Surplus Redistribution"
        description={
          isVerifiedNgo
            ? 'View safety-reviewed unserved surplus listings from kitchens. Accept or reject before the collect-by countdown reaches zero.'
            : 'Publish safety-passed unserved surplus food for verified NGOs and monitor who accepts each batch.'
        }
        badges={
          <>
            <Badge tone="success">Active</Badge>
            {isVerifiedNgo && <Badge tone="brand">Verified NGO</Badge>}
          </>
        }
        actions={
          <div className="flex flex-wrap gap-2">
            {isOrgAdmin && (
              <Link to="/modules/safety-verification">
                <Button variant="secondary" size="sm">
                  Safety Verification
                </Button>
              </Link>
            )}
            <Button
              variant="outline"
              size="sm"
              loading={loading}
              onClick={() => void loadData()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
          </div>
        }
      />

      <Alert tone="info" className="mb-5">
        Safety checklists are completed manually by each source kitchen admin.{' '}
        <strong>MealMitra does not prove that food is safe to eat.</strong> Two NGOs
        cannot accept the same listing, and expired listings are blocked on the server.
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

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Available Now"
          value={loading ? '…' : counts.available}
          hint="Open before collect-by time"
          icon={<HeartHandshake className="h-4 w-4" />}
        />
        <StatCard
          label={isVerifiedNgo ? 'Accepted by You' : 'Accepted by NGOs'}
          value={loading ? '…' : counts.accepted}
          hint="Locked to one verified NGO"
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <StatCard
          label="Expired"
          value={loading ? '…' : counts.expired}
          hint="Past collect-by time (blocked)"
          icon={<Clock className="h-4 w-4" />}
        />
      </div>

      {isOrgAdmin && (
        <Card
          title="List passed unserved surplus"
          description="Only batches that passed Safety Verification and have not been listed yet can be selected."
          className="mb-6"
        >
          {availableToListReviews.length === 0 ? (
            <EmptyState
              compact
              title="No passed surplus batches ready to list"
              description="Complete and pass a Safety Verification review first. Already-listed batches cannot be listed twice."
              action={
                <Link to="/modules/safety-verification">
                  <Button variant="secondary" size="sm">
                    Go to Safety Verification
                  </Button>
                </Link>
              }
            />
          ) : (
            <form onSubmit={handleCreateListing} className="space-y-4">
              <Select
                label="Safety-passed batch"
                value={selectedSafetyId}
                onChange={(e) => applyReviewSelection(e.target.value)}
                options={[
                  { value: '', label: 'Select a passed batch…' },
                  ...availableToListReviews.map((r) => ({
                    value: r.id,
                    label: `${r.item_name} — ${formatWeightKg(r.quantity_kg)} (collect by ${formatDateTimeDisplay(r.collect_by_time)})`,
                  })),
                ]}
              />

              <div className="grid gap-4 sm:grid-cols-3">
                <Input
                  label="Item name"
                  type="text"
                  required
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                />
                <Input
                  label="Quantity to list (kg)"
                  type="number"
                  min="0.001"
                  step="0.001"
                  max={selectedReview?.quantity_kg}
                  required
                  value={quantityKg}
                  onChange={(e) => setQuantityKg(e.target.value)}
                  hint={
                    selectedReview
                      ? `Max available: ${formatWeightKg(selectedReview.quantity_kg)}`
                      : 'Cannot exceed reviewed surplus.'
                  }
                />
                <Input
                  label="Collect-by time"
                  type="datetime-local"
                  required
                  value={collectByLocal}
                  onChange={(e) => setCollectByLocal(e.target.value)}
                  hint={
                    selectedReview
                      ? `Must be on or before ${formatDateTimeDisplay(selectedReview.collect_by_time)}`
                      : undefined
                  }
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Pickup address"
                  type="text"
                  value={pickupAddress}
                  onChange={(e) => setPickupAddress(e.target.value)}
                  placeholder="Kitchen gate / block address"
                />
                <Input
                  label="Pickup instructions (optional)"
                  type="text"
                  value={pickupInstructions}
                  onChange={(e) => setPickupInstructions(e.target.value)}
                  placeholder="e.g. Bring insulated containers, call gate security"
                />
              </div>

              <Button type="submit" loading={saving}>
                Publish surplus listing
              </Button>
            </form>
          )}
        </Card>
      )}

      {isVerifiedNgo ? (
        <div className="space-y-4">
          <h2 className="text-base font-semibold text-slate-900">
            Surplus Listings for Verified NGOs
          </h2>
          {!loading && listings.length === 0 ? (
            <Card>
              <EmptyState
                compact
                title="No surplus listings right now"
                description="When kitchens publish safety-passed unserved surplus, it will appear here with a live countdown."
              />
            </Card>
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {listings.map((listing) => {
                const effectiveStatus = getEffectiveStatus(listing);
                const statusMeta = LISTING_STATUS_META[effectiveStatus];
                const countdown = formatCountdown(listing.collect_by_time, nowMs);
                const isMine = listing.accepted_by === profile?.id;
                const rejectedByMe = myRejectedIds.has(listing.id);
                const busy = busyListingId === listing.id;
                const showRejectBox = rejectingId === listing.id;

                return (
                  <Card key={listing.id}>
                    <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-semibold text-slate-900">
                          {listing.item_name} — {formatWeightKg(listing.quantity_kg)}
                        </h3>
                        <p className="text-xs text-slate-600">
                          {listing.organization_name || 'Source kitchen'}
                          {listing.pickup_address ? ` · ${listing.pickup_address}` : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <Badge tone={statusMeta.tone}>
                          {isMine ? 'Accepted by you' : statusMeta.label}
                        </Badge>
                        {rejectedByMe && effectiveStatus === 'available' && (
                          <Badge tone="warning">Rejected by you</Badge>
                        )}
                      </div>
                    </div>

                    <div className="mb-4 rounded-lg border border-surface-border bg-surface-base/70 p-3 text-xs text-slate-700 space-y-1">
                      <p>
                        <strong>Prepared:</strong>{' '}
                        {formatDateTimeDisplay(listing.prepared_time)}
                      </p>
                      <p>
                        <strong>Storage:</strong> {listing.storage_details}
                      </p>
                      <p>
                        <strong>Reviewed by:</strong> {listing.reviewer_name}
                      </p>
                      <p>
                        <strong>Collect by:</strong>{' '}
                        {formatDateTimeDisplay(listing.collect_by_time)}
                      </p>
                      {listing.pickup_instructions && (
                        <p>
                          <strong>Pickup note:</strong> {listing.pickup_instructions}
                        </p>
                      )}
                      {effectiveStatus === 'available' && (
                        <p className="pt-1 font-semibold text-brand-800">
                          <Clock className="mr-1 inline h-3.5 w-3.5" />
                          Countdown: {countdown.label}
                        </p>
                      )}
                      {effectiveStatus === 'expired' && (
                        <p className="pt-1 font-semibold text-red-700">
                          Expired — acceptance blocked by server.
                        </p>
                      )}
                    </div>

                    {effectiveStatus === 'available' && (
                      <div className="space-y-3">
                        {showRejectBox ? (
                          <div className="space-y-2 rounded-lg border border-surface-border p-3">
                            <Input
                              label="Rejection reason (optional)"
                              value={rejectReason}
                              onChange={(e) => setRejectReason(e.target.value)}
                              placeholder="e.g. No pickup vehicle available"
                            />
                            <div className="flex flex-wrap gap-2">
                              <Button
                                size="sm"
                                variant="danger"
                                loading={busy}
                                onClick={() => void handleRejectSubmit(listing)}
                              >
                                Confirm reject
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() => {
                                  setRejectingId(null);
                                  setRejectReason('');
                                }}
                              >
                                Cancel
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-wrap gap-2">
                            <Button
                              size="sm"
                              loading={busy}
                              disabled={countdown.expired}
                              onClick={() => void handleAccept(listing)}
                            >
                              <CheckCircle2 className="h-4 w-4" />
                              Accept food
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy || rejectedByMe}
                              onClick={() => {
                                setRejectingId(listing.id);
                                setRejectReason('');
                              }}
                            >
                              <XCircle className="h-4 w-4" />
                              {rejectedByMe ? 'Rejected' : 'Reject'}
                            </Button>
                          </div>
                        )}
                      </div>
                    )}

                    {isMine && listing.accepted_at && (
                      <p className="text-xs font-medium text-emerald-800">
                        You accepted this batch on{' '}
                        {formatDateTimeDisplay(listing.accepted_at)}.
                      </p>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <DataTableShell
          title="Surplus Redistribution Listings"
          description="Live status, countdown timer, and accepting verified NGO details."
          columns={[
            'Item / Quantity',
            'Collect By / Countdown',
            'Status',
            'Accepted By (NGO)',
            'Actions',
          ]}
          hasRows={!loading && listings.length > 0}
          emptyTitle="No surplus listings published yet"
          emptyDescription="Publish a safety-passed unserved surplus batch using the form above."
        >
          {listings.map((listing) => {
            const effectiveStatus = getEffectiveStatus(listing);
            const statusMeta = LISTING_STATUS_META[effectiveStatus];
            const countdown = formatCountdown(listing.collect_by_time, nowMs);
            const rejects = rejectionCountByListing.get(listing.id) ?? 0;
            const isConfirming = confirmDeleteId === listing.id;
            const busy = busyListingId === listing.id;

            return (
              <tr key={listing.id} className="align-top hover:bg-surface-base/60">
                <td className="px-3 py-3">
                  <p className="font-medium text-slate-900">{listing.item_name}</p>
                  <p className="text-xs text-slate-600">
                    {formatWeightKg(listing.quantity_kg)}
                    {listing.organization_name ? ` · ${listing.organization_name}` : ''}
                  </p>
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-700">
                  <p>{formatDateTimeDisplay(listing.collect_by_time)}</p>
                  {effectiveStatus === 'available' ? (
                    <p className="mt-1 font-semibold text-brand-800">
                      {countdown.label}
                    </p>
                  ) : effectiveStatus === 'expired' ? (
                    <p className="mt-1 font-semibold text-red-700">Expired</p>
                  ) : (
                    <p className="mt-1 text-slate-500">Closed (accepted)</p>
                  )}
                </td>
                <td className="whitespace-nowrap px-3 py-3">
                  <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                  {rejects > 0 && (
                    <p className="mt-1 text-xs text-slate-500">
                      {rejects} NGO rejection(s)
                    </p>
                  )}
                </td>
                <td className="px-3 py-3 text-xs text-slate-700">
                  {effectiveStatus === 'accepted' ? (
                    <div className="space-y-0.5">
                      <p className="font-semibold text-slate-900">
                        {listing.accepted_by_ngo_name}
                      </p>
                      {listing.accepted_by_contact_name && (
                        <p>{listing.accepted_by_contact_name}</p>
                      )}
                      {listing.accepted_by_email && (
                        <p className="text-slate-500">{listing.accepted_by_email}</p>
                      )}
                      {listing.accepted_by_phone && (
                        <p className="text-slate-500">{listing.accepted_by_phone}</p>
                      )}
                      {listing.accepted_at && (
                        <p className="text-slate-400">
                          {formatDateTimeDisplay(listing.accepted_at)}
                        </p>
                      )}
                    </div>
                  ) : (
                    <span className="text-slate-400">—</span>
                  )}
                </td>
                <td className="whitespace-nowrap px-3 py-3">
                  {isOrgAdmin && effectiveStatus !== 'accepted' ? (
                    isConfirming ? (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="danger"
                          loading={busy}
                          onClick={() => void handleDeleteListing(listing)}
                        >
                          Confirm
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setConfirmDeleteId(listing.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-red-700" />
                        Remove
                      </Button>
                    )
                  ) : (
                    <span className="text-xs text-slate-500">
                      {effectiveStatus === 'accepted' ? 'Locked' : 'View only'}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </DataTableShell>
      )}
    </AppShell>
  );
}
