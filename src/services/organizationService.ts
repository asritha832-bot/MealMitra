import type { Organisation, OrganisationType, Profile, ServiceResult } from '../types';
import { extractErrorMessage, getSupabaseClient } from './supabaseClient';

export interface CreateOrganisationInput {
  name: string;
  orgType: OrganisationType;
  address?: string;
  contactPhone?: string;
}

export interface UpdateOrganisationInput {
  name: string;
  orgType: OrganisationType;
  address: string;
  contactPhone: string;
}

export const organizationService = {
  async getById(organizationId: string): Promise<ServiceResult<Organisation>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client
        .from('organizations')
        .select('*')
        .eq('id', organizationId)
        .single();

      if (error) {
        return { data: null, error: error.message };
      }
      return { data: data as Organisation, error: null };
    } catch (err) {
      return { data: null, error: extractErrorMessage(err) };
    }
  },

  async createForAdmin(
    input: CreateOrganisationInput
  ): Promise<ServiceResult<{ organization: Organisation; inviteCode: string }>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client.rpc('create_organization_for_admin', {
        p_name: input.name.trim(),
        p_org_type: input.orgType,
        p_address: (input.address ?? '').trim(),
        p_contact_phone: (input.contactPhone ?? '').trim(),
      });

      if (error) {
        return { data: null, error: error.message };
      }

      const result = data as { organization: Organisation; invite_code: string };
      return {
        data: {
          organization: result.organization,
          inviteCode: result.invite_code,
        },
        error: null,
      };
    } catch (err) {
      return { data: null, error: extractErrorMessage(err) };
    }
  },

  async joinByInviteCode(code: string): Promise<ServiceResult<Organisation>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client.rpc('join_organization_by_code', {
        p_code: code.trim(),
      });

      if (error) {
        return { data: null, error: error.message };
      }

      return { data: data as Organisation, error: null };
    } catch (err) {
      return { data: null, error: extractErrorMessage(err) };
    }
  },

  async updateOrganisation(
    organizationId: string,
    input: UpdateOrganisationInput
  ): Promise<ServiceResult<Organisation>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client
        .from('organizations')
        .update({
          name: input.name.trim(),
          org_type: input.orgType,
          address: input.address.trim(),
          contact_phone: input.contactPhone.trim(),
        })
        .eq('id', organizationId)
        .select('*')
        .single();

      if (error) {
        return { data: null, error: error.message };
      }
      return { data: data as Organisation, error: null };
    } catch (err) {
      return { data: null, error: extractErrorMessage(err) };
    }
  },

  async getInviteCode(organizationId: string): Promise<ServiceResult<string>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client
        .from('organization_invites')
        .select('code')
        .eq('organization_id', organizationId)
        .single();

      if (error) {
        return { data: null, error: error.message };
      }
      return { data: (data as { code: string }).code, error: null };
    } catch (err) {
      return { data: null, error: extractErrorMessage(err) };
    }
  },

  async regenerateInviteCode(organizationId: string): Promise<ServiceResult<string>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client.rpc('regenerate_invite_code', {
        p_organization_id: organizationId,
      });

      if (error) {
        return { data: null, error: error.message };
      }
      return { data: String(data), error: null };
    } catch (err) {
      return { data: null, error: extractErrorMessage(err) };
    }
  },

  async listMembersForAdmin(organizationId: string): Promise<ServiceResult<Profile[]>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client
        .from('profiles')
        .select('*')
        .eq('organization_id', organizationId)
        .order('created_at', { ascending: true });

      if (error) {
        return { data: null, error: error.message };
      }
      return { data: (data ?? []) as Profile[], error: null };
    } catch (err) {
      return { data: null, error: extractErrorMessage(err) };
    }
  },
};
