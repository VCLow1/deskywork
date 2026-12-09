import { createClient } from '@supabase/supabase-js';
import { createSchemaResilientFetch, patchPostgrestPromiseMethods } from './utils/schemaResilientFetch';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://your-supabase-project.supabase.co';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'your-supabase-anon-key';

export const supabase = patchPostgrestPromiseMethods(
  createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: true,
    },
    global: {
      fetch: createSchemaResilientFetch(),
    },
  })
);
