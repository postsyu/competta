import { useEffect, useState } from 'react';
import { ApiError, rpc } from '../api';
import { fetchMe, signOut, type OrganizerMe } from '../auth';
import { ErrorBox, Link, Loading, Page } from '../components';
import { t } from '../i18n';
import { navigate } from '../router';

/** 主催者登録（表示名と規約への同意）。F-2・F-3 */
export default function Register() {
  const [me, setMe] = useState<OrganizerMe | null>(null);
  const [name, setName] = useState('');
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const next = new URLSearchParams(location.search).get('next') ?? '/my';
  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/my';

  useEffect(() => {
    fetchMe().then(
      (m) => {
        if (m.status !== 'unregistered') navigate(safeNext, { replace: true });
        setMe(m);
        setName(m.suggested_name ?? '');
      },
      (e) => setError(e instanceof ApiError ? e.code : 'unknown'),
    );
  }, [safeNext]);

  async function submit() {
    if (!me) return;
    setBusy(true);
    setError(null);
    try {
      await rpc('api_register_organizer', { p_display_name: name.trim(), p_terms_version: me.terms_version });
      navigate(safeNext, { replace: true });
    } catch (e) {
      setError(e instanceof ApiError ? e.code : 'unknown');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page title={t('registerTitle')}>
      {error === 'not_authenticated' ? (
        <ErrorBox code={error} />
      ) : !me ? (
        error ? <ErrorBox code={error} /> : <Loading />
      ) : !me.recruiting_open ? (
        <div className="card">
          <p>{t('recruitingClosed')}</p>
          <button className="btn" onClick={() => signOut().then(() => navigate('/'))}>
            {t('logout')}
          </button>
        </div>
      ) : (
        <div className="card form">
          <label>
            {t('displayName')}
            <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
            <small className="muted">{t('displayNameHint')}</small>
          </label>
          <label className="inline">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} style={{ width: 'auto' }} />
            <span>
              <Link href="/terms">{t('terms')}</Link>・<Link href="/privacy">{t('privacy')}</Link>
              {'　'}
              {t('agreeTerms')}
            </span>
          </label>
          {error && <ErrorBox code={error} />}
          <button className="btn primary big" disabled={busy || !agree || !name.trim()} onClick={submit}>
            {busy ? t('saving') : t('registerButton')}
          </button>
        </div>
      )}
    </Page>
  );
}
