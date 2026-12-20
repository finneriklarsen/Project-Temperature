import { createLocalBackend } from './local';
import { createSupabaseBackend } from './supabase';
import type { Backend } from './types';

const env = import.meta.env;
export const IS_PREVIEW = env.VITE_PREVIEW === '1';

export const backend: Backend = env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY
  ? createSupabaseBackend(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, (env.VITE_SITE_URL || location.origin).replace(/\/$/, '') + '/?app')
  : createLocalBackend(env.VITE_DEMO_ADMIN_CODE || 'mpt-admin');
