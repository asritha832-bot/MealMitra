import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import type { Organisation, Profile } from '../types';
import {
  authService,
  isSupabaseConfigured,
  organizationService,
  profileService,
} from '../services';

interface AuthContextValue {
  configured: boolean;
  loading: boolean;
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  organisation: Organisation | null;
  authError: string | null;
  refreshAccount: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [organisation, setOrganisation] = useState<Organisation | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadAccountData = useCallback(async (activeSession: Session | null) => {
    if (!activeSession?.user) {
      setProfile(null);
      setOrganisation(null);
      setAuthError(null);
      setProfileLoading(false);
      return;
    }

    setProfileLoading(true);
    const profileRes = await profileService.getProfileById(activeSession.user.id);
    if (profileRes.error || !profileRes.data) {
      setProfile(null);
      setOrganisation(null);
      setAuthError(
        profileRes.error ??
          'Your user profile could not be loaded. Confirm that supabase/schema.sql was run in Supabase.'
      );
      setProfileLoading(false);
      return;
    }

    setAuthError(null);
    setProfile(profileRes.data);

    if (profileRes.data.organization_id) {
      const orgRes = await organizationService.getById(profileRes.data.organization_id);
      setOrganisation(orgRes.data ?? null);
    } else {
      setOrganisation(null);
    }
    setProfileLoading(false);
  }, []);

  const refreshAccount = useCallback(async () => {
    if (!isSupabaseConfigured) {
      return;
    }
    const { data } = await authService.getSession();
    setSession(data);
    await loadAccountData(data);
  }, [loadAccountData]);

  const signOut = useCallback(async () => {
    await authService.signOut();
    setSession(null);
    setProfile(null);
    setOrganisation(null);
    setAuthError(null);
  }, []);

  useEffect(() => {
    let active = true;

    async function init() {
      if (!isSupabaseConfigured) {
        setLoading(false);
        return;
      }

      const sessionRes = await authService.getSession();
      if (!active) return;

      setSession(sessionRes.data);
      await loadAccountData(sessionRes.data);
      if (active) {
        setLoading(false);
      }
    }

    init();

    const unsubscribe = authService.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      if (nextSession?.user) {
        setProfileLoading(true);
      }
      void loadAccountData(nextSession);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [loadAccountData]);

  const value: AuthContextValue = {
    configured: isSupabaseConfigured,
    loading: loading || profileLoading,
    session,
    user: session?.user ?? null,
    profile,
    organisation,
    authError,
    refreshAccount,
    signOut,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider.');
  }
  return ctx;
}
