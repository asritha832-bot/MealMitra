import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Building2, KeyRound, LogOut } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { organizationService } from '../../services';
import { ORG_TYPE_OPTIONS } from '../../config/orgTypeLabels';
import { getDashboardPath } from '../../config/roles';
import type { OrganisationType } from '../../types';
import { Alert, Badge, Button, Card, Input } from '../../components/ui';
import { BrandLogo } from '../../components/layout/BrandLogo';

export function OrganisationSetupPage() {
  const { profile, refreshAccount, signOut } = useAuth();
  const navigate = useNavigate();

  // Org Admin state
  const [name, setName] = useState('');
  const [orgType, setOrgType] = useState<OrganisationType>('hostel');
  const [address, setAddress] = useState('');
  const [contactPhone, setContactPhone] = useState('');

  // Kitchen Staff state
  const [inviteCode, setInviteCode] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!profile) {
    return <Navigate to="/login" replace />;
  }

  // Only Org Admin and Kitchen Staff without an organisation belong on this page.
  if (
    profile.role === 'ngo_recipient' ||
    profile.role === 'platform_admin' ||
    profile.organization_id
  ) {
    return <Navigate to={getDashboardPath(profile.role)} replace />;
  }

  const handleCreateOrganisation = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (name.trim().length < 2) {
      setError('Organisation name must be at least 2 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await organizationService.createForAdmin({
        name,
        orgType,
        address,
        contactPhone,
      });
      if (res.error) {
        setError(res.error);
        return;
      }
      await refreshAccount();
      navigate('/dashboard/admin', { replace: true });
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinOrganisation = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!inviteCode.trim()) {
      setError('Please enter the invite code provided by your Organisation Admin.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await organizationService.joinByInviteCode(inviteCode);
      if (res.error) {
        setError(res.error);
        return;
      }
      await refreshAccount();
      navigate('/dashboard/staff', { replace: true });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-surface-base">
      <header className="border-b border-surface-border bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3.5 sm:px-6">
          <BrandLogo />
          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-slate-600 sm:inline">
              {profile.email}
            </span>
            <Button variant="outline" size="sm" onClick={handleSignOut}>
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
        <div className="mb-6 space-y-2">
          <Badge tone="brand">
            {profile.role === 'org_admin' ? 'Organisation Admin' : 'Kitchen Staff'}
          </Badge>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            {profile.role === 'org_admin'
              ? 'Set up your organisation'
              : 'Join your organisation'}
          </h1>
          <p className="text-sm text-slate-600">
            {profile.role === 'org_admin'
              ? 'Create your hostel, college canteen, or restaurant workspace. Your organisation type automatically adapts MealMitra labels and workflows.'
              : 'Enter the invite code shared by your Organisation Admin to link your account to one kitchen workspace.'}
          </p>
        </div>

        <Card>
          {error && (
            <Alert tone="danger" className="mb-5">
              {error}
            </Alert>
          )}

          {profile.role === 'org_admin' ? (
            <form onSubmit={handleCreateOrganisation} className="space-y-5">
              <Input
                label="Organisation name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Greenview Boys Hostel"
              />

              <fieldset className="space-y-2">
                <legend className="text-sm font-medium text-slate-800">
                  Organisation type
                </legend>
                <div className="grid gap-3 sm:grid-cols-3">
                  {ORG_TYPE_OPTIONS.map((option) => {
                    const selected = orgType === option.value;
                    return (
                      <label
                        key={option.value}
                        className={`cursor-pointer rounded-lg border p-3.5 transition-colors ${
                          selected
                            ? 'border-brand-700 bg-brand-50 ring-1 ring-brand-700'
                            : 'border-surface-border bg-white hover:bg-surface-base'
                        }`}
                      >
                        <input
                          type="radio"
                          name="org_type"
                          value={option.value}
                          checked={selected}
                          onChange={() => setOrgType(option.value)}
                          className="sr-only"
                        />
                        <p className="text-sm font-semibold text-slate-900">
                          {option.label}
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600">
                          {option.description}
                        </p>
                      </label>
                    );
                  })}
                </div>
              </fieldset>

              <Input
                label="Address / campus location (optional)"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="e.g. North Campus, Block B"
              />

              <Input
                label="Contact phone (optional)"
                type="tel"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="e.g. +91 98765 43210"
              />

              <Button type="submit" size="lg" loading={submitting} className="w-full">
                <Building2 className="h-4 w-4" />
                Create organisation &amp; open dashboard
              </Button>
            </form>
          ) : (
            <form onSubmit={handleJoinOrganisation} className="space-y-5">
              <Input
                label="Organisation invite code"
                type="text"
                required
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                placeholder="e.g. MM-A1B2C3"
                hint="Ask your Organisation Admin to copy this code from Settings → Invite Code."
                className="font-mono tracking-wider uppercase"
              />

              <Button type="submit" size="lg" loading={submitting} className="w-full">
                <KeyRound className="h-4 w-4" />
                Join organisation
              </Button>
            </form>
          )}
        </Card>
      </main>
    </div>
  );
}
