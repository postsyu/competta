import { useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, clearMemberSession, getMemberSession, rpc } from '../api';
import { useSession } from '../auth';
import { ErrorBox, Link, Loading, Page, toast } from '../components';
import { useLiveData } from '../hooks';
import GoogleLogin from '../GoogleLogin';
import { errorMessage, t } from '../i18n';
import { navigate } from '../router';
import { HandicapList, PublishedResults } from '../AwardsView';
import { ContestTops, HoleNo, LocalRules, Ranking, StatusBadge } from '../views';
import { CompeOverview } from '../OverviewView';
import type { OlympicEntry } from '../olympic';
import { OlympicBoard, OlympicInput } from '../OlympicViews';
import { countOf, normalizeBody, visibleBody } from '../stats';
import type { CompeState, ContestKind } from '../types';

const HOLES = Array.from({ length: 18 }, (_, i) => i + 1);
const NO_GROUP = 'none';

/**
 * 入力画面（/c/:id）。参加者は端末に保存した参加トークンで、主催者は Google ログインで入る（F-28a）
 *  - 参加トークンがあればそれを使う
 *  - なければ、主催者としてログインしていればトークンなしで開く
 *  - どちらもなければ「招待URLを開いてください」と案内する
 */
export default function CompeInput({ id }: { id: string }) {
  const { session, ready } = useSession();
  const [member, setMember] = useState(() => getMemberSession(id));
  const [expired, setExpired] = useState(false);

  if (member) {
    return (
      <InputScreen
        key="member"
        id={id}
        token={member.token}
        onTokenRejected={() => {
          clearMemberSession(id);
          setMember(null);
          setExpired(true);
        }}
        onSwitch={() => {
          clearMemberSession(id);
          setMember(null);
        }}
      />
    );
  }
  if (!ready) {
    return (
      <Page help="manual#input" title={t('appName')}>
        <Loading />
      </Page>
    );
  }
  if (session) return <InputScreen key="owner" id={id} token={null} />;
  return (
    <Page help="manual#input" title={t('appName')}>
      <div className="card center">
        <p>{t(expired ? 'sessionExpired' : 'needInvite')}</p>
        <p className="muted">{t('organizerLogin')}</p>
        <GoogleLogin next={`/c/${id}`} className="btn primary" />
      </div>
    </Page>
  );
}

function InputScreen({
  id,
  token,
  onTokenRejected,
  onSwitch,
}: {
  id: string;
  token: string | null;
  onTokenRejected?: () => void;
  onSwitch?: () => void;
}) {
  const call = <T,>(fn: string, args: Record<string, unknown> = {}) => rpc<T>(fn, { ...args, p_token: token });
  const { data: raw, setData, error, reload } = useLiveData<CompeState>(
    () => call<CompeState>('api_competition_state', { p_id: id }).then(normalizeBody),
    () => call<number>('api_version', { p_id: id }),
    (d) => d.compe.version,
    3000,
  );

  // 参加トークンが使えなくなった（期限切れ・招待URLの作り直し）
  useEffect(() => {
    if (token && error === 'not_authenticated') onTokenRejected?.();
  }, [token, error, onTokenRejected]);

  const holeKey = `competta.hole.${id}`;
  const [hole, setHoleState] = useState<number>(() => {
    try {
      return Number(localStorage.getItem(holeKey)) || 1;
    } catch {
      return 1;
    }
  });
  const setHole = (h: number) => {
    setHoleState(h);
    try {
      localStorage.setItem(holeKey, String(h));
    } catch {
      /* 保存できなくても動く */
    }
  };
  const [groupKey, setGroupKey] = useState<string | null>(null);
  // 最初のタブ：準備中は「概要」、それ以外は「入力」（F-77）
  const [tabChoice, setTab] = useState<'overview' | 'input' | 'summary' | null>(null);
  const inflight = useRef(0);
  const olySave = useRef<Promise<unknown>>(Promise.resolve());

  // 表示のオンオフを反映したもの（オフの項目は画面に出さない）
  const data = useMemo(() => (raw ? visibleBody(raw) : null), [raw]);

  // 最初は自分の組を表示
  useEffect(() => {
    if (data && groupKey === null) {
      setGroupKey(data.my_group_id ?? data.groups[0]?.id ?? NO_GROUP);
    }
  }, [data, groupKey]);

  const groupTabs = useMemo(() => {
    if (!data) return [];
    const tabs = data.groups.map((g) => ({ key: g.id, label: t('groupN', { n: g.number }) }));
    if (data.players.some((p) => !p.group_id)) tabs.push({ key: NO_GROUP, label: t('noGroup') });
    return tabs;
  }, [data]);

  if (!raw || !data) {
    return (
      <Page help="manual#input" title={t('appName')}>
        {error === 'forbidden' || error === 'not_found' ? (
          // 自分のコンペではない（ダッシュボードのリンクから来た主催者など）・削除済み
          <div className="card center">
            <p>{t(error === 'forbidden' ? 'noInputPermission' : 'compeNotFound')}</p>
            <button className="btn" onClick={() => navigate('/my')}>
              {t('toMyPage')}
            </button>
          </div>
        ) : error ? (
          <ErrorBox code={error} onRetry={reload} />
        ) : (
          <Loading />
        )}
      </Page>
    );
  }

  const finished = data.compe.status === 'finished';
  const tab = tabChoice ?? (data.compe.status === 'preparing' && raw.overview && !raw.scoring?.published ? 'overview' : 'input');
  const isEnglish = data.holes.english.includes(hole);
  const contestKinds: ContestKind[] = (['longest', 'nearest'] as const).filter((k) => data.holes[k].includes(hole));
  const players = data.players.filter((p) => (groupKey === NO_GROUP ? !p.group_id : p.group_id === groupKey));
  const types = data.penalty_types.filter((pt) => !pt.english_only || isEnglish);

  // 回数の +1 / −1（画面はすぐ更新し、送信後に最新データを読み直す）
  const addPenalty = async (memberId: string, typeId: string, delta: 1 | -1) => {
    const cur = countOf(data, memberId, hole, typeId)?.count ?? 0;
    if (delta === -1 && cur === 0) return;
    setData((d) => {
      if (!d) return d;
      const others = d.counts.filter((c) => !(c.member_id === memberId && c.hole === hole && c.type_id === typeId));
      return { ...d, counts: [...others, { member_id: memberId, hole, type_id: typeId, count: cur + delta, updated_by: null }] };
    });
    inflight.current++;
    try {
      await call('api_add_penalty', {
        p_compe_id: id,
        p_member_id: memberId,
        p_hole: hole,
        p_type_id: typeId,
        p_delta: delta,
      });
    } catch (e) {
      toast(errorMessage(e instanceof ApiError ? e.code : 'unknown'), 'error');
    } finally {
      inflight.current--;
      if (inflight.current === 0) reload();
    }
  };

  // オリンピック：1 ホール・1 組分をまとめて保存（順番に送る）
  const group = data.groups.find((g) => g.id === groupKey);
  const saveOlympic = (entries: OlympicEntry[]) => {
    if (!group) return;
    const memberIds = data.players.filter((p) => p.group_id === group.id).map((p) => p.member_id);
    setData((d) => {
      if (!d) return d;
      const others = d.olympic_results.filter((r) => !(r.hole === hole && memberIds.includes(r.member_id)));
      return { ...d, olympic_results: [...others, ...entries.map((e) => ({ ...e, hole, updated_by: null }))] };
    });
    const payload = memberIds.map((uid) => {
      const e = entries.find((x) => x.member_id === uid);
      return e ? { ...e } : { member_id: uid, state: 'none' };
    });
    const h = hole;
    inflight.current++;
    olySave.current = olySave.current
      .then(() => call('api_save_olympic', { p_compe_id: id, p_hole: h, p_group_id: group.id, p_entries: payload }))
      .catch((e) => toast(errorMessage(e instanceof ApiError ? e.code : 'unknown'), 'error'))
      .finally(() => {
        inflight.current--;
        if (inflight.current === 0) reload();
      });
  };
  const toggleGroupOlympic = async (on: boolean) => {
    if (!group) return;
    setData((d) => (d ? { ...d, groups: d.groups.map((g) => (g.id === group.id ? { ...g, olympic_on: on } : g)) } : d));
    try {
      await call('api_set_group_olympic', { p_compe_id: id, p_group_id: group.id, p_on: on });
    } catch (e) {
      toast(errorMessage(e instanceof ApiError ? e.code : 'unknown'), 'error');
    } finally {
      reload();
    }
  };

  const setLeader = async (kind: ContestKind, memberId: string) => {
    const value = memberId || null;
    setData((d) => {
      if (!d) return d;
      const others = d.leaders.filter((l) => !(l.hole === hole && l.kind === kind));
      return { ...d, leaders: [...others, { hole, kind, member_id: value, updated_by: null }] };
    });
    try {
      await call('api_set_leader', { p_compe_id: id, p_hole: hole, p_kind: kind, p_member_id: value });
    } catch (e) {
      toast(errorMessage(e instanceof ApiError ? e.code : 'unknown'), 'error');
    } finally {
      reload();
    }
  };

  const right = data.compe.is_owner ? (
    <Link href={`/c/${id}/home`} className="btn small ghost">
      {t('compeHome')}
    </Link>
  ) : null;
  // 主催者：開催日以降は、ラウンド後の作業（結果の入力・表彰式）への近道を出す
  const todayJst = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const afterRound = data.compe.is_owner && raw?.scoring?.enabled && todayJst >= data.compe.event_date;

  return (
    <Page help="manual#input" title={data.compe.name} back={data.compe.is_owner ? `/c/${id}/home` : undefined} right={right}>
      <div className="row between">
        <StatusBadge status={data.compe.status} />
        <Link className="link" href={`/d/${data.compe.public_token}`}>
          {t('dashboard')} ›
        </Link>
      </div>
      <div className="row between me-row">
        <small className="muted">{t('enteredAs', { name: data.me.name })}</small>
        {data.me.kind === 'member' && (
          <button
            className="link-btn"
            onClick={onSwitch}
          >
            {t('switchName')}
          </button>
        )}
      </div>
      {error && <ErrorBox code={error} onRetry={reload} />}
      {finished && <div className="notice">{t('finishedNotice')}</div>}
      {afterRound && (
        <div className="row gap owner-shortcuts">
          <Link href={`/c/${id}/scores`} className="btn grow">
            ⛳ {t('openScores')}
          </Link>
          <Link href={`/c/${id}/awards`} className="btn grow">
            🏆 {t('openAwards')}
          </Link>
        </div>
      )}
      {raw?.scoring?.published && tab === 'input' && (
        <button className="btn block results-ready" onClick={() => setTab('summary')}>
          🏆 {t('resultsReady')}
        </button>
      )}

      <div className="tabs">
        {raw.overview && (
          <button className={tab === 'overview' ? 'on' : ''} onClick={() => setTab('overview')}>
            {t('overviewTab')}
          </button>
        )}
        <button className={tab === 'input' ? 'on' : ''} onClick={() => setTab('input')}>
          {t('inputTab')}
        </button>
        <button className={tab === 'summary' ? 'on' : ''} onClick={() => setTab('summary')}>
          {t('rankingTab')}
        </button>
      </div>

      {tab === 'overview' && raw.overview ? (
        <CompeOverview compe={data.compe} body={raw} overview={raw.overview} />
      ) : tab === 'summary' ? (
        <>
          {raw && <PublishedResults body={raw} />}
          <ContestTops body={data} />
          <Ranking body={data} />
          <OlympicBoard body={data} />
          <HandicapList body={data} />
        </>
      ) : (
        <>
          {/* ホール選択 */}
          <div className="hole-nav">
            <button className="btn" disabled={hole <= 1} onClick={() => setHole(hole - 1)} aria-label={t('prevHole')}>
              ‹
            </button>
            <div className="hole-current">
              <span className="hole-big"><HoleNo hole={hole} restart={data.holes.back_restart} suffix="番" /></span>
              <span className="hole-marks">
                {isEnglish && <span className="kind kind-english">{t('englishHole')}</span>}
                {contestKinds.map((k) => (
                  <span key={k} className={`kind kind-${k}`}>
                    {t(k)}
                  </span>
                ))}
              </span>
            </div>
            <button className="btn" disabled={hole >= 18} onClick={() => setHole(hole + 1)} aria-label={t('nextHole')}>
              ›
            </button>
          </div>
          <div className="hole-strip">
            {HOLES.map((h) => (
              <button key={h} className={h === hole ? 'on' : ''} onClick={() => setHole(h)}>
                <HoleNo hole={h} restart={data.holes.back_restart} />
                <span className="marks">
                  {data.holes.english.includes(h) && t('markEnglish')}
                  {data.holes.longest.includes(h) && t('markLongest')}
                  {data.holes.nearest.includes(h) && t('markNearest')}
                </span>
              </button>
            ))}
          </div>

          {/* ドラコン・ニアピン */}
          {contestKinds.map((kind) => {
            const leader = data.leaders.find((l) => l.hole === hole && l.kind === kind);
            return (
              <section key={kind} className={`card contest-card kind-border-${kind}`}>
                <h2>
                  {t(kind)} · {t('currentTop')}
                </h2>
                <select
                  className="big-select"
                  value={leader?.member_id ?? ''}
                  disabled={finished}
                  onChange={(e) => setLeader(kind, e.target.value)}
                >
                  <option value="">{t('none')}</option>
                  {data.players.map((p) => (
                    <option key={p.member_id} value={p.member_id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                {leader?.updated_by && <small className="muted">{t('lastBy', { name: leader.updated_by })}</small>}
              </section>
            );
          })}

          {/* 組の選択 */}
          {groupTabs.length > 1 && (
            <div className="group-tabs">
              {groupTabs.map((g) => (
                <button key={g.key} className={g.key === groupKey ? 'on' : ''} onClick={() => setGroupKey(g.key)}>
                  {g.label}
                </button>
              ))}
            </div>
          )}

          {/* オリンピック（この組・このホール） */}
          {group && (
            <OlympicInput
              body={data}
              group={group}
              hole={hole}
              disabled={finished}
              onChange={saveOlympic}
              onToggleGroup={toggleGroupOlympic}
            />
          )}

          {/* 罰ゲームの入力 */}
          {players.length === 0 && <p className="card muted">{t('noPlayersInGroup')}</p>}
          {types.length > 0 && players.map((p) => {
            const holeTotal = types.reduce((s, pt) => s + (countOf(data, p.member_id, hole, pt.id)?.count ?? 0), 0);
            return (
              <section key={p.member_id} className="card player-card">
                <div className="row between">
                  <h2>{p.name}</h2>
                  {holeTotal > 0 && <span className="muted">{t('holeTotal', { n: holeTotal })}</span>}
                </div>
                {types.map((pt) => {
                  const c = countOf(data, p.member_id, hole, pt.id);
                  const n = c?.count ?? 0;
                  return (
                    <div key={pt.id} className={`counter ${n > 0 ? 'has' : ''}`}>
                      <div className="counter-label">
                        {pt.name}
                        {n > 0 && c?.updated_by && <small>{t('lastBy', { name: c.updated_by })}</small>}
                      </div>
                      <button
                        className="cnt-btn minus"
                        disabled={finished || n === 0}
                        onClick={() => addPenalty(p.member_id, pt.id, -1)}
                        aria-label={`${pt.name} −1`}
                      >
                        −
                      </button>
                      <span className="cnt">{n}</span>
                      <button
                        className="cnt-btn plus"
                        disabled={finished}
                        onClick={() => addPenalty(p.member_id, pt.id, 1)}
                        aria-label={`${pt.name} +1`}
                      >
                        ＋
                      </button>
                    </div>
                  );
                })}
              </section>
            );
          })}
        </>
      )}

      {tab !== 'overview' && <LocalRules text={data.compe.local_rules} />}
    </Page>
  );
}
