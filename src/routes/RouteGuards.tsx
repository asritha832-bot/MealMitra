import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getDashboardPath } from '../config/roles';
import type { UserRole } from '../types';
import { Alert, Button, Card, LoadingScreen } from '../components/ui';

function needsOrgSetup(role: UserRole, organizationId: string | null): boolean {
  return (role === 'org_admin' || role === 'kitchen_staff') && !organizationId;
}

export function HomeRedirect() {
  const { configured, loading, session, profile } = useAuth();

  if (loading) return <LoadingScreen />;
  if (!configured || !session || !profile) {
    return <Navigate to="/login" replace />;
  }
  if (needsOrgSetup(profile.role, profile.organization_id)) {
    return <Navigate to="/setup/organisation" replace />;
  }
  return <Navigate to={getDashboardPath(profile.role)} replace />;
}

export function PublicOnly({ children }: { children: ReactNode }) {
  const { configured, loading, session, profile } = useAuth();

  if (loading) return <LoadingScreen />;
  if (configured && session && profile) {
    if (needsOrgSetup(profile.role, profile.organization_id)) {
      return <Navigate to="/setup/organisation" replace />;
    }
    return <Navigate to={getDashboardPath(profile.role)} replace />;
  }
  return <>{children}</>;
}

export function RequireAuth({
  children,
  allowMissingOrganisation = false,
}: {
  children: ReactNode;
  allowMissingOrganisation?: boolean;
}) {
  const { configured, loading, session, profile, authError, signOut } = useAuth();
  const location = useLocation();

  if (loading) return <LoadingScreen />;
  if (!configured || !session) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  if (!profile) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface-base p-4">
        <Card
          title="Account profile unavailable"
          description="We signed you in, but could not load your MealMitra profile."
          className="w-full max-w-md"
        >
          <Alert tone="danger" className="mb-4">
            {authError ??
              'Make sure supabase/schema.sql has been executed in your Supabase SQL Editor.'}
          </Alert>
          <Button variant="outline" onClick={() => void signOut()} className="w-full">
            Sign out and return to login
          </Button>
        </Card>
      </div>
    );
  }

  if (
    !allowMissingOrganisation &&
    needsOrgSetup(profile.role, profile.organization_id)
  ) {
    return <Navigate to="/setup/organisation" replace />;
  }

  return <>{children}</>;
}

export function RequireRole({
  allowedRoles,
  children,
}: {
  allowedRoles: UserRole[];
  children: ReactNode;
}) {
  const { profile } = useAuth();
  const location = useLocation();

  if (!profile) {
    return <Navigate to="/login" replace />;
  }

  if (!allowedRoles.includes(profile.role)) {
    return (
      <Navigate
        to="/unauthorized"
        replace
        state={{ attemptedPath: location.pathname }}
      />
    );
  }

  return <>{children}</>;
}
