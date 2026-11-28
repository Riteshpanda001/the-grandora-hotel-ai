import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Supabase client configuration for The Grandora Hotel.
 *
 * Reads client-safe public keys:
 * - VITE_SUPABASE_URL: The unique project URL
 * - VITE_SUPABASE_PUBLISHABLE_KEY: The public/publishable anon key
 *
 * Note: Never expose service-role keys or backend secrets in frontend code.
 */

const rawSupabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim() || '';
const rawPublishableKey = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ||
  import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ||
  ''
);

export interface SupabaseConfigStatus {
  isConfigured: boolean;
  error: string | null;
  supabaseUrl: string;
}

/**
 * Validates whether Supabase environment variables are present and not default placeholders.
 */
export function validateSupabaseConfig(): SupabaseConfigStatus {
  const isUrlValid = Boolean(
    rawSupabaseUrl &&
    !rawSupabaseUrl.includes('your-project-id') &&
    (rawSupabaseUrl.startsWith('http://') || rawSupabaseUrl.startsWith('https://'))
  );

  const isKeyValid = Boolean(
    rawPublishableKey &&
    !rawPublishableKey.includes('your-supabase-publishable-key') &&
    rawPublishableKey.length > 10
  );

  if (!isUrlValid && !isKeyValid) {
    return {
      isConfigured: false,
      error:
        'Missing Supabase configuration. Please define VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in frontend/.env.',
      supabaseUrl: '',
    };
  }

  if (!isUrlValid) {
    return {
      isConfigured: false,
      error:
        'Invalid or missing VITE_SUPABASE_URL. Please set a valid Supabase project URL (e.g. https://xyzcompany.supabase.co) in frontend/.env.',
      supabaseUrl: '',
    };
  }

  if (!isKeyValid) {
    return {
      isConfigured: false,
      error:
        'Invalid or missing VITE_SUPABASE_PUBLISHABLE_KEY. Please provide your Supabase publishable/anon key in frontend/.env.',
      supabaseUrl: rawSupabaseUrl,
    };
  }

  return {
    isConfigured: true,
    error: null,
    supabaseUrl: rawSupabaseUrl,
  };
}

export const supabaseConfig = validateSupabaseConfig();
export const isSupabaseConfigured = supabaseConfig.isConfigured;
export const supabaseConfigError = supabaseConfig.error;

// Initialize the single centralized client instance
// If unconfigured, a safe placeholder client is initialized to avoid breaking the bundle on mount
export const supabase: SupabaseClient = createClient(
  isSupabaseConfigured ? rawSupabaseUrl : 'https://placeholder.supabase.co',
  isSupabaseConfigured ? rawPublishableKey : 'placeholder-anon-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: 'grandora_supabase_auth_token',
    },
  }
);
