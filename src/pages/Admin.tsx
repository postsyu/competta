import { useCallback, useEffect, useState } from 'react';
import { ApiError, rpc } from '../api';
import { useSession } from '../auth';
import { ErrorBox, Loading, Page, Switch, toast } from '../components';
import { t } from '../i18n';

interface Overview {
  recruiting: boolean;
  recruiting_open: boolean;
  contact_enabled: boolean;
  contact_url: string;
  organizers: number;
  max_organizers: number;
  compes_this_month: number;
  compes_active: number;
  compes_total: number;
  db_size_bytes: number;
}

interface OrganizerRow {
  id: string;
  display_name: string;
  email: string;
  status: 'active' | 'suspended';
  created_at: string;
  last_login_at: string;
  compes: number;
}

const date = (iso: string) => new Date(iso).toLocaleDateString('ja-JP');

/** 全体管理（募集・お問い合わせ・主催者・利用状況）。F-29〜F-33 */
export default function Admin() {
  const { session, ready } = useSession();
  const [ov, setOv] = useState<Overview | null>(null);
  const [orgs, setOrgs] = useState<OrganizerRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState({ recruiting: true, contact_enabled: false, contact_url: '' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [o, list] = await Promise.all([rpc<Overview>('api_admin_overview'), rpc<OrganizerRow[]>('api_admin_organizers')]);
      setOv(o);
      setOrgs(list);
      setSettings({ recruiting: o.recruiting, contact_enabled: o.contact_enabled, contact_url: o.contact_url });
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.code : 'unknown');
    }
  }, []);

  useEffect(() => {
    if (ready && session) load();
    if (ready && !session) setError('not_authenticated');
  }, [ready, session, load]);

  const saveSettings = async () => {
    setBusy(true);
    setError(null);
    try {
      await rpc('api_admin_update_settings', {
        p_recruiting: settings.recruiting,
        p_contact_enabled: settings.contact_enabled,
        p_contact_url: settings.contact_url.trim(),
      });
      toast(t('saved'));
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.code : 'unknown');
    } finally {
      setBusy(false);
    }
  };

  const setStatus = async (o: OrganizerRow, status: OrganizerRow['status']) => {
    const msg = status === 'suspended' ? t('confirmSuspend', { name: o.display_name }) : t('confirmResume', { name: o.display_name });
    if (!window.confirm(msg)) return;
    try {
      await rpc('api_admin_set_organizer_status', { p_id: o.id, p_status: status });
      toast(t('saved'));
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.code : 'unknown');
    }
  };

  const changed =
    !!ov &&
    (settings.recruiting !== ov.recruiting ||
      settings.contact_enabled !== ov.contact_enabled ||
      settings.contact_url.trim() !== ov.contact_url);

  return (
    <Page title={t('adminTitle')} back="/my">
      {error && <ErrorBox code={error} onRetry={error === 'forbidden' ? undefined : load} />}
      {!ov && !error && <Loading />}
      {ov && orgs && (
        <>
          <section className="card">
            <h2>{t('usageTitle')}</h2>
            <ul className="stat-list">
              <li>
                <span>{t('statOrganizers')}</span>
                <strong>
                  {ov.organizers} / {ov.max_organizers}
                </strong>
              </li>
              <li>
                <span>{t('statCompesMonth')}</span>
                <strong>{ov.compes_this_month}</strong>
              </li>
              <li>
                <span>{t('statCompesActive')}</span>
                <strong>{ov.compes_active}</strong>
              </li>
              <li>
                <span>{t('statCompesTotal')}</span>
                <strong>{ov.compes_total}</strong>
              </li>
              <li>
                <span>{t('statDbSize')}</span>
                <strong>{(ov.db_size_bytes / 1024 / 1024).toFixed(1)} MB / 500 MB</strong>
              </li>
            </ul>
          </section>

          <section className="card">
            <h2>{t('adminSettings')}</h2>
            <div className="switch-list">
              <Switch label={t('recruitingSwitch')} on={settings.recruiting} onChange={(v) => setSettings({ ...settings, recruiting: v })} />
              <Switch
                label={t('contactSwitch')}
                on={settings.contact_enabled}
                onChange={(v) => setSettings({ ...settings, contact_enabled: v })}
              />
            </div>
            {settings.recruiting && !ov.recruiting_open && <p className="notice">{t('recruitingFull')}</p>}
            <div className="form">
              <label>
                {t('contactUrl')}
                <input
                  value={settings.contact_url}
                  inputMode="url"
                  placeholder="https://forms.gle/..."
                  onChange={(e) => setSettings({ ...settings, contact_url: e.target.value })}
                />
                <small className="muted">{t('contactUrlHint')}</small>
              </label>
              <button className="btn primary" disabled={busy || !changed} onClick={saveSettings}>
                {busy ? t('saving') : t('save')}
              </button>
            </div>
          </section>

          <section className="card">
            <h2>{t('organizersTitle', { n: orgs.length })}</h2>
            <ul className="list">
              {orgs.map((o) => (
                <li key={o.id} className="list-item admin-org">
                  <span className="list-main">
                    <strong>
                      {o.display_name}
                      {o.status === 'suspended' && <span className="badge badge-finished"> {t('suspended')}</span>}
                    </strong>
                    <small>{o.email}</small>
                    <small>{t('orgMeta', { created: date(o.created_at), login: date(o.last_login_at), n: o.compes })}</small>
                  </span>
                  {o.id === session?.user.id ? null : o.status === 'active' ? (
                    <button className="btn small danger" onClick={() => setStatus(o, 'suspended')}>
                      {t('suspend')}
                    </button>
                  ) : (
                    <button className="btn small" onClick={() => setStatus(o, 'active')}>
                      {t('resume')}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </Page>
  );
}
