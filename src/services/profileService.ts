import type { Profile, ServiceResult } from '../types';
import { extractErrorMessage, getSupabaseClient } from './supabaseClient';

export interface UpdateProfileInput {
  full_name: string;
  phone: string;
  ngo_name?: string;
}

export const profileService = {
  async getProfileById(userId: string): Promise<ServiceResult<Profile>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single();

      if (error) {
        return { data: null, error: error.message };
      }
      return { data: data as Profile, error: null };
    } catch (err) {
      return { data: null, error: extractErrorMessage(err) };
    }
  },

  async updateOwnProfile(
    userId: string,
    updates: UpdateProfileInput
  ): Promise<ServiceResult<Profile>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const payload: Record<string, string> = {
        full_name: updates.full_name.trim(),
        phone: updates.phone.trim(),
      };
      if (updates.ngo_name !== undefined) {
        payload.ngo_name = updates.ngo_name.trim();
      }

      const { data, error } = await client
        .from('profiles')
        .update(payload)
        .eq('id', userId)
        .select('*')
        .single();

      if (error) {
        return { data: null, error: error.message };
      }
      return { data: data as Profile, error: null };
    } catch (err) {
      return { data: null, error: extractErrorMessage(err) };
    }
  },
};
