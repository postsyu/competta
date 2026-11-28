import { useEffect, useState } from 'react';
import { ApiError, rpc } from '../api';
import { fetchMe, signInWithGoogle, signOut, useSession, type OrganizerMe } from '../auth';
import { ErrorBox, Loading, Page, toast } from '../components';
import { t } from '../i18n';
import { navigate } from '../router';

/** アカウント設定（表示名の変更・ログアウト・退会）。F-5・F-6 */
export default function Account() {
  const { session, ready } = useSession();
  const [me, setMe] = useState<OrganizerMe | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmText, setConfirmText] = useState('');

  useEffect(() => {
    if (!ready || !session) return;
    fetchMe().then(
      (m) => {
        if (m.status === 'unregistered') navigate('/register?next=/my/settings', { replace: true });
        setMe(m);
        setName(m.organizer?.display_name ?? '');
      },
      (e) => setError(e instanceof ApiError ? e.code : 'unknown'),
    );
  }, [ready, session]);

  if (ready && !session) {
    return (
      <Page title={t('accountTitle')} back="/my">
        <div className="card center">
          <button className="btn primary big" onClick={() => signInWithGoogle('/my/settings')}>
            {t('loginWithGoogle')}
          </button>
        </div>
      </Page>
    );
  }

  const saveName = async () => {
    setBusy(true);
    setError(null);
    try {
      await rpc('api_update_organizer', { p_display_name: name.trim() });
      toast(t('saved'));
    } catch (e) {
      setError(e instanceof ApiError ? e.code : 'unknown');
    } finally {
      setBusy(false);
    }
  };

  const deleteAccount = async () => {
    if (!window.confirm(t('confirmDeleteAccount'))) return;
    setBusy(true);
    setError(null);
    try {
      await rpc('api_delete_organizer');
      await signOut();
      navigate('/', { replace: true });
    } catch (e) {
      setError(e instanceof ApiError ? e.code : 'unknown');
      setBusy(false);
    }
  };

  return (
    <Page title={t('accountTitle')} back="/my">
      {error && <ErrorBox code={error} />}
      {!me ? (
        !error && <Loading />
      ) : (
        <>
          {me.status === 'suspended' && <p className="notice">{t('suspendedAccount')}</p>}
          {me.status === 'active' && (
            <section className="card form">
              <h2>{t('displayName')}</h2>
              <label>
                <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} aria-label={t('displayName')} />
                <small className="muted">{t('displayNameHint')}</small>
              </label>
              <button
                className="btn primary"
                disabled={busy || !name.trim() || name.trim() === me.organizer?.display_name}
                onClick={saveName}
              >
                {busy ? t('saving') : t('save')}
              </button>
            </section>
          )}

          <section className="card form">
            <h2>{t('googleAccount')}</h2>
            <p className="muted">{me.organizer?.email}</p>
            <button className="btn" onClick={() => signOut().then(() => navigate('/'))}>
              {t('logout')}
            </button>
          </section>

          <section className="card form">
            <h2>{t('deleteAccountTitle')}</h2>
            <p className="hint">{t('deleteAccountHint')}</p>
            <label>
              {t('deleteAccountConfirmLabel')}
              <input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" />
            </label>
            <button className="btn danger block" disabled={busy || confirmText.trim() !== t('deleteAccountWord')} onClick={deleteAccount}>
              {t('deleteAccountButton')}
            </button>
          </section>
        </>
      )}
    </Page>
  );
}
