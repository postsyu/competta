// コンペ概要（4.12）：開催前にダッシュボード・入力画面に出す内容
import { computeResults, type Award } from './awards';
import type { CompeBody, Overview } from './types';

/** 空か https:// で始まる空白のない URL（データベースの制約と同じ） */
export function isHttpsUrl(v: string): boolean {
  const s = v.trim();
  return s === '' || /^https:\/\/\S+$/.test(s);
}

/** 前回の記録に出す賞：優勝〜3位・ベストグロス・ドラコン・ニアピン・罰ゲームの合計最多 */
export function previousHighlights(prev: Overview['previous']): Award[] {
  const body = prev?.body as (CompeBody & { scoring?: { scores: unknown } }) | undefined;
  if (!body?.scoring?.published || !body.scoring.scores) return [];
  const r = computeResults(body, body.scoring.scores);
  const pick = (k: string) => ['rank1', 'rank2', 'rank3', 'bestgross'].includes(k) || k.startsWith('longest') || k.startsWith('nearest');
  return [...r.awards.filter((a) => pick(a.key)), ...r.penalties.filter((a) => a.key === 'pen-total')];
}

/** 参加者一覧：組ごと（番号順・スタート時刻つき）。組のない人は最後にまとめる */
export function playersByGroup(body: CompeBody): { label: string | null; start: string; names: string[] }[] {
  const rows = body.groups
    .map((g) => ({
      number: g.number,
      start: g.start_time,
      names: body.players.filter((p) => p.group_id === g.id).map((p) => p.name),
    }))
    .filter((g) => g.names.length > 0)
    .map((g) => ({ label: String(g.number) as string | null, start: g.start, names: g.names }));
  const rest = body.players.filter((p) => !p.group_id || !body.groups.some((g) => g.id === p.group_id)).map((p) => p.name);
  if (rest.length) rows.push({ label: rows.length ? '' : null, start: '', names: rest });
  return rows;
}
