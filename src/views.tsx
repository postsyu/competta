import { useState } from 'react';
import { t } from './i18n';
import { backNumber } from './holes';
import { penaltyRanking } from './stats';
import type { CompeBody, CompeStatus, ContestKind } from './types';

export function StatusBadge({ status }: { status: CompeStatus }) {
  return <span className={`badge badge-${status}`}>{t(`status_${status}`)}</span>;
}

/** ホール番号。後半も1番から数えるコースでは「10(1)」のように後半の番号を小さく添える（4.12） */
export function HoleNo({ hole, restart, suffix = '' }: { hole: number; restart?: boolean; suffix?: string }) {
  const b = backNumber(hole, restart);
  return (
    <span className="hole-no">
      {hole}
      {b !== null && <small className="hole-back">({b})</small>}
      {suffix}
    </span>
  );
}

// ---- ダッシュボードと入力画面で共通の表示 ----------------------------------
export function LocalRules({ text }: { text: string }) {
  return (
    <section className="card local-rules">
      <h2>{t('localRules')}</h2>
      {text.trim() ? <p className="pre">{text}</p> : <p className="muted">{t('noLocalRules')}</p>}
    </section>
  );
}

export function Ranking({ body }: { body: CompeBody }) {
  const rows = penaltyRanking(body);
  const [open, setOpen] = useState<string | null>(null);
  const anyPenalty = rows.some((r) => r.total > 0);
  if (body.penalty_types.length === 0) return null; // 罰がすべて非表示
  return (
    <section className="card">
      <h2>{t('penaltyRanking')}</h2>
      {!anyPenalty && <p className="muted">{t('noPenalties')}</p>}
      {anyPenalty && <p className="hint">{t('tapForDetail')}</p>}
      <ol className="ranking">
        {rows.map((r) => (
          <li key={r.member_id} className={r.rank === 1 && r.total > 0 ? 'top' : ''}>
            <button className="rank-row" onClick={() => setOpen(open === r.member_id ? null : r.member_id)}>
              <span className="rank">{t('rankN', { n: r.rank })}</span>
              <span className="rank-name">{r.name}</span>
              <span className="rank-total">{t('totalTimes', { n: r.total })}</span>
            </button>
            {r.byType.length > 0 && (
              <div className="chips">
                {r.byType.map((x) => (
                  <span key={x.type_id} className="chip">
                    {x.name} {x.count}
                  </span>
                ))}
              </div>
            )}
            {open === r.member_id && r.byHole.length > 0 && (
              <ul className="detail">
                {r.byHole.map((x, i) => (
                  <li key={i}>
                    <HoleNo hole={x.hole} restart={body.holes.back_restart} suffix="H" /> {x.type} ×{x.count}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function ContestTops({ body }: { body: CompeBody }) {
  const name = new Map(body.players.map((p) => [p.member_id, p.name]));
  const items: { hole: number; kind: ContestKind }[] = [
    ...body.holes.longest.map((hole) => ({ hole, kind: 'longest' as const })),
    ...body.holes.nearest.map((hole) => ({ hole, kind: 'nearest' as const })),
  ].sort((a, b) => a.hole - b.hole);
  if (!body.display.longest && !body.display.nearest) return null; // 両方とも非表示
  return (
    <section className="card">
      <h2>{t('contestTop')}</h2>
      {items.length === 0 && <p className="muted">{t('noContestHoles')}</p>}
      <ul className="contest-list">
        {items.map((it) => {
          const l = body.leaders.find((x) => x.hole === it.hole && x.kind === it.kind);
          const who = l?.member_id ? name.get(l.member_id) : undefined;
          return (
            <li key={`${it.kind}-${it.hole}`}>
              <span className={`kind kind-${it.kind}`}>{t(it.kind)}</span>
              <span className="contest-hole"><HoleNo hole={it.hole} restart={body.holes.back_restart} suffix="H" /></span>
              <span className={who ? 'contest-who' : 'contest-who muted'}>{who ?? t('undecided')}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

