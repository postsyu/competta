import { useCallback, useEffect, useState } from 'react';
import { ApiError, dashboardUrl, inviteUrl, rpc } from '../api';
import { useSession } from '../auth';
import { copyText, ErrorBox, Link, Loading, Page } from '../components';
import GoogleLogin from '../GoogleLogin';
import { t } from '../i18n';
import { inviteMessage } from '../invite';
import { formatDate } from '../stats';
import type { CompeStatus } from '../types';
import { StatusBadge } from '../views';
import { CourseLinks } from '../OverviewView';

export interface CompeHomeData {
  id: string;
  name: string;
  event_date: string;
  course: string;
  course_url?: string;
  access_url?: string;
  status: CompeStatus;
  delete_on: string;
  members: number;
  invite_shared: boolean;
  scoring: { published: boolean; entered: number } | null;
  checklist: { total: number; remaining: number; overdue: number } | null;
  invite_token: string;
  public_token: string;
  join_mode: string;
  join_password: string | null;
  today: string;
  checklist_enabled: boolean;
  scoring_enabled: boolean;
}

interface Step {
  key: string;
  label: string;
  done: boolean;
  action?: { label: string; href?: string; onClick?: () => void };
}

/** 次にやること（作成後の案内。終わった手順にはチェックが付く） */
export function nextSteps(d: CompeHomeData, copyInvite: () => void): Step[] {
  const dayOf = d.today >= d.event_date;
  const steps: Step[] = [
    {
      key: 'members',
      label: t('stepMembers'),
      done: d.members > 0,
      action: { label: t('stepMembersAction'), href: `/c/${d.id}/edit#members` },
    },
    {
      key: 'invite',
      label: t('stepInvite'),
      done: d.invite_shared,
      action: { label: t('copyInvite'), onClick: copyInvite },
    },
    {
      key: 'dayof',
      label: t('stepDayOf'),
      done: d.status !== 'preparing',
      action: { label: t('openInput'), href: `/c/${d.id}` },
    },
  ];
  if (d.scoring) {
    steps.push(
      {
        key: 'scores',
        label: t('stepScores'),
        done: d.members > 0 && d.scoring.entered >= d.members,
        action: { label: t('openScores'), href: `/c/${d.id}/scores` },
      },
      {
        key: 'awards',
        label: t('stepAwards'),
        done: d.scoring.published,
        action: { label: t('openAwards'), href: `/c/${d.id}/awards` },
      },
    );
  }
  steps.push({
    key: 'finish',
    label: t('stepFinish'),
    done: d.status === 'finished',
    action: dayOf ? { label: t('stepFinishAction'), href: `/c/${d.id}/edit#basic` } : undefined,
  });
  return steps;
}

/** コンペのホーム（主催者）。次にやることと、各機能への入り口 */
export default function CompeHome({ id }: { id: string }) {
  const { session, ready } = useSession();
  const [d, setD] = useState<CompeHomeData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    rpc<CompeHomeData>('api_compe_home', { p_id: id }).then(setD, (e) => setError(e instanceof ApiError ? e.code : 'unknown'));
  }, [id]);
  useEffect(() => {
    if (ready && session) load();
  }, [ready, session, load]);

  if (ready && !session) {
    return (
      <Page title={t('appName')} back="/my">
        <div className="card center">
          <p>{t('organizerOnly')}</p>
          <GoogleLogin next={`/c/${id}/home`} className="btn primary big" />
        </div>
      </Page>
    );
  }
  if (error) {
    return (
      <Page title={t('appName')} back="/my">
        <ErrorBox code={error} onRetry={error === 'forbidden' || error === 'not_found' ? undefined : load} />
      </Page>
    );
  }
  if (!d) {
    return (
      <Page title={t('appName')} back="/my">
        <Loading />
      </Page>
    );
  }

  const copyInvite = () => {
    copyText(inviteMessage(d));
    if (!d.invite_shared) {
      setD({ ...d, invite_shared: true });
      void rpc('api_mark_invite_shared', { p_id: id }).catch(() => {});
    }
  };
  const steps = nextSteps(d, copyInvite);
  const current = steps.find((s) => !s.done);
  const cl = d.checklist;

  return (
    <Page title={d.name} back="/my" help="manual#create">
      <section className="card">
        <div className="row between">
          <div>
            <p className="muted">
              {formatDate(d.event_date)} {d.course}
            </p>
            <p className="muted small-text">
              {t('membersN', { n: d.members })}・{t('deleteOn', { date: d.delete_on })}
            </p>
          </div>
          <StatusBadge status={d.status} />
        </div>
        <CourseLinks course_url={d.course_url} access_url={d.access_url} />
      </section>

      <section className="card">
        <h2>{t('nextStepsTitle')}</h2>
        <ol className="steps">
          {steps.map((s) => (
            <li key={s.key} className={s.done ? 'step done' : s === current ? 'step current' : 'step'}>
              <span className="step-mark" aria-hidden="true">
                {s.done ? '✓' : ''}
              </span>
              <span className="step-label">{s.label}</span>
              {s === current && s.action &&
                (s.action.href ? (
                  <Link href={s.action.href} className="btn primary small">
                    {s.action.label}
                  </Link>
                ) : (
                  <button className="btn primary small" onClick={s.action.onClick}>
                    {s.action.label}
                  </button>
                ))}
            </li>
          ))}
        </ol>
        {!current && <p className="center strong-text">{t('allStepsDone')}</p>}
      </section>

      <section className="card">
        <h2>{t('homeMenuTitle')}</h2>
        <div className="home-grid">
          <Link href={`/c/${id}`} className="home-tile primary">
            <span className="home-icon">✎</span>
            <span>{t('openInput')}</span>
          </Link>
          <a href={dashboardUrl(d.public_token)} className="home-tile" target="_blank" rel="noopener">
            <span className="home-icon">📊</span>
            <span>{t('dashboard')}</span>
          </a>
          {d.checklist_enabled && (
            <Link href={`/c/${id}/checklist`} className={cl && cl.overdue > 0 ? 'home-tile warn' : 'home-tile'}>
              <span className="home-icon">☑</span>
              <span>{t('checklistTitle')}</span>
              {cl && (
                <small>
                  {cl.remaining === 0
                    ? t('checklistDoneBadge')
                    : cl.overdue > 0
                      ? t('checklistRemainingOverdue', { n: cl.remaining, m: cl.overdue })
                      : t('checklistRemaining', { n: cl.remaining })}
                </small>
              )}
            </Link>
          )}
          {d.scoring_enabled && (
            <>
              <Link href={`/c/${id}/scores`} className="home-tile">
                <span className="home-icon">⛳</span>
                <span>{t('openScores')}</span>
                {d.scoring && <small>{t('scoresEntered', { n: d.scoring.entered, m: d.members })}</small>}
              </Link>
              <Link href={`/c/${id}/awards`} className="home-tile">
                <span className="home-icon">🏆</span>
                <span>{t('openAwards')}</span>
                {d.scoring && <small>{d.scoring.published ? t('publishedShort') : t('notPublishedShort')}</small>}
              </Link>
            </>
          )}
          <Link href={`/c/${id}/logs`} className="home-tile">
            <span className="home-icon">🕘</span>
            <span>{t('logs')}</span>
          </Link>
          <Link href={`/c/${id}/edit`} className="home-tile">
            <span className="home-icon">⚙</span>
            <span>{t('compeSettings')}</span>
          </Link>
        </div>
        {(!d.checklist_enabled || !d.scoring_enabled) && (
          <p className="muted small-text">
            {t('homeFeaturesHint')} <Link href={`/c/${id}/edit#features`}>{t('featuresSettings')}</Link>
          </p>
        )}
      </section>

      <section className="card">
        <h2>{t('inviteTitle')}</h2>
        <p className="url-box">
          <code>{inviteUrl(d.invite_token)}</code>
        </p>
        {d.join_mode === 'password' && (
          <p className="muted small-text">
            {t('joinPassword')}：<strong>{d.join_password}</strong>
          </p>
        )}
        <button className="btn primary block" onClick={copyInvite}>
          {t('copyInvite')}
        </button>
      </section>
    </Page>
  );
}
