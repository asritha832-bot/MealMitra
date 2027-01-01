import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Clock } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { getModuleLabel, type ModuleConfig } from '../../config/navigation';
import { getOrgTypeLabels } from '../../config/orgTypeLabels';
import { getDashboardPath } from '../../config/roles';
import { AppShell } from '../../components/layout/AppShell';
import { ChartPlaceholder } from '../../components/data/ChartPlaceholder';
import { DataTableShell } from '../../components/data/DataTableShell';
import { Alert, Badge, Button, Card, PageHeader } from '../../components/ui';

export function ModuleComingSoonPage({ module }: { module: ModuleConfig }) {
  const { profile, organisation } = useAuth();
  const orgLabels = getOrgTypeLabels(organisation?.org_type);

  const pageTitle =
    module.slug === 'attendance-orders'
      ? orgLabels.demandPageTitle
      : getModuleLabel(module, organisation?.org_type);

  const purposeText =
    module.slug === 'attendance-orders' && organisation
      ? orgLabels.demandDescription
      : module.purpose;

  const dashboardPath = profile ? getDashboardPath(profile.role) : '/login';

  return (
    <AppShell>
      <PageHeader
        title={pageTitle}
        description={purposeText}
        badges={
          <>
            <Badge tone="warning">
              <Clock className="mr-1 h-3 w-3" />
              Coming soon
            </Badge>
            {organisation && (
              <Badge tone="neutral">{orgLabels.typeName}</Badge>
            )}
          </>
        }
        actions={
          <Link to={dashboardPath}>
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4" />
              Back to dashboard
            </Button>
          </Link>
        }
      />

      <Alert tone="info" title="Foundation placeholder — Coming soon" className="mb-6">
        This module route and role access guard are wired and ready. Operational
        forms, tables, and FastAPI/ML integration will be implemented in a later
        phase. No sample or invented numbers are shown here.
      </Alert>

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card
          title="Planned Capabilities"
          description="What this module will provide once implemented."
        >
          <ul className="space-y-2.5 text-sm text-slate-700">
            {module.plannedCapabilities.map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 rounded-md border border-surface-border bg-surface-base px-3 py-2 font-mono text-xs text-slate-600">
            {module.futureBackendHint}
          </p>
        </Card>

        <ChartPlaceholder
          title="Module Overview Chart"
          description="Reserved space for future real-time analytics and trends."
          emptyTitle="Coming soon"
          emptyDescription="Charts remain empty until real records exist in Supabase or the future Python FastAPI backend."
        />
      </div>

      <DataTableShell
        title={`${pageTitle} Records`}
        description="Table structure reserved for live records."
        columns={['Date', 'Reference', 'Summary', 'Status']}
        emptyTitle="No records yet"
        emptyDescription="This module is currently marked Coming soon. Records will appear here once data entry is enabled."
      />
    </AppShell>
  );
}
