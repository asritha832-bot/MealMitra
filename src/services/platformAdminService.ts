import type {
  Organisation,
  PlatformSummaryStats,
  Profile,
  ServiceResult,
  VerificationStatus,
} from '../types';
import { extractErrorMessage, getSupabaseClient } from './supabaseClient';

export const platformAdminService = {
  async getSummaryStats(): Promise<ServiceResult<PlatformSummaryStats>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const [orgsRes, profilesRes] = await Promise.all([
        client.from('organizations').select('id', { count: 'exact', head: true }),
        client.from('profiles').select('role, verification_status'),
      ]);

      if (orgsRes.error) {
        return { data: null, error: orgsRes.error.message };
      }
      if (profilesRes.error) {
        return { data: null, error: profilesRes.error.message };
      }

      const rows = (profilesRes.data ?? []) as Array<{
        role: string;
        verification_status: VerificationStatus;
      }>;

      const ngoRows = rows.filter((r) => r.role === 'ngo_recipient');

      return {
        data: {
          organisationCount: orgsRes.count ?? 0,
          orgAdminCount: rows.filter((r) => r.role === 'org_admin').length,
          kitchenStaffCount: rows.filter((r) => r.role === 'kitchen_staff').length,
          ngoPendingCount: ngoRows.filter((r) => r.verification_status === 'pending').length,
          ngoVerifiedCount: ngoRows.filter((r) => r.verification_status === 'verified').length,
          ngoTotalCount: ngoRows.length,
        },
        error: null,
      };
    } catch (err) {
      return { data: null, error: extractErrorMessage(err) };
    }
  },

  async listOrganisations(): Promise<ServiceResult<Organisation[]>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client
        .from('organizations')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) {
        return { data: null, error: error.message };
      }
      return { data: (data ?? []) as Organisation[], error: null };
    } catch (err) {
      return { data: null, error: extractErrorMessage(err) };
    }
  },

  async listNgoRecipients(): Promise<ServiceResult<Profile[]>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client
        .from('profiles')
        .select('*')
        .eq('role', 'ngo_recipient')
        .order('created_at', { ascending: false });

      if (error) {
        return { data: null, error: error.message };
      }
      return { data: (data ?? []) as Profile[], error: null };
    } catch (err) {
      return { data: null, error: extractErrorMessage(err) };
    }
  },

  async setNgoVerification(
    profileId: string,
    status: Exclude<VerificationStatus, 'not_applicable'>
  ): Promise<ServiceResult<Profile>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client.rpc('platform_set_ngo_verification', {
        p_profile_id: profileId,
        p_status: status,
      });

      if (error) {
        return { data: null, error: error.message };
      }
      return { data: data as Profile, error: null };
    } catch (err) {
      return { data: null, error: extractErrorMessage(err) };
    }
  },
};
