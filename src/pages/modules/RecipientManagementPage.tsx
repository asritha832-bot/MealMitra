import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  platformAdminService,
  recipientManagementService,
  surplusRedistributionService,
} from '../../services';
import {
  FOOD_TYPE_OPTIONS,
  evaluateRecipientSuitability,
  getFoodTypeLabel,
} from '../../services/recipientManagementService';
import { formatTimeDisplay, formatWeightKg } from '../../config/prepWaste';
import { VERIFICATION_META } from '../../config/roles';
import type {
  FoodTypeCategory,
  SurplusListingRecord,
  VerificationStatus,
  VerifiedRecipientDirectoryRow,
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

function NgoOwnRecipientProfileView() {
  const { profile } = useAuth();
  const [capacityKg, setCapacityKg] = useState('');
  const [acceptedFoodTypes, setAcceptedFoodTypes] = useState<FoodTypeCategory[]>([]);
  const [location, setLocation] = useState('');
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('20:00');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!profile?.id) {
        setLoading(false);
        return;
      }
      setLoading(true);
      const res = await recipientManagementService.getOwnProfile(profile.id);
      if (!active) return;
      if (res.error) {
        setError(res.error);
      } else if (res.data) {
        setCapacityKg(String(res.data.capacity_kg));
        setAcceptedFoodTypes(res.data.accepted_food_types);
        setLocation(res.data.location);
        setStartTime(res.data.collection_start_time.slice(0, 5));
        setEndTime(res.data.collection_end_time.slice(0, 5));
        setNotes(res.data.notes);
      }
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, [profile?.id]);

  if (!profile) return null;

  const verificationMeta = VERIFICATION_META[profile.verification_status];

  const toggleFoodType = (type: FoodTypeCategory) => {
    setAcceptedFoodTypes((prev) =>
      prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]
    );
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);

    const cap = capacityKg === '' ? 0 : Number(capacityKg);
    if (Number.isNaN(cap) || cap < 0) {
      setError('Capacity (kg) must be 0 or more.');
      return;
    }

    setSaving(true);
    const res = await recipientManagementService.saveOwnProfile({
      ngo_id: profile.id,
      capacity_kg: cap,
      accepted_food_types: acceptedFoodTypes,
      location,
      collection_start_time: startTime,
      collection_end_time: endTime,
      notes,
    });
    setSaving(false);

    if (res.error) {
      setError(res.error);
      return;
    }
    setMessage(
      'Recipient pickup profile saved. Organisation admins can see this once your NGO is Verified.'
    );
  };

  return (
    <>
      <PageHeader
        title="Recipient Management"
        description="Update your pickup capacity, accepted food types, location, and collection hours."
        badges={
          <>
            <Badge tone="success">Active</Badge>
            <Badge tone={verificationMeta.tone}>{verificationMeta.label}</Badge>
          </>
        }
      />

      <Alert tone="info" className="mb-5">
        Only a <strong>Platform Admin</strong> can change your verification status
        (currently <strong>{verificationMeta.label}</strong>). Saving your details
        here helps kitchens match surplus food to your NGO accurately.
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

      <Card
        title={profile.ngo_name || 'Your NGO Pickup Profile'}
        description="Keep these details accurate so kitchens know if you can collect a listing."
        className="max-w-3xl"
      >
        {loading ? (
          <p className="text-sm text-slate-600">Loading your saved profile…</p>
        ) : (
          <form onSubmit={handleSave} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Maximum pickup capacity (kg)"
                type="number"
                min={0}
                step="0.5"
                required
                value={capacityKg}
                onChange={(e) => setCapacityKg(e.target.value)}
                placeholder="e.g. 25"
              />
              <Input
                label="Location / service area"
                type="text"
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g. Indiranagar, North Gate"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Collection hours start"
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
              />
              <Input
                label="Collection hours end"
                type="time"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
              />
            </div>

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-slate-800">
                Accepted food types
              </legend>
              <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3">
                {FOOD_TYPE_OPTIONS.map((opt) => {
                  const checked = acceptedFoodTypes.includes(opt.value);
                  return (
                    <label
                      key={opt.value}
                      className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors ${
                        checked
                          ? 'border-brand-700 bg-brand-50 text-brand-950'
                          : 'border-surface-border bg-white text-slate-700 hover:bg-surface-base'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleFoodType(opt.value)}
                        className="h-4 w-4 rounded border-surface-border text-brand-700 focus:ring-brand-600"
                      />
                      <span>{opt.label}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <Input
              label="Extra pickup notes (optional)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. We bring insulated steel vessels and a van"
            />

            <Button type="submit" loading={saving}>
              Save pickup profile
            </Button>
          </form>
        )}
      </Card>
    </>
  );
}

function AdminDirectoryAndMatchView() {
  const { profile, organisation } = useAuth();
  const isPlatformAdmin = profile?.role === 'platform_admin';

  const [recipients, setRecipients] = useState<VerifiedRecipientDirectoryRow[]>([]);
  const [listings, setListings] = useState<SurplusListingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Listing match criteria
  const [selectedListingId, setSelectedListingId] = useState('');
  const [matchQuantity, setMatchQuantity] = useState('');
  const [matchFoodType, setMatchFoodType] = useState<FoodTypeCategory | ''>('');
  const [matchLocation, setMatchLocation] = useState(organisation?.address ?? '');
  const [matchCollectBy, setMatchCollectBy] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);

    const [recRes, listingRes] = await Promise.all([
      isPlatformAdmin
        ? recipientManagementService.platformListAllRecipients()
        : recipientManagementService.listVerifiedRecipients(),
      surplusRedistributionService.listListings(),
    ]);

    const firstErr = recRes.error || listingRes.error;
    if (firstErr) {
      setError(firstErr);
    } else {
      setRecipients(recRes.data ?? []);
      setListings(listingRes.data ?? []);
    }
    setLoading(false);
  }, [isPlatformAdmin]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const applyListing = (listingId: string) => {
    setSelectedListingId(listingId);
    const found = listings.find((l) => l.id === listingId);
    if (!found) return;
    setMatchQuantity(String(found.quantity_kg));
    setMatchLocation(found.pickup_address || organisation?.address || '');
    const d = new Date(found.collect_by_time);
    if (!Number.isNaN(d.getTime())) {
      const yy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const hh = String(d.getHours()).padStart(2, '0');
      const min = String(d.getMinutes()).padStart(2, '0');
      setMatchCollectBy(`${yy}-${mm}-${dd}T${hh}:${min}`);
    }
  };

  const handleSetVerification = async (
    ngoId: string,
    ngoName: string,
    status: Exclude<VerificationStatus, 'not_applicable'>
  ) => {
    if (!isPlatformAdmin) return;
    setError(null);
    setMessage(null);
    setUpdatingId(ngoId);
    const res = await platformAdminService.setNgoVerification(ngoId, status);
    setUpdatingId(null);
    if (res.error) {
      setError(res.error);
      return;
    }
    setMessage(`Updated "${ngoName}" to ${VERIFICATION_META[status].label}.`);
    await loadData();
  };

  const verifiedOnly = useMemo(
    () => recipients.filter((r) => r.verification_status === 'verified'),
    [recipients]
  );

  const matchResults = useMemo(() => {
    const qtyNum = matchQuantity.trim() === '' ? null : Number(matchQuantity);
    const collectByIso = matchCollectBy
      ? new Date(matchCollectBy).toISOString()
      : '';

    return verifiedOnly
      .map((recipient) => ({
        recipient,
        fit: evaluateRecipientSuitability(recipient, {
          quantityKg: qtyNum !== null && !Number.isNaN(qtyNum) ? qtyNum : null,
          foodType: matchFoodType,
          collectByIso,
          preferredLocation: matchLocation,
        }),
      }))
      .sort((a, b) => Number(b.fit.suitable) - Number(a.fit.suitable));
  }, [verifiedOnly, matchQuantity, matchFoodType, matchCollectBy, matchLocation]);

  const suitableCount = matchResults.filter((m) => m.fit.suitable).length;

  return (
    <>
      <PageHeader
        title="Recipient Management"
        description={
          isPlatformAdmin
            ? 'Review all NGO/Recipient accounts, their saved pickup details, and verify or reject accounts.'
            : 'View verified NGOs and see which recipients suit a surplus listing, with clear reasons.'
        }
        badges={
          <>
            <Badge tone="success">Active</Badge>
            <Badge tone="brand">
              {isPlatformAdmin ? 'Platform Admin' : 'Verified NGOs Only'}
            </Badge>
          </>
        }
        actions={
          <Button
            variant="outline"
            size="sm"
            loading={loading}
            onClick={() => void loadData()}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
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

      {!isPlatformAdmin && (
        <Alert tone="info" className="mb-5">
          Only the <strong>Platform Admin</strong> can verify or reject NGO accounts.
          Only <strong>verified</strong> NGOs appear in this directory.
        </Alert>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard
          label={isPlatformAdmin ? 'Total NGO Accounts' : 'Verified NGOs'}
          value={loading ? '…' : isPlatformAdmin ? recipients.length : verifiedOnly.length}
          hint={
            isPlatformAdmin
              ? `${verifiedOnly.length} verified`
              : 'Approved by Platform Admin'
          }
          icon={<Users className="h-4 w-4" />}
        />
        <StatCard
          label="Suitable for Criteria"
          value={loading ? '…' : verifiedOnly.length > 0 ? suitableCount : null}
          hint="Based on saved capacity, food type & hours"
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <StatCard
          label="Saved Listings Available"
          value={loading ? '…' : listings.length}
          hint="Pick one below to auto-fill criteria"
          icon={<ShieldCheck className="h-4 w-4" />}
        />
      </div>

      {/* Listing Suitability Checker */}
      <Card
        title="Check which verified NGOs suit a listing"
        description="Choose a saved surplus listing or type quantity, food type, area, and collect-by time."
        className="mb-6"
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <Select
            label="Pick saved listing (optional)"
            value={selectedListingId}
            onChange={(e) => applyListing(e.target.value)}
            options={[
              { value: '', label: 'Manual criteria…' },
              ...listings.map((l) => ({
                value: l.id,
                label: `${l.item_name} (${formatWeightKg(l.quantity_kg)})`,
              })),
            ]}
          />
          <Input
            label="Quantity (kg)"
            type="number"
            min={0}
            step="0.5"
            value={matchQuantity}
            onChange={(e) => setMatchQuantity(e.target.value)}
            placeholder="e.g. 10"
          />
          <Select
            label="Food type"
            value={matchFoodType}
            onChange={(e) => setMatchFoodType(e.target.value as FoodTypeCategory | '')}
            options={[{ value: '', label: 'Any food type' }, ...FOOD_TYPE_OPTIONS]}
          />
          <Input
            label="Area / location"
            value={matchLocation}
            onChange={(e) => setMatchLocation(e.target.value)}
            placeholder="e.g. North Campus"
          />
          <Input
            label="Collect-by time"
            type="datetime-local"
            value={matchCollectBy}
            onChange={(e) => setMatchCollectBy(e.target.value)}
          />
        </div>
      </Card>

      {/* Matched Verified NGOs with Reasons */}
      <div className="mb-6">
        <h2 className="mb-3 text-base font-semibold text-slate-900">
          Verified NGO Suitability ({matchResults.length})
        </h2>
        {!loading && matchResults.length === 0 ? (
          <Card>
            <EmptyState
              compact
              title="No verified NGOs yet"
              description="Once a Platform Admin verifies an NGO account, it appears here with its saved pickup details and suitability reasons."
            />
          </Card>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {matchResults.map(({ recipient, fit }) => (
              <Card key={recipient.ngo_id}>
                <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">
                      {recipient.ngo_name}
                    </h3>
                    <p className="text-xs text-slate-600">
                      {recipient.contact_name || '—'}
                      {recipient.phone ? ` · ${recipient.phone}` : ''}
                    </p>
                  </div>
                  <Badge tone={fit.suitable ? 'success' : 'warning'}>
                    {fit.suitable ? 'Suitable' : 'Partial / Not suitable'}
                  </Badge>
                </div>

                <div className="mb-3 grid gap-2 rounded-lg border border-surface-border bg-surface-base/70 p-3 text-xs text-slate-700 sm:grid-cols-2">
                  <p>
                    <strong>Capacity:</strong> {recipient.capacity_kg} kg
                  </p>
                  <p>
                    <strong>Hours:</strong>{' '}
                    {formatTimeDisplay(recipient.collection_start_time)} –{' '}
                    {formatTimeDisplay(recipient.collection_end_time)}
                  </p>
                  <p className="sm:col-span-2">
                    <MapPin className="mr-1 inline h-3.5 w-3.5 text-brand-700" />
                    <strong>Location:</strong> {recipient.location || 'Not set'}
                  </p>
                  <div className="flex flex-wrap gap-1 sm:col-span-2">
                    {recipient.accepted_food_types.length > 0 ? (
                      recipient.accepted_food_types.map((ft) => (
                        <Badge key={ft} tone="neutral">
                          {getFoodTypeLabel(ft)}
                        </Badge>
                      ))
                    ) : (
                      <span className="text-slate-500">Accepted food types not set</span>
                    )}
                  </div>
                </div>

                <div className="space-y-1 text-xs">
                  {fit.reasons.map((r) => (
                    <p key={r} className="text-emerald-800">
                      • {r}
                    </p>
                  ))}
                  {fit.warnings.map((w) => (
                    <p key={w} className="text-amber-800">
                      • {w}
                    </p>
                  ))}
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Platform Admin Verification Table */}
      {isPlatformAdmin && (
        <DataTableShell
          title="All NGO Accounts & Verification (Platform Admin Only)"
          description="Only Platform Admins can verify, reject, or reset NGO accounts."
          columns={['NGO / Contact', 'Capacity / Hours', 'Status', 'Actions']}
          hasRows={!loading && recipients.length > 0}
          emptyTitle="No NGO accounts registered yet"
          emptyDescription="When an NGO signs up, it appears here with status Pending verification."
        >
          {recipients.map((rec) => {
            const meta = VERIFICATION_META[rec.verification_status];
            const busy = updatingId === rec.ngo_id;
            return (
              <tr key={rec.ngo_id} className="align-top hover:bg-surface-base/60">
                <td className="px-3 py-3 text-xs">
                  <p className="text-sm font-medium text-slate-900">{rec.ngo_name}</p>
                  <p className="text-slate-600">{rec.contact_name || '—'}</p>
                  {rec.email && <p className="text-slate-500">{rec.email}</p>}
                </td>
                <td className="px-3 py-3 text-xs text-slate-700">
                  <p>{rec.capacity_kg} kg · {rec.location || 'No location'}</p>
                  <p className="text-slate-500">
                    {formatTimeDisplay(rec.collection_start_time)} –{' '}
                    {formatTimeDisplay(rec.collection_end_time)}
                  </p>
                </td>
                <td className="whitespace-nowrap px-3 py-3">
                  <Badge tone={meta.tone}>{meta.label}</Badge>
                </td>
                <td className="whitespace-nowrap px-3 py-3">
                  <div className="flex flex-wrap gap-2">
                    {rec.verification_status !== 'verified' && (
                      <Button
                        size="sm"
                        loading={busy}
                        onClick={() =>
                          void handleSetVerification(rec.ngo_id, rec.ngo_name, 'verified')
                        }
                      >
                        Verify
                      </Button>
                    )}
                    {rec.verification_status !== 'rejected' && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          void handleSetVerification(rec.ngo_id, rec.ngo_name, 'rejected')
                        }
                      >
                        Reject
                      </Button>
                    )}
                    {rec.verification_status !== 'pending' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() =>
                          void handleSetVerification(rec.ngo_id, rec.ngo_name, 'pending')
                        }
                      >
                        Reset pending
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </DataTableShell>
      )}
    </>
  );
}

export function RecipientManagementPage() {
  const { profile } = useAuth();
  const isNgo = profile?.role === 'ngo_recipient';

  return (
    <AppShell>
      {isNgo ? <NgoOwnRecipientProfileView /> : <AdminDirectoryAndMatchView />}
    </AppShell>
  );
}
