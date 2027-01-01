import { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { platformAdminService } from '../../services';
import { getOrgTypeLabels } from '../../config/orgTypeLabels';
import { VERIFICATION_META } from '../../config/roles';
import type {
  Organisation,
  PlatformSummaryStats,
  Profile,
  VerificationStatus,
} from '../../types';
import { AppShell } from '../../components/layout/AppShell';
import { StatCard } from '../../components/data/StatCard';
import { DataTableShell } from '../../components/data/DataTableShell';
import { Alert, Badge, Button, PageHeader } from '../../components/ui';

export function PlatformAdminDashboard() {
  const [stats, setStats] = useState<PlatformSummaryStats | null>(null);
  const [organisations, setOrganisations] = useState<Organisation[]>([]);
  const [ngos, setNgos] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [statsRes, orgsRes, ngosRes] = await Promise.all([
      platformAdminService.getSummaryStats(),
      platformAdminService.listOrganisations(),
      platformAdminService.listNgoRecipients(),
    ]);

    const firstError = statsRes.error || orgsRes.error || ngosRes.error;
    if (firstError) {
      setError(firstError);
    } else {
      setStats(statsRes.data);
      setOrganisations(orgsRes.data ?? []);
      setNgos(ngosRes.data ?? []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSetVerification = async (
    ngo: Profile,
    nextStatus: Exclude<VerificationStatus, 'not_applicable'>
  ) => {
    setError(null);
    setFeedback(null);
    setUpdatingId(ngo.id);
    const res = await platformAdminService.setNgoVerification(ngo.id, nextStatus);
    setUpdatingId(null);

    if (res.error) {
      setError(res.error);
      return;
    }

    setFeedback(
      `Updated ${ngo.ngo_name || ngo.email} to "${VERIFICATION_META[nextStatus].label}".`
    );
    await loadData();
  };

  return (
    <AppShell>
      <PageHeader
        title="Platform Admin Dashboard"
        description="Live overview of registered organisations and NGO/Recipient verification requests from Supabase."
        badges={<Badge tone="brand">Platform Admin</Badge>}
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadData()}
            loading={loading}
          >
            Refresh data
          </Button>
        }
      />

      {error && (
        <Alert tone="danger" className="mb-6">
          {error}
        </Alert>
      )}
      {feedback && (
        <Alert tone="success" className="mb-6">
          {feedback}
        </Alert>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Organisations"
          value={stats ? stats.organisationCount : loading ? '…' : null}
          hint="Hostels, canteens & restaurants"
          icon={<Building2 className="h-4 w-4" />}
        />
        <StatCard
          label="Admins & Kitchen Staff"
          value={
            stats
              ? stats.orgAdminCount + stats.kitchenStaffCount
              : loading
                ? '…'
                : null
          }
          hint={
            stats
              ? `${stats.orgAdminCount} admin · ${stats.kitchenStaffCount} staff`
              : 'Registered organisation accounts'
          }
          icon={<Users className="h-4 w-4" />}
        />
        <StatCard
          label="NGOs Pending"
          value={stats ? stats.ngoPendingCount : loading ? '…' : null}
          hint="Awaiting Platform Admin review"
          icon={<Clock className="h-4 w-4" />}
        />
        <StatCard
          label="NGOs Verified"
          value={stats ? stats.ngoVerifiedCount : loading ? '…' : null}
          hint="Eligible for surplus redistribution"
          icon={<ShieldCheck className="h-4 w-4" />}
        />
      </div>

      <div className="mb-6">
        <DataTableShell
          title="NGO / Recipient Verification Queue"
          description="Only Platform Admins can verify or reject recipient accounts (enforced by database trigger and RPC)."
          columns={['NGO / Recipient', 'Contact', 'Status', 'Actions']}
          hasRows={!loading && ngos.length > 0}
          emptyTitle="No NGO / Recipient accounts registered yet"
          emptyDescription="When an NGO signs up, it will appear here with status Pending verification."
        >
          {ngos.map((ngo) => {
            const meta = VERIFICATION_META[ngo.verification_status];
            const busy = updatingId === ngo.id;
            return (
              <tr key={ngo.id} className="hover:bg-surface-base/60">
                <td className="px-3 py-3">
                  <p className="font-medium text-slate-900">
                    {ngo.ngo_name || 'Unnamed NGO'}
                  </p>
                  <p className="text-xs text-slate-500">
                    {ngo.full_name || '—'}
                  </p>
                </td>
                <td className="px-3 py-3 text-slate-600">
                  <p>{ngo.email}</p>
                  {ngo.phone && <p className="text-xs text-slate-500">{ngo.phone}</p>}
                </td>
                <td className="px-3 py-3">
                  <Badge tone={meta.tone}>{meta.label}</Badge>
                </td>
                <td className="px-3 py-3">
                  <div className="flex flex-wrap gap-2">
                    {ngo.verification_status !== 'verified' && (
                      <Button
                        size="sm"
                        loading={busy}
                        onClick={() => void handleSetVerification(ngo, 'verified')}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Verify
                      </Button>
                    )}
                    {ngo.verification_status !== 'rejected' && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void handleSetVerification(ngo, 'rejected')}
                      >
                        Reject
                      </Button>
                    )}
                    {ngo.verification_status !== 'pending' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => void handleSetVerification(ngo, 'pending')}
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
      </div>

      <DataTableShell
        title="Registered Organisations"
        description="Real organisations created by Organisation Admins."
        columns={['Name', 'Type', 'Phone', 'Address']}
        hasRows={!loading && organisations.length > 0}
        emptyTitle="No organisations registered yet"
        emptyDescription="Organisations appear here automatically when an Organisation Admin completes setup."
      >
        {organisations.map((org) => {
          const labels = getOrgTypeLabels(org.org_type);
          return (
            <tr key={org.id} className="hover:bg-surface-base/60">
              <td className="px-3 py-2.5 font-medium text-slate-900">
                {org.name}
              </td>
              <td className="px-3 py-2.5">
                <Badge tone="neutral">{labels.typeName}</Badge>
              </td>
              <td className="px-3 py-2.5 text-slate-600">
                {org.contact_phone || '—'}
              </td>
              <td className="px-3 py-2.5 text-slate-600">
                {org.address || '—'}
              </td>
            </tr>
          );
        })}
      </DataTableShell>
    </AppShell>
  );
}
