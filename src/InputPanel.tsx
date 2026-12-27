import { useMemo } from 'react';
import { t } from './i18n';
import type { OlympicEntry } from './olympic';
import { OlympicInput } from './OlympicViews';
import { countOf } from './stats';
import type { CompeBody, ContestKind } from './types';
import { HoleNo } from './views';

const HOLES = Array.from({ length: 18 }, (_, i) => i + 1);
export const NO_GROUP = 'none';

/**
 * 入力タブの中身（ホール選択・ドラコン／ニアピン・オリンピック・罰ゲーム）。
 * 表示だけを受け持ち、保存は呼び出し側に任せる。本番の入力画面とサンプルページ（/demo）で共通
 */
export default function InputPanel({
  data,
  hole,
  onHole,
  groupKey,
  onGroup,
  disabled,
  onPenalty,
  onLeader,
  onOlympic,
  onToggleOlympic,
}: {
  /** 表示のオンオフを反映したもの（visibleBody） */
  data: CompeBody;
  hole: number;
  onHole: (h: number) => void;
  groupKey: string | null;
  onGroup: (key: string) => void;
  disabled: boolean;
  onPenalty: (memberId: string, typeId: string, delta: 1 | -1) => void;
  onLeader: (kind: ContestKind, memberId: string) => void;
  onOlympic: (entries: OlympicEntry[]) => void;
  onToggleOlympic: (on: boolean) => void;
}) {
  const groupTabs = useMemo(() => {
    const tabs = data.groups.map((g) => ({ key: g.id, label: t('groupN', { n: g.number }) }));
    if (data.players.some((p) => !p.group_id)) tabs.push({ key: NO_GROUP, label: t('noGroup') });
    return tabs;
  }, [data]);
  const isEnglish = data.holes.english.includes(hole);
  const contestKinds: ContestKind[] = (['longest', 'nearest'] as const).filter((k) => data.holes[k].includes(hole));
  const players = data.players.filter((p) => (groupKey === NO_GROUP ? !p.group_id : p.group_id === groupKey));
  const types = data.penalty_types.filter((pt) => !pt.english_only || isEnglish);
  const group = data.groups.find((g) => g.id === groupKey);

  return (
    <>
      {/* ホール選択 */}
      <div className="hole-nav">
        <button className="btn" disabled={hole <= 1} onClick={() => onHole(hole - 1)} aria-label={t('prevHole')}>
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
        <button className="btn" disabled={hole >= 18} onClick={() => onHole(hole + 1)} aria-label={t('nextHole')}>
          ›
        </button>
      </div>
      <div className="hole-strip">
        {HOLES.map((h) => (
          <button key={h} className={h === hole ? 'on' : ''} onClick={() => onHole(h)}>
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
              disabled={disabled}
              onChange={(e) => onLeader(kind, e.target.value)}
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
            <button key={g.key} className={g.key === groupKey ? 'on' : ''} onClick={() => onGroup(g.key)}>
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
          disabled={disabled}
          onChange={onOlympic}
          onToggleGroup={onToggleOlympic}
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
                    disabled={disabled || n === 0}
                    onClick={() => onPenalty(p.member_id, pt.id, -1)}
                    aria-label={`${pt.name} −1`}
                  >
                    −
                  </button>
                  <span className="cnt">{n}</span>
                  <button
                    className="cnt-btn plus"
                    disabled={disabled}
                    onClick={() => onPenalty(p.member_id, pt.id, 1)}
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
  );
}
