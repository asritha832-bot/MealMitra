import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ClipboardList,
  HeartHandshake,
  KeyRound,
  Trash2,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { organizationService } from '../../services';
import { getOrgTypeLabels } from '../../config/orgTypeLabels';
import { ROLE_META } from '../../config/roles';
import type { Profile } from '../../types';
import { AppShell } from '../../components/layout/AppShell';
import { StatCard } from '../../components/data/StatCard';
import { ChartPlaceholder } from '../../components/data/ChartPlaceholder';
import { DataTableShell } from '../../components/data/DataTableShell';
import { Alert, Badge, Button, PageHeader } from '../../components/ui';

export function OrgAdminDashboard() {
  const { organisation } = useAuth();
  const orgLabels = getOrgTypeLabels(organisation?.org_type);

  const [members, setMembers] = useState<Profile[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!organisation?.id) {
        setLoadingMembers(false);
        return;
      }
      setLoadingMembers(true);
      const res = await organizationService.listMembersForAdmin(organisation.id);
      if (!active) return;
      if (res.error) {
        setError(res.error);
      } else {
        setMembers(res.data ?? []);
      }
      setLoadingMembers(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, [organisation?.id]);

  const staffCount = members.filter((m) => m.role === 'kitchen_staff').length;

  return (
    <AppShell>
      <PageHeader
        title={`${organisation?.name ?? 'Organisation'} Dashboard`}
        description={`Organisation Admin overview for your ${orgLabels.typeName.toLowerCase()}. Labels are adapted to ${orgLabels.eventTerm.toLowerCase()}.`}
        badges={
          <>
            <Badge tone="brand">Organisation Admin</Badge>
            <Badge tone="neutral">{orgLabels.typeName}</Badge>
          </>
        }
        actions={
          <Link to="/settings?tab=invite">
            <Button variant="secondary" size="sm">
              <KeyRound className="h-4 w-4" />
              Manage invite code
            </Button>
          </Link>
        }
      />

      {error && (
        <Alert tone="danger" className="mb-6">
          {error}
        </Alert>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Kitchen Staff"
          value={loadingMembers ? '…' : staffCount}
          hint="Active accounts joined via invite code"
          icon={<Users className="h-4 w-4" />}
        />
        <StatCard
          label={orgLabels.demandMetricTitle}
          value={null}
          hint={orgLabels.registrationExample}
          icon={<ClipboardList className="h-4 w-4" />}
        />
        <StatCard
          label="Waste Recorded"
          value={null}
          hint="Logged daily in Waste Management"
          icon={<Trash2 className="h-4 w-4" />}
        />
        <StatCard
          label="Surplus Redistributed"
          value={null}
          hint="Verified batches claimed by NGOs"
          icon={<HeartHandshake className="h-4 w-4" />}
        />
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <ChartPlaceholder
          title={`${orgLabels.eventTerm} Trend`}
          description={orgLabels.demandDescription}
          emptyTitle="No demand records yet"
          emptyDescription={`Once the ${orgLabels.demandPageTitle} module is connected, real ${orgLabels.audienceTerm.toLowerCase()} trends will appear here.`}
        />
        <ChartPlaceholder
          title="Waste & Surplus Overview"
          description="Compares planned vs. prepared food, waste categories, and verified surplus."
          emptyTitle="No waste or surplus records yet"
          emptyDescription="No sample values are shown. Real charts will populate after waste logging and safety verification go live."
        />
      </div>

      <DataTableShell
        title="Organisation Team"
        description="Real member records from your Supabase database (isolated by Row-Level Security)."
        columns={['Name', 'Email', 'Role', 'Phone']}
        hasRows={!loadingMembers && members.length > 0}
        emptyTitle="No team members found"
        emptyDescription="Share your invite code from Settings so kitchen staff can join your organisation."
      >
        {members.map((member) => (
          <tr key={member.id} className="hover:bg-surface-base/60">
            <td className="px-3 py-2.5 font-medium text-slate-900">
              {member.full_name || '—'}
            </td>
            <td className="px-3 py-2.5 text-slate-600">{member.email}</td>
            <td className="px-3 py-2.5">
              <Badge tone={member.role === 'org_admin' ? 'brand' : 'neutral'}>
                {ROLE_META[member.role].shortLabel}
              </Badge>
            </td>
            <td className="px-3 py-2.5 text-slate-600">{member.phone || '—'}</td>
          </tr>
        ))}
      </DataTableShell>
    </AppShell>
  );
}
