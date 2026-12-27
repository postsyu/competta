import { useEffect, useMemo, useRef, useState } from 'react';
import { computeResults } from '../awards';
import { HandicapList, ResultsView } from '../AwardsView';
import { Link, Page, toast } from '../components';
import { demoLeader, demoOlympic, demoPenalty, demoToggleOlympic, initialDemo } from '../demo';
import { t } from '../i18n';
import InputPanel from '../InputPanel';
import { OlympicBoard } from '../OlympicViews';
import Presentation from '../Presentation';
import { formatDate } from '../stats';
import { ContestTops, LocalRules, Ranking, StatusBadge } from '../views';

type Tab = 'input' | 'dashboard' | 'awards';
const TABS: [Tab, 'demoTabInput' | 'demoTabDash' | 'demoTabAwards'][] = [
  ['input', 'demoTabInput'],
  ['dashboard', 'demoTabDash'],
  ['awards', 'demoTabAwards'],
];
const START_HOLE = 12; // ニアピンの対象ホール。罰ゲーム・ニアピン・オリンピックが1画面で試せる

/**
 * サンプルページ（/demo、要件定義書 4.13）。ログインなしで、架空のコンペの入力・ダッシュボード・表彰式を試せる。
 *  - 操作はこの画面の中だけ。データベースは呼ばない。読み込み直すと最初に戻る
 *  - 広告は置かない（＋／−を続けて押す画面のため。9.2）
 *  - 説明文を含めてビルド時に HTML に書き出す（scripts/prerender.mjs）
 */
export default function Demo() {
  const [d, setD] = useState(initialDemo);
  const [tab, setTab] = useState<Tab>('input');
  const [hole, setHole] = useState(START_HOLE);
  const [groupKey, setGroupKey] = useState('g1');
  const [show, setShow] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  const results = useMemo(() => computeResults(d, d.scores), [d]);
  const me = t('demoMe');

  useEffect(() => {
    const before = document.title;
    document.title = t('demoDocTitle');
    return () => {
      document.title = before === t('demoDocTitle') ? t('topDocTitle') : before;
    };
  }, []);

  const go = (next: Tab) => {
    setTab(next);
    top.current?.scrollIntoView({ block: 'start' });
  };
  const reset = () => {
    setD(initialDemo());
    setHole(START_HOLE);
    setGroupKey('g1');
    toast(t('demoResetDone'));
    go('input');
  };

  return (
    <Page title={t('demoTitle')} back="/" help="player">
      <section className="card">
        <h2>{t('demoLeadTitle')}</h2>
        <p>{t('demoLead')}</p>
        <p className="muted small-text">{t('demoLocal')}</p>
      </section>

      <div className="demo-frame" ref={top}>
        <div className="row between">
          <strong>{d.compe.name}</strong>
          <StatusBadge status={tab === 'awards' ? 'finished' : 'active'} />
        </div>
        <p className="muted small-text">
          {formatDate(d.compe.event_date)} {d.compe.course}
        </p>
        <div className="tabs">
          {TABS.map(([k, label]) => (
            <button key={k} className={tab === k ? 'on' : ''} aria-pressed={tab === k} onClick={() => setTab(k)}>
              {t(label)}
            </button>
          ))}
        </div>

        {tab === 'input' && (
          <>
            <p className="notice">{t('demoHintInput')}</p>
            <InputPanel
              data={d}
              hole={hole}
              onHole={setHole}
              groupKey={groupKey}
              onGroup={setGroupKey}
              disabled={false}
              onPenalty={(m, type, delta) => setD((s) => demoPenalty(s, m, hole, type, delta, me))}
              onLeader={(kind, m) => setD((s) => demoLeader(s, hole, kind, m, me))}
              onOlympic={(entries) => setD((s) => demoOlympic(s, hole, groupKey, entries, me))}
              onToggleOlympic={(on) => setD((s) => demoToggleOlympic(s, groupKey, on))}
            />
            <button className="btn primary block" onClick={() => go('dashboard')}>
              {t('demoToDash')} ›
            </button>
          </>
        )}

        {tab === 'dashboard' && (
          <>
            <p className="notice">{t('demoHintDash')}</p>
            <ContestTops body={d} />
            <Ranking body={d} />
            <OlympicBoard body={d} />
            <HandicapList body={d} />
            <LocalRules text={d.compe.local_rules} />
            <button className="btn primary block" onClick={() => go('awards')}>
              {t('demoToAwards')} ›
            </button>
          </>
        )}

        {tab === 'awards' && (
          <>
            <p className="notice">{t('demoHintAwards')}</p>
            <button className="btn primary big block" onClick={() => setShow(true)}>
              🎉 {t('presentStart')}
            </button>
            <ResultsView r={results} />
            {show && <Presentation results={results} onClose={() => setShow(false)} />}
          </>
        )}

        <button className="btn block" onClick={reset}>
          ↺ {t('demoReset')}
        </button>
      </div>

      <section className="card">
        <h2>{t('demoStoryTitle')}</h2>
        <p>{t('demoStory1')}</p>
        <p>{t('demoStory2')}</p>
      </section>
      <section className="card">
        <h2>{t('demoTryTitle')}</h2>
        <h3>{t('demoTry1T')}</h3>
        <p>{t('demoTry1D')}</p>
        <h3>{t('demoTry2T')}</h3>
        <p>{t('demoTry2D')}</p>
        <h3>{t('demoTry3T')}</h3>
        <p>{t('demoTry3D')}</p>
        <h3>{t('demoTry4T')}</h3>
        <p>{t('demoTry4D')}</p>
      </section>
      <section className="card">
        <h2>{t('demoDiffTitle')}</h2>
        <ul>
          <li>{t('demoDiff1')}</li>
          <li>{t('demoDiff2')}</li>
          <li>{t('demoDiff3')}</li>
        </ul>
        <p>
          <a className="link" href="/help/organizer">{t('demoLinkOrganizer')} ›</a>
        </p>
        <p>
          <a className="link" href="/help/rules">{t('demoLinkRules')} ›</a>
        </p>
      </section>
      <section className="card center cta">
        <h2>{t('demoCtaTitle')}</h2>
        <p className="small-text">{t('demoCtaLead')}</p>
        <Link href="/" className="btn primary big">
          {t('demoCta')}
        </Link>
      </section>
    </Page>
  );
}
