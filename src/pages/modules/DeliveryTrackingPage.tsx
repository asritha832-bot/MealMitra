import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  PackageCheck,
  RefreshCw,
  Truck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  deliveryTrackingService,
  surplusRedistributionService,
} from '../../services';
import {
  DELIVERY_MAIN_STEPS,
  DELIVERY_STATUS_META,
} from '../../services/deliveryTrackingService';
import { formatWeightKg } from '../../config/prepWaste';
import { formatDateTimeDisplay } from '../../config/safetyRedistribution';
import type {
  DeliveryEventRecord,
  DeliveryStatus,
  DeliveryTrackRecord,
  SurplusListingRecord,
} from '../../types';
import { AppShell } from '../../components/layout/AppShell';
import { StatCard } from '../../components/data/StatCard';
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

type ActiveAction = {
  listingId: string;
  kind: 'collected' | 'delivered' | 'cancelled';
} | null;

export function DeliveryTrackingPage() {
  const { profile } = useAuth();
  const isOrgAdmin = profile?.role === 'org_admin';
  const isNgo = profile?.role === 'ngo_recipient';
  const isVerifiedNgo = isNgo && profile?.verification_status === 'verified';

  const [tracks, setTracks] = useState<DeliveryTrackRecord[]>([]);
  const [events, setEvents] = useState<DeliveryEventRecord[]>([]);
  const [listings, setListings] = useState<SurplusListingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<DeliveryStatus | ''>('');

  // Step action form state
  const [activeAction, setActiveAction] = useState<ActiveAction>(null);
  const [actionQty, setActionQty] = useState('');
  const [actionNote, setActionNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    if (isNgo && !isVerifiedNgo) {
      setTracks([]);
      setEvents([]);
      setListings([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    const [trackRes, eventRes, listingRes] = await Promise.all([
      deliveryTrackingService.listTracks(),
      deliveryTrackingService.listEvents(),
      surplusRedistributionService.listListings(),
    ]);

    const firstError = trackRes.error || eventRes.error || listingRes.error;
    if (firstError) {
      setError(firstError);
    } else {
      setTracks(trackRes.data ?? []);
      setEvents(eventRes.data ?? []);
      setListings(listingRes.data ?? []);
    }
    setLoading(false);
  }, [isNgo, isVerifiedNgo]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const listingById = useMemo(() => {
    const map = new Map<string, SurplusListingRecord>();
    for (const l of listings) map.set(l.id, l);
    return map;
  }, [listings]);

  const eventsByListing = useMemo(() => {
    const map = new Map<string, DeliveryEventRecord[]>();
    for (const ev of events) {
      const list = map.get(ev.listing_id) ?? [];
      list.push(ev);
      map.set(ev.listing_id, list);
    }
    return map;
  }, [events]);

  const filteredTracks = useMemo(() => {
    if (!statusFilter) return tracks;
    return tracks.filter((t) => t.current_status === statusFilter);
  }, [tracks, statusFilter]);

  const counts = useMemo(() => {
    return {
      active: tracks.filter((t) =>
        ['listed', 'accepted', 'collected'].includes(t.current_status)
      ).length,
      collected: tracks.filter((t) => t.current_status === 'collected').length,
      delivered: tracks.filter((t) => t.current_status === 'delivered').length,
      failed: tracks.filter((t) =>
        ['expired', 'cancelled'].includes(t.current_status)
      ).length,
    };
  }, [tracks]);

  const openAction = (
    track: DeliveryTrackRecord,
    kind: 'collected' | 'delivered' | 'cancelled'
  ) => {
    setError(null);
    setMessage(null);
    setActiveAction({ listingId: track.listing_id, kind });
    setActionNote('');
    if (kind === 'collected') {
      setActionQty(String(track.listed_quantity_kg));
    } else if (kind === 'delivered') {
      setActionQty(String(track.collected_quantity_kg ?? track.listed_quantity_kg));
    } else {
      setActionQty('');
    }
  };

  const handleActionSubmit = async (
    e: FormEvent,
    track: DeliveryTrackRecord
  ) => {
    e.preventDefault();
    if (!activeAction) return;
    setError(null);
    setMessage(null);

    if (activeAction.kind === 'cancelled') {
      if (actionNote.trim().length < 3) {
        setError('Please enter a short reason for cancelling.');
        return;
      }
      setSubmitting(true);
      const res = await deliveryTrackingService.cancelListing(
        track.listing_id,
        actionNote
      );
      setSubmitting(false);
      if (res.error) {
        setError(res.error);
        return;
      }
      setActiveAction(null);
      setMessage('Delivery marked as Cancelled.');
      await loadData();
      return;
    }

    const qty = Number(actionQty);
    const maxQty =
      activeAction.kind === 'delivered'
        ? track.collected_quantity_kg ?? track.listed_quantity_kg
        : track.listed_quantity_kg;

    if (actionQty.trim() === '' || Number.isNaN(qty) || qty <= 0) {
      setError('Quantity (kg) must be greater than 0.');
      return;
    }
    if (qty > maxQty) {
      setError(`Quantity cannot exceed ${formatWeightKg(maxQty)}.`);
      return;
    }
    if (actionNote.trim().length < 3) {
      setError('Please enter a short confirmation note.');
      return;
    }

    setSubmitting(true);
    const res =
      activeAction.kind === 'collected'
        ? await deliveryTrackingService.markCollected(
            track.listing_id,
            qty,
            actionNote
          )
        : await deliveryTrackingService.markDelivered(
            track.listing_id,
            qty,
            actionNote
          );
    setSubmitting(false);

    if (res.error) {
      setError(res.error);
      await loadData();
      return;
    }

    setActiveAction(null);
    setMessage(
      activeAction.kind === 'collected'
        ? `Confirmed Collected (${formatWeightKg(qty)}). The accepting NGO can now confirm Delivered.`
        : `Confirmed Delivered (${formatWeightKg(qty)}). Counted as redistributed food in Analytics.`
    );
    await loadData();
  };

  if (isNgo && !isVerifiedNgo) {
    return (
      <AppShell>
        <PageHeader
          title="Delivery Tracking"
          description="Track surplus pickups from listing to final delivery."
          badges={<Badge tone="warning">Verification required</Badge>}
        />
        <Alert tone="warning" title="Verified NGO required">
          Only verified NGOs can view and update their accepted surplus deliveries.
        </Alert>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <PageHeader
        title="Delivery Tracking"
        description="Track every surplus batch step by step: Listed → Accepted → Collected → Delivered (plus Rejected, Expired, and Cancelled). Steps cannot be skipped."
        badges={<Badge tone="success">Active</Badge>}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to="/modules/surplus-redistribution">
              <Button variant="secondary" size="sm">
                Surplus Redistribution
              </Button>
            </Link>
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
        <strong>Who updates each step:</strong> Verified NGOs click{' '}
        <strong>Accept / Reject</strong> in Surplus Redistribution. The source{' '}
        <strong>Organisation Admin</strong> confirms <strong>Collected</strong> (or{' '}
        <strong>Cancelled</strong> before collection). Only the accepting{' '}
        <strong>Verified NGO</strong> can confirm <strong>Delivered</strong>.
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
          label="In Progress"
          value={loading ? '…' : counts.active}
          hint="Listed, Accepted, or Collected"
          icon={<Clock className="h-4 w-4" />}
        />
        <StatCard
          label="Collected (In Transit)"
          value={loading ? '…' : counts.collected}
          hint="Waiting for NGO delivery confirmation"
          icon={<Truck className="h-4 w-4" />}
        />
        <StatCard
          label="Delivered"
          value={loading ? '…' : counts.delivered}
          hint="Counted in Analytics as redistributed"
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <StatCard
          label="Expired / Cancelled"
          value={loading ? '…' : counts.failed}
          hint="Not completed"
          icon={<XCircle className="h-4 w-4" />}
        />
      </div>

      <Card title="Filter deliveries" className="mb-6">
        <div className="flex flex-wrap items-end gap-4">
          <div className="w-full sm:w-56">
            <Select
              label="Current status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as DeliveryStatus | '')}
              options={[
                { value: '', label: 'All statuses' },
                { value: 'listed', label: 'Listed' },
                { value: 'accepted', label: 'Accepted' },
                { value: 'collected', label: 'Collected' },
                { value: 'delivered', label: 'Delivered' },
                { value: 'expired', label: 'Expired' },
                { value: 'cancelled', label: 'Cancelled' },
              ]}
            />
          </div>
          {statusFilter && (
            <Button variant="outline" onClick={() => setStatusFilter('')}>
              Clear filter
            </Button>
          )}
        </div>
      </Card>

      {!loading && filteredTracks.length === 0 ? (
        <Card>
          <EmptyState
            icon={<PackageCheck className="h-5 w-5" />}
            title="No deliveries to track yet"
            description="When a verified surplus batch is listed in Surplus Redistribution, its delivery timeline appears here automatically."
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {filteredTracks.map((track) => {
            const listing = listingById.get(track.listing_id);
            const timeline = eventsByListing.get(track.listing_id) ?? [];
            const statusMeta = DELIVERY_STATUS_META[track.current_status];
            const isMineAsNgo = isVerifiedNgo && track.recipient_id === profile?.id;

            const canMarkCollected =
              isOrgAdmin && track.current_status === 'accepted';
            const canMarkDelivered =
              isMineAsNgo && track.current_status === 'collected';
            const canCancel =
              isOrgAdmin &&
              (track.current_status === 'listed' ||
                track.current_status === 'accepted');

            const actionForThisCard =
              activeAction?.listingId === track.listing_id ? activeAction : null;

            const reachedIdx = DELIVERY_MAIN_STEPS.indexOf(track.current_status);

            return (
              <Card key={track.id}>
                <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-slate-900">
                        {listing?.item_name ?? 'Surplus batch'} —{' '}
                        {formatWeightKg(track.listed_quantity_kg)}
                      </h3>
                      <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      {listing?.organization_name
                        ? `Source: ${listing.organization_name}`
                        : 'Source kitchen'}
                      {track.recipient_name
                        ? ` · Recipient: ${track.recipient_name}`
                        : ' · No recipient yet'}
                      {listing?.collect_by_time
                        ? ` · Collect by: ${formatDateTimeDisplay(listing.collect_by_time)}`
                        : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {canMarkCollected && (
                      <Button
                        size="sm"
                        onClick={() => openAction(track, 'collected')}
                      >
                        <Truck className="h-3.5 w-3.5" />
                        Mark Collected
                      </Button>
                    )}
                    {canMarkDelivered && (
                      <Button
                        size="sm"
                        onClick={() => openAction(track, 'delivered')}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Confirm Delivered
                      </Button>
                    )}
                    {canCancel && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openAction(track, 'cancelled')}
                      >
                        <XCircle className="h-3.5 w-3.5 text-red-700" />
                        Cancel
                      </Button>
                    )}
                  </div>
                </div>

                {/* Progress bar for main 4 steps */}
                <div className="mb-4 grid grid-cols-4 gap-2">
                  {DELIVERY_MAIN_STEPS.map((step, idx) => {
                    const isDone =
                      reachedIdx !== -1 && idx <= reachedIdx;
                    const isTerminalFail =
                      track.current_status === 'expired' ||
                      track.current_status === 'cancelled';
                    return (
                      <div
                        key={step}
                        className={`rounded-md border px-2 py-1.5 text-center text-xs font-medium ${
                          isDone
                            ? 'border-brand-700 bg-brand-700 text-white'
                            : isTerminalFail && idx === 0
                              ? 'border-red-300 bg-red-50 text-red-800'
                              : 'border-surface-border bg-surface-base text-slate-500'
                        }`}
                      >
                        {DELIVERY_STATUS_META[step].label}
                      </div>
                    );
                  })}
                </div>

                {/* Inline action confirmation form */}
                {actionForThisCard && (
                  <form
                    onSubmit={(e) => void handleActionSubmit(e, track)}
                    className="mb-4 space-y-3 rounded-lg border border-brand-200 bg-brand-50/50 p-4"
                  >
                    <p className="text-sm font-semibold text-slate-900">
                      {actionForThisCard.kind === 'collected'
                        ? 'Confirm food handed over to NGO (Collected)'
                        : actionForThisCard.kind === 'delivered'
                          ? 'Confirm food received / delivered (Delivered)'
                          : 'Cancel this surplus delivery'}
                    </p>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {actionForThisCard.kind !== 'cancelled' && (
                        <Input
                          label={
                            actionForThisCard.kind === 'collected'
                              ? 'Collected quantity (kg)'
                              : 'Delivered quantity (kg)'
                          }
                          type="number"
                          min="0.001"
                          step="0.001"
                          max={
                            actionForThisCard.kind === 'delivered'
                              ? track.collected_quantity_kg ?? track.listed_quantity_kg
                              : track.listed_quantity_kg
                          }
                          required
                          value={actionQty}
                          onChange={(e) => setActionQty(e.target.value)}
                        />
                      )}
                      <Input
                        label={
                          actionForThisCard.kind === 'cancelled'
                            ? 'Cancellation reason'
                            : 'Confirmation note'
                        }
                        required
                        value={actionNote}
                        onChange={(e) => setActionNote(e.target.value)}
                        placeholder={
                          actionForThisCard.kind === 'collected'
                            ? 'e.g. Handed over to Ravi at Gate 2'
                            : actionForThisCard.kind === 'delivered'
                              ? 'e.g. Delivered safely to shelter kitchen'
                              : 'e.g. Container damaged before pickup'
                        }
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="submit"
                        size="sm"
                        variant={
                          actionForThisCard.kind === 'cancelled'
                            ? 'danger'
                            : 'primary'
                        }
                        loading={submitting}
                      >
                        {actionForThisCard.kind === 'cancelled'
                          ? 'Confirm cancel'
                          : 'Save confirmation'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={submitting}
                        onClick={() => setActiveAction(null)}
                      >
                        Close
                      </Button>
                    </div>
                  </form>
                )}

                {/* Event audit timeline */}
                <div className="border-t border-surface-border pt-3">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Recorded Step History
                  </p>
                  {timeline.length === 0 ? (
                    <p className="text-xs text-slate-500">No history events recorded yet.</p>
                  ) : (
                    <ul className="space-y-2 text-xs">
                      {timeline.map((ev) => {
                        const evMeta = DELIVERY_STATUS_META[ev.event_type];
                        return (
                          <li
                            key={ev.id}
                            className="flex flex-wrap items-start justify-between gap-2 rounded-md bg-surface-base/70 px-3 py-2"
                          >
                            <div className="space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Badge tone={evMeta.tone}>{evMeta.label}</Badge>
                                {ev.quantity_kg !== null && (
                                  <span className="font-medium text-slate-800">
                                    {formatWeightKg(ev.quantity_kg)}
                                  </span>
                                )}
                                {ev.recipient_name && (
                                  <span className="text-slate-600">
                                    · Recipient: {ev.recipient_name}
                                  </span>
                                )}
                              </div>
                              <p className="text-slate-700">
                                {ev.confirmation_note}
                              </p>
                              <p className="text-slate-500">
                                Confirmed by: {ev.actor_name || ev.actor_role}
                              </p>
                            </div>
                            <span className="whitespace-nowrap text-slate-500">
                              {formatDateTimeDisplay(ev.occurred_at)}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
