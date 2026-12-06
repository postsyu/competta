// 表彰式の結果（要件定義書 4.11）。ラウンド後の前半・後半の合計と固定ハンデから順位と各賞を出す
import { holeText } from './holes';
import type { CompeBody } from './types';

export interface ScoreRow {
  member_id: string;
  front: number | null;
  back: number | null;
  withdrawn: boolean;
}

export interface Scoring {
  enabled: boolean;
  published: boolean;
  tobi: number[];
  scores: ScoreRow[] | null;
}

export interface Ranked {
  member_id: string;
  name: string;
  handicap: number;
  front: number;
  back: number;
  gross: number;
  net: number;
  rank: number;
}

export interface Award {
  key: string; // 発表の順番を決めるための種類
  title: string; // 「優勝」「ブービー」「ドラコン（5番）」など
  winners: { member_id: string; name: string; detail: string; dup: boolean }[];
}

export interface Results {
  gross: Ranked[];
  net: Ranked[];
  withdrawn: { member_id: string; name: string }[];
  pending: { member_id: string; name: string }[]; // 前半・後半のどちらかが未入力（棄権の印もなし）
  awards: Award[]; // 表彰の一覧（上から順に。発表は下から）
  penalties: Award[]; // 罰ゲーム（種類ごとの最多と合計の最多）
}

/** 小数1桁に丸める（ハンデは小数1桁なので、浮動小数の誤差だけを消す） */
const r1 = (n: number) => Math.round(n * 10) / 10;

/** ハンデの表示（プラスハンデはマイナスの値で持ち、「+2.0」と表示する） */
export function formatHandicap(h: number | null | undefined): string {
  if (h === null || h === undefined) return '—';
  if (h < 0) return `+${(-h).toFixed(1)}`;
  return h.toFixed(1);
}

export const formatNet = (n: number) => n.toFixed(1);

/** 並べた結果に順位を付ける（同じキーなら同順位。次の順位は飛ばす：1,1,3） */
function rankBy(rows: Ranked[], same: (a: Ranked, b: Ranked) => boolean) {
  rows.forEach((r, i) => (r.rank = i > 0 && same(rows[i - 1], r) ? rows[i - 1].rank : i + 1));
}

export function computeResults(body: CompeBody & { scoring?: Scoring }, scores: ScoreRow[]): Results {
  const byId = new Map(scores.map((s) => [s.member_id, s]));
  const players = body.players;
  const done: Ranked[] = [];
  const withdrawn: Results['withdrawn'] = [];
  const pending: Results['pending'] = [];
  for (const p of players) {
    const s = byId.get(p.member_id);
    const h = (p as { handicap?: number | null }).handicap ?? 0;
    if (s?.withdrawn) withdrawn.push({ member_id: p.member_id, name: p.name });
    else if (s && s.front !== null && s.back !== null) {
      const gross = s.front + s.back;
      done.push({ member_id: p.member_id, name: p.name, handicap: Number(h), front: s.front, back: s.back, gross, net: r1(gross - Number(h)), rank: 0 });
    } else pending.push({ member_id: p.member_id, name: p.name });
  }

  // グロス：打数の少ない順。同じなら後半の少ない人が上。それも同じなら同順位
  const gross = [...done].sort((a, b) => a.gross - b.gross || a.back - b.back || a.name.localeCompare(b.name, 'ja'));
  const gr = gross.map((x) => ({ ...x }));
  rankBy(gr, (a, b) => a.gross === b.gross && a.back === b.back);

  // NET：少ない順。同じならハンデの少ない人、次に後半の少ない人が上。それも同じなら同順位
  const net = [...done].sort(
    (a, b) => a.net - b.net || a.handicap - b.handicap || a.back - b.back || a.name.localeCompare(b.name, 'ja'),
  );
  const nr = net.map((x) => ({ ...x }));
  rankBy(nr, (a, b) => a.net === b.net && a.handicap === b.handicap && a.back === b.back);

  const awards: Award[] = [];
  const netLine = (x: Ranked) => `NET ${formatNet(x.net)}（${x.gross}・HC ${formatHandicap(x.handicap)}）`;
  const add = (key: string, title: string, list: Ranked[], detail: (x: Ranked) => string) => {
    if (list.length) awards.push({ key, title, winners: list.map((x) => ({ member_id: x.member_id, name: x.name, detail: detail(x), dup: false })) });
  };

  // 上位（NET）
  [
    [1, '優勝'],
    [2, '準優勝'],
    [3, '3位'],
  ].forEach(([k, title]) => add(`rank${k}`, title as string, nr.filter((x) => x.rank === k), netLine));
  // ベストグロス
  add('bestgross', 'ベストグロス', gr.filter((x) => x.rank === 1), (x) => `グロス ${x.gross}（${x.front}・${x.back}）`);
  // 飛び賞（NET の順位）
  const tobi = (body.scoring?.tobi ?? []).filter((n) => n > 3).sort((a, b) => a - b);
  for (const n of tobi) add(`tobi${n}`, `飛び賞（${n}位）`, nr.filter((x) => x.rank === n), netLine);
  // ブービー・ブービーメーカー（NET。最下位の順位の人がブービーメーカー、その一つ上の順位の人がブービー）
  if (nr.length >= 3) {
    const ranks = [...new Set(nr.map((x) => x.rank))];
    const last = ranks[ranks.length - 1];
    const second = ranks[ranks.length - 2];
    if (second !== undefined && second > 3) add('booby', 'ブービー', nr.filter((x) => x.rank === second), netLine);
    if (last > 3) add('boobymaker', 'ブービーメーカー', nr.filter((x) => x.rank === last), netLine);
  }
  // 大波・小波（前半と後半の差）
  if (done.length >= 2) {
    const diff = (x: Ranked) => Math.abs(x.front - x.back);
    const max = Math.max(...done.map(diff));
    const min = Math.min(...done.map(diff));
    const line = (x: Ranked) => `前半 ${x.front}・後半 ${x.back}（差 ${diff(x)}）`;
    add('onami', '大波賞', done.filter((x) => diff(x) === max), line);
    if (min !== max) add('konami', '小波賞', done.filter((x) => diff(x) === min), line);
  }
  // ドラコン・ニアピン（記録した「今のトップ」）
  const nameOf = new Map(players.map((p) => [p.member_id, p.name]));
  for (const kind of ['longest', 'nearest'] as const) {
    if (!body.display[kind]) continue;
    for (const hole of body.holes[kind]) {
      const l = body.leaders.find((x) => x.kind === kind && x.hole === hole && x.member_id);
      if (!l?.member_id) continue;
      awards.push({
        key: `${kind}${hole}`,
        title: `${kind === 'longest' ? 'ドラコン' : 'ニアピン'}（${holeText(hole, body.holes.back_restart)}番）`,
        winners: [{ member_id: l.member_id, name: nameOf.get(l.member_id) ?? '', detail: '', dup: false }],
      });
    }
  }
  // 重複の印：上の賞ですでに受賞している人（両方渡し、画面に「重複」と出す）
  const seen = new Set<string>();
  for (const a of awards) {
    for (const w of a.winners) w.dup = seen.has(w.member_id);
    for (const w of a.winners) seen.add(w.member_id);
  }

  // 罰ゲーム：種類ごとの最多と、合計の最多
  const penalties: Award[] = [];
  const types = body.penalty_types.filter((t) => t.visible);
  const totalOf = (mid: string, tid?: string) =>
    body.counts.filter((c) => c.member_id === mid && (!tid || c.type_id === tid) && types.some((t) => t.id === c.type_id)).reduce((s, c) => s + c.count, 0);
  for (const t of types) {
    const rows = players.map((p) => ({ p, n: totalOf(p.member_id, t.id) })).filter((x) => x.n > 0);
    if (!rows.length) continue;
    const max = Math.max(...rows.map((x) => x.n));
    penalties.push({
      key: `pen-${t.id}`,
      title: `${t.name} 最多`,
      winners: rows.filter((x) => x.n === max).map((x) => ({ member_id: x.p.member_id, name: x.p.name, detail: `${x.n}回`, dup: false })),
    });
  }
  const totals = players.map((p) => ({ p, n: totalOf(p.member_id) })).filter((x) => x.n > 0);
  if (totals.length) {
    const max = Math.max(...totals.map((x) => x.n));
    penalties.push({
      key: 'pen-total',
      title: '罰ゲーム 合計最多',
      winners: totals.filter((x) => x.n === max).map((x) => ({ member_id: x.p.member_id, name: x.p.name, detail: `${x.n}回`, dup: false })),
    });
  }

  return { gross: gr, net: nr, withdrawn, pending, awards, penalties };
}

/** 発表の順番（下位から）：罰ゲーム → 大波・小波 → ドラコン・ニアピン → 飛び賞（下から） → ブービーメーカー → ブービー → ベストグロス → 3位 → 準優勝 → 優勝 */
export function presentationOrder(r: Results): Award[] {
  const by = (pred: (k: string) => boolean) => r.awards.filter((a) => pred(a.key));
  const tobi = by((k) => k.startsWith('tobi')).reverse();
  return [
    ...r.penalties,
    ...by((k) => k === 'onami' || k === 'konami'),
    ...by((k) => k.startsWith('longest') || k.startsWith('nearest')),
    ...tobi,
    ...by((k) => k === 'boobymaker'),
    ...by((k) => k === 'booby'),
    ...by((k) => k === 'bestgross'),
    ...by((k) => k === 'rank3'),
    ...by((k) => k === 'rank2'),
    ...by((k) => k === 'rank1'),
  ];
}

/** LINE に貼る文章 */
export function resultsText(compeName: string, date: string, r: Results): string {
  const lines: string[] = [`【${compeName} 表彰式の結果】${date}`, ''];
  for (const a of r.awards) {
    lines.push(`■${a.title}`);
    for (const w of a.winners) lines.push(`　${w.name}${w.detail ? `　${w.detail}` : ''}${w.dup ? '（重複）' : ''}`);
  }
  if (r.penalties.length) {
    lines.push('', '■罰ゲーム');
    for (const a of r.penalties) lines.push(`　${a.title}：${a.winners.map((w) => `${w.name}（${w.detail}）`).join('、')}`);
  }
  if (r.net.length) {
    lines.push('', '■NET順位');
    for (const x of r.net) lines.push(`　${x.rank}位 ${x.name}　${formatNet(x.net)}（${x.gross}・HC ${formatHandicap(x.handicap)}）`);
  }
  if (r.gross.length) {
    lines.push('', '■グロス順位');
    for (const x of r.gross) lines.push(`　${x.rank}位 ${x.name}　${x.gross}（${x.front}・${x.back}）`);
  }
  if (r.withdrawn.length) lines.push('', `棄権：${r.withdrawn.map((w) => w.name).join('、')}`);
  lines.push('', 'Competta で集計 https://golfcompetta.com');
  return lines.join('\n');
}
