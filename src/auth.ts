import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { rpc } from './api';
import { supabase } from './supabase';

export interface OrganizerMe {
  status: 'unregistered' | 'active' | 'suspended';
  is_admin: boolean;
  organizer?: { id: string; display_name: string; email: string };
  recruiting_open?: boolean;
  terms_version?: string;
  suggested_name?: string;
}

const NEXT_KEY = 'competta.next';

/** Googleでログインする。ログイン後に戻る画面（next）を覚えておく */
export function rememberNext(next: string) {
  try {
    sessionStorage.setItem(NEXT_KEY, next.startsWith('/') && !next.startsWith('//') ? next : '/my');
  } catch {
    /* 覚えられなければマイページに戻る */
  }
}

/** 従来の OAuth リダイレクトでログインする（VITE_GOOGLE_CLIENT_ID がないときの予備） */
export async function signInWithGoogle(next = '/my') {
  if (!supabase) return;
  rememberNext(next);
  await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${location.origin}/auth/callback` },
  });
}

/** ログイン後に戻る画面（一度読んだら消す） */
export function takeNext(): string {
  try {
    const v = sessionStorage.getItem(NEXT_KEY);
    sessionStorage.removeItem(NEXT_KEY);
    if (v && v.startsWith('/') && !v.startsWith('//')) return v;
  } catch {
    /* 何もしない */
  }
  return '/my';
}

export async function signOut() {
  await supabase?.auth.signOut();
}

/** ログイン状態（Supabase のセッション）を見張る */
export function useSession(): { session: Session | null; ready: boolean } {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(!supabase);
  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      setReady(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  return { session, ready };
}

export function fetchMe(): Promise<OrganizerMe> {
  return rpc<OrganizerMe>('api_organizer_me');
}
