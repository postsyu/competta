// サンプルページ（/demo、要件定義書 4.13）のデータと操作。
// すべて端末の中だけで動き、データベースには何も送らない。名前はすべて架空（S-15）
import type { ScoreRow } from './awards';
import type { OlympicEntry } from './olympic';
import { countOf } from './stats';
import type { CompeBody, ContestKind, OlympicResult, PenaltyCount } from './types';

export interface DemoState extends CompeBody {
  compe: { name: string; event_date: string; course: string; local_rules: string };
  scores: ScoreRow[];
}

// [ID, 名前, 組, ハンデ, 前半, 後半]
const PLAYERS: [string, string, number, number, number, number][] = [
  ['aoki', '青木 翔', 1, 12, 43, 44],
  ['ishii', '石井 健', 1, 20, 49, 47],
  ['ueda', '上田 真理', 1, 28, 52, 55],
  ['endo', '遠藤 誠', 1, 16, 45, 51],
  ['okada', '岡田 大輔', 2, 9, 41, 42],
  ['kato', '加藤 由美', 2, 30, 56, 52],
  ['kimura', '木村 隆', 2, 22, 50, 50],
  ['kudo', '工藤 亮', 2, 14, 44, 47],
  ['saito', '斎藤 浩', 3, 18, 48, 45],
  ['shimizu', '清水 香織', 3, 26, 50, 49],
  ['suzuki', '鈴木 一平', 3, 36, 66, 58],
  ['takagi', '高木 修', 3, 24, 53, 54],
];

// [名前のID, ホール, 罰, 回数]
const COUNTS: [string, number, string, number][] = [
  ['suzuki', 2, 'ob', 1],
  ['suzuki', 4, 'pond', 2],
  ['suzuki', 7, 'english', 3],
  ['suzuki', 8, 'putt3', 1],
  ['takagi', 3, 'pond', 1],
  ['takagi', 7, 'english', 2],
  ['takagi', 9, 'putt3', 1],
  ['ueda', 1, 'putt3', 1],
  ['ueda', 7, 'english', 4],
  ['ishii', 6, 'ob', 2],
  ['endo', 2, 'putt3', 1],
  ['endo', 7, 'english', 1],
  ['kato', 3, 'pond', 1],
  ['kato', 5, 'putt3', 2],
  ['kimura', 6, 'ob', 1],
  ['kimura', 7, 'english', 1],
  ['kudo', 9, 'ob', 1],
  ['saito', 8, 'putt3', 1],
  ['shimizu', 4, 'pond', 1],
];

// オリンピック：1ホール・1組ごとに、遠い順の並び。「!」は1パットで成功、「*」はチップイン（ダイヤ）、「_」は砂イチも成功
const OLYMPIC: [number, string][] = [
  [1, 'ishii! ueda aoki! endo!'],
  [2, 'endo aoki! ishii ueda'],
  [3, 'ueda! endo ishii aoki!'],
  [5, '*ishii aoki endo! ueda'],
  [8, 'aoki_ ueda endo ishii'],
  [1, 'kimura kato okada! kudo!'],
  [4, 'kato! kudo kimura okada!'],
  [6, 'kudo! okada kato kimura'],
  [9, 'okada! kimura! kudo kato'],
  [2, 'suzuki shimizu! takagi saito!'],
  [5, 'takagi saito! suzuki shimizu'],
  [7, 'suzuki! takagi saito! shimizu'],
];

function olympicRows(): OlympicResult[] {
  return OLYMPIC.flatMap(([hole, line]) => {
    let rank = 0;
    return line.split(' ').map((w): OlympicResult => {
      const member_id = w.replace(/[!*_]/g, '');
      if (w.startsWith('*')) return { member_id, hole, state: 'diamond', rank: null, made: true, sand: false, updated_by: null };
      rank += 1;
      return { member_id, hole, state: 'ranked', rank, made: /[!_]$/.test(w), sand: w.endsWith('_'), updated_by: null };
    });
  });
}

/** サンプルの最初の状態（毎回新しいものを作る） */
export function initialDemo(): DemoState {
  return {
    compe: {
      name: 'サンプルゴルフコンペ',
      event_date: '2026-10-17',
      course: 'みどりの丘カントリークラブ（架空）',
      local_rules: 'ドラコンはフェアウェイに止まった球だけが対象です。\nニアピンはワンオンが条件です。\n英語禁止は7番と16番。「ナイスショット」も1回に数えます。',
    },
    groups: [
      { id: 'g1', number: 1, start_time: '08:00', olympic_on: true },
      { id: 'g2', number: 2, start_time: '08:07', olympic_on: true },
      { id: 'g3', number: 3, start_time: '08:14', olympic_on: true },
    ],
    players: PLAYERS.map(([member_id, name, g, handicap]) => ({ member_id, name, group_id: `g${g}`, handicap })),
    penalty_types: [
      { id: 'pond', name: '池ポチャ', english_only: false, custom: false, visible: true },
      { id: 'ob', name: 'OB', english_only: false, custom: false, visible: true },
      { id: 'putt3', name: '3パット', english_only: false, custom: false, visible: true },
      { id: 'english', name: '英語禁止発話', english_only: true, custom: false, visible: true },
    ],
    holes: { english: [7, 16], longest: [5, 14], nearest: [3, 12] },
    counts: COUNTS.map(([member_id, hole, type_id, count]): PenaltyCount => ({ member_id, hole, type_id, count, updated_by: null })),
    leaders: [
      { hole: 3, kind: 'nearest', member_id: 'shimizu', updated_by: null },
      { hole: 5, kind: 'longest', member_id: 'kudo', updated_by: null },
    ],
    display: { longest: true, nearest: true },
    olympic: { enabled: true, sand: true, kuzutetsu: true },
    olympic_results: olympicRows(),
    scoring: { enabled: true, published: false, tobi: [5, 10], scores: null },
    scores: PLAYERS.map(([member_id, , , , front, back]) => ({ member_id, front, back, withdrawn: false })),
  };
}

// ---- 操作。どれも新しい状態を返す（本番ではデータベースが行う処理の代わり） ----

export function demoPenalty(d: DemoState, memberId: string, hole: number, typeId: string, delta: 1 | -1, by: string): DemoState {
  const count = Math.max(0, (countOf(d, memberId, hole, typeId)?.count ?? 0) + delta);
  const others = d.counts.filter((c) => !(c.member_id === memberId && c.hole === hole && c.type_id === typeId));
  return { ...d, counts: count === 0 ? others : [...others, { member_id: memberId, hole, type_id: typeId, count, updated_by: by }] };
}

export function demoLeader(d: DemoState, hole: number, kind: ContestKind, memberId: string, by: string): DemoState {
  const others = d.leaders.filter((l) => !(l.hole === hole && l.kind === kind));
  return { ...d, leaders: memberId ? [...others, { hole, kind, member_id: memberId, updated_by: by }] : others };
}

/** 1ホール・1組分をまとめて入れ替える（ほかの組・ほかのホールはそのまま） */
export function demoOlympic(d: DemoState, hole: number, groupId: string, entries: OlympicEntry[], by: string): DemoState {
  const ids = new Set(d.players.filter((p) => p.group_id === groupId).map((p) => p.member_id));
  const others = d.olympic_results.filter((r) => !(r.hole === hole && ids.has(r.member_id)));
  return { ...d, olympic_results: [...others, ...entries.map((e) => ({ ...e, hole, updated_by: by }))] };
}

export function demoToggleOlympic(d: DemoState, groupId: string, on: boolean): DemoState {
  return { ...d, groups: d.groups.map((g) => (g.id === groupId ? { ...g, olympic_on: on } : g)) };
}
