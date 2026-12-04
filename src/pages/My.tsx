import { useCallback, useEffect, useState } from 'react';
import { ApiError, rpc } from '../api';
import { fetchMe, useSession } from '../auth';
import { ErrorBox, Link, Loading, Page, Switch } from '../components';
import AdSlot from '../AdSlot';
import GoogleLogin from '../GoogleLogin';
import { t } from '../i18n';
import { navigate } from '../router';

interface CompeSummary {
  id: string;
  name: string;
  event_date: string;
  course: string;
  status: 'preparing' | 'active' | 'finished';
  delete_on: string;
  members: number;
  checklist: { total: number; remaining: number; overdue: number } | null;
  scoring: { published: boolean; entered: number } | null;
}

interface MyCompetitions {
  competitions: CompeSummary[];
  open_count: number;
  max_open: number;
}

/** 主催者マイページ（コンペ一覧と新規作成）。F-7・F-8 */
export default function My() {
  const { session, ready } = useSession();
  const [data, setData] = useState<MyCompetitions | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: '', date: '', course: '', checklist: false, scoring: false, source: '' });
  const [busy, setBusy] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  const load = useCallback(() => {
    setError(null);
    rpc<MyCompetitions>('api_my_competitions').then(setData, (e) => {
      const code = e instanceof ApiError ? e.code : 'unknown';
      if (code === 'not_registered') navigate('/register?next=/my', { replace: true });
      else setError(code);
    });
  }, []);

  useEffect(() => {
    if (ready && session) {
      load();
      fetchMe().then((m) => setIsAdmin(m.is_admin), () => setIsAdmin(false));
    }
  }, [ready, session, load]);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const id = await rpc<string>('api_create_competition', {
        p_name: form.name.trim(),
        p_event_date: form.date,
        p_course: form.course.trim(),
        // オフのときは引数を送らない（DB の既定値はオフ）
        ...(form.checklist ? { p_checklist: true } : {}),
      });
      // スコアと表彰式（4.11）：使うならオンにして、選んだ所からハンデ（と参加者）をコピー
      if (form.scoring) {
        await rpc('api_set_scoring', { p_id: id, p_on: true });
        if (form.source) await rpc('api_copy_handicaps', { p_id: id, p_source: form.source });
      }
      navigate(`/c/${id}/home`);
    } catch (e) {
      setError(e instanceof ApiError ? e.code : 'unknown');
    } finally {
      setBusy(false);
    }
  }

  if (ready && !session) {
    return (
      <Page help="manual#create" title={t('myPage')}>
        <div className="card center">
          <GoogleLogin next={'/my'} className="btn primary big" />
        </div>
      </Page>
    );
  }


  return (
    <Page help="manual#create" title={t('myPage')}>
      {error && <ErrorBox code={error} onRetry={error === 'suspended' ? undefined : load} />}
      {!data ? (
        !error && <Loading />
      ) : (
        <>
          <section className="card">
            <h2>{t('myCompes')}</h2>
            <p className="muted">{t('openCount', { n: data.open_count, max: data.max_open })}</p>
            {data.competitions.length === 0 ? (
              <p className="muted">{t('noCompes')}</p>
            ) : (
              <ul className="list">
                {data.competitions.map((c) => (
                  <li key={c.id} className="list-item has-cl">
                    <Link href={`/c/${c.id}/home`} className="compe-row">
                      <span className="list-main">
                        <strong>{c.name}</strong>
                        <small>
                          {c.event_date} {c.course} ・ {t('membersN', { n: c.members })}
                        </small>
                        <small>{t('deleteOn', { date: c.delete_on })}</small>
                      </span>
                      <span className={`badge badge-${c.status}`}>{t(`status_${c.status}`)}</span>
                    </Link>
                    <div className="row-actions">
                      <Link href={`/c/${c.id}`} className="chip">
                        ✎ {t('openInput')}
                      </Link>
                      {c.scoring && (
                        <Link href={`/c/${c.id}/awards`} className={c.scoring.published ? 'chip on' : 'chip'}>
                          🏆 {c.scoring.published ? t('publishedShort') : t('openAwards')}
                        </Link>
                      )}
                      {c.checklist && (
                        <Link href={`/c/${c.id}/checklist`} className={`chip${c.checklist.overdue > 0 ? ' warn' : ''}`}>
                          ☑{' '}
                          {c.checklist.remaining === 0
                            ? t('checklistDoneBadge')
                            : c.checklist.overdue > 0
                              ? t('checklistBadgeOverdue', { n: c.checklist.remaining, m: c.checklist.overdue })
                              : t('checklistBadge', { n: c.checklist.remaining })}
                        </Link>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {creating ? (
            <section className="card form">
              <label>
                {t('compeName')}
                <input value={form.name} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </label>
              <label>
                {t('eventDate')}
                <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
              </label>
              <label>
                {t('course')}
                <input value={form.course} maxLength={80} onChange={(e) => setForm({ ...form, course: e.target.value })} />
              </label>
              <Switch label={t('useChecklist')} on={form.checklist} onChange={(v) => setForm({ ...form, checklist: v })} />
              <small className="muted">{t('useChecklistHint')}</small>
              <Switch label={t('useScoring')} on={form.scoring} onChange={(v) => setForm({ ...form, scoring: v })} />
              <small className="muted">{t('useScoringHint')}</small>
              {form.scoring && (
                <label>
                  {t('copyHandicapFrom')}
                  <select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })}>
                    <option value="">{t('copyNone')}</option>
                    <option value="roster">{t('copyFromRoster')}</option>
                    {data.competitions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.event_date} {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button className="btn primary" disabled={busy || !form.name.trim() || !form.date} onClick={create}>
                {busy ? t('saving') : t('create')}
              </button>
              <button className="btn" onClick={() => setCreating(false)}>
                {t('cancel')}
              </button>
            </section>
          ) : (
            <button className="btn primary big block" disabled={data.open_count >= data.max_open} onClick={() => setCreating(true)}>
              {t('newCompe')}
            </button>
          )}
          <section className="card">
            <h2>{t('organizerMenu')}</h2>
            <div className="menu-list">
              <Link href="/my/roster" className="menu-item">
                <span>{t('rosterTitle')}</span>
                <small>{t('rosterMenuHint')}</small>
              </Link>
              <Link href="/my/checklist" className="menu-item">
                <span>{t('checklistTemplateTitle')}</span>
                <small>{t('checklistMenuHint')}</small>
              </Link>
              <Link href="/my/settings" className="menu-item">
                <span>{t('accountTitle')}</span>
                <small>{t('accountMenuHint')}</small>
              </Link>
              {isAdmin && (
                <Link href="/admin" className="menu-item">
                  <span>{t('adminLink')}</span>
                  <small>{t('adminMenuHint')}</small>
                </Link>
              )}
              <a href="/help/manual#create" className="menu-item">
                <span>{t('manualLink')}</span>
                <small>{t('manualMenuHint')}</small>
              </a>
            </div>
          </section>
          {/* 広告（マイページ最下部）：コンペの行や作成ボタンとは間を空けて置く */}
          <div className="ad-gap" />
          <AdSlot />
        </>
      )}
    </Page>
  );
}
