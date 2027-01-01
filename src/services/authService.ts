import type { Session, User } from '@supabase/supabase-js';
import type { ServiceResult, SignupRole } from '../types';
import { extractErrorMessage, getSupabaseClient } from './supabaseClient';

export interface SignUpInput {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
  role: SignupRole;
  ngoName?: string;
}

export interface SignUpOutcome {
  user: User | null;
  session: Session | null;
  needsEmailConfirmation: boolean;
}

export const authService = {
  async getSession(): Promise<ServiceResult<Session | null>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: null };
    }
    const { data, error } = await client.auth.getSession();
    if (error) {
      return { data: null, error: error.message };
    }
    return { data: data.session, error: null };
  },

  onAuthStateChange(callback: (event: string, session: Session | null) => void) {
    const client = getSupabaseClient();
    if (!client) {
      return () => undefined;
    }
    const { data } = client.auth.onAuthStateChange(callback);
    return () => data.subscription.unsubscribe();
  },

  async signUp(input: SignUpInput): Promise<ServiceResult<SignUpOutcome>> {
    const client = getSupabaseClient();
    if (!client) {
      return {
        data: null,
        error: 'Supabase is not configured yet. Please add your URL and public key to .env first.',
      };
    }

    try {
      const { data, error } = await client.auth.signUp({
        email: input.email.trim(),
        password: input.password,
        options: {
          data: {
            full_name: input.fullName.trim(),
            phone: (input.phone ?? '').trim(),
            role: input.role,
            ngo_name: input.role === 'ngo_recipient' ? (input.ngoName ?? '').trim() : '',
          },
        },
      });

      if (error) {
        return { data: null, error: error.message };
      }

      return {
        data: {
          user: data.user,
          session: data.session,
          needsEmailConfirmation: Boolean(data.user && !data.session),
        },
        error: null,
      };
    } catch (err) {
      return { data: null, error: extractErrorMessage(err) };
    }
  },

  async signIn(email: string, password: string): Promise<ServiceResult<Session | null>> {
    const client = getSupabaseClient();
    if (!client) {
      return {
        data: null,
        error: 'Supabase is not configured yet. Please add your URL and public key to .env first.',
      };
    }

    try {
      const { data, error } = await client.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        return { data: null, error: error.message };
      }

      return { data: data.session, error: null };
    } catch (err) {
      return { data: null, error: extractErrorMessage(err) };
    }
  },

  async signOut(): Promise<ServiceResult<null>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: null };
    }
    const { error } = await client.auth.signOut();
    return { data: null, error: error ? error.message : null };
  },
};
