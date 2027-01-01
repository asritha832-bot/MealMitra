import type { ServiceResult } from '../types';
import { STORAGE_BUCKET } from './config';
import { extractErrorMessage, getSupabaseClient } from './supabaseClient';

/**
 * Supabase Storage service scoped to the private "mealmitra-files" bucket.
 * Folder convention: "<auth_user_id>/<category>/<filename>" to satisfy RLS policies.
 * Ready for future NGO documents, profile photos, and food safety evidence uploads.
 */
export const storageService = {
  async uploadUserFile(
    userId: string,
    category: 'documents' | 'safety' | 'avatars',
    file: File
  ): Promise<ServiceResult<string>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const path = `${userId}/${category}/${Date.now()}_${safeName}`;
      const { error } = await client.storage
        .from(STORAGE_BUCKET)
        .upload(path, file, { upsert: false });

      if (error) {
        return { data: null, error: error.message };
      }
      return { data: path, error: null };
    } catch (err) {
      return { data: null, error: extractErrorMessage(err) };
    }
  },

  async createSignedUrl(
    filePath: string,
    expiresInSeconds = 300
  ): Promise<ServiceResult<string>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: 'Supabase is not configured yet.' };
    }

    try {
      const { data, error } = await client.storage
        .from(STORAGE_BUCKET)
        .createSignedUrl(filePath, expiresInSeconds);

      if (error) {
        return { data: null, error: error.message };
      }
      return { data: data.signedUrl, error: null };
    } catch (err) {
      return { data: null, error: extractErrorMessage(err) };
    }
  },
};
