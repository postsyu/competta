import { useMemo } from 'react';
import { computeResults, formatHandicap, formatNet, type Award, type Results, type Scoring } from './awards';
import { t } from './i18n';
import type { CompeBody } from './types';

type Body = CompeBody & { scoring?: Scoring };

/** 固定ハンデの一覧（スコアと表彰式を使うコンペだけ。参加者・ダッシュボードにも見せる） */
export function HandicapList({ body }: { body: Body }) {
  if (!body.scoring?.enabled) return null;
  const rows = body.players.filter((p) => p.handicap !== null && p.handicap !== undefined);
  if (!rows.length) return null;
  return (
    <section className="card">
      <h2>{t('handicapListTitle')}</h2>
      <ul className="hc-list">
        {body.players.map((p) => (
          <li key={p.member_id}>
            <span className="hc-name">{p.name}</span>
            <span className="hc-val">{formatHandicap(p.handicap)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function AwardCard({ a, big = false }: { a: Award; big?: boolean }) {
  return (
    <div className={big ? 'award award-big' : 'award'}>
      <div className="award-title">{a.title}</div>
      {a.winners.map((w) => (
        <div key={w.member_id} className="award-winner">
          <span className="award-name">{w.name}</span>
          {w.detail && <span className="award-detail">{w.detail}</span>}
          {w.dup && <span className="award-dup">{t('awardDup')}</span>}
        </div>
      ))}
    </div>
  );
}

/** 表彰式の結果の一覧（各賞・罰ゲーム・NET順位・グロス順位） */
export function ResultsView({ r }: { r: Results }) {
  return (
    <>
      <section className="card">
        <h2>{t('awardsTitle')}</h2>
        {r.awards.length === 0 && <p className="muted">{t('awardsEmpty')}</p>}
        <div className="award-list">
          {r.awards.map((a) => (
            <AwardCard key={a.key} a={a} />
          ))}
        </div>
      </section>
      {r.penalties.length > 0 && (
        <section className="card">
          <h2>{t('awardsPenaltyTitle')}</h2>
          <div className="award-list">
            {r.penalties.map((a) => (
              <AwardCard key={a.key} a={a} />
            ))}
          </div>
        </section>
      )}
      {r.net.length > 0 && (
        <section className="card">
          <h2>{t('netRankTitle')}</h2>
          <div className="table-wrap">
            <table className="score-table">
              <thead>
                <tr>
                  <th>{t('rankCol')}</th>
                  <th className="left">{t('nameCol')}</th>
                  <th>NET</th>
                  <th>{t('grossCol')}</th>
                  <th>HC</th>
                </tr>
              </thead>
              <tbody>
                {r.net.map((x) => (
                  <tr key={x.member_id}>
                    <td>{x.rank}</td>
                    <td className="left">{x.name}</td>
                    <td className="strong">{formatNet(x.net)}</td>
                    <td>{x.gross}</td>
                    <td>{formatHandicap(x.handicap)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {r.gross.length > 0 && (
        <section className="card">
          <h2>{t('grossRankTitle')}</h2>
          <div className="table-wrap">
            <table className="score-table">
              <thead>
                <tr>
                  <th>{t('rankCol')}</th>
                  <th className="left">{t('nameCol')}</th>
                  <th>{t('grossCol')}</th>
                  <th>{t('frontCol')}</th>
                  <th>{t('backCol')}</th>
                </tr>
              </thead>
              <tbody>
                {r.gross.map((x) => (
                  <tr key={x.member_id}>
                    <td>{x.rank}</td>
                    <td className="left">{x.name}</td>
                    <td className="strong">{x.gross}</td>
                    <td>{x.front}</td>
                    <td>{x.back}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {r.withdrawn.length > 0 && (
            <p className="muted small-text">
              {t('withdrawnList')}：{r.withdrawn.map((w) => w.name).join('、')}
            </p>
          )}
        </section>
      )}
    </>
  );
}

/** 公開された結果（参加者の画面・ダッシュボード用） */
export function PublishedResults({ body }: { body: Body }) {
  const r = useMemo(
    () => (body.scoring?.published && body.scoring.scores ? computeResults(body, body.scoring.scores) : null),
    [body],
  );
  if (!r) return null;
  return <ResultsView r={r} />;
}
