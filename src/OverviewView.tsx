import { useMemo } from 'react';
import { HandicapList } from './AwardsView';
import { t } from './i18n';
import { playersByGroup, previousHighlights } from './overview';
import { formatDate } from './stats';
import type { CompeBody, CompeStatus, Overview } from './types';
import { LocalRules } from './views';

type Compe = { name: string; event_date: string; course: string; status: CompeStatus; local_rules: string };

/** コースのサイト・アクセスのリンク（別タブで開く）。どちらもなければ何も出さない */
export function CourseLinks({ course_url, access_url }: { course_url?: string; access_url?: string }) {
  if (!course_url && !access_url) return null;
  return (
    <div className="course-links">
      {course_url && (
        <a className="btn small" href={course_url} target="_blank" rel="noopener noreferrer">
          ⛳ {t('courseSite')} ↗
        </a>
      )}
      {access_url && (
        <a className="btn small" href={access_url} target="_blank" rel="noopener noreferrer">
          🚗 {t('courseAccess')} ↗
        </a>
      )}
    </div>
  );
}

/** コンペ概要（開催前のダッシュボード・入力画面の「概要」タブ）。F-76〜F-80 */
export function CompeOverview({ compe, body, overview }: { compe: Compe; body: CompeBody; overview: Overview }) {
  const groups = useMemo(() => playersByGroup(body), [body]);
  const prev = useMemo(() => previousHighlights(overview.previous), [overview.previous]);
  return (
    <>
      {overview.notice.trim() && (
        <section className="card notice-card">
          <h2>📣 {t('noticeTitle')}</h2>
          <p className="pre">{overview.notice}</p>
        </section>
      )}

      <section className="card">
        <h2>{t('eventInfo')}</h2>
        <p className="event-line">
          <strong>{formatDate(compe.event_date)}</strong>
          {compe.course && <span> {compe.course}</span>}
        </p>
        <CourseLinks course_url={overview.course_url} access_url={overview.access_url} />
      </section>

      <section className="card">
        <h2>{t('playersTitle', { n: body.players.length })}</h2>
        {body.players.length === 0 && <p className="muted">{t('noPlayersYet')}</p>}
        <ul className="ov-groups">
          {groups.map((g, i) => (
            <li key={i}>
              {g.label !== null && (
                <div className="ov-group-head">
                  <strong>{g.label ? t('groupN', { n: g.label }) : t('noGroup')}</strong>
                  {g.start && <span className="muted"> {g.start}</span>}
                </div>
              )}
              <div className="ov-names">{g.names.join('・')}</div>
            </li>
          ))}
        </ul>
      </section>

      <HandicapList body={body} />
      <LocalRules text={compe.local_rules} />

      {overview.previous && prev.length > 0 && (
        <section className="card">
          <h2>🏆 {t('previousTitle')}</h2>
          <p className="muted small-text">
            {formatDate(overview.previous.event_date)} {overview.previous.name}
          </p>
          <ul className="prev-list">
            {prev.map((a) => (
              <li key={a.key}>
                <span className="prev-title">{a.title}</span>
                <span className="prev-who">
                  {a.winners.map((w) => w.name).join('・')}
                  {a.winners[0]?.detail && <small className="muted"> {a.winners[0].detail}</small>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
