import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, Copy, RefreshCw } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { organizationService, profileService } from '../../services';
import { ORG_TYPE_OPTIONS, getOrgTypeLabels } from '../../config/orgTypeLabels';
import { ROLE_META, VERIFICATION_META } from '../../config/roles';
import type { OrganisationType } from '../../types';
import { AppShell } from '../../components/layout/AppShell';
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

type SettingsTab = 'profile' | 'organisation' | 'invite';

export function SettingsPage() {
  const { profile, organisation, refreshAccount } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const isOrgAdmin = profile?.role === 'org_admin';
  const requestedTab = searchParams.get('tab') as SettingsTab | null;

  const activeTab: SettingsTab =
    requestedTab === 'invite' && isOrgAdmin
      ? 'invite'
      : requestedTab === 'organisation'
        ? 'organisation'
        : 'profile';

  const setTab = (tab: SettingsTab) => {
    setSearchParams({ tab }, { replace: true });
    setMessage(null);
    setError(null);
  };

  // Profile form state
  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [ngoName, setNgoName] = useState(profile?.ngo_name ?? '');

  // Organisation form state
  const [orgName, setOrgName] = useState(organisation?.name ?? '');
  const [orgType, setOrgType] = useState<OrganisationType>(
    organisation?.org_type ?? 'hostel'
  );
  const [orgAddress, setOrgAddress] = useState(organisation?.address ?? '');
  const [orgPhone, setOrgPhone] = useState(organisation?.contact_phone ?? '');

  // Invite code state (Org Admin only)
  const [inviteCode, setInviteCode] = useState<string>('');
  const [loadingInvite, setLoadingInvite] = useState(false);
  const [copied, setCopied] = useState(false);

  const [saving, setSaving] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setFullName(profile?.full_name ?? '');
    setPhone(profile?.phone ?? '');
    setNgoName(profile?.ngo_name ?? '');
  }, [profile]);

  useEffect(() => {
    setOrgName(organisation?.name ?? '');
    setOrgType(organisation?.org_type ?? 'hostel');
    setOrgAddress(organisation?.address ?? '');
    setOrgPhone(organisation?.contact_phone ?? '');
  }, [organisation]);

  useEffect(() => {
    let active = true;
    async function fetchInvite() {
      if (!isOrgAdmin || !organisation?.id || activeTab !== 'invite') return;
      setLoadingInvite(true);
      const res = await organizationService.getInviteCode(organisation.id);
      if (!active) return;
      if (res.error) {
        setError(res.error);
      } else {
        setInviteCode(res.data ?? '');
      }
      setLoadingInvite(false);
    }
    void fetchInvite();
    return () => {
      active = false;
    };
  }, [isOrgAdmin, organisation?.id, activeTab]);

  if (!profile) return null;

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setSaving(true);
    const res = await profileService.updateOwnProfile(profile.id, {
      full_name: fullName,
      phone,
      ngo_name: profile.role === 'ngo_recipient' ? ngoName : undefined,
    });
    setSaving(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    await refreshAccount();
    setMessage('Profile saved successfully.');
  };

  const handleSaveOrganisation = async (e: FormEvent) => {
    e.preventDefault();
    if (!organisation || !isOrgAdmin) return;
    setError(null);
    setMessage(null);
    setSaving(true);
    const res = await organizationService.updateOrganisation(organisation.id, {
      name: orgName,
      orgType,
      address: orgAddress,
      contactPhone: orgPhone,
    });
    setSaving(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    await refreshAccount();
    setMessage('Organisation details updated. Labels now reflect the selected type.');
  };

  const handleCopyCode = async () => {
    if (!inviteCode) return;
    try {
      await navigator.clipboard.writeText(inviteCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not copy automatically. Please highlight and copy the code.');
    }
  };

  const handleRegenerateCode = async () => {
    if (!organisation || !isOrgAdmin) return;
    setError(null);
    setMessage(null);
    setRegenerating(true);
    const res = await organizationService.regenerateInviteCode(organisation.id);
    setRegenerating(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setInviteCode(res.data ?? '');
    setMessage('Invite code regenerated. Previous codes will no longer work.');
  };

  const tabs: Array<{ id: SettingsTab; label: string }> = [
    { id: 'profile', label: 'Profile' },
    { id: 'organisation', label: 'Organisation Details' },
    ...(isOrgAdmin ? [{ id: 'invite' as const, label: 'Invite Code' }] : []),
  ];

  const verificationMeta = VERIFICATION_META[profile.verification_status];
  const orgLabels = getOrgTypeLabels(organisation?.org_type);

  return (
    <AppShell>
      <PageHeader
        title="Settings"
        description="Manage your account profile, organisation details, and staff invite code."
        badges={<Badge tone="brand">{ROLE_META[profile.role].label}</Badge>}
      />

      <div className="mb-6 flex flex-wrap gap-2 border-b border-surface-border pb-3">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setTab(tab.id)}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
              activeTab === tab.id
                ? 'bg-brand-700 text-white'
                : 'bg-white text-slate-700 border border-surface-border hover:bg-brand-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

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

      {activeTab === 'profile' && (
        <Card
          title="Profile"
          description="Your personal details and account role."
          className="max-w-2xl"
        >
          <div className="mb-5 grid gap-3 rounded-lg border border-surface-border bg-surface-base p-4 text-sm sm:grid-cols-2">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Email
              </p>
              <p className="mt-0.5 font-medium text-slate-900">{profile.email}</p>
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Role
              </p>
              <p className="mt-0.5 font-medium text-slate-900">
                {ROLE_META[profile.role].label}
              </p>
            </div>
            {profile.role === 'ngo_recipient' && (
              <div className="sm:col-span-2">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Verification Status
                </p>
                <div className="mt-1">
                  <Badge tone={verificationMeta.tone}>{verificationMeta.label}</Badge>
                </div>
              </div>
            )}
          </div>

          <form onSubmit={handleSaveProfile} className="space-y-4">
            <Input
              label="Full name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
            {profile.role === 'ngo_recipient' && (
              <Input
                label="NGO / Recipient organisation name"
                required
                value={ngoName}
                onChange={(e) => setNgoName(e.target.value)}
              />
            )}
            <Input
              label="Phone number"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="e.g. +91 98765 43210"
            />
            <Button type="submit" loading={saving}>
              Save profile
            </Button>
          </form>
        </Card>
      )}

      {activeTab === 'organisation' && (
        <Card
          title="Organisation Details"
          description={
            organisation
              ? `${orgLabels.typeName} · Labels adapt automatically to ${orgLabels.eventTerm.toLowerCase()}.`
              : 'Organisation association details.'
          }
          className="max-w-2xl"
        >
          {!organisation ? (
            <EmptyState
              compact
              title="No organisation linked"
              description={
                profile.role === 'ngo_recipient'
                  ? 'NGO / Recipient accounts are managed independently and are not attached to a single kitchen organisation.'
                  : 'Platform Admins oversee all organisations from the Platform Admin Dashboard.'
              }
            />
          ) : isOrgAdmin ? (
            <form onSubmit={handleSaveOrganisation} className="space-y-4">
              <Input
                label="Organisation name"
                required
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
              />
              <Select
                label="Organisation type"
                value={orgType}
                onChange={(e) => setOrgType(e.target.value as OrganisationType)}
                options={ORG_TYPE_OPTIONS.map((opt) => ({
                  value: opt.value,
                  label: `${opt.label} — ${opt.description}`,
                }))}
              />
              <Input
                label="Address / campus location"
                value={orgAddress}
                onChange={(e) => setOrgAddress(e.target.value)}
              />
              <Input
                label="Contact phone"
                type="tel"
                value={orgPhone}
                onChange={(e) => setOrgPhone(e.target.value)}
              />
              <Button type="submit" loading={saving}>
                Save organisation details
              </Button>
            </form>
          ) : (
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Organisation Name
                </dt>
                <dd className="mt-1 font-medium text-slate-900">
                  {organisation.name}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Type
                </dt>
                <dd className="mt-1">
                  <Badge tone="neutral">{orgLabels.typeName}</Badge>
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Address
                </dt>
                <dd className="mt-1 text-slate-700">{organisation.address || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Contact Phone
                </dt>
                <dd className="mt-1 text-slate-700">
                  {organisation.contact_phone || '—'}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs text-slate-500">
                  Only your Organisation Admin can edit organisation details.
                </p>
              </div>
            </dl>
          )}
        </Card>
      )}

      {activeTab === 'invite' && isOrgAdmin && (
        <Card
          title="Kitchen Staff Invite Code"
          description="Share this private code with Kitchen Staff so they can join your organisation. Only you and Platform Admins can view or regenerate it."
          className="max-w-2xl"
        >
          <div className="rounded-lg border border-brand-200 bg-brand-50 p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-800">
              Active Invite Code
            </p>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
              <p className="font-mono text-2xl font-bold tracking-widest text-brand-950">
                {loadingInvite ? 'Loading…' : inviteCode || 'Not available'}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!inviteCode || loadingInvite}
                  onClick={() => void handleCopyCode()}
                >
                  {copied ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-700" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" />
                      Copy code
                    </>
                  )}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={regenerating}
                  disabled={loadingInvite}
                  onClick={() => void handleRegenerateCode()}
                >
                  <RefreshCw className="h-4 w-4" />
                  Regenerate
                </Button>
              </div>
            </div>
          </div>

          <p className="mt-4 text-xs leading-relaxed text-slate-600">
            Security note: Invite codes are stored in a dedicated{' '}
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono">
              organization_invites
            </code>{' '}
            table protected by PostgreSQL Row-Level Security. Regenerating creates a
            new code and immediately invalidates the old one.
          </p>
        </Card>
      )}
    </AppShell>
  );
}
