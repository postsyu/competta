import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// URL は「https://xxx.supabase.co」「…/」「…/rest/v1」のどれで登録されていても動くようにそろえる
const URL_ = (import.meta.env.VITE_SUPABASE_URL as string | undefined)
  ?.trim()
  .replace(/\/+$/, '')
  .replace(/\/rest\/v1$/, '');
const KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();

export const configured = !!URL_ && !!KEY;

/**
 * Supabase のクライアント。
 * 主催者は Google でログインすると、以後の呼び出しに自動でログイン情報（JWT）が付く。
 * PKCE 方式で、ログイン後は /auth/callback?code=... に戻ってくる（パス方式のルーティングと衝突しない）
 */
export const supabase: SupabaseClient | null = configured
  ? createClient(URL_!, KEY!, {
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null;
