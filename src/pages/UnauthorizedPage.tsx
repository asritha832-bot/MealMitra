import { useLocation, useNavigate } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getDashboardPath, ROLE_META } from '../config/roles';
import { AppShell } from '../components/layout/AppShell';
import { Button, Card, EmptyState } from '../components/ui';

export function UnauthorizedPage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const attemptedPath = (location.state as { attemptedPath?: string } | null)
    ?.attemptedPath;

  const destination = profile ? getDashboardPath(profile.role) : '/login';

  return (
    <AppShell>
      <div className="mx-auto max-w-xl py-8">
        <Card>
          <EmptyState
            icon={<ShieldAlert className="h-5 w-5" />}
            title="Access blocked for your role"
            description={
              profile
                ? `Your account role (${ROLE_META[profile.role].label}) does not have permission to open${
                    attemptedPath ? ` "${attemptedPath}"` : ' this page'
                  }. Access is also enforced on the database via Row-Level Security.`
                : 'You do not have permission to view this page.'
            }
            action={
              <Button onClick={() => navigate(destination, { replace: true })}>
                Go to my dashboard
              </Button>
            }
          />
        </Card>
      </div>
    </AppShell>
  );
}
