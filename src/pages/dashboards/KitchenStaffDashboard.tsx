import { Link } from 'react-router-dom';
import {
  Activity,
  ChefHat,
  ClipboardList,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { getOrgTypeLabels } from '../../config/orgTypeLabels';
import { AppShell } from '../../components/layout/AppShell';
import { StatCard } from '../../components/data/StatCard';
import { DataTableShell } from '../../components/data/DataTableShell';
import { Badge, Card, PageHeader } from '../../components/ui';

export function KitchenStaffDashboard() {
  const { profile, organisation } = useAuth();
  const orgLabels = getOrgTypeLabels(organisation?.org_type);

  const quickLinks = [
    {
      label: 'Menu Management',
      to: '/modules/menu-management',
      note: 'Add, edit, and view menus by date and meal',
      active: true,
    },
    {
      label: orgLabels.demandNavLabel,
      to: '/modules/attendance-orders',
      note: orgLabels.registrationExample,
      active: true,
    },
    {
      label: 'Food Preparation',
      to: '/modules/food-preparation',
      note: 'Batch checklists and prepared counts',
      active: false,
    },
    {
      label: 'Food Monitoring',
      to: '/modules/food-monitoring',
      note: 'Service temperatures and tray levels',
      active: false,
    },
    {
      label: 'Waste Management',
      to: '/modules/waste-management',
      note: 'Prep, unserved, and plate waste logs',
      active: false,
    },
    {
      label: 'Safety Verification',
      to: '/modules/safety-verification',
      note: 'Surplus hygiene and eligibility sign-off',
      active: false,
    },
  ];

  return (
    <AppShell>
      <PageHeader
        title={`Welcome, ${profile?.full_name || 'Kitchen Staff'}`}
        description={`Daily operations workspace for ${organisation?.name ?? 'your organisation'} (${orgLabels.kitchenUnit}).`}
        badges={
          <>
            <Badge tone="brand">Kitchen Staff</Badge>
            <Badge tone="neutral">{orgLabels.typeName}</Badge>
          </>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={orgLabels.demandMetricTitle}
          value={null}
          hint="Upcoming service count"
          icon={<ClipboardList className="h-4 w-4" />}
        />
        <StatCard
          label="Batches Prepared"
          value={null}
          hint="Tracked in Food Preparation"
          icon={<ChefHat className="h-4 w-4" />}
        />
        <StatCard
          label="Active Checks"
          value={null}
          hint="Temperature & holding-time logs"
          icon={<Activity className="h-4 w-4" />}
        />
        <StatCard
          label="Waste / Safety Logs"
          value={null}
          hint="Daily recorded entries"
          icon={<Trash2 className="h-4 w-4" />}
        />
      </div>

      <div className="mb-6">
        <Card
          title="Kitchen Operations Modules"
          description="Only modules required for kitchen staff are shown. Menu Management and Attendance/Orders are active; other modules are marked Coming soon."
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {quickLinks.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="flex flex-col justify-between rounded-lg border border-surface-border bg-surface-base/60 p-4 transition-colors hover:border-brand-300 hover:bg-brand-50/60"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900">
                    {item.label}
                  </p>
                  <Badge tone={item.active ? 'success' : 'neutral'}>
                    {item.active ? 'Active' : 'Coming soon'}
                  </Badge>
                </div>
                <p className="mt-2 text-xs text-slate-600">{item.note}</p>
              </Link>
            ))}
          </div>
        </Card>
      </div>

      <DataTableShell
        title="Today's Preparation & Monitoring Queue"
        description={`Real entries for ${organisation?.name ?? 'your organisation'} will appear here once operational logging is added.`}
        columns={['Meal / Slot', 'Item', 'Planned', 'Status']}
        emptyTitle="No tasks scheduled yet"
        emptyDescription="There are no preparation batches or safety checks logged yet. No placeholder data is displayed."
        action={
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <ShieldCheck className="h-4 w-4 text-brand-700" />
            Scoped to your organisation
          </div>
        }
      />
    </AppShell>
  );
}
