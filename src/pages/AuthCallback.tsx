import { useEffect, useState } from 'react';
import { fetchMe, takeNext, useSession } from '../auth';
import { Link } from '../components';
import { t } from '../i18n';
import { navigate } from '../router';

/**
 * Googleログインの戻り先（/auth/callback?code=...）。
 * Supabase のクライアントが code をセッションに交換したら、登録状況を見て次の画面へ移る
 */
export default function AuthCallback() {
  const { session, ready } = useSession();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!ready) return;
    if (!session) {
      // 交換に少し時間がかかることがあるので、少し待ってから失敗とする
      const timer = setTimeout(() => setFailed(true), 5000);
      return () => clearTimeout(timer);
    }
    fetchMe().then(
      (me) => {
        const next = takeNext();
        if (me.status === 'unregistered') navigate(`/register?next=${encodeURIComponent(next)}`, { replace: true });
        else navigate(next, { replace: true });
      },
      () => setFailed(true),
    );
  }, [ready, session]);

  return (
    <div className="login">
      <div className="login-logo">⛳</div>
      {failed ? (
        <>
          <p>{t('signInFailed')}</p>
          <Link href="/" className="btn">
            {t('toTop')}
          </Link>
        </>
      ) : (
        <p className="muted">{t('signingIn')}</p>
      )}
    </div>
  );
}
