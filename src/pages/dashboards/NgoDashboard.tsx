import { HeartHandshake, ShieldCheck, Truck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { VERIFICATION_META } from '../../config/roles';
import { AppShell } from '../../components/layout/AppShell';
import { StatCard } from '../../components/data/StatCard';
import { DataTableShell } from '../../components/data/DataTableShell';
import { Alert, Badge, Card, PageHeader } from '../../components/ui';

export function NgoDashboard() {
  const { profile } = useAuth();
  const status = profile?.verification_status ?? 'pending';
  const verificationMeta = VERIFICATION_META[status];

  return (
    <AppShell>
      <PageHeader
        title={profile?.ngo_name || 'NGO / Recipient Dashboard'}
        description="Track your verification status, eligible unserved surplus food offers, and pickup deliveries."
        badges={
          <>
            <Badge tone="brand">NGO / Recipient</Badge>
            <Badge tone={verificationMeta.tone}>{verificationMeta.label}</Badge>
          </>
        }
      />

      {status === 'pending' && (
        <Alert
          tone="warning"
          title="Status: Pending verification"
          className="mb-6"
        >
          Your recipient account has been created and is waiting for review by a
          MealMitra Platform Admin. You will be able to claim verified surplus
          food once your account status changes to <strong>Verified</strong>.
        </Alert>
      )}

      {status === 'rejected' && (
        <Alert
          tone="danger"
          title="Status: Verification rejected"
          className="mb-6"
        >
          Your recipient verification request was not approved. Please review
          your contact details in Settings and reach out to the platform
          administrator for assistance.
        </Alert>
      )}

      {status === 'verified' && (
        <Alert
          tone="success"
          title="Status: Verified recipient"
          className="mb-6"
        >
          Your organisation is verified to receive eligible, safety-checked
          surplus food once the Surplus Redistribution module launches.
        </Alert>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Verification Status"
          value={verificationMeta.label}
          hint="Managed only by Platform Admin"
          icon={<ShieldCheck className="h-4 w-4" />}
        />
        <StatCard
          label="Available Surplus Offers"
          value={null}
          hint="Listings from verified kitchens"
          icon={<HeartHandshake className="h-4 w-4" />}
        />
        <StatCard
          label="Scheduled Pickups"
          value={null}
          hint="Tracked in Delivery Tracking"
          icon={<Truck className="h-4 w-4" />}
        />
      </div>

      <div className="mb-6">
        <Card
          title="Account Details"
          description="Keep your organisation details up to date in Settings."
        >
          <dl className="grid gap-4 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Contact Person
              </dt>
              <dd className="mt-1 font-medium text-slate-900">
                {profile?.full_name || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                NGO / Recipient Name
              </dt>
              <dd className="mt-1 font-medium text-slate-900">
                {profile?.ngo_name || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Email / Phone
              </dt>
              <dd className="mt-1 text-slate-700">
                {profile?.email}
                {profile?.phone ? ` · ${profile.phone}` : ''}
              </dd>
            </div>
          </dl>
        </Card>
      </div>

      <DataTableShell
        title="Eligible Surplus Listings"
        description="Only safety-verified unserved surplus batches will appear here."
        columns={['Source Kitchen', 'Food Summary', 'Safety Status', 'Pickup Window']}
        emptyTitle="No surplus listings available"
        emptyDescription="Surplus redistribution is coming soon. No sample food offers are shown as real availability."
      />
    </AppShell>
  );
}
