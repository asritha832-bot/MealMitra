import { useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Boxes,
  ChefHat,
  ClipboardList,
  HeartHandshake,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Truck,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  getModuleLabel,
  getModulesForRole,
  type ModuleConfig,
} from '../../config/navigation';
import { getDashboardPath, ROLE_META } from '../../config/roles';
import { getOrgTypeLabels } from '../../config/orgTypeLabels';
import { Badge, Button } from '../ui';
import { BrandLogo } from './BrandLogo';

const ICON_MAP: Record<ModuleConfig['iconName'], typeof LayoutDashboard> = {
  UtensilsCrossed,
  ClipboardList,
  Boxes,
  TrendingUp,
  ChefHat,
  Activity,
  Trash2,
  ShieldCheck,
  HeartHandshake,
  Users,
  Truck,
  BarChart3,
};

export function AppShell({ children }: { children: ReactNode }) {
  const { profile, organisation, signOut } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  if (!profile) {
    return null;
  }

  const roleMeta = ROLE_META[profile.role];
  const dashboardPath = getDashboardPath(profile.role);
  const orgLabels = getOrgTypeLabels(organisation?.org_type);
  const modules = getModulesForRole(profile.role);

  const handleSignOut = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
      isActive
        ? 'bg-brand-700 text-white'
        : 'text-slate-700 hover:bg-brand-50 hover:text-brand-900'
    }`;

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-surface-border px-4 py-3.5">
        <BrandLogo />
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4">
        <div className="mb-3 px-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Workspace
          </p>
        </div>
        <nav className="space-y-1" aria-label="Primary navigation">
          <NavLink
            to={dashboardPath}
            className={navLinkClass}
            onClick={() => setMobileOpen(false)}
          >
            <LayoutDashboard className="h-4 w-4 shrink-0" />
            <span className="truncate">Dashboard</span>
          </NavLink>

          <NavLink
            to="/settings"
            className={navLinkClass}
            onClick={() => setMobileOpen(false)}
          >
            <Settings className="h-4 w-4 shrink-0" />
            <span className="truncate">Settings</span>
          </NavLink>
        </nav>

        <div className="mb-2 mt-6 px-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Modules
          </p>
        </div>
        <nav className="space-y-1" aria-label="Module navigation">
          {modules.map((mod) => {
            const Icon = ICON_MAP[mod.iconName];
            return (
              <NavLink
                key={mod.slug}
                to={mod.path}
                className={navLinkClass}
                onClick={() => setMobileOpen(false)}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">
                  {getModuleLabel(mod, organisation?.org_type)}
                </span>
              </NavLink>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-surface-border bg-surface-base/70 p-3">
        <div className="mb-2.5 px-1">
          <p className="truncate text-sm font-semibold text-slate-900">
            {profile.full_name || profile.email}
          </p>
          <p className="truncate text-xs text-slate-600">{roleMeta.label}</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="w-full justify-center"
          onClick={handleSignOut}
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </Button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-surface-base lg:flex">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-surface-border bg-white lg:sticky lg:top-0 lg:block lg:h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-white shadow-xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-surface-border bg-white px-4 py-3 lg:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-surface-border p-1.5 text-slate-700 hover:bg-surface-subtle lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900">
                {organisation ? organisation.name : roleMeta.label}
              </p>
              <p className="truncate text-xs text-slate-500">
                {organisation
                  ? `${orgLabels.typeName} · ${orgLabels.eventTerm}`
                  : profile.role === 'ngo_recipient'
                    ? profile.ngo_name || 'Recipient Account'
                    : 'MealMitra Platform'}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Badge tone="brand">{roleMeta.shortLabel}</Badge>
            {organisation && (
              <Badge tone="neutral" className="hidden sm:inline-flex">
                {orgLabels.typeName}
              </Badge>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
