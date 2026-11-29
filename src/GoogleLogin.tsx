import { useEffect, useRef, useState } from 'react';
import { rememberNext } from './auth';
import { toast } from './components';
import { t } from './i18n';
import { navigate } from './router';
import { supabase } from './supabase';

/**
 * Googleでログインするボタン。
 * VITE_GOOGLE_CLIENT_ID があるときは Google の公式ボタン（Google Identity Services）を出し、
 * 受け取った ID トークンを Supabase に渡してログインする（リダイレクトURIに supabase.co を使わない）。
 * Google のスクリプトを読めないとき（通信が不安定、広告ブロックなど）は、読み込み直しを案内する。
 * （以前の OAuth リダイレクト方式は、Google 側のリダイレクトURIを外したため使わない）
 */
const CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim();
const GIS_ENABLED = /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(CLIENT_ID);
const GIS_SRC = 'https://accounts.google.com/gsi/client';

interface GoogleId {
  initialize(cfg: Record<string, unknown>): void;
  renderButton(el: HTMLElement, opts: Record<string, unknown>): void;
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

let loading: Promise<void> | null = null;
function loadGis(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = GIS_SRC;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => {
        loading = null;
        reject(new Error('gis'));
      };
      document.head.appendChild(s);
    });
  }
  return loading;
}

/** nonce：Google には SHA-256 のハッシュを、Supabase には元の値を渡す */
async function makeNonce(): Promise<{ raw: string; hashed: string }> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const raw = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  const hashed = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return { raw, hashed };
}

export default function GoogleLogin({ next, className = 'btn primary big' }: { next: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(!GIS_ENABLED);

  useEffect(() => {
    if (!GIS_ENABLED || !supabase) return;
    let cancelled = false;
    (async () => {
      try {
        const [{ raw, hashed }] = await Promise.all([makeNonce(), loadGis()]);
        const gid = window.google?.accounts?.id;
        if (cancelled || !box.current || !gid) return;
        gid.initialize({
          client_id: CLIENT_ID,
          nonce: hashed,
          ux_mode: 'popup',
          auto_select: false,
          itp_support: true,
          use_fedcm_for_button: true,
          callback: async (res: { credential?: string }) => {
            if (!res.credential || !supabase) return;
            const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: res.credential, nonce: raw });
            if (error) {
              toast(t('loginFailed'), 'error');
              return;
            }
            rememberNext(next);
            navigate('/auth/callback');
          },
        });
        const width = Math.min(320, Math.max(200, box.current.clientWidth || 280));
        gid.renderButton(box.current, { type: 'standard', theme: 'outline', size: 'large', shape: 'pill', text: 'signin_with', locale: 'ja', width });
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [next]);

  if (failed) {
    return (
      <div className="gis-failed">
        <p className="notice">{t(GIS_ENABLED ? 'gisLoadFailed' : 'gisNotConfigured')}</p>
        {GIS_ENABLED && (
          <button className={className} onClick={() => location.reload()}>
            {t('reload')}
          </button>
        )}
      </div>
    );
  }
  return <div ref={box} className="gis-button" />;
}
