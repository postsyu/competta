import { getMemberSession, rpc } from '../api';
import { useSession } from '../auth';
import { ErrorBox, Footer, Link, Loading } from '../components';
import AdSlot from '../AdSlot';
import { useLiveData } from '../hooks';
import { t } from '../i18n';
import { OlympicBoard } from '../OlympicViews';
import { normalizeBody, visibleBody } from '../stats';
import { formatDate } from '../stats';
import type { DashboardData } from '../types';
import { HandicapList, PublishedResults } from '../AwardsView';
import { ContestTops, LocalRules, Ranking, StatusBadge } from '../views';
import { CompeOverview, CourseLinks } from '../OverviewView';

/** 準備中は（結果を公開していなければ）ランキングの代わりにコンペ概要を出す（F-76） */
function preOverview(d: DashboardData): boolean {
  return d.compe.status === 'preparing' && !!d.overview && !d.scoring?.published;
}

type DashResult = DashboardData | { error: 'not_found' | 'expired' };

/** 公開ダッシュボード（/d/:token、ログイン不要）。F-27・F-28・F-28a */
export default function Dashboard({ token }: { token: string }) {
  const { session } = useSession();
  const { data, error, reload, updatedAt } = useLiveData<DashResult>(
    () => rpc<DashResult>('api_dashboard', { p_public_token: token }).then((d) => ('error' in d ? d : normalizeBody(d))),
    () => rpc<number>('api_dashboard_version', { p_public_token: token }),
    (d) => ('error' in d ? -1 : d.compe.version),
    4000,
  );

  if (data && 'error' in data) {
    return (
      <div className="page">
        <main className="content">
          <div className="card center">{data.error === 'expired' ? t('dashExpired') : t('dashNotFound')}</div>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="page dashboard">
      <header className="dash-head">
        <div className="dash-title">
          <h1>{data ? data.compe.name : t('appName')}</h1>
          {data && <StatusBadge status={data.compe.status} />}
        </div>
        {data && (
          <p className="muted">
            {formatDate(data.compe.event_date)} {data.compe.course}
          </p>
        )}
        {data && !preOverview(data) && (
          <div className="dash-links">
            <CourseLinks course_url={data.overview?.course_url} access_url={data.overview?.access_url} />
          </div>
        )}
        <div className="dash-foot">
          <p className="live">
            <span className="live-dot" />
            {t('autoUpdate')}
            {updatedAt && ` · ${t('lastUpdated', { time: updatedAt.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) })}`}
          </p>
          {/* 表示中のコンペの入力画面へ直接移る（F-28a）。入れない人には入力画面側で案内する */}
          {data && (
            <Link className="dash-input-link" href={`/c/${data.compe.id}`}>
              ✎ {getMemberSession(data.compe.id) || session ? t('goToInput') : t('inputHere')}
            </Link>
          )}
        </div>
      </header>
      <main className="content">
        {error && <ErrorBox code={error} onRetry={reload} />}
        {!data && !error && <Loading />}
        {/* 準備中はランキングの代わりにコンペ概要（F-76） */}
        {data && preOverview(data) && (
          <>
            <CompeOverview compe={data.compe} body={data} overview={data.overview} />
            <AdSlot />
            <p className="center">
              <Link href="/" className="muted">
                ⛳ {t('madeWith')}
              </Link>
            </p>
          </>
        )}
        {data && !preOverview(data) && (
          <>
            <PublishedResults body={data} />
            <ContestTops body={visibleBody(data)} />
            <Ranking body={visibleBody(data)} />
            <OlympicBoard body={data} />
            <HandicapList body={data} />
            <LocalRules text={data.compe.local_rules} />
            {/* 広告（最下部）：自動更新では読み直さない。入力画面へのリンク（上部）とは離して置く */}
            <AdSlot />
            <p className="center">
              <Link href="/" className="muted">
                ⛳ {t('madeWith')}
              </Link>
            </p>
          </>
        )}
      </main>
      <Footer />
    </div>
  );
}
